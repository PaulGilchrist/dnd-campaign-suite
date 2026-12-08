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
