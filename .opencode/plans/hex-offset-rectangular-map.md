# Hex map conversion — axial (parallelogram) → offset (rectangle / square)

**Status: APPROVED — owner decisions resolved 2026-12-08 (§5 = option C, §12). The §13
prompt is the handoff for the implementation session.**

**Owner directive 2026-12-08 (live ride, post-implementation): the Faerûn overview's
excess EAST water is cropped out — `padToTwoByOne` is REMOVED from the generator and the
overview regenerates at the plate's true sampled extent (116×87 @ 24 mi/hex), copied
verbatim into all five campaigns. §5=C's "overview keeps its 2:1 aspect" is SUPERSEDED
for the east pad: the pad was uncharted sea, never geography, and read as a dead band a
third of the board wide. Sanity anchors still pass (lattice distances unchanged).**

Related: `.opencode/plans/faerun-world-map.md` (the atlas + carve architecture this
change must not break).

---

## 1. Problem

Outdoor hex maps render as a **parallelogram** (slanted left/right edges) instead of a
rectangle. Consequences the owner hit, in order:

- The parallelogram does not fill the rectangular map canvas — dead triangular corners.
- A water-colored "map sheet" band-aid (`hexSheetBounds` / `.hex-map-sheet`, added in
  commit `599cfde0b` "Outdoor map cleanup") was put behind the terrain to make the slant
  read as a rectangle. It shows **fake water** in the corners the parallelogram never
  reaches, and its rectangular edge is visible against the dark `#222` canvas surround
  (the original "make the canvas background match the component" request).
- Boards were made **2:1** (cols = 2×rows) hoping that starting zoomed-in and letting the
  canvas clip the slant would make it look rectangular — but that **hides data in the
  upper-left / lower-right corners**, and only works if nothing important sits there.

**Owner goal (2026-12-08):** a **rectangular hex map** like the indoor maps, with the
**Faerûn world map staying geographically accurate** and **newly generated maps square**.
Owner has authorized losing some edge POIs on non-Faerûn maps given a justified plan, and
has authorized trimming sides with no POIs.

## 2. Root cause (why it is a parallelogram)

Maps are stored and rendered in **axial coordinates** `(q, r)`. `hexToPixel`
(`src/services/maps/hexMapUtils.js:53`):

```
x = size·√3·(q + r/2)
y = size·1.5·r
```

The `r/2` term shifts every row half a hex to the right of the row above it. Over `H`
rows that offset **accumulates** (row `H-1` sits `(H-1)/2` hexes right of row 0), which is
exactly the parallelogram slant. This is inherent to axial coordinates — it is **not a
bug**, and no CSS, background, or projection tweak removes it. The water sheet and the 2:1
shape were both workarounds for it.

**Offset coordinates (odd-r)** remove the accumulation: even rows sit at `col·w`, odd rows
at `(col + 0.5)·w` — an *alternating*, not cumulative, offset. The result is a **rectangle**
(with a harmless half-hex zigzag on the left/right edges). The codebase already contains the
conversion and it is golden-tested:

- `getHexCenterFromOffset(col, row, size)` — `src/services/maps/hexMapUtils.js:246`
- golden values in `src/services/maps/hexMapUtils.test.js` T11 (lines ~276–286).

## 3. Solution: switch storage + rendering to offset coordinates

**Key principle — the hex lattice and its adjacency do not change.** Axial and offset are
two *labelings* of the same infinite hex lattice. What changes:

1. the **rendering projection** (parallelogram → rectangle),
2. the **coordinate labels** stored in map JSON,
3. which grid-index neighbors are "next" (offset neighbor sets differ from axial as
   *indices*), while the physical lattice adjacency is identical.

Travel distance and neighbor-connected paths stay correct as long as the same lattice
adjacency is used.

### Architecture decision — keep axial math for game logic

Axial `hexNeighbors` / `hexDistance` / `hexRound` / `findHexPath` are clean (constant
neighbor offsets, one-line distance, cube-round) and heavily tested. Offset neighbor math
is parity-dependent and error-prone. So:

- **Store** outdoor maps with offset keys (`col,row`).
- **Render** with offset→pixel (rectangle).
- **Game logic** (neighbors, distance, pathfinding, travel, river/road chains) converts
  offset→axial, runs the existing axial math, and converts results back to offset.

Conversion (odd-r, pointy-top) — the exact inverses embedded in `getHexCenterFromOffset`:

```
offset→axial:  q = col − (row − (row & 1)) / 2 ;  r = row
axial→offset:  col = q + (r − (r & 1)) / 2    ;  row = r
```

Add a **round-trip identity unit test** (`offset→axial→offset` and back) as the safety net
for every conversion seam — a wrong conversion breaks travel *silently*.

## 4. Critical migration insight + owner migration policy

**A pure axial→offset relabel keeps every hex at the same lattice position**, so the map
still renders as a parallelogram *if you convert the keys*. To actually get a rectangle,
the stored key **values** must be re-interpreted as offset (the terrain grid stays, the
projection changes) or the data regenerated. This has hard consequences.

**Owner migration policy (Q2, revised 2026-12-08):** *every* campaign hex map is migrated —
**none are discarded**. For **every campaign map EXCEPT the Faerûn world map**, keep only the
**center square**: **crop the left and right sides until a square remains**. The retained
center window's terrain + POIs are kept; edge content outside the crop is dropped (the owner
has authorized losing edge POIs). The **Faerûn world map is the exception — it regenerates
from the original source** (the reference plate) and keeps its aspect. Within a retained
map, a GM may **move** a POI but never **re-create** one; the crop only drops POIs that fall
outside the retained center square. Derived rivers/roads are recomputed with offset adjacency
from the preserved terrain where the crop/re-label would break their continuity. **AI terrain
design** remains available as an owner/GM tool for a fresh realistic-terrain pass (Q2) —
optional, not a forced migration step.

> **Extent note:** every existing campaign board is 2:1 (cols = 2×rows). Cropping a 2:1 board
> to the §5 square target (cols ≈ 0.866×rows) keeps only ~43% of its width — a deliberately
> aggressive trim the owner accepted. The implementation should center the crop window and,
> where cheap, bias it to retain POI-dense columns; never silently drop a POI that a smarter
> window would have kept.

Per-map-type consequences:

- **Faerûn world map** — its terrain was sampled from the reference plate at **axial** hex
  centers. Re-labeling the keys as offset moves every hex off its plate position →
  **geographic accuracy is destroyed**. It **must be regenerated** with the offset projection
  (re-sample the plate at offset centers) and **keeps its current aspect** (§5). Its POIs come
  from the gazetteer (`markers.json`), so regeneration preserves them. See §6.
- **All other existing campaign maps (carved sections, generated, hand-authored)** —
  **reinterpret** the keys as offset (NOT convert — converting keeps the parallelogram; see
  the insight above), which unshears the board into a rectangle; then **crop the left/right
  columns to a square central window**, keep that window's terrain + POIs, and re-base the
  keys 0-based. Render it square. Edge content outside the crop is dropped. **River/road
  continuity:** axial-adjacent chain steps are not all offset-adjacent, so recomputed chains
  are required — rivers via `generateRiversFromTerrain` (terrain-only); roads have no stored
  waypoints, so a road that becomes discontinuous after re-interpretation must be re-traced
  or dropped (flag to the owner; roads are not POIs).
- **Newly generated maps + newly carved sections** — **square** dimensions per §5=C. Carve
  POIs are remapped into the square window (moved, never re-created).
- **AI terrain redesign (optional, Q2)** — an owner/GM pass to lay fresh realistic terrain
  under preserved POIs for any map the owner wants re-shaped.

## 5. The square-dimension question — RESOLVED: option C (owner, 2026-12-08)

The engine enforces **cols = 2 × rows** via `GRID_COLS_MULTIPLIER = 2`
(`src/config/outdoorConfig.js:4`), baked into the generator
(`hexTerrainGenerator.js:11,72`), loader (`useMapLoader.js:107`), `HexMap.jsx:307`, the
toolbar hint, the carve lane (`maps.js:1135`), and Faerûn padding
(`generate-faerun-world-map.mjs` `padToTwoByOne`).

For a **square** rendered map (pointy-top): width ≈ `cols·√3·size`, height ≈
`1.5·rows·size` ⇒ **rows ≈ 1.155 × cols** — the inverse of today's 2:1.

**RESOLVED — option C, with the crop refinement (Q2 revised).** Newly generated campaign
maps and newly carved sections use square dimensions (rows ≈ 1.155 × cols). **Existing
campaign maps are cropped left/right to a square center** (§4) — they become square by
trimming the sides, not by keeping the 2:1 shape. The **Faerûn overview keeps its existing
aspect** (2:1 padded) and regenerates from the plate, so the lore-accurate geography is never
cropped — accuracy wins for the one map the owner called special.

## 6. Faerûn world map — HIGH RISK

`scripts/generate-faerun-world-map.mjs` rasterizes the vendored plate
(`scripts/data/faerun/sword-coast.webp`) onto an **axial** grid:

- `hexCenterMiles(q, r, mi)` = `(mi·(q + r/2), mi·0.866·r)` — axial.
- `rasterizeTerrain` samples the plate at each **axial** hex center (`classifyTerrain`).
- `pixelToHex`, `hexLine` (cube-lerp), `hexDistanceMiles` — axial.
- `padToTwoByOne` pads the east with water to force 2:1 (KEEP — overview stays 2:1 per §5=C).
- **Sanity anchors** (`SANITY_ANCHORS`: Waterdeep↔Baldur's Gate 540 mi, Waterdeep↔
  Neverwinter 330 mi, Neverwinter↔Port Llast 35 mi) **fail the build** (`process.exitCode
  = 1`) if emitted geometry drifts >10% from canon.

**Changes required:**

1. Sample the plate at **offset** hex centers (new `hexCenterMilesOffset(col,row,mi)` or
   convert the axial center).
2. Recompute `pixelToHex` for offset (the inverse of the new projection).
3. Road/river chains (`hexLine`, `traceChain`) — cube-lerp is lattice-based and should be
   orientation-agnostic, but **verify** the chains stay neighbor-contiguous.
4. Recompute sanity anchors with offset distance (or convert to axial before measuring).
5. Keep `padToTwoByOne` (overview aspect unchanged per §5=C).
6. **Re-run and verify:** anchors pass; `--preview` PNG eyeballed against
   `sword-coast-sm.webp`; POI positions match `markers.json`.

**The anchors are the safety net — they MUST pass.** If offset sampling drifts the canon
distances, adjust the projection/rounding until they hold. This is the riskiest part of the
whole change.

## 7. Touchpoint inventory (everything that assumes axial)

**Core math — `src/services/maps/hexMapUtils.js`:**
- `hexToPixel` / `pixelToHex` / `pixelToHexSnapped` — rendering + click/hover mapping.
- `getHexCenterFromOffset` — already exists; becomes the primary projection.
- `hexNeighbors` / `hexDistance` / `hexRound` / `findHexPath` / `orderHexPath` — keep axial;
  add offset↔axial conversion wrappers at the seams.
- `getAllHexes(width, height)` — enumerates the grid for the generator + 3D; must enumerate
  offset cells.
- `buildWindingPathDescriptor` / `windingOffset` — river/road curves (use `hexToPixel`).

**Rendering layers (all call `hexToPixel`):**
- `TerrainLayer.jsx`, `HexGridLayer.jsx`, `POILayer.jsx`, `RiverLayer.jsx`,
  `TravelPathLayer.jsx`, `PartyMarkerLayer.jsx`, `POIContextMenu.jsx`, `HexMap.jsx` (hover
  highlight, line ~61).
- `HexMap3D/hex3dScene.js` — 3D world units are SVG pixels 1:1 via `hexToPixel`
  (`collectRelief`, `chainRiverHexes`, `_world`).
- `src/services/maps/dressPreview.js` — AI-dress hex geometry (`hexDressGeometry`).

**Hooks / view math:**
- `useHexHover.js` (`pixelToHexSnapped` → click/hover).
- `useMapLoader.js` (`hexCols = gridSize × GRID_COLS_MULTIPLIER`; party-position seeding).
- `useZoomPan.js` + `src/services/maps/hexViewMath.js` — `hexGridPixelBounds` /
  `fitHexView` / `clampHexPan` / `hexSheetBounds` all assume the parallelogram's
  axis-aligned box; rectangle bounds differ and must be recomputed.

**Generation:**
- `src/services/maps/hexTerrainGenerator.js` (`hexCols = gridSize×2`; axial adjacency for
  `applyBeaches` / `fillLakes` / `generateRivers` / `traceRiver`).
- `scripts/generate-faerun-world-map.mjs` (§6).

**Server:**
- `server/routes/maps.js` — carve lane (`cols = rows × GRID_COLS_MULTIPLIER`,
  `carveAtlasWindow` re-keys terrain/pois/roads/rivers into a local 0-based window).
- `server/services/ai/authoring/applyMaps.js` — documents "gridSize N spans q 0..2N-1".

**Config:**
- `src/config/outdoorConfig.js` — `GRID_COLS_MULTIPLIER`, `HEX_SIZE`.

**Data to migrate (COLD disk, server stopped):**
- `public/data/world-maps/faerun-world.json`, `faerun-overview.json`,
  `faerun-sections.json` — regenerate.
- `public/campaigns/*/maps/*.json` — every outdoor map per §4: the Faerûn world map
  regenerates; **all others are cropped left/right to a square center** (keep the window's
  terrain + POIs, re-key to offset, drop edge content). Note the faerun-world-map plan
  sanctioned writing Faerûn files into production campaigns (Frostfall, Testing G1/G2/G3) —
  re-confirm that scope still holds for this migration.

**Tests whose golden values will change:**
- `hexMapUtils.test.js`, `hexViewMath.test.js`, `hexTerrainGenerator.test.js`,
  `generate-faerun-world-map.test.js`, every layer test (`TerrainLayer`, `POILayer`,
  `RiverLayer`, `TravelPathLayer`, `PartyMarkerLayer`, `HexGridLayer`), `useHexHover`,
  `useMapLoader.*`, `useZoomPan`, `hex3dScene.census`, plus the carve server tests.

## 8. Water-sheet removal + canvas surround (the original cosmetic ask)

Once the map is rectangular:
- Remove `hexSheetBounds` (`hexViewMath.js`), the `.hex-map-sheet` `<rect>` (`HexMap.jsx`
  ~line 903), and the `.hex-map-sheet` CSS (`HexMap.css` ~line 143).
- The rectangular map fills the canvas — no fake water, no visible sheet edge.
- **Canvas surround (Q3, owner 2026-12-08):** set the hex-map canvas/SVG background
  (`.hex-svg`, currently `var(--background-color-card)`) to **match the parent container's
  background** so **no canvas border/seam is visible**. Identify the parent in implementation
  (the map view's content wrapper that contains `.hex-map`) and use the matching CSS
  variable; the surround must be invisible against it in **both** themes. This closes the
  owner's original "canvas background matches the component" request.

## 9. Implementation phases

**Phase 0 — baseline.** Decisions are resolved (§5=C, §12). Capture baseline Playwright
screenshots of the current parallelogram + fake water (before/after reference).

**Phase 1 — offset coordinate core.** Add offset↔axial conversion + offset projection in
`hexMapUtils.js`; switch rendering layers + click/hover to offset; keep axial game logic via
conversion; recompute `hexViewMath` for rectangle bounds; update `hexTerrainGenerator` to
emit offset + offset adjacency. New conversion round-trip tests; update existing goldens.

**Phase 2 — Faerûn regeneration + crop-migrate every other campaign map.** Update the
generator for offset sampling; regenerate atlas/overview/sections (**sanity anchors must
pass**; `--preview` QA against the plate). For every existing campaign outdoor map **except**
the Faerûn world map: crop left/right to a square center on cold disk (keep the window's
terrain + POIs, re-key to offset, drop edge content; recompute rivers/roads where needed).

**Phase 3 — square dimensions for NEW maps (§5=C).** Change the dimension relationship for
newly generated + newly carved maps (rows ≈ 1.155 × cols); update generator, carve lane,
toolbar hint, loader. (Existing campaign maps were already cropped to square in Phase 2.)

**Phase 4 — water-sheet removal + canvas surround matching parent (§8).**

**Phase 5 — verification (§10) + full gates.**

## 10. Playwright visual verification — REQUIRED (owner directive)

The owner explicitly requires visual confirmation that the result is rectangular and Faerûn
stays accurate. Use Playwright MCP against **test-campaign only**.

**Before any code change — baseline:**
1. Boot the dev pair (`npm run dev`, background). Navigate to `http://localhost:5173`,
   select **test-campaign**, and **verify the header reads `test-campaign`** before any
   action.
2. Open an outdoor map (Faerûn overview). Screenshot → record the parallelogram + fake-water
   baseline.
3. Open a carved section (Icewind Dale / Sword Coast). Screenshot.

**After implementation — verify each:**
4. An outdoor map renders as a **rectangle** — no slanted left/right edges. Screenshot and
   compare against the baseline.
5. **No fake water** in the corners; the map fills the canvas; **no visible canvas border**
   (surround matches the parent container, §8/Q3). This is the owner's original ask.
6. **Faerûn overview is geographically recognizable** — Sword Coast on the west, Trackless
   Sea / Moonshae, the Spine of the World to the north. Eyeball against
   `scripts/data/faerun/sword-coast-sm.webp`.
7. **POIs sit at correct positions** (coastal cities on the coast, etc.); zoom-gated labels
   still work; **every POI inside a retained map's center square survived** the crop (§4/Q2).
8. **Travel path renders continuously** (no jumps) between two chosen points; rivers and
   roads are neighbor-contiguous.
9. **Click/hover maps correctly** — the highlighted hex matches the cursor position.
10. **3D view** renders (recommended, not blocking).
11. A **newly generated** map is ~1:1 (square) per §5=C; the Faerûn overview keeps its
    aspect.
12. Restore the baseline exactly per `docs/app-exploration.md` (change-data + log cleared,
    data pins byte-exact, `git status --porcelain public/` empty, ports dark).

**Functional gates run alongside:** `npm run lint` (zero warnings) → targeted vitest → full
`npm run test:run` once → `node .opencode/plans/no-timers-guard.mjs` if any timer is touched.

## 11. AGENTS.md constraints (mandatory)

- **Cold-disk migration:** stop the server before rewriting any map JSON. No compat shims.
- **No backward compatibility:** exactly one canonical shape (offset). Do NOT keep axial as
  a fallback / dual-reader / "legacy row" leniency. Migrate `public/campaigns/**` and
  `public/data/world-maps/**` **in the same change**, then delete the axial branch.
- **Data authority:** the map JSON is canonical; code follows the corrected data.
- **Campaign lockdown:** `test-campaign` only for live testing. (Faerûn writes into
  production campaigns were sanctioned in `faerun-world-map.md` — re-confirm scope.)
- **Plan files** only in `.opencode/plans/`. **Read-only git.** One subagent at a time.

## 12. Decisions — RESOLVED by owner 2026-12-08

1. **Square vs Faerûn aspect (§5):** **option C** — newly generated + newly carved maps are
   square; the Faerûn overview keeps its aspect (accuracy wins).
2. **Existing campaign maps (§4, Q2 revised):** for **every campaign map EXCEPT the Faerûn
   world map**, **crop left/right to a square center** — keep that window's terrain + POIs,
   drop edge content (owner-authorized). The Faerûn world map regenerates from the plate and
   keeps its aspect. POIs are moved by a GM, never re-created. AI terrain redesign is an
   optional follow-up.
3. **Canvas surround (§8):** **match the parent container background** so no canvas border
   is visible (both themes).

**Remaining risks (unchanged):**
- **Faerûn accuracy (HIGH):** offset sampling must keep the sanity anchors passing.
  Mitigation: anchors + `--preview` QA; iterate until canon distances hold.
- **Golden-test churn (MEDIUM):** many tests pin axial pixel values; they all change. Budget
  for test updates.
- **3D scene (MEDIUM):** `hex3dScene.js` maps SVG pixels → world units; must follow the new
  projection or the diorama breaks.
- **View math (MEDIUM):** `hexViewMath` bounds/fit/clamp assume the parallelogram's box;
  rectangle bounds differ — recompute and re-golden.
- **Silent adjacency bugs (MEDIUM):** an exact offset↔axial conversion is load-bearing for
  travel. Mitigation: round-trip identity tests at every seam.

---

## 13. Next-session prompt (paste into a fresh session)

```
You are implementing a major architectural change in the D&D Campaign Suite repo
(React 19 + Express 5, plain JS, server-first state): converting outdoor hex maps
from AXIAL coordinates (parallelogram) to OFFSET coordinates (rectangle), with newly
generated maps SQUARE, per the plan at `.opencode/plans/hex-offset-rectangular-map.md`.

The owner decisions are ALREADY RESOLVED in §5 and §12 of the plan — do NOT re-litigate
them. In short: (C) new generated/carved maps are square and the Faerûn overview keeps its
aspect; (Q2) for EVERY campaign map EXCEPT the Faerûn world map, **crop the left/right sides
to a square center** — keep that window's terrain + POIs, drop the edge content (a GM may
move a POI, never re-create one); the Faerûn world map **regenerates from the plate**; AI
terrain redesign is an optional follow-up; (Q3) the canvas surround must match the parent
container background so no border is visible.

READ FIRST, in this order:
1. `AGENTS.md` — mandatory rules: campaign lockdown (test-campaign only), NO
   backward-compat shims, cold-disk migration, server-first state, plan files ONLY in
   `.opencode/plans/`, read-only git, no game timers.
2. `.opencode/plans/hex-offset-rectangular-map.md` — THE PLAN TO EXECUTE. Study §3
   (architecture: offset storage/render, axial game logic via conversion), §4 (re-labeling
   vs regeneration; the owner migration policy), §5 (option C), §6 (Faerûn regeneration —
   HIGH RISK), §10 (Playwright verification).
3. `.opencode/plans/faerun-world-map.md` — the atlas + carve architecture you must not
   break.
4. `docs/app-exploration.md` — live-verification laws + the baseline-restore procedure.
5. Key source: `src/services/maps/hexMapUtils.js`, `hexViewMath.js`,
   `hexTerrainGenerator.js`, `scripts/generate-faerun-world-map.mjs`,
   `server/routes/maps.js` (carve lane), `src/config/outdoorConfig.js`.

IMPLEMENT in phases (§9): Phase 1 offset core → Phase 2 Faerûn regeneration (sanity anchors
MUST pass) + crop-migrate every other existing campaign map to a square center (keep the
window's terrain + POIs) → Phase 3 square dimensions for NEW maps → Phase 4 water-sheet
removal + canvas surround matching the parent → Phase 5 verification.

NON-NEGOTIABLES:
- Faerûn sanity anchors (canon distances) must pass after regeneration; eyeball the
  `--preview` PNG against `scripts/data/faerun/sword-coast-sm.webp`.
- POIs inside a retained map's center square are preserved; GMs move POIs, never re-create
  them. Edge POIs outside a cropped map's center square are dropped (owner-authorized).
- Cold-disk migration (server stopped) for ALL map JSON; leave NO axial fallback in code
  (one canonical offset shape).
- `test-campaign` only for live work; verify the header reads `test-campaign` before any
  action; restore the baseline byte-exact at session end.
- Ship gates: `npm run lint` (zero warnings) → targeted vitest → full `npm run test:run`
  once → a LIVE Playwright walkthrough WITH SCREENSHOTS verifying the rectangular shape,
  no fake water, no visible canvas border, Faerûn recognizable, POIs preserved, and
  travel/POI continuity (plan §10). Functional alone is not done — it must LOOK
  rectangular with a seamless surround.
- No git write commands; never touch a campaign but test-campaign (Faerûn production-campaign
  writes were sanctioned in faerun-world-map.md — re-confirm scope); one subagent at a time.
- If you hit a genuine ambiguity the plan does not cover, ask the owner; otherwise proceed.

DEFINITION OF DONE: outdoor maps render rectangular with a seamless surround, new AND
cropped existing campaign maps are square (Faerûn keeps its aspect), Faerûn accurate with
anchors green, retained-map POIs preserved, the water sheet gone, all tests green, Playwright
screenshots confirm the visual result, and the app baseline restored byte-exact.
```
