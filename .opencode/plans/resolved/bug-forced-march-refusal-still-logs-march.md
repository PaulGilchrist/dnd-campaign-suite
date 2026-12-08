# Forced March refusal still writes a `forced_march` travel-log row

### Summary
`HexMap.jsx` `handleForcedMarch` ignores the boolean that `useTravelManagement.forcedMarch()` returns on refusal and unconditionally calls `logTravel('forced_march', …)`. A **refused** Forced March — the zero-budget case added by `b30e85322`, where no party member is charged exhaustion and the daily budget does not change — still appends a `forced_march` travel-log row byte-identical to a successful march, so the campaign log (and anything that reads it: Log view "Forced march at …", Chronicle, narration) records a march that the panel simultaneously reports as "Cannot forced march."

### Steps to reproduce
1. In **test-campaign**, open an outdoor hex board and arm Travel mode so the party is budget-exhausted (`travel-dayExhausted:true`) — the `TravelExhaustedBanner` mounts with an enabled `Forced March` button (`.travel-btn-march`).
2. Drive the day's stored budget down to 0. Easiest deterministic rig (GM/curl): `POST /api/campaigns/test-campaign/batch-change-data {"value":{"travel-dailyBudget":0,"travel-dayExhausted":true,"travel-accruedCost":0}}` (a 0-budget + exhausted day is reachable in real play by FM-stacking 3→2→1→0 then re-exhausting).
3. Click **Forced March** (`.travel-btn-march`) — it is ENABLED at 0 budget (`disabled:false`, no title), so the press lands.
4. Observe the panel and the campaign log.

### Expected behavior
A refused Forced March changes no game state (no `exhaustionLevel` charge, no `travel-dailyBudget` write) and should not be logged as a march — or, by the app's own convention for refusals, should be logged with a distinct action (cf. visitor travel-event accept logs `event_accept_refused`, and map/wildcard refusals stamp `write_rejected`). The Log/Chronicle must not claim the party forced-marched.

### Actual behavior
The press POSTs `travel-lastMessage` with the honest refusal `Cannot forced march — the day's travel budget is already spent to zero.` (good), charges **0** exhaustion and writes **no** budget change (good) — but ALSO POSTs `/api/campaigns/test-campaign/log {"type":"travel","action":"forced_march","hex":{"q":10,"r":5},…,"message":"Travel"}`. Live census after 3 successful FM presses + 1 refused press: the log holds **4 `forced_march` rows, all byte-identical** (`{action:"forced_march",message:"Travel",hex:{q:10,r:5},weather:null,terrain:null}`) — the refusal is indistinguishable from a real march. The panel says the march was refused while the log says it happened.

### Likely location
**Confident.** `src/components/hex-map/HexMap.jsx:729-733`:
```js
const handleForcedMarch = useCallback(() => {
    travelMgmt.forcedMarch();          // returns false on refusal (max-exhaustion OR zero-budget)
    const pos = travelMgmt.currentPosition || partyPosition;
    logTravel('forced_march', pos, null, weather);   // fires regardless of the return value
}, [travelMgmt, partyPosition, weather, logTravel]);
```
`forcedMarch()` (`src/hooks/management/useTravelManagement.js:727-753`) returns `false` on both refusal paths (max-exhaustion gate and the `b30e85322` zero-budget gate) but the caller never reads the return. The zero-budget refusal is newly reachable because its button is NOT disabled (unlike max-exhaustion, which disables `.travel-btn-march` via `FM_MAX_EXHAUSTION_TITLE`), so this latent caller pattern became observable with the `b30e85322` fix.

### Suggested fix
Gate the log on the return value: `const ok = travelMgmt.forcedMarch(); if (ok) logTravel('forced_march', pos, null, weather);` (or, to match the `event_accept_refused` convention, log a distinct `forced_march_refused` action on the false branch). Whichever is chosen, the refusal must not mint a row that reads as a successful march. Verify the max-exhaustion path stays consistent (its button is disabled today, but the same caller would log if it were ever reachable).

### Severity
**Data integrity risk (minor).** Forced March itself works and the panel/chip/refusal copy are honest; the defect is confined to the append-only travel log recording a march that never happened. Because the log feeds the Log view, Chronicle composition, and the narration whitelist, a refused march would also fabricate a "Forced march at …" narration/Chronicle beat. Minor because it requires a 0-budget (or max-exhaustion) refusal to observe, but it is a real honesty break in a narrative-authority surface.

## Resolution

**FIXED 2026-12-08 (fix run).** The "Likely location" guess verified accurate in every detail, and the repro reproduced live byte-for-byte as filed.

**Live repro (before the fix).** test-campaign, `poi-showcase` outdoor hex board, seeded rig `POST batch-change-data {travel-mode:'planning', travel-dailyBudget:0, travel-dayExhausted:true, travel-accruedCost:0}` → panel mounted the exhausted banner with the **enabled** Forced March button (`disabled:false`, no title) → press landed: panel message the honest refusal `Cannot forced march — the day's travel budget is already spent to zero.`, budget/accrued pinned at 0/0 (both good) — and the log went 0 → 1 rows with a `forced_march` row (`hex {q:6,r:2}`, `weather:"Cloudy"`) indistinguishable from a real march. The panel said refused while the log said it happened.

**What was actually wrong.** Exactly as filed: `HexMap.jsx handleForcedMarch` discarded `travelMgmt.forcedMarch()`'s boolean and called `logTravel('forced_march', …)` unconditionally. `forcedMarch()` (`useTravelManagement.js:727-752`) returns `false` on BOTH refusal paths (max-exhaustion gate AND the `b30e85322` zero-budget gate) after writing no game state — the refusal copy rides `travel-lastMessage` — while the caller never read the return.

**Fix chosen: the bug file's PRIMARY suggestion (gate the log), not the `forced_march_refused` alternative.** A distinct refused action would have been WORSE than silence here: `forced_march_refused` is absent from `TravelActionConfig.js`, so the Log view falls back to the `advance` config and renders it as **"Advanced to"** (claiming movement), and it is absent from `chronicleService`'s `TRAVEL_BOOKKEEPING_ACTIONS`, so the Chronicle would compose it as a **"Travelled"** beat (also a false claim) — doing that option properly would have required TravelActionConfig + chronicleService + test changes for a row the hook cannot even give a reason to (both refusal paths return the bare `false`). The gate is one statement, covers both refusal paths uniformly, and matches the sibling `handleAdvance` pattern (`if (result.moved) { logTravel(…) }` with a silent branch when nothing notable happened). The refusal remains honestly surfaced where users see it: the panel's synced `travel-lastMessage`.

**One correction to the Severity section's blast radius:** the narration lane is combat-only — `narrationService.narrateEventFromLogEntry` switches on `hp_change`/`spell`/`death_save`/`encounter` and NEVER reads travel rows (the server narrate route's `NARRATE_TYPES` has no travel type either) — so a refused march fabricated a Log-view row and a Chronicle beat ("Forced march at …" via `TRAVEL_ACTION_LABELS`), but no spoken narration. The fix closes the two surfaces that did read it.

**Files changed.**
- `src/components/hex-map/HexMap.jsx` — `handleForcedMarch` now gates on the return: `const marched = travelMgmt.forcedMarch(); if (!marched) return;` before the position read + `logTravel('forced_march', …)` (comment names the bug and the `handleAdvance` precedent).
- `src/components/hex-map/HexMap.additional.test.jsx` — the camp/forced-march dispatch `it.each` fixture updated: the `forcedMarch` rows now mock `vi.fn(() => true)` (the real hook's success contract — a bare `vi.fn()` returning `undefined` would now read as a refusal under the gate); camp rows unchanged (`forceCamp` returns nothing, `handleForceCamp` ignores it).
- `src/components/hex-map/HexMap.forced-march-refusal.test.jsx` — NEW (2 pins): refused press (`forcedMarch()` → `false`) writes ZERO log rows (no `forced_march`, no row of any action); successful press (`→ true`) logs exactly one `forced_march` row at the travel position. Exact success-row bytes stay owned by `HexMap.additional.test.jsx`.

**Dual-ruleset check:** travel management is ruleset-agnostic (`useTravelManagement` has no 5e/2024 split; `HexMap.jsx` is the single caller of `forcedMarch()`) — no sibling module needed the same fix.

**Verification evidence.**
- **Mutation check:** with the gate temporarily disabled, the new refusal test FAILS (1 failed | 1 passed) — the test locks the exact broken behavior; restored.
- **Live re-verification (after the fix, same rig):** refused press → panel refusal copy UNCHANGED, log 1 → 1 rows (`newRows: []` — the only `forced_march` row left is the pre-fix repro's), budget/accrued pinned 0/0. Adjacent-behavior sanity: re-seeded `travel-dailyBudget:3` → press → success copy `Forced march — 1 exhaustion added to all party members. Daily budget reduced from 3 to 2 hexes.`, exactly ONE new `forced_march` row (hex `{q:6,r:2}`), budget written 3→2, `travel-forcedMarchHours` 1 — the success lane is byte-intact. Zero console errors across both legs.
- **Tests:** `HexMap.forced-march-refusal.test.jsx` 2/2 green; touched-file run (`HexMap.additional.test.jsx` + new file) 19/19 green; full touched folder `src/components/hex-map/` **69 files / 646 tests green**; `npm run lint` exit 0 (zero warnings).
- **Hygiene/closeout:** browser closed BEFORE clears (exit-order law); headless Admin clears — `clear-change-data` + `clear-log` both 200, GET-verified `change-data {}` + `log []`, store files ABSENT; the board mount's travel write-back had stamped a phantom `travelState` trip into `poi-showcase.json` — surgically nulled via one GET→PUT round-trip (disk-verified `travelState: None`, `partyPosition {q:6,r:2}` intact; the doc's weather/fitVersion/zoom-pan are designed app persistence, left as written); dev pair killed by recorded PIDs (86092/86163/86164), :80/:5173/:5174 all dark, no respawn; `git status --porcelain` shows only the three source/test files above.
