# Faerûn world map — exact-scale master + carved sections

**Status: IN PROGRESS — Phase 0 (reference assets) DONE 2026-12-07.**
Owner decisions 2026-12-07 (plan-mode Q&A): exact 6 mi/hex scale via a
server-side master + carved section maps; copy-to-all-campaigns sharing plus
auto-seed for future campaigns; full gazetteer POIs with zoom-gated labels;
active in `test-campaign` first, roll out after the owner rides it.
Owner authorization: writing map files into production campaigns
(Frostfall, Testing G1/G2/G3) is sanctioned by the owner in that conversation
(lifts the AGENTS.md campaign lockdown for these file writes only).

## Goal

A very large, lore-accurate outdoor hex map of Faerûn (the civilized world:
Icewind Dale → Tethyr/Vilhon Reach, Trackless Sea/Moonshae → Moonsea/Sembia),
shared by all campaigns as their primary world map, at the travel-exact
**6 miles per hex** scale the travel engine implies (Slow/Normal/Fast =
2/4/5 hexes/day ⇒ 12/24/30 mi/day = D&D overland distances).

## Owner decisions (2026-12-07)

1. **Scale/scope**: keep 6 mi/hex exact scale; split Faerûn across maps via a
   server-side master + on-demand section carving (owner proposed zone maps /
   server sectioning; carving subsumes both). Raise hard hex limits only as
   far as a typical browser stays performant.
2. **Sharing**: generate once, copy into every campaign's `maps/`, plus a seed
   hook at campaign creation for future campaigns.
3. **POI density**: full gazetteer (~800 POIs) with zoom-gated labels
   (cities always; towns/sites past a zoom threshold).
4. **Activation**: activate in `test-campaign` first; roll out to the other
   campaigns after the owner has ridden it.

## Reference assets (DONE — `scripts/data/faerun/`)

- `markers.json` — 1,239-marker gazetteer (plate pixels, names, lore summaries,
  region facts): 66 cities, 328 towns, 44 roads, 180 water bodies, 91 ruins,
  85 mountains, 61 peaks, 60 forts, 137 sites, 63 islands, 55 forests,
  22 wetlands, 18 deserts, 11 plains, 10 glaciers, 8 oases.
- `sword-coast.webp` (8192×5301) — Mike Schley's official WotC 5e Faerûn
  poster map (© 2015 Wizards), fan-hosted reference. Terrain-classification
  and visual-QA source. `sword-coast-sm.webp` (1200×777) for quick looks.
- `README.md` — provenance, viewing instructions, licensing note.
- **Calibration: 0.338 mi/px** (linear), triple-confirmed within ~2%: the
  plate's printed scale bar (500 mi ≈ 1,478 px), Waterdeep↔Baldur's Gate
  ≈ 540 mi, Waterdeep↔Neverwinter ≈ 330 mi. Plate extent ≈ 2,769 mi E–W ×
  1,792 mi N–S ⇒ master ≈ 462×299 ≈ 138k hexes at 6 mi/hex.

## Architecture

1. **Master map** — `public/data/world-maps/faerun-world.json`, 6 mi/hex,
   ~138k hexes (~3 MB JSON). Canonical source of terrain/POIs/roads/rivers.
   **Server-side only; never rendered in a browser.** Same outdoor-doc shape
   so the carve lane can reuse the existing save/publish seams.
2. **Carve lane** — new GM-only route `POST /api/campaigns/:c/maps/carve`:
   slices a rect or a **named region preset** out of the master into a normal
   campaign map document (exact 6 mi/hex, optional overlap margin for
   neighbouring sections). The section rides every existing lane unchanged
   (SVG rendering, travel engine, SSE, GM editor, 3D). "Move beyond the
   section" = carve the adjacent rect. Presets ARE the owner's "zones",
   generated from one canonical source instead of N hand-maintained copies.
3. **Overview map** — `public/data/world-maps/faerun-overview.json`, ~20 mi/hex
   (~13k hexes): the whole plate in one view (strategic "primary world map";
   all city labels + roads visible at fit-zoom). This is the document copied
   to campaigns and activated; sections are travel surfaces carved per need.
   Same generator, scale as a parameter.

Why not one giant client-side map: the whole-plate view is exactly the case
SVG cannot survive (~138k hexes ≈ 276k SVG nodes at fit-zoom, where viewport
culling does not help). Sections keep every client document inside the proven
envelope below.

## Performance envelope (owner condition)

- Client documents stay **≤ 20,000 hexes total** — the same ceiling the engine
  sanctions today (200×100). Sections target 12–18k hexes (~24–36k SVG nodes).
  No renderer rewrite, no canvas layer, no culling pass.
- Accepted cost: a travel-step SSE echo re-renders the terrain layer
  (~100–200 ms hitch at max-size sections; step-based travel makes it
  imperceptible in practice). Optional future tweak: memoize terrain on
  content hash — NOT in scope.
- Whole-doc PUT/broadcast per save grows ~40 KB (default maps) → ~500 KB
  (max section): fine on localhost/LAN.
- A* pathfinding is heuristic-guided; fine as-is at section sizes.

## Engine changes (minimal, no-legacy) — REVISED 2026-12-07 during implementation

Touch-point enumeration showed every natural region fits the EXISTING fixed
2:1 grid (gridSize ≤ 100 ⇒ 200×100 max): Sword Coast North ≈ 71 rows × 118
cols tight → 142×71 section; Western Heartlands ≈ 95 rows → 190×95; Tethyr
≈ 34 rows → 68×34; Cormyr & Sembia ≈ 72 rows → 144×72. The 2:1 ratio only
adds ocean/inland padding to a section — acceptable. Therefore:

1. **NO dimension decoupling, NO format migration, NO clamp change.**
   Carved sections are ordinary outdoor map docs (`gridSize` rows, cols =
   2×gridSize) that pass every existing guard untouched. (The earlier plan's
   `hexCols`/`hexRows` decoupling is CANCELLED — it would have rippled through
   ~30 test files and 3 repo map migrations for zero gameplay gain.)
2. **Master atlas** gets its own non-map shape in `public/data/world-maps/`
   (`{ type: 'worldAtlas', miPerHex, hexCols, hexRows, terrain, pois, roads,
   rivers }`) — server-side source for carving, never a campaign map doc, so
   `MAP_DOC_TOP_LEVEL_KEYS` is untouched.
3. **Carve route** `POST /api/campaigns/:c/maps/carve` (GM-only, mirrors the
   create lane + its guards/publish): slices a named preset or a custom
   `{q, r, rows}` window (cols = 2×rows) out of the atlas into a normal
   campaign doc — terrain/pois/roads/rivers re-keyed to local 0-based coords,
   party centred, clear weather, fitVersion stamp.
4. **Zoom-gated POI labels** (`POILayer.jsx` + zoom prop from `HexMap.jsx`):
   city labels always; other types past a zoom threshold.
5. **Auto-seed hook** in `server/routes/campaigns-admin.js` campaign creation:
   copy `faerun-overview.json` into the new campaign's `maps/` (not activated).
6. **Carve UI** (minimal): MapsManager "Carve from Faerûn world map" modal —
   preset dropdown + custom rows input — so the GM can carve sections without
   curl.

## Authoring pipeline

`scripts/generate-faerun-world-map.mjs` + vendored inputs in `scripts/data/faerun/`
(markers snapshot, calibration constants, hand-authored correction zones and
road/river waypoint definitions) → deterministic regeneration, no network at
rerun time. Emits master + overview + `faerun-sections.json` (presets) + a
sanity report.

- **Rasterization**: axial pointy-top grid, hex (0,0) at plate top-left,
  neighbour distance 6 mi (hex radius 6/√3 ≈ 3.464 mi); pixel centres via
  `hexToPixel` × (mi/px)⁻¹; linear pixel→mile map at 0.338.
- **Terrain**: sample the 8192×5301 plate at each hex centre
  (neighbourhood-averaged colour → terrain class), then hand-correct known
  features in a correction-zone file (Spine of the World, Storm Horns, Silver
  Mountains, Delimbiyr Range, Westwood, Deepway, Cormanthor, Tethir/Wealdath,
  Mere of Dead Men, Icewind Dale tundra/glaciers, coastlines, lakes).
  Coastline/lake fidelity from the plate; range/forest identity from lore.
- **Rivers** (~25 major): hand-traced waypoint chains from marker summaries +
  wiki courses (Delimbiyr, Mirar, Chionthar, Rauvin, Dessarin, Surbrin,
  Winding Water, Stojanow, Reaching, Ashaba, Tun, …) snapped to hexes; the
  flat `rivers` key list renders chains/confluences naturally.
- **Roads** (44): waypoint chains through canonical settlements per route
  summary (Trade Way/Coast Way, High Road, Long Road, Tethir Road, Dusk Road,
  Evermoor Way, Iron Road, Moonsea Ride, North Ride, Way of the Manticore,
  Belduuk Road, Tildaryn's Ride, East Way, Blackford Road, …), traced as hex
  paths; road hexes get the travel-cost bonus for free.
- **POIs**: ~800 mapped to the app's 9 types (city→city, town/fort→settlement,
  ruin→dungeon-or-landmark by nature, site→loreSite/landmark/naturalWonder,
  peak→landmark/naturalWonder, water/forest/etc→terrain, road→roads[]).
  Stable kebab ids from marker ids. Default `visible: true`; small hidden list
  for places whose lore says hidden/secret (e.g. Maelstrom, Shadowtop
  Cathedral) — GM-toggleable via the existing editor.
- **Section presets** (~10 named regions, rects in hex coords with overlap):
  Icewind Dale & the Spine; Sword Coast North; Western Heartlands; Amn & the
  Coast South; Tethyr & the Vilhon; Moonsea & the Dalelands; Cormyr & Sembia;
  Silver Marches & the Longdike; Trackless Sea & Moonshae; Dragon Reach /
  Eastern Heartlands. Plus custom rects.

## Lore accuracy process

- Era: **1492 DR** (5e core era; matches the plate's state — Zhentil Keep
  ruined, Neverwinter rebuilding, Elturel intact pre-Avernus).
- Placement cross-checked against wiki text for every major city/road/river;
  generator fails its sanity report outside ±10% on the anchor matrix
  (Waterdeep↔BG 540, Waterdeep↔Neverwinter 330, Leilon↔Neverwinter 100,
  Neverwinter↔Port Llast 35, BG 40 from coast, Beregost 200 from Amn border).
- References: itemaps plate (geometry + gazetteer), WotC 5e maps, FRCS/
  Greenwood distances, Forgotten Realms wiki (city/road/river articles),
  Spriggan's Den edition comparison (5e ≈ 2e shape/size).

## Rollout

- **Phase 1 (now)**: engine changes + generator + master/overview/presets;
  overview copied into `test-campaign` and activated; carve 1–2 starter
  sections (e.g. Sword Coast North) for the owner to ride.
- **Phase 2 (after owner ride)**: overview rolled out to Frostfall /
  Testing G1 / Testing G2 / Testing G3; seed hook enabled for future campaigns.
- Cross-section travel is a manual handoff today (carve the adjacent section;
  party resumes there). Optional follow-up if it grates: a GM "place party on
  hex" affordance.

## Verification

- Unit tests: calibration/rasterization/carve-slicing/guard updates +
  migration tests for the 3 repo maps.
- `npm run lint` (zero warnings) + `npm run test:run` (minimal set first,
  full suite at the end) + `npm run guard:no-timers`.
- Live ride in `test-campaign`: overview fit-zoom vs the reference plate,
  carve a section, travel several hexes, SSE fan-out, zoom-gated labels,
  hidden-POI invisibility from a visitor origin, 3D view; devtools perf check
  at a max-size section.

## Risks / open items / follow-ups

- Plate is official WotC art fan-hosted for reference; personal-use only —
  derived hex data only, artwork never bundled (see
  `scripts/data/faerun/README.md`).
- Terrain classification from stylized art needs a visual QA pass
  (swamp-vs-forest palettes); the correction-zone file exists for iteration.
- Pixel→mile linearity assumed (single straight scale bar; no graticule);
  anchor matrix includes anchors at different latitudes to catch drift.
- Road names won't render as labels (RoadLayer has no label support) —
  roads are visually distinct; name labels are a small follow-up if wanted.
- Master ~3 MB JSON committed under `public/data/world-maps/` (server-side
  source; statically served but never fetched by clients).

## Status log

- 2026-12-07 — Phase 0 done: `scripts/data/faerun/` vendored (markers.json,
  sword-coast.webp 8192×5301, sword-coast-sm.webp, README.md); calibration
  confirmed at 0.338 mi/px via scale bar + two canon anchors.
- 2026-12-07 — Phase 1 engine done (REVISED: no dimension decoupling — the
  overview is padded to the engine's 2:1 invariant instead): `orderHexPath`
  visited-set walk (cyclic river chains orbited the old prev-only filter and
  OOM-crashed the renderer opening the overview; regression pin T17b in
  hexMapUtils.test.js); carve lane `POST /api/campaigns/:c/maps/carve` +
  `GET /api/world-maps` (server/routes/maps.js, 12 tests); seed hook
  (campaigns-admin.js); zoom-gated POI labels (`POI_MINOR_LABEL_ZOOM`,
  POILayer + HexMap zoom prop, label-zoom tests); CarveWorldMapModal wired
  into MapsManager; both new server routes ESM-safe via `fileURLToPath`
  (a live boot caught the `__dirname` crash vitest had been shimming).
- 2026-12-07 — Generator done: atlas `faerun-world.json` 462×345 @ 6 mi/hex
  (server-only `worldAtlas` shape), overview `faerun-overview.json` 174×87 @
  24 mi/hex (2:1 pad via `padToTwoByOne` — east pad is open ocean because
  the plate's own east edge already is; an unpadded 116×87 doc rendered 58
  columns of renderer-default fill), 13 section presets; anchor drift ≤ 5.6%;
  12 generator tests green (RNG-free/deterministic).
- 2026-12-07 — test-campaign rollout + live ride (Playwright, dev server):
  overview activated; Sword Coast North + Western Heartlands carved via the
  API; seed hook proven with a throwaway campaign (deleted). Ride results:
  boards open without crash; zoom-gated labels 66 city labels at fit-zoom →
  all 751 past the threshold; Carve modal lists 13 presets + custom window;
  section board renders 196×98; travel cycle verified end-to-end (destination
  {q:99,r:49} + 2-hex path in store → Advance One Hex → marker moved →
  arrival reset travel keys to inactive); console: 0 errors / 0 warnings.
- 2026-12-07 — Gates: `npm run lint` zero warnings; no-timers guard OK (49
  sites); full suite 38,565 green / 9 red — the 9 are PRE-EXISTING live-data
  drift (npcs.json missing Marta Copperkettle + monster-shaped Zombie row;
  EvasiveFighter L5 vs L18 pin; authoring party/storyBible reads), filed in
  test-maintain-bugs.md with non-causation evidence; the 6 import-red files
  were fixed this run by `npm install` (stale node_modules vs committed
  user-event devDep).
- 2026-12-07 — Phase 1 committed `be351fad7` (owner ruling: the vendored
  plate webp files ARE committed — private personal-use repo per the README
  license note; generator debug crops `.crop-*.png`/`.preview.png` gitignored).
- 2026-12-07 — Phase 2 rollout (owner-authorized map-file writes only, no
  API/UI/activation per campaign-lockdown): `faerun-overview.json` copied
  cold-disk into Frostfall / Testing G1 / Testing G2 / Testing G3 maps dirs
  (dormant, not activated — GM activates per campaign when wanted). Seed
  hook (campaigns-admin.js:115, ungated) already gives every FUTURE campaign
  the overview at creation; existing campaigns never receive updates to the
  master afterwards (cold-copy semantics). Phase-2 campaign files left
  uncommitted pending owner commit approval.
- Open follow-ups (found during the ride, out of Phase-1 scope): legend chip
  hardcodes "1 hex = 6 miles" (HexMap.jsx:987) — wrong copy on a 24 mi/hex
  overview; terrain classification speckle needs the visual QA pass
  (correction-zone file ready); RoadLayer has no name labels.

- 2026-12-07 — Plate frame + generated rim coasts (owner bug report: Icewind
  Dale's north edge was a dead straight line, the western side looked real):
  ROOT CAUSE was the plate being a PRINTED POSTER. Its cream margin + two ink
  rules (~176–188 px of non-geography on all four sides) were being k-means
  classified as terrain, so every atlas rim led with dead-straight solid bands
  (a full-width row of forest, then desert, then forest) and land ran to the
  north-west corner that is open ocean on the plate. Fixes, all in the
  generator so every slice is corrected from one source:
  1. `plateFrame` (measured world-defs.json: L176 T188 R8014 B5140) — hex
     centres out here read as open sea. Replaces the four crude rectangle
     correction zones (which stopped at y=136/x=150 and left the inner ink rule
     in as forest/desert); `correctionZones` is now empty and stays as the
     speckle-QA hook.
  2. `naturalizeRimCoasts` — where land genuinely reaches the poster crop, the
     sea is given a generated fringe (bays/headlands/coves) from deterministic
     layered value noise, normalised per rim onto a 14–56 mi depth band at a
     210 mi wavelength so the coast is never a long straight run of hexes.
     Authored in MILES, so the atlas (6 mi/hex) and overview (24 mi/hex) grow
     the same geography at their own resolutions. Only ever floods land→water,
     and stops at a POI/road hex, so a drawn inland coast and every settlement
     survive; mid-continent sections keep their (correct) straight board edges.
  3. Section preset rects are clamped inside the frame, so a preset can never
     carve a section whose first rows are poster stock. `--preview` now renders
     the EMITTED grid as real hexes (whole world, one image) instead of a pixel
     downsample, so rim work is QA-able without a browser.
  Evidence: anchor drift unchanged (≤5.6%); atlas rim coast +5102 / overview
  +261 hexes; longest identical-depth run on the atlas north rim 10 hexes
  (was the full 462-column width); no POI newly drowned (the 9 sitting on water
  were on water before this change — Underdark entrances and the Maelstrom) and
  0 road hexes on water; regeneration byte-identical.
- 2026-12-07 — World-map overview REGENERATION lane (owner: carved sections
  could be re-carved, the overview had no refresh path — a campaign's copy is a
  snapshot and goes stale the moment the atlas is re-generated, live-measured
  528 differing hexes against the published doc). New GM-only
  `POST /api/campaigns/:c/maps/world-map` re-publishes the canonical overview
  into the campaign: it replaces the atlas-owned geography (gridSize/terrain/
  pois/roads/rivers) and carries every campaign-authored key through verbatim
  (name, description, stored view + fitVersion, partyPosition, marchingOrder,
  weather, travelState), then broadcasts `map-data-<c>-faerun-overview` so an
  open board adopts it live. The atlas's own dropdown entry ships in
  `faerun-sections.json` (`overview`), and the Carve World modal lists the World
  Map first with a `Refresh World Map` CTA (no name field — the published doc
  owns the file name). `campaigns-admin.js` now imports the seed path/filename
  from the maps lane instead of re-deriving it, so seed and refresh cannot
  drift. Gates: lint zero warnings, no-timers guard OK (49 sites), carve/generator/
  modal suites green (carve 17 incl. 5 new world-map lanes, generator 18 incl. 6
  new rim/frame cases, modal 8 new).
- Still owed after this change (owner action, NOT done by the generator): every
  campaign's published copies are stale snapshots. Re-carve the sections and
  press `Carve World → Faerûn — World Map → Refresh World Map` per campaign
  (test-campaign's Icewind Dale + overview already refreshed in place).
- 2026-12-07 — Production overview copies re-published (owner chose the cold
  path for this batch). First attempt preserved each campaign's authored keys;
  the owner then flagged that the world map had been hand-edited ONCE and
  cold-copied to the other campaigns, so that "state" was cross-campaign
  contamination, not per-campaign authoring — proved it: Frostfall / Testing G1 /
  G2 / G3 carried byte-identical `zoom` 3.1420244969799276 / `panX` 2520.487230540052
  / `panY` 2649.2140803556867 / `partyPosition` {58,43} and the SAME
  `marchingOrder` (test-campaign's 15-character roster) as test-campaign. Final
  action on COLD disk: all four replaced with the published document VERBATIM
  (byte-identical md5), which also drops the foreign `marchingOrder`,
  `travelState`, `weather` and a `fitVersion` whose stored view was fitted to the
  pre-fix geography — with no fit stamp each re-fits once on first mount, so they
  open correctly on the new coastlines. test-campaign keeps its own view + fit
  stamp + marching order (verified: its order is its own roster, and its
  zoom/pan/party are distinct from the copied group). 528 stale hexes per
  campaign corrected; all five copies validate against the route's own guards
  (`MAP_DOC_TOP_LEVEL_KEYS` unknown 0, out-of-bounds hexes 0,
  `outdoorRowsShapeError` ok, 15,138/15,138 hexes). No `.bak` left behind — the
  superseded bytes are recoverable from `git show HEAD:public/data/world-maps/`.
  LESSON for the refresh lane: preserving campaign keys is right for state the
  campaign actually authored, but a cold-copied map doc carries another
  campaign's state, so a copy-based rollout must ship the published document
  verbatim. Carved SECTIONS in production campaigns are still stale snapshots:
  re-carve (or delete + re-carve) per campaign when wanted.
