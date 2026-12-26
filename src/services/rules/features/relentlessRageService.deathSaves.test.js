// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
//
// DEATH-SAVES lane: pins ONLY handleDeathSaveResult (the listener registered
// inside attachDeathSaveSlotMachine, relentlessRageService.js) — the death-save
// slot machine on the save-FAILURE leg. The HP gate that spawns the prompt
// (Number(currentHitPoints) <= 0) and prompt dispatch are pinned by the
// saveResults/errors sibling lanes; the trigger fixture below re-pins the
// trigger envelope (uses bump + prompt shape) only to isolate the death-event
// write census.
//
// STATE KEYS OWNED HERE: READ deathSaves + deathFailures (campaign-arg'd) on
// every matching event; WRITE deathSaves + deathFailures UNCONDITIONALLY
// (full-set rewrite every resolution, even when no slot is empty) plus
// currentHitPoints=1 on nat20 ONLY. 'isDead' is absent from the write
// allowlist: this lane never marks death (the saveResults success branch owns
// that byte). The strict fake below THROWS on any other owner/key/arity, so
// the read/write censuses are structural.
//
// LATCH PAIR: relentlessRageUses is READ with the campaign arg omitted (the
// arity-2 quirk of checkRelentlessRage's reader) and WRITER-bumped
// synchronously on every failing trigger — consume-even-on-fail.
//
// CHOKEPOINT: DeathSavePromptModal.jsx inline-writes deathSaves/deathFailures
// from detail.newSaves/newFailures on the SAME 'death-save-result' event this
// listener consumes. This lane must ignore the detail arrays — the poison row
// pins recompute-from-store over lying detail bytes.
//
// QUIRKS PINNED:
// - one-shot listener: removeEventListener fires BEFORE processing, so a
//   replay of the same promptId is inert (refusal row's replay; the mismatch
//   row pins the guard does NOT deregister on a stranger id).
// - #1400 log faithfulness: the death_save log reports dsResult.success === true
//   EXACTLY — log and slot-machine outcome can never disagree.
// - #1400 loud refusal: null/undefined deathSaves/deathFailures = rules-defined
//   empty track (defaults kept); any truthy NON-array LOUD-REFUSES (console.error,
//   zero writes) per the no-fallbacks law.
// - NO-CLOCK: the service contains zero Date.now/setTimeout/setInterval; all
//   advancement is event-seam driven, and every assertion here is synchronous
//   because dispatchEvent is sync and the slot-machine writes are
//   fire-and-forget (the strict fake records synchronously).
//
// DICE: every d20 outcome is a fixed detail byte per row (nat20=20, success=15,
// fail=5/3, nat1=1). vi.clearAllMocks RETAINS the guid/savePrompt
// implementations — monotonically-unique prompt ids keep stale listeners from
// unconsumed rows permanently inert, so row residue cannot cross-contaminate
// the exact write censuses; store fakes are re-seeded per row via makeStore.

import { describe, it, expect, vi, beforeEach } from 'vitest';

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
  addEntry: vi.fn().mockResolvedValue({}),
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

// Retained across clearAllMocks: unique save-prompt ids per trigger.
let saveSeq = 0;
createSaveListener.mockImplementation(() => ({ promptId: `save-prompt-${++saveSeq}` }));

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
          healExpression: 1, // 5e disk row: numeric-literal drop-to-1 (#1399); inert on this lane — the save always fails
        },
      },
    ],
    class: {
      class_levels: [{ name: 'Barbarian', level: 11 }],
    },
  };
}

// ── Strict argument-keyed store fake ──────────────────────────
// Throws on unknown owner/key/campaign/arity. activeConditions and isDead are
// deliberately absent: any read/write of them on this lane THROWS, proving the
// heal path never runs and death is never marked here.

const READ_SPEC = {
  activeBuffs: 3,
  relentlessRageUses: 2, // arity-2 quirk — the reader omits the campaign arg
  currentHitPoints: 3,
  deathSaves: 3,
  deathFailures: 3,
};
const WRITE_KEYS = new Set(['relentlessRageUses', 'deathSaves', 'deathFailures', 'currentHitPoints']);

function makeStore(seed) {
  const state = { ...seed };
  const reads = [];
  const writes = [];
  const store = {
    state,
    reads,
    writes,
    get(name, key, ...rest) {
      if (name !== NAME) throw new Error(`deathSaves lane: unexpected get owner '${name}'`);
      const arity = READ_SPEC[key];
      if (arity === undefined) throw new Error(`deathSaves lane: unexpected get key '${key}'`);
      if (arity !== rest.length + 2) throw new Error(`deathSaves lane: unexpected get arity ${rest.length + 2} for '${key}'`);
      if (arity === 3 && rest[0] !== CAMPAIGN) throw new Error(`deathSaves lane: unexpected get campaign '${rest[0]}'`);
      reads.push([key, ...rest]);
      return state[key];
    },
    set(name, key, value, ...rest) {
      if (name !== NAME) throw new Error(`deathSaves lane: unexpected set owner '${name}'`);
      if (!WRITE_KEYS.has(key)) throw new Error(`deathSaves lane: unexpected set key '${key}'`);
      if (rest.length !== 1 || rest[0] !== CAMPAIGN) throw new Error(`deathSaves lane: unexpected set campaign/arity ${JSON.stringify(rest)} for '${key}'`);
      const stored = Array.isArray(value) ? [...value] : value;
      writes.push([key, stored]);
      state[key] = stored;
      return Promise.resolve();
    },
  };
  runtimeState.getRuntimeValue.mockImplementation(store.get);
  runtimeState.setRuntimeValue.mockImplementation(store.set);
  return store;
}

// Trigger: full check + failing CON save. Returns the captured death prompt.
// Every failing trigger synchronously bumps the uses latch (consume-even-on-fail)
// and dispatches the prompt with an exact envelope captured from the mock.
function triggerFailingSave(store, saveRoll) {
  const creature = { name: NAME, type: 'player', currentHp: 0 };
  const usesAtTrigger = store.state.relentlessRageUses;
  const wBefore = store.writes.length;
  const rBefore = store.reads.length;

  const ret = checkRelentlessRage(creature, makePlayerComputed(), CAMPAIGN);
  expect(ret).toEqual({ intercepted: true, awaitingSave: true });

  window.dispatchEvent(new CustomEvent('save-result', {
    detail: {
      promptId: createSaveListener.mock.results.at(-1).value.promptId,
      success: false,
      roll: saveRoll,
      saveBonus: 8,
      total: saveRoll + 8,
    },
  }));

  expect(store.writes.slice(wBefore)).toEqual([['relentlessRageUses', usesAtTrigger + 1]]);
  expect(store.reads.slice(rBefore)).toEqual([
    ['activeBuffs', CAMPAIGN],
    ['relentlessRageUses'],
    ['currentHitPoints', CAMPAIGN],
  ]);

  const promptCall = sendDeathSavePrompt.mock.calls.at(-1);
  expect(promptCall[0]).toBe(CAMPAIGN);
  expect(promptCall[1]).toEqual({ promptId: promptCall[1].promptId, targetName: NAME });
  return { creature, deathPromptId: promptCall[1].promptId };
}

// One death-save-result dispatch: fixed detail bytes, synchronous effect.
// Returns the exact write+read envelopes this event produced.
function dispatchDeath(store, deathPromptId, detail) {
  const wBefore = store.writes.length;
  const rBefore = store.reads.length;
  window.dispatchEvent(new CustomEvent('death-save-result', {
    detail: { promptId: deathPromptId, ...detail },
  }));
  return { writes: store.writes.slice(wBefore), reads: store.reads.slice(rBefore) };
}

function deathLogs() {
  return logService.addEntry.mock.calls
    .filter((call) => call[0] === CAMPAIGN && call[1]?.type === 'death_save')
    .map((call) => call[1]);
}

// ── Tests ──────────────────────────────────────────────────────

describe('relentlessRageService - death save slot machine', () => {
  beforeEach(() => {
    vi.clearAllMocks(); // RETAINS nextGuid/saveSeq impls — re-seed below
  });

  it('composes a four-trigger chain from null seeds: accumulate, nat1 double-clamp, nat20 resurrect at canonical HP key 1', () => {
    const store = makeStore({
      activeBuffs: [{ name: 'Rage', effect: 'stance' }],
      relentlessRageUses: 0,
      currentHitPoints: '-5', // string byte — pins Number() coercion at the HP gate
      deathSaves: null,       // rules-defined empty track: default applies
      deathFailures: null,    // rules-defined empty track: default applies
    });

    const r1 = triggerFailingSave(store, 5);
    // death slots are NOT read before the first death-save-result
    expect(store.reads).toEqual([
      ['activeBuffs', CAMPAIGN],
      ['relentlessRageUses'],
      ['currentHitPoints', CAMPAIGN],
    ]);

    // round 1 — plain fail roll 3: null defaults, first fail at index 0
    const d1 = dispatchDeath(store, r1.deathPromptId, { roll: 3, isNat20: false, isNat1: false, success: false, result: 'failure' });
    expect(d1.reads).toEqual([['deathSaves', CAMPAIGN], ['deathFailures', CAMPAIGN]]);
    expect(d1.writes).toEqual([
      ['deathSaves', [false, false, false]],
      ['deathFailures', [true, false, false]],
    ]);

    // round 2 — success roll 15: save slot fills, failures rewritten unchanged
    const r2 = triggerFailingSave(store, 5);
    const d2 = dispatchDeath(store, r2.deathPromptId, { roll: 15, isNat20: false, isNat1: false, success: true, result: 'success' });
    expect(d2.writes).toEqual([
      ['deathSaves', [true, false, false]],
      ['deathFailures', [true, false, false]],
    ]);

    // round 3 — nat1 double fail roll 1: fills BOTH remaining slots
    const r3 = triggerFailingSave(store, 5);
    const d3 = dispatchDeath(store, r3.deathPromptId, { roll: 1, isNat20: false, isNat1: true, success: false, result: 'failure' });
    expect(d3.writes).toEqual([
      ['deathSaves', [true, false, false]],
      ['deathFailures', [true, true, true]],
    ]);

    // round 4 — nat20 roll 20: HP=1 first, then both clears, exact order
    const r4 = triggerFailingSave(store, 5);
    const d4 = dispatchDeath(store, r4.deathPromptId, { roll: 20, isNat20: true, isNat1: false, success: true, result: 'nat20' });
    expect(d4.writes).toEqual([
      ['currentHitPoints', 1],
      ['deathSaves', [false, false, false]],
      ['deathFailures', [false, false, false]],
    ]);
    expect(store.state.currentHitPoints).toBe(1);
    // quirk purity: the creature input object is NEVER healed here — the
    // saveResults success branch owns that mutation; store says 1 HP, creature still says 0
    expect(r4.creature).toEqual({ name: NAME, type: 'player', currentHp: 0 });

    // four triggers, four consumed uses; four distinct prompt ids
    expect(store.state.relentlessRageUses).toBe(4);
    expect(new Set([r1.deathPromptId, r2.deathPromptId, r3.deathPromptId, r4.deathPromptId]).size).toBe(4);

    // exact death_save log bytes, one per event, in order
    expect(deathLogs()).toEqual([
      { type: 'death_save', characterName: NAME, roll: 3, isNatural20: false, isNatural1: false, success: false },
      { type: 'death_save', characterName: NAME, roll: 15, isNatural20: false, isNatural1: false, success: true },
      { type: 'death_save', characterName: NAME, roll: 1, isNatural20: false, isNatural1: true, success: false },
      { type: 'death_save', characterName: NAME, roll: 20, isNatural20: true, isNatural1: false, success: true },
    ]);
    expect(Object.keys(deathLogs()[0])).toEqual(['type', 'characterName', 'roll', 'isNatural20', 'isNatural1', 'success']);
  });

  it('holds the third-success stabilization boundary and keeps re-writing the full set when no slot is empty', () => {
    const store = makeStore({
      activeBuffs: [{ name: 'Rage', effect: 'stance' }],
      relentlessRageUses: 0,
      currentHitPoints: -1,
      deathSaves: [true, true, false],   // near-full board: one success left
      deathFailures: [false, false, false],
    });

    // third success: boundary crossed, exactly three trues (no overflow)
    const r1 = triggerFailingSave(store, 5);
    const d1 = dispatchDeath(store, r1.deathPromptId, { roll: 15, isNat20: false, isNat1: false, success: true, result: 'success' });
    expect(d1.writes).toEqual([
      ['deathSaves', [true, true, true]],
      ['deathFailures', [false, false, false]],
    ]);

    // fourth success on an all-filled board: still an unconditional full-set rewrite
    const r2 = triggerFailingSave(store, 5);
    const d2 = dispatchDeath(store, r2.deathPromptId, { roll: 15, isNat20: false, isNat1: false, success: true, result: 'success' });
    expect(d2.writes).toEqual([
      ['deathSaves', [true, true, true]],
      ['deathFailures', [false, false, false]],
    ]);

    // stable does NOT heal and does NOT mark death on this lane — exact key-set
    expect([...new Set(store.writes.map((w) => w[0]))]).toEqual(['relentlessRageUses', 'deathSaves', 'deathFailures']);
    expect(store.state.currentHitPoints).toBe(-1);
  });

  it('scans fail slots lowest-index-first and clamps the nat1 double-fill at the third failure', () => {
    const store = makeStore({
      activeBuffs: [{ name: 'Rage', effect: 'stance' }],
      relentlessRageUses: 0,
      currentHitPoints: -1,
      deathSaves: [true, false, false],   // truthy existing arrays are consumed as-is
      deathFailures: [false, true, false],
    });

    // plain fail from [F,T,F] fills index 0 even though index 1 is occupied —
    // pins the forward firstEmpty scan, producing [T,T,F]
    const r1 = triggerFailingSave(store, 5);
    const d1 = dispatchDeath(store, r1.deathPromptId, { roll: 5, isNat20: false, isNat1: false, success: false, result: 'failure' });
    expect(d1.writes).toEqual([
      ['deathSaves', [true, false, false]],
      ['deathFailures', [true, true, false]],
    ]);

    // nat1 double fail from [T,T,F]: fills idx 2, second iteration clamps
    // (indexOf -1 — no crash, no phantom slot)
    const r2 = triggerFailingSave(store, 5);
    const d2 = dispatchDeath(store, r2.deathPromptId, { roll: 1, isNat20: false, isNat1: true, success: false, result: 'failure' });
    expect(d2.writes).toEqual([
      ['deathSaves', [true, false, false]],
      ['deathFailures', [true, true, true]],
    ]);
    // the failure leg never heals and never marks death here (the strict fake
    // would have thrown on an isDead write)
    expect(store.state.currentHitPoints).toBe(-1);
  });

  it('trusts the store and the success byte over decorative detail — poisoned arrays, restoredToHp, and success:false+"stable" never win', () => {
    const store = makeStore({
      activeBuffs: [{ name: 'Rage', effect: 'stance' }],
      relentlessRageUses: 0,
      currentHitPoints: -1,
      deathSaves: [false, false, false],
      deathFailures: [false, false, false],
    });

    // Phase 1: production modal payload shape (DeathSavePromptModal.jsx) with
    // POISON arrays + restoredToHp — the modal inline-writes those keys on the
    // same event; this lane must recompute from the store instead.
    const r1 = triggerFailingSave(store, 5);
    const d1 = dispatchDeath(store, r1.deathPromptId, {
      roll: 15, isNat20: false, isNat1: false, success: true, result: 'success',
      newSaves: [true, true, true], newFailures: [true, true, true], restoredToHp: 5,
      targetName: NAME,
    });
    expect(d1.writes).toEqual([
      ['deathSaves', [true, false, false]],  // computed, not the poisoned [T,T,T]
      ['deathFailures', [false, false, false]],
    ]);
    // restoredToHp:5 on the detail is ignored — HP untouched outside nat20
    expect(store.state.currentHitPoints).toBe(-1);

    // Phase 2 (#1400 consistency): success:false + result:'stable' is a lying
    // producer — the branch reads dsResult.success, so a FAILURE slot advances
    // AND the log mirrors success:false (the old result==='stable' fallback
    // could claim success while the slot machine failed — divergence deleted).
    const r2 = triggerFailingSave(store, 5);
    const d2 = dispatchDeath(store, r2.deathPromptId, { roll: 10, isNat20: false, isNat1: false, success: false, result: 'stable' });
    expect(d2.writes).toEqual([
      ['deathSaves', [true, false, false]],    // unchanged: failure leg leaves saves alone
      ['deathFailures', [true, false, false]], // computed failure fill from [F,F,F]
    ]);
    expect(deathLogs().at(-1)).toEqual({
      type: 'death_save', characterName: NAME, roll: 10, isNatural20: false, isNatural1: false, success: false,
    });
  });

  it('#1400 loud-refusal: truthy NON-array deathSaves/deathFailures stores advance nothing', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      // 'locked' PRE-FIX spread into chars (silently dead counter on a corrupted
      // store); {} PRE-FIX threw a jsdom-swallowed TypeError. Both now refuse
      // once: zero writes, zero logs, listener already gone.
      const malformedRows = [
        { seed: { deathSaves: 'locked', deathFailures: [false, false, false] } },
        { seed: { deathSaves: [false, false, false], deathFailures: {} } },
      ];
      for (const { seed } of malformedRows) {
        const store = makeStore({
          activeBuffs: [{ name: 'Rage', effect: 'stance' }],
          relentlessRageUses: 0,
          currentHitPoints: -1,
          ...seed,
        });
        const r = triggerFailingSave(store, 5);
        const cBefore = consoleError.mock.calls.length;
        const d = dispatchDeath(store, r.deathPromptId, { roll: 15, isNat20: false, isNat1: false, success: true, result: 'success' });
        expect(d.writes).toEqual([]); // zero death-key writes on refusal
        expect(deathLogs()).toHaveLength(0);
        expect(consoleError.mock.calls.length).toBe(cBefore + 1);
        expect(consoleError.mock.calls.at(-1)[0]).toBe('[relentlessRage] Refusing death-save advance: non-array deathSaves/deathFailures in store');
        // replay of the consumed promptId: inert — removal ran at the match,
        // BEFORE the refusal guard, so the refusal never strands the listener
        const replay = dispatchDeath(store, r.deathPromptId, { roll: 15, isNat20: false, isNat1: false, success: true, result: 'success' });
        expect(replay.writes).toEqual([]);
        expect(consoleError.mock.calls.length).toBe(cBefore + 1);
      }
    } finally {
      consoleError.mockRestore();
    }
  });

  it('guards the prompt seam: mismatched promptId is inert and does not deregister; the matching event consumes exactly once', () => {
    const store = makeStore({
      activeBuffs: [{ name: 'Rage', effect: 'stance' }],
      relentlessRageUses: 0,
      currentHitPoints: -1,
      deathSaves: [false, false, false],
      deathFailures: [false, false, false],
    });

    const r = triggerFailingSave(store, 5);

    // stranger event: the guard returns WITHOUT deregistering; zero writes/logs
    const wrong = dispatchDeath(store, 'wrong-prompt-id', { roll: 20, isNat20: true, isNat1: false, success: true, result: 'nat20' });
    expect(wrong.writes).toEqual([]);
    expect(deathLogs()).toEqual([]);

    // the matching event still lands afterward (listener survived the mismatch)
    // and consumes exactly once — replay inertness is pinned by the refusal row
    const ok = dispatchDeath(store, r.deathPromptId, { roll: 15, isNat20: false, isNat1: false, success: true, result: 'success' });
    expect(ok.writes).toEqual([
      ['deathSaves', [true, false, false]],
      ['deathFailures', [false, false, false]],
    ]);
    expect(deathLogs()).toHaveLength(1);
  });
});