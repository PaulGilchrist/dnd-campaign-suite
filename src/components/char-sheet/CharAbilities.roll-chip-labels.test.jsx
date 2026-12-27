// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 20:09:53
/**
 * CharAbilities roll-chip ACCESSIBLE-NAME lane (improvement backlog 2026-11-30
 * run C; trimmed 2026-12-26): the Bonus/Save columns rendered as bare-text `+N`
 * `.clickable` cells, identical by accessible name to the Attacks-table hit
 * chips — every name-scoped locator had to fall back to DOM scoping (a live
 * mis-press landed an INT save). The chips now carry "<Ability> ability check" /
 * "<Ability> saving throw" aria-labels (house precedent: CreatureCard input
 * labels "<Name> <field>").
 *
 * Owned here:
 *   census: every row's check + save chip carries its exact label and its
 *     sign-formatted `+N` text on the SAME cell. The parameterized
 *     getByLabelText IS the census — a missing label fails not-found, a
 *     duplicated label fails multiple-match — so the former structural
 *     "no bare-text chip" scan (row.children[2]/[3] index walk) was redundant
 *     with it and stays removed.
 *   label press routes to the RIGHT roll fn/ability: the penalty-0 rest-state
 *     baselines (Wisdom save / Strength check) with times(1) + cross-type
 *     negatives — delegated here by clickHandlers, which owns penalized and
 *     context-stamped presses instead.
 *   AUTO FAIL save face keeps its label stable while its text flips and never
 *     rolls (the no-roll guard on the failed cell itself; saveBonus owns the
 *     scoped-flip interaction and the surviving save's roll).
 *
 * NOT owned here: roll-context building (conditionEffects/reliableTalent lanes),
 *   skill/tool chip text formatting (display-save), popup wiring (clickHandlers),
 *   baseline column text by position (rendering).
 */
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import CharAbilities from './CharAbilities';

const { rollAbilityCheck, rollSavingThrow, rollSkillCheck } = vi.hoisted(() => ({
  rollAbilityCheck: vi.fn(),
  rollSavingThrow: vi.fn(),
  rollSkillCheck: vi.fn(),
}));

vi.mock('../../hooks/combat/useLoggedDiceRoll.js', () => ({
  default: vi.fn(() => ({
    popupHtml: null,
    setPopupHtml: vi.fn(),
    rollAbilityCheck,
    rollSavingThrow,
    rollSkillCheck,
  })),
}));

vi.mock('../../hooks/combat/DiceRollContext.js', () => ({
  useDiceRollPopup: vi.fn(() => ({ setPopupHtml: vi.fn() })),
}));

vi.mock('../../hooks/combat/useActionPopup.js', () => ({
  buildAbilityDetailHtml: vi.fn(() => () => 'ability detail html'),
}));

vi.mock('../../services/combat/conditions/conditionEffects.js', () => ({
  hasSaveAdvantage: vi.fn(() => false),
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

const ABILITY_ROWS = [
  { name: 'Strength', bonus: 4, save: 6, bonusText: '+4', saveText: '+6' },
  { name: 'Dexterity', bonus: 2, save: 4, bonusText: '+2', saveText: '+4' },
  { name: 'Constitution', bonus: 1, save: 3, bonusText: '+1', saveText: '+3' },
  { name: 'Intelligence', bonus: 0, save: 0, bonusText: '+0', saveText: '+0' },
  { name: 'Wisdom', bonus: -1, save: 1, bonusText: '-1', saveText: '+1' },
  { name: 'Charisma', bonus: 0, save: 2, bonusText: '+0', saveText: '+2' },
];

function createPlayerStats() {
  return {
    name: 'Test Fighter',
    level: 5,
    abilities: ABILITY_ROWS.map(a => ({
      name: a.name,
      bonus: a.bonus,
      save: a.save,
      totalScore: 10,
      skills: [],
    })),
    skillProficiencies: [],
    automation: { primalKnowledge: [], passives: [] },
    expertise: [],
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

describe('CharAbilities roll-chip accessible names', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockStore.clear();
  });

  it.each(ABILITY_ROWS)(
    '$name row: check chip is "<Ability> ability check", save chip is "<Ability> saving throw", text unchanged',
    ({ name, bonusText, saveText }) => {
      render(<CharAbilities {...defaultProps} />);

      const checkChip = screen.getByLabelText(`${name} ability check`);
      const saveChip = screen.getByLabelText(`${name} saving throw`);
      // Visual contract: each label rides the SAME sign-formatted `+N` cell —
      // a label swapped onto the neighbor cell fails these pairings.
      expect(checkChip).toHaveTextContent(bonusText);
      expect(saveChip).toHaveTextContent(saveText);
      expect(checkChip).toHaveClass('clickable');
      expect(saveChip).toHaveClass('clickable');
    },
  );

  it('name-scoped presses route each chip to its own roll fn and ability (penalty-0 baselines)', () => {
    render(<CharAbilities {...defaultProps} />);

    // Save chip: the Wisdom SAVE rolls — identical bare-text names once made a
    // name-scoped press land a different ability's roll.
    fireEvent.click(screen.getByLabelText('Wisdom saving throw'));
    expect(rollSavingThrow).toHaveBeenCalledTimes(1);
    expect(rollSavingThrow).toHaveBeenCalledWith('Wisdom', 1, {});
    expect(rollAbilityCheck).not.toHaveBeenCalled();

    // Check chip: the Strength CHECK rolls; the earlier save press was not re-fired.
    fireEvent.click(screen.getByLabelText('Strength ability check'));
    expect(rollAbilityCheck).toHaveBeenCalledTimes(1);
    expect(rollAbilityCheck).toHaveBeenCalledWith('Strength', 4, {});
    expect(rollSavingThrow).toHaveBeenCalledTimes(1);
  });

  it('AUTO FAIL save face keeps the label stable while the text flips and never rolls', () => {
    render(<CharAbilities {...defaultProps} conditionEffects={{ autoFailSaves: ['wis'] }} />);

    // The label survives the face flip — a name-scoped locator still finds the cell.
    const saveChip = screen.getByLabelText('Wisdom saving throw');
    expect(saveChip).toHaveTextContent('AUTO FAIL');
    fireEvent.click(saveChip);
    expect(rollSavingThrow).not.toHaveBeenCalled();
  });
});