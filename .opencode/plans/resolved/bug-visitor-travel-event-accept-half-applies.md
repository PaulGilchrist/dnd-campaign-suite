# Bug: Visitor travel-event Accept half-applies — spawn 403s, board replace lands, activeCreatureName 400s, ghost turn pointer + zero visible feedback

## Summary

The travel `EventDialog` renders with fully armed Accept/Skip/Re-roll buttons on any client that has the hex board mounted, including LAN visitors. When a visitor presses **Accept** on a combat event (with `enforcement.autoEncounters` on), the GM-only spawn lane 403s and the GM-only `activeCreatureName` write 400s, but the shared-store writes (`combatSummary` board replace, `travel-pendingEvent` null, audit log rows) all land. Result: the visitor’s click consumes the shared event, replaces the live initiative board (evicting the GM’s current encounter monsters), leaves the persisted `activeCreatureName` key pointing at an evicted creature (rendered in the GM’s `.turn-economy-strip` as a ghost pointer, reload-surviving), and the visitor gets NO user-visible feedback — two console red lines only.

## Steps to reproduce

Start state: in `test-campaign`, GM on localhost. An active travel trip exists and `enforcement` is armed `{"mode":"on","autoEncounters":true}` (Admin panel or `POST /api/campaigns/test-campaign/enforcement {"value":{"mode":"on","autoEncounters":true}}` — the `mode` field is mandatory).

1. GM tab: Maps → activate + open the outdoor sandbox hex board; arm **Travel mode**, plan a multi-hex route (hex click), so the trip is live.
2. Open a LAN-origin tab (e.g. `http://<en0-ip>:5173`, isolated context), select `test-campaign`, open the **Map** view — the visitor sees the hex board (Travel/POI/Marching/3D/Print/Zoom only, no paint tools — the narrow lane).
3. Have a combat event fire while both boards are mounted (GM presses `Advance One Hex`; or rig determinism by pinning `Math.random = () => 0.01` around the press — see Playbook pin-discipline). The `⚡` event dialog pops **in both tabs** (`travel-pendingEvent` is a shared campaign key; cross-tab adoption is by design).
4. **Visitor tab**: press **Accept** (`.event-btn-accept`) on the COMBAT ENCOUNTER dialog.
5. Observe the visitor tab: dialog closes, event consumed — but **no toast, no save strip, nothing visible**; console shows exactly `Error saving map data:` and `[handleStartEncounter] FAILED:`.
6. Observe the network (visitor tab): `PUT /api/campaigns/test-campaign/maps/travel-encounter-stage` → **403**; `POST /api/campaigns/test-campaign/activeCreatureName` → **400** (`only localhost (the GM) may change activeCreatureName while…`); `POST /api/campaigns/test-campaign/combatSummary` → **200**; `POST …/log` audit rows → 200.
7. GM tab: open Initiative. The board shows the visitor’s replacement roster (the prior encounter’s monsters are gone — the auto-encounter lane replaces the whole board), while the turn strip at the top renders the **evicted** creature name from the stale `activeCreatureName` key.
8. Disk proof: `GET /api/campaigns/test-campaign/change-data` → `activeCreatureName` names a creature NOT present in `combatSummary.creatures`; reload the GM tab + re-enter — the ghost persists (it is a stored key).

## Expected behavior

A visitor-origin Accept of a combat event should either (a) not be offered — the dialog’s combat consequence lanes (battle-map spawn, initiative start, turn pointer) are GM-only lanes, so visitors should get a read-only/advisory face consistent with the rest of the visitor map tier — or (b) fail atomically and visibly: if the spawn cannot proceed, the event is not consumed, the shared board is not replaced, and the visitor sees an honest plain-English refusal (the app already has this posture on the LAN map-editor 403 lane: “Access denied: GM-only feature”).

## Actual behavior

- Visitor Accept is **partially applied**: `combatSummary` replace 200 + `travel-pendingEvent` cleared 200 + `event_accept`/`roll|initiative`/`auto_encounter_started` log rows 200, while `maps/travel-encounter-stage` PUT 403 and `activeCreatureName` POST 400.
- The GM’s live encounter roster is silently replaced by the visitor’s click (previous monsters evicted).
- `activeCreatureName` (persisted) now references an evicted creature — the GM Initiative board’s `.turn-economy-strip > .turn-economy-name` renders a ghost name that cannot be the active turn; survives reload.
- Visitor feedback: zero (no toast/strip); only `Error saving map data:` + `[handleStartEncounter] FAILED:` console errors.

## Likely location

Confident on the render side: `src/components/hex-map/EventDialog.jsx` is mounted by `HexMap.jsx` for every origin and its Accept/Skip/Re-roll buttons are un-gated (`handleEventAccept`, `HexMap.jsx` ~:622-676). The lane asymmetry is server-side in `server/routes/campaigns-changedata.js` (+ `server/utils/gmGuard.js`): the per-key wildcard POST accepts visitor-origin `combatSummary`/log writes (shared-store posture by design) while `activeCreatureName` carries an explicit localhost guard — so one click straddles gated and open lanes. The silent-failure face comes from `handleStartEncounter` in `src/components/hex-map/hooks/useEncounterGeneration.js` (console-only catch) and the fire-and-forget chain in `HexMap.jsx handleEventAccept` + `src/services/encounters/autoEncounterService.js` (it never learns the spawn failed — `battleMapName` resolves null on the catch path and the accept proceeds).

## Suggested fix

Decide the posture first (owner call): the visitor map tier is otherwise read-only, and this dialog triggers GM-only writes, so the minimal honest face is to gate the combat-event actions to GM origin — e.g. in `HexMap.jsx`, pass an `isGm` flag (already derivable; the visitor tier hides paint tools the same way) and render Accept/Skip/Re-roll disabled or replaced by an advisory line for non-localhost clients. If visitor adjudication is ever intended, the accept lane must instead check the refusal BEFORE consuming `travel-pendingEvent`/replacing the board (fail-fast before any writes) and surface a named refusal toast. Secondary hardening regardless: `autoStartEncounterFromEvent` should not start initiative when the spawn lane was refused, and the server `activeCreatureName` guard (or the client) should evict/repair a stored pointer whose creature is absent from `combatSummary` so the turn strip can’t render a ghost.

## Severity

**Data integrity risk.** A visitor click mid-encounter silently mutates the shared initiative board, evicts the GM's live monsters, and strands a persisted turn-pointer on a nonexistent creature (rendered on the GM board, reload-surviving); the acting client gets zero feedback that its action half-failed.

## Resolution

**FIXED 2026-12-06 (fix run BH).** The "Likely location" guess verified accurate: the half-apply is real, and the fingerprint reproduced live exactly as filed.

**What was actually wrong.** One client handler (`HexMap.jsx handleEventAccept`) straddles gated and open server lanes with zero origin awareness: for a visitor-origin Accept of a COMBAT event the shared writes all landed (event consume, `combatSummary` whole-board replace 200, `sessionState` phase→`encounter` 200, audit rows 200) while the GM-only lanes refused (`PUT maps/travel-encounter-stage` 403 via `stageEventEncounterMap`, `POST activeCreatureName` 400 via the always-engaged `validateAuthority` key guard), the fire-and-forget chain swallowed the spawn failure (`handleStartEncounter` catch → console-only), and the visitor saw nothing. The repro census (post-reload visitor tab, `Math.random` queued pin `[0.01, 0.01]` landing plains combat): `travel-pendingEvent/travel-mode/travel-lastMessage` 200 + `maps/travel-encounter-stage` PUT **403** + `combatSummary` POST **200** + `activeCreatureName` POST **400** + `sessionState` POST **200** + 3 log rows 200 + one 200 on the narrow all-tab outdoor party-travel PUT lane; disk proof `activeCreatureName:"QAGhost Wolf"` absent from the replaced gnoll roster (ghost=true), `travel-pendingEvent:null`, phase `encounter`; visitor feedback zero — exactly the two console reds (`Error saving map data:` / `[handleStartEncounter] FAILED:`) plus the two resource 4xx lines. The live repro also surfaced one extra half-apply the bug file under-listed: the visitor flips the shared `sessionState.phase` to `encounter` (200) too.

**Shipped posture (owner-posture per bug file (a)+fail-fast, recommended shape confirmed live).** Per-origin gating of the CONSEQUENCE actions only; the visitor map tier keeps SEEING the shared event (adoption by design) and keeps shared adjudication (Skip/Reroll, unchanged, re-proved live):

- **Visitor (non-localhost) + combat event:** Accept refuses BEFORE anything consumes `travel-pendingEvent` — fail-fast check at the TOP of `handleEventAccept` (module-scope pure predicate `isVisitorCombatAccept`, hoisted for the eslint ceiling). Refusal face: visible named toast on the shared travel-toast lane — `Access denied: GM-only feature — only the GM can Accept a combat encounter. Nothing was changed.` (anchors on the server's `refuseUnlessGm` copy) — plus exactly ONE `travel/event_accept_refused` audit row (terrain/weather/event stamped via `logTravel`, `refusal:'gm-only'` token, `enter_refused` precedent). ZERO other writes: no event consume, no map PUT, no combatSummary POST, no activeCreatureName POST, no sessionState POST. Zero console errors (nothing 4xx's anymore).
- **EventDialog visitor face:** a pre-click advisory line on combat events (`event-dialog-hint`, the `npc`-event pattern) — "Only the GM can Accept a combat encounter — the battle-map spawn and initiative start are GM-only. Skip and Re-roll are available to everyone at the table." Accept stays ENABLED (the refusal is the visible named face; a disabled button would be the silent no-op the bug is about).
- **GM (localhost):** Accept chain byte-unchanged — spawn stage + activate, roster-generated prose, engine initiative, board replace, pointer, phase, audit rows, chain-nav to the arena.
- **Non-combat Accept (all types) unchanged on BOTH origins** (npc advisory-only face re-lived from a LAN tab: consume + `event_accept`, zero refusal).

Origin predicate: the component's existing `isLocalhost` prop (App→Map→HexMap, `isLocalhostBrowser` — the same per-origin law as `isGmHost`, already gating the paint tools); no new hostname derivation, no server changes.

**Secondary hardening (turn-pointer ghost): NOT shipped — deliberate.** The only proven ghost producer was this visitor lane, which is now gated; the remaining `activeCreatureName` producers (initiative walk, `encounterToInitiative` stamp) run on GM-origin after successful replaces (post-fix GM accept verified pointer lands INSIDE the new roster). A server/client "evict pointer absent from roster" repair would be a new lane/repair branch beyond this bug's scope; no bug filed per the no-forever scope note here.

**Files changed.**
- `src/services/maps/travelSession.js` — shared refusal/hint copy constants (`VISITOR_COMBAT_ACCEPT_REFUSAL`, `VISITOR_COMBAT_ACCEPT_HINT`; component-file copy export would trip react-refresh).
- `src/components/hex-map/HexMap.jsx` — `isVisitorCombatAccept` module predicate + fail-fast refusal branch at the top of `handleEventAccept`; `isLocalhost` threaded to `EventDialog`; deps extended.
- `src/components/hex-map/EventDialog.jsx` — `isLocalhost` prop (fail-closed default false) + visitor combat advisory hint line.
- `src/components/hex-map/HexMap.visitor-event-accept.test.jsx` — NEW (4 pins): visitor combat Accept = zero lane writes (acceptEvent/spawn/autoEncounter/mapsService spies) + named refusal visible + exactly one `event_accept_refused` row; GM Accept full chain unchanged; visitor non-combat Accept unchanged; visitor Skip/Reroll shared adjudication intact.
- `src/components/hex-map/EventDialog.test.jsx` — visitor/GM arms of the combat advisory gate pinned (hint renders visitor-combat only; Accept stays enabled).
- `src/components/hex-map/HexMap.additional.test.jsx`, `HexMap.travel-event-prose.test.jsx` — combat-accept rigs now mount `isLocalhost` (they pin the GM-origin chain).

**Verification evidence.** Live before: full half-apply census + ghost + zero feedback (above). Live after (same boards, both origins): visitor Accept → census EXACTLY `POST /log 200` (the refusal row), refusal toast visible, dialog open BOTH tabs (event pending), board/pointer/phase untouched, zero console errors; visitor Reroll lands (`travel-rerollsRemaining` 3→2 + replaced combat event + `event_reroll`); visitor Skip lands (resume + `event_skip`); GM Accept lands the full chain (stage PUT 200, board replace, pointer `Salamander Inferno Master 1` INSIDE the roster — ghost family closed at the producer, `session_phase` + `auto_encounter_started` rows, chain-nav to the arena, zero GM console errors); visitor npc Accept unchanged (consume + `event_accept`, no refusal). Log seam for the run: `advance_with_event → event_accept_refused → event_reroll → event_skip → advance_with_event → event_accept → auto_encounter_started`. Post-fix 4xx count from the visitor: ZERO (the 2 `write_rejected` rows in the census are the pre-fix repro legs). Tests: hex-map folder 66 files/633 green; `npm run lint` exit 0 (zero warnings); full suite `npm run test:run` **3795 files / 38248 tests passed, EXIT:0**. Hygiene: enforcement key DELETEd (GET `{value:null}`), `BH Hex Sbx` deleted, `Travel Encounter Stage` deactivated (baseline 5 maps, all inactive), browser closed before Admin clears, `change-data {}` + `log []` GET-verified, `git status --porcelain public/` EMPTY.
