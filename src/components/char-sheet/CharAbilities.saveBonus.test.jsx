// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
/**
 * CharAbilities — saveBonusExpression TAGGED-TOKEN lane (owner ruling
 * 2026-12-18 SESSION 25 Wave 6): value folding (numeric tokens +
 * wisdom_modifier resolution against the WIS bonus), the #477 chip gates
 * (truthy numeric tokens chip their TRUE source; zero and expression tokens
 * chip nothing), and the AUTO FAIL interaction (only the listed save flips
 * while the others keep folding and rolling).
 *
 * Owned by sibling lanes (do NOT re-add here):
 * - saveBonusScope: per-token `abilities` scope, unscoped-bond fold into all
 *   saves, chip lane ability-blindness, fold → roll value.
 * - conditionEffects: exhaustion penalty on saves, (Adv) suffixes.
 * - missingCoverage: null saveBonusExpression, saveModifiers tooltip sources
 *   in isolation.
 * - roll-chip-labels: AUTO FAIL text flip, label stability, no-roll guard.
 * - clickHandlers: save roll context matrix, base save roll value.
 */
import { render, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import CharAbilities from './CharAbilities';

// Stable roll mock (missingCoverage pattern) — direct assertions instead of
// per-render vi.mocked(...).mock.results[0] lookups.
const { rollSavingThrow } = vi.hoisted(() => ({ rollSavingThrow: vi.fn() }));

vi.mock('../../hooks/combat/useLoggedDiceRoll.js', () => ({
  default: vi.fn(() => ({
    popupHtml: null,
    setPopupHtml: vi.fn(),
    rollAbilityCheck: vi.fn(),
    rollSavingThrow,
    rollSkillCheck: vi.fn(),
  })),
}));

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

describe('CharAbilities saveBonusExpression tagged-token lane', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockStore.clear();
  });

  describe('save column value folding', () => {
    it.each([
      {
        name: 'folds numeric and wisdom_modifier tokens across every save, resolving wisdom_modifier against the WIS bonus',
        tokens: [{ source: 'Test Feature', expression: '2' }, { source: 'Test Feature', expression: 'wisdom_modifier' }],
        wisBonus: 5,
        expected: ['+13', '+11', '+10', '+7', '+11', '+9'],
      },
      {
        // A negative modifier must fold as a reduction — a positive-only guard
        // on the WIS bonus would pass the positive case and silently fail here.
        name: 'folds a negative wisdom modifier as a reduction',
        tokens: [{ source: 'Test Feature', expression: '3' }, { source: 'Test Feature', expression: 'wisdom_modifier' }],
        wisBonus: -1,
        expected: ['+8', '+6', '+5', '+2', '+6', '+4'],
      },
    ])('$name', ({ tokens, wisBonus, expected }) => {
      const { container } = render(
        <CharAbilities
          {...defaultProps}
          playerStats={statsWithWisdomBonus(wisBonus)}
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

  it('flips ONLY the listed save to AUTO FAIL while the others fold the bonus and still roll it', () => {
    // The no-roll guard on the failed cell itself is owned by
    // roll-chip-labels; this lane pins the interaction: the flag stays scoped
    // to the listed save, and the fold still reaches a surviving save's roll
    // value (a guard that leaked — e.g. blocking EVERY save — fails the DEX
    // press here and nowhere else).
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
    fireEvent.click(getSaveCells(container)[1]);
    expect(rollSavingThrow).toHaveBeenCalledWith('Dexterity', 6, expect.any(Object));
  });
});