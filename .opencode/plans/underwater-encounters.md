# Underwater Encounters — Implementation Plan

**Status:** IN PROGRESS
**Origin:** owner design discussion 2026-12-31. Two water-encounter scenarios + a composite bonus.
**Plan-file location law:** this file lives in the LOCAL repo folder (`.opencode/plans/`), per owner instruction — NEVER the global `~/.opencode/plan/`.

---

## Goal

Make water encounters first-class in the dynamically generated hex-crawl maps, covering two scenarios:

- **#1 — Boat travel:** party aboard a vessel; a water monster boards (or attacks from the water). Encounter runs on a **ship deck** scene.
- **#2 — Swimming / in the water:** party is in the water. Encounter runs on an **underwater** scene (blue, sea-like items instead of trees/rocks).
- **Composite bonus (#1+):** if the grid is large enough, the ship-deck scene includes a surrounding **water ring** so water monsters (e.g. a giant squid) can attack the ship without boarding.

The #1-vs-#2 discriminator already exists: the `travel-boat` change-data key + `TravelPanel`'s terrain-contextual [Swimming | Boat] row. `terrain === 'water' && boat === true` → deck; else → underwater.

## Owner decisions (locked 2026-12-31)

1. **Scope/phasing:** ALL phases (0–4), in order.
2. **Sea-item art:** NEW art, full pipeline — 3D procedural geometry (`propGeometry.js`) + 2D sprite PNGs (`public/images/items/<type>.png`). The AAA-visual path. (Image-gen tool is credit-blocked; sanctioned route is the programmatic art-pass via throwaway venv, or a Blender batch — see playbook.)
3. **Deck scene shape:** Deck + water ring (composite). Aquatic monsters place in the water, boarders on deck.
4. **Water travel events:** YES — add ~25 water-terrain rows to `travel-events.json` so the feature fires from the travel lane (today the water pool is empty → `pickTravelEvent` returns null → water encounters can only be manually spawned).

## Per-phase workflow (owner directive 2026-12-31)

1. Implement the phase.
2. Verify — `npm run lint` + `npm run test:run`, then **live Playwright viewing** (2D *and* 3D) to confirm it looks great (AAA bar) and works, consistent with the app's UI/styles.
3. Capture **1–2 screenshots** at the end of the phase.
4. **Stop and wait for owner approval to `git commit`** (AGENTS.md: commits need express permission).
5. After approval (owner may compact): **commit**, then **persist everything the next phase needs** into THIS file (progress, decisions, exact remaining steps, file paths), then **stop and wait for a continue message**.

**Blender note:** for any phase needing Blender (2D sprite art batch / 3D GLB), tell the owner to start it if I cannot start it myself.

---

## Current-state findings (verified in code 2026-12-31)

- **Water travel exists:** `travel-boat` key (owner ruling R4, hex-crawl-travel-rework 2026-12-27). Water = 4× cost on foot (wading/swimming), 1× aboard (flat road rate). `TravelPanel.jsx` `TravelTransportRow` renders [Swimming | Boat] on water hexes, [Walking | Horseback] on land. `useTravelManagement.js` owns `boat` (line ~672: `useSyncedState('campaign', 'travel-boat', false, campaignName)`), returned at line ~1496.
- **Water hex scenes exist but are EMPTY:** `outdoorEncounterGenerator.js` `BIOME_FEATURES.water` = `{ features: [], density: 0, bgFill: '#356090' }`. A water encounter is a bare blue grid.
- **Monster-matching gap:** `useTravelManagement.js` `TERRAIN_TO_ENVIRONMENT` (line 47) has NO `water` key → water-hex combat events fall back to `['grassland']` (line 938). `monsters.json` already carries an `underwater` environment (31 monsters: giant squid, sahuagin, dragon turtle, water elemental, giant seahorse…) + `coastal`. Data-side ready; mapping missing.
- **Water can't fire from travel:** `travel-events.json` has 25 rows each for plains/forest/hills/mountains/desert/swamp/tundra/beach — **zero water rows**. `travelEventPool.js` `pickTravelEvent` (line 244) filters `row.terrain === terrain` and returns `null` on empty pool. `RESKIN_DETAILS` (line 54) has no `water` key (falls back to plains prose).
- **No ship/deck concept anywhere** — no deck prop, no hull walls, no template.
- **Spawn lanes:** (1) accepted travel event → `stageEventEncounterMap` (single reusable staging map, wipe+reseed) via `useEncounterGeneration.handleStartEncounter`; (2) manual party-marker spawn → per-encounter map. Both in `src/components/hex-map/hooks/useEncounterGeneration.js`. `handleStartEncounter(col, row, extraPlacedItems, eventTitle)` — knows `terrainType` but NOT `boat`. Caller: `HexMap.jsx` `handleEventAccept` (line ~1055) → `handleStartEncounter(pos.col, pos.row, monsterItems, evt.title)`.
- **Monster placement:** `monsterTokenPlacement.js` `generateMonsterPlacements(monsters, gridSize)` — polar random ring 6–12 cells from center, `Math.random()` (runtime, not seeded). No zone awareness.
- **Item art pipelines:**
  - 2D sprites: `public/images/items/<type>.png` (288² RGBA top-down), registry `itemSprites.js` `ART_TYPES`. Unknown types render via the "?" placeholder (`GenericPropSVG.jsx`).
  - 3D procedural species: `propGeometry.js` `PROP_SPECIES` (spruce/pine/oak/maple/willow/boulderA/boulderB) — shared by settlement board + minted maps (`Map3D/map3dScene.js` placed-item lane). Each species: `{ family, color, trunk }` + a geometry factory.
  - 3D GLB models: `src/assets/3d-map/`.
- **Walls/cover:** scene doc carries `walls: []` (array of `"x,y"` strings). `computeEffectiveWalls` (effectiveWalls.js) derives walls from base + hidden secret doors; consumed by coverService, reachability, spellOverlayService, Map.jsx, useFogOfWar, Map3D. Hull rails can ride this.
- **Cover layout:** `encounterStagingService.js` `generateCoverLayout` places `door` items as FULL cover.

---

## Phases

### Phase 0 — Water monster matching (foundational, small)
- [ ] Add `water: ['underwater', 'coastal']` to `TERRAIN_TO_ENVIRONMENT` in `src/hooks/management/useTravelManagement.js` (line 47).
- [ ] Check/update any test pinning `enhanceCombatEvent` environment mapping.
- [ ] Verify: lint + test:run. (No visual change alone — this fixes the roster suggestion; visual proof lands with Phase 1/4.)
- **Files:** `src/hooks/management/useTravelManagement.js`.

### Phase 1 — Underwater scene (scenario #2)
- [ ] Define new sea-item species in `propGeometry.js` `PROP_SPECIES` (kelp, coral, sea stack, shipwreck, debris, …) — each `{ family, color, trunk }` + 3D geometry factory.
- [ ] Author 2D sprite PNGs `public/images/items/<type>.png` (288² RGBA) — programmatic art-pass (throwaway venv) or Blender batch. **May need owner to start Blender.**
- [ ] Register new types in `itemSprites.js` `ART_TYPES`.
- [ ] Give `BIOME_FEATURES.water` in `outdoorEncounterGenerator.js` real features (weights/density/minDist), keeping seeded per-hex determinism.
- [ ] Deeper underwater `bgFill` (e.g. `#1E4A6E`) to read as submerged, distinct from surface-water `#356090`.
- [ ] Verify: lint + test:run + live Playwright (2D + 3D) — spawn a water-hex encounter, confirm sea items + blue scene render.
- **Files:** `src/services/maps/propGeometry.js`, `src/services/maps/itemSprites.js`, `src/services/encounters/outdoorEncounterGenerator.js`, `public/images/items/*.png`.

### Phase 2 — Ship-deck scene (scenario #1)
- [ ] Flow `boat` into `useEncounterGeneration.handleStartEncounter` as a scene-kind discriminator (`terrain === 'water' && boat` → deck). HexMap has `travelMgmt.boat`.
- [ ] Build a generic deck template on the 30×30 grid: centered deck region (plank floor), hull rails as `walls` (cover), 2–3 masts as obstacles, deck clutter (barrels/crates reuse existing art). Deterministic per hex.
- [ ] Players + boarders spawn on deck.
- [ ] Verify: lint + test:run + live Playwright (2D + 3D) — boat travel on water, spawn encounter, confirm deck scene.
- **Files:** `src/components/hex-map/hooks/useEncounterGeneration.js`, `src/components/hex-map/HexMap.jsx`, `src/services/encounters/outdoorEncounterGenerator.js` (or a new deck-scene module), possibly `src/services/maps/propGeometry.js` (deck/mast species).

### Phase 3 — Composite deck + water ring (giant-squid bonus)
- [ ] Deck centered in a water ring on the 30×30 grid (surface-water blue around it).
- [ ] Zone-aware monster placement: `monsterTokenPlacement.js` gains zone awareness — aquatic monsters (underwater env) place in the water ring, boarders on deck. Scene generator exposes deck/water zone metadata.
- [ ] Verify: lint + test:run + live Playwright (2D + 3D) — composite scene, aquatic monster in water, boarder on deck.
- **Files:** `src/services/encounters/monsterTokenPlacement.js`, `src/services/encounters/outdoorEncounterGenerator.js`, `src/components/hex-map/hooks/useEncounterGeneration.js`.

### Phase 4 — Water travel events (reachability)
- [x] Add water-terrain rows to `public/data/travel-events.json` — DONE: 23 rows (combat 2 / discovery 8 / hazard 3 / npc 5 / weatherChange 2 / navigation 3), mirroring the forest mix (challenges omitted — they'd need travel-challenges.json water terrains).
- [x] Add a `water` key to `RESKIN_DETAILS` in `src/services/campaign/travelEventPool.js` — DONE.
- [x] Verify — lint 0; travelEventPool/dataLoader/route-bias 81 tests + travel-lane 91 tests pass; JSON valid (224 rows, unique ids). Live event-firing is frequency-gated (random roll), not deterministically screenshot-able headlessly — noted, not claimed.
- **Files:** `public/data/travel-events.json`, `src/services/campaign/travelEventPool.js`.

### Phase 5 — Cover determination for objects + POI (LAND AND WATER) — owner-deferred 2026-12-31
Owner directive: cover for map objects/POI is a LATER phase and must apply to **land AND water**, not water-only.
- **Current state (verified 2026-12-31):** `src/services/rules/combat/coverService.js` `computeCover` already resolves cover from placed OBJECTS by type — three-quarter (`altar/table/bed/bookshelf`, +5 AC), half (`barrel/chair/chest/crate/fountain/pillar/statue`, +2 AC), full (walls + closed doors) — along the attacker→target Bresenham line (nearest covered cell wins, `sourceLabel` names the item). Applies to any attacker→target (player or monster). **POI grant NO cover** (separate layer, not in `buildCoverMap`). The 5 new sea items grant NO cover (not in the cover-type sets).
- **Scope of this phase (general, land + water):**
  - Extend cover determination to the object types that currently lack it — including the sea items (`seaStack`, `wreck`, `coral`, `kelp`, `debris`) — with sensible tiers, on BOTH land and water encounter maps (the cover map reads `placedItems` regardless of biome, so one tier table serves both).
  - Decide whether **POI** should grant cover (owner open question — POI are currently cover-free by design) or stay cover-free.
  - Decide `kelp`: cover tier vs vision-obscurement (kelp blocks sight more than it stops attacks).
  - Keep the existing furniture tiers + walls/closed-door full cover unchanged (extend, don't rewrite).
- **Files (expected):** `src/services/rules/combat/coverService.js` (tier sets), possibly a POI-cover path if owner wants it.

---

## Underwater MOVEMENT rules (owner-added 2026-12-31 — book-consistent, per owner)

The owner added two standing rules for underwater encounters, confirmed "consistent with the written rules":

- **Rule A — half speed without a swim speed:** any creature with NO swim speed still moves while underwater, at **1/2 its walking speed**. On a **boat** encounter it uses its **standard walking speed**. The rule applies **only when the creature is in the water** (the underwater-encounter scene), never on land/deck.
- **Rule B — underwater acts like flying:** underwater movement is 3D (swim up and down), i.e. it behaves like a flying creature's movement rather than ground locomotion.

### Where the rules hook (seams verified in code 2026-12-31)

The app HAS a movement-budget enforcement lane (opt-in via `campaign.enforcement.movementBudget` = "clamp token drags to remaining speed", `src/config/enforcementPresets.js:73`):

- `src/services/combat/turnState.js` — `resolveSpeedFeet(mover, characters)` is the SINGLE speed resolution (explicit `speedFeet`/`speed` → sheet → `DEFAULT_SPEED_FEET`); `remainingMovement(turnState, name, speedFeet)`.
- `src/services/combat/movementBudget.js` — `clampMovementDrop({ turnState, creatureName, speedFeet, from, to, obstacles, terrain, gridSize })` clamps a drag to the remaining budget; it already receives `obstacles` + `terrain`.
- Board drag lanes: `usePlayerDragging` / `useSelectMove` read the budget (speed-resolution tests cite them).

**Rule A implementation shape:** at the point the movement budget's `speedFeet` is resolved for a mover (`resolveSpeedFeet` in `turnState.js`, consumed by `useSelectMove.js:57` / `usePlayerDragging` and `clampMovementDrop` in `movementBudget.js`), when the encounter is an UNDERWATER scene AND the mover has no swim speed → `speedFeet = walkFeet / 2`; with a swim speed → the swim speed; on a boat/land scene → full walk. Needs an "underwater vs boat vs land" context at the clamp seam (the encounter's scene-kind / parent terrain) + the mover's swim-speed read (bestiary `speed.swim` / sheet).
**Rule B implementation shape — REUSE THE FLIGHT ALTITUDE BANDS (owner 2026-12-31: "what we already implemented for flying on maps we can use for swimming just at the reduced speed"):** `src/services/maps/tokenAltitude.js` already models vertical movement — `altitudeFt` on the token row, `getAltitudeFt`/`isAirborne`/`altitudeBand` (ground vs airborne), the 5-ft `stepAltitude` stepper (token menu + 3D), and the per-band occupancy law ("a flyer may occupy the cell above a walker"). Swimming reuses this vertical band/stepper machinery (underwater depth == altitude band, up/down via the stepper) — NOT a new mechanic — with Rule A's reduced speed applied to the movement budget. The one open call: whether an underwater mover lives in the existing `airborne` band or gets its own `submerged` band (occupancy law per band), and whether the 2D board shows depth (badge/stepper) or 3D-only.

**Status:** IMPLEMENTED ✅ (owner 2026-12-31: "handle monster swimming now") — commit pending owner approval.
- **Rule A (half speed w/o swim):** `turnState.js` adds `resolveSwimSpeedFeet` (explicit row → character sheet → bestiary by name/index) + `resolveMoveCeilingFeet` underwater mode (swimmer bills swim; non-swimmer bills floor(walk/2); boat exception `onBoat` inert until Phase 2's scene-kind). In-water context = `mapData.parentTerrain === 'water'` via `moveModeCtx` in `tokenMoveCommit.js`.
- **Rule B (underwater = vertical/flying):** `altitudeCommit.js` fly gate OPEN in water (`groundTakeoffBlocked` skips the fly requirement when `inWater`) + mode-aware vertical ceiling (`verticalCeiling`).
- **Threaded:** `monsters` (bestiary, so MONSTER swimmers resolve) + water ctx through `tokenMoveCommit` (computeMoveContext/resolveMovementBudgetDrop/commitTokenMove), `usePlayerDragging`, `useSelectMove` (clampSelectOffset ctx), `Map.jsx` (both lanes + commitAltitudeStep + its two doors), `Map3D.jsx` (computeMoveContext + deps).
- **Verification:** new pins `turnState.underwater-movement.test.js` (10) + `altitudeCommit.underwater.test.js` (4); FULL suite 4232 files / 39118 tests pass; eslint 0. Live drag-clamp is enforcement-gated + needs an underwater board + a real drag — not deterministically screenshot-able headlessly; noted, not claimed.

---

## Verification & discovery (every phase, per owner)

- Live Playwright verification (2D + 3D), AAA visual bar, consistent with app UI/styles.
- **Playwright screenshots save to `.playwright-mcp/` (gitignored) — NEVER the repo root (owner law 2026-12-31: screenshots must not commit with the project).**
- `npm run lint` + `npm run test:run` each phase.
- **e2e-explore discovery:** record the feature as a Coverage row in `docs/app-exploration.md` (the map the command reads), naming source paths, so the next exploratory run descends it. Do this at the end (after Phase 4) or per-phase as appropriate.

## Constraints reminder

- JS not TS; ES modules; no inline styles; no `!important`; Font Awesome icons; scoped component CSS; reuse global CSS.
- Server-first state (no localStorage game state); `useSyncedState` for game data.
- No game timers (turn-based only).
- Data authority: `public/data/**` is canonical; JSON wins over code.
- No backward-compatibility / no legacy fallbacks.
- test-campaign is the ONLY campaign for create/edit/delete.
- `isWithinRange` fail-open (theater of the mind) — never add fail-closed range rejection.

---

## Progress log

*(updated after each phase — persist next-phase context here before stopping)*

### Phase 0
- **Status:** COMPLETE ✅
- **Commit:** `5faf5ff18` — "Underwater encounters Phase 0: water-hex monster matching"
- **What changed:** `TERRAIN_TO_ENVIRONMENT` in `src/hooks/management/useTravelManagement.js` gains `water: ['underwater', 'coastal']` (with explanatory comment). New test in `useTravelManagement.test.js` pins the water→underwater/coastal seam.
- **Verification:** 47 travel-management tests pass; `eslint` clean; real-data sanity check — `monsters.json` has 106 aquatic/coastal monsters and the suggestion engine finds in-band candidates at every party level (lvl1: Giant Sea Horse/Brass Dragon Wyrmling; lvl5: Archelon/Kuo-toa Monitor).
- **No UI screenshot** — backend wiring; effect observable only when a water encounter fires (needs Phase 4). Owner approved standalone commit.

### Phase 1 — UNDERWATER SCENE
- **Status:** COMPLETE ✅ — committed
- **Commit:** `a2aba2ad8` — "Underwater encounters Phase 1: underwater scene" (12 files: sea_items.py + 5 sprites + propGeometry/map3dScene/PlacedItems/generator/test + plan). NOT committed (test-campaign sandbox, intentional): `audit-wilds.json` terrain paint + `underwater-preview.json` verification map.
- **What changed:**
  - `scripts/item-art/sea_items.py` (NEW): Blender-MCP `bpy` batch rendering 5 sea-item sprites (288² RGBA, top-down ortho ~20° tilt, transparent, sRGB→linear colors) to `public/images/items/{kelp,coral,seaStack,wreck,debris}.png`. Run via `execute_blender_code` (Blender 5.2.2 LTS, owner started it).
  - `src/services/maps/propGeometry.js`: `PROP_SPECIES` gains the 5 sea species (family === own id) + `SEA_ITEM_TYPES`/`isSeaItem` + `createSeaItemGeometries(THREE, type)` procedural 3D factories (multi-part {geo,color}).
  - `src/components/map/Map3D/map3dScene.js`: `_speciesProto` sea branch (multi-part add).
  - `src/components/map/PlacedItems.jsx`: sea family lane (own-sprite 2D dispatch).
  - `src/services/encounters/outdoorEncounterGenerator.js`: `BIOME_FEATURES.water` gains the seabed scatter (kelp/coral/debris/seaStack/wreck weights, density 0.025) + deeper submerged `bgFill #1E4A6E`.
  - `src/services/encounters/outdoorEncounterGenerator.test.js`: water contract row updated (bgFill + sea allowedTypes); non-vacuity branch simplified (no empty biome remains).
- **Verification:** 3249/3249 tests pass; `eslint` 0 warnings/0 errors on all changed files; live Playwright in test-campaign: created an "Underwater Preview" map (API) with the 5 sea types + water bgFill → 2D renders deep-blue seabed + sprites; 3D renders procedural sea geometry tinted by bgFill ("17 items"). Screenshots: `phase1-underwater-2d.png`, `phase1-underwater-2d-zoom.png`, `phase1-underwater-3d.png` (in `.playwright-mcp/`, gitignored — owner law: Playwright screenshots never commit). Individual 288² sprites reviewed in-conversation (style-consistent low-poly).
- **Notes / mutations to record:** during verification I painted a few water hexes in Audit Wilds (test-campaign sandbox; party hex (10,12) now water) and created the "Underwater Preview" map (left in place for owner inspection — delete on request). The party-marker Start-Encounter confirm flow was fiddly to drive headlessly (context-menu confirm didn't register via synthetic clicks); the generator→arena spawn path is unit-tested instead.
- **Fixtures committed for e2e-explore (`8f1d955a6`, renamed displayName `8f1d955a6`+):** test-campaign map displayName **"Underwater Encounter Map"** (file `maps/underwater-preview.json` — 30×30 underwater board, all 5 sea types; the displayName is what the Maps list + e2e-explore show, so it was renamed off "Preview" for clarity) + `maps/audit-wilds.json` water hexes around (10,12). Owner 2026-12-31: ok to save underwater maps to speed up later e2e-explore runs; name it so e2e-explore knows it's the underwater map. A Coverage/discovery entry for the underwater feature lives in `docs/app-exploration.md` ("awaiting first e2e-explore descent").
- **Next:** movement-rules phase (Rules A + B above), or Phase 2 (ship deck) / Phase 5 (cover) on owner call.

### Phase 4 — Water travel events
- **Status:** COMPLETE ✅ (data + unit-verified) — commit pending owner approval
- **What changed:** 23 water-terrain rows appended to `public/data/travel-events.json` (combat 2 / discovery 8 / hazard 3 / npc 5 / weatherChange 2 / navigation 3 — mirrors the forest mix; challenges omitted, they'd need travel-challenges.json water terrains); `RESKIN_DETAILS.water` added to `travelEventPool.js`.
- **Verification:** JSON valid (224 rows, unique ids); travelEventPool/dataLoader/route-bias 81 tests + travel-lane 91 tests pass; eslint 0. Live event-firing is frequency-gated (random roll), not deterministically screenshot-able headlessly — noted, not claimed.
- **Movement-rules sequencing note:** investigation showed Rules A+B is a MULTI-LANE effort, not a quick add — the movement-budget clamp lives in `tokenMoveCommit`/`useSelectMove`/`usePlayerDragging` with only `characters` in scope (monster swim speeds are a documented carry, not a resolved lane, so aquatic monsters would be mis-halved without bestiary swim plumbing), and the boat-vs-underwater fork needs Phase 2's scene-kind. Sequenced AFTER Phase 2 (ship deck) unless the owner directs otherwise. Phase 4 (data, low-risk, unblocks travel reachability) was taken as the completable next step.
