// @maintained-by-ai 2026-12-09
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
});
