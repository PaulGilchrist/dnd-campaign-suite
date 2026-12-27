// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 23:52:23
// abilityAdvice.js — the single source of truth for class ability priority.
// Pins the table invariants (permutation of the six abilities), the point-buy
// ladder, the owner rulings (2026-12-09: Cleric keeps Strength second for
// heavy armor; Rogue leads Dexterity then Constitution), and the tier helper.

import { describe, it, expect } from 'vitest';
import {
  ABILITY_ADVICE,
  QUICK_BUILD_SCORE_LADDER,
  getAbilityAdvice,
  getAbilityTier,
  rankByClassPriority,
  defaultBackgroundAssignments,
} from './abilityAdvice.js';

const ABILITY_NAMES = ['Strength', 'Dexterity', 'Constitution', 'Intelligence', 'Wisdom', 'Charisma'];

describe('abilityAdvice', () => {
  it('covers all twelve core classes', () => {
    expect(Object.keys(ABILITY_ADVICE).sort()).toEqual([
      'Barbarian', 'Bard', 'Cleric', 'Druid', 'Fighter', 'Monk',
      'Paladin', 'Ranger', 'Rogue', 'Sorcerer', 'Warlock', 'Wizard',
    ].sort());
  });

  it('every class priority is a permutation of the six abilities', () => {
    Object.values(ABILITY_ADVICE).forEach(({ priority, reason }) => {
      expect([...priority].sort()).toEqual([...ABILITY_NAMES].sort());
      expect(typeof reason).toBe('string');
      expect(reason.length).toBeGreaterThan(0);
    });
  });

  it('the quick-build ladder is the legal 27-point permutation, highest first', () => {
    expect(QUICK_BUILD_SCORE_LADDER).toEqual([15, 14, 13, 12, 10, 8]);
  });

  it('owner ruling: Cleric keeps Strength second (heavy armor), Dex last', () => {
    const { priority } = ABILITY_ADVICE.Cleric;
    expect(priority[0]).toBe('Wisdom');
    expect(priority[1]).toBe('Strength');
    expect(priority[priority.length - 1]).toBe('Dexterity');
  });

  it('owner ruling: Rogue leads Dexterity then Constitution, Strength last', () => {
    const { priority } = ABILITY_ADVICE.Rogue;
    expect(priority[0]).toBe('Dexterity');
    expect(priority[1]).toBe('Constitution');
    expect(priority[priority.length - 1]).toBe('Strength');
  });

  it('getAbilityAdvice answers null for unknown classes', () => {
    expect(getAbilityAdvice('Wizard')).toBe(ABILITY_ADVICE.Wizard);
    expect(getAbilityAdvice('Artificer')).toBeNull();
  });

  it('tiers mark the top two as maximize and the bottom as least-useful', () => {
    expect(getAbilityTier('Barbarian', 'Strength')).toBe('maximize');
    expect(getAbilityTier('Barbarian', 'Constitution')).toBe('maximize');
    expect(getAbilityTier('Barbarian', 'Dexterity')).toBeNull();
    expect(getAbilityTier('Barbarian', 'Wisdom')).toBeNull();
    expect(getAbilityTier('Barbarian', 'Intelligence')).toBeNull();
    expect(getAbilityTier('Barbarian', 'Charisma')).toBe('least-useful');
    expect(getAbilityTier('Artificer', 'Strength')).toBeNull();
  });

  it('rankByClassPriority sorts best-to-worst and leaves unknown classes unranked', () => {
    expect(rankByClassPriority('Wizard', ['Charisma', 'Intelligence', 'Wisdom']))
      .toEqual(['Intelligence', 'Wisdom', 'Charisma']);
    expect(rankByClassPriority('Fighter', ['Intelligence', 'Wisdom', 'Charisma']))
      .toEqual(['Charisma', 'Wisdom', 'Intelligence']);
    // Unknown class: input order passes through unchanged.
    expect(rankByClassPriority('Artificer', ['Charisma', 'Intelligence', 'Wisdom']))
      .toEqual(['Charisma', 'Intelligence', 'Wisdom']);
  });

  it('defaultBackgroundAssignments seeds the legal 3-point +2/+1/+0 by class priority', () => {
    // Wizard: input already in priority order — +2 Intelligence, +1 Wisdom, +0 Charisma.
    expect(defaultBackgroundAssignments('Wizard', ['Intelligence', 'Wisdom', 'Charisma']))
      .toEqual({ Intelligence: 2, Wisdom: 1, Charisma: 0 });
    // Fighter: input REVERSED from priority order — the ranking must drive the
    // seed, so Charisma (rank 3) takes +2 and Intelligence (rank 6) takes +0.
    expect(defaultBackgroundAssignments('Fighter', ['Intelligence', 'Wisdom', 'Charisma']))
      .toEqual({ Charisma: 2, Wisdom: 1, Intelligence: 0 });
  });

  it('defaultBackgroundAssignments falls back to the flat +1/+1/+1 alternative for unknown classes', () => {
    expect(defaultBackgroundAssignments('Artificer', ['Intelligence', 'Wisdom', 'Charisma']))
      .toEqual({ Intelligence: 1, Wisdom: 1, Charisma: 1 });
  });
});
