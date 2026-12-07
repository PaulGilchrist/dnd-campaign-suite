# Bug: Aura of Vitality free recast is unlimited within one turn — the declared once-per-turn gate is never enforced

## Summary
The Aura of Vitality picker copy promises "While concentrating on this spell, you can free cast it again **once per turn** to heal another creature," but the free-cast lane (`auraOfVitalityFreeCast`) latches on nothing but the caster's `aura_of_vitality` targetEffect row. Every recast while the aura exists commits with `Free Cast — no spell slot consumed` — live-proved: a paid activation plus **two consecutive free 2d6 heals in the same turn** (same `activeCreatureName` throughout), healing 30 HP total for one 3rd-level slot. The app already enforces once-per-turn/round latches for sibling self-heal lanes (`fortified_health` `_fortifiedHealth_usedRound`, `automationPassives.js:147-160`), so the gate is implementable and simply missing here.

## Steps to reproduce
1. In `test-campaign`, mount the Initiative board with at least one monster (any board).
2. On a sheet with **Aura of Vitality** (2024 spell list; QA granted it to ElderPaladin via `spells:["Aura of Vitality"]` + full reload): cast it (pay the lv3 slot) on a wounded PC — activation heals + stamps the caster `aura_of_vitality` te row + concentration.
3. Immediately re-click the `Aura of Vitality` spell row: the detail popup shows `Free Cast — no spell slot consumed`. Pick any target, commit — heals free (expected: first recast of the turn).
4. WITHOUT advancing the turn (never press `Next →`), re-click the row a third time: the popup STILL shows `Free Cast — no spell slot consumed`. Commit again.
5. Read `GET /api/campaigns/test-campaign/change-data` and the log.

## Expected behavior
The SECOND recast in the same turn (third cast overall, after the paid activation) should stop being free: either the popup drops the `Free Cast` banner and charges a slot, or the picker gates the recast with the app's once-per-turn refusal face (the `fortified_health` once-per-round latch is the in-repo precedent). `activeCreatureName` never moved, so all three casts are the same turn under any turn definition.

## Actual behavior
Witnessed live 2026-12-06 on HEAD `07a3c28e0` (active creature `Bugbear` for all legs):
- Paid activation: `spell_slots_level_3` 3→2, `FixtureFighter5e heals 5 HP (35/52 HP)`.
- Recast #1 (same turn): popup `Free Cast — no spell slot consumed`, commit → `AasimarTest heals 6 HP (106/143 HP)`, slots stay 2.
- Recast #2 (same turn): popup again `Free Cast — no spell slot consumed`, commit → `AasimarTest heals 9 HP (115/143 HP)`, slots STILL 2.

No refusal, no counter, no console noise — unlimited 2d6 free heals per turn while concentration holds.

## Likely location
Confident on the mechanism, guessed on the right seam. `src/services/rules/spells/spellPreparationService.js:379-383` — `auraOfVitalityFreeCast` returns true whenever a caster-targeted `aura_of_vitality` te row exists; no turn/round key is consulted anywhere on the lane (`src/hooks/combat/useSpellMetamagicFlow/useSimpleSpellHandlers.js:353` registry entry and `src/services/automation/handlers/buffs/auraOfVitalityHandler.js` carry no latch). The turn authority exists app-wide: `__initiative__.lastAppliedTurnStartCreature` ("<round>:<name>", navigationHandlers.js:210-219) is exactly the key a per-turn latch can derive from, and `_fortifiedHealth_usedRound` shows the established latch idiom.

## Suggested fix
Latch the free recast per turn: stamp a caster-bucket key (e.g. `_auraOfVitalityFreeUsedTurn = "<round>:<activeCreature>"` from the turn-walk authority, or the current round) at the free commit in `auraOfVitalityHandler.js`; while it matches the live turn value, `auraOfVitalityFreeCast` (or the popup presentation in the sheet) must fall back to the PAID lane (or refuse with the existing refusal-face idiom). Pin with an `isFreeCastAuthorized.test.js` gate leg (activation free, first recast free, second same-turn recast NOT free, next turn free again). Watch the byte-pinned gate #13 law (`'campaign'` tier reader) when editing.

## Severity
Broken feature / rules-economy integrity: the spell's core resource constraint is unenforced, letting any concentration-caster convert one slot into unlimited 2d6 heals per turn. (No crash; all writes themselves are honest and attributable.)
