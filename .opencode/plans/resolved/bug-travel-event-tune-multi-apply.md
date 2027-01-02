# bug-travel-event-tune-multi-apply

### Summary
On the GM encounter-tuning lane (the event dialog's roster steppers, `bff9b3a6a`), a SINGLE stepper press applied the tune up to three times to the shared `travel-pendingEvent` key: one observed + press on Wolf qty 3 produced three sequential shared-key writes incrementing 3→4→5→6, so the GM's single quantity change was overwritten by fabricated increments. totalXP, the difficulty label, and the rebuilt prose all followed the fabricated roster (450 XP, "Six wolves and three goblins…") — a quantity the GM never set. This violates the owner's stated contract (2027-01-02): "If the GM changes the quantity of monsters, the difficulty and total XP should update to match the new quantities" — the recompute itself is verified working (see evidence below), but after a multi-apply the quantities everything matches are NOT the GM's change.

### Steps to reproduce
Observed live 2027-01-02 (cycle 24, HEAD `a2fccb709`, dev pair :5173, test-campaign):

1. Enter test-campaign, open the Maps view, open the outdoor **Audit Wilds** hex board (party at (10,12)).
2. Forge a combat event into the shared key (the fire-lane shape — `terrain` mandatory, roster rows carry `xp`):
   `POST /api/campaigns/test-campaign/batch-change-data` with `travel-pendingEvent = {type:'combat', title:'Wolves and Goblins', description:'Three wolves and two goblins emerge…', terrain:'plains', encounter:{monsters:[{index:'wolf',name:'Wolf',qty:3,xp:50,…},{index:'goblin',name:'Goblin',qty:2,xp:50,…}], totalXP:250, monsterCount:5, difficultyLabel:'Easy'}}` plus `travel-mode:'paused'`.
3. The `.event-dialog-overlay` mounts on the mounted hex board via SSE echo (mount law: the dialog mounts only while the hex-map view is mounted).
4. Ride the tuning probes on the GM tab (each = one press, one write each — verified): +Wolf → 4W/300 XP; +Goblin → 3G/350 XP; −Wolf → 3W/300; −Goblin ×2 → 1G/200 (− disabled at qty 1); +Goblin ×2 → 3G/300. Eight presses, eight writes (network requests 3910–3917, one each).
5. Open a SECOND localhost tab (tab B), enter test-campaign, and open the same Audit Wilds board (its dialog mounts from the stored key showing the tuned roster — correct).
6. Back on tab A, press + on the Wolf row ONCE (trusted Playwright click).

### Expected behavior
One press = one tune write: the shared key carries Wolf qty 4, totalXP 350→… (4×50+3×50=350 for 4W+3G), prose "Four wolves and three goblins…", and the difficulty label recomputed — everything matches the GM's single change.

### Actual behavior
Tab A's network shows THREE sequential `POST /api/campaigns/test-campaign/travel-pendingEvent` writes from that one press, each a complete internally-consistent tuned event with the qty advancing (requests 3917/3918/3920; 3919 was a different endpoint — likely the travelState write-back doc PUT):
- 3917: Wolf qty 4, totalXP 350, description "Four wolves and three goblins…"
- 3918: Wolf qty 5, description "Five wolves and three goblins…"
- 3920: Wolf qty 6, totalXP 450, description "Six wolves and three goblins…"

Tab B's network census: ZERO writes (all three came from the tuning tab). Server ground truth: the key ended at Wolf qty 6 / 450 XP. Both tabs' faces eventually rendered 6xWolf / 450 XP / "Six wolves…" — internally consistent, but describing a roster the GM never authored. (Accept spawns exactly the stored roster, so the fabricated count would spawn.)

**Repro status: observed ONCE; NOT reproduced in three controlled retries** — (a) single tab, settled echo, one press → exactly 1 write; (b) second tab mounted + settled (10s+), one press → exactly 1 write; (c) faithful retry: second tab FRESHLY remounted (reload → re-enter → reopen board) and the press landed ~1s after its mount → exactly 1 write. Each retry's stack trace (fetch recorder below) shows the canonical single path: `EventDialog.jsx onClick → useTravelManagement adjustPendingEventMonster → useSyncedState → setRuntimeValue → fetch`. The multi-apply is therefore a TIMING-DEPENDENT race (the one observed instance had a freshly-mounted second consumer plus eight rapid prior presses), not a deterministic fan-out — but the data-integrity exposure is real.

### Likely location
The advancing qty (4→5→6) proves `tuneEncounterRoster` ran three times with advancing input — i.e. the tune lane was re-entered (the stepper's `onClick` fired three times, or an echo-adoption path re-invoked `setPendingEvent` with the tune closure). Candidates, in suspicion order:
1. `src/hooks/management/useTravelManagement.js:1505-1510` — `adjustPendingEventMonster` (`tuneEncounterRoster(pendingEvent, …)` → `setPendingEvent(tuned)`): the closure reads `pendingEvent` from hook state; any path that advances the state and re-fires the tune re-increments. There is no in-flight guard.
2. The travel-key write-back/echo lane on a mounted hex board (travel-key writes write `travelState` back into the map doc; the doc echoes to all clients — see the map-lane convergence-split playbook bullet). A freshly-mounted second consumer's echo storm may have re-entered the setter on the tuning tab.
3. `useSyncedState.js:87` / `useRuntimeState.js:179` (`setRuntimeValue`) — the write seam itself (stack-proven on the clean legs; less likely the re-entry source).

**Recorder recipe that pins a re-entry if it recurs** (install on the tuning tab before pressing; pure-assignment wrapper, native captured FIRST in one pass — playbook §57 law):
```js
const orig = window.fetch;
window.__writeLog = [];
window.fetch = function (...a) {
  const url = typeof a[0] === 'string' ? a[0] : (a[0] && a[0].url) || '';
  const init = a[1] || {};
  if (url.includes('travel-pendingEvent') && (init.method || 'GET').toUpperCase() === 'POST') {
    let qty = null;
    try { qty = JSON.parse(init.body)?.value?.encounter?.monsters?.[0]?.qty; } catch (e) {}
    window.__writeLog.push({ t: Date.now(), qty, stack: new Error().stack });
  }
  return orig.apply(this, a);
};
```
If a recurrence shows >1 entry per press, the stacks name the re-entry call site directly.

### Suggested fix
First reproduce with the recorder above (or instrument `adjustPendingEventMonster` with a dev counter). The fix direction depends on which path re-enters:
- If the stepper `onClick` genuinely fires multiple times (React re-dispatch under re-render): the guard belongs in the lane, not the button.
- If an echo/adoption path re-invokes the tune: that path must not route through the tune closure (echoes adopt bytes, never recompute).
- Structural hardening consistent with the no-fallback law: make the tune write **idempotent against stale-closure re-application** — e.g. carry the expected prior qty (or a revision counter) in the written event and refuse a tune whose base doesn't match the stored event (loud `console.error` + zero writes, the `tuneEncounterRoster` refusal idiom), instead of silently re-incrementing whatever state the closure happens to hold. A simple in-flight latch on `adjustPendingEventMonster` would mask the symptom but NOT fix a re-entry through another path — prefer the stale-base refusal.

### Severity
**Data-integrity risk.** The shared `travel-pendingEvent` key is the spawn authority: Accept mints exactly the stored roster onto the stage map and logs the stored prose. A multi-apply can put a roster the GM never set (and that no face shows as "wrong" — every derived field follows it consistently) into that authority, and the GM has no visible signal that the stored qty diverges from their presses. Low probability (not reproduced in 3 retries) but high blast radius and zero user-visible detectability.

### Evidence appendix (verified-working legs, same session — the recompute contract itself is NOT broken)
- Every single write carried the recomputed `totalXP` + `difficultyLabel` + prose-follows-roster (bodies 3910–3917 each internally consistent).
- Difficulty ladder (Archmage ×3 + Goblin ×1, party of 13, Medium threshold 60,900): + press flips **Easy(3) → Medium(4) → Medium(5) → Hard(6) → Hard(7) → Deadly(8)**, `data-difficulty` attribute tracks each step, totalXP 24,050→32,050→40,050→48,050→56,050→64,050, final description "Eight archmages and a goblin emerge…" — byte-exact against the pure-module predictions (`travelEventTuning.js` + `encounterGenerator.js` + `travelEventProse.js`).
- Qty-1 lower bound: − disabled at 1, dead press zero delta; shared-key reflection exact at every step (GET census == DOM face == write body).
- One latent field defect found alongside (filed separately as an Improvement-backlog entry, not this bug): `tuneEncounterRoster` computes `monsterCount` locally for the difficulty label but the returned `encounter` block omits it (`{...event.encounter, monsters, totalXP, difficultyLabel}`), so the stored `monsterCount` stays at the pre-tune value (observed: `monsterCount: 5` while the tuned roster sums to 7) — the module's own header comment ("qty clamp → totalXP → monsterCount → difficulty label → prose rebuild") promises the recompute. No current consumer reads `encounter.monsterCount` on this lane (latent trap only).

## Resolution

**Outcome: FIXED — stale-base refusal landed (the suggested-fix direction), live-verified on the refusal leg; the original race itself was NOT reproduced (see below) — the regression tests + the live refusal simulation carry the lock.**

### Repro attempts (this session, 2027-01-02, HEAD `eb807840a` — `src/`+`server/` identical to the observation commit `a2fccb709`; dev pair :5173/:80, test-campaign)
Four bounded attempts, fetch-recorder armed (pure-assignment, native captured FIRST), trusted clicks throughout — ALL produced exactly ONE write per press:
1. Single trusted press, no second tab → 1 write (qty 3→4, 300 XP).
2. Faithful 8-press ride (+W/+G/−W/−G/−G/+G/+G/+W = 8 writes, one each) + second tab SETTLED (~5 min) + 9th trusted press → 1 write (qty 4→5, 400 XP).
3. Second tab FRESHLY mounting (board mid-load) + press inside the mount/echo-storm window → 1 write.
4. Full-fidelity stack: 8-press ride THEN fresh second-tab remount (reload → re-enter → reopen board) + press ~2–4 s after its mount → 1 write.
Combined with the bug file's three controlled retries (all clean), the multi-apply did not reproduce in 7 controlled attempts. Per the dispatch law this is MISSING INFORMATION, not proof of health — root-cause analysis + hardening proceeded.

### Root-cause analysis (code, verified against HEAD)
The advancing qty (4→5→6) is only producible by `tuneEncounterRoster` running multiple times with advancing input — i.e. multiple invocations of `adjustPendingEventMonster` (`useTravelManagement.js:1505`) across re-renders, each writing whatever its render-time closure held. The lane had ZERO guard: the closure base was never checked against the live shared truth, so ANY re-entry path (echo-adoption re-invocation, cross-tab interleave, a dispatch-level multi-fire under echo-storm load) re-incremented or overwrote — silently, because every derived field follows the fabricated roster consistently. The same-tab CHAINED re-entry the observed instance shows (each invocation's base === the store at that moment) is mathematically indistinguishable from legitimate rapid presses at the state level — the owner's own 8-press ride is 8 legitimate writes — so no base-check can catch it without a time/dispatch guard, which the no-timers law and the legitimate-press evidence rule out. The DETECTABLE class — a tune applied against a base that no longer matches the stored truth (the stale-closure re-application the suggested fix names) — is what the fix locks.

### The fix (stale-base refusal — the bug file's preferred direction)
- `src/services/campaign/travelEventTuning.js` — `tuneEncounterRoster` gains a 5th parameter `storedEvent` (the LIVE stored `travel-pendingEvent` the caller read at press time). New FIRST refusal (the module's existing loud idiom): if `storedEvent` does not deep-equal the press's closure base, `console.error('[travelEventTuning] tune refused — stale base: …')` + return null + ZERO writes. Deep equality (lodash `isEqual`, not reference): an SSE echo adopts identical bytes under a new object identity and that base is still the truth — a reference compare would false-refuse a legitimate press in the echo-adopt window. A missing/null stored read refuses too (the guard is unconditional — no-fallback law; a consumed event must never be resurrected by a late press). The tune write is now idempotent against stale-closure re-application: the store keeps the truth, the re-apply changes nothing.
- `src/hooks/management/useTravelManagement.js` — `adjustPendingEventMonster` re-reads the base from the LIVE store at press time (`getRuntimeValue('campaign', 'travel-pendingEvent')`) and passes it to the canonical recompute; the render-time closure alone is never trusted. The optimistic write lane keeps closure === store at every settled press, so the legitimate rapid-press ride is never false-refused.
- NO event-shape churn: no `tunedFrom`/revision field was added to the shared event (the press-time base check against the live truth subsumes the suggested "carry the prior qty" mechanism with less surface; the `monsterCount` omission is the separately-filed backlog item, untouched per scope).
- Dual-ruleset: none needed — the tuning module is ruleset-agnostic (no 5e/2024 branch) and `useTravelManagement.js` is its ONLY caller (grep-verified).

### Verification (captured output only)
- **Live, test-campaign (dev pair, GM tab, recorder armed):**
  - Normal lane re-run: forge (3W/2G/250 XP) → dialog mounts → ONE trusted + press → exactly ONE write `{qty: 4, totalXP: 300}`, DOM `4xWolf`, `300 XP`, prose "Four wolves and two goblins…", server GET `qty: 4 xp: 300`.
  - **Stale-base refusal simulation (deterministic re-entry):** store mutated in-page to divergent bytes (qty 9) WITHOUT notify (the hook's closure keeps the qty-4 event — the exact re-entry shape) → trusted press → recorder `[]` (ZERO writes), store untouched (qty 9), DOM untouched (`4xWolf`), and exactly one console error: `[travelEventTuning] tune refused — stale base: the event this press arrived through does not match the stored travel-pendingEvent (the shared key moved on; re-applying the tune would write a roster the GM never authored). Stored: {id: qa-tune-multi-apply-probe, …}`.
  - Recovery leg: re-forge (echo adopts fresh bytes) → press → exactly ONE write (qty 4, 300 XP) — the lane recovers and normal behavior is restored.
- **Regression tests (both co-located, both green):**
  - `src/services/campaign/travelEventTuning.test.js` — migrated to the 5-arg contract + new `stale-base refusal` block (5 pins: divergent base refused loud/null; consumed key (stored null) refused; MISSING stored read refused (unconditional guard); echo-adopted identical bytes under new identity PROCEED; rapid same-tab chain never false-refuses). Captured: `Test Files 1 passed (1) / Tests 20 passed (20)`.
  - `src/hooks/management/useTravelManagement.tune-stale-base.test.js` (NEW, lane-level lock) — store-aware runtime-store mock; pins: divergent-base press → `false` + ZERO `setRuntimeValue` calls + stored bytes intact + hook state untouched + 'stale base' error; consumed-key press → refused, zero writes; settled press → exactly one write (qty 4 / 300 XP) AND the second chained press → second write (qty 5 / 350 XP), zero errors. Captured: `Test Files 1 passed (1) / Tests 3 passed (3)`.
- **Touched-folder + adjacent runs:** `src/services/campaign/` + `src/hooks/management/` → `Test Files 72 passed (72) / Tests 652 passed (652)`; `src/components/hex-map/` (the dialog/hook consumers) → `Test Files 106 passed (106) / Tests 877 passed (877)`.
- **Lint:** `npm run lint` → zero warnings (clean, `--max-warnings 0`).
- **Full suite:** `npm run test:run` → captured: `Test Files 4261 passed (4261)` / `Tests 39419 passed (39419)` / `Duration 227.91s` / `EXIT:0` — fully green, no pre-existing failures.

### Honest limits
The original multi-apply was observed ONCE (cycle 24) and has now resisted 7 controlled reproductions. If it recurs, the recorder recipe in this file pins the re-entry call site directly (the stacks name it); the stale-base refusal now refuses the stale-closure classes loudly instead of fabricating, and a recurrence showing >1 write per press with FRESH bases would point at the dispatch level (browser/automation multi-fire), which no state-level guard can distinguish from legitimate rapid presses.

### Cleanup (playbook Admin-clears law + exit order)
Admin-panel pass 1 (`Clear Change Data` → `Yes, Clear Change Data`; `Clear Campaign Log` → `Yes, Clear Log`) → GET `{}`/`[]` → browser CLOSED → audit-wilds doc cold-restored byte-identical (travelState write-back from the ride; HEAD `travelState: null` restored, `git status` clean for the path) → headless pass 2 (both admin clears POSTed) → GET-verified `{}`/`[]` + `character-change-data.json`/`campaign-log.json` ABSENT + seeded `travel-pendingEvent`/`travel-mode` keys gone (`{"value":null}`). Final `git status`: only the four fix files above.