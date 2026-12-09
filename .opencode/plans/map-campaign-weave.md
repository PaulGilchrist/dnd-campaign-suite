# Plan: Map as the Story Hub — settlements, quests, NPCs woven onto the map

**Status:** planned · **Written:** 2026-12-09 · **Owner request:** 2026-12-09 planning discussion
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
