# Terrain color hexes no longer line up with the border hexes — seam-overlap fill bleeds past the grid outline

### Summary
Owner-reported 2026-12-08: "The terrain color hex no longer lines up with the border hex." Prime suspect is today's AA-seam commit `04fa9fdde`: `TerrainLayer.jsx` now draws every terrain fill tile **oversized about its centre** (`TERRAIN_SEAM_OVERLAP = 1.15`, draw size `HEX_SIZE × 1.15`), while the grid stroke, hover preview, and click mapping stay at nominal `HEX_SIZE`. Internally the overshoot hides under same/neighbouring fills, but at the board's OUTER perimeter there is no neighbour to cover it: each edge hex's colour extends ~15% past the grid border line, so the visible colour region no longer coincides with the bordered hex — a coloured fringe bleeds outside the board outline (and at zigzag top/bottom edges, later-drawn oversized neighbours overpaint shared-edge zones of their neighbours, so an edge hex's colour can read shifted relative to its own border). "No longer" matches the change date — pre-`04fa9fdde` fills were nominal-size and coincided exactly with the border.

### Steps to reproduce
1. Open any outdoor hex board in test-campaign (owner observed on a live board; a small sandbox board or a zoomed-in view makes the fringe easiest to see since the overshoot scales with cell pixel size).
2. Look at the board's outer edge, ideally zoomed in (e.g. 200%+): compare where the terrain COLOUR ends with the grid BORDER line drawn by the grid layer.
3. Observe: the colour extends past the border line (fringe of terrain colour outside the outlined hexes); the colour hex and the border hex no longer coincide.
4. Contrast leg: internally (two adjacent hexes of different terrain) the shared edge still sits at the nominal boundary — the misalignment is a perimeter-face of the overlap mechanism.

### Expected behavior
Terrain colour coincides with the bordered hex everywhere, including the board perimeter: no colour visible outside the grid outline. The AA-seam fix (no dark seam lines between adjacent fills) must be preserved — the acceptance criterion is BOTH seams dead at fit zoom AND the perimeter edge lining up with the border.

### Actual behavior
Fill tiles are `HEX_SIZE × 1.15` about the nominal centre; the perimeter overshoot is uncovered and reads as terrain colour bleeding past the border hexes — the owner perceives the terrain hexes as misaligned with the borders.

### Likely location
**Confident (code-read; live confirmation pending).** `src/components/hex-map/TerrainLayer.jsx`: `TERRAIN_SEAM_OVERLAP = 1.15` + `TERRAIN_DRAW_SIZE = HEX_SIZE * TERRAIN_SEAM_OVERLAP` + `hexToSVGPath(center.x, center.y, TERRAIN_DRAW_SIZE)` (added by `04fa9fdde`). The grid layer (HexGridLayer) still strokes nominal-size hexes.

### Suggested fix
Keep the overlap mechanism (it killed real AA seams — do NOT revert it), but constrain the painted region so nothing renders outside the board outline. Preferred pattern: an SVG `clipPath` (or `clip-path` on the terrain `<g>`) whose shape is the union of the NOMINAL hexes of the board (or the exact board rect the grid border encloses), so oversized tiles are clipped flush at the perimeter while internal overlaps stay. Verify no react-refresh/export pitfalls (TERRAIN_SEAM_OVERLAP is already exported and tested). Check whether the 3D hex scene or any other consumer imports the terrain tile geometry and follows suit (the seam fix was 2D-only per the commit, but confirm).

### Severity
**Minor UX issue, fresh regression.** Display-only, but it visibly contradicts the board outline on every outdoor map the moment the seam commit shipped — owner-flagged same day. Must not regress the seam coverage the commit bought.

## Resolution (2026-12-08, fixer subagent — SUPERSEDES the earlier clipPath resolution, REJECTED by owner twice)

**FIXED — OWNER-ORDERED FULL CONTENT ROLLBACK of `04fa9fdde`.** (The "Expected behavior"/"Suggested fix" sections above predate the owner's follow-up rulings; the seam-preservation criterion there is VOID.)

**Three binding owner rulings (verbatim):**
1. "There should only be a single color terrain within a single hex border" — each grid-bordered hex shows EXACTLY its own terrain colour; no neighbour bleed inside any border, no fringe outside it.
2. "Why is there any overlap — 0 overlap" — overlapping fill tiles are a BANNED mechanism.
3. "I dont care about AA seams" — the cosmetic `04fa9fdde` bought is NOT a requirement; no overlap/clip/stroke workaround may be kept or re-added for it. Faint AA seams are explicitly ACCEPTED.

**Why the first fix was rejected:** the interim mitigation kept `TERRAIN_SEAM_OVERLAP = 1.15` and merely added a perimeter `clipPath` (`TERRAIN_PERIMETER_CLIP_ID` + `<defs>`/`<clipPath>` + `clipPath` attr on the terrain `<g>`). The clip only hid the bleed at the board's OUTER edge — internally, neighbouring oversized tiles still painted a hex's colour across its border into the adjacent hex, violating rulings 1 and 2.

**Final mechanism:** none of the overlap machinery survives. `TerrainLayer.jsx` is restored byte-identical to `git show 04fa9fdde~1:src/components/hex-map/TerrainLayer.jsx` (read-only git-show + redirect — no git checkout/revert/reset/commit was ever run) plus ONE added comment line citing the owner law: tiles draw at nominal `hexToSVGPath(center.x, center.y, HEX_SIZE)`, zero overlap — the grid border and the painted region coincide exactly. `TERRAIN_SEAM_OVERLAP`, `TERRAIN_DRAW_SIZE`, and the entire clipPath machinery are DELETED; grep for `TERRAIN_SEAM_OVERLAP|TERRAIN_DRAW_SIZE|TERRAIN_PERIMETER_CLIP|perimeter-clip` is repo-ZERO across `src/ server/ public/ docs/ .opencode/plans/` (sole exception: this bug file, which records the history). No `shapeRendering` or any other seam workaround was introduced. The 3D scene (`hex3dScene`) builds its own geometry — the seam fix was 2D-only, confirmed, nothing else follows.

**Files changed/deleted (final state):**
- `src/components/hex-map/TerrainLayer.jsx` — full rollback to pre-`04fa9fdde` nominal geometry + one owner-law comment line (verified: `git diff 04fa9fdde~1 -- <path>` shows ONLY the comment).
- `src/components/hex-map/TerrainLayer.test.jsx` — full rollback to pre-`04fa9fdde` nominal-geometry pins (the `dAt` overlap multiplier and the "draws each fill tile oversized … neighbouring tiles overlap" test disappear WITH the rollback); ONE clean owner-law test added on top: every corner sits at the nominal circumradius, adjacent same-row tiles share one edge with zero intrusion (shared-edge x byte-equal, max00 ≤ min10 + ε on every pair), and the module exports only `default` — the banned overlap constant stays dead at the module surface.
- `src/components/hex-map/TerrainLayer.perimeter-clip.test.jsx` — the clipPath fixer's test (pinned a banned mechanism): ABSENT from disk at takeover; deletion confirmed.
- `docs/test-setup-playbook.md` — the two `04fa9fdde`-added bullets rewritten: the dpr-calibrated-overlap residual → an owner-ACCEPTED-seams / zero-overlap-law bullet; the AA-seam forensics recipe's "the fix class is geometric OVERLAP" conclusion amended (attribute and report; never fix terrain fills by enlarging tiles).
- `docs/app-exploration.md` — the historical run-BZ header's banned-symbol mention reworded to record the full rollback (history preserved, symbol grep-zero).

**Verification:**
- Unit: `npx vitest run src/components/hex-map/TerrainLayer.test.jsx` 6/6 green; `npx vitest run src/components/hex-map/` 70 files / 656 tests green; `npm run lint` zero warnings.
- LIVE (test-campaign ONLY, own dev pair `CAMPAIGN_LOCK=test-campaign` on :80/:5173 — lock env and Vite-from-disk freshness both proven, served module carries the owner-law comment and zero overlap/clip tokens): 5×5 sandbox `Fix Terrain Sbx` (forest `2,1` beside desert `3,1`, desert `1,0` on the top perimeter, water `0,4` on the left/bottom perimeter). DOM oracle: forest tile max-x == desert tile min-x BYTE-IDENTICAL (`155.88457268119893`) — tiles TOUCH, never overlap; `g.terrain-layer` carries no clipPath/shapeRendering attributes. Screenshot pixel probes (`getScreenCTM`-derived points, pure-Python PNG decode): 2px AND 4px INSIDE the border on each side of the internal forest↔desert edge read EXACTLY that hex's own fill — forest `rgb(59,118,72)` / desert `rgb(230,211,161)`, byte-equal to the DOM fill attributes, zero neighbour-bleed band inside either border; 2px AND 4px OUTSIDE the top/left/bottom/right board perimeter vertices all read background `rgb(0,0,0)` — no colour fringe. Sanity legs: Paint-armed hover preview (`hex-cursor-crosshair`) centres 0.00px on the hovered hex (4,2); trusted paint click commits `terrain["4,3"]:"plains"` to the doc via the normal debounced PUT. Console: 0 errors / 0 warnings. Faint AA hairlines at exact edges remain per ruling 3 — accepted by the owner; colour is judged 1–2px inside the border, never on the hairline.
- Closeout: browser closed BEFORE the clears; sandbox map + two foreign sandbox maps (`qa-big-sbx`, `qa-colour-sbx`) deleted (maps back to the 7-file baseline); admin clears GET-verified change-data `{}` + log `[]` + store files ABSENT; dev pair killed by PID, :80/:5173/:5174 dark, no respawn.
