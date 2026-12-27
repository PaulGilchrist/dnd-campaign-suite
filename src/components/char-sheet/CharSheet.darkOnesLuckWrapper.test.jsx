// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 05:47:42
// Seam unique to this file: the CharSheet.jsx wrapper itself
// (handleDarkOnesLuckWrapped — B6-5 "add the `return`" family). The executor
// body is pinned in CharSheet.handlers4.test.jsx (#814 refusal payload shape +
// zero-writes + NaN gate) and CharSheet.featureRiders.test.jsx (spend lane +
// log facts); the DRL consumer side in DiceRollResult.handlers.test.js +
// DiceRollResult.darkOnesLuck.test.jsx (#828 offer-gate + guard). renderPopup
// is mocked here ONLY to CAPTURE popupHandlers — the CharSheet.modals.jsx
// wiring has its own lane files (CharSheet.modals.*).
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
// real; ONLY handleDarkOnesLuck is overridden so the wrapper's FORWARD can be
// pinned on BOTH legs — the refusal leg's identity check catches a dropped
// `return` or any wrapper mutation of the payload, the accept leg's
// toBeUndefined() catches a fabricated truthy forward. The executor's own
// contracts (refusal payload shape + zero-writes + NaN gate in handlers4,
// spend + log facts in featureRiders) are pinned in their own lanes, so a
// mocked executor here removes duplication without losing coverage.
vi.mock('./CharSheet.handlers.js', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    handleDarkOnesLuck: vi.fn(),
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
  // Seed the open check popup — the wrapper's spread must carry its fields
  // alongside the wrapper-supplied darkOnesLuckValue die face.
  sharedPopupReturnValue.popupHtml = { name: 'Persuasion Check', rolls: [12], bonus: 3 };
});

// ---------------------------------------------------------------------------
// Tests — the wrapper forwards the executor's resolved value
// ---------------------------------------------------------------------------

describe("handleDarkOnesLuckWrapped — wrapper contract (B6-5, twin of the C4 tacticalMind wrapper)", () => {
  // The production defect: the wrapper awaited without `return`, so the #814
  // refusal payload never reached the #828 DRL guard's `if (refusal) return;`
  // leg through this lane. Mutation faces: dropping the `return` fails the
  // refusal leg's identity check (the accept path is undefined-shaped either
  // way); fabricating a truthy forward fails the accept leg's toBeUndefined().
  it('forwards the executor resolved refusal payload verbatim through the wrapper', async () => {
    // The #814 infoPopup contract shape the real executor returns on its
    // zero-uses leg. The REAL payload copy is pinned field-for-field in
    // CharSheet.handlers4.test.jsx (both rest economies) — this lane only
    // needs a referenceable payload to pin the wrapper's FORWARD by identity.
    const refusalPayload = {
      type: 'popup',
      payload: {
        type: 'automation_info',
        name: "Dark One's Own Luck",
        description: "Dark One's Own Luck has no uses remaining. Recharges on a Short or Long Rest.",
      },
    };
    const { handleDarkOnesLuck } = await import('./CharSheet.handlers.js');
    vi.mocked(handleDarkOnesLuck).mockResolvedValue(refusalPayload);

    await renderSheet();
    const handlers = await latestPopupHandlers();

    const result = await handlers.onDarkOnesLuck(7);

    // Verbatim identity — the SAME object reference the executor resolved
    // with (stronger than field-for-field: a dropped `return` or any wrapper
    // mutation of the payload fails here).
    expect(result).toBe(refusalPayload);

    // The wrapper's plumbing into the executor: the open check popup's own
    // fields ride the spread alongside the wrapper-supplied darkOnesLuckValue
    // die face, and nothing else — the executor takes exactly three args.
    expect(handleDarkOnesLuck).toHaveBeenCalledWith(
      stats,
      CAMPAIGN,
      { name: 'Persuasion Check', rolls: [12], bonus: 3, darkOnesLuckValue: 7 },
    );
  });

  it('forwards undefined on the accept path (a truthy forward would eat every successful click)', async () => {
    const { handleDarkOnesLuck } = await import('./CharSheet.handlers.js');
    vi.mocked(handleDarkOnesLuck).mockResolvedValue(undefined);

    await renderSheet();
    const handlers = await latestPopupHandlers();

    const result = await handlers.onDarkOnesLuck(7);

    // The accept path resolves with nothing — the #828 guard's `if (refusal)`
    // must NOT see a payload here (the spend lane proceeds untouched). The
    // executor's accept-leg facts (use spent, log row) are pinned in
    // CharSheet.featureRiders.test.jsx.
    expect(result).toBeUndefined();
    // Same plumbing pin as the refusal leg — the wrapper's forward is the
    // ONLY thing that differs between the two legs.
    expect(handleDarkOnesLuck).toHaveBeenCalledWith(
      stats,
      CAMPAIGN,
      { name: 'Persuasion Check', rolls: [12], bonus: 3, darkOnesLuckValue: 7 },
    );
  });
});