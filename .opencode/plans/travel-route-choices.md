# Plan: Journey Route Choices (point-crawl travel)

**Status:** planned · **Written:** 2026-12-09 · **Owner request:** 2026-12-09 planning discussion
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
2. Max routes: 3 (recommended) or 2?

## Out of scope

- Player-driven route voting (owner ruling: GM chooses).
- Aerial / nautical travel rules.
- Procedural map generation along a route.
