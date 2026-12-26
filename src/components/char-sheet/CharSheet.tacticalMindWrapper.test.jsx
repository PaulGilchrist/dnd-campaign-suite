// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-20 — C4 wrapper contract (owner-approved triage —
// the tactical twin of B6-5): CharSheet's popupHandlers.onTacticalMind
// (handleTacticalMindWrapped) must FORWARD the executor's resolved value —
// pre-fix the wrapper awaited WITHOUT `return`, dropping it at the wrapper.
// The B6-6 DRL guard (DiceRollResult.handlers.js: `const refusal =
// onTacticalMind ? await onTacticalMind({ dieValue, success }) : undefined;
// if (refusal) return;`) consumes that return. Doubly inert today — the
// handleTacticalMind executor (CLA-352) returns NOTHING on any leg (its
// refusal honesty rides popup + log) — but the caller-chain-consumes-return
// contract must be honest BEFORE any executor grows a payload. Mirror:
// CharSheet.darkOnesLuckWrapper.test.jsx (B6-5). Seam unique to this file:
// the CharSheet.jsx wrapper itself — the executor body is pinned in
// CharSheet.handlers4.test.jsx (handleTacticalMind describe), and the DRL
// consumer side in DiceRollResult.handlers.test.js. renderPopup is mocked
// here ONLY to CAPTURE popupHandlers — the CharSheet.modals.jsx wiring has
// its own lane files (CharSheet.modals.*).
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
// real; ONLY handleTacticalMind is overridden so the wrapper's FORWARD can be
// pinned on a payload leg — the real executor resolves undefined on EVERY leg
// today (its refusal honesty rides popup + log, pinned in
// CharSheet.handlers4.test.jsx), so a real-executor pin would have no
// mutation face for the dropped `return`. The accept-path pin below uses the
// real resolved shape (undefined).
vi.mock('./CharSheet.handlers.js', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    handleTacticalMind: vi.fn(),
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
  // alongside the tactical die/success plumbing.
  sharedPopupReturnValue.popupHtml = { name: 'Athletics Check', rolls: [15], bonus: 3 };
});

// ---------------------------------------------------------------------------
// Tests — the wrapper forwards the executor's resolved value
// ---------------------------------------------------------------------------

describe("handleTacticalMindWrapped — wrapper contract (C4, tactical twin of B6-5)", () => {
  // The production defect: the wrapper awaited without `return`, so the
  // executor's resolved value never reached the B6-6 DRL guard's
  // `if (refusal) return;` leg. Mutation face: dropping the `return` fails
  // exactly this pin (the accept path is undefined-shaped either way).
  it('forwards the executor resolved refusal payload verbatim through the wrapper', async () => {
    // The #814 infoPopup contract shape the executor would grow a payload
    // with — its twin handleDarkOnesLuck already returns exactly this shape
    // on its refusal leg (the #814 zero-uses face).
    const refusalPayload = {
      type: 'popup',
      payload: {
        type: 'automation_info',
        name: 'Tactical Mind',
        description: '<b>Tactical Mind</b><br/>No Second Wind uses remaining.',
      },
    };
    const { handleTacticalMind } = await import('./CharSheet.handlers.js');
    vi.mocked(handleTacticalMind).mockResolvedValue(refusalPayload);

    await renderSheet();
    const handlers = await latestPopupHandlers();

    const result = await handlers.onTacticalMind({ dieValue: 7, success: false });

    // Verbatim — the SAME object the executor resolved with, field-for-field
    // the B6-5 template pin's shape (type/payload.type/name).
    expect(result).toBe(refusalPayload);
    expect(result.type).toBe('popup');
    expect(result.payload.type).toBe('automation_info');
    expect(result.payload.name).toBe('Tactical Mind');

    // The wrapper's plumbing into the executor: the popup's dieValue rides
    // as tacticalMindDie and the GM-declared success as tacticalSuccess,
    // alongside the check popup's own fields (the spread).
    expect(handleTacticalMind).toHaveBeenCalledWith(
      stats,
      CAMPAIGN,
      { name: 'Athletics Check', rolls: [15], bonus: 3, tacticalMindDie: 7, tacticalSuccess: false },
      sharedPopupReturnValue.setPopupHtml,
    );
  });

  it('forwards undefined on the accept path (the real executor shape today — a truthy forward would eat every successful click)', async () => {
    const { handleTacticalMind } = await import('./CharSheet.handlers.js');
    vi.mocked(handleTacticalMind).mockResolvedValue(undefined);

    await renderSheet();
    const handlers = await latestPopupHandlers();

    const result = await handlers.onTacticalMind({ dieValue: 7, success: true });

    // The accept path resolves with nothing — the B6-6 guard's `if (refusal)`
    // must NOT see a payload here (the declared face lands untouched).
    expect(result).toBeUndefined();
    // The GM-declared success rides through as tacticalSuccess (the spend
    // lane's own facts — uses/log — are pinned in CharSheet.handlers4.test.jsx).
    expect(handleTacticalMind).toHaveBeenCalledWith(
      stats,
      CAMPAIGN,
      { name: 'Athletics Check', rolls: [15], bonus: 3, tacticalMindDie: 7, tacticalSuccess: true },
      sharedPopupReturnValue.setPopupHtml,
    );
  });
});