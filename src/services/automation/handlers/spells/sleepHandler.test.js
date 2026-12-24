// @maintained-by-ai 2026-12-13
/**
 * sleepHandler.test.js — FAMILY QUAD seam map (Sleep / shake-awake family, queue #1957–#1959)
 *
 *   #1957 sleepShakeHandler.confirm.test.js          sleepShakeHandler.js handleConfirm() — 4-arg + targetName; shake-awake confirm seam
 *   #1958 sleepShakeHandler.target-selection.test.js sleepShakeHandler.js handle()       — 4-arg; range/target selection for waking others
 *   #1959 sleepShakeHandler.test.js (main)           sleepShakeHandler.js handle()       — core shake resolution (wakes sleep_staged targets)
 *   #THIS sleepHandler.test.js (main)                sleepHandler.js       handle()       — 5-arg (action, playerStats, campaignName, mapName, characters);
 *                                                                                             dispatch key 'sleep' (automation/index.js:532), live via sleepService.triggerSleep ← SleepModal.jsx
 *
 * Own lane: 2024-ruleset Sleep spell. Per-target WIS save → fail stages 'sleep_staged'
 * targetEffect + Incapacitated via stageSleepTargets (sleepService owns the turn-end repeat-save
 * ladder that escalates to Unconscious — foreign). Immune creatures (undead/construct,
 * non-sleepers, exhaustion-immune) auto-succeed via isSleepImmune.
 *
 * NOTES (honest, pinned where own):
 * - The 5e HP-pool ascending selection is NOT in this module: this handler
 *   implements the 2024 save-or-incapacitate rules only (docs/automations-manifest.json
 *   §6048 expectedBehavior). [S247 FACE 2 — owner ruling 2026-12-23: the 5e HP-pool
 *   face is now IMPLEMENTED in sleepService (resolveSleepHpPoolSpell + the shared
 *   hpPoolResolution core), pinned in sleepService.hpPool.test.js /
 *   hpPoolResolution.test.js — NOT here; this save handler still carries no
 *   ascending-HP code, do not pin it here.]
 * - Wake-on-disturb (damage/shake) is the sibling domain: damage-wake hook lives in
 *   sleepService.wakeSleepOnDamage, shake-awake in sleepShakeHandler — foreign lanes, noted not pinned.
 *   hypnosis/confusion closed siblings share the wake-on-disturb pattern but are distinct modules.
 * - No minutes×N legacy here (#1906 family): staged duration is turn-seam + combat-scoped
 *   (lane-1 2026-11-29: the spell-face default is the rule-defined 1-minute duration carried
 *   as { until: 'combat', unconsciousMinutes: 1 } — escalation arms the ×10-derived
 *   finite rounds + sweepClassForRounds ladder marker in sleepService, foreign
 *   (the rounds:Infinity sentinel is RETIRED, never emitted); NO numeric
 *   backstop remains; no wall-clock timers).
 * - Arity fixed in this lane: handle() is 5-param; every call below passes 5 args.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../../common/savePrompt.js', () => ({
  buildSaveDc: vi.fn(),
  createSaveListener: vi.fn(),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../common/damageRollback.js', () => ({
  storeSpellLastAttack: vi.fn(),
  addTargetResult: vi.fn(),
}));

vi.mock('../../../rules/features/sleepService.js', () => ({
  isSleepImmune: vi.fn(() => Promise.resolve(false)),
  stageSleepTargets: vi.fn(() => Promise.resolve([])),
}));

// Ruling 5.7 (owner ruling 2026-12-21) — the 2024 GENERAL condition-immunity
// oracle (isConditionImmune2024) mocked wholesale: this lane owns the handler's
// CONSULTATION of the gate (placed AFTER isSleepImmune, which covers the
// sleep-specific profile but NOT a 2024 declared Incapacitated immunity), not the
// oracle's faces (charmImmunity.test.js owns those). importActual-spread keeps
// every other export real (the #990 / DURABLE-INFRA discipline); the false default
// keeps every pre-existing pin byte-identical.
vi.mock('../../../rules/features/charmImmunity.js', async (importOriginal) => ({
  ...(await importOriginal()),
  isConditionImmune2024: vi.fn(() => Promise.resolve(false)),
}));

// Canonical dice lane mock (fix#169 recipe): the NPC auto-save d20 arrives via
// diceRoller.rollD20 — npcRollFail/Success are now exact-face seed pins, the
// old Math.random floor-boundary rigs (0 → roll 1, 0.999 → roll 20) are retired.
vi.mock('../../../dice/diceRoller.js', () => ({
  rollD20: vi.fn(),
}));

import { handle } from './sleepHandler.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { buildSaveDc, createSaveListener } from '../../common/savePrompt.js';
import { addEntry } from '../../../ui/logService.js';
import { storeSpellLastAttack, addTargetResult } from '../../common/damageRollback.js';
import { isSleepImmune, stageSleepTargets } from '../../../rules/features/sleepService.js';
import * as diceRoller from '../../../dice/diceRoller.js';
import { isConditionImmune2024 } from '../../../rules/features/charmImmunity.js';

const campaignName = 'test-campaign';

function makePlayerStats(overrides = {}) {
  return {
    name: 'TestCaster',
    level: 10,
    proficiency: 4,
    abilities: [{ name: 'Intelligence', bonus: 5 }],
    spellAbilities: { saveDc: 17 },
    ...overrides,
  };
}

function makeAction(automation = {}, metaCtx = undefined) {
  return {
    name: 'Sleep',
    automation: { type: 'sleep', saveType: 'WIS', saveDc: 'spell_save_dc', ...automation },
    ...(metaCtx ? { metaCtx } : {}),
  };
}

const baseCombatContext = {
  creatures: [
    { name: 'Thug 1', type: 'npc', monsterType: 'Humanoid', currentHp: 32, maxHp: 32, saveBonuses: { wis: 0 } },
    { name: 'Zombie 1', type: 'npc', monsterType: 'Undead', currentHp: 22, maxHp: 22, saveBonuses: { wis: 0 } },
    { name: 'TestCaster', type: 'player', gridX: 5, gridY: 10 },
  ],
  players: [{ name: 'TestCaster', gridX: 5, gridY: 10 }],
  placedItems: [],
};

// rollD20 lane seed pins: fail lane rolls exact 1, success lane exact 20
// (the two boundary faces the retired Math.random rigs were engineered to hit)
function npcRollFail() {
  diceRoller.rollD20.mockReturnValue(1);
}

function npcRollSuccess() {
  diceRoller.rollD20.mockReturnValue(20);
}

function loggedEntries(type) {
  return addEntry.mock.calls.map(c => c[1]).filter(e => e && e.type === type);
}

describe('sleepHandler.handle', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    isSleepImmune.mockResolvedValue(false);
    buildSaveDc.mockReturnValue(17);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('early returns (no side effects)', () => {
    it.each([
      ['the combat context is missing', null],
      ['the combat context has no creatures', { creatures: [] }],
    ])('returns popup when %s, touching nothing', async (_label, cs) => {
      getCombatContext.mockResolvedValue(cs);
      const result = await handle(makeAction(), makePlayerStats(), campaignName, null, []);

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Sleep',
          description: 'No creatures in combat. Sleep has no effect.',
        },
      });
      expect(addEntry).not.toHaveBeenCalled();
      expect(storeSpellLastAttack).not.toHaveBeenCalled();
      expect(createSaveListener).not.toHaveBeenCalled();
      expect(stageSleepTargets).not.toHaveBeenCalled();
      expect(diceRoller.rollD20).not.toHaveBeenCalled();
    });

    it.each([
      ['the selection resolves to only the caster', baseCombatContext, { selectedTargets: ['TestCaster'] }],
      ['every creature is the caster', { creatures: [{ name: 'TestCaster', type: 'player' }] }, undefined],
    ])('returns popup when %s, with no rollback state stored', async (_label, cs, metaCtx) => {
      getCombatContext.mockResolvedValue(cs);
      const result = await handle(makeAction({}, metaCtx), makePlayerStats(), campaignName, null, []);

      expect(result.payload.description).toBe('No valid targets selected.');
      expect(storeSpellLastAttack).not.toHaveBeenCalled();
      expect(addEntry).not.toHaveBeenCalled();
    });
  });

  describe('target selection and DC resolution', () => {
    // Caster-skip + encounter order are pinned by the staging test below:
    // stageSleepTargets receives exactly ['Thug 1', 'Zombie 1'] in order, and
    // a non-skipped caster (type 'player') would fall into the un-prompted
    // player-save lane and throw — exclusion is structurally enforced.

    it('restricts processing to metaCtx.selectedTargets when provided', async () => {
      getCombatContext.mockResolvedValue(baseCombatContext);
      npcRollSuccess();

      await handle(makeAction({}, { selectedTargets: ['Thug 1'] }), makePlayerStats(), campaignName, null, []);

      expect(loggedEntries('save_result').map(e => e.targetName)).toEqual(['Thug 1']);
    });

    it.each([
      ['prefers metaCtx.spellSaveDc', { spellSaveDc: 19 }, 19, true],
      ['falls back to buildSaveDc when metaCtx.spellSaveDc is absent', undefined, 13, false],
    ])('resolves the save DC: %s', async (_label, metaCtx, dc, preferMeta) => {
      getCombatContext.mockResolvedValue(baseCombatContext);
      npcRollSuccess();
      buildSaveDc.mockReturnValue(13);

      const result = await handle(makeAction({}, metaCtx), makePlayerStats(), campaignName, null, []);

      const castLog = loggedEntries('ability_use')[0];
      expect(castLog.description).toBe(`TestCaster casts Sleep! 2 target(s) must make a WIS save (DC ${dc}) or become Incapacitated until the end of their next turn.`);
      expect(result.payload.description).toBe(`Sleep (DC ${dc}): 0 Incapacitated until end of next turn, 2 succeeded.`);
      if (preferMeta) {
        expect(buildSaveDc).not.toHaveBeenCalled();
      } else {
        expect(buildSaveDc).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ name: 'TestCaster' }));
      }
    });
  });

  describe('immunity gate', () => {
    it('auto-succeeds immune NPCs and players with characters passthrough — no roll, no prompt, excluded from staging', async () => {
      getCombatContext.mockResolvedValue({
        creatures: [
          { name: 'Thug 1', type: 'npc', monsterType: 'Humanoid', saveBonuses: { wis: 0 } },
          { name: 'Zombie 1', type: 'npc', monsterType: 'Undead' },
          { name: 'Elf', type: 'player' },
          { name: 'TestCaster', type: 'player', gridX: 5, gridY: 10 },
        ],
      });
      npcRollFail(); // roll 1 — only the non-immune Thug 1 ever rolls
      isSleepImmune.mockImplementation(async (_cn, creature) => creature.name !== 'Thug 1');
      const characters = [{ name: 'Elf', computedStats: { name: 'Elf' } }];

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null, characters);

      // Player targets are consulted with the characters array; immune ones never prompt.
      expect(isSleepImmune).toHaveBeenCalledWith(campaignName, expect.objectContaining({ name: 'Elf' }), characters);
      expect(createSaveListener).not.toHaveBeenCalled();
      expect(diceRoller.rollD20).toHaveBeenCalledTimes(1);

      // Auto-success logs the exact shape with no roll, and rolls nothing into rollback.
      const autoLog = loggedEntries('save_result').find(e => e.targetName === 'Zombie 1');
      expect(autoLog).toMatchObject({
        type: 'save_result',
        characterName: 'TestCaster',
        rollType: 'save-sleep',
        saveDc: 17,
        saveType: 'WIS',
        success: true,
      });
      expect(autoLog.description).toBe("Zombie 1 automatically succeeds on the save against Sleep (doesn't sleep or is immune to Exhaustion).");
      expect(autoLog).not.toHaveProperty('roll');

      expect(addTargetResult).toHaveBeenCalledWith(campaignName, {
        targetName: 'Zombie 1',
        saveResult: 'success',
        roll: null,
        total: null,
        conditions: [],
        appliedDamage: 0,
      });

      // Only the non-immune Thug 1 is staged; both immune targets count as succeeded.
      expect(stageSleepTargets).toHaveBeenCalledTimes(1);
      expect(stageSleepTargets).toHaveBeenCalledWith(campaignName, 'TestCaster', ['Thug 1'], 17);
      expect(result.payload.description).toBe('Sleep (DC 17): 1 Incapacitated until end of next turn, 2 succeeded (2 auto-succeeded).');
    });
  });

  describe('npc saves (inline auto-roll)', () => {
    it.each([
      ['a failed save (roll 1 + bonus 0 < DC)', 0, false, 1],
      ['a boundary total exactly equal to the DC counts as success (1 + 16 = DC 17)', 16, true, 17],
    ])('auto-rolls the NPC WIS save: %s', async (_label, saveBonus, success, total) => {
      getCombatContext.mockResolvedValue({
        creatures: [
          { name: 'Thug 1', type: 'npc', monsterType: 'Humanoid', saveBonuses: { wis: saveBonus } },
          { name: 'TestCaster', type: 'player' },
        ],
      });
      npcRollFail(); // roll 1

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null, []);

      // NPC saves resolve inline — never through a player prompt.
      expect(createSaveListener).not.toHaveBeenCalled();
      const saveLog = loggedEntries('save_result').find(e => e.targetName === 'Thug 1');
      expect(saveLog).toMatchObject({
        success,
        roll: 1,
        total,
        saveBonus,
        saveType: 'WIS',
        saveDc: 17,
      });
      expect(saveLog.description).toBe(success
        ? 'Thug 1 succeeded on its WIS save (DC 17) against Sleep.'
        : 'Thug 1 failed its WIS save (DC 17) against Sleep.');
      const affected = success ? 0 : 1;
      expect(result.payload.description).toBe(`Sleep (DC 17): ${affected} Incapacitated until end of next turn, ${1 - affected} succeeded.`);
    });

    it('stages all failed targets in one call with the real DC and logs Incapacitated per target', async () => {
      getCombatContext.mockResolvedValue(baseCombatContext);
      npcRollFail(); // both non-immune creatures fail

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null, []);

      expect(stageSleepTargets).toHaveBeenCalledTimes(1);
      expect(stageSleepTargets).toHaveBeenCalledWith(campaignName, 'TestCaster', ['Thug 1', 'Zombie 1'], 17);

      const condLogs = loggedEntries('condition').filter(e => e.action === 'applied');
      expect(condLogs.map(e => e.characterName)).toEqual(['Thug 1', 'Zombie 1']);
      expect(condLogs[0]).toMatchObject({ condition: 'Incapacitated', reason: 'Sleep spell', sourceName: 'TestCaster' });
      expect(condLogs[0].note).toBe('Thug 1 falls Incapacitated until the end of its next turn, when it repeats the WIS save (DC 17).');

      expect(addTargetResult).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        targetName: 'Thug 1',
        saveResult: 'failure',
        roll: 1,
        total: 1,
        conditions: ['incapacitated'],
        appliedDamage: 0,
      }));
      expect(result.payload.description).toBe('Sleep (DC 17): 2 Incapacitated until end of next turn, 0 succeeded.');
    });
  });

  describe('player saves (indefinite prompt, no timer)', () => {
    it('prompts player targets with the exact listener shape and stages them on a failed prompt save', async () => {
      getCombatContext.mockResolvedValue({
        creatures: [
          { name: 'PlayerB', type: 'player', saveBonuses: { wis: 2 } },
          { name: 'TestCaster', type: 'player' },
        ],
      });
      createSaveListener.mockReturnValue({
        promptId: 'sleep-prompt',
        promise: Promise.resolve({ success: false, roll: 4, saveBonus: 2, total: 6 }),
      });

      await handle(makeAction(), makePlayerStats(), campaignName, null, []);

      expect(createSaveListener).toHaveBeenCalledWith(campaignName, {
        targetName: 'PlayerB',
        saveType: 'WIS',
        saveDc: 17,
        dcSuccess: 'none',
        disadvantage: false,
        sourceName: 'TestCaster',
        condition: 'Sleep',
      });

      const promptLog = loggedEntries('ability_use').find(e => e.promptId === 'sleep-prompt');
      expect(promptLog.description).toBe('TestCaster casts Sleep! PlayerB must make a WIS save (DC 17) or become Incapacitated.');

      expect(stageSleepTargets).toHaveBeenCalledWith(campaignName, 'TestCaster', ['PlayerB'], 17);

      const failLog = loggedEntries('save_result')[0];
      expect(failLog).toMatchObject({ targetName: 'PlayerB', success: false, roll: 4, total: 6, saveBonus: 2 });
      expect(failLog.description).toBe('PlayerB failed its WIS save (DC 17) against Sleep.');
    });

    it('applies heighten disadvantage to the chosen player target only', async () => {
      getCombatContext.mockResolvedValue({
        creatures: [
          { name: 'PlayerB', type: 'player' },
          { name: 'PlayerC', type: 'player' },
          { name: 'TestCaster', type: 'player' },
        ],
      });
      createSaveListener.mockImplementation((_cn, cfg) => ({
        promptId: `sleep-${cfg.targetName}`,
        promise: Promise.resolve({ success: true, roll: 20, saveBonus: 2, total: 22 }),
      }));

      await handle(makeAction({}, { heightenTarget: 'PlayerB' }), makePlayerStats(), campaignName, null, []);

      const configs = createSaveListener.mock.calls.map(c => c[1]);
      expect(configs.find(c => c.targetName === 'PlayerB').disadvantage).toBe(true);
      expect(configs.find(c => c.targetName === 'PlayerC').disadvantage).toBe(false);
    });
  });

  describe('cast bookkeeping', () => {
    it('stores rollback, announces the cast exactly once, and stages nothing when every target saves', async () => {
      getCombatContext.mockResolvedValue(baseCombatContext);
      npcRollSuccess();

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null, []);

      expect(storeSpellLastAttack).toHaveBeenCalledWith(campaignName, {
        casterName: 'TestCaster',
        spellName: 'Sleep',
        saveType: 'WIS',
        saveDc: 17,
        attackScope: 'aoe',
      });

      const castLogs = loggedEntries('ability_use').filter(e => e.characterName === 'TestCaster' && !e.promptId);
      expect(castLogs).toHaveLength(1);
      expect(castLogs[0].description).toBe('TestCaster casts Sleep! 2 target(s) must make a WIS save (DC 17) or become Incapacitated until the end of their next turn.');

      expect(stageSleepTargets).not.toHaveBeenCalled();
      expect(result.payload.description).toBe('Sleep (DC 17): 0 Incapacitated until end of next turn, 2 succeeded.');
    });
  });

  describe('resilience and naming', () => {
    it('tolerates addEntry rejections during logging', async () => {
      getCombatContext.mockResolvedValue(baseCombatContext);
      npcRollFail();
      addEntry.mockRejectedValue(new Error('log offline'));

      await expect(handle(makeAction(), makePlayerStats(), campaignName, null, [])).resolves.toMatchObject({
        type: 'popup',
        payload: { description: 'Sleep (DC 17): 2 Incapacitated until end of next turn, 0 succeeded.' },
      });
    });

    it('uses action.name throughout when the spell is renamed', async () => {
      getCombatContext.mockResolvedValue({
        creatures: [
          { name: 'Thug 1', type: 'npc', monsterType: 'Humanoid' },
          { name: 'TestCaster', type: 'player' },
        ],
      });
      npcRollFail();

      const result = await handle({ ...makeAction(), name: 'Magical Slumber' }, makePlayerStats(), campaignName, null, []);

      const castLog = loggedEntries('ability_use')[0];
      expect(castLog.abilityName).toBe('Magical Slumber');
      expect(castLog.description).toBe('TestCaster casts Magical Slumber! 1 target(s) must make a WIS save (DC 17) or become Incapacitated until the end of their next turn.');
      const saveLog = loggedEntries('save_result')[0];
      expect(saveLog.description).toBe('Thug 1 failed its WIS save (DC 17) against Magical Slumber.');
      expect(result.payload.name).toBe('Magical Slumber');
      expect(result.payload.description).toBe('Magical Slumber (DC 17): 1 Incapacitated until end of next turn, 0 succeeded.');
    });
  });

  // ── Ruling 5.7 (owner ruling 2026-12-21) — the 2024 GENERAL condition-
  // immunity gate (2024 PHB p.28). Sleep stages Incapacitated (the PHB condition
  // this effect imposes; the later Unconscious escalation rides the turn-end
  // repeat-save lane, foreign). isSleepImmune covers the sleep-specific profile
  // but NOT a 2024 declared Incapacitated immunity, so this gate is ADDITIVE
  // (placed after isSleepImmune). PER-TARGET. A PLAYER target is used so the
  // gate suppression is observable (the createSaveListener prompt lane).
  describe('Ruling 5.7 — 2024 general condition-immunity gate', () => {
    const playerCtx = {
      creatures: [
        { name: 'Goblin', type: 'player' },
        { name: 'TestCaster', type: 'player', gridX: 5, gridY: 10 },
      ],
      players: [{ name: 'TestCaster', gridX: 5, gridY: 10 }],
      placedItems: [],
    };

    beforeEach(() => {
      isConditionImmune2024.mockResolvedValue(false);
    });

    it('a 2024 Incapacitated-immune target AUTOMATICALLY SUCCEEDS — no save prompt, save_result success + null-roll ledger, ZERO staging, counted as auto-succeeded', async () => {
      isConditionImmune2024.mockResolvedValue(true);
      getCombatContext.mockResolvedValue(playerCtx);

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null, [{ name: 'Goblin' }]);

      expect(isConditionImmune2024).toHaveBeenCalledWith({ name: 'Goblin', type: 'player' }, [{ name: 'Goblin' }], 'incapacitated');
      // The sleep-specific gate was consulted first (stayed dark); the 5.7 gate is
      // the enforcing face.
      expect(isSleepImmune).toHaveBeenCalled();
      expect(createSaveListener).not.toHaveBeenCalled();
      expect(addTargetResult).toHaveBeenCalledWith(campaignName, {
        targetName: 'Goblin',
        saveResult: 'success',
        roll: null,
        total: null,
        conditions: [],
        appliedDamage: 0,
      });
      expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        type: 'save_result',
        rollType: 'save-sleep',
        targetName: 'Goblin',
        success: true,
        description: 'Goblin automatically succeeds on the save against Sleep (immune to the Incapacitated condition).',
      }));
      // The suppressed target is never staged (no Incapacitated, no turn-end ladder).
      expect(stageSleepTargets).not.toHaveBeenCalled();
      expect(result.payload.description).toContain('1 auto-succeeded');
    });

    it('FALSIFIER: a NON-immune target takes the normal save (5.7 oracle false → prompt armed)', async () => {
      isConditionImmune2024.mockResolvedValue(false);
      getCombatContext.mockResolvedValue(playerCtx);
      createSaveListener.mockReturnValue({ promptId: 'sleep-prompt', promise: Promise.resolve({ success: true }) });

      await handle(makeAction(), makePlayerStats(), campaignName, null, []);

      expect(isConditionImmune2024).toHaveBeenCalledWith({ name: 'Goblin', type: 'player' }, [], 'incapacitated');
      expect(createSaveListener).toHaveBeenCalled();
    });
  });
});
