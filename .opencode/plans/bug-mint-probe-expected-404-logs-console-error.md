# bug-mint-probe-expected-404-logs-console-error

### Summary
Every FRESH arena mint (the party-marker "Start Encounter" door on a hex map) logs two console errors from its own EXPECTED, handled existence probe: the re-mint probe GETs the new arena's slug, 404s by design (the arena does not exist yet — that is the normal fresh-mint answer), and `loadMapData`'s catch block fires `console.error('Error loading map data:', …)` before the caller's `.catch(() => null)` swallows the throw. The mint itself succeeds end-to-end (arena created, board chain-navigates, audit row lands) — but the console falsely reports a map-load failure on the happy path.

### Steps to reproduce
1. Run the app on localhost (`npm run dev`), enter `test-campaign`.
2. Maps → open any outdoor hex map whose party-marker hex is LAND (e.g. a sandbox `QA Biome Sbx` created via `POST /api/campaigns/:c/maps {name, type:'outdoor', gridSize:20}` — an empty-terrain doc reads `plains` at the party hex).
3. Open the browser console, then right-click the party marker → "Start Encounter" → "Yes, Start".
4. Watch the console during the mint.

### Expected behavior
A fresh mint is the NORMAL path: the existence probe's 404 means "no arena here yet — proceed to create". No console error should fire for an expected, handled 404. (The browser's own 404 network-resource line is unavoidable and acceptable; the APP's `console.error` is the defect.)

### Actual behavior
Two console errors fire on every fresh mint (observed live 2027-01-02, HEAD `ab8c64505`):
- `[ERROR] Failed to load resource: the server responded with a status of 404 (Not Found) @ http://localhost:5173/api/campaigns/test-campaign/maps/qa-biome-sbx---encounter-at-810` (browser network log — unavoidable)
- `[ERROR] Error loading map data: Error: Map not found` — stack: `loadMapData (mapsService.js:332)` → `mintScene (useEncounterGeneration.js:77)` → `useMintEncounterConfirm.js:52` (Vite HMR line offsets; source lines are `mapsService.js:340`, `useEncounterGeneration.js:80`, `useMintEncounterConfirm.js:46`)

Network census confirms the sequence: `GET …/qa-biome-sbx---encounter-at-810 → 404` (the probe), then `PUT …→ 200` (create+save), then the board's `GET → 200`. The arena doc stamps correctly (`sceneKind:'biome'`, `parentTerrain:'plains'`), the board mounts, the audit row `manual_encounter_map_minted` lands exactly once. Everything works — the error signal is false.

### Likely location
Confident (stack-traced + source-read):
- `src/services/maps/mapsService.js:339-341` — `loadMapData`'s catch fires `console.error` for EVERY failure including a 404, then re-throws.
- `src/components/hex-map/hooks/useEncounterGeneration.js:80` — the re-mint probe: `mapsService.loadMapData(campaignName, encounterName).catch(() => null)` — the caller treats failure as "no existing arena" (by design), but the service already logged it loudly.
- Same probe idiom at `src/components/hex-map/HexMap.jsx:895` and `src/components/settlement-map/hooks/useSettlementWeave.js:106` (`.then(() => name).catch(() => null)`) — both have the same false-error exposure whenever the probed name is absent.

### Suggested fix
Make the existence probe quiet on the expected 404. Cleanest: add a dedicated probe to `mapsService.js` (e.g. `mapExists(campaignName, name)` → `true`/`false`, treating a 404 response as `false` with NO `console.error`; genuine failures — 5xx/network — still log) and switch the three probe callers (`useEncounterGeneration.js:80`, `HexMap.jsx:895`, `useSettlementWeave.js:106`) to it. Alternative (smaller diff): give `loadMapData` an options flag like `{ quiet404: true }` that returns `null` on a 404 without logging — but a purpose-named probe is the honest shape (the "does this map exist?" question is not "load this map" with error tolerance). Do NOT silence `loadMapData`'s console.error wholesale — it is the loud-failure discipline for genuine load failures elsewhere.

### Severity
Minor UX issue — no user-facing breakage, no data-integrity risk (the mint, the doc stamp, the audit row, and the bed are all correct). But it violates the project's error-honesty discipline in reverse: a false `Error loading map data` on the most common mint path trains maintainers (and future debugging sessions) to ignore an error message that is real everywhere else. Reproducible 100% on every fresh mint.
