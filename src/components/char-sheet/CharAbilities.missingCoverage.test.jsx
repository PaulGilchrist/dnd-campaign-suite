// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
/**
 * CharAbilities — modifier-stacking & runtime-store roll lane.
 * Owns behaviors no sibling lane covers:
 * - flat skill bonuses (JoAT half-proficiency / passWithoutTrace) stacking
 *   ADDITIVELY with the exhaustion penalty — exhaustion subtracted exactly
 *   once, per-modifier gates (proficient / Stealth-only) holding under it
 *   (siblings own each modifier in isolation, without exhaustion).
 * - bardicInspirationDie stamped onto ability/skill/save rolls from the runtime store
 *   (absence when the store is empty is pinned by clickHandlers' bare-{} assertions).
 * - the `luckyDisadvantageActive` PROP (clickHandlers only covers ce.luckyDisadvantage).
 * - getSaveAdvantageSource tooltip SOURCES (top-level precedence, computedStats
 *   fallback, bare default, non-spell source list — saveBonus owns Warding
 *   Bond tooltips).
 *
 * Covered by sibling lanes (do NOT re-add here):
 * - clickHandlers: click → roll calls incl. empty-context deep-equality, check/save
 *   context matrices, forcedMode priority, base save roll with no saveBonusExpression.
 * - conditionEffects: JoAT / passWithoutTrace / rage (incl. primal skills filed
 *   under Strength, proficiency/expertise/exhaustion) in isolation and combined.
 * - saveBonus: saveBonusExpression parsing, wisdom_modifier, per-token scope.
 * - event-context / contextFeatures: `internal-skill-check` event routing.
 * - reliableTalent (CLA-291) / psiBolsteredKnack (CLA-270): proficiency gates.
 * - toolEntries / display-save / rendering: tools, (Expert) suffix, baseline layout.
 */
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import CharAbilities from './CharAbilities';

// Stable roll interface shared across renders (psiBolsteredKnack pattern) —
// avoids brittle per-render mock.results[0] lookups.
const mockRoll = {
  popupHtml: null,
  setPopupHtml: vi.fn(),
  rollAbilityCheck: vi.fn(),
  rollSavingThrow: vi.fn(),
  rollSkillCheck: vi.fn(),
};

vi.mock('../../hooks/combat/useLoggedDiceRoll.js', () => ({
  default: vi.fn(() => mockRoll),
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

// Fixture chosen so queried cell texts are unique across the grid:
// bonus column {+4,+2,+1,+0,-1,+0}, save column {+6,+5,+3,+0,+7,+2}.
function createPlayerStats(overrides = {}) {
  const level = overrides.level || 5;
  return {
    name: 'Test Fighter',
    level,
    proficiency: Math.floor((level - 1) / 4 + 2), // THEME 2.5: trunk PB derived from the effective level
    abilities: [
      { name: 'Strength', bonus: 4, save: 6, totalScore: 14, skills: [{ name: 'Athletics', bonus: 8 }] },
      { name: 'Dexterity', bonus: 2, save: 5, totalScore: 12, skills: [{ name: 'Acrobatics', bonus: 2 }, { name: 'Stealth', bonus: 6 }] },
      { name: 'Constitution', bonus: 1, save: 3, totalScore: 11, skills: [] },
      { name: 'Intelligence', bonus: 0, save: 0, totalScore: 10, skills: [{ name: 'Arcana', bonus: 2 }] },
      { name: 'Wisdom', bonus: -1, save: 7, totalScore: 8, skills: [{ name: 'Perception', bonus: 3 }] },
      { name: 'Charisma', bonus: 0, save: 2, totalScore: 10, skills: [] },
    ],
    skillProficiencies: ['Athletics', 'Arcana'],
    automation: { primalKnowledge: [], passives: [] },
    expertise: [],
    ...overrides,
  };
}

function renderAbilities({ stats, exhaustionPenalty = 0, conditionEffects = {}, isRaging = false, luckyDisadvantageActive } = {}) {
  return render(
    <CharAbilities
      allAbilityScores={mockAllAbilityScores}
      playerStats={stats || createPlayerStats()}
      campaignName="test-campaign"
      exhaustionPenalty={exhaustionPenalty}
      conditionEffects={conditionEffects}
      isRaging={isRaging}
      luckyDisadvantageActive={luckyDisadvantageActive}
    />
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mockStore.clear();
});

describe('flat skill bonuses stack additively with the exhaustion penalty', () => {
  // Siblings cover JoAT / passWithoutTrace WITHOUT exhaustion; this lane pins
  // that both flat bonuses land AFTER the exhaustion subtraction (exhaustion
  // is subtracted exactly once, never applied to a flat bonus) and that each
  // modifier's gate still holds underneath: JoAT skips proficient skills,
  // passWithoutTrace applies to Stealth only.
  it('adds JoAT half-proficiency and passWithoutTrace after exhaustion, with their gates intact', () => {
    // level 10 → proficiency 4, JoAT half-proficiency 2
    const stats = createPlayerStats({
      level: 10,
      automation: { primalKnowledge: [], passives: [{ type: 'jack_of_all_trades' }] },
    });
    renderAbilities({ stats, exhaustionPenalty: 1, conditionEffects: { passWithoutTraceBonus: '3' } });
    // Athletics (proficient): 8 − 1 = +7 — JoAT half never added to a proficient skill
    expect(screen.getByText('Athletics (+7)')).toBeInTheDocument();
    // Acrobatics (non-proficient, not Stealth): 2 − 1 + 2 (JoAT) = +3 — no pwt
    expect(screen.getByText('Acrobatics (+3)')).toBeInTheDocument();
    // Stealth (non-proficient): 6 − 1 + 2 (JoAT) + 3 (pwt) = +10 — both flat bonuses stack on top
    expect(screen.getByText('Stealth (+10)')).toBeInTheDocument();
  });
});

describe('bardic inspiration die flows from the runtime store into clicked rolls', () => {
  beforeEach(() => {
    mockStore.set('Test Fighter:bardicInspirationDie', 8);
  });

  // One render, all three stamped roll sites (ability / skill / save cells).
  // Absence of bardic keys on an empty store is pinned by clickHandlers'
  // exact-{} / base-save-context assertions — not re-added here.
  it('stamps bardicInspiration and its die onto ability, skill, and save clicks', () => {
    const { getByText } = renderAbilities();
    const bi = { bardicInspiration: true, bardicInspirationDie: 8 };

    fireEvent.click(getByText('+4'));
    expect(mockRoll.rollAbilityCheck).toHaveBeenCalledWith('Strength', 4, bi);

    fireEvent.click(getByText('Athletics (+8)'));
    expect(mockRoll.rollSkillCheck).toHaveBeenCalledWith('Athletics', 8, bi);

    fireEvent.click(getByText('+6'));
    expect(mockRoll.rollSavingThrow).toHaveBeenCalledWith('Strength', 6, {
      forcedMode: undefined,
      autoFail: undefined,
      ...bi,
    });
  });
});

describe('luckyDisadvantageActive prop', () => {
  // Unique to this lane: the prop (not the conditionEffects field) forcing
  // luck disadvantage onto rolls — check and save context builders.
  it('forces luck disadvantage onto ability-check and save contexts from the prop alone', () => {
    const { getByText } = renderAbilities({ luckyDisadvantageActive: true });

    fireEvent.click(getByText('+4'));
    expect(mockRoll.rollAbilityCheck).toHaveBeenCalledWith('Strength', 4, {
      luckyDisadvantage: true,
      luckyDisadvantageType: 'disadvantage',
    });

    fireEvent.click(getByText('+6'));
    expect(mockRoll.rollSavingThrow).toHaveBeenCalledWith('Strength', 6, {
      forcedMode: undefined,
      autoFail: undefined,
      luckyDisadvantage: true,
    });
  });
});

describe('save advantage tooltip sources', () => {
  // getSaveAdvantageSource tooltip text — saveBonus lane owns Warding Bond.

  it('resolves the spell-resistance tooltip source: top-level wins, then computedStats, then the bare default', () => {
    const computed = [
      { target: 'saving_throw', effect: 'advantage', condition: 'against_spell', source: 'Stale Computed Source' },
    ];
    // Top-level present: its source wins; the stale computedStats entry never shows
    // (exact title proves nothing else joins it either).
    const topRender = renderAbilities({
      stats: createPlayerStats({
        saveModifiers: [
          { target: 'saving_throw', effect: 'advantage', condition: 'against_spell', source: 'Ring of Protection' },
        ],
        computedStats: { saveModifiers: computed },
      }),
      conditionEffects: { saveAdvantage: ['against_spell'] },
    });
    expect(topRender.getByLabelText('Strength saving throw').title).toBe('Ring of Protection');
    topRender.unmount();

    // Top-level absent: same source resolves via the computedStats fallback.
    const fallbackRender = renderAbilities({
      stats: createPlayerStats({
        saveModifiers: undefined,
        computedStats: { saveModifiers: computed },
      }),
      conditionEffects: { saveAdvantage: ['against_spell'] },
    });
    expect(fallbackRender.getByLabelText('Strength saving throw').title).toBe('Stale Computed Source');
    fallbackRender.unmount();

    // No saveModifiers anywhere: the generic default names itself.
    const bare = renderAbilities({
      conditionEffects: { saveAdvantage: ['against_spell'] },
    });
    expect(bare.getByLabelText('Strength saving throw').title).toBe('Spell Resistance');
  });

  it('lists every non-spell advantage source for saveAdvantageCount', () => {
    const stats = createPlayerStats({
      computedStats: {
        saveModifiers: [
          { target: 'saving_throw', effect: 'advantage', condition: 'being_frightened', source: 'Courage Aura' },
          { target: 'saving_throw', effect: 'advantage', condition: 'being_charmed', source: 'Draconic Majesty' },
        ],
      },
    });
    const saveCell = renderAbilities({
      stats,
      conditionEffects: { saveAdvantageCount: 2 },
    }).getByText(/^\+6/);
    expect(saveCell.title).toBe('Courage Aura, Draconic Majesty');
  });
});
