# Map-side "Start Encounter" doors join monsters with FABRICATED stats (raw refs skip the bestiary hydration)

### Summary
All four map-side start doors (indoor encounter-token menu, hex placed-encounter marker menu, POI popover, settlement building dock) route through `startSavedEncounterFromMap`, which passes the saved encounter's RAW roster refs (`{index, name, qty}` — no stat fields) straight to `addMonstersToInitiative`. The join lane's expander reads stat fields off the rows it is given, so every joined monster lands with fabricated stats: AC 10 (loud `console.error` + default), HP 10/10 (silent `|| 10` fallback), `size: null`, `speed: null`, all-zero save bonuses, `monsterType: undefined` — instead of the real bestiary row. The Encounter Builder's own "Join Encounter" lane hydrates the same saved refs first (`resolveMonsterRefs`, bestiary-first), so the owner ruling quoted in the engine's own header ("ALL monsters from that encounter are then added to the initiative tracker JUST LIKE if the GM clicked Join Encounter from the encounter builder") is violated on the stats axis.

### Steps to reproduce
1. In test-campaign, open the Maps view and Open "Test Map" (indoor 20×20).
2. Open the Items panel (toolbar "Items") — the GM-only "Encounters" section lists the saved encounters (Test Encounter / Ogre Drill / MA 0035 Acid Breath Test).
3. Drag the "Test Encounter" chip (saved roster: `{index:'goblin', name:'Goblin', qty:2}`) onto a free cell — 2 monster tokens deploy with the `fromEncounter: 'test-encounter'` stamp.
4. Right-click a stamped token → context menu → "Start Encounter" → confirm modal "Start \"Test Encounter\"? Its monsters join the initiative board." → "Yes, Start".
5. Toast `"Test Encounter" joined initiative` lands; the board grows 2 rows. Census them via `GET /api/campaigns/test-campaign/combatSummary`:
   - `Goblin 1` / `Goblin 2`: `ac: 10`, `maxHp: 10`, `currentHp: 10`, `size: null`, `speed: null`, `saveBonuses` all 0, `monsterType: undefined`.
   - Console: two `[AC] Monster "Goblin N" has no armor_class defined. Defaulting to 10.` errors.
6. CONTROL leg (same campaign, same board, same saved encounter): Encounters view → "Load" → "Test Encounter" row → "Load" → "Join Encounter". The new rows `Goblin 3` / `Goblin 4` carry the REAL bestiary stats: `ac: 15`, `maxHp: 7`, `currentHp: 7`, `size: 'Small'`, `speed: 30`.

### Expected behavior
A monster joined from a saved encounter carries its real bestiary stats — identical to what the EB's own Join Encounter produces for the same saved row (AC 15, 7/7 HP, Small, 30 ft walk for the Goblin; real resistances/immunities/saves where the bestiary has them). The engine file's own header states the owner ruling: the join must be "just like if the GM clicked Join Encounter from the encounter builder".

### Actual behavior
The map-side doors join fabricated stats (map-door leg vs EB leg, same saved encounter, one board census):

| field | map-door join (Goblin 1/2) | EB Join Encounter (Goblin 3/4) | bestiary (`/data/monsters.json` goblin) |
|---|---|---|---|
| ac | **10** (fabricated, +console.error) | 15 | `armor_class: 15` |
| maxHp/currentHp | **10/10** (fabricated, silent) | 7/7 | `hit_points: 7` |
| size | **null** | 'Small' | `"Small"` |
| speed | **null** | 30 | walk 30 |
| saveBonuses | all 0 | (real) | — |
| monsterType | undefined | (real) | type present |

The log rows are honest ("Encounter Started/Joined — Test Encounter: 2x Goblin") — the fabrication is in the BOARD rows, so the wrong stats are what combat subsequently uses (attacks miss/hit against AC 10 instead of 15; HP pools wrong in BOTH directions depending on the monster).

### Likely location
CONFIRMED by code read + live A/B:
- `src/services/encounters/startEncounterFromMap.js:35-44` — `const roster = saved?.selectedMonsters` (raw refs) → `addMonstersToInitiative(roster, …)` with no hydration. This ONE engine backs all four doors (`useEncounterTokenActions.js`, `usePlacedEncounterActions.js`, `POIPopover.jsx` host, `SettlementMap.jsx`).
- The hydration rule it skips: `src/components/encounter/EncounterBuilder.jsx:100-105` `resolveMonsterRefs` ("Resolve saved/refined monster refs back into bestiary rows (bestiary-first, ref-fallback) — shared by the load lane and the AI-refine proposal lane so the hydration rule lives in exactly one place"), applied at `:508` on the load path; `handleJoinEncounter` (`:373-395`) then passes the HYDRATED working-draft rows.
- Fabrication points in `src/services/encounters/encounterToInitiative.js`: `:159` `let npcHp = monster.hit_points || 10;` (silent) and `:188` `ac: typeof monster.armor_class === 'number' ? … : (console.error(…), 10)`; also `:181` `size: monster.size || null`, `:185` `monsterSpeedToFeet(monster)`, `:178` `monsterType: monster.type`, `:195` `getMonsterSaveBonuses(monster)`.
- The unit pin `src/services/encounters/startEncounterFromMap.test.js:45-67` mocks `addMonstersToInitiative` and pins the RAW roster pass-through shape — it cannot see the stat fabrication (the join lane is fully mocked), which is why the suite stayed green.

### Suggested fix
Hydrate the saved refs before the join, reusing the ONE hydration rule:
1. Move `resolveMonsterRefs` (or an equivalent) out of `EncounterBuilder.jsx` into a shared service module (e.g. `services/encounters/`) so the EB and `startSavedEncounterFromMap` share it — the component-level helper cannot be imported by the service without inverting the dependency.
2. In `startSavedEncounterFromMap`, load the bestiary (the same source the EB's `monsters` state comes from — `/data/monsters.json` via the data loader) and resolve `saved.selectedMonsters` refs (match `m.index === ref.index`, bestiary-first, ref-fallback for unknown indices) before calling `addMonstersToInitiative`. Keep the validate-first roster guard on the SAVED shape (the no-roster refusal reads the raw row).
3. Migrate the unit pins: the happy-join pin should assert the HYDRATED rows reach `addMonstersToInitiative` (a mocked bestiary), and add a refusal pin for an unresolvable index only if the no-fallback law is to apply there (ref-fallback currently keeps unknown names joinable — decide with the owner only if that face matters).
4. Optional companion (Class A charter, separate dispatch): the `hit_points || 10` silent fallback at encounterToInitiative.js:159 is a value-fabricating default for ANY row lacking HP — worth an owner ruling on whether a statless row should refuse loudly instead (the AC sibling at :188 is already loud).

### Severity
Data integrity risk. Monsters join combat with wrong defensive/offensive numbers in both directions (a Goblin fights at AC 10/HP 10 instead of AC 15/HP 7 — sometimes easier, sometimes harder than the book), every join emits loud console errors (Class A tell), and the same fabrication rides the hex placed-encounter travel fire + POI + settlement doors because they share the one engine. The EB control leg proves the intended shape is achievable with the rule that already exists.
