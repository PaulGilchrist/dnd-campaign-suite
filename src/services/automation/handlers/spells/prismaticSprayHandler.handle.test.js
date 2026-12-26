// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// #1940 .handle lane — core handle() orchestration for prismaticSprayHandler.js.
// SEXTET seam map lives in prismaticSprayHandler.damage-regression.test.js header.
// Owns: combat-context refusal popups, target selection (fallback + metaCtx
// selectedTargets + empty-selection refusal), storeSpellLastAttack, and per-target
// ray-dispatch counts (incl. the two-prompt 8-count). Does NOT pin: damage formulas
// (damage-regression lane), ray-table internals / save-payload contents (#1942 rays),
// save-result application incl. immunity skip & dead heightenTarget byte inert
// (B7-A #30/S268; #1943 save-results), summary prose (#1944), corrupt-row refusal
// (damage-regression), isPrismaticSprayBlocked (.helpers), roster-threaded
// status-ray condition immunity (.cast-immunity).
//
// Trimmed here (2026-12-24 pass — dupes per the seam map):
//   • 'creatures is undefined' popup — same `!cs?.creatures` disjunct as the
//     null-context case; the guard is now one parameterized pin (null + empty
//     list = both disjuncts of `!cs?.creatures || cs.creatures.length === 0`).
//   • single-ray dispatch count (roll 3 → one prompt per target) — its assertion
//     was byte-identical to the caster-exclusion fallback pin (same dispatch
//     list); per-target roll consumption is pinned by the 8-count's callCount.
//   • storeSpellLastAttack raw-DC duplicate — handle() has NO branch on the
//     saveDc shape (buildSaveDc's return value is the only DC source); one
//     exact-parameters pin fed by a 'spell_save_dc' token covers the shape AND
//     the resolved-DC behavior.
//
// Mechanism verified at source (prismaticSprayHandler.js):
//   • pickRays() runs INSIDE the per-target loop — one 1d8 roll per creature,
//     not one global roll. Roll 8 re-rolls 2d7 for two separate rays.
//   • There is no auto-apply no-save split: every non-immune ray queues a
//     createSaveListener prompt (damage rays dcSuccess:'half', indigo/violet
//     dcSuccess:'none'), so dispatch counts cover all 7 ray outcomes.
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

vi.mock('../../../rules/combat/applyDamage.js', () => ({
  applyDamageToTarget: vi.fn(() => Promise.resolve()),
  computeDamageAfterSave: vi.fn(),
}));

// ── Imports ────────────────────────────────────────────────────

import { handle } from './prismaticSprayHandler.js';
import * as savePrompt from '../../common/savePrompt.js';
import * as damageUtils from '../../../rules/combat/damageUtils.js';
import * as useRuntimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as damageRollback from '../../common/damageRollback.js';

// ── Constants & Helpers ────────────────────────────────────────

const campaignName = 'TestCampaign';
const casterName = 'TestWizard';

const originalRandom = Math.random;

// Rig pickRays' Math.random consumption: floor(Math.random()*sides)+1 === dieValue
function forceRoll(dieValue, sides) {
  Math.random = () => (dieValue - 0.5) / sides;
}

// Ray roll 7 (Violet, dcSuccess:'none') for every single-ray target —
// still queues a prompt, so dispatch counts are observable.
const forceViolet = () => forceRoll(7, 8);

function capturedSaveTargets() {
  return savePrompt.createSaveListener.mock.calls.map(c => c[1].targetName);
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

// ── Tests ──────────────────────────────────────────────────────

describe('prismaticSprayHandler.handle - core flow', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useRuntimeState.getRuntimeValue.mockReturnValue(null);
    savePrompt.buildSaveDc.mockReturnValue(15);
    savePrompt.createSaveListener.mockReturnValue({
      promptId: 'prismatic-prompt',
      promise: Promise.resolve({ success: false, roll: 5, total: 5 }),
    });
  });

  afterEach(() => {
    Math.random = originalRandom;
  });

  describe('combat context validation', () => {
    // Both disjuncts of the `!cs?.creatures || cs.creatures.length === 0`
    // guard: a missing context (null) and a present-but-empty creature list.
    it.each([
      { label: 'a null combat context', context: null },
      { label: 'a combat context with no creatures', context: { creatures: [] } },
    ])('returns a no-effect popup with zero side effects — $label', async ({ context }) => {
      damageUtils.getCombatContext.mockResolvedValue(context);

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Prismatic Spray',
          description: 'No creatures in combat. Prismatic Spray has no effect.',
        },
      });
      // Refusal must have no side effects: nothing queued, nothing stamped
      // (the guard sits BEFORE storeSpellLastAttack in handle()).
      expect(savePrompt.createSaveListener).not.toHaveBeenCalled();
      expect(damageRollback.storeSpellLastAttack).not.toHaveBeenCalled();
    });
  });

  describe('target selection', () => {
    it.each([
      { label: 'no metaCtx', metaCtx: undefined },
      { label: 'empty selectedTargets', metaCtx: { selectedTargets: [] } },
    ])('dispatches one prompt per non-caster creature, in creatures[] order — $label', async ({ metaCtx }) => {
      damageUtils.getCombatContext.mockResolvedValue(baseCombatContext);
      forceViolet();

      const action = makeAction();
      if (metaCtx !== undefined) action.metaCtx = metaCtx;

      await handle(action, makePlayerStats(), campaignName, null);

      // 3 non-caster creatures in creatures[] order, one Violet prompt each —
      // the caster is never targeted, and an empty selection is NOT a
      // "No creatures selected" refusal.
      expect(capturedSaveTargets()).toEqual(['Goblin', 'Orc', 'Dragon']);
    });

    it('uses selected targets from metaCtx when provided', async () => {
      damageUtils.getCombatContext.mockResolvedValue(baseCombatContext);
      forceRoll(1, 8); // Red ray; neither selected target is fire-immune

      await handle(
        { ...makeAction(), metaCtx: { selectedTargets: ['Goblin', 'Orc'] } },
        makePlayerStats(),
        campaignName,
        null,
      );

      // Exactly the selected pair — Dragon and caster never prompted.
      expect(capturedSaveTargets()).toEqual(['Goblin', 'Orc']);
    });

    it('returns popup when no non-caster creatures exist', async () => {
      const onlyPlayerContext = {
        creatures: [{ name: casterName, gridX: 5, gridY: 10 }],
        players: [{ name: casterName, gridX: 5, gridY: 10 }],
        placedItems: [],
      };
      damageUtils.getCombatContext.mockResolvedValue(onlyPlayerContext);

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Prismatic Spray',
          description: 'No creatures selected. Prismatic Spray has no effect.',
        },
      });
      expect(savePrompt.createSaveListener).not.toHaveBeenCalled();
    });
  });

  describe('storeSpellLastAttack', () => {
    it('stamps the rollback record with the RESOLVED DC, not the raw automation token', async () => {
      damageUtils.getCombatContext.mockResolvedValue(baseCombatContext);
      savePrompt.buildSaveDc.mockReturnValue(17);
      forceViolet();

      await handle(
        makeAction({ saveDc: 'spell_save_dc' }),
        makePlayerStats(),
        campaignName,
        null,
      );

      expect(damageRollback.storeSpellLastAttack).toHaveBeenCalledWith(campaignName, {
        casterName,
        spellName: 'Prismatic Spray',
        saveType: 'DEX',
        saveDc: 17,
        attackScope: 'aoe',
      });
    });
  });

  describe('ray dispatch counts (per-creature rolls)', () => {
    it('queues two prompts for the first target when it rolls an 8', async () => {
      damageUtils.getCombatContext.mockResolvedValue(baseCombatContext);

      // Deterministic consumption order (all synchronous): target 1's 1d8 → 8,
      // then its two 2d7 re-rolls; targets 2 and 3 each consume one 1d8.
      let callCount = 0;
      Math.random = () => {
        callCount++;
        if (callCount === 1) return 7 / 8; // firstRoll = 8 (two rays for Goblin)
        if (callCount === 2) return 4 / 7; // Goblin re-roll 1 → 5 (Blue)
        if (callCount === 3) return 2 / 7; // Goblin re-roll 2 → 3 (Yellow)
        return 0.3; // firstRoll = 3 (Yellow) for Orc and Dragon
      };

      await handle(makeAction(), makePlayerStats(), campaignName, null);

      // Ray assignment is per target, not global: Goblin owns both 8-roll rays,
      // and every target consumed exactly one 1d8 (3 d8 draws + 2 re-rolls = 5).
      expect(capturedSaveTargets()).toEqual(['Goblin', 'Goblin', 'Orc', 'Dragon']);
      expect(callCount).toBe(5);
    });
  });
});