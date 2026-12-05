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
