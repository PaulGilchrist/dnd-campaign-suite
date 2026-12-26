// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-10
// LANE GZ (GX4=C owner ruling 2026-11-30) — sightBuffs leaf predicate pins:
// truesight (True Seeing) subsumes See Invisibility per the disk text; the
// discriminator drives the Senses-line wording.
import { describe, it, expect } from 'vitest';
import { buffGrantsSeeInvisible, hasSeeInvisibleBuff, hasTrueSeeingBuff } from './sightBuffs.js';

describe('sightBuffs (lane GZ predicate leaf)', () => {
  it('accepts see_invisibility and true_seeing, rejects every other effect and non-objects', () => {
    expect(buffGrantsSeeInvisible({ effect: 'see_invisibility' })).toBe(true);
    expect(buffGrantsSeeInvisible({ effect: 'true_seeing' })).toBe(true);
    expect(buffGrantsSeeInvisible({ effect: 'blindness' })).toBe(false);
    expect(buffGrantsSeeInvisible(null)).toBe(false);
    expect(buffGrantsSeeInvisible(undefined)).toBe(false);
  });

  it('array helpers scan buff lists, tolerate non-arrays, and keep the truesight discriminator exact', () => {
    expect(hasSeeInvisibleBuff([{ effect: 'rage' }, { effect: 'true_seeing' }])).toBe(true);
    expect(hasSeeInvisibleBuff([{ effect: 'rage' }])).toBe(false);
    expect(hasSeeInvisibleBuff(null)).toBe(false);
    expect(hasTrueSeeingBuff([{ effect: 'see_invisibility' }])).toBe(false);
    expect(hasTrueSeeingBuff([{ effect: 'true_seeing' }])).toBe(true);
    expect(hasTrueSeeingBuff(undefined)).toBe(false);
    expect(hasTrueSeeingBuff([null])).toBe(false);
  });
});
