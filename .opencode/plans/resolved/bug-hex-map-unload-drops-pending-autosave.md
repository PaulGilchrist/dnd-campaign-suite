# Bug: Outdoor hex-map lane has no pagehide keepalive flush — a reload/tab-close inside the 1 s autosave window silently discards the whole pending document

## Summary
The indoor map loader gained a `pagehide` keepalive PUT safety net (documented fix for "DOM 15 walls → reload → disk 12", `src/components/map/hooks/useMapLoader.js:235–250`). The twin outdoor hex loader (`src/components/hex-map/hooks/useMapLoader.js`) has the same single-chokepoint autosave (`HEX_AUTOSAVE_DEBOUNCE_MS = 1000`) but NO `pagehide`/`visibilitychange` listener at all (grep-proved: zero matches for `pagehide|isLocalhost|keepalive` in that file). Its unmount flush only covers SPA navigation. A reload or tab-close inside the debounce window therefore drops the pending document with zero feedback — on the travel lane that can be party position, marching order, a completed Advance leg, weather roll, or painted roads/rivers/POIs.

## Steps to reproduce
1. In `test-campaign` (GM/localhost), Maps manager → open the outdoor `POI Showcase` hex board; let it settle. Note `GET /api/campaigns/test-campaign/maps/poi-showcase` → `marchingOrder[0] === "AasimarTest"`.
2. Toolbar `Manage marching order` → panel opens.
3. Click the first row's `Move down` button (panel re-orders immediately).
4. Within ~350 ms (before the 1 s debounce), `page.reload()` (or close the tab).
5. `GET /maps/poi-showcase` → `marchingOrder` is still the OLD order — the edit is gone; the UI showed it as done and never says otherwise.
6. CONTROL (passes): repeat step 3, then SPA-navigate away (`Back to maps`) within 350 ms → disk DOES show the new order ~1 s later (the unmount flush covers SPA, proving the gap is unload-specific).

Live-witnessed 2026-12-05 (run AY): reload leg left disk `['AasimarTest','AberrantSorcerer',…]` (edit lost); unmount-control leg flipped disk to `['AberrantSorcerer','AasimarTest',…]`. Indoor twin lane re-lived the keepalive law same session: drag + reload at 120 ms → `players[0]` (1,6) landed exactly once via the unload-twin PUT.

## Expected behavior
The outdoor lane should honor the same law the indoor lane already enforces: `pagehide` flushes the pending document through a keepalive PUT (`mapsService.saveMapDataKeepalive` twin for hex), so an edit the board displayed is never silently lost by a reload/close.

## Actual behavior
- Reload/tab-close inside the debounce window discards the pending doc; disk keeps the old bytes; next mount adopts the old truth; no strip, no console line, nothing.
- Higher blast radius than indoor: the outdoor doc is shared travel state (party position, marching order, travel progress) that every connected tab adopts via SSE — the whole table silently rolls back whatever the GM's unsaved doc held.

## Likely location
Confident: `src/components/hex-map/hooks/useMapLoader.js` — `flushSave` (:577–585) has no unload route (compare indoor `useMapLoader.js:235–250` with its explanatory comment); `HEX_AUTOSAVE_DEBOUNCE_MS` (:13).

## Suggested fix
Port the indoor safety net verbatim: register `window.addEventListener('pagehide', () => flushSave({ keepalive: true }))` in the hex loader, add the `keepalive` option to hex `flushSave` routing to a keepalive twin of `saveMapData` (mirroring `mapsService.saveMapDataKeepalive`), and skip the flush when no document is pending (indoor guards `pendingSaveRef.current`). Fix alongside the sibling bug (`bug-map-autosave-silent-write-loss.md`) since both chokepoints should land in one pass.

## Severity
Data integrity risk — a routine mid-edit refresh (extremely common GM behavior: F5 to "unstick" a board) can wipe the party's travel position/progress for every client with zero indication.

## Resolution (2026-12-05)

**Status: FIXED — both faces** (the primary pagehide gap AND the sibling failure-face port, per the orchestrator scope note; the indoor twin of the sibling was already fixed in commit `1b5dd29ae`).

### What was actually wrong
The bug file's diagnosis was confirmed verbatim: `src/components/hex-map/hooks/useMapLoader.js` had no `pagehide`/`visibilitychange` listener at all, so a reload/tab-close inside the 1 s `HEX_AUTOSAVE_DEBOUNCE_MS` window dropped the whole pending outdoor document (party position, marching order, travel progress, painted roads/rivers/POIs) with zero feedback. The second face was also live as described: `flushSave` popped `pendingSaveRef` and advanced `lastSavedRef` BEFORE the PUT resolved (a rejected save was never re-attempted and the settled-compare mistook the unsaved doc for a saved one), logged a duplicate console line (`Failed to save hex map data:` on top of the service's `Error saving map data:`, plus `Failed to save initial hex map data:` on the create-failure leg), and showed nothing on the board.

### Files changed
- `src/components/hex-map/hooks/useMapLoader.js` — indoor-twin port, verbatim structure:
  - `pagehide` listener → `flushSave({ keepalive: true })` routing the pending doc through `mapsService.saveMapDataKeepalive` (the existing indoor unload-twin PUT is generic — same URL builder/endpoint, reused as-is; no new service function needed). Zero traffic when clean (consume + baseline-move makes it idempotent with the debounce/unmount lanes).
  - Queue-until-settled `flushSave(options)`: baseline moves ONLY on success; failed docs stay queued on the bounded ladder (2 s doubling, 30 s cap, 6 rungs); in-flight map keyed by (campaign, map) absorbs the own-write SSE echo; new target-ref prevents a late flush from clobbering a switched map's baseline; `force` on the unmount flush; `retrySave` (strip Retry) forces one attempt through the same chokepoint.
  - Loader console lines DEAD (both the flush-failure line and the create-failure line); `mapsService` owns the one line per failed leg; a failed CREATE requeues onto the ladder + failure strip instead of logging.
  - Visible failure state `saveFailed` exposed (plus `retrySave`) for the strip.
- `src/components/hex-map/HexMap.jsx` — mounts the shared `MapSaveStatus` strip (`saveFailed`/`retrySave` from the loader) in the always-mounted toast lane (one import + one JSX element; the component body statement count untouched — the max-statements ceiling was respected).
- `src/components/map/MapSaveStatus.jsx/.css` — component REUSED unchanged (its doc comment updated to cover both boards); CSS gained a self-contained `.hex-map` twin rule set (the indoor `.map-toast` tokens are `.map`-scoped and do not reach the hex root — mirrors the existing `.travel-toast` token-mirroring precedent; no `!important`, no inline styles).
- `src/components/hex-map/hooks/useMapLoader.createNew.test.js` — create-failure test re-pinned to the new law (was pinning the dead `Failed to save initial hex map data:` console bytes).
- NEW `src/components/hex-map/hooks/useMapLoader.pagehide-flush.test.js` — locks: (a) pagehide inside the debounce window keepalive-PUTs the pending doc exactly once (never the normal lane), (b) idle/already-flushed pagehide writes ZERO bytes, (c) idempotent second pagehide + elapsed debounce stay silent, (d) unmount removes the listener (SPA nav flushes once via the normal lane).
- NEW `src/components/hex-map/hooks/useMapLoader.save-failure-retry.test.js` — locks: (b) failed PUT re-queues on the ladder (2 s/4 s rungs proven by boundary-precise fake-timer walks) and `lastSavedRef` does not advance on failure (reverting a rejected edit writes nothing), (c) loader logs NOTHING on failed legs (service owns the line), ladder capped at 1 debounce + 6 rungs with Retry forcing one more, strip clears on success.
- `docs/test-setup-playbook.md` — §fog-board and §Outdoor travel-lane bullets corrected IN PLACE (they previously recorded the hex lane as "still has the old silent face / no pagekeepalive").

### Verification
1. **Live repro (pre-fix)** in `test-campaign`: open `POI Showcase` → quiet mount wrote zero bytes (disk md5 `d8069482…` frozen) → `Manage marching order` → `Move down` → reload at 350 ms → API + disk kept the OLD order, md5 unmoved, no strip, no console line. Bug confirmed exactly as filed.
2. **Live re-verify (post-fix)**, same steps: edit + reload at 350 ms → `marchingOrder[0] === "AberrantSorcerer"` landed **exactly once** (server + disk; md5 stepped once then froze over 8 s — no write storm). **SPA control leg**: edit + `Back to maps` at 350 ms → flushed once, and the restored doc came back **byte-exact** to baseline (`d8069482…`). **Failure-face legs**: `page.route`-aborted hex PUT → strip `Save failed — nothing was saved. Try again.` + Retry with `role="alert"` mounted under `.hex-map`, EXACTLY ONE app red line per failed rung (`Error saving map data:`; the old `Failed to save hex map data:` line never appeared), then `page.unroute` → the next ladder rung landed the doc by itself and the strip cleared (census: 3 failed rungs = 3 lines; success = zero new lines). Settled idle mounts: zero writes witnessed repeatedly.
3. **Tests**: the two new files (9 tests) green; `src/components/hex-map/hooks` 22 files / 183 tests green; full touched folders `src/components/hex-map` + `src/components/map` 190 files / 1717 tests green.
4. **Lint**: `npm run lint` zero errors/warnings; `node .opencode/plans/no-timers-guard.mjs` OK (all timer sites remain in the benign save-debounce category).
5. **Cleanup**: marching order restored to baseline via the UI (byte-exact disk exit), browser closed, Admin clears ran (`change-data {}` + `log []`, disk stores absent), `git status --porcelain public/` EMPTY.
