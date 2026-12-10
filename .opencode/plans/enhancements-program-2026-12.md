# Enhancements Program — 2026-12 (Maps, Travel, Player Experience)

**Origin:** owner planning discussion 2026-12-09. Goal: make the app more fun, engaging, and visually attractive while keeping it easy to learn and use — with maps/travel as the centerpiece (BG3-style movement/combat/targeting feel, LOTR-style travel choices, wandering-monster encounters beyond pre-staged ones). Maps stay **optional and simple** for physical-map / theater-of-the-mind tables.

**Roadmap convention:** each item carries a checkbox + `Status:` line (the e2e-explore roadmap-funnel format). Status values: `planned` → `in-progress` → `shipped` (shipped Status must name the source paths + the `docs/app-exploration.md` Coverage row that proves discoverability).

## Owner rulings on record (2026-12-09)

1. **Route choice is GM-only** on outdoor maps; indoor movement stays per-player (already the law).
2. **Visuals:** polish 2D AND 3D; new POIs allowed; judge existing assets one-by-one (keep/improve/replace) before spending art effort.
3. **Challenges:** interactive player-side approach selection + own-device rolls preferred ("the former if possible"), phased so the mechanic ships before full automation.
4. **All six plans will be done**; order is flexible — work through them one at a time.
5. **Plan files live in the local `.opencode/plans/`** (this folder), never the global `~/.opencode/plan/`.

## The plans

- [x] **1. `map-visual-polish.md`** — AAA look pass: Phase-0 asset audit (owner gate) → 2D hex terrain/edge/water/decoration upgrades → 3D GLB + lighting/material pass (Blender-assisted) → indoor polish → candidate new POI types.
  Status: shipped 2026-12-09 (steps 1–14; owner asset-matrix review outstanding). Sources: `src/components/hex-map/` (TerrainLayer, TerrainDetailLayer, RiverLayer, RoadLayer, POILayer, POIPanel, HexMap3D/hex3dScene.js, svg/* 17 glyphs), `src/components/map/` (GridAndWalls, Map, MapToolbar, FogOverlay, PlacedItems, Players, Map3D/*), `src/services/maps/` (hexColors, hexMapUtils, poiTiers, poiSprites), `src/config/` (outdoorConfig POI_TYPES 17, tokenClassRings, floorStyles), `public/images/pois/` + `public/models/pois/` (17 sprite+GLB pairs). Coverage: `docs/app-exploration.md` → "MAP-VISUAL-POLISH completion depth seeds" (2026-12-09). Plan log + evidence: `.opencode/plans/map-visual-polish.md`, `tests/e2e/screenshots/visual-audit-2026-12/`.
- [x] **2. `travel-route-choices.md`** — point-crawl journey choices: 2–3 generated routes (Direct/Wary/Alternative) with names, danger ratings, challenge archetypes, and History/Religion/Survival knowledge hooks; GM commits; route biases wander events.
  Status: shipped 2026-12-10 (three seeded corridors with >70% dedupe, seeded names + archetype/knowledge pools from `public/data/travel-route-*.json`, GM picker + committed read-only card, `travel-route` change-data key with retire-on-exit, archetype event bias in the shared breakdown, narration seam speaking the pre-built route stub, `journeyChoices` meta gate default ON). Sources: `src/services/maps/travelRouteService.js`, `src/components/hex-map/hooks/useTravelRoutePlanning.js`, `src/components/hex-map/TravelRouteCard.jsx`, `src/components/hex-map/TravelRouteCandidatesLayer.jsx`, `src/hooks/management/useTravelManagement.js`, `src/services/campaign/randomEventService.js`, `server/routes/campaigns-meta.js`. Coverage: `docs/app-exploration.md` → "TRAVEL-ROUTE-CHOICES completion depth seeds" (2026-12-10). Evidence: `tests/e2e/screenshots/travel-route-choices-2026-12/` (01–05) + live Playwright/curl rides in `.opencode/plans/travel-route-choices.md` implementation log.
- [x] **3. `travel-events-expansion.md`** — real travel encounter mechanics: one skill-challenge mechanic with puzzle/chase/social/hazard/set-piece skins, player-side approach rolls, per-campaign dedupe ledger + seeded re-skinning, GM Provoke Event button.
  Status: shipped 2026-12-10 (one skill-challenge mechanic with 5 skins over 64 authored challenges + 105-row event pool in `/data/travel-challenges.json` + `/data/travel-events.json`; shared `travel-activeChallenge` modal on every device with once-per-character approach rolls + GM confirm/override; per-campaign `travel-eventsUsed` dedupe ledger + seeded re-skin past thin exhaustion; journey set-piece slot + promise-hook interlock; GM Provoke Event; `modShift` leg on the shared event-chance breakdown; narration `challenge` stub seam live). Sources: `src/services/campaign/travelEventPool.js`, `src/hooks/management/useTravelChallengeLanes.js`, `src/components/hex-map/TravelChallengeModal.jsx`, `src/components/hex-map/hooks/useTravelChallengeControls.js`, `src/components/hex-map/TravelPanel.jsx`, `src/hooks/management/useTravelManagement.js`, `src/services/automation/common/campaignKeys.js`, `public/data/travel-{events,challenges}.json`. Coverage: `docs/app-exploration.md` → "TRAVEL-EVENTS-EXPANSION completion depth seeds" (2026-12-10). Evidence: `tests/e2e/screenshots/travel-events-expansion-2026-12/` (01–05) + live Playwright/curl rides in `.opencode/plans/travel-events-expansion.md` implementation log.
- [x] **4. `travel-narration.md`** — spoken travel narration: extend the combat-narration lane (OS voice / local AI / Kokoro TTS, per-client, ephemeral) to travel seams with an anti-chatter density law.
  Status: shipped 2026-12-10 (one global mode across tracker + travel panel; density = terrain change or every 3rd plain advance; route/challenge descriptor kinds stubbed for plans 2–3). Sources: `src/services/ui/narrationService.js`, `src/hooks/ui/useNarration.js`, `src/components/initiative/NarrationControl.jsx`+`.css`, `src/components/hex-map/TravelPanel.jsx`, `server/routes/campaigns-ai-narrate.js`, `server/services/ai/promptBuilder.js`. Coverage: `docs/app-exploration.md` → "TRAVEL-NARRATION completion depth seeds". Evidence: `tests/e2e/screenshots/travel-narration-2026-12/` (01–04) + live Playwright/curl rides in `.opencode/plans/travel-narration.md` implementation log.
- [ ] **5. `map-campaign-weave.md`** — map as story hub: POI ↔ settlement/quest/NPC/faction bindings (GM), player read-only popovers, quest status pins, journey-so-far trail + big-picture view.
  Status: planned
- [ ] **6. `player-experience-polish.md`** — non-map: audit + polish of player-moment surfaces (save/death/concentration prompts, sheet cockpit on phones, your-turn cue), optional "Previously…" session-ritual card.
  Status: planned

## Suggested sequence (soft — any order works)

1 → 4 → 2 → 3 → 5 → 6. Rationale: visual polish is independent and sets the palette constants the route layer and popovers reuse; route choices before event expansion (archetype biases feed challenges); narration after the seams it narrates exist; weave last among map plans (it displays bindings created against final POI types); player polish anytime.

**Progress (2026-12-10):** items 1, 4, 2, 3 shipped (in the order above). **Next: item 5
(`map-campaign-weave.md`)**, then item 6 (`player-experience-polish.md`). The weave plan
carries a "Current-state refresh (grounded 2026-12-10)" section — read it first; it corrects
the stale 2026-12-09 current-state (17 POI types, not 9; the journeyChallenge slot consumed;
the new travel keys; the CAMPAIGN_KEYS law) and refreshes the live-verification baseline.

## Shared laws for every plan in this program

- **Playwright live verification is mandatory** — not just function: screenshots judged for AAA-level look and consistency with the app's existing UI/styles (dark + light, phone width included). Before/after matrices are the acceptance artifacts; owner review gates on art/polish phases.
- **Discoverability:** every shipped plan adds Coverage rows + depth seeds to `docs/app-exploration.md` and stable testids, so a future `/e2e-explore` run finds and deep-descends the feature. The plan file's `## Discoverability` section is the contract.
- **CAMPAIGN_KEYS registration (learned live 2026-12-10):** any NEW campaign-level runtime key must be added to `src/services/automation/common/campaignKeys.js` (`CAMPAIGN_KEYS`) in the same change, or its SSE echo misroutes to a ghost CHARACTER store in `applyStoreUpdate` (array values hard-error in `replaceRuntimeObject`; object values silently never reach a visitor's campaign store). Precedent + pin: `travel-events-expansion.md` decisions #6/#7 + `campaignKeys.travel-events.test.js`.
- Project laws unchanged: no game timers, no-legacy (cold migrations in the same change), server-first store, one SSE connection, GM-gating per the lane matrix, `test-campaign`-only live testing, lint + `test:run` + no-timers guard clean.

## Completion note (when ALL six are shipped)

Update the README feature overview + `docs/users-guide.md` travel/map sections, refresh `docs/architecture.md` via the architecture-docs command, and confirm one full `/e2e-explore` cycle descends every new surface (Coverage rows deep, not shallow).
