// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-20 — B6-5 wrapper contract (owner ruling:
// "add the `return`"): CharSheet's popupHandlers.onDarkOnesLuck
// (handleDarkOnesLuckWrapped) must FORWARD the executor's resolved value —
// the #814 zero-uses refusal payload included — so the #828 DRL guard
// (DiceRollResult.handlers.js: `const refusal = onDarkOnesLuck ? await
// onDarkOnesLuck(dieValue) : undefined; if (refusal) return;`) can consume
// it. Pre-fix the wrapper awaited WITHOUT `return`: the refusal payload was
// dropped at the wrapper in production (mitigated by #828's live offer-gate,
// but the caller-chain-consumes-return contract wasn't fully honest).
// Seam unique to this file: the CharSheet.jsx wrapper itself — the executor
// body is pinned in CharSheet.handlers4.test.jsx (#814) +
// CharSheet.featureRiders.test.jsx (spend lane), and the DRL consumer side
// in DiceRollResult.handlers.test.js + DiceRollResult.darkOnesLuck.test.jsx
// (#828). renderPopup is mocked here ONLY to CAPTURE popupHandlers — the
// CharSheet.modals.jsx wiring has its own lane files (CharSheet.modals.*).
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
const CHARACTER = 'Test Character';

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
// Tests — the wrapper forwards the executor's resolved value
// ---------------------------------------------------------------------------

describe("handleDarkOnesLuckWrapped — wrapper contract (B6-5)", () => {
  // The production defect: the wrapper awaited without `return`, so the #814
  // refusal payload never reached the #828 guard — its `if (refusal) return;`
  // leg was dead through this lane. Mutation face: dropping the `return`
  // fails exactly this pin (the accept path is undefined-shaped either way).
  it('forwards the #814 zero-uses refusal payload verbatim', async () => {
    mockStore.set(`${CHARACTER}:darkOnesLuckUses`, 0);
    await renderSheet();
    const handlers = await latestPopupHandlers();

    const result = await handlers.onDarkOnesLuck(7);

    // The executor's refusal payload verbatim — the #814 contract shape
    // (CharSheet.handlers4.test.jsx's zero-uses pin, 5e rest economy).
    expect(result.type).toBe('popup');
    expect(result.payload.type).toBe('automation_info');
    expect(result.payload.name).toBe("Dark One's Own Luck");
    expect(result.payload.description).toBe("Dark One's Own Luck has no uses remaining. Recharges on a Short or Long Rest.");
    // The refusal face spends nothing — the zero-write contract rides through
    // the wrapper unchanged.
    expect(mockStore.get(`${CHARACTER}:darkOnesLuckUses`)).toBe(0);
  });

  it('forwards undefined on the accept path (a truthy forward would eat every successful click)', async () => {
    mockStore.set(`${CHARACTER}:darkOnesLuckUses`, 1);
    await renderSheet();
    const handlers = await latestPopupHandlers();

    const result = await handlers.onDarkOnesLuck(7);

    // The accept path resolves with nothing — the #828 guard's `if (refusal)`
    // must NOT see a payload here (the spend lane proceeds untouched).
    expect(result).toBeUndefined();
    // The spend landed, and the wrapper's darkOnesLuckValue plumbing reached
    // the executor (the log row names the forwarded die face).
    expect(mockStore.get(`${CHARACTER}:darkOnesLuckUses`)).toBe(0);
    const { addEntry } = await import('../../services/ui/logService.js');
    expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
      type: 'ability_use',
      abilityName: "Dark One's Own Luck",
      description: expect.stringContaining('+1d10(7)'),
    }));
  });
});