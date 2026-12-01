# bug-manual-save-chip-writes-duplicate-misattributed-rows

## Summary
Pressing a character-sheet **Save** column chip (Abilities table) for a plain manual saving throw writes **TWO** `roll`/`save` rows to the campaign log for the one d20 roll — and when the character has an armed board target, the SECOND row is attributed to the ARMED TARGET creature (e.g. "Goblin makes the saving throw against Intelligence") instead of the roller. The two rows also print different numbers (raw d20 vs final total), which reads as two conflicting adjudications in the Log view.

## Steps to reproduce
1. In `test-campaign`, enter the campaign with a mounted Initiative board present (the select-bake board is enough — no monsters needed for the duplicate leg).
2. Open the Wild_Sage_Druid sheet (any sheet works). Baseline `GET /api/campaigns/test-campaign/log`.
3. Click the **Intelligence Save** chip in the Abilities table (the `+5` under the **Save** column header).
4. Observe: ONE popup renders ("Intelligence 22 d20 17 +5 → 22, DC Unknown — no success or failure") but the log gains TWO rows:
   - `Wild_Sage_Druid makes the saving throw against Intelligence: 17 +5`
   - `Wild_Sage_Druid makes the saving throw against Intelligence: 22 +5`
5. Misattribution leg: go to Initiative, arm a monster as the druid's target (`select[aria-label="Wild_Sage_Druid target"]` → Goblin), return to the sheet, press any Save chip. The second row reads `Goblin makes the saving throw against <Ability>: <total> +<bonus>` — the armed enemy is credited with the player's own save.

Both legs witnessed live 2026-11-30 explore run C (first instance: INT save press with Goblin armed → rows "Wild_Sage_Druid … 11 +5" + "Goblin … 16 +5" for popup "d20 11 +5 → 16"; second instance: fresh board, no armed target → rows "… 17 +5" + "… 22 +5" for popup "d20 17 +5 → 22").

**Control (single write is the norm):** a CHECK column chip press on the same sheet writes exactly ONE roll row. Spell save prompts/`save_result` lanes also write single adjudication rows. So the double-write is specific to the manual Save-chip seam.

## Expected behavior
One manual save press = one honest roll row for the roller, matching the popup (the house convention used by attack rows: raw d20 then signed bonus). The armed board target must never be credited with the player's own saving throw.

## Actual behavior
`useLoggedDiceRoll.logAndShow` writes the generic row via `buildRollLogEntry` (`total: ctx.effectiveD20Roll` — the RAW d20, +5 → row reads "17 +5"), then `processRollTypeTail` → `processSaveRoll` runs for EVERY save: with no `saveDc` (a plain manual press has none), `useNpcPath = !saveDc || !targetIsPlayer` is TRUE, so `processNpcSave` writes a SECOND row via `buildNpcSaveLogData` (`total: saveTotal` — final 22 → "22 +5"), whose `characterName: targetName || characterName` resolves to the ARMED TARGET when one exists (`targetName = target?.name || context?.targetName`, target resolved by `resolveTarget` from the character's board row targetName). No console errors; zero state harm beyond the two stamp keys (`lastSaveRoll`, `_lastRollContext` on the roller) — the damage is log/chronicle integrity.

## Likely location (confident — code-read matches the witnessed rows byte-for-byte)
- `src/hooks/combat/useLoggedDiceRollAttack.js` — `logAndShow` unconditional `logEntry(buildRollLogEntry(...))` + `processRollTypeTail` save branch at `:506-508`.
- `src/hooks/combat/saveProcessing.js` — `processSaveRoll` `useNpcPath` gate at `:37`; `processNpcSave` `logEntry(buildNpcSaveLogData({ targetName, characterName, ... }))` at `:319`; `buildNpcSaveLogData` `characterName: targetName || characterName` at `:241`.

## Suggested fix
Distinguish "GM adjudicating a monster's DC save" (the designed NPC-seam consumer: has `saveDc`/attacker context, monster is the SAVING creature) from a player's self-save press. Cheapest start: in the manual sheet lane (`CharAbilities` save chip → `rollSavingThrow(name, bonus, saveCtx)` with NO `saveDc`/`attackerName`/`targetName` in context), skip the `processNpcSave` second `logEntry` (its stamps still fire), OR make `buildNpcSaveLogData` attribute to `characterName` when the context carries no explicit save adjudication (no `saveDc`), never to the armed board target. A regression pin should assert: one save press → exactly one roll row, and the row's `characterName` is the roller even with a monster armed. Investigate first whether monster-card save chips share the double-write (they call the same `logAndShow` seam with a save context — if the GM sees one row there, the fix must not regress that lane).

## Severity
Minor UX issue — no HP/condition/state corruption (stamps land on the roller correctly), but the append-only campaign chronicle is the GM's audit trail: duplicated, contradictory totals and a fabricated enemy-save row are exactly the log-integrity noise the project treats as a defect (close-but-not-exact = bug).

## Resolution
FIXED 2026-11-30 (fix run). The black-box diagnosis was confirmed byte-for-byte in code and reproduced live before the change.

**What was actually wrong.** `useLoggedDiceRollAttack.logAndShow` honestly logs the generic roll row (raw d20 + signed bonus — the house convention), then `processRollTypeTail` → `processSaveRoll` routed EVERY save through the NPC path whenever `saveDc` was absent (`useNpcPath = !saveDc || !targetIsPlayer`). `processNpcSave` then wrote a SECOND `roll`/`save` row via `buildNpcSaveLogData` whose `total` is the final total (conflicting with the first row) and whose `characterName: targetName || characterName` — designed for the monster-card DC-save adjudication consumer, where the saving creature IS the explicit target — instead picked up the roller's fallback-resolved ARMED BOARD TARGET (`resolveTarget`'s `getTargetFromAttacker` fallback) and credited the enemy with the player's own save.

**Fix.** `src/hooks/combat/saveProcessing.js` — the `processNpcSave` adjudication row is now written only when `saveDc != null` (the designed GM-adjudication consumers: monster-card block save / eye-ray / save-based attacks always carry `saveDc` via `buildAbilitySaveRollContext`). A plain save-chip press (sheet Abilities Save column, monster card's own Saving Throws chip — both no-DC self-saves) keeps stamps (`lastSaveRoll` / `_lastRollContext` on the roller) and outcome processing byte-identical, and logs exactly ONE row: the generic one, attributed to the roller, matching the popup. No dual-ruleset twin: `saveProcessing.js` is shared by both rulesets. No legacy branches.

**Files changed.**
- `src/hooks/combat/saveProcessing.js` — gate the NPC-path `logEntry(buildNpcSaveLogData(...))` on `saveDc != null`.
- `src/hooks/combat/useLoggedDiceRollAttack.manual-save-single-row.test.js` — NEW regression pin (BASE-mock-stack): plain press → exactly one row; armed-monster press → one row, `characterName` is the roller (never the armed target); stamps still fire; the DC-save adjudication row (saveDc + attacker + target context) is preserved.

**Verification.**
- Live repro (pre-fix, this run): INT save press with NO armed target → TWO rows `Wild_Sage_Druid … 7 +5` + `Wild_Sage_Druid … 12 +5` for popup `d20 7 +5 (+5) → 12`; STR save press with Goblin armed → `Wild_Sage_Druid makes the saving throw against Strength: 3 -1` + `Goblin makes the saving throw against Strength: 2 -1` for popup `d20 3 -1 → 2` (matches run C's witnessed 17/22 and 11/16 shapes).
- Live re-verify (post-fix, test-campaign): INT save press with Goblin armed → exactly ONE row `Wild_Sage_Druid makes the saving throw against Intelligence: 7 +5` (popup `d20 7 +5 (+5) → 12`); WIS press with target disarmed → one row. Adjacent lanes: monster-card check chip (Stealth) still logs one row; monster-card DC-save adjudication lane un-regressed — Aberrant Cultist Mind Rot (DC 15 WIS) vs Goblin still writes the adjudication row `Goblin makes the WISDOM saving throw against Mind Rot: 6 +0 vs DC 15 — FAILURE` + hp_change + save-damage + condition rows. Console: 0 errors.
- Tests: new file 4/4; `saveProcessing.*` + `useLoggedDiceRoll*` 88 files / 506 tests green; FULL `src/hooks/combat` folder 255 files / 1922 tests green. `npm run lint` exit 0, zero warnings.
- Cleanup: Admin clear-change-data + clear-campaign-log on test-campaign; exit GET `/log` = `[]`, `/change-data` = `{}`, data dir back to the 10-file baseline.
