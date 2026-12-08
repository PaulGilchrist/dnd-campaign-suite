# Bug: Forced March can apply ZERO budget penalty — recomputed budget collides with the day's stored budget, the synced write dedupes, and the panel still says "reduced to 83%"

## Summary
`forcedMarch()` re-bakes the daily travel budget from the CURRENT weather/pace base (`floor(getDailyHexBudget(pace) × budgetMod(weather) × (5/6)^hours)`), not from the day's already-baked `travel-dailyBudget`. The day's budget is baked ONLY at travel-arm (and is intentionally never re-baked mid-day — "same-day trips share the day's budget pool"), while weather re-rolls per trip. When the FM re-computation lands on the SAME number the store already carries, the `useSyncedState` setter dedupes the write (zero POST), the enforced budget stays at the full unpenalized value, yet the panel stamps `Forced March 1 / 6 stacks` + `Daily budget: 83%` + copy `Daily budget reduced to 83%.`, and 14 party members are charged +1 exhaustionLevel for nothing.

## Steps to reproduce
1. On `http://localhost:5173` (GM), enter `test-campaign`, Maps → Open a hex board (fresh sandbox or any outdoor map; a storm-rolled arm makes the collision deterministic).
2. Press `Travel mode` — first arm bakes `travel-dailyBudget` from the weather rolled at arm time (witnessed: Storm → budget 3 = floor(4×0.75)).
3. Plan a route and `Advance One Hex` until the `Travel budget exhausted — camp or forced march?` banner appears; walk to arrival (mode → inactive; the budget key stays 3).
4. Press `Travel mode` again (a new trip the same day re-rolls the weather — witnessed: Rain, budgetMod 1.0 — but the key pre-exists, so the budget stays 3 by the same-day-pool design). Plan a far destination.
5. Advance until the exhausted banner again; press `Forced March`.
6. Observe: panel shows `Forced March 1 / 6 stacks`, `Daily budget: 83%`, and copy `Daily budget reduced to 83%.` — but the budget row reads `0.0 / 3` (NOT the expected floor(3×5/6)=2), `travel-dailyBudget` stays 3 (disk/store GET), and ZERO `POST /api/campaigns/:c/travel-dailyBudget` fires in the network log (FM wrote hours/accrued/message but the budget write deduped).
7. Advance again: the party walks the FULL 3.0 units (witnessed: 2.8125 accrued before the exhausted banner re-flagged) — the 83% penalty never bound.
8. CONTROL leg (same session, proves the lane works when no collision exists): press `Camp` (budget re-bakes honestly with a POST), advance to exhaustion under a budgetMod-1.0 weather (Fog, budget 4), press `Forced March` → `POST /travel-dailyBudget` fires, budget lands 4→3, penalty binds.

## Expected behavior
A forced march must actually reduce the day's walkable budget to `floor(dayBudget × 5/6)` (per BJ's `(5/6)^stacks` law) — here floor(3×5/6)=2 — or, if re-basing from current weather is intended, the write must not silently vanish: the panel's `83%` copy and the enforced `Budget N left x/y` row must agree. Charging exhaustion levels to the whole party while granting zero penalty is the worst of both.

## Actual behavior
Step 6/7 above: budget stays 3.0/3 (penalty = 0), zero budget POST (dedupe swallowed the collision `floor(4×1.0×5/6)=3 == stored 3`), panel advertises 83%, and `exhaustionLevel` +1 landed on all 14 non-self-restoring PCs. A grep/network census confirmed exactly ONE `travel-dailyBudget` POST for the whole day (the Camp rebake 3→4), none for the FM.

## Likely location
Confident (live witness + code read): `src/hooks/management/useTravelManagement.js:714` — `setDailyBudget(effectiveBudgetForPace(travelPace, weather, nextHours))` recomputes from `getDailyHexBudget(pace) × weather.budgetMod` instead of penalizing the day's existing `travel-dailyBudget` (which was baked at a DIFFERENT weather's arm, `:499-500` arm-key-pre-exists guard keeps it all day). The collision + `useSyncedState` same-value dedupe (`src/hooks/runtime/useRuntimeState.js`) is what erases the write. Helper math itself is correct (`applyExhaustionSpeedPenaltyToBudget` floors, `src/services/campaign/travelService.js:51-54`) — the inputs are the defect.

## Suggested fix
Penalize the DAY's budget, not a fresh weather re-bake: `setDailyBudget(applyExhaustionSpeedPenaltyToBudget(dayBase, nextHours))` where `dayBase` is the stored budget BEFORE the previous FM write — or simpler and idempotent-per-stack: keep a stable `travel-dayBudgetBase` (written by arm/Camp/weather-rebake lanes only) and derive `dailyBudget = floor(dayBudgetBase × (5/6)^hours)` in every FM/Camp/changePace consumer. Check-first: read the FM leg in `useTravelManagement.js` (`forcedMarch` :703-717) and the arm guard :499; add a unit law that FM under (arm-weather=Storm, now-weather=Rain) lands 2, not a deduped 3.

## Severity
Broken feature (conditional) — the advertised forced-march cost/benefit is inverted in the collision case: full-day walk + exhaustion tax + a lying panel. Data integrity is unharmed (buckets/hours land honestly), so this is rules-honesty breakage, not corruption.

## Resolution
FIXED 2026-12-08 (bug-fix subagent, dev pair :5173/:80, lock test-campaign).

**What was actually wrong** — the diagnosis in “Likely location” confirmed verbatim: `forcedMarch()` in `src/hooks/management/useTravelManagement.js` re-baked the day's budget from the CURRENT weather (`effectiveBudgetForPace(pace, weather, nextHours)` = `floor(floor(paceBase×budgetMod)×(5/6)^hours)`), violating the same-day-pool law the arm guard (`:499`) enforces (budget bakes only at arm/Camp/pace-change and is never re-derived mid-day). When the recomputation equals the stored byte, `setRuntimeValue`'s `valuesEqual` dedupe (src/hooks/runtime/useRuntimeState.js:174) swallows the POST — zero penalty, exhausted party, lying panel. Reproduced live exactly as filed: storm-baked day (stored 3) + Cloudy trip (budgetMod 1.0) → FM press POSTed `travel-forcedMarchHours/dayExhausted/accruedCost/lastMessage` but ZERO `travel-dailyBudget` POST; panel read `1 / 6 stacks`, `Daily budget: 83%`, `Budget 3.0 left / 0.0 / 3`; 14 char buckets `exhaustionLevel +1` (Disciplined_Monk skipped).

**Fix (no new persisted keys — the bug file's primary suggestion)** — `forcedMarch()` now penalizes THE DAY's stored budget one ×5/6 floor step per press: `setDailyBudget(applyExhaustionSpeedPenaltyToBudget(dayBudget, 1))`, resolving the lazy-getter `dailyBudget` first (buildPublishSnapshot idiom). A positive integer budget always strictly shrinks under the step, so a same-value dedupe is structurally impossible; stacks walk the day's own bake (floor-sequential, which equals `(5/6)^stacks` for the witnessed bases). The only value the step cannot reduce — a 0 day budget — is a clean refusal (new `FM_ZERO_BUDGET_MESSAGE`, returns false, zero exhaustion charged), mirroring the max-exhaustion refusal shape. Follow-through: `effectiveBudgetForPace` lost its now-dead `hours` param (arm/Camp/changePace all passed 0 and remain the only bake seams); comments in the hook and `TravelPanel.jsx` (the JU-ratified law block) restated to the penalize-the-day-budget law. FM remains the only mid-day budget writer. No 2024 sibling exists (travel is ruleset-shared; single hook).

**Files changed**
- `src/hooks/management/useTravelManagement.js` — forcedMarch rewrite + FM_ZERO_BUDGET_MESSAGE + effectiveBudgetForPace param/comment + arm comment.
- `src/components/hex-map/TravelPanel.jsx` — law comment only (no behavior/copy change).
- `src/hooks/management/useTravelManagement.forced-march-day-budget.test.js` — NEW regression suite (4 tests: witnessed collision leg 3→2 with the written value distinct from the stored 3; second-stack 2→1 where the old law collided again at 2; zero-budget refusal with zero exhaustion writes; lazy-getter resolution).
- `src/hooks/management/useTravelManagement.forced-march-budget.test.js` — second-march test title/comment updated to the day-budget derivation (`floor(3×5/6)=2`; pin value unchanged).
- `src/hooks/management/useTravelManagement.test.js`, `useTravelManagement.map-writeback.test.js` — identity `applyExhaustionSpeedPenaltyToBudget` mocks replaced with the faithful 5/6 formula (an identity mock now reads as “penalty reduces nothing” and would falsely hit the zero-budget refusal; sibling files already used the faithful copy).

**Verification**
- Live repro (pre-fix): as Above — zero budget POST, budget stayed 3, panel lied `83%`.
- Live re-verification (post-fix, fresh reload, same rig: Cloudy-persisted 10×20 plains sandbox): first arm baked 4 honestly; day budget set to 3; walked to the exhausted banner; `.travel-btn-march` press → `POST /travel-dailyBudget` FIRES, store GET `travel-dailyBudget: 2` (= floor(3×5/6)), panel `1 / 6 stacks` + `Daily budget: 83%` + `Budget 2.0 left / 1.5 / 2`; advancing then walks exactly 1.5 units before the banner re-flags (penalty BINDS; pre-fix the party walked the full 3). CONTROL: Camp re-bake POSTs honestly (2 budget POSTs in the session census: FM 3→2, Camp →4), hours→0, `A new day dawns.` copy, weather re-rolled.
- Tests: `npx vitest run src/hooks/management/` → 28 files / 224 pass; `src/components/hex-map/` + travel/weather service tests → 70 files / 658 pass; `npm run lint` → zero problems; `node .opencode/plans/no-timers-guard.mjs` → OK.
- Hygiene: throwaway sandbox map `fm-dedupe-sbx` created, ridden, DELETED (maps dir back to 7 files; faerun-overview md5 `62738d14…` byte-exact, never opened this session); closed-browser clears GET-verified change-data `{}` + log `[]` + store files absent; `git status --porcelain public/` empty; char-file buckets untouched (exhaustionLevel rode change-data only, swept by the clear).
