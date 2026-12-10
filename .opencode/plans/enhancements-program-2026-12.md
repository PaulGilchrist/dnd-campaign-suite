# Enhancements Program — 2026-12 (Maps, Travel, Player Experience)

**Origin:** owner planning discussion 2026-12-09. Goal: make the app more fun, engaging, and visually attractive while keeping it easy to learn and use — with maps/travel as the centerpiece (BG3-style movement/combat/targeting feel, LOTR-style travel choices, wandering-monster encounters beyond pre-staged ones). Maps stay **optional and simple** for physical-map / theater-of-the-mind tables.

**Roadmap convention:** each item carries a checkbox + `Status:` line (the e2e-explore roadmap-funnel format). Status values: `planned` → `in-progress` → `shipped` (shipped Status must name the source paths + the `docs/app-exploration.md` Coverage row that proves discoverability).

## Owner rulings on record (2026-12-09)

1. **Route choice is GM-only** on outdoor maps; indoor movement stays per-player (already the law).
2. **Visuals:** polish 2D AND 3D; new POIs allowed; judge existing assets one-by-one (keep/improve/replace) before spending art effort.
3. **Challenges:** interactive player-side approach selection + own-device rolls preferred ("the former if possible"), phased so the mechanic ships before full automation.
4. **All six plans will be done**; order is flexible — work through them one at a time.
5. **Plan files live in the local `.opencode/plans/`** (this folder), never the global `~/.opencode/plan/`.

### Owner rulings on record (2026-12-10, mid map-campaign-weave ride)

6. **Settlement text split:** the settlement row gains an authored `playerDescription`
   (the player-facing line the map popover shows, falling back to `atmosphere`);
   `description`/`notes`/`threat` become strictly GM-only (the `/settlements/board`
   lane whitelists them out server-side). **No bulk backfill** of existing rows and
   **no copy-helper** — promotion to the player face is always an explicit GM act.
7. **NPC chips come from a narrow `/npcs/board` lane** (name/attitude/race/classRole);
   the pre-existing open `GET /npcs` (initiative/attack-pipeline) stays untouched.
8. **Faction presence is chips-only in Phase 1** — territory tints at high zoom stay a
   Phase 2 candidate (weave plan open question #3).
9. **Trail persistence = map-document field** (`travelState.visitedHexes/visitedPois`),
   **big-picture = a toggle on the existing map** (weave plan open questions #1/#2 —
   the plan's recommendations, ratified).

## The plans

- [x] **1. `map-visual-polish.md`** — AAA look pass: Phase-0 asset audit (owner gate) → 2D hex terrain/edge/water/decoration upgrades → 3D GLB + lighting/material pass (Blender-assisted) → indoor polish → candidate new POI types.
  Status: shipped 2026-12-09 (steps 1–14; owner asset-matrix review outstanding). Sources: `src/components/hex-map/` (TerrainLayer, TerrainDetailLayer, RiverLayer, RoadLayer, POILayer, POIPanel, HexMap3D/hex3dScene.js, svg/* 17 glyphs), `src/components/map/` (GridAndWalls, Map, MapToolbar, FogOverlay, PlacedItems, Players, Map3D/*), `src/services/maps/` (hexColors, hexMapUtils, poiTiers, poiSprites), `src/config/` (outdoorConfig POI_TYPES 17, tokenClassRings, floorStyles), `public/images/pois/` + `public/models/pois/` (17 sprite+GLB pairs). Coverage: `docs/app-exploration.md` → "MAP-VISUAL-POLISH completion depth seeds" (2026-12-09). Plan log + evidence: `.opencode/plans/map-visual-polish.md`, `tests/e2e/screenshots/visual-audit-2026-12/`.
- [x] **2. `travel-route-choices.md`** — point-crawl journey choices: 2–3 generated routes (Direct/Wary/Alternative) with names, danger ratings, challenge archetypes, and History/Religion/Survival knowledge hooks; GM commits; route biases wander events.
  Status: shipped 2026-12-10 (three seeded corridors with >70% dedupe, seeded names + archetype/knowledge pools from `public/data/travel-route-*.json`, GM picker + committed read-only card, `travel-route` change-data key with retire-on-exit, archetype event bias in the shared breakdown, narration seam speaking the pre-built route stub, `journeyChoices` meta gate default ON). Sources: `src/services/maps/travelRouteService.js`, `src/components/hex-map/hooks/useTravelRoutePlanning.js`, `src/components/hex-map/TravelRouteCard.jsx`, `src/components/hex-map/TravelRouteCandidatesLayer.jsx`, `src/hooks/management/useTravelManagement.js`, `src/services/campaign/randomEventService.js`, `server/routes/campaigns-meta.js`. Coverage: `docs/app-exploration.md` → "TRAVEL-ROUTE-CHOICES completion depth seeds" (2026-12-10). Evidence: `tests/e2e/screenshots/travel-route-choices-2026-12/` (01–05) + live Playwright/curl rides in `.opencode/plans/travel-route-choices.md` implementation log.
- [x] **3. `travel-events-expansion.md`** — real travel encounter mechanics: one skill-challenge mechanic with puzzle/chase/social/hazard/set-piece skins, player-side approach rolls, per-campaign dedupe ledger + seeded re-skinning, GM Provoke Event button.
  Status: shipped 2026-12-10 (one skill-challenge mechanic with 5 skins over 64 authored challenges + 105-row event pool in `/data/travel-challenges.json` + `/data/travel-events.json`; shared `travel-activeChallenge` modal on every device with once-per-character approach rolls + GM confirm/override; per-campaign `travel-eventsUsed` dedupe ledger + seeded re-skin past thin exhaustion; journey set-piece slot + promise-hook interlock; GM Provoke Event; `modShift` leg on the shared event-chance breakdown; narration `challenge` stub seam live). Sources: `src/services/campaign/travelEventPool.js`, `src/hooks/management/useTravelChallengeLanes.js`, `src/components/hex-map/TravelChallengeModal.jsx`, `src/components/hex-map/hooks/useTravelChallengeControls.js`, `src/components/hex-map/TravelPanel.jsx`, `src/hooks/management/useTravelManagement.js`, `src/services/automation/common/campaignKeys.js`, `public/data/travel-{events,challenges}.json`. Coverage: `docs/app-exploration.md` → "TRAVEL-EVENTS-EXPANSION completion depth seeds" (2026-12-10). Evidence: `tests/e2e/screenshots/travel-events-expansion-2026-12/` (01–05) + live Playwright/curl rides in `.opencode/plans/travel-events-expansion.md` implementation log.
- [x] **4. `travel-narration.md`** — spoken travel narration: extend the combat-narration lane (OS voice / local AI / Kokoro TTS, per-client, ephemeral) to travel seams with an anti-chatter density law.
  Status: shipped 2026-12-10 (one global mode across tracker + travel panel; density = terrain change or every 3rd plain advance; route/challenge descriptor kinds stubbed for plans 2–3). Sources: `src/services/ui/narrationService.js`, `src/hooks/ui/useNarration.js`, `src/components/initiative/NarrationControl.jsx`+`.css`, `src/components/hex-map/TravelPanel.jsx`, `server/routes/campaigns-ai-narrate.js`, `server/services/ai/promptBuilder.js`. Coverage: `docs/app-exploration.md` → "TRAVEL-NARRATION completion depth seeds". Evidence: `tests/e2e/screenshots/travel-narration-2026-12/` (01–04) + live Playwright/curl rides in `.opencode/plans/travel-narration.md` implementation log.
- [x] **5. `map-campaign-weave.md`** — map as story hub: POI ↔ settlement/quest/NPC/faction bindings (GM), player read-only popovers, quest status pins, journey-so-far trail + big-picture view.
  Status: shipped 2026-12-10 (GM-authored POI binding fields on the map doc with a same-change POI-row shape validator on all four write seams; visitor-open `/settlements/board` + `/npcs/board` whitelist lanes with `<kind>-list`-frame liveness; read-only popover on every origin; status-colored quest pins; persistent `travelState.visitedHexes/visitedPois` trail that outlives the trip + GM reset; big-picture atlas toggle; authored settlement `playerDescription` — owner ruling: no backfill, no helper). Sources: `server/routes/{maps,settlements,npcs}.js`, `server/services/ai/authoring/entitySchemas.js`, `src/services/maps/{journeyTrail,poiStory,hexViewMath}.js`, `src/components/hex-map/{POIPopover,POIBindModal,JourneyTrailLayer,QuestPinLayer,HexMap,POILayer,POIContextMenu,HexMapToolbar}.jsx` + `hooks/{usePoiWeave,usePoiStoryData,useMapLoader}.js`, `src/components/settlements/Settlements.jsx`. Coverage: `docs/app-exploration.md` → "MAP-CAMPAIGN-WEAVE completion depth seeds" (2026-12-10). Evidence: `tests/e2e/screenshots/map-campaign-weave-2026-12/` (01–16) + live Playwright/curl rides in `.opencode/plans/map-campaign-weave.md` implementation log.
- [ ] **6. `player-experience-polish.md`** — non-map: audit + polish of player-moment surfaces (save/death/concentration prompts, sheet cockpit on phones, your-turn cue), optional "Previously…" session-ritual card.
  Status: planned

## Suggested sequence (soft — any order works)

1 → 4 → 2 → 3 → 5 → 6. Rationale: visual polish is independent and sets the palette constants the route layer and popovers reuse; route choices before event expansion (archetype biases feed challenges); narration after the seams it narrates exist; weave last among map plans (it displays bindings created against final POI types); player polish anytime.

**Progress (2026-12-10):** items 1, 4, 2, 3, 5 shipped (in the order above). **Next:
item 6 (`player-experience-polish.md`)** — the last one. The weave plan (item 5) carried
a "Current-state refresh (grounded 2026-12-10)" section — it was read first and its
corrections held (17 POI types, consumed journeyChallenge slot, new travel keys,
CAMPAIGN_KEYS law); its implementation log records the one drift the refresh could not
catch (the "no new fetches" premise vs the GM-only entity lanes → board-lane resolution)
plus the owner rulings taken mid-ride (settlement `playerDescription`, no backfill,
chips-only factions).

## Shared laws for every plan in this program

- **Playwright live verification is mandatory** — not just function: screenshots judged for AAA-level look and consistency with the app's existing UI/styles (dark + light, phone width included). Before/after matrices are the acceptance artifacts; owner review gates on art/polish phases.
- **Discoverability:** every shipped plan adds Coverage rows + depth seeds to `docs/app-exploration.md` and stable testids, so a future `/e2e-explore` run finds and deep-descends the feature. The plan file's `## Discoverability` section is the contract.
- **CAMPAIGN_KEYS registration (learned live 2026-12-10):** any NEW campaign-level runtime key must be added to `src/services/automation/common/campaignKeys.js` (`CAMPAIGN_KEYS`) in the same change, or its SSE echo misroutes to a ghost CHARACTER store in `applyStoreUpdate` (array values hard-error in `replaceRuntimeObject`; object values silently never reach a visitor's campaign store). Precedent + pin: `travel-events-expansion.md` decisions #6/#7 + `campaignKeys.travel-events.test.js`.
- Project laws unchanged: no game timers, no-legacy (cold migrations in the same change), server-first store, one SSE connection, GM-gating per the lane matrix, `test-campaign`-only live testing, lint + `test:run` + no-timers guard clean.

## Live-verification harness notes (learned on the map-campaign-weave ride, 2026-12-10)

Every plan's Playwright ride reads these — they are the difference between a ride that
lands and a ride that burns an hour on selector archaeology:

- **Playwright MCP plumbing:** `browser_run_code_unsafe` takes ONE argument,
  `async (page) => { … }`; module globals do NOT persist between calls — reach a
  secondary tab via `page.context().browser().contexts()` (the visitor context stays
  findable by its `192.168.0.44` URL). `page.screenshot({ path })` resolves relative
  to the repo root, so `tests/e2e/screenshots/<plan>-2026-12/…` just works.
- **Pans are rAF-frame driven** (`useZoomPan`'s `useHeldKeys`): `keyboard.press()`
  taps move nothing — HOLD the key (`down` → 300–400 ms → `up`). A geometry servo
  loop (read the target's bounding rect, pick w/a/s/d, hold, repeat, bounded) frames
  anything reliably. Toolbar zoom steps ×1.25 per click; "Reset view" restores the
  document's STORED view (pans/zooms autosave into it).
- **Scope ambiguous button names to their container:** `/Camp/` matches the sidebar's
  "Campaigns" first (the travel panel's Camp lives inside `.travel-panel`). Some
  testids exist ONLY in test harnesses (`btn-advance`) — the real advance button is
  `.travel-btn-advance`.
- **Phone widths (≤700px):** the sidebar goes INERT when the nav drawer is closed —
  resize to desktop before clicking any sidebar item. Visitor nav label is singular
  ("Map"), and a visitor's "Map" opens the ACTIVE map (map activation is a GM lane —
  activate the target map GM-side before a visitor ride of a non-active map).
- **Visitor tab:** `browser.newContext()` on the LAN origin (`http://192.168.0.44:5173`
  — re-confirm the en0 IP each ride; an Express restart is required after any
  `server/` edit, curl-probe new lanes from a LAN Host first).
- **Vite HMR can transiently reset the runtime store mid-ride** — let the page settle
  or reload before capturing (an empty frame is a harness artifact, not a bug).
- **Vitest counts unhandled error leaks as failures even when every assertion
  passes** (exit 1 + an "Errors N errors" block): a mocked hook missing a contract
  field (e.g. a container fixture predating a new loader return) throws inside the
  handler post-assertion. Complete the fixture; never guard the component.
- Screenshots live in `tests/e2e/screenshots/<plan>-2026-12/` (git-ignored); judge
  EVERY shot for AAA look + consistency (dark/light × phone per the law above) — the
  weave matrix (01–16) is the current reference bar.

## Completion note (when ALL six are shipped)

Update the README feature overview + `docs/users-guide.md` travel/map sections, refresh `docs/architecture.md` via the architecture-docs command, and confirm one full `/e2e-explore` cycle descends every new surface (Coverage rows deep, not shallow).
