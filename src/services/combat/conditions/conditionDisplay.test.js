// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 16:34:59
// Canon for the shared badge/tone DISPLAY helpers (roadmap Item 6): the
// label capitalization contract (moved from gm-screen/partyRowData.js), the
// invisible-as-buff condition tone law and the registry-cls semantic fold
// (moved from ConditionEffectBadges.jsx).
// Consumers (ConditionEffectBadges, StatusBadges, CharConditions,
// tokenStatus) pin their own usage in their own lanes.
import { describe, it, expect } from 'vitest';
import {
  resolveEffectTone,
  conditionTone,
  conditionLabel,
  normalizeConditionKeys,
} from './conditionDisplay.js';

describe('resolveEffectTone', () => {
  it('folds the three alias cls values onto their semantic tone', () => {
    expect(resolveEffectTone('effect-speed-zero')).toBe('effect-debuff');
    expect(resolveEffectTone('effect-target-disadv')).toBe('effect-buff');
    expect(resolveEffectTone('effect-cannot-act')).toBe('effect-debuff');
  });

  it('passes every other value through untouched — including undefined (no fabricated tone)', () => {
    // CreatureBadge.css styles the alias classes directly, so an unmapped
    // cls must survive untouched rather than fold to a semantic tone.
    // 'effect-stealth-attack' is one of them: the fold entry was DEAD (no
    // producer anywhere — the Stealth Attack badge builder hardcodes
    // cls: 'effect-neutral' directly) and was deleted; it must NOT fold.
    // Array-vs-array comparison keeps failure attribution on regression.
    const passthrough = ['effect-stealth-attack', 'effect-buff', 'effect-debuff', 'effect-neutral',
      'effect-condition', 'effect-disadvantage', 'effect-target-adv', 'effect-bless',
      'effect-auto-crit', 'effect-summoned', 'effect-charm'];
    expect(passthrough.map(resolveEffectTone)).toEqual(passthrough);
    expect(resolveEffectTone(undefined)).toBe(undefined);
  });
});

describe('conditionTone', () => {
  it('renders Invisible as a buff and every other condition with the red condition tone', () => {
    expect(conditionTone('invisible')).toBe('effect-buff');
    expect(conditionTone('INVISIBLE')).toBe('effect-buff');
    expect(conditionTone('prone')).toBe('effect-condition');
    expect(conditionTone('poisoned')).toBe('effect-condition');
    expect(conditionTone('petrified')).toBe('effect-condition');
  });
});

describe('conditionLabel', () => {
  it('capitalizes and translates the speed_zero special case', () => {
    expect(conditionLabel('poisoned')).toBe('Poisoned');
    expect(conditionLabel('speed_zero')).toBe('Speed 0');
  });
});

describe('normalizeConditionKeys', () => {
  it('dedupes strings and object keys alike', () => {
    expect(normalizeConditionKeys(['poisoned', 'poisoned', { key: 'prone' }, null]))
      .toEqual(['poisoned', 'prone']);
    expect(normalizeConditionKeys(undefined)).toEqual([]);
    expect(normalizeConditionKeys('not-an-array')).toEqual([]);
  });
});
