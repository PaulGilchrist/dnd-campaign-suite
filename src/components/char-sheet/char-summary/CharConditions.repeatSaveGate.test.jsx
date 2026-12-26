// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// LANE: CharConditions.repeatSaveGate — the sheet-side manual-click GATE face
// for the repeat-save lanes: the B/D 'repeatSave' marker (owner ruling
// 2026-12-18, gated file :175 leg 2) and the Hold 'holdRepeatSave' marker
// (fixpass B6-4, owner ruling 2026-12-20). A marked condition badge — read
// from the runtime store's activeConditionMeta on mount — is clickable ONLY
// while the character is the ACTIVE combatant (the inert-span face outside
// it); the once-per-turn round latch + the honest refusal row ride
// dispatchGatedRepeatSaveClick (the REAL service runs here — its
// store/combat/log collaborators are mocked). This face uniquely owns: the
// store-read marker recognition for BOTH marker families (the component-local
// hasHoldRepeatSaveMarker beside the service's hasRepeatSaveMarker), the
// refusal-row feature-name derivation (repeatSaveFeatureNameOf — AUTO-WAVE
// C10: the row must name the feature ACTUALLY refused), and the gated
// dispatch reaching the component's REAL handleConditionSave (the rollD20
// pin). Latch semantics (same-round refusal bytes, next-round re-open,
// corrupt-latch fail-closed, incomplete-marker refusal) are owned by
// blindnessDeafnessService.test.js — NOT duplicated here; the CreatureCard /
// ConditionEffectBadges gate files own their faces; unmarked-condition save
// MECHANICS are owned by CharConditions.condition-saves / .logging — the
// single unmarked test below pins only the gate's NEGATIVE boundary (ungated
// dispatch, no latch, no refusal row). The B/D and Hold postures are
// IDENTICAL (one `clickable` expression, one dispatch path), so the shared
// postures run as ONE parameterized suite over both markers.
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import CharConditions from './CharConditions.jsx';

let runtimeValues = {};
let mockCombatSummary = null;
const mockRound = 3;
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

// importOriginal merge (fixpass B6-4): CharConditions also imports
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

const CHARACTER = 'Test Character';
const CAMPAIGN = 'test-campaign';

// The latch key the REAL service writes/reads (repeatSaveLatchKey) — asserted
// from the component side to prove the gated dispatch routes THIS conditionKey
// into the shared once-per-turn latch bucket.
function latchKeyFor(conditionKey) {
  return `${CHARACTER}::_bdRepeatSave_${conditionKey}_usedRound`;
}

// The two marker families stamp DIFFERENT fields with the same
// { source, featureName } shape; the gate recognizes both and derives the
// refusal-row label from whichever marked the badge (B/D 'repeatSave' first,
// then Hold 'holdRepeatSave'). The render + click postures are identical.
const GATED_CASES = [
  {
    label: 'B/D repeatSave',
    conditionKey: 'blinded',
    badgeText: 'Blinded DC 14',
    meta: { dc: 14, ability: 'con', repeatSave: { source: 'Witch1', featureName: 'Blindness/Deafness' } },
    refusalNames: 'Blindness/Deafness',
  },
  {
    label: 'Hold holdRepeatSave',
    conditionKey: 'paralyzed',
    badgeText: 'Paralyzed DC 15',
    meta: { dc: 15, ability: 'wis', holdRepeatSave: { source: 'Mage1', featureName: 'Hold Monster' } },
    refusalNames: 'Hold Monster',
  },
];

function seedCondition(conditionKey, meta) {
  runtimeValues[`${CHARACTER}::activeConditions`] = [conditionKey];
  runtimeValues[`${CHARACTER}::activeConditionMeta`] = { [conditionKey]: meta };
}

describe('CharConditions - repeat-save click gate (B/D + Hold markers)', () => {
  const playerStats = {
    name: CHARACTER,
    abilities: [
      { name: 'Constitution', bonus: 2, save: 3 },
      { name: 'Wisdom', bonus: 1, save: 3 },
    ],
  };

  const defaultProps = {
    playerStats,
    campaignName: CAMPAIGN,
    activeMapName: 'test-map',
    characters: [],
    exhaustionLevel: 0,
    onConditionsChange: vi.fn(),
    conditionEffects: {},
  };

  beforeEach(() => {
    vi.clearAllMocks();
    runtimeValues = {};
    mockCombatSummary = { activeCreatureName: null };
  });

  it.each(GATED_CASES)('$label-marked badge is an INERT span outside the player\'s active turn — the click never dispatches', ({ conditionKey, meta, badgeText }) => {
    mockCombatSummary = { activeCreatureName: 'Someone Else' };
    seedCondition(conditionKey, meta);
    render(<CharConditions {...defaultProps} />);

    const badge = screen.getByText(badgeText);
    // The no-save inert idiom: no onClick ⇒ CreatureBadge renders a span.
    expect(badge.tagName).toBe('SPAN');
    fireEvent.click(badge);
    expect(rollD20).not.toHaveBeenCalled();
    expect(runtimeValues[latchKeyFor(conditionKey)]).toBeUndefined();
    expect(addEntry).not.toHaveBeenCalled();
  });

  it.each(GATED_CASES)('$label-marked badge dispatches the gated save inside the player\'s active turn and CONSUMES the once-per-turn round latch', ({ conditionKey, meta, badgeText }) => {
    mockCombatSummary = { activeCreatureName: CHARACTER };
    seedCondition(conditionKey, meta);
    render(<CharConditions {...defaultProps} />);

    const badge = screen.getByText(badgeText);
    expect(badge.tagName).toBe('BUTTON');
    fireEvent.click(badge);

    // The latch is consumed SYNCHRONOUSLY at dispatch (before the async roll),
    // under the service's canonical key for THIS condition — and the gated
    // dispatch reaches the component's REAL save roller.
    expect(runtimeValues[latchKeyFor(conditionKey)]).toEqual({ round: mockRound, activeCreature: CHARACTER });
    expect(rollD20).toHaveBeenCalledTimes(1);
  });

  it.each(GATED_CASES)('$label-marked badge: a SECOND click the same round (latch consumed) is refused — no roll, one honest refusal row naming $refusalNames', ({ conditionKey, meta, badgeText, refusalNames }) => {
    mockCombatSummary = { activeCreatureName: CHARACTER };
    seedCondition(conditionKey, meta);
    runtimeValues[latchKeyFor(conditionKey)] = { round: mockRound, activeCreature: CHARACTER };
    render(<CharConditions {...defaultProps} />);

    fireEvent.click(screen.getByText(badgeText));

    expect(rollD20).not.toHaveBeenCalled();
    expect(addEntry).toHaveBeenCalledTimes(1);
    expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
      type: 'automation',
      automationType: 'repeat_save_click_refused',
      characterName: CHARACTER,
      // AUTO-WAVE C10: the row names the feature DERIVED FROM THE MARKER that
      // gated the click — B/D names Blindness/Deafness, Hold names Hold
      // Monster (the pre-fix hardcoded row named the wrong spell for Hold).
      description: expect.stringContaining(`${refusalNames} repeat-save click refused`),
    }));
  });

  it('leaves an UNMARKED condition badge ungated even outside the active turn (no latch, no refusal row)', async () => {
    seedCondition('blinded', { dc: 14, ability: 'con' }); // no marker
    mockCombatSummary = { activeCreatureName: 'Someone Else' };
    render(<CharConditions {...defaultProps} />);

    const badge = screen.getByText('Blinded DC 14');
    expect(badge.tagName).toBe('BUTTON');
    fireEvent.click(badge);

    // The ungated lane dispatches the raw save (rollD20) and writes NO gate
    // state. The save's own logging lane runs (payloads owned by
    // .condition-saves/.logging), so the gate's negative boundary is that NO
    // refusal row is among the rows once the async flow has settled.
    expect(rollD20).toHaveBeenCalledTimes(1);
    expect(runtimeValues[latchKeyFor('blinded')]).toBeUndefined();
    await waitFor(() => expect(addEntry).toHaveBeenCalled());
    expect(addEntry.mock.calls.some(([, entry]) => entry.automationType === 'repeat_save_click_refused')).toBe(false);
  });
});