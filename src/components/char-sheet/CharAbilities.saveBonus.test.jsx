// @maintained-by-ai 2026-12-23
/**
 * CharAbilities — saveBonusExpression TAGGED-TOKEN lane (owner ruling
 * 2026-12-18 SESSION 25 Wave 6): value folding (numeric tokens +
 * wisdom_modifier resolution against the WIS bonus), the #477 chip gates
 * (truthy numeric tokens chip their TRUE source; zero and expression tokens
 * chip nothing), and the AUTO FAIL interaction.
 *
 * Owned by sibling lanes (do NOT re-add here):
 * - saveBonusScope: per-token `abilities` scope, unscoped-bond fold into all
 *   saves, chip lane ability-blindness, roll-side fold.
 * - conditionEffects: AUTO FAIL display, exhaustion penalty, (Adv) suffixes.
 * - missingCoverage: null saveBonusExpression, saveModifiers tooltip sources.
 * - roll-chip-labels / clickHandlers: chip labels, AUTO FAIL no-roll guard,
 *   save roll context matrix.
 */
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

// Base saves: STR +6, DEX +4, CON +3, INT +0, WIS +4, CHA +2.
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
};

function getSaveCells(container) {
  return Array.from(container.querySelectorAll('.abilities > div:nth-child(4)'));
}

function getSaveTexts(container) {
  return getSaveCells(container).map((cell) => cell.textContent);
}

// Overrides the Wisdom modifier (its save stays at the base +4) so
// wisdom_modifier expressions resolve against a known value.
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

describe('CharAbilities saveBonusExpression tagged-token lane', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockStore.clear();
  });

  describe('save column value folding', () => {
    it.each([
      {
        name: 'sums numeric tokens with wisdom_modifier resolved against the WIS bonus across every save',
        tokens: [{ source: 'Test Feature', expression: '2' }, { source: 'Test Feature', expression: 'wisdom_modifier' }],
        wisBonus: 5,
        expected: ['+13', '+11', '+10', '+7', '+11', '+9'],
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
    ])('$name', ({ tokens, wisBonus, exhaustionPenalty = 0, expected }) => {
      const { container } = render(
        <CharAbilities
          {...defaultProps}
          playerStats={statsWithWisdomBonus(wisBonus)}
          exhaustionPenalty={exhaustionPenalty}
          conditionEffects={{ saveBonusExpression: tokens }}
        />
      );
      expect(getSaveTexts(container)).toEqual(expected);
    });
  });

  describe('save tooltip chip gates (#477) and true-source naming (#614 flip)', () => {
    it('chips each numeric token under its TRUE source while a wisdom_modifier token folds into the value but chips nothing', () => {
      // Mislabel flip (owner ruling 2026-12-18): every numeric token names its
      // OWN source — a feature token never renders as [Warding Bond]. The
      // expression token contributes to the value but chips nothing.
      const ce = {
        saveBonusExpression: [
          { source: 'Racial Shifting', expression: 'wisdom_modifier' },
          { source: 'Racial Shifting', expression: '2' },
          { source: 'Warding Bond', expression: '1' },
        ],
      };
      const { container } = render(<CharAbilities {...defaultProps} conditionEffects={ce} />);
      // Default fixture WIS bonus 2: STR 6+2+1+2=+11, WIS 4+2+1+2=+9.
      expect(getSaveTexts(container)[0]).toBe('+11');
      expect(getSaveTexts(container)[4]).toBe('+9');
      expect(getSaveCells(container)[0].title).toBe('+2 [Racial Shifting], +1 [Warding Bond]');
    });

    it('joins the spell-resistance tooltip source with the bonus chip', () => {
      const stats = createPlayerStats({
        saveModifiers: [
          { target: 'saving_throw', effect: 'advantage', condition: 'against_spell', source: 'Spell Resistance' },
        ],
      });
      const { container } = render(
        <CharAbilities
          {...defaultProps}
          playerStats={stats}
          conditionEffects={{
            saveAdvantage: ['against_spell'],
            saveBonusExpression: [
              { source: 'Warding Bond', expression: '2' },
              { source: 'Racial Shifting', expression: 'wisdom_modifier' },
            ],
          }}
        />
      );
      expect(getSaveCells(container)[0].title).toBe('Spell Resistance, +2 [Warding Bond]');
    });

    it('chips a negative token honestly and keeps a zero token hidden', () => {
      // #477 family idiom: the chip lane appends ANY truthy numeric token
      // (negatives included) so the chip agrees with the folded value; a zero
      // token adds nothing and chips nothing.
      const ce = {
        saveBonusExpression: [
          { source: 'Warding Bond', expression: '-3' },
          { source: 'Warding Bond', expression: '0' },
        ],
      };
      const { container } = render(<CharAbilities {...defaultProps} conditionEffects={ce} />);
      // STR 6 + (-3) + 0; exact title proves the zero token left no chip.
      expect(getSaveTexts(container)[0]).toBe('+3');
      expect(getSaveCells(container)[0].title).toBe('-3 [Warding Bond]');
    });
  });

  it('AUTO FAIL saves flip to text and block the roll while other saves keep the bonus', () => {
    const { container } = render(
      <CharAbilities
        {...defaultProps}
        conditionEffects={{
          autoFailSaves: ['str'],
          saveBonusExpression: [{ source: 'Test Feature', expression: '2' }],
        }}
      />
    );
    // STR is auto-failed; every other save folds the +2.
    expect(getSaveTexts(container)).toEqual(['AUTO FAIL', '+6', '+5', '+2', '+6', '+4']);
    const mockRoll = getMocks().rollSavingThrow;
    fireEvent.click(getSaveCells(container)[0]);
    expect(mockRoll).not.toHaveBeenCalled();
    fireEvent.click(getSaveCells(container)[1]);
    expect(mockRoll).toHaveBeenCalledWith('Dexterity', 6, expect.any(Object));
  });
});