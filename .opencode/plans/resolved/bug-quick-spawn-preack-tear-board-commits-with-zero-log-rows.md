# bug-quick-spawn-preack-tear-board-commits-with-zero-log-rows

## Summary
A quick-spawn (`+ Monster` → Spawn N×) whose tab reloads in the PRE-ACK window — after the board POST has already flushed to the server but before the client processes the response — commits the combatSummary rows while the entire join trio (`roll|initiative` × N, `automation|Party joined initiative`, `encounter|Encounter Joined`) is never issued at all. The append-only log permanently holes: monsters live on the board forever with zero join-audit rows. This is the residual class explicitly left open by the resolved `bug-quick-spawn-encounter-joined-row-lost-mid-ack-window` (2026-12-04): keepalive only protects rows that were already ISSUED, and in this window nothing has been issued yet — the trio fires client-side only AFTER the board ack resolves.

## Steps to reproduce
1. Fresh dev pair; in `test-campaign`, open Initiative with an empty store (log GET `[]`, change-data `{}`).
2. Click `+ Monster` → search `Goblin` → toggle `Goblin CR 0.25 · humanoid` → set `Qty` to `2` → press `Spawn 2× Goblin` and reload the tab IMMEDIATELY (within ~0–50 ms of the click — before the board POST's response is processed; the fix-run's harsher <20 ms variant witnessed exactly this face).
3. Wait ~3 s, then `GET /api/campaigns/test-campaign/log` and `/change-data`.
4. CONTROL LEG: re-enter, spawn 1× Kobold cleanly (no reload), diff the log again — the exact trio lands.
5. Re-enter and mount Initiative a second time (tests any repair/reconcile seam — none exists).

## Expected behavior
The join is all-or-nothing across a torn tab: either the server commits the board AND the full trio together, or neither lands. The campaign log must never end up an authoritative history of a board it has no join-record of (post-ack logging law: the log is a durable mirror of committed joins).

## Actual behavior
Pre-ack witness (fix run, <20 ms reload variant, recorded in the resolved file's Resolution): `combatSummary` carries the joining monsters with real stats; the log holds ZERO rows for the spawn. Cause: the board POST is already in flight/committed server-side when the reload aborts nothing (fetch already flushed) — but the client that would have issued the trio is gone, so the trio is never even built into a request. Keepalive cannot help: there is no pending POST to carry across unload.

## Likely location
- `src/services/encounters/encounterToInitiative.js` — `addMonstersToInitiative()`: the trio (`logRoll`, `logPartyFanOut`, `joinLogEntry`) is fired by the CLIENT strictly after `await storage.set('combatSummary', …)` resolves. Same structural exposure in `loadEncounterToInitiative()` (fresh-load lane).
- `server/routes/campaigns-changedata.js` — the wildcard `POST /:campaign/:key` handler is the board's only commit lane and knows nothing about the log.

## Suggested fix
Server-atomic joined write (the "honest fix" named by the resolved bug): the join trio rides the board's OWN request as a companion field — `POST /:campaign/combatSummary` with `{ value, logEntries: [ …stamped rows… ] }`. Server validates ALL companion rows up-front with the one canonical `/log` gate (`type ∈ ALLOWED_LOG_TYPES` + readable text + the `/log` lane gates), refusing the WHOLE request 400 with zero writes if any row is malformed; on success it stores + publishes the board and appends every row in the same synchronous tick. Client-side, `addMonstersToInitiative`/`loadEncounterToInitiative` build the trio BEFORE the board write (all inputs — roll results, party count, joined disclosure — are already known locally at build time) and hand it via a new `storage.set('combatSummary', board, campaign, { logEntries })` companion. Torn pre-ack then degenerates to the honest binary: the single POST either reaches the server (board + trio land together) or is aborted in flight (nothing lands). The `logEntries` companion must be honored ONLY on the `combatSummary` key and loudly 400-refused elsewhere (dotted-key-trap precedent) so it can never ghost-bucket another key.

## Severity
Data integrity risk (narrow) — same class as the resolved parent bug but the WIDER window: the entire trio, not just the joined row, can vanish while the board commits. Mechanics unaffected; recap/AI-memory lanes that read encounter history are the victims.

## Fix attempt
None yet — designed fix above (companion `logEntries` on the board POST).

## Resolution
FIXED 2026-12-04 (implemented directly by the orchestrator after the fixer's client-keepalive pass left this residual class open).

**What was actually wrong:** as diagnosed — the join trio was built and POSTed by the CLIENT strictly after the board ack resolves, while the board POST itself was already flushed and committed. A tear in that window produced a durable board with an audit trio that was never even issued; keepalive (the predecessor fix) cannot carry a POST that does not exist yet.

**Fix (server-atomic commit — the "honest fix" from the Suggested fix):**
- `server/routes/log.js` — new exported `validateLogEntryRequest(campaign, req, body)` composing the ONE canonical `/log` gate (shape + server-only/ai_* type + manual-author); `POST /log` now routes through it (no duplicated gate logic).
- `server/routes/campaigns-changedata.js` — the wildcard POST honors a companion field `logEntries` ONLY on `combatSummary`: all rows validated up-front through the canonical gate (one malformed row 400s the WHOLE request before any write/publish; on other keys the field is refused loudly, dotted-key-trap doctrine, so it can never ghost-bucket or be silently dropped; cap 50 rows), and on success every row is appended through the canonical `addEntry` in the SAME synchronous tick as the board store + publish, before the ack response. Response gains `logEntriesWritten: n` only when rows rode.
- `src/services/ui/storage.js` — `set('combatSummary', value, campaign, { logEntries })` rides the rows in the ONE queued board POST body; only non-empty arrays ship (every other writer's bytes untouched; `baseVersion` co-exists).
- `src/services/encounters/encounterToInitiative.js` — `logRoll`/`logPartyFanOut` became row BUILDERS (`buildRollEntry`/`buildPartyFanOutEntry`); `addMonstersToInitiative` builds the trio (rolls + party + producer's `joinLogEntry`), stamps every row through the `stampAuditText` funnel (direct-writer schema-gate law), and hands it to the board write; the post-ack per-row fan-out is GONE. `loadEncounterToInitiative` (fresh-load lane) rides the same companion (roll rows only, matching its historical byte contract — it never wrote a party/joined row).
- `src/services/ui/logService.js` — `addEntry`'s `{ keepalive }` options param reverted (zero production callers remain; dead-code policy). Tests: `logService.addEntry-keepalive.test.js` deleted.
- Comment carriers updated in place: `quickMonsterSpawn.js` header, `EncounterBuilder.jsx` join comment.

**Torn pre-ack now degenerates to the honest binary:** the single POST either reaches the server (board + trio commit together) or is aborted in flight (nothing lands).

**Verification:**
- NEW server regression `server/routes/campaigns-changedata.combatsummary-log-companion.test.js` (7 tests): atomic append order publish→rows, malformed row 400s whole request with live board byte-intact + zero publishes/rows, non-array + over-cap refusals, non-combatSummary loud refusal (no ghost bucket), absent-companion historical response bytes, stale-base 409 lands neither board nor rows.
- REWRITTEN `encounterToInitiative.joined-row-ack-window.test.js` (supersedes the keepalive-shape pins): trio rides the ONE POST (joined last), zero per-row POSTs, refused write throws, 3-arg callers, load-lane rolls-only companion, quick-spawn end-to-end companion census.
- PIN MIGRATIONS (shape change, laws unchanged): `storage.test.js` (+3 companion-body-byte tests), `encounterToInitiative.test.js`, `.empty-summary`, `.join-log-honesty` (honesty census now reads companion rows), `.join-write-failure`, `.party-fanout`, `.pending-oa-drop`, `.per-creature-seam`, `.series-renumber`, `.speed-thread`, `quickMonsterSpawn.test.js`, two `EncounterBuilder.*.test.jsx` comment refreshes — plus `stampAuditText` added to all mock factories whose graph loads the join lane (App-import mock harness law).
- Tests: full vitest suite green 3752 files / 37959 tests. `npm run lint` zero warnings. `no-timers-guard` OK (48 sites unchanged).
- LIVE re-verification in `test-campaign` (server restarted to carry the fix): (1) EXACT repro rig (route holds the board-ack 1.8 s, reload 300 ms after Spawn) — PRE-fix witness: board Goblin 1/2 with ZERO rows; POST-fix witness: board + ALL 4 rows (2 roll + party + `Encounter Joined — Quick spawn: 2x Goblin`) despite the client never processing the ack. (2) In-flight-abort leg (route.abort on the board POST): zero board rows, zero log rows, honest failure toast — the all-or-nothing binary both ways. (3) CONTROL clean spawn 1× Skeleton: exact trio, real 13 HP, existing board untouched. (4) Re-mount idempotence: 18 cards, zero extra rows; no `logEntries` ghost key in the store, none leaked into the board doc; live non-combatSummary companion POST 400s with the refusal copy and zero side effects.
- Closeout: Admin clears (API lane, no tabs mounted), GET `{}` / `[]`, both disk files ABSENT.
