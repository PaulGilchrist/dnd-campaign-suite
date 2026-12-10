# Plan: Map as the Story Hub — settlements, quests, NPCs woven onto the map

**Status:** shipped 2026-12-10 · **Written:** 2026-12-09 · **Owner request:** 2026-12-09 planning discussion
**Program:** map/travel enhancement set (see `enhancements-program-2026-12.md`) — suggested build order 5 of 6

## Goal

Make the map the place where the whole story is visible: settlements, quests, NPCs, and factions **live on the map**, so players get the big picture of where everything is and how it ties together. Click a settlement POI → its people, services, rumors, and linked quests. Quest targets pin onto the map with status colors. A journey-so-far trail shows where the party has been and where the story points next.

Owner framing (2026-12-09): "Maps are where we can best locate settlements, quests, NPCs, and other parts of the game all together so the players have a bigger picture of where everything is located and how they all tie together in the overall story."

Everything here stays **optional and read-forward for players** — a table that never opens the map loses nothing; a GM who wants pure theater-of-the-mind never binds a single POI.

## Current state (grounded 2026-12-09)

- 9 POI types (`src/config/outdoorConfig.js:57`); POIs already support `linkedMap` (indoor link + golden "Enter" badge when adjacent — `POILayer.enter-click` tests).
- Settlements / quests / factions / NPCs are separate entity lanes with CRUD routes + SSE `<kind>-list` frames (`jsonEntityCrud.js`, `listFrameAdoption.js`); quest statuses are Active/Completed/Failed with color badges (`questStatusDisplay.js`).
- `TravelPathLayer.jsx` draws the traveled path; travel state persists in the map document's `travelState` + runtime `travel-*` keys.
- Starter campaign already seeds a settlement POI + dungeon POI + quests naming those places (`seededCampaign.js:373-377`) — the binding concept has a natural demo.
- `maps.js` has `MAP_DOC_TOP_LEVEL_KEYS` unknown-key 400s — POI row shape changes must update the validator in the same change (no-legacy law).

### Current-state refresh (grounded 2026-12-10 — program items 1–4 SHIPPED; weave is next, 5 of 6)

Items 1 (`map-visual-polish`), 2 (`travel-route-choices`), 3 (`travel-events-expansion`) and
4 (`travel-narration`) have all shipped since this plan was written. The seams this plan
consumes, as they exist in code today:

- **POI types are 17, not 9.** `map-visual-polish` (item 1) added eight POI types
  (bridge/cavern/farm/monolith/naturalWonder/outpost/portal/ruins/shipwreck — see
  `src/config/outdoorConfig.js` `POI_TYPES`, 17 sprite+GLB pairs). The Bind… control,
  name-match assist, pins and popover must treat all 17 uniformly; the label-zoom gating
  pattern (`POI_MINOR_LABEL_ZOOM`) and the per-viewport lazy-render law now cover 17 types
  plus the eight new SVG glyph layers.
- **The journey set-piece slot is CONSUMED (item 3).** `travel-route.journeyChallenge`
  (filled by the route generator at danger ≥ 4) now FIRES a set-piece challenge when the
  party enters the slot hex and is then STAMPED spent (`journeyChallenge: null`, one fire per
  commit). This plan's "Plan 2 set-piece POIs anchor here" has a concrete interlock: the
  slot hex is a natural anchor for a set-piece POI / quest binding, and a bound set-piece POI
  can read the slot's spent state off `travel-route`.
- **Committed route identity rides `travel-route` (item 2).** `{ id, name, archetype, danger,
  knowledge[], journeyChallenge }` — the journey-so-far trail and big-picture view can frame
  the committed corridor (its hexes ARE `travel-path`) and surface its knowledge hooks. The
  route card + picker already render on every origin.
- **Travel keys added by item 3.** `travel-activeChallenge` (trip-scoped interrupt),
  `travel-eventsUsed` (per-campaign dedupe ledger), `travel-eventModShift` (trip-scoped
  encounter-chance shift). This plan's Data-&-state line says "no new runtime keys" — keep it
  true, and note the law below if open-question #1 ever moves the trail onto a runtime key.
- **CAMPAIGN_KEYS registration law (learned live 2026-12-10, `travel-events-expansion`
  decisions #6/#7).** ANY new campaign-level runtime key MUST be added to
  `src/services/automation/common/campaignKeys.js` (`CAMPAIGN_KEYS`), or its SSE echo
  misroutes to a ghost CHARACTER store in `applyStoreUpdate` — an ARRAY-valued key hard-errors
  (`replaceRuntimeObject` rejects arrays) and an OBJECT-valued key silently never reaches a
  visitor's campaign store. Item 3 caught all four of its keys (incl. the pre-existing
  `travel-route`) unregistered and registered them + pinned the law with
  `campaignKeys.travel-events.test.js`. Weave ships no new runtime keys today; if the trail
  ever becomes one, register it in the same change.
- **Travel log family grew (item 3).** `type:'travel'` rows now include `challenge_opened` /
  `challenge_roll` / `challenge_resolved` / `event_provoke` alongside advance/arrived/
  route_committed/etc. The journey-so-far trail and Chronicle read this family; quest-pin /
  trail seeding may consult it.
- **Live-verification baseline (refreshed 2026-12-10).** test-campaign rests clean: travel
  inactive, all trip keys (`travel-destination/-path/-pathIndex/-route/-activeChallenge/
  -eventModShift`) retired or absent, `travel-eventsUsed` + `travel-eventFrequency` absent,
  journeyChoices gate ON, theme dark, narration off; icewind-dale ACTIVE with the party marker
  on the beach row. LAN-visitor tabs ride `http://192.168.0.44:5173` in an isolated browser
  context; the visitor nav label is singular ("Map") by design. Headless Chromium ships a
  NATIVE speechSynthesis — stub it before any narration ride. Express does NOT watch
  `server/` — restart the nohup dev server after server-side edits; Vite hot-reloads `src/`,
  but a service-module edit can transiently reset the runtime store mid-ride (a screenshot
  taken in that window is an empty frame — let the page settle, or reload, before capturing).
  Screenshot evidence lives in `tests/e2e/screenshots/<plan>-2026-12/` (git-ignored); the last
  matrices are `travel-route-choices-2026-12/`, `travel-narration-2026-12/` and
  `travel-events-expansion-2026-12/` (01–05).
- **The challenge modal is the reference for a shared read/act overlay.** Item 3's
  `TravelChallengeModal.jsx` (shared key on every device, GM-only adjudicate row, dark
  theme-agnostic chrome, phone-legible at 390px) is the nearest precedent for weave's
  player-facing popover + big-picture mode styling and its GM-bind lane gating.

## Design

### 1. Bindings (GM-authored, on the map document)

POI rows gain optional binding fields:

```
{ id, type, col, row, label, visible, linkedMap,
  settlementId?,   // ↔ settlements lane row id
  questIds?: [],   // ↔ quests lane rows anchored at this POI
  npcIds?: [],     // ↔ npcs lane rows "present" here
  factionTags?: [] // faction ids with presence/interest here
}
```

- `POIContextMenu` (GM, localhost) gains a **Bind…** control: pick the settlement by name search, toggle quest/NPC/faction membership. Unbind clears the field.
- Name-match assist: a settlement POI whose `label` equals a settlement name offers one-click "link to <settlement>" (the starter-campaign case).
- **Cold migration:** existing campaign map docs gain nothing (fields are optional) — but the POI-row validator in `maps.js` is updated in the same change, and any fixture/test POI shapes are migrated once, per the no-legacy law (no dual-reader fallbacks).

### 2. Player-facing POI popover (all origins, read-only)

Click (or tap) any bound POI → popover card, consistent with existing modal/card styling:

- **Settlement POI:** name, size, government, atmosphere line, services count, rumor teaser (1 line), linked-quest badges with status colors, "present" NPC chips (name + attitude badge via `CreatureBadge` family). Deep-link button (GM only) to the full settlement view.
- **Quest-anchored POI:** quest name, status badge, objective teaser (first line of the markdown description), reward line.
- **Unbound POI:** today's behavior (label + Enter badge if `linkedMap`) — zero regression.
- Popover reads from already-loaded lane data (settlements/quests/npcs frames) — no new fetches; SSE list frames keep it live (a quest marked Completed flips its badge everywhere instantly).

### 3. Quest pins on the map

- Active quests with a bound POI render a small status-colored pin marker at the POI (Active green / Completed blue / Failed red — the existing quest badge palette), zoom-gated like `POI_MINOR_LABEL_ZOOM` so big boards stay clean.
- Completed/failed pins fade rather than disappear (the map is a history surface).

### 4. Journey-so-far trail + big-picture view

- Persist a lightweight visited trail: new map-document field `travelState.visitedHexes` (append on advance; capped/ring-buffered at a documented bound) + visited-POI list. Survives reload; cleared only by Admin clear or a deliberate GM "reset trail" action.
- **Big-picture mode:** a zoom-out toggle (or fit-to-trail action) that frames the whole journey: visited trail, current position, quest anchors, settlements — the "where are we in the story" view. On carved Faerûn sections and the overview map this is the campaign's atlas moment.
- Performance law: hundreds of POIs (world boards) must not thrash — pins/popover render lazily per viewport (the label-zoom gating pattern already proves this).

### 5. What this does NOT do

- No auto-generated story links (AI designer already drafts interlinked entities; this plan only *displays* existing bindings).
- No player-writable bindings (GM lane; players read).
- No new entity types — settlements/quests/NPCs/factions keep their current lanes and routes.

## Data & state

- Map-document POI row fields (above) + `travelState.visitedHexes` / `visitedPois` — all inside the existing map doc; `MAP_DOC_TOP_LEVEL_KEYS` + POI-row validation updated same-change; cold-disk migration only if any shipped fixture carries a POI shape that must change (audit at implementation start; expected: none, fields are additive).
- No new runtime keys, no new entity routes.

## Authority & laws

- Binding edits = GM (map PUT lane, localhost); popover/pins = all origins read-only.
- SSE via existing `<kind>-list` frames + map doc sync — no new EventSources (one-connection law).
- No game timers (trail appends at advance seams).
- No-legacy: additive optional fields; one canonical shape; no `?? legacyField` readers.
- All live verification inside `test-campaign` (read-only viewing elsewhere allowed).

## Verification (Playwright — mandatory, live)

1. `test-campaign`: bind a generated settlement to a settlement POI (or use the starter-campaign one-click link) → popover shows services/NPCs/rumors/quests on **both** GM and LAN-visitor tabs.
2. Quest status flip (Active → Completed) in the Quests view → map pin/popover badge flips live via SSE with no reload.
3. Unbound POI regression: click → today's behavior exactly (label, Enter badge).
4. Trail: advance 3 hexes → reload → trail intact; big-picture mode frames trail + anchors (screenshot at phone width + desktop).
5. World-board perf: open a carved Faerûn section (read-only), pan/zoom with pins rendered — no jank (bounded FPS sample).
6. Visitor law: LAN tab shows popovers/pins but **no** Bind controls; PUT with binding delta from visitor origin 403s (existing `outdoorEditorDelta` law extended deliberately — document the new fields in that guard).
7. Screenshot matrix: popover × {settlement, quest, unbound} × {dark, light}; pins at 3 zoom levels.
8. `npm run lint` + `npm run test:run` + no-timers guard clean.

## Discoverability (future `/e2e-explore` runs)

- testids: `poi-popover`, `poi-popover-settlement`, `poi-popover-quests`, `quest-pin-<questId>`, `poi-bind-control`, `big-picture-toggle`, `journey-trail`.
- Coverage rows on completion + depth seeds: *bind × mid-edit reload*, *quest flip × popover open*, *hundred-POI board × popover spam*, *trail × admin clear*, *visitor × bind attempt refusal*.

## Interactions with other plans

- **Plan 1** destinations can be quest anchors (route ends at a pinned quest).
- **Plan 4** supplies the label/badge art and any new POI types this plan binds.
- **Plan 2** set-piece POIs anchor here.

## Open questions

1. Trail persistence: map-document field (recommended — travels with the map) vs runtime key vs campaign-level ledger?
2. Big-picture mode: toggle on the existing map (recommended) vs a separate view?
3. Should faction presence render as territory tints at high zoom (Phase 2 candidate) or stay chips-only?

## Out of scope

- Player-authored bindings or notes on POIs.
- Auto-linking by AI (the designer drafts entities; bindings stay GM-confirmed).
- Fast-travel / click-to-warp (travel remains hex-by-hex; Plan 1 owns route choice).

## Implementation log (shipped 2026-12-10)

### Sources

- `server/routes/settlements.js` — NEW narrow visitor-open `GET /settlements/board`
  lane (registered BEFORE the GM gate — the quests.js ordering law): field
  whitelist `name, size, government, atmosphere, population, tags, services,
  rumors, playerDescription`; draft rows dropped; GM `description`/`notes`/
  `threat` never leave the server.
- `server/routes/npcs.js` — NEW narrow `GET /npcs/board` chip lane: whitelist
  `name, attitude, race, classRole`; the pre-existing open `GET /npcs`
  (Initiative/attack-pipeline) stays byte-unchanged.
- `server/routes/maps.js` — `poiBindingShapeError` (+ per-row helper): the
  POI-row shape validator this plan's refresh section called for (none existed
  — the register covered rivers/roads/players/terrain/walls only). Refuses
  malformed binding rows in the plain-English register, capped list, on ALL
  four pois-carrying write seams (create, carve, world-map refresh, whole-doc
  PUT). `outdoorEditorDelta` + `MAP_DOC_TOP_LEVEL_KEYS` comments document the
  deliberate coverage: bindings ride INSIDE the `pois` rows, so the deep-match
  refuses visitor binding deltas with no guard change; `travelState` carries
  the persistent trail (no new top-level key).
- `server/services/ai/authoring/entitySchemas.js` — the settlement schema
  (mirrors persisted row shapes, `additionalProperties: false`) gains
  `playerDescription`; the AI-authoring mirror tests caught the new canonical
  field same-change. The designer prompt deliberately does NOT draft it (the
  player-facing line is a GM authoring act).
- `src/services/maps/journeyTrail.js` — NEW. The ONE shape authority for
  `travelState.visitedHexes`/`visitedPois`: normalize-on-read, ring-buffer
  caps (`JOURNEY_TRAIL_HEX_CAP = 400`, `JOURNEY_TRAIL_POI_CAP = 200` — the
  plan's "documented bound"), dedupe-on-visit for POIs, and
  `syncTrailIntoTravelState` — the single seam where the trip-scoped publisher
  snapshots meet the persistent trail (stamp onto snapshots; strip on reset;
  null-exit over a non-empty trail becomes the trail-only object).
- `src/services/maps/poiStory.js` — NEW. `hasAnyBinding` + `buildPoiStory`:
  the story index (bound ids, resolved sections, quest-pin feed); dangling
  bindings resolve to nothing (never ghosts).
- `src/services/maps/hexViewMath.js` — `fitPointSetView` (the big-picture
  atlas fit: window ⊇ padded point bounds, clamp-legal pan) +
  `popoverScreenAnchor` (the meet-letterbox screen projection the card
  tracks); both pinned in the sibling test file.
- `src/services/campaign/settlementsService.js` / `src/services/npcs/npcsService.js`
  — `loadSettlementBoard` / `loadNpcBoard` (board-lane loaders, the
  loadQuestBoard/loadFactionStandings shape).
- `src/components/hex-map/hooks/useMapLoader.js` — the journey-trail lane
  (`useJourneyTrailLane` sub-hook, hoisted per the max-statements law): file
  seeding, trip-carry adoption (a trip-less trail-only doc keeps its bytes —
  the first save never drops it), append (advance seam) + reset + SSE adoption
  (render state only — the quiet-board zero-PUT contract holds).
- `src/components/hex-map/hooks/usePoiStoryData.js` — NEW. The four board
  lanes + `<kind>-list` SSE frame → refetch-the-changed-lane liveness
  (QuestBoard precedent — refetch, never merge the frame row); fail-soft per
  lane; one-connection law (HexMap's existing Subscriber funnels the frames).
- `src/components/hex-map/hooks/usePoiWeave.js` — NEW. The weave subsystem
  (board lanes + story index, popover, bind door, big-picture mode, trail-reset
  staging) hoisted out of HexMap's body per the ceiling law.
- `src/components/hex-map/POIPopover.jsx` — NEW. The read-only card on every
  origin: settlement face (playerDescription → atmosphere fallback, government,
  population, services count, rumor teaser, GM-only deep link), quest section
  (QuestStatusPill + objective first line + reward), NPC chips (CreatureBadge,
  attitude class), faction chips, the enter lane for enterable bound POIs, the
  honest empty face; anchored via popoverScreenAnchor; Escape/×/outside-click
  dismiss.
- `src/components/hex-map/POIBindModal.jsx` — NEW. The staged GM bind editor:
  settlement search + pick + unbind, the one-click name-match assist, quest/
  NPC/faction check rows, Apply → the ONE setPois merge (unbind DELETES the
  keys — canonical unbound shape is absence), Cancel/Escape zero-write.
- `src/components/hex-map/JourneyTrailLayer.jsx` / `QuestPinLayer.jsx` — NEW.
  Breadcrumb trail dots (chrome, no hit target, no zoom gating) and the
  status-colored quest pins (POI_MINOR_LABEL_ZOOM gate lifted in big-picture;
  settled pins fade 0.45; multi-quest fan; composite keys).
- `src/components/hex-map/POILayer.jsx` — bound-POI click routing (bound →
  popover; unbound keeps today's semantics byte-for-byte) + the big-picture
  label gate for bound POIs only (`poiLabelVisible`).
- `src/components/hex-map/POIContextMenu.jsx` — the GM-only `Bind…` row
  (`poi-bind-control`, offset math in `poiMenuMetrics`).
- `src/components/hex-map/HexMapToolbar.jsx` — the `big-picture-toggle`
  button (every origin).
- `src/components/hex-map/HexMap.jsx` — the wiring: trail append at the
  advance seam (`recordTrailStep`), SSE lane-frame funnel, the hoisted overlay
  components (summary chip / reset confirm / bind mount — internal gates keep
  the render branch-free), popover + pins + trail layers.
- `src/components/common/MenuOption.jsx` — optional `testId` (the discoverability
  contract on the Bind row).
- `src/components/settlements/Settlements.jsx` — the `playerDescription`
  editor field (PreviewToggle beside Description; absent-opens-blank; the
  size-change refill never touches it — not a procedural pick).
- `src/components/map/Map.jsx` + `src/App.jsx` — the `onOpenSettlements`
  deep-link chain (popover GM button → Settlements planner view).
- `src/components/hex-map/HexMap.css` — the weave styles (`.poi-popover-*`,
  `.poi-bind-*`, `.journey-trail-*`, theme-aware chip/trail faces).

### Decisions and deviations (owner-visible)

1. **The plan's "no new fetches" premise did not survive contact with the code**
   (drift, recorded per the trust-the-code law): no map surface loads entity
   lanes today, and settlements/quests/factions lanes are GM-only READS
   (403 to visitors) — a visitor popover could not read "already-loaded lane
   data" that does not exist. Resolution: the codebase's own board-lane pattern
   (quests `/board`, factions `/standings`) — two NEW narrow whitelisted lanes
   (`/settlements/board`, `/npcs/board`) + refetch-on-`<kind>-list`-frame
   liveness over the ONE shared SSE connection. GM and visitor tabs render from
   one code path.
2. **Owner rulings taken mid-implementation (2026-12-10):** settlements gain
   an authored `playerDescription` (the board whitelist carries it; the current
   `description`/`notes`/`threat` become strictly GM-only); NPC chips come from
   the new narrow `/npcs/board` (the fat open `GET /npcs` stays as-is);
   **no bulk backfill** of playerDescription from description and **no
   copy-helper** (promotion is always an explicit GM act); faction presence
   stays chips-only (territory tints remain a Phase 2 candidate); trail
   persistence = map-document `travelState.visitedHexes/visitedPois`;
   big-picture = a toggle on the existing map.
3. **The trail outlives the trip by design** — the publisher's null-exit
   (arrival/cancel) would have shed it with the trip keys; `syncTrailIntoTravelState`
   turns a null-exit over a non-empty trail into the trail-only object, and the
   loader carries trail bytes on trip-less docs. Cleared ONLY by the GM reset
   (staged through the shared DeleteConfirmModal tier) or a document rewrite.
   Concurrent append races resolve last-write-wins — the documented whole-doc
   lane contract (the quiet-board zero-PUT contract wins over merge protection).
4. **No new runtime keys** — the CAMPAIGN_KEYS law stayed untouched (the trail
   is document state; the board lanes are fetches, not store keys).
5. **Live-caught bug fixed same-change:** a quest bound to TWO POIs minted two
   pins under one React key (`quest.id`) — duplicate-key errors in the console.
   Composite keys (`poiId:questId` pins, `questId:index` card rows).
6. **Stale-store artifact during the ride (not a bug):** test-campaign's store
   carried an old `travel-accruedCost` (6/4 — the resting-state census never
   listed accruedCost), so the first live travel attempt opened day-exhausted;
   the panel's Camp button (the legitimate GM flow) reset it. Recorded here so
   a future ride doesn't misread it.
7. **Express does not watch `server/`** (baseline law) — restarted after the
   route edits; the board lanes were curl-probed from a LAN Host before the
   Playwright ride.
8. **Two live-caught fixes folded in same-change.** (a) The React
   duplicate-key collision (a quest bound to two POIs) got composite keys in
   `QuestPinLayer`/`POIPopover`. (b) The summary chip wrapped into a
   four-line column at 390px — absolute positioning with `left: 50%` shrinks
   to fit HALF the canvas; `width: max-content` fixes it and the affected
   matrix frames (05/06/10/11) were re-shot. (c) Every HexMap container
   fixture now models the loader's trail-contract fields — the advance-seam
   append threw on mocked hooks that predated the field, leaking unhandled
   errors (vitest exit 1 with every assertion still passing).

### Verification (matrix, live — test-campaign only, 2026-12-10)

1. **Bind → popover, both origins** ✓ — Thornhold bound (settlement + quest +
   NPC + faction) via the Bind… modal; the card renders the settlement face
   (playerDescription blurb, Town badge, government, population, 1 service,
   rumor teaser), quest pill + objective + reward, NPC/faction chips on the GM
   tab AND the LAN-visitor tab (isolated context, `192.168.0.44:5173`); the GM
   deep link renders GM-only. Wanderer's Rest quest-only card ✓.
2. **Quest flip live via SSE, no reload** ✓ — GM flipped The Lost Artifact to
   completed in the planner; the visitor tab's open popover pill flipped
   active→completed and its pin flipped to the completed blue + 0.45 fade with
   no reload (board-lane refetch on the `quests-list` frame).
3. **Unbound regression** ✓ — The Seeping Mire click opens nothing (today's
   dead drag-area click); the Enter lane is unit-pinned unchanged.
4. **Trail** ✓ — three hexes advanced across two trips (camp seams; wander
   interrupts dismissed GM-side), reload → trail intact (document persistence),
   big-picture frames trail + party + anchors at desktop and 390px; the GM
   reset (confirm modal, honest copy) cleared it to 0.
5. **World-board perf** ✓ — Faerûn overview (751 POIs) pan/zoom: 245 frames /
   2.77s ≈ 88 FPS, no thrash.
6. **Visitor law** ✓ — LAN tab: popover + pins render, context menu has NO
   Bind… row; a crafted binding-delta PUT from the visitor origin 403s with the
   doc byte-unchanged (unit-pinned too, incl. the visitor trail ride-along 200).
7. **Screenshot matrix** ✓ — `tests/e2e/screenshots/map-campaign-weave-2026-12/`:
   01 settlement dark desktop, 02/02b quest dark/light desktop, 03/03b unbound
   dark/light desktop, 04 settlement light desktop, 05/06 settlement dark/light
   phone, 07–09 pins at fit/mid/deep zoom, 10/11 big-picture dark desktop/phone,
   12 trail advance, 13 visitor popover, 14 bind modal, 15 quest-flip live
   visitor, 16 trail-reset confirm.
8. **Gates** ✓ — `npm run lint` (0 warnings), `npm run test:run` (3897 files
   green), no-timers guard OK.

### Resting state left behind (test-campaign)

Active map icewind-dale, theme dark, quest active, trail empty, trip keys
retired (session-scoped keys persist by design). Deliberate artifacts: the
poi-showcase bindings (Thornhold full bind + Wanderer's Rest quest) and the
enriched Ironhaven row (playerDescription + 1 service + 1 rumor) — the
discoverability demo a future `/e2e-explore` run can ride.
