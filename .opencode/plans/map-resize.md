# Map Resize — directional grow/shrink for all three map kinds

**Status: IN PROGRESS (owner-approved 2026-12-26).** Plan record for the feature
the owner asked for: *"Make sure hex maps can start small and grow in grid size
as needed. GM should be able to say in which direction to grow the map (NE, SE,
SW, NW)… Maps generated from the Faerun world map cannot be expanded as the edge
of their grid already move them onto the adjacent map."* Extended same day:
*"This probably also applies to the settlement maps and the indoor maps too.
Growing or shrinking a map is something the GM should be able to do as the
campaign evolves."* Plus: *"Changing grid size today expands the map in all 4
directions, but the GM usually only needs to expand the map in one direction,
and to keep the map a square, that would become two directions… We would then
just re-number the grid squared in the data file to match the new grid layout."*

## Owner rulings locked into this plan

1. **Directions are the four diagonals (NE/SE/SW/NW)** — one direction = two
   axes, so boards stay square (indoor/settlement keep the single `gridSize`;
   hex grows `gridSize` AND `hexCols` by the same amount).
2. **The data file's grid is renumbered** — every stored coordinate shifts
   away from the growth corner (and back on shrink); out-of-bounds content is
   pruned/clamped on shrink.
3. **UI lives in the editor toolbars ONLY** (owner answer 2026-12-26): hex
   toolbar + indoor MapToolbar (the plain grid-size number inputs are REPLACED
   by the Resize button — the crude "grows blank space on one side" behavior is
   the thing being superseded) + settlement toolbar (had no grid control at
   all). No Maps Manager row control.
4. **Faerûn-derived maps are locked** — carved sections + the world overview
   carry a new `worldAtlas` stamp; the resize route refuses them and the
   button hides. Reason (owner): their grid edges already sit on adjacent
   atlas sections.

## Geometry

Per direction, GROW adds an L-shaped strip toward that corner and shifts
existing content away from it; SHRINK removes the strip and shifts content
back, then prunes:

| Direction | rows strip | cols strip | GROW content shift (dCol, dRow) |
|---|---|---|---|
| NE | north (top) | east | (0, +N) |
| NW | north (top) | west | (+N, +N) |
| SE | south (bottom) | east | (0, 0) |
| SW | south (bottom) | west | (+N, 0) |

SHRINK shifts are the exact inverse (−dCol, −dRow); "shift then prune
out-of-bounds" handles every removed-strip case uniformly (removed rows land
on negative coordinates).

**Hex even-amount law:** row shifts must be EVEN — the odd-r offset lattice
tiles with a 2-row period; an odd row shift shears the board and fragments
stored river/road chains (the carve route's existing law, `maps.js`
`resolveCarveWindow`). The module refuses odd amounts for outdoor docs with
the same plain-English wording; the UI steps by 2.

**Bounds:** indoor/hex `gridSize` 5..150 (`clampGridSize` law), settlement
20..120 (`SETTLEMENT_GRID_MIN/MAX`). Post-resize size must stay inside; hex
`hexCols` must stay ≥ 1.

**Hex journey gate:** a hex resize (grow OR shrink) is refused while the doc's
`travelState` declares an active trip (`travelMode !== 'inactive'` ||
`destination` || non-empty `path`) — the runtime store's trip keys
(`travel-destination`/`travel-path`) live OUTSIDE the map doc and would fall
out of alignment with a shifted board. Trail-only docs resize freely
(out-of-bounds `visitedHexes` are pruned).

## Content lanes renumbered (exhaustive — codebase survey 2026-12-26)

**Hex (outdoor):** `terrain` keys, `pois[].col/row`, `roads[].hexes`,
`rivers[]` (flat "col,row" strings), `partyPosition` (shrink: clamp),
`travelState.path/destination/visitedHexes` (shrink: prune). NOT touched:
`marchingOrder` (names), `weather`, `miPerHex`, view trio.

**Indoor:** `walls` ("gx,gy"), `revealed` ("gx,gy"), `placedItems[].gridX/gridY`,
`players[].gridX/gridY` (shrink: clamp), `items[].gridX/gridY` (legacy lane),
`pois[].gridX/gridY` (indoor rows use gridX/gridY!), `terrain` keys ("x,y"),
`rooms[].rect.x/y` (legacy, nested rect), vestigial `fog`/`paintCells`
(shifted shape-tolerantly). **NOT touched:** `parentHex`/`parentTerrain`
(outdoor-board coords — the hex the dungeon hangs off), `lighting` (boolean),
view trio.

**Settlement:** `buildings[].x/y` (w/h unchanged; shrink: a building whose
footprint extends outside the new board is REMOVED — no clamping, so no
overlap can be introduced), `roads[].cells` ("x,y" strings; shrink: prune
cells, drop roads left with 0), `placedItems[].gridX/gridY` (shrink: prune),
`players[].gridX/gridY` (shrink: clamp).

**Dropped on resize (all kinds):** `generationOpts` (the recorded options no
longer describe the doc — regenerating would silently revert the growth; the
Regenerate control disappears per the render-only-when-stamped doctrine; the
doc keeps its `seed`) and `fitVersion` (hex: a closed board auto-fits the new
extent on next open; an open board's settle-write re-stamps its own view —
both honest).

**Spell overlays (indoor only lane):** rows in the campaign overlay store carry
`startGridX/startGridY` (GRID coords) + `mapName` slug. Indoor resize shifts
the rows for that slug in `spellOverlayData` (grow: shift; shrink: shift +
drop out-of-bounds) and republishes them through the existing action
vocabulary (a `clear` frame + an `add` frame for the survivors) so mounted
boards converge. Hex/settlement boards have no overlay placement lane.

## Hex growth terrain (the "don't think through the whole world" payoff)

New hexes get generated, seam-blended terrain — deterministic from the doc's
seed + direction + amount (`hexTerrainGenerator.createTerrainNoiseSampler`,
the generator's own octave math, normalized over the NEW board):

1. `elevationMoistureToTerrain(elevation, moisture)` for every new hex
   (the generator's shared tier table — same vocabulary as generated maps).
2. **Seam pass:** new hexes adjacent to the shifted old board adopt the
   dominant old-neighbor terrain (count, alphabetical tie-break) — the
   coastline/edge continues exactly one ring (generated maps' water ring
   widens by one ring; hand-painted edges continue too).
3. **Beach pass over new hexes only:** land adjacent to water → beach. Old
   hexes are NEVER modified. No water-framing on the new outer edge; no new
   rivers/POIs/roads in the strip.

## Server lane

- Pure module `src/services/maps/mapResize.js`: `resizeMapDocument(doc,
  {direction, amount, mode})` → `{mapData}` | `{error}` — ALL validation
  (direction/mode enums, hex-even, bounds, atlas lock, journey gate) + the
  per-kind transform + hex blending. One authority, unit-tested.
- Route `POST /api/campaigns/:campaign/maps/:mapname/resize`
  `{direction, amount, mode}` — GM-only (`refuseUnlessGm` + `write_rejected`
  audit on every refusal, the carve/create lane pattern), loads the stored doc,
  calls the module, runs the existing output guards (outdoor rows/binding/
  terrain-bounds; settlement rows; indoor walls bounds — a firing guard is a
  module bug: loud 500 + console.error, never a silent write), writes,
  publishes `map-data-<campaign>-<slug>` (open boards adopt the geography) and
  — hex only, when the doc carries travelState — a separate
  `map-resized-<campaign>-<slug>` frame carrying the shifted `travelState`
  (a SEPARATE event key on purpose: a `resized` marker inside the map-data
  frame would leak into the settlement loader's baseline and its players-flush
  PUT body → unknown-field 400; every existing SSE handler filters by its own
  key and ignores the new one). Indoor overlay shift + clear/add republish
  happens here too.
- Mounted beside the carve/world-map routes (no POST path collisions).
- `worldAtlas: 'faerun-world'` stamp added by: the carve route, the world-map
  refresh route, and the campaigns-admin seed hook. Registered in
  `MAP_DOC_TOP_LEVEL_KEYS` (else honest saves 400) + hex loader
  `CARRIED_DOC_KEYS` (else autosave drops it). NOT in the erasure-guard set
  (only some docs carry it).
- No success log row (terrain paints/grid edits don't log; refusals audit).
  Campaign lock: inherited from the path-namespace phase-1 middleware.

## Client

- `src/components/common/ResizeControl.jsx` + `ResizeMapModal.jsx` (+ scoped
  CSS): button + modal (Grow/Shrink toggle, 2×2 compass picker, amount input —
  hex step 2/min 2 + the lattice hint, live size preview, computed max),
  shrink stages the shared `DeleteConfirmModal` tier ("Yes, Shrink
  Permanently"), inline errors, success → host toast. Hides itself when
  `worldAtlas` is set (render-only-when-applicable, the Regenerate doctrine).
- `mapsService.resizeMap(campaign, mapName, {direction, amount, mode})`.
- Toolbar wiring: `HexMapToolbar` (replace grid input; keep the
  hexCols×gridSize readout), `MapToolbar`/`MapDocControls` (replace grid
  input; keep floor picker), `SettlementMapToolbar` (add button). GM-gated.
- **Adoption fixes (required — the open board's autosave must converge, not
  revert):**
  - Hex `useHexMapSSESync`: adopt `hexCols` (live gap — it adopts gridSize
    but never hexCols, so a resized board would render stale cols and its next
    autosave would write them back).
  - Hex loader: new `adoptResizedTravelState(ts)` seam (sets `travelStateRef`
    + bumps the save version) fed by the `map-resized-` frame via HexMap —
    without it the 1s-autosave settle writes PRE-resize trip/trail bytes back
    over the resize. Non-resize frames keep the quiet-board zero-PUT contract.
  - Hex loader: `worldAtlas` joins `CARRIED_DOC_KEYS`.
  - Indoor `useSSESync`: adopt `fog`/`paintCells`/`terrain`/`rooms` (present-
    lands law) + merge `gridSize` into mapData (Map3D reads mapData.gridSize).
  - Settlement: `adoptFrame` already replaces the whole doc + baselines —
    converges as-is. ✓

## Supporting change

- `GenerateTerrainModal` floor 30 → **10** ("start small" literally; server
  law is 5..150; 10 rows is the smallest board where the water-frame leaves a
  real interior — `baseResolution` and the frame both want a non-trivial board).

## Cold migration (test-campaign ONLY — production never touched)

Stamp `worldAtlas: 'faerun-world'` on the two existing atlas-derived docs:
`public/campaigns/test-campaign/maps/faerun-overview.json` and
`icewind-dale.json` (carved section). Other campaigns' legacy carved docs stay
unstamped (production data — core rule); re-carving stamps them going forward.

## Known limitations (documented, owner-visible)

- Spell overlays do NOT move for hex/settlement (no such lane exists there);
  indoor overlays DO shift (above).
- Hex boards drift slightly wider than the exact √3/2 square law after
  uniform +N/+N growth (rectangular boards are first-class — the 2:1 overview
  precedent); exact re-derivation would clip the added strip.
- Regenerate disappears after a resize (generationOpts dropped — deliberate).
- No success log row; shrink-while-traveling refused outright (not
  intersection-checked).

## Verification

- Unit: `mapResize.test.js` (geometry per direction/mode, per-kind shift/
  prune/clamp, blending determinism + seam continuity + old-hexes-untouched,
  even/bounds/atlas/journey refusals), `maps.resize.test.js` (gates, audits,
  echoes, publishes, overlay shift), ResizeControl/ResizeMapModal tests,
  adoption tests (hexCols, resize-travelState seam, indoor lanes).
- Update pins on the retired grid inputs (`HexMapToolbar.test.jsx` grid-input
  block, MapToolbar grid-input tests, GenerateTerrainModal floor pins).
- `npm run lint` + `npm test:run` + `node .opencode/plans/no-timers-guard.mjs`.
- Playwright matrix (test-campaign only, captures reviewed frame-by-frame per
  owner ruling 11): small generated map → grow NE (blended terrain, party
  shifted) → shrink w/ confirm → hallway-extends-north dungeon → settlement
  growth → Faerûn overview shows NO Resize button → even-amount refusal →
  visitor tab shows no button.

## Implementation record (2026-12-26 — SHIPPED)

Shipped as designed above, with three deviations made during implementation:

1. **`gridSize` does NOT merge into indoor `mapData` on SSE** (the draft's
   present-lands list). It lives in the separate `gridSize` state slot the 2D
   board reads (the merge tests pin that law); only Map3D reads
   `mapData.gridSize`, and it self-heals on the next remount. The resize-
   critical shifted lanes (fog/paintCells/terrain/rooms + the boolean flags)
   still adopt.
2. **The resize travelState seam rides a SEPARATE SSE event**
   (`map-resized-<campaign>-<slug>`), not a marker inside the `map-data` frame
   — a marker would leak into the settlement loader's baseline and its
   players-flush PUT body (unknown-field 400). Every existing handler filters
   by its own key and ignores the new event.
3. **The modal imports the settlement bounds from `settlementConfig`**
   (single-source-of-truth) rather than re-declaring 20/120; the 5..150
   hex/indoor law stays mirrored as a documented constant.

**Shrink data policy (owner question, 2026-12-26): DELETE, not save.** The
removed strip's content (walls, POIs, terrain, roads, rivers, items,
buildings, trail hexes) is pruned — the JSON keeps only the live board, per
the codebase's prune-on-save doctrine (`pruneRevealedToGrid` /
`pruneWallsToShrunkGrid`) and the no-undo law. Persistent actors (player
tokens, party pin) are CLAMPED back onto the board, never deleted. The shrink
confirm tier names exactly what dies. Regrow is NOT restore: a hex regrow
generates fresh blended terrain and indoor/settlement regrown space is empty
canvas. A separate per-map archive + explicit "restore" lane was offered to
the owner as a feature-sized follow-up; not built (owner has not ruled).

**Verification result (all green):** `npm run lint` clean; `npm test:run`
4105 files / 38485 tests pass; no-timers guard clean. Playwright captures in
`tests/e2e/screenshots/map-resize-2026-12/`: 01 hex small (9×10, new floor-10
generator), 02 resize modal (compass + even-step preview), 03 hex grown NE+10
(19×20, seam-blended terrain, party shifted), 04 Faerûn overview shows NO
Resize button (atlas lock), 05/06/07 dungeon before→grown NE+10 (hallway
extends north), 08/09 settlement before→grown NE+10 (80→90). Test-campaign
carries two demo maps from the visual pass (`Resize Demo`, `Hallway Demo`).
