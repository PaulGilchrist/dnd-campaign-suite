// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Flesh to Stone initial-cast handler — one test per observable lane:
// refusals (no combat / no target), construct auto-success (class-5 Speed 0
// anchor, no save lane), failed save (full Restrained procedure: condition +
// DC meta + per-caster effect row + recurring tracking + GM prompt +
// owner-law backstop clock + logs), re-cast dedup/replace, successful save
// (Speed 0 anchor, no recurring lane), Heightened disadvantage + DC wiring,
// and log-service failure resilience.
// Delegated elsewhere (NOT re-pinned here): storeSpellLastAttack/addTargetResult
// shape → damageRollback.test.js; sendFleshToStonePrompt impl →
// savePromptService.test.js; end-of-turn save results → saveResultHandlers tests.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../common/savePrompt.js', () => ({
  buildSaveDc: vi.fn(),
  createSaveListener: vi.fn(),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
  addExpiration: vi.fn(),
}));

vi.mock('../../common/targetResolver.js', () => ({
  resolveTarget: vi.fn(),
}));

// damageRollback has its own tests (damageRollback.test.js) — the handler
// contract is the DELEGATION payload, pinned like sibling spell handlers
// (ottosDance, banishment, fear) do.
vi.mock('../../common/damageRollback.js', () => ({
  storeSpellLastAttack: vi.fn(),
  addTargetResult: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../combat/conditions/savePromptService.js', () => ({
  sendFleshToStonePrompt: vi.fn(),
}));

import { handle } from './fleshToStoneHandler.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { buildSaveDc, createSaveListener } from '../../common/savePrompt.js';
import { resolveTarget } from '../../common/targetResolver.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { storeSpellLastAttack, addTargetResult } from '../../common/damageRollback.js';
import { sendFleshToStonePrompt } from '../../../combat/conditions/savePromptService.js';

const campaignName = 'test-campaign';
const casterName = 'TestCaster';
const targetName = 'Goblin';

function makePlayerStats(rules) {
  return {
    name: casterName,
    level: 10,
    proficiency: 4,
    abilities: [{ name: 'Charisma', bonus: 3 }],
    // #34(iii) success-path book-verify (#1046): the edition face is driven by
    // the caster's rules field (is2024, explicit-wins defaults '5e') — 2024 →
    // Speed 0 anchor on success, 5e (default/absent) → unaffected.
    ...(rules ? { rules } : {}),
  };
}

function makeAction() {
  return {
    name: 'Flesh to Stone',
    automation: { type: 'flesh_to_stone', saveType: 'CON', saveDc: 15 },
  };
}

const monsterCombat = {
  creatures: [
    { name: targetName, type: 'monster', currentHp: 5, maxHp: 7 },
    { name: 'Orc', type: 'monster', currentHp: 15, maxHp: 22 },
    { name: casterName, gridX: 5, gridY: 10 },
  ],
  players: [{ name: casterName, gridX: 5, gridY: 10 }],
  placedItems: [],
};

const constructCombat = {
  ...monsterCombat,
  creatures: [
    { name: targetName, type: 'npc', monsterType: 'construct', currentHp: 5, maxHp: 7 },
    { name: 'Orc', type: 'monster', currentHp: 15, maxHp: 22 },
    { name: casterName, gridX: 5, gridY: 10 },
  ],
};

// One setup for every lane: mocks the seams the handler talks to. The real
// clauseDurationClock and writeTargetEffectsBucket stay unmocked on purpose —
// the backstop-clock value and the exact bucket write ARE the behavior under
// test (owner duration law + canonical write seam).
function setupCast({
  combatContext = monsterCombat,
  target = { name: targetName, type: 'monster' },
  conditions = [],
  conditionMeta = {},
  targetEffects = [],
  saveResult = { success: false },
  promptId = 'fts-prompt',
} = {}) {
  getCombatContext.mockResolvedValue(combatContext);
  resolveTarget.mockResolvedValue({ target });
  getRuntimeValue.mockImplementation((_entity, key) => {
    if (key === 'activeConditions') return conditions;
    if (key === 'activeConditionMeta') return conditionMeta;
    if (key === 'targetEffects') return targetEffects;
    return null;
  });
  createSaveListener.mockReturnValue({ promptId, promise: Promise.resolve(saveResult) });
}

// Find the array actually written by the handler's setRuntimeValue call,
// so replace/dedup pins can assert on the exact write, not arrayContaining
// (which passes even with stale or duplicate entries present).
function findWritten(entity, key) {
  const call = setRuntimeValue.mock.calls.find(
    ([writtenEntity, writtenKey]) => writtenEntity === entity && writtenKey === key,
  );
  expect(call, `setRuntimeValue('${entity}', '${key}', ...) was not called`).toBeTruthy();
  return call[2];
}

describe('fleshToStoneHandler.handle', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // clearAllMocks PRESERVES implementations — re-arm defaults every test so
    // per-test overrides (rejected logs, alternate DC) cannot leak across tests.
    buildSaveDc.mockReturnValue(15);
    addEntry.mockResolvedValue(undefined);
  });

  it('returns popup when combat context is missing or has no creatures', async () => {
    for (const combatContext of [null, { creatures: [] }]) {
      getCombatContext.mockResolvedValue(combatContext);

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.description).toContain('No creatures in combat');
    }
  });

  it('returns popup when no target selected', async () => {
    setupCast();
    resolveTarget.mockResolvedValue(null);

    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(result.type).toBe('popup');
    expect(result.payload.description).toContain('No target selected');
    expect(createSaveListener).not.toHaveBeenCalled();
  });

  it('2024 construct auto-succeeds: class-5 Speed 0 anchor, logs, and no save lane', async () => {
    setupCast({
      combatContext: constructCombat,
      target: { name: targetName, type: 'npc', monsterType: 'construct' },
    });

    const result = await handle(makeAction(), makePlayerStats('2024'), campaignName, null);

    expect(result.type).toBe('popup');
    expect(result.payload.description).toContain('Construct');
    expect(result.payload.description).toContain('automatically succeeds');
    expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      type: 'ability_use',
      characterName: casterName,
      abilityName: 'Flesh to Stone',
      description: expect.stringContaining('Construct'),
    }));
    // Class-5 anchor: Speed 0 until the caster's next turn — no clock, no sweep.
    expect(findWritten(targetName, 'activeConditions')).toEqual(['speed_zero']);
    expect(addExpiration).toHaveBeenCalledWith({
      attackerName: casterName,
      targetName,
      effects: [{ type: 'speed_zero' }],
      campaignName,
      rounds: undefined,
      expireOnCreatureName: casterName,
    });
    expect(createSaveListener).not.toHaveBeenCalled();
    expect(sendFleshToStonePrompt).not.toHaveBeenCalled();
  });

  it('5e construct: NO effect — no Speed 0 anchor, no save lane, no clock (#34(iii) book-verify)', async () => {
    // SRD 5.1: the save (and the spell's effect) applies only "if the target's
    // body is made of flesh" — a Construct is not, and the 5e success face is
    // "the creature isn't affected" (no Speed 0). The 2024 construct clause
    // ("Constructs automatically succeed on the save") does NOT exist in 5e.
    setupCast({
      combatContext: constructCombat,
      target: { name: targetName, type: 'npc', monsterType: 'construct' },
    });

    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(result.type).toBe('popup');
    expect(result.payload.description).toContain('Construct');
    expect(result.payload.description).toContain('no effect');
    expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      type: 'ability_use',
      characterName: casterName,
      abilityName: 'Flesh to Stone',
      description: expect.stringContaining('no effect'),
    }));
    // No Speed 0 anchor, no condition write, no clock, no save lane.
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(addExpiration).not.toHaveBeenCalled();
    expect(createSaveListener).not.toHaveBeenCalled();
    expect(sendFleshToStonePrompt).not.toHaveBeenCalled();
  });

  it('failed save: full Restrained procedure — condition, DC meta, effect row, tracking, prompt, clock, logs', async () => {
    setupCast();

    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(result.type).toBe('popup');
    expect(result.payload.description).toContain('Restrained');

    // Save prompt carries the computed DC, no disadvantage.
    expect(createSaveListener).toHaveBeenCalledWith(campaignName, {
      targetName,
      saveType: 'CON',
      saveDc: 15,
      dcSuccess: 'none',
      disadvantage: false,
    });

    // Cast registered for rollback before the save resolved.
    expect(storeSpellLastAttack).toHaveBeenCalledWith(campaignName, {
      casterName,
      spellName: 'Flesh to Stone',
      saveType: 'CON',
      saveDc: 15,
      attackScope: 'single',
    });

    // Restrained applied (exact write, single copy) + DC meta for the recurring save.
    expect(findWritten(targetName, 'activeConditions')).toEqual(['restrained']);
    expect(findWritten(targetName, 'activeConditionMeta')).toEqual({
      restrained: { dc: 15, ability: 'con' },
    });

    // flesh_to_stone effect row registered in the campaign bucket.
    expect(findWritten('campaign', 'targetEffects')).toEqual([
      { target: targetName, effect: 'flesh_to_stone', source: casterName, dc: 15 },
    ]);

    // Recurring end-of-turn save tracking + GM prompt.
    expect(findWritten('campaign', '_fleshToStone_Goblin')).toEqual({
      successes: 0,
      failures: 0,
      dc: 15,
      casterName,
    });
    expect(sendFleshToStonePrompt).toHaveBeenCalledWith(campaignName, {
      targetName,
      dc: 15,
      casterName,
    });

    // Restrained backstop clock: 'Up to 1 minute' ⇒ 10 rounds, combat-scoped
    // (owner duration law). Concentration remains the primary ender.
    expect(addExpiration).toHaveBeenCalledWith({
      attackerName: casterName,
      targetName,
      effects: [{ type: 'condition', condition: 'restrained' }],
      campaignName,
      rounds: 10,
      until: 'combat',
    });

    // Rollback result delegation.
    expect(addTargetResult).toHaveBeenCalledWith(campaignName, {
      targetName,
      saveResult: 'failure',
      roll: 0,
      total: 0,
      conditions: ['restrained'],
      appliedDamage: 0,
    });

    // Logs: cast, save result, condition applied.
    expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      type: 'ability_use',
      characterName: casterName,
      abilityName: 'Flesh to Stone',
      promptId: 'fts-prompt',
    }));
    expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      type: 'save_result',
      characterName: casterName,
      targetName,
      saveDc: 15,
      saveType: 'CON',
      success: false,
    }));
    expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      type: 'condition',
      action: 'applied',
      characterName: targetName,
      condition: 'Restrained',
      reason: 'Flesh to Stone',
    }));
  });

  it('re-cast on the same target: Restrained not duplicated, this caster\'s stale effect row replaced, others kept', async () => {
    setupCast({
      conditions: ['stunned', 'restrained'],
      targetEffects: [
        { target: targetName, effect: 'flesh_to_stone', source: casterName, dc: 13 },
        { target: targetName, effect: 'flesh_to_stone', source: 'OtherCaster', dc: 12 },
      ],
    });

    await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(findWritten(targetName, 'activeConditions')).toEqual(['stunned', 'restrained']);
    expect(findWritten('campaign', 'targetEffects')).toEqual([
      { target: targetName, effect: 'flesh_to_stone', source: casterName, dc: 15 },
      { target: targetName, effect: 'flesh_to_stone', source: 'OtherCaster', dc: 12 },
    ]);
  });

  it('2024 successful save: Speed 0 anchor (deduplicated), success logs, no recurring-save lane', async () => {
    setupCast({
      saveResult: { success: true },
      conditions: ['stunned', 'speed_zero'],
    });

    const result = await handle(makeAction(), makePlayerStats('2024'), campaignName, null);

    expect(result.type).toBe('popup');
    expect(result.payload.description).toContain('succeeded on CON save');

    expect(findWritten(targetName, 'activeConditions')).toEqual(['stunned', 'speed_zero']);
    expect(addExpiration).toHaveBeenCalledWith({
      attackerName: casterName,
      targetName,
      effects: [{ type: 'speed_zero' }],
      campaignName,
      rounds: undefined,
      expireOnCreatureName: casterName,
    });
    expect(addTargetResult).toHaveBeenCalledWith(campaignName, {
      targetName,
      saveResult: 'success',
      roll: 0,
      total: 0,
      conditions: [],
      appliedDamage: 0,
    });
    expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      type: 'save_result',
      characterName: casterName,
      targetName,
      saveDc: 15,
      saveType: 'CON',
      success: true,
    }));
    expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      type: 'condition',
      action: 'applied',
      characterName: targetName,
      condition: 'Speed 0',
      reason: 'Flesh to Stone (successful save)',
    }));
    // The spell ends on a successful save — no recurring prompt.
    expect(sendFleshToStonePrompt).not.toHaveBeenCalled();
  });

  it('5e successful save: UNAFFECTED — success ledger + save_result only, no Speed 0 anchor, no clock (#34(iii) book-verify)', async () => {
    // SRD 5.1: "On a successful save, the creature isn't affected." The 2024
    // Speed 0 success face does NOT exist in 5e — the save ledger + save_result
    // row still record the success, but NO condition write / clock follows.
    setupCast({
      saveResult: { success: true },
      conditions: ['stunned'],
    });

    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(result.type).toBe('popup');
    expect(result.payload.description).toContain('succeeded on CON save');
    expect(result.payload.description).toContain('unaffected');

    // Success ledger still recorded.
    expect(addTargetResult).toHaveBeenCalledWith(campaignName, {
      targetName,
      saveResult: 'success',
      roll: 0,
      total: 0,
      conditions: [],
      appliedDamage: 0,
    });
    expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      type: 'save_result',
      characterName: casterName,
      targetName,
      saveDc: 15,
      saveType: 'CON',
      success: true,
      description: expect.stringContaining('unaffected'),
    }));
    // NO Speed 0 anchor, no condition write, no clock, no recurring prompt.
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(addExpiration).not.toHaveBeenCalled();
    expect(sendFleshToStonePrompt).not.toHaveBeenCalled();
  });

  it('Heightened cast: disadvantage on the save and the computed DC flows to the prompt', async () => {
    setupCast();
    buildSaveDc.mockReturnValue(17);

    await handle(
      { ...makeAction(), metaCtx: { metamagicHeighten: true } },
      makePlayerStats(),
      campaignName,
      null,
    );

    expect(createSaveListener).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      disadvantage: true,
      saveDc: 17,
    }));
  });

  it('survives log-service failures: a rejecting addEntry never breaks the cast', async () => {
    setupCast();
    // Reject every addEntry call — the failed-save lane hits all three .catch
    // sites (ability_use, save_result, condition applied) in one run.
    addEntry.mockRejectedValue(new Error('log error'));

    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(result.type).toBe('popup');
    expect(result.payload.description).toContain('Restrained');
    // The failed-save lane still completed its state writes — the log
    // rejections are fire-and-forget, never a cast-breaking path.
    expect(findWritten(targetName, 'activeConditions')).toEqual(['restrained']);
    expect(sendFleshToStonePrompt).toHaveBeenCalledWith(campaignName, expect.objectContaining({ targetName }));
  });
});