# Ship-deck saved fixture carries a stale `sceneArt` box (deck/water zone misclassification + squashed sprite)

Found by e2e-explore 2027-01-01 (cycle 11, HEAD `92f5733be`) on the first e2e descent of the
Ship-Deck encounter scene (Phases 2+3) saved fixture.

## Summary

The saved **"Ship Deck Encounter Map"** test fixture (`public/campaigns/test-campaign/maps/ship-deck-encounter-map.json`)
stores a `sceneArt` box of `{gridX:4, gridY:17, cellsW:41, cellsH:15}` that contradicts the single
source of truth `shipSceneArt(50)` — which computes `{gridX:1, gridY:17, cellsW:47, cellsH:15}` —
and contradicts the ship PNG's native 47:15 cell aspect (4512×1440 px). The deck/water zone
predicate (`isShipDeckCellAt`) and the 2D sprite renderer both read the STORED box, so the fixture
misclassifies its own **Pirate Captain (8,25) as WATER instead of DECK** (he renders at water-level
in 3D while the visible ship's deck covers his cell) and draws the 47-cell-wide ship sprite into a
41-cell box (squashed/letterboxed, misaligned with the zone grid).

## Steps to reproduce

1. Start the app (`npm run dev`), enter **test-campaign** from a localhost/GM tab.
2. **Maps** → Open **"Ship Deck Encounter Map"** (slug `ship-deck-encounter-map`).
3. Switch to 3D (`View map in 3D`).
4. Inspect the **Pirate Captain** token (a `placedItems` row at cell 8,25): it renders at water
   level (world y=0) — the same height as the ring swimmers (Kraken ×2, Giant Shark) — while the
   Ogre (34,26) and the three PCs render at deck height (world y≈97.2). The visible ship GLB is
   re-centered on the board (world center 0,0), i.e. at the CURRENT layout position, so the deck
   surface is right where the Pirate Captain's cell is — yet his token sits at the waterline.
5. In-page control (proves the contradiction is the stored box, not the module):
   ```js
   const m = await import('/src/services/encounters/shipDeckLayout.js');
   m.shipSceneArt(50);                          // { gridX:1, gridY:17, cellsW:47, cellsH:15 }
   m.isShipDeckCellAt(8, 25, m.shipSceneArt(50)); // true  (DECK  — current box)
   m.isShipDeckCellAt(8, 25, {gridX:4,gridY:17,cellsW:41,cellsH:15}); // false (WATER — doc's stored box)
   ```
   The mounted scene reads the doc's `{gridX:4, cellsW:41}` (scene handle `_shipSceneArt`).
6. Control (the runtime lane is correct): the runtime-minted shipDeck map
   `audit-wilds---encounter-at-1012.json` (spawned from an Audit Wilds water hex) carries the
   CURRENT box `{gridX:1, gridY:17, cellsW:47, cellsH:15}` — exactly `shipSceneArt(50)`.

## Expected behavior

A shipDeck map's `sceneArt` box equals `shipSceneArt(gridSize)` — the stamp that BOTH producers
apply (`outdoorEncounterGenerator.js:242` for the hex spawn lane and `placeShipDeckMonsters` →
`generateShipDeckMonsterPlacements` via `shipSceneArt(gridSize)`). With the correct box:
- the deck/water zone boundary lines up with the visible ship,
- the **Pirate Captain** — a boarder (bestiary `Pirate Captain` has `speed.swim: ''` → not a swimmer;
  the fixture's own Coverage row documents him "on deck") — stands on the deck at deck height,
- the 47:15 ship sprite renders undistorted and aligned with the zone grid.

## Actual behavior

The fixture's stored box is stale: `{gridX:4, cellsW:41}`. `SHIP_ART_BOUNDS` has been
`{minX:-3, maxX:43}` (width 47) since the fixture's OWN creating commit `adb96c88b`, so the stored
value never once matched `shipSceneArt(50)` — it is a hand-written leftover from the pre-lengthening
ship layout (width 41), never re-stamped after the owner's "needs to be longer so width and length
are in balance" pivot widened the hull to 42 cells + bowsprit (width 47). Consequences (all confirmed):

- **Zone misclassification:** the zone predicate reads the stored box, shifting the hull ~3 cells
  right of the visible ship (the 3D GLB is re-centered on the board = current layout). The fixture's
  own Pirate Captain — a valid DECK cell under the current box — is classified WATER and renders at
  water-level. 3D census: Pirate Captain y=0 vs Ogre/PCs y=97.2. Every other token (3 PCs + Ogre on
  deck; Kraken ×2 + Giant Shark in the ring) classifies identically under both boxes — the stale box
  flips exactly this one token.
- **Squashed/misaligned sprite:** `GridAndWalls.jsx` draws the 4512×1440 (47:15) PNG into a
  41×15-cell box (`width=cellsW*CELL_SIZE`), so the ship is drawn ~13% narrower and letterboxed,
  misaligned with the zone grid the predicate computes from.
- **Documented-intent contradiction:** the fixture's Coverage row states "Ogre + Pirate Captain on
  deck"; the stale box renders the Pirate Captain in the water.

Nothing pins the stale value: `monsterTokenPlacement.ship-deck-zones.test.js` (and the other
ship-deck suites) validate placement against `shipSceneArt(SHIP_DECK_GRID)` — the current box — so
re-stamping the fixture is safe.

## Likely location

- **Stale data (the defect):** `public/campaigns/test-campaign/maps/ship-deck-encounter-map.json`
  → `sceneArt` field (`gridX:4, cellsW:41`).
- **Single source of truth:** `src/services/encounters/shipDeckLayout.js` → `shipSceneArt()`
  (computes `{gridX:1, gridY:17, cellsW:47, cellsH:15}` for gridSize 50; `SHIP_ART_BOUNDS` width 47).
- **Consumers that read the STORED box (so they misrender):** `isShipDeckCellAt` (zone predicate) →
  `tokenBaseYForCell` in `src/components/map/Map3D/map3dScene.js` (3D token heights, line ~1894);
  `src/components/map/GridAndWalls.jsx` (2D `<image>` sprite, lines ~144-151).
- **Producers that stamp the CORRECT box (control):** `shipSceneArt(gridSize)` in
  `src/services/encounters/outdoorEncounterGenerator.js:242` and `placeShipDeckMonsters` in
  `src/services/encounters/monsterTokenPlacement.js` (passes `sceneArt: shipSceneArt(gridSize)`).
- **Root-cause pattern (confident):** `sceneArt` is a FULLY DERIVED value — it is a pure function of
  `gridSize` + the fixed art constants (`SHIP_ART_BOUNDS`, centering) — yet it is STORED per map
  doc. The hand-crafted fixture bypassed the stamping and went stale when the ship was lengthened.
  Any stored-derived value can drift from its source of truth this way.

## Suggested fix

**Immediate (data migration — the actual bug):** re-stamp the fixture's `sceneArt` to
`shipSceneArt(50)` = `{ image:'/images/maps/ship-sloop.png', gridX:1, gridY:17, cellsW:47, cellsH:15 }`.
Cold-edit the git-tracked JSON (server stopped, or via the map-doc PUT lane). After re-stamping: the
Pirate Captain reads DECK (3D y≈97.2) and the sprite renders 47:15 undistorted. **No token positions
need to change** — they are already correct for the current box (verified: all 8 tokens classify to
their intended deck/ring zone under `shipSceneArt(50)`).

**Robust (design follow-up — optional, needs an owner ruling):** because `sceneArt` is 100% derived
from `gridSize`, consider (a) deriving it at render time (`shipSceneArt(map.gridSize)`) instead of
trusting the stored value, or (b) validating/migrating a stored `sceneArt` against
`shipSceneArt(gridSize)` on load, so a stale box can never misrender again. This is a design change
beyond the immediate bug; the re-stamp alone fixes the confirmed defect.

## Severity

**Data-integrity risk.** A shipped, git-tracked fixture stores a `sceneArt` box that contradicts the
code's single source of truth (`shipSceneArt`) — a Data-Authority violation (stored derived value ≠
computed value) — producing incorrect deck/water zone state (a boarder rendered in the water) and a
distorted ship sprite. The visible symptoms are modest (one token at the wrong 3D height + sprite
distortion, on one test fixture; the runtime mint lane is correct), but the contradiction is
objective, previously unnoticed, and will keep misrendering until re-stamped. Per the Defect Class
Charter this is an internal-consistency defect (a stored record disagreeing with its source of
truth) — orchestrator-decided, auto-dispatchable, NOT an owner short-list item.

## Resolution

**FIXED 2027-01-01.** The original diagnosis was confirmed exactly — no deviation.

**Live repro (pre-fix, Playwright on `test-campaign`, dev pair on :5173):** opened the fixture in
3D; the mounted scene read the stored stale box (`_shipSceneArt` = `{gridX:4, gridY:17, cellsW:41,
cellsH:15}`); `tokenBaseYForCell(8,25)` = **0** (Pirate Captain WATER) while Ogre (34,26) and all 3
PCs = **97.2** (deck); Kraken ×2 + Giant Shark = 0 (correct water ring). Token census: Pirate
Captain group at world `(-660, 0, 20)` — water-level. 2D sprite drew the 4512×1440 (47:15) PNG into
a 1640×600 (41:15) box at x=160. In-page control: `shipSceneArt(50)` = `{gridX:1, gridY:17,
cellsW:47, cellsH:15}`; `isShipDeckCellAt(8,25, …)` true under the current box, false under the
stored one. Provenance verified: `SHIP_ART_BOUNDS` was already `{minX:-3, maxX:43}` (width 47) at
the fixture's OWN creating commit `adb96c88b` — the stored value never matched.

**Fix (data re-stamp — the immediate scope; the "Robust design follow-up" was NOT implemented per
dispatch):** `public/campaigns/test-campaign/maps/ship-deck-encounter-map.json` → `sceneArt`
re-stamped to `shipSceneArt(50)`: `"gridX": 4 → 1`, `"cellsW": 41 → 47` (gridY 17 / cellsH 15 /
image unchanged). Diff is exactly those 2 values (`git diff --stat`: 1 file, 2 insertions, 2
deletions). No token positions changed (all 8 tokens classify to their intended zones under the
current box — re-proved live). No source-code change: both producer lanes already stamp correctly,
and the consumers (`isShipDeckCellAt` / `tokenBaseYForCell` / `GridAndWalls.jsx` sprite) correctly
read the stored box — the defect was the stored bytes, not the read path.

**Regression test:** NEW `src/services/encounters/shipDeckFixture.sceneArt-stamp.test.js`
(co-located with the sibling ship-deck suites per the bug file's guidance — the fixed artifact is a
JSON fixture, so co-location with it is impractical). Three pins: (1) the stored `sceneArt` equals
`shipSceneArt(doc.gridSize)` (the single-source-of-truth lock); (2) the Pirate Captain (8,25)
classifies DECK under the stored box (the exact flipped token); (3) every placed token zones to its
documented intent (Ogre/Pirate Captain + all 3 players DECK; Kraken ×2/Giant Shark WATER).
Red→Green proven: with the stale values temporarily restored the suite fails 3/3; with the fix
applied it passes 3/3.

**Verification (post-fix):**
- `npx vitest run src/services/encounters/shipDeckFixture.sceneArt-stamp.test.js` → `Test Files 1
  passed (1) / Tests 3 passed (3)`.
- Sibling ship-deck suites (`shipDeckLayout.test.js`, `monsterTokenPlacement.ship-deck-zones.test.js`,
  `map3dScene.ship-deck-tokens.test.js` + the new file) → `Test Files 4 passed (4) / Tests 29
  passed (29)`.
- `npm run lint` → clean (zero warnings, `--max-warnings 0`).
- Live re-repro (same steps, `test-campaign`): 3D scene now reads `{gridX:1, gridY:17, cellsW:47,
  cellsH:15}`; `tokenBaseYForCell(8,25)` = **97.2** (deck); Pirate Captain token at world
  `(-660, 97.2, 20)` — ON the deck; Ogre + 3 PCs unchanged at 97.2; Kraken ×2 + Giant Shark
  unchanged at 0 (water ring — no over-correction). 2D sprite now draws at x=40, width=1880,
  height=600 — the 47:15 box, undistorted and aligned with the zone grid.
- Adjacent sanity: the fix is data-only on this one fixture (no shared code touched); the
  runtime-minted shipDeck map `audit-wilds---encounter-at-1012.json` (already-correct control box)
  is byte-unchanged. `git status` shows ONLY the fixture + the new test file.
- Cleanup: Admin `Clear Change Data` (`Yes, Clear Change Data`) + `Clear Campaign Log` (`Yes, Clear
  Log`) run for test-campaign; GET-verified `{}` / `[]` + both store files ABSENT on disk; browser
  closed after the final clear.

**Files changed:**
- `public/campaigns/test-campaign/maps/ship-deck-encounter-map.json` (modified — sceneArt re-stamp)
- `src/services/encounters/shipDeckFixture.sceneArt-stamp.test.js` (NEW — regression test)