// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
//
// SAVE-RESULTS lane: pins the SETTLED save-result resolution seam of
// checkRelentlessRage — what only handleSaveResult produces once a
// save-result event matches its promptId: the success write budget in
// await order (HP floor committed first, then death-save/failure clears,
// isDead, the unconscious-only condition filter, the uses bump last),
// the #1403 clamp (a zero/negative heal evaluation commits HP 1 — never
// the illegal alive-at-0 with cleared saves — and the log bytes mirror
// the CLAMPED value), the failure HP-gate pair (HP>0 spawns nothing,
// HP<=0 spawns exactly one death prompt; the slot machine itself is the
// deathSaves lane), the promptId guard (foreign ids are inert before any
// evaluation), one-shot eager self-removal at the match (replay inert),
// the exact trigger/success/failure log bytes, and the uses-latch
// lifecycle — the writer face of the check lane's reader. The test name
// 'increments uses after save' is cited verbatim by the check and
// helpers lane headers: keep it.
//
// LANE BOUNDARIES (cited, never re-pinned): pre-prompt gates, the DC
// ladder and the trigger-log contract → check lane; death-save slot
// machine math AND the sendDeathSavePrompt envelope → deathSaves lane
// (its triggerFailingSave helper asserts the envelope on every row);
// addEntry/store rejection + stall faces → errors lane (this lane pins
// the settled normal pair only, console census asserted EMPTY);
// heal-expression arms + input purity → helpers lane (which explicitly
// does NOT duplicate the clamp faces owned here); dismiss hygiene →
// save-dismissed lane; the dispatcher interception contract →
// applyDamage.relentlessRage.test.js.
//
// DETERMINISM: zero dice — every roll is a fixed detail byte, suite-
// distinguishable (success 17/8/25, failure 6/8/14; the errors and
// deathSaves lanes use other faces). Monotonic guid + save-prompt
// counters keep stranded unconsumed listeners permanently inert;
// vi.clearAllMocks retains factory implementations but every
// load-bearing mock is re-seeded per row. The module contains no timers
// and rolls no dice: dispatchEvent runs synchronously up to the first
// await, so a fixed 20-tick microtask drain (flush) is the complete
// bounded flush. The strict argument-keyed store fake THROWS on unknown
// owner/key/campaign/arity — 'hitPoints' is READ on the success leg only
// (B3-11: the hp_change row's maxHp, the #831 sibling mirror) but never
// written, and any 5th skipSync argument is structurally impossible here.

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

// sendDeathSavePrompt ONLY — the settled lanes never exercise the
// save-dismissed producer (that face is the save-dismissed lane's).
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

// Complete bounded flush: the success chain awaits each store write in
// order — 20 fixed ticks comfortably exceeds it (no timers exist).
const flush = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};

let saveSeq = 0;
const savePromptId = () => `save-prompt-${++saveSeq}`;
const lastPromptId = () => createSaveListener.mock.results.at(-1).value.promptId;

// Fixed detail bytes (zero dice — every roll authored here).
const SUCCESS_DETAIL = (promptId) => ({ promptId, success: true, roll: 17, saveBonus: 8, total: 25 });
const FAIL_DETAIL = (promptId) => ({ promptId, success: false, roll: 6, saveBonus: 8, total: 14 });

// maxHp seed for every success-leg store — the hp_change row's maxHp reads the
// runtime 'hitPoints' bucket (B3-11, the #831 sibling mirror). 88 is
// lane-distinguishable from every heal/clamp/DC/roll byte below.
const MAX_HP = 88;

const TRIGGER_LOG = (promptId, dc) => ({
  type: 'ability_use',
  characterName: NAME,
  abilityName: 'Relentless Rage',
  description: `Relentless Rage triggered — ${NAME} must make CON save (DC ${dc})`,
  source: 'Relentless Rage',
  promptId,
});
// B3-11 conversion: the success row IS a death-prevention HP change (0→heal,
// full death-bucket clear) — the hp_change resurrection family, exact #831
// sibling shape (targetName/delta/currentHp/maxHp/isHealing/isUnconscious/
// sourceName/resurrection). The save-gate bytes (saveRoll/saveBonus/
// saveTotal/saveDc/saveResult) ride along — this is the one interceptor whose
// crossing is save-gated, not automatic (the trigger + failure rows stay
// ability_use). hpGained/description/characterName/abilityName/source are
// retired with the family (delta carries the HP truth; HpChangeEntry renders
// targetName/sourceName, never the ability_use chrome).
const SUCCESS_LOG = (heal, dc) => ({
  type: 'hp_change',
  targetName: NAME,
  delta: heal,
  currentHp: heal,
  maxHp: MAX_HP,
  isHealing: heal > 0,
  isUnconscious: false,
  sourceName: 'Relentless Rage',
  resurrection: true,
  saveRoll: 17,
  saveBonus: 8,
  saveTotal: 25,
  saveDc: dc,
  saveResult: 'success',
});
const FAIL_LOG = (dc) => ({
  type: 'ability_use',
  characterName: NAME,
  abilityName: 'Relentless Rage',
  description: `${NAME} failed CON save. Relentless Rage did not activate.`,
  saveRoll: 6,
  saveBonus: 8,
  saveTotal: 14,
  saveDc: dc,
  saveResult: 'failure',
  source: 'Relentless Rage',
});

function makeCreature() {
  return { name: NAME, type: 'player', currentHp: 0 };
}

// lv13 Barbarian behind a LYING bare level:3 — the heal 26 distinguishes
// expression-driven composition (class chain) from any literal-22 or
// bare-level-3 mutation. Only checkRelentlessRage is a production consumer
// of this module (applyDamage.js interceptor chain) — entered via the full seam.
function makeComputed(barbarianLevel = 13, healExpression = '2 * barbarian_level') {
  return {
    name: NAME,
    level: 3,
    allFeatures: [
      {
        name: 'Relentless Rage',
        automation: {
          type: 'reaction_save_heal',
          saveType: 'CON',
          saveDc: 10,
          dcScaling: 5,
          healExpression,
        },
      },
    ],
    class: { class_levels: [{ name: 'Barbarian', level: barbarianLevel }] },
  };
}

// ── Strict argument-keyed store fake ─────────────────────────────
// Throws on unknown owner/key/campaign/arity: 'hitPoints' is READ on the
// success leg only (B3-11 maxHp — the #831 sibling mirror) but never written,
// and a 5-arg skipSync write dies here. deathSaves/deathFailures are
// READ-forbidden on this lane — only the slot machine reads them and this
// lane never feeds it an event (the ds listener spawned by the failure row
// stays unconsumed; the monotonic guid keeps it permanently inert).
const READ_SPEC = {
  activeBuffs: 3,
  relentlessRageUses: 2, // arity-2 quirk: the latch reader omits the campaign arg
  currentHitPoints: 3, // failure-branch HP gate only — success never READS this key
  hitPoints: 3, // success-leg maxHp for the hp_change row (B3-11) — never written
  activeConditions: 3, // success-branch condition filter only
};
const WRITE_KEYS = new Set([
  'currentHitPoints',
  'deathSaves',
  'deathFailures',
  'isDead',
  'activeConditions',
  'relentlessRageUses',
]);

function makeStore(seed) {
  const state = { ...seed };
  const reads = [];
  const writes = [];
  runtimeState.getRuntimeValue.mockImplementation((name, key, ...rest) => {
    if (name !== NAME) throw new Error(`saveResults lane: unexpected get owner '${name}'`);
    const arity = READ_SPEC[key];
    if (arity === undefined) throw new Error(`saveResults lane: unexpected get key '${key}'`);
    if (arity !== rest.length + 2) throw new Error(`saveResults lane: unexpected get arity ${rest.length + 2} for '${key}'`);
    if (arity === 3 && rest[0] !== CAMPAIGN) throw new Error(`saveResults lane: unexpected get campaign '${rest[0]}'`);
    reads.push(key);
    return state[key];
  });
  runtimeState.setRuntimeValue.mockImplementation((name, key, value, ...rest) => {
    if (name !== NAME) throw new Error(`saveResults lane: unexpected set owner '${name}'`);
    if (!WRITE_KEYS.has(key)) throw new Error(`saveResults lane: unexpected set key '${key}'`);
    if (rest.length !== 1 || rest[0] !== CAMPAIGN) throw new Error(`saveResults lane: unexpected set campaign/arity ${JSON.stringify(rest)} for '${key}'`);
    const stored = Array.isArray(value) ? [...value] : value;
    writes.push([key, stored]);
    state[key] = stored;
    return Promise.resolve();
  });
  return { state, reads, writes };
}

// ── Tests ──────────────────────────────────────────────────────

describe('relentlessRageService - save result handling', () => {
  let combatSpy;
  let consoleError;

  beforeEach(() => {
    vi.clearAllMocks(); // RETAINS guid factory impl — everything else re-seeded
    createSaveListener.mockImplementation(() => ({ promptId: savePromptId() }));
    logService.addEntry.mockResolvedValue({}); // settled logs ONLY — rejections are errors lane
    consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    combatSpy = vi.fn();
    window.addEventListener('combat-summary-updated', combatSpy);
  });

  afterEach(() => {
    consoleError.mockRestore();
    window.removeEventListener('combat-summary-updated', combatSpy);
  });

  it('success writes the full heal/clear/bump budget once with expression-driven HP and exact log bytes', async () => {
    const store = makeStore({
      activeBuffs: [{ name: 'Rage', effect: 'stance' }],
      relentlessRageUses: 0,
      hitPoints: MAX_HP,
      activeConditions: ['Unconscious', 'blinded'], // case bait — the lowercased filter removes ONLY unconscious
    });
    const creature = makeCreature();
    const computed = makeComputed(); // lv13 Barbarian behind lying level:3 → heal 26

    checkRelentlessRage(creature, computed, CAMPAIGN);
    const promptId = lastPromptId();
    window.dispatchEvent(new CustomEvent('save-result', { detail: SUCCESS_DETAIL(promptId) }));
    // Synchronous census: the HP write is ATTEMPTED before its await
    // suspends and nothing downstream has run yet — the clears are
    // committed only AFTER HP >= 1 lands (coherent stabilization order).
    expect(store.writes).toEqual([['currentHitPoints', 26]]);

    await flush();

    // Exact six-write budget, exact order, every write 4-arg (a 5th
    // skipSync arg THROWS in the fake). currentHitPoints is CLAMPED:
    // Math.max(1, evaluated) — a raw 0 would create the illegal
    // alive-at-0 state while death saves sit cleared.
    expect(store.writes).toEqual([
      ['currentHitPoints', 26],
      ['deathSaves', [false, false, false]],
      ['deathFailures', [false, false, false]],
      ['isDead', 0],
      ['activeConditions', ['blinded']],
      ['relentlessRageUses', 1],
    ]);
    // Success-leg read order: the two trigger reads, then the B3-11 maxHp read
    // (BEFORE the HP write — the corrupt-bucket refusal sits pre-write), then
    // the condition filter read.
    expect(store.reads).toEqual(['activeBuffs', 'relentlessRageUses', 'hitPoints', 'activeConditions']);
    expect(store.state.currentHitPoints).toBe(26);
    expect(creature.currentHp).toBe(26); // mutates the caller's creature by design
    // Exact log census — trigger + success entries, byte-identical; the
    // survivor 'blinded' is never logged and no failure/death entry exists.
    expect(logService.addEntry.mock.calls).toEqual([
      [CAMPAIGN, TRIGGER_LOG(promptId, 10)],
      [CAMPAIGN, SUCCESS_LOG(26, 10)],
    ]);
    expect(combatSpy).toHaveBeenCalledTimes(1);
    expect(consoleError).not.toHaveBeenCalled(); // settled path — silent stays silent

    // One-shot eager self-removal at the match: replaying the RESOLVED
    // promptId is inert (the errors lane pins the stall/reject halves).
    window.dispatchEvent(new CustomEvent('save-result', { detail: SUCCESS_DETAIL(promptId) }));
    await flush();
    expect(store.writes.length).toBe(6);
    expect(logService.addEntry.mock.calls.length).toBe(2);
    expect(combatSpy.mock.calls.length).toBe(1);

    // Clamp falsifier: the evaluator turns '5 * charisma' (field absent
    // from its resolver table) into literal 0; the WRITE of that 0 is
    // owned here and floors it at 1 — relentless rage never lands its
    // creature alive-at-0 with cleared death saves. The log bytes mirror
    // the CLAMPED committed value, never the pre-clamp evaluation.
    const zeroStore = makeStore({
      activeBuffs: [{ name: 'Rage', effect: 'stance' }],
      relentlessRageUses: 0,
      hitPoints: MAX_HP,
      activeConditions: ['stunned'], // filter targets ONLY unconscious — survivor unchanged
    });
    const zeroCreature = makeCreature();
    checkRelentlessRage(zeroCreature, makeComputed(13, '5 * charisma'), CAMPAIGN);
    const zeroPromptId = lastPromptId();
    window.dispatchEvent(new CustomEvent('save-result', { detail: SUCCESS_DETAIL(zeroPromptId) }));
    await flush();
    expect(zeroStore.writes).toEqual([
      ['currentHitPoints', 1],
      ['deathSaves', [false, false, false]],
      ['deathFailures', [false, false, false]],
      ['isDead', 0],
      ['activeConditions', ['stunned']],
      ['relentlessRageUses', 1],
    ]);
    expect(zeroCreature.currentHp).toBe(1);
    expect(logService.addEntry.mock.calls.slice(2)).toEqual([
      [CAMPAIGN, TRIGGER_LOG(zeroPromptId, 10)],
      [CAMPAIGN, SUCCESS_LOG(1, 10)],
    ]);
    expect(consoleError).not.toHaveBeenCalled();
  });

  // Name retained VERBATIM — cited by the check and helpers lane headers.
  it('increments uses after save', async () => {
    const store = makeStore({
      activeBuffs: [{ name: 'Rage', effect: 'stance' }],
      relentlessRageUses: 0,
      hitPoints: MAX_HP,
      activeConditions: [],
    });
    const computed = makeComputed();

    // First success: the single writer bumps 0 -> 1 exactly once, AFTER
    // the branch (the settled row's full-write tail co-pins the position).
    checkRelentlessRage(makeCreature(), computed, CAMPAIGN);
    window.dispatchEvent(new CustomEvent('save-result', { detail: SUCCESS_DETAIL(lastPromptId()) }));
    await flush();
    expect(store.writes.filter((w) => w[0] === 'relentlessRageUses')).toEqual([['relentlessRageUses', 1]]);
    expect(store.state.relentlessRageUses).toBe(1);

    // Second fresh trigger after consume: the reader now sees 1, so DC 15
    // mirrors into THIS lane's log bytes (the check lane pins DC only at
    // prompt creation). Heal re-evaluates 26; the latch lands exactly once
    // more: 1 -> 2, never 3.
    checkRelentlessRage(makeCreature(), computed, CAMPAIGN);
    const p2 = lastPromptId();
    window.dispatchEvent(new CustomEvent('save-result', { detail: SUCCESS_DETAIL(p2) }));
    await flush();
    expect(store.writes.filter((w) => w[0] === 'relentlessRageUses')).toEqual([
      ['relentlessRageUses', 1],
      ['relentlessRageUses', 2],
    ]);
    expect(store.state.relentlessRageUses).toBe(2);
    expect(logService.addEntry.mock.calls.filter(([, e]) => e?.saveResult === 'success').map(([, e]) => e)).toEqual([
      SUCCESS_LOG(26, 10),
      SUCCESS_LOG(26, 15),
    ]);
    expect(consoleError).not.toHaveBeenCalled();
  });

  it('failed save pair: HP>0 spawns nothing, HP<=0 spawns the death prompt once, logs settled', async () => {
    const store = makeStore({
      activeBuffs: [{ name: 'Rage', effect: 'stance' }],
      relentlessRageUses: 0,
      currentHitPoints: 7, // >0 half; the errors lane owns the rejection twins
    });
    const computed = makeComputed();

    checkRelentlessRage(makeCreature(), computed, CAMPAIGN);
    const p1 = lastPromptId();
    window.dispatchEvent(new CustomEvent('save-result', { detail: FAIL_DETAIL(p1) }));
    // The failure branch is synchronous up to the uses write: the HP-gate
    // read and the consume-even-on-fail write are settled before any
    // microtask runs.
    expect(store.reads).toEqual(['activeBuffs', 'relentlessRageUses', 'currentHitPoints']);
    expect(store.writes).toEqual([['relentlessRageUses', 1]]); // no heal, no clears, no isDead
    expect(sendDeathSavePrompt).not.toHaveBeenCalled();

    await flush();
    expect(sendDeathSavePrompt).not.toHaveBeenCalled();
    expect(combatSpy).not.toHaveBeenCalled();

    // HP<=0 flip of the same gate with the log RESOLVING (the errors
    // lane's row is the rejecting twin): spawns exactly one death prompt.
    // The ds listener it registers is never fed an event here — the slot
    // machine and its prompt envelope are the deathSaves lane's.
    store.state.currentHitPoints = -2;
    checkRelentlessRage(makeCreature(), computed, CAMPAIGN);
    const p2 = lastPromptId();
    window.dispatchEvent(new CustomEvent('save-result', { detail: FAIL_DETAIL(p2) }));
    expect(sendDeathSavePrompt).toHaveBeenCalledTimes(1);

    await flush();
    // Consume-even-on-fail: the latch bumped on BOTH failures.
    expect(store.writes).toEqual([['relentlessRageUses', 1], ['relentlessRageUses', 2]]);
    // p2 rides uses=1: DC escalates to 15 and mirrors through BOTH failure
    // log bytes (the check lane pins DC only on the trigger path).
    expect(logService.addEntry.mock.calls).toEqual([
      [CAMPAIGN, TRIGGER_LOG(p1, 10)],
      [CAMPAIGN, FAIL_LOG(10)],
      [CAMPAIGN, TRIGGER_LOG(p2, 15)],
      [CAMPAIGN, FAIL_LOG(15)],
    ]);
    expect(consoleError).not.toHaveBeenCalled(); // settled pair — zero console traffic
  });

  it('foreign promptIds are ignored by the guard and the matching id still commits', async () => {
    const store = makeStore({
      activeBuffs: [{ name: 'Rage', effect: 'stance' }],
      relentlessRageUses: 0,
      hitPoints: MAX_HP,
      activeConditions: [],
    });

    checkRelentlessRage(makeCreature(), makeComputed(), CAMPAIGN);
    const promptId = lastPromptId();

    // The guard returns BEFORE any evaluation: zero writes, only the two
    // trigger reads, no resolution log, no prompt, no combat event.
    window.dispatchEvent(new CustomEvent('save-result', { detail: SUCCESS_DETAIL('not-my-prompt') }));
    expect(store.writes).toEqual([]);
    expect(store.reads).toEqual(['activeBuffs', 'relentlessRageUses']);
    expect(logService.addEntry.mock.calls.length).toBe(1);
    expect(sendDeathSavePrompt).not.toHaveBeenCalled();
    expect(combatSpy).not.toHaveBeenCalled();

    // Falsifying half: the guard FILTERED — the listener is still alive
    // and the matching id commits the success path (the full budget and
    // the replay-inert tail are the settled row's job; here only the
    // commit itself is pinned).
    window.dispatchEvent(new CustomEvent('save-result', { detail: SUCCESS_DETAIL(promptId) }));
    await flush();
    expect(store.state.currentHitPoints).toBe(26);
    expect(store.state.relentlessRageUses).toBe(1);
    expect(combatSpy).toHaveBeenCalledTimes(1);
    expect(consoleError).not.toHaveBeenCalled();
  });
});
