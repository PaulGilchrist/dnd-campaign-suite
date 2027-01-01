# bug-map3d-airborne-token-body-pick-parallax

### Summary
On a GROUNDED 3D board, clicking an airborne token's visible body never selects it: with no selection the click is inert, and with a token already selected the same click commits a MOVE to the parallax-resolved floor cell behind the body — silently teleporting the selected token to a cell the GM never clicked. The screen-space body pick is gated to ship-deck scenes only, and its "nothing floats above it" invariant was broken by the Phase-6 altitude lift that shipped the same day.

### Steps to reproduce
1. In test-campaign (GM, localhost), Maps → open an indoor map on a grounded board (no `sceneKind`) — e.g. Test Map or any sandbox.
2. Give a player token `altitudeFt > 0` (e.g. 5): either via the 2D token context menu "Altitude +5 ft" (needs a fly speed — row field or character sheet) or directly on the map doc's `players[]` row.
3. Switch to 3D ("View map in 3D").
4. Click the token's FLOOR cell (the cell under the floating body) → the token selects correctly (selection ring + `.map3d-altitude-chip` stepper appears).
5. Now click the token's VISIBLE BODY (the disc floating above the floor cell — its projected screen position, ~25px above the floor-cell click at typical play zoom).
6. Observe the board AND the map doc (`GET /api/campaigns/:c/maps/<slug>` → `players[]`).

Live witness (2027-01-01, QA Size Sbx sandbox, AasimarTest): step 4 selected AasimarTest at (2,20) alt 5 (chip "AasimarTest: 5 ft", ring 1). Step 5's body click → chip null, ring 0, and the disk row had moved to (0,18) — still airborne (altitudeFt 5 preserved). The GM clicked the token's body; the token landed two cells away, on a cell that was never clicked as a destination.

Control legs (same board, same session):
- Floor-cell click selects the airborne token reliably (chip + ring appear; repeated 3×).
- Body click with NO selection active → nothing happens (ring 0, chip null) — the "I clicked the flying token and nothing happened" face.
- Grounded tokens do not exhibit this (body ≈ cell, parallax ≈ 0) — the defect is specific to `altitudeFt > 0` tokens on grounded boards.

### Expected behavior
A body click selects the airborne token — the 3D face of the 2D token click, and exactly what the Phase-3 owner directive ("monsters should be movable in 3D by the GM" / "I can only move the avatars on the 2D map") mandated for ship-deck scenes. A click on a visible token must NEVER commit a move to a different cell the GM did not click.

### Actual behavior
`_tokenCellAtEvent` (the screen-space body pick) early-returns null unless `tokenBaseY > 0` — true only for ship-deck scenes. On a grounded board the click falls through to floor-plane cell picking, which resolves the body's screen position (parallax) to the floor cell BEHIND the token. With an active selection, `selectAtPick`/`handlePickOrMove` treats that cell as a move destination and commits (token teleports; proven on disk). With no selection, the click is inert (or, if another token happens to sit on the parallax cell, selects the WRONG token — untested but structurally implied).

### Likely location
`src/components/map/Map3D/map3dScene.js` `_tokenCellAtEvent` (~:455-487): the gate `if (!(this.tokenBaseY > 0) || !this.camera || !this.renderer) return null;` plus its comment "(grounded boards: the cell pick is exact there, and no body floats above it)" — an invariant Phase-6 invalidated (`_applyTokenAltitude` lifts the body `ftToUnits(altitudeFt)` above the cell on ANY board; census `altitudeDropLine` > 0 proves floaters exist on grounded boards). The move-commit fallthrough is `src/components/map/Map3D/Map3D.jsx` `selectAtPick`/`handlePickOrMove` (~:100-190): `tokenPick === null` → cell pick → with a live selection, any clicked cell ≠ selection cell commits via `onTokenMove`. (Confident on the gate + fallthrough chain — read directly; the parallax resolution itself is inferred from the observed cell.)

### Suggested fix
Enable the screen-space token pick whenever any token floats above the floor, not just on ship decks: change the gate to also run when `players[]`/`placedItems` contain a row with `getAltitudeFt(row) > 0` (or simply always run `_tokenCellAtEvent` — its NDC best-hit logic is board-agnostic and returns null when no body is near the click, so a grounded board with no floaters keeps the exact cell pick). Pin with a unit test: grounded board + airborne token + click on the body's projected position → selection (kind player/item), zero move commits. Additionally consider a guard in `handlePickOrMove`: when a selection is active, a click that resolves via the floor plane while a floating token's body occupies the click's screen position should not silently commit.

### Severity
Data integrity risk. Face A silently repositions a creature mid-combat to a cell nobody clicked (the GM's intent was select/step); in a real game this misplaces a token with no undo beyond manual correction. Face B is a broken selection affordance for precisely the tokens the altitude feature makes visible — and the re-selection itself is awkward on grounded boards (the floor cell under a floating body is a small target at play zoom).

## Resolution

**FIXED 2026-12-31.** The filed diagnosis was CONFIRMED and extended: the ship-deck-only gate was defect #1, and the pick anchor ignoring the Phase-6 body lift was a second defect the black-box diagnosis could not see (it lives inside the projection math). Both are fixed in `map3dScene.js`.

### What was actually wrong

1. **Gate (as filed, confirmed):** `_tokenCellAtEvent` early-returned `null` unless `this.tokenBaseY > 0` — true only for ship-deck scenes. On a grounded board the body click fell through to `_pickCellFromEvent`, whose floor-plane ray resolved the body's screen position to the cell BEHIND it (parallax). With a selection live, `commitSelectionDestination` treated that phantom cell as a move destination and committed it.
2. **Anchor lift (NEW — not in the original filing):** the anchor projected `token.position + 46 × spanCells`, but Phase-6 `_applyTokenAltitude` lifts the token's BODY GROUP child by `ftToUnits(altitudeFt)` while the GROUP stays on the cell (the anchor law). At 20 ft the anchor sat 160 world units below the visible body — so even with the gate opened, a click on the visible body would have missed the 0.045 NDC best-hit radius. The fix adds the rendered body lift to the anchor: `v.y += lift + 46 × spanCells` (the same `isTokenBody` child read `_attachAvatarSprite` uses).

### The fix

`src/components/map/Map3D/map3dScene.js` — `_tokenCellAtEvent` now runs on ANY board and gates PER TOKEN on the rendered truth: ship-deck boards (`tokenBaseY > 0`) keep every token competing (byte-identical to the Phase-3 lane); on grounded boards ONLY bodies with `bodyGroup.position.y > 0` (i.e. `getAltitudeFt > 0`, read through the one reader's rendered write) compete — a grounded body keeps the exact cell pick, so the pre-fix invariant survives for grounded tokens. The anchor carries the body lift. No `Map3D.jsx` change was needed: with the scene pick returning the floating token's OWN cell, `_handlePointerUp`'s existing "a body click is never a cell click" precedence closes both faces (select when bare; cancel-when-own-cell instead of a phantom move when a selection is live). The filed "consider a guard in handlePickOrMove" was evaluated and NOT added — the scene-side fix removes the fallthrough at its source; a second guard would be dead weight in a component at its complexity ceiling.

### Verification (all captured output from this run)

**Repro re-run — PRE-fix (bug reproduced first, on a throwaway `QA Parallax Sbx` sandbox, AasimarTest seeded `altitudeFt` via the map-doc PUT lane per the bug file's allowance):**
- 20 ft, body click, NO selection → `{"chip":null,"selectionRing":0,"reachableCell":0}` — dead click (Face B). Instrumented: `_tokenCellAtEvent` → `null` (gate); `_pickCellFromEvent` at the body anchor → `null` (the ray passes above the floor plane entirely at that height).
- 5 ft, floor-cell click (control) → `{"chip":"AasimarTest: 5 ft−+","selectionRing":1,"reachableCell":400}` — selection works via the floor cell.
- 5 ft, body click WITH selection live → `{"chip":null,"selectionRing":0,"tokenCell":{"gridX":7,"gridY":5}}` and disk: `[{"id": "aasimartest", ..., "gridX": 7, "gridY": 5, "altitudeFt": 5}, ...]` — the silent teleport, disk-proven (was at 10,10; the GM clicked the body, the token landed on the parallax cell (7,5), altitude preserved). Instrumented at the body anchor: `_pickCellFromEvent` → `{"gridX":7,"gridY":5}` (the phantom), `_tokenCellAtEvent` → `null`.

**Repro re-run — POST-fix (same sandbox, re-seeded to (10,10) alt 5, fresh page load):**
- Instrumented at the body anchor: `tokenPickAtAnchor` → `{"cell":{"gridX":10,"gridY":10},"kind":"player","id":"aasimartest"}` (was `null`), while `floorPickAtAnchor` still resolves the phantom `{"gridX":7,"gridY":5}` — the token pick now wins, exactly as the ship-deck lane always did.
- Body click, NO selection → `{"chip":"AasimarTest: 5 ft−+","selectionRing":1,"tokenCell":{"gridX":10,"gridY":10}}` — Face B FIXED (selects).
- Body click again WITH that selection live → `{"chip":null,"selectionRing":0,"tokenCell":{"gridX":10,"gridY":10}}`; disk unchanged: `[{"id": "aasimartest", ..., "gridX": 10, "gridY": 10, "altitudeFt": 5}, ...]` — Face A FIXED (cancels; NO move committed).
- Floor-cell click (control) → `{"chip":"AasimarTest: 5 ft−+","selectionRing":1}` — unchanged.
- Grounded token control (FeyRanger, same board): cell click → `{"ring":1,"reachable":400}`; destination click → `{"ring":0,"feyCell":{"gridX":16,"gridY":10}}` — ordinary grounded select/move rides the shared lane untouched.
- Ship-deck control (the pre-working lane): opened `Ship Deck Encounter Map` in 3D, clicked the Ogre's body anchor at its deck cell (34,26) → `{"ring":1,"selection":{"cell":{"gridX":34,"gridY":26}}}` — ship-deck body pick unchanged. Fixture byte-identical: md5 `59760d4afdddb108736c5ddfd92719b7` before == after.

**Tests / lint (captured):**
- `npx vitest run src/components/map/Map3D/map3dScene.altitude.test.js` → `Test Files 1 passed (1) / Tests 11 passed (11)` (7 pre-existing + 4 new pins: lifted body picked at its lifted anchor; the unlifted anchor position misses at 20 ft (locks the lift term); grounded body → null; mixed board → only the lifted body competes).
- `npx vitest run src/components/map/Map3D/` → `Test Files 16 passed (16) / Tests 142 passed (142)` — includes the ship-deck pick suite (its "returns null on a grounded board" pin retitled to "on an EMPTY grounded board" to match the refined invariant; assertions untouched).
- `npm run lint` → `EXIT:0` (zero warnings).

**Cleanup (captured):** sandbox `qa-parallax-sbx` DELETEd (`{"message":"Map deleted successfully"}`, maps dir back to 12 files); Admin `Clear Change Data` + `Clear Campaign Log` pressed through the panel modals; post-clear GETs: change-data `{}`, log `[]`, `character-change-data.json` / `campaign-log.json` ABSENT on disk; no active map; `git status --porcelain` shows ONLY the three intended source/test files (no campaign-file drift — AasimarTest's character file was never touched; altitude was seeded on the sandbox's map doc, which is deleted).