// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 21:02:40
/**
 * Monk lane of the CharClassFeatures registry entry point
 * (class name 'Monk' → MonkFeatures). Owns display of monk-specific
 * values and runtime badges; registry dispatch itself is pinned by
 * CharClassFeatures.test.jsx — do not duplicate it here. The component's
 * local monkExtraAttacks() does NOT route through services/character/
 * extraAttacks.js, so the table below is component-owned, not a service
 * derivation duplicate.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import CharClassFeatures from './CharClassFeatures.jsx';
import * as classFeatures from '../../../services/character/classFeatures.js';
import * as runtimeState from '../../../hooks/runtime/useRuntimeState.js';

// Mock with a resourceKey-scoped testid so assertions can verify a specific
// tracked resource's computed max, not just that "some" number rendered.
vi.mock('./TrackedResourceInput.jsx', () => ({
  default: function MockTrackedResourceInput({ label, getMax, resourceKey }) {
    const max = getMax ? getMax() : 0;
    return (
      <div data-testid={`tracked-resource-${resourceKey}`}>
        <b>{label}:</b> <span>{max}/{max}</span>
      </div>
    );
  },
}));

vi.mock('../../../services/character/classFeatures.js', () => ({
  getClassFeatures: vi.fn(),
}));

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  useRuntimeValue: vi.fn(() => undefined),
  getRuntimeValue: vi.fn(() => null),
  setRuntimeValue: vi.fn(),
}));

const CAMPAIGN = 'test-campaign';

// Mirrors the shape getClassFeatures returns for a monk (lv2 baseline).
const defaultMonkFeatures = {
  martialArtsDie: 4,
  unarmoredMovementIncrease: 0,
  maxFocusPoints: 5,
};

function mockMonkFeatures(overrides = {}) {
  classFeatures.getClassFeatures.mockReturnValue({ ...defaultMonkFeatures, ...overrides });
}

function mockRuntime({
  buffs = [],
  attunementActive = undefined,
  attunementElement = undefined,
  epitomeActive = undefined,
  epitomeType = undefined,
  destructiveActive = undefined,
} = {}) {
  runtimeState.useRuntimeValue.mockImplementation((_name, key) => {
    switch (key) {
      case 'activeBuffs': return buffs;
      case 'elementalAttunementActive': return attunementActive;
      case 'elementalAttunementElement': return attunementElement;
      case 'elementalEpitomeActive': return epitomeActive;
      case 'epitomeResistanceType': return epitomeType;
      case 'destructiveStrideActive': return destructiveActive;
      default: return undefined;
    }
  });
}

function monkStats(level = 2, overrides = {}) {
  return {
    name: 'Test Monk',
    level,
    rules: '5e',
    proficiency: 2,
    class: {
      name: 'Monk',
      major: {},
      subclass: {},
      class_levels: [],
      fightingStyles: [],
    },
    abilities: [{ name: 'Wisdom', bonus: 3 }],
    automation: {},
    ...overrides,
  };
}

function renderMonk(playerStats) {
  render(<CharClassFeatures playerStats={playerStats} campaignName={CAMPAIGN} />);
  return screen.getByTestId('char-class-monk');
}

describe('MonkFeatures', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockMonkFeatures();
    mockRuntime();
  });

  it('renders nothing below level 2 (Ki features unlock at level 2)', () => {
    render(<CharClassFeatures playerStats={monkStats(1)} campaignName={CAMPAIGN} />);
    expect(screen.queryByTestId('char-class-monk')).not.toBeInTheDocument();
  });

  describe('extra attacks', () => {
    // fix bug-5e-fighter-extra-attacks-second-wind-zeroed (census leg): the
    // 5e monk table carries no extra_attacks column — 5e grants a single
    // Extra Attack at level 5. The 2024 branch reads the level-matching row
    // BY LEVEL (#18 find idiom, never a positional index) — never searches
    // other entries.
    it.each([
      ['5e below level 5', '5e', 4, [{ level: 4 }], 0],
      ['5e at level 5', '5e', 5, [{ level: 5 }], 1],
      // The 2024 fixtures carry no positional null-padding: the component reads
      // the level-matching row BY LEVEL (#18 find idiom), so position is
      // irrelevant — the rows are level-keyed only.
      ['2024 reads the level row\'s extra_attacks column', '2024', 5, [{ level: 5, extra_attacks: 2 }], 2],
      ['2024 row without the column', '2024', 5, [{ level: 5 }], 0],
      ['2024 never searches other entries', '2024', 10, [{ level: 2, extra_attacks: 1 }], 0],
    ])('%s renders Extra Attacks: %i', (_label, rules, level, class_levels, expected) => {
      const stats = monkStats(level, {
        rules,
        class: { name: 'Monk', major: {}, subclass: {}, class_levels, fightingStyles: [] },
      });
      const section = renderMonk(stats);
      expect(section.textContent).toContain(`Extra Attacks: ${expected}`);
    });

    // #18 loud gate: an absent authored field on a FOUND row is a corrupt row,
    // not a grant — loud console.error + honest 0 (the display face is unchanged).
    it('refuses loudly when the 2024 level row authors no extra_attacks', () => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const section = renderMonk(monkStats(5, {
        rules: '2024',
        class: { name: 'Monk', major: {}, subclass: {}, fightingStyles: [], class_levels: [{ level: 5 }] },
      }));
      expect(section.textContent).toContain('Extra Attacks: 0');
      expect(errSpy.mock.calls.filter(c => String(c[0]).includes('[CharClassFeatures] Refusing'))).toHaveLength(1);
      errSpy.mockRestore();
    });

    it('reads the level-matching row wherever it sits in a sparse ladder (#18: find-by-level, not positional index)', () => {
      const section = renderMonk(monkStats(5, {
        rules: '2024',
        class: {
          name: 'Monk',
          major: {},
          subclass: {},
          fightingStyles: [],
          class_levels: [{ level: 2 }, { level: 5, extra_attacks: 2 }],
        },
      }));
      expect(section.textContent).toContain('Extra Attacks: 2');
    });
  });

  // The mock renders getMax() output, so this pins the resourceKey wiring and
  // the `maxFocusPoints || 0` honest-floor contract (pinned intentional per
  // fixpass#935/#947: a 0 focus pool is a meaningful display, unlike a die).
  it.each([
    ['the max from class features', 7, 'Focus Points: 7/7'],
    ['0 when class features omit it', undefined, 'Focus Points: 0/0'],
  ])('tracks Focus Points with %s', (_label, maxFocusPoints, expected) => {
    mockMonkFeatures({ maxFocusPoints });
    renderMonk(monkStats(2));
    expect(screen.getByTestId('tracked-resource-focusPoints')).toHaveTextContent(expected);
  });

  // Distractor abilities (STR/CHA) ride along so the cases also pin that the
  // DC reads the Wisdom entry specifically — never the first or another row.
  describe('focus save DC', () => {
    it.each([
      [3, 2, 13],
      [-1, 2, 9],
    ])('calculates Focus Save DC as 8 + WIS %i + proficiency %i = %i', (wisdomBonus, proficiency, expectedDC) => {
      const stats = monkStats(2, {
        abilities: [
          { name: 'Strength', bonus: 5 },
          { name: 'Charisma', bonus: 4 },
          { name: 'Wisdom', bonus: wisdomBonus },
        ],
        proficiency,
      });
      const section = renderMonk(stats);
      expect(section.textContent).toContain(`Focus Save DC: ${expectedDC}`);
    });
  });

  // fixpass#935 (owner ruling 2026-12-21 THEME 1.4): the die line's `|| 0`
  // fabrication is DELETED — an absent/0/fractional die renders the honest
  // 'unavailable' state (never a fabricated d0/d1.5). The movement line keeps
  // its `|| 0` (0 IS the honest floor for unarmored movement).
  it.each([
    ['class-feature values', { martialArtsDie: 8, unarmoredMovementIncrease: 15 }, 'd8', '+15 ft.'],
    ['an omitted die renders the honest unavailable state (no d0 fabrication)', { martialArtsDie: undefined, unarmoredMovementIncrease: undefined }, 'unavailable', '+0 ft.'],
    ['a 0-byte die renders the honest unavailable state (no d0 fabrication)', { martialArtsDie: 0, unarmoredMovementIncrease: 15 }, 'unavailable', '+15 ft.'],
    // fixpass#1006 (Theme-1 die family): a FRACTIONAL die (1.5 → 'd1.5' junk)
    // renders the honest unavailable state too — isInteger subsumes isFinite.
    ['a FRACTIONAL die renders the honest unavailable state (no d1.5 fabrication)', { martialArtsDie: 1.5, unarmoredMovementIncrease: 15 }, 'unavailable', '+15 ft.'],
  ])('renders martial arts die and unarmored movement from %s', (_label, features, expectedDie, expectedMove) => {
    mockMonkFeatures(features);
    const section = renderMonk(monkStats(2));
    expect(section.textContent).toContain(`Martial Arts Die: ${expectedDie}`);
    expect(section.textContent).toContain(`Unarmored Movement: ${expectedMove}`);
  });

  it.each([
    ['renders for the cloak_of_shadows effect', [{ effect: 'cloak_of_shadows' }], true],
    ['omits for unrelated buffs', [{ effect: 'some_other_effect' }], false],
  ])('cloak of shadows badge %s', (_label, buffs, shouldShow) => {
    mockRuntime({ buffs });
    const section = renderMonk(monkStats(2));
    if (shouldShow) {
      expect(section.textContent).toContain('Cloak of Shadows');
    } else {
      expect(section.textContent).not.toContain('Cloak of Shadows');
    }
  });

  // One gating matrix for the flag-driven badges: each badge shows only when
  // its own active flag is truthy; the epitome line names its stored type (or
  // the "not chosen" fallback); the attunement badge is the BARE active state —
  // fixpass#1058 (BOOK-TRUE): the book-true Elemental Attunement commits to no
  // element at activation, so no fabricated element suffix may render even
  // when an element key is stored.
  describe('runtime badge gating', () => {
    it.each([
      ['attunement active renders the bare badge — no element suffix even with element stored',
        { attunementActive: true, attunementElement: 'Fire' }, 'Elemental Attunement', 'Elemental Attunement:'],
      ['attunement flag falsy even with element stored',
        { attunementElement: 'Fire' }, null, 'Elemental Attunement'],
      ['epitome renders its chosen type',
        { epitomeActive: true, epitomeType: 'Fire' }, 'Elemental Epitome: Resistance to Fire', null],
      ['epitome shows "not chosen" when type empty',
        { epitomeActive: true, epitomeType: '' }, 'Elemental Epitome: Resistance to not chosen', null],
      ['epitome flag falsy even with type stored',
        { epitomeType: 'Fire' }, null, 'Elemental Epitome'],
      ['destructive stride renders its speed bonus',
        { destructiveActive: true }, 'Destructive Stride: +20 Speed', null],
      ['destructive stride flag falsy',
        { destructiveActive: undefined }, null, 'Destructive Stride'],
    ])('%s', (_label, runtime, expectText, unexpectedText) => {
      mockRuntime(runtime);
      const section = renderMonk(monkStats(2));
      if (expectText !== null) expect(section.textContent).toContain(expectText);
      if (unexpectedText !== null) expect(section.textContent).not.toContain(unexpectedText);
    });
  });

  // S77 (fixpass#1144): the fabricated lv6 'Stride of the Elements' buff face
  // was DELETED with its retired lane — the book grants no such buff, so there
  // is no Stride badge to test here.

  it('renders the basics when activeBuffs is not an array (store not yet loaded)', () => {
    mockRuntime({ buffs: null });
    const section = renderMonk(monkStats(2));
    expect(section.textContent).toContain('Focus Save DC: 13');
  });
});
