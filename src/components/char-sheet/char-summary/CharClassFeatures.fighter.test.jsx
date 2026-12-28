// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 21:57:10
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import CharClassFeatures from './CharClassFeatures.jsx';
import * as runtimeState from '../../../hooks/runtime/useRuntimeState.js';
import * as dataLoader from '../../../services/ui/dataLoader.js';

// Fighter Features are reached through the CharClassFeatures registry entry
// point (class name 'Fighter' → FighterFeatures). The entry point's own
// lifecycle (modal seeding/close, dodge badge) is owned by
// CharClassFeatures.test.jsx — this file owns fighter-specific values,
// gates, and the fighting-style popup.

vi.mock('../../../services/character/classFeatures.js', () => ({
  getClassFeatures: vi.fn(() => null),
}));

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  useRuntimeValue: vi.fn(),
  getRuntimeValue: vi.fn(() => null),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../services/ui/dataLoader.js', () => ({
  loadFightingStyles: vi.fn(),
}));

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

vi.mock('../modals/WeaponKindMasteryModal.jsx', () => ({
  default: function MockWeaponKindMasteryModal() {
    return <div>WeaponKindMasteryModal</div>;
  },
}));

vi.mock('../../common/popup.jsx', () => ({
  default: function MockPopup({ html, onClickOrKeyDown }) {
    return (
      <div onClick={onClickOrKeyDown}>
        {html ? <div dangerouslySetInnerHTML={{ __html: html }} /> : null}
      </div>
    );
  },
}));

function buildPlayerStats(overrides = {}) {
  return {
    name: 'Test Fighter',
    level: 1,
    rules: '5e',
    proficiency: 2,
    class: {
      name: 'Fighter',
      major: {},
      subclass: {},
      class_levels: [],
      fightingStyles: [],
    },
    abilities: [
      { name: 'Strength', bonus: 3 },
      { name: 'Dexterity', bonus: 1 },
      { name: 'Constitution', bonus: 2 },
      { name: 'Intelligence', bonus: 0 },
      { name: 'Wisdom', bonus: 1 },
      { name: 'Charisma', bonus: 1 },
    ],
    automation: {},
    ...overrides,
  };
}

// Builds a fighter fixture whose class_levels array has `level` entries; the
// level-matching row carries classLevelData (the component reads the row BY
// LEVEL — #18 find idiom), so fixtures exercise real class-level data rather
// than index-juggling spread acrobatics inside each test.
function fighterStats(level, classLevelData = {}, options = {}) {
  const { rules = '5e', major = {}, subclass = {}, fightingStyles = [], trackedResources } = options;
  const class_levels = Array.from({ length: level }, (_, i) =>
    i === level - 1 ? { level, ...classLevelData } : { level: i + 1 }
  );
  return buildPlayerStats({
    level,
    rules,
    ...(trackedResources ? { _trackedResources: trackedResources } : {}),
    class: { name: 'Fighter', major, subclass, class_levels, fightingStyles },
  });
}

const FIGHTING_STYLE_CATALOG = [
  { name: 'Unarmed Fighting', description: 'UNARMED_POPUP_DESC' },
  { name: 'Interception', description: 'INTERCEPTION_POPUP_DESC' },
];

function renderFighter(playerStats) {
  render(<CharClassFeatures playerStats={playerStats} campaignName="test-campaign" />);
  return screen.getByTestId('char-class-fighter');
}

describe('FighterFeatures', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    runtimeState.useRuntimeValue.mockImplementation(() => undefined);
    dataLoader.loadFightingStyles.mockResolvedValue([]);
  });

  it.each([
    ['class_levels is missing', null],
    ['class_levels is shorter than the character level', [{ level: 1 }, { level: 2 }]],
  ])('renders nothing when %s', (_label, class_levels) => {
    const stats = buildPlayerStats({
      level: 5,
      class: { name: 'Fighter', major: {}, subclass: {}, class_levels, fightingStyles: [] },
    });
    render(<CharClassFeatures playerStats={stats} campaignName="test-campaign" />);
    expect(screen.queryByTestId('char-class-fighter')).not.toBeInTheDocument();
  });

  // Action surge: 5e reads class_specific.action_surges, 2024 derives from
  // level (thresholds at 2 and 17). One table pins both rulesets' branches;
  // the 5e absent-class_specific refusal face is pinned loudly by the
  // "#18 loud gate" test below (same display + console.error assertions).
  it.each([
    ['5e reads class_specific.action_surges', '5e', 2, { class_specific: { action_surges: 2 } }, 2],
    ['2024 level below 2 has no surge', '2024', 1, {}, 0],
    ['2024 level 2 grants one surge', '2024', 2, {}, 1],
    ['2024 level 17 grants two surges', '2024', 17, {}, 2],
  ])('%s', (_label, rules, level, classLevelData, max) => {
    renderFighter(fighterStats(level, classLevelData, { rules }));
    expect(screen.getByTestId('tracked-resource-actionSurgeUses'))
      .toHaveTextContent(`Action Surge Uses: ${max}/${max}`);
  });

  // fix bug-5e-fighter-extra-attacks-second-wind-zeroed: 2024 reads the
  // top-level extra_attacks column; the 5e table nests it under
  // class_specific — a top-level-only read zeroed every 5e Fighter.
  // (The absent-column refusal face is pinned by the "#18 loud gate" test
  // below — same display assertion plus the loud console.error check.)
  it.each([
    ['2024 reads classLevel.extra_attacks', '2024', 5, { extra_attacks: 2 }, 2],
    ['5e reads classLevel.class_specific.extra_attacks', '5e', 5, { class_specific: { extra_attacks: 2 } }, 2],
    ['5e ignores the 2024-only top-level column', '5e', 5, { extra_attacks: 2 }, 0],
  ])('extra attacks: %s', (_label, rules, level, classLevelData, expected) => {
    const section = renderFighter(fighterStats(level, classLevelData, { rules }));
    expect(section.textContent).toContain(`Extra Attacks: ${expected}`);
  });

  // #18 loud gate: an absent authored field on a FOUND row is a corrupt row,
  // not a grant — loud console.error + honest 0 (the display face is unchanged).
  it('refuses loudly when the 5e level row authors no class_specific fields', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const section = renderFighter(fighterStats(2, {}, { rules: '5e' }));
    expect(section.textContent).toContain('Extra Attacks: 0');
    expect(screen.getByTestId('tracked-resource-actionSurgeUses')).toHaveTextContent('Action Surge Uses: 0/0');
    expect(errSpy.mock.calls.filter(c => String(c[0]).includes('[CharClassFeatures] Refusing'))).toHaveLength(2);
    errSpy.mockRestore();
  });

  it('reads the level-matching row wherever it sits in a sparse ladder (#18: find-by-level, not positional index)', () => {
    const stats = buildPlayerStats({
      level: 5,
      rules: '5e',
      class: {
        name: 'Fighter',
        major: {},
        subclass: {},
        fightingStyles: [],
        class_levels: [
          { level: 3 },
          { level: 5, class_specific: { action_surges: 1, extra_attacks: 1 } },
        ],
      },
    });
    const section = renderFighter(stats);
    expect(section.textContent).toContain('Extra Attacks: 1');
    expect(screen.getByTestId('tracked-resource-actionSurgeUses')).toHaveTextContent('Action Surge Uses: 1/1');
  });

  // The full derivation table (both rulesets, no-row fallback, non-Fighter)
  // is owned by trackedResources.secondWind.test.js. Here only the wiring is
  // at stake: the secondWindUses row must render computeSecondWindMax. The
  // strongest case is the bug regression — a 5e Fighter whose class_specific
  // rows carry action_surges/extra_attacks but no second_wind must show the
  // canonical one use, never the dead 0/0 row.
  it('wires secondWindUses to one 5e use even when class_specific rows lack a second_wind column', () => {
    renderFighter(fighterStats(18, { class_specific: { action_surges: 2, extra_attacks: 2 } }));
    expect(screen.getByTestId('tracked-resource-secondWindUses'))
      .toHaveTextContent('Second Wind: 1/1');
  });

  it('renders the mastery value and opens the mastery modal when clicked', () => {
    // weapon_mastery is a NUMBER on disk (2024 classes.json — Fighter L5
    // authors 4) and every consumer reads it as a count (classRules2024
    // getWeaponMastery, WeaponKindMasteryModal maxKinds) — the display must
    // render the authored number, never a fabricated string name.
    const section = renderFighter(fighterStats(5, { weapon_mastery: 4 }));
    expect(section.textContent).toContain('Weapon Mastery: 4');
    expect(screen.queryByText('WeaponKindMasteryModal')).not.toBeInTheDocument();

    fireEvent.click(screen.getByText('4'));

    expect(screen.getByText('WeaponKindMasteryModal')).toBeInTheDocument();
  });

  describe('energy system', () => {
    const energy = { required_major: 'Psi Warrior', energy_die_num: 4, energy_die_type: 6 };

    it.each([
      ['major', { major: { name: 'Psi Warrior' } }],
      ['subclass fallback', { subclass: { name: 'Psi Warrior' } }],
    ])('renders energy dice when required_major matches the %s name', (_label, majorOptions) => {
      const section = renderFighter(fighterStats(5, { energy }, majorOptions));
      expect(screen.getByTestId('tracked-resource-psionicEnergy'))
        .toHaveTextContent('Energy Dice: 4/4');
      expect(section.textContent).toContain('Energy Die Type: d6');
    });

    it.each([
      ['required_major names a different major', { major: { name: 'Battle Master' } }],
      ['no major or subclass is set', {}],
    ])('omits energy dice when %s', (_label, majorOptions) => {
      const section = renderFighter(fighterStats(5, { energy }, majorOptions));
      expect(screen.queryByTestId('tracked-resource-psionicEnergy')).not.toBeInTheDocument();
      expect(section.textContent).not.toContain('Energy Die Type');
    });

    // #18 family (index-read census SOURCE BUGS #1): the section renders only
    // behind the hasEnergy gate, so an energy row that authors no
    // energy_die_num is a CORRUPT row — loud refusal + honest 0 (the display
    // face is unchanged; the silence is removed).
    it('refuses loudly and shows 0 when the energy row authors no energy_die_num', () => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const corruptEnergy = { required_major: 'Psi Warrior', energy_die_type: 6 };
      const section = renderFighter(fighterStats(5, { energy: corruptEnergy }, { major: { name: 'Psi Warrior' } }));
      expect(screen.getByTestId('tracked-resource-psionicEnergy'))
        .toHaveTextContent('Energy Dice: 0/0');
      expect(section.textContent).toContain('Energy Die Type: d6');
      expect(errSpy.mock.calls.filter(c => String(c[0]).includes('Refusing Energy Dice'))).toHaveLength(1);
      errSpy.mockRestore();
    });

    // #23 die-TYPE sibling (Class C family extension, charter B4-1): an energy
    // row that authors no/corrupt energy_die_type is a CORRUPT row (the disk
    // census authors the field on all 36 2024 energy rows) — loud refusal +
    // the honest 'unavailable' face, never the literal `dundefined` the raw
    // `d{energy_die_type}` render emitted. energy_die_num stays VALID here so
    // the count guard stays silent — the two refusals are independent.
    it.each([
      ['the key is absent', { required_major: 'Psi Warrior', energy_die_num: 4 }],
      ['the value is null', { required_major: 'Psi Warrior', energy_die_num: 4, energy_die_type: null }],
      ['the value is a non-numeric string', { required_major: 'Psi Warrior', energy_die_num: 4, energy_die_type: 'd12' }],
      ['the value is zero', { required_major: 'Psi Warrior', energy_die_num: 4, energy_die_type: 0 }],
    ])('refuses loudly and shows unavailable when energy_die_type is %s', (_label, corruptEnergy) => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const section = renderFighter(fighterStats(5, { energy: corruptEnergy }, { major: { name: 'Psi Warrior' } }));
      expect(section.textContent).toContain('Energy Die Type: unavailable');
      expect(section.textContent).not.toContain('dundefined');
      expect(screen.getByTestId('tracked-resource-psionicEnergy'))
        .toHaveTextContent('Energy Dice: 4/4');
      expect(errSpy.mock.calls.filter(c => String(c[0]).includes('Refusing Energy Die Type'))).toHaveLength(1);
      expect(errSpy.mock.calls.filter(c => String(c[0]).includes('Refusing Energy Dice'))).toHaveLength(0);
      errSpy.mockRestore();
    });

    // The rule-defined-absent face (major set, but the class row authors no
    // energy block at all — the lv1-2 shape) is an honest absence the gate
    // handles: no section, no Energy text AND no loud error — never spam a
    // legitimate character.
    it('stays silent when the character rule-definitely has no energy row', () => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const section = renderFighter(fighterStats(5, {}, { major: { name: 'Psi Warrior' } }));
      expect(screen.queryByTestId('tracked-resource-psionicEnergy')).not.toBeInTheDocument();
      expect(section.textContent).not.toContain('Energy');
      expect(errSpy.mock.calls.filter(c => String(c[0]).includes('Refusing Energy Dice'))).toHaveLength(0);
      expect(errSpy.mock.calls.filter(c => String(c[0]).includes('Refusing Energy Die Type'))).toHaveLength(0);
      errSpy.mockRestore();
    });
  });

  describe('fighting styles', () => {
    // The empty-array case pins that only a null fightingStyles renders the
    // "N/A" placeholder — an empty list must not become one.
    it.each([
      ['two styles as a comma list', ['Defense', 'Great Weapon Fighting'], 'Defense, Great Weapon Fighting'],
      ['null styles as N/A', null, 'N/A'],
      ['an empty list renders no styles and no N/A', [], ''],
    ])('renders %s', (_label, styles, expected) => {
      const section = renderFighter(fighterStats(2, {}, { fightingStyles: styles }));
      expect(section.textContent).toContain(`Fighting Styles: ${expected}`);
      if (expected !== 'N/A') {
        expect(section.textContent).not.toContain('N/A');
      }
    });
  });

  describe('fighting style badge popup (bug-CLA-005 collateral)', () => {
    it('opens the clicked style\'s description and dismisses on popup click', async () => {
      dataLoader.loadFightingStyles.mockResolvedValue(FIGHTING_STYLE_CATALOG);
      renderFighter(fighterStats(18, {}, { fightingStyles: ['Unarmed Fighting', 'Interception'] }));
      await act(async () => {});

      fireEvent.click(screen.getByText('Unarmed Fighting'));

      expect(screen.getByText('UNARMED_POPUP_DESC')).toBeInTheDocument();
      expect(screen.getByText('click to dismiss')).toBeInTheDocument();
      // Only the clicked style pops up — the other badge must not leak content.
      expect(screen.queryByText('INTERCEPTION_POPUP_DESC')).not.toBeInTheDocument();

      fireEvent.click(screen.getByText('UNARMED_POPUP_DESC'));

      expect(screen.queryByText('UNARMED_POPUP_DESC')).not.toBeInTheDocument();
      expect(screen.queryByText('click to dismiss')).not.toBeInTheDocument();
    });

    it('ignores badge clicks when the style catalog has no entry for it', async () => {
      dataLoader.loadFightingStyles.mockResolvedValue([{ name: 'Defense', description: 'DEFENSE_DESC' }]);
      renderFighter(fighterStats(18, {}, { fightingStyles: ['Unarmed Fighting'] }));
      await act(async () => {});

      fireEvent.click(screen.getByText('Unarmed Fighting'));

      expect(screen.queryByText('click to dismiss')).not.toBeInTheDocument();
    });
  });

  describe('superiority dice', () => {
    const battleMaster = { major: { name: 'Battle Master' } };

    // One table pins Battle Master die-type tier boundaries (d8 → d10 at 10,
    // d12 at 18) alongside the max wired from _trackedResources.
    it.each([
      [3, 8, 4],
      [10, 10, 5],
      [18, 12, 7],
    ])('Battle Master at level %i shows d%i with tracked max', (level, dieType, max) => {
      const section = renderFighter(fighterStats(level, {}, {
        ...battleMaster,
        trackedResources: { superiorityDice: { max } },
      }));
      expect(screen.getByTestId('tracked-resource-superiorityDice'))
        .toHaveTextContent(`Superiority Dice: ${max}/${max}`);
      expect(section.textContent).toContain(`Superiority Die: d${dieType}`);
    });

    it('grants d6 superiority dice to any fighter with the Superior Technique style', () => {
      const section = renderFighter(fighterStats(1, {}, {
        fightingStyles: ['Superior Technique'],
        trackedResources: { superiorityDice: { max: 1 } },
      }));
      expect(screen.getByTestId('tracked-resource-superiorityDice'))
        .toHaveTextContent('Superiority Dice: 1/1');
      expect(section.textContent).toContain('Superiority Die: d6');
    });

    it('omits superiority dice for a plain fighter', () => {
      const section = renderFighter(fighterStats(5, {}, { fightingStyles: ['Defense'] }));
      expect(screen.queryByTestId('tracked-resource-superiorityDice')).not.toBeInTheDocument();
      expect(section.textContent).not.toContain('Superiority');
    });
  });
});
