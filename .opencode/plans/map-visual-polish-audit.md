# Phase 0 Audit — Map Visual Polish (map-visual-polish.md)

**Status:** COMPLETE — awaiting owner approval of the improve/replace list (the Phase 0 gate)
**Run:** 2026-12-09 · orchestrator session · dev pair (`CAMPAIGN_LOCK=test-campaign`, :80 API + :5173 Vite)
**Evidence:** 41 screenshots in `tests/e2e/screenshots/visual-audit-2026-12/` (git-ignored via `.gitignore:16`)
**Board used:** `visual-audit-board` (NEW fixture, test-campaign): 35×40 hex @ 6 mi/hex, all 9 terrain types in bands + a lake, all 9 POI types, 40-hex contiguous river, 13-hex city↔settlement road. Plus existing `item-showcase` (indoor, 23 furniture types), `icewind-dale` (130×150 carved atlas section, read-only), visitor LAN tab, phone-width viewport, light theme.

## How each leg was captured

- 2D close-ups: SVG `viewBox` set directly per POI center (app hex math, `hexToPixel`), screenshot, no app-state writes.
- Weather ×9: whole-doc PUT of each `WEATHER_EFFECTS` row; mounted board adopted live via `map-data-*` SSE (no reloads).
- 3D: toolbar 3D toggle, WebGL canvas, keyboard camera.
- Visitor: isolated-context tab on the LAN origin (`http://100.92.171.80:5173`) — honest visitor Host header.
- Themes: Admin → Appearance toggle (`data-theme` on body). Phone: 390×844 viewport.

## Verdict table

Legend: **KEEP** = already good, no work · **IMPROVE** = work needed, asset concept stays · **REPLACE** = new art needed (owner pick)

### Outdoor 2D — terrain, water, roads

| Asset | Verdict | Evidence / rationale |
|---|---|---|
| Terrain hexes (all 9) | **IMPROVE** | Flat monochrome fills; four green families (hills/forest/plains/swamp) read alike at a glance; mountains muddy olive; hard band seams; hex strokes read as wireframe at close zoom. `01`, `02-*`, `03-band-transition` |
| Per-hex color variation | **IMPROVE** | Exists (seeded) but too subtle to break the mosaic flatness. `01` |
| Hex-edge blending | **IMPROVE (new)** | No transition between different terrains — every boundary is a hard seam. `03-*` |
| Roads | **KEEP** | Smooth bezier + dashed centerline + clean POI junctions; the best-looking 2D element. `02-settlement`, `02-city`, `03-road-plains` |
| Rivers | **IMPROVE** | Uniform thin line; translucent "node dots" on every river hex read as stains; no width/flow variation; no bridge/ford at road crossings. `03-river-mid`, `02-hazard` |
| Lakes / sea | **IMPROVE** | Flat hard-edged blue hexes; no shoreline blend, beach ring, or depth gradient; sea is noise-free flat blue. `03-lake`, `40-icewind-fit` |

### Outdoor 2D — POI sprites (`public/images/pois/*.png`)

| Sprite | Verdict | Evidence / rationale |
|---|---|---|
| city | **KEEP** (minor) | Walls/towers/roofs silhouette reads instantly; road junction good. Decal edge still hard. `02-city` |
| settlement | **KEEP** (minor) | Buildings + fence + road connection read well. `02-settlement` |
| naturalWonder | **KEEP** (minor) | Waterfall + boulder pool is the most characterful sprite; slight color kinship with tundra terrain. `02-naturalWonder` |
| loreSite | **KEEP** (minor) | Stone ring + crystal accent reads; decal blending only. `02-loreSite` |
| tower | **IMPROVE** | Drab; purple roof reads oddly for a mountain watchtower; low contrast vs terrain. `02-tower` |
| landmark | **IMPROVE** | Plain gray obelisk; needs rune glow / weathering / base blend. `02-landmark` |
| dungeon | **IMPROVE** | Too dark and muddy against dark forest terrain; entrance illegible at a glance. `02-dungeon` |
| camp | **IMPROVE** or **REPLACE** | Generic tent+fire; an "Oasis Camp" with zero oasis elements on flat tan. Owner pick: improve art vs replace with true oasis scene. `02-camp` |
| hazard | **IMPROVE** or **REPLACE** | Reads as a garden pond, not a threat; hazard identity (dark water, dead trees, miasma) missing. Owner pick. `02-hazard` |

**Shared sprite defects (all 9):** hard-edged elliptical ground decal reads as a sticker pasted on hex terrain; no contact shadow; several sprites sit low-contrast on mid-tone terrain.

### Outdoor 2D — weather overlays (`WeatherOverlay.jsx`)

| Condition | Verdict | Rationale |
|---|---|---|
| clear | **KEEP** | No overlay by design (DOM probe: 0 overlay elements). |
| cloudy | **KEEP** | Cloud-shadow family (judged via mist/wind family + DOM probe; visual skipped). |
| fog | **KEEP** (minor) | Haze wash + contrast drop = correct semantics; patches slightly uniform. `04-fog` |
| mist | **KEEP** (minor) | Lighter fog family; reads well. `04-mist` |
| rain | **IMPROVE** | Streaks sparse and faint; darkening subtle. `04-rain` |
| storm | **IMPROVE** | Darkening good; reuses rain's thin streaks; lightning flash not legible in frame. `04-storm` |
| wind | **IMPROVE** | Horizontal streaks too faint/sparse to register as wind. `04-wind` |
| snow | **IMPROVE** | Plain white circles; no drift, streaking, or accumulation hint. `04-snow` |
| extreme | **IMPROVE** | **No blizzard/sandstorm language at all** — a faint wash identical to light fog; needs its own particles + strong tint. `04-extreme` |

### Hex 3D (`HexMap3D/`)

| Asset | Verdict | Rationale |
|---|---|---|
| Diorama overall | **KEEP** (strong) | Extruded bands with gradient blending, tree/rock decoration density, river ribbon, POI miniatures — already table-ready and *better than 2D*. The 2D pass should borrow this language. `05-hex3d-default` |
| Sky / atmosphere | **IMPROVE** | Flat light-blue sky, black void beyond the board skirt. `05` |
| Board skirt (extrusion sides) | **IMPROVE** | Very dark flat slab; reads as a hole under the board. `05`, `08` |
| Top-down river | **IMPROVE** | Bezier smoothing lost — jagged polyline from above; 3D road also renders straight vs 2D curved. `08-hex3d-topdown` |
| Lake in 3D | **IMPROVE** | Blurry flat blob, hard edges. `05`, `08` |
| 3D POI labels | **IMPROVE** | Tiny at default camera. `05` |

### Indoor 2D (`Map.jsx` + furniture sprites)

| Asset | Verdict | Rationale |
|---|---|---|
| Floor | **IMPROVE** (biggest indoor win) | Void-black with faint grid — no floor material anywhere, in 2D or 3D; furniture floats without contact shadows. `20`, `21`, `24` |
| Furniture sprites (23 types) | **KEEP** | Consistent top-down rendered style, good detail at 2× zoom (altar runner, barrel staves, bed). `21-indoor-furniture` |
| Walls | **KEEP** | Gray band reads cleanly. `20` |
| Player tokens | **KEEP** (minor) | Portrait discs good; letter-fallback circles plain (class-color ring / typography pass). `22` |
| Spell overlays (2D) | **KEEP** | Subtle fills, clean strokes, vertex dots, control panel. `20`, `22` |
| Toolbar / chrome | **KEEP** | Dense but organized; visitor scope trims correctly. `20`, `30` |

### Indoor 3D (`Map3D/`)

| Asset | Verdict | Rationale |
|---|---|---|
| Walls (extruded brick) | **KEEP** | Warm brick texture + height read well. `24` |
| Furniture GLB models | **KEEP** | Recognizable 3D objects (altar, bed, statue, fountain). `24`, `25` |
| Floor | **IMPROVE** | Same void-black as 2D in 3D; grid plane floats in black. `24`, `25` |
| Scene background / atmosphere | **IMPROVE** | Pure black; torchlight toggle exists but the room has no ambient mood. `24` |
| Overlay volumes in 3D | **IMPROVE** | Sphere renders as a huge translucent disc from orbit angles, not a volume. `24` |
| Tokens in 3D | **KEEP** (minor) | Blue cylinders + labels legible. `24`, `25` |

### Cross-surface

| Surface | Verdict | Rationale |
|---|---|---|
| Light theme (maps) | **IMPROVE** | White POI labels fail on pale terrain; board letterbox turns white (vs black in dark) and jars; verify all map chrome in light. `10-outdoor-light-fit` |
| Phone-width map chrome | **IMPROVE** | Title wraps 3 lines; toolbar overflows off-screen (3D/print/zoom unreachable); keyboard-hint bar consumes 2 lines; board not vertically centered at fit. `09-outdoor-phone-fit` |
| Visitor fog-of-war | **IMPROVE** | Unexplored area is a featureless slab with a hard boundary; add texture/vignette + soften the edge; verify wall-band visibility at the fog boundary. `30-visitor-indoor-fog` |
| Overview zoom (atlas boards) | **IMPROVE** | At 46% fit, POI dots are too small and too similar to terrain; sea flat; faint horizontal lines cross the sea on icewind-dale — identify (renderer artifact vs atlas data) before touching. `40-icewind-fit` |
| POI label system (all surfaces) | **IMPROVE** | Constant screen-size white+shadow text: oversized at close zoom, illegible on pale/light terrain, clips at screen edges. Needs one label law: zoom-scaled, halo (not shadow), theme-aware, edge-clamped. `02-*`, `10`, `03-band-transition` |

## Cross-cutting findings (the four laws Phase 1–3 should establish)

1. **Label law** — one POI-label treatment everywhere: zoom-scaled size, soft dark halo, theme-aware color, clamped inside the viewport.
2. **Grounding law** — nothing floats: soft contact shadows or feathered ground decals under every sprite (2D) and every 3D object; kill the hard ellipse stickers.
3. **2D↔3D coherence law** — the 3D diorama's gradient blending + decoration density is the target look; port it into 2D terrain rendering so both views feel like one world.
4. **Palette law** — one canonical terrain palette family (today: four near-identical greens + muddy olive mountains); each terrain gets a distinct hue/value slot plus a texture treatment.

Plus the **void-floor fix** (indoor 2D + 3D) as its own work item — it is the single biggest indoor win.

## Proposed work items (pending owner approval)

**Phase 1 — 2D (outdoor):**
1. Terrain palette rework + per-terrain texture treatments + seeded variation boost.
2. Hex-edge blending between different terrains + zoom-attenuated hex strokes.
3. Water treatment: shoreline blend / beach ring / depth gradient; sea texture.
4. River rework: width/flow variation, remove node dots, optional ford/bridge at road crossings.
5. POI sprite grounding (contact shadows / feathered decals) + label law.
6. Sprite art pass per approved verdicts (tower, landmark, dungeon, camp, hazard — improve or replace).
7. Weather particle upgrades: rain density, storm flash legibility, wind streaks, snow drift, **extreme** blizzard/sandstorm language.
8. Light-theme map pass (label contrast, board backdrop).
9. Phone-width map chrome (toolbar collapse, hint-bar hide, fit centering).

**Phase 2 — 3D:**
10. Sky gradient + atmosphere haze; board skirt treatment.
11. Top-down river smoothing + 3D/2D road-shape coherence.
12. Lake/river 3D treatment; 3D POI label sizing.
13. Indoor floor material (2D + 3D share the treatment) + ambient room mood.
14. Overlay-volume rendering fix (sphere-as-disc).

**Phase 3 — indoor + overview:**
15. Indoor floor texture per room type + furniture contact shadows (2D).
16. Token letter-fallback polish (class-color ring).
17. Visitor fog treatment (texture/vignette, softened boundary, wall-edge check).
18. Overview-zoom POI differentiation (size/hierarchy tiers) + identify icewind sea lines.
19. Candidate new POI types (owner picks from `ruins/portal/cavern/bridge/shipwreck/monolith/outpost/farm`) — each with 2D sprite + 3D GLB + a gameplay hook.

## Fixture & state notes (what this run changed on disk)

- **Created:** `public/campaigns/test-campaign/maps/visual-audit-board.json` (audit fixture; currently the campaign's ACTIVE map).
- **Repaired:** `item-showcase.json` walls trimmed 74→61 — the stored doc carried 13 walls at `x=24` outside the 24×24 grid, which the current bounds validator rejects, making the map **unsaveable through any lane** before the trim. Kept the trim (it is a repair, not scaffolding).
- **Scaffolding removed after capture:** 3 audit spell overlays (removed), 3 player tokens in item-showcase (restored to `[]`).
- **Untouched:** all other campaigns, all production data.
- Dev pair still running (`nohup`, locked to test-campaign); browser left on the GM tab showing the audit board.

## Coverage honesty (skipped reviews)

Judged via DOM probes + sibling conditions rather than pixels: cloudy, clear (weather); `06-hex3d-zoomed`, `07-hex3d-orbited` (3D families judged from default+topdown); `11-poi-city-light`, `12-poi-tower-light`, `13-outdoor-phone-light` (light theme judged from fit + dark close-ups); `23-indoor-cone-line` (cone/line seen in fit + tokens shots); `41-icewind-zoomed` (overview judged from fit). Re-shoot any of these during Phase 1 verification if a verdict needs pixel proof.

## Owner questions

1. **camp / hazard:** improve the existing art or replace with new scenes (oasis camp; true hazard scene)?
2. **New POI types:** which of the candidates (if any) for Phase 3?
3. **Palette direction:** keep the current muted-tabletop feel and fix hue separation, or push toward a richer saturated atlas look (the 3D diorama's feel)?
4. **Phone chrome:** fix inside this plan (map-specific chrome) and leave the rest of phone ergonomics to `player-experience-polish.md`? (Recommended split.)
5. **Void floor:** floor material per room type (stone/tile/wood/dirt) — approve as part of Phase 2/3?
