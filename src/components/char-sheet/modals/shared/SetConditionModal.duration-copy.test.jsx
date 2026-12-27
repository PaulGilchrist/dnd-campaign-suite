// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 21:52:57
// Regression lock for bug-setconditionmodal-picker-copy-hardcodes-1-minute:
// the pre-commit picker description must render the payload's REAL duration
// (conditionDurationText off durationRounds), never a hardcoded "for 1 minute".
// Necrotic Shroud (durationRounds 2 = the canonical until_end_of_next_turn
// conversion, pinned producer-side by conditionHandler-necroticShroud.test.js)
// renders the end-of-next-turn phrase; a genuine 1-minute lane (Abjure Foes,
// Turn Undead, Grease — durationRounds 10) still honestly says for 1 minute.
// Coverage map: every conditionDurationText branch (2 / sub-minute / 10 / 100 /
// 600 / absent) → the two tests below; producer-side durationRounds conversion
// → conditionHandler-necroticShroud.test.js.
import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import SetConditionModal from './SetConditionModal.jsx';

// ── Mocked modules (mirrors SetConditionModal.test.jsx) ──

vi.mock('../../../../services/rules/combat/rangeValidation.js', () => ({
  getDistanceFeet: vi.fn(),
  rangeToFeet: vi.fn(() => 60),
}));

vi.mock('../../../../services/combat/conditions/savePromptService.js', () => ({
  sendSavePrompt: vi.fn(),
  sendSaveResult: vi.fn(),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => null),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../../services/rules/effects/expirations.js', () => ({
  addExpiration: vi.fn(),
}));

vi.mock('../../../../services/ui/logService.js', () => ({
  addEntry: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../../services/dice/diceRoller.js', () => ({
  rollD20: vi.fn(),
}));

vi.mock('../../../../services/combat/automation/automationService.js', () => ({
  playerIsImmuneToCondition: vi.fn().mockReturnValue(false),
}));

vi.mock('../../../../services/ui/utils.js', () => {
  let counter = 0;
  const utilsMock = {
    guid: vi.fn(() => `guid-${++counter}`),
    getAbilityLongName: vi.fn((s) => s),
    getName: vi.fn((name) => name || 'Unknown'),
  };
  return { default: utilsMock };
});

vi.mock('../../../../services/ui/storage.js', () => ({
  default: { set: vi.fn() },
}));

// ── Test fixtures ──

const mockCombatSummary = {
  creatures: [
    { name: 'AasimarTest', type: 'player' },
    { name: 'Disciplined_Monk', type: 'player', conditions: [] },
    { name: 'Goblin A', type: 'npc', conditions: [], saveBonuses: { cha: 0 } },
  ],
};

// Payload bytes exactly as conditionHandler.handle threads them for the
// Celestial Revelation → Necrotic Shroud dispatch (celestialRevelationHandler
// automation duration 'until_end_of_next_turn' → durationRounds 2, no marker).
function makeNecroticShroudProps(overrides) {
  return {
    combatSummary: mockCombatSummary,
    attackerName: 'AasimarTest',
    attackerPos: { gridX: 0, gridY: 0 },
    saveDc: 17,
    campaignName: 'test-campaign',
    mapData: null,
    onClose: vi.fn(),
    featureName: 'Necrotic Shroud',
    conditionName: 'frightened',
    saveType: 'CHA',
    rangeFeet: 10,
    durationRounds: 2,
    expirationUntil: null,
    maxTargets: 3,
    ...(overrides || {}),
  };
}

describe('SetConditionModal pre-commit duration copy', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    global.fetch = vi.fn().mockResolvedValue({ ok: true, json: vi.fn() });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders the Shroud lane as "until the end of your next turn", NOT "for 1 minute"', () => {
    render(<SetConditionModal {...makeNecroticShroudProps()} />);
    expect(screen.getByText(/until the end of your next turn/)).toBeInTheDocument();
    expect(screen.queryByText(/for 1 minute/)).not.toBeInTheDocument();
  });

  it.each([
    // Genuine 1-minute producer lane (Abjure Foes / Turn Undead / Grease):
    // durationRounds 10 converts back to the singular minute phrase.
    { label: 'single minute (10)', durationRounds: 10, phrase: /for 1 minute/ },
    { label: 'hour-scale (Web 600)', durationRounds: 600, phrase: /for 1 hour/ },
    { label: 'multi-minute (100)', durationRounds: 100, phrase: /for 10 minutes/ },
    { label: 'other sub-minute count (3)', durationRounds: 3, phrase: /for 3 rounds/ },
    // Nature's Wrath restrained: no authored duration byte, the feature's own
    // written text says "for 1 minute" — the absent-count default is honest.
    { label: 'absent count (Nature\'s Wrath)', durationRounds: undefined, phrase: /for 1 minute/ },
  ])('derives the phrase from the payload for $label', ({ durationRounds, phrase }) => {
    render(<SetConditionModal {...makeNecroticShroudProps({ durationRounds })} />);
    expect(screen.getByText(phrase)).toBeInTheDocument();
  });
});
