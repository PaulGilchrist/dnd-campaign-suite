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
