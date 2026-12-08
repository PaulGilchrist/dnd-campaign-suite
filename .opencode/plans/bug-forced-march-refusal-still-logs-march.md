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
