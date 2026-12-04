# bug: Animal Friendship commit lands TWO `type:'spell'` cast rows (double-producer stamp)

## Summary
Every Animal Friendship `Cast Animal Friendship (N)` confirm — whether it charms, or is refused by the handler's mid-dwell dead-target belt — writes TWO `type:'spell'` rows to the campaign log 14 ms apart: one from the shared `useConfirmableFlow.createConfirmHandler` seam (`stampCastRow`, message `"<caster> — Spell: Animal Friendship"`, carries `targets`), plus a second canonical row from the spell-execution lane (`logGenericSpellCast`, full `description`/`saveDC`/`concentration` fields, `targetName:null`). The shipped one-canonical-spell-row law (fix `a8c248a0c`, "every commit now lands exactly ONE canonical `spell` row") is violated on this lane.

## Steps to reproduce
1. In `test-campaign`, EB-join a `Wolf` (Encounters → search `Wolf` → `input.monster-checkbox[aria-label="Select Wolf"]` → `Join Encounter`).
2. Open FixtureLandDruid's sheet → Spells table → `Animal Friendship` row → `Cast Spell` (Level 1 default) → in the `CreatureSelectionModal` picker tick `Wolf` → press `Cast Animal Friendship (1)`.
3. After the result popup, `GET /api/campaigns/test-campaign/log` (raw array) and filter `type === 'spell'` rows after the baseline.
4. (Repro 2) Heal the wolf (`POST /:c/combatSummary` whole-board with `currentHp:11`), re-open the AF picker, tick the wolf, mid-dwell `POST /:c/combatSummary` with `currentHp:0`, press Confirm again — the belt-refused cast ALSO stamps two spell rows.

## Expected behavior
Exactly ONE `spell` row per commit (the canonical `logGenericSpellCast` row carrying the full description — the `a8c248a0c` invariant, live-verified on Globe/Forcecage/MM/Fire-Bolt lanes by runs AI/AJ and re-witnessed THIS run on the Globe control leg).

## Actual behavior
Two `spell` rows per AF commit, 2/2 reproduced (charm-success commit and belt-refused commit):
- Row A (seam): `{type:'spell', characterName:'FixtureLandDruid', targetName:'Wolf', targets:['Wolf'], spellName:'Animal Friendship', spellLevel:1, castingTime:'Action', message:'FixtureLandDruid — Spell: Animal Friendship'}` (no description/saveDC).
- Row B (canonical): `{type:'spell', characterName:'FixtureLandDruid', targetName:null, spellName:'Animal Friendship', spellLevel:1, castingTime:'Action', damageType:null, damageFormula:null, saveDC:17, concentration:false, description:'Level 1 Enchantment …'}`.
Timestamps 14 ms apart; both land for the SAME paid slot (slot1 4→3 on the first commit — payment is single, only the LOG row is doubled). CONTROL, same session: Globe of Invulnerability confirm (same `CreatureSelectionModal` seam) lands exactly ONE spell row + ONE automation protection row — the double is AF-lane-specific, not seam-wide.

## Likely location
Confident on the two producers (both observed emitting): `src/hooks/combat/useConfirmableFlow.js:188` (`stampCastRow`, ungated on the AF spec) and `src/services/rules/spells/spellCastService/execution/index.js:871` (`logGenericSpellCast`, reached via AF's applyFn running the full execution pipeline). The AF spec passes through `useComplexSpellHandlers.js` `handleAnimalFriendshipConfirm` (the lane `1b9fb0447` moved onto the shared `createConfirmHandler` seam — either the seam stamp became redundant there, or it always was; run AL's AF ledger never counted spell rows on the charm commits, so this is the first live witness). Provenance between AL-era and now not pinned — investigating `git log -L` on the AF spec wiring would settle it.

## Suggested fix
Audit which `createConfirmHandler` consumers ALSO run `executeSpellCast`/generic-execution logging (AF is the proven case; the `useTwoStageHandlers.js:38` lane states the one-row law) and suppress the redundant stamp on those lanes — the shipped precedent vocabulary is the revivify spec's `options.deferCastLog` opt-in (`useConfirmableFlow.js:199`, fix `82b66bdef`) extended as a `skipCastLog`/`castLogOwnedByExecution` option, OR the `a8c248a0c` fix shape (delete the duplicate producer, keep the canonical full-description row). Keep exactly ONE canonical row; do not dual-stamp. Flip any dup-counting test pins with the same change (no-legacy).

## Severity
Minor UX issue / law violation — gameplay state is honest (single slot payment, single effect chain); the defect is duplicate near-identical log rows, the same class the owner previously fixed as an improve (`attack-spell-double-cast-row`, `a8c248a0c`), and it bloats the log + any row-count consumer.
