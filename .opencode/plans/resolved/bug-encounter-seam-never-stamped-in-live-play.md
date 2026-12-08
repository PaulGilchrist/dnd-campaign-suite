# bug — encounter started/completed seams never stamped in live play (chronicle + narration legs inert)

## Summary
The app defines an encounter narrative seam (`type:'encounter'` rows with `action:'started'|'completed'`) that THREE shipped consumers wait on — the Log renderer (`LogEncounterEntry.jsx` label/trophy chrome), the Chronicle story composer (`chronicleService.js` whitelist: "ONLY action 'started' / 'completed' — the narrative seams"), and the combat narrator (`narrationService.js` `encounterDescriptor` + the server narrate route `campaigns-ai-narrate.js:114`). But NO live flow in the app ever emits either action: the only `type:'encounter'` rows any producer stamps are `joined` (QMS/EB join) and `loot_awarded` (loot ceremony) — both deliberately excluded by the chronicle/narration filters. A real fight therefore composes NO encounter beat in the Chronicle and speaks NO seam line in narration, even though both views own the rendering for it.

## Steps to reproduce
Starting state: `test-campaign` (or any campaign), GM localhost origin, dev pair on :5173.

1. Open Initiative. `+ Monster` → search `Goblin` → `Spawn 1× Goblin`; repeat (two fodder monsters).
2. Arm `Goblin 1` → target select → `Goblin 2`.
3. Open Goblin 1's card (avatar) and roll Scimitar until Goblin 2 hits 0 HP (real attack rows; victim shows `Defeated`).
4. Dismiss the card modal, press footer `Clear` → `Yes, Clear Board`. Victory banner mounts honestly (`Victory! … 1 foe defeated · 1 drove off · 15 of 15 heroes standing`).
5. Census the campaign log: `GET /api/campaigns/test-campaign/log` — filter `type==='encounter'`.
6. Open the Chronicle view (`sidebar Chronicle`).

Observed (live 2026-12-08, run BV, HEAD `173a77198`): step 5 returns ONLY `joined` rows (`Encounter Joined — Quick spawn: 1x Goblin` ×2) — zero `started`, zero `completed`. Step 6 shows no encounter beats at all (combat is invisible in the story). With narration enabled (os or ai), nothing is spoken at the encounter-start or victory seam (the victory seam writes only the `lastCombatResult` change-data stamp + banner, zero log rows).

## Expected behavior
Per the app's own doctrine (chronicleService header, LogEncounterEntry vocabulary, narrationService seam list, campaigns-ai-narrate whitelist): joining/starting an encounter should stamp `encounter|started` and the victory/clear ceremony should stamp `encounter|completed` (with honest counts / `xpPerChar` where awarded), so the Chronicle closes each combat as a narrative beat and the narrator speaks the seam.

## Actual behavior
The encounter story seam never opens or closes in live play. The renderer legs are reachable only by externally forged rows (that is exactly how run AS verified the chronicle encounter-beat classes — forged `POST /log` battery). `LogEncounterEntry.jsx:16` self-documents the dead leg: `'completed' legacy/test vocabulary — no live src producer found`, and the grep confirms `action:'started'` exists only in `log-test-utils.jsx` fixtures. The no-legacy policy (AGENTS.md) says one canonical shape per concept with no unreachable branches — this is the inverse rot: shipped consumers whose producer lane was never wired.

## Likely location
- Producers absent: `src/services/encounters/quickMonsterSpawn.js` (:101 stamps `joined`), `src/components/encounter/EncounterBuilder.jsx` (:382 `joined`), `src/components/initiative/createCreatureHandlers.js` (:356-359 — the Clear ceremony stamps `lastCombatResult` change-data but posts NO log row besides the eviction audit).
- Consumers waiting: `src/components/log/LogEncounterEntry.jsx`, `src/services/ui/chronicleService.js` (`STORY_ENCOUNTER_ACTIONS`), `src/services/ui/narrationService.js` (`encounterDescriptor`), `server/routes/campaigns-ai-narrate.js` (:114).
Confident on the absence (grep + live census); the intended producer seam (join-time `started`? clear-time `completed` from the clear ceremony in `createCreatureHandlers.js`) is the design question.

## Suggested fix
First an owner ruling on the seam vocabulary, then: stamp `encounter|started` (with `encounterName`) from the join producers (QMS/EB/autoEncounter — the `auto_encounter_started` automation row is a precedent that the info exists), and stamp `encounter|completed` from the board-clear ceremony when `celebrated:true` (foes defeated/drove-off counts + `xpPerChar` if loot was awarded ride the same stamp already computed for `lastCombatResult`). Alternatively, if the owner rules the seam stays manual, DELETE the three dead consumer legs + the server whitelist leg (no-legacy sweep) so no module pretends a producer exists. If producers are added, add a pinned regression: real spawn→kill→clear lands `started` + `completed` rows, chronicle composes both beats, narration speaks both lines.

## Severity
Broken feature (feature-completeness), not a data-integrity risk: nothing corrupts, but the Chronicle's and narrator's advertised encounter seams are unreachable in real play — a shipped-leg inert lane per the explore charter ("an inert control IS a bug").

## Resolution
FIXED 2026-12-08 (owner ruling Option A — wire the producers; consumer legs stay and become reachable).

**What was actually wrong** — as diagnosed: zero live producers for `encounter|started`/`encounter|completed` while three consumers (Log chrome, Chronicle, narration + the server narrate whitelist) waited on them. Two design details the diagnosis left open, resolved during the fix:
- `started` fires ONLY when the first real foes join a **foe-free** board (the same foe classifier the Clear victory bank uses: `type:'npc'` minus bare `+NPC` placeholders). A reinforcements join keeps its `joined` row alone — one seam opening per encounter, so the two-Goblin-spawn repro yields exactly ONE started row.
- `completed` fires ONLY on a **celebrated** clear over a board that carried real foes (the same IMP-1 attack-evidence gate as the victory banner — a prep tidy still mints zero seam rows). Its `xpPerChar` rides the row only where rewards actually paid out during that board generation: the Clear-seam auto-reward lane hands its result through (no log read), and the manual loot panel's already-written `loot_awarded` rows are picked up by a single log scan floored at max(previous clear's stamp, this encounter's `started` timestamp) — a weeks-old award can never ride tonight's close.

**Changes**
- `src/services/encounters/encounterToInitiative.js` — `joinMonstersAttempt` stamps the `started` row (joined-disclosure shape: `encounterName` + `N× Name` `monsters`) directly before the `joined` row on the SAME atomic board-write companion (torn-window law intact; the 409-loser retry re-evaluates the gate onto the foed board, so a spawn race cannot double-open); `loadEncounterToInitiative` gained an optional `encounterLogEntry` companion arg (roll rows keep the historical shape when it is omitted).
- `src/services/encounters/autoEncounterService.js` — the auto-encounter accept (whole-board initiative re-roll = always a new encounter) rides a `started` row named by the event title (fallback `Auto-encounter`) through that companion.
- `src/components/initiative/createCreatureHandlers.js` — `confirmClear` now builds ONE honest bank (`rounds/foes/defeated/survivors/partySize/wipe`) feeding both the `lastCombatResult` stamp and the new `logEncounterCompleted` seam row (via `closeEncounterSeam`, chained after `autoAwardCombatRewards`); `encounterName` follows the loot-ledger name law (`resolveLootEncounterName`: board's saved-encounter stamp else `Combat`).
- `src/components/log/LogEncounterEntry.jsx` — producer census header updated: `started`/`completed` are no longer "legacy/test vocabulary".
- Fixture updates shipped with the behavior: `quickMonsterSpawn.test.js`, `encounterToInitiative.join-race.test.js` (3 encounter rows: 2 joined + exactly 1 started under the race), `autoEncounterService.test.js` (4th-arg seam entry).
- Dual-ruleset: the join/clear lanes are ruleset-agnostic single paths — no 2024 sibling needed the change (grep: one QMS, one EB, one clear ceremony).

**Verification**
- New regression tests: `src/services/encounters/encounterToInitiative.encounter-seam.test.js` (5 seam-opener laws) + `src/components/initiative/createCreatureHandlers.encounter-completed.test.js` (8 closer laws incl. xpPerChar ride, floor honesty, celebrated:false silence) — 14/14 green.
- Touched-area suites: `src/services/encounters` + `src/components/initiative` + `src/components/log` + `src/components/chronicle` + `src/services/ui` = 311 files / 3115 tests green. `npm run lint` 0 errors/0 warnings; `no-timers-guard` OK.
- LIVE re-verify (test-campaign, dev pair, real spawn→kill→clear): log census shows ONE `encounter|started` ("Quick spawn: 1x Goblin") + TWO `joined` after the two spawns; a real crit kill (popup `✓ HIT (24 vs AC 15)`), then Clear → banner `Victory! … 1 foe defeated · 1 drove off` + ONE `encounter|completed {foes:2, defeated:1, survivors:15, partySize:15, wipe:false, rounds:1, xpPerChar:0}`. **Chronicle view composes all beats** (`Encounter Started — Quick spawn — 1x Goblin` / `Encounter Completed — Combat`), **Log view renders the seam chrome** (`Encounter Started`/`Encounter Completed` labels + roster), and with OS narration enabled the narrator SPOKE both seams — captured verbatim `The encounter begins.` on a fresh join and `The encounter is over.` after a second celebrated clear (`0 foes defeated · 1 drove off`, honest). Adjacent behavior intact: `joined` rows still stamp, the eviction audit row still fires, `lastCombatResult` still banks. (The auto-encounter `started` leg and the manual-award xpPerChar ride are unit-pinned, not re-ridden live this session — the travel-event rig was out of budget.)
- Cleanup: admin cache + log cleared closed-browser, GET-verified `{}`/`[]`, store files ABSENT; `git status --porcelain public/ data/` empty; dev pair killed, ports dark.
