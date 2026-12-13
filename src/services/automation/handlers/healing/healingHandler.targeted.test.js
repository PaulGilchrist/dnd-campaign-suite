// @maintained-by-ai 2026-12-13
//
// ── #1814 targeted lane — healingHandler.js handleUsesHealing / ───────────
//    handleUsesExpressionHealing / handleFlatHeal
// SUBJECT of this file: the non-self, non-monk, non-kit dispatch tail of
// handle() in healingHandler.js:
//   - `auto.uses !== undefined && auto.uses !== null` → handleUsesHealing
//     (exhaustion gate → handleUsesExpressionHealing, or flat uses-consume
//     → handleFlatHeal)
//   - else → handleFlatHeal
// Production caller: src/services/automation/index.js `healing:` /
// `self_healing:` → handleHealing. LIVE, verified 2026-10-15. Real data:
// public/data/2024/races.json Healing Hands ('proficiency_bonus_d4',
// uses:1, long_rest) is the flagship expression-lane shape.
//
// This lane owns (non-self ally-target resolution + application):
//   - resolveTarget(campaignName, healerName) with silent self-default
//     (targetInfo?.target?.name || playerStats.name) — quirk: the monk lane
//     removed this in CLA-159; the uses/flat lanes keep it today
//   - handleUsesHealing exhaustion gate: hardcoded '…cannot be used again
//     until you finish a Long Rest.' INDEPENDENT of auto.recharge (quirk vs
//     the self lane's recharge-aware gateTrackedUses message in
//     healingHandler.test.js) — pinned with a short_rest fixture, the one
//     probe that FAILS if the message ever becomes recharge-aware
//   - handleUsesExpressionHealing: expression roll, bonus weaving, ally-
//     scoped maximization/rerollOnes branch selection (one it.each, mirroring
//     the self lane's branch family), evaluated-number expressions
//     (2 * proficiency_bonus) skipping the roller entirely, use consumption
//     via a plain 4-arg setRuntimeValue (the function takes exactly four
//     parameters — the self lane's 5th `skipSync` argument is a no-op
//     vestige, NOT a behavioral difference), own-composition description
//     with the remaining-uses grammar (plural AND singular pinned), and the
//     THIS-LANE law that a use is spent even when the heal lands 0 (the self
//     lane's CLA-305 no-spend-on-zero law is NOT mirrored here — Fortified-
//     mark it.each pins both halves)
//   - handleFlatHeal: numeric healAmount + bonuses, full SSE-row schema
//     WITHOUT remainingUses/maxUses keys (divergence from the expression
//     lane pinned honestly), uses-consume-then-flat (the use is spent even
//     at full HP), and the double-resolveTarget quirk (handleUsesHealing
//     resolves the target, then handleFlatHeal resolves it AGAIN)
//   - refusal family (all three console.error branches, one it.each):
//     expression-lane roll-null, flat-lane unrollable expression, flat-lane
//     non-numeric healAmount — null result + zero heal/log/write census +
//     the loud console.error per case
//
// Apply fixture honesty (run2#1828 lesson, swept here 11-27): the old fixed
// {newHp:15, actualHeal:5} mirror return silently mispainted a maximized 8
// and a rerolled 2 both as 'Regained 5 HP'. The fixture below now mirrors
// the REAL healingRoll.applyHealingDirectly reads — max from
// playerStats.hitPoints, current from the target's currentHitPoints runtime
// bucket — so actualHeal/description/SSE rows compute per fixture. NOTE the
// faithful quirk this exposes: the handler passes the HEALER's stats as the
// max source for an ally target (healingHandler.js:640/713 → healingRoll.js
// `maxHp = targetMaxHp ?? playerStats.hitPoints`), so ally heals clamp at
// the HEALER's max — flagged, not laundered.
//
// FIXED (string-amount HP bug, run2#1829 flag): the Healer feat (feats.json,
// type 'healing', uses:null, healExpression '1d6 + 4 + healer_kit') used to
// land on handleFlatHeal with the raw expression STRING passed as the amount
// to applyHealingDirectly (old healingHandler.js:673, 678) — `currentHp +
// string` concatenated, Math.min poisoned currentHitPoints with NaN, and the
// NaN was written live. handleFlatHeal now resolves/rolls the expression to a
// NUMBER (evaluate-or-roll seam shared with handleUsesExpressionHealing) and
// refuses unparseable amounts with console.error; pinned below. NOTE the
// residual DATA defect (out of scope): the 'healer_kit' token resolves
// nowhere in buildDiceTokenPairs (automationExpressions.js), so that feat's
// expression stays unrollable and refuses loudly instead of healing — data
// fix is a separate lane.
//
// Sibling suites on this module:
//   healingHandler.test.js (re-swept 2026-12-13) → self-lane dispatch,
//         usesKeyFor keys, gates, hit_die_roll, bloodied boundary, SELF-
//         scoped rollHeal branches; delegates handleUsesHealing/Expression/
//         Flat here
//   healingHandler.secondWind.test.js → CLA-305 generic self branch (amount
//         pins, use gates, no-spend-on-zero law, evaluated-number SELF
//         variant, Fortified marking on self)
//   healingHandler.tacticalShift.test.js → triggerTacticalShift riders
//   healingHandler.battleMedic.test.js → handleHealersKit kit seam (incl.
//         its own ally-scoped max/reroll + kit-lane roll-null — different
//         function, not re-pinned here beyond this lane's own branches)
//   healingHandler.handOfHealing.*.test.js / healingHandler.monk*.test.js /
//         healingHandler.touchTargetLiveHp.test.js → monk lane
//
// 2026-12-13 (#1814 re-sweep): 16 → 15 cases, 12 → 11 it-blocks.
//   - Exhaustion-gate it.each trimmed to the short_rest probe: the
//     'long_rest' case was a blind spot (a recharge-aware message would
//     still pass it); short_rest fails on ANY change to the hardcoded text.
//   - maximize + reroll-ones its consolidated into one branch it.each
//     (self-lane pattern); both uses-remaining grammars (plural/singular)
//     kept as distinct cases; probe censuses now asserted in both cases.
//   - Expression-lane roll-null + flat-lane unrollable-expression + string-
//     healAmount refusals consolidated into one refusal-family it.each; the
//     expression-lane case GAINED the missing console.error assertion.
//   - String-amount prod-bug pin slimmed: full SSE row removed (schema is
//     the flat-lane census's), typeof check removed (toBe(5) is stronger).
//   - Bonus-weaving test lost its redundant maximization-probe assertion
//     (the branch it.each pins the ally-scoped probe census).
//   - Header corrected: the uses lane's 4-arg setRuntimeValue write is NOT
//     a skipSync divergence — setRuntimeValue takes exactly four parameters;
//     the self lane's 5th argument is ignored by the implementation.
//
// Deterministic: all seams mocked, no timers, inert fetch from setup.

import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks BEFORE imports ───────────────────────────────────────

vi.mock('../../../dice/diceRoller.js', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, rollExpression: vi.fn(), rollExpressionMaximized: vi.fn() }
});

vi.mock('../../../character/classFeatures.js', () => ({
  getClassFeatures: vi.fn(),
}));

vi.mock('../../common/targetResolver.js', () => ({
  resolveTarget: vi.fn(),
}));

vi.mock('../../common/healingRoll.js', () => ({
  applyHealingDirectly: vi.fn(),
  logHealingToSSE: vi.fn(),
}));

vi.mock('../../../combat/automation/automationService.js', () => ({
  resolveHealingBonusesWithDetails: vi.fn(),
  markFortifiedHealthUsed: vi.fn(),
  hasHealingMaximization: vi.fn(),
  hasHealingMaximizationForTarget: vi.fn(),
  hasRerollHealingOnes: vi.fn(),
  hasTacticalShift: vi.fn(() => false),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../rules/effects/restRules.js', () => ({
  getHitDieSize: vi.fn(),
  computeHitDieRecovery: vi.fn(),
}));

// ── Imports ────────────────────────────────────────────────────

import { handle } from './healingHandler.js';
import * as diceRoller from '../../../dice/diceRoller.js';
import * as targetResolver from '../../common/targetResolver.js';
import * as healingRoll from '../../common/healingRoll.js';
import * as automationService from '../../../combat/automation/automationService.js';
import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';

// ── Helpers ────────────────────────────────────────────────────

const campaignName = 'TestCampaign';

function makePlayerStats(overrides = {}) {
  return {
    name: 'TestHealer',
    level: 5,
    proficiency: 3,
    currentHitPoints: 10,
    maxHitPoints: 20,
    hitPoints: 20,
    abilities: [{ name: 'Constitution', bonus: 2 }],
    ...overrides,
  };
}

function makeHealingAction(name, automation = {}) {
  return {
    name,
    automation: {
      type: 'healing',
      ...automation,
    },
  };
}

// Runtime buckets the lane reads: 'currentHitPoints' (the apply fixture's
// target-HP truth) and the feature uses key (undefined → the gate falls back
// to maxUses, i.e. a fully-fresh day).
function runtimeMap(map) {
  runtimeState.getRuntimeValue.mockImplementation((name, key) => map[key]);
}

// ── Tests ──────────────────────────────────────────────────────

describe('healingHandler targeted lane (handleUsesHealing / handleFlatHeal)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    diceRoller.rollExpression.mockReturnValue({ total: 5, rolls: [5], modifier: 0 });
    diceRoller.rollExpressionMaximized.mockReturnValue({ total: 8, rolls: [8], modifier: 0 });
    automationService.resolveHealingBonusesWithDetails.mockReturnValue({ totalBonus: 0, details: [] });
    automationService.hasHealingMaximizationForTarget.mockReturnValue(false);
    automationService.hasRerollHealingOnes.mockReturnValue(false);
    // Clamp against the stats and runtime bucket actually handed in —
    // mirrors the real healingRoll.applyHealingDirectly reads, no hidden
    // fixed actualHeal.
    healingRoll.applyHealingDirectly.mockImplementation((ps, targetName, amount) => {
      const maxHp = ps.hitPoints;
      const stored = runtimeState.getRuntimeValue(targetName, 'currentHitPoints', campaignName);
      const currentHp = stored != null && stored !== '' ? Number(stored) : maxHp;
      const newHp = Math.min(maxHp, currentHp + amount);
      return { newHp, maxHp, actualHeal: newHp - currentHp };
    });
    targetResolver.resolveTarget.mockResolvedValue({ target: { name: 'Ally' } });
    runtimeMap({ currentHitPoints: 10 });
  });

  // ── handle() dispatch + target resolution ──────────────────────

  describe('target resolution', () => {
    it('Healing Hands real data commit census: routes uses-dispatch, resolves the armed ally, rolls proficiency_bonus_d4, heals, spends the last use, logs full row and popup', async () => {
      // public/data/2024/races.json Healing Hands (prof 3 → 3d4).
      const ps = makePlayerStats();
      const action = makeHealingAction('Healing Hands', { healExpression: 'proficiency_bonus_d4', uses: 1, recharge: 'long_rest' });

      const result = await handle(action, ps, campaignName, null);

      expect(targetResolver.resolveTarget.mock.calls).toEqual([[campaignName, 'TestHealer']]);
      expect(diceRoller.rollExpression.mock.calls).toEqual([['3d4']]);
      expect(healingRoll.applyHealingDirectly.mock.calls).toEqual([
        [ps, 'Ally', 5, campaignName],
      ]);
      // Plain 4-arg uses write — setRuntimeValue takes exactly four
      // parameters (the self lane's 5th `skipSync` argument is a no-op
      // vestige; there is no behavioral divergence to pin).
      expect(runtimeState.setRuntimeValue.mock.calls).toEqual([
        ['TestHealer', 'healingHandsUses', 0, campaignName],
      ]);
      expect(healingRoll.logHealingToSSE.mock.calls).toEqual([[campaignName, {
        targetName: 'Ally',
        sourceName: 'Healing Hands',
        actualHeal: 5,
        newHp: 15,
        maxHp: 20,
        rollInfo: '3d4=5 (5)',
        maximize: false,
        healingName: 'Healing Hands',
        remainingUses: 0,
        maxUses: 1,
        bonusDetails: [],
      }]]);
      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Healing Hands',
          automationType: 'healing',
          description: 'Healing Hands on Ally: 3d4=5 (5) — Regained 5 HP (no uses remaining).',
        },
      });
    });

    it('defaults silently to the healer when no target is armed (lane quirk)', async () => {
      targetResolver.resolveTarget.mockResolvedValue(null);
      const ps = makePlayerStats();
      const action = makeHealingAction('Cure Wounds', { healExpression: '1d8', uses: 1 });

      const result = await handle(action, ps, campaignName, null);

      // Quirk kept today by the uses/flat lanes (CLA-159 removed it only
      // from the monk lane): no picker, no refusal — heals self.
      expect(healingRoll.applyHealingDirectly.mock.calls).toEqual([
        [ps, 'TestHealer', 5, campaignName],
      ]);
      expect(result.payload.description).toBe('Cure Wounds on TestHealer: 1d8=5 (5) — Regained 5 HP (no uses remaining).');
    });

    it('refuses with the hardcoded Long Rest message even when recharge is short_rest — the gate ignores auto.recharge, touching nothing', async () => {
      // Quirk: gate is before target resolution and hardcodes Long Rest
      // regardless of auto.recharge (self lane's gateTrackedUses is
      // recharge-aware — healingHandler.test.js). short_rest is the one
      // probe that fails if the message ever becomes recharge-aware; a
      // long_rest fixture would pass either way (blind spot, trimmed
      // 2026-12-13).
      runtimeMap({ currentHitPoints: 10, cureWoundsUses: 0 });
      const ps = makePlayerStats();
      const action = makeHealingAction('Cure Wounds', { healExpression: '1d8', uses: 1, recharge: 'short_rest' });

      const result = await handle(action, ps, campaignName, null);

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Cure Wounds',
          automationType: 'healing',
          description: 'Cure Wounds has been used and cannot be used again until you finish a Long Rest.',
        },
      });
      expect(targetResolver.resolveTarget).not.toHaveBeenCalled();
      expect(diceRoller.rollExpression).not.toHaveBeenCalled();
      expect(healingRoll.applyHealingDirectly).not.toHaveBeenCalled();
      expect(healingRoll.logHealingToSSE).not.toHaveBeenCalled();
      expect(runtimeState.setRuntimeValue.mock.calls).toEqual([]);
    });
  });

  // ── handleUsesExpressionHealing (expression rolled onto the target) ──

  describe('handleUsesExpressionHealing', () => {
    it('weaves passive healing bonuses into the amount and logs them, without marking Fortified Health', async () => {
      automationService.resolveHealingBonusesWithDetails.mockReturnValue({ totalBonus: 2, details: [{ name: 'Disciple of Life', amount: 2 }] });
      const ps = makePlayerStats();
      const action = makeHealingAction('Cure Wounds', { healExpression: '1d8', uses: 1 });

      const result = await handle(action, ps, campaignName, null);

      // 5 (roll) + 2 (Disciple of Life) woven into ONE amount.
      expect(healingRoll.applyHealingDirectly.mock.calls).toEqual([
        [ps, 'Ally', 7, campaignName],
      ]);
      expect(result.payload.description).toBe('Cure Wounds on Ally: 1d8=5 (5) — Regained 7 HP (no uses remaining).');
      expect(healingRoll.logHealingToSSE.mock.calls).toEqual([[campaignName, {
        targetName: 'Ally',
        sourceName: 'Cure Wounds',
        actualHeal: 7,
        newHp: 17,
        maxHp: 20,
        rollInfo: '1d8=5 (5)',
        maximize: false,
        healingName: 'Cure Wounds',
        remainingUses: 0,
        maxUses: 1,
        bonusDetails: [{ name: 'Disciple of Life', amount: 2 }],
      }]]);
      // Non-Fortified details never mark Fortified Health.
      expect(automationService.markFortifiedHealthUsed.mock.calls).toEqual([]);
    });

    it.each([
      {
        case: 'ally actually healed — marked once, use spent',
        allyHp: 10,
        expectMarked: true,
        description: 'Cure Wounds on Ally: 1d8=5 (5) — Regained 5 HP (no uses remaining).',
      },
      {
        // THIS lane spends the use on a zero-delta heal — the self lane's
        // CLA-305 no-spend law is NOT mirrored here.
        case: 'zero-delta heal — NOT marked, use still spent',
        allyHp: 20,
        expectMarked: false,
        description: 'Cure Wounds on Ally: 1d8=5 (5) — Already at full HP (no uses remaining).',
      },
    ])('Fortified Health details: $case', async ({ allyHp, expectMarked, description }) => {
      automationService.resolveHealingBonusesWithDetails.mockReturnValue({ totalBonus: 0, details: [{ name: 'Fortified Health' }] });
      runtimeMap({ currentHitPoints: allyHp });
      const ps = makePlayerStats();
      const action = makeHealingAction('Cure Wounds', { healExpression: '1d8', uses: 1 });

      const result = await handle(action, ps, campaignName, null);

      expect(automationService.markFortifiedHealthUsed.mock.calls).toEqual(
        expectMarked ? [[ps, campaignName]] : [],
      );
      expect(runtimeState.setRuntimeValue.mock.calls).toEqual([
        ['TestHealer', 'cureWoundsUses', 0, campaignName],
      ]);
      expect(result.payload.description).toBe(description);
    });

    // The plain (no-flag) branch is NOT re-pinned here: it is the default
    // probe config of every other allow-path test, whose plain
    // rollExpression censuses pin it through the same rollHeal wiring.
    it.each([
      {
        case: 'maximization replaces the roll entirely',
        maximize: true,
        rerollOnes: false,
        rollResult: { total: 8, rolls: [8], modifier: 0 },
        uses: 3,
        rollCalls: [],
        maximizedCalls: [['1d8']],
        description: 'Cure Wounds on Ally: 1d8=8 (maximized) — Regained 8 HP (2 uses remaining).',
        sseMaximize: true,
      },
      {
        case: 'reroll-ones passes { rerollOnes: true }',
        maximize: false,
        rerollOnes: true,
        rollResult: { total: 2, rolls: [1, 1], modifier: 0 },
        uses: 2,
        rollCalls: [['1d8', { rerollOnes: true }]],
        maximizedCalls: [],
        description: 'Cure Wounds on Ally: 1d8=2 (rerolled ones) — Regained 2 HP (1 use remaining).',
        sseMaximize: false,
      },
    ])('rollHeal selects the $case with ALLY-scoped probes', async ({ maximize, rerollOnes, rollResult, uses, rollCalls, maximizedCalls, description, sseMaximize }) => {
      automationService.hasHealingMaximizationForTarget.mockReturnValue(maximize);
      automationService.hasRerollHealingOnes.mockReturnValue(rerollOnes);
      diceRoller.rollExpression.mockReturnValue(rollResult);
      const ps = makePlayerStats();
      const action = makeHealingAction('Cure Wounds', { healExpression: '1d8', uses });

      const result = await handle(action, ps, campaignName, null);

      expect(automationService.hasHealingMaximizationForTarget.mock.calls).toEqual([
        [ps, 'Ally', campaignName],
      ]);
      expect(automationService.hasRerollHealingOnes.mock.calls).toEqual([[ps]]);
      expect(diceRoller.rollExpression.mock.calls).toEqual(rollCalls);
      expect(diceRoller.rollExpressionMaximized.mock.calls).toEqual(maximizedCalls);
      expect(result.payload.description).toBe(description);
      expect(healingRoll.logHealingToSSE).toHaveBeenCalledWith(campaignName, expect.objectContaining({ maximize: sseMaximize }));
    });

    it('evaluated-number expressions resolve via the real expression helper and skip the dice roller', async () => {
      // Real pure helpers compute '2 * proficiency_bonus' → '2 * 3' → 6.
      const ps = makePlayerStats();
      const action = makeHealingAction('Cure Wounds', { healExpression: '2 * proficiency_bonus', uses: 3 });

      const result = await handle(action, ps, campaignName, null);

      expect(diceRoller.rollExpression).not.toHaveBeenCalled();
      expect(diceRoller.rollExpressionMaximized).not.toHaveBeenCalled();
      expect(healingRoll.applyHealingDirectly.mock.calls).toEqual([
        [ps, 'Ally', 6, campaignName],
      ]);
      expect(result.payload.description).toBe('Cure Wounds on Ally: 2 * 3=6 (6) — Regained 6 HP (2 uses remaining).');
    });
  });

  // ── handleFlatHeal (flat amounts, no roll) ─────────────────────

  describe('handleFlatHeal', () => {
    it('numeric healAmount plus bonuses: full commit census onto the resolved ally, writes no uses, SSE row schema carries no uses keys', async () => {
      automationService.resolveHealingBonusesWithDetails.mockReturnValue({ totalBonus: 3, details: [{ name: 'Disciple of Life', amount: 3 }] });
      const ps = makePlayerStats();
      const action = makeHealingAction('Lay on Hands', { healAmount: 5 });

      const result = await handle(action, ps, campaignName, null);

      expect(targetResolver.resolveTarget.mock.calls).toEqual([[campaignName, 'TestHealer']]);
      expect(healingRoll.applyHealingDirectly.mock.calls).toEqual([
        [ps, 'Ally', 8, campaignName],
      ]);
      // Flat path never touches tracked uses.
      expect(runtimeState.setRuntimeValue.mock.calls).toEqual([]);
      // Schema divergence from the expression lane, pinned honestly: no
      // remainingUses/maxUses keys. Description omits the target name.
      expect(healingRoll.logHealingToSSE.mock.calls).toEqual([[campaignName, {
        targetName: 'Ally',
        sourceName: 'Lay on Hands',
        actualHeal: 8,
        newHp: 18,
        maxHp: 20,
        rollInfo: '5',
        maximize: false,
        healingName: 'Lay on Hands',
        bonusDetails: [{ name: 'Disciple of Life', amount: 3 }],
      }]]);
      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Lay on Hands',
          automationType: 'healing',
          description: 'Lay on Hands: 5 — Regained 8 HP',
        },
      });
    });

    it('uses-plus-flat: spends the tracked use even at full HP, and resolves the target twice (lane quirk)', async () => {
      runtimeMap({ currentHitPoints: 20 });
      const ps = makePlayerStats();
      const action = makeHealingAction('Stabilize', { uses: 1, healAmount: 1 });

      const result = await handle(action, ps, campaignName, null);

      // Quirk: handleUsesHealing resolves the target for the branch check,
      // then handleFlatHeal resolves it AGAIN for the apply.
      expect(targetResolver.resolveTarget.mock.calls).toEqual([
        [campaignName, 'TestHealer'],
        [campaignName, 'TestHealer'],
      ]);
      expect(runtimeState.setRuntimeValue.mock.calls).toEqual([
        ['TestHealer', 'stabilizeUses', 0, campaignName],
      ]);
      expect(healingRoll.applyHealingDirectly.mock.calls).toEqual([
        [ps, 'Ally', 1, campaignName],
      ]);
      expect(result.payload.description).toBe('Stabilize: 1 — Already at full HP');
      expect(healingRoll.logHealingToSSE.mock.calls).toEqual([[campaignName, {
        targetName: 'Ally',
        sourceName: 'Stabilize',
        actualHeal: 0,
        newHp: 20,
        maxHp: 20,
        rollInfo: '1',
        maximize: false,
        healingName: 'Stabilize',
        bonusDetails: [],
      }]]);
    });

    it('string-amount PROD BUG (run2#1829): a dice healExpression on the flat lane rolls to a NUMBER amount — a string never enters HP math', async () => {
      // Healer-feat dispatch shape (uses:null → handleFlatHeal). The old code
      // passed the raw expression STRING into applyHealingDirectly; the
      // clamp-faithful fixture here would have produced newHp NaN and written
      // it to the currentHitPoints bucket. The full SSE row schema is the
      // flat-lane census's above — not re-pinned here.
      const ps = makePlayerStats();
      const action = makeHealingAction('Cure Wounds', { healExpression: '1d8', uses: null });

      const result = await handle(action, ps, campaignName, null);

      // rollExpression mock returns total 5 → numeric 5 + 0 bonus. toBe(5)
      // fails for ANY non-number (the old '1d8' string regression).
      expect(diceRoller.rollExpression).toHaveBeenCalledWith('1d8');
      const [applyPs, applyTarget, applyAmount, applyCampaign] = healingRoll.applyHealingDirectly.mock.calls[0];
      expect([applyPs, applyTarget, applyCampaign]).toEqual([ps, 'Ally', campaignName]);
      expect(applyAmount).toBe(5);
      // The clamp fixture ran REAL arithmetic: 10 + 5 = 15 → 'Regained 5 HP',
      // not '101d8' NaN.
      expect(result.payload.description).toBe('Cure Wounds: 1d8=5 (5) — Regained 5 HP');
    });
  });

  // ── Refusal family: all three console.error branches ───────────

  describe('refusal family (expression + flat lanes)', () => {
    it.each([
      {
        case: 'expression lane: the roll fails (uses:1)',
        automation: { healExpression: '1d8', uses: 1 },
        actionName: 'Cure Wounds',
        rollNull: true,
        consoleMessage: '[healingHandler] Cure Wounds: rollExpression returned null',
      },
      {
        // Mirrors prod: diceRoller.rollExpression parses '1d6 + 4 +
        // healer_kit' to null (the 'healer_kit' token resolves in no token
        // table). The refusal must not feed the string into `currentHp +`.
        case: 'flat lane: unrollable expression (Healer feat healer_kit token, uses:null)',
        automation: { healExpression: '1d6 + 4 + healer_kit', uses: null },
        actionName: 'Healer',
        rollNull: true,
        consoleMessage: '[healingHandler] Healer: rollExpression returned null',
      },
      {
        case: 'flat lane: string healAmount is REFUSED (no silent 0, no concat) — the string-vs-number contract',
        automation: { healAmount: '5' },
        actionName: 'Corrupted Feat',
        rollNull: false,
        consoleMessage: '[healingHandler] Corrupted Feat: no numeric healAmount or rollable healExpression',
      },
    ])('refusal — $case: null result, zero heal/log/write, one loud console.error', async ({ automation, actionName, rollNull, consoleMessage }) => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
      if (rollNull) diceRoller.rollExpression.mockReturnValue(null);
      const ps = makePlayerStats();
      const action = makeHealingAction(actionName, automation);

      const result = await handle(action, ps, campaignName, null);

      expect(result).toBeNull();
      expect(healingRoll.applyHealingDirectly).not.toHaveBeenCalled();
      expect(healingRoll.logHealingToSSE).not.toHaveBeenCalled();
      expect(runtimeState.setRuntimeValue.mock.calls).toEqual([]);
      expect(consoleError).toHaveBeenCalledWith(
        expect.stringContaining(consoleMessage),
      );
      consoleError.mockRestore();
    });
  });
});