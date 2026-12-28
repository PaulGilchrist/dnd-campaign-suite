// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 15:50:31
// Seam unique to this file: the CharSheet.jsx wrapper itself
// (handleRerollWrapped — B6-5 "add the `return`" family, #12/#13 parity). The
// executor body is pinned in CharSheet.handlers.indomitable.test.js (the #12/#13
// W13=A loud-refusal contract) and CharSheet.featureRiders.test.jsx (Fanatical
// Focus lane); the DRL consumer side in DiceRollResult.handlers.test.js +
// DiceRollResult.rerollGate.test.jsx (offer gate + click faces). renderPopup
// is mocked here ONLY to CAPTURE popupHandlers — the CharSheet.modals.jsx
// wiring has its own lane files (CharSheet.modals.*). Unlike the darkOnesLuck
// wrapper twin this wrapper spreads NO popup fields (it forwards the live
// conditionEffects + the fresh rerollInfo), so no open-popup fixture is seeded.
import { render, screen, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';

import CharSheet from './CharSheet';
import rulesFactory from '../../services/rules/rulesFactory.js';
import {
  createDefaultProps,
  createMockPlayerStats,
  createMockStore,
  createSharedPopupReturnValue,
  resetTestState,
} from './CharSheet.test-utils.jsx';

// ---------------------------------------------------------------------------
// Mocks — child components
// ---------------------------------------------------------------------------

vi.mock('./char-summary/CharSummary.jsx', () => ({
  default: vi.fn(({ playerStats }) => (
    <div data-testid="char-summary"><span>{playerStats?.name || 'none'}</span></div>
  )),
}));

vi.mock('./CharAbilities.jsx', () => ({
  default: vi.fn(({ playerStats }) => (
    <div data-testid="char-abilities"><span>{playerStats?.name || 'none'}</span></div>
  )),
}));

vi.mock('./CharActions.jsx', () => ({
  default: vi.fn(({ playerStats }) => (
    <div data-testid="char-actions"><span>{playerStats?.name || 'none'}</span></div>
  )),
}));

vi.mock('./CharInventory.jsx', () => ({
  default: vi.fn(({ playerStats }) => (
    <div data-testid="char-inventory"><span>{playerStats?.name || 'none'}</span></div>
  )),
}));

vi.mock('./CharReactions.jsx', () => ({
  default: vi.fn(({ playerStats }) => (
    <div data-testid="char-reactions"><span>{playerStats?.name || 'none'}</span></div>
  )),
}));

vi.mock('./CharSpecialActions.jsx', () => ({
  default: vi.fn(({ playerStats }) => (
    <div data-testid="char-special-actions"><span>{playerStats?.name || 'none'}</span></div>
  )),
}));

vi.mock('./CharCharacterAdvancement.jsx', () => ({
  default: vi.fn(({ playerStats }) => (
    <div data-testid="char-character-advancement"><span>{playerStats?.name || 'none'}</span></div>
  )),
}));

vi.mock('./char-spells/CharSpells.jsx', () => ({
  default: vi.fn(({ playerStats }) => (
    <div data-testid="char-spells"><span>{playerStats?.name || 'none'}</span></div>
  )),
}));

// The capture seam: CharSheet hands popupHandlers to renderPopup on every
// render — the mock records the call so the wrapper under test can be
// invoked directly (the production consumer is the DRL popup lane).
vi.mock('./CharSheet.modals.jsx', () => ({
  renderPopup: vi.fn(() => null),
  ShieldOfFaithTargetSelectionModal: vi.fn(() => null),
}));

// The executor under the wrapper: importOriginal keeps every other handler
// real; ONLY handleReroll is overridden so the wrapper's FORWARD can be
// pinned on BOTH legs — the refusal leg's identity check catches a dropped
// `return` or any wrapper mutation of the payload, the accept leg's
// toBeUndefined() catches a fabricated truthy forward. The executor's own
// contracts (W13=A refusal payload shape + zero-writes in the indomitable
// lane, Fanatical Focus log facts in featureRiders) are pinned in their own
// lanes, so a mocked executor here removes duplication without losing
// coverage. NOTE: the real handleReroll is SYNCHRONOUS (unlike its async
// handleDarkOnesLuck twin) — the wrapper stays synchronous and the pins call
// it without await.
vi.mock('./CharSheet.handlers.js', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    handleReroll: vi.fn(),
  };
});

// ---------------------------------------------------------------------------
// Mocks — services
// ---------------------------------------------------------------------------

vi.mock('../../services/automation/handlers/shieldOfFaithHandler.js', () => ({
  applyShieldOfFaith: vi.fn(),
}));

vi.mock('../../services/combat/auras/auraComboEffects.js', () => ({
  computeAuraComboEffects: vi.fn().mockResolvedValue(null),
}));

vi.mock('../../services/combat/conditions/conditionEffects.js', () => ({
  computeConditionEffects: vi.fn().mockReturnValue({
    attackAdvantageCount: 0,
    attackDisadvantageCount: 0,
    autoReroll: false,
    autoRerollCondition: null,
    autoRerollBonus: null,
    cannotAct: false,
    autoRerollForSaves: false,
    strokeOfLuck: false,
  }),
  getNetAttackMode: vi.fn().mockReturnValue('normal'),
  CONDITIONS_THAT_CANNOT_ACT: new Set(['incapacitated', 'paralyzed', 'petrified', 'stunned', 'unconscious']),
}));

vi.mock('../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn().mockReturnValue({ creatures: [] }),
  loadCombatSummary: vi.fn().mockResolvedValue(null),
}));

vi.mock('../../services/combat/automation/automationService.js', () => ({
  evaluateAutoExpression: vi.fn((expr) => expr),
}));

vi.mock('../../services/automation/handlers/buffs/protectionFromEvilAndGoodHandler.js', () => ({
  isCreatureWarded: vi.fn().mockReturnValue(false),
}));

vi.mock('../../services/automation/handlers/buffs/holyAuraHandler.js', () => ({
  getHolyAuraTargets: vi.fn().mockReturnValue(false),
}));

vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../services/rules/combat/applyDamage.js', () => ({
  applyDamageToTarget: vi.fn().mockReturnValue(null),
}));

vi.mock('../../services/rules/spells/empoweredSpellService.js', () => ({
  executeEmpoweredReroll: vi.fn().mockResolvedValue(null),
}));

vi.mock('../../services/automation/handlers/class-fighter-rogue/combatSuperiorityHandler.js', () => ({
  getManeuversForRules: vi.fn().mockResolvedValue([]),
  getSuperiorityDice: vi.fn().mockReturnValue(0),
}));

vi.mock('../../services/ui/storage.js', () => ({
  default: {
    get: vi.fn().mockResolvedValue(null),
    set: vi.fn().mockResolvedValue(undefined),
    getProperty: vi.fn().mockResolvedValue(null),
    setProperty: vi.fn().mockResolvedValue(undefined),
  },
}));

vi.mock('../../services/ui/sanitize.js', () => ({
  sanitizeHtml: vi.fn((html) => html),
}));

vi.mock('../../services/automation/handlers/class-druid/wildShapeCreatureBuilder.js', () => ({
  activateWildShape: vi.fn().mockResolvedValue(undefined),
}));

// ---------------------------------------------------------------------------
// Mocks — hooks
// ---------------------------------------------------------------------------

const mockStore = createMockStore();
const sharedPopupReturnValue = createSharedPopupReturnValue();

vi.mock('../../hooks/combat/useSharedPopup.js', () => {
  const mockFn = vi.fn();
  mockFn.mockImplementation(() => {
    return { ...sharedPopupReturnValue, Provider: ({ children }) => children };
  });
  return { default: mockFn };
});

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
  getStore: vi.fn(() => mockStore),
  listeners: new Map(),
  getRuntimeValue: vi.fn((key, prop, _camp) => mockStore.get(`${key}:${prop}`) ?? null),
  setRuntimeValue: vi.fn((_key, _prop, _val, _camp) => mockStore.set(`${_key}:${_prop}`, _val)),
  useRuntimeValue: vi.fn((key, prop) => {
    if (prop === 'exhaustionLevel') return 0;
    if (prop === 'activeConditions' || prop === 'activeBuffs' || prop === 'targetEffects') return [];
    const defaults = {
      bardicInspirationGrantedBy: 'unknown',
      indomitableUses: 0,
      bardicInspirationUses: 0,
      secondWindUses: 0,
      superiorityDice: 0,
      psionicEnergy: 0,
    };
    const def = Object.prototype.hasOwnProperty.call(defaults, prop) ? defaults[prop] : null;
    return mockStore.get(`${key}:${prop}`) ?? def;
  }),
}));

vi.mock('../../services/rules/rulesFactory.js', () => ({
  default: {
    getPlayerStats: vi.fn(),
  },
}));

// ---------------------------------------------------------------------------
// Shared fixtures
// ---------------------------------------------------------------------------

const CAMPAIGN = 'test-campaign';

let stats;
let props;

const renderSheet = async () => {
  render(<CharSheet {...props} />);
  await waitFor(() => {
    expect(screen.getByTestId('char-sheet')).toBeInTheDocument();
  });
};

// The popupHandlers object from the most recent renderPopup call — the lane
// the production consumer (DiceRollResult.handlers.js) receives it through.
const latestPopupHandlers = async () => {
  const { renderPopup } = await import('./CharSheet.modals.jsx');
  expect(renderPopup).toHaveBeenCalled();
  return renderPopup.mock.calls.at(-1)[0].popupHandlers;
};

beforeEach(() => {
  resetTestState(sharedPopupReturnValue);
  mockStore.clear();
  stats = createMockPlayerStats();
  vi.mocked(rulesFactory.getPlayerStats).mockImplementation(() => Promise.resolve(stats));
  props = createDefaultProps();
});

// ---------------------------------------------------------------------------
// Tests — the wrapper forwards the executor's return value
// ---------------------------------------------------------------------------

describe("handleRerollWrapped — wrapper contract (B6-5 #12/#13 parity, twin of the darkOnesLuck wrapper)", () => {
  // The production defect: the wrapper called the engine WITHOUT `return`, so
  // the #13 W13=A refusal payload (zero Indomitable uses / Focus Points —
  // CharSheet.handlers' infoPopup contract) never reached the DRL consumer's
  // `if (refusal) return;` leg through this lane. Mutation faces: dropping the
  // `return` fails the refusal leg's identity check (the accept path is
  // undefined-shaped either way); fabricating a truthy forward fails the
  // accept leg's toBeUndefined().
  it('forwards the executor refusal payload verbatim through the wrapper', async () => {
    // The #13 infoPopup contract shape the real executor returns on its
    // exhausted-use leg. The REAL payload copy is pinned field-for-field in
    // CharSheet.handlers.indomitable.test.js — this lane only needs a
    // referenceable payload to pin the wrapper's FORWARD by identity.
    const refusalPayload = {
      type: 'popup',
      payload: {
        type: 'automation_info',
        name: 'Indomitable',
        description: 'Indomitable has no uses remaining. Recharges on a Long Rest.',
      },
    };
    const { handleReroll } = await import('./CharSheet.handlers.js');
    vi.mocked(handleReroll).mockReturnValue(refusalPayload);
    // The live conditionEffects the wrapper forwards — the mocked
    // computeConditionEffects returns ONE fixed object every call (the empty
    // store leaves the post-compute mutators inert), so this direct call is
    // the SAME reference CharSheet handed the wrapper.
    const { computeConditionEffects } = await import('../../services/combat/conditions/conditionEffects.js');
    const effects = computeConditionEffects({});

    await renderSheet();
    const handlers = await latestPopupHandlers();

    const rerollInfo = { roll: 9, total: 14 };
    const result = handlers.onReroll(rerollInfo);

    // Verbatim identity — the SAME object reference the executor returned
    // (stronger than field-for-field: a dropped `return` or any wrapper
    // mutation of the payload fails here).
    expect(result).toBe(refusalPayload);

    // The wrapper's plumbing into the engine: the live conditionEffects and
    // the fresh rerollInfo ride through verbatim — the executor takes exactly
    // four args.
    expect(handleReroll).toHaveBeenCalledWith(stats, CAMPAIGN, effects, rerollInfo);
  });

  it('forwards undefined on the accept path (a truthy forward would eat every successful click)', async () => {
    const { handleReroll } = await import('./CharSheet.handlers.js');
    vi.mocked(handleReroll).mockReturnValue(undefined);
    const { computeConditionEffects } = await import('../../services/combat/conditions/conditionEffects.js');
    const effects = computeConditionEffects({});

    await renderSheet();
    const handlers = await latestPopupHandlers();

    const rerollInfo = { roll: 9, total: 14 };
    const result = handlers.onReroll(rerollInfo);

    // The accept path returns nothing — the DRL consumer's `if (refusal)`
    // must NOT see a payload here (the spend lane proceeds untouched). The
    // executor's accept-leg facts (use spent, log row) are pinned in their
    // own lanes.
    expect(result).toBeUndefined();
    // Same plumbing pin as the refusal leg — the wrapper's forward is the
    // ONLY thing that differs between the two legs.
    expect(handleReroll).toHaveBeenCalledWith(stats, CAMPAIGN, effects, rerollInfo);
  });
});