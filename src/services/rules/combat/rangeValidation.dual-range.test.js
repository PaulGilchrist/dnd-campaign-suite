// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 12:13:49
// bug-monster-ranged-attack-wrong-range-bands: dual-notation ranges ("80/320 ft.",
// 79 authored bestiary fields) used to fail rangeToFeet's anchored single regex
// → null → computeRangeEffect NEVER applied the bands, and the monster-card press
// lane fell back to a fabricated 30 ft (×2 = 60) band: a Goblin Shortbow shot at
// 35/65 ft was forced disadvantaged/auto-missed and a 170-ft Hobgoblin Longbow
// AUTO-MISSed a would-hit roll — all inside the authored RAW ranges. These pins
// lock the real { normal, long } pair replacing the ×2 model for authored duals.
// Single-value lanes (the ×2 model table, ignoresLongRangeDisadvantage, the
// lenient-open guards) are owned by rangeValidation.test.js; the DUAL-band
// ignoresLongRangeDisadvantage lane is pinned below (the sibling's single-value
// rows cannot see it: there pair.long ≡ normal×2, so both models agree).
import { describe, it, expect } from 'vitest';
import { rangeToFeet, rangePairToFeet, computeRangeEffect } from './rangeValidation.js';

describe('rangeToFeet — dual notation resolves to the NORMAL band', () => {
  // One row per distinct parser shape: "ft." suffix, unit-less (MA-0436 shape),
  // spaced slash + "feet" unit, and the anchored garbage-suffix rejection.
  it.each([
    ['"80/320 ft."', '80/320 ft.', 80],
    ['unit-less dual (MA-0436 shape)', '30/120', 30],
    ['spaces around the slash', '80 / 320 feet', 80],
    ['garbage dual stays null', '80/320 ft. extra', null],
  ])('%s → %p', (_label, range, feet) => {
    const result = rangeToFeet(range);
    if (feet === null) expect(result).toBeNull();
    else expect(result).toBe(feet);
  });
});

describe('rangePairToFeet — authored long figure beats the ×2 model', () => {
  // One row per branch: the dual path (real long figure), single number and
  // single string (both keep RAW normal×2), the inverted-dual clamp
  // (long ≥ normal), and the Touch/Sight keyword lanes.
  it.each([
    ['dual string keeps the real long', '80/320 ft.', { normal: 80, long: 320 }],
    ['single number keeps RAW normal×2', 100, { normal: 100, long: 200 }],
    ['single string keeps RAW normal×2', '30 ft.', { normal: 30, long: 60 }],
    ['inverted dual is clamped (long ≥ normal)', '320/80 ft.', { normal: 320, long: 320 }],
    ['Touch is a melee pair', 'Touch', { normal: 8, long: 8 }],
    ['sight/unlimited stay infinite', 'Sight', { normal: Infinity, long: Infinity }],
  ])('%s', (_label, range, pair) => {
    expect(rangePairToFeet(range)).toEqual(pair);
  });

  // Nothing derivable → null (LENIENT), never a fabricated band: the absent
  // guard, the keyword null lane, and the unparseable fall-through.
  it.each([null, 'Special', '120 feet extra'])('rangePairToFeet(%p) → null', (range) => {
    expect(rangePairToFeet(range)).toBeNull();
  });
});

describe('computeRangeEffect — live bug faces (test-campaign sandbox rig)', () => {
  // Goblin Shortbow 80/320: 35 ft was a forced "Beyond normal range"
  // disadvantage and 65 ft an "Out of range" auto-miss under the fabricated
  // 30/60 band — both are WITHIN normal RAW range. Boundaries on the real
  // figures falsify off-by-one and ×2 mutants: a ×2 model would make 320 a
  // miss (long 160), not disadvantage.
  it.each([
    [80, 'normal'],
    [320, 'disadvantage'],
    [321, 'miss'],
  ])('Shortbow 80/320 at %p ft → %s', (ft, mode) => {
    expect(computeRangeEffect('80/320 ft.', ft).mode).toBe(mode);
  });

  // Hobgoblin Longbow 150/600 at 170 ft: the would-hit roll was killed by
  // "Out of range (170 ft > 60 ft)". Honest face: long-range DISADVANTAGE with
  // the AUTHORED normal figure in the reason.
  it('Longbow 150/600 at 170 ft → disadvantage, never auto-miss', () => {
    expect(computeRangeEffect('150/600 ft.', 170)).toEqual({
      mode: 'disadvantage',
      reason: 'Beyond normal range (170 ft > 150 ft)',
    });
  });

  // The genuine out-of-long-range shot still auto-misses — against the REAL
  // 600 (not the fabricated 60) figure.
  it('Longbow 150/600 beyond the real long band → auto-miss at the authored figure', () => {
    expect(computeRangeEffect('150/600 ft.', 665)).toEqual({
      mode: 'miss',
      reason: 'Out of range (665 ft > 600 ft)',
    });
  });

  // rangeMultiplier scales the REAL long figure: at ×2 the long band is 1200,
  // so 900 ft is still disadvantage — a mutant that forgets to scale the long
  // band (or rebuilds it as effective×2 = 600) would wrongly miss it — and
  // 1201 ft still misses past the scaled band.
  it.each([
    [300, 'normal'],
    [900, 'disadvantage'],
    [1201, 'miss'],
  ])('Longbow 150/600 with rangeMultiplier 2 at %p ft → %s', (ft, mode) => {
    expect(computeRangeEffect('150/600 ft.', ft, { rangeMultiplier: 2 }).mode).toBe(mode);
  });

  // ignoresLongRangeDisadvantage still caps at the AUTHORED long figure on a
  // dual (320, not normal×2 = 160): 300 ft stays normal, and the miss reason
  // past the real long carries 320 — a mutant that rebuilds the ignores band
  // as normal×2 would miss 300 and report 160.
  it('Dual band with ignoresLongRangeDisadvantage caps at the real long figure', () => {
    expect(computeRangeEffect('80/320 ft.', 300, { ignoresLongRangeDisadvantage: true }).mode).toBe('normal');
    expect(computeRangeEffect('80/320 ft.', 321, { ignoresLongRangeDisadvantage: true })).toEqual({
      mode: 'miss',
      reason: 'Out of range (321 ft > 320 ft)',
    });
  });
});
