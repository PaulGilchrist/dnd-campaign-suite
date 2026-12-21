// @maintained-by-ai 2026-12-13
// Relentless Rage save-then-heal reaction lane over reactionSaveHealHandler.handle()
// (automation type `reaction_save_heal`; wired in automation/index.js:357,
// whitelisted in combat/automation/automationRouter.js:232, fed by live data
// public/data/classes.json 'healExpression: 1' and 2024/classes.json
// '2 * barbarian_level'). This handler writes currentHitPoints DIRECTLY — it
// never calls applyHealing, so applyHealing's batch laws are not covered here;
// the handler-local heal-expression evaluator IS owned here.
//
// THIS lane owns: the three refusal gates (Rage stance name-match → combat
// context → 0-HP, each pinned by its exact popup + zero side effects), the
// DC-escalation ladder (saveDc = baseDc + uses × dcScaling at exact values —
// NO uses cap exists: the disk declares no uses/usesMax and the escalating DC
// is the only limiter), the trigger commit (createSaveListener args +
// ability_use trigger log + full-shape popup + uses-key derivation via the
// REAL getRuntimeUsesKey, proven by a custom-feature spend landing on
// 'unbreakableSpiritUses'),
// getPlayersLastKnownHp branch legs, the save-outcome commit censuses (success:
// HP write → coherent death-bucket clear (#15 fix-#2) → success log → dispatch →
// uses spend; failure: log → death prompt → uses spend, zero HP write), the
// post-fail HP gate, the death-save slot machine + promptId guards, the
// heal-expression table, and addEntry-rejection resilience.
//
// SEAM MAP: relentlessRageService.js (rules/features/) is a DISTINCT parallel
// module intercepted by applyDamage.js — its *.test.js lanes own that surface,
// and it carries the SAME capless escalating-DC law this handler now matches.
// reactionDebuffHandler.uses owns keyed-budget router math; this handler has
// NO uses budget (the disk declares no uses/usesMax — the fabricated
// maxUses=1 gate was removed with the dead-dcScaling fix). No heal helper is
// mocked because none exists.
//
// B3-11 ROW CONVERSION (owner ruling 2026-12-20 BATCH 3, reaction-lane twin):
// the success row IS a save-gated death-prevention HP change (0→heal, manual
// use at 0 HP) — it rides the hp_change resurrection family in the exact
// sibling shape, with the save-gate bytes (saveRoll/saveBonus/saveTotal/
// saveDc/saveResult) riding along and maxHp read from the runtime 'hitPoints'
// bucket behind a pre-write refusal. The trigger + failure rows stay
// ability_use. The handler's pre-existing quirks: the death-bucket clear
// LANDED separately (#15 fix-#2, owner ruling 2026-12-20 WAVE 80 — the
// success leg now clears the full death bucket in the sibling's exact shape);
// the #1403 clamp stays OUT (gap 1 is book-faithful — 2024 "2× barbarian
// level" is uncapped BY THE BOOK) per the same ruling.
//
// HEAL-EXPRESSION LAW (fixpass#422 flipped the old silent-0 quirk pin): the
// generic '<n> * <field>' regex accepts ANY word, so an unresolvable field
// console.error-louds and takes the SAME player-level fallback a genuinely
// unparseable expression takes — never a silent multiplier×0 (a 0-HP "heal"
// wrote currentHitPoints 0 and logged "sets Hit Points to 0" while spending
// the use). fixpass#424 then mirrored the #1399 sibling idiom (the parallel
// intercept's evaluator: a STRING-numeric expression ('1') heals the exact
// literal, not the player-level fallback). `dcScaling` was DEAD while the
// fabricated maxUses=1 gate stood
// (currentUses was always 0 at DC-calc time because uses>=1 refused upstream);
// the gate is removed and the ladder is pinned live with exact DC values
// (uses × scaling added to baseDc, flat when scaling absent).
//
// HARNESS: bare vi.fn factories with ALL implementations re-installed in
// beforeEach after vi.resetAllMocks (no clearAllMocks residue: the old file let
// mockRejectedValue leak across tests). The mocked createSaveListener returns a
// CONSTANT promptId, and the handler registers self-removing window save-result/
// death-save-result listeners — tests that pass the guards but never fire a save
// would otherwise leak live listeners into later tests (double-fire on the
// constant promptId). window.addEventListener is therefore spied and every
// listener registered during a test is removed in afterEach. Fixture
// healExpression mirrors live 2024 data ('2 * barbarian_level').

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// ── Mocks BEFORE imports ───────────────────────────────────────

vi.mock('../../common/savePrompt.js', () => ({
  createSaveListener: vi.fn(),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}));

vi.mock('../../../combat/conditions/savePromptService.js', () => ({
  sendDeathSavePrompt: vi.fn(),
}));

vi.mock('../../../ui/utils.js', () => ({
  default: { guid: vi.fn() },
}));

// ── Imports ────────────────────────────────────────────────────

import { handle } from './reactionSaveHealHandler.js';
import * as savePrompt from '../../common/savePrompt.js';
import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as logService from '../../../ui/logService.js';
import * as damageUtils from '../../../rules/combat/damageUtils.js';
import { sendDeathSavePrompt } from '../../../combat/conditions/savePromptService.js';
import utils from '../../../ui/utils.js';

const campaignName = 'test-campaign';
const P = 'TestBarbarian';

// ── Fixture builders ───────────────────────────────────────────

function makePlayerStats(overrides = {}) {
  return { name: P, level: 5, ...overrides };
}

function makeAction(automation = {}, name = 'Relentless Rage') {
  return {
    name,
    automation: { saveType: 'CON', saveDc: 12, healExpression: '2 * barbarian_level', ...automation },
  };
}

// Expected shapes derived from the action (single derivation point).
const featureOf = (action) => action.name || 'Relentless Rage';
const saveTypeOf = (action) => action.automation.saveType || 'CON';
// DC mirrors the handler's ladder: baseDc + uses × dcScaling (uses defaults 0).
const dcOf = (action, uses = 0) => (action.automation.saveDc || 10) + uses * (action.automation.dcScaling || 0);

const commitPopup = (action, uses = 0) => ({
  type: 'popup',
  payload: {
    type: 'automation_info',
    name: featureOf(action),
    targetName: P,
    description: `${P} must make a ${saveTypeOf(action)} saving throw (DC ${dcOf(action, uses)}).`,
    automation: action.automation,
  },
});

const refusalPopup = (action, description) => ({
  type: 'popup',
  payload: {
    type: 'automation_info',
    name: featureOf(action),
    description,
    automation: action.automation,
  },
});

const triggerLog = (action, uses = 0) => ({
  type: 'ability_use',
  characterName: P,
  abilityName: featureOf(action),
  description: `${featureOf(action)} triggered — ${P} must make ${saveTypeOf(action)} save (DC ${dcOf(action, uses)})`,
  source: featureOf(action),
  promptId: 'prompt-123',
});

// ── Shared event trigger helpers ───────────────────────────────

function triggerSaveResult(success, extra = {}) {
  window.dispatchEvent(new CustomEvent('save-result', {
    detail: {
      promptId: 'prompt-123',
      success,
      roll: success ? 15 : 8,
      saveBonus: 7,
      total: success ? 22 : 15,
      ...extra,
    },
  }));
}

function triggerDeathSaveResult(extra = {}) {
  window.dispatchEvent(new CustomEvent('death-save-result', {
    detail: {
      promptId: 'death-prompt-123',
      success: true,
      isNat20: false,
      roll: 15,
      ...extra,
    },
  }));
}

// Drive a failed feature save to the post-commit seam (uses spent, death
// listener registered by the caller flow if HP gate passes).
async function driveFailedSave(action = makeAction()) {
  await handle(action, makePlayerStats(), campaignName, null);
  triggerSaveResult(false);
  await vi.waitFor(() => expect(runtimeState.setRuntimeValue.mock.calls).toHaveLength(1));
}

// ── Tests ──────────────────────────────────────────────────────

describe('reactionSaveHealHandler', () => {
  // jsdom brands add/removeEventListener on Window itself (EventTarget.prototype
  // .call(window, …) throws), so capture the pre-spy window-bound originals.
  const nativeAdd = window.addEventListener.bind(window);
  const nativeRemove = window.removeEventListener.bind(window);
  let strays;

  function mockRuntime(overrides = {}) {
    runtimeState.getRuntimeValue.mockImplementation((_name, key) => {
      if (key in overrides) return overrides[key];
      if (key === 'activeBuffs') return [{ name: 'Rage', effect: 'stance' }];
      if (key === 'currentHitPoints') return 0;
      // B3-11 maxHp seed for the hp_change row's authority read — lane-
      // distinguishable from every heal/DC/roll byte in this file (the
      // B3-11 saveResults lane's 88, mirrored).
      if (key === 'hitPoints') return 88;
      if (key === 'relentlessRageUses') return 0;
      if (key === 'deathSaves') return [false, false, false];
      if (key === 'deathFailures') return [false, false, false];
      return 0;
    });
  }

  // currentHitPoints reads consume `seq` one-by-one (last value repeats);
  // models HP changing between the entry gate and the post-fail re-read.
  function mockRuntimeHpSequence(seq) {
    let i = 0;
    runtimeState.getRuntimeValue.mockImplementation((_name, key) => {
      if (key === 'currentHitPoints') return seq[Math.min(i++, seq.length - 1)];
      if (key === 'activeBuffs') return [{ name: 'Rage', effect: 'stance' }];
      if (key === 'relentlessRageUses') return 0;
      if (key === 'deathSaves') return [false, false, false];
      if (key === 'deathFailures') return [false, false, false];
      return 0;
    });
  }

  beforeEach(() => {
    vi.resetAllMocks();
    // Re-install ALL defaults after reset (no residue either way).
    runtimeState.setRuntimeValue.mockResolvedValue(undefined);
    logService.addEntry.mockResolvedValue({});
    utils.guid.mockReturnValue('death-prompt-123');
    savePrompt.createSaveListener.mockReturnValue({ promptId: 'prompt-123' });
    mockRuntime();
    damageUtils.getCombatContext.mockResolvedValue({
      creatures: [{ name: P, type: 'player', currentHp: 0 }],
    });
    // Stray-listener sweep (constant mocked promptIds make leaked listeners fire).
    strays = [];
    vi.spyOn(window, 'addEventListener').mockImplementation((type, fn, opts) => {
      if (type === 'save-result' || type === 'death-save-result' || type === 'combat-summary-updated') {
        strays.push([type, fn]);
      }
      nativeAdd(type, fn, opts);
    });
  });

  afterEach(() => {
    for (const [type, fn] of strays) nativeRemove(type, fn);
    strays = [];
    vi.restoreAllMocks();
  });

  // ── Refusal gates (each gate's exact popup + zero side effects) ──

  it.each([
    {
      title: 'Rage stance missing (stance-tagged buff with wrong name does not count)',
      runtime: { activeBuffs: [{ name: 'Whirling Fury', effect: 'stance' }] },
      desc: 'Rage is not active. Relentless Rage requires an active Rage.',
    },
    {
      title: 'activeBuffs non-array is treated as no stance',
      runtime: { activeBuffs: undefined },
      desc: 'Rage is not active. Relentless Rage requires an active Rage.',
    },
    {
      title: 'no combat context',
      combatNull: true,
      desc: 'No combat active.',
    },
    {
      title: 'player above 0 HP (player branch reads runtime HP, not creature currentHp 0)',
      runtime: { currentHitPoints: 5 },
      desc: `${P} is not at 0 Hit Points.`,
    },
  ])('refuses with $title: full-shape popup, zero spend, no listener or log', async ({ runtime, combatNull, desc }) => {
    if (runtime) mockRuntime(runtime);
    if (combatNull) damageUtils.getCombatContext.mockResolvedValue(null);
    const action = makeAction();
    const result = await handle(action, makePlayerStats(), campaignName, null);

    expect(result).toEqual(refusalPopup(action, desc));
    expect(savePrompt.createSaveListener).not.toHaveBeenCalled();
    expect(logService.addEntry).not.toHaveBeenCalled();
    expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
  });

  // ── NaN-GATE corrupt stored bucket (fixpass#842 FENCE B lane 6 — the
  // ESCALATING-DC lane) ───────────────────────────────────────────────
  // This handler has NO zero gate — a corrupt bucket ('abc' → NaN) used to
  // flow straight into the DC scaling (saveDc = baseDc + NaN × scaling = a
  // FABRICATED NaN save DC reaching the prompt) and into the commit-time
  // `currentUses + 1` write (NaN+1 = NaN wiping the escalation ladder). The
  // guard sits BEFORE the DC scaling: BARE single-operand form (the default
  // leg is the literal 0 — provably finite, so non-finite can ONLY be a
  // corrupt bucket; the useLoggedDiceRollSaves gloriousDefenseUses twin is
  // the same shape). Defect-naming popup, ZERO writes, NO save prompt (no
  // NaN DC ever reaches it), no log row (developer guard — a corrupt store
  // is NOT an exhaustion face). Finiteness, not typeof.

  it.each([
    ['a non-numeric string', 'abc'],
    ['an object', {}],
    ['a literal NaN', NaN],
    ['an infinite number', Infinity],
  ])('refuses a corrupt uses bucket (%s) before any DC scaling — no NaN DC, no prompt, no writes, no log row', async (_label, stored) => {
    mockRuntime({ relentlessRageUses: stored });
    const action = makeAction({ dcScaling: 5 });
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const result = await handle(action, makePlayerStats(), campaignName, null);

      expect(result).toEqual(refusalPopup(action, 'Relentless Rage could not be used — its stored relentlessRageUses counter is invalid. Nothing was spent.'));
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        '[reactionSaveHeal] Refusing Relentless Rage — stored relentlessRageUses bucket is not a finite number:',
        P,
        stored,
      );
      // BEFORE the DC scaling: no NaN DC reaches the prompt…
      expect(savePrompt.createSaveListener).not.toHaveBeenCalled();
      // …and the commit-time NaN+1 ladder-wipe write never happens.
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(logService.addEntry).not.toHaveBeenCalled();
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });

  it('an unset uses key keeps the rules-true 0 baseline — flat DC through prompt and popup (?? default leg)', async () => {
    // Genuinely ABSENT key (undefined — not the harness's finite 0 default):
    // the `?? 0` leg feeds the bare guard a finite 0, so the face proceeds.
    runtimeState.getRuntimeValue.mockImplementation((_name, key) => {
      if (key === 'activeBuffs') return [{ name: 'Rage', effect: 'stance' }];
      if (key === 'currentHitPoints') return 0;
      if (key === 'relentlessRageUses') return undefined;
      if (key === 'deathSaves') return [false, false, false];
      if (key === 'deathFailures') return [false, false, false];
      return 0;
    });
    const action = makeAction({ dcScaling: 5 });

    const result = await handle(action, makePlayerStats(), campaignName, null);

    expect(savePrompt.createSaveListener).toHaveBeenCalledWith(campaignName, { targetName: P, saveType: 'CON', saveDc: 12 });
    expect(result).toEqual(commitPopup(action, 0));
  });

  // ── DC-escalation ladder (disk dcScaling: 5 — "the DC increases by 5") ──

  it.each([
    { uses: 0, dcScaling: 5, dc: 12 },
    { uses: 1, dcScaling: 5, dc: 17 },
    { uses: 2, dcScaling: 5, dc: 22 },
    { uses: 3, dcScaling: 5, dc: 27 },
    { uses: 3, dcScaling: null, dc: 12 }, // null/absent scaling stays flat (sibling-lane law)
  ])('uses=$uses × dcScaling=$dcScaling → save DC $dc through prompt, trigger log, popup and outcome log', async ({ uses, dcScaling, dc }) => {
    mockRuntime({ relentlessRageUses: uses });
    const action = makeAction({ dcScaling });
    const result = await handle(action, makePlayerStats(), campaignName, null);

    expect(savePrompt.createSaveListener).toHaveBeenCalledWith(campaignName, { targetName: P, saveType: 'CON', saveDc: dc });
    expect(logService.addEntry.mock.calls).toEqual([[campaignName, triggerLog(action, uses)]]);
    expect(result).toEqual(commitPopup(action, uses));

    triggerSaveResult(true);
    // #15 fix-#2 (owner ruling 2026-12-20 WAVE 80): the success leg now commits
    // the FULL six-write budget — HP write + coherent-stabilization death-bucket
    // clear (deathSaves/deathFailures/isDead/Unconscious strip, the sibling's
    // exact shape) + the uses bump.
    await vi.waitFor(() => expect(runtimeState.setRuntimeValue.mock.calls).toHaveLength(6));
    expect(runtimeState.setRuntimeValue.mock.calls).toEqual([
      [P, 'currentHitPoints', 10, campaignName],
      [P, 'deathSaves', [false, false, false], campaignName],
      [P, 'deathFailures', [false, false, false], campaignName],
      [P, 'isDead', 0, campaignName],
      [P, 'activeConditions', [], campaignName],
      [P, 'relentlessRageUses', uses + 1, campaignName],
    ]);
    // The outcome log carries the escalated DC too.
    expect(logService.addEntry.mock.calls[1][1].saveDc).toBe(dc);
  });

  it('the ladder survives the spend seam: trigger (DC 12) → spend → re-trigger (DC 17) → spend lands uses 2', async () => {
    let usesSeed = 0;
    runtimeState.getRuntimeValue.mockImplementation((_name, key) => {
      if (key === 'relentlessRageUses') return usesSeed;
      if (key === 'activeBuffs') return [{ name: 'Rage', effect: 'stance' }];
      if (key === 'currentHitPoints') return 0;
      if (key === 'deathSaves') return [false, false, false];
      if (key === 'deathFailures') return [false, false, false];
      return 0;
    });
    const action = makeAction({ dcScaling: 5 });

    // First trigger of the rest: flat base DC 12.
    await handle(action, makePlayerStats(), campaignName, null);
    expect(savePrompt.createSaveListener).toHaveBeenNthCalledWith(1, campaignName, { targetName: P, saveType: 'CON', saveDc: 12 });
    triggerSaveResult(true);
    await vi.waitFor(() => expect(runtimeState.setRuntimeValue.mock.calls).toHaveLength(6));
    usesSeed = 1; // the spend committed relentlessRageUses 0 → 1

    // Second trigger inside the same rest: +5 per the disk text ("Each time you
    // use this feature after the first, the DC increases by 5.").
    const second = await handle(action, makePlayerStats(), campaignName, null);
    expect(savePrompt.createSaveListener).toHaveBeenNthCalledWith(2, campaignName, { targetName: P, saveType: 'CON', saveDc: 17 });
    expect(second).toEqual(commitPopup(action, 1));
    expect(logService.addEntry.mock.calls[2]).toEqual([campaignName, triggerLog(action, 1)]);

    triggerSaveResult(true);
    // Two success commits × the six-write budget each (#15 fix-#2 census).
    await vi.waitFor(() => expect(runtimeState.setRuntimeValue.mock.calls).toHaveLength(12));
    expect(runtimeState.setRuntimeValue.mock.calls).toEqual([
      [P, 'currentHitPoints', 10, campaignName],
      [P, 'deathSaves', [false, false, false], campaignName],
      [P, 'deathFailures', [false, false, false], campaignName],
      [P, 'isDead', 0, campaignName],
      [P, 'activeConditions', [], campaignName],
      [P, 'relentlessRageUses', 1, campaignName],
      [P, 'currentHitPoints', 10, campaignName],
      [P, 'deathSaves', [false, false, false], campaignName],
      [P, 'deathFailures', [false, false, false], campaignName],
      [P, 'isDead', 0, campaignName],
      [P, 'activeConditions', [], campaignName],
      [P, 'relentlessRageUses', 2, campaignName],
    ]);
  });

  // ── Trigger commit: prompt args + trigger log + popup + uses-key ──

  it('custom feature name/saveType/DC flow through prompt, log and popup, and the spend lands on the derived uses key', async () => {
    const action = makeAction({ saveType: 'WIS', saveDc: 15 }, 'Unbreakable Spirit');
    const result = await handle(action, makePlayerStats(), campaignName, null);

    expect(savePrompt.createSaveListener).toHaveBeenCalledTimes(1);
    expect(savePrompt.createSaveListener).toHaveBeenCalledWith(campaignName, { targetName: P, saveType: 'WIS', saveDc: 15 });
    expect(logService.addEntry.mock.calls).toEqual([[campaignName, triggerLog(action)]]);
    expect(result).toEqual(commitPopup(action));
    expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();

    // Behavioral pin of the uses-key derivation: the spend commits to
    // 'unbreakableSpiritUses' (the real getRuntimeUsesKey output for the custom
    // feature name), not the default 'relentlessRageUses'.
    triggerSaveResult(true);
    await vi.waitFor(() => expect(runtimeState.setRuntimeValue.mock.calls).toHaveLength(6));
    expect(runtimeState.setRuntimeValue.mock.calls).toEqual([
      [P, 'currentHitPoints', 10, campaignName],
      [P, 'deathSaves', [false, false, false], campaignName],
      [P, 'deathFailures', [false, false, false], campaignName],
      [P, 'isDead', 0, campaignName],
      [P, 'activeConditions', [], campaignName],
      [P, 'unbreakableSpiritUses', 1, campaignName],
    ]);
  });

  it('empty automation defaults to CON save, DC 10 and the Relentless Rage name fallback', async () => {
    const action = { automation: {} };
    const result = await handle(action, makePlayerStats(), campaignName, null);

    expect(savePrompt.createSaveListener).toHaveBeenCalledWith(campaignName, { targetName: P, saveType: 'CON', saveDc: 10 });
    expect(logService.addEntry.mock.calls).toEqual([[campaignName, triggerLog(action)]]);
    expect(result).toEqual(commitPopup(action));
    expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
  });

  it('a stance buff matching only by name "Rage" (no effect tag) passes the gate', async () => {
    mockRuntime({ activeBuffs: [{ name: 'Rage' }] });
    const action = makeAction();
    const result = await handle(action, makePlayerStats(), campaignName, null);
    expect(result).toEqual(commitPopup(action));
  });

  // ── HP-resolution branch legs (getPlayersLastKnownHp) ──

  it.each([
    {
      title: 'prefix-matched player creature (name + space) resolves via runtime HP 0',
      context: { creatures: [{ name: `${P} (Player)`, type: 'player', currentHp: 0 }] },
      proceeds: true,
    },
    {
      title: 'no name-matching creature is treated as 0 HP',
      context: { creatures: [{ name: 'Goblin', type: 'npc', currentHp: 5 }] },
      proceeds: true,
    },
    {
      title: 'missing creatures array is treated as 0 HP',
      context: {},
      proceeds: true,
    },
    {
      title: 'non-player exact-name match reads creature currentHp 5 (runtime stays 0)',
      context: { creatures: [{ name: P, type: 'npc', currentHp: 5 }] },
      proceeds: false,
    },
  ])('HP resolution: $title', async ({ context, proceeds }) => {
    damageUtils.getCombatContext.mockResolvedValue(context);
    const action = makeAction();
    const result = await handle(action, makePlayerStats(), campaignName, null);

    if (proceeds) {
      expect(result).toEqual(commitPopup(action));
    } else {
      // The runtime mock sits at 0 HP, so refusing at all proves the branch
      // read the creature's currentHp 5 instead of the runtime 0.
      expect(result).toEqual(refusalPopup(action, `${P} is not at 0 Hit Points.`));
      expect(savePrompt.createSaveListener).not.toHaveBeenCalled();
    }
  });

  // ── Save outcome commit censuses ──

  it('successful save commits exactly: HP write + coherent death-bucket clear (#15), full success log, one dispatch, one uses spend — then self-unsubscribes', async () => {
    // #15 fix-#2 strongest form: case-bait conditions — the filter's toLowerCase
    // removes ONLY 'Unconscious' (the sibling saveResults lane's seed shape).
    mockRuntime({ activeConditions: ['Unconscious', 'blinded'] });
    const action = makeAction();
    const dispatched = vi.fn();
    window.addEventListener('combat-summary-updated', dispatched);

    await handle(action, makePlayerStats(), campaignName, null);

    // Mismatched promptId is inert but does NOT destroy the listener.
    window.dispatchEvent(new CustomEvent('save-result', { detail: { promptId: 'other', success: true } }));
    expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();

    triggerSaveResult(true);
    // Exact six-write budget, exact order (#15 fix-#2 — the sibling's coherent
    // stabilization): HP write FIRST, then the clears (deathSaves/deathFailures/
    // isDead/Unconscious strip), then the uses bump (the post-branch writer).
    await vi.waitFor(() => expect(runtimeState.setRuntimeValue.mock.calls).toHaveLength(6));

    expect(runtimeState.setRuntimeValue.mock.calls).toEqual([
      [P, 'currentHitPoints', 10, campaignName],
      [P, 'deathSaves', [false, false, false], campaignName],
      [P, 'deathFailures', [false, false, false], campaignName],
      [P, 'isDead', 0, campaignName],
      [P, 'activeConditions', ['blinded'], campaignName],
      [P, 'relentlessRageUses', 1, campaignName],
    ]);
    expect(logService.addEntry.mock.calls).toEqual([
      [campaignName, triggerLog(action)],
      // B3-11 conversion (reaction-lane twin): the success row IS a save-gated
      // death-prevention HP change (0→heal) — the hp_change resurrection
      // family, exact sibling shape (targetName/delta/currentHp/maxHp/
      // isHealing/isUnconscious/sourceName/resurrection). The save-gate bytes
      // ride along — this is the manual-use lane whose crossing is save-gated,
      // not automatic (the trigger + failure rows stay ability_use).
      // hpGained/description/characterName/abilityName/source are retired
      // with the family (delta carries the HP truth; HpChangeEntry renders
      // targetName/sourceName, never the ability_use chrome). maxHp 88 is the
      // harness's runtime 'hitPoints' bucket (the row's authority read).
      [campaignName, {
        type: 'hp_change',
        targetName: P,
        delta: 10,
        currentHp: 10,
        maxHp: 88,
        isHealing: true,
        isUnconscious: false,
        sourceName: 'Relentless Rage',
        resurrection: true,
        saveRoll: 15,
        saveBonus: 7,
        saveTotal: 22,
        saveDc: 12,
        saveResult: 'success',
      }],
    ]);
    expect(dispatched).toHaveBeenCalledTimes(1);

    // Re-fire detector: save-result listener removes itself after a matched
    // result — a duplicate event must not double-spend or re-log.
    triggerSaveResult(true);
    expect(runtimeState.setRuntimeValue.mock.calls).toHaveLength(6);
    expect(logService.addEntry.mock.calls).toHaveLength(2);
    expect(dispatched).toHaveBeenCalledTimes(1);
  });

  // ── B3-11 maxHp refusal (the hp_change row's authority read) ──

  it('refuses the resurrection commit when the hitPoints bucket is absent — loud, zero writes, no success row, no uses bump', async () => {
    // The corrupt-store face: hitPoints ABSENT (undefined). The guard sits
    // BEFORE the HP write (B3-11 template order), so the commit refuses
    // whole — this file's guard idiom (named console.error, zero writes);
    // the no-fallback law forbids fabricating a maxHp for the row.
    runtimeState.getRuntimeValue.mockImplementation((_name, key) => {
      if (key === 'activeBuffs') return [{ name: 'Rage', effect: 'stance' }];
      if (key === 'currentHitPoints') return 0;
      if (key === 'relentlessRageUses') return 0;
      return undefined; // hitPoints ABSENT
    });
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const action = makeAction();
      await handle(action, makePlayerStats(), campaignName, null);
      triggerSaveResult(true);
      // Bounded flush — no timers exist, so the microtask drain is complete.
      for (let i = 0; i < 20; i++) await Promise.resolve();

      expect(errSpy).toHaveBeenCalledWith(
        '[reactionSaveHeal] Refusing resurrection commit — hitPoints not found for TestBarbarian in test-campaign'
      );
      // No HP write, no uses bump — the commit refused before its first await.
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
      // Trigger row only — no success row, no combat-summary dispatch.
      expect(logService.addEntry.mock.calls).toEqual([[campaignName, triggerLog(action)]]);
    } finally {
      errSpy.mockRestore();
    }
  });

  it('failed save commits exactly: full failure log, death prompt spawn, uses spend on failure too — zero HP write, zero dispatch', async () => {
    const action = makeAction();
    const dispatched = vi.fn();
    window.addEventListener('combat-summary-updated', dispatched);

    await handle(action, makePlayerStats(), campaignName, null);
    triggerSaveResult(false);
    await vi.waitFor(() => expect(runtimeState.setRuntimeValue.mock.calls).toHaveLength(1));

    expect(runtimeState.setRuntimeValue.mock.calls).toEqual([
      [P, 'relentlessRageUses', 1, campaignName],
    ]);
    expect(logService.addEntry.mock.calls).toEqual([
      [campaignName, triggerLog(action)],
      [campaignName, {
        type: 'ability_use',
        characterName: P,
        abilityName: 'Relentless Rage',
        description: `${P} failed CON save. Relentless Rage did not activate.`,
        saveRoll: 8,
        saveBonus: 7,
        saveTotal: 15,
        saveDc: 12,
        saveResult: 'failure',
        source: 'Relentless Rage',
      }],
    ]);
    expect(sendDeathSavePrompt).toHaveBeenCalledTimes(1);
    expect(sendDeathSavePrompt).toHaveBeenCalledWith(campaignName, {
      promptId: 'death-prompt-123',
      targetName: P,
    });
    expect(dispatched).not.toHaveBeenCalled();

    // Re-fire detector: no second uses spend, no second death prompt.
    triggerSaveResult(false);
    expect(runtimeState.setRuntimeValue.mock.calls).toHaveLength(1);
    expect(sendDeathSavePrompt).toHaveBeenCalledTimes(1);
  });

  // ── Post-fail HP gate on death-prompt spawn ──

  it.each([
    {
      title: 'HP re-read > 0 after the failed save suppresses the prompt',
      hpSeq: [0, 7],
    },
    {
      title: 'HP null (never written) fails the != null guard',
      hpSeq: [null],
    },
  ])('no death-save prompt when $title', async ({ hpSeq }) => {
    mockRuntimeHpSequence(hpSeq);
    const action = makeAction();

    await handle(action, makePlayerStats(), campaignName, null);
    triggerSaveResult(false);
    await vi.waitFor(() => expect(runtimeState.setRuntimeValue.mock.calls).toHaveLength(1));

    expect(sendDeathSavePrompt).not.toHaveBeenCalled();
    expect(runtimeState.setRuntimeValue.mock.calls).toEqual([
      [P, 'relentlessRageUses', 1, campaignName],
    ]);
    // No death listener was registered: a well-formed nat20 result is inert.
    triggerDeathSaveResult({ isNat20: true, roll: 20, success: true });
    expect(runtimeState.setRuntimeValue.mock.calls).toHaveLength(1);
    expect(logService.addEntry.mock.calls).toHaveLength(2);
  });

  // ── Death-save slot machine ──

  it.each([
    {
      // Subsumes the all-empty success case: a partially-filled track is the
      // shape that catches a hardcoded newSaves[0] write.
      title: 'success fills the next empty slot',
      runtime: { deathSaves: [true, true, false] },
      death: { isNat20: false, roll: 12, success: true },
      writes: [
        [P, 'deathSaves', [true, true, true], campaignName],
        [P, 'deathFailures', [false, false, false], campaignName],
      ],
      log: { roll: 12, isNatural20: false, success: true },
    },
    {
      title: 'regular failure marks one slot',
      death: { isNat20: false, isNat1: false, roll: 5, success: false },
      writes: [
        [P, 'deathSaves', [false, false, false], campaignName],
        [P, 'deathFailures', [true, false, false], campaignName],
      ],
      log: { roll: 5, isNatural20: false, isNatural1: false, success: false },
    },
    {
      title: 'nat1 marks two slots',
      death: { isNat20: false, isNat1: true, roll: 1, success: false },
      writes: [
        [P, 'deathSaves', [false, false, false], campaignName],
        [P, 'deathFailures', [true, true, false], campaignName],
      ],
      log: { roll: 1, isNatural20: false, isNatural1: true, success: false },
    },
    {
      title: 'nat20 clears both tracks and restores HP 1 (HP write first)',
      runtime: { deathSaves: [true, true, true], deathFailures: [true, true, false] },
      death: { isNat20: true, roll: 20, success: true },
      writes: [
        [P, 'currentHitPoints', 1, campaignName],
        [P, 'deathSaves', [false, false, false], campaignName],
        [P, 'deathFailures', [false, false, false], campaignName],
      ],
      log: { roll: 20, isNatural20: true, success: true },
    },
  ])('death-save slot machine: $title', async ({ runtime, death, writes, log }) => {
    if (runtime) mockRuntime(runtime);
    await driveFailedSave();

    // Mismatched death promptId is inert but does NOT destroy the listener.
    window.dispatchEvent(new CustomEvent('death-save-result', { detail: { promptId: 'other', ...death } }));
    expect(runtimeState.setRuntimeValue.mock.calls).toHaveLength(1);

    triggerDeathSaveResult(death);
    await vi.waitFor(() => expect(runtimeState.setRuntimeValue.mock.calls).toHaveLength(1 + writes.length));

    expect(runtimeState.setRuntimeValue.mock.calls).toEqual([
      [P, 'relentlessRageUses', 1, campaignName],
      ...writes,
    ]);
    expect(logService.addEntry.mock.calls).toHaveLength(3);
    expect(logService.addEntry.mock.calls[2]).toEqual([
      campaignName,
      { type: 'death_save', characterName: P, ...log },
    ]);

    // Re-fire detector: matched handler removes itself at entry.
    triggerDeathSaveResult(death);
    expect(runtimeState.setRuntimeValue.mock.calls).toHaveLength(1 + writes.length);
  });

  // ── Heal-expression evaluator (handler-local; direct HP write) ──

  it.each([
    { title: 'numeric expression passes through (live 5e data)', expr: 1, ps: {}, hp: 1 },
    { title: 'string-numeric expression heals the exact literal, not the level (fixpass#424 — the #1399 sibling idiom)', expr: '1', ps: { level: 5 }, hp: 1 },
    { title: '"2 * barbarian_level" uses player level (barbarianLevel field ignored)', expr: '2 * barbarian_level', ps: {}, hp: 10 },
    { title: '"2 * barbarian_level" prefers the Barbarian class_levels over player level', expr: '2 * barbarian_level', ps: { level: 5, class: { class_levels: [{ name: 'Barbarian', level: 8 }] } }, hp: 16 },
    { title: '"2 * barbarian_level" with no Barbarian class falls to player level', expr: '2 * barbarian_level', ps: { class: { class_levels: [{ name: 'Fighter', level: 10 }] } }, hp: 10 },
    { title: '"2 * level"', expr: '2 * level', ps: { level: 7 }, hp: 14 },
    { title: 'multiplier on an unknown field takes the level fallback like an unparseable expression (fixpass#422 — never a silent 0)', expr: '3 * monk_level', ps: { level: 5 }, hp: 5 },
    { title: 'unparseable expression falls back to player level', expr: '1d8 + WIS modifier', ps: { level: 3 }, hp: 3 },
    { title: 'missing expression uses barbarianLevel field', expr: undefined, ps: { barbarianLevel: 7 }, hp: 7 },
    { title: 'missing expression without barbarianLevel falls to level', expr: undefined, ps: { level: 4 }, hp: 4 },
    { title: 'missing everything bottoms out at 1 (2 * 1)', expr: '2 * barbarian_level', ps: { level: undefined, class: undefined }, hp: 2 },
  ])('heal expression: $title', async ({ expr, ps, hp }) => {
    const action = makeAction({ healExpression: expr });
    await handle(action, makePlayerStats(ps), campaignName, null);
    triggerSaveResult(true);
    await vi.waitFor(() => expect(runtimeState.setRuntimeValue.mock.calls).toHaveLength(6));

    expect(runtimeState.setRuntimeValue.mock.calls).toEqual([
      [P, 'currentHitPoints', hp, campaignName],
      [P, 'deathSaves', [false, false, false], campaignName],
      [P, 'deathFailures', [false, false, false], campaignName],
      [P, 'isDead', 0, campaignName],
      [P, 'activeConditions', [], campaignName],
      [P, 'relentlessRageUses', 1, campaignName],
    ]);
  });

  // fixpass#422 strongest form: the unknown-field leg is LOUD (console.error
  // naming the field) and the commit carries the honest fallback amount in BOTH
  // the HP write and the success row — a silent 0 would write currentHitPoints
  // 0 at 0 HP while still spending the use. (B3-11: the row's HP truth now
  // rides delta/currentHp — the retired hpGained/description pins flip with
  // the family.)
  it('an unknown heal-expression field console.error-louds and commits the level fallback end-to-end', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const action = makeAction({ healExpression: '3 * monk_level' });
    await handle(action, makePlayerStats({ level: 5 }), campaignName, null);
    triggerSaveResult(true);
    await vi.waitFor(() => expect(runtimeState.setRuntimeValue.mock.calls).toHaveLength(6));

    expect(errSpy).toHaveBeenCalledTimes(1);
    expect(errSpy.mock.calls[0][0]).toContain('monk_level');
    expect(runtimeState.setRuntimeValue.mock.calls).toEqual([
      [P, 'currentHitPoints', 5, campaignName],
      [P, 'deathSaves', [false, false, false], campaignName],
      [P, 'deathFailures', [false, false, false], campaignName],
      [P, 'isDead', 0, campaignName],
      [P, 'activeConditions', [], campaignName],
      [P, 'relentlessRageUses', 1, campaignName],
    ]);
    const successLog = logService.addEntry.mock.calls[1][1];
    expect(successLog.type).toBe('hp_change');
    expect(successLog.delta).toBe(5);
    expect(successLog.currentHp).toBe(5);
    expect(successLog.isHealing).toBe(true);
  });

  // ── addEntry-rejection resilience (.catch + console.error on every log site) ──

  it.each([
    {
      title: 'success path',
      flow: async () => {
        triggerSaveResult(true);
        await vi.waitFor(() => expect(runtimeState.setRuntimeValue.mock.calls).toHaveLength(6));
        expect(runtimeState.setRuntimeValue.mock.calls).toEqual([
          [P, 'currentHitPoints', 10, campaignName],
          [P, 'deathSaves', [false, false, false], campaignName],
          [P, 'deathFailures', [false, false, false], campaignName],
          [P, 'isDead', 0, campaignName],
          [P, 'activeConditions', [], campaignName],
          [P, 'relentlessRageUses', 1, campaignName],
        ]);
      },
      errors: 2, // trigger log + success log
    },
    {
      title: 'failure path still spawns the death prompt and the nat20 revival commits',
      flow: async () => {
        triggerSaveResult(false);
        await vi.waitFor(() => expect(sendDeathSavePrompt).toHaveBeenCalledTimes(1));
        expect(runtimeState.setRuntimeValue.mock.calls).toEqual([
          [P, 'relentlessRageUses', 1, campaignName],
        ]);
        triggerDeathSaveResult({ isNat20: true, roll: 20, success: true });
        await vi.waitFor(() => expect(runtimeState.setRuntimeValue.mock.calls).toHaveLength(4));
        expect(runtimeState.setRuntimeValue.mock.calls).toEqual([
          [P, 'relentlessRageUses', 1, campaignName],
          [P, 'currentHitPoints', 1, campaignName],
          [P, 'deathSaves', [false, false, false], campaignName],
          [P, 'deathFailures', [false, false, false], campaignName],
        ]);
      },
      errors: 3, // trigger + failure + death_save logs
    },
  ])('rejected addEntry on the $title does not block commits and is console.error-logged', async ({ flow, errors }) => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    logService.addEntry.mockRejectedValue(new Error('logging down'));

    await handle(makeAction(), makePlayerStats(), campaignName, null);
    await flow();

    expect(errSpy).toHaveBeenCalledTimes(errors);
  });
});
