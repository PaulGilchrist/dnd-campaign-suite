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
//   - handleUsesHealing exhaustion gate: recharge-aware '…until you finish a
//     ${Long|Short} Rest.' off auto.recharge — the SAME conditional as the
//     self lane's recharge-aware gateTrackedUses in healingHandler.test.js
//     (fixpass#586 removed the hardcoded Long Rest copy this gate used to
//     carry). Pinned with a short_rest fixture, the one discriminating probe:
//     it FAILS on ANY change to the recharge-aware text, including a revert
//     to hardcoded Long Rest. Since the unlogged-refusal fix 2026-12-15 the
//     gate also writes its W13=A refusal row (reason no_uses_remaining,
//     recharge-aware why) — census pinned below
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
// and a rerolled 2 both as 'Regained 5 HP'. The fixture below mirrors the
// REAL healingRoll.applyHealingDirectly reads — max from the 5th targetMaxHp
// argument (falling back to playerStats.hitPoints), current from the target's
// currentHitPoints runtime bucket — so actualHeal/description/SSE rows
// compute per fixture. FIXED (bug-heal-ally-lane-healer-frame-clamp, filed
// run2#1829/#3406): the ally lanes used to OMIT the 5th argument, so
// `targetMaxHp ?? playerStats.hitPoints` clamped the ALLY's heal against the
// HEALER's HP frame (over/under-heal, negative delta). healingHandler.js now
// resolves the ally's max (bucket 'hitPoints' → combatSummary row maxHp via
// resolveTargetMaxHp) and passes it; the fixture seeds the ALLY's bucket max
// (ALLY_MAX_HP, deliberately ≠ the healer's data max 20), and the clamp-frame
// describe below pins the over-max clamp, the negative-delta residual face
// and the row-max fallback.
//
// FIXED (string-amount HP bug, run2#1829 flag): the Healer feat (feats.json,
// type 'healing', uses:null, healExpression '1d6 + 4 + healer_kit') used to
// land on handleFlatHeal with the raw expression STRING passed as the amount
// to applyHealingDirectly (old healingHandler.js:673, 678) — `currentHp +
// string` concatenated, Math.min poisoned currentHitPoints with NaN, and the
// NaN was written live. handleFlatHeal now resolves/rolls the expression to a
// NUMBER (evaluate-or-roll seam shared with handleUsesExpressionHealing) and
// refuses unparseable amounts with console.error; pinned below. The former
// residual DATA defect (the 'healer_kit' token resolving nowhere) is FIXED
// per the owner formula ruling 2026-12-14: the token is the resolver's
// target-derived binding (automationExpressions.js extraTokens) — the tend
// lane resolves it to the target's maximum number of Hit Dice and the feat
// HEALS '1d6 + 4 + N' (healingHandler.healerKit.test.js owns the heal faces).
// The refusal family below keeps the healer_kit expression as the MISSING-HD-
// SOURCE face: a target with no resolvable Hit Dice source leaves the token
// verbatim and the feat still refuses loudly.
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
// 2026-12-14 (healer-frame clamp fix): ally call censuses carry the
//   resolved ALLY max as the 5th argument; the self-default face pins the
//   explicit `undefined` 5th argument (vitest array-arg equality is
//   length-strict — a 4-arg pin would not match the 5-arg call); combatData
//   mocked so the no-row default is explicit and the row-fallback face can
//   seed a live board.
// 2026-12-18 (fixpass#586 recharge fix): the uses-lane gate's faces became
//   recharge-aware — the same conditional as the self lane's
//   gateTrackedUses (auto.recharge === 'long_rest' ? 'Long Rest' : 'Short
//   Rest') in the exhaustion popup, the refusal why, AND the NaN-guard popup.
//   FLIPPED the two short_rest pins (exhaustion-gate test + NaN-GATE
//   it.each) from the hardcoded Long Rest expectations to Short Rest; both
//   keep their short_rest fixtures — the strongest form: a revert to
//   hardcoded copy REDs them. The 2026-12-13 long_rest blind-spot trim
//   STANDS (a long_rest fixture passes the hardcoded copy and the
//   recharge-aware code alike — zero discrimination either way).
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

// The ally max-HP resolver reads the live combatSummary cache; mocked so the
// default is the explicit out-of-combat (no row) face and the row-fallback
// test can seed a board.
vi.mock('../../../encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(),
}));

// W13=G12c idiom (healingHandler.test.js): refusal rows (common/refusalLog.js
// → addEntry) need a spy surface. Added for the unlogged-refusal fix
// 2026-12-15 — the uses-lane exhaustion gate now logs like the self lane's.
vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn().mockResolvedValue({}),
}));

// ── Imports ────────────────────────────────────────────────────

import { handle } from './healingHandler.js';
import * as diceRoller from '../../../dice/diceRoller.js';
import * as targetResolver from '../../common/targetResolver.js';
import * as healingRoll from '../../common/healingRoll.js';
import * as automationService from '../../../combat/automation/automationService.js';
import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as combatData from '../../../encounters/combatData.js';
import { addEntry } from '../../../ui/logService.js';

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

// The ALLY's bucket max-HP — the FIXED clamp source (healingHandler.js
// resolveTargetMaxHp reads the TARGET's 'hitPoints' bucket key). Deliberately
// ≠ the healer's data max (20) so a healer-frame clamp is visibly wrong in
// every census below.
const ALLY_MAX_HP = 30;

// Runtime buckets the lane reads: 'currentHitPoints' (the apply fixture's
// target-HP truth), 'hitPoints' (the target max-HP truth — keyed by target
// name so the ally's max never leaks onto the healer's own reads: the
// self-default face reads the healer's own (absent) bucket value and falls
// back to the playerStats data max), and the feature uses key (undefined →
// the gate falls back to maxUses, i.e. a fully-fresh day).
function runtimeMap(map) {
  runtimeState.getRuntimeValue.mockImplementation((name, key) => {
    if (key === 'hitPoints') return name === 'Ally' ? ALLY_MAX_HP : map.hitPoints;
    return map[key];
  });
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
    // Clamp against the 5th targetMaxHp argument the FIXED handler passes
    // (the ally's resolved max) and the runtime bucket the real
    // healingRoll.applyHealingDirectly reads — no hidden fixed actualHeal.
    healingRoll.applyHealingDirectly.mockImplementation((ps, targetName, amount, _campaign, targetMaxHp) => {
      const maxHp = targetMaxHp ?? ps.hitPoints;
      const stored = runtimeState.getRuntimeValue(targetName, 'currentHitPoints', campaignName);
      const currentHp = stored != null && stored !== '' ? Number(stored) : maxHp;
      const newHp = Math.min(maxHp, currentHp + amount);
      return { newHp, maxHp, actualHeal: newHp - currentHp };
    });
    // Out-of-combat default: no live board row (the row-fallback test seeds one).
    combatData.getCombatSummary.mockReturnValue(null);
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
        [ps, 'Ally', 5, campaignName, ALLY_MAX_HP],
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
        maxHp: ALLY_MAX_HP,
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
      // from the monk lane): no picker, no refusal — heals self. The 5th
      // argument is the explicit `undefined` resolveTargetMaxHp returns for
      // a target with no bucket max and no row — healingRoll's SELF-law
      // fallback (playerStats.hitPoints) governs the clamp.
      expect(healingRoll.applyHealingDirectly.mock.calls).toEqual([
        [ps, 'TestHealer', 5, campaignName, undefined],
      ]);
      expect(result.payload.description).toBe('Cure Wounds on TestHealer: 1d8=5 (5) — Regained 5 HP (no uses remaining).');
    });

    it('refuses with the Short Rest recharge copy under a short_rest fixture — the gate is recharge-aware like the self lane\'s, touching nothing', async () => {
      // fixpass#586: the gate is before target resolution and now mirrors the
      // self lane's gateTrackedUses conditional (auto.recharge ===
      // 'long_rest' ? 'Long Rest' : 'Short Rest') in BOTH faces (popup +
      // refusal why). short_rest is the discriminating probe: it FAILS on ANY
      // change to the recharge-aware text, including a revert to the
      // hardcoded Long Rest copy; a long_rest fixture would pass the
      // hardcoded copy too (blind spot, trimmed 2026-12-13 — trim stands).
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
          description: 'Cure Wounds has been used and cannot be used again until you finish a Short Rest.',
        },
      });
      expect(targetResolver.resolveTarget).not.toHaveBeenCalled();
      expect(diceRoller.rollExpression).not.toHaveBeenCalled();
      expect(healingRoll.applyHealingDirectly).not.toHaveBeenCalled();
      expect(healingRoll.logHealingToSSE).not.toHaveBeenCalled();
      expect(runtimeState.setRuntimeValue.mock.calls).toEqual([]);
      // W13=A (unlogged-refusal fix 2026-12-15): the gate also writes the
      // refusal row the sibling gateTrackedUses always had (in-file divergence
      // closed). The why is recharge-aware too (fixpass#586) — the short_rest
      // fixture proves it (a hardcoded Long Rest why REDs this census).
      expect(addEntry).toHaveBeenCalledTimes(1);
      expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        type: 'automation',
        automationType: 'cure_wounds_refused',
        reason: 'no_uses_remaining',
        characterName: 'TestHealer',
        abilityName: 'Cure Wounds',
        description: 'Cure Wounds refused: no uses remaining (recharges on a Short Rest). Nothing spent.',
      }));
    });

    // NaN-GATE family PART 2(3) (fixpass⚠#361 remainder): handleUsesHealing's
    // `<= 0` gate. A non-numeric uses bucket coerces to NaN through Number(),
    // and `NaN <= 0` is FALSE — pre-fix a corrupt bucket sailed the gate and the
    // spend wrote NaN−1 (both the flat leg :911 and the expression leg's twin
    // :783). The guard refuses with the gate's OWN popup (byte-identical to the
    // exhaustion case above) but adds a loud console.error and NO refusal-log
    // row (a corrupt store is NOT a uses-exhausted row). ZERO writes, before
    // target resolution. Finite uses are covered by the success tests below.
    // Finiteness, not typeof. The popup is the exhaustion face's OWN
    // recharge-aware copy (fixpass#586) — the short_rest fixtures below pin
    // its Short Rest arm (a revert to hardcoded Long Rest REDs them).
    it.each([
      ['a non-numeric string', 'abc'],
      ['an object', {}],
      ['a literal NaN', NaN],
      ['an infinite number', Infinity],
    ])('NaN-GATE corrupt handleUsesHealing (%s) refuses with the gate popup, zero writes, NO refusal row', async (_label, uses) => {
      runtimeMap({ currentHitPoints: 10, cureWoundsUses: uses });
      const ps = makePlayerStats();
      const action = makeHealingAction('Cure Wounds', { healExpression: '1d8', uses: 1, recharge: 'short_rest' });
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const result = await handle(action, ps, campaignName, null);
        expect(result).toEqual({
          type: 'popup',
          payload: {
            type: 'automation_info',
            name: 'Cure Wounds',
            automationType: 'healing',
            description: 'Cure Wounds has been used and cannot be used again until you finish a Short Rest.',
          },
        });
        expect(consoleErrorSpy).toHaveBeenCalledWith(
          '[healingHandler] Refusing uses heal — stored uses bucket is not a finite number:',
          'TestHealer',
          'cureWoundsUses',
        );
        expect(targetResolver.resolveTarget).not.toHaveBeenCalled();
        expect(diceRoller.rollExpression).not.toHaveBeenCalled();
        expect(healingRoll.applyHealingDirectly).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
        expect(runtimeState.setRuntimeValue.mock.calls).toEqual([]);
      } finally {
        consoleErrorSpy.mockRestore();
      }
    });
  });

  // ── handleUsesExpressionHealing (expression rolled onto the target) ──

  describe('handleUsesExpressionHealing', () => {
    // fixpass#1084 (owner ruling 2026-12-22): Disciple of Life adds 2 + the
    // spell's level to hit points restored BY A SPELL — feature-heals are not
    // spells; the lane strips the bonus (resolveFeatureHealBonuses). The
    // mocked +2 that handle()'s fabricated slotLevel used to fold into the
    // heal is gone: the amount is the roll alone and the SSE row carries no
    // bonus detail.
    it('strips the spell-scoped Disciple of Life bonus — the amount is the roll alone, no bonus logged, Fortified Health unmarked', async () => {
      automationService.resolveHealingBonusesWithDetails.mockReturnValue({ totalBonus: 2, details: [{ name: 'Disciple of Life', amount: 2 }] });
      const ps = makePlayerStats();
      const action = makeHealingAction('Cure Wounds', { healExpression: '1d8', uses: 1 });

      const result = await handle(action, ps, campaignName, null);

      // 5 (roll) — the fabricated +2 is stripped.
      expect(healingRoll.applyHealingDirectly.mock.calls).toEqual([
        [ps, 'Ally', 5, campaignName, ALLY_MAX_HP],
      ]);
      expect(result.payload.description).toBe('Cure Wounds on Ally: 1d8=5 (5) — Regained 5 HP (no uses remaining).');
      expect(healingRoll.logHealingToSSE.mock.calls).toEqual([[campaignName, {
        targetName: 'Ally',
        sourceName: 'Cure Wounds',
        actualHeal: 5,
        newHp: 15,
        maxHp: ALLY_MAX_HP,
        rollInfo: '1d8=5 (5)',
        maximize: false,
        healingName: 'Cure Wounds',
        remainingUses: 0,
        maxUses: 1,
        bonusDetails: [],
      }]]);
      // Stripped details never mark Fortified Health.
      expect(automationService.markFortifiedHealthUsed.mock.calls).toEqual([]);
    });

    // fixpass#1084 ruling: "feature-heals lose ONLY the fabricated bonus —
    // nothing else changes" — a non-spell-scoped contribution (Fortified
    // Health) still weaves through the same resolution and still marks.
    it('keeps the non-spell-scoped Fortified Health contribution while stripping Disciple of Life, and marks it on the landed heal', async () => {
      automationService.resolveHealingBonusesWithDetails.mockReturnValue({
        totalBonus: 5,
        details: [{ name: 'Disciple of Life', amount: 2 }, { name: 'Fortified Health', amount: 3 }],
      });
      const ps = makePlayerStats();
      const action = makeHealingAction('Cure Wounds', { healExpression: '1d8', uses: 1 });

      const result = await handle(action, ps, campaignName, null);

      // 5 (roll) + 3 (Fortified Health) — the Disciple of Life +2 is stripped.
      expect(healingRoll.applyHealingDirectly.mock.calls).toEqual([
        [ps, 'Ally', 8, campaignName, ALLY_MAX_HP],
      ]);
      expect(result.payload.description).toBe('Cure Wounds on Ally: 1d8=5 (5) — Regained 8 HP (no uses remaining).');
      expect(healingRoll.logHealingToSSE.mock.calls).toEqual([[campaignName, {
        targetName: 'Ally',
        sourceName: 'Cure Wounds',
        actualHeal: 8,
        newHp: 18,
        maxHp: ALLY_MAX_HP,
        rollInfo: '1d8=5 (5)',
        maximize: false,
        healingName: 'Cure Wounds',
        remainingUses: 0,
        maxUses: 1,
        bonusDetails: [{ name: 'Fortified Health', amount: 3 }],
      }]]);
      expect(automationService.markFortifiedHealthUsed.mock.calls).toEqual([[ps, campaignName]]);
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
        // CLA-305 no-spend law is NOT mirrored here. "Full" is now the ALLY's
        // bucket max (30), not the healer's data max (20).
        case: 'zero-delta heal — NOT marked, use still spent',
        allyHp: ALLY_MAX_HP,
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
        [ps, 'Ally', 6, campaignName, ALLY_MAX_HP],
      ]);
      expect(result.payload.description).toBe('Cure Wounds on Ally: 2 * 3=6 (6) — Regained 6 HP (2 uses remaining).');
    });
  });

  // ── handleFlatHeal (flat amounts, no roll) ─────────────────────

  describe('handleFlatHeal', () => {
    // fixpass#1084 (owner ruling 2026-12-22): the spell-scoped Disciple of
    // Life bonus is stripped from the flat amount (resolveFeatureHealBonuses)
    // — the mocked +3 that handle()'s fabricated slotLevel used to fold in is
    // gone; the heal is the flat amount alone.
    it('strips the spell-scoped Disciple of Life bonus from the flat amount: full commit census onto the resolved ally, writes no uses, SSE row schema carries no uses keys', async () => {
      automationService.resolveHealingBonusesWithDetails.mockReturnValue({ totalBonus: 3, details: [{ name: 'Disciple of Life', amount: 3 }] });
      const ps = makePlayerStats();
      const action = makeHealingAction('Lay on Hands', { healAmount: 5 });

      const result = await handle(action, ps, campaignName, null);

      expect(targetResolver.resolveTarget.mock.calls).toEqual([[campaignName, 'TestHealer']]);
      expect(healingRoll.applyHealingDirectly.mock.calls).toEqual([
        [ps, 'Ally', 5, campaignName, ALLY_MAX_HP],
      ]);
      // Flat path never touches tracked uses.
      expect(runtimeState.setRuntimeValue.mock.calls).toEqual([]);
      // Schema divergence from the expression lane, pinned honestly: no
      // remainingUses/maxUses keys. Description omits the target name.
      expect(healingRoll.logHealingToSSE.mock.calls).toEqual([[campaignName, {
        targetName: 'Ally',
        sourceName: 'Lay on Hands',
        actualHeal: 5,
        newHp: 15,
        maxHp: ALLY_MAX_HP,
        rollInfo: '5',
        maximize: false,
        healingName: 'Lay on Hands',
        bonusDetails: [],
      }]]);
      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Lay on Hands',
          automationType: 'healing',
          description: 'Lay on Hands: 5 — Regained 5 HP',
        },
      });
    });

    it('uses-plus-flat: spends the tracked use even at full HP, and resolves the target twice (lane quirk)', async () => {
      // "Full" is the ALLY's bucket max (30) — the FIXED clamp frame.
      runtimeMap({ currentHitPoints: ALLY_MAX_HP });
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
        [ps, 'Ally', 1, campaignName, ALLY_MAX_HP],
      ]);
      expect(result.payload.description).toBe('Stabilize: 1 — Already at full HP');
      expect(healingRoll.logHealingToSSE.mock.calls).toEqual([[campaignName, {
        targetName: 'Ally',
        sourceName: 'Stabilize',
        actualHeal: 0,
        newHp: ALLY_MAX_HP,
        maxHp: ALLY_MAX_HP,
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

  // ── Ally max-HP clamp frame (bug-heal-ally-lane-healer-frame-clamp) ──

  // The FIXED lanes resolve the ALLY's max (healingHandler.js
  // resolveTargetMaxHp: bucket 'hitPoints' → live combatSummary row maxHp)
  // and pass it as applyHealingDirectly's 5th argument. The lane itself
  // never branches on combat (the apply is always the direct write); the
  // faces below are the resolver's SOURCES — seeded bucket (out-of-combat
  // PC) vs live row (monster).
  describe('ally max-HP clamp frame', () => {
    it('over-max heal clamps at the ALLY max, not the healer frame — exact newHp/actualHeal', async () => {
      // Ally bucket 28 of max 30; the healer's data max is 20. The old
      // healer-frame clamp wrote min(20, 28+5) = 20 — a NEGATIVE -8 delta
      // onto a damaged ally. The fixed frame clamps at the ally's 30.
      runtimeMap({ currentHitPoints: 28 });
      const ps = makePlayerStats();
      const action = makeHealingAction('Cure Wounds', { healExpression: '1d8', uses: 1 });

      const result = await handle(action, ps, campaignName, null);

      expect(healingRoll.applyHealingDirectly.mock.calls).toEqual([
        [ps, 'Ally', 5, campaignName, ALLY_MAX_HP],
      ]);
      expect(healingRoll.logHealingToSSE.mock.calls).toEqual([[campaignName, {
        targetName: 'Ally',
        sourceName: 'Cure Wounds',
        actualHeal: 2,
        newHp: 30,
        maxHp: ALLY_MAX_HP,
        rollInfo: '1d8=5 (5)',
        maximize: false,
        healingName: 'Cure Wounds',
        remainingUses: 0,
        maxUses: 1,
        bonusDetails: [],
      }]]);
      expect(result.payload.description).toBe('Cure Wounds on Ally: 1d8=5 (5) — Regained 2 HP (no uses remaining).');
    });

    it('negative-delta residual: a bucket whose current EXCEEDS the ally max clamps to the ally max — the delta is negative against the ALLY frame, never fabricated on the healer frame', async () => {
      // Stale/inconsistent bucket (GM max edit-down or a thin seed): current
      // 35 vs ally max 30. applyHealingDirectly's existing math
      // (min(max, current+amount) - current) yields -5 — the fix guarantees
      // the frame is the ALLY's; the old healer-frame clamp instead "healed"
      // this target UP to 20 (+5 over a bucket that already reads 35).
      runtimeMap({ currentHitPoints: 35 });
      const ps = makePlayerStats();
      const action = makeHealingAction('Cure Wounds', { healExpression: '1d8', uses: 1 });

      const result = await handle(action, ps, campaignName, null);

      expect(healingRoll.applyHealingDirectly.mock.calls).toEqual([
        [ps, 'Ally', 5, campaignName, ALLY_MAX_HP],
      ]);
      expect(healingRoll.logHealingToSSE.mock.calls).toEqual([[campaignName, {
        targetName: 'Ally',
        sourceName: 'Cure Wounds',
        actualHeal: -5,
        newHp: ALLY_MAX_HP,
        maxHp: ALLY_MAX_HP,
        rollInfo: '1d8=5 (5)',
        maximize: false,
        healingName: 'Cure Wounds',
        remainingUses: 0,
        maxUses: 1,
        bonusDetails: [],
      }]]);
      expect(result.payload.description).toBe('Cure Wounds on Ally: 1d8=5 (5) — Already at full HP (no uses remaining).');
    });

    it('resolves the ally max from the live combatSummary row when the bucket carries no max (monster face)', async () => {
      // No bucket 'hitPoints' for the monster, but the live board row carries
      // maxHp 22 — the resolver's row leg (hpModifier's monster order). The
      // SSE row must carry the ROW max, not the healer's 20.
      combatData.getCombatSummary.mockReturnValue({
        creatures: [{ name: 'Grimlock', type: 'monster', maxHp: 22 }],
      });
      targetResolver.resolveTarget.mockResolvedValue({ target: { name: 'Grimlock' } });
      runtimeMap({ currentHitPoints: 10 });
      const ps = makePlayerStats();
      const action = makeHealingAction('Lay on Hands', { healAmount: 15 });

      const result = await handle(action, ps, campaignName, null);

      expect(healingRoll.applyHealingDirectly.mock.calls).toEqual([
        [ps, 'Grimlock', 15, campaignName, 22],
      ]);
      expect(healingRoll.logHealingToSSE.mock.calls).toEqual([[campaignName, {
        targetName: 'Grimlock',
        sourceName: 'Lay on Hands',
        actualHeal: 12,
        newHp: 22,
        maxHp: 22,
        rollInfo: '15',
        maximize: false,
        healingName: 'Lay on Hands',
        bonusDetails: [],
      }]]);
      expect(result.payload.description).toBe('Lay on Hands: 15 — Regained 12 HP');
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
        // Healer-feat tend face (owner formula ruling 2026-12-14): the
        // 'healer_kit' token resolves ONLY through the caller-supplied
        // target-derived binding (healingHandler.js resolveTargetMaxHitDice →
        // automationExpressions extraTokens). This fixture's target has NO
        // Hit Dice source — no board row (getCombatSummary null) and the inert
        // fetch yields {} (no character level) — so the token survives
        // verbatim and the real roller returns null for it (probe-verified):
        // the MISSING-HD-SOURCE refusal face. The heal faces (resolvable
        // target → '1d6 + 4 + N') live in healingHandler.healerKit.test.js.
        case: 'flat lane: healer_kit expression, no resolvable Hit Dice source for the target (uses:null)',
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