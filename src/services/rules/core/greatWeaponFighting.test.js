// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// Rules canon: the app's 2024 "treat any 1 or 2 on a damage die as a 3" contract,
// pinned verbatim from public/data/2024/feats.json (index "great-weapon-fighting")
// and public/data/fighting-styles.json — NOT the 2014 "reroll and must use the
// new roll" text. The module is pure (rolls are passed in; nothing rolls here).
// Automation-side armed/unarmed delegation to this module is owned by
// src/services/combat/automation/automationPassives.test.js — not duplicated here.
import { describe, it, expect } from 'vitest';
import { applyGreatWeaponFighting } from './greatWeaponFighting.js';

describe('applyGreatWeaponFighting', () => {
  it('treats every 1 and 2 on a damage die as 3, leaves 3+ untouched, and never mutates the input', () => {
    const rolls = [1, 2, 3, 4, 5, 6];
    expect(applyGreatWeaponFighting(rolls)).toEqual([3, 3, 3, 4, 5, 6]);
    expect(rolls).toEqual([1, 2, 3, 4, 5, 6]); // input damage rolls never mutated
  });

  it('passes through empty and non-array inputs unchanged', () => {
    expect(applyGreatWeaponFighting([])).toEqual([]);
    expect(applyGreatWeaponFighting(null)).toBe(null);
    expect(applyGreatWeaponFighting(undefined)).toBe(undefined);
    expect(applyGreatWeaponFighting(5)).toBe(5);
    expect(applyGreatWeaponFighting('not an array')).toBe('not an array');
  });
});
