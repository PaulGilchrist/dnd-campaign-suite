// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
/**
 * CharAbilities — event-context roll lane (`internal-skill-check` window event).
 * Verifies the event handler's routing contract and the bonus/context it derives
 * from CURRENT props (exhaustion penalty, wisCheckReplace, peerless athlete),
 * plus the wisCheckReplace charisma-skill DISPLAY this lane uniquely owns.
 *
 * Notes on the handler's contract (CharAbilities.jsx):
 * - `checkType === 'check'` resolves skillName against ABILITIES and sends the
 *   raw ability bonus (wisCheckReplace affects only the ctx: the roller applies
 *   `wisCheckMinBonus` downstream — DiceRollResult.computeWisTotals — that
 *   stamping is what these tests pin).
 * - every other event resolves against the SKILL list (real dispatchers emit
 *   'skill' and 'check' only); a name matching neither rolls nothing.
 * - this lane OWNS ability-check exhaustion recompute and wisCheckReplace
 *   ctx/display.
 *
 * Covered by sibling lanes (do NOT re-add here):
 * - contextFeatures: baseline event routing (skill + ability), exhaustion on
 *   single-mount events, reliableTalent/d20Floor10 ctx on events, malformed
 *   events, checkType-'check'-naming-a-skill (the reverse direction — a
 *   skill-type event naming an ability — is pinned here), unmount teardown,
 *   STR forced-mode clicks, strSaveReplace saves.
 * - clickHandlers: click → roll calls, wisCheckReplace click ctx (replaced
 *   bonus + the same ctx keys), save ctx matrix.
 * - conditionEffects / rendering / saveBonus / toolEntries / missingCoverage: display.
 */
import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import CharAbilities from './CharAbilities';
import useLoggedDiceRoll from '../../hooks/combat/useLoggedDiceRoll.js';

// Stable mock object: every render must hand the component the SAME roll fns,
// otherwise async re-renders (loadEquipment) re-register the event listener
// against fresh mocks and captured mocks go stale.
vi.mock('../../hooks/combat/useLoggedDiceRoll.js', () => {
  const rollMocks = {
    popupHtml: null,
    setPopupHtml: vi.fn(),
    rollAbilityCheck: vi.fn(),
    rollSavingThrow: vi.fn(),
    rollSkillCheck: vi.fn(),
  };
  return { default: vi.fn(() => rollMocks) };
});

vi.mock('../../hooks/combat/DiceRollContext.js', () => ({
  useDiceRollPopup: vi.fn(() => ({ setPopupHtml: vi.fn() })),
}));

vi.mock('../../services/ui/dataLoader.js', () => ({
  loadEquipment: vi.fn(() => Promise.resolve([])),
}));

const mockStore = new Map();
vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
  useSyncedState: vi.fn(() => [null, vi.fn()]),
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

// Per-test fixture factory. `abilityOverrides` patches single abilities by name
// so tests don't re-list all six to tweak one modifier.
function createPlayerStats(overrides = {}) {
  const { abilityOverrides, ...rest } = overrides;
  const level = rest.level || 5;
  const stats = {
    name: 'Test Fighter',
    level,
    proficiency: Math.floor((level - 1) / 4 + 2), // THEME 2.5: trunk PB derived from the effective level
    abilities: [
      { name: 'Strength', bonus: 4, save: 6, totalScore: 14, skills: [{ name: 'Athletics', bonus: 8 }] },
      { name: 'Dexterity', bonus: 2, save: 4, totalScore: 12, skills: [{ name: 'Acrobatics', bonus: 6 }] },
      { name: 'Constitution', bonus: 1, save: 3, totalScore: 11, skills: [] },
      { name: 'Intelligence', bonus: 0, save: 0, totalScore: 10, skills: [{ name: 'Arcana', bonus: 2 }] },
      { name: 'Wisdom', bonus: -1, save: 1, totalScore: 9, skills: [{ name: 'Perception', bonus: 3 }] },
      { name: 'Charisma', bonus: 0, save: 2, totalScore: 10, skills: [{ name: 'Deception', bonus: 2 }, { name: 'Intimidation', bonus: 2 }, { name: 'Performance', bonus: 2 }, { name: 'Persuasion', bonus: 2 }] },
    ],
    skillProficiencies: ['Athletics', 'Arcana'],
    automation: { primalKnowledge: ['Athletics'], passives: [] },
    expertise: [],
    ...rest,
  };
  if (abilityOverrides) {
    stats.abilities = stats.abilities.map(a => (abilityOverrides[a.name] ? { ...a, ...abilityOverrides[a.name] } : a));
  }
  return stats;
}

const defaultProps = {
  allAbilityScores: mockAllAbilityScores,
  playerStats: createPlayerStats(),
  campaignName: 'test-campaign',
  exhaustionPenalty: 0,
  conditionEffects: {},
  isRaging: false,
};

function dispatchSkillCheck(detail) {
  window.dispatchEvent(new CustomEvent('internal-skill-check', { detail }));
}

function getRollMocks() {
  const results = vi.mocked(useLoggedDiceRoll).mock.results;
  // Clear failure if a test forgot to render before dispatching.
  expect(results.length).toBeGreaterThan(0);
  return results[results.length - 1].value;
}

beforeEach(() => {
  vi.clearAllMocks();
  mockStore.clear();
});

describe('CharAbilities internal-skill-check → ability checks (checkType "check")', () => {
  it('subtracts the exhaustion penalty from current props on fresh mount and after a re-render', () => {
    const { rerender } = render(<CharAbilities {...defaultProps} exhaustionPenalty={2} />);
    dispatchSkillCheck({ skillName: 'Strength', checkType: 'check' });
    const { rollAbilityCheck } = getRollMocks();
    expect(rollAbilityCheck).toHaveBeenCalledWith('Strength', 2, undefined);

    rerender(<CharAbilities {...defaultProps} exhaustionPenalty={1} />);
    dispatchSkillCheck({ skillName: 'Strength', checkType: 'check' });
    // 4 − 1: different value per mount proves recompute — a stale closure would
    // still roll the previous penalty (or the unpenalized 4).
    expect(rollAbilityCheck).toHaveBeenLastCalledWith('Strength', 3, undefined);
  });

  it.each([
    { name: 'Wisdom +3 stamps the minimum as 3', wis: 3, min: 3 },
    { name: 'Wisdom -1 floors the minimum at 1', wis: -1, min: 1 },
  ])('stamps wisCheckReplace context with max(1, WIS) on Charisma checks: $name', ({ wis, min }) => {
    const stats = createPlayerStats({ abilityOverrides: { Wisdom: { bonus: wis } } });
    render(<CharAbilities {...defaultProps} playerStats={stats} conditionEffects={{ wisCheckReplace: true }} />);
    dispatchSkillCheck({ skillName: 'Charisma', checkType: 'check' });
    // Event lane deliberately sends the RAW Charisma bonus (0); the roller applies
    // the wisdom floor from ctx.wisCheckMinBonus (DiceRollResult.computeWisTotals).
    expect(getRollMocks().rollAbilityCheck).toHaveBeenCalledWith(
      'Charisma',
      0,
      { wisCheckReplace: true, wisCheckMinBonus: min }
    );
  });
});

describe('CharAbilities internal-skill-check → skill checks', () => {
  it('forces advantage only for skills listed in peerlessAthleteAdvantageSkills', () => {
    render(
      <CharAbilities {...defaultProps} conditionEffects={{ peerlessAthleteAdvantageSkills: ['Athletics'] }} />
    );
    dispatchSkillCheck({ skillName: 'Athletics', checkType: 'skill' });
    const { rollSkillCheck } = getRollMocks();
    expect(rollSkillCheck).toHaveBeenCalledWith('Athletics', 8, { forcedMode: 'advantage' });
    // Unlisted skill rolls unforced with no context.
    dispatchSkillCheck({ skillName: 'Acrobatics', checkType: 'skill' });
    expect(rollSkillCheck).toHaveBeenLastCalledWith('Acrobatics', 6, undefined);
  });

  it('does nothing when the event names neither a skill nor an ability', () => {
    render(<CharAbilities {...defaultProps} />);
    dispatchSkillCheck({ skillName: 'NonExistent', checkType: 'skill' });
    expect(getRollMocks().rollSkillCheck).not.toHaveBeenCalled();
    expect(getRollMocks().rollAbilityCheck).not.toHaveBeenCalled();

    // An ability name is not a skill name — the skill lookup must not match it
    // (contextFeatures pins the reverse: checkType 'check' naming a skill).
    dispatchSkillCheck({ skillName: 'Strength', checkType: 'skill' });
    expect(getRollMocks().rollSkillCheck).not.toHaveBeenCalled();
    expect(getRollMocks().rollAbilityCheck).not.toHaveBeenCalled();
  });
});

describe('CharAbilities wisCheckReplace charisma display', () => {
  it('replaces charisma skill bonuses only when the flag is set, on top of max(1, WIS) + proficiency + expertise', () => {
    // Flag off: the raw charisma bonus displays (the gate is opt-in).
    const { unmount } = render(<CharAbilities {...defaultProps} />);
    expect(screen.getByText('Deception (+2)')).toBeInTheDocument();
    unmount();

    // Flag on: Wisdom +3 → Deception +6 (3 + proficiency 3 at level 5);
    // Persuasion is proficient AND expert → +9 (3 + 3 + 3). Non-charisma
    // bonuses are untouched by the replacement.
    const stats = createPlayerStats({
      abilityOverrides: { Wisdom: { bonus: 3 } },
      skillProficiencies: ['Deception', 'Persuasion'],
      expertise: ['Persuasion'],
    });
    render(<CharAbilities {...defaultProps} playerStats={stats} conditionEffects={{ wisCheckReplace: true }} />);
    expect(screen.getByText('Deception (+6)')).toBeInTheDocument();
    expect(screen.getByText('Persuasion (Expert) (+9)')).toBeInTheDocument();
    expect(screen.getByText('Athletics (+8)')).toBeInTheDocument();
    expect(screen.getByText('Arcana (+2)')).toBeInTheDocument();
  });
});