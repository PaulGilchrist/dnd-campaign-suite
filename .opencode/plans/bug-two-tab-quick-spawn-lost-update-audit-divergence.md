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
