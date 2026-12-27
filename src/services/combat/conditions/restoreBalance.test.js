// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 05:35:30
// ── restoreBalance.test.js — CLA-295 Restore Balance lane ──────────────────
// There is no restoreBalance.js module. The LIVING feature is the arm-then-
// consume Clockwork Reaction — armed via row click (restoreBalanceHandler),
// consumed at the roll seam by consumeArmedRestoreBalance (restoreBalanceState.js)
// — owned by restoreBalanceState.test.js / restoreBalanceHandler.test.js /
// useLoggedDiceRollAttack.restore-balance.test.js, never re-pinned here.
//
// Owner ruling 2026-12-19 Q1 (c1, DELETE): the dead counter mechanic was REMOVED —
// the effects.restoreBalance flag (initialized false, NO producer in the app) and
// its read legs (getNetAttackMode / combineAttackModes / hasSaveAdvantage + the
// handlePlayerSaveDamage cancel branch). Their pins are RETIRED with the counter —
// an owner-directed disposition of an unreachable face, not delete-to-pass. The
// counter-free faces survive elsewhere: base net math + the combine matrix in
// conditionEffects.test.js, the single-source-rides-disadvantage rows in
// handlePlayerSaveDamage.advantage-disadvantage.test.js, and the two non-RB
// rows kept below.
//
// What remains owned here (the LIVING Reaction's never-passive registration):
//   1. Collector guard — automationModifiers.js registers no SAVE_MODIFIER_BUILDER
//      for restore_balance: it is a Reaction, never a passive save modifier. The
//      mixed-roster row is the falsifier that the same call DOES collect a
//      registered builder — the exclusions are guards, not a dead collector.
//      (Array normalization + unknown-type drops are owned by
//      automationModifiers.test.js; the reaction-type routing by
//      automationCollector.types.test.js.)
//   2. Never-passive fold — conditionEffectsInternal.js:7 SAVE_NEVER_APPLIES_EFFECTS
//      short-circuits saveModifierApplies (:214). The FALSIFIABLE face (the
//      predicate returns false past a passing gate) is owned by
//      conditionEffectsInternal.test.js. At the COMPUTE level a restore_balance-
//      effect row writes nothing regardless — every write channel of
//      applySaveModifiers is effect-gated (advantage/disadvantage/portent/…) — so
//      the row below pins the counter-free canonical shape: the dead flag must
//      never resurrect as an effects key, and a stray RB row folds to nothing.
//      conditionEffectsCompute.test.js:112-113 cites THIS file as owner of the
//      compute-level face (its fold row was dropped citing here).
//   3. hasSaveAdvantage condition-named + ability-list HIT rows — the hit seams
//      conditionEffects.test.js's matrix does not carry (it owns the count /
//      against_spell / null / miss rows per the old #998 split; its header
//      delegates the hits here).
import { describe, it, expect } from 'vitest';
import { collectSaveModifiers } from '../automation/automationModifiers.js';
import {
  computeConditionEffects,
  hasSaveAdvantage,
} from './conditionEffects.js';

describe('CLA-295 collectSaveModifiers never emits a restore_balance row', () => {
  // Exact bytes (#829) in authored row order; the object automation mirrors the
  // real handler data shape (restoreBalanceHandler feature row).
  it.each([
    ['object automation', { type: 'restore_balance', target: 'd20', range: '60_ft' }, []],
    ['mixed roster — conditional_advantage survives, restore_balance dropped', [
      { type: 'restore_balance', target: 'd20' },
      { type: 'conditional_advantage', target: 'saving_throw', condition: 'frightened', effect: 'advantage' },
    ], [{ source: 'Restore Balance', target: 'saving_throw', condition: 'frightened', effect: 'advantage', abilities: [], skills: [] }]],
  ])('collectSaveModifiers: %s', (_name, automation, expected) => {
    expect(collectSaveModifiers([{ name: 'Restore Balance', automation }])).toEqual(expected);
  });
});

describe('computeConditionEffects — stray restore_balance rows never fold passively (CLA-295)', () => {
  // Owned here per conditionEffectsCompute.test.js:112-113. The old
  // effects.restoreBalance flag-false pin died with the flag itself (owner
  // ruling 2026-12-19 Q1 — the dead counter had no producer); the
  // property-absent pin below is the counter-free successor: the canonical
  // shape carries no restoreBalance key. The falsifiable never-passive
  // short-circuit face is conditionEffectsInternal.test.js's lane — see the
  // header for why the compute-level counts below are contract documentation,
  // not the guard's falsifier (an RB-effect row writes nothing either way).
  it('a stray restore_balance row folds to nothing; the canonical shape carries no restoreBalance key', () => {
    const effects = computeConditionEffects({
      saveModifiers: [{ source: 'Restore Balance', target: 'saving_throw', condition: '', effect: 'restore_balance' }],
    });
    expect(effects).not.toHaveProperty('restoreBalance');
    expect(effects.saveAdvantageCount).toBe(0);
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
  // Count/against_spell/null/miss rows are owned by conditionEffects.test.js's
  // 'hasSaveAdvantage' matrix (compute-folded fixtures, stronger than hand
  // literals). Kept here: the condition-named and ability-list HIT rows that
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