// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 20:18:47
/**
 * CharActions.sleepShakeRow.test.jsx — Q5-C sleep-shake door AFFORDANCE lane
 * (owner ruling 2026-11-29, Option C wire-up; W8=A door-WIDEN owner ruling
 * 2026-11-30). Sibling mirror of CharActions.automationHandler.test.jsx (same
 * full-CharActions integration recipe), pinned here and nowhere else:
 * - the runtime-only "Shake Awake" row gate, BOTH legs, as positive+negative
 *   tables: (te leg, Q5-C) 'sleep_staged' te on EITHER ladder stage, scalar
 *   AND array targets; OR (condition leg, W8) 'unconscious' condition with NO
 *   te — monster cs-row shape, player runtime shape, monster-runtime superset
 *   (Eyebite/rider writes); absent for awake boards, self-only sleepers,
 *   foreign te;
 * - one press rides the sibling press lane end-to-end: handleAutomationAction
 *   → executeHandler with the handler-contract payload {type:'sleep_shake',
 *   range:'5 ft'}, the {type:'modal', modalName:'sleepShake'} result lands on
 *   modalState.sleepShakeModal through the real modalMap (the CLA-384/MN-016
 *   silent-drop class this door must never re-enter), and — W9=B — the press
 *   CHARGES NOTHING: the spend defers to SleepShakeModal's confirm seam.
 * OWNERSHIP: this file owns the press-time spend deferral ("the gate reads the
 * spent slot" is the confirm-side deny lane) — see
 * modals/shared/SleepShakeModal.economy-charge.test.jsx, which defers here.
 * Modal behavior: modals/shared/SleepShakeModal.test.jsx (real stack, incl.
 * the 'inactive' chargeSlotState lane) + SleepShakeModal.economy-charge.test.jsx.
 * Mount key: CharActionModals.secondary-targets.test.jsx.
 */
import { render, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import CharActions from './CharActions.jsx';
import { DiceRollContext } from '../../hooks/combat/DiceRollContext.js';
import { executeHandler } from '../../services/automation/index.js';
import { chargeSlot } from '../../services/combat/chargeEconomy.js';

const _hooks = vi.hoisted(() => ({ setModalState: vi.fn(), activeConditions: {} }));

// Affordance gate store: key → value for the useRuntimeValue seam
// ('targetEffects' AND the W8 condition leg's 'combatSummary' → 'creatures'
// subscription). W8 runtime condition reads (imperative getRuntimeValue over
// peer buckets) serve from _hooks.activeConditions — key → stored array.
const _runtimeStore = {};

vi.mock('../../hooks/runtime/useSyncedState.js', () => ({
  useSyncedState: vi.fn((_ns, key, defaultValue) => [defaultValue ?? null, vi.fn()]),
}));

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn((name, key) => (key === 'activeConditions' ? _hooks.activeConditions[name] ?? null : null)),
  setRuntimeValue: vi.fn(() => Promise.resolve()),
  getStore: vi.fn(() => new Map()),
  useRuntimeValue: vi.fn((_ns, key) => _runtimeStore[key] ?? null),
  listeners: new Map(),
}));

vi.mock('../../hooks/combat/useLoggedDiceRoll.js', () => ({
  default: vi.fn(() => ({
    rollAttack: vi.fn(), rollDamage: vi.fn(), rollSkillCheck: vi.fn(), rollAbilityCheck: vi.fn(),
  })),
}));

vi.mock('../../services/automation/index.js', () => ({
  executeHandler: vi.fn(),
}));

vi.mock('../../services/combat/automation/automationService.js', () => ({
  hasAutomation: vi.fn((feature) => !!(feature?.automation)),
  collectWeaponMastery: vi.fn(() => ({ baseMastery: null, extraMasteries: [] })),
  evaluateAutoExpression: vi.fn(() => null),
}));

vi.mock('../../hooks/combat/useActionSpellMetamagic.js', () => ({
  useActionSpellMetamagic: vi.fn(() => ({
    pendingActionMetamagic: null, handleActionMetamagicConfirm: vi.fn(), handleActionMetamagicSkip: vi.fn(),
    handleActionSpellDamageClick: vi.fn(), handleSpellAttackClick: vi.fn(), handleSpellDamageClick: vi.fn(),
  })),
}));

vi.mock('../../hooks/combat/useActionPopup.js', () => ({
  showWeaponMasteryPopup: vi.fn(),
  buildFeatureDetailHtml: vi.fn(() => null),
}));

vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

// W9=B (owner ruling 2026-11-30): the PRESS must not charge — 'modal' results
// defer to SleepShakeModal's confirm seam (owned by
// SleepShakeModal.economy-charge.test.jsx). Mocking chargeEconomy lets the
// press test below assert zero press-time calls.
vi.mock('../../services/combat/chargeEconomy.js', () => ({
  chargeSlot: vi.fn(() => true),
  refundSlot: vi.fn(() => true),
  chargeMovement: vi.fn(() => 0),
}));

vi.mock('../../hooks/combat/useSpellMetamagicFlow.js', () => ({
  useSpellMetamagicFlow: vi.fn(() => ({
    pendingMetamagic: null, gateMetamagic: vi.fn(), handleConfirm: vi.fn(), handleSkip: vi.fn(),
    pendingAid: null, handleAidConfirm: vi.fn(), handleAidSkip: vi.fn(),
    pendingGreaterRestoration: null, handleGreaterRestorationConfirm: vi.fn(), handleGreaterRestorationSkip: vi.fn(),
    pendingRemoveCurse: null, handleRemoveCurseConfirm: vi.fn(), handleRemoveCurseSkip: vi.fn(),
  })),
}));

vi.mock('../../hooks/combat/useSpellUpcastFlow.js', () => ({
  useSpellUpcastFlow: vi.fn(() => ({ buildUpcastLevels: vi.fn(() => []) })),
}));

vi.mock('../../services/automation/handlers/combat/saveAttackHandler.js', () => ({
  isExhausted: vi.fn(() => false),
}));

vi.mock('../../services/combat/buffs/buffService.js', () => ({
  getInnateSorceryBonus: vi.fn(() => ({ saveDcBonus: 0 })),
}));

vi.mock('../../services/rules/combat/damageUtils.js', () => ({
  getTargetFromAttacker: vi.fn(() => null),
  getCombatContext: vi.fn(() => Promise.resolve(null)),
  getAttackerTargetName: vi.fn(() => null),
}));

vi.mock('../../services/ui/sanitize.js', () => ({
  sanitizeHtml: vi.fn((html) => html),
}));

vi.mock('../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => ({ creatures: [] })),
  getCurrentCombatRound: vi.fn(() => 1),
  getActiveCreatureName: vi.fn(() => 'TestCharacter'),
  loadCombatSummary: vi.fn(() => Promise.resolve({ lastAttack: null })),
}));

vi.mock('../../services/npcs/monsterUtils.js', () => ({
  getMonsterData: vi.fn(() => Promise.resolve(null)),
}));

vi.mock('../../services/rules/core/attackCalc.js', () => ({
  parseMagicItemName: vi.fn((name) => ({ baseName: name })),
}));

vi.mock('../../services/character/classFeatures.js', () => ({
  getClassFeatures: vi.fn(() => ({ maxFocusPoints: 2 })),
}));

vi.mock('../../services/character/featRangeService.js', () => ({
  computeFeatRangeEffects: vi.fn(() => Promise.resolve(null)),
}));

vi.mock('../../services/dice/diceRoller.js', () => ({
  rollExpression: vi.fn(() => ({ total: 5, rolls: [3, 2], modifier: 0 })),
  rollExpressionDoubled: vi.fn(() => ({ total: 10, rolls: [3, 2, 3, 2], modifier: 0 })),
}));

vi.mock('../../services/rules/features/friendsService.js', () => ({
  endFriendsOnHostileAction: vi.fn(),
}));

vi.mock('../../services/rules/features/invisibilityService.js', () => ({
  endInvisibilityOnHostileAction: vi.fn(),
}));

vi.mock('./useInitiativeEffects.js', () => ({
  default: vi.fn(),
}));

vi.mock('./CharBonusActions.jsx', () => ({
  default: vi.fn(() => <div data-testid="char-bonus-actions">CharBonusActions</div>),
}));

vi.mock('./CharActionModals.jsx', () => ({
  default: vi.fn(() => <div data-testid="char-action-modals">CharActionModals</div>),
}));

vi.mock('./CharActionSpellPopups.jsx', () => ({
  default: vi.fn(() => <div data-testid="char-action-spell-popups">CharActionSpellPopups</div>),
}));

vi.mock('./useCharActionModals.js', () => ({
  default: vi.fn(() => ({
    pendingDamage: null, modalState: {}, setModalState: _hooks.setModalState,
    resolveAttackDamage: vi.fn(), resumeAttackPipeline: vi.fn(),
  })),
}));

vi.mock('./modals/shared/SecondaryTargetModal.jsx', () => ({
  default: vi.fn(() => <div data-testid="secondary-target-modal">SecondaryTargetModal</div>),
}));

vi.mock('./modals/TacticalMasterModal.jsx', async () => {
  const { createTacticalMasterModalMock } = await import('./CharActions.test-utils.jsx');
  return createTacticalMasterModalMock();
});

vi.mock('../../services/automation/handlers/combat/weaponMasteryHandler.js', () => ({
  applyMasteryEffect: vi.fn(() => Promise.resolve()),
}));

vi.mock('./useAttackDamageResolution.js', () => ({
  normalizeAutoDamage: vi.fn((autoDamage) => ({ attack: autoDamage, ctxOverrides: {} })),
}));

vi.mock('../../services/automation/contextBuilder.js', () => ({
  buildAttackContext: vi.fn(() => Promise.resolve({ hitBonus: 5 })),
  buildAttackContextSync: vi.fn(() => ({ hitBonus: 5 })),
}));

const basePlayerStats = {
  name: 'TestCharacter', rules: '5e', level: 5, attacks: [], actions: [],
  spellAbilities: { spells: [], toHit: 5, saveDc: 13 },
  abilities: [{ name: 'STR', bonus: 3 }], proficiency: 3,
};

const sleepTe = (target, stage = 'unconscious') => ({
  target, effect: 'sleep_staged', source: 'EvilMage',
  condition: stage, stage, dc: 15, saveType: 'WIS',
});

// helpers (module-scope: the queries run against document by default)
function getRow() {
  const nodes = Array.from(document.querySelectorAll('b'));
  return nodes.find(n => n.textContent === 'Shake Awake:') || null;
}

function clearGateStores() {
  Object.keys(_runtimeStore).forEach(k => delete _runtimeStore[k]);
  Object.keys(_hooks.activeConditions).forEach(k => delete _hooks.activeConditions[k]);
}

function renderCharActions(stats = basePlayerStats) {
  const setPopupHtml = vi.fn();
  const utils = render(
    <DiceRollContext.Provider value={{ popupHtml: null, setPopupHtml }}>
      <CharActions playerStats={stats} campaignName="test-campaign" />
    </DiceRollContext.Provider>
  );
  return { setPopupHtml, unmount: utils.unmount };
}

// A press with a sleeper on the board: returns the payload the (mocked)
// executeHandler resolves with, so assertions can pin the landing exactly.
const PRESS_PAYLOAD = {
  attackerName: 'TestCharacter', campaignName: 'test-campaign',
  targets: ['Goblin A'], rangeFeet: 5, featureName: 'Shake Awake',
};

describe('CharActions — Q5-C "Shake Awake" affordance gate', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearGateStores();
    globalThis.fetch = vi.fn().mockResolvedValue({ json: () => Promise.resolve([]) });
  });

  it('te gate: row renders when ANOTHER creature carries sleep_staged te (either ladder stage, scalar AND array target) and never for empty/foreign/self-only boards', () => {
    const cases = [
      { label: "stage-2 'unconscious' te", store: { targetEffects: [sleepTe('Goblin A')] }, expectRow: true },
      { label: "stage-1 'incapacitated' escalation te", store: { targetEffects: [sleepTe('Goblin A', 'incapacitated')] }, expectRow: true },
      { label: 'array te target including self', store: { targetEffects: [{ ...sleepTe('Goblin A'), target: ['Goblin A', 'TestCharacter'] }] }, expectRow: true },
      { label: 'empty board store', store: {}, expectRow: false },
      { label: 'foreign te only', store: { targetEffects: [{ target: 'Goblin A', effect: 'hex_save_disadvantage', source: 'Witch' }] }, expectRow: false },
      { label: 'self-only sleeper (cannot shake yourself)', store: { targetEffects: [sleepTe('TestCharacter')] }, expectRow: false },
    ];
    cases.forEach(({ label, store, expectRow }) => {
      Object.assign(_runtimeStore, store);
      const { unmount } = renderCharActions();
      const row = getRow();
      if (expectRow) expect(row, label).toBeTruthy();
      else expect(row, label).toBeNull();
      unmount();
      clearGateStores();
    });
  });

  it('W8 condition gate: row renders when ANOTHER creature is UNCONSCIOUS with no te (monster cs-row, player runtime, monster-runtime/Eyebite shapes) and never for awake/self-only boards', () => {
    const cases = [
      { label: 'monster cs-row conditions[].key', creatures: [{ name: 'Goblin A', type: 'monster', conditions: [{ key: 'unconscious' }] }], runtime: {}, expectRow: true },
      { label: 'player runtime activeConditions', creatures: [{ name: 'Ally', type: 'player' }], runtime: { Ally: ['unconscious'] }, expectRow: true },
      { label: 'monster runtime activeConditions (Eyebite Asleep writes the target bucket)', creatures: [{ name: 'Orc', type: 'monster' }], runtime: { Orc: ['unconscious', 'poisoned'] }, expectRow: true },
      { label: 'awake cs board (noise conditions, no te)', creatures: [{ name: 'Goblin A', type: 'monster', conditions: [{ key: 'poisoned' }] }, { name: 'Ally', type: 'player' }], runtime: {}, expectRow: false },
      { label: 'self-only sleeper, cs-row shape', creatures: [{ name: 'TestCharacter', type: 'player', conditions: [{ key: 'unconscious' }] }], runtime: {}, expectRow: false },
      { label: 'self-only sleeper, runtime shape', creatures: [{ name: 'TestCharacter', type: 'player' }], runtime: { TestCharacter: ['unconscious'] }, expectRow: false },
    ];
    cases.forEach(({ label, creatures, runtime, expectRow }) => {
      _runtimeStore.creatures = creatures;
      Object.assign(_hooks.activeConditions, runtime);
      const { unmount } = renderCharActions();
      const row = getRow();
      if (expectRow) expect(row, label).toBeTruthy();
      else expect(row, label).toBeNull();
      unmount();
      clearGateStores();
    });
  });

  it('press dispatches the handler contract exactly once, lands the modal on modalState.sleepShakeModal through the real modalMap, and DEFERS the economy charge (W9=B)', async () => {
    executeHandler.mockResolvedValue({ type: 'modal', modalName: 'sleepShake', payload: PRESS_PAYLOAD });
    _runtimeStore.targetEffects = [sleepTe('Goblin A')];
    renderCharActions();

    await act(async () => { fireEvent.click(getRow()); });

    // Handler-contract payload through the sibling lane.
    expect(executeHandler).toHaveBeenCalledTimes(1);
    expect(executeHandler).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Shake Awake',
        automation: { type: 'sleep_shake', range: '5 ft' },
      }),
      basePlayerStats,
      'test-campaign',
      undefined,
      undefined,
    );
    // The 'modal' result lands through the real modalMap — never silently
    // dropped (CLA-384/MN-016 class).
    await waitFor(() => expect(_hooks.setModalState).toHaveBeenCalledWith({ sleepShakeModal: PRESS_PAYLOAD }));
    // W9=B: opening the chooser charges NOTHING — the spend defers to
    // SleepShakeModal's confirm seam.
    expect(chargeSlot).not.toHaveBeenCalled();
  });
});