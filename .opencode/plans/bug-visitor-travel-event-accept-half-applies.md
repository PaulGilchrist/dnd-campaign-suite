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

**Data integrity risk.** A visitor click mid-encounter silently mutates the shared initiative board, evicts the GM’s live monsters, and strands a persisted turn-pointer on a nonexistent creature (rendered on the GM board, reload-surviving); the acting client gets zero feedback that its action half-failed.
