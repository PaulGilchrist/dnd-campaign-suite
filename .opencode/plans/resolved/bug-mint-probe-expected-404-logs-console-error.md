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

## Resolution

**FIXED 2027-01-02.** The black-box diagnosis was CONFIRMED verbatim against the live app and the source: the repro produced exactly the two documented console errors (stack `loadMapData (mapsService.js:332)` → `mintScene (useEncounterGeneration.js:77)` → `useMintEncounterConfirm.js:52`) while the mint itself succeeded end-to-end (arena doc + `manual_encounter_map_minted` audit row). The suggested fix was followed as-is — a purpose-named `mapExists` probe, NOT a `loadMapData` options flag; `loadMapData`'s loud discipline is untouched.

### What was wrong
Three existence-probe callers routed "does this map exist?" through `loadMapData(...).catch(() => null)` (or `.then(() => name).catch(() => null)`). A 404 — the NORMAL "no arena here yet" answer on a fresh mint — hit `loadMapData`'s catch block, which fired `console.error('Error loading map data:', …)` before the caller's `.catch` swallowed the throw. The error signal was false on the happy path.

### Files changed
- `src/services/maps/mapsService.js` — NEW `mapExists(campaignName, mapName)` export: GETs the same map-data URL (`cache:'reload'`, same freshness leg as `loadMapData`); 200 → `true`; **404 → `false` with NO `console.error`** (the body is never consumed — it is irrelevant to the probe); 5xx / other 4xx / network reject → loud `console.error('Error probing map existence…')` + `false` (existence unconfirmed; callers' "assume absent" handling unchanged). `loadMapData` unchanged.
- `src/components/hex-map/hooks/useEncounterGeneration.js` — the re-mint probe now awaits `mapsService.mapExists` (no `.catch` swallow needed; the probe never rejects).
- `src/components/hex-map/HexMap.jsx` — the POI linked-map mount probe maps through `mapExists` (`.then(exists => exists ? name : null)`); stale comment at the click-seam re-check updated (the re-check itself rides `loadMaps` — unchanged).
- `src/components/settlement-map/hooks/useSettlementWeave.js` — the building linked-map mount probe maps through `mapExists`; stale comment updated.
- NEW `src/services/maps/mapsService.mapExists.test.js` — regression pins: 200 → `true` + exact fetch bytes; **404 → `false` with ZERO `console.error` and body never parsed**; 5xx/403 → loud log + `false`; network reject → loud log + `false`; CONTRAST leg: `loadMapData` still logs + re-throws on a 404 (the quietness must not leak into the loader).
- Test-fixture updates (probe callers' mocks): `useEncounterGeneration.test.js`, `HexMap.poi-enter-stale-link.test.jsx`, `HexMap.additional.test.jsx`, `HexMap.play3d.test.jsx`, `useSettlementWeave.test.js`, `SettlementMap.render.test.jsx` — each mapsService factory mock gained `mapExists` and the probe arms now resolve `true`/`false` instead of doc/reject. (`SettlementMap.render.test.jsx` was caught by the folder run: its factory mock predated `mapExists` and the weave probe fired on the linked-building fixtures — vitest hard-failed `No "mapExists" export is defined on the mock`; fixed by adding the export + arming `true` in `renderMap`, mirroring the old `loadMapData(doc)` probe's truthy answer.)

Dual-ruleset: N/A — maps-service/UI lane, no 5e-vs-2024 split. Genuine document loads elsewhere (`useMapLoader.js:1086`, `Dungeons.jsx:639`, aura/LoS lanes, `MapsManager`) keep `loadMapData` + their existing loud handling — they LOAD, they do not PROBE.

### Verification
**Live (Playwright, test-campaign, dev pair, pre-fix repro THEN post-fix re-verify):**
- Pre-fix repro: fresh mint on sandbox `QA Biome Sbx` → console showed BOTH documented errors (browser 404 line + `[ERROR] Error loading map data: Error: Map not found` with the documented stack); mint succeeded (audit row landed).
- Post-fix: deleted the arena, reloaded (fresh code), re-ran the identical mint → **exactly ONE new console entry — the browser's own 404 network line (acceptable per the bug file); ZERO app `console.error`**. Mint completed: `manual_encounter_map_minted` audit row + arena doc recreated.
- Sibling probe callers ridden live on seeded sandboxes: `HexMap.jsx` probe with one live link (`Test Map` → 200, silent) + one dangling (`Ghost Map Vanished` → browser 404 line only); `useSettlementWeave.js` probe with a dangling-linked building on a sandbox settlement → browser 404 line only. Whole-session console census: 7 errors, ALL browser network 404 lines, zero app errors.
- Sandboxes (`QA Biome Sbx`, its arena, `QA Weave Sbx`) DELETEd; Admin-panel `Clear Change Data` + `Clear Campaign Log` fired; GET-verified `{}` / `[]` + both data files absent on disk; dev pair killed by PID.

**Tests/lint (CAPTURED output):**
- `npx vitest run src/services/maps/mapsService.mapExists.test.js` → `Test Files 1 passed (1)` / `Tests 6 passed (6)`
- Touched files (mapsService suite + empty-kebab + useEncounterGeneration + 3 HexMap probe files + useSettlementWeave) → `Test Files 7 passed (7)` / `Tests 140 passed (140)`
- Full touched folders (`src/services/maps src/components/hex-map src/components/settlement-map`) final run → `Test Files 177 passed (177)` / `Tests 1826 passed (1826)` / `EXIT:0` (first folder run had 3 failures — all `SettlementMap.render.test.jsx` mock-factory gaps from this change, fixed above; no unrelated pre-existing failures)
- `npm run lint` → `EXIT:0` (zero warnings, `--max-warnings 0`)
