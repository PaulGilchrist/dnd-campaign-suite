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