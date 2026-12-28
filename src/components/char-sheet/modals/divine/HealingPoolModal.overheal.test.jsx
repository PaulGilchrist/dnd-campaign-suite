// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 14:06:39
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import HealingPoolModal from './HealingPoolModal.jsx';

// ── Ownership ──
// This file owns the OVERHEAL honesty seam of the dice lane only
// (bug-healing-light-dice-pool-silent-zero-heal): the noHealCapacity render
// gate (disabled Roll button + honest restriction note) on BOTH target faces —
// self (playerStats/bucket HP) and a board player picked through the target
// chooser (bucket-resolved HP pair) — the "N HP to restore" copy clamp that
// never promises more than the target's remaining capacity, the ledger amount
// that logs the HP that actually restores on partial overflow (die stays
// spent), and the refund face: a commit that would restore nothing (target
// filled after the rolls) returns the dice and logs amount 0 — pinned BOTH
// across the stale dwell (stale-closure.test.jsx) AND across the
// display-echo wake: the modal RE-RENDERS at full HP (render gate armed) and
// Done must still refund.
// Deferred to owners: HealingPoolModal.dice.test.jsx (display, pool
// deduction, cap gating, honest accumulated self-heal, close seams);
// HealingPoolModal.stale-closure.test.jsx (commit-time fresh-read integrity,
// the no-re-render dwell faces); HealingPoolModal.healing.test.jsx (amount
// lane); HealingPoolModal.amount-capacity.test.jsx (amount-lane capacity);
// HealingPoolModal.channel-divinity.test.jsx; HealingPoolModal.test.jsx
// (chooser/target-selection rendering, close plumbing).
//
// Maintenance-pass notes (2026-12-28):
// - Phantom mock keys purged per the dice-lane precedent (render-graph
//   audited): useRuntimeState.addStorageChangeListener and
//   damageUtils.getTargetFromAttacker — nothing in the loaded render graph
//   imports them. The conditionUtils CONDITIONS:[] mirror mock is retired in
//   favor of the real pure-data catalog.
// - Forced clicks on the disabled Roll button dropped from tests 1-2: React
//   suppresses onClick through disabled buttons in jsdom (amount-capacity
//   2026-12-28 probe-verified precedent) — they pinned nothing beyond the
//   disabled-attribute assertion. The redundant .healing-roll-details null
//   check went with them (the zero-write census already proves no roll).
// - Test 2 now selects the chooser row through the radio role (the
//   amount-capacity idiom) instead of the label-text nearest-ancestor hack,
//   and gains the zero-silence census.
// - Test 4's distinguishing face made explicit: the refund must survive the
//   ARMED render gate (a commit gated on render-time noHealCapacity would
//   swallow the refund — the stale-dwell face in stale-closure.test.jsx can
//   never kill that mutant because its gate is not armed at render).
// - Fixture: abilities adopts the canonical rulesFactory ARRAY shape (the
//   object form is retired — dice-lane precedent); unread here (maxDicePerUse
//   is unset → cap Infinity) but kept disk-shaped so it can never mislead.

// ── Mocked modules ──

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => null),
  setRuntimeValue: vi.fn(),
  useRuntimeValue: vi.fn(() => null), // display-echo subscription seam (return value unused by the heal modals)
}));

vi.mock('../../../../hooks/runtime/useTrackedResource.js', () => ({
  default: vi.fn(),
}));

vi.mock('../../../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../../services/rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(() => Promise.resolve(null)),
}));

vi.mock('../../../../services/rules/combat/applyHealing.js', () => ({
  applyHealingToTarget: vi.fn(), // never called on the dice commit paths below
}));

vi.mock('../../../../services/ui/utils.js', () => ({
  default: { getName: vi.fn((n) => n?.toLowerCase().trim()) },
}));

// ── Re-import mocked modules ──

import * as useRuntimeState from '../../../../hooks/runtime/useRuntimeState.js';
import useTrackedResource from '../../../../hooks/runtime/useTrackedResource.js';
import * as damageUtils from '../../../../services/rules/combat/damageUtils.js';
import * as logService from '../../../../services/ui/logService.js';

// ── Fixtures / live stores ──

const CAMPAIGN = 'test-campaign';
const FEATURE = 'Healing Light';

const basePlayerStats = {
  name: 'Paladin1',
  level: 3,
  hitPoints: 40,
  // Canonical abilities ARRAY (rulesFactory shape — { name, totalScore, bonus }
  // rows). Never the retired object form: `abilities?.find` on an object is a
  // TypeError waiting for the first maxDicePerUse authoring.
  abilities: [{ name: 'Charisma', totalScore: 14, bonus: 2 }],
};

let poolStore; // { current, max } — poolUpdate writes land in current
let store; // { [characterName]: { currentHitPoints, hitPoints, activeConditions } }
let poolUpdate;
let randomSpy;

// Frozen dice fixtures: each queued face value becomes the next roll exactly
// (roll = Math.floor(random * dieType) + 1); extra rolls repeat the last face.
function freezeRolls(dieType, faces) {
  let i = 0;
  randomSpy = vi.spyOn(Math, 'random').mockImplementation(() => {
    const face = faces[Math.min(i, faces.length - 1)];
    i++;
    return (face - 1) / dieType + 0.001;
  });
}

function setupPoolStore(current = 4, max = 4) {
  poolStore = { current, max };
  useTrackedResource.mockImplementation(() => ({
    current: poolStore.current,
    max: poolStore.max,
    update: poolUpdate,
  }));
}

function makeProps(overrides = {}) {
  return {
    playerStats: basePlayerStats,
    campaignName: CAMPAIGN,
    isDicePool: true,
    dieType: 6,
    name: FEATURE,
    alsoCures: [],
    cureCost: 3,
    restoringTouchConditions: null,
    onClose: vi.fn(),
    ...overrides,
  };
}

async function renderModal(overrides = {}, pool = { current: 4, max: 4 }) {
  setupPoolStore(pool.current, pool.max);
  const props = makeProps(overrides);
  const rendered = render(<HealingPoolModal {...props} />);
  await waitFor(() => {
    expect(screen.queryByText(/Loading/)).not.toBeInTheDocument();
  });
  // Re-usable handle for the display-echo re-render wake (test 4).
  rendered.refresh = () => rendered.rerender(<HealingPoolModal {...props} />);
  return rendered;
}

const rollBtn = () => screen.getByRole('button', { name: 'Roll a d6' });
const doneBtn = () => screen.getByRole('button', { name: 'Done' });

function hpWrites() {
  return useRuntimeState.setRuntimeValue.mock.calls.filter(([, key]) => key === 'currentHitPoints');
}

function diceHealLog({ amount, rolls, poolAfter }) {
  return {
    type: 'healing_pool',
    sourceName: 'Paladin1',
    featureName: FEATURE,
    targetName: 'Paladin1',
    amount,
    diceUsed: rolls.length,
    dieType: 6,
    rolls,
    poolAfter,
  };
}

// ── Tests ──

describe('HealingPoolModal - dice lane vs over-healing', () => {
  beforeEach(() => {
    poolUpdate = vi.fn((v) => { poolStore.current = v; });
    store = {
      Paladin1: { currentHitPoints: 40, hitPoints: 40, activeConditions: [] },
    };
    useRuntimeState.getRuntimeValue.mockImplementation((name, key) => {
      const entry = store[name];
      return entry && key in entry ? entry[key] : null;
    });
    useRuntimeState.setRuntimeValue.mockImplementation((name, key, value) => {
      const entry = store[name] ??= {};
      entry[key] = value;
    });
    damageUtils.getCombatContext.mockResolvedValue(null);
  });

  afterEach(() => {
    useRuntimeState.getRuntimeValue.mockReset();
    useRuntimeState.setRuntimeValue.mockReset();
    useTrackedResource.mockReset();
    damageUtils.getCombatContext.mockReset();
    logService.addEntry.mockReset();
    randomSpy?.mockRestore();
    randomSpy = null;
  });

  it('refuses rolls on a self target at max HP — Roll disabled with the honest note, Done commits nothing', async () => {
    const onClose = vi.fn();
    await renderModal({ onClose });

    expect(screen.getByRole('heading', { level: 4 })).toHaveTextContent('Roll Dice — Paladin1 (40 / 40 HP)');
    expect(rollBtn()).toBeDisabled();
    expect(screen.getByText('Paladin1 is already at full HP. No die spent.')).toBeInTheDocument();

    fireEvent.click(doneBtn());

    // Zero-silence contract: nothing spent, written or logged — and the close fires.
    expect(poolUpdate).not.toHaveBeenCalled();
    expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
    expect(logService.addEntry).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('refuses rolls on a full-HP ally picked through the target chooser — the board face resolves its HP pair from the buckets and gates identically', async () => {
    store.Ally = { currentHitPoints: 50, hitPoints: 50, activeConditions: [] };
    damageUtils.getCombatContext.mockResolvedValue({
      creatures: [
        { name: 'Paladin1', type: 'player' },
        { name: 'Ally', type: 'player' },
      ],
    });
    await renderModal({
      creatureTargets: [
        { name: 'Paladin1', type: 'player' },
        { name: 'Ally', type: 'player' },
      ],
    });

    fireEvent.click(await screen.findByRole('radio', { name: /^Select Ally/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Heal' }));

    expect(screen.getByRole('heading', { level: 4 })).toHaveTextContent('Roll Dice — Ally (50 / 50 HP)');
    expect(rollBtn()).toBeDisabled();
    expect(screen.getByText('Ally is already at full HP. No die spent.')).toBeInTheDocument();
    expect(poolUpdate).not.toHaveBeenCalled();
    expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
    expect(logService.addEntry).not.toHaveBeenCalled();
  });

  it('clamps the roll copy and the ledger amount to the HP that actually restores on partial overflow — the die stays spent', async () => {
    store.Paladin1.currentHitPoints = 38; // 2 HP of room
    freezeRolls(6, [6]);
    await renderModal();

    fireEvent.click(rollBtn());

    // Copy never promises more than the 2 HP of room available; the gate arms
    // once the rolls fill the target.
    expect(document.querySelector('.healing-total')?.textContent).toBe(' = 2 HP to restore');
    expect(rollBtn()).toBeDisabled();
    expect(screen.getByText('These rolls already fill Paladin1 to maximum HP — further dice would restore nothing.')).toBeInTheDocument();

    fireEvent.click(doneBtn());

    expect(hpWrites()).toEqual([['Paladin1', 'currentHitPoints', 40, CAMPAIGN]]);
    // Die stays spent (it healed 2 HP), ledger logs the 2 actually restored, not the 6 rolled.
    expect(logService.addEntry.mock.calls).toEqual([
      [CAMPAIGN, diceHealLog({ amount: 2, rolls: [6], poolAfter: 3 })],
    ]);
  });

  it('refunds the die and logs amount 0 when the target filled between roll and commit AND the modal re-rendered at full HP — Done must still refund', async () => {
    store.Paladin1.currentHitPoints = 39; // 1 HP of room
    freezeRolls(6, [5]);
    const rendered = await renderModal();

    fireEvent.click(rollBtn());
    expect(poolUpdate.mock.calls).toEqual([[3]]); // die spent on the roll

    // Another tab heals the target to max, and the display-echo wake re-renders
    // the modal at full HP: the render gate arms ("rolls already fill").
    store.Paladin1.currentHitPoints = 40;
    rendered.refresh();
    expect(rollBtn()).toBeDisabled();
    expect(screen.getByText('These rolls already fill Paladin1 to maximum HP — further dice would restore nothing.')).toBeInTheDocument();

    fireEvent.click(doneBtn());

    // The commit-time re-read still refunds: die returned, nothing written,
    // ledger honest about the zero — the armed render gate never swallows it.
    expect(poolUpdate.mock.calls).toEqual([[3], [4]]);
    expect(hpWrites()).toEqual([]);
    expect(logService.addEntry.mock.calls).toEqual([
      [CAMPAIGN, diceHealLog({ amount: 0, rolls: [5], poolAfter: 4 })],
    ]);
  });
});