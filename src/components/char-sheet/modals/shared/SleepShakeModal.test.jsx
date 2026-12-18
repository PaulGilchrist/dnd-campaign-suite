// @maintained-by-ai 2026-12-13
/**
 * SleepShakeModal.test.jsx — the Q5-C sleep-shake DOOR (owner ruling 2026-11-29,
 * Option C wire-up of the #1957–#1959 sleep_shake family). Mirror of
 * HypnoticPatternShakeModal.test.jsx (the sibling chooser).
 *
 * NOT owned here (do NOT re-grow): the economy legs — charge order,
 * no-double-spend, Cancel-spends-nothing and the mocked-chargeSlotState
 * exhausted deny — live in SleepShakeModal.economy-charge.test.jsx; the
 * chargeEconomy off-switch zero-write guarantee lives in chargeEconomy.test.js;
 * opener-chain gate in CharActions.sleepShakeRow.test.jsx, routing in
 * useCharActionsAutomation.test.condition-modals.js, mount key in
 * CharActionModals.secondary-targets.test.jsx.
 *
 * OWNED HERE:
 * - chooser render/gating (radios, disabled button, selection label, the
 *   featureName fallback single-source pin — G12a unified it to 'Shake Awake';
 *   the custom-name carry pin added by the #632-artifact head #2 fix,
 *   processing face, rejected-confirm error face).
 * - confirm raw-arg capture: wakeSleepTarget(campaign, target, 'shaken awake')
 *   BEFORE handleConfirm(action, {name}, campaign, null, target) — order is
 *   load-bearing (one condition log only; #1413 te-strip seam) — plus the two
 *   inertness pins on the same press: the damage lane (wakeSleepOnDamage) and
 *   the modal's own log rows (handleConfirm owns ability_use) are never touched.
 * - REAL-lane end-to-end strip: the real sleepShakeHandler.handleConfirm + the
 *   real sleepService.wakeSleepTarget (vi.importActual delegation over the
 *   mocked seams — wakeOnDamageShake.js:8 'strict-mock test suites keep
 *   intercepting the same module identities') strip the sleep_staged te, wake
 *   the condition exactly once, compose the wake + ability_use log rows, and
 *   run the REAL chargeSlot over the flag-less store as a zero-write no-op.
 * - W8 te-absent end-to-end (owner ruling 2026-11-30 W8=A): with NO
 *   sleep_staged te, the real wakeSleepTarget no-ops (false, ZERO campaign
 *   writes, never a throw) and handleConfirm is the real worker — condition
 *   strip + exactly one condition-removed row + one ability_use row.
 * - G8a=B (lane GY, owner ruling 2026-11-30): the real-stack deny pins —
 *   enforcement ON + spent Action over the REAL chargeEconomy + REAL
 *   logFeatureRefusal: zero store writes, real shake_awake_refused row, error
 *   face, modal stays open; the custom-featureName twin (#632-artifact head
 *   #2) proves the refusal row carries the name the action claimed.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import SleepShakeModal from './SleepShakeModal.jsx';

const CAMPAIGN = 'test-campaign';

// ── Seam mocks ──
// confirm seam: module-path as the MODAL imports it, same
// resolved identity the real-lane delegation below swaps through.
vi.mock('../../../../services/automation/handlers/spells/sleepShakeHandler.js', () => ({
  handleConfirm: vi.fn(async () => ({
    type: 'popup',
    payload: { type: 'automation_info', name: 'Shake Awake', description: 'Goblin A is no longer affected by Sleep.' },
  })),
}));
vi.mock('../../../../services/rules/features/sleepService.js', () => ({
  wakeSleepTarget: vi.fn(() => true),
  // The damage lane — present only so the inertness pin can prove the door
  // never routes through it.
  wakeSleepOnDamage: vi.fn(() => false),
}));
vi.mock('../../../../hooks/ui/useOverlayEntranceFocus.js', () => ({
  useOverlayEntranceFocus: vi.fn(),
}));

// Real-lane runtime-store recipe (fix#23/#41 family): plain closures over a
// fake store, narrow enough for sleepService + wakeOnDamageShake only.
vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => {
  const store = {};
  const reads = [];
  const writes = [];
  const getRuntimeValue = (name, key) => {
    reads.push([name, key]);
    return (store[name] && store[name][key]) ?? null;
  };
  const setRuntimeValue = (name, key, value) => {
    writes.push([name, key, JSON.parse(JSON.stringify(value))]);
    store[name] = { ...(store[name] || {}), [key]: value };
    return Promise.resolve();
  };
  // Drain-to-evict: mirror the real deleteRuntimeKey so reads after the last
  // row drains observe the eviction (absence), not a stale row.
  const deleteRuntimeKey = vi.fn((name, key) => {
    if (store[name]) {
      delete store[name][key];
    }
    return Promise.resolve();
  });
  return { getRuntimeValue, setRuntimeValue, deleteRuntimeKey, __store: store, __reads: reads, __writes: writes };
});
vi.mock('../../../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));
vi.mock('../../../../services/rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(async () => ({
    creatures: [
      { name: 'Goblin A', type: 'monster', conditions: [{ key: 'unconscious' }] },
      { name: 'Hero', type: 'player' },
    ],
  })),
}));
vi.mock('../../../../services/rules/combat/rangeCheck.js', () => ({
  isWithinRange: vi.fn(async () => true),
}));
vi.mock('../../../../services/automation/common/targetResolver.js', () => ({
  resolveMapPositions: vi.fn(),
}));
// sleepService's module graph (exactly the names it binds).
vi.mock('../../../../services/automation/index.js', () => ({
  executeHandler: vi.fn(),
}));
vi.mock('../../../../services/ui/storage.js', () => ({
  default: { set: vi.fn() },
}));
vi.mock('../../../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => null),
}));
vi.mock('../../../../services/combat/concentration/concentrationService.js', () => ({
  addConcentration: vi.fn(),
}));
vi.mock('../../../../services/npcs/monsterUtils.js', () => ({
  getMonsterData: vi.fn(async () => null),
}));
vi.mock('../../../../services/rules/effects/tranceRules.js', () => ({
  hasTranceTrait: vi.fn(() => false),
}));
vi.mock('../../../../services/automation/common/savePrompt.js', () => ({
  createSaveListener: vi.fn(),
}));
vi.mock('../../../../services/rules/effects/expirationQueue.js', () => ({
  addExpiration: vi.fn(),
}));

import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';
import { handleConfirm } from '../../../../services/automation/handlers/spells/sleepShakeHandler.js';
import { wakeSleepTarget, wakeSleepOnDamage } from '../../../../services/rules/features/sleepService.js';
import { addEntry } from '../../../../services/ui/logService.js';
import { emptyTurnEntry } from '../../../../services/combat/turnState.js';

function makeProps(overrides = {}) {
  return {
    attackerName: 'Hero',
    campaignName: CAMPAIGN,
    targets: ['Goblin A', 'Orc Warrior'],
    rangeFeet: 5,
    ...overrides,
  };
}

function selectAndShake() {
  fireEvent.click(document.querySelectorAll('input[type=radio]')[0]);
  fireEvent.click(screen.getByRole('button', { name: 'Shake Awake (Goblin A)' }));
}

describe('SleepShakeModal — chooser render (sibling mirror)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders header, RAW range copy, one radio per target, and a disabled Shake Awake button; empty targets render no radios and stay disabled', () => {
    const { unmount } = render(<SleepShakeModal {...makeProps({ featureName: 'Shake Awake' })} />);
    expect(screen.getByText('Shake Awake')).toBeInTheDocument();
    // W8 copy widen: the door is for ANY unconscious creature, not just Sleep's.
    expect(screen.getByText(/within 5 feet and unconscious/)).toBeInTheDocument();
    expect(document.querySelectorAll('input[type=radio]')).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Shake Awake (none)' })).toBeDisabled();
    unmount();

    render(<SleepShakeModal {...makeProps({ targets: [], featureName: 'Shake Awake' })} />);
    expect(document.querySelectorAll('input[type=radio]')).toHaveLength(0);
    expect(screen.getByRole('button', { name: 'Shake Awake (none)' })).toBeDisabled();
  });

  it('enables Shake Awake with the selected target name and updates when selection switches', () => {
    render(<SleepShakeModal {...makeProps({ featureName: 'Shake Awake' })} />);
    const radios = document.querySelectorAll('input[type=radio]');
    fireEvent.click(radios[1]);
    expect(screen.getByRole('button', { name: 'Shake Awake (Orc Warrior)' })).toBeEnabled();
    fireEvent.click(radios[0]);
    expect(screen.getByRole('button', { name: 'Shake Awake (Goblin A)' })).toBeEnabled();
  });

  it('featureName fallback single-source: header and dispatched action.name both default to "Shake Awake"', async () => {
    const onClose = vi.fn();
    render(<SleepShakeModal {...makeProps({ onClose })} />);
    expect(screen.getByText('Shake Awake')).toBeInTheDocument();
    selectAndShake();
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(handleConfirm.mock.calls[0][0].name).toBe('Shake Awake');
  });

  // #632-artifact head #2 (2026-12-18): the chooser button reads displayName
  // (the single-source law) — a custom feature name is never overridden by
  // the factory default on the button face. Mutant: reverting the button to
  // a hardcoded 'Shake Awake' turns this RED.
  it('chooser button label carries a custom featureName (single-source law — the button reads displayName)', () => {
    render(<SleepShakeModal {...makeProps({ featureName: 'Custom Wake' })} />);
    expect(screen.getByRole('button', { name: 'Custom Wake (none)' })).toBeDisabled();
    fireEvent.click(document.querySelectorAll('input[type=radio]')[0]);
    expect(screen.getByRole('button', { name: 'Custom Wake (Goblin A)' })).toBeEnabled();
  });
});

describe('SleepShakeModal — confirm lane (raw-arg capture + inertness)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('press wakes FIRST with the exact 3 raw args, then confirms with the handler-contract 5 args; the damage lane and the modal\'s own log rows are never touched', async () => {
    const order = [];
    wakeSleepTarget.mockImplementationOnce(() => { order.push('wake'); return true; });
    handleConfirm.mockImplementationOnce(async () => { order.push('confirm'); return { type: 'popup', payload: {} }; });
    const onClose = vi.fn();
    render(<SleepShakeModal {...makeProps({ onClose, featureName: 'Shake Awake' })} />);
    selectAndShake();

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(order).toEqual(['wake', 'confirm']);
    expect(wakeSleepTarget).toHaveBeenCalledTimes(1);
    expect(wakeSleepTarget).toHaveBeenCalledWith(CAMPAIGN, 'Goblin A', 'shaken awake');
    expect(handleConfirm).toHaveBeenCalledTimes(1);
    expect(handleConfirm).toHaveBeenCalledWith(
      { automation: { type: 'sleep_shake', range: '5 ft' }, name: 'Shake Awake' },
      { name: 'Hero' },
      CAMPAIGN,
      null,
      'Goblin A',
    );
    // Inertness pins on the same press: the door NEVER routes through the
    // damage-wake lane, and NEVER writes its own log rows (handleConfirm owns
    // ability_use — the sibling advisory path is NOT mirrored; a duplicate
    // would double-log).
    expect(wakeSleepOnDamage).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
  });

  it('processing face replaces the chooser/buttons, then closes when the shake resolves', async () => {
    const onClose = vi.fn();
    render(<SleepShakeModal {...makeProps({ onClose, featureName: 'Shake Awake' })} />);
    selectAndShake();
    expect(screen.getByText('Shaking target awake...')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Shake Awake/ })).not.toBeInTheDocument();
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  it('recovers from a rejected confirm automation: closes exactly once and surfaces the error', async () => {
    const err = new Error('shake confirm boom');
    handleConfirm.mockRejectedValueOnce(err);
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const onClose = vi.fn();
    render(<SleepShakeModal {...makeProps({ onClose, featureName: 'Shake Awake' })} />);
    selectAndShake();
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(spy).toHaveBeenCalledWith('[SleepShakeModal] Shake failed for target:', 'Goblin A', err);
    spy.mockRestore();
  });
});

describe('SleepShakeModal — real-lane end-to-end strip (te + condition + logs)', () => {
  let consoleSpy;
  beforeEach(async () => {
    vi.clearAllMocks(); // clears calls/results; the plain fake-store closures persist
    Object.keys(runtimeState.__store).forEach(k => delete runtimeState.__store[k]);
    runtimeState.__reads.length = 0;
    runtimeState.__writes.length = 0;
    // Delegate the two seam mocks to the REAL modules (the mocked leaf imports
    // — fake store, addEntry capture, getCombatContext — stay intercepted).
    const realSleep = await vi.importActual('../../../../services/rules/features/sleepService.js');
    const realShake = await vi.importActual('../../../../services/automation/handlers/spells/sleepShakeHandler.js');
    wakeSleepTarget.mockImplementation(realSleep.wakeSleepTarget);
    handleConfirm.mockImplementation(realShake.handleConfirm);
    consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    consoleSpy.mockRestore();
  });

  it('shaking a stage-2 monster sleeper: sleep_staged te shed, unconscious cleared exactly once (poisoned survives), wake + ability_use logs exact, zero condition double-log', async () => {
    runtimeState.__store.campaign = { targetEffects: [{
      target: 'Goblin A', effect: 'sleep_staged', source: 'EvilMage',
      condition: 'unconscious', stage: 'unconscious', dc: 15, saveType: 'WIS',
      duration: 'concentration', label: 'Sleep', logLabel: 'Sleep spell',
      unconsciousMinutes: 1, until: 'combat',
    }] };
    runtimeState.__store['Goblin A'] = { activeConditions: ['unconscious', 'poisoned'] };

    const onClose = vi.fn();
    render(<SleepShakeModal {...makeProps({ onClose, targets: ['Goblin A'], featureName: 'Shake Awake' })} />);
    selectAndShake();
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));

    // te shed: the last sleep row drains the campaign targetEffects bucket —
    // drain-to-evict DELETEs the key (deleteRuntimeKey), never a `[]` POST.
    expect(runtimeState.deleteRuntimeKey).toHaveBeenCalledWith('campaign', 'targetEffects', 'test-campaign');
    expect(runtimeState.__writes.filter(w => w[0] === 'campaign' && w[1] === 'targetEffects' && w[2].length === 0)).toHaveLength(0);
    expect(runtimeState.__store.campaign?.targetEffects).toBeUndefined();
    // condition wake: exactly ONE activeConditions write — the wake lane's —
    // poisoned survives, no double write from the (already-clean) confirm seam.
    const condWrites = runtimeState.__writes.filter(w => w[0] === 'Goblin A' && w[1] === 'activeConditions');
    expect(condWrites).toHaveLength(1);
    expect(condWrites[0][2]).toEqual(['poisoned']);
    // logs: ONE 'Sleep ends (shaken awake)' condition-removed row (wake lane,
    // per-instance source stamped) + ONE ability_use row (confirm seam — the
    // abilityName rides the dispatched action.name interpolation of the
    // single-source displayName; #625 landed this, #1957's value unchanged).
    // handleConfirm finds the conditions already gone → its own condition
    // strip/logs are inert.
    const conditionLogs = addEntry.mock.calls.filter(c => c[1]?.type === 'condition');
    expect(conditionLogs).toHaveLength(1);
    expect(conditionLogs[0][1]).toEqual({
      type: 'condition', action: 'removed', characterName: 'Goblin A',
      condition: 'Unconscious', reason: 'Sleep ends (shaken awake)', sourceName: 'EvilMage',
    });
    const abilityLogs = addEntry.mock.calls.filter(c => c[1]?.type === 'ability_use');
    expect(abilityLogs).toHaveLength(1);
    expect(abilityLogs[0][1]).toEqual(expect.objectContaining({
      characterName: 'Hero',
      abilityName: 'Shake Awake',
      targetName: 'Goblin A',
      description: 'Hero used an action to shake Goblin A out of its magical slumber.',
    }));
    expect(addEntry).toHaveBeenCalledTimes(2);
    // W9=B confirm-time charge over the REAL chargeEconomy: enforcement is
    // absent from the fake store ⇒ chargeSlotState is 'inactive', never a
    // deny, and the charge is a zero-write no-op — the wake side-effects above
    // complete byte-identical to pre-G8.
    expect(runtimeState.__writes.filter(w => w[0] === 'campaign' && w[1] === 'turnState')).toHaveLength(0);
    expect(consoleSpy).not.toHaveBeenCalled();
  });

  it('W8 te-absent sleeper (Eyebite/rider): wake lane no-ops with ZERO writes, the confirm seam strips the condition, exactly the expected log rows', async () => {
    // No sleep_staged te ANYWHERE on the board — the sleeper carries the
    // condition only (Eyebite Asleep writes the target bucket + an
    // eyebite_asleep te; the modal lane cares about the sleep te's absence).
    runtimeState.__store.campaign = { targetEffects: [] };
    runtimeState.__store['Goblin A'] = { activeConditions: ['unconscious', 'poisoned'] };

    const onClose = vi.fn();
    render(<SleepShakeModal {...makeProps({ onClose, targets: ['Goblin A'], featureName: 'Shake Awake' })} />);
    selectAndShake();
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));

    // wake no-op: the REAL wakeSleepTarget early-returns false (te absent)
    // BEFORE any store write — zero campaign-lane writes, not even a
    // te-filter-only rewrite. It never throws (the press reaches confirm).
    expect(runtimeState.__writes.filter(w => w[0] === 'campaign')).toHaveLength(0);
    // the REAL worker is the confirm seam: one condition write, poisoned survives
    const condWrites = runtimeState.__writes.filter(w => w[0] === 'Goblin A' && w[1] === 'activeConditions');
    expect(condWrites).toHaveLength(1);
    expect(condWrites[0][2]).toEqual(['poisoned']);
    // exactly ONE condition-removed row (monster-path gate: Incapacitated was
    // never present → no phantom log) + ONE ability_use row → 2 total.
    const conditionLogs = addEntry.mock.calls.filter(c => c[1]?.type === 'condition');
    expect(conditionLogs).toHaveLength(1);
    expect(conditionLogs[0][1]).toEqual(expect.objectContaining({
      type: 'condition', action: 'removed', characterName: 'Goblin A',
      condition: 'Unconscious', reason: 'Shake Awake (Sleep spell)',
    }));
    const abilityLogs = addEntry.mock.calls.filter(c => c[1]?.type === 'ability_use');
    expect(abilityLogs).toHaveLength(1);
    expect(abilityLogs[0][1]).toEqual(expect.objectContaining({
      characterName: 'Hero',
      abilityName: 'Shake Awake',
      targetName: 'Goblin A',
      description: 'Hero used an action to shake Goblin A out of its magical slumber.',
    }));
    expect(addEntry).toHaveBeenCalledTimes(2);
    expect(consoleSpy).not.toHaveBeenCalled();
  });

  // G8a=B (lane GY, owner ruling 2026-11-30) — confirm-time DENY over the
  // REAL chargeEconomy + refusalLog lanes (only addEntry/the store fake are
  // intercepted): enforcement ON with the Action already spent ⇒ the press
  // refuses with ZERO writes, refuses via the real shared refusal-row helper
  // (automationType shake_awake_refused), and keeps the modal open.
  it('G8a=B enforcement ON + spent Action: confirm denies — zero store writes, real shake_awake_refused row, error face, no close', async () => {
    runtimeState.__store.campaign = {
      enforcement: { mode: 'on', actionEconomy: true, movementBudget: true },
      turnState: { Hero: { ...emptyTurnEntry(), actionsUsed: 1 } },
      targetEffects: [],
    };

    const onClose = vi.fn();
    render(<SleepShakeModal {...makeProps({ onClose, targets: ['Goblin A'], featureName: 'Shake Awake' })} />);
    selectAndShake();
    await waitFor(() => expect(addEntry).toHaveBeenCalled());

    expect(runtimeState.__writes).toHaveLength(0); // no wake, no charge, nothing
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByText(/no Action remaining this turn/)).toBeInTheDocument();
    expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
      type: 'automation',
      automationType: 'shake_awake_refused',
      reason: 'no action remaining',
      characterName: 'Hero',
      abilityName: 'Shake Awake',
      description: 'Shake Awake refused: Hero has no Action remaining this turn. Nothing spent.',
    }));
    // refusalLog frames it as <featureName> refused: … — not an ability_use.
    expect(addEntry.mock.calls[0][1].type).toBe('automation');
    expect(consoleSpy).not.toHaveBeenCalled();
  });

  // #632-artifact head #2 (2026-12-18): the refusal row's featureName is the
  // single-source displayName — a custom feature's refusal never logs a name
  // the action never claimed (#484 coherence, the same law #625 landed for
  // handleConfirm). The automationType slug follows the name fleet-wide
  // (refusalLog.js featureSlug); the machine token is `reason`. Mutant:
  // reverting the refusal to a hardcoded 'Shake Awake' turns this RED.
  it('G8a=B deny carries a CUSTOM featureName into the refusal row — abilityName + description + slug all follow displayName', async () => {
    runtimeState.__store.campaign = {
      enforcement: { mode: 'on', actionEconomy: true, movementBudget: true },
      turnState: { Hero: { ...emptyTurnEntry(), actionsUsed: 1 } },
      targetEffects: [],
    };

    const onClose = vi.fn();
    render(<SleepShakeModal {...makeProps({ onClose, targets: ['Goblin A'], featureName: 'Custom Wake' })} />);
    fireEvent.click(document.querySelectorAll('input[type=radio]')[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Custom Wake (Goblin A)' }));
    await waitFor(() => expect(addEntry).toHaveBeenCalled());

    expect(runtimeState.__writes).toHaveLength(0); // no wake, no charge, nothing
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByText(/Custom Wake refused/)).toBeInTheDocument();
    expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
      type: 'automation',
      automationType: 'custom_wake_refused',
      reason: 'no action remaining',
      characterName: 'Hero',
      abilityName: 'Custom Wake',
      description: 'Custom Wake refused: Hero has no Action remaining this turn. Nothing spent.',
    }));
    expect(consoleSpy).not.toHaveBeenCalled();
  });
});
