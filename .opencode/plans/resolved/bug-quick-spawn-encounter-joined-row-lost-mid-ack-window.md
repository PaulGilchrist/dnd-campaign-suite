# bug-quick-spawn-encounter-joined-row-lost-mid-ack-window

## Summary
A quick-spawn (`+ Monster` → Spawn N×) whose tab is reloaded in the window between the board-ack and the follow-up `addEntry` permanently loses its `Encounter Joined` log row while the combatSummary rows and initiative roll rows stay committed. Re-entering the campaign never repairs the audit gap — the monsters live on the board forever with no encounter-history row.

## Steps to reproduce
1. Fresh dev pair; in `test-campaign`, open Initiative with an empty store (log GET `[]`, change-data `{}`).
2. Click `+ Monster` → search `Goblin` → toggle `Goblin CR 0.25 · humanoid` → set `Qty` to `2` → press `Spawn 2× Goblin` and IMMEDIATELY reload the tab (within ~100 ms of the click — mid-fanout).
3. Wait ~3 s, then `GET /api/campaigns/test-campaign/log` and `/change-data`.
4. CONTROL LEG: re-enter, go to Initiative, spawn 1× Kobold cleanly (no reload), diff the log again.
5. Re-enter the campaign and mount Initiative a second time (tests any repair/reconcile seam).

## Expected behavior
Either the full spawn commit (including the `Encounter Joined — Quick spawn: 2x Goblin` row) lands, or nothing does; at minimum a re-enter should not silently accept an audit-inconsistent board (per the post-ack logging law in `quickMonsterSpawn.js`, the log is supposed to be a durable mirror of committed joins).

## Actual behavior
Torn spawn: combatSummary carries `Goblin 1` (init 1) and `Goblin 2` (init 13) rows with real 7/7 stats, log holds `Goblin 1 rolled initiative…`, `Goblin 2 rolled initiative…` and `Party joined initiative (15 members)…` — but ZERO `Encounter Joined` rows for the 2× Goblin spawn. Control: the clean Kobold spawn lands exactly 3 rows including `Encounter Joined — Quick spawn: 1x Kobold`. Re-mounting Initiative adds zero rows — no reconciliation seam exists. No console error, no user-facing feedback about the dropped row (the unmounted client never even reaches the `.catch`).

## Likely location
Confident: `src/services/encounters/quickMonsterSpawn.js` — `quickSpawnMonster()` awaits `addMonstersToInitiative(...)` (board + roll + party rows) and only THEN fires `await addEntry(...)` (`:97-102`). A reload after the board-ack resolves cancels the pending `addEntry` fetch; the join is already durable, so nothing can re-derive the row. Same structural exposure likely on the Encounter Builder `Join Encounter` lane (`addMonstersToInitiative` callers logging `joined` after ack).

## Suggested fix
Start by deciding the contract: if the post-ack law exists so failure toasts never diverge from the log, consider making the joined-row write survivable across unmount — e.g. fire `addEntry` with `fetch(..., { keepalive: true })` (the pagehide-keepalive idiom the save-prompt lapsed lane already uses), or move the joined-row write SERVER-side into the board-ack route (single atomic commit: cs write + encounter row in one request), or add a mount-time reconcile that detects monsters joined without a matching `joined` row. The keepalive option is the smallest change; the server-side atomic row is the honest fix.

## Severity
Data integrity risk (narrow) — mechanics are unaffected (board/SSE render the torn state cleanly, re-entry is idempotent), but the campaign log is the append-only authoritative history and a silent permanent hole in it can mislead recap/AI-memory lanes that read encounter rows.

## Resolution
FIXED 2026-12-04 (bug-fix run).

**What was actually wrong (diagnosis refined):** the black-box guess was correct that the joined POST dies in the post-ack window, but the window is WIDER than `quickMonsterSpawn.js:97` alone. `addMonstersToInitiative` acks the board, fires the initiative-roll + party rows SYNCHRONOUSLY (fire-and-forget), and then `await`s a second network round trip (`storage.set('activeCreatureName')`) before returning — the producer's `joined` `addEntry` only fired after THAT await. A reload during the follow-up write left the roll/party POSTs already flushed (they landed) while the joined POST was either never issued or cancelled pre-flush. Live repro even witnessed the harsher seam (reload <20 ms after the click): board committed with ZERO log rows.

**Fix (client lane only — no server change, no API restart):**
- `src/services/ui/logService.js` — `addEntry(campaignName, entry, options)` accepts `{ keepalive: true }` (pagehide-keepalive idiom, same as the savePrompt lapsed strip / map-loader flush); default calls keep the historical fetch init bytes untouched (no `keepalive` key).
- `src/services/encounters/encounterToInitiative.js` — `addMonstersToInitiative(..., joinLogEntry = null)` now fires the producer's `encounter/joined` row INSIDE its synchronous post-ack fan-out window (same task as the roll/party rows, before the `activeCreatureName` await), with keepalive; the roll (`logRoll`) and party (`logPartyFanOut`) rows ride `{ keepalive: true }` too, so the whole trio is unload-durable once issued. Post-ack law holds: a rejected board write throws before ANY row fires.
- `src/services/encounters/quickMonsterSpawn.js` — hands the EB-shaped joined entry to the join lane instead of logging after ack (removed the `addEntry` import; header comment records the torn-window law).
- `src/components/encounter/EncounterBuilder.jsx` — `handleJoinEncounter` passes the joined entry as the 4th arg (same structural exposure on the EB `Join Encounter` lane, closed the same way); the now-dead local `logEntry` helper + `addEntry` import removed.

**Residual (documented, unchanged contract):** a reload BEFORE the board-ack response is processed still lands board-without-rows — closing THAT seam requires the server-side atomic row (joined write moved into the board-ack route), which the bug file itself names as the larger "honest fix". The client fix makes the documented repro (and the whole ack-window class witnessed live) commit all-or-flush-all of the trio; no phantom rows are ever written (post-ack law intact).

**Verification:**
- Live repro re-run in `test-campaign` (fresh clears → `+ Monster` → Goblin qty 2 → click + reload at ~100 ms): log holds ALL 4 rows — 2 `roll|initiative` + `encounter|joined` `Encounter Joined — Quick spawn: 2x Goblin` + `automation|Party joined initiative (15 members)`; `combatSummary` carries `Goblin 1/2` with real 7 HP. Pre-fix witness of the same steps: same board, ZERO `Encounter Joined` rows (and zero rows at all on the <20 ms variant).
- CONTROL + adjacent sanity: clean `Spawn 1× Kobold` (no reload) → exact trio incl. `Encounter Joined — Quick spawn: 1x Kobold`, bare-name law intact; re-enter mounts 17 cards idempotently; console 0 errors.
- Tests: NEW `src/services/encounters/encounterToInitiative.joined-row-ack-window.test.js` (torn-window lock: joined row already issued with the trio while the follow-up write is stuck pending forever; keepalive on every fan-out POST; rejected write = zero rows; 3-arg callers unchanged) + NEW `src/services/ui/logService.addEntry-keepalive.test.js` (keepalive passthrough + default init bytes untouched). MIGRATED pins that enshrined the old shape: `encounterToInitiative.test.js` (roll-row exact-call + keepalive), `EncounterBuilder.join-failure.test.jsx` and `EncounterBuilder.additional-interactions.test.jsx` (joined entry now handed to the ack-gated lane; component never calls `addEntry`).
- Full vitest run green: 523 files / 3150 tests. `npm run lint` zero warnings; `no-timers-guard` OK (48 sites, unchanged).
- Closeout: both Admin clears (in-app modals), browser closed before the final headless sweep; change-data `{}` / log `[]`, disk files ABSENT.
