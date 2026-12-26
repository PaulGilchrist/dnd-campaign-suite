// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// Owner lane: attacksOtherDisadvantageSource gating in combineAttackModes
// (conditionEffects.js — the taunting_step / compelled_duel producer folds
// stamp the field; the consumer gate is the conjunct chain inside
// combineAttackModes). Split vs #998 base canon (conditionEffects.test.js's
// 'combineAttackModes' net-mode matrix): it carries NO attacksOther rows —
// its describe title explicitly forwards this gating HERE. Producer-side
// te→field folds are owned by conditionEffectsCompute.test.js's parameterized
// te folds table and are NOT re-pinned here; this file pins only the consumer
// gate and its net-mode interaction faces.
//
// Row falsifiers (each row kills a distinct deletion mutant):
//   fires vs non-source → deleting the gate dis++ flips row 1 to 'normal'
//   attacks source → deleting `targetName !== source` conjunct flips row 2
//   unknown target → deleting `targetName &&` conjunct flips row 3
//   additive not override → deleting the gate flips row 4 to 'advantage'
//     (the old 'combines with other disadvantage sources' test was NOT
//     falsifiable: bucket dis=1 already returned 'disadvantage' without the
//     gate; replaced with this advantage-offset face — honest per #910)
//   gate dis survives noAdvantageAgainst → row 5 pins the zeroing leg clears
//     only adv (a both-sides-zeroing mutant flips it to 'normal'); #998's
//     base-canon noAdvantageAgainst row pins the adv side alone, the
//     dis-survival leg lives here
//
// ATT/TGT literals carry ONLY the fields combineAttackModes reads. The dead
// effects.restoreBalance counter (flag false, NO producer) and its read legs
// were REMOVED by owner ruling 2026-12-19 Q1 (restoreBalance.test.js header);
// the canonical effects shape has no restoreBalance key, so no row here pins
// one and the old 'restoreBalance×gate omitted' note is moot — the function
// no longer reads the field at all.
import { describe, it, expect } from 'vitest';
import { combineAttackModes } from './conditionEffects.js';

describe('combineAttackModes — attacksOtherDisadvantageSource gating', () => {
  const ATT = (o = {}) => ({ attackAdvantageCount: 0, attackDisadvantageCount: 0, ...o });
  const TGT = (o = {}) => ({ targetAdvantageCount: 0, targetDisadvantageCount: 0, ...o });

  it.each([
    ['fires vs non-source target → disadvantage', ATT({ attacksOtherDisadvantageSource: 'Paladin' }), TGT(), 5, 'Goblin', 'disadvantage'],
    ['attacking the source itself → normal', ATT({ attacksOtherDisadvantageSource: 'Paladin' }), TGT(), 5, 'Paladin', 'normal'],
    ['unknown target (null targetName) → normal', ATT({ attacksOtherDisadvantageSource: 'Paladin' }), TGT(), 5, null, 'normal'],
    ['stacked advantage 1 nets vs gate (additive, not override)', ATT({ attackAdvantageCount: 1, attacksOtherDisadvantageSource: 'Paladin' }), TGT(), 5, 'Goblin', 'normal'],
    ['noAdvantageAgainst zeroes adv but gate disadvantage survives', ATT({ attackAdvantageCount: 2, attacksOtherDisadvantageSource: 'Paladin' }), TGT({ noAdvantageAgainst: true }), 10, 'Goblin', 'disadvantage'],
  ])('%s', (_name, attacker, target, range, targetName, expected) => {
    expect(combineAttackModes(attacker, target, range, targetName)).toBe(expected);
  });
});
