# River branching hexes dropped by orderHexPath — 3D loses tributary geometry entirely, census undercounts

### Summary
`orderHexPath` walks a hex chain from one endpoint taking `nexts[0]`, so any BRANCHING river chain (a junction with ≥3 in-chain neighbors — a tributary) loses every hex beyond the junction from its return value. On Faerûn's overview that is **61 of 234 unique river hexes across 3 chains (26% of the network)**: the hex-3D scene builds its river tubes from the truncated array, so tributaries render as NOTHING and `__hexmap3d.census.riverHexes` reports 173 instead of 234; the 2D RiverLayer compensates partially (per-hex fill circles cover all hexes) but its winding STROKE also follows only the spine, so branch hexes render as disconnected dots. PRE-EXISTING (the BQ-era 2026-12-07 census also read 173) — surfaced by the 2026-12-08 hex-offset conversion re-derivation, not caused by it.

### Steps to reproduce
1. In test-campaign, open the `Faerûn — World Map` board (outdoor, 116×87 offset).
2. Read the doc: `GET /api/campaigns/test-campaign/maps/faerun-overview` → `rivers` = 249 `"col,row"` keys (234 unique, 15 duplicates), all inside the board window.
3. Run the app's own chain walk on those keys (Node or in-page): `chainRiverHexes(rivers, 116, 87)` from `src/components/hex-map/HexMap3D/hex3dScene.js` → 13 chains whose RAW members sum to 234.
4. Compare with `orderHexPath(chain)` per chain: 3 chains shrink — `45→24`, `57→35`, `32→14` (61 hexes lost). The other 10 chains are lossless (control).
5. `View map in 3D` → `window.__hexmap3d.census` → `riverHexes: 173` (≠ 234) while `rivers: 13` (mesh count) and every other census key matches the doc.
6. 2D visual: zoom into the largest lost branch (hexes around col 79–84, rows 54–60; e.g. `84,58 83,59 82,59 82,60 81,60 80,60 79,60`) — the river fills (small blue circles) appear but no stroke connects them to the river line.

### Expected behavior
A river chain with tributaries renders its whole connected network: either the chain is decomposed into multiple linear segments (one per branch, e.g. split at junctions — DFS-edge walk or per-branch segmentation), or the renderer draws every chain edge. The census should count the river hexes actually built (or honestly report the doc's river-hex count).

### Actual behavior
`orderHexPath` (`src/services/maps/hexMapUtils.js:428-464`) builds the adjacency map, picks `ends[0]`, then walks `adj[current].filter(k => !visited.has(k))` taking `nexts[0]` — a single-spine walk. Branch hexes beyond a junction are never visited and silently disappear from the returned array. Consumers:
- `hex3dScene._buildRivers` (`src/components/hex-map/HexMap3D/hex3dScene.js:897-926`): `this._riverHexes = chains.reduce(...)` counts POST-`orderHexPath` lengths (173), and `const pts = chain.map(...)` builds TubeGeometry from the SAME truncated array — 61 hexes get no 3D geometry at all.
- `RiverLayer.buildRiverGraphics` (`src/components/hex-map/RiverLayer.jsx:54-93`): `const ordered = orderHexPath(chain)` feeds `buildWindingPathDescriptor` (stroke = spine only), while the fill loop iterates the FULL `chain` — hence disconnected dot tributaries in 2D.

### Likely location
**Confident (code-read + live-proved both legs).** `src/services/maps/hexMapUtils.js` `orderHexPath` :428 (the `nexts[0]` single-spine walk at :459-460), consumed by `src/components/hex-map/HexMap3D/hex3dScene.js` `_buildRivers` :897 and `src/components/hex-map/RiverLayer.jsx` `buildRiverGraphics` :54. The OOM fix comment at :447-451 explains WHY the visited-set walk exists (cyclic chains) — the fix for branching must keep that guard.

### Suggested fix
Keep the cycle guard; replace the single-spine walk with an edge-complete decomposition: for each chain, walk DFS/BFS and emit one polyline per junction-to-junction / endpoint-to-endpoint path (or simply group chain edges into segments and render each as its own winding path/tube). Minimal alternative that fixes the visible breakage without touching `orderHexPath`'s contract: have `_buildRivers` and `RiverLayer` build strokes from the RAW chain edges (every in-chain neighbor pair) instead of the ordered spine — `orderHexPath` stays a linearization utility for callers that truly need one line (travel path uses `findHexPath`/`orderHexPath` on non-branching routes, unaffected). Decide census semantics in the same pass (count built hexes, or doc hexes). Note `hexMapUtils.test.js` T17b pins the OOM guard — any rewrite must keep a cyclic-chain case green.

### Severity
**Minor (rendering fidelity + census honesty).** No state corruption; the data is intact and the 2D fills partially mask it. But a quarter of the river network is invisible in 3D and dotted-disconnected in 2D, and the dev census understates the river hexes by 26% — anyone testing against the census chases a phantom. Pre-existing, so not a conversion regression.
