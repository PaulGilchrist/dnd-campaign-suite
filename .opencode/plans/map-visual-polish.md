# Plan: Map Visual Polish — AAA look pass (2D + 3D + POI art)

**Status:** COMPLETE pending owner asset-matrix review — Phase 0 audit approved; Phase 1 CLOSED 2026-12-09 (steps 1–4); Phase 2 items 10–14 SHIPPED 2026-12-09 (steps 5–8); Phase 3 items 15–19 SHIPPED 2026-12-09 (steps 9–14). Screenshot evidence: `tests/e2e/screenshots/visual-audit-2026-12/` (`01`–`41` audit era, `50`–`81` Phase 1, `90`–`99` Phase 2–3).
**Owner rulings (2026-12-09):** Q1 camp/hazard = my call → REPLACE with new scenes; Q2 add all 8 candidate POI types (each visually distinguishable, POI panel stays sorted); Q3 palette = my call → fix hue separation + borrow the 3D diorama's language, keep tabletop readability; Q4 phone map chrome here, general phone ergonomics to `player-experience-polish.md`; Q5 indoor floor materials approved.

## Phase 1 progress log

- **2026-12-09 — step 1 (terrain foundation) SHIPPED.** Palette rework (`TERRAIN_TYPES` hue/value separation), tint jitter ±0.05→±0.08 (`hexColors.js`), water shoreline tint (`shoreTerrainFill` + `touchesLand` in `TerrainLayer.jsx`), new zoom-gated viewport-culled detail layer (`TerrainDetailLayer.jsx` + `services/maps/terrainDetail.js`: per-terrain seeded motifs — canopy dots, tufts, contour arcs, dune arcs, reeds, specks, wave dashes). Verified live: fit/zoom2/zoom4 shots `50-p1-*`…`54-p1-fit-refit.png`; detail gate 0 nodes at fit (big boards pay nothing); 1,120 hex-map/maps tests green; lint clean. Tile-geometry owner law (2026-12-08) untouched — all blending is fill/pattern level.
- **2026-12-09 — step 2 (rivers + grounding + label law) SHIPPED.** River look law: bank stroke under water stroke per winding segment, per-hex "node dot" stains removed, isolated hexes render as intentional ponds (`RiverLayer.jsx` + oracle updated). Grounding: feathered radial contact shadow under every POI sprite (`POILayer.jsx` defs + ellipse); the hard decal baked into the sprite PNGs is queued for the Blender art pass. Label law: screen-constant font (12/zoom clamped), theme-aware halo via `.poi-label` CSS (paint-order stroke — inline textShadow removed), labels hide rather than clip past the view edge (`viewBounds` prop). Verified live: `60-p1r-fit-labels`, `61-p1r-zoom3-river`, `62-p1r-zoom4-city`, `63-p1r-zoom4-city-light`; 674 hex-map tests green; lint clean.
- **2026-12-09 — step 3 (weather particles) SHIPPED.** Rain keeps 300 drops but gains wind slant + contrast; storm doubles to 480 + widened 3-peak lightning window (old flash was ~12ms of an 8s cycle); snow 220 flakes; wind 100 bright near-white streaks (old green-tinted lines vanished on green terrain); **extreme gains its own `.extreme-streak` blizzard/sandstorm particles (160) under a directional blown tint** (was `particles: null` — a fog-like wash). Counts are the `WeatherOverlay.test.jsx` contract (re-specced same change). Verified live via SSE adoption: `70-p1w-{rain,storm,wind,snow,extreme}.png`; 20 weather tests green; lint clean.
- **2026-12-09 — step 4 (phone map chrome) SHIPPED.** ≤700px: toolbar wraps onto tidy rows (3D/print/zoom reachable — verified in-viewport), title keeps identity on row 1 beside back (ellipsis, own-row basis), keyboard-hint chip hidden (phones have no keyboard). Media block MUST live at END of HexMap.css (the hint chip's base `display:flex` rule sits lower with equal specificity — source order decides). Verified at 390×844 fresh mount: `80-phone-fit-fixed.png`, `81-phone-fit-centered.png`. NOTE: the audit's "board not vertically centered at fit" phone finding was a LIVE-RESIZE artifact of the audit rig — fresh mounts apply the stamped saved view verbatim (fitVersion law) or take the auto-fit claim; no code defect. Indoor map phone chrome NOT in this step's scope (outdoor hex lane only, per owner ruling Q4 split).
- **2026-12-09 — PHASE 1 CLOSED.** Full suite green: 3,866 files / 39,073 tests, exit 0; lint clean on all touched files.

## Phase 2 progress log

- **2026-12-09 — step 5 (item 10: sky gradient + horizon atmosphere + board skirt) SHIPPED.** `hex3dScene.js`: screen-space sky gradient backdrop (zenith band → horizon tone, horizon stop at 10% of frame height); table plane widened to half-span 1.6 with a 48×48 segmented **unlit vertex-colour radial fade** (centre earth tone → SKY_HORIZON at the rim) so the horizon seam is hue-matched against the backdrop at every orbit angle — a LIT table albedo clips before reaching sky luminance (measured: lit factor ≈0.47), which is why the ground lane is MeshBasicMaterial with palette-1 linear vertex colours; **diorama skirt** extrudes the relief mesh's open rim (`edgeFaceCounts`, count-1 edges) down to the table with two vertex-colour strata (soil/rock), DoubleSide; weather fog unchanged (the permanent softening is the rim fade, camera-independent, no wash at max dolly-out — a distance fog over the board was measured and rejected). Live: `91`–`95-p2s-*.png` (boot, dome dead-end, table fade, unlit seam, topdown). 54 hex-map3D tests green; lint clean. Dead end on record: world-space sky dome (shot 92) — at tabletop pitch the true horizon sits above the frame, so the dome never enters view; the audit's "sky" was always the backdrop behind the small table plane.

- **2026-12-09 — step 6 (items 11+12: river/road shape coherence + lake treatment + label sizing) SHIPPED.** Shared shape law extracted: `windingWaypoints()` in `hexMapUtils.js` (3 subdivs/pair + hash-local offset + global meander, source-hex tagged) — `buildWindingPathDescriptor` now rides it (golden path bytes unchanged), and `hex3dScene` rivers/roads ride the SAME points (river wind 12, road wind 10 = the 2D layers' amounts) so 3D ribbons curve identically to the 2D strokes instead of the old hex-center CatmullRom (top-down jaggedness + straight-road findings). Rivers render as BANK-under-WATER ribbon pairs (`_ribbonGeometry`, DoubleSide strips draping the terraces); isolated hexes stay ponds (r 5.5, 2D parity). Lakes: `aggregateCorner()` (exported pure) snaps mixed water/land relief corners to the majority side — ties to water — killing the blurry-blob bleed, plus a flat sheen water-surface mesh (`_buildWater`, low roughness) a hair above the water terrace for the waterline + sun glint. Labels: `labelHeightForSpan()` = 0.015·span — world-fixed sprites were screen-shrinking on big boards (fixed 16 world px ≈ 9px screen on the audit board); span-proportional is screen-constant at default framing on every board (the 3D twin of the 2D label law). Live: `96-p2r-default`, `97-p2r-topdown`. 158 hex3d+hexMapUtils tests green; lint clean.

- **2026-12-09 — step 7 (item 13: indoor floor material 2D+3D + room mood) SHIPPED.** 2D: SVG flagstone `<pattern id="map-floor-stone">` in GridAndWalls (cell-aligned stones, 2px mortar seams, two-tone checker on a 2-cell tile) + `.grid-bg` CSS fill swap — the VOID-BLACK face is gone; theme law untouched (light parchment override + authored bgFill inline win). 3D: pure-pixel `flagstonePixels()` DataTexture (NO canvas — the census/overlays lanes stub getContext without a 2D API) on the floor plane when no bgFill is authored, cell-aligned repeat, plus depth fog in the board's own tone (near 2.2·size: crisp at default AND max dolly-out) and mood lights (ambient 0.5→0.45, warm earth hemi bounce). Per-surface tone calibration on record: a lit surface loses ~73% of albedo to irradiance/π + ACES (measured 0x34→0x19 live), so 3D albedo sits three steps above the unlit 2D tones to RENDER at the same stone read. Live: `98-p2f-indoor2d`, `99-p2f-indoor3d{,-lift,-cal}`. 15 Map3D-floor + GridAndWalls tests green; lint clean.

- **2026-12-09 — step 8 (item 14: overlay-volume sphere-as-disc fix) SHIPPED.** `map3dSpellOverlays.js`: the sphere lane is now an UPPER-HEMISPHERE dome (theta 0→π/2, floor-seated like the cylinder/cube/line volumes — the buried half of the old full sphere drew through the floor with depthTest off) in a LIT MeshLambertMaterial with emissive 0.35 (shading is the volume cue; the glow keeps it legible in unlit dungeon corners), plus a base rim ring on the floor (the 2D circle stroke's 3D twin + grounding cue). Every other shape keeps the unlit Basic material + EdgesGeometry outline. Test oracle re-specced same change (per-case `lit`/`rim` fields; dome bbox [-160,0,-160]…[160,160,160], ring bytes pinned). Live: sphere placed at (11,11) on item-showcase via the GM spell lane → `99-p2o-sphere-dome.png` (lit dome + rim, reads as volume), overlay removed after (server `{"overlays":[]}` verified). 18 overlay tests green; lint clean.
- **2026-12-09 — PHASE 2 CLOSED (items 10–14).** Full suite green: 3,867 files / 39,087 tests, exit 0 (baseline 39,073 at Phase-1 close; +14 = this phase's new oracles); `npm run lint` zero warnings repo-wide; no-timers guard OK. Live evidence: `91`–`99-p2*.png` in `tests/e2e/screenshots/visual-audit-2026-12/`.

- **2026-12-09 — PHASE 3 step 9 (item 16: token letter-ring polish) SHIPPED.** New derived-ring lane `config/tokenClassRings.js` + `.css`: 12-class hue-separated palette (owner Q3 language) carried as `--token-ring`/`--token-ring-deep` custom properties on `token-ring-class-<slug>` classes, so the EXISTING tokenCosmetics.css stroke rule + light-theme deep variant + drag/selected override order pick them up untouched. Players.jsx resolves ONE ring per token: personal cosmetics (deliberate choice) wins, else the class ring from the roster's `class.name`; unknown/absent class wears nothing (known-rules palette is the domain — no invented defaults). Typography pass: paint-order stroke halo on `.creature-initial`/`.npc-initial` (the POI-label halo grammar). Live: battle-arena `99-p3t-classrings.png` (Fighter red ring, Ranger green ring, halos). 14 Players-cosmetics tests green (store-leak reset added to the new describe); lint clean. Owner ruling this phase: item 15 authoring = GM-only floor-style picker (optional `floorStyle` doc field + localhost-GM toolbar control) — step 12.

- **2026-12-09 — PHASE 3 step 10 (item 17: visitor fog treatment) SHIPPED.** FogOverlay.jsx: the visitor face was a featureless slab with a hard silhouette — it now fills with a speckle VEIL pattern (`#fog-veil`, CSS fill swap on `.fog-cell-player`) and the whole player mass renders inside one `feGaussianBlur` group (`#fog-soften`, stdDev 2.5), so cell seams melt into one atmospheric volume and the boundary feathers; the GM veil stays sharp translucent rects (the GM reads layout, not atmosphere). Wall-band check at the boundary: the wall row emerges from the feathered edge (live `99-p3f-visitor-fog.png` via a LAN-origin visitor tab; active map restored to visual-audit-board + visitor tab closed after). FogOverlay.test rectFacts re-scoped to `rect[data-cell]` (the pattern base rect is veil material, not a cell) + two lane tests; 9 tests green; lint clean.

- **2026-12-09 — PHASE 3 step 11 (item 18: overview POI tiers + icewind sea-line identification) SHIPPED.** Icewind "faint horizontal lines" IDENTIFIED: renderer artifact — row-edge AA aliasing at extreme downscale (~9px hexes at 46% fit; pointy-top rows share horizontal edges and the uniform sea contrast reinforces them). Atlas data is clean (sea rows are pure water); real-zoom sea renders flat fills with only the owner-accepted AA seams (tile-geometry law 2026-12-08 forbids overlap/stroke workarounds) ⇒ NO code change, evidence `99-p3o-icewind-fit*.png` + `99-p3o-icewind-sea-zoom.png`. POI overview tiers: `services/maps/poiTiers.js` (`poiTierScale`, threshold zoom 1; city 1.6 / settlement 1.35 / landmark+naturalWonder 1.2, unknown 1×) — POILayer wraps shadow+sprite in a scale-about-center group below the threshold only (byte-identical face at/above); sprite-node construction hoisted to module scope for the eslint complexity cap. Live: icewind fit before/after. 7 tests green; lint clean. Sprite-vs-terrain SIMILARITY at overview density is deferred to the step 13/14 art pass (sprite contrast is the art's job). Owner law recorded this phase: the 5' grid law (floor work must keep the distance/movement grid visible — see Laws).

- **2026-12-09 — PHASE 3 step 12 (item 15: floor material per room type + furniture contact shadows) SHIPPED.** Owner ruling this step: GM-only picker. `config/floorStyles.js` closed set (stone/tile/wood/dirt) + known-set guard; `floorStyle` added to MAP_DOC_TOP_LEVEL_KEYS (server whitelist) and to the indoor doc's autosave lane (picker → setMapData → debounced whole-doc PUT → disk, live-proved: `'wood'` persisted then reset to theme default). 2D: four cell-aligned SVG patterns in GridAndWalls (stone checker kept, ceramic tile with sheen, east-west planks, speckled dirt); authored KNOWN style inlines over both theme faces, bgFill still outranks, junk falls to the theme face. 3D: `flagstonePixels(style)` pure pixel variants (wood plank bands + seams + grain, tile sheen row, dirt flecks, stone checker) with per-style fill helpers under the complexity cap; `_buildFloorAndGrid(gridSize, bgFill, floorStyle)`. 5' GRID LAW honored: `data-floor` on the map svg tints `.grid-line` per style (default #333 sank into wood/dirt faces) — grid stays readable over every material, live-proved `99-p3f-floor-wood-grid.png`; 3D GridHelper already reads over all styles. Furniture contact shadows: shared `item-contact-shadow` radial pool behind every placed prop (grounding law's indoor twin), dims with the GM hidden tier. Live: `99-p3f-floor-wood{,-3d,-grid}.png`. 130+ tests across the five touched suites green; 969 map-folder tests green; lint clean. NOTE: the live PUT initially 400'd ("unknown map field floorStyle") — the running dev pair predated the maps.js edit (stale-:80 law); pair restarted (kill by PID + nohup relaunch) and the lane live-proved after.

- **2026-12-09 — PHASE 3 step 13 (item 19a: Blender art pass A) SHIPPED.** Five assets authored in Blender 5.2 via the MCP bridge (subagent-driven, orchestrator disk-gated + eyeball-gated): camp + hazard REPLACED (owner Q1) with true scenes — oasis camp (palms/pool/canopy/emissive campfire) and threat hazard (toxic ring, miasma columns, dead trees, bones); tower/landmark/dungeon IMPROVED per audit (slate-teal roof + crenellations + emissive windows; rune-strip obelisk with weathering; bright facade + torch-lit arch entrance for dark-terrain legibility). Conventions matched to the existing set: 384×384 transparent orthographic ~34° sprite renders on a render-only ground disc (discs excluded from GLBs), Y-up GLBs centered at origin base y≈0. Evidence: the ten files on disk (sizes verified), all five sprites eyeballed by the orchestrator. The 3D diorama + 2D hex map pick the art up through the EXISTING registry (poiSprites.js) — no code change needed.

- **2026-12-09 — PHASE 3 step 14 (item 19b: 8 new POI types) SHIPPED — PHASE 3 CLOSED.** Eight new types authored in Blender (second subagent pass, orchestrator disk-gated + eyeball-gated): ruins, portal, cavern, bridge, shipwreck, monolith, outpost, farm — each a 384×384 transparent sprite + GLB, silhouettes distinct from the nine existing types and from each other (monolith deliberately rune-free vs the landmark obelisk). Code side: `POI_TYPES` gained the eight rows inserted ALPHABETICALLY (owner Q2: panel stays sorted — live-proved `99-p4-panel-17.png`: 17 items in order); eight new inline SVG glyphs (`hex-map/svg/{Bridge,Cavern,Farm,Monolith,Outpost,Portal,Ruins,Shipwreck}SVG.jsx`) mounted in the HexMap defs + POIPanel icon map (the panel crashes on an unmapped id, so rows never ship without glyphs); `poiShapeSpec` primitive stand-ins for the 3D fallback lane. Hook check: the enterable/linked-map lane is type-agnostic, so every new type hooks in today; plan-5 bindable entity kinds remain the documented future additive. BUG CAUGHT + FIXED during live proof: the step-11 tier wrapper's un-scaled branch rendered the contact shadow WITHOUT the sprite icon (every POI invisible at zoom ≥ 1) — fixed to render shadow+icon together; new `POILayer.test.jsx` pins sprite presence at/above and below the threshold (the oracle that was missing). Live: portal round-trip on visual-audit-board (doc PUT → 2D sprite + 3D GLB + label `99-p4-portal-2d-fixed.png`, `99-p4-portal-3d.png`) then restored to 9 POIs. Lint zero warnings; no-timers guard OK.

- **2026-12-09 — PHASE 3 CLOSED.** Full suite zero-red on the clean re-run: **3,869 files / 39,100 tests, exit 0** (the first run's single red was the known parallel modal-lane flake class — `AiDressButton.test.jsx`, green isolated, a lane this phase never touched; playbook flake law: isolated re-probe + bounded clean re-run). `npm run lint` zero warnings repo-wide; no-timers guard OK. Outstanding owner gate: the asset-matrix eyeball (screenshot series `01`–`41` / `50`–`81` / `90`–`99` under `tests/e2e/screenshots/visual-audit-2026-12/`).

## Phase 2 session bootstrap (written 2026-12-09 for a fresh/compacted session)

**Scope next (as of step 8 close):** items 10–14 ALL SHIPPED (steps 5–8, log above). Phase 3 remains: audit items 15–19 — indoor floor texture per room type + furniture contact shadows (2D); token letter-ring polish; visitor fog treatment; overview-zoom POI tiers + icewind sea-line identification; and the Blender art pass (camp/hazard REPLACE, tower/landmark/dungeon improve, 8 new POI types with sorted panel).

**Live rig state at Phase-1 close:** dev pair running (`nohup env CAMPAIGN_LOCK='test-campaign' npm run dev`, :80 API + :5173 Vite — relaunch per docs/test-setup-playbook.md DEV-PAIR LAUNCH LAW if dark). Browser: one GM tab on `http://localhost:5173` (Maps view). `visual-audit-board` is the campaign's ACTIVE map at stored zoom 2 / pan (593,97)-ish with weather restored to clear; `item-showcase` walls repaired (61) and its audit tokens/overlays REMOVED. 60+ screenshots in `tests/e2e/screenshots/visual-audit-2026-12/` (git-ignored).

**Verification techniques that worked (reuse, don't re-derive):**
- Frame any view deterministically: whole-doc PUT `{zoom, panX, panY, fitVersion: 2}` then reload + re-enter (stamped doc = stored view applied verbatim). "Reset view" RE-APPLIES the stored view; it does NOT re-fit.
- Weather overlays adopt live via `map-data-*` SSE — PUT weather, wait ~1.8s, screenshot; no reloads needed.
- Close-ups without touching app state: set the SVG `viewBox` attribute directly in-page (`.hex-svg` outdoor / `.grid-svg` indoor); it survives until the next React re-render — screenshot immediately. Zoom-gated layers (detail motifs ≥1.1) need REAL app zoom (stored-view PUT), not the viewBox hack.
- Re-enter chain after reload: campaign lands on Select-a-Campaign → click `test-campaign` → sidebar `Maps` (opens the MANAGER; `Open` a row to mount the board; Open ≠ Activate). At ≤700px the sidebar drawer is INERT until `.sidebar-nav-toggle` ("Open navigation") opens it; close via its "Close navigation" state before screenshots.
- POI centers for framing: `hexToPixel(col, row, 30)` via a node script importing `src/services/maps/hexMapUtils.js` (pure, no DOM).
- Light theme: Admin → Appearance "Switch to Light/Dark Mode" button; `data-theme` on body; assert the attribute at shot time (it resets on reload unless the app persists it — it did not in this session).

**Laws reminder for Phase 2/3 work:** owner tile-geometry law (2026-12-08) — no tile overlap/clip/stroke workarounds on terrain fills; no game timers; no-legacy; server-first store; GM-gating per lane matrix; `test-campaign`-only live testing; lint zero warnings + `npm run test:run` after every change; test oracles are the spec — re-spec them in the same change when behavior intentionally moves.
**Program:** map/travel enhancement set (see `enhancements-program-2026-12.md`) — suggested build order 1 of 6 (independent; quick wins first)

## Goal

Raise every map surface to a consistent, attractive, "AAA-adjacent" look **without adding complexity for the player** — maps must stay simple, intuitive, and optional. Owner ruling (2026-12-09): polish 2D **and** 3D, add new POIs where they earn their place, and **judge existing assets one by one** — some may already look good enough; only improve what genuinely benefits.

## Current state (grounded 2026-12-09)

- **POI art pipeline already exists:** `src/services/maps/poiSprites.js` — Blender-authored PNG sprites (`/images/pois/<type>.png`, 2D hex map) + GLB models (`/models/pois/<type>.glb`, 3D diorama) for the 9 `POI_TYPES` ids (`src/config/outdoorConfig.js:57`); unknown types fall back to inline SVG / procedural primitives in `hex3dScene.js`.
- 2D hex terrain: 9 flat-fill types (`TERRAIN_TYPES`) + deterministic per-hex color variation; rivers as bezier curves; roads as A* polylines; `WeatherOverlay.jsx` animated rain/snow/fog/wind/lightning; `WeatherAmbience.jsx`.
- 3D: `Map3D/` (indoor — extruded PBR walls, GLB furniture, torch point lights, fog volumes) and `HexMap3D/hex3dScene.js` (1,239 lines — hex diorama, portrait tokens, labels).
- Indoor: 25+ SVG furniture types, circular-clipped tokens, Bresenham fog, spell overlays.
- Blender MCP is available in this environment (the existing POI art proves the pipeline).

## Design

### Phase 0 — Asset audit with owner gate (NO art spend before this)

Screenshot **every** asset and surface one-by-one via Playwright and classify each: **keep / improve / replace**. Surfaces to audit:

1. The 9 POI 2D sprites (at fit-zoom, zoom 1.5 label threshold, zoom 4)
2. The 9 POI 3D GLBs (default camera, torch-lit, fogged)
3. Terrain hexes × 9 + hex-edge rendering + the color-variation noise
4. Water + rivers + roads at each zoom
5. Weather overlays × 9 conditions (animation frames)
6. Indoor furniture classes (the 25+ SVG set, grouped by look)
7. Tokens (player/NPC rings, portraits, hidden-item state), fog edges, spell overlays
8. Both themes (dark + light) × phone width (390px)

Deliverable: an audit table (asset → verdict → rationale → effort). **Owner approves the improve/replace list before any Blender or CSS work.** This directly implements "look at them and decide if you can do better one by one."

### Phase 1 — 2D hex upgrades (approved items only)

- **Terrain texture treatment:** layered SVG patterns/gradients per terrain (grain for desert, canopy mottle for forest, strata for mountains…) on top of the existing flat fills; keep the seeded per-hex variation law; performance-safe (static patterns, no per-hex filters at fit-zoom on 150-row boards).
- **Hex-edge blending:** soften hard polygon edges between different terrains (mid-tone stroke or gradient rim) so boards read as landscape, not mosaic — while keeping the grid legible for gameplay.
- **Animated water:** gentle SVG/CSS shimmer on water hexes and river curves (benign-UI animation category — no game state; respects `prefers-reduced-motion` if the app has a hook for it, else documented).
- **Biome decoration sprinkle:** deterministic seeded micro-decorations (shrubs, rocks, dunes) zoom-gated (appear ≥ zoom 1.5, like `POI_MINOR_LABEL_ZOOM` law) so fit-zoom stays clean.
- **POI label upgrade:** halo/outline for legibility over any terrain; settlement/city badges sized by tier (feeds Plan 5's binding badges).
- **Route-layer styling** coherence with Plan 1's picker hues (shared palette constants, not duplicated hex codes).

### Phase 2 — 3D upgrades (approved items only, Blender-assisted)

- Regenerate/improve GLB assets per the Phase-0 verdicts through the Blender MCP pipeline; commit under the existing `public/models/pois/` registry pattern (unknown-type fallback stays).
- Material/PBR consistency pass (one light direction, one roughness family) across `Map3D/` walls+furniture and `HexMap3D/` diorama.
- Atmosphere tuning: torch falloff, fog-volume color/opacity, tone-mapping — a "table-ready" mood, verified against the 2D palette so the two views feel like one world.
- **Performance budget (measured, not assumed):** phone-class target — bounded FPS sample (rAF count over a fixed window, benign) on a 150-row hex board and a 60×60 indoor board; texture-size and draw-call caps documented in the plan's completion notes.

### Phase 3 — Indoor surface polish (approved items only)

- Worst-offender furniture sprite art (replace, not re-skin, per audit), token ring/portrait polish, fog-edge softening, overlay styling coherence with the new palette.

### New POI types (candidate — owner picks; each must earn its place)

Candidates with distinct silhouettes AND a gameplay hook (via Plan 5 bindings): `ruins`, `portal`, `cavern`, `bridge`, `shipwreck`, `monolith`, `outpost`, `farm`. Each new type: 2D sprite + 3D GLB + `POI_TYPES` row + label-zoom behavior + (Plan 5) bindable entity kind. No type ships without both art legs and a hook.

## Laws & constraints

- **5' GRID LAW (owner ruling 2026-12-09, Phase 3):** whatever changes ship to the map FLOOR (flagstone patterns, `floorStyle` variants, fog veils, contact shadows), the 5'-per-square grid — CELL_SIZE squares with their grid lines — must remain visible on every indoor floor face: players determine distance and movement off it. Floor stones stay cell-aligned (mortar seams = cell boundaries, never a competing offset grid), grid lines keep painting OVER any floor fill, and a floor treatment that would swallow, blur, or compete with the grid is rejected. Verified against step 7/9/10 faces: 2D `.grid-line` renders after `.grid-bg`/floor fills; 3D GridHelper sits at y=0.4 above the floor plane.
- No inline styles, no `!important`, component-scoped CSS, existing design tokens; dark + light themes both verified.
- Font Awesome stays for UI chrome; map art is art (sprites/GLBs), not icons.
- Assets commit to `public/` (repo-tracked like today's POI art); the `poiSprites.js` registry pattern is extended, never forked.
- No new game state; all visual features are pure render of existing bytes (decoration seeds derive from hex coords + board id).
- No game timers (animation is cosmetic CSS/rAF; no-timers guard stays clean).
- All live verification inside `test-campaign` (plus read-only viewing of other campaigns is fine, never mutating).

## Verification (Playwright — mandatory, live)

1. **Before/after screenshot matrix** per approved asset (Playwright, both themes, 3 zoom levels, phone width) — the matrix IS the acceptance artifact; owner reviews it.
2. Legibility bar: every POI label readable at fit-zoom on a 150-row board; terrain boundaries distinguishable without labels; tokens/overlays/fog remain readable over new textures.
3. Consistency bar: one palette family across 2D/3D; no asset looks "imported from another game" (owner judgment gate).
4. Performance probe: bounded FPS sample + memory sanity on both big boards, laptop AND phone-width viewport; regression vs. pre-change baseline captured in Phase 0.
5. Fallback regression: unknown/legacy POI type still renders SVG/primitive fallback.
6. `npm run lint` + `npm run test:run` + no-timers guard clean.

## Discoverability (future `/e2e-explore` runs)

- testids for new POI types: `poi-<type>`; `visual-baseline-matrix` note in Coverage rows pointing at the screenshot matrix location (committed under `docs/` or `.opencode/plans/resolved/` — decided at completion).
- Coverage rows on completion + depth seeds: *new-POI-type × road connectability*, *3D phone perf*, *theme regression on new textures*, *reduced-motion leg*.

## Interactions with other plans

- **Plan 1** route-picker hues share this plan's palette constants (coordinate the palette first).
- **Plan 5** consumes label/badge upgrades for settlement & quest pins.
- **Plan 2** archetype visuals (if any) use the new POI types.

## Open questions

1. Which new POI types (if any) does the owner want?
2. Blender-generated art acceptance: owner eyeball each asset, or a batch review at Phase-0 audit time?
3. Performance floor device (which phone model class defines "smooth")?

## Out of scope

- Map geometry/editor UX changes (walls, painting tools) — behavior stays; only looks change.
- New 3D engines or renderers.
- Character-sheet or non-map visuals (see `player-experience-polish.md`).
