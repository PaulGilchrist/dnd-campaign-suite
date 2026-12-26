// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-10
// Deterministic unit tests for heroesFeastHandler: stable contracts (popup payload shape,
// runtime-store keys, expiration registration, log entry shape). Mocks are keyed by
// (name, key) — not call order — so internal call-order churn does not break this file.
// Disk-byte-flip legs (G12c-5=A math, G5 W2=A clock) prove NO hardcoded defaults: flip
// the fixture byte, the behavior follows. Sweep-seam drain semantics are owned by
// expirationQueue.test.js — asserted here only as the armed row's shape.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// ── Mocks BEFORE imports ───────────────────────────────────────

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
  setRuntimeObject: vi.fn(),
  getAllStoreKeys: vi.fn(() => []),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
  addExpiration: vi.fn(),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}));

vi.mock('../../../combat/automation/automationExpressions.js', () => ({
  evaluateAutoExpression: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

// ── Imports ────────────────────────────────────────────────────

import { handle, applyHeroesFeast } from './heroesFeastHandler.js';
import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as expirations from '../../../rules/effects/expirations.js';
import * as damageUtils from '../../../rules/combat/damageUtils.js';
import * as automationExpressions from '../../../combat/automation/automationExpressions.js';
import * as logPoster from '../../../ui/logService.js';

// ── Helpers ────────────────────────────────────────────────────

const campaignName = 'TestCampaign';

function makePlayerStats(overrides = {}) {
  return {
    name: 'TestHero',
    ...overrides,
  };
}

function makeAction(overrides = {}) {
  const { automation: automationOverrides, ...rest } = overrides;
  return {
    name: "Heroes' Feast",
    // BATCH-D (lane G12d, G12c-5=A): automation fixture = VERBATIM disk row
    // (public/data/spells.json + public/data/2024/spells.json, index
    // "heroes-feast"): { type, range, maxTargets: 12,
    // hpMaxIncreaseExpression: '2d10', slotLevel: 6 }. The handler math is
    // now DISK-AUTHORED — flip the fixture bytes, the math follows.
    automation: {
      type: 'heroes_feast',
      range: 'Self',
      maxTargets: 12,
      hpMaxIncreaseExpression: '2d10',
      slotLevel: 6,
      ...automationOverrides,
    },
    // G5 (W2=A): the handler reads the DISK duration byte off action.spell —
    // verbatim from public/data/spells.json + 2024/spells.json ("heroes-feast"
    // row, "duration": "24_hours" after the sanctioned cold-disk edit).
    spell: { name: "Heroes' Feast", duration: '24_hours' },
    ...rest,
  };
}

// Key-addressed runtime store mock: resilient to handler-internal call-order changes.
function mockRuntimeState(store = {}) {
  runtimeState.getRuntimeValue.mockImplementation((name, key) => store[key]);
}

function buffsWrites() {
  return runtimeState.setRuntimeValue.mock.calls.filter(
    (call) => call[1] === 'activeBuffs'
  );
}

const FEAST_BUFF_ENTRY = {
  name: "Heroes' Feast",
  effect: 'heroes_feast',
  duration: '24_hours',
  sourceCharacter: 'TestHero',
  resistanceTypes: ['Poison'],
  conditionImmunity: ['Frightened', 'Poisoned'],
};

// ── Tests ──────────────────────────────────────────────────────

describe("heroesFeastHandler", () => {
  let consoleError;

  beforeEach(() => {
    vi.clearAllMocks();
    // Restore the resolved-addEntry implementation so a rejection mocked by an
    // earlier test cannot leak its "[heroesFeast] Error:" log into later tests.
    logPoster.addEntry.mockImplementation(() => Promise.resolve());
    mockRuntimeState({ currentHitPoints: 30 });
    consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    consoleError.mockRestore();
  });

  describe('handle', () => {
    it('should return target-selection popup for all combat creatures', async () => {
      const action = makeAction();
      damageUtils.getCombatContext.mockResolvedValue({
        creatures: [{ name: 'TestHero' }, { name: 'Goblin1' }, { name: 'Goblin2' }],
      });
      automationExpressions.evaluateAutoExpression.mockReturnValue(11);

      const result = await handle(action, makePlayerStats(), campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('heroes_feast_target_selection');
      expect(result.payload.name).toBe(action.name);
      expect(result.payload.creatureTargets).toEqual(['TestHero', 'Goblin1', 'Goblin2']);
      expect(result.payload.maxTargets).toBe(12);
      expect(result.payload.hpIncrease).toBe(11);
      expect(result.payload.duration).toBe('24_hours');
      expect(result.payload.automation).toEqual(action.automation);
    });

    it('should return info popup when no combat context exists', async () => {
      const action = makeAction();
      damageUtils.getCombatContext.mockResolvedValue(null);

      const result = await handle(action, makePlayerStats(), campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.name).toBe(action.name);
      expect(result.payload.description).toContain('No combat context found');
      expect(result.payload.description).toContain(action.name);
    });

    it.each([
      ['paid slot level wins over the disk byte', { spellSlotLevel: 7 }, '2d10', 7],
      ['disk slotLevel byte is the default authority', {}, '2d10', 6],
      ['flipped disk slotLevel byte flows to the evaluator', { automation: { slotLevel: 5 } }, '2d10', 5],
      ['flipped disk expression byte flows to the evaluator', { automation: { hpMaxIncreaseExpression: '4d4' } }, '4d4', 6],
    ])('evaluator gets the disk expression and resolved slot level: %s', async (_label, actionOverrides, expectedExpr, expectedLevel) => {
      damageUtils.getCombatContext.mockResolvedValue({ creatures: [{ name: 'Enemy' }] });
      automationExpressions.evaluateAutoExpression.mockReturnValue(11);

      const result = await handle(makeAction(actionOverrides), makePlayerStats(), campaignName, null);

      const call = automationExpressions.evaluateAutoExpression.mock.calls[0];
      expect(call[0]).toBe(expectedExpr);
      expect(call[1]).toEqual({ level: expectedLevel, proficiency: 0 });
      expect(result.payload.hpIncrease).toBe(11);
      // A present slot byte must never trip the "No slot level" loud path.
      expect(consoleError).not.toHaveBeenCalledWith(expect.stringContaining('No slot level'));
    });

    it.each([
      ['zero', 0],
      ['non-number', 'not a number'],
    ])('should default hpIncrease to 11 for %s expression result', async (_label, value) => {
      damageUtils.getCombatContext.mockResolvedValue({ creatures: [{ name: 'Enemy' }] });
      automationExpressions.evaluateAutoExpression.mockReturnValue(value);

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(result.payload.hpIncrease).toBe(11);
    });

    it('BATCH-D flip: absent automation row is LOUD for every missing byte — maxTargets undefined, hpIncrease 0 (no fabricated 12/2d10)', async () => {
      damageUtils.getCombatContext.mockResolvedValue({ creatures: [{ name: 'Enemy' }] });
      automationExpressions.evaluateAutoExpression.mockReturnValue(11);

      const result = await handle(
        { name: "Heroes' Feast" },
        makePlayerStats(),
        campaignName,
        null
      );

      // G12c-5=A (lane G12d): the old `|| 12` default is DEAD — both disk
      // rows author maxTargets: 12, absent passes through un-fabricated and
      // LOUD; with no hpMaxIncreaseExpression byte the evaluator never runs
      // and the bump is 0 (MA-1215).
      expect(result.payload.maxTargets).toBeUndefined();
      expect(result.payload.hpIncrease).toBe(0);
      expect(result.payload.automation).toEqual({});
      expect(automationExpressions.evaluateAutoExpression).not.toHaveBeenCalled();
      expect(consoleError).toHaveBeenCalledWith(expect.stringContaining('maxTargets'));
      expect(consoleError).toHaveBeenCalledWith(expect.stringContaining('hpMaxIncreaseExpression'));
      expect(consoleError).toHaveBeenCalledWith(expect.stringContaining('slotLevel'));
    });
  });

  describe('applyHeroesFeast', () => {
    it('should return null when targetNames is empty, null, or not an array', async () => {
      const ps = makePlayerStats();
      const action = makeAction();

      expect(await applyHeroesFeast(action, ps, campaignName, null, [])).toBeNull();
      expect(await applyHeroesFeast(action, ps, campaignName, null, null)).toBeNull();
      expect(await applyHeroesFeast(action, ps, campaignName, null, 'Goblin')).toBeNull();
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
    });

    it('should apply buff to a single target with correct runtime values', async () => {
      mockRuntimeState({ heroesFeastHpMaxIncrease: 0, currentHitPoints: 30 });
      automationExpressions.evaluateAutoExpression.mockReturnValue(15);

      const result = await applyHeroesFeast(
        makeAction(),
        makePlayerStats(),
        campaignName,
        null,
        ['Goblin1']
      );

      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.description).toContain('1 target(s)');
      expect(result.payload.description).toContain('+15 HP maximum');
      expect(result.payload.description).toContain('Poison resistance');
      expect(result.payload.description).toContain('Immunity to Frightened and Poisoned');

      expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
        'Goblin1',
        'heroesFeastHpMaxIncrease',
        15,
        campaignName
      );
      expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
        'Goblin1',
        'currentHitPoints',
        45,
        campaignName
      );
    });

    it('should stack heroesFeastHpMaxIncrease when previously applied', async () => {
      mockRuntimeState({ heroesFeastHpMaxIncrease: 10, currentHitPoints: 40 });
      automationExpressions.evaluateAutoExpression.mockReturnValue(15);

      await applyHeroesFeast(makeAction(), makePlayerStats(), campaignName, null, ['Goblin1']);

      expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
        'Goblin1',
        'heroesFeastHpMaxIncrease',
        25,
        campaignName
      );
    });

    it('should skip currentHitPoints update when stored value is null', async () => {
      mockRuntimeState({ heroesFeastHpMaxIncrease: 0, currentHitPoints: null });
      automationExpressions.evaluateAutoExpression.mockReturnValue(15);

      await applyHeroesFeast(makeAction(), makePlayerStats(), campaignName, null, ['Goblin1']);

      const currentHpCalls = runtimeState.setRuntimeValue.mock.calls.filter(
        (call) => call[1] === 'currentHitPoints'
      );
      expect(currentHpCalls.length).toBe(0);
    });

    it('should arm the remove_heroes_feast_buff expiration from the disk duration byte (day-scale: 14,400 rounds, longRest-only sweep)', async () => {
      automationExpressions.evaluateAutoExpression.mockReturnValue(15);

      await applyHeroesFeast(makeAction(), makePlayerStats(), campaignName, null, ['Goblin1']);

      // LANE G5 (owner ruling W2=A 2026-11-30): the clock is DERIVED from the
      // disk byte (action.spell.duration '24_hours') via the canonical parser
      // — FINITE 14,400 rounds + until:'longRest' (ONLY a long rest sweeps it
      // early; initiative rolls and short rests never touch it, or maturity,
      // whichever hits first). Sweep-seam drain semantics are owned by
      // expirationQueue.test.js — only the armed row's shape is asserted here.
      expect(expirations.addExpiration).toHaveBeenCalledWith({
        attackerName: 'TestHero',
        targetName: 'Goblin1',
        effects: [
          {
            type: 'remove_heroes_feast_buff',
            buffName: "Heroes' Feast",
            hpKey: 'heroesFeastHpMaxIncrease',
          },
        ],
        campaignName,
        rounds: 14400,
        until: 'longRest',
      });
    });

    it('should add the activeBuffs entry once, never duplicate an existing feast, and treat corrupt activeBuffs as empty', async () => {
      automationExpressions.evaluateAutoExpression.mockReturnValue(15);

      // Fresh target (activeBuffs absent): exactly one buffs write, full entry.
      await applyHeroesFeast(makeAction(), makePlayerStats(), campaignName, null, ['Goblin1']);
      expect(buffsWrites()).toEqual([['Goblin1', 'activeBuffs', [FEAST_BUFF_ENTRY], campaignName]]);

      // Second cast on a target that already has the feast: no additional write.
      mockRuntimeState({ heroesFeastHpMaxIncrease: 15, currentHitPoints: 45, activeBuffs: [FEAST_BUFF_ENTRY] });
      await applyHeroesFeast(makeAction(), makePlayerStats(), campaignName, null, ['Goblin1']);
      expect(buffsWrites().length).toBe(1);

      // Corrupt (non-array) activeBuffs is treated as empty — a fresh entry is written.
      mockRuntimeState({ heroesFeastHpMaxIncrease: 0, currentHitPoints: 30, activeBuffs: 'invalid-buffs-data' });
      await applyHeroesFeast(makeAction(), makePlayerStats(), campaignName, null, ['Goblin1']);
      expect(buffsWrites().length).toBe(2);
      expect(buffsWrites()[1]).toEqual(['Goblin1', 'activeBuffs', [FEAST_BUFF_ENTRY], campaignName]);
    });

    it('should apply buff to each of multiple targets and log one hp_change per target', async () => {
      automationExpressions.evaluateAutoExpression.mockReturnValue(15);

      const result = await applyHeroesFeast(
        makeAction(),
        makePlayerStats({ name: 'Caster' }),
        campaignName,
        null,
        ['Goblin1', 'Goblin2']
      );

      expect(result.payload.description).toContain('2 target(s)');
      expect(result.payload.description).toContain('+15 HP maximum');

      for (const targetName of ['Goblin1', 'Goblin2']) {
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
          targetName,
          'heroesFeastHpMaxIncrease',
          15,
          campaignName
        );
        expect(logPoster.addEntry).toHaveBeenCalledWith(campaignName, {
          type: 'hp_change',
          targetName,
          delta: 15,
          isHealing: true,
          sourceName: 'Caster',
          note: "Heroes' Feast (+15 HP max)",
        });
      }

      const writes = buffsWrites();
      expect(writes.length).toBe(2);
      expect(writes.map((call) => call[0])).toEqual(['Goblin1', 'Goblin2']);
      // Each target's entry records the caster as sourceCharacter.
      expect(writes.every((call) => call[2][0].sourceCharacter === 'Caster')).toBe(true);
    });

    it('should interpolate action.name into popup description and log note', async () => {
      automationExpressions.evaluateAutoExpression.mockReturnValue(10);

      const result = await applyHeroesFeast(
        makeAction({ name: 'Custom Feast Spell' }),
        makePlayerStats(),
        campaignName,
        null,
        ['Goblin1']
      );

      expect(result.payload.description).toContain('Custom Feast Spell');
      expect(logPoster.addEntry).toHaveBeenCalledWith(campaignName, {
        type: 'hp_change',
        targetName: 'Goblin1',
        delta: 10,
        isHealing: true,
        sourceName: 'TestHero',
        note: 'Custom Feast Spell (+10 HP max)',
      });
    });

    it('should not crash when addEntry rejects', async () => {
      automationExpressions.evaluateAutoExpression.mockReturnValue(15);
      logPoster.addEntry.mockRejectedValue(new Error('log write failed'));

      const result = await applyHeroesFeast(
        makeAction(),
        makePlayerStats(),
        campaignName,
        null,
        ['Goblin1']
      );

      expect(result).toBeDefined();
      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
    });

    it('confirmation lane: the forwarded disk row drives the bump — flipped expression byte flips the written HP maximum', async () => {
      mockRuntimeState({ heroesFeastHpMaxIncrease: 0, currentHitPoints: 30 });
      automationExpressions.evaluateAutoExpression.mockReturnValue(14);

      const result = await applyHeroesFeast(
        makeAction({ automation: { hpMaxIncreaseExpression: '4d4' } }),
        makePlayerStats(),
        campaignName,
        null,
        ['Goblin1']
      );

      expect(automationExpressions.evaluateAutoExpression.mock.calls[0][0]).toBe('4d4');
      expect(result.payload.description).toContain('+14 HP maximum');
      expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
        'Goblin1', 'heroesFeastHpMaxIncrease', 14, campaignName
      );
    });

    it('applyHeroesFeast with no expression byte is LOUD and writes NO bump', async () => {
      mockRuntimeState({ heroesFeastHpMaxIncrease: 0, currentHitPoints: 30 });

      const result = await applyHeroesFeast(
        makeAction({ automation: { hpMaxIncreaseExpression: undefined, slotLevel: undefined } }),
        makePlayerStats(),
        campaignName,
        null,
        ['Goblin1']
      );

      expect(consoleError).toHaveBeenCalledWith(expect.stringContaining('hpMaxIncreaseExpression'));
      expect(automationExpressions.evaluateAutoExpression).not.toHaveBeenCalled();
      expect(result.payload.description).toContain('+0 HP maximum');
      expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
        'Goblin1', 'heroesFeastHpMaxIncrease', 0, campaignName
      );
    });

    it.each([
      ['24_hours', 14400, 'longRest'],
      ['1_hour', 600, 'rest'],
      ['10_minutes', 100, 'combat'],
    ])('fixture duration byte %s derives clock {rounds:%s, until:%s}', async (byte, rounds, until) => {
      automationExpressions.evaluateAutoExpression.mockReturnValue(15);

      await applyHeroesFeast(
        makeAction({ spell: { name: "Heroes' Feast", duration: byte } }),
        makePlayerStats(),
        campaignName,
        null,
        ['Goblin1']
      );

      expect(expirations.addExpiration).toHaveBeenCalledWith(expect.objectContaining({
        targetName: 'Goblin1',
        rounds,
        until,
      }));
      expect(consoleError).not.toHaveBeenCalledWith(expect.stringContaining('Disk duration byte'));
    });

    it.each([
      ['garbage duration byte', { name: "Heroes' Feast", duration: 'who-knows' }, 'who-knows'],
      ['missing spell row', undefined, 'undefined'],
    ])('%s is LOUD and arms NO clock (addExpiration never called)', async (_label, spell, expectedInError) => {
      automationExpressions.evaluateAutoExpression.mockReturnValue(15);

      const result = await applyHeroesFeast(
        makeAction({ spell }),
        makePlayerStats(),
        campaignName,
        null,
        ['Goblin1']
      );

      expect(result.type).toBe('popup');
      expect(expirations.addExpiration).not.toHaveBeenCalled();
      expect(consoleError).toHaveBeenCalledWith(
        expect.stringContaining(expectedInError)
      );
    });
  });
});