// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 full re-audit: all 8 blocks (12 tests) re-verified mutation-unique and KEPT — cap pair stays unmerged (score-16 arm isolates the cap operand with pool>cap; score-20 arm pins drain-to-zero + roll-details display; structurally incompatible fixtures), dieType census arms re-justified (disjunct-unique mutant killers), Escape arm kept (separate keydown-effect path the Done lane never reaches); stale sibling line-number refs replaced with test-name refs
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import HealingPoolModal from './HealingPoolModal.jsx';

// ── Ownership ──
// This file owns the DICE seam of HealingPoolModal, and nothing else:
// - dice-pool display (Pool: n / m dX, feature heading, Roll a dX button,
//   no HP-apply lane),
// - roll gating by pool (disabled at zero) and by the CHA-modifier cap:
//   the rules-anchor cap VALUE (score 16 → "(Max 3 dice)", the fixpass⚠#20
//   face — not the retired floor((score - 1) / 2) value 7 nor the old
//   object-read constant 4), the cap-REACHED gate while pool > 0 (the cap
//   operand distinguished from the pool operand), enabled below a finite cap,
//   and the loud no-Charisma-row refusal (console.error + "(Max 0 dice)",
//   never a silent fabricated modifier),
// - exact ordered pool-deduction census through the live tracked-resource
//   store on every roll,
// - frozen-dice roll display (formula, face list, accumulated total,
//   remaining count),
// - the Done/Escape commit faces: currentHitPoints write tuple, full-shape
//   healing_pool payload, "Roll NdX" log-row bytes, accumulation reset,
//   double-commit detector (a second Done / second Escape must not re-heal),
// - the dice-path face of the zero-CD heals-anyway quirk
//   (HealingPoolModal.jsx:461-469): the once-per-mount latch is set BEFORE
//   the charge check, so exhausted charges log console.error exactly once
//   per mount and every roll still spends a die,
// - the corrupt-dieType validate-first guard (B5-13 family): a non-integer
//   dieType refuses loudly with zero writes — no pool deduction, no
//   bucket/charge write, no log row, RNG untouched.
//
// Sibling owners (re-verified against the current files, 2026-12-26) — these
// behaviors are NOT re-pinned here:
// - HealingPoolModal.test.jsx — loading, amount-lane pool line, target
//   selection, generic close plumbing ("calls onClose exactly once when Done
//   is clicked", "...on Escape keydown", "does not close when clicking the
//   overlay background") and the no-log-table loading face.
// - HealingPoolModal.overheal.test.jsx — noHealCapacity FULL-HP dice gate,
//   roll-copy clamp, partial-overflow ledger, refund + amount-0 commit.
// - HealingPoolModal.stale-closure.test.jsx — commit-time fresh-HP re-read
//   (full-refund and partial-raise dice commits).
// - HealingPoolModal.healing.test.jsx / HealingPoolModal.amount-capacity.test.jsx
//   — amount-lane applyHeal plumbing, capacity clamps, payloads.
// - HealingPoolModal.channel-divinity.test.jsx — the CD charge SPEND census
//   (incl. the "first dice roll action of a fresh mount expends exactly one
//   charge" arm) and the amount-lane zero-charge face ("with zero charges
//   logs console.error, spends nothing, and still applies the heal").
// - HealingPoolModal.curing.test.jsx — condition-cure mechanics.
// - HealingPoolModal.bloodied.test.jsx — bloodied badge/gate/restriction.
// - HealingPoolModal.dialog-semantics.test.jsx — role/aria-modal surfaces.
// - HealingPoolModal.live-hp-echo.test.jsx / live-conditions-echo.test.jsx —
//   mid-dwell SSE echo adoption (the dice face there is the full-HP gate,
//   not the pool/cap gates).
// - HealingPoolModal.full-hp-cue.test.jsx — picker vacancy cue.
// - HealingPoolModal.pool-clamp-hints.test.jsx — amount-lane clamp and
//   pool-exhaustion hints.
// NOTE — verified against source: HealingPoolModal.jsx has NO inline styles,
// and no timestamp field rides on the dice healing_pool log (:730-740), so
// this lane needs no Date.now pin (the CD lane's ability_use row carries its
// own).

// ── Mocked modules ──
// Keys mirror ONLY what the loaded render graph imports: HealingPoolModal.jsx
// itself, SecondaryTargetModal.jsx (real component) and healingPoolHandler.js
// (deliberately NOT mocked — resolveChannelDivinityCharges runs for real here,
// its own imports damageUtils/useRuntimeState/logService are covered below).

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
  applyHealingToTarget: vi.fn(), // never called on the dice commit path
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
const FEATURE = 'Warrior of the Gods';

const basePlayerStats = {
  name: 'Paladin1',
  level: 3,
  hitPoints: 40,
  // Disk-shaped CD authorship (fixpass#1259): the fixture authors what disk
  // data authors — no fabricated max.
  class: { class_levels: [{ level: 3, channel_divinity: 2 }] },
  // Canonical abilities ARRAY (rulesFactory shape — { name, totalScore, bonus }
  // rows, bonus = floor((totalScore - 10) / 2) per abilityCalc). Never the
  // retired object form: `abilities?.CHA` on an array is always undefined.
  abilities: [
    { name: 'Strength', totalScore: 16, bonus: 3 },
    { name: 'Dexterity', totalScore: 12, bonus: 1 },
    { name: 'Constitution', totalScore: 14, bonus: 2 },
    { name: 'Intelligence', totalScore: 8, bonus: -1 },
    { name: 'Wisdom', totalScore: 10, bonus: 0 },
    { name: 'Charisma', totalScore: 14, bonus: 2 },
  ],
};

// Live mutable stores — tests mutate/read these directly instead of re-mocking.
let poolStore; // { current, max } — poolUpdate writes land in current
let store; // { [characterName]: { currentHitPoints, hitPoints, activeConditions, ... } }
let poolUpdate;
let randomSpy;
let consoleErrorSpy;

// Frozen dice fixtures: each queued face value becomes the next roll exactly
// (roll = Math.floor(random * dieType) + 1). Extra rolls past the queue
// repeat the last face — exact poolUpdate censuses catch any surprise rolls.
function freezeRolls(dieType, faces) {
  let i = 0;
  randomSpy = vi.spyOn(Math, 'random').mockImplementation(() => {
    const face = faces[Math.min(i, faces.length - 1)];
    i++;
    return (face - 1) / dieType + 0.001;
  });
}

function setupPoolStore(current, max) {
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
    dieType: 12,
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
  const rendered = render(<HealingPoolModal {...makeProps(overrides)} />);
  await waitFor(() => {
    expect(screen.queryByText(/Loading/)).not.toBeInTheDocument();
  });
  return rendered;
}

const rollBtn = (dieType = 12) => screen.getByRole('button', { name: `Roll a d${dieType}` });
const doneBtn = () => screen.getByRole('button', { name: 'Done' });

function poolText() {
  return document.querySelector('.short-rest-section p')?.textContent;
}

function rollDetails() {
  return {
    formula: document.querySelector('.healing-formula')?.textContent,
    faces: document.querySelector('.healing-dice-rolled')?.textContent,
    total: document.querySelector('.healing-total')?.textContent,
  };
}

function hpWrites() {
  return useRuntimeState.setRuntimeValue.mock.calls.filter(([, key]) => key === 'currentHitPoints');
}

function logRows() {
  const rows = screen.getByRole('table').querySelectorAll('tbody tr');
  return Array.from(rows).map((tr) => Array.from(tr.querySelectorAll('td')).map((td) => td.textContent));
}

function diceHealLog({ amount, rolls, poolAfter }) {
  return {
    type: 'healing_pool',
    sourceName: 'Paladin1',
    featureName: FEATURE,
    targetName: 'Paladin1',
    amount,
    diceUsed: rolls.length,
    dieType: 12,
    rolls,
    poolAfter,
  };
}

// ── Tests ──

describe('HealingPoolModal - Dice Pool', () => {
  beforeEach(() => {
    poolUpdate = vi.fn((v) => { poolStore.current = v; });
    store = {
      Paladin1: { currentHitPoints: 20, hitPoints: 40, activeConditions: [] },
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
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    useRuntimeState.getRuntimeValue.mockReset();
    useRuntimeState.setRuntimeValue.mockReset();
    useTrackedResource.mockReset();
    damageUtils.getCombatContext.mockReset();
    logService.addEntry.mockReset();
    randomSpy?.mockRestore();
    randomSpy = null;
    consoleErrorSpy.mockRestore();
  });

  // ── Dice-pool display ──

  it('renders the dice pool as Pool: 3 / 4 d12 with a Roll a d12 button, uncapped heading, and no HP-apply lane', async () => {
    await renderModal({}, { current: 3, max: 4 });

    expect(screen.getByRole('heading', { level: 3, name: FEATURE })).toBeInTheDocument();
    expect(screen.queryByText('Lay On Hands')).not.toBeInTheDocument();
    expect(poolText()).toBe('Pool: 3 / 4 d12');
    expect(screen.getByRole('heading', { level: 4, name: 'Roll Dice — Paladin1 (20 / 40 HP)' })).toBeInTheDocument();
    expect(screen.queryByText(/\(Max \d+ dice\)/)).not.toBeInTheDocument();
    expect(rollBtn()).toBeEnabled();
    expect(screen.queryByText(/Apply Heal/)).not.toBeInTheDocument();
    expect(document.querySelector('input[type="number"]')).toBeNull();
    expect(document.querySelector('.healing-roll-details')).toBeNull();
  });

  // ── Gating ──

  it('disables Roll a d12 on an empty pool', async () => {
    // No forced-click pin: React suppresses onClick through disabled buttons
    // in jsdom (probe-verified family-wide #1920), so a forced click would
    // assert nothing the disabled attribute does not already prove.
    await renderModal({}, { current: 0, max: 4 });

    expect(rollBtn()).toBeDisabled();
    expect(poolText()).toBe('Pool: 0 / 4 d12');
  });

  it('caps score 16 at the rules CHA modifier "(Max 3 dice)", gates the roll AT the cap while the pool still has dice, and stays enabled below the cap', async () => {
    freezeRolls(12, [4, 2, 5]);
    // The disk token verbatim (2024 classes.json Healing Light
    // "maxDicePerUse": "cha_mod"), array-form score-16 row: standard
    // modifier floor((16 - 10) / 2) = 3. Pre-fix this fixture rendered
    // "(Max 4 dice)" (object-read miss → fabricated 10 → floor(9/2)); the
    // retired formula on a correctly-read 16 would have rendered 7.
    await renderModal(
      { maxDicePerUse: 'cha_mod', playerStats: { ...basePlayerStats, abilities: [{ name: 'Charisma', totalScore: 16, bonus: 3 }] } },
      { current: 4, max: 4 },
    );

    expect(screen.getByRole('heading', { level: 4 })).toHaveTextContent('(Max 3 dice)');

    fireEvent.click(rollBtn());
    // 1 face < cap 3 with pool left — the resolved cap flows into the gate,
    // not just the badge.
    expect(rollBtn()).toBeEnabled();

    fireEvent.click(rollBtn());
    fireEvent.click(rollBtn());

    expect(poolUpdate.mock.calls).toEqual([[3], [2], [1]]);
    expect(poolStore.current).toBe(1);
    // Pool stays > 0 (1), so the post-roll disable is the CAP operand, not
    // the empty-pool operand. No second-roll click pin: the button is
    // disabled, and React suppresses onClick through disabled buttons in
    // jsdom, so the applyDiceHeal cap guard is unreachable-by-click
    // defense-in-depth (#1920 rule).
    expect(rollBtn()).toBeDisabled();
  });

  it('shows "(Max 5 dice)" for score 20 but never gates below the cap, draining the pool die by die with exact ordered deductions', async () => {
    freezeRolls(12, [2, 5, 6, 3]);
    // Array-form canonical row: standard modifier floor((20 - 10) / 2) = 5.
    await renderModal(
      { maxDicePerUse: 'true', playerStats: { ...basePlayerStats, abilities: [{ name: 'Charisma', totalScore: 20, bonus: 5 }] } },
      { current: 4, max: 5 },
    );

    // Exact standard modifier (5) — a ceil/off-by-one mutant renders
    // (Max 6)/(Max 4) and dies here.
    expect(screen.getByRole('heading', { level: 4 })).toHaveTextContent('(Max 5 dice)');

    fireEvent.click(rollBtn());
    fireEvent.click(rollBtn());
    // Finite cap 5 is NOT gating at 2 rolled faces with pool left.
    expect(rollBtn()).toBeEnabled();
    fireEvent.click(rollBtn());
    fireEvent.click(rollBtn());

    expect(poolUpdate.mock.calls).toEqual([[3], [2], [1], [0]]);
    expect(poolStore.current).toBe(0);
    expect(poolText()).toBe('Pool: 0 / 5 d12');
    expect(rollDetails()).toEqual({
      formula: 'Rolled 4d12: ',
      faces: '2 + 5 + 6 + 3',
      total: ' = 16 HP to restore',
    });
    expect(screen.getByText('Remaining: 0 dice')).toBeInTheDocument();
    // 4 faces < cap 5, so this disable is the empty-pool operand.
    expect(rollBtn()).toBeDisabled();
  });

  it('with no Charisma row, logs the loud console.error and disables rolls at "(Max 0 dice)" — never a silent fabricated modifier', async () => {
    await renderModal(
      { maxDicePerUse: 'cha_mod', playerStats: { ...basePlayerStats, abilities: [{ name: 'Strength', totalScore: 16, bonus: 3 }] } },
      { current: 4, max: 4 },
    );

    expect(consoleErrorSpy).toHaveBeenCalledWith(
      '[HealingPoolModal] Paladin1 has no Charisma ability row — the dice-per-use cap is unresolved; rolls are disabled.',
    );
    expect(screen.getByRole('heading', { level: 4 })).toHaveTextContent('(Max 0 dice)');
    // 0 faces >= cap 0 — the roll gate is closed; the pool is untouched.
    expect(rollBtn()).toBeDisabled();
    expect(poolUpdate).not.toHaveBeenCalled();
  });

  // ── Accumulation and Done ──
  // (The separate "Done is inert when nothing is accumulated" arm was retired:
  // the double-Done detector below already pins the same accumulatedTotal<=0
  // branch, and the no-log-table + onClose-once faces live in
  // HealingPoolModal.test.jsx's loading and close-plumbing tests.)

  it('Done applies the accumulated self-heal exactly once with exact HP and healing_pool payloads, logs one Roll 2d12 row, and resets the accumulation', async () => {
    freezeRolls(12, [3, 7]); // sum 10 — distinct from pool (2 left) and cap (40)
    const onClose = vi.fn();
    await renderModal({ onClose }, { current: 4, max: 4 });

    fireEvent.click(rollBtn());
    fireEvent.click(rollBtn());
    expect(poolUpdate.mock.calls).toEqual([[3], [2]]);

    fireEvent.click(doneBtn());

    expect(hpWrites()).toEqual([['Paladin1', 'currentHitPoints', 30, CAMPAIGN]]);
    expect(store.Paladin1.currentHitPoints).toBe(30);
    expect(logService.addEntry.mock.calls).toEqual([
      [CAMPAIGN, diceHealLog({ amount: 10, rolls: [3, 7], poolAfter: 2 })],
    ]);
    expect(logRows()).toEqual([['Roll 2d12', 'Paladin1', '10', '2']]);
    // Accumulation is consumed — no stale pending total remains.
    expect(document.querySelector('.healing-roll-details')).toBeNull();
    expect(screen.queryByText(/HP to restore/)).not.toBeInTheDocument();
    expect(onClose).toHaveBeenCalledTimes(1);

    // Double-apply detector: a second Done (nothing accumulated) commits
    // nothing further.
    fireEvent.click(doneBtn());
    expect(hpWrites()).toHaveLength(1);
    expect(logService.addEntry).toHaveBeenCalledTimes(1);
    expect(poolStore.current).toBe(2);
  });

  // ── Close seam with a pending accumulation ──

  it('Escape applies the pending roll exactly once, then closes', async () => {
    freezeRolls(12, [6]);
    const onClose = vi.fn();
    await renderModal({ onClose }, { current: 3, max: 4 });

    fireEvent.click(rollBtn());
    expect(poolUpdate.mock.calls).toEqual([[2]]);

    fireEvent.keyDown(document, { key: 'Escape' });

    expect(hpWrites()).toEqual([['Paladin1', 'currentHitPoints', 26, CAMPAIGN]]);
    expect(store.Paladin1.currentHitPoints).toBe(26);
    expect(logService.addEntry.mock.calls).toEqual([
      [CAMPAIGN, diceHealLog({ amount: 6, rolls: [6], poolAfter: 2 })],
    ]);
    expect(onClose).toHaveBeenCalledTimes(1);
    // Accumulation was consumed — a second Escape must not re-heal.
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(logService.addEntry).toHaveBeenCalledTimes(1);
    expect(hpWrites()).toHaveLength(1);
    expect(poolStore.current).toBe(2);
  });

  // ── Zero-CD heals-anyway quirk, dice path (HealingPoolModal.jsx:461-469) ──

  it('with zero Channel Divinity charges, the dice path logs exactly ONE console.error per mount, spends no charge, and still spends dice and accumulates', async () => {
    // Store value 0 is distinctive vs the authored class max of 2 (fixpass#1259
    // retired the fabricated default-2 fallback): a mutant reading the class max
    // instead of the stored 0 would spend charges instead of refusing, and every
    // assertion below dies.
    store.Paladin1.channelDivinityCharges = 0;
    freezeRolls(12, [4, 2]);
    await renderModal({ resourceCost: 'channel_divinity' }, { current: 4, max: 4 });

    fireEvent.click(rollBtn());
    fireEvent.click(rollBtn());

    // Quirk (cross-referenced by the CD lane's amount-path zero-charge face):
    // the once-per-mount latch is set BEFORE the charge check, so the error
    // fires on the first roll only and the rolls are never blocked.
    expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
    expect(consoleErrorSpy).toHaveBeenCalledWith(
      `[HealingPoolModal] Paladin1 has no Channel Divinity charges to expend for ${FEATURE}.`,
    );
    // CD seam untouched: no charge write, no ability_use row at all.
    expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
    expect(logService.addEntry).not.toHaveBeenCalled();
    // Dice still spend and accumulate anyway.
    expect(poolUpdate.mock.calls).toEqual([[3], [2]]);
    expect(rollDetails()).toEqual({ formula: 'Rolled 2d12: ', faces: '4 + 2', total: ' = 6 HP to restore' });
  });

  // ── Corrupt-dieType validate-first guard (B7-A residual wave, B5-13 family) ──
  // The roll math is Math.floor(Math.random() * dieType) + 1: a non-integer
  // dieType rides into it as NaN. Disk law — every dice-pool producer authors
  // an integer die (2024 Healing Light dieType 6; the NdN-expression rows parse
  // to integers) — so integer strictness IS the contract: the guard refuses
  // loudly with ZERO writes; the roll never fires. Census: the four arms below
  // are disjunct-unique — 'd12'/null/'8' exercise !Number.isInteger ('d12' is
  // the historically observed corrupt passthrough shape; '8' is the ONLY face
  // that kills a coerce-then-check mutant, since Number('8') is a finite
  // integer), and 0 is the ONLY face that reaches the dieType <= 0 disjunct.
  // (The former 6.5 arm was a first-disjunct duplicate with no unique
  // justification and was cut.)

  it.each([
    ['the \'d12\' string passthrough shape', 'd12'],
    ['the null default-prop face', null],
    ['zero', 0],
    ['a numeric string (contract-strict: never coerced through)', '8'],
  ])('refuses loudly with zero writes and never rolls when dieType is %s', async (_label, corruptDie) => {
    // Bare spy (no frozen faces): the guard must return BEFORE any RNG call.
    randomSpy = vi.spyOn(Math, 'random');
    await renderModal({ dieType: corruptDie }, { current: 4, max: 4 });

    fireEvent.click(screen.getByRole('button', { name: /^Roll a d/ }));

    // Loud refusal naming the defect + the corrupt face — exactly once.
    expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
    expect(consoleErrorSpy).toHaveBeenCalledWith(
      '[HealingPoolModal] Refusing dice roll — dieType is not a finite positive integer:',
      corruptDie,
    );
    // Zero writes: no pool deduction, no bucket/charge write, no log row.
    expect(poolUpdate).not.toHaveBeenCalled();
    expect(poolStore.current).toBe(4);
    expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
    expect(logService.addEntry).not.toHaveBeenCalled();
    // The roll never fires — RNG untouched, no face accumulated.
    expect(randomSpy).not.toHaveBeenCalled();
    expect(document.querySelector('.healing-roll-details')).toBeNull();
  });
});