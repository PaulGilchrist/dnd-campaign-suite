// @maintained-by-ai 2026-12-11
// fearHandler.handle lane (#1911) — closes the fear pair with
// fearHandler.saveDc.test.js (#1910); PAIR seam map lives in that file's
// header. #1910 runs the REAL buildSaveDc and owns DC derivation, sourcing
// discrimination, and DC propagation-to-sinks. buildSaveDc is STUBBED here —
// this lane owns the rest of handle():
//   • target resolution (caster excluded, survivors prompted in order)
//   • WIS prompt shape (exact-key createSaveListener payload; stub DC is a
//     passthrough, not a derivation pin) + dead heightenTarget byte inert
//     (B7-A #30/S268)
//   • frightened condition write (lowercase dedupe + append, exact array)
//   • te producer 'fear_end_on_los' full shape incl. duration:'concentration'
//     via writeTargetEffectsBucket (MOCKED — the bucket writer's own
//     contract lives in combat/conditions/targetEffectsBucket.test.js; te.dc
//     VALUE derivation is #1910)
//   • storeSpellLastAttack record, caster concentration registration,
//     combatSummary persistence, combat-summary-updated dispatch
//   • concentration BACKSTOP expiry: real clauseDurationClock parses the
//     authored 'Up to 1 minute' at cast time → {rounds: 10, until: 'combat'}
//     (owner duration law — pin the law through the real parser, not a stub)
//   • save-outcome sinks (addTargetResult, save_result/condition/ability_use
//     log entries) — full own-composition strings
//   • popup summaries (affected branch full-string pin + action-name pin),
//     no-combat early return, addEntry-reject catch sites (all three, one
//     full-rejection test)
// Turn-based only: no timers here or in the handler (conditions expire via
// addExpiration round seams). Liveness: registered at automation/index.js
// (`fear: handleFear`), dispatched from type:'fear' in both spells.json.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// ── Mocks BEFORE imports ───────────────────────────────────────

vi.mock('../../common/savePrompt.js', () => ({
  buildSaveDc: vi.fn(),
  createSaveListener: vi.fn(),
}));

vi.mock('../../common/damageRollback.js', () => ({
  storeSpellLastAttack: vi.fn(),
  addTargetResult: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
  addExpiration: vi.fn(),
}));

vi.mock('../../../combat/concentration/concentrationService.js', () => ({
  addConcentration: vi.fn(),
  breakConcentration: vi.fn(),
}));

vi.mock('../../../combat/conditions/targetEffectsBucket.js', () => ({
  writeTargetEffectsBucket: vi.fn(),
}));

vi.mock('../../../ui/storage.js', () => ({
  default: { set: vi.fn(() => Promise.resolve()) },
}));

// Ruling 5.7 (owner ruling 2026-12-21) — the 2024 GENERAL condition-immunity
// oracle (isConditionImmune2024) mocked wholesale: this file owns the handler's
// CONSULTATION of the per-target gate, not the oracle's faces (charmImmunity.test.js
// owns those). importActual-spread keeps every other export real (the #990 /
// DURABLE-INFRA discipline); the false default keeps every pre-existing pin
// byte-identical (the gate stays dark unless a test resolves it true).
vi.mock('../../../rules/features/charmImmunity.js', async (importOriginal) => ({
  ...(await importOriginal()),
  isConditionImmune2024: vi.fn(() => Promise.resolve(false)),
}));

// ── Imports ────────────────────────────────────────────────────

import { handle } from './fearHandler.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { buildSaveDc, createSaveListener } from '../../common/savePrompt.js';
import { storeSpellLastAttack, addTargetResult } from '../../common/damageRollback.js';
import { addEntry } from '../../../ui/logService.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { addConcentration } from '../../../combat/concentration/concentrationService.js';
import { writeTargetEffectsBucket } from '../../../combat/conditions/targetEffectsBucket.js';
import storage from '../../../ui/storage.js';
import { isConditionImmune2024 } from '../../../rules/features/charmImmunity.js';

// ── Helpers ────────────────────────────────────────────────────

const campaignName = 'test-campaign';
const casterName = 'TestCaster';
// Stub DC — pure passthrough here; real derivation is #1910's lane.
const STUB_DC = 13;

function makePlayerStats(overrides = {}) {
  return {
    name: casterName,
    level: 10,
    proficiency: 4,
    abilities: [{ name: 'Charisma', bonus: 3 }],
    ...overrides,
  };
}

function makeAction(automation = {}) {
  return {
    name: 'Fear',
    automation: {
      type: 'fear',
      ...automation,
    },
  };
}

function makeCombatContext(...names) {
  return {
    creatures: names.map(name => ({ name })),
    players: [{ name: casterName }],
    placedItems: [],
  };
}

// Stub the pre-flight: combat context + stubbed buildSaveDc + per-target
// save outcome decided by prompt config (order-independent).
function stubCast(ctx, saveOutcome = () => false) {
  getCombatContext.mockResolvedValue(ctx);
  buildSaveDc.mockReturnValue(STUB_DC);
  createSaveListener.mockImplementation((_campaign, cfg) => ({
    promptId: 'fear-prompt',
    promise: Promise.resolve({
      success: saveOutcome(cfg.targetName),
      roll: 8,
      total: saveOutcome(cfg.targetName) ? 18 : 5,
    }),
  }));
}

const savedAll = () => true;
const failedAll = () => false;

// Exact fear_end_on_los row the handler must produce for a failed target.
const fearTe = target => ({
  target,
  effect: 'fear_end_on_los',
  source: casterName,
  condition: 'frightened',
  dc: STUB_DC,
  duration: 'concentration',
});

// ── Tests ──────────────────────────────────────────────────────

describe('fearHandler.handle', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Default runtime reads are empty; keyed by the runtime key (2nd arg).
    getRuntimeValue.mockImplementation(() => []);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('when no combat context exists', () => {
    it.each([
      ['null context', null],
      ['empty creatures', { creatures: [] }],
    ])('returns no-effect popup and touches no state: %s', async (_label, ctx) => {
      getCombatContext.mockResolvedValue(ctx);

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Fear',
          description: 'No creatures in combat. Fear has no effect.',
        },
      });
      // Early return happens before concentration/rollback/prompt setup.
      expect(addConcentration).not.toHaveBeenCalled();
      expect(storage.set).not.toHaveBeenCalled();
      expect(storeSpellLastAttack).not.toHaveBeenCalled();
      expect(createSaveListener).not.toHaveBeenCalled();
      expect(addEntry).not.toHaveBeenCalled();
      expect(setRuntimeValue).not.toHaveBeenCalled();
    });
  });

  describe('save prompts', () => {
    it('prompts every non-caster creature once, in context order, with the exact WIS/frightened shape; dead heightenTarget byte never reaches the prompts', async () => {
      const action = { ...makeAction(), metaCtx: { heightenTarget: 'Orc' } };
      const ctx = makeCombatContext('Goblin', 'Orc', casterName);
      stubCast(ctx, failedAll);

      await handle(action, makePlayerStats(), campaignName, null);

      expect(buildSaveDc).toHaveBeenCalledWith(action.automation, expect.objectContaining({ name: casterName }));
      expect(createSaveListener).toHaveBeenCalledTimes(2);
      expect(createSaveListener.mock.calls.map(c => [c[0], c[1].targetName]))
        .toEqual([[campaignName, 'Goblin'], [campaignName, 'Orc']]);
      // B7-A #30 (S268 family sweep): the metaCtx.heightenTarget disadvantage read
      // was DELETED as dead — the lane's producer (handleGenericAutomation) forwards
      // the cast-flow metaCtx, which never carries heightenTarget — so BOTH prompts
      // carry the identical exact config with NO disadvantage key, even when this
      // fixture stamps the dead byte.
      const promptFor = name => createSaveListener.mock.calls.find(c => c[1].targetName === name)[1];
      expect(promptFor('Goblin')).toEqual({
        targetName: 'Goblin',
        saveType: 'WIS',
        saveDc: STUB_DC,
        dcSuccess: 'none',
        condition: 'frightened',
      });
      expect(promptFor('Orc')).toEqual({
        targetName: 'Orc',
        saveType: 'WIS',
        saveDc: STUB_DC,
        dcSuccess: 'none',
        condition: 'frightened',
      });
    });

    it('falls back to an empty automation object when the action has none', async () => {
      const ps = makePlayerStats();
      const ctx = makeCombatContext('Goblin');
      stubCast(ctx, failedAll);

      await handle({ name: 'Fear' }, ps, campaignName, null);

      expect(buildSaveDc).toHaveBeenCalledWith({}, ps);
      expect(createSaveListener).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        saveType: 'WIS',
        saveDc: STUB_DC,
      }));
    });
  });

  describe('caster concentration and rollback registration', () => {
    it('registers caster concentration, persists combatSummary, and dispatches combat-summary-updated once', async () => {
      const ctx = makeCombatContext('Goblin', casterName);
      stubCast(ctx, failedAll);
      const dispatchSpy = vi.spyOn(window, 'dispatchEvent');

      await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(addConcentration).toHaveBeenCalledWith(ctx, casterName, 'Fear', STUB_DC);
      expect(storage.set).toHaveBeenCalledWith('combatSummary', ctx, campaignName);
      expect(dispatchSpy).toHaveBeenCalledTimes(1);
      expect(dispatchSpy.mock.calls[0][0].type).toBe('combat-summary-updated');
    });

    it('records the AoE spell last-attack for rollback', async () => {
      const ctx = makeCombatContext('Goblin');
      stubCast(ctx, failedAll);

      await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(storeSpellLastAttack).toHaveBeenCalledWith(campaignName, {
        casterName,
        spellName: 'Fear',
        saveType: 'WIS',
        saveDc: STUB_DC,
        attackScope: 'aoe',
      });
    });
  });

  describe('log entries on cast', () => {
    it('posts one exact ability_use entry per target with the promptId link', async () => {
      const ctx = makeCombatContext('Goblin', 'Orc');
      stubCast(ctx, failedAll);

      await handle(makeAction(), makePlayerStats(), campaignName, null);

      const abilityEntries = addEntry.mock.calls.filter(c => c[1].type === 'ability_use');
      expect(abilityEntries.length).toBe(2);
      expect(abilityEntries.map(c => c[1])).toEqual([
        {
          type: 'ability_use',
          characterName: casterName,
          abilityName: 'Fear',
          description: `${casterName} casts Fear! Goblin must make a WIS save (DC ${STUB_DC}) or drop what it's holding and become Frightened.`,
          promptId: 'fear-prompt',
        },
        {
          type: 'ability_use',
          characterName: casterName,
          abilityName: 'Fear',
          description: `${casterName} casts Fear! Orc must make a WIS save (DC ${STUB_DC}) or drop what it's holding and become Frightened.`,
          promptId: 'fear-prompt',
        },
      ]);
    });
  });

  describe('on successful save', () => {
    it('records a clean rollback result and an exact save_result entry, and writes no conditions, te, or expirations', async () => {
      const ctx = makeCombatContext('Goblin');
      stubCast(ctx, savedAll);

      await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(addTargetResult).toHaveBeenCalledWith(campaignName, {
        targetName: 'Goblin',
        saveResult: 'success',
        roll: 8,
        total: 18,
        conditions: [],
        appliedDamage: 0,
      });
      const saveEntries = addEntry.mock.calls.filter(c => c[1].type === 'save_result');
      expect(saveEntries.map(c => c[1])).toEqual([{
        type: 'save_result',
        characterName: casterName,
        rollType: 'save-fear',
        targetName: 'Goblin',
        saveDc: STUB_DC,
        saveType: 'WIS',
        success: true,
        description: 'Goblin succeeded on WIS save against Fear.',
      }]);
      expect(setRuntimeValue).not.toHaveBeenCalled();
      expect(writeTargetEffectsBucket).not.toHaveBeenCalled();
      expect(addExpiration).not.toHaveBeenCalled();
    });
  });

  describe('on failed save', () => {
    it('appends frightened with lowercase dedupe, records the failure in rollback, and arms the concentration backstop expiry', async () => {
      const ctx = makeCombatContext('Goblin');
      stubCast(ctx, failedAll);
      getRuntimeValue.mockImplementation((_characterKey, runtimeKey) =>
        (runtimeKey === 'activeConditions' ? ['frightened', 'Stunned'] : []));

      await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(setRuntimeValue).toHaveBeenCalledWith(
        'Goblin', 'activeConditions', ['Stunned', 'frightened'], campaignName,
      );
      expect(addTargetResult).toHaveBeenCalledWith(campaignName, {
        targetName: 'Goblin',
        saveResult: 'failure',
        roll: 8,
        total: 5,
        conditions: ['frightened'],
        appliedDamage: 0,
      });
      // Backstop: authored 'Up to 1 minute' parsed at cast time by the REAL
      // clauseDurationClock → owner duration law (1 round = 6s ⇒ 10 rounds,
      // 'combat' sweep class). Concentration remains the primary ender.
      expect(addExpiration).toHaveBeenCalledWith({
        attackerName: casterName,
        targetName: 'Goblin',
        effects: [{ type: 'condition', condition: 'frightened' }],
        campaignName,
        rounds: 10,
        until: 'combat',
      });
    });

    it('posts an exact condition log entry with the dash-and-drop note', async () => {
      const ctx = makeCombatContext('Goblin');
      stubCast(ctx, failedAll);

      await handle(makeAction(), makePlayerStats(), campaignName, null);

      const conditionEntries = addEntry.mock.calls.filter(c => c[1].type === 'condition');
      expect(conditionEntries.map(c => c[1])).toEqual([{
        type: 'condition',
        action: 'applied',
        characterName: 'Goblin',
        condition: 'Frightened',
        reason: 'Fear spell',
        note: 'Goblin drops what it was holding, becomes Frightened, and must take the Dash action to move away from TestCaster on each of its turns.',
        timestamp: expect.any(Number),
      }]);
    });

    it('pushes the exact fear_end_on_los te row for a newly failed target', async () => {
      const ctx = makeCombatContext('Goblin');
      stubCast(ctx, failedAll);

      await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(writeTargetEffectsBucket).toHaveBeenCalledWith([fearTe('Goblin')], campaignName);
    });

    it('replaces the same-target fear te in place, leaving other targets untouched', async () => {
      const ctx = makeCombatContext('Goblin');
      stubCast(ctx, failedAll);
      const staleGoblinTe = { target: 'Goblin', effect: 'fear_end_on_los', source: 'OldCaster', condition: 'frightened', dc: 12, duration: '1 minute' };
      const orcTe = { target: 'Orc', effect: 'fear_end_on_los', source: 'OldCaster', condition: 'frightened', dc: 12, duration: '1 minute' };
      getRuntimeValue.mockImplementation((_characterKey, runtimeKey) =>
        (runtimeKey === 'targetEffects' ? [staleGoblinTe, orcTe] : []));

      await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(writeTargetEffectsBucket).toHaveBeenCalledWith([fearTe('Goblin'), orcTe], campaignName);
    });
  });

  describe('summary popup', () => {
    it('full-string pin: affected branch (mixed fail/save) with per-target results, saved count, and LOS repeat-save rule', async () => {
      const ctx = makeCombatContext('Goblin', 'Orc');
      stubCast(ctx, (targetName) => targetName === 'Orc');

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(result.payload).toEqual({
        type: 'automation_info',
        name: 'Fear',
        description: `Fear affects 1 creature(s). Goblin drops what it's holding and is Frightened. 1 creature(s) saved. Affected creatures drop what they're holding, are Frightened, and must use the Dash action to move away on each of their turns. An affected creature can repeat the save if it ends its turn without line of sight to you.`,
      });
    });

    it('uses the action name (not the spell text) in the popup payload', async () => {
      const ctx = makeCombatContext('Goblin');
      stubCast(ctx, failedAll);

      const result = await handle(
        { name: 'Terror', automation: { type: 'fear' } },
        makePlayerStats(),
        campaignName,
        null,
      );

      expect(result.type).toBe('popup');
      expect(result.payload.name).toBe('Terror');
    });
  });

  describe('when every creature in combat is the caster', () => {
    it('skips prompts and logging entirely but still registers concentration', async () => {
      const ctx = makeCombatContext(casterName);
      stubCast(ctx);

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(createSaveListener).not.toHaveBeenCalled();
      expect(addEntry).not.toHaveBeenCalled();
      expect(setRuntimeValue).not.toHaveBeenCalled();
      expect(addExpiration).not.toHaveBeenCalled();
      expect(addConcentration).toHaveBeenCalledTimes(1);
      expect(result.payload.description).toBe('No creatures affected by Fear. 0 creature(s) saved.');
    });
  });

  describe('when addEntry rejects', () => {
    it('catches every log rejection (all three call sites) without crashing the cast', async () => {
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => { });
      const ctx = makeCombatContext('Goblin', 'Orc');
      stubCast(ctx, (targetName) => targetName === 'Orc');
      // Every entry rejects: 2× ability_use + 1× condition (Goblin fails) +
      // 1× save_result (Orc saves) — each site's .catch must contain it.
      addEntry.mockRejectedValue(new Error('log error'));

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(result.type).toBe('popup');
      expect(addTargetResult).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        targetName: 'Goblin',
        saveResult: 'failure',
      }));
      expect(addTargetResult).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        targetName: 'Orc',
        saveResult: 'success',
      }));
      expect(setRuntimeValue).toHaveBeenCalledWith('Goblin', 'activeConditions', ['frightened'], campaignName);
      expect(consoleSpy).toHaveBeenCalledTimes(4);
      expect(consoleSpy).toHaveBeenCalledWith('[fear] Error:', expect.any(Error));
    });
  });

  // ── Ruling 5.7 (owner ruling 2026-12-21) — the 2024 GENERAL condition-
  // immunity gate (2024 PHB p.28). Fear carries NO per-spell immunity clause in
  // either edition, so the 2024 gate STANDS ALONE. PER-TARGET: a mixed-immunity
  // face skips only the immune targets.
  describe('Ruling 5.7 — 2024 general condition-immunity gate', () => {
    beforeEach(() => {
      isConditionImmune2024.mockResolvedValue(false);
    });

    it('a 2024 Frightened-immune target AUTOMATICALLY SUCCEEDS — no save prompt, save_result success + null-roll ledger, ZERO frightened writes, counts as saved', async () => {
      isConditionImmune2024.mockResolvedValue(true);
      const ctx = makeCombatContext('Goblin', casterName);
      stubCast(ctx, failedAll);

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null, [{ name: 'Goblin' }]);

      // The oracle is consulted PER-TARGET with the cs row + roster + the condition.
      expect(isConditionImmune2024).toHaveBeenCalledWith({ name: 'Goblin' }, [{ name: 'Goblin' }], 'frightened');
      // No save prompt is armed for an immune target.
      expect(createSaveListener).not.toHaveBeenCalled();
      // Auto-success ledger (roll/total null — no roll occurred).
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
        rollType: 'save-fear',
        targetName: 'Goblin',
        success: true,
        description: 'Goblin automatically succeeds on the save against Fear (immune to the Frightened condition).',
      }));
      // ZERO frightened condition write, NO expiration.
      expect(setRuntimeValue).not.toHaveBeenCalled();
      expect(addExpiration).not.toHaveBeenCalled();
      // The immune target counts as saved in the summary.
      expect(result.payload.description).toContain('1 creature(s) saved');
    });

    it('FALSIFIER: a NON-immune target takes the normal save (oracle false → prompt armed, frightened on fail)', async () => {
      const ctx = makeCombatContext('Goblin', casterName);
      stubCast(ctx, failedAll);
      getRuntimeValue.mockReturnValue([]);

      await handle(makeAction(), makePlayerStats(), campaignName, null, []);

      expect(isConditionImmune2024).toHaveBeenCalledWith({ name: 'Goblin' }, [], 'frightened');
      expect(createSaveListener).toHaveBeenCalled();
      expect(setRuntimeValue).toHaveBeenCalledWith('Goblin', 'activeConditions', ['frightened'], campaignName);
    });
  });
});