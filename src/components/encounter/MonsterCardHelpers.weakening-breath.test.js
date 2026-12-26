// MA-0102: gold-dragon Weakening Breath authored clause parse (disk-row
// fingerprint). The save_effect clause "Disadvantage on Strength-based D20
// Tests and subtracts N (XdY) from its damage rolls… After 1 minute, it
// succeeds automatically" maps to the registered weakening_breath te payload
// with the age-category die; every other row's save_effect is byte-inert
// (null). Consumer threading is owned elsewhere: modal grant/exclusion
// SaveAttackAoeModal.weakening-breath.test.jsx, roll-time consumers
// d20RollComputation.weakening-breath.test.js +
// handlePlainDamage.weakening-breath.test.js, auto-success clock
// weakeningBreathService.test.js + clearExpirationEffects.weakening-breath
// .test.js. The MA-0093 giggling subtract-die clause is owned wholesale by
// MonsterCardHelpers.subtract-die.test.js (different parser, different te);
// its text can never reach this regex (no prefix anchor, no parenthesized
// die), so no near-miss pin for it lives here.
// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-11
import { describe, it, expect } from 'vitest';
import { parseWeakeningBreathClause } from './MonsterCardHelpers.js';
import monstersData from '../../../public/data/monsters.json';

const clause = idx => monstersData.find(m => m.index === idx).actions
  .find(a => a.name === 'Weakening Breath').save_effect;

describe('MA-0102 parseWeakeningBreathClause', () => {
  it('fingerprint: all four gold-dragon Weakening Breath disk rows parse to the full weakening_breath transport — age-category die + combat-scoped sentinel bytes (until + authored minute VERBATIM, no rounds count)', () => {
    // Unique die bytes per age category: wyrmling 1d4, young/adult 1d6, ancient 1d10.
    for (const [idx, die] of [
      ['gold-dragon-wyrmling', '1d4'],
      ['young-gold-dragon', '1d6'],
      ['adult-gold-dragon', '1d6'],
      ['ancient-gold-dragon', '1d10'],
    ]) {
      const parsed = parseWeakeningBreathClause(clause(idx));
      expect(parsed, idx).toEqual({
        effect: 'weakening_breath',
        strCheckDisadvantage: true,
        damageSubtractDie: die,
        repeatSave: true,
        until: 'combat',
        autoSuccessMinutes: 1, // every disk row authors "After 1 minute"
      });
    }
  });

  it('tolerates <strong> markup around "D20 Tests"; authored numeral is captured VERBATIM (never laundered to a rounds count)', () => {
    const parsed = parseWeakeningBreathClause('Disadvantage on Strength-based <strong>D20 Tests</strong> and subtracts 3 (1d6) from its damage rolls. After 10 minutes, it succeeds automatically.');
    expect(parsed).toMatchObject({ damageSubtractDie: '1d6', autoSuccessMinutes: 10, until: 'combat' });
  });

  it('clause without the auto-success prose is a DATA HOLE surfaced honestly: autoSuccessMinutes null (the grant seam refuses it LOUD — never a fabricated clock)', () => {
    const parsed = parseWeakeningBreathClause('Disadvantage on Strength-based <strong>D20 Tests</strong> and subtracts 3 (1d6) from its damage rolls.');
    expect(parsed).toEqual({
      effect: 'weakening_breath',
      strCheckDisadvantage: true,
      damageSubtractDie: '1d6',
      repeatSave: true,
      until: 'combat',
      autoSuccessMinutes: null,
    });
  });

  it('is byte-inert null for undefined/non-string input, plain damage rows, and the copper Slowing Breath rider', () => {
    expect(parseWeakeningBreathClause(null)).toBeNull();
    expect(parseWeakeningBreathClause(undefined)).toBeNull(); // the action?.save_effect shape MonsterCardModal hands in
    expect(parseWeakeningBreathClause(42)).toBeNull(); // typeof guard branch
    expect(parseWeakeningBreathClause('66 (12d10) Fire damage. Success: Half damage.')).toBeNull();
    const slowing = monstersData.find(m => m.index === 'adult-copper-dragon').actions
      .find(a => a.name === 'Slowing Breath');
    expect(parseWeakeningBreathClause(slowing.save_effect)).toBeNull();
  });
});
