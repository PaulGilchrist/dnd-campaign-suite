// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import CharClassFeatures from './CharClassFeatures.jsx';
import * as classFeatures from '../../../services/character/classFeatures.js';
import * as runtimeState from '../../../hooks/runtime/useRuntimeState.js';

// Warlock Features are reached through the CharClassFeatures registry entry
// point (class name 'Warlock' → WarlockFeatures, region testid
// 'char-class-warlock'). Registry dispatch itself is owned by
// CharClassFeatures.test.jsx — this file owns warlock feature content only.
// The rules-side shape of getClassFeatures('Warlock') (invocationsKnown /
// hasArcanum / arcanumLevels ladders) is owned by classRules.test.js and
// classRules2024.test.js — nothing here re-derives it.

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

// Mirrors the shape classRules.getWarlockFeatures returns in the real
// service (5e lv5 baseline).
const defaultWarlockFeatures = {
  invocationsKnown: 4,
  hasArcanum: false,
  arcanumLevels: {},
  pactBoon: 'Pact of the Blade',
  invocations: ['Agonizing Blast', 'Eldritch Sight'],
};

function mockWarlockFeatures(overrides = {}) {
  classFeatures.getClassFeatures.mockReturnValue({ ...defaultWarlockFeatures, ...overrides });
}

// Warlock only consumes awakenedMindTarget from the runtime store; the
// entry point's activeBuffs read falls through to undefined (guarded by
// Array.isArray in the entry point).
function mockRuntime({ awakenedMindTarget = undefined } = {}) {
  runtimeState.useRuntimeValue.mockImplementation((_name, key) =>
    key === 'awakenedMindTarget' ? awakenedMindTarget : undefined);
}

function warlockStats(level = 5, overrides = {}) {
  return {
    name: 'Test Warlock',
    level,
    rules: '5e',
    proficiency: 3,
    class: {
      name: 'Warlock',
      major: {},
      subclass: {},
      class_levels: [],
      fightingStyles: [],
    },
    abilities: [{ name: 'Charisma', bonus: 3 }],
    automation: { bonusActions: [] },
    ...overrides,
  };
}

// Patron lives on class.major OR class.subclass — this helper places the
// name in exactly one slot so tests prove the "either slot" match.
function patronStats(slot, patronName, level = 5, overrides = {}) {
  return warlockStats(level, {
    class: {
      name: 'Warlock',
      major: slot === 'major' ? { name: patronName } : {},
      subclass: slot === 'subclass' ? { name: patronName } : {},
      class_levels: [],
      fightingStyles: [],
    },
    ...overrides,
  });
}

function renderWarlock(playerStats) {
  render(<CharClassFeatures playerStats={playerStats} campaignName={CAMPAIGN} />);
  return screen.getByTestId('char-class-warlock');
}

describe('WarlockFeatures', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockWarlockFeatures();
    mockRuntime();
  });

  it('renders feature values computed from the exact playerStats object it was given', () => {
    classFeatures.getClassFeatures.mockImplementation(stats => ({
      ...defaultWarlockFeatures,
      invocationsKnown: stats.level,
    }));
    renderWarlock(warlockStats(9));
    expect(screen.getByText('Eldritch Invocations:').closest('div').textContent).toBe('Eldritch Invocations: 9');
  });

  describe('invocations', () => {
    // The count row's label switches at known > 0 and the raw value renders
    // as-is: 0 must still print, nullish prints nothing under the generic
    // label (the ?? path — undefined and null are the identical case).
    it.each([
      [4, 'Eldritch Invocations', '4'],
      [0, 'Invocations Known', '0'],
      [undefined, 'Invocations Known', ''],
    ])('labels known-count %p as "%s" and renders the raw value "%s"', (known, labelText, valueText) => {
      mockWarlockFeatures({ invocationsKnown: known });
      renderWarlock(warlockStats());
      expect(screen.getByText(`${labelText}:`).closest('div').textContent).toBe(`${labelText}: ${valueText}`);
    });

    it('renders invocations alphabetically sorted, comma-joined', () => {
      mockWarlockFeatures({
        invocations: ['Zephyr Invocation', 'Agonizing Blast', 'Mighty Invocation'],
      });
      const section = renderWarlock(warlockStats());
      expect(section.textContent).toContain('Invocations: Agonizing Blast, Mighty Invocation, Zephyr Invocation');
    });

    it.each([
      ['an empty array (sorts and joins to a falsy empty string)', []],
      // Without the Array.isArray guard a truthy string would spread into
      // characters and render a garbage "Invocations:" list row.
      ['a non-array truthy value', 'Agonizing Blast'],
    ])('omits the invocations list row when invocations is %s', (_label, invocations) => {
      mockWarlockFeatures({ invocations });
      const section = renderWarlock(warlockStats());
      // Exact query for the list row's <b> label — the count row's
      // "Eldritch Invocations:" must not satisfy this via substring.
      expect(screen.queryByText('Invocations:')).not.toBeInTheDocument();
      expect(section.textContent).not.toContain('Agonizing Blast');
    });
  });

  describe('pact boon', () => {
    it('renders the pact boon row and a titled button when pactBoon is present', () => {
      const section = renderWarlock(warlockStats());
      expect(section.textContent).toContain('Pact Boon: Pact of the Blade');
      const button = screen.getByRole('button', { name: /Pact of the Blade/ });
      expect(button).toHaveAttribute('title', 'Pact Boon: Pact of the Blade');
    });

    it('omits the pact boon row and button entirely when pactBoon is absent', () => {
      mockWarlockFeatures({ pactBoon: undefined });
      const section = renderWarlock(warlockStats());
      expect(section.textContent).not.toContain('Pact Boon');
      expect(screen.queryByRole('button', { name: /Pact of the Blade/ })).not.toBeInTheDocument();
    });
  });

  describe('arcanum', () => {
    it('renders one fixed 1/1 slot per arcanum level with count > 0', () => {
      // level6 count 2 proves the max is FIXED at 1, not count-derived.
      mockWarlockFeatures({
        hasArcanum: true,
        arcanumLevels: { level6: 2, level7: 1, level8: 0, level9: 1 },
      });
      renderWarlock(warlockStats(13));
      expect(screen.getByTestId('tracked-resource-mysticArcanumLevel6')).toHaveTextContent('6th Level Arcanum: 1/1');
      expect(screen.getByTestId('tracked-resource-mysticArcanumLevel7')).toHaveTextContent('7th Level Arcanum: 1/1');
      expect(screen.getByTestId('tracked-resource-mysticArcanumLevel9')).toHaveTextContent('9th Level Arcanum: 1/1');
      expect(screen.queryByTestId('tracked-resource-mysticArcanumLevel8')).not.toBeInTheDocument();
    });

    it.each([
      ['hasArcanum false even with nonzero counts', false, { level6: 1, level7: 1 }],
      ['hasArcanum true but arcanumLevels undefined (|| {} guard)', true, undefined],
    ])('omits every arcanum slot when %s', (_label, hasArcanum, arcanumLevels) => {
      mockWarlockFeatures({ hasArcanum, arcanumLevels });
      const section = renderWarlock(warlockStats(13));
      expect(section.textContent).not.toContain('Arcanum');
    });
  });

  describe('patron features', () => {
    // Celestial (2024 data name 'Celestial Patron'): Healing Light pool is
    // 1 + warlock level — level 10 → 11 pins the formula (a constant or a
    // bare level would fail).
    it('tracks Healing Light at 1 + warlock level for the Celestial Patron major slot', () => {
      renderWarlock(patronStats('major', 'Celestial Patron', 10));
      expect(screen.getByTestId('tracked-resource-healinglightPool'))
        .toHaveTextContent('Healing Light: 11/11');
      // Patron gating: the fiend feature must not leak into a celestial render.
      expect(screen.queryByTestId('tracked-resource-darkOnesLuckUses')).not.toBeInTheDocument();
    });

    // fix#346 ruleset-split (Q14 convergence): the 5e row ("...until you finish
    // a short or long rest") seeds EXACTLY ONE use — no CHA pool; the 2024 row
    // ("Uses = Charisma modifier (minimum once)") scales by CHA (matrix below).
    // Both data names ('Fiend' in 5e, 'Fiend Patron' in 2024) must match, in
    // either the major or the subclass slot.
    it.each([
      ['major', 'Fiend'],
      ['subclass', 'Fiend Patron'],
    ])('tracks Dark One\'s Own Luck at the rules-true 5e seed of 1 for "%s" patron "%s"', (slot, patron) => {
      const section = renderWarlock(patronStats(slot, patron));
      expect(screen.getByTestId('tracked-resource-darkOnesLuckUses'))
        .toHaveTextContent('Dark One\'s Own Luck: 1/1');
      // Patron gating: the celestial feature must not leak into a fiend render.
      expect(section.textContent).not.toContain('Healing Light');
    });

    it.each([
      ['5e', 3, 1],
      ['2024', 3, 3],
      ['2024', -2, 1],
    ])('seeds the max per the ruleset split — %s ruleset, cha %i → %i', (rules, cha, expectedMax) => {
      renderWarlock(patronStats('major', 'Fiend', 5, {
        rules,
        abilities: [{ name: 'Charisma', bonus: cha }],
      }));
      expect(screen.getByTestId('tracked-resource-darkOnesLuckUses'))
        .toHaveTextContent(`Dark One's Own Luck: ${expectedMax}/${expectedMax}`);
    });

    it('shows the awakened mind badge with the runtime target', () => {
      mockRuntime({ awakenedMindTarget: 'A goblin' });
      const section = renderWarlock(patronStats('major', 'Great Old One Patron'));
      expect(section.textContent).toContain('Awakened Mind: A goblin');
    });

    it('omits the awakened mind badge when the runtime target is falsy', () => {
      mockRuntime({ awakenedMindTarget: '' });
      const section = renderWarlock(patronStats('major', 'Great Old One Patron'));
      expect(section.textContent).not.toContain('Awakened Mind');
    });

    it('renders no patron-gated feature for a patronless warlock', () => {
      // A runtime target alone must not summon the badge — the patron match
      // gates it; with no patron in either slot, every patron feature is out.
      mockRuntime({ awakenedMindTarget: 'A goblin' });
      const section = renderWarlock(warlockStats());
      expect(screen.queryByTestId('tracked-resource-healinglightPool')).not.toBeInTheDocument();
      expect(screen.queryByTestId('tracked-resource-darkOnesLuckUses')).not.toBeInTheDocument();
      expect(section.textContent).not.toContain('Awakened Mind');
    });
  });

  describe('steps of the fey', () => {
    it.each([
      [3, 3],
      [0, 1],
    ])('clamps Steps of the Fey max to max(chaMod, 1) — cha %i → %i', (cha, expectedMax) => {
      renderWarlock(warlockStats(5, {
        abilities: [{ name: 'Charisma', bonus: cha }],
        automation: { bonusActions: [{ type: 'steps_of_the_fey' }] },
      }));
      expect(screen.getByTestId('tracked-resource-_Steps_of_the_Fey_freeCastCount'))
        .toHaveTextContent(`Steps of the Fey: ${expectedMax}/${expectedMax}`);
    });

    it.each([
      ['automation itself undefined', undefined],
      ['bonusActions is an empty array', []],
    ])('omits steps of the fey when %s', (_label, automation) => {
      const section = renderWarlock(warlockStats(5, { automation }));
      expect(screen.queryByTestId('tracked-resource-_Steps_of_the_Fey_freeCastCount')).not.toBeInTheDocument();
      expect(section.textContent).not.toContain('Steps of the Fey');
    });
  });
});