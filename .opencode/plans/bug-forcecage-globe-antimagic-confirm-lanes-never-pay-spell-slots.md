# Bug: Forcecage / Globe of Invulnerability / Antimagic Field confirm lanes never pay spell slots (free casts)

## Summary
Casting Forcecage (lv7) through its roster-picker confirm lane spends the material component but NEVER deducts a spell slot — the lv7 slot count is byte-identical before and after the cast, and no slot-expended row is written. The same raw confirm handlers for Globe of Invulnerability (lv7) and Antimagic Field (lv8) share the defect by code inspection (zero `prepareSpellCast` calls in the whole file). The generic confirm lane (`createConfirmHandler` → `prepareSpellCast`) pays every non-cantrip cast, so these three high-level spells are an infinite-cast loophole and an inconsistency with every adjacent lane.

## Steps to reproduce
1. In test-campaign, open the 2024 lv20 DivinationWizard sheet (grant `Ruby Dust (1,500 gp)` into `inventory.backpack` first — sanctioned disk grant, see playbook; server already running).
2. Note server bucket state: `GET /api/campaigns/test-campaign/change-data` → `DivinationWizard.spell_slots_level_7 = 2` (also the Forcecage spell popup reads "Slots Remaining: 2 slots").
3. Cast Forcecage from the Spells tab: popup → `Cast Spell` → roster picker → `Cast Forcecage (N)` confirm.
4. Wait ~10 s (cache debounce), re-GET change-data.
5. Control (proves the payment lane works): cast Misty Step from the same sheet — `spell_slots_level_2` drops 3→2 through the generic gate.

## Expected behavior
A lv7 Forcecage cast consumes one lv7 (or higher) spell slot in the character's runtime bucket, exactly like every other spell-slot cast (`prepareSpellCast` in `useConfirmableFlow.createConfirmHandler` / `useComplexSpellHandlers`), and like the material + `spell` log rows the lane already writes.

## Actual behavior
- Step 4: `spell_slots_level_7` is STILL 2 after the cast — zero deduction, while the SAME cast wrote `material_consumed` (Ruby Dust removed from the DISK backpack, verified) + `spell` (Forcecage) + 3 `condition` rows, and armed 3 `targetEffects` forcecage rows + 3 caster clocks. No slot-related row of any type in the log.
- No console errors; the lane is silently free. Repeat casts cost only ruby dust.

## Likely location
Confident. `src/hooks/combat/useSpellMetamagicFlow/useAreaEffectHandlers.js` — `handleForcecageConfirm` (:37), `handleGlobeConfirm` (:8), `handleAntimagicFieldConfirm` (~:120+). These raw handlers call `cfClearPending` + `consumeMaterial` + `addEntry(spell)` + `executeHandler` but never `prepareSpellCast`. Every paying lane goes through `createConfirmHandler` (`src/hooks/combat/useConfirmableFlow.js:104`, pays at :139) or `useComplexSpellHandlers.js` (6× `prepareSpellCast`). `useAreaEffectHandlers.js` contains ZERO `prepareSpellCast` references (grep-verified live 2026-12-01). The gates (`gateForcecage` in `src/hooks/combat/spellGates.js:611`) don't pay either — payment is confirm-lane territory, which this file skips. Note the forcecageHandler.js comments ("the slot is ALREADY paid upstream") refer to the ESCAPE spell (e.g. Misty Step) lane, not to the Forcecage cast itself.

## Suggested fix
Mirror the `useComplexSpellHandlers` pattern inside the three confirm handlers: after `cfClearPending`, `await prepareSpellCast(pending.spell, {}, {playerName: playerStats.name, playerStats, campaignName, isUpcast, upcastLevel, ...})` before `executeHandler` (respect the free-cast authorization gate and cantrip short-circuit the way `createConfirmHandler` does — consider reusing `stampPaidSlotLevel`/`paidSpellLevel` so an upcasted cast pays the effective level). Simplest robust alternative: route these three confirms through `createConfirmHandler(type, applyFn, getTargets)` with `applyFn` = the current executeHandler body, which also gives them Skip-refund semantics for free. Add a bucket-delta pin per spell (cast → slot key −1) — the existing tests cover the picker rows but not the payment.

## Severity
Data integrity risk — three of the highest-level defensive spells (lv7/lv7/lv8) are infinitely castable at zero slot cost, silently desyncing resource truth from the books and from every other spell lane; easy to extend to future area-picker spells copied from this file.
