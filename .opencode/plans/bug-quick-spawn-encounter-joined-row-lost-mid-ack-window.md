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
