// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 10:58:59
//
// ── #1815 self lane — healingHandler.js handleSelfHealing gates, uses ─────
//    tracking, hit_die_roll, SELF-target reroll/maximize + handle() dispatch
// SUBJECT of this file: the generic self_healing branch of handleSelfHealing
// in healingHandler.js (gateTrackedUses / gateHitDiceCost / gateBloodied /
// selfHealingHpRefusal bookkeeping, usesKeyFor resource keys, fighter-level
// substitution tail, hit_die_roll consumption) plus the handle()-level routing
// guards visible from the self lane (the `!isSelf` clause of the kit guard).
// Production caller: src/services/automation/index.js `healing:` /
// `self_healing:` → handleHealing. LIVE, verified 2026-10-15. All fixtures
// here carry type 'self_healing' — a real index.js dispatch key (handoff (c)
// from #1814 verified: no reaction-type fixture fiction).
//
// This lane owns:
//   - handle() self dispatch: isSelf bypasses the requiresHealersKit kit
//     seam (the `!isSelf &&` clause — battleMedic only pins the non-self
//     side): no resolveTarget, self-targeted heal census, and the popup copy
//     that discriminates the self path from a kit refusal
//   - usesKeyFor resource keys (it.each family): derived name-based
//     'healingTouchUses', explicit resourceKey override, uninitialized
//     `?? auto.uses` default — each with an ordered full-array
//     setRuntimeValue census (the override case's census proves the derived
//     key is never written; secondWind t7 pins the Short-Rest message via
//     explicit resourceKey; the Long-Rest ternary branch is pinned ONLY here)
//   - 'fighter level' substitution missing-level default (`level || 1`);
//     the level-present substitution is pinned by secondWind t1 — not re-pinned
//   - hit_die_roll self path: refusal family (cost gate short of stored
//     dice, plus the `?? playerStats.level` stored-dice default), the ONE
//     allow-path with the retained computeHitDieRecovery(6, 3) CON variant
//     (handoff (b) — secondWind keeps the 23,5 variant), shortRestHitDice
//     decrement with skipSync=true, and the no-generic-uses-key-side-effect
//     law pinned INSIDE the allow-path full-array write census even when
//     auto.uses is configured
//   - gateBloodied refusal text + exact-floor(maxHp/2) allow boundary (odd
//     maxHp); the even-half allow is subsumed by the same `<=` comparison
//   - rollHeal branch-selection it.each (maximize / rerollOnes) with
//     SELF-scoped hasHealingMaximizationForTarget + hasRerollHealingOnes
//     probe censuses (battleMedic pins the ALLY-scoped side only); the plain
//     branch is pinned by the hit-die allow-path's plain rollExpression
//     census under the default false/false probe config — do not re-add
//
// Apply-fixture honesty (run2#1828 lesson, swept here 2026-11-27): the old
// fixed-return {newHp:15, maxHp:20, actualHeal:5} applyHealingDirectly mirror
// silently mispainted the odd-max bloodied fixture (maxHitPoints 15) as a
// 20-max target. The fixture now mirrors the real clamping reads — actual
// heal, newHp, description and the committed amount compute per fixture.
//
// NOT owned here (lane map in healingHandler.battleMedic.test.js):
//   - handleHealersKit kit seam → healingHandler.battleMedic.test.js
//   - handleMonkHealing / performMonkHeal picker → cla159.test.js, monk.test.js
//   - CLA-305 amount pins, full-HP gate text ('Already at full HP … No use
//     spent'), zero-delta race, 0-HP refusal, full-array success SSE-row
//     schema, explicit-resourceKey 0-use block, hit_die_roll no-double-add,
//     evaluated-number expressions, Fortified marking
//     → healingHandler.secondWind.test.js (#1812)
//   - triggerTacticalShift riders (hasTacticalShift hard-mocked false below)
//     → healingHandler.tacticalShift.test.js (#1813)
//   - handleUsesHealing / handleUsesExpressionHealing / handleFlatHeal
//     → healingHandler.targeted.test.js (#1814)
//
// REMOVED during trims (subsumed coverage — do not re-add):
//   - 2026-10-15: full-HP refusal (secondWind t5), level-present
//     substitution (secondWind t1), CON-pin merge, hit-die allow/decrement
//     twins, multi-use arithmetic, Long-Rest Short-Rest twin, bloodied
//     even-half allow.
//   - 2026-11-27 (#1815 sweep): 14 → 7 blocks (11 cases). Three separate
//     uses-tracking its collapsed into one it.each with full-array write
//     censuses; three separate refusals (0-use Long Rest, hit-die
//     insufficient, bloodied block) collapsed into one refusal it.each with
//     a widened zero-spend census (rollExpression, rollExpressionMaximized,
//     getHitDieSize, computeHitDieRecovery, applyHealingDirectly,
//     logHealingToSSE, setRuntimeValue === []); 'no generic uses key for
//     hit_die_roll' folded into the hit-die allow-path census (auto.uses 2
//     now configured there — the single shortRestHitDice write proves it);
//     three maximize/reroll/plain its collapsed into one branch it.each.
//     setCallsForKeys key-filter helper deleted (superseded by full-array
//     censuses). NEW pin: gateHitDiceCost `?? playerStats.level` default.
//   - 2026-12-13 (#1815 re-sweep): 14 → 13 cases. Dispatch test slimmed to
//     the routing law (no-resolveTarget + self-targeted heal census + the
//     popup copy that discriminates a kit refusal; the full success commit
//     census is secondWind t1's). Refusal family's description-sniffing
//     addEntry conditional became a per-case refusalLog field. Hit-die allow
//     and bloodied-boundary full-popup toEquals collapsed to description
//     assertions (popup schema stays pinned by the refusal family + secondWind
//     t1). rollHeal 'neither flag' case removed — the plain branch is pinned
//     by the hit-die allow-path's plain rollExpression census. Bloodied
//     boundary name fixed: 7+5=12 ≤ 15 never clamped ("clamping the heal
//     honestly" was false).
//   - 2026-12-19 (owner ruling Q6 EXTEND): hit-die lane Durable floor — 3 new
//     pins after the allow path (the row floors the base up, a 3×CON row
//     proves the value rides the ROW not a hardcode, an unresolvable row
//     refuses LOUDLY and the base stands). The #755 machinery
//     (computeDurableHitDieFloor) moved to restRules-constants.js and is
//     imported UNMOCKED here — the pins ride the REAL evaluator end-to-end.
//   - 2026-12-25 (trim pass): 24 → 20 cases. Both NaN-GATE it.each 4 → 2
//     faces — same convention as healingHandler.targeted.test.js: 'abc' rides
//     the Number()→NaN path that {} and a stored NaN also ride; Infinity keeps
//     the isFinite-vs-isNaN discrimination. The two Durable-floor allow pins
//     consolidated into ONE it.each (identical skeleton; the real feats.json
//     '2 * CON modifier_min_2' row at CON 2 vs a '3 *' row at CON 3 proving
//     the floor rides the row, not a hardcode); the unresolvable-row loud
//     refusal stays standalone (different failure face). Considered and NOT
//     added: a self-lane roll-null refusal (the identical 4-line idiom is
//     pinned in battleMedic/targeted/healerKit) and a self-lane Disciple of
//     Life strip pin (resolveFeatureHealBonuses is ONE shared function, pinned
//     DoL-only-vs-mixed by targeted).
//
// PROD FLAGS (test-only task, prod untouched):
//   - healingHandler.js exports `handle` (this lane's subject) plus
//     `hasHealersKit` and `HEALER_KIT_TENDED_KEY` (added later for the
//     healer-feat kit-stabilize lane — pinned by the healerKit/battleMedic
//     suites, not re-pinned here). No dead exports
//     (applyPostDamageMasteryEffects orphan precedent checked).
//   - former defects NOT laundered here (unreachable from the self lane) are
//     FIXED and pinned by the targeted lane: ally heals used to clamp against
//     the HEALER max HP (healingHandler.js now resolves the ALLY max via
//     resolveTargetMaxHp — targeted pins the ally frame), and the Healer feat
//     used to pass the raw expression STRING as the apply amount (now
//     resolves-or-refuses to a number).
//   - battleMedic's broken /api/data/classes fetch fallback flag stands;
//     unreachable from this lane (kit path only).
//
// Deterministic: all seams mocked, no timers, inert fetch from setup.

import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks BEFORE imports ───────────────────────────────────────

// W13=G12c: refusal rows (common/refusalLog.js → addEntry) need a spy surface.
vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn().mockResolvedValue({}),
}));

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
import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as restRules from '../../../rules/effects/restRules.js';
import * as healingRoll from '../../common/healingRoll.js';
import * as automationService from '../../../combat/automation/automationService.js';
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
    abilities: [{ name: 'Constitution', bonus: 2 }],
    ...overrides,
  };
}

function makeAction(automation = {}) {
  return {
    name: 'Healing Touch',
    automation: {
      type: 'self_healing',
      ...automation,
    },
  };
}

// Keyed runtime reads: only the named keys carry values, everything else
// stays uninitialized (exercises the `?? auto.uses` / `?? level` defaults
// honestly instead of leaking one value across every key lookup).
function runtimeMap(map) {
  runtimeState.getRuntimeValue.mockImplementation((name, key) => map[key]);
}

// ── Tests ──────────────────────────────────────────────────────

describe('healingHandler self_healing', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    diceRoller.rollExpression.mockReturnValue({ total: 5, rolls: [5], modifier: 0 });
    diceRoller.rollExpressionMaximized.mockReturnValue({ total: 8, rolls: [8], modifier: 0 });
    automationService.resolveHealingBonusesWithDetails.mockReturnValue({ totalBonus: 0, details: [] });
    automationService.hasHealingMaximizationForTarget.mockReturnValue(false);
    automationService.hasRerollHealingOnes.mockReturnValue(false);
    runtimeState.getRuntimeValue.mockReturnValue(undefined);
    // Clamp against the stats actually handed in — no hidden 15/20 mirror
    // constant (run2#1828 lesson): actualHeal/description compute per fixture.
    healingRoll.applyHealingDirectly.mockImplementation((ps, targetName, amount) => {
      const current = ps.currentHitPoints;
      const max = ps.maxHitPoints ?? ps.hitPoints;
      const newHp = Math.min(max, current + amount);
      return { newHp, maxHp: max, actualHeal: newHp - current };
    });
  });

  // ── handle() self dispatch ─────────────────────────────────

  it('routes self_healing past the requiresHealersKit guard to the self path — no resolveTarget, self-targeted heal, popup copy that is not a kit refusal', async () => {
    // isSelf=true must bypass the kit branch (`!isSelf &&` in handle()): a
    // broken route lands in handleHealersKit, which refuses with "requires a
    // Healer's Kit" (no inventory here) and never applies the heal.
    const ps = makePlayerStats();
    const action = makeAction({
      healExpression: '1d4+2',
      requiresHealersKit: true,
    });

    const result = await handle(action, ps, campaignName, null);

    expect(targetResolver.resolveTarget.mock.calls).toEqual([]);
    expect(healingRoll.applyHealingDirectly.mock.calls).toEqual([
      [ps, 'TestHealer', 5, campaignName],
    ]);
    expect(result.payload.description).toBe('Healing Touch: 1d4+2=5 (5) — Regained 5 HP (0 uses remaining).');
  });

  // ── Uses tracking: usesKeyFor resource keys ───────────────

  it.each([
    {
      case: 'derived name-based key',
      automation: { uses: 3 },
      runtime: { healingTouchUses: 3 },
      key: 'healingTouchUses',
      remaining: 2,
    },
    {
      case: 'explicit resourceKey override',
      automation: { uses: 2, resourceKey: 'customUses' },
      runtime: { customUses: 2 },
      key: 'customUses',
      remaining: 1,
    },
    {
      case: 'uninitialized read defaults to auto.uses',
      automation: { uses: 5 },
      runtime: {},
      key: 'healingTouchUses',
      remaining: 4,
    },
  ])('uses bookkeeping — $case: reads the resolved key, commits exactly one decrement with skipSync', async ({ automation, runtime, key, remaining }) => {
    runtimeMap(runtime);
    const ps = makePlayerStats();

    const result = await handle(
      makeAction({ healExpression: '1d4', ...automation }),
      ps,
      campaignName,
      null,
    );

    expect(runtimeState.getRuntimeValue).toHaveBeenCalledWith('TestHealer', key, campaignName);
    // Full-array census: the override case proves the derived key is never
    // written; the default case proves `?? auto.uses` seeds the countdown.
    expect(runtimeState.setRuntimeValue.mock.calls).toEqual([
      ['TestHealer', key, remaining, campaignName, true],
    ]);
    expect(result.payload.description).toBe(
      `Healing Touch: 1d4=5 (5) — Regained 5 HP (${remaining} ${remaining === 1 ? 'use' : 'uses'} remaining).`,
    );
  });

  // ── Refusal family: zero-spend censuses ────────────────────

  it.each([
    {
      case: 'tracked uses exhausted, reporting the Long-Rest recharge ternary off the derived key',
      automation: { healExpression: '1d4', uses: 1, recharge: 'long_rest' },
      psOverrides: {},
      runtime: { healingTouchUses: 0 },
      // Short-Rest twin text is pinned by secondWind — not re-pinned here.
      description: 'Healing Touch has no uses remaining. Recharges on a Long Rest.',
      // W13=G12c promotion (G11-a list): the gateTrackedUses arm logs exactly
      // one refusal row. W13=A (2026-12-15): the non-uses refusal cases
      // (hit-dice / bloodied) now log their own rows too — see their refusalLog.
      refusalLog: {
        type: 'automation',
        automationType: 'healing_touch_refused',
        reason: 'no_uses_remaining',
        description: 'Healing Touch refused: no uses remaining (recharges on a Long Rest). Nothing spent.',
      },
    },
    {
      case: 'hit-dice cost gate short of the stored pool',
      automation: { healExpression: 'hit_die_roll', hitDiceCost: 3 },
      psOverrides: {},
      runtime: { shortRestHitDice: 1 },
      description: 'Healing Touch requires 3 hit die(s) to use. You have 1 remaining.',
      refusalLog: {
        type: 'automation',
        automationType: 'healing_touch_refused',
        reason: 'insufficient_hit_dice',
        description: 'Healing Touch refused: requires 3 hit die(s) (you have 1 remaining). Nothing spent.',
      },
    },
    {
      case: 'stored hit dice default to character level when uninitialized',
      automation: { healExpression: 'hit_die_roll', hitDiceCost: 6 },
      psOverrides: {},
      runtime: {},
      description: 'Healing Touch requires 6 hit die(s) to use. You have 5 remaining.',
      refusalLog: {
        type: 'automation',
        automationType: 'healing_touch_refused',
        reason: 'insufficient_hit_dice',
        description: 'Healing Touch refused: requires 6 hit die(s) (you have 5 remaining). Nothing spent.',
      },
    },
    {
      case: 'bloodiedOnly while above half HP',
      automation: { healExpression: '1d4', bloodiedOnly: true },
      psOverrides: { currentHitPoints: 15, maxHitPoints: 20 },
      runtime: {},
      description: 'Healing Touch can only be used when Bloodied (at half HP or less).',
      refusalLog: {
        type: 'automation',
        automationType: 'healing_touch_refused',
        reason: 'not_bloodied',
        description: 'Healing Touch refused: can only be used when Bloodied (at half HP or less). Nothing spent.',
      },
    },
  ])('refusal — $case touches nothing', async ({ automation, psOverrides, runtime, description, refusalLog }) => {
    runtimeMap(runtime);

    const result = await handle(makeAction(automation), makePlayerStats(psOverrides), campaignName, null);

    expect(result).toEqual({
      type: 'popup',
      payload: {
        type: 'automation_info',
        name: 'Healing Touch',
        automationType: 'self_healing',
        description,
      },
    });
    expect(diceRoller.rollExpression.mock.calls).toEqual([]);
    expect(diceRoller.rollExpressionMaximized.mock.calls).toEqual([]);
    expect(restRules.getHitDieSize.mock.calls).toEqual([]);
    expect(restRules.computeHitDieRecovery.mock.calls).toEqual([]);
    expect(healingRoll.applyHealingDirectly.mock.calls).toEqual([]);
    expect(healingRoll.logHealingToSSE.mock.calls).toEqual([]);
    if (refusalLog) {
      expect(addEntry).toHaveBeenCalledTimes(1);
      expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining(refusalLog));
    } else {
      expect(addEntry).not.toHaveBeenCalled();
    }
    expect(runtimeState.setRuntimeValue.mock.calls).toEqual([]);
  });

  // ── NaN-GATE family PART 2(3) (fixpass⚠#361 remainder) ──────
  // gateTrackedUses: a non-numeric uses bucket coerces to NaN through
  // Number(), and `NaN <= 0` is FALSE — pre-fix a corrupt bucket sailed the
  // gate and consumeSelfHealingUse wrote NaN−1. The guard refuses with the
  // gate's OWN popup (byte-identical to the exhaustion case above) but adds a
  // loud console.error and NO refusal-log row (a corrupt store is NOT a
  // uses-exhausted row — contrast the `refusalLog` case above, which logs one).
  // ZERO writes. Finite faces are covered by the uses-tracking it.each above.
  // Finiteness, not typeof — the two discriminating faces (same convention as
  // targeted's NaN-GATE): a string that coerces to NaN through Number() ('abc';
  // {} and a stored NaN ride the same path), and Infinity (isFinite rejects it;
  // an isNaN-only check would let it through and write Infinity−1).
  it.each([
    ['a non-numeric string', 'abc'],
    ['an infinite number', Infinity],
  ])('NaN-GATE corrupt gateTrackedUses (%s) refuses with the gate popup, zero writes, NO refusal row', async (_label, uses) => {
    runtimeMap({ healingTouchUses: uses });
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const result = await handle(
        makeAction({ healExpression: '1d4', uses: 1, recharge: 'long_rest' }),
        makePlayerStats(),
        campaignName,
        null,
      );
      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Healing Touch',
          automationType: 'self_healing',
          description: 'Healing Touch has no uses remaining. Recharges on a Long Rest.',
        },
      });
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        '[healingHandler] Refusing tracked-uses spend — stored uses bucket is not a finite number:',
        'TestHealer',
        'healingTouchUses',
      );
      expect(diceRoller.rollExpression.mock.calls).toEqual([]);
      expect(healingRoll.applyHealingDirectly.mock.calls).toEqual([]);
      expect(addEntry).not.toHaveBeenCalled();
      expect(runtimeState.setRuntimeValue.mock.calls).toEqual([]);
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });

  // ── NaN-GATE family PART 2(3) — gateHitDiceCost corrupt face ──────
  // (log-accuracy dispatch 2026-12-16): a corrupt shortRestHitDice bucket
  // coerces to NaN through Number(), and `NaN >= hitDiceCost` is FALSE —
  // pre-fix the gate refused through the EXHAUSTION face: a W13=A
  // 'insufficient_hit_dice' row + a "You have NaN remaining" popup. The
  // guard FAILS CLOSED with the leg's own defect-naming popup + loud
  // console.error + NO refusal-log row (a corrupt store is NOT an exhaustion
  // row — contrast the refusal family above, which logs one). The gate still
  // REFUSES (spend blocked — #362's c1 NOT-REPRODUCING verdict dependency
  // unchanged); only the attribution is honest. Finite faces are covered by
  // the refusal family it.each above (byte-identical). Finiteness, not typeof
  // — the two discriminating faces: 'abc' (Number()→NaN; {} and a stored NaN
  // ride the same path) and Infinity (isFinite rejects it; an isNaN-only check
  // would sail the gate on Infinity−1).
  it.each([
    ['a non-numeric string', 'abc'],
    ['an infinite number', Infinity],
  ])('NaN-GATE corrupt gateHitDiceCost (%s) refuses with the defect popup, zero writes, NO refusal row', async (_label, dice) => {
    runtimeMap({ shortRestHitDice: dice });
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const result = await handle(
        makeAction({ healExpression: 'hit_die_roll', hitDiceCost: 3 }),
        makePlayerStats(),
        campaignName,
        null,
      );
      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Healing Touch',
          automationType: 'self_healing',
          description: 'Healing Touch could not be used — its stored hit dice count is invalid. Nothing was spent.',
        },
      });
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        '[healingHandler] Refusing hit-dice cost gate — stored shortRestHitDice is not a finite number:',
        'TestHealer',
      );
      expect(diceRoller.rollExpression.mock.calls).toEqual([]);
      expect(healingRoll.applyHealingDirectly.mock.calls).toEqual([]);
      expect(addEntry).not.toHaveBeenCalled();
      expect(runtimeState.setRuntimeValue.mock.calls).toEqual([]);
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });

  // ── Expression substitution ────────────────────────────────

  it("substitutes 'fighter level' with the 1 fallback when level is missing", async () => {
    // Level-present substitution ('1d10 + fighter level' → '1d10 + 18')
    // is owned by secondWind t1 — this pins only the `|| 1` default.
    const ps = makePlayerStats({ level: undefined });
    const action = makeAction({ healExpression: '1d4 + fighter level' });

    await handle(action, ps, campaignName, null);

    expect(diceRoller.rollExpression.mock.calls).toEqual([['1d4 + 1']]);
  });

  // ── Hit die roll: allow path ───────────────────────────────

  it('hit_die_roll allow path: rolls the hit die, heals computeHitDieRecovery(6, 3), commits only the shortRestHitDice decrement even with auto.uses configured', async () => {
    // The full-array write census is the no-generic-uses-key-side-effect law:
    // uses: 2 is configured yet only the dice bucket moves. CON-variant
    // (6, 3) is this lane's handoff pin; secondWind keeps (23, 5).
    runtimeMap({ shortRestHitDice: 3 });
    restRules.getHitDieSize.mockReturnValue(10);
    restRules.computeHitDieRecovery.mockReturnValue(7);
    diceRoller.rollExpression.mockReturnValue({ total: 6, rolls: [6], modifier: 0 });

    const ps = makePlayerStats({
      abilities: [{ name: 'Constitution', bonus: 3 }],
    });
    const action = makeAction({
      healExpression: 'hit_die_roll',
      hitDiceCost: 1,
      uses: 2,
    });

    const result = await handle(action, ps, campaignName, null);

    expect(restRules.getHitDieSize.mock.calls).toEqual([[ps]]);
    expect(diceRoller.rollExpression.mock.calls).toEqual([['1d10']]);
    expect(restRules.computeHitDieRecovery.mock.calls).toEqual([[6, 3]]);
    expect(healingRoll.applyHealingDirectly.mock.calls).toEqual([
      [ps, 'TestHealer', 7, campaignName],
    ]);
    expect(runtimeState.setRuntimeValue.mock.calls).toEqual([
      ['TestHealer', 'shortRestHitDice', 2, campaignName, true],
    ]);
    expect(result.payload.description).toBe('Healing Touch: 1d10=6 (6) — Regained 7 HP (2 hit dice remaining).');
  });

  // Class A (modifier-laundering family) regression: the retired `|| 0` tail
  // LAUNDERED a missing/corrupt Constitution row into a fabricated +0 folded
  // into computeHitDieRecovery → applyHealingDirectly writes the heal + the
  // hit-die decrement. resolveSelfHealingRoll's null contract refuses BEFORE
  // the HP write and the dice spend (zero writes). Rules-true 0/negative CON
  // is finite and folds signed unchanged (the faces below pin the
  // pass-through; the (6, 3) variant is the allow-path pin above).
  it.each([
    ['missing Constitution row', []],
    ['Constitution row without bonus', [{ name: 'Constitution' }]],
    ['non-numeric Constitution bonus', [{ name: 'Constitution', bonus: 'abc' }]],
  ])('hit_die_roll refuses with %s: loud console.error, zero writes', async (_label, abilities) => {
    runtimeMap({ shortRestHitDice: 3 });
    restRules.getHitDieSize.mockReturnValue(10);
    restRules.computeHitDieRecovery.mockReturnValue(7);
    diceRoller.rollExpression.mockReturnValue({ total: 6, rolls: [6], modifier: 0 });

    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const ps = makePlayerStats({ abilities });
      const action = makeAction({ healExpression: 'hit_die_roll', hitDiceCost: 1 });

      const result = await handle(action, ps, campaignName, null);

      expect(consoleErrorSpy).toHaveBeenCalledWith(
        expect.stringContaining('refusing hit-die recovery — the Constitution bonus is missing or corrupt'),
      );
      expect(result).toBeNull();
      expect(restRules.computeHitDieRecovery).not.toHaveBeenCalled();
      expect(healingRoll.applyHealingDirectly).not.toHaveBeenCalled();
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });

  it.each([0, -2])('hit_die_roll folds a rules-true CON bonus=%i unchanged — computeHitDieRecovery receives it verbatim', async (conBonus) => {
    runtimeMap({ shortRestHitDice: 3 });
    restRules.getHitDieSize.mockReturnValue(10);
    restRules.computeHitDieRecovery.mockReturnValue(7);
    diceRoller.rollExpression.mockReturnValue({ total: 6, rolls: [6], modifier: 0 });

    const ps = makePlayerStats({ abilities: [{ name: 'Constitution', bonus: conBonus }] });
    const action = makeAction({ healExpression: 'hit_die_roll', hitDiceCost: 1 });

    const result = await handle(action, ps, campaignName, null);

    expect(restRules.computeHitDieRecovery.mock.calls).toEqual([[6, conBonus]]);
    expect(healingRoll.applyHealingDirectly.mock.calls).toEqual([
      [ps, 'TestHealer', 7, campaignName],
    ]);
    expect(result.payload.description).toBe('Healing Touch: 1d10=6 (6) — Regained 7 HP (2 hit dice remaining).');
  });

  // ── Hit die roll: Durable floor (PP60 row 6 / owner ruling Q6 2026-12-19) ──

  // The feat text "When you roll a Hit Die to regain hit points" covers EVERY
  // hit-die healing lane, so this self lane gets the same row-driven floor the
  // short-rest modal applies (#755) — through the SAME shared machinery
  // (restRules-constants.computeDurableHitDieFloor; single source of truth, no
  // duplicated floor logic). That module is NOT mocked here (healingHandler
  // imports it directly), so these pins ride the REAL evaluator: the
  // collector-built passive envelope's own bonusExpression decides the floor
  // value. The refusal tag '[ShortRestModal]' is FROZEN by the #755 pin —
  // asserted as-is. The allow-path pin above stays the without-the-feat twin
  // (no automation key → machinery null → base stands).
  const DURABLE_PASSIVE = {
    // The collected Durable passive exactly as the collector builds it (the
    // passive_buff envelope carries the feats.json row's bonusExpression
    // verbatim) — same shape as ShortRestModal.durableFloor.test.jsx.
    type: 'passive_buff',
    name: 'Durable',
    effect: 'min_hp_recovery_hit_die',
    bonusExpression: '2 * CON modifier_min_2',
    hasAutomation: true,
  };

  // Two faces, one skeleton: the REAL feats.json row ('2 * CON
  // modifier_min_2', feats.json:200) at CON 2 lifts the base recovery (mocked
  // 2) to its floor of 4; the '3 *' row at CON 3 floors 9 — proving the value
  // rides the ROW's bonusExpression, not a hardcode (a hardcoded 2×CON would
  // give 6). Both faces assert the computeHitDieRecovery CON variant too.
  it.each([
    {
      case: 'the real 2×CON row at CON 2 floors 4, lifting the base (mocked 2)',
      conBonus: 2,
      bonusExpression: '2 * CON modifier_min_2',
      floor: 4,
    },
    {
      case: 'a 3×CON row at CON 3 floors 9 over base 2 — the value rides the row, not a hardcode',
      conBonus: 3,
      bonusExpression: '3 * CON modifier_min_2',
      floor: 9,
    },
  ])('hit_die_roll lane applies the Durable floor — $case', async ({ conBonus, bonusExpression, floor }) => {
    runtimeMap({ shortRestHitDice: 3 });
    restRules.getHitDieSize.mockReturnValue(10);
    restRules.computeHitDieRecovery.mockReturnValue(2);
    diceRoller.rollExpression.mockReturnValue({ total: 6, rolls: [6], modifier: 0 });

    const ps = makePlayerStats({
      abilities: [{ name: 'Constitution', bonus: conBonus }],
      automation: { passives: [{ ...DURABLE_PASSIVE, bonusExpression }], actions: [] },
    });
    const action = makeAction({ healExpression: 'hit_die_roll', hitDiceCost: 1 });

    const result = await handle(action, ps, campaignName, null);

    expect(restRules.computeHitDieRecovery.mock.calls).toEqual([[6, conBonus]]);
    expect(healingRoll.applyHealingDirectly.mock.calls).toEqual([
      [ps, 'TestHealer', floor, campaignName],
    ]);
    expect(result.payload.description).toBe(`Healing Touch: 1d10=6 (6) — Regained ${floor} HP (2 hit dice remaining).`);
  });

  it('an unresolvable row expression refuses the floor LOUDLY (console.error, never a silent NaN): the base recovery stands', async () => {
    runtimeMap({ shortRestHitDice: 3 });
    restRules.getHitDieSize.mockReturnValue(10);
    restRules.computeHitDieRecovery.mockReturnValue(2);
    diceRoller.rollExpression.mockReturnValue({ total: 6, rolls: [6], modifier: 0 });

    const ps = makePlayerStats({
      abilities: [{ name: 'Constitution', bonus: 2 }],
      automation: {
        passives: [{ ...DURABLE_PASSIVE, bonusExpression: 'abc' }],
        actions: [],
      },
    });
    const action = makeAction({ healExpression: 'hit_die_roll', hitDiceCost: 1 });

    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const result = await handle(action, ps, campaignName, null);
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        '[ShortRestModal] Durable floor expression could not be resolved:', 'abc',
      );
      expect(healingRoll.applyHealingDirectly.mock.calls).toEqual([
        [ps, 'TestHealer', 2, campaignName],
      ]);
      expect(result.payload.description).toBe('Healing Touch: 1d10=6 (6) — Regained 2 HP (2 hit dice remaining).');
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });

  // ── Bloodied only: allow boundary ──────────────────────────

  it('bloodiedOnly allows at exactly floor(maxHp/2) on an odd max (7 of 15) — the `<=` boundary', async () => {
    const ps = makePlayerStats({ currentHitPoints: 7, maxHitPoints: 15 });
    const action = makeAction({ healExpression: '1d4', bloodiedOnly: true });

    const result = await handle(action, ps, campaignName, null);

    expect(healingRoll.applyHealingDirectly.mock.calls).toEqual([
      [ps, 'TestHealer', 5, campaignName],
    ]);
    expect(result.payload.description).toBe('Healing Touch: 1d4=5 (5) — Regained 5 HP (0 uses remaining).');
  });

  // ── rollHeal branch selection (SELF-scoped probes) ─────────

  // The plain (no-flag) branch is NOT re-pinned here: it is the default
  // probe config of every allow-path test above, and the hit-die allow-path
  // census pins rollExpression('1d10') with no options through the same
  // resolveSelfHealingRoll wiring.
  it.each([
    {
      case: 'maximization',
      maximize: true,
      rerollOnes: false,
      rollCalls: [],
      maximizedCalls: [['1d6']],
    },
    {
      case: 'reroll-ones',
      maximize: false,
      rerollOnes: true,
      rollCalls: [['1d6', { rerollOnes: true }]],
      maximizedCalls: [],
    },
  ])('rollHeal selects the $case branch after probing maximization scoped to the SELF target', async ({ maximize, rerollOnes, rollCalls, maximizedCalls }) => {
    automationService.hasHealingMaximizationForTarget.mockReturnValue(maximize);
    automationService.hasRerollHealingOnes.mockReturnValue(rerollOnes);
    const ps = makePlayerStats();

    await handle(makeAction({ healExpression: '1d6' }), ps, campaignName, null);

    expect(automationService.hasHealingMaximizationForTarget.mock.calls).toEqual([
      [ps, 'TestHealer', campaignName],
    ]);
    expect(automationService.hasRerollHealingOnes.mock.calls).toEqual([[ps]]);
    expect(diceRoller.rollExpression.mock.calls).toEqual(rollCalls);
    expect(diceRoller.rollExpressionMaximized.mock.calls).toEqual(maximizedCalls);
  });
});
