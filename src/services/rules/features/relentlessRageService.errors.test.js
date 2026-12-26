// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
//
// ERRORS lane: the failure faces of checkRelentlessRage's collaborator seams —
// every addEntry .catch site (trigger, success, failure, death_save), the
// handleSaveResult try/catch around the awaited store writes (heal + uses),
// the slot machine's fire-and-forget store writes (HP/deathSaves/
// deathFailures), and the success leg's absent-hitPoints-bucket refusal
// (loud reject, zero writes, no latch bump). House shape pinned throughout:
// a failure surfaces EXACTLY ONCE as console.error('[relentlessRage] Error:',
// sameError) and never blocks the surviving work (interception, commit chain,
// HP gate, slot writes, log).
//
// EAGER-CONSUME law (#1400/#1401): handleSaveResult deregisters at the
// promptId match BEFORE its first await, so a stalled or rejecting store
// write can never strand the listener for replay — every stall/reject row
// ends with an inert-replay census.
//
// LANE BOUNDARIES: gate/predicate bytes and the interception contract ->
// check lane; settled success/failure write budgets, exact log bytes and the
// settled HP-gate pair -> saveResults lane; slot-machine slot math and
// death-log bytes -> deathSaves lane; heal-evaluator faces and input purity
// -> helpers lane; dismiss hygiene -> save-dismissed lane. This lane re-pins
// those faces ONLY under failure — never as settled-path duplicates.
//
// DETERMINISM: monotonic guid/save-prompt counters keep stranded listeners
// from unconsumed rows permanently inert; vi.clearAllMocks RETAINS factory
// implementations, so every load-bearing mock is re-seeded in beforeEach.
// No vi.waitFor: the save-result path suspends at its first await, so a
// fixed 20-tick microtask drain (flush()) is the complete bounded flush.
// The module contains no timers and rolls no dice.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// ── Mocks BEFORE imports ───────────────────────────────────────

const { nextGuid } = vi.hoisted(() => {
  let seq = 0;
  return { nextGuid: () => `test-guid-${++seq}` };
});

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../ui/logService.js', () => ({
  addEntry: vi.fn(),
}));

vi.mock('../../combat/conditions/savePromptService.js', () => ({
  sendDeathSavePrompt: vi.fn(),
}));

vi.mock('../../automation/common/savePrompt.js', () => ({
  createSaveListener: vi.fn(),
}));

vi.mock('../../ui/utils.js', () => ({
  default: { guid: vi.fn(() => nextGuid()) },
}));

// ── Imports ────────────────────────────────────────────────────

import { checkRelentlessRage } from './relentlessRageService.js';
import * as runtimeState from '../../../hooks/runtime/useRuntimeState.js';
import * as logService from '../../ui/logService.js';
import { sendDeathSavePrompt } from '../../combat/conditions/savePromptService.js';
import { createSaveListener } from '../../automation/common/savePrompt.js';

const CAMPAIGN = 'test-campaign';
const NAME = 'TestBarbarian';
const PREFIX = '[relentlessRage] Error:';

// Complete bounded flush for this module (no timers anywhere on these paths):
// 20 fixed ticks exceed the longest awaited chain + .catch hops.
const flush = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};

let saveSeq = 0;
const savePromptId = () => `save-prompt-${++saveSeq}`;
const lastPromptId = () => createSaveListener.mock.results.at(-1).value.promptId;

function makeCreature() {
  return { name: NAME, type: 'player', currentHp: 0 };
}

function makePlayerComputed() {
  return {
    name: NAME,
    level: 11,
    allFeatures: [
      {
        name: 'Relentless Rage',
        automation: {
          type: 'reaction_save_heal',
          saveType: 'CON',
          saveDc: 10,
          dcScaling: 5,
          healExpression: '2 * barbarian_level',
        },
      },
    ],
    class: { class_levels: [{ name: 'Barbarian', level: 11 }] },
  };
}

const TRIGGER_LOG = (promptId) => ({
  type: 'ability_use',
  characterName: NAME,
  abilityName: 'Relentless Rage',
  description: `Relentless Rage triggered — ${NAME} must make CON save (DC 10)`,
  source: 'Relentless Rage',
  promptId,
});
const FAIL_LOG = {
  type: 'ability_use',
  characterName: NAME,
  abilityName: 'Relentless Rage',
  description: `${NAME} failed CON save. Relentless Rage did not activate.`,
  saveRoll: 5,
  saveBonus: 8,
  saveTotal: 13,
  saveDc: 10,
  saveResult: 'failure',
  source: 'Relentless Rage',
};

// ── Strict argument-keyed store fake ─────────────────────────
// Throws on unknown owner/key/campaign/arity (the uses read omits the
// campaign arg — the arity-2 quirk is co-pinned). A 5th skipSync arg on any
// write throws. writeOverrides inject per-key behavior: () => never-settling
// Promise (stall) or () => Promise.reject(err) (rejection).

const READ_SPEC = {
  activeBuffs: 3,
  relentlessRageUses: 2,
  currentHitPoints: 3,
  hitPoints: 3, // success-leg maxHp for the hp_change row (B3-11) — never written
  activeConditions: 3,
  deathSaves: 3,
  deathFailures: 3,
};
const WRITE_KEYS = new Set([
  'currentHitPoints',
  'deathSaves',
  'deathFailures',
  'isDead',
  'activeConditions',
  'relentlessRageUses',
]);

function makeStore(seed, writeOverrides = {}) {
  const state = { ...seed };
  const reads = [];
  const writes = [];
  runtimeState.getRuntimeValue.mockImplementation((name, key, ...rest) => {
    if (name !== NAME) throw new Error(`errors lane: unexpected get owner '${name}'`);
    const arity = READ_SPEC[key];
    if (arity === undefined) throw new Error(`errors lane: unexpected get key '${key}'`);
    if (arity !== rest.length + 2) throw new Error(`errors lane: unexpected get arity ${rest.length + 2} for '${key}'`);
    if (arity === 3 && rest[0] !== CAMPAIGN) throw new Error(`errors lane: unexpected get campaign '${rest[0]}'`);
    reads.push(key);
    return state[key];
  });
  runtimeState.setRuntimeValue.mockImplementation((name, key, value, ...rest) => {
    if (name !== NAME) throw new Error(`errors lane: unexpected set owner '${name}'`);
    if (!WRITE_KEYS.has(key)) throw new Error(`errors lane: unexpected set key '${key}'`);
    if (rest.length !== 1 || rest[0] !== CAMPAIGN) throw new Error(`errors lane: unexpected set campaign/arity ${JSON.stringify(rest)} for '${key}'`);
    const stored = Array.isArray(value) ? [...value] : value;
    writes.push([key, stored]);
    const override = writeOverrides[key];
    if (override) return override();
    state[key] = stored;
    return Promise.resolve();
  });
  return { state, reads, writes };
}

// addEntry that rejects ONLY predicate-matching entries: each rejection gets
// a distinct Error instance so console censuses identify WHICH catch fired.
function rejectLogsWhen(predicate, message) {
  const rejected = [];
  logService.addEntry.mockImplementation((campaign, entry) => {
    if (predicate(entry)) {
      const err = new Error(message);
      rejected.push(err);
      return Promise.reject(err);
    }
    return Promise.resolve({});
  });
  return rejected;
}

const dispatchSaveResult = (promptId, success) =>
  window.dispatchEvent(new CustomEvent('save-result', {
    detail: success
      ? { promptId, success: true, roll: 15, saveBonus: 8, total: 23 }
      : { promptId, success: false, roll: 5, saveBonus: 8, total: 13 },
  }));

// ── Tests ──────────────────────────────────────────────────────

describe('relentlessRageService - error paths', () => {
  let consoleError;
  let combatSpy;

  beforeEach(() => {
    vi.clearAllMocks(); // RETAINS factory impls (guid/save-prompt counters)
    createSaveListener.mockImplementation(() => ({ promptId: savePromptId() }));
    logService.addEntry.mockResolvedValue({});
    consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    combatSpy = vi.fn();
    window.addEventListener('combat-summary-updated', combatSpy);
  });

  afterEach(() => {
    consoleError.mockRestore();
    window.removeEventListener('combat-summary-updated', combatSpy);
  });

  it('trigger-log rejection is caught once and the interception stands', async () => {
    const rejected = rejectLogsWhen(() => true, 'trigger-log-down');
    const store = makeStore({ activeBuffs: [{ name: 'Rage', effect: 'stance' }], relentlessRageUses: 0 });

    const ret = checkRelentlessRage(makeCreature(), makePlayerComputed(), CAMPAIGN);
    // The prompt is created BEFORE the log — a log failure cannot undo the
    // interception contract (bytes pinned by the check lane), and nothing
    // writes on the trigger leg.
    expect(ret).toEqual({ intercepted: true, awaitingSave: true });
    expect(createSaveListener).toHaveBeenCalledTimes(1);
    expect(store.writes).toEqual([]);

    await flush();
    expect(consoleError.mock.calls).toHaveLength(1);
    expect(consoleError.mock.calls[0][0]).toBe(PREFIX);
    expect(consoleError.mock.calls[0][1]).toBe(rejected[0]);
  });

  it('success-log rejection is caught once and never blocks the heal chain', async () => {
    const store = makeStore({
      activeBuffs: [{ name: 'Rage', effect: 'stance' }],
      relentlessRageUses: 0,
      hitPoints: 88, // B3-11 success-leg maxHp seed (never written by the service)
      activeConditions: null, // silent-null guard: a null seed commits []
    });
    // B3-11: the success row is now the hp_change resurrection family, but it
    // still carries the save-gate bytes — the predicate keys on saveResult and
    // keeps matching (no re-keying needed).
    const rejected = rejectLogsWhen((e) => e.saveResult === 'success', 'success-log-down');

    checkRelentlessRage(makeCreature(), makePlayerComputed(), CAMPAIGN);
    dispatchSaveResult(lastPromptId(), true);
    await flush();

    // The chain ran to completion past the rejecting log: every commit landed
    // (exact-order write-budget pins live in the saveResults lane). hitPoints
    // is the B3-11 seed — READ by the success leg, never written (stays 88).
    expect(store.state).toEqual({
      activeBuffs: [{ name: 'Rage', effect: 'stance' }],
      relentlessRageUses: 1,
      hitPoints: 88,
      activeConditions: [],
      currentHitPoints: 22,
      deathSaves: [false, false, false],
      deathFailures: [false, false, false],
      isDead: 0,
    });
    expect(combatSpy).toHaveBeenCalledTimes(1);
    expect(consoleError.mock.calls).toHaveLength(1);
    expect(consoleError.mock.calls[0][0]).toBe(PREFIX);
    expect(consoleError.mock.calls[0][1]).toBe(rejected[0]);
  });

  it('success leg with an absent hitPoints bucket refuses the resurrection commit loudly: zero writes, no latch bump, no hp_change row, inert replay', async () => {
    // Validate-first guard (source :222-226): the maxHp bucket is the
    // authority for the hp_change row; an absent (null/undefined) bucket
    // refuses BEFORE any write — no resurrection commit, no phantom latch
    // bump, no combat event. The eager-consumed listener keeps replay inert.
    const store = makeStore({
      activeBuffs: [{ name: 'Rage', effect: 'stance' }],
      relentlessRageUses: 0,
      // no hitPoints key — corrupt/absent maxHp bucket
    });

    checkRelentlessRage(makeCreature(), makePlayerComputed(), CAMPAIGN);
    const promptId = lastPromptId();
    dispatchSaveResult(promptId, true);
    await flush();

    expect(store.writes).toEqual([]);
    expect(store.state.relentlessRageUses).toBe(0);
    expect(logService.addEntry.mock.calls).toEqual([[CAMPAIGN, TRIGGER_LOG(promptId)]]);
    expect(combatSpy).not.toHaveBeenCalled();
    expect(consoleError.mock.calls).toHaveLength(1);
    expect(consoleError.mock.calls[0][0]).toBe(
      `[relentlessRage] Refusing resurrection commit — hitPoints not found for ${NAME} in ${CAMPAIGN}`,
    );

    // Eager-consumed: a replay cannot re-run the refused commit.
    dispatchSaveResult(promptId, true);
    await flush();
    expect(store.writes).toEqual([]);
    expect(consoleError.mock.calls).toHaveLength(1);
  });

  it('failure-log rejection is caught and never moves the HP gate: HP>0 spawns nothing, HP<=0 spawns the death prompt', async () => {
    const store = makeStore({
      activeBuffs: [{ name: 'Rage', effect: 'stance' }],
      relentlessRageUses: 0,
      currentHitPoints: 5,
    });
    const rejected = rejectLogsWhen((e) => e.saveResult === 'failure', 'fail-log-down');

    // HP>0 half: gate silent; the latch is consumed even on failure.
    checkRelentlessRage(makeCreature(), makePlayerComputed(), CAMPAIGN);
    dispatchSaveResult(lastPromptId(), false);
    expect(store.reads).toEqual(['activeBuffs', 'relentlessRageUses', 'currentHitPoints']);
    expect(sendDeathSavePrompt).not.toHaveBeenCalled();
    expect(store.writes).toEqual([['relentlessRageUses', 1]]);

    // HP<=0 half: identical rejecting log, gate flips — the prompt dispatch
    // sits AFTER the rejecting log and still runs. (The spawned ds listener
    // stays unconsumed and inert — monotonic guid.)
    store.state.currentHitPoints = 0;
    checkRelentlessRage(makeCreature(), makePlayerComputed(), CAMPAIGN);
    dispatchSaveResult(lastPromptId(), false);
    expect(sendDeathSavePrompt).toHaveBeenCalledTimes(1);

    // Both failure logs rejected; each surfaced once with the SAME Error.
    await flush();
    expect(consoleError.mock.calls).toHaveLength(2);
    expect(consoleError.mock.calls[0][0]).toBe(PREFIX);
    expect(consoleError.mock.calls[0][1]).toBe(rejected[0]);
    expect(consoleError.mock.calls[1][0]).toBe(PREFIX);
    expect(consoleError.mock.calls[1][1]).toBe(rejected[1]);
  });

  it('death-save log rejection is caught once; the slot writes already landed', async () => {
    const store = makeStore({
      activeBuffs: [{ name: 'Rage', effect: 'stance' }],
      relentlessRageUses: 0,
      currentHitPoints: 0,
      deathSaves: [false, false, false],
      deathFailures: [false, false, false],
    });
    // Only the death_save entry rejects; ability_use logs resolve.
    const rejected = rejectLogsWhen((e) => e.type === 'death_save', 'death-log-down');

    checkRelentlessRage(makeCreature(), makePlayerComputed(), CAMPAIGN);
    dispatchSaveResult(lastPromptId(), false);
    const dsPromptId = sendDeathSavePrompt.mock.calls.at(-1)[1].promptId;
    window.dispatchEvent(new CustomEvent('death-save-result', {
      detail: { promptId: dsPromptId, success: false, roll: 3, isNat20: false, isNat1: false },
    }));
    // Synchronous census: the slot advanced (failure fill) and the death log
    // was attempted while the rejecting log's catch has not fired yet.
    expect(store.state.deathFailures).toEqual([true, false, false]);
    expect(store.state.deathSaves).toEqual([false, false, false]);
    expect(logService.addEntry).toHaveBeenCalledTimes(3); // trigger, save-fail, death
    await flush();
    expect(consoleError.mock.calls).toHaveLength(1);
    expect(consoleError.mock.calls[0][0]).toBe(PREFIX);
    expect(consoleError.mock.calls[0][1]).toBe(rejected[0]);
  });

  it('nat20 with all three slot-machine store writes rejecting: each .catch surfaces once, the log still lands', async () => {
    const errHp = new Error('hp-down');
    const errSaves = new Error('saves-down');
    const errFailures = new Error('failures-down');
    const store = makeStore(
      {
        activeBuffs: [{ name: 'Rage', effect: 'stance' }],
        relentlessRageUses: 0,
        currentHitPoints: 0,
        deathSaves: [false, false, false],
        deathFailures: [false, false, false],
      },
      {
        currentHitPoints: () => Promise.reject(errHp),
        deathSaves: () => Promise.reject(errSaves),
        deathFailures: () => Promise.reject(errFailures),
      },
    );

    checkRelentlessRage(makeCreature(), makePlayerComputed(), CAMPAIGN);
    dispatchSaveResult(lastPromptId(), false);
    const dsPromptId = sendDeathSavePrompt.mock.calls.at(-1)[1].promptId;
    window.dispatchEvent(new CustomEvent('death-save-result', {
      detail: { promptId: dsPromptId, roll: 20, isNat20: true, isNat1: false, success: true },
    }));
    // All three writes attempted in source order; none committed.
    expect(store.writes).toEqual([
      ['relentlessRageUses', 1],
      ['currentHitPoints', 1],
      ['deathSaves', [false, false, false]],
      ['deathFailures', [false, false, false]],
    ]);
    // The death_save log still ran (settled) despite every write rejecting.
    expect(logService.addEntry).toHaveBeenCalledTimes(3);
    await flush();
    // Each rejection surfaced exactly once, same Error instances, exact prefix.
    expect(consoleError.mock.calls).toHaveLength(3);
    expect(new Set(consoleError.mock.calls.map((c) => c[1]))).toEqual(new Set([errHp, errSaves, errFailures]));
    expect(consoleError.mock.calls.every(([msg]) => msg === PREFIX)).toBe(true);
  });

  it('success-branch store writes: a stall truncates silently, a rejection surfaces once — the eager-consumed listener never replays either way', async () => {
    // Phase A — never-settling heal write (stalled POST): the chain truncates
    // at the awaited commit; nothing downstream lands and the stall never
    // reaches the catch. The listener deregistered at the match, so the
    // replay is inert (a stranded listener would record a second attempt).
    const HANG = () => new Promise(() => { });
    const stalled = makeStore(
      { activeBuffs: [{ name: 'Rage', effect: 'stance' }], relentlessRageUses: 0, hitPoints: 88, activeConditions: ['unconscious'] },
      { currentHitPoints: HANG },
    );
    checkRelentlessRage(makeCreature(), makePlayerComputed(), CAMPAIGN);
    const stalledId = lastPromptId();
    dispatchSaveResult(stalledId, true);
    await flush();
    expect(stalled.writes).toEqual([['currentHitPoints', 22]]); // attempted, never landed
    expect(stalled.state.currentHitPoints).toBeUndefined();
    // hitPoints IS reached (the B3-11 maxHp read sits BEFORE the HP write);
    // gate/condition reads never are — the stall truncates the chain at the write.
    expect(stalled.reads).toEqual(['activeBuffs', 'relentlessRageUses', 'hitPoints']);
    expect(logService.addEntry.mock.calls).toEqual([[CAMPAIGN, TRIGGER_LOG(stalledId)]]);
    expect(combatSpy).not.toHaveBeenCalled();
    expect(consoleError).not.toHaveBeenCalled();
    dispatchSaveResult(stalledId, true);
    await flush();
    expect(stalled.writes).toEqual([['currentHitPoints', 22]]);
    expect(logService.addEntry.mock.calls).toHaveLength(1);

    // Phase B — rejecting heal write: the try/catch surfaces it once (exact
    // prefix, SAME Error); the latch is NOT phantom-bumped; replay stays inert.
    const err = new Error('heal-store-down');
    const rejectedStore = makeStore(
      { activeBuffs: [{ name: 'Rage', effect: 'stance' }], relentlessRageUses: 0, hitPoints: 88 },
      { currentHitPoints: () => Promise.reject(err) },
    );
    const logCallsBefore = logService.addEntry.mock.calls.length;
    checkRelentlessRage(makeCreature(), makePlayerComputed(), CAMPAIGN);
    const rejectedId = lastPromptId();
    dispatchSaveResult(rejectedId, true);
    await flush();
    expect(rejectedStore.writes).toEqual([['currentHitPoints', 22]]);
    expect(rejectedStore.state.currentHitPoints).toBeUndefined();
    expect(logService.addEntry.mock.calls.slice(logCallsBefore)).toEqual([[CAMPAIGN, TRIGGER_LOG(rejectedId)]]);
    expect(combatSpy).not.toHaveBeenCalled();
    expect(consoleError.mock.calls).toHaveLength(1);
    expect(consoleError.mock.calls[0][0]).toBe(PREFIX);
    expect(consoleError.mock.calls[0][1]).toBe(err);
    dispatchSaveResult(rejectedId, true);
    await flush();
    expect(rejectedStore.writes).toEqual([['currentHitPoints', 22]]);
    expect(logService.addEntry.mock.calls).toHaveLength(logCallsBefore + 1);
    expect(consoleError.mock.calls).toHaveLength(1);
  });

  it('failure-branch uses-bump: a stall still lets the failure log land, a rejection surfaces once — replay inert either way', async () => {
    // Phase A — stall on the latch write: the failure log precedes the bump
    // and is already in the census when the write suspends; it never commits.
    const HANG = () => new Promise(() => { });
    const stalled = makeStore(
      { activeBuffs: [{ name: 'Rage', effect: 'stance' }], relentlessRageUses: 0, currentHitPoints: 5 },
      { relentlessRageUses: HANG },
    );
    checkRelentlessRage(makeCreature(), makePlayerComputed(), CAMPAIGN);
    const stalledId = lastPromptId();
    dispatchSaveResult(stalledId, false);
    await flush();
    expect(logService.addEntry.mock.calls).toEqual([
      [CAMPAIGN, TRIGGER_LOG(stalledId)],
      [CAMPAIGN, FAIL_LOG],
    ]);
    expect(stalled.writes).toEqual([['relentlessRageUses', 1]]); // attempted, never landed
    expect(stalled.state.relentlessRageUses).toBe(0);
    expect(sendDeathSavePrompt).not.toHaveBeenCalled(); // HP>0 gate
    expect(consoleError).not.toHaveBeenCalled(); // stall suspends before any catch
    dispatchSaveResult(stalledId, false);
    await flush();
    expect(logService.addEntry.mock.calls).toHaveLength(2);
    expect(stalled.writes).toEqual([['relentlessRageUses', 1]]);

    // Phase B — rejection on the latch write: surfaced once (exact prefix,
    // SAME Error); no phantom bump; replay stays inert (a stranded listener
    // would duplicate the failure log and the write attempt).
    const err = new Error('uses-store-down');
    const rejectedStore = makeStore(
      { activeBuffs: [{ name: 'Rage', effect: 'stance' }], relentlessRageUses: 0, currentHitPoints: 5 },
      { relentlessRageUses: () => Promise.reject(err) },
    );
    const logCallsBefore = logService.addEntry.mock.calls.length;
    checkRelentlessRage(makeCreature(), makePlayerComputed(), CAMPAIGN);
    const rejectedId = lastPromptId();
    dispatchSaveResult(rejectedId, false);
    await flush();
    expect(rejectedStore.writes).toEqual([['relentlessRageUses', 1]]);
    expect(rejectedStore.state.relentlessRageUses).toBe(0); // not phantom-bumped
    expect(logService.addEntry.mock.calls.slice(logCallsBefore)).toEqual([
      [CAMPAIGN, TRIGGER_LOG(rejectedId)],
      [CAMPAIGN, FAIL_LOG],
    ]);
    expect(consoleError.mock.calls).toHaveLength(1);
    expect(consoleError.mock.calls[0][0]).toBe(PREFIX);
    expect(consoleError.mock.calls[0][1]).toBe(err);
    dispatchSaveResult(rejectedId, false);
    await flush();
    expect(rejectedStore.writes).toEqual([['relentlessRageUses', 1]]);
    expect(logService.addEntry.mock.calls).toHaveLength(logCallsBefore + 2);
    expect(consoleError.mock.calls).toHaveLength(1);
  });
});
