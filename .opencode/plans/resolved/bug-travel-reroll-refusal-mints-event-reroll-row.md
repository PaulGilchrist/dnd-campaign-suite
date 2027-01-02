# Bug: Refused travel-event Re-roll still mints an `event_reroll` log row — the log claims a re-roll that visibly did nothing

### Summary
Pressing the event dialog's Re-roll when the re-roll refuses (nothing fires — no new event, charge kept) still logs an `event_reroll` row byte-identical to a FIRED re-roll's, so the Log/Chronicle read "the party re-rolled" for presses that changed no game state. Same family as the owner-ratified forced-march refusal law. A contributing internal contradiction: the reroll seam's own comment says the re-roll involves NO frequency roll, but the call omits `bypassFrequency`, so the per-hex event chance (~30% here) refuses most presses.

### Steps to reproduce
1. In test-campaign, open the hex map "Audit Wilds", arm Travel, and step onto a hex until an event fires (`.event-dialog-overlay` with Accept/Skip/Re-roll(3)).
2. Press `.event-btn-reroll` repeatedly (≥1 s apart). With the default ~30% per-hex chance most presses REFUSE: the dialog keeps the same event, `travel-eventsUsed` and `travel-rerollsRemaining` do not move (the charge is honestly kept on a refused fire).
3. After each press, `GET /api/campaigns/test-campaign/log` and count `action: 'event_reroll'` rows.

### Expected behavior
A refused press mints NO row (or an honest refusal row naming what refused), per the established laws:
- forced-march family (owner-ratified, bug-forced-march-refusal-still-logs-march): "A refused press must not mint a forced_march row: the Log view and Chronicle read that action as 'the party marched', so logging the refusal would have the log claim a march the panel simultaneously reports as refused."
- step lane: "Refusals log EXACTLY what stepToHex refused on (the reason field) — a blocked press never mints a row the log would read as a march or a spent day." (HexMap.jsx handleStep comment)

### Actual behavior
Every refused press mints an `event_reroll` row. Live rig (2027-01-01, test-campaign, Audit Wilds, hills, rain weather): 4 presses → 4 `event_reroll` rows, ALL FOUR BYTE-IDENTICAL (each carries the OLD event's `eventTitle: "Roadside Stonecutter"`; the one row from the press that actually fired a challenge — `hills-puzzle-barrow-door`, `travel-eventsUsed` grew, charge consumed — is indistinguishable from the three refusal rows). The Log view and Chronicle therefore claim three re-rolls that changed nothing: same event on screen, charge untouched.

Root causes (both code-verified):
1. `src/components/hex-map/HexMap.jsx:1153` — `logTravel('event_reroll', pos, ..., { evt })` runs UNCONDITIONALLY; only the challenge-opened narration row is gated (`if (fired?.challenge)`). The `fired` result (null on refusal) is otherwise ignored.
2. `src/hooks/management/useTravelManagement.js:1477` — `rerollEvent` calls `challengeLanes.fireTravelInterrupt({ terrain: tileTerrain })` WITHOUT `bypassFrequency: true`, while its own comment (:1475-1476) says "The re-roll IS the trigger — no frequency roll involved" and the sibling provoke lane passes `bypassFrequency: true` (`useTravelChallengeLanes.js:448`). The refusal the false rows record is therefore a FREQUENCY-roll failure (`shouldTriggerEvent`, randomEventService.js:67 — `Math.random() < effectiveEventChance`), i.e. the seam contradicts its documented contract. (Pool-exhaustion refusal is the other null path — "an empty/declined pool keeps the charge honest" — and has the same false-row consequence.)

### Likely location
Confident: `src/components/hex-map/HexMap.jsx:1148-1158` (handleRerollEvent — gate the log on `fired`), `src/hooks/management/useTravelManagement.js:1468-1486` (rerollEvent — the missing `bypassFrequency` vs the comment), `src/hooks/management/useTravelChallengeLanes.js:206/242` (the `fires` gate).

### Suggested fix
Two decisions, one file each:
1. **Log honesty (the bug):** gate the `event_reroll` row on `fired` being non-null — a refusal mints nothing (or an honest refusal row, matching the step lane's reason-field idiom). The fired row could also name the NEW event (it currently names only the replaced one — `evt`), which would make fired vs refused distinguishable even without the gate.
2. **The contract contradiction (root cause of the refusals):** either pass `bypassFrequency: true` in `rerollEvent` (matching the comment + the provoke precedent — a deliberate re-roll always fires when the pool is non-empty), or fix the comment if the frequency gate is intended. The owner/implementer should rule which semantics is intended; the false-row fix stands either way. A pinned-random control (wrap `Math.random`) makes both faces deterministic for the fix's regression pins.

### Severity
Data-integrity risk (log honesty) — the campaign log/Chronicle is the story record, and it currently claims re-roll actions that did not happen, indistinguishably from real ones; the same defect class was owner-ratified as a bug for forced march. The missing `bypassFrequency` is an internal-consistency defect (code contradicts its documented contract) that makes the refusal path common rather than edge.

## Resolution

**FIXED** — both root causes confirmed against the current snapshot; two complementary changes, live + unit verified.

### What was actually wrong
1. **Log honesty (the bug):** `src/components/hex-map/HexMap.jsx` `handleEventReroll` ran `logTravel('event_reroll', …)` UNCONDITIONALLY — only the challenge-opened narration row was gated (`if (fired?.challenge)`). A refused `rerollEvent()` (returns null on every refusal path, charge honestly kept) still minted an `event_reroll` row byte-identical to a fired one.
2. **Contract contradiction (root cause of the refusals):** `src/hooks/management/useTravelManagement.js` `rerollEvent` called `challengeLanes.fireTravelInterrupt({ terrain })` WITHOUT `bypassFrequency: true`, contradicting its own comment ("the re-roll IS the trigger — no frequency roll involved") and the sibling provoke lane (`useTravelChallengeLanes.js` `provokeEvent` passes `bypassFrequency: true`). The per-hex frequency roll therefore refused most presses — the source of the false rows. Orchestrator ruling (defect-class charter, 2027-01-02): pass `bypassFrequency: true` (internal-consistency defect settled by the provoke precedent; the reroll's real cost gate is its own limited charge — auto-dispatch work, not owner-gated).

### Files changed
- `src/components/hex-map/HexMap.jsx` — `handleEventReroll` now gates the row on `fired` (`if (!fired) return;`), mirroring `handleForcedMarch`'s `marched` gate and `handleProvoke`'s `fired` gate. A refused press mints NO row.
- `src/hooks/management/useTravelManagement.js` — `rerollEvent` now passes `bypassFrequency: true`; comment updated to name the bypass.
- `src/components/hex-map/HexMap.event-reroll-refusal.test.jsx` (NEW) — refuses→zero rows; fired→exactly one `event_reroll` row; fired-challenge→`event_reroll` + `challenge_opened`. Harness mirrors `HexMap.forced-march-refusal.test.jsx`.
- `src/components/hex-map/HexMap.additional.test.jsx` — the skip/reroll table lane now supplies a fired descriptor for the reroll case (the old bare `vi.fn()` returned undefined = refusal and pinned the buggy unconditional-row behavior).
- `src/hooks/management/useTravelManagement.test.js` — new pin: `rerollEvent` bypasses the frequency roll (fires + spends a charge even when `shouldTriggerEvent` refuses).

### Verification (captured output)
**Pre-fix live repro (test-campaign, Audit Wilds, water hex, Provoke-opened dialog "The Deserted"):** 3 refused Re-roll presses (dialog unchanged, `Re-roll (3)` charge kept) minted 3 `event_reroll` rows — captured: `total rows: 4 | event_reroll: 3`; the refusal rows differ only in `['timestamp', 'id']` (semantically byte-identical, each carrying the OLD event's `eventTitle: "The Deserted"`).

**Post-fix live re-verify (reloaded fixed code):** one Re-roll press FIRED — dialog event changed `"The Deserted"` → `"Flight of Adult Black Dragons"`, charge `Re-roll (3)` → `Re-roll (2)` (the frequency-roll refusal is gone), and the log gained exactly ONE `event_reroll` row — captured: `total: 5 | event_reroll: 4`.

**Unit / lint (captured):**
- `npx vitest run HexMap.event-reroll-refusal.test.jsx` → `Test Files 1 passed (1)` / `Tests 3 passed (3)`.
- `npx vitest run useTravelManagement.test.js HexMap.additional.test.jsx` → `Test Files 2 passed (2)` / `Tests 69 passed (69)`.
- Touched folders (`src/components/hex-map` + `src/hooks/management`) → `Test Files 139 passed (139)` / `Tests 1122 passed (1122)`.
- `npm run lint` → `EXIT:0` (zero warnings).

**Refusal-no-row is unit-pinned (honest scope note):** post-fix the only live refusal is a terrain with zero event rows — `pickTravelEvent` has a re-skin mode (`travelEventPool.js`) so the dedupe pool never exhausts, and every standard terrain carries 23–26 event rows (captured: `{'plains': 25, 'forest': 26, … 'water': 23}`), so a refusal is not reachable on standard terrain live. The gate face (refusal→silence) is therefore locked by `HexMap.event-reroll-refusal.test.jsx`, not by a live press.

**Cleanup (captured):** Admin `Clear Campaign Log` + `Clear Change Data` (in-app DeleteConfirmModal, exact confirms) → `change-data: {}`, `log: []`, `log.json`/`change-data.json` absent on disk. Browser closed before the final GET-verify (exit-order law).