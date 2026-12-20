// @maintained-by-ai 2026-12-18
// LANE: CharConditions.repeatSaveGate — the sheet-side manual-click GATE face
// for the Blindness/Deafness repeat-save lane (owner ruling 2026-12-18, gated
// file :175 leg 2): a repeatSave-marked condition badge (stamped by
// BlindnessDeafnessModal, contract owned by blindnessDeafnessService.js) is
// clickable ONLY while the character is the ACTIVE combatant; the once-per-turn
// round latch + the honest refusal row ride dispatchGatedRepeatSaveClick (the
// REAL service runs here — its store/combat/log collaborators are mocked).
// Unmarked condition badges keep their ungated lane byte-identical
// (CharConditions.condition-saves/logging/slow lanes own those faces). The
// service-leg pins are owned by blindnessDeafnessService.test.js.
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import CharConditions from './CharConditions.jsx';

let runtimeValues = {};
let mockCombatSummary = null;
let mockRound = 3;
const mockSetPopupHtml = vi.fn();

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn((name, key) => runtimeValues[`${name}::${key}`] ?? null),
  setRuntimeValue: vi.fn((name, key, value) => {
    runtimeValues[`${name}::${key}`] = value;
  }),
  addStorageChangeListener: vi.fn(() => () => {}),
}));

vi.mock('../../../services/dice/diceRoller.js', () => ({
  rollD20: vi.fn(() => 15),
}));

vi.mock('../../../services/combat/conditions/conditionUtils.js', () => ({
  getAbilityLabel: vi.fn((abbr) => {
    const labels = { str: 'Strength', dex: 'Dexterity', con: 'Constitution', int: 'Intelligence', wis: 'Wisdom', cha: 'Charisma' };
    return labels[abbr] || abbr || 'None';
  }),
  getAbilitySaveBonus: vi.fn(() => 2),
}));

vi.mock('../../../services/combat/conditions/exhaustionRules.js', () => ({
  EXHAUSTION_LEVELS: 6,
  isDeadFromExhaustion: vi.fn((level) => level >= 6),
  getExhaustionSaveDC: vi.fn((level) => 10 + level),
}));

vi.mock('../../../hooks/combat/usePopup.js', () => ({
  default: vi.fn(() => ({ popupHtml: null, setPopupHtml: mockSetPopupHtml })),
}));

vi.mock('../../common/Popup.jsx', () => ({
  default: vi.fn(({ children }) => <div data-testid="popup">{children}</div>),
}));

vi.mock('../DiceRollResult.jsx', () => ({
  default: vi.fn(() => <div data-testid="dice-roll-result" />),
}));

vi.mock('../../../services/combat/auras/auraOfProtection.js', () => ({
  computeAuraBonus: vi.fn(async () => ({ bonus: 0, sourceName: null })),
}));

vi.mock('../../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../services/encounters/combatLoggingService.js', () => ({
  logConditionSave: vi.fn(() => Promise.resolve()),
  logConcentrationSave: vi.fn(() => Promise.resolve()),
}));

// The REAL service's collaborators: combatSummary (isActive at render + click
// time), the round (latch), and the save-prompt channel (never armed by the
// gate face — mocked so savePrompt.js stays out of the render graph).
vi.mock('../../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => mockCombatSummary),
  getCurrentCombatRound: vi.fn(() => mockRound),
}));

vi.mock('../../../services/automation/common/savePrompt.js', () => ({
  createSaveListener: vi.fn(),
}));

// importOriginal merge (fixpass B6-4): CharConditions now also imports
// HOLD_REPEAT_SAVE_MARKER from holdMonsterHandler.js, whose graph reaches the
// automation registry (automation/index.js evaluates the aura_of_purity
// handler's `handle` export at load) — the mock must keep the REAL module's
// other exports alive while stubbing the two aura queries the component's
// advantage logic reads.
vi.mock('../../../services/automation/handlers/buffs/auraOfPurityHandler.js', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    isAuraOfPurityActive: vi.fn(() => false),
    getAuraOfPuritySaveAdvantageConditions: vi.fn(() => []),
  };
});

import { rollD20 } from '../../../services/dice/diceRoller.js';
import { addEntry } from '../../../services/ui/logService.js';

const MARKER_META = {
  blinded: {
    dc: 14,
    ability: 'con',
    repeatSave: { source: 'Witch1', featureName: 'Blindness/Deafness' },
  },
};

describe('CharConditions - Blindness/Deafness repeat-save click gate', () => {
  const playerStats = {
    name: 'Test Character',
    abilities: [
      { name: 'Constitution', bonus: 2, save: 3 },
    ],
  };

  const defaultProps = {
    playerStats,
    campaignName: 'test-campaign',
    activeMapName: 'test-map',
    characters: [],
    exhaustionLevel: 0,
    onConditionsChange: vi.fn(),
    conditionEffects: {},
  };

  beforeEach(() => {
    vi.clearAllMocks();
    runtimeValues = {
      'Test Character::activeConditions': ['blinded'],
      'Test Character::activeConditionMeta': MARKER_META,
    };
    mockCombatSummary = { activeCreatureName: null };
    mockRound = 3;
  });

  it('renders a repeatSave-marked badge as an INERT span outside the player\'s active turn — the click never dispatches', () => {
    mockCombatSummary = { activeCreatureName: 'Someone Else' };
    render(<CharConditions {...defaultProps} />);

    const badge = screen.getByText('Blinded DC 14');
    // The no-save inert idiom: no onClick ⇒ CreatureBadge renders a span.
    expect(badge.tagName).toBe('SPAN');
    fireEvent.click(badge);
    expect(rollD20).not.toHaveBeenCalled();
    expect(runtimeValues['Test Character::_bdRepeatSave_blinded_usedRound']).toBeUndefined();
    expect(addEntry).not.toHaveBeenCalled();
  });

  it('dispatches the gated save inside the player\'s active turn and CONSUMES the once-per-turn round latch', () => {
    mockCombatSummary = { activeCreatureName: 'Test Character' };
    render(<CharConditions {...defaultProps} />);

    const badge = screen.getByText('Blinded DC 14');
    expect(badge.tagName).toBe('BUTTON');
    fireEvent.click(badge);

    // The latch is consumed SYNCHRONOUSLY at dispatch (before the async roll).
    expect(runtimeValues['Test Character::_bdRepeatSave_blinded_usedRound']).toEqual({ round: 3, activeCreature: 'Test Character' });
    expect(rollD20).toHaveBeenCalledTimes(1);
  });

  it('refuses a SECOND click the same round (latch consumed): no roll, one honest refusal row', () => {
    mockCombatSummary = { activeCreatureName: 'Test Character' };
    runtimeValues['Test Character::_bdRepeatSave_blinded_usedRound'] = { round: 3, activeCreature: 'Test Character' };
    render(<CharConditions {...defaultProps} />);

    fireEvent.click(screen.getByText('Blinded DC 14'));

    expect(rollD20).not.toHaveBeenCalled();
    expect(addEntry).toHaveBeenCalledTimes(1);
    expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
      type: 'automation',
      automationType: 'repeat_save_click_refused',
      characterName: 'Test Character',
      // AUTO-WAVE C10: the B/D refusal row still names Blindness/Deafness.
      description: expect.stringContaining('Blindness/Deafness repeat-save click refused'),
    }));
  });

  it('re-opens the click at the next round (the round latch self-disarms — no cleanup pass)', () => {
    mockCombatSummary = { activeCreatureName: 'Test Character' };
    runtimeValues['Test Character::_bdRepeatSave_blinded_usedRound'] = { round: 2, activeCreature: 'Test Character' }; // previous round
    render(<CharConditions {...defaultProps} />);

    fireEvent.click(screen.getByText('Blinded DC 14'));

    expect(rollD20).toHaveBeenCalledTimes(1);
    expect(runtimeValues['Test Character::_bdRepeatSave_blinded_usedRound']).toEqual({ round: 3, activeCreature: 'Test Character' });
  });

  it('leaves an UNMARKED condition badge ungated even outside the active turn (existing lane byte-identical)', () => {
    runtimeValues['Test Character::activeConditionMeta'] = { blinded: { dc: 14, ability: 'con' } };
    mockCombatSummary = { activeCreatureName: 'Someone Else' };
    render(<CharConditions {...defaultProps} />);

    const badge = screen.getByText('Blinded DC 14');
    expect(badge.tagName).toBe('BUTTON');
    fireEvent.click(badge);

    expect(rollD20).toHaveBeenCalledTimes(1);
    expect(runtimeValues['Test Character::_bdRepeatSave_blinded_usedRound']).toBeUndefined();
    expect(addEntry).not.toHaveBeenCalled();
  });
});

// fixpass B6-4 (owner ruling 2026-12-20): the Hold turn-end repeat-save lane
// (#793) stamps its OWN holdRepeatSave marker (holdMonsterHandler owns the
// constant) — the sheet-side manual-retry gate now recognizes it beside the
// B/D 'repeatSave' marker, so the Hold badge-click retry carries the IDENTICAL
// posture the RAW lane's template copy established: inert badge outside the
// player's own turn, once-per-turn latch + honest refusal row at click time.
describe('CharConditions - Hold repeat-save click gate (fixpass B6-4)', () => {
  const HELD_META = {
    paralyzed: {
      dc: 15,
      ability: 'wis',
      holdRepeatSave: { source: 'Mage1', featureName: 'Hold Monster' },
    },
  };

  const playerStats = {
    name: 'Test Character',
    abilities: [
      { name: 'Wisdom', bonus: 1, save: 3 },
    ],
  };

  const defaultProps = {
    playerStats,
    campaignName: 'test-campaign',
    activeMapName: 'test-map',
    characters: [],
    exhaustionLevel: 0,
    onConditionsChange: vi.fn(),
    conditionEffects: {},
  };

  beforeEach(() => {
    vi.clearAllMocks();
    runtimeValues = {
      'Test Character::activeConditions': ['paralyzed'],
      'Test Character::activeConditionMeta': HELD_META,
    };
    mockCombatSummary = { activeCreatureName: null };
    mockRound = 3;
  });

  it('renders a holdRepeatSave-marked badge as an INERT span outside the player\'s active turn — the click never dispatches', () => {
    mockCombatSummary = { activeCreatureName: 'Someone Else' };
    render(<CharConditions {...defaultProps} />);

    const badge = screen.getByText('Paralyzed DC 15');
    // The no-save inert idiom: no onClick ⇒ CreatureBadge renders a span.
    expect(badge.tagName).toBe('SPAN');
    fireEvent.click(badge);
    expect(rollD20).not.toHaveBeenCalled();
    expect(runtimeValues['Test Character::_bdRepeatSave_paralyzed_usedRound']).toBeUndefined();
    expect(addEntry).not.toHaveBeenCalled();
  });

  it('dispatches the gated Hold retry inside the player\'s active turn and CONSUMES the once-per-turn round latch', () => {
    mockCombatSummary = { activeCreatureName: 'Test Character' };
    render(<CharConditions {...defaultProps} />);

    const badge = screen.getByText('Paralyzed DC 15');
    expect(badge.tagName).toBe('BUTTON');
    fireEvent.click(badge);

    // The latch is consumed SYNCHRONOUSLY at dispatch (before the async roll).
    expect(runtimeValues['Test Character::_bdRepeatSave_paralyzed_usedRound']).toEqual({ round: 3, activeCreature: 'Test Character' });
    expect(rollD20).toHaveBeenCalledTimes(1);
  });

  it('refuses a SECOND Hold retry click the same round (latch consumed): no roll, one honest refusal row', () => {
    mockCombatSummary = { activeCreatureName: 'Test Character' };
    runtimeValues['Test Character::_bdRepeatSave_paralyzed_usedRound'] = { round: 3, activeCreature: 'Test Character' };
    render(<CharConditions {...defaultProps} />);

    fireEvent.click(screen.getByText('Paralyzed DC 15'));

    expect(rollD20).not.toHaveBeenCalled();
    expect(addEntry).toHaveBeenCalledTimes(1);
    expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
      type: 'automation',
      automationType: 'repeat_save_click_refused',
      characterName: 'Test Character',
      // AUTO-WAVE C10 regression: the Hold refusal names HOLD — the
      // pre-fix hardcoded row said 'Blindness/Deafness' (wrong spell).
      description: expect.stringContaining('Hold Monster repeat-save click refused'),
    }));
  });
});
