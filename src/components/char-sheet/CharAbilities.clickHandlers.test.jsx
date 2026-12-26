// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
/**
 * CharAbilities — click → roll contract (owner lane).
 * Owns the clicked-cell roll contract: which bonus reaches each roll fn
 * (exhaustion-penalized; at-rest baselines live in roll-chip-labels), the
 * ability-description popup, check-replacement stamping (strCheckReplace /
 * wisCheckReplace), and exactly what context makeCheckContext / makeSaveContext
 * stamp (or omit).
 *
 * Exact-match assertions pin BOTH presence and absence of context keys, so
 * one parameterized row replaces a per-flag test without losing signal.
 * Check/save cells are pressed by accessible name — stable across bonus text,
 * '(Adv)' suffixes and the exhaustion penalty; skill cells carry no label and
 * are pressed by their unique "Name (+N)" text.
 *
 * Covered by sibling lanes (do NOT re-add here):
 * - roll-chip-labels: chip accessible-name routing and rest-state press
 *   baselines (STR check / WIS save at penalty 0, with times(1) + negatives).
 * - missingCoverage: the at-rest skill-click bonus (+8), modifier stacking
 *   order, bardicInspirationDie stamping, luckyDisadvantageActive prop,
 *   advantage tooltip sources.
 * - saveBonus: saveBonusExpression parsing (owns the AUTO FAIL click guard).
 * - event-context / contextFeatures: `internal-skill-check` event routing
 *   (owns the wisCheckReplace floor via EVENTS, Powerful Build, strSaveReplace).
 * - conditionEffects / display-save / rendering: display-only suffixes and
 *   AUTO FAIL text. reliableTalent (CLA-291) / psiBolsteredKnack (CLA-270)
 *   own their click-lane gates.
 */
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import CharAbilities from './CharAbilities';

// Stable roll interface shared across renders — avoids brittle per-render mock.results[0] lookups.
const mockRoll = {
  setPopupHtml: vi.fn(),
  rollAbilityCheck: vi.fn(),
  rollSavingThrow: vi.fn(),
  rollSkillCheck: vi.fn(),
};

vi.mock('../../hooks/combat/useLoggedDiceRoll.js', () => ({
  default: vi.fn(() => mockRoll),
}));

vi.mock('../../hooks/combat/DiceRollContext.js', () => ({
  useDiceRollPopup: vi.fn(() => mockRoll),
}));

vi.mock('../../services/ui/dataLoader.js', () => ({
  loadEquipment: vi.fn(() => Promise.resolve([])),
}));

// CharAbilities.jsx and conditionEffects.js (its transitive graph) read the
// runtime store ONLY through getRuntimeValue — the mock keeps that one lane.
const mockStore = new Map();
vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn((key, prop) => mockStore.get(`${key}:${prop}`) ?? null),
}));

const mockAllAbilityScores = [
  { full_name: 'Strength', description: 'STR desc' },
  { full_name: 'Dexterity', description: 'DEX desc' },
  { full_name: 'Constitution', description: 'CON desc' },
  { full_name: 'Intelligence', description: 'INT desc' },
  { full_name: 'Wisdom', description: 'WIS desc' },
  { full_name: 'Charisma', description: 'CHA desc' },
];

function createPlayerStats(overrides = {}) {
  return {
    name: 'Test Fighter',
    level: 5,
    abilities: [
      { name: 'Strength', bonus: 4, save: 6, totalScore: 14, skills: [{ name: 'Athletics', bonus: 8 }] },
      { name: 'Dexterity', bonus: 2, save: 4, totalScore: 12, skills: [{ name: 'Acrobatics', bonus: 6 }] },
      { name: 'Constitution', bonus: 1, save: 3, totalScore: 11, skills: [] },
      { name: 'Intelligence', bonus: 0, save: 0, totalScore: 10, skills: [{ name: 'Arcana', bonus: 2 }] },
      { name: 'Wisdom', bonus: -1, save: 1, totalScore: 9, skills: [{ name: 'Perception', bonus: 3 }] },
      { name: 'Charisma', bonus: 0, save: 2, totalScore: 10, skills: [] },
    ],
    skillProficiencies: ['Athletics', 'Arcana'],
    automation: { primalKnowledge: ['Athletics'], passives: [] },
    expertise: [],
    ...overrides,
  };
}

function renderAbilities({ conditionEffects = {}, playerStats = createPlayerStats(), exhaustionPenalty = 0 } = {}) {
  return render(
    <CharAbilities
      allAbilityScores={mockAllAbilityScores}
      playerStats={playerStats}
      campaignName="test-campaign"
      exhaustionPenalty={exhaustionPenalty}
      conditionEffects={conditionEffects}
      isRaging={false}
    />
  );
}

// Accessible-name presses for the Strength check/save cells (aria-labels are
// penalty- and suffix-independent; the roll-chip-labels lane owns their census).
const pressStrCheck = () => fireEvent.click(screen.getByLabelText('Strength ability check'));
const pressStrSave = () => fireEvent.click(screen.getByLabelText('Strength saving throw'));

beforeEach(() => {
  vi.clearAllMocks();
  mockStore.clear();
});

describe('clicked cells roll the displayed value', () => {
  it('clicking an ability name opens its description popup', () => {
    renderAbilities();
    fireEvent.click(screen.getByText('Strength'));
    expect(mockRoll.setPopupHtml).toHaveBeenCalledTimes(1);
    expect(mockRoll.setPopupHtml).toHaveBeenCalledWith(expect.stringContaining('STR desc'));
    // The popup is ability-specific: no other ability's description rides along.
    expect(mockRoll.setPopupHtml).not.toHaveBeenCalledWith(expect.stringContaining('DEX desc'));
  });

  it('clicked cells roll the exhaustion-penalized displayed value', () => {
    // Displayed cells read 4−2 / 6−2 / 8−2; the roll fns must receive the same
    // penalized numbers (the click handlers subtract the penalty themselves).
    renderAbilities({ exhaustionPenalty: 2 });
    pressStrCheck();
    expect(mockRoll.rollAbilityCheck).toHaveBeenCalledWith('Strength', 2, {});
    pressStrSave();
    expect(mockRoll.rollSavingThrow).toHaveBeenCalledWith('Strength', 4, {});
    fireEvent.click(screen.getByText('Athletics (+6)'));
    expect(mockRoll.rollSkillCheck).toHaveBeenCalledWith('Athletics', 6, {});
  });
});

describe('makeCheckContext stamps feature flags exactly', () => {
  // All condition-effect feature flags active at once: one exact-match pins
  // every flag's presence, its renamed keys, and the absence of spurious ones.
  it('stamps every check feature flag onto the ability-check context', () => {
    renderAbilities({
      conditionEffects: {
        strokeOfLuck: true,
        luckyAdvantage: true,
        luckyDisadvantage: true,
        d20Floor10: true,
        tacticalMind: true,
        tacticalMindBonus: 5,
        autoRerollForChecks: true,
        autoRerollCondition: 'roll_equals_1',
        darkOnesLuck: true,
      },
    });
    pressStrCheck();
    expect(mockRoll.rollAbilityCheck).toHaveBeenCalledWith('Strength', 4, {
      strokeOfLuck: true,
      luckyAdvantage: true,
      luckyAdvantageType: 'advantage',
      luckyDisadvantage: true,
      luckyDisadvantageType: 'disadvantage',
      d20Floor10: true,
      tacticalMind: true,
      tacticalMindBonus: 5,
      autoReroll: true,
      autoRerollCondition: 'roll_equals_1',
      autoRerollBonus: null,
      darkOnesLuck: true,
    });
  });

  it('stamps strCheckReplace with the Strength score alongside forcedMode disadvantage', () => {
    renderAbilities({
      conditionEffects: { strCheckReplace: true, abilityCheckDisadvantage: true },
    });
    pressStrCheck();
    expect(mockRoll.rollAbilityCheck).toHaveBeenCalledWith('Strength', 4, {
      forcedMode: 'disadvantage',
      strCheckReplace: true,
      strScore: 14,
    });
  });

  it('clicking the Charisma bonus rolls the wisCheckReplace-replaced bonus with the replacement context', () => {
    // Wisdom +3 → the Charisma check rolls max(1, 3) = 3 (never the raw 0),
    // stamped with the replacement keys — the click face of the floor the
    // event lane pins, proving display and roll agree on the replaced bonus.
    const stats = createPlayerStats();
    stats.abilities = stats.abilities.map(a => (a.name === 'Wisdom' ? { ...a, bonus: 3 } : a));
    renderAbilities({ playerStats: stats, conditionEffects: { wisCheckReplace: true } });
    fireEvent.click(screen.getByLabelText('Charisma ability check'));
    expect(mockRoll.rollAbilityCheck).toHaveBeenCalledWith('Charisma', 3, {
      wisCheckReplace: true,
      wisCheckMinBonus: 3,
    });
  });
});

describe('makeCheckContext forcedMode resolution', () => {
  const cases = [
    {
      name: 'advantage from abilityCheckAdvantageAbilities matching STR',
      conditionEffects: { abilityCheckAdvantageAbilities: ['STR'] },
      context: { forcedMode: 'advantage' },
    },
    {
      name: 'advantage from abilityCheckAdvantage scoped to the matching ability name',
      conditionEffects: { abilityCheckAdvantage: true, abilityCheckAdvantageSkill: 'Strength' },
      context: { forcedMode: 'advantage' },
    },
    {
      name: 'unscoped abilityCheckAdvantage cancels abilityCheckDisadvantage',
      conditionEffects: { abilityCheckDisadvantage: true, abilityCheckAdvantage: true },
      context: {},
    },
    {
      name: 'strCheckDisadvantage survives and merges with strokeOfLuck',
      conditionEffects: { strCheckDisadvantage: true, strokeOfLuck: true },
      context: { forcedMode: 'disadvantage', strokeOfLuck: true },
    },
  ];

  for (const { name, conditionEffects, context } of cases) {
    it(`clicking the STR bonus resolves forcedMode: ${name}`, () => {
      renderAbilities({ conditionEffects });
      pressStrCheck();
      expect(mockRoll.rollAbilityCheck).toHaveBeenCalledWith('Strength', 4, context);
    });
  }
});

describe('makeSaveContext stamping', () => {
  // Expected contexts list ONLY meaningful keys: a missing key and an
  // undefined-valued key are the same assertion (toEqual semantics), so the
  // base { forcedMode, autoFail } shape is never re-pinned key-by-key.
  const cases = [
    {
      name: 'saveDisadvantage forces disadvantage and merges with strokeOfLuck',
      conditionEffects: { saveDisadvantage: ['str'], strokeOfLuck: true },
      context: { forcedMode: 'disadvantage', strokeOfLuck: true },
    },
    {
      name: 'saveAdvantageCount forces advantage',
      conditionEffects: { saveAdvantageCount: 2 },
      context: { forcedMode: 'advantage' },
    },
    {
      name: 'saveAdvantageAbilities forces advantage for the listed ability',
      conditionEffects: { saveAdvantageAbilities: ['STR'] },
      context: { forcedMode: 'advantage' },
    },
    // Retired (owner ruling 2026-12-19 Q1): 'restoreBalance normalizes the roll
    // mode' pinned the deleted dead-counter leg in resolveSaveForcedMode (flag
    // true → forcedMode 'normal'). The counter-free face it covered — no
    // disadvantage/advantage source leaves the save unforced — is pinned by
    // 'saveDisadvantage scoped to another ability leaves STR unforced' below.
    {
      name: 'autoReroll claims the single feature-extra slot, excluding later builders',
      conditionEffects: {
        autoRerollForSaves: true,
        autoRerollCondition: 'frightened',
        autoRerollBonus: 3,
        strokeOfLuck: true,
        d20Floor10: true,
      },
      context: {
        autoReroll: true,
        autoRerollCondition: 'frightened',
        autoRerollBonus: 3,
      },
    },
    {
      name: 'saveDisadvantage scoped to another ability leaves STR unforced',
      conditionEffects: { saveDisadvantage: ['dex'] },
      context: {},
    },
  ];

  for (const { name, conditionEffects, context } of cases) {
    it(name, () => {
      renderAbilities({ conditionEffects });
      pressStrSave();
      expect(mockRoll.rollSavingThrow).toHaveBeenCalledWith('Strength', 6, context);
    });
  }
});