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
- [ ] Add ~25 water-terrain rows to `public/data/travel-events.json` (combat/hazard/discovery/weather/navigation mix). Combat rows are seeds; roster substituted by the (Phase-0-fixed) suggestion engine.
- [ ] Add a `water` key to `RESKIN_DETAILS` in `src/services/campaign/travelEventPool.js`.
- [ ] Verify: lint + test:run + live Playwright — water-hex travel fires a wander event end-to-end.
- **Files:** `public/data/travel-events.json`, `src/services/campaign/travelEventPool.js`.

---

## Verification & discovery (every phase, per owner)

- Live Playwright verification (2D + 3D), AAA visual bar, consistent with app UI/styles.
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
- **Status:** NOT STARTED
- (fill in on completion: what changed, test results, screenshot paths, commit hash, next-phase notes)