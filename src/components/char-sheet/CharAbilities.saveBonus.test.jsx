// @maintained-by-ai 2026-10-14
import { render, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import CharAbilities from './CharAbilities';
import useLoggedDiceRoll from '../../hooks/combat/useLoggedDiceRoll.js';

vi.mock('../../hooks/combat/useLoggedDiceRoll.js', () => {
  const mockFn = vi.fn(() => ({
    popupHtml: null,
    setPopupHtml: vi.fn(),
    rollAbilityCheck: vi.fn(),
    rollSavingThrow: vi.fn(),
    rollSkillCheck: vi.fn(),
  }));
  return { default: mockFn };
});

vi.mock('../../hooks/combat/DiceRollContext.js', () => ({
  useDiceRollPopup: vi.fn(() => ({ setPopupHtml: vi.fn() })),
}));

vi.mock('../../services/ui/dataLoader.js', () => ({
  loadEquipment: vi.fn(() => Promise.resolve([])),
}));

const mockStore = new Map();
vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
  getStore: vi.fn(() => mockStore),
  useSyncedState: vi.fn(() => [null, vi.fn()]),
  listeners: new Map(),
  getRuntimeValue: vi.fn((key, prop) => mockStore.get(`${key}:${prop}`) ?? null),
  setRuntimeValue: vi.fn(),
  useRuntimeValue: vi.fn((key, prop) => mockStore.get(`${key}:${prop}`) ?? null),
}));

const mockAllAbilityScores = [
  { full_name: 'Strength', description: 'STR desc' },
  { full_name: 'Dexterity', description: 'DEX desc' },
  { full_name: 'Constitution', description: 'CON desc' },
  { full_name: 'Intelligence', description: 'INT desc' },
  { full_name: 'Wisdom', description: 'WIS desc' },
  { full_name: 'Charisma', description: 'CHA desc' },
];

// Base saves: STR +6, DEX +4, CON +3, INT +0, WIS +4, CHA +2
function createPlayerStats(overrides = {}) {
  return {
    name: 'Test Fighter',
    level: 5,
    abilities: [
      { name: 'Strength', bonus: 4, save: 6, totalScore: 14, skills: [] },
      { name: 'Dexterity', bonus: 2, save: 4, totalScore: 12, skills: [] },
      { name: 'Constitution', bonus: 1, save: 3, totalScore: 11, skills: [] },
      { name: 'Intelligence', bonus: 0, save: 0, totalScore: 10, skills: [] },
      { name: 'Wisdom', bonus: 2, save: 4, totalScore: 14, skills: [] },
      { name: 'Charisma', bonus: 0, save: 2, totalScore: 10, skills: [] },
    ],
    skillProficiencies: ['Athletics', 'Arcana'],
    automation: { primalKnowledge: [], passives: [] },
    expertise: [],
    ...overrides,
  };
}

const defaultProps = {
  allAbilityScores: mockAllAbilityScores,
  playerStats: createPlayerStats(),
  campaignName: 'test-campaign',
  exhaustionPenalty: 0,
  conditionEffects: {},
  isRaging: false,
  onReroll: vi.fn(),
  onStrokeOfLuck: vi.fn(),
};

function getSaveCells(container) {
  return Array.from(container.querySelectorAll('.abilities > div:nth-child(4)'));
}

function getSaveTexts(container) {
  return getSaveCells(container).map((cell) => cell.textContent);
}

// Overrides the Wisdom modifier (its save stays at the base +4) so expressions
// referencing wisdom_modifier resolve against a known value.
function statsWithWisdomBonus(wisBonus) {
  return createPlayerStats({
    abilities: defaultProps.playerStats.abilities.map((a) =>
      a.name === 'Wisdom' ? { ...a, bonus: wisBonus, totalScore: 18 + wisBonus } : a
    ),
  });
}

function getMocks() {
  return vi.mocked(useLoggedDiceRoll).mock.results[0].value;
}

describe('CharAbilities save bonus rendering', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockStore.clear();
  });

  describe('save column display with saveBonusExpression (tagged tokens)', () => {
    it.each([
      {
        name: 'sums numeric tokens and applies to every ability when saveBonusAbilities is omitted',
        tokens: [{ source: 'Test Feature', expression: '2' }, { source: 'Other Feature', expression: '3' }],
        expected: ['+11', '+9', '+8', '+5', '+9', '+7'],
      },
      {
        name: 'resolves an expression of wisdom_modifier alone',
        tokens: [{ source: 'Test Feature', expression: 'wisdom_modifier' }],
        wisBonus: 5,
        expected: ['+11', '+9', '+8', '+5', '+9', '+7'],
      },
      {
        name: 'sums numeric tokens with wisdom_modifier',
        tokens: [{ source: 'Test Feature', expression: '2' }, { source: 'Test Feature', expression: 'wisdom_modifier' }],
        wisBonus: 4,
        expected: ['+12', '+10', '+9', '+6', '+10', '+8'],
      },
      {
        // #909 fence-gap flip: the WIS restriction now rides on PER-TOKEN scope
        // (each token carries abilities: ['WIS']) instead of the retired flat
        // saveBonusAbilities union gate — same expected array, so the intent
        // (the bonus is restricted to WIS-listed abilities) is preserved.
        name: 'restricts the bonus to abilities listed in the token abilities scope',
        tokens: [
          { source: 'Test Feature', expression: '2', abilities: ['WIS'] },
          { source: 'Test Feature', expression: 'wisdom_modifier', abilities: ['WIS'] },
        ],
        wisBonus: 4,
        expected: ['+6', '+4', '+3', '+0', '+10', '+2'],
      },
      {
        name: 'lets a negative wisdom modifier reduce the bonus without clamping to zero',
        tokens: [{ source: 'Test Feature', expression: '3' }, { source: 'Test Feature', expression: 'wisdom_modifier' }],
        wisBonus: -1,
        expected: ['+8', '+6', '+5', '+2', '+6', '+4'],
      },
      {
        name: 'subtracts the exhaustion penalty after applying the bonus',
        tokens: [{ source: 'Test Feature', expression: '2' }, { source: 'Test Feature', expression: 'wisdom_modifier' }],
        wisBonus: 3,
        exhaustionPenalty: 2,
        expected: ['+9', '+7', '+6', '+3', '+7', '+5'],
      },
    ])('$name', ({ tokens, abilities, wisBonus, exhaustionPenalty = 0, expected }) => {
      const { container } = render(
        <CharAbilities
          {...defaultProps}
          playerStats={wisBonus === undefined ? defaultProps.playerStats : statsWithWisdomBonus(wisBonus)}
          exhaustionPenalty={exhaustionPenalty}
          conditionEffects={{ saveBonusExpression: tokens, saveBonusAbilities: abilities }}
        />
      );
      expect(getSaveTexts(container)).toEqual(expected);
    });
  });

  describe('save tooltip with save bonus (tagged-token sources)', () => {
    it('shows the warding bond bonus in the save tooltip, alone and combined with spell resistance', () => {
      const ce = {
        saveBonusExpression: [{ source: 'Warding Bond', expression: '2' }, { source: 'Racial Shifting', expression: 'wisdom_modifier' }],
        saveBonusAbilities: ['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA'],
      };
      const solo = render(<CharAbilities {...defaultProps} conditionEffects={ce} />);
      // The numeric token chips its TRUE source; the wisdom_modifier token
      // folds into the value but chips nothing (#477 gate preserved).
      expect(getSaveCells(solo.container)[0].title).toBe('+2 [Warding Bond]');
      solo.unmount();

      const stats = createPlayerStats({
        saveModifiers: [
          { target: 'saving_throw', effect: 'advantage', condition: 'against_spell', source: 'Spell Resistance' },
        ],
      });
      const { container } = render(
        <CharAbilities {...defaultProps} playerStats={stats} conditionEffects={{ saveAdvantage: ['against_spell'], ...ce }} />
      );
      const title = getSaveCells(container)[0].title;
      expect(title).toContain('Spell Resistance');
      expect(title).toContain('+2 [Warding Bond]');
    });

    // THE MISLABEL FLIP (owner ruling 2026-12-18 SESSION 25 Wave 6): under the
    // old flat untagged grammar every numeric token rendered [Warding Bond]
    // regardless of source — a feature-sourced token was indistinguishable from
    // a bond. Each token now names its OWN source.
    it("names each token's TRUE source — a feature token never renders as [Warding Bond]", () => {
      const ce = {
        saveBonusExpression: [
          { source: 'Racial Shifting', expression: '2' },
          { source: 'Warding Bond', expression: '1' },
        ],
        saveBonusAbilities: ['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA'],
      };
      const { container } = render(<CharAbilities {...defaultProps} conditionEffects={ce} />);
      expect(getSaveCells(container)[0].title).toBe('+2 [Racial Shifting], +1 [Warding Bond]');
    });

    it("folds a wisdom_modifier token into the value while chipping only the numeric token's source", () => {
      const ce = {
        saveBonusExpression: [
          { source: 'Racial Shifting', expression: 'wisdom_modifier' },
          { source: 'Warding Bond', expression: '1' },
        ],
        saveBonusAbilities: ['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA'],
      };
      const { container } = render(<CharAbilities {...defaultProps} conditionEffects={ce} />);
      // Default fixture WIS bonus 2 → STR 6+1+2=+9, WIS 4+1+2=+7.
      expect(getSaveTexts(container)[0]).toBe('+9');
      expect(getSaveTexts(container)[4]).toBe('+7');
      expect(getSaveCells(container)[0].title).toBe('+1 [Warding Bond]');
    });

    // #477 family idiom (chip face): the warding-bond lane appends ANY truthy
    // saveBonus (negatives included), so the chip must render it too — the old
    // positive-only regex hid the chip while the save-column VALUE already
    // folded the bond (roll/display disagreement). Zero stays hidden (the fold
    // adds nothing).
    it('shows a negative bond chip honestly — a "-3" token lands as "-3 [Warding Bond]" beside the folded value', () => {
      const ce = { saveBonusExpression: [{ source: 'Warding Bond', expression: '-3' }], saveBonusAbilities: ['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA'] };
      const { container } = render(<CharAbilities {...defaultProps} conditionEffects={ce} />);
      // STR save 6 + (-3) — the value lane was already honest post-#477; the
      // chip must agree with it.
      expect(getSaveTexts(container)[0]).toBe('+3');
      expect(getSaveCells(container)[0].title).toBe('-3 [Warding Bond]');
    });

    it('keeps a zero token hidden — no chip for a "0" token', () => {
      const ce = { saveBonusExpression: [{ source: 'Warding Bond', expression: '0' }], saveBonusAbilities: ['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA'] };
      const { container } = render(<CharAbilities {...defaultProps} conditionEffects={ce} />);
      expect(getSaveCells(container)[0].title).not.toContain('Warding Bond');
    });
  });

  describe('auto fail interaction with save bonus', () => {
    it('replaces only the targeted save with AUTO FAIL while other saves keep the bonus', () => {
      const { container } = render(
        <CharAbilities
          {...defaultProps}
          conditionEffects={{ autoFailSaves: ['str'], saveBonusExpression: [{ source: 'Test Feature', expression: '2' }], saveBonusAbilities: ['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA'] }}
        />
      );
      expect(getSaveTexts(container)).toEqual(['AUTO FAIL', '+6', '+5', '+2', '+6', '+4']);
    });
  });

  describe('save roll with bonus', () => {
    it('includes the save bonus in rollSavingThrow for each clicked ability', () => {
      const { container } = render(
        <CharAbilities
          {...defaultProps}
          conditionEffects={{ saveBonusExpression: [{ source: 'Test Feature', expression: '3' }], saveBonusAbilities: ['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA'] }}
        />
      );
      const mockRoll = getMocks().rollSavingThrow;
      fireEvent.click(getSaveCells(container)[0]);
      expect(mockRoll).toHaveBeenCalledWith('Strength', 9, expect.any(Object));
      fireEvent.click(getSaveCells(container)[4]);
      expect(mockRoll).toHaveBeenCalledWith('Wisdom', 7, expect.any(Object));
    });

    it('excludes autoFailSaves abilities from rollSavingThrow even with save bonus, while others still roll', () => {
      const { container } = render(
        <CharAbilities
          {...defaultProps}
          conditionEffects={{ autoFailSaves: ['str'], saveBonusExpression: [{ source: 'Test Feature', expression: '3' }], saveBonusAbilities: ['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA'] }}
        />
      );
      const mockRoll = getMocks().rollSavingThrow;
      fireEvent.click(getSaveCells(container)[0]);
      expect(mockRoll).not.toHaveBeenCalled();
      fireEvent.click(getSaveCells(container)[1]);
      expect(mockRoll).toHaveBeenCalledWith('Dexterity', 7, expect.any(Object));
    });
  });
});
