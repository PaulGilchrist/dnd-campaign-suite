// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// #1943 .save-results lane — save-result event flow for prismaticSprayHandler.js.
// SEXTET seam map lives in prismaticSprayHandler.damage-regression.test.js — READ FIRST.
// Owns: per-ray elemental immunity skip (damage rows 1-5, case-insensitive —
// the rays lane delegates this half of the table contract here), dead
// heightenTarget byte inert (B7-A #30/S268), the mixed-cast save-outcome flow
// through the REAL computeDamageAfterSave (saveIndex ↔ saveResults ↔ promises
// correlation + save_result/addTargetResult wiring), zero/null-damage guards,
// ability_use entries.
// Does NOT pin: 12d6 fix sites (damage-regression lane), ray-table payloads /
// status writes (#1942 rays), dispatch counts (#1940 handle), summary prose
// (#1944 summaries — the immunity sentence and '1 ray(s) immune.' note are
// pinned there as part of the full summary strings; do not re-pin them here).
//
// DECISION on #1939 handoff rec (canned computeDamageAfterSave stubs): REBUILT,
// not shed. The old 'applies half/full damage on save' pins stubbed
// computeDamageAfterSave to canned totals whose ARGS were ignored — a wrong
// `succeeded` argument at either applyRayDamage call site was uncatchable.
// The replacement mixed-outcome test runs the REAL computeDamageAfterSave
// (importActual partial mock — keep-real, no re-implementation of #1939's
// floor pin) with Goblin SAVING while Orc FAILS, so per-target damage amounts,
// per-target save_result/addTargetResult dispatch, and the damage-ray
// condition-absence guards all diverge in ONE cast — a single-target pin
// cannot catch target-misbinding in processSpraySaves. The zero/null
// not.toHaveBeenCalled guards prove the real floor path (saved raw 1 →
// floor(1/2)=0) never reaches applyDamageToTarget; the raw-0-on-failure twin
// was shed as the same `finalDamage > 0` gate line.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// ── Mocks BEFORE imports ───────────────────────────────────────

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

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
  addExpiration: vi.fn(),
}));

vi.mock('../../common/damageRollback.js', () => ({
  storeSpellLastAttack: vi.fn(),
  addTargetResult: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../dice/diceRoller.js', () => ({
  rollExpression: vi.fn(),
}));

// Keep-real SPY computeDamageAfterSave: the real half/full/none semantics executes
// live while the spy captures args — a wrong `succeeded` argument is caught here;
// damage APPLICATION stays mocked (lane boundary).
vi.mock('../../../rules/combat/applyDamage.js', async (importActual) => {
  const actual = await importActual();
  return {
    ...actual,
    computeDamageAfterSave: vi.fn(actual.computeDamageAfterSave),
    applyDamageToTarget: vi.fn(() => Promise.resolve()),
  };
});

// ── Imports ────────────────────────────────────────────────────

import { handle } from './prismaticSprayHandler.js';
import * as savePrompt from '../../common/savePrompt.js';
import * as damageUtils from '../../../rules/combat/damageUtils.js';
import * as logService from '../../../ui/logService.js';
import * as useRuntimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as expirations from '../../../rules/effects/expirations.js';
import * as damageRollback from '../../common/damageRollback.js';
import * as diceRoller from '../../../dice/diceRoller.js';
import * as applyDamage from '../../../rules/combat/applyDamage.js';

// ── Constants & Helpers ────────────────────────────────────────

const campaignName = 'TestCampaign';
const casterName = 'TestWizard';

const originalRandom = Math.random;

// Rig pickRays' Math.random consumption: floor(Math.random()*sides)+1 === dieValue
function forceRoll(dieValue, sides) {
  Math.random = () => (dieValue - 0.5) / sides;
}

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
    name: 'Prismatic Spray',
    automation: {
      type: 'prismatic_spray',
      saveType: 'DEX',
      saveDc: 15,
      damage: '12d6',
      ...automation,
    },
  };
}

const baseCombatContext = {
  creatures: [
    { name: 'Goblin', type: 'monster', weaknessesAndResistivities: { immunities: [] } },
    { name: 'Orc', type: 'monster', weaknessesAndResistivities: { immunities: [] } },
    { name: 'Dragon', type: 'monster', weaknessesAndResistivities: { immunities: ['fire'] } },
    { name: casterName, gridX: 5, gridY: 10 },
  ],
  players: [{ name: casterName, gridX: 5, gridY: 10 }],
  placedItems: [],
};

function failSaveListener() {
  return {
    promptId: 'prismatic-prompt',
    promise: Promise.resolve({ success: false, roll: 5, total: 5 }),
  };
}

function successSaveListener() {
  return {
    promptId: 'prismatic-prompt',
    promise: Promise.resolve({ success: true, roll: 14, total: 14 }),
  };
}

// ── Tests ──────────────────────────────────────────────────────

describe('prismaticSprayHandler.handle - save results', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useRuntimeState.getRuntimeValue.mockReturnValue(null);
  });

  afterEach(() => {
    Math.random = originalRandom;
  });

  describe('immunity handling for damage rays', () => {
    // The #1942 rays lane pins the OTHER half of the table contract (rows 6-7
    // never consult immunity); the damage-row gate is pinned HERE.
    it.each([
      {
        label: 'a fire-immune target is skipped for the Red ray — no save queued',
        context: baseCombatContext,
        expectedTargets: ['Goblin', 'Orc'],
      },
      {
        label: 'the immunity check is case-insensitive',
        context: {
          creatures: [
            { name: 'Goblin', type: 'monster', weaknessesAndResistivities: { immunities: ['FIRE'] } },
            { name: casterName, gridX: 5, gridY: 10 },
          ],
        },
        expectedTargets: [],
      },
    ])('$label', async ({ context, expectedTargets }) => {
      damageUtils.getCombatContext.mockResolvedValue(context);
      savePrompt.buildSaveDc.mockReturnValue(15);
      diceRoller.rollExpression.mockReturnValue({ total: 30 });

      forceRoll(1, 8); // Red (fire)
      savePrompt.createSaveListener.mockReturnValue(failSaveListener());

      await handle(makeAction(), makePlayerStats(), campaignName, null);

      const targetNames = savePrompt.createSaveListener.mock.calls.map(c => c[1].targetName);
      expect(targetNames).toEqual(expectedTargets);
    });
  });

  describe('disadvantage handling', () => {
    // B7-A #30 (S268 family sweep): the metaCtx.heightenTarget disadvantage read
    // was DELETED as dead — the lane's producer (useSimpleSpellHandlers
    // prismatic_spray spec → handleGenericAutomation) stamps metaCtx
    // { selectedTargets } only — so a stale heightenTarget byte must never add
    // a key to the save-prompt config.
    it('dead heightenTarget byte never reaches the prompts', async () => {
      damageUtils.getCombatContext.mockResolvedValue(baseCombatContext);
      savePrompt.buildSaveDc.mockReturnValue(15);
      diceRoller.rollExpression.mockReturnValue({ total: 30 });
      savePrompt.createSaveListener.mockReturnValue(failSaveListener());

      forceRoll(1, 8); // Red (fire)
      await handle(
        { ...makeAction(), metaCtx: { selectedTargets: ['Goblin'], heightenTarget: 'Goblin' } },
        makePlayerStats(),
        campaignName,
        null,
      );

      expect(savePrompt.createSaveListener).toHaveBeenCalledTimes(1);
      expect(savePrompt.createSaveListener).toHaveBeenCalledWith(campaignName, {
        targetName: 'Goblin',
        saveType: 'DEX',
        saveDc: 15,
        dcSuccess: 'half',
        damageFormula: '12d6',
        damageType: 'fire',
      });
    });
  });

  describe('damage-roll guards on a successful save', () => {
    it('skips the damage step when rollExpression returns null — the save still lands in the ledger', async () => {
      damageUtils.getCombatContext.mockResolvedValue(baseCombatContext);
      savePrompt.buildSaveDc.mockReturnValue(15);
      diceRoller.rollExpression.mockReturnValue(null);
      savePrompt.createSaveListener.mockReturnValue(successSaveListener());

      forceRoll(1, 8); // Red (fire)
      await handle(makeAction(), makePlayerStats(), campaignName, null);

      // The null-roll early-return happens BEFORE the damage computation...
      expect(applyDamage.computeDamageAfterSave).not.toHaveBeenCalled();
      expect(applyDamage.applyDamageToTarget).not.toHaveBeenCalled();
      // ...but must NOT swallow the save outcome itself.
      expect(damageRollback.addTargetResult).toHaveBeenCalledWith(
        campaignName,
        expect.objectContaining({ targetName: 'Goblin', saveResult: 'success' }),
      );
    });

    it('does not apply damage when real half of raw 1 floors to 0', async () => {
      damageUtils.getCombatContext.mockResolvedValue(baseCombatContext);
      savePrompt.buildSaveDc.mockReturnValue(15);
      diceRoller.rollExpression.mockReturnValue({ total: 1 });
      savePrompt.createSaveListener.mockReturnValue(successSaveListener());

      forceRoll(1, 8); // Red (fire)
      await handle(makeAction(), makePlayerStats(), campaignName, null);

      // REAL computeDamageAfterSave: floor(1/2) = 0 — the zero-on-save semantics
      // is proven through the real function, and the `finalDamage > 0` gate keeps
      // the zero away from applyDamageToTarget.
      expect(applyDamage.computeDamageAfterSave).toHaveBeenCalledWith(1, true, 'half');
      expect(applyDamage.applyDamageToTarget).not.toHaveBeenCalled();
    });
  });

  describe('save-outcome flow through the REAL computeDamageAfterSave (mixed cast)', () => {
    it('one cast, diverging saves: saving target pays real half (floor(35/2)=17), failing target pays full 30', async () => {
      damageUtils.getCombatContext.mockResolvedValue(baseCombatContext);
      savePrompt.buildSaveDc.mockReturnValue(15);
      // rollExpression fires per target in save-resolution order: Goblin, then Orc.
      diceRoller.rollExpression
        .mockReturnValueOnce({ total: 35 })
        .mockReturnValueOnce({ total: 30 });
      // Captured listeners bound BY cfg.targetName: Goblin saves, Orc fails — the
      // only shape that exercises processSpraySaves' saveIndex↔saveResults correlation.
      const savesByTarget = {
        Goblin: { success: true, roll: 14, total: 14 },
        Orc: { success: false, roll: 5, total: 5 },
      };
      savePrompt.createSaveListener.mockImplementation((campaign, cfg) => ({
        promptId: `p-${cfg.targetName}`,
        promise: Promise.resolve(savesByTarget[cfg.targetName]),
      }));

      forceRoll(1, 8); // Red (fire) for both targets; Dragon skipped (immune)
      await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(savePrompt.createSaveListener).toHaveBeenCalledTimes(2);

      // Args are CAUGHT by the real function: a swapped `succeeded` at either
      // applyRayDamage call site routes 35→17 to the wrong target below, and a
      // mangled dcSuccess falls through the real dcSuccess==='half' gate to 0.
      expect(applyDamage.computeDamageAfterSave).toHaveBeenCalledTimes(2);
      expect(applyDamage.computeDamageAfterSave).toHaveBeenCalledWith(35, true, 'half');
      expect(applyDamage.computeDamageAfterSave).toHaveBeenCalledWith(30, false, 'half');

      // Damage lands on the right creature with the right amount and options.
      expect(applyDamage.applyDamageToTarget).toHaveBeenCalledTimes(2);
      expect(applyDamage.applyDamageToTarget).toHaveBeenCalledWith(
        baseCombatContext, 'Goblin', 17, ['fire'],
        { campaignName, characters: [], ignoreResistance: false, attackerName: casterName },
      );
      expect(applyDamage.applyDamageToTarget).toHaveBeenCalledWith(
        baseCombatContext, 'Orc', 30, ['fire'],
        { campaignName, characters: [], ignoreResistance: false, attackerName: casterName },
      );

      // save_result entries dispatched per target, outcomes and half/full prose matched.
      const saveResults = logService.addEntry.mock.calls
        .filter(c => c[1].type === 'save_result')
        .map(c => c[1]);
      expect(saveResults).toEqual([
        {
          type: 'save_result',
          characterName: casterName,
          rollType: 'save-prismatic-spray',
          targetName: 'Goblin',
          saveDc: 15,
          saveType: 'DEX',
          success: true,
          description: 'Goblin succeeded DEX save against Red ray, taking half 12d6 fire damage.',
        },
        {
          type: 'save_result',
          characterName: casterName,
          rollType: 'save-prismatic-spray',
          targetName: 'Orc',
          saveDc: 15,
          saveType: 'DEX',
          success: false,
          description: 'Orc failed DEX save against Red ray, taking full 12d6 fire damage.',
        },
      ]);

      // Rollback ledger mirrors the same per-target save/fail split.
      expect(damageRollback.addTargetResult).toHaveBeenCalledTimes(2);
      expect(damageRollback.addTargetResult).toHaveBeenCalledWith(campaignName, {
        targetName: 'Goblin', saveResult: 'success', roll: 14, total: 14, conditions: [], appliedDamage: 0,
      });
      expect(damageRollback.addTargetResult).toHaveBeenCalledWith(campaignName, {
        targetName: 'Orc', saveResult: 'failure', roll: 5, total: 5, conditions: [], appliedDamage: 0,
      });

      // Damage rays NEVER write conditions or expirations — even on a FAILED save
      // (indigo/violet status writes belong to the #1942 rays lane).
      expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(expirations.addExpiration).not.toHaveBeenCalled();
    });
  });

  describe('ability_use log entries', () => {
    it('posts one ability_use entry per prompted target, carrying the promptId', async () => {
      damageUtils.getCombatContext.mockResolvedValue(baseCombatContext);
      savePrompt.buildSaveDc.mockReturnValue(15);
      diceRoller.rollExpression.mockReturnValue({ total: 30 });
      savePrompt.createSaveListener.mockReturnValue(failSaveListener());

      forceRoll(3, 8); // Yellow (lightning) for all targets — damage rays, nobody immune
      await handle(makeAction(), makePlayerStats(), campaignName, null);

      const abilityEntries = logService.addEntry.mock.calls.filter(
        c => c[1].type === 'ability_use',
      );
      expect(abilityEntries).toHaveLength(3);
      abilityEntries.forEach(entry => {
        expect(entry[1]).toEqual(
          expect.objectContaining({
            type: 'ability_use',
            characterName: casterName,
            abilityName: 'Prismatic Spray',
            promptId: 'prismatic-prompt',
          }),
        );
      });
    });

    it.each([
      { roll: 1, name: 'Red', tail: 'or take 12d6 fire damage' },
      { roll: 6, name: 'Indigo', tail: 'or become Restrained' },
      { roll: 7, name: 'Violet', tail: 'or become Blinded' },
    ])('$name ray description names the ray, the roll and the outcome', async ({ roll, name, tail }) => {
      damageUtils.getCombatContext.mockResolvedValue(baseCombatContext);
      savePrompt.buildSaveDc.mockReturnValue(15);
      diceRoller.rollExpression.mockReturnValue({ total: 30 });
      savePrompt.createSaveListener.mockReturnValue(failSaveListener());

      forceRoll(roll, 8);
      await handle(makeAction(), makePlayerStats(), campaignName, null);

      const abilityEntry = logService.addEntry.mock.calls.find(
        c => c[1].type === 'ability_use',
      );
      expect(abilityEntry[1].description).toContain(`${name} ray`);
      expect(abilityEntry[1].description).toContain(`rolled ${roll}`);
      expect(abilityEntry[1].description).toContain(tail);
    });
  });
});