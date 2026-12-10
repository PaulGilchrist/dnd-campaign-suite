# Plan: Journey Route Choices (point-crawl travel)

**Status:** shipped 2026-12-10 · **Written:** 2026-12-09 · **Owner request:** 2026-12-09 planning discussion
**Program:** map/travel enhancement set (see `enhancements-program-2026-12.md`) — suggested build order 2 of 6

## Goal

Make overland travel a **choice moment** instead of a corridor walk. When the GM plans a trip from point A to point B on an outdoor map, the app offers **2–3 distinct routes**, each with:

- a generated **name**, hex count, estimated hours, and a 1–5 **danger rating**
- a **challenge archetype** (environmental hazard, enemy-territory sneak, dungeon shortcut, social friction, wilderness)
- 1–2 **route-knowledge hooks** — History / Religion / Survival / Nature / Arcana checks that tell the party what they'd realistically know about that road (LOTR shape: the High Pass vs. Caradhras vs. the Mines of Moria)

The **GM picks one route** (owner ruling 2026-12-09); the party walks it, and wander-event rolls are biased by the route's archetype/danger. Shorter routes skew dangerous, longer routes skew safer (never fully safe).

Maps stay optional: everything lives behind the existing outdoor-map + travel-mode lanes. No travel, zero change. Indoor maps are untouched — per-player token movement is already the law there.

## Owner rulings (2026-12-09)

1. **GM chooses the route** on outdoor maps. Players see the committed route read-only.
2. Indoor movement stays per-player (already true — `tokenOwnership.js` device-identity law; no change).

## Current state (grounded 2026-12-09)

- Destination click → single A* path: `findHexPath` (`src/services/maps/hexMapUtils.js:384`, `HEX_TERRAIN_COST` at :355) → `travel-path` / `travel-pathIndex` runtime keys (`src/hooks/management/useTravelManagement.js:193-194`).
- `TravelPanel.jsx` renders pace/budget/events/advance; `TravelPathLayer.jsx` draws the single gold polyline + "D" destination marker.
- Wander events roll per hex from `TERRAIN_EVENT_TABLES` (`src/services/campaign/randomEventService.js`) — terrain + weather modifiers only, no route awareness.
- Seeded RNG exists: `src/services/maps/rng.js` (mulberry32) — the repo's RNG law applies.
- Roads already A* over terrain cost; committed trip state clears via `COMPLETED_TRIP_KEYS` (`useTravelManagement.js:54`).

## Design

### 1. Route generation (client-side, at destination click)

Generate up to 3 distinct corridors from start → destination:

- **Direct** — uniform-cost A* (fewest hexes; naturally crosses harsher terrain).
- **Wary** — A* with hazard penalties (mountains/swamp/desert ×3, plus adjacency penalty for `hazard`/`dungeon` POIs) → longer, safer.
- **Alternative** — penalty-based variant of Direct (penalize its top 2 hexes, re-run) → a genuinely different corridor.

Dedupe rule: reject a candidate sharing >70% of hexes with a kept route. If the board only affords 1 distinct corridor, offer 1 (today's behavior). Water impassability law unchanged. Deterministic seed = hash(start, end, board id) so the same uncommitted plan re-opens with identical options.

### 2. Route identity + content pools

- **Archetypes** — new data file `public/data/travel-route-archetypes.json`: id, title/description templates, event-weight biases (e.g. `infiltration` ↑npc/ambush, `environmental` ↑hazard/weatherChange, `dungeon` ↑combat/discovery, `social` ↑npc, `wilderness` ↑navigation). Names generated seeded from terrain-mix + archetype.
- **Danger rating** 1–5 from terrain mix + archetype; pool law: Direct routes bias high-danger archetypes, Wary biases low-danger; never zero risk on the long route.
- **Knowledge hooks** — new data file `public/data/travel-route-knowledge.json`, filtered by the terrain ids + POI types the route crosses. Hook shape: `{ ability, dc, revelation, effectHint }` where `effectHint` may promise a travel benefit (e.g. "the party knows the archetype — its first journey challenge starts with 1 success"). GM rolls the check on behalf (logged group check through the existing dice lane); revealed hooks mark the route card. Phase 2 candidate: per-player rolls (open question below).
- Content is owner-reviewed and complete with AI **off**; optional AI-assisted authoring later is out of scope here.

### 3. UI

- **Route picker (GM, localhost only):** on destination click, candidates render as labeled dashed polylines (distinct hues, legend) + a Route section (or compact picker card): name, hexes, hours, danger stars, archetype line, knowledge hooks (locked / revealed + roll button). GM clicks a route (line or card) to commit.
- **Commit:** existing `travel-path` lane takes over unchanged. New runtime key `travel-route` = `{ id, name, archetype, danger, knowledge[] }` rides the trip's lifetime and clears with `COMPLETED_TRIP_KEYS` on arrival/cancel.
- **Player view (all origins):** the committed gold polyline as today + a read-only route card in `TravelPanel` (name/archetype/danger/revealed knowledge). No picker, no commit affordance on visitors.
- Styling: scoped CSS in `HexMap.css`, design tokens, dark + light themes, no inline styles, route hues distinct from the gold committed path and weather overlays.

### 4. Event bias + journey set-piece slot

- `randomEventService` gains an optional route-archetype bias: the committed archetype shifts event-type weights. The TravelPanel Events row keeps its honest attribution law — the route modifier appears in `eventChanceBreakdown` exactly like terrain/weather mods today.
- High-danger routes may mark one mid-route hex for a **journey set-piece** (a skill challenge) — the producer machinery is Plan 2 (`travel-events-expansion.md`); this plan only supplies the bias and the `travel-route.journeyChallenge` slot. Interlock, not dependency.

## Data & state

- New runtime key `travel-route` (change-data, object) — cleared with the trip; no map-document shape change → **no cold migration**.
- Route options are ephemeral GM-local pre-commit UI state; only the committed route persists.
- New data files: `public/data/travel-route-archetypes.json`, `public/data/travel-route-knowledge.json`.
- Feature gate: campaign-meta toggle `journeyChoices` (default **on**). Off = destination click commits the single A* path exactly as today. One canonical shape when present; no dual-reader.

## Authority & laws

- Route commit is **GM-only** (localhost) per owner ruling; visitors read via SSE like all travel state.
- **No game timers** — generation is synchronous at click; nothing expires (no-timers guard must stay clean).
- Seeded RNG for names/archetypes (reproducibility); knowledge checks are real logged rolls.
- No-legacy: new optional keys only; the meta toggle is a feature switch, never a compat branch.
- All live verification inside `test-campaign` only.

## Verification (Playwright — mandatory, live)

1. `test-campaign`: create/activate an outdoor map; place A and B far enough apart for distinct corridors.
2. GM destination click → 2–3 routes render **visually distinct** (screenshots at fit-zoom and zoom 2; labels legible).
3. Commit a route → gold path + route card; Cancel → picker/destination flow intact.
4. Knowledge hook roll → campaign log row; revealed state survives reload.
5. LAN-visitor tab (`isolatedContext:'lan'`): route card visible read-only, **no** picker/commit controls.
6. Event bias: set Frequent, advance along Direct vs Wary; Events row shows the route modifier attribution.
7. Screenshot matrix: picker × {dark, light}; route card at phone width (390px).
8. Visual bar: consistent with existing travel-panel styling; no new global CSS; no `!important`.
9. `npm run lint` + `npm run test:run` + `node .opencode/plans/no-timers-guard.mjs` all clean.

## Discoverability (future `/e2e-explore` runs)

- Stable testids: `travel-route-picker`, `travel-route-option-<id>`, `travel-route-card`, `travel-knowledge-hook-<ability>`, `journey-choices-toggle`.
- On completion, add Coverage rows to `docs/app-exploration.md` (surface, depth, date, source paths: `useTravelManagement.js`, `hexMapUtils.js`, `randomEventService.js`, `TravelPanel.jsx`, new route service) plus depth seeds: *adjacent A/B → single-route dedupe edge*, *knowledge roll × two-tab GM*, *committed-route SSE to a just-joined visitor*.
- Plan file lives in `.opencode/plans/` (git-visible) and is indexed by `enhancements-program-2026-12.md`.

## Interactions with other plans

- **Plan 2** (`travel-events-expansion.md`) consumes `travel-route` for journey set-pieces + archetype-biased pools.
- **Plan 3** (`travel-narration.md`) narrates route commit and archetype flavor.
- **Plan 5** (`map-campaign-weave.md`) can bind destinations to quest-anchored POIs.

## Open questions

1. Knowledge hooks: GM-rolls-on-behalf (Phase 1, recommended) vs any player rolls their own bonus (Phase 2)?
   **RESOLVED 2026-12-10: Phase 1 as recommended** — the GM rolls on behalf of the party (logged group
   check through the canonical dice lane, one roll per hook; the roll button is GM-gated, visitors read
   the locked/revealed/failed faces read-only).
2. Max routes: 3 (recommended) or 2?
   **RESOLVED 2026-12-10: 3 as recommended** (the dedupe rule decides how many actually survive a board).

## Out of scope

- Player-driven route voting (owner ruling: GM chooses).
- Aerial / nautical travel rules.
- Procedural map generation along a route.

## Implementation log (shipped 2026-12-10)

### Sources

- `public/data/travel-route-archetypes.json` — the five challenge archetypes (environmental /
  infiltration / dungeon / social / wilderness): labels, descriptions, danger bias, event-chance bias,
  event-type weight multipliers, terrain/POI affinity lists, seeded name pools. Owner-reviewed content,
  AI-off complete.
- `public/data/travel-route-knowledge.json` — 30 knowledge hooks covering EVERY terrain id plus the
  POI-bearing types; shape `{ id, ability, dc, revelation, effectHint?, terrains, poiTypes }`.
- `src/services/maps/travelRouteService.js` — the pure generator: seeded `routeSeed(start, end, boardId)`,
  the three corridors (Direct = fewest-hexes land-only A*, Wary = hazard-penalised A* with
  hazard/dungeon-POI adjacency penalties, Alternative = Direct with its two harshest hexes penalised),
  the >70%-of-own-hexes dedupe, archetype scoring (affinity ×2 outranks the kind danger bias; ties on the
  seeded stream), the 1–5 danger clamp (the 1-floor IS "never fully safe"), seeded names, knowledge
  filtering (≤2, distinct abilities, unrolled), and the `journeyChallenge` slot (danger ≥ 4 → interior
  mid-hex). `ROUTE_CANDIDATE_COLORS` is the one hue source for layer + card swatches.
- `src/services/ui/dataLoader.js` — `loadTravelRouteArchetypes` / `loadTravelRouteKnowledge` (shared
  `/data/` law; empty pool ⇒ the feature declines the board, never a junk picker).
- `src/hooks/management/useTravelManagement.js` — the `travel-route` synced key; `commitRoute` (ONE
  batched campaign-bucket write: destination/path/pathIndex/lastMessage/mode + the plan-shaped identity
  `{ id, name, archetype, danger, knowledge, journeyChallenge }`); `rollRouteKnowledge` (one roll per
  hook, canonical `rollD20`, stamped through the synced key); the archetype bias feeding the advance +
  reroll event rolls; both trip exits retire the key (probe-first DELETE lane).
- `src/components/hex-map/hooks/useTravelRoutePlanning.js` — the destination-click branching
  (feature off → today's commit / visitor → named refusal + audit row / GM → generate → 0 decline /
  1 auto-commit / 2–3 picker), the ephemeral candidate state, the commit leg, both knowledge-roll legs,
  and the three audit-row producers (`route_committed` / `knowledge_check` / `route_refused`).
- `src/components/hex-map/TravelRouteCandidatesLayer.jsx` — dashed candidate polylines + click-to-commit
  hit-strokes + constant-on-screen name labels (measured CTM scale, see fixes).
- `src/components/hex-map/TravelRouteCard.jsx` — the picker-option and committed-read-only faces
  (danger stars, archetype line, stats, GM-gated roll buttons, three hook faces).
- `src/components/hex-map/TravelPanel.jsx` — the picker section + committed card + the Events-row route
  attribution; `src/components/hex-map/HexMap.jsx` — wiring + the awaiting-destination predicate.
- `src/services/campaign/randomEventService.js` — `routeArchetype` on the breakdown/roll/generator
  (`routeMod` leg; type-weight multipliers); `src/services/ui/narrationService.js` — the
  `route_committed` seam speaking through the pre-built `route` descriptor stub (no reshape).
- `server/routes/campaigns-meta.js` + `src/services/campaign/campaignMetaService.js` +
  `src/hooks/management/useJourneyChoices.js` + `ToolbeltSettings.jsx` — the `journeyChoices` meta gate
  (default ON, partial upsert, live SSE convergence) + its GM toggle (testid `journey-choices-toggle`).
- `src/components/log/TravelActionConfig.js` + `LogTravelEntry.jsx` — the three new travel actions and
  the authored-`message` prose line.

### Decisions and deviations (owner-visible)

1. **Single surviving candidate auto-commits** — the plan's "offer 1 (today's behavior)": one click,
   route identity attached, no picker. 2–3 candidates open the picker.
2. **Visitor destination click with the feature ON is a named refusal** (owner ruling 2026-12-09: route
   choice is GM-only) — toast + one `route_refused` audit row, nothing committed. Feature OFF keeps the
   pre-feature commit for every origin.
3. **`travel-route` is change-data ONLY** — the map-file travelState shape is untouched (the plan's
   no-migration law). A file-resumed trip carries no route identity (no card, no bias) — the same honest
   shape a feature-off trip has.
4. **`journeyChallenge` is a data slot only** — no UI this plan; the events-expansion plan (item 3)
   consumes it and ships the mechanics. The danger stars carry the risk signal until then.
5. **Retire-on-plain-commit** (found live): a feature-off re-plan over a committed route used to leave
   the stale identity beside a path it did not describe. `setDestinationAndPath` now retires it (DELETE
   lane + skipSync park), and the exits' route probe is VALUE-aware so a parked null never re-mints a
   DELETE (the changedata honesty law).
6. **Two bugs caught by the verification ride, fixed in the same change:**
   - `removeCompletedTripKeys` mutated `COMPLETED_TRIP_KEYS` by reference on the arrival arm
     (`.push` appended the route key to the module constant → the next exit double-DELETEd it).
   - The candidate-label inverse-zoom formula assumed scale = zoom; the letterboxed viewBox makes the
     true scale `zoom × (rect.h / svgHeight)`. The layer now measures the live CTM (layout effect +
     resize observer) and sizes label/strokes for a constant on-screen size; jsdom falls back to fixed
     unit sizes.
7. **Observation (pre-existing, not fixed — out of scope):** `event_accept_refused` rows have no
   `TRAVEL_ACTION_CONFIG` entry, so they render under the advance label. Filed as an improvement-backlog
   bullet in `docs/app-exploration.md`.

### Verification (matrix, live — test-campaign only)

1. icewind-dale outdoor map, party (79,87) → destination (105,87): **3 visually distinct corridors**
   ("Frozen Crossing" danger 4 + journeyChallenge slot / "Open Field" danger 1 / "Green March" danger 2),
   screenshots at overview + detail zoom (labels legible at 12px on screen).
2. Commit → gold path + committed card; cancel → picker flow intact (re-plan re-opened the picker).
3. Knowledge rolls → `knowledge_check` log rows (rolled 1 failure / rolled 18 success faces); revealed +
   failed state survives reload.
4. LAN-visitor tab (192.168.0.44, isolated context): read-only card, locked hooks, zero roll/commit
   controls; destination click → named refusal toast + `route_refused` row; nothing committed.
5. Event bias: Frequent + committed environmental archetype → Events row reads
   "17% chance per hex (base 25%, -10 fog, +2 environmental hazard)".
6. Narration seam live: OS-voice stub captured **"The party takes the Frozen Crossing."** at commit.
7. Toggle: meta gate off → destination click commits directly + retires any stale identity; on → picker.
8. Screenshot matrix: `tests/e2e/screenshots/travel-route-choices-2026-12/` 01 picker dark overview,
   02 picker dark zoom, 03 committed card dark, 04 picker light, 05 committed card phone (390px).
9. `npm run lint` + `npm run test:run` (39257 tests) + no-timers guard all clean.
