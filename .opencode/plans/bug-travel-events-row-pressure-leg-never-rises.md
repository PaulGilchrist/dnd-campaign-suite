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