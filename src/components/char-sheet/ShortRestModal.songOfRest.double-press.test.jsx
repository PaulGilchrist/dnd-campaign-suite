// @maintained-by-ai 2026-12-17
// Regression pin (fixpass#561 — ASYNC-COMMIT-FACE WITH STATE-FLAG-ONLY GUARD
// family from the #559 latch-class scan, member 1): ShortRestModal
// handleApplySongOfRest. The modal-local commit closure wrapped imported
// applyHealingToTarget behind `await getCombatContext` (a real network GET,
// widened by the single-flight change-data dedupe joining an already-pending
// read), and its guard — the songOfRestApplied state flag — was set AFTER the
// await. SongOfRestSection never disabled the button during the await, so a
// double-press inside the fetch window (or a same-tick raw double-dispatch —
// the second press runs the stale closure before React re-renders) rolled TWO
// dice, applied the heal TWICE (setRecoveredHp double-accumulated via the
// functional updater) and wrote TWO Song-of-Rest roll-log rows. The
// confirmStartedRef latch (HypnoticPatternShakeModal/SleepShakeModal idiom)
// is claimed SYNCHRONOUSLY before the first await and HELD for the modal's
// life — the lenient getCombatContext cannot reject (damageUtils.js catch →
// null), so there is no reject path to release into, and the applied state
// flag (now purely the RENDER gate) unmounts the section on settle.
// Mutant-discriminating: with the state-flag guard alone the second press
// re-enters (getCombatContext + rollDice + applyHealingToTarget times(2),
// two rows, doubled total). Raw-dispatchEvent double-press shape
// (#511/#521/#526 mutant-discriminating discipline, #548/#555 harness
// template; deferred-promise hanging-await leg per #553).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import ShortRestModal from './ShortRestModal.jsx';
import { rollDice } from '../../services/dice/diceRoller.js';

const getRuntimeValueMock = vi.fn(() => null);
const setRuntimeValueMock = vi.fn();
const setRuntimeBatchMock = vi.fn();
const getCombatContextMock = vi.fn(() => Promise.resolve(null));
const applyHealingToTargetMock = vi.fn(() => null);

// Exactly the symbols ShortRestModal (and its unmocked CreatureSelectionModal
// deps) import — the ShortRestModal.test.jsx mock set.
vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: (...args) => getRuntimeValueMock(...args),
  setRuntimeValue: (...args) => setRuntimeValueMock(...args),
  setRuntimeBatch: (...args) => setRuntimeBatchMock(...args),
  useRuntimeValue: (...args) => getRuntimeValueMock(...args),
}));

// Deterministic stand-ins (no real dice): every roll is a 4.
vi.mock('../../services/dice/diceRoller.js', () => ({
  rollDice: vi.fn((count, _die) => ({ total: count * 4, rolls: Array(count).fill(4) })),
}));

vi.mock('../../services/rules/effects/restRules.js', async () => {
  const constants = await import('../../services/rules/effects/restRules-constants.js');
  return {
    getHitDieSize: vi.fn(() => 8),
    computeHitDieRecovery: vi.fn((roll, conBonus) => Math.max(1, roll + conBonus)),
    getShortRestResourceLabels: vi.fn((playerStats) => constants.getShortRestResourceLabels(playerStats)),
    applyShortRest: vi.fn(async () => ({})),
  };
});

// Bard feature face: the song die is offered (d6).
vi.mock('../../services/character/classFeatures.js', () => ({
  getClassFeatures: vi.fn(() => ({ songOfRestDie: 6, maxSorceryPoints: 5 })),
}));

vi.mock('../../services/combat/automation/automationService.js', () => ({
  evaluateAutoExpression: vi.fn(() => 2),
}));

vi.mock('../../services/rules/combat/damageUtils.js', () => ({
  getCombatContext: (...args) => getCombatContextMock(...args),
}));

vi.mock('../../services/rules/combat/applyHealing.js', () => ({
  applyHealingToTarget: (...args) => applyHealingToTargetMock(...args),
}));

vi.mock('../../services/ui/dataLoader.js', () => ({
  loadSpellData: vi.fn(() => Promise.resolve([])),
}));

vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve({})),
}));

const mockCampaignName = 'test-campaign';

// Producer-faithful combat board: the song heal rides the combat branch.
const combatSummary = { creatures: [{ name: 'Thorin', type: 'player', currentHp: 30, maxHp: 45 }] };

function createPlayerStats(overrides = {}) {
  return {
    name: 'Thorin',
    level: 5,
    hitPoints: 45,
    proficiency: 3,
    abilities: [
      { name: 'Constitution', bonus: 2 },
      { name: 'Charisma', bonus: 3 },
    ],
    class: { name: 'Bard', major: { name: 'Lore' } },
    automation: { passives: [], actions: [] },
    spellAbilities: {
      spell_slots_level_1: 4,
      spell_slots_level_2: 3,
      spells: [],
    },
    inventory: { equipped: [] },
    ...overrides,
  };
}

function renderModal(overrides = {}) {
  const playerStats = createPlayerStats(overrides);
  const onClose = vi.fn();
  const onComplete = vi.fn();
  const rendered = render(
    <ShortRestModal
      playerStats={playerStats}
      campaignName={mockCampaignName}
      onClose={onClose}
      onComplete={onComplete}
    />
  );
  return { ...rendered, onClose, onComplete, playerStats };
}

const flush = () => act(async () => {});

const getApplyButton = () => screen.getByRole('button', { name: /Apply Song of Rest \(d6\)/ });

function recoveredTotalText() {
  return screen.getByText(/Total HP Recovered:/).closest('p').textContent;
}

describe('ShortRestModal Song of Rest same-tick double-press', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getRuntimeValueMock.mockImplementation(() => null);
    // Pin deterministic defaults (clearAllMocks alone would leak per-test impls).
    getCombatContextMock.mockImplementation(() => Promise.resolve(null));
    applyHealingToTargetMock.mockImplementation(() => null);
  });

  it('commits ONE Song of Rest — the same-tick second press stands down on the latch', async () => {
    let resolveCombat;
    const combatContext = new Promise((r) => { resolveCombat = r; });
    // Single-flight fidelity: BOTH presses join the ONE pending GET (the scan's
    // widened window — the dedupe hands the second press the same promise).
    getCombatContextMock.mockImplementation(() => combatContext);
    applyHealingToTargetMock.mockImplementation(() => ({ actualHeal: 5 }));

    renderModal();

    // Same-tick double-press: both dispatches run BEFORE React re-renders —
    // the section is still mounted (the applied flag flips only AFTER the
    // await) and the second press re-enters the stale closure.
    await act(async () => {
      getApplyButton().dispatchEvent(new MouseEvent('click', { bubbles: true }));
      getApplyButton().dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    // The latch is claimed SYNCHRONOUSLY: the second press never reached the
    // fetch and never rolled a second die. Mutant (state-flag-only guard):
    // getCombatContext + rollDice times(2).
    expect(getCombatContextMock).toHaveBeenCalledTimes(1);
    expect(rollDice).toHaveBeenCalledTimes(1);

    // Settle: the single pending heal lands exactly once.
    await act(async () => {
      resolveCombat(combatSummary);
    });

    expect(applyHealingToTargetMock).toHaveBeenCalledTimes(1);
    expect(applyHealingToTargetMock).toHaveBeenCalledWith(combatSummary, 'Thorin', 6, mockCampaignName);
    // One roll-log row (roll 4, actual heal 5) + the total; the section is
    // consumed (the render-gate flag leg still fires).
    const songRows = document.querySelectorAll('.short-rest-song-row');
    expect(songRows).toHaveLength(1);
    expect(songRows[0]).toHaveTextContent('4 (Song of Rest)');
    expect(recoveredTotalText()).toContain('Total HP Recovered: 5');
    expect(screen.queryByRole('button', { name: /Apply Song of Rest/ })).not.toBeInTheDocument();
  });

  it('a re-press inside the fetch window stands down — the latch outlives the pending await', async () => {
    let resolveCombat;
    const combatContext = new Promise((r) => { resolveCombat = r; });
    getCombatContextMock.mockImplementation(() => combatContext);
    applyHealingToTargetMock.mockImplementation(() => ({ actualHeal: 5 }));

    renderModal();
    fireEvent.click(getApplyButton());
    await flush(); // no state change yet — the applied flag flips only AFTER the await

    // The section is still mounted (applied flag still false) — the face is
    // pressable; this is the real-play re-press lane. Mutant: the flag guard
    // reads false and the second press dispatches a second GET + die.
    expect(getApplyButton()).toBeInTheDocument();
    fireEvent.click(getApplyButton());
    expect(getCombatContextMock).toHaveBeenCalledTimes(1);
    expect(rollDice).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveCombat(combatSummary);
    });
    expect(applyHealingToTargetMock).toHaveBeenCalledTimes(1);
    expect(document.querySelectorAll('.short-rest-song-row')).toHaveLength(1);
    expect(recoveredTotalText()).toContain('Total HP Recovered: 5');
  });

  it('a fresh modal instance is free by construction — the latch is instance-scoped, not module-global', async () => {
    // Instance one: the no-combat branch (getCombatContext → null) stages the
    // die + CON bonus (4 + 2 = 6) and consumes the section.
    const first = renderModal();
    fireEvent.click(getApplyButton());
    await flush();
    expect(document.querySelectorAll('.short-rest-song-row')).toHaveLength(1);
    expect(recoveredTotalText()).toContain('Total HP Recovered: 6');
    first.unmount();

    // A fresh mount = a fresh latch: the song applies again (a second rest,
    // or the same rest reopened, is a new instance — a module-global latch
    // would wedge this leg with zero rows).
    const second = renderModal();
    fireEvent.click(getApplyButton());
    await flush();
    expect(document.querySelectorAll('.short-rest-song-row')).toHaveLength(1);
    expect(recoveredTotalText()).toContain('Total HP Recovered: 6');
    second.unmount();
  });
});