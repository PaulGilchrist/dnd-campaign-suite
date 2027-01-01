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

### Phase 2 — Ship-deck scene (scenario #1) — DESIGN BRIEF (persisted for the large effort)

**Goal (owner scenario #1):** party traveling by **BOAT**; a water monster boards (or attacks from the water). The encounter runs on a **ship deck** scene instead of an open seabed.

**Discriminator (already exists):** the `travel-boat` change-data key + `TravelPanel`'s terrain-contextual [Swimming | Boat] row. `terrain === 'water' && boat === true` → deck; `terrain === 'water' && !boat` → underwater (Phase 1, done). The boat flag lives in `useTravelManagement` (`boat`, ~line 672) and is returned from the hook; it must flow into the spawn seam (`useEncounterGeneration.handleStartEncounter`) as a **scene-kind**.

**What exists (reuse — do not rebuild):**
- Scene generation: `outdoorEncounterGenerator.generateOutdoorEncounter(terrainType, gridSize, marchingOrder, col, row)` — deterministic per-hex; BIOME_FEATURES per terrain; bgFill; players centered; `walls: []`.
- Water biome (Phase 1) = the underwater scene (`bgFill #1E4A6E` + sea scatter).
- Walls/cover: scene doc `walls` ("x,y" strings) → `computeEffectiveWalls`; `coverService` object tiers. Hull rails can ride `walls`.
- Placed-item art: existing sprites (`barrel`, `crate`, `pillar`, …) reusable for deck clutter; `PROP_SPECIES` procedural 3D; `itemSprites` registry.
- Monster placement: `monsterTokenPlacement.generateMonsterPlacements` (polar ring 6–12 from center).
- Movement rules (committed `71bf526f1`): in-water context = `parentTerrain === 'water'` via `moveModeCtx`. **A DECK scene is NOT "in water" for movement** (the party is aboard) — the deck scene-kind must make `moveModeCtx`/`resolveAltitudeStep` treat it as deck (full walk), which is exactly why the boat/scene-kind plumbing matters for movement too.

**Build checklist:**
- [x] Scene-kind discriminator: `'biome' | 'underwater' | 'shipDeck'`, derived at the spawn seam from terrain + boat; `boat` flows from `HexMap` (`travelMgmt.boat`) → `useEncounterGeneration`. DONE.
- [x] Generic ship-deck template: `generateShipDeckEncounter` — centered deck rect, hull rails as `walls`, 2 masts (pillar) + seeded barrel/crate clutter, players centered, wood `bgFill #8A6F47`, `sceneKind 'shipDeck'`. DONE.
- [x] Players + boarders on deck; deck movement = full walk (`moveModeCtx` reads `sceneKind`: shipDeck→onBoat full walk, underwater→swim/half). DONE.
- [x] Verify: lint 0; generator 24 + useEncounterGeneration 12 + full affected suites 617 files/6958 tests; **server map-doc whitelist now accepts `sceneKind`** (`MAP_DOC_TOP_LEVEL_KEYS` + indoor create builder — the PUT had 400'd on it); live 2D+3D deck verified (`.playwright-mcp/phase2-shipdeck-2d/3d.png`). DONE.

**Phase 3 (composite) interplay:** if the grid is large enough the deck sits in a **surrounding water ring** so water monsters (giant squid) attack from the water without boarding. Aquatic monsters place in the water ring, boarders on deck (zone-aware `monsterTokenPlacement`). Water ring uses surface blue `#356090`, distinct from submerged `#1E4A6E`.

**Decisions LOCKED (owner 2026-12-31 — all four recommendations accepted):**
1. **Deck fidelity = full tactical deck:** hull rails as `walls` (cover), 2–3 masts (obstacles), deck clutter (barrels/crates/pillars — reuse existing art). No new art pipeline for clutter.
2. **Scene-kind = explicit `sceneKind` field** on the encounter doc (`'biome' | 'underwater' | 'shipDeck'`). `parentTerrain` stays `'water'` (the sea around); `sceneKind` distinguishes deck from submerged. ONE stored read shared by movement (deck = not-in-water, full walk), monster zoning, and rendering.
3. **Stamp `sceneKind` at spawn** so the arena doc is self-describing (survives travel ending / reload / SSE re-adopt). The live `travel-boat` flag is NOT copied separately — `sceneKind` is the persisted identity.
4. **Monster zones (Phase 3) = zone by capability:** aquatic monsters (bestiary `underwater`/`coastal` or a swim speed) → water ring; non-swimmers/boarders → deck. Phase 2 (deck-only) = all on deck.

**Campaign-type-agnostic (owner clarification 2026-12-31):** the deck scene is NOT arena-specific — it spawns through the standard encounter lane (hex-crawl travel events + manual party-marker spawn) that exists in EVERY campaign type (full hex-crawl campaigns included, not just the arena quick-create variant). Never gate it to arena campaigns; the earlier "arena" wording in this plan was loose shorthand for "encounter map."

**PIVOT (owner 2026-12-31) — wall-hull + per-cell deck layer ABANDONED; Blender ship on an all-water map:**
Two attempts failed for a structural reason: (1) wall-based hulls read blocky/"a room" because **a wall always fills a full grid square** — you cannot draw a smooth ship-shaped hull outline with full-cell walls; (2) the per-cell `deckCells` wood layer compounded the blockiness and hit a save-persistence mismatch (PUT 200 but readback showed old bgFill / 0 deckCells — root cause unconfirmed). 
**New direction:** generate the **ship in Blender** (a ship-shaped model / top-down sprite with a pointed bow + rounded stern), then **place it on an all-water map** (`bgFill` = water, exactly like the Phase-1 underwater scene). The ship asset sits above the water; **grid lines must stay visible** either drawn ON the ship or showing through it from the water map's grid below, so the GM can still measure and place tokens on deck cells.
- Implications: the ship becomes a placed visual asset (2D sprite and/or 3D GLB) rather than walls+deckCells; the deck's WALKABLE cells still exist underneath (the overlay is visual; the grid/cells are the play surface). Decide sprite (2D) vs GLB (3D) vs both.
- `sceneKind 'shipDeck'` + the movement rules (full walk aboard, `moveModeCtx` onBoat) stay as-is.
- The abandoned `deckCells` render layer in `GridAndWalls.jsx` + the `deckCells` server-whitelist entry can be reverted OR kept dormant; the Blender-ship path does not need them.

**SPRITE LANE (built 2026-12-31, owner-verified direction):**
- Mechanism: new optional map-doc field `sceneArt { image, gridX, gridY, cellsW, cellsH }` (server whitelist + indoor create-builder passthrough) rendered by `GridAndWalls.jsx` as an SVG `<image>` BETWEEN the water `bgFill` and the grid lines — grid shows THROUGH the ship; `.map-scene-art { pointer-events: none }` so clicks reach the grid. Generator `generateShipDeckEncounter` stamps it from `shipDeckLayout.js` (the ONE source: hull half-beam columns, art bounds, fittings, spawn cells, `SHIP_DECK_GRID`).
- **Scale (owner 2026-12-31: "2D ship is too small ... larger grid 40x40/50x50+ for a real sized ship"):** ship-deck encounters spawn on a **50×50** board (`SHIP_DECK_GRID`, selected at the spawn seam in `useEncounterGeneration`) with a **36-cell (180 ft) galleon, 13-cell beam** (bow-left pointed prow + bowsprit/figurehead, rounded transom stern, centerline y=6) — ~72% board width, ~350 walkable deck cells, water margins for the Phase-3 ring.
- **Detail (owner: "Blender could make it look exactly like the image with much greater detail"):** `scripts/map-art/ship_deck.py` rewritten — procedural WOOD-GRAIN materials (Wave texture banded across the plank → dark→light ramp), plank-by-plank deck with seams, continuous bulwark rails + posts, rigging stays, segmented furled-sail bundles + rope straps, coaming-framed lattice hatch, helm ring + spokes, hooped barrels, banded crates, capstan, stern-cabin rail, ~7 guns/side, foam ring at the hull line. Straight top-down ortho, 96 px/cell, transparent film. NOT a pixel-copy of the reference (copyrighted painterly art) — a rich original in the same spirit.
- **Verification state:** 2D sprite verified live on the 30×30 draft (ship read + grid-through confirmed, screenshot `.playwright-mcp/phase2-shipdeck-sprite-2d.png`); the 36-cell detail re-render + 50×50 live verify were BLOCKED on the Blender MCP disconnecting ("Not connected to Blender") — owner to restart live Blender, then re-render (`S.build()`), re-seed the fixture, screenshot 2D (+3D honest note: 3D shows water + tokens only; procedural/GLB ship in 3D = follow-up).
- **Root cause of the earlier "save-persistence mismatch" (SOLVED — harness artifact, NOT an app defect):** a STALE verification tab (old map state + live SSE) re-saved its stale shape over a fresh PUT when the re-seed broadcast. With the stray tab closed, the doc is stable across the changeData debounce (polled 7s: bgFill/sceneArt/players intact). Same family as the Single-GM-Machine ruling's out-of-scope stale-second-tab writes; QA hygiene rule: close/navigate away stale map tabs before re-seeding fixtures.

**Seams/files (expected):** `src/components/hex-map/hooks/useEncounterGeneration.js`, `src/components/hex-map/HexMap.jsx`, `src/services/encounters/outdoorEncounterGenerator.js` (or a new deck-scene module), `src/services/encounters/monsterTokenPlacement.js` (Phase 3 zones), `src/services/maps/propGeometry.js` (bespoke deck/mast species if wanted), `src/services/maps/tokenMoveCommit.js` (`moveModeCtx` deck = not-in-water).

---

## Committed state (as of this persist, 2026-12-31)

| Piece | Commit |
|---|---|
| Phase 0 — water-hex monster matching | `5faf5ff18` |
| Phase 1 — underwater scene (sprites + 3D + biome) | `a2aba2ad8` |
| Saved underwater fixtures for e2e-explore | `8f1d955a6` |
| Rename saved map to "Underwater Encounter Map" | `dee577743` |
| Phase 4 — water travel events | `1d776b1d2` |
| Movement rules A+B (monster swimming) | `71bf526f1` |
| Phase 2 — ship-deck encounter scene (sprite + GLB + door + fixes) | `adb96c88b` |
| Phase 3 — water-ring zoning + 3D monster movement + data curation | `79716f330` |
| Phase 5 — cover ladder for every physical object + settlement routing | `6150978b3` |

**Still queued:** Phase 3 (composite deck + water ring, zone-aware placement), Phase 5 (cover for objects + POI, land AND water — owner-deferred). Owner has NOT yet picked the order; optional rider: baked grain textures for the ship GLB.

### Phase 3 — Composite deck + water ring (giant-squid bonus) — CLOSED 2026-12-31, commit `79716f330`
- [x] Deck centered in a water ring (the Phase-2 board already IS the composite: hull sprite centered on the all-water `#356090` board; the ring is the water margin).
- [x] Zone-aware monster placement: `shipDeckLayout.js` owns the zone metadata (`isShipDeckCellAt` hull-curve cell predicate + `shipFittingCells` + `shipWaterSpawnRing` Chebyshev band); `monsterTokenPlacement.js` gains `generateShipDeckMonsterPlacements` + `placeShipDeckMonsters`; `mintScene` swaps the caller's 30-grid rows for the zone-placed roster on shipDeck mints.
- [x] Verify: lint 0 + suite 4235 files / 39154 tests + live Playwright 2D+3D (ring roster renders; swimmer moved water→water and boarder deck→deck in 3D by GM click).
- **Files:** `src/services/encounters/shipDeckLayout.js`, `src/services/encounters/monsterTokenPlacement.js`, `src/components/hex-map/hooks/useEncounterGeneration.js`, `src/services/encounters/encounterStagingService.js`, `src/components/map/Map3D/map3dScene.js`, `src/components/map/Map3D/Map3D.jsx`, `src/components/map/Map.jsx`.
- **Capability rule (orchestrator-decided, data-proven):** swim SPEED, not the `underwater` environment — the app's own bestiary lists Pirate/Pirate Captain/Pirate Admiral as underwater-dwelling (they board: swim 0) while Kraken/sharks/merrows carry no underwater env (they swim). `speedModeToFeet` (turnState.js, exported) is the ONE parser, shared with movement Rule A.
- **Spawn proximity (live-caught defect):** uniform ring sampling dropped krakens in far corners (owner live-check) — swimmers now spawn in `shipWaterSpawnRing` (Chebyshev radius 8 around the hull: they surface ALONGSIDE the ship).
- **Owner-added scope (verbatim "monster should be movable in 3D by the GM"):** 3D selection/move lane extended to creature tokens — `_creatureTokens` registry in `_buildNpcs`, screen-space pick covers creatures (avatar-centre anchor 46×span — the +35 puck-top anchor mis-picked), Map3D.jsx selection `kind:'item'` + `commitSelectionDestination`/`selectAtPick`/`selectCreatureOnCell` hoists (complexity ratchet), Map.jsx `onMonsterMove` mirrors the settled 2D GM-free-move law (clamp → placedItems row write → opportunity trigger; NO budget clamp, NO occupancy redirect — owner decision 2026-11-10). Ship-deck pick = raycast the ship mesh first, water plane on miss. Live-verified: Kraken (26,31)→(22,44) water; Ogre (14,20)→(34,26) deck.
- **Staging gap fixed:** shipDeck staging maps now carry `sceneArt` (the ship rendered on travel-event staging boards) and skip the random cover layout (`coverLayout:false` — fittings are sprite art; barrels/doors would double-render or float).

### Phase 4 — Water travel events (reachability)
- [x] Add water-terrain rows to `public/data/travel-events.json` — DONE: 23 rows (combat 2 / discovery 8 / hazard 3 / npc 5 / weatherChange 2 / navigation 3), mirroring the forest mix (challenges omitted — they'd need travel-challenges.json water terrains).
- [x] Add a `water` key to `RESKIN_DETAILS` in `src/services/campaign/travelEventPool.js` — DONE.
- [x] Verify — lint 0; travelEventPool/dataLoader/route-bias 81 tests + travel-lane 91 tests pass; JSON valid (224 rows, unique ids). Live event-firing is frequency-gated (random roll), not deterministically screenshot-able headlessly — noted, not claimed.
- **Files:** `public/data/travel-events.json`, `src/services/campaign/travelEventPool.js`.

### Phase 5 — Cover ladder for every physical object — CLOSED 2027-01-01
Owner laws (verbatim, in order): cover for objects must apply to **land AND water**; "cover does not have to be dense, just has to have something that can optionally be used strategically"; "basically any game object on the map that is not just a UI overlay (ex: room names or spell overlays are UI overlays with no cover since they are not really there), needs a cover value. I guess there are some exceptions like traps would not afford cover, but a wall would, a door would, etc."; "Cover will always be one of none, 1/2, 3/4, or full. Rules show how much AC bonus each provides."; "Wall is full cover / Closed door is full cover / bookshelf is full cover … think about how big an item is compared to a player and if they can fully or only partially hide behind it. Example: A tree is tall, but usually not as wide as a player so not full cover. But a bookshelf is as tall and wider than a player so can be full cover … No way to shoot an arrow through a closed door so full cover"; "arrow slit is 3/4 cover"; "maps without some cover to leverage are boring."
- **Tier table shipped (`coverService.js`, one table serving land AND water — the cover map reads `placedItems` regardless of biome):**
  - **FULL:** walls-lane rows, closed doors, hidden-then-closed secret doors (existing) + the **bookshelf** item (owner worked example: as tall AND wider than a player ⇒ full hide; the FULL-item tier names its `sourceLabel`; consumer's `isAutoMiss` face unchanged).
  - **¾ (+5):** altar, table, bed, wreck, seaStack, **arrowSlitWall** (owner ruling: wall segment with a firing gap).
  - **½ (+2):** barrel, chair, chest, crate, fountain, pillar, statue, coral, debris, firepit, tree, boulder, oak, spruce, pine, willow, maple, boulderA, boulderB (trees/boulders: owner worked example — tall but NARROW ⇒ partial).
  - **None (documented physical-but-not-obstacle exceptions):** trap (owner's own example), torch (wall-mounted chrome), web (hazard), stairs (walkable structure), skeleton (flat remains), bush + kelp (soft flora — vision obscurement is GM-enforced per the app's established ink-cloud/darkness pattern; no obscurement engine exists and adding one is feature-sized).
  - **UI overlays** (room names/POI pins/spell overlays) never enter `placedItems` — cover-free by construction (owner's own example). **POI lane = markers** (indoor renders text labels) ⇒ stay cover-free by design.
- **Follow-on:** staging's ¾ furniture set dropped bookshelf (now FULL; staging ¾ producers = altar/bed/table).
- **Settlement buildings = FULL cover — IMPLEMENTED (owner correction: "But I can make a settlement map active"):** settlement maps ARE in the maps lane (activatable), so the settlement document IS the combat surface's mapData. `coverService.coverObstacleWalls(mapData)` synthesizes each building's footprint cells (`settlementGeometry.occupiedCells` — the same enumeration the server occupancy gate uses) as wall keys; the two cover consumers (contextBuilder-map `applyCoverModifiers`, damageRoll `computeCoverAdjustment`) share that ONE synthesis point. Battle-map docs carry no `buildings` lane ⇒ byte-identical reads. Two test mocks (contextBuilder-map.test, buildAttackContext-map.test) moved to importActual-spread (the real helper must ride; only computeCover stubbed). Live-verified: qa-town-40's 36-cell building synthesizes into 250 wall cells; a shot THROUGH it = full, AROUND it = none.
- **Verification:** coverService matrix pins (50 tests) + staging pins; live in-browser probe of the REAL module against the underwater fixture's own items (wreck/seaStack ¾, coral/debris ½, kelp none) and the full ladder (door full, bookshelf full, arrowSlitWall ¾, oak/tree/boulder/firepit ½, trap/torch/web/stairs/skeleton/bush none). Suite 4235 files / 39172 tests; eslint 0.
- **Files:** `src/services/rules/combat/coverService.js` (+test), `src/services/encounters/encounterStagingService.js` (+test comment).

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

### Phase 2 — Ship-deck scene: CLOSED state (2026-12-31)
- **Status:** COMPLETE, all lanes live-verified on test-campaign; commit `adb96c88b` (Frostfall production changes EXCLUDED from the commit — owner's own delete/re-carve, left uncommitted for the owner).
- **Ship model (v6):** `scripts/map-art/ship_deck.py` — smooth cosine sheer (concave bow to a point, blunt rounded stern), tapered hull loft (keel below waterline, 62%-beam waterline, full-beam wale at DOUBLE freeboard per owner), foam collar at the beam line, catwalk + plank seams + transverse frames, masts 11/14 cells with yards-under-sail + crow's nests, stern cabin + lanterns + tiller, guns, hatch, helm, capstan. Model once → top-down ortho render = 2D sprite (`public/images/maps/ship-sloop.png`); glTF export = `src/assets/3d-map/ship-galleon.glb` for the 3D lane. Layout single source: `src/services/encounters/shipDeckLayout.js` (42-cell/210 ft hull, 13-cell beam, `SHIP_DECK_GRID = 50`).
- **Lanes:** `sceneArt` map-doc field (server whitelist + create-builder passthrough) rendered by `GridAndWalls.jsx` between the water `bgFill` and the grid lines (grid shows THROUGH the deck); `map3dScene._buildShipDeck` mounts the GLB bbox-recentred with the z-flip + DoubleSide and `SHIP_DECK_TOP_CELLS` token lift (avatars ride the DECK); 3D pick = deck plane + screen-space token pick (parallax fix); mint-confirm transport row (Swimming|Boat on water hexes) threads `waterMode` → sceneKind; re-mint on an occupied hex REUSES the arena (pre-check) instead of the create lane's duplicate-name 400; water combat travel-event weights rebalanced 15/10 → 45/40; `useNpcImageCache` resolves monster-type rows too (Ogre portrait fix) with per-item resilience; `findBestiaryMonster` honest-null guard.
- **Verification:** suite 4232 files / 39121 tests, eslint 0; live: 2D sprite + grid-through, 3D GLB ship + tokens on deck, boat/swim door mints, drag-encounter-onto-ship (single controlled drop = single row), re-mint reuse (zero 400s). Screenshots in `.playwright-mcp/` (gitignored).
- **Frostfall 400 (CLOSED by owner):** door 400'd on production Frostfall (duplicate-name create 400 on an already-minted hex + stale prod state); door now pre-checks and reuses; owner additionally deleted all Frostfall maps and re-carved the world map themselves (owner action). Read-only diagnosis: Frostfall-shaped create names replay 201 on test-campaign; Frostfall carried a past successful land mint.
- **Follow-ups queued:** Phase 3 (composite deck + water ring, zone-aware monster placement), Phase 5 (cover for objects + POI, land AND water), optional 3D ship polish (baked grain textures for the GLB).

### DATA FIX — monsters.json `environments` curation (owner ruling 2026-12-31)
- **Discovery (Phase 3 audit):** the app-curated `environments` field (NOT book data — owner: "was not in the book, so we made best guess for each at the time") was misclassifying water monsters: Pirate/Pirate Captain/Pirate Admiral tagged `underwater` (they board — swim 0); Giant/Reef/Hunter Shark, Killer Whale, Giant Octopus, Octopus, Plesiosaurus tagged `forest`; Crab/Giant Crab/Sea Hag tagged `forest`; Kraken/Merrow/Chuul/Kuo-Toa/Aboleth/Water Elemental/Water Weird/Marid/Hydra tagged `underdark` only — invisible to the water encounter pool (Phase 0 maps water hexes → `['underwater','coastal']`).
- **Owner ruling (verbatim):** "Environment for monsters was not in the book, so we made best guess for each at the time so some may be wrong but we can fix them to make more sense."
- **Owner correction (verbatim):** "There are lakes on the map, not just sea water" — the app's single `water` terrain cannot distinguish sea from lake, so the pool must carry BOTH sea AND freshwater water-hunters. The first-pass "sea-focused" boundary was wrong.
- **Fix applied (36 rows, `public/data/monsters.json`):** (1) REMOVE bogus `underwater` from the 3 pirate rows (keep `coastal`); (2) REPLACE absurd `forest` — 7 sea creatures → `underwater` (sharks ×3, killer whale, octopuses ×2, plesiosaurus), 3 shore creatures → `coastal` (crab ×2, sea hag); (3) ADD `underwater` additively to the 9 deep-water dwellers (existing tags kept — the Kuo-Toa family precedent `["underdark","underwater"]` is additive, and subterranean-water lore makes `underdark` defensible); (4) ADD `underwater` additively to the 14 FRESHWATER water-hunters (owner lake correction): crocodiles ×2, bullywugs ×3, frogs/toads ×3, hippopotamus, lizardfolk family ×5 — all amphibious/aquatic hunters with swim speeds, habitat tags kept.
- **Deliberately left:** incidental swimmers that are NOT water-hunters (bears, land snakes, shambling mound, gibbering mouther, mud/flying snake, planar lords Apep/Demogorgon); the Animated Object 12-environment catch-all (intentional "appears anywhere" pattern). A full 636-row re-curation remains OPEN as a future effort.
- **Verification:** JSON valid (636 rows, byte-identical re-stringify formatting); water pool now 139 monsters (84 swimmers) — sea line (Kraken, sharks, merrows, water weirds) AND lake line (crocodiles, bullywugs, lizardfolk, hippos) both pool-visible; zero non-swimmers tagged `underwater` except the catch-all. No code follow-through needed (the pool reads `environments` generically). Rides the Phase 3 commit.
- **Placement-rule independence:** the Phase-3 zone placement reads swim SPEED (not `environments`) — the same read movement Rule A uses — so it was already correct regardless of this fix; the fix improves what the water pool SUGGESTS.

### PRE-COMPACT STATE (2026-12-31, before the next phase)
- **Working tree:** ONLY the owner's Frostfall production changes remain uncommitted (D `faerun-overview.json`, D `test.json`, M `icewind-dale.json`, ?? `data/dungeons.json`, ?? `faern--icewind-dale--the-spine---encounter-at-856.json`) — the owner's own delete/re-carve. Agents must NOT commit or touch them (production lockdown); leave them uncommitted for the owner.
- **Baseline:** suite 4232 files / 39121 tests green; eslint 0. Dev stack = `npm run dev` in a background shell; SERVER-side changes need a server restart, and vite's `import.meta.glob` picks up new asset files only after a restart.
- **Next-phase decision PENDING:** owner to pick Phase 3 vs Phase 5 (briefs above). Phase 3 seams: `monsterTokenPlacement.generateMonsterPlacements` (zone by capability — aquatic monsters → water ring, boarders → deck); ring water = surface `#356090` (submerged is `#1E4A6E`); the shipDeck board is 50×50 with water margins. Phase 5 seams: `coverService.js` tier sets (sea items AND POI currently grant NO cover; open questions: kelp = cover vs vision-obscurement, POI cover yes/no); one tier table serves land + water (the cover map reads `placedItems` regardless of biome).
- **Standing rules that survive compacts:** Playwright screenshots ONLY in `.playwright-mcp/` (gitignored, never commit); STOP for owner approval before each git commit; `test-campaign` is the only campaign agents may create/edit/clear/delete; server-first state (no localStorage game state); no game timers; no-legacy policy; `public/data/**` is the rules-data authority.
- **Phase-2 lanes the next phase reuses:** `sceneKind` ('biome' | 'underwater' | 'shipDeck') + the `sceneArt` map-doc field (server whitelist + create-builder passthrough); `SHIP_DECK_GRID = 50`; `SHIP_DECK_TOP_CELLS` token deck-lift; the mint-confirm transport row (`waterMode` → sceneKind); the re-mint reuse pre-check (no duplicate-name 400); `useNpcImageCache` resolves npc AND monster rows.
