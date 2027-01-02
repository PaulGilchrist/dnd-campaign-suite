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