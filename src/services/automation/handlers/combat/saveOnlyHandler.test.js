// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24 — trim pass: parameterized queue-construction census, consolidated custom-success and no-authored-effects faces, creature-aware dedup mocks (wrong-creature reads now fail), dropped readTargets internal-shape census (getRuntimeValue takes NO campaignName arg — the old header's pinned defect was stale).
// saveOnlyHandler (dispatched as automation type `save_only` from
// src/services/automation/index.js — distinct from saveAttackHandler).
// Lane map: popup/prompt construction, refusal-gate censuses (no_target /
// cannot_target_self), and the promptId-gated 'save-result' commit paths
// (success/fail) with exact ordered setRuntimeValue/addEntry/addExpiration
// censuses. The save-dismissed detach family lives in
// saveOnlyHandler.dismiss.test.js — do not cross-remove.
// Both effect faces are pinned (run2#1851 fix): the default (Stunning-Strike)
// face byte-identical on writes/log/clock, and the custom (authored
// auto.effects) face carrying the authored effects + copy.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// ── Mocks BEFORE imports ───────────────────────────────────────

vi.mock('../../common/savePrompt.js', () => ({
  buildSaveDc: vi.fn(),
  createSaveListener: vi.fn(),
}));

vi.mock('../../common/targetResolver.js', () => ({
  resolveTarget: vi.fn(),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
  addExpiration: vi.fn(),
}));

// ── Imports ────────────────────────────────────────────────────

import { handle } from './saveOnlyHandler.js';
import * as savePrompt from '../../common/savePrompt.js';
import * as targetResolver from '../../common/targetResolver.js';
import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as logService from '../../../ui/logService.js';
import * as expirations from '../../../rules/effects/expirations.js';

// ── Helpers ────────────────────────────────────────────────────

const campaignName = 'TestCampaign';
const mapName = 'TestMap';

const FROZEN_NOW = 1_700_000_000_000;

// Unique promptId per mint: handle() registers window listeners gated on ITS
// OWN promptId; shared ids across tests would re-fire stale handlers
// (double-spend). The afterEach drain below is the belt to that braces.
let promptCounter = 0;
let lastDispatchedPromptId = null;

const realAdd = window.addEventListener.bind(window);
const realRemove = window.removeEventListener.bind(window);
const strayHandlers = new Set();

function makePlayerStats() {
  return {
    name: 'TestHero',
    level: 3,
    proficiency: 2,
    abilities: [
      { name: 'CON', modifier: 2 },
      { name: 'CHA', modifier: 3 },
    ],
  };
}

function makeAction(automation = {}) {
  return {
    name: 'Stunning Strike',
    automation: { type: 'save_only', ...automation },
  };
}

function setupMocks() {
  savePrompt.buildSaveDc.mockReturnValue(14);
  savePrompt.createSaveListener.mockImplementation((_campaignName, _config) => {
    // Real contract (savePrompt.js): returns { promptId, promise } — a
    // one-shot 'save-result' listener routed BY its own promptId that
    // self-resolves and detaches. Ids stay unique-per-mint so nothing leaks.
    const promptId = `save-guid-${++promptCounter}`;
    const promise = new Promise((resolve) => {
      const route = (event) => {
        if (event.detail.promptId !== promptId) return;
        realRemove('save-result', route);
        resolve(event.detail);
      };
      window.addEventListener('save-result', route);
    });
    return { promptId, promise };
  });
  targetResolver.resolveTarget.mockResolvedValue({ target: { name: 'Goblin' } });
  runtimeState.getRuntimeValue.mockReturnValue(undefined);
  runtimeState.setRuntimeValue.mockResolvedValue(undefined);
  logService.addEntry.mockResolvedValue({});
  expirations.addExpiration.mockReturnValue(undefined);
}

const latestPromptId = () =>
  savePrompt.createSaveListener.mock.results.at(-1).value.promptId;

// Dispatches against the promptId issued by the most recent handle() call.
function dispatchSaveResult(success) {
  lastDispatchedPromptId = latestPromptId();
  window.dispatchEvent(new CustomEvent('save-result', {
    detail: { promptId: lastDispatchedPromptId, success },
  }));
}

const spendCount = () =>
  runtimeState.setRuntimeValue.mock.calls.length +
  logService.addEntry.mock.calls.length +
  expirations.addExpiration.mock.calls.length;

// ── Shared harness (single beforeEach/afterEach for the whole file) ──

beforeEach(() => {
  vi.resetAllMocks();
  setupMocks();
  vi.spyOn(Date, 'now').mockReturnValue(FROZEN_NOW);
  vi.spyOn(window, 'addEventListener').mockImplementation((type, fn, opts) => {
    if (type === 'save-result' || type === 'save-dismissed') strayHandlers.add(fn);
    return realAdd(type, fn, opts);
  });
  vi.spyOn(window, 'removeEventListener').mockImplementation((type, fn, opts) => {
    strayHandlers.delete(fn);
    return realRemove(type, fn, opts);
  });
  lastDispatchedPromptId = null;
});

afterEach(() => {
  // Double-spend detector: re-firing an ALREADY-resolved promptId must not
  // spend state again (listener self-detach pin, save-listener hazard).
  if (lastDispatchedPromptId) {
    const before = spendCount();
    window.dispatchEvent(new CustomEvent('save-result', {
      detail: { promptId: lastDispatchedPromptId, success: true },
    }));
    expect(spendCount()).toBe(before);
  }
  // Stray-listener drain: every save-event listener still live at test end
  // (undispatched prompts) is force-removed so it cannot fire in later tests.
  for (const fn of strayHandlers) {
    realRemove('save-result', fn);
    realRemove('save-dismissed', fn);
  }
  strayHandlers.clear();
  vi.restoreAllMocks();
});

// ── Popup + prompt construction ────────────────────────────────

describe('saveOnlyHandler.handle - popup and prompt construction', () => {
  // One queue-contract census per saveType facet: resolve the armed target,
  // build the DC, configure the listener, return the popup, log the
  // ability_use spend row — with the saveType forwarded verbatim when given
  // and defaulted to CON when omitted (the default appears in the popup
  // copy, the listener config, AND the spend row).
  it.each([
    { label: 'an explicit saveType (WIS)', automation: { type: 'save_only', saveType: 'WIS' }, effective: 'WIS' },
    { label: 'an omitted saveType (defaults to CON)', automation: { type: 'save_only' }, effective: 'CON' },
  ])('full queue census for $label', async ({ automation, effective }) => {
    const ps = makePlayerStats();
    const action = { name: 'Stunning Strike', automation };

    const result = await handle(action, ps, campaignName, mapName);

    expect(targetResolver.resolveTarget).toHaveBeenCalledWith(campaignName, 'TestHero');
    expect(savePrompt.buildSaveDc).toHaveBeenCalledWith(automation, ps);
    expect(savePrompt.createSaveListener).toHaveBeenCalledWith(campaignName, {
      targetName: 'Goblin',
      saveType: effective,
      saveDc: 14,
    });
    expect(result).toEqual({
      type: 'popup',
      payload: {
        type: 'automation_info',
        name: 'Stunning Strike',
        targetName: 'Goblin',
        description: `Target Goblin must make a ${effective} saving throw (DC 14).`,
        automation,
      },
    });
    // The queued prompt's spend row: full-array census, exact object.
    expect(logService.addEntry.mock.calls).toEqual([[campaignName, {
      type: 'ability_use',
      characterName: 'TestHero',
      abilityName: 'Stunning Strike',
      description: `Stunning Strike triggered — target Goblin must make ${effective} save (DC 14)`,
      promptId: latestPromptId(),
    }]]);
  });
});

// ── Refusal gates ──────────────────────────────────────────────

describe('saveOnlyHandler.handle - refusal gates', () => {
  // Regression (self-harm fallback family): every save_only consumer
  // (Stunning Strike, Color Spray, Entangle, Grease, Arms of Hadar, Dominate
  // Monster) requires another creature — an unarmed or self-armed click must
  // never queue a saving-throw prompt against the caster.
  it.each([
    {
      label: 'no target armed',
      resolved: null,
      reason: 'no_target',
      message: 'No target selected — Stunning Strike requires another creature. Select a target in combat first.',
    },
    {
      label: 'armed target is the caster',
      resolved: { target: { name: 'TestHero' } },
      reason: 'cannot_target_self',
      message: "You can't target yourself with Stunning Strike — it requires another creature.",
    },
  ])('refuses when $label: exact popup, one refusal row, zero prompt/state spend', async ({ resolved, reason, message }) => {
    targetResolver.resolveTarget.mockResolvedValue(resolved);

    const result = await handle(makeAction({ saveType: 'CON' }), makePlayerStats(), campaignName, mapName);

    expect(result).toEqual({
      type: 'popup',
      payload: {
        type: 'automation_info',
        name: 'Stunning Strike',
        automationType: 'save_only',
        description: message,
        automation: { type: 'save_only', saveType: 'CON' },
      },
    });
    // Full-array refusal-row census: exactly one row, exact shape
    // (refusal slug, description composition, frozen timestamp).
    expect(logService.addEntry.mock.calls).toEqual([[campaignName, {
      type: 'automation',
      characterName: 'TestHero',
      abilityName: 'Stunning Strike',
      automationType: 'save_only',
      automationDetail: 'stunning_strike_refused',
      reason,
      description: `Stunning Strike refused — ${reason}`,
      timestamp: FROZEN_NOW,
    }]]);
    // Zero spend on every later channel.
    expect(savePrompt.createSaveListener).not.toHaveBeenCalled();
    expect(runtimeState.getRuntimeValue).not.toHaveBeenCalled();
    expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
    expect(expirations.addExpiration).not.toHaveBeenCalled();
  });
});

// ── Save-result success commits ────────────────────────────────

describe('saveOnlyHandler.handle - save result success', () => {
  it('success: exact ordered commit census (canonical keys, log rows, expiration)', async () => {
    // CLA-342: the success branch must write the canonical keys consumed by
    // CharSheet.conditionEffects ('stunned_speedHalved'), never timestamped
    // dead keys — the exact-array census below subsumes the old
    // /_\\d{13}$/ regex pin. DEFAULT-FACE BYTE-IDENTITY PIN (run2#1851): the
    // addExpiration payload rides the RESOLVED (aligned) default effects —
    // same bytes the pre-fix hardcoded leg produced. Do not "update" these
    // bytes without re-proving the default path's live expiration behavior.
    await handle(makeAction({ saveType: 'WIS' }), makePlayerStats(), campaignName, mapName);
    dispatchSaveResult(true);

    expect(runtimeState.setRuntimeValue.mock.calls).toEqual([
      ['Goblin', 'stunned_speedHalved', true, campaignName],
      ['TestHero', '_advantageOn_Goblin', ['Goblin'], campaignName],
    ]);
    expect(logService.addEntry.mock.calls).toEqual([
      [campaignName, {
        type: 'ability_use',
        characterName: 'TestHero',
        abilityName: 'Stunning Strike',
        description: 'Stunning Strike triggered — target Goblin must make WIS save (DC 14)',
        promptId: latestPromptId(),
      }],
      [campaignName, {
        type: 'save_result',
        characterName: 'TestHero',
        rollType: 'save-save_only',
        targetName: 'Goblin',
        saveDc: 14,
        saveType: 'WIS',
        success: true,
        description: 'Goblin succeeded on WIS save. Speed halved until start of next turn.',
      }],
    ]);
    expect(expirations.addExpiration.mock.calls).toEqual([[{
      attackerName: 'TestHero',
      targetName: 'Goblin',
      effects: [
        { type: 'stunned', condition: 'speed_halved' },
        { type: 'advantage_on_target' },
      ],
      campaignName,
      expireOnCreatureName: 'Goblin',
    }]]);
  });

  it('ignores save-result events with a non-matching promptId: zero reads, writes, or log rows', async () => {
    await handle(makeAction({ saveType: 'CON' }), makePlayerStats(), campaignName, mapName);
    const rowsBefore = logService.addEntry.mock.calls.length;

    window.dispatchEvent(new CustomEvent('save-result', {
      detail: { promptId: 'different-prompt', success: true },
    }));

    // The id-gate short-circuits BEFORE the activeConditions read.
    expect(runtimeState.getRuntimeValue).not.toHaveBeenCalled();
    expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
    expect(expirations.addExpiration).not.toHaveBeenCalled();
    expect(logService.addEntry.mock.calls).toHaveLength(rowsBefore);
  });

  it('success dedup: advantage already listed for THIS attacker gets no second write', async () => {
    // Negative leg of applySuccessEffects' includes() guard — the positive
    // leg is pinned by the census above (stored list starts empty/undefined).
    // The mock is CREATURE-AWARE: a read from the wrong creature would miss
    // the stored list and fire a duplicate advantage write, failing the
    // exact-array census below.
    runtimeState.getRuntimeValue.mockImplementation(
      (name, key) => (name === 'TestHero' && key === '_advantageOn_Goblin') ? ['Goblin'] : undefined
    );

    await handle(makeAction({ saveType: 'CON' }), makePlayerStats(), campaignName, mapName);
    dispatchSaveResult(true);

    expect(runtimeState.setRuntimeValue.mock.calls).toEqual([
      ['Goblin', 'stunned_speedHalved', true, campaignName],
    ]);
  });
});

// ── Save-result fail commits ───────────────────────────────────

describe('saveOnlyHandler.handle - save result fail', () => {
  it('fail: exact ordered commit census (condition append, log rows, expiration)', async () => {
    // DEFAULT-FACE BYTE-IDENTITY PIN (run2#1851): the addExpiration payload
    // rides the RESOLVED default fail effects (effects.fail IS the same
    // bytes the pre-fix hardcoded leg produced).
    await handle(makeAction({ saveType: 'WIS' }), makePlayerStats(), campaignName, mapName);
    dispatchSaveResult(false);

    expect(runtimeState.setRuntimeValue.mock.calls).toEqual([
      ['Goblin', 'activeConditions', ['stunned'], campaignName],
    ]);
    expect(logService.addEntry.mock.calls).toEqual([
      [campaignName, {
        type: 'ability_use',
        characterName: 'TestHero',
        abilityName: 'Stunning Strike',
        description: 'Stunning Strike triggered — target Goblin must make WIS save (DC 14)',
        promptId: latestPromptId(),
      }],
      [campaignName, {
        type: 'save_result',
        characterName: 'TestHero',
        rollType: 'save-save_only',
        targetName: 'Goblin',
        saveDc: 14,
        saveType: 'WIS',
        success: false,
        description: 'Goblin failed WIS save. Stunned until start of next turn.',
      }],
    ]);
    expect(expirations.addExpiration).toHaveBeenCalledWith({
      attackerName: 'TestHero',
      targetName: 'Goblin',
      effects: [{ type: 'stunned', condition: 'stunned' }],
      campaignName,
      expireOnCreatureName: 'Goblin',
    });
  });

  it('fail dedup: existing case-variant condition is replaced, not duplicated', async () => {
    // Filter-then-append: 'Stunned' is evicted (case-insensitive) and
    // 'stunned' re-appended at the end; 'prone' untouched. The mock is
    // CREATURE-AWARE: conditions read from the wrong creature would start
    // the append from [] and fail the census below.
    runtimeState.getRuntimeValue.mockImplementation(
      (name, key) => (name === 'Goblin' && key === 'activeConditions') ? ['prone', 'Stunned'] : undefined
    );

    await handle(makeAction({ saveType: 'CON' }), makePlayerStats(), campaignName, mapName);
    dispatchSaveResult(false);

    expect(runtimeState.setRuntimeValue.mock.calls).toEqual([
      ['Goblin', 'activeConditions', ['prone', 'stunned'], campaignName],
    ]);
  });

  it('custom fail condition drives the appended key AND the expiration payload + copy (Color Spray blinded scenario)', async () => {
    // conditionKey = effects.fail[0].condition branch. Post-fix (run2#1851):
    // the expiration payload carries the RESOLVED custom fail effect and the
    // copy names it — the hardcoded Stunning-Strike lane is gone.
    const action = {
      name: 'Color Spray',
      automation: {
        type: 'save_only',
        saveType: 'CON',
        effects: { fail: [{ type: 'blinded', condition: 'blinded' }] },
      },
    };

    await handle(action, makePlayerStats(), campaignName, mapName);
    dispatchSaveResult(false);

    expect(runtimeState.setRuntimeValue.mock.calls).toEqual([
      ['Goblin', 'activeConditions', ['blinded'], campaignName],
    ]);
    expect(logService.addEntry.mock.calls.at(-1)[1]).toMatchObject({
      type: 'save_result',
      targetName: 'Goblin',
      success: false,
      description: 'Goblin failed CON save. Blinded until start of next turn.',
    });
    expect(expirations.addExpiration).toHaveBeenCalledWith({
      attackerName: 'TestHero',
      targetName: 'Goblin',
      effects: [{ type: 'blinded', condition: 'blinded' }],
      campaignName,
      expireOnCreatureName: 'Goblin',
    });
  });
});

// ── Custom + default-resolved effect faces ─────────────────────

describe('saveOnlyHandler.handle - custom and default-resolved effect faces', () => {
  it('custom success condition becomes the stunned_<condition> runtime key, rides the clock, and the copy names it — no other write fires', async () => {
    // applySuccessEffects' non-speed_halved branch: `stunned_custom_slow`.
    // The exact-array write census proves the absent advantage_on_target
    // entry is the ONLY write; the clock + copy ride the RESOLVED custom
    // success lane (pre-fix: hardcoded Stunning-Strike bytes, run2#1851).
    const action = makeAction({
      saveType: 'CON',
      effects: {
        success: [{ type: 'speed_halved', condition: 'custom_slow' }],
        fail: [{ type: 'charmed', condition: 'charmed' }],
      },
    });

    await handle(action, makePlayerStats(), campaignName, mapName);
    dispatchSaveResult(true);

    expect(runtimeState.setRuntimeValue.mock.calls).toEqual([
      ['Goblin', 'stunned_custom_slow', true, campaignName],
    ]);
    expect(expirations.addExpiration).toHaveBeenCalledWith({
      attackerName: 'TestHero',
      targetName: 'Goblin',
      effects: [{ type: 'speed_halved', condition: 'custom_slow' }],
      campaignName,
      expireOnCreatureName: 'Goblin',
    });
    expect(logService.addEntry.mock.calls.at(-1)[1]).toMatchObject({
      type: 'save_result',
      targetName: 'Goblin',
      success: true,
      description: 'Goblin succeeded on CON save. Custom slow until start of next turn.',
    });
  });

  it('no authored effects (Color Spray shape): success spends nothing with an empty clock and bare copy; fail applies the synthesized stunned lane', async () => {
    // getDefaultEffects() face for a non-Stunning-Strike action with no
    // authored effects — the real shape behind the Entangle/Grease family.
    // Success leg: the empty resolved success lane spends nothing on the
    // runtime lane, the clock carries NOTHING (pre-fix: hardcoded
    // Stunning-Strike bytes), and the copy names no effect (pre-fix:
    // hardcoded 'Speed halved').
    const action = { name: 'Color Spray', automation: { type: 'save_only', saveType: 'CON' } };

    await handle(action, makePlayerStats(), campaignName, mapName);
    dispatchSaveResult(true);

    expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
    expect(expirations.addExpiration).toHaveBeenCalledWith({
      attackerName: 'TestHero',
      targetName: 'Goblin',
      effects: [],
      campaignName,
      expireOnCreatureName: 'Goblin',
    });
    expect(logService.addEntry.mock.calls.at(-1)[1]).toMatchObject({
      type: 'save_result',
      targetName: 'Goblin',
      success: true,
      description: 'Goblin succeeded on CON save.',
    });

    // Fail leg: a FRESH handle() (the save-result listener is one-shot and
    // detached on the first dispatch) → the synthesized default fail lane
    // applies 'stunned' (the || 'stunned' condition fallback) with the
    // matching clock + copy.
    await handle(action, makePlayerStats(), campaignName, mapName);
    dispatchSaveResult(false);

    expect(runtimeState.setRuntimeValue.mock.calls).toEqual([
      ['Goblin', 'activeConditions', ['stunned'], campaignName],
    ]);
    expect(expirations.addExpiration.mock.calls.at(-1)[0]).toEqual({
      attackerName: 'TestHero',
      targetName: 'Goblin',
      effects: [{ type: 'stunned', condition: 'stunned' }],
      campaignName,
      expireOnCreatureName: 'Goblin',
    });
    expect(logService.addEntry.mock.calls.at(-1)[1]).toMatchObject({
      type: 'save_result',
      targetName: 'Goblin',
      success: false,
      description: 'Goblin failed CON save. Stunned until start of next turn.',
    });
  });
});