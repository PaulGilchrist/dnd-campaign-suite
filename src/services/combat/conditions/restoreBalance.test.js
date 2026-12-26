// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-19
// ── restoreBalance.test.js — CLA-295 Restore Balance lane ──────────────────
// There is no restoreBalance.js module. The LIVING feature is the arm-then-
// consume Clockwork Reaction — armed via row click (restoreBalanceHandler),
// consumed at the roll seam by consumeArmedRestoreBalance (restoreBalanceState.js:32)
// — owned by restoreBalanceState.test.js / restoreBalanceHandler.test.js /
// useLoggedDiceRollAttack.restore-balance.test.js, never re-pinned here.
//
// Owner ruling 2026-12-19 Q1 (c1, DELETE): the dead counter mechanic was REMOVED —
// the effects.restoreBalance flag (initialized false, NO producer in the app;
// CLA-295 pinned it false forever) and its read legs (getNetAttackMode /
// combineAttackModes / hasSaveAdvantage + the handlePlayerSaveDamage cancel
// branch). The dead-branch pins this file carried (the RB net-mode legs, the RB
// combine legs, the RB hasSaveAdvantage seams) are RETIRED with the counter —
// an owner-directed disposition of an unreachable face, not delete-to-pass.
// Their counter-free faces survive: base net math + the combine matrix in
// conditionEffects.test.js, the single-source-rides-disadvantage rows in
// handlePlayerSaveDamage.advantage-disadvantage.test.js, and the two non-RB
// rows kept below.
//
// What remains owned here (the LIVING Reaction's never-passive registration):
//   1. Collector guard — automationModifiers.js:130-132 registers no
//      SAVE_MODIFIER_BUILDER for restore_balance: it is a Reaction, never a
//      passive save modifier.
//   2. Never-passive fold — conditionEffectsInternal.js:7 SAVE_NEVER_APPLIES_EFFECTS
//      short-circuits saveModifierApplies (:215), so a stray restore_balance
//      save-modifier row folds to nothing. conditionEffectsCompute.test.js
//      :112-113 dropped its restore_balance fold row citing THIS file as owner.
//   3. hasSaveAdvantage condition-named + ability-list seams — the hit rows
//      conditionEffects.test.js's matrix does not carry (its header delegates
//      them here per the old #998 split).
import { describe, it, expect } from 'vitest';
import { collectSaveModifiers } from '../automation/automationModifiers.js';
import {
  computeConditionEffects,
  hasSaveAdvantage,
} from './conditionEffects.js';

describe('CLA-295 collectSaveModifiers never emits a restore_balance row', () => {
  // Exact bytes (#829) in authored row order. The mixed roster is the falsifier
  // that the same call DOES collect a registered builder type — proving the
  // restore_balance exclusions above are guards, not dead collectors.
  it.each([
    ['object automation', { type: 'restore_balance', target: 'd20', range: '60_ft' }, []],
    ['array automation', [{ type: 'restore_balance', target: 'd20' }, { type: 'some_other', target: 'attack_roll' }], []],
    ['mixed roster — conditional_advantage survives, restore_balance dropped', [
      { type: 'restore_balance', target: 'd20' },
      { type: 'conditional_advantage', target: 'saving_throw', condition: 'frightened', effect: 'advantage' },
    ], [{ source: 'Restore Balance', target: 'saving_throw', condition: 'frightened', effect: 'advantage', abilities: [], skills: [] }]],
  ])('collectSaveModifiers: %s', (_name, automation, expected) => {
    expect(collectSaveModifiers([{ name: 'Restore Balance', automation }])).toEqual(expected);
  });
});

describe('computeConditionEffects — stray restore_balance rows never fold passively (CLA-295)', () => {
  // Owned here per conditionEffectsCompute.test.js:112-113. Stray restore_balance
  // rows must fold to nothing (guard: conditionEffectsInternal.js:7/:215); the
  // counter collateral pins make each row falsifiable — the fold must run and
  // must not leak the row into any count (#842). The old effects.restoreBalance
  // flag-false pin died with the flag itself (owner ruling 2026-12-19 Q1 — the
  // dead counter had no producer); the property-absent pin below is the
  // counter-free successor: the canonical shape carries no restoreBalance key.
  const stray = (target) => [{ source: 'Restore Balance', target, condition: '', effect: 'restore_balance' }];
  it.each([
    ['stray d20-target row folds to nothing', { saveModifiers: stray('d20') }, 0],
    ['stray attack_roll-target row folds to nothing', { saveModifiers: stray('attack_roll') }, 0],
    ['stray saving_throw-target row folds to nothing', { saveModifiers: stray('saving_throw') }, 0],
    ['absent: other advantage row still folds', { saveModifiers: [{ source: 'Other Feature', target: 'saving_throw', effect: 'advantage' }] }, 1],
    ['absent: empty options', {}, 0],
    ['absent: no argument', undefined, 0],
  ])('%s', (_name, options, expectedSaveAdvCount) => {
    const effects = computeConditionEffects(options);
    expect(effects).not.toHaveProperty('restoreBalance');
    expect(effects.saveAdvantageCount).toBe(expectedSaveAdvCount);
    expect(effects.saveDisadvantageCount).toBe(0);
  });
});

// Retired (owner ruling 2026-12-19 Q1): the 'getNetAttackMode — restoreBalance
// leg' and 'combineAttackModes — restoreBalance leg' describes pinned the
// deleted counter's cancel behavior (flag true → decremented counts / cancelled
// modes) — an unreachable face with no producer. The counter-free net math and
// consumer matrix are owned by conditionEffects.test.js ('getNetAttackMode —
// base net math' + 'combineAttackModes').

describe('hasSaveAdvantage — condition-named + ability-list seams (RB seam retired per owner ruling 2026-12-19 Q1)', () => {
  // Count/against_spell/null rows are owned by conditionEffects.test.js's
  // 'hasSaveAdvantage' matrix (compute-folded fixtures, stronger than hand
  // literals). Kept here: the condition-named and ability-list hit rows that
  // matrix does not carry (#998 split). The RB contrast rows died with the
  // deleted counter — without it the seams match on their own, which is what
  // the surviving rows pin.
  it.each([
    ['condition-named advantage matches', { saveAdvantage: ['charmed'], saveAdvantageCount: 0 }, 'charmed', true],
    ['ability-list advantage matches (case-fold)', { saveAdvantageAbilities: ['CON'], saveAdvantageCount: 0 }, 'con', true],
  ])('%s', (_name, effects, saveType, expected) => {
    expect(hasSaveAdvantage(effects, saveType)).toBe(expected);
  });
});
