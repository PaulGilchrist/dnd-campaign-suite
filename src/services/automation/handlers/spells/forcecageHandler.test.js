// @maintained-by-ai 2026-11-30 (W17=A seam retirement — see retirement notes)
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { handle, isForcecageBlocked } from './forcecageHandler.js';
import * as savePrompt from '../../common/savePrompt.js';
import * as damageUtils from '../../../rules/combat/damageUtils.js';
import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as expirations from '../../../rules/effects/expirations.js';
import * as combatData from '../../../encounters/combatData.js';
import * as concentrationService from '../../../combat/concentration/concentrationService.js';
import * as logService from '../../../ui/logService.js';
// G2 drain-matrix legs drive the REAL queue predicates (module unmocked here).
import { entryDrainsAtSweepSeam, processExpirationList } from '../../../rules/effects/expirationQueue.js';

vi.mock('../../common/savePrompt.js', () => ({
  buildSaveDc: vi.fn(),
  createSaveListener: vi.fn(() => ({ promptId: 'mock-p', promise: new Promise(() => {}) })),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    deleteRuntimeKey: vi.fn(),
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
  // G2 drain-matrix legs drive the REAL clearExpirationEffects merged-write lane.
  setRuntimeObject: vi.fn(),
  getAllStoreKeys: vi.fn(() => []),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
  addExpiration: vi.fn(),
}));

vi.mock('../../../encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(),
}));

vi.mock('../../../combat/concentration/concentrationService.js', () => ({
  addConcentration: vi.fn(),
}));

vi.mock('../../../ui/storage.js', () => ({
  default: { get: vi.fn(), set: vi.fn(), getProperty: vi.fn(), setProperty: vi.fn() },
}));

const campaignName = 'TestCampaign';

function makePlayerStats(overrides = {}) {
  return {
    name: 'TestCaster',
    level: 13,
    proficiency: 5,
    abilities: [{ name: 'Charisma', bonus: 4 }],
    ...overrides,
  };
}

function makeAction(automation = {}) {
  return {
    name: 'Forcecage',
    automation: { type: 'forcecage', saveDc: 'ability', saveAbility: 'CHA', concentration: true, ruleset: '2024', duration: 'Concentration, up to 1 hour', ...automation },
  };
}

const baseCombatContext = {
  creatures: [
    { name: 'Goblin', type: 'monster' },
    { name: 'Orc', type: 'monster' },
    { name: 'TestCaster', gridX: 5, gridY: 10 },
  ],
  players: [{ name: 'TestCaster', gridX: 5, gridY: 10 }],
  placedItems: [],
};

function mockGetRuntimeValue(targetEffects) {
  runtimeState.getRuntimeValue.mockImplementation((playerName, key) => {
    if (key === 'targetEffects') return targetEffects;
    return null;
  });
}

function setupCombat(metaCtx) {
  damageUtils.getCombatContext.mockResolvedValue(baseCombatContext);
  savePrompt.buildSaveDc.mockReturnValue(17);
  combatData.getCombatSummary.mockReturnValue({ creatures: baseCombatContext.creatures });
  mockGetRuntimeValue([]);
  const action = makeAction();
  action.metaCtx = metaCtx;
  return action;
}

describe('forcecageHandler.handle', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  describe('combat context validation', () => {
    it('returns popup when no combat context exists', async () => {
      damageUtils.getCombatContext.mockResolvedValue(null);
      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);
      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.description).toContain('No creatures in combat');
    });

    it('returns popup when combat context has no creatures', async () => {
      damageUtils.getCombatContext.mockResolvedValue({ creatures: [] });
      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);
      expect(result.payload.description).toContain('No creatures in combat');
    });
  });

  describe('target selection validation', () => {
    it('logs an error and returns popup when metaCtx.creatures is missing (no fallback)', async () => {
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const action = setupCombat(undefined);

      const result = await handle(action, makePlayerStats(), campaignName, null);

      expect(consoleSpy).toHaveBeenCalledWith(
        expect.stringContaining('[forcecage] No creatures selected'),
      );
      expect(result.payload.description).toContain('No creatures selected');
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(expirations.addExpiration).not.toHaveBeenCalled();
      consoleSpy.mockRestore();
    });

    it('logs an error and returns popup when metaCtx.creatures is an empty array', async () => {
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const action = setupCombat({ creatures: [] });

      const result = await handle(action, makePlayerStats(), campaignName, null);

      expect(consoleSpy).toHaveBeenCalled();
      expect(result.payload.description).toContain('No creatures selected');
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
      consoleSpy.mockRestore();
    });

    it('returns popup when selected creatures are not present in combat', async () => {
      const action = setupCombat({ creatures: ['Ghost'] });

      const result = await handle(action, makePlayerStats(), campaignName, null);

      expect(result.payload.description).toContain('No creatures selected');
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
    });
  });

  describe('activation', () => {
    it('applies forcecage target effects to selected creatures and registers concentration', async () => {
      let currentTargetEffects = [];
      damageUtils.getCombatContext.mockResolvedValue(baseCombatContext);
      savePrompt.buildSaveDc.mockReturnValue(17);
      combatData.getCombatSummary.mockReturnValue({ creatures: baseCombatContext.creatures });
      runtimeState.getRuntimeValue.mockImplementation((playerName, key) => {
        if (key === 'targetEffects') return currentTargetEffects;
        return null;
      });
      runtimeState.setRuntimeValue.mockImplementation((scope, key, value, _campaign) => {
        if (key === 'targetEffects') currentTargetEffects = value;
      });
      const action = makeAction();
      action.metaCtx = { creatures: ['Goblin', 'Orc'] };
      const ps = makePlayerStats();

      const result = await handle(action, ps, campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.description).toBe(
        'Forcecage traps 2 creature(s): Goblin, Orc. Trapped creatures can\'t leave by nonmagical means. No attack, spell, or effect can pass between inside and outside the prison. There is no repeat escape save — a creature attempting teleportation or interplanar travel must first make a CHA save (DC 17).',
      );

      // exact te shapes — handler writes these fields verbatim per trapped creature
      expect(currentTargetEffects).toEqual([
        { target: 'Goblin', effect: 'forcecage', source: 'TestCaster', dc: 17, saveAbility: 'CHA', duration: 'concentration', concentration: true },
        { target: 'Orc', effect: 'forcecage', source: 'TestCaster', dc: 17, saveAbility: 'CHA', duration: 'concentration', concentration: true },
      ]);

      expect(concentrationService.addConcentration).toHaveBeenCalledWith(
        expect.anything(),
        'TestCaster',
        'Forcecage',
        expect.any(Number),
      );
      // G2 D3 (2024 leg): concentration KEPT + authored-hour backstop clock
      // {600,'rest'} (canonical parser on the disk row's '1 hour'). The clock is
      // a backstop under concentration; first seam wins.
      expect(expirations.addExpiration).toHaveBeenCalledWith({ attackerName: 'TestCaster', targetName: 'Goblin', effects: [{ type: 'remove_target_effect', effectKey: 'forcecage', target: 'Goblin', source: 'TestCaster' }], campaignName, rounds: 600, until: 'rest' });
    });

    it('D3 5e caster: ZERO concentration writes — te duration reflects the authored "1 hour", clock {600,rest} is the ender, log copy drops the false "Concentration" word', async () => {
      let teStore = [];
      damageUtils.getCombatContext.mockResolvedValue(baseCombatContext);
      savePrompt.buildSaveDc.mockReturnValue(17);
      combatData.getCombatSummary.mockReturnValue({ creatures: baseCombatContext.creatures });
      runtimeState.getRuntimeValue.mockImplementation((_scope, key) => (key === 'targetEffects' ? teStore : null));
      runtimeState.setRuntimeValue.mockImplementation((_scope, key, value) => {
        if (key === 'targetEffects') teStore = value;
      });
      // forcecageService diskRow envelope for a 5e host (forcecageService.js
      // #1365): duration '1 hour', concentration FALSE.
      const action = makeAction({ concentration: false, ruleset: '5e', duration: '1 hour' });
      action.metaCtx = { creatures: ['Goblin'] };

      await handle(action, makePlayerStats({ rules: '5e' }), campaignName, null);

      // No concentration registration anywhere on the 5e lane.
      expect(concentrationService.addConcentration).not.toHaveBeenCalled();
      expect(teStore).toEqual([
        { target: 'Goblin', effect: 'forcecage', source: 'TestCaster', dc: 17, saveAbility: 'CHA', duration: '1 hour' },
      ]);
      expect(expirations.addExpiration).toHaveBeenCalledWith({ attackerName: 'TestCaster', targetName: 'Goblin', effects: [{ type: 'remove_target_effect', effectKey: 'forcecage', target: 'Goblin', source: 'TestCaster' }], campaignName, rounds: 600, until: 'rest' });
      const condLog = logService.addEntry.mock.calls.map(c => c[1]).find(e => e?.type === 'condition' && e?.condition === 'Forcecaged');
      expect(condLog.note).toContain('Dispel Magic. 1 hour.');
      expect(condLog.note).not.toContain('Concentration');
      // Drain matrix (rest rung): survives a new initiative roll, drains at both
      // rests, matures at appliedRound+600 — the 5e cage has no other ender.
      const row = { target: 'Goblin', effects: [{ type: 'remove_target_effect', effectKey: 'forcecage', target: 'Goblin', source: 'TestCaster' }], appliedRound: 7, expiryRounds: 600, expireOnCreatureName: null, until: 'rest' };
      expect(entryDrainsAtSweepSeam(row, 'newCombat')).toBe(false);
      expect(entryDrainsAtSweepSeam(row, 'shortRest')).toBe(true);
      expect(entryDrainsAtSweepSeam(row, 'longRest')).toBe(true);
      expect(processExpirationList([row], 606, 'TestCaster', campaignName, 'Nobody'))
        .toEqual({ processed: [row], expiredCount: 0, changed: false });
      expect(processExpirationList([row], 607, 'TestCaster', campaignName, 'Nobody'))
        .toEqual({ processed: [], expiredCount: 1, changed: true });
    });

    it('allows trapping the caster when selected', async () => {
      const action = setupCombat({ creatures: ['TestCaster'] });
      const ps = makePlayerStats();

      await handle(action, ps, campaignName, null);

      expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
        'campaign',
        'targetEffects',
        [{ target: 'TestCaster', effect: 'forcecage', source: 'TestCaster', dc: 17, saveAbility: 'CHA', duration: 'concentration', concentration: true }],
        campaignName,
      );
    });

    it('logs a condition applied entry for each trapped creature', async () => {
      const action = setupCombat({ creatures: ['Goblin'] });
      const ps = makePlayerStats();

      await handle(action, ps, campaignName, null);

      expect(logService.addEntry).toHaveBeenCalledWith(
        campaignName,
        expect.objectContaining({
          type: 'condition',
          action: 'applied',
          characterName: 'Goblin',
          condition: 'Forcecaged',
        }),
      );
    });

    it('does not register concentration when no combat summary exists', async () => {
      const action = setupCombat({ creatures: ['Goblin'] });
      combatData.getCombatSummary.mockReturnValue(null);

      await handle(action, makePlayerStats(), campaignName, null);

      expect(concentrationService.addConcentration).not.toHaveBeenCalled();
    });
  });
});

describe('forcecageHandler.isForcecageBlocked', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('returns false when neither creature is trapped', () => {
    mockGetRuntimeValue([{ target: 'Goblin', effect: 'forcecage', source: 'Wizard' }]);
    expect(isForcecageBlocked('Orc', 'TestCaster', campaignName)).toBe(false);
  });

  it('returns true when attacker is trapped and target is outside', () => {
    mockGetRuntimeValue([{ target: 'Goblin', effect: 'forcecage', source: 'Wizard' }]);
    expect(isForcecageBlocked('Goblin', 'Orc', campaignName)).toBe(true);
  });

  it('returns true when target is trapped and attacker is outside', () => {
    mockGetRuntimeValue([{ target: 'Goblin', effect: 'forcecage', source: 'Wizard' }]);
    expect(isForcecageBlocked('Orc', 'Goblin', campaignName)).toBe(true);
  });

  it('returns false when both creatures share the same cage', () => {
    mockGetRuntimeValue([
      { target: 'Goblin', effect: 'forcecage', source: 'Wizard' },
      { target: 'Orc', effect: 'forcecage', source: 'Wizard' },
    ]);
    expect(isForcecageBlocked('Goblin', 'Orc', campaignName)).toBe(false);
  });

  it('returns true when creatures are trapped in different cages', () => {
    mockGetRuntimeValue([
      { target: 'Goblin', effect: 'forcecage', source: 'Wizard' },
      { target: 'Orc', effect: 'forcecage', source: 'Sorcerer' },
    ]);
    expect(isForcecageBlocked('Goblin', 'Orc', campaignName)).toBe(true);
  });

  it('returns false when no forcecage effects exist', () => {
    mockGetRuntimeValue([]);
    expect(isForcecageBlocked('Goblin', 'Orc', campaignName)).toBe(false);
  });

  it('returns false when a name is missing', () => {
    mockGetRuntimeValue([{ target: 'Goblin', effect: 'forcecage', source: 'Wizard' }]);
    expect(isForcecageBlocked(null, 'Orc', campaignName)).toBe(false);
    expect(isForcecageBlocked('Goblin', undefined, campaignName)).toBe(false);
  });
});

// isCreatureTrappedInForcecage: DEAD export — REMOVED 2026-11-30 (owner ruling
// W7=A, trapped-check retirement sweep; this comment replaces the #1916-era
// deletion flag). It had zero call sites repo-wide and was unused inside its
// own module (the retired handleEscape twin — deleted 2026-11-29, owner ruling
// Q6 — did its own find()). Symmetric with the banishment/maze/imprisonment
// twin removals in the same sweep: tests removed at flag time, export now gone.
//
// Q6 TRIM: handleEscape's describe (no-target/not-trapped refusals, the
// forcecageTargetName alias key, rigged success/failure rolls) retired with the
// function; its laws rode the then-live badge reroll seam's "Q6 escape-law
// migration legs" in createRollConditionSaveHandler.test.jsx. W17=A (owner
// ruling 2026-11-30) retired THAT seam too — Forcecage grants no repeat save —
// deleting handleForcecageSuccess and, with it, removeForcecageEffect's ONLY
// production consumer. The removeForcecageEffect describe below was therefore
// retired in the same pass (dead-export doctrine, W7/Q6 precedent): the te
// enders are the {600,'rest'} clock, 2024 concentration loss, the rest sweeps,
// and the manual GM badge-× — none route through that function.
