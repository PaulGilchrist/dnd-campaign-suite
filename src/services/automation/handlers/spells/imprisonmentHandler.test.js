// @maintained-by-ai 2026-12-11
/**
 * imprisonment PAIR lane 2/2 — handle() orchestration (automation.imprisonment,
 * sole production entry via automation/index.js). Partners:
 * imprisonmentHandler.helpers.test.js owns isImprisonmentBlocked + the 2-arg
 * getImprisonmentEffects store read; imprisonmentHandler.restore-balance.test.js
 * owns the Restore Balance consume seam (owner ruling 6.1 2026-12-21, #911
 * observation); no overlap here.
 *
 * Re-audit 2026-12-11 (source changed since the 2026-10-16 pass):
 *  - Mocks are now EXACTLY the modules imprisonmentHandler.js imports. Removed
 *    dead mocks whose assertions had become vacuous:
 *      · savePromptService.sendSaveResult + window 'save-result' listeners —
 *        the handler has no dispatch lane at all; the prompt-free proof for
 *        NPC auto-resolves is createAutoResolvedSave-called /
 *        createSaveListener-not-called.
 *      · expirations.addExpiration — class-5 (owner ruling D2=B 2026-11-29):
 *        the handler imports NO expirations module, so a
 *        not.toHaveBeenCalled() pin through a dead mock protects nothing.
 *        The behavioral surface (te row duration 'Until dispelled', zero
 *        conditions, single state write) is pinned in the failure-corridor
 *        tests; the ONLY ender is the GM badge-✕ release.
 *  - writeTargetEffectsBucket runs UNMOCKED (thin pass-through onto the
 *    mocked setRuntimeValue — mocking it would test the mock).
 *  - Class-5 duration law: 'Until dispelled' is indeterminate — cleared ONLY
 *    by manual GM action, never a sweep seam; counts advance at round seams
 *    only (no wall-clock anywhere in this handler).
 *
 * fixpass#1205 (S133): prisonType is the VALIDATE-FIRST-proven AUTHORED face —
 * handle()'s guard refuses an envelope whose options lack a non-blank-string
 * options[0] LOUDLY (console.error + full-string popup, ZERO writes/logs/
 * saves, before the save prompt — the openHandTechniqueHandler #1166 S100[e]
 * shape); the retired `|| 'Slumber'` fabrication tail is gone. Fixtures carry
 * the production options list (the sole producer imprisonmentService.js and
 * the 2024 disk row BOTH author 'Burial' first — Slumber is 5th of 5, never
 * the authored default), so the composed-string pins read '(Burial)'.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../common/savePrompt.js', () => ({
  buildSaveDc: vi.fn(),
  createSaveListener: vi.fn(),
  createAutoResolvedSave: vi.fn(),
}));

vi.mock('../../common/targetResolver.js', () => ({
  resolveTarget: vi.fn(),
}));

vi.mock('../../common/damageRollback.js', () => ({
  storeSpellLastAttack: vi.fn(),
  addTargetResult: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}));

vi.mock('../../../rules/combat/applyDamage.js', () => ({
  rollSaveForCreature: vi.fn(),
}));

import { handle } from './imprisonmentHandler.js';
import { buildSaveDc, createSaveListener, createAutoResolvedSave } from '../../common/savePrompt.js';
import { resolveTarget } from '../../common/targetResolver.js';
import { storeSpellLastAttack, addTargetResult } from '../../common/damageRollback.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { rollSaveForCreature } from '../../../rules/combat/applyDamage.js';

const campaignName = 'test-campaign';

// handle consumes playerStats ONLY for .name (DC comes from the buildSaveDc
// mock) — fixture carries the consumed shape.
function makePlayerStats(overrides = {}) {
  return { name: 'TestCaster', ...overrides };
}

// The production envelope shape (fixpass#1205 S133): the sole producer
// (imprisonmentService.js) and the 2024 disk row BOTH author this exact
// options list — options[0] 'Burial' is the stamped prison type. The handler's
// validate-first guard refuses an envelope without a non-blank-string
// options[0], so every happy-corridor fixture must carry it.
const PRODUCTION_OPTIONS = ['Burial', 'Chaining', 'Hedged Prison', 'Minimus Containment', 'Slumber'];

function makeAction(overrides = {}) {
  return {
    name: 'Imprisonment',
    automation: { type: 'imprisonment', saveType: 'WIS', saveDc: 15, options: PRODUCTION_OPTIONS },
    ...overrides,
  };
}

// Drives the happy corridor; returns the combat creature so the NPC lane can
// pin it downstream. Creature carries ONLY the fields handle consumes
// (.name for the roster lookup, .type for the player/NPC split). Target is a
// player by default; the NPC auto-roll lane opts in with isNpc=true.
function setupBaseMocks(saveResult = { success: true, roll: 12, total: 14, bonus: 2 }, isNpc = false) {
  const creature = { name: 'Goblin', type: isNpc ? 'npc' : 'player' };
  getCombatContext.mockResolvedValue({ creatures: [creature] });
  resolveTarget.mockResolvedValue({ target: creature });
  buildSaveDc.mockReturnValue(15);
  const lane = {
    promptId: 'test-prompt-id',
    promise: Promise.resolve(saveResult),
  };
  createSaveListener.mockReturnValue(lane);
  createAutoResolvedSave.mockReturnValue(lane);
  return creature;
}

function addEntryCalls(match) {
  return vi.mocked(addEntry).mock.calls.filter(call => match(call[1]));
}

describe('imprisonmentHandler.handle', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // clearAllMocks keeps mockReturnValue/mockImplementation — restore the
    // empty-store and log-resolve defaults explicitly so seeded stores never
    // leak across tests.
    getRuntimeValue.mockReturnValue([]);
    addEntry.mockResolvedValue(undefined);
  });

  it('player target: resolves by (campaign, caster), registers WIS prompt + spell-last-attack with exact shapes, never auto-rolls', async () => {
    const action = makeAction();
    const stats = makePlayerStats();
    setupBaseMocks({ success: true, roll: 12, total: 14, bonus: 2 });
    buildSaveDc.mockReturnValue(18);

    await handle(action, stats, campaignName, null);

    expect(getCombatContext).toHaveBeenCalledWith(campaignName);
    expect(buildSaveDc).toHaveBeenCalledWith(action.automation, stats);
    expect(resolveTarget).toHaveBeenCalledWith(campaignName, 'TestCaster');
    expect(storeSpellLastAttack).toHaveBeenCalledWith(campaignName, {
      casterName: 'TestCaster',
      spellName: 'Imprisonment',
      saveType: 'WIS',
      saveDc: 18,
      attackScope: 'single',
    });
    // Exact prompt shape: dcSuccess 'none' (a low roll never self-applies the
    // effect), default advantage:false / disadvantage:false (ruling 6.1/#959
    // two-flag config shape; the player leg never consults Restore Balance —
    // the extended modal lane carries its own consume).
    expect(createSaveListener).toHaveBeenCalledWith(campaignName, {
      targetName: 'Goblin',
      saveType: 'WIS',
      saveDc: 18,
      dcSuccess: 'none',
      advantage: false,
      disadvantage: false,
    });
    expect(createAutoResolvedSave).not.toHaveBeenCalled();
    expect(rollSaveForCreature).not.toHaveBeenCalled();
  });

  it('metamagic Heightened flips the prompt to disadvantage:true', async () => {
    setupBaseMocks({ success: true, roll: 12, total: 14, bonus: 2 });

    await handle(makeAction({ metaCtx: { metamagicHeighten: true } }), makePlayerStats(), campaignName, null);

    expect(createSaveListener).toHaveBeenCalledWith(campaignName, expect.objectContaining({ disadvantage: true }));
  });

  it('empty combat: full-string popup, short-circuits BEFORE target resolution or prompt creation', async () => {
    getCombatContext.mockResolvedValue({ creatures: [] });

    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(result).toEqual({
      type: 'popup',
      payload: {
        type: 'automation_info',
        name: 'Imprisonment',
        description: 'No creatures in combat. Imprisonment has no effect.',
      },
    });
    expect(resolveTarget).not.toHaveBeenCalled();
    expect(createSaveListener).not.toHaveBeenCalled();
    expect(storeSpellLastAttack).not.toHaveBeenCalled();
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
  });

  it('no resolved target: full-string popup, nothing registered or written', async () => {
    getCombatContext.mockResolvedValue({ creatures: [{ name: 'Goblin', type: 'npc' }] });
    resolveTarget.mockResolvedValue(null);

    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(result.payload.description).toBe('No target selected. Imprisonment has no effect.');
    expect(storeSpellLastAttack).not.toHaveBeenCalled();
    expect(createSaveListener).not.toHaveBeenCalled();
    expect(rollSaveForCreature).not.toHaveBeenCalled();
    expect(setRuntimeValue).not.toHaveBeenCalled();
  });

  it('resolved target missing from combat roster: popup quotes the target name, prompt never opens', async () => {
    getCombatContext.mockResolvedValue({ creatures: [{ name: 'Goblin', type: 'npc' }] });
    resolveTarget.mockResolvedValue({ target: { name: 'Ghost', type: 'npc' } });

    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(result.payload.description).toBe('Target "Ghost" not found in combat. Imprisonment has no effect.');
    expect(storeSpellLastAttack).not.toHaveBeenCalled();
    expect(createSaveListener).not.toHaveBeenCalled();
    expect(setRuntimeValue).not.toHaveBeenCalled();
  });

  it('NPC target: auto-rolls the save with the roster creature and resolves through the prompt-free lane', async () => {
    const creature = setupBaseMocks({ success: false, roll: 11, total: 13, bonus: 9 }, true);
    // Deliberately distinct from the listener-resolve values so the pin proves
    // the auto lane consumed rollSaveForCreature's result.
    const rolled = { success: false, roll: 5, total: 7, bonus: 2, rawRolls: [5, 9] };
    rollSaveForCreature.mockReturnValue(rolled);

    await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(rollSaveForCreature).toHaveBeenCalledTimes(1);
    expect(rollSaveForCreature).toHaveBeenCalledWith(creature, 'WIS', 15, false, false);
    expect(createAutoResolvedSave).toHaveBeenCalledWith(campaignName, {
      targetName: 'Goblin',
      saveType: 'WIS',
      saveDc: 15,
      dcSuccess: 'none',
      advantage: false,
      disadvantage: false,
    }, rolled);
    // Regression (bug-animal-friendship-npc-saveroll-prompt-mounts-stale-
    // after-auto-resolve): an auto-rolled save never arms the shared prompt.
    expect(createSaveListener).not.toHaveBeenCalled();
  });

  // CLA-219 (#23 Heightened forwarding, fixpass#907's landed shape): the
  // Heightened disadvantage transports to the NPC dice (rollSaveForCreature's
  // 4th positional — disadvantage) and rides the honest saveConfig. Ruling
  // 6.1 (#959): this lane NOW consults Restore Balance per cast — no armed
  // holder under this file's empty-store mock, so the EFFECTIVE flags equal
  // the cast-time flags and ride both legs (the consume faces are owned by
  // imprisonmentHandler.restore-balance.test.js). The player-leg
  // disadvantage:true pin above is the other half of the same transport.
  it('NPC + Heightened: the disadvantage RIDES the NPC dice and the honest saveConfig', async () => {
    const creature = setupBaseMocks({ success: false, roll: 11, total: 13, bonus: 9 }, true);
    const rolled = { success: false, roll: 5, total: 7, bonus: 2, rawRolls: [5, 9] };
    rollSaveForCreature.mockReturnValue(rolled);

    await handle(makeAction({ metaCtx: { metamagicHeighten: true } }), makePlayerStats(), campaignName, null);

    expect(rollSaveForCreature).toHaveBeenCalledWith(creature, 'WIS', 15, true, false);
    expect(createAutoResolvedSave).toHaveBeenCalledWith(campaignName, {
      targetName: 'Goblin',
      saveType: 'WIS',
      saveDc: 15,
      dcSuccess: 'none',
      advantage: false,
      disadvantage: true,
    }, rolled);
    expect(createSaveListener).not.toHaveBeenCalled();
  });

  it('save success: logs ability_use + save_result, records the success result, returns the success popup, writes no state', async () => {
    setupBaseMocks({ success: true, roll: 12, total: 14, bonus: 2 });

    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    const castLogs = addEntryCalls(e => e?.type === 'ability_use');
    expect(castLogs).toHaveLength(1);
    expect(castLogs[0][1]).toEqual({
      type: 'ability_use',
      characterName: 'TestCaster',
      abilityName: 'Imprisonment',
      description: 'TestCaster casts Imprisonment on Goblin! Goblin must make a WIS save (DC 15) or be imprisoned.',
      promptId: 'test-prompt-id',
    });

    expect(addTargetResult).toHaveBeenCalledWith(campaignName, {
      targetName: 'Goblin',
      saveResult: 'success',
      roll: 12,
      total: 14,
      conditions: [],
      appliedDamage: 0,
    });

    const saveLogs = addEntryCalls(e => e?.rollType === 'save-imprisonment');
    expect(saveLogs).toHaveLength(1);
    expect(saveLogs[0][1]).toEqual({
      type: 'save_result',
      characterName: 'TestCaster',
      rollType: 'save-imprisonment',
      targetName: 'Goblin',
      saveDc: 15,
      saveType: 'WIS',
      success: true,
      description: 'Goblin succeeded on WIS save against Imprisonment.',
    });

    expect(result).toEqual({
      type: 'popup',
      payload: {
        type: 'automation_info',
        name: 'Imprisonment',
        description: 'Goblin succeeded on WIS save against Imprisonment.',
      },
    });
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(addEntryCalls(e => e?.type === 'condition')).toHaveLength(0);
  });

  it('failed save: replaces only the caster\'s own imprisonment te (preserving others) and writes the exact class-5 row', async () => {
    const seed = [
      { effect: 'imprisonment', target: 'Goblin', source: 'TestCaster', prisonType: 'Slumber', duration: 'Until dispelled' },
      { effect: 'imprisonment', target: 'Goblin', source: 'RivalArchmage', prisonType: 'Chaining', duration: 'Until dispelled' },
      { effect: 'imprisonment', target: 'Ogre', source: 'TestCaster', prisonType: 'Slumber', duration: 'Until dispelled' },
      { effect: 'sanctuary', target: 'Goblin', source: 'TestCaster' },
    ];
    getRuntimeValue.mockImplementation((key, subKey) =>
      key === 'campaign' && subKey === 'targetEffects' ? seed : []);
    setupBaseMocks({ success: false, roll: 5, total: 7, bonus: 2 });

    const result = await handle(
      makeAction({ automation: { type: 'imprisonment', saveType: 'WIS', saveDc: 15, options: ['Burial'] } }),
      makePlayerStats(), campaignName, null);

    // Writer reads WITH campaignName pass-through (the helpers lane's predicate
    // read is deliberately 2-arg).
    expect(getRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects', campaignName);
    expect(setRuntimeValue).toHaveBeenCalledTimes(1);
    // Exact replacement array: 3 survivors (own stale te gone) + fresh row
    // appended. Indeterminate 'Until dispelled' = ladder class 5: NO expiration
    // entry, no conditions — the te row is the ONLY state, cleared solely by
    // the GM badge-✕ release (owner ruling D2=B 2026-11-29).
    expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects', [
      seed[1],
      seed[2],
      seed[3],
      { effect: 'imprisonment', target: 'Goblin', source: 'TestCaster', prisonType: 'Burial', duration: 'Until dispelled' },
    ], campaignName);
    expect(result.payload.description).toBe('Goblin failed WIS save and is imprisoned (Burial).');
  });

  it('failed save: records the failure result and logs save_result + condition entries with full composed strings', async () => {
    setupBaseMocks({ success: false, roll: 5, total: 7, bonus: 2 });

    await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(addTargetResult).toHaveBeenCalledWith(campaignName, {
      targetName: 'Goblin',
      saveResult: 'failure',
      roll: 5,
      total: 7,
      conditions: [],
      appliedDamage: 0,
    });

    const saveLogs = addEntryCalls(e => e?.rollType === 'save-imprisonment');
    expect(saveLogs).toHaveLength(1);
    expect(saveLogs[0][1]).toEqual({
      type: 'save_result',
      characterName: 'TestCaster',
      rollType: 'save-imprisonment',
      targetName: 'Goblin',
      saveDc: 15,
      saveType: 'WIS',
      success: false,
      description: 'Goblin failed WIS save against Imprisonment and is imprisoned (Burial).',
    });

    const condLogs = addEntryCalls(e => e?.type === 'condition');
    expect(condLogs).toHaveLength(1);
    expect(condLogs[0][1]).toEqual({
      type: 'condition',
      action: 'applied',
      characterName: 'Goblin',
      condition: 'Imprisoned',
      reason: 'Imprisonment',
      note: 'Goblin is imprisoned (Burial) by Imprisonment.',
      timestamp: expect.any(Number),
    });
  });

  it.each([
    ['success', { success: true }],
    ['failure', { success: false }],
  ])('save result missing roll/total on the %s path falls back to 0/0 in the recorded result', async (_path, saveResult) => {
    setupBaseMocks(saveResult);

    await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(addTargetResult).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      saveResult: saveResult.success ? 'success' : 'failure',
      roll: 0,
      total: 0,
    }));
  });

  // fixpass#1205 S133: prisonType = auto.options[0] — the AUTHORED face, no
  // fabrication tail. Falsifiers: a non-default lead displays (options[0] is
  // the stamp, never a static tail) and the production list stamps its authored
  // lead 'Burial' (the 2024 disk row / imprisonmentService shape).
  it.each([
    ['only the first option wins', ['Chaining', 'Hedged Prison'], 'Chaining'],
    ['the production options list stamps its authored lead', PRODUCTION_OPTIONS, 'Burial'],
  ])('prisonType = auto.options[0] (the authored face; display-only; no per-type behavior) — %s → %s', async (_label, options, expectedType) => {
    setupBaseMocks({ success: false, roll: 3, total: 5, bonus: 2 });

    const result = await handle(
      makeAction({ automation: { type: 'imprisonment', saveType: 'WIS', saveDc: 15, options } }),
      makePlayerStats(), campaignName, null);

    expect(result.payload.description).toBe(`Goblin failed WIS save and is imprisoned (${expectedType}).`);
    const written = setRuntimeValue.mock.calls[0][2];
    expect(written[written.length - 1].prisonType).toBe(expectedType);
  });

  // fixpass#1205 S133 (B5-13 / charter Class A — the retired `|| 'Slumber'`
  // tail's replacement): an envelope with NO authored prison type refuses
  // LOUDLY before any work — console.error naming the defect + full-string
  // popup, ZERO writes/logs/saves (the openHandTechniqueHandler #1166 S100[e]
  // shape: refuse BEFORE the save prompt). The old 'no options → Slumber' row
  // pinned the fabrication; it flips here, never deleted.
  it.each([
    ['no options', { type: 'imprisonment', saveType: 'WIS', saveDc: 15 }],
    ['empty options array', { type: 'imprisonment', saveType: 'WIS', saveDc: 15, options: [] }],
    ['non-string options[0]', { type: 'imprisonment', saveType: 'WIS', saveDc: 15, options: [{ name: 'Burial' }] }],
    ['blank options[0]', { type: 'imprisonment', saveType: 'WIS', saveDc: 15, options: ['   '] }],
    ['non-array options', { type: 'imprisonment', saveType: 'WIS', saveDc: 15, options: 'Burial' }],
  ])('automation with %s refuses LOUDLY — console.error + popup, zero writes/logs/saves', async (_label, automation) => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      const result = await handle(makeAction({ automation }), makePlayerStats(), campaignName, null);

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Imprisonment',
          description: 'Imprisonment refused: the automation options carry no authored prison type. Nothing applied.',
        },
      });
      expect(consoleSpy).toHaveBeenCalledTimes(1);
      expect(consoleSpy.mock.calls[0][0]).toBe('[imprisonment] Refusing — automation options carry no authored prison type (never fabricate):');
      // Validate-first: the guard fires BEFORE the DC build, combat read,
      // target resolution, prompt creation, dice, state write and every log.
      expect(buildSaveDc).not.toHaveBeenCalled();
      expect(getCombatContext).not.toHaveBeenCalled();
      expect(resolveTarget).not.toHaveBeenCalled();
      expect(storeSpellLastAttack).not.toHaveBeenCalled();
      expect(createSaveListener).not.toHaveBeenCalled();
      expect(createAutoResolvedSave).not.toHaveBeenCalled();
      expect(rollSaveForCreature).not.toHaveBeenCalled();
      expect(setRuntimeValue).not.toHaveBeenCalled();
      expect(addEntry).not.toHaveBeenCalled();
    } finally {
      consoleSpy.mockRestore();
    }
  });

  describe('log rejection resilience (every addEntry .catch guard)', () => {
    it('failure path with every log rejecting: popup still resolves, te still written, all 3 guards log', async () => {
      setupBaseMocks({ success: false, roll: 5, total: 7, bonus: 2 });
      addEntry.mockImplementation(() => Promise.reject(new Error('log error')));
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      try {
        const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

        expect(result.payload.description).toBe('Goblin failed WIS save and is imprisoned (Burial).');
        expect(setRuntimeValue).toHaveBeenCalledTimes(1);
        // ability_use + save_result + condition guards — every catch live.
        await vi.waitFor(() => expect(consoleSpy).toHaveBeenCalledTimes(3));
        consoleSpy.mock.calls.forEach(call => {
          expect(call[0]).toBe('[imprisonment] Error:');
        });
      } finally {
        consoleSpy.mockRestore();
      }
    });

    it('success path with log rejecting: popup resolves and both guards (ability_use + save_result) log', async () => {
      setupBaseMocks({ success: true, roll: 12, total: 14, bonus: 2 });
      addEntry.mockImplementation(() => Promise.reject(new Error('log error')));
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      try {
        const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

        expect(result.payload.description).toBe('Goblin succeeded on WIS save against Imprisonment.');
        expect(setRuntimeValue).not.toHaveBeenCalled();
        await vi.waitFor(() => expect(consoleSpy).toHaveBeenCalledTimes(2));
      } finally {
        consoleSpy.mockRestore();
      }
    });
  });
});