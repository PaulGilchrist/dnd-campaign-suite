# Bug: Two-tab simultaneous quick-spawn loses one spawn but logs BOTH audit trios (join writes are unguarded)

## Summary
Two GM tabs on the Initiative view click `Spawn 1× Goblin` in the same millisecond. Both tabs' strict board-reads see no Goblin, both mint bare `Goblin`, and both full-bucket `combatSummary` POSTs commit — each with its own `{logEntries}` audit trio attached. The last write wins the board (1 Goblin), but the server appends BOTH trios, so the campaign log permanently claims two Goblins joined while the board holds one, including an initiative-roll row for a creature that does not exist. The losing tab gets zero feedback (modal closes as a success, no toast, no 409, no console error).

## Steps to reproduce
1. In `test-campaign`, open two tabs (same browser context, localhost/GM origin) and navigate BOTH to the Initiative view (each shows the 15-card mount-merge board).
2. In each tab open `+ Monster` → search `Goblin` → toggle the `GoblinCR 0.25 · humanoid` row → CTA reads `Spawn 1× Goblin`. Both modals stay open, ready.
3. Click both spawn CTAs simultaneously — e.g. inside one `browser_run_code_unsafe`:
   `await Promise.all(pages.map(p => p.evaluate(() => document.querySelector('.qms-spawn-btn').click())))`
   (witnessed at identical `Date.now()` millisecond stamps).
4. Wait ~3 s. `GET /api/campaigns/test-campaign/change-data` → `combatSummary.creatures` contains only ONE `Goblin`. `GET /api/campaigns/test-campaign/log` → SIX new rows.
5. Control leg (same build): close one tab, single-tab spawn of `Kobold` → exactly THREE rows, board 16→17 cards, honest.
6. Guarded-lane contrast leg (same build, same two tabs still on Initiative): race `+ NPC` accepts in both tabs the same way (native `confirm` → accept). BOTH mutations land: board 17→19 with `NPC 1` + `NPC 2`, stored `combatSummary.boardVersion` ticks to 2 — the existing `baseVersion` guard + client single re-apply handles the identical interleave honestly.

## Expected behavior
Either both spawns land (board 17, with the series-numbering continuation law — the second mint taking a unique name), or the stale writer is refused with an honest 409 + re-read/re-apply or visible failure toast, exactly like the +NPC lane's `baseVersion` guard. The chronicle must never record two `Encounter Joined` trios for one surviving board row.

## Actual behavior
- Board: 16 creatures, one `Goblin` (the winner's row, init 4). The loser's Goblin (rolled init 13) never survives any commit.
- Log deltas after the race (verbatim): `roll/initiative "Goblin rolled initiative: d20 13 + 0 = 13"`, `automation "Party joined initiative (15 members)"`, `encounter "Encounter Joined — Quick spawn: 1x Goblin"`, then the same trio again for d20 4. 6 rows, 1 row of board truth.
- Both tabs converge via SSE echo to the same 16-card board; the losing tab's QMS modal closed as if the spawn succeeded. Zero toasts, zero console errors app-side.
- The suffix counter cannot continue across the interleave: both tabs' numbering helpers saw zero Goblins (this is the map's "numbering continuation under interleave" suspect — the real failure is the lost update, not the name collision; a surviving duplicate-name pair would have been equally broken).

## Likely location
Confident on the lanes, guessing on the preferred remedy shape:
- `src/services/encounters/encounterToInitiative.js` `addMonstersToInitiative` (~290–402): strict read → join onto a copy → `storage.set('combatSummary', board, campaign, { logEntries })` with NO `baseVersion` opt.
- `server/routes/campaigns-changedata.js`: `staleCombatSummaryBase` (:352) refuses only when `'baseVersion' in req.body` — the header comment (:339–350) explicitly scopes guarded writers to "+NPC lane" and names "EB join" as pass-through. The companion commit (:633, `validateCompanionLogEntries`) validates and appends per-request, so two racing requests each append their own trio even though the second board replaces the first.
- Secondary observation (guessing, needs a follow-up ride): the version stamp is minted only by `createCreatureHandlers.js:742-747` (`base.boardVersion = baseVersion + 1`); a join POST replaces the whole board WITHOUT a stamp — the witness board after two joins read `boardVersion: None`. If a +NPC-guarded board is ever clobbered by a join write, the stamp is erased and both sides then read version 0, quietly disarming the +NPC guard for subsequent races.

## Suggested fix
Extend the existing guard to the join producers rather than inventing a new mechanism:
1. Have `addMonstersToInitiative` (and `loadEncounterToInitiative`, which shares the same write) read the current `boardVersion` during its strict read, send `baseVersion` on the board POST, and stamp `boardVersion+1` on the board it writes (preserve/carry the stamp through full-board writes so it is never erased).
2. On 409, re-read the board, re-apply the monster-join once (the naming helpers already continue the series off fresh names) and retry — mirroring the +NPC client doctrine ("re-reads, re-applies its single mutation once, or surfaces an honest toast").
3. Alternatively/additionally consider a server-side merge for `creatures` on the join path (the scoped-PATCH record-merge-by-name lane at :657+ already exists), but full-merge would change whole-board-replace semantics the Clear seam depends on — the version-guard route is the smaller, precedent-backed change.
Investigation needed: confirm the +NPC single-retry client UX in `createCreatureHandlers.js` around :747 to reuse its toast/re-apply copy.

## Severity
Data integrity risk. The campaign chronicle (which feeds AI memory/recaps and GM adjudication) permanently records joins and initiative rolls for creatures that do not exist on the board, and a player-visible spawn silently vanishes with success-facing UI. Not feature-broken in the single-tab flow (control passes), but any two-GM-tab session can hit it in normal play.

## Resolution
FIXED 2026-12-05. The original diagnosis was confirmed and implemented along the suggested version-guard route; the fix also had to close a THIRD divergence the guard alone exposed.

What was actually wrong (verified against the current code):
1. `addMonstersToInitiative` (EB Join + QMS quick-spawn producers) read-modify-wrote the whole board with NO `baseVersion`, so two racing joins both committed WITH their own `{ logEntries }` trio — the last board won, both trios stayed appended, the loser saw success. Exactly as the bug file guessed.
2. `loadEncounterToInitiative` (saved-encounter load / auto-encounter) fire-and-forget POSTed a full-board REPLACE with no stamp — same lost-update family against a racing join.
3. Secondary observation CONFIRMED: full-board writes without a stamp ERASED `boardVersion` (witnessed `ABSENT` after two joins), quietly disarming the +NPC guard for later races.
4. NEW (found during live re-verification, not in the original file): with the 409 re-apply law in place, the WINNER tab's ack-resume chain could still be running when the loser's re-applied commit was echoed in — the producer lanes' blind ack-time publish (`setCombatSummaryCache` + `setCombatSummary(cloneDeep(summary))`) REWOUND the cache/React state to the winner's now-stale clone and that tab kept rendering its own board forever (witnessed live: 19 cards vs server truth 20, no further echo ever arriving).

Fix (mirrors the +NPC `baseVersion` precedent — no new mechanisms):
- `src/services/encounters/encounterToInitiative.js` — `addMonstersToInitiative` is now a guarded read-modify-write: derives `baseVersion` from its strict read, stamps `boardVersion+1` on the board it writes, POSTs with `{ baseVersion, logEntries }`; a stale base 409s (nothing committed server-side) and the loser re-reads + re-applies the join ONCE (the numbering helpers continue the series off fresh names — the raced pair lands `Goblin 1`/`Goblin 2`); a second conflict or transport failure THROWS into the callers' existing honest failure toasts (`handleQuickSpawnMonster`, `handleJoinEncounter`). `loadEncounterToInitiative` routes its replace through a new `commitReplacedBoard` guarded writer: strict version read (read failure aborts honestly), stamp successor, single re-apply that KEEPS the same rolled board + rows and only re-bases the stamp (a replace is base-independent — no re-roll).
- `server/routes/campaigns-changedata.js` — `carryCombatSummaryBoardVersion`: an incoming `combatSummary` board WITHOUT its own numeric stamp inherits the CURRENT stored stamp, so unguarded full-board writers (mount-merge, legacy 3-arg callers, seeds) can never erase the chain and disarm the guard. Writers carrying their own stamp own it; a never-stamped campaign stays unstamped. Guard header comment updated (EB join + load are now guarded writers).
- `src/services/encounters/combatData.js` — new `setCombatSummaryCacheIfCurrent(summary, campaign)`: publishes only when the board is at least as new as the cache (`boardVersion` monotonic across guarded writers); an older acked clone is refused (returns false) so the producer skips its paired state publish too. Unversioned boards never block — legacy lanes byte-unchanged.
- `src/components/initiative/createCreatureHandlers.js` — `spawnNpc` and `handleQuickSpawnMonster` ack publishes are version-gated via `setCombatSummaryCacheIfCurrent` (the winner-tab rewind, point 4). The two lane-level write classifiers stay module-local per the +NPC precedent (exporting from storage.js would churn 233 storage.js mock factories).
- Test mock factories across `src/services/encounters` + `src/components/initiative` gained `setCombatSummaryCacheIfCurrent: vi.fn(() => true)` (the §65 factory-churn pattern); `encounterToInitiative.join-write-failure.test.js` positive cache assertion migrated to the gated publish.

Files changed:
- `src/services/encounters/encounterToInitiative.js` (guarded join + guarded replace)
- `src/services/encounters/combatData.js` (publish-current gate)
- `src/services/encounters/encounterToInitiative.join-race.test.js` (NEW — 8 regression tests)
- `src/services/encounters/combatData.cache-publish-gate.test.js` (NEW — 5 gate tests)
- `src/services/encounters/encounterToInitiative.join-write-failure.test.js` (assertion migration)
- `src/components/initiative/createCreatureHandlers.js` (gated ack publishes)
- `server/routes/campaigns-changedata.js` (stamp carry + comment law)
- `server/routes/campaigns-changedata.combatsummary-guard.test.js` (+4 stamp-carry tests)
- ~44 sibling test files in the two folders (mock-factory export addition only)

Verification:
- Pre-fix live repro (two mounted Initiative tabs, `Promise.all` same-millisecond `.qms-spawn-btn` clicks): board 16 with ONE Goblin, `boardVersion: None`, SIX log rows — the exact described behavior.
- Post-fix re-run of the same repro: BOTH spawns land (Kobold 3 + Kobold 4, board 20→22), `boardVersion` ticks one per accepted commit (409 attempts commit nothing), log delta exactly SIX rows — every initiative-roll row matches a surviving board row — and BOTH tabs converge live to 22 cards without reload (the ack-publish gate).
- Guarded-lane contrast re-check: racing `+ NPC` accepts in both tabs still lands NPC 1 + NPC 2 (stamp 6→8), both tabs 24 cards.
- Clear seam: `Clear`/`Yes, Clear Board` retires monsters to the 15-PC board live in both tabs; single-tab fresh spawn after clear = honest 3-row trio, bare-name `Goblin` (counter-reset law), stamp carries through the clear write (8→9).
- Tests: new join-race file 8/8; `src/services/encounters` + `src/components/initiative` + storage = 257 files / 2343 tests green; `src/components/encounter` + App = 436 files / 1990 tests green; server changedata guard/companion/core/edge files = 73 green. `npm run lint` zero warnings; `no-timers-guard` OK.
- Cleanup: test-campaign change-data + log cleared via Admin lanes (`{}` / `[]`, disk files ABSENT).
