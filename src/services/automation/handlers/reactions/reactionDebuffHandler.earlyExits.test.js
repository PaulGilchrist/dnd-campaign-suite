// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25 — FRONT-DOOR GUARD lane over reactionDebuffHandler.js:
// the generic handle() early returns BEFORE EFFECT_ROUTES dispatch (automation/index.js
// `reaction_debuff` → handle). This file owns, in guard order:
//   1. requiresShield gate + hasShield/parseMagicItemName front-door entry:
//      the refusal pin (equipped item resolving to a non-shield) and the
//      $-titled gate-release family ('+1 Shield' bonus strip; malformed
//      '+ Shield' — the shared fix#201 parser drops the dangling '+' and
//      never eats the name; the ONLY pin in the octet proving THIS handler
//      runs the shared parser rather than the old substring(3) local one,
//      which yielded 'hield' and a catalog miss — '+1 Shield' alone cannot
//      tell them apart),
//   2. uses-exhausted gate via the uses_expression budget + rechargeLabel:
//      $-titled family pinning the numeric no-eval pass-through AND the
//      evaluateAutoExpression(uses_expression, playerStats) string-channel
//      ARG PIN (CANONICAL here — .uses.test.js header explicitly does not
//      restate it), one recharge-label leg per row: 'Long Rest' on the
//      numeric row and 'Short or Long Rest' on the string row (pinned
//      NOWHERE else in the family — the verbatim copy canon for BOTH labels
//      lives in these two rows; .uses.test.js defers here). The bardicUsesMax
//      budget CHANNEL of the same guard is owned by .uses.test.js (its W1(a)
//      floored-bard exhaustion refusal — "a floored bard at stored 0 refuses
//      exhausted"); the stampPatch decrement channels by .uses.test.js,
//   2b. corrupt-stored-bucket validate-first face (B3-2, the #361 NaN-GATE
//      idiom): `NaN <= 0` is FALSE, so a non-finite bucket would PASS the
//      exhaustion check and write NaN−1 through BOTH spend channels — the
//      guard refuses loudly BEFORE it (zero log rows: a corrupt store is NOT
//      a uses-exhausted row),
//   3. no-combat-context gate — CANONICAL family-wide: siblings deliberately
//      do not restate it,
//   4. no-target-resolved gate on the DEFAULT_EFFECT_ROUTE (handleBardicRoll
//      'requires a target' refusal — CANONICAL full-string owner; W13=A logs
//      a no_armed_target row via the lane's bardicRefuse canon).
// Every refusal leg pins the full-shape popup toEqual through the REAL
// infoPopup builder + the exact own-composition string + commit censuses
// (zero setRuntimeValue/setRuntimeObject/applyHealingToTarget everywhere;
// W13=A tail-B: EVERY refusal leg carries its '<cutting_words>_refused' row
// — exits 1/2/3/4 all log, pinned by count + objectContaining) plus guard
// ORDER: each exit proves the later seams never ran (ordered EXACT 2-arg
// getRuntimeValue read censuses; zero resolveTarget/resolveMapPositions/
// findLastAttack/isWithinRange calls; zero getCombatContext fetch where the
// gate precedes it). Exact literals subsume the old not.toContain negatives.
//
// Trim 2026-12-25 (exit-2b matrix 4 → 2 rows): the literal-NaN and
// grant-token-object rows are REMOVED — Number('abc'), Number({current,max})
// and Number(NaN) all land on the SAME !Number.isFinite branch (the object
// row adds no behavior; literal NaN is the weaker twin of Infinity: every
// guard that catches NaN also catches Infinity, so the Infinity row is the
// strict discriminator for !isFinite vs an isNaN-only guard). The kept pair
// spans both coercion classes (string→NaN, numeric→Infinity) and catches
// every plausible wrong guard (no guard, typeof-only, isNaN-only). Fixture
// trimmed to the fields the front-door path actually reads (name,
// _trackedResources, inventory/equipment via overrides).
// Trim 2026-12-13 (9 → 7 tests): the 'nothing is equipped' shield-refusal
// row is REMOVED — a degenerate zero-iteration loop fallthrough, strictly
// subsumed by the Longsword row (parse → catalog find → armor_category
// mismatch → false); the uses-exhaustion numeric+short_rest row is
// CONSOLIDATED into the string-channel row (both rechargeLabel legs survive:
// 'Short or Long Rest' moves onto the string row, the duplicate 'Long Rest'
// leg stays on the numeric row).
//
// NOT this lane (seam map in .attacksVsAlly.test.js header): route-internal
// findLastAttack/no-recent-roll gates + no_defender (attacksVsAlly,
// wardingFlare, defaultPath), latch gates (cuttingWords.latch,
// attacksVsAlly, branchesOfTheTree), range gates (disadvantage,
// attacksVsAlly), rage gate (branchesOfTheTree), the bardicUsesMax
// exhaustion PATH (uses.test.js). handle() itself has no no-attack-event or
// missing-automation guard — nothing pinned for those by design.
//
// Deterministic: vi.resetAllMocks + bare vi.fn factories with ALL lane
// defaults re-installed every beforeEach (no clearAllMocks residue, no
// factory-set impls, no *Once chains); infoPopup is the REAL dependency-free
// builder (family-wide mirror-mock purge); getDistanceFeet dropped from the
// rangeValidation mock (nothing in this handler's import graph consumes it).
// No FROZEN Date.now needed: every leg refuses at a gate (the refusal rows
// are pinned by count + objectContaining, not timestamp). getRuntimeValue is
// the 2-param (charKey, key) function — read censuses pin the exact source
// arity (#1878). Static contract strings + guard order; no churn expected
// when the app changes.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { handle } from './reactionDebuffHandler.js';

// ── Mocks BEFORE imports (bare vi.fn factories — every default is re-installed
//    in beforeEach; infoPopup is NOT mocked: real pure builder) ───────────────
vi.mock('../../common/targetResolver.js', () => ({
  resolveTarget: vi.fn(),
  resolveMapPositions: vi.fn(),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
  setRuntimeObject: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(),
}));

// getDistanceFeet dropped: nothing in this handler's import graph consumes it.
vi.mock('../../../rules/combat/rangeValidation.js', () => ({
  rangeToFeet: vi.fn(),
}));

vi.mock('../../../rules/combat/rangeCheck.js', () => ({
  isWithinRange: vi.fn(),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}));

vi.mock('../../../rules/combat/applyHealing.js', () => ({
  applyHealingToTarget: vi.fn(),
}));

vi.mock('../../common/damageRollback.js', () => ({
  findLastAttack: vi.fn(),
}));

vi.mock('../../../combat/automation/automationService.js', () => ({
  evaluateAutoExpression: vi.fn(),
}));

import * as targetResolver from '../../common/targetResolver.js';
import * as useRuntimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as logService from '../../../ui/logService.js';
import * as rangeCheck from '../../../rules/combat/rangeCheck.js';
import * as rangeValidation from '../../../rules/combat/rangeValidation.js';
import * as damageUtils from '../../../rules/combat/damageUtils.js';
import * as damageRollback from '../../common/damageRollback.js';
import * as applyHealing from '../../../rules/combat/applyHealing.js';
import * as automationService from '../../../combat/automation/automationService.js';

const campaignName = 'TestCampaign';
const mapName = 'DungeonMap';
const PLAYER = 'Bard';

// An in-range combat summary is needed only to PAST the combat-context gate;
// every refusal below happens before anything reads it.
const SUMMARY = { round: 1, creatures: [] };

const EMPTY_RESULT = {
  attackEvent: null,
  attackerName: null,
  targetName: null,
  primaryDamage: 0,
  secondaryDamage: 0,
  totalDamage: 0,
  damageTypes: [],
};

// The front-door path reads ONLY name + _trackedResources here (inventory/
// equipment ride through overrides for the shield gate) — the fixture carries
// no field no front-door guard consults.
function makePlayerStats(overrides = {}) {
  return {
    name: PLAYER,
    _trackedResources: {
      bardicInspirationUses: { current: 4, max: 4 },
    },
    ...overrides,
  };
}

// MERGES overrides onto the defaults (never replaces wholesale).
function makeAction(automation = {}) {
  return {
    name: 'Cutting Words',
    automation: {
      type: 'reaction_debuff',
      range: '60_ft',
      effect: '',
      uses_expression: null,
      recharge: 'long_rest',
      ...automation,
    },
  };
}

// Full own-composition refusal strings (handle()'s shield/uses/combat gates +
// handleBardicRoll's target gate) — the exact literals this lane canonicalises.
const SHIELD_REFUSAL = 'Cutting Words: You must be holding a Shield to use this Reaction.';
const TARGET_REFUSAL = 'Cutting Words requires a target. Select a creature in combat and try again.';
const COMBAT_REFUSAL = 'No combat context found. Cannot apply Cutting Words.';
const noUsesRefusal = (label) => `Cutting Words has no uses remaining. Recharges on a ${label}.`;

// REAL infoPopup envelope: full-shape equality pins the popup/automation_info
// envelope, the feature name, the exact refusal copy, and the automation
// object echo in ONE assertion.
const refusalPopup = (description, action) => ({
  type: 'popup',
  payload: {
    type: 'automation_info',
    name: 'Cutting Words',
    description,
    automation: action.automation,
  },
});

// Refusal touched no game state: no store write, no spend stamp, no heal.
// (W13=A tail-B: EVERY front-door refusal now carries its '<cutting_words>_
// refused' row — pinned per-lane by count + objectContaining, this file's
// unfrozen-clock idiom; the zero-log era ended with the tail-B dispatch.)
function expectZeroCommit() {
  expect(useRuntimeState.setRuntimeValue.mock.calls).toEqual([]);
  expect(useRuntimeState.setRuntimeObject.mock.calls).toEqual([]);
  expect(applyHealing.applyHealingToTarget.mock.calls).toEqual([]);
}

// Gate-ORDER pin shared by every exit BEFORE route dispatch: nothing the
// routes consult was touched (zero range reads, zero target lookups, zero
// attack-history fetches) and no spend/log row exists.
function expectRouteSeamsUntouched() {
  expect(targetResolver.resolveTarget).not.toHaveBeenCalled();
  expect(targetResolver.resolveMapPositions).not.toHaveBeenCalled();
  expect(damageRollback.findLastAttack).not.toHaveBeenCalled();
  expect(rangeCheck.isWithinRange).not.toHaveBeenCalled();
}

describe('reactionDebuffHandler — handle() front-door guards (before route dispatch)', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    // ALL lane defaults re-installed every test (no impl residue).
    useRuntimeState.getRuntimeValue.mockReturnValue(undefined);
    useRuntimeState.setRuntimeValue.mockResolvedValue(undefined);
    useRuntimeState.setRuntimeObject.mockResolvedValue(undefined);
    logService.addEntry.mockResolvedValue({});
    rangeCheck.isWithinRange.mockResolvedValue(true);
    // The bardic range face parses through rangeToFeet (resolveBardicRangeFeet,
    // validate-first before bardicRangeRefusal) — install the FAITHFUL
    // scalar-band parse (the real rangeToFeet is pure; its own lane owns it —
    // '60_ft' → 60, garbage/non-string → null = the resolver's corrupt face).
    // Every leg in THIS lane refuses before the range seam, so the mock is
    // never consulted here — it stays installed so the rig stays honest if a
    // leg ever reaches it (a bare vi.fn() would silently refuse a healthy leg).
    rangeValidation.rangeToFeet.mockImplementation((range) => {
      if (typeof range === 'number') return range;
      if (!range || typeof range !== 'string') return null;
      const match = range.toLowerCase().trim().replace(/_/g, ' ').match(/^(-?\d+(?:\.\d+)?)\s*(feet|foot|ft\.?)?$/);
      return match ? parseFloat(match[1]) : null;
    });
    damageRollback.findLastAttack.mockResolvedValue(EMPTY_RESULT);
    // getCombatContext resolves undefined by default: if a gate ever regressed
    // past its seam, the leg lands on the no-combat-context refusal, never a
    // route.
  });

  describe('early exit 1: requiresShield', () => {
    it('refuses with the exact shield copy when the equipped item resolves to a non-shield (Longsword): zero commits, every later gate unreferenced', async () => {
      const ps = makePlayerStats({
        inventory: { equipped: ['Longsword'] },
        equipment: [{ name: 'Longsword', weapon_category: 'martial_melee' }],
      });
      const action = makeAction({ requiresShield: true });

      const result = await handle(action, ps, campaignName, mapName);

      expect(result).toEqual(refusalPopup(SHIELD_REFUSAL, action));
      expectZeroCommit();
      // W13=A (unlogged-refusal family, tail-B): the shield refusal now logs
      // exactly one '<cutting_words>_refused' row via the fleet refusalLog seam
      // (this file's uses-gate canon) before the popup; token 'no_shield_
      // equipped' MINTED (no fleet equipment-prerequisite token — the
      // damageReductionHandler shape twin does not log). Count +
      // objectContaining, this file's idiom.
      expect(logService.addEntry).toHaveBeenCalledTimes(1);
      expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        type: 'automation',
        automationType: 'cutting_words_refused',
        reason: 'no_shield_equipped',
        characterName: PLAYER,
        description: 'Cutting Words refused: you must be holding a Shield to use this Reaction. Nothing spent.',
      }));
      // Guard order: the uses-budget channel was never READ and the combat
      // context never fetched.
      expect(useRuntimeState.getRuntimeValue.mock.calls).toEqual([]);
      expect(damageUtils.getCombatContext).not.toHaveBeenCalled();
      expectRouteSeamsUntouched();
    });

    it.each([
      { title: 'equipped "+1 Shield" (parseMagicItemName strips the bonus)', equipped: '+1 Shield' },
      { title: 'malformed "+ Shield" (shared fix#201 parser drops the dangling \'+\', never eats the name)', equipped: '+ Shield' },
    ])('releases the gate for $title: flow reaches the NEXT guard (exact no-combat copy; the old substring(3) parser yielded \'+ Shield\'→\'hield\' catalog miss)', async ({ equipped }) => {
      const ps = makePlayerStats({
        inventory: { equipped: [equipped] },
        equipment: [{ name: 'Shield', armor_category: 'Shield' }],
      });
      const action = makeAction({ requiresShield: true });

      const result = await handle(action, ps, campaignName, mapName);

      // Gate released: the uses gate READ the bardic budget channel exactly
      // once (ordered exact 2-arg census), then the combat-context gate
      // refused — the shield refusal never fired (the exact literal above
      // subsumes it).
      expect(damageUtils.getCombatContext).toHaveBeenCalledWith(campaignName);
      expect(result).toEqual(refusalPopup(COMBAT_REFUSAL, action));
      expect(useRuntimeState.getRuntimeValue.mock.calls).toEqual([[PLAYER, 'bardicInspirationUses']]);
      expectZeroCommit();
      expectRouteSeamsUntouched();
      // W13=A (tail-B): the fall-through lands on the no-combat-context gate,
      // which now logs its fleet row ('no_combat_context' — the
      // reactionDamageHandler:806 twin). Count + objectContaining.
      expect(logService.addEntry).toHaveBeenCalledTimes(1);
      expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        type: 'automation',
        automationType: 'cutting_words_refused',
        reason: 'no_combat_context',
        characterName: PLAYER,
        description: 'Cutting Words refused: no combat context found. Nothing spent.',
      }));
    });
  });

  describe('early exit 2: uses exhausted (uses_expression budget) + recharge label', () => {
    it.each([
      { title: 'numeric uses_expression passes through unevaluated; long_rest recharges on a Long Rest', expr: 3, recharge: 'long_rest', label: 'Long Rest' },
      { title: 'string uses_expression routes through evaluateAutoExpression; short_rest recharges on a Short or Long Rest', expr: 'proficiency_bonus', recharge: 'short_rest', label: 'Short or Long Rest' },
    ])('refuses with the exact uses copy when exhausted via $title: zero commits, combat fetch unreferenced', async ({ expr, recharge, label }) => {
      const ps = makePlayerStats({});
      const action = makeAction({ uses_expression: expr, recharge });
      // Per-case fixture: budget max 2, stored current 0 ⇒ exhausted.
      automationService.evaluateAutoExpression.mockReturnValue(2);
      useRuntimeState.getRuntimeValue.mockReturnValue(0);

      const result = await handle(action, ps, campaignName, mapName);

      expect(result).toEqual(refusalPopup(noUsesRefusal(label), action));
      expect(useRuntimeState.setRuntimeValue.mock.calls).toEqual([]);
      expect(useRuntimeState.setRuntimeObject.mock.calls).toEqual([]);
      expect(applyHealing.applyHealingToTarget.mock.calls).toEqual([]);
      // W13=G12c promotion (G11-b list): the uses-exhausted arm now logs
      // exactly one '<cutting_words>_refused' row before the popup; the other
      // early exits (shield/combat/target) stay zero-commit.
      expect(logService.addEntry).toHaveBeenCalledTimes(1);
      expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        type: 'automation',
        automationType: 'cutting_words_refused',
        reason: 'no_uses_remaining',
        description: `Cutting Words refused: no uses remaining (recharges on a ${label}). Nothing spent.`,
      }));
      // Guard order: refusal short-circuits before the combat-context fetch.
      expect(damageUtils.getCombatContext).not.toHaveBeenCalled();
      expectRouteSeamsUntouched();
      // CANONICAL uses_expression channel pins (uses.test.js defers to this
      // file): numeric never evaluates; the string channel pins the exact
      // evaluateAutoExpression(uses_expression, playerStats) args.
      if (typeof expr === 'number') {
        expect(automationService.evaluateAutoExpression).not.toHaveBeenCalled();
      } else {
        expect(automationService.evaluateAutoExpression).toHaveBeenCalledWith(expr, ps);
      }
      // Exactly one budget READ on the feature-derived key (uses_expression
      // shadows the tracked bardic budget) — ordered exact 2-arg census.
      expect(useRuntimeState.getRuntimeValue.mock.calls).toEqual([[PLAYER, 'cuttingWordsUses']]);
    });
  });

  // B3-2 (#361 NaN-GATE face — validate-first guard, #690 mantleUsesGate
  // precedent): the exhaustion check coerces the stored bucket through
  // Number(); `NaN <= 0` is FALSE, so a corrupt bucket would PASS the check
  // and BOTH spend channels (buildBardicStampPatch + spendUse) would write
  // NaN−1. The guard refuses loudly BEFORE the check. The ?? default leg is
  // provably finite (fixture max 4 > 0, W1(a)-floored), so non-finite can
  // ONLY be the stored bucket. Trim 2026-12-25: the literal-NaN and
  // grant-token-object rows are REMOVED — Number('abc'), Number({current,max})
  // and Number(NaN) all land on the SAME !Number.isFinite branch; the kept
  // pair spans both coercion classes (string→NaN, numeric→Infinity — the
  // strict !isFinite-vs-isNaN discriminator).
  describe('early exit 2b: corrupt stored uses bucket (validate-first, fails closed)', () => {
    it.each([
      ['a non-numeric string', 'abc'],
      ['an infinite number', Infinity],
    ])('refuses loudly when the stored bucket is %s: exact defect popup + console.error, zero commits, ZERO log rows, combat fetch unreferenced', async (_label, stored) => {
      const ps = makePlayerStats({});
      const action = makeAction({});
      useRuntimeState.getRuntimeValue.mockReturnValue(stored);
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const result = await handle(action, ps, campaignName, mapName);

        expect(result).toEqual(refusalPopup('Cutting Words could not be used — its stored uses bucket is invalid. Nothing was spent.', action));
        expect(consoleErrorSpy).toHaveBeenCalledWith(
          '[reactionDebuffHandler] Refusing Cutting Words — stored uses bucket is not a finite number:',
          PLAYER,
          'bardicInspirationUses',
        );
        expectZeroCommit();
        // A corrupt store is NOT a uses-exhausted row — the developer guard
        // stays console-only (refusalLog header law).
        expect(logService.addEntry).not.toHaveBeenCalled();
        // Guard order: the refusal precedes the combat-context fetch.
        expect(damageUtils.getCombatContext).not.toHaveBeenCalled();
        expectRouteSeamsUntouched();
        // The single budget read on the tracked bardic key (fixture max 4).
        expect(useRuntimeState.getRuntimeValue.mock.calls).toEqual([[PLAYER, 'bardicInspirationUses']]);
      } finally {
        consoleErrorSpy.mockRestore();
      }
    });
  });

  describe('early exit 3: no combat context (CANONICAL full-string owner)', () => {
    it('refuses with the exact no-combat-context copy before any route dispatch: zero commits, every route seam untouched', async () => {
      const ps = makePlayerStats({});
      const action = makeAction({ uses_expression: 3 });
      // Per-case fixture: current 2 > 0 ⇒ the uses gate passes.
      useRuntimeState.getRuntimeValue.mockReturnValue(2);
      // getCombatContext default-resolves undefined ⇒ this gate refuses.

      const result = await handle(action, ps, campaignName, mapName);

      expect(damageUtils.getCombatContext).toHaveBeenCalledWith(campaignName);
      expect(result).toEqual(refusalPopup(COMBAT_REFUSAL, action));
      expectRouteSeamsUntouched();
      expect(useRuntimeState.getRuntimeValue.mock.calls).toEqual([[PLAYER, 'cuttingWordsUses']]);
      expectZeroCommit();
      // W13=A (unlogged-refusal family, tail-B): the no-combat-context refusal
      // now logs exactly one '<cutting_words>_refused' row via the fleet
      // refusalLog seam before the popup; token 'no_combat_context' REUSED
      // (fleet PP19 — the reactionDamageHandler:806 byte-structural twin).
      // Count + objectContaining, this file's idiom.
      expect(logService.addEntry).toHaveBeenCalledTimes(1);
      expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        type: 'automation',
        automationType: 'cutting_words_refused',
        reason: 'no_combat_context',
        characterName: PLAYER,
        description: 'Cutting Words refused: no combat context found. Nothing spent.',
      }));
    });
  });

  describe('early exit 4: no target resolved on the default route (CANONICAL full-string owner)', () => {
    it('refuses with the exact requires-a-target copy when resolveTarget returns null: route first seam, every later seam untouched', async () => {
      const ps = makePlayerStats({});
      const action = makeAction({});
      // Per-case fixtures: past the uses gate (stored undefined ⇒ bardic max
      // 4) and the combat gate, so the DEFAULT route actually dispatches.
      damageUtils.getCombatContext.mockResolvedValue(SUMMARY);
      targetResolver.resolveTarget.mockResolvedValue(null);

      const result = await handle(action, ps, campaignName, mapName);

      expect(result).toEqual(refusalPopup(TARGET_REFUSAL, action));
      expect(targetResolver.resolveTarget).toHaveBeenCalledWith(campaignName, PLAYER);
      // Gate order INSIDE the route: the target refusal precedes the range
      // seam, the attack-history fetch, and every latch/marker READ — only
      // the front-door budget read happened all test.
      expect(targetResolver.resolveMapPositions).not.toHaveBeenCalled();
      expect(damageRollback.findLastAttack).not.toHaveBeenCalled();
      expect(rangeCheck.isWithinRange).not.toHaveBeenCalled();
      expect(useRuntimeState.getRuntimeValue.mock.calls).toEqual([[PLAYER, 'bardicInspirationUses']]);
      // W13=A: the target gate now logs exactly one '<cutting_words>_refused'
      // row via the lane's OWN bardicRefuse canon (the range +
      // gateBardicReaction faces already route through it) before the popup;
      // every other commit channel stays zero. Unfrozen clock ⇒ count +
      // objectContaining, no timestamp (this file's idiom — exit-2 twin).
      expect(logService.addEntry).toHaveBeenCalledTimes(1);
      expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        type: 'automation',
        characterName: PLAYER,
        automationType: 'cutting_words_refused',
        name: 'Cutting Words',
        reason: 'no_armed_target',
        description: TARGET_REFUSAL,
      }));
      expect(useRuntimeState.setRuntimeValue.mock.calls).toEqual([]);
      expect(useRuntimeState.setRuntimeObject.mock.calls).toEqual([]);
      expect(applyHealing.applyHealingToTarget.mock.calls).toEqual([]);
    });
  });
});