// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// Confirm lane of the massCureWounds pair. Lane ownership:
//   • massCureWoundsHandler.test.js — handle() opener routing (expression/
//     modifier resolution, modal-vs-popup dispatch, maxTargets routing).
//   • massHealUtils.sign-stamp.test.js — isHealing sign-stamp rows + the
//     fixpass#378/#397 unresolvable-target-max refusal family (drives this
//     same confirmMassCureWounds entry point).
//   • THIS FILE — confirmMassCureWounds() application behaviour via
//     massHealUtils.confirmFn: per-target clamp/apply, maxTargets slicing,
//     hp_change logging (bare vs bonus formula), roll-path selection, popup
//     payload shape, CLA-038 post-cast caller gating.
// Dice fixtures are disk-faithful: public/data/spells.json "mass-cure-wounds"
// authors heal_at_slot_level "3d8 + MOD" … "7d8 + MOD" (slots 5–9), mirrored
// by makeAction below. Fortified Health consumption (finalizePrayerPostCast)
// is owned by the prayerOfHealing latch lane — not re-pinned here.
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks BEFORE imports ───────────────────────────────────────

vi.mock('../../../dice/diceRoller.js', () => ({
  rollExpression: vi.fn(),
  rollExpressionMaximized: vi.fn(),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}));

vi.mock('../../../rules/combat/applyHealing.js', () => ({
  applyHealingToTarget: vi.fn(),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../combat/automation/automationService.js', () => ({
  resolveHealingBonusesWithDetails: vi.fn(() => ({ totalBonus: 0, details: [] })),
  markFortifiedHealthUsed: vi.fn(),
  hasHealingMaximization: vi.fn(),
  hasHealingMaximizationForTarget: vi.fn(),
}));

vi.mock('../../../rules/spells/postCastHealService.js', () => ({
  triggerPostCastSelfHeals: vi.fn(() => Promise.resolve(null)),
}));

// ── Imports ────────────────────────────────────────────────────

import { confirmMassCureWounds } from './massCureWoundsHandler.js';
import { rollExpression, rollExpressionMaximized } from '../../../dice/diceRoller.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { applyHealingToTarget } from '../../../rules/combat/applyHealing.js';
import { getRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { hasHealingMaximizationForTarget } from '../../../combat/automation/automationService.js';
import { triggerPostCastSelfHeals } from '../../../rules/spells/postCastHealService.js';

// ── Helpers ────────────────────────────────────────────────────

const campaignName = 'TestCampaign';

function makePlayerStats(overrides = {}) {
  return {
    name: 'TestCleric',
    level: 10,
    proficiency: 4,
    hitPoints: 50,
    spellAbilities: { modifier: 3 },
    abilities: [{ name: 'Wisdom', bonus: 3 }],
    ...overrides,
  };
}

// Overrides MERGE into nested spell/automation — never replace them wholesale.
// heal_at_slot_level mirrors the disk row verbatim (public/data/spells.json
// "mass-cure-wounds": 3d8 + MOD at slot 5 up to 7d8 + MOD at slot 9).
function makeAction(overrides = {}) {
  const { spell: spellOverrides, automation: automationOverrides, ...rest } = overrides;
  return {
    name: 'Mass Cure Wounds',
    spell: {
      name: 'Mass Cure Wounds',
      level: 5,
      heal_at_slot_level: {
        '5': '3d8 + MOD',
        '6': '4d8 + MOD',
        '7': '5d8 + MOD',
        '8': '6d8 + MOD',
        '9': '7d8 + MOD',
      },
      ...spellOverrides,
    },
    automation: { type: 'mass_cure_wounds', ...automationOverrides },
    ...rest,
  };
}

// ── Tests ──────────────────────────────────────────────────────

describe('confirmMassCureWounds', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    rollExpression.mockReturnValue({ total: 18, rolls: [6, 7, 5], modifier: 0 });
    rollExpressionMaximized.mockReturnValue({ total: 24, rolls: [8, 8, 8], modifier: 0 });
    getCombatContext.mockResolvedValue({
      players: [{ name: 'TestCleric', gridX: 1, gridY: 1 }],
      creatures: [
        { name: 'Fighter', maxHp: 45, currentHp: 20, type: 'player' },
        { name: 'Rogue', maxHp: 30, currentHp: 10, type: 'player' },
        { name: 'Barbarian', maxHp: 60, currentHp: 30, type: 'npc' },
      ],
    });
    getRuntimeValue.mockImplementation((_name, prop) => {
      if (prop === 'currentHitPoints') return 20;
      return null;
    });
    hasHealingMaximizationForTarget.mockReturnValue(false);
    applyHealingToTarget.mockReturnValue({ actualHeal: 18, oldHp: 20, newHp: 38 });
  });

  // ── Per-target healing ─────────────────────────────────────

  describe('per-target healing', () => {
    it('applies each target\'s clamped heal via applyHealingToTarget', async () => {
      await confirmMassCureWounds({
        action: makeAction(),
        playerStats: makePlayerStats(),
        campaignName,
        selectedTargetNames: ['Fighter', 'Rogue'],
        healExpression: '3d8 + 3',
        maximize: false,
        bonusHeal: 0,
        bonusDetails: [],
        slotLevel: 5,
      });

      // Fighter: 45−20 headroom 25 ≥ roll 18 → full 18.
      // Rogue:   30−20 headroom 10 → roll clamps to exactly 10.
      expect(applyHealingToTarget).toHaveBeenCalledWith(expect.any(Object), 'Fighter', 18, campaignName);
      expect(applyHealingToTarget).toHaveBeenCalledWith(expect.any(Object), 'Rogue', 10, campaignName);
    });

    it('respects maxTargets by slicing selected targets in order', async () => {
      const result = await confirmMassCureWounds({
        action: makeAction({ automation: { maxTargets: 2 } }),
        playerStats: makePlayerStats(),
        campaignName,
        selectedTargetNames: ['Fighter', 'Rogue', 'Barbarian'],
        healExpression: '3d8 + 3',
        maximize: false,
        bonusHeal: 0,
        bonusDetails: [],
        slotLevel: 5,
      });

      expect(result.payload.results).toHaveLength(2);
      expect(result.payload.results.map((r) => r.targetName)).toEqual(['Fighter', 'Rogue']);
    });

    it('skips targets whose roll returns null', async () => {
      rollExpression.mockReturnValue(null);

      const result = await confirmMassCureWounds({
        action: makeAction(),
        playerStats: makePlayerStats(),
        campaignName,
        selectedTargetNames: ['Fighter', 'Rogue'],
        healExpression: '3d8 + 3',
        maximize: false,
        bonusHeal: 0,
        bonusDetails: [],
        slotLevel: 5,
      });

      expect(result.payload.results).toEqual([]);
      expect(result.payload.totalHealed).toBe(0);
      expect(applyHealingToTarget).not.toHaveBeenCalled();
    });

    it.each([
      { label: 'null', storedHp: null },
      { label: 'empty-string', storedHp: '' },
    ])('treats $label currentHitPoints as full HP — no heal, no apply, no crash', async ({ storedHp }) => {
      getRuntimeValue.mockImplementation((_name, prop) => (prop === 'currentHitPoints' ? storedHp : null));

      const result = await confirmMassCureWounds({
        action: makeAction(),
        playerStats: makePlayerStats(),
        campaignName,
        selectedTargetNames: ['Fighter'],
        healExpression: '3d8 + 3',
        maximize: false,
        bonusHeal: 0,
        bonusDetails: [],
        slotLevel: 5,
      });

      // Both faces mean "no stored HP" → fall back to the row max (45), so the
      // roll clamps to zero — never Number(null)/Number('') = 0 headroom.
      expect(result.payload.results[0].healAmount).toBe(0);
      expect(applyHealingToTarget).not.toHaveBeenCalled();
    });
  });

  // ── hp_change logging ──────────────────────────────────────

  describe('hp_change logging', () => {
    it.each([
      {
        label: 'with no bonus details',
        bonusHeal: 0,
        bonusDetails: [],
        formula: '3d8 + 3',
        rowBonusDetails: undefined,
      },
      {
        label: 'with bonus details',
        bonusHeal: 5,
        bonusDetails: [{ name: 'Disciple of Life', amount: 5 }],
        formula: '3d8 + 3 + (5 Disciple of Life)',
        rowBonusDetails: [{ name: 'Disciple of Life', amount: 5 }],
      },
    ])('logs one hp_change row per target, caster as source — $label', async ({ bonusHeal, bonusDetails, formula, rowBonusDetails }) => {
      await confirmMassCureWounds({
        action: makeAction(),
        playerStats: makePlayerStats(),
        campaignName,
        selectedTargetNames: ['Fighter', 'Rogue', 'Barbarian'],
        healExpression: '3d8 + 3',
        maximize: false,
        bonusHeal,
        bonusDetails,
        slotLevel: 5,
      });

      const hpLogs = addEntry.mock.calls.filter((call) => call[1].type === 'hp_change');
      expect(hpLogs).toHaveLength(3);
      expect(hpLogs.map((call) => call[1].targetName)).toEqual(['Fighter', 'Rogue', 'Barbarian']);
      for (const [, entry] of hpLogs) {
        expect(entry).toEqual(expect.objectContaining({
          isHealing: true,
          sourceName: 'TestCleric',
          note: 'Mass Cure Wounds',
          formula,
        }));
        // No bonus → the row carries no bonusDetails at all (undefined, not []).
        expect(entry.bonusDetails).toEqual(rowBonusDetails);
      }
      expect(addEntry).toHaveBeenCalledWith(campaignName, expect.any(Object));
      expect(addEntry).toHaveBeenCalledTimes(3);
    });

    it('survives log entry rejections (heals still applied)', async () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      addEntry.mockRejectedValueOnce(new Error('Log error'));

      const result = await confirmMassCureWounds({
        action: makeAction(),
        playerStats: makePlayerStats(),
        campaignName,
        selectedTargetNames: ['Fighter', 'Rogue'],
        healExpression: '3d8 + 3',
        maximize: false,
        bonusHeal: 0,
        bonusDetails: [],
        slotLevel: 5,
      });

      expect(errorSpy).toHaveBeenCalledTimes(1);
      expect(result.payload.results).toHaveLength(2);

      errorSpy.mockRestore();
    });
  });

  // ── Roll path selection ────────────────────────────────────

  describe('roll path selection', () => {
    it.each([
      { label: 'the maximize flag', maximize: true, perTargetMax: false, expectMaximized: true },
      { label: 'per-target maximization', maximize: false, perTargetMax: true, expectMaximized: true },
      { label: 'neither flag set', maximize: false, perTargetMax: false, expectMaximized: false },
    ])('picks the $label roll path', async ({ maximize, perTargetMax, expectMaximized }) => {
      hasHealingMaximizationForTarget.mockReturnValue(perTargetMax);

      await confirmMassCureWounds({
        action: makeAction(),
        playerStats: makePlayerStats(),
        campaignName,
        selectedTargetNames: ['Fighter'],
        healExpression: '3d8 + 3',
        maximize,
        bonusHeal: 0,
        bonusDetails: [],
        slotLevel: 5,
      });

      const expected = expectMaximized ? rollExpressionMaximized : rollExpression;
      const other = expectMaximized ? rollExpression : rollExpressionMaximized;
      expect(expected).toHaveBeenCalledWith('3d8 + 3');
      expect(other).not.toHaveBeenCalled();
    });
  });

  // ── Bonus healing ──────────────────────────────────────────

  describe('bonus healing', () => {
    it('adds bonusHeal to the roll total and reports it in the popup', async () => {
      const result = await confirmMassCureWounds({
        action: makeAction(),
        playerStats: makePlayerStats(),
        campaignName,
        selectedTargetNames: ['Fighter'],
        healExpression: '3d8 + 3',
        maximize: false,
        bonusHeal: 5,
        bonusDetails: [{ name: 'Disciple of Life', amount: 5 }],
        slotLevel: 5,
      });

      // totalHeal = rollResult.total (18) + bonusHeal (5) = 23, within missing HP.
      expect(applyHealingToTarget).toHaveBeenCalledWith(expect.any(Object), 'Fighter', 23, campaignName);
      expect(result.payload.bonusHeal).toBe(5);
      expect(result.payload.bonusHealDetail).toBe('5 Disciple of Life');
    });
  });

  // ── Popup payload + side effects ───────────────────────────

  describe('popup payload and side effects', () => {
    it('returns exact heal_multi payload with per-target results and aggregated rolls', async () => {
      const result = await confirmMassCureWounds({
        action: makeAction(),
        playerStats: makePlayerStats(),
        campaignName,
        selectedTargetNames: ['Fighter', 'Rogue'],
        healExpression: '3d8 + 3',
        maximize: false,
        bonusHeal: 0,
        bonusDetails: [],
        slotLevel: 5,
      });

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'heal_multi',
          name: 'Mass Cure Wounds',
          formula: '3d8 + 3',
          // Each target rolls once; rolls aggregate in target order.
          rolls: [6, 7, 5, 6, 7, 5],
          // rawTotal is internal-only — never surfaces on payload results.
          results: [
            { targetName: 'Fighter', healAmount: 18, rolls: [6, 7, 5] },
            { targetName: 'Rogue', healAmount: 10, rolls: [6, 7, 5] },
          ],
          totalHealed: 28,
          bonusHeal: 0,
          bonusHealDetail: '',
        },
      });
    });

    it('dispatches combat-summary-updated event', async () => {
      const dispatchSpy = vi.spyOn(window, 'dispatchEvent');

      await confirmMassCureWounds({
        action: makeAction(),
        playerStats: makePlayerStats(),
        campaignName,
        selectedTargetNames: ['Fighter'],
        healExpression: '3d8 + 3',
        maximize: false,
        bonusHeal: 0,
        bonusDetails: [],
        slotLevel: 5,
      });

      expect(dispatchSpy).toHaveBeenCalledTimes(1);
      expect(dispatchSpy.mock.calls[0][0].type).toBe('combat-summary-updated');

      dispatchSpy.mockRestore();
    });
  });

  // ── CLA-038: Blessed Healer post-cast self-heal ─────────────
  describe('CLA-038 post-cast self-heal gate', () => {
    it('triggers post-cast self-heals after healing a non-caster target', async () => {
      const playerStats = makePlayerStats();
      await confirmMassCureWounds({
        action: makeAction(),
        playerStats,
        campaignName,
        selectedTargetNames: ['Fighter', 'Rogue'],
        healExpression: '3d8 + 3',
        maximize: false,
        bonusHeal: 0,
        bonusDetails: [],
        slotLevel: 5,
      });

      expect(triggerPostCastSelfHeals).toHaveBeenCalledWith(
        expect.objectContaining({ name: 'Mass Cure Wounds' }),
        { slotLevel: 5, targetNames: ['Fighter', 'Rogue'] },
        playerStats,
        campaignName,
        undefined,
      );
    });

    it.each([
      {
        label: 'the caster is the only healed target',
        selectedTargetNames: ['TestCleric'],
        expectResults: [{ targetName: 'TestCleric', healAmount: 18, rolls: [6, 7, 5] }],
        prepare: () => {
          getCombatContext.mockResolvedValue({
            players: [{ name: 'TestCleric', gridX: 1, gridY: 1 }],
            creatures: [{ name: 'TestCleric', maxHp: 50, currentHp: 20, type: 'player' }],
          });
        },
      },
      {
        label: 'the only target is at full HP (healAmount 0)',
        selectedTargetNames: ['Fighter'],
        expectResults: [{ targetName: 'Fighter', healAmount: 0, rolls: [6, 7, 5] }],
        prepare: () => {
          getRuntimeValue.mockImplementation((name, prop) => {
            if (prop === 'currentHitPoints') return name === 'Fighter' ? 45 : 20;
            return null;
          });
        },
      },
    ])('stays silent when $label', async ({ prepare, selectedTargetNames, expectResults }) => {
      prepare();

      const result = await confirmMassCureWounds({
        action: makeAction(),
        playerStats: makePlayerStats(),
        campaignName,
        selectedTargetNames,
        healExpression: '3d8 + 3',
        maximize: false,
        bonusHeal: 0,
        bonusDetails: [],
        slotLevel: 5,
      });

      // The heal leg ran and produced a result in each case — the GATE (not an
      // empty or refused lane) is what keeps the post-cast passives silent.
      expect(result.payload.results).toEqual(expectResults);
      expect(triggerPostCastSelfHeals).not.toHaveBeenCalled();
    });
  });
});