# Bug: Travel Events row pressure leg never rises — base label hardcodes "1-in-N" while the total includes the climbed pressure

### Summary
After a quiet hex climbs the R6 pressure counter, the TravelPanel Events row's total chance includes the climbed pressure leg (30% → 45% after one quiet hex), but the base label stays hardcoded at "1-in-6 climbing" and the pressure leg is attributed to NO modifier — the shown legs sum to less than the shown total, and the climb is invisible on the display face the rework's own comments say must show it.

### Steps to reproduce
1. In test-campaign, open the hex map "Audit Wilds" (Maps → Open "Audit Wilds").
2. Arm Travel (toolbar "Travel mode — plan and execute overland travel" button) — the TravelPanel mounts (mode `planning`).
3. Note the Events row base readout at pressure 0: e.g. "30% chance per hex (1-in-6 climbing, +2 hills, +10 rain)" (weather rain on the doc).
4. Click a hex ADJACENT to the party marker to step (no event fires — a QUIET step; with the ~30% event chance, retry until one lands quiet; verify `travel-pressureCounter` flips 0 → 1 via `GET /api/campaigns/test-campaign/change-data`).
5. Read the Events row again (wait ≥2 s for the SSE echo).

### Expected behavior
The base leg climbs with the counter: with `travel-pressureCounter` = 1 the base readout is "2-in-6 climbing" ((quiet+1)/dieSize per `pressureBaseChance`, travelPressureService.js:38), or the pressure leg is attributed as its own modifier — per the component's own contract comments: "The row shows every leg including the pressure leg in real-dice form (owner: real dice only)" (TravelPanel.jsx R6 comment) and "(the roll reads the SAME breakdown, so display and roll cannot diverge)" (bug-event-chance-label-ignores-mods law).

### Actual behavior
The row reads "45% chance per hex (1-in-6 climbing, +2 hills, +10 rain)" with `travel-pressureCounter` = 1 — stable across repeated reads minutes later (echo-lag ruled out). The attributed legs sum to ~29% (16.7 + 2 + 10) while the total reads 45%; the ~16.7% pressure leg that lifted the total 30→45 is attributed to nothing. Root: `activeFrequencyChance` hardcodes the literal `1` in `` `${shown}% chance per hex (1-in-${die} climbing, ${mods.join(', ')})` `` (TravelPanel.jsx:210), `pressureDieCopy` hardcodes `1-in-${die} climbing (d${die})` (:167 — also feeds the frequency chip tooltips: "Normal: 1-in-6 climbing (d6)"), and `frequencyMods` builds the mods list from terrain/weather/route/modShift ONLY — the breakdown's `pressure` leg is never attributed. The shared `eventChanceBreakdown` (randomEventService.js) is CORRECT — `total` includes `pressureBaseChance(pressureQuietHexes, frequencyKey)` — so the ROLL is unaffected (rolls read `.total`); the defect is display attribution only.

### Likely location
Confident (code-read + live-proven):
- `src/components/hex-map/TravelPanel.jsx` — `activeFrequencyChance` (:190-212, the literal `1-in-${die}`), `pressureDieCopy` (:164-168), `frequencyMods` (:179-188, no pressure leg).
- Shared math is correct: `src/services/campaign/randomEventService.js` `eventChanceBreakdown` + `src/services/campaign/travelPressureService.js` `pressureBaseChance` ((quiet+1)/die).

### Suggested fix
Derive the numerator from the counter instead of the literal: pass `pressureCounter` into `pressureDieCopy` (or compute the base face in `activeFrequencyChance`) and render `${Math.floor(pressureCounter) + 1}-in-${die} climbing` — matching `pressureBaseChance`'s (quiet+1)/die. Decide the chip-tooltip face deliberately: the tooltips describe the frequency's die ("Normal: 1-in-6 climbing (d6)" as a STARTING-face description is honest static copy), while the live Events row is a live breakdown and must rise. Optionally attribute the pressure leg in `frequencyMods` too (the comment "shows every leg including the pressure leg" arguably asks for both). Unit pins: TravelPanel.test / the R6 display tests should get a pressure=1 case pinning "2-in-6".

### Severity
Minor UX issue (display honesty) — the roll math is correct and shared (no gameplay divergence); but the GM-facing readout contradicts itself (total ≠ sum of shown legs) and the R6 pressure climb — the feature's whole point — has no visible display face, so quiet-hex pressure is invisible until it fires something.

## Resolution

**FIX: FIXED** (2027-01-02). Diagnosis CONFIRMED against the live code — the bug file's "Likely location" was accurate.

### What was actually wrong
Display attribution only (the roll was always correct, as the file said):
- `activeFrequencyChance` hardcoded the literal `1` in the attributed form `` `${shown}% chance per hex (1-in-${die} climbing, …)` ``.
- `pressureDieCopy` hardcoded `1-in-${die} climbing (d${die})` (the fallback/base face).
- `frequencyMods` built the mods list from terrain/weather/route/modShift ONLY — the shared `eventChanceBreakdown`'s `pressure` leg was never attributed, so the shown legs summed to less than the shown total and the climbed pressure leg was attributed to NOTHING.

### Fix (one formula, no drift)
- `src/services/campaign/travelPressureService.js` — added `pressureFaceCount(quietHexes, frequencyKey)`: the INTEGER face numerator of the pressure leg ((quiet+1), capped at the die; junk counters floor to the opening face; null die → 0). Refactored `pressureBaseChance` to DERIVE from it (`Math.min(1, pressureFaceCount(...) / die)`) so the display face and the rolled leg are the SAME numerator and can never name different faces (display-and-roll-never-diverge).
- `src/components/hex-map/TravelPanel.jsx` — `pressureDieCopy(key, pressureCounter)` now renders the climbed face; `activeFrequencyChance` passes `pressureCounter` into the fallback face AND uses `pressureFaceCount(pressureCounter, frequencyKey)` for the attributed form's base leg.
- **Chip-tooltip decision (deliberate, per the file's guidance):** the frequency chips' tooltips call `pressureDieCopy(key)` with NO counter — they keep the OPENING-face copy ("Normal: 1-in-6 climbing (d6)"). The counter belongs to the ACTIVE frequency's die, so a tooltip for any die speaks only that die's first face; the live Events row is the live breakdown and rises. Pinned so a future "consistency" pass can't invent a face the roll never uses for that die.
- **Dual-ruleset:** no 2024 twin exists for this lane — `travelPressureService`/`randomEventService` are shared by both rulesets (glob `src/**/*2024*Travel*` → no files; the pressure math has no per-ruleset implementation). No sibling fix needed.

### Files changed
- `src/services/campaign/travelPressureService.js` (added `pressureFaceCount`; `pressureBaseChance` derives from it)
- `src/components/hex-map/TravelPanel.jsx` (import; `pressureDieCopy` takes the counter; attributed face uses `pressureFaceCount`)
- `src/services/campaign/travelPressureService.test.js` (added `pressureFaceCount` pins)
- `src/components/hex-map/TravelPanel.pressure-climb.test.jsx` (NEW regression test)

### Verification — live repro re-run (test-campaign, hex map "Audit Wilds")
Repro followed the file's steps: opened Audit Wilds, armed Travel, stepped quiet hexes to climb `travel-pressureCounter`, re-read the Events row (≥2 s SSE settle each time).

PRE-FIX (reproduced the defect): with `travel-pressureCounter` = 1 the row read
`25% chance per hex (1-in-6 climbing, +2 hills, -10 fog)` — attributed legs 16.7 + 2 − 10 ≈ 8.7% under a 25% total; the ~16.7% pressure leg attributed to nothing.

POST-FIX (same rig, same campaign):
- counter = 1 → `25% chance per hex (2-in-6 climbing, +2 hills, -10 fog)` (legs 33.3 + 2 − 10 ≈ 25% = total ✓)
- counter = 2 → `42% chance per hex (3-in-6 climbing, +2 hills, -10 fog)` (legs 50 + 2 − 10 = 42% = total ✓)
- chip tooltips unchanged (opening face): `["None: no rolls","Sparse: 1-in-8 climbing (d8)","Normal: 1-in-6 climbing (d6)","Frequent: 1-in-4 climbing (d4)"]`
- frequency chip dispatch still works: Sparse → `30% chance per hex (3-in-8 climbing, +2 hills, -10 fog)`; back to Normal → `42% … (3-in-6 climbing, …)`; counter preserved across the chip switches
- browser console: `Total messages: 4 (Errors: 0, Warnings: 0)`

### Verification — tests + lint (captured output)
```
$ npx vitest run src/components/hex-map/TravelPanel.pressure-climb.test.jsx src/services/campaign/travelPressureService.test.js
 Test Files  2 passed (2)
      Tests  14 passed (14)

$ npx vitest run src/components/hex-map/
      Tests  868 passed (868)

$ npx vitest run src/services/campaign/
EXIT:0
 Test Files  37 passed (37)
      Tests  378 passed (378)

$ npx vitest run src/hooks/management/useTravelManagement.test.js src/hooks/management/useTravelChallengeLanes.test.js
EXIT:0
 Test Files  2 passed (2)
      Tests  75 passed (75)

$ npm run lint
EXIT:0   (eslint . --ext js,jsx --report-unused-disable-directives --max-warnings 0 — zero warnings)
```

### Cleanup
Admin panel in-app `DeleteConfirmModal` clears (`Yes, Clear Change Data` + `Yes, Clear Log`) → GET-verified `{}` / `[]`, held after browser close. `audit-wilds.json` cold-restored byte-identical (`git show HEAD:… > …` after the dev pair was killed); `git status` shows only the four fix files above.