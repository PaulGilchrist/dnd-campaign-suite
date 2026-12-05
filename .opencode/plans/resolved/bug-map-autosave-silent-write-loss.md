# Bug: Indoor-map autosave PUT failure is silent — optimistic board diverges from disk, edit is permanently lost, no retry

## Summary
When the indoor map board's debounced whole-doc autosave PUT fails (network drop, server restart, lock/403, anything), the client logs two console lines and NOTHING else: no failure strip, no toast, no dirty/unsaved indicator, and no re-queue. The board keeps rendering the optimistic edit (e.g. a dragged token at its new cell) while the disk still holds the old document; on reload the edit silently rolls back. Because `flushSave` advances `lastSavedRef` to the UNSAVED bytes and nulls `pendingSaveRef` before the fetch resolves, the settled-doc "byte-equal ⇒ skip flush" comparison now treats the unsaved doc as saved — nothing ever retries the lost write (only an unrelated LATER edit, which re-PUTs the whole doc, can accidentally rescue it).

## Steps to reproduce
1. In `test-campaign` (GM/localhost origin), Maps manager → create/activate an indoor sandbox map (e.g. `QAY Fog Sandbox`, 20×20, one roster token in `players[]` at grid (1,4) — see playbook quiet-lane recipe), and open its board; let it settle.
2. Arm a route that fails ONLY the doc writes, keeping reads alive: `page.route('**/maps/<slug>', r => r.request().method() === 'PUT' ? r.abort('failed') : r.continue())`.
3. Trusted-drag the player token 3 cells right (mouse down → move steps:4 → up). DOM shows the token at the new cell; fog/LOS repaint; a PUT is attempted and fails.
4. Wait ≥2 s. Observe: NO visible feedback anywhere (no strip/toast/indicator; census `[class*=toast],[class*=error],[class*=notice],[class*=banner]` → zero elements). Console carries exactly TWO app red lines: `Error saving map data: TypeError: Failed to fetch` (mapsService) and `Failed to save map data: TypeError: Failed to fetch` (useMapLoader).
5. `curl GET /api/campaigns/test-campaign/maps/<slug>` → `players[]` still shows the OLD cell (the drag never landed).
6. Reload the tab, re-select test-campaign, re-open the board → the token is back at the OLD cell. The move is permanently lost with zero trace.
7. `page.unroute` at rig end.

Live-witnessed 2026-12-05 (run AY): drag (1,4)→(4,4) under aborted PUT; DOM col/row 4.5/4.5, disk `players[0]` stayed `{gridX:1,gridY:4}`, console exactly the two lines above, zero toast/strip DOM; post-reload board adopted (1,4).

## Expected behavior
Consistent with every planner lane's law (`src/services/ui/saveErrorCopy.js`, `90ed25aeb` family): a hard save failure must show plain-English visible feedback ("Save failed — nothing was saved. Try again." class) and/or keep the write pending for retry; the console law is ONE service-owned line per failed leg.

## Actual behavior
- Zero visible feedback; the authoring tab keeps lying about board state (optimistic position, LOS/fog computed from it) for the rest of the session unless it reloads.
- The failed document is NEVER re-attempted: `pendingSaveRef.current = null` + `lastSavedRef.current = pending.dataToSave` happen unconditionally before the network result is known.
- TWO app console red lines per failed save (`mapsService.js:177` `Error saving map data:` + `useMapLoader.js:120` `Failed to save map data:`) — the dedupe law that landed for planners (`7e7e872ac`/`0ed1f5bb8`) never reached this lane.

## Likely location
Confident (source read, matches live face): `src/components/map/hooks/useMapLoader.js` `flushSave` (:97–121 — pop-then-catch-only, `lastSavedRef` advanced on failure) and `src/services/maps/mapsService.js` `saveMapData` (:173–177, service-owned log line). The outdoor hex lane (`src/components/hex-map/hooks/useMapLoader.js`, `flushSave` :577) mirrors this chokepoint design and likely has the same face — re-check when riding the travel lane.

## Suggested fix
In `flushSave`'s catch: (1) re-arm `pendingSaveRef.current = pending` (and re-schedule the debounce, ideally with a bounded backoff) so the document is retried instead of dropped; (2) do NOT advance `lastSavedRef` on failure, so the settled-compare can't mistake the unsaved doc for saved; (3) surface a lane-honest visible failure state (a small unsaved-changes strip on the board, reusing `saveErrorCopy` copy) cleared on the next successful flush; (4) drop the useMapLoader catch line so mapsService owns the single console line, matching the planner dedupe law. Audit the hex-map loader's identical chokepoint in the same pass.

## Severity
Data integrity risk — fog reveals, token placements, wall strokes and marching-order/travel edits all ride this one silent lane; a GM can run a whole session's board edits into a phantom mirror and only discover the loss (as player-visible rollback) on the next reload or the next client's SSE adoption.

## Resolution
**FIXED 2026-12-05 (indoor lane only — the hex lane stays open in its own bug file).**

The black-box diagnosis was correct on every point; the live face matched the source read exactly
(pre-fix repro re-run first: DOM token (1,4)→(4,4), disk `players[0]` stayed `{gridX:1,gridY:4}`,
census `[class*=toast],[class*=error],[class*=notice],[class*=banner]` → 0 elements, console exactly
`Error saving map data:` + `Failed to save map data:`).

What was actually wrong (all four faces, one chokepoint): `flushSave` popped `pendingSaveRef` **and**
claimed `lastSavedRef` before the PUT settled, so (a) nothing was left to retry, (b) the settled
"byte-equal ⇒ clean" compare mistook the unsaved doc for a saved one, (c) the only feedback was two
red console lines (the loader's own catch duplicated `mapsService`'s service line — the planner dedupe
law `7e7e872ac`/`0ed1f5bb8` had never reached this lane), (d) the mount-time create PUT swallowed its
own failure the same way.

Changes:
- `src/components/map/hooks/useMapLoader.js` — `flushSave` now tracks the document it put on the wire
  per authoring target (`inFlightRef` is a `Map` keyed by `campaign\0map`, so a mid-flight re-render of
  the SAME document never double-sends it while a map-switch/unmount flush of a different document is
  never blocked behind it), advances `lastSavedRef` only in the success branch (and only while that
  document is still the live target — a late ack never rewrites a newly loaded map's baseline), and on
  rejection calls `requeueFailedSave`: the rejected doc goes back on the queue (unless a newer edit
  superseded it) and is re-attempted on a bounded backoff ladder (`SAVE_RETRY_BASE_MS` 2 s doubling,
  `…_MAX_DELAY_MS` 30 s, `…_MAX_ATTEMPTS` 6 — past the cap the strip + its Retry own the recovery, so
  an offline tab never floods the console). A new `armQueuedFlush` seam owns every timer (debounce,
  backoff, post-flight follow-up) and is inert after unmount (`unmountedRef`), so a dead editor never
  resurrects a stale-mirror clobber; the unmount flush itself passes `force` (its last-chance write is
  never gated behind an in-flight leg). The autosave effect's "already scheduled ⇒ skip replay PUT"
  guard now reads `pendingSaveRef || inFlightRef.get(target)`, which is what absorbs the own-write SSE
  echo landing before the ack now that the queue survives the flight. The loader's catch logs nothing
  (one service line, `Error saving map data:`); the create lane re-queues into the same ladder instead
  of logging. The hook returns `saveFailed` + `retrySave` (Retry clears the cap and rides the identical
  `flushSave` chokepoint). The `pagehide` keepalive branch keeps its old claim-and-fire semantics — a
  dying page has no result to reconcile.
- `src/components/map/MapSaveStatus.jsx` / `.css` (new) — the board's unsaved-changes strip: sticky
  `.map-toast` slot, red variant, `role="alert"`, copy imported from `services/ui/saveErrorCopy.js`
  (`SAVE_FAILED_COPY`, so a raw `Failed to fetch` can never render), Retry control; renders null
  whenever the lane is clean.
- `src/components/map/Map.jsx` — destructure `saveFailed`/`retrySave` and mount `<MapSaveStatus>`
  beside `<MapNoticeToast>` (no new statements; the max-statements cap is untouched).
- The load-effect baseline seeds, dirty-gate, echo absorption and `pagehide` lane are otherwise
  unchanged, so a clean open still writes zero bytes.
- Known residual boundary (unchanged class of behavior, now visible rather than silent): the ladder
  lives with the mounted board. A document whose last-chance unmount PUT also fails (GM leaves the
  board inside the flight window while the server is down) is still lost on the next mount — keeping
  it alive across the unmount would let a dead loader's retry PUT clobber the freshly mounted board,
  which is the documented clobber family, so the lane stops with the component.

Hex-lane audit (NOT fixed here — separate bug file + owner): `src/components/hex-map/hooks/useMapLoader.js:577`
has the identical chokepoint face (pop + `lastSavedRef` advance pre-resolution + its own
`Failed to save hex map data:` duplicate line, no retry, no visible state) — its pagehide gap is
already tracked in `bug-hex-map-unload-drops-pending-autosave.md`, and the retry/strip/dedupe face
belongs to whoever rides that loader next.

Verification:
- Live, `test-campaign`, GM origin, disposable `QAZ Save Sandbox` (20×20, one roster token at (1,4)
  seeded by the playbook quiet-lane recipe), method-filtered `page.route` aborting ONLY
  `PUT …/maps/qaz-save-sandbox`. Re-run against the FINAL code in a fresh browser context:
  1. Trusted drag (1,4)→(4,4) → strip appears (`role="alert"`, verbatim `Save failed — nothing was
     saved. Try again.` + `Retry`), DOM at cell 4, disk still `{gridX:1,gridY:4}`; console carries
     EXACTLY ONE app line per failed leg (`Error saving map data:`). Session census: 4
     `Error saving map data` legs total across the two offline legs (initial attempts + backoff rungs) and ZERO
     `Failed to save map data:` lines — that pre-fix duplicate survives only in the pre-fix log.
  2. `page.unroute` (network back) → the queued document landed BY ITSELF with no user action: disk
     `players[0]` = `{gridX:4,gridY:4}` and the strip cleared on the success branch.
  3. One press of the strip's `Retry` control → PUT → strip cleared, disk adopted the move; then
     reload + re-select + re-open ADOPTED the recovered cell (the move is not rolled back) with no
     strip on a clean open (legs of the same rig on the pre-per-target build of this fix).
  4. Unmount last-chance lane (final code): drag + immediate `Back to maps` while the doc was queued
     fired EXACTLY ONE force flush attempt (the `force` bypass is live-verified), strip still armed
     while offline.
  - Adjacent sanity (same rig, pre-per-target build): mid-stroke `pagehide` keepalive still lands
     exactly once (disk gridX 7) and a reload inside the 1 s debounce still lands once (gridX 9); a
     Paint stroke still persists through the pointer-up flush (disk `walls:['10,1']`, no strip); an
     idle settled board writes zero bytes (md5 stable over 4 s); the sandbox `Delete` reconciled both
     active-map truths (ghost 404, `active-map` null).
- Tests: new `src/components/map/hooks/useMapLoader.save-failure-retry.test.js` (4 tests: the ladder +
  self-clearing strip; baseline-moves-only-on-success via a reverted stroke; ZERO loader console lines
  on a failed leg; the 6-rung cap + `retrySave` re-forcing the chokepoint) and
  `src/components/map/MapSaveStatus.test.jsx` (3 tests: null-when-clean, shared copy + `role=alert`,
  Retry dispatch). `npx vitest run src/components/map` → 128 files / 1110 tests green (before AND after
  the per-target refactor); `npx vitest run src/services/maps` → 28 files / 418 tests green; the full
  `npx vitest run` suite → 3774 files / 38074 tests green, re-run clean on the final source state;
  `npm run lint` → clean (zero warnings);
  `node .opencode/plans/no-timers-guard.mjs` → OK (48 timer sites, all benign — the new
  timers are network/save-debounce only).
- Cleanup: sandbox deleted via the Maps manager Delete lane (confirm dialog named `QAZ Save Sandbox`,
  ghost `GET` → 404), change-data + log cleared via Admin, `GET` → `{}` / `[]`, active-map null,
  disk change-data/log stores ABSENT, maps dir md5 aggregate `45151c2e…` (baseline),
  `git status --porcelain public/` empty, `campaigns/` = the 5 baseline folders.
