// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Base-canon lane for the conditionEffects engine (conditionEffects.js).
// Owned HERE: the CONDITIONS_THAT_CANNOT_ACT data set, the per-condition handler census
// (exact changed-fields diff vs defaults = zero-leak falsifier), the
// applyTargetEffect dispatch-order faces (early handler + the surviving generic
// channel in one te; the LATE-over-generic save-bundle face was RETIRED with
// the family in fixpass#1239), the #996
// foresight/bolster reason-ledger pin, the baseline net-math of
// getNetAttackMode / combineAttackModes, and the hasSaveModifier /
// hasSaveAdvantage / hasBeaconOfHope readers.
//
// Family map (verified — nothing re-driven here):
//   per-te / per-modifier fold canon + registry-wide te dispatch census
//     → conditionEffectsCompute.test.js (#820 golden-once iterates the REAL
//       registry with EXACT folds; the old base "dispatches without throwing"
//       each was strictly weaker → cut) · unregistered-te inertness → compute
//   restoreBalance.test.js owns the never-passive fold + the condition-named /
//     ability-list hasSaveAdvantage hit rows; the dead counter's net-mode legs
//     (getNet/combine/hasSaveAdvantage RB seams) were DELETED with their pins
//     (owner ruling 2026-12-19 Q1 — the flag never fired in production)
//   attacksOtherDisadvantageSource consumer gate → conditionEffectsCombine.test.js
//   clairvoyant combine roles incl. the attacker-side targetAttackDisadvantageCount
//     channel → conditionEffects.clairvoyant.test.js + the compute CLA-053 row
//   internal saveModifierApplies gate matrix (incl. fiend_undead always-true)
//     → conditionEffectsInternal.test.js
//   animal-spirit · bolster · clairvoyant te lanes → dedicated files
//
// 2026-12-11 audit (213 → 67 tests) — cuts, each mutant-equivalent or owned
// elsewhere (owning cite inline):
//   registry dispatch each (139 tests) + unknown-te inert row → compute census
//   fiend_undead saveModifier row → internal :259 gate + compute plain-adv fold
//   getNet (0,0)/(1,0)/(0,1) rows → same three return branches as the kept rows
//   combine dodge row → the cancel row kills every mutant the dodge row kills;
//   combine CLA-053-channel row → clairvoyant test 2 (end-to-end, producer bytes)
//   hasSaveAdvantage named/ability-list hits → RB :132/:134; against_spell-dex
//   dup → saveType is irrelevant at the :896 branch; lone-foresight expect →
//   compute foresight OVERRIDE row
// Added: null-range leniency row — the foldFiveFootRangeRiders guard was
// untested; `null <= 5` is true in JS, so guard removal would wrongly fold
// advantage at unknown range. Consolidated: the hasSaveAdvantage
// null/undefined/default its folded into the matrix; fixed the '%s → %s'
// row-name format (second %s rendered the effects object).
//
// 2026-12-25 audit (63 → 59 tests; the 2026-12-11 note's "67" was already
// stale) — trims, each mutant-equivalent or owned
// elsewhere:
//   topple te row inert → compute census 'topple te row is inert' (saveType/
//     saveDc face) + the crusher row above (te condition/saveDc fold nothing)
//   hasSaveModifier 'empty modifiers' → mutant-equivalent with the null row
//     (`.some` on [] is already false; only the null row kills guard removal)
//   hasSaveAdvantage 'undefined effects' → same falsy branch as the null row;
//     'double advantage count' → reader is `advCount > 0`, the single-count
//     row kills every mutant the double row kills
//   hasBeaconOfHope 'empty store' → mutant-equivalent with the null store row
//   Fixed stale ':862-867' guard cite → names foldFiveFootRangeRiders.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  computeConditionEffects,
  getNetAttackMode,
  combineAttackModes,
  CONDITIONS_THAT_CANNOT_ACT,
  hasSaveModifier,
  hasSaveAdvantage,
  hasBeaconOfHope,
} from './conditionEffects.js';
import { getRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
  setRuntimeBatch: vi.fn(),
}));

// Engine default byte-shape — the census baseline. Any field a fixture moves
// beyond these defaults shows up in folded(); expecting {} proves inertness.
const DEFAULTS = computeConditionEffects();
const folded = (options) => {
  const result = computeConditionEffects(options);
  return Object.fromEntries(
    Object.entries(result).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(DEFAULTS[k])),
  );
};

describe('conditionEffects', () => {
  describe('CONDITIONS_THAT_CANNOT_ACT', () => {
    it('contains exactly the expected incapacitating conditions', () => {
      const expected = new Set(['incapacitated', 'paralyzed', 'petrified', 'stunned', 'unconscious']);
      expect(CONDITIONS_THAT_CANNOT_ACT).toEqual(expected);
    });
  });

  describe('computeConditionEffects — condition handler census (exact diff vs defaults)', () => {
    it.each([
      ['no arguments at all', undefined, {}],
      ['blinded', { conditions: ['blinded'] }, { attackDisadvantageCount: 1, targetAdvantageCount: 1, targetAdvantageReasons: ['Blinded'] }],
      ['charmed', { conditions: ['charmed'] }, { attackDisadvantageCount: 1, saveDisadvantage: ['dex'] }],
      ['frightened', { conditions: ['frightened'] }, { attackDisadvantageCount: 1, abilityCheckDisadvantage: true }],
      ['grappled', { conditions: ['grappled'] }, { speedZero: true, attackDisadvantageCount: 1 }],
      ['incapacitated', { conditions: ['incapacitated'] }, { cannotAct: true, concentrationBroken: true }],
      // SP-111: generic Poisoned must NOT set cannotAct (per-source block is
      // sheet-level) — the exact diff below pins cannotAct untouched.
      ['poisoned', { conditions: ['poisoned'] }, { attackDisadvantageCount: 1, abilityCheckDisadvantage: true }],
      ['prone', { conditions: ['prone'] }, { attackDisadvantageCount: 1, targetAdvantageIfWithin5ft: true, targetDisadvantageIfBeyond5ft: true }],
      ['speed_zero', { conditions: ['speed_zero'] }, { speedZero: true }],
      ['restrained', { conditions: ['restrained'] }, { speedZero: true, attackDisadvantageCount: 1, targetAdvantageCount: 1, targetAdvantageReasons: ['Restrained'], saveDisadvantage: ['dex'] }],
      ['paralyzed', { conditions: ['paralyzed'] }, { cannotAct: true, speedZero: true, autoFailSaves: ['str', 'dex'], targetAdvantageCount: 1, targetAdvantageReasons: ['Paralyzed'], autoCritWithin5ft: true }],
      ['petrified', { conditions: ['petrified'] }, { cannotAct: true, speedZero: true, autoFailSaves: ['str', 'dex'], targetAdvantageCount: 1, targetAdvantageReasons: ['Petrified'], resistantToAll: true, poisonImmune: true }],
      ['stunned', { conditions: ['stunned'] }, { cannotAct: true, speedZero: true, autoFailSaves: ['str', 'dex'], targetAdvantageCount: 1, targetAdvantageReasons: ['Stunned'] }],
      ['unconscious', { conditions: ['unconscious'] }, { cannotAct: true, speedZero: true, autoFailSaves: ['str', 'dex'], targetAdvantageCount: 1, targetAdvantageReasons: ['Unconscious'], autoCritWithin5ft: true }],
      ['dazed', { conditions: ['dazed'] }, { dazed: true, targetAdvantageCount: 1, targetAdvantageReasons: ['Dazed'] }],
      ['slow', { conditions: ['slow'] }, { speedHalved: true, acPenalty: 2, slowNoReactions: true, slowActionLimit: true, slowSingleAttackLimit: true, slowSomaticFailure: true, saveDisadvantage: ['dex'] }],
      ['forcecaged', { conditions: ['forcecaged'] }, { speedZero: true, cannotAct: true, concentrationBroken: true }],
      ['mazed', { conditions: ['mazed'] }, { speedZero: true, cannotAct: true, concentrationBroken: true }],
      // invisible folds advantage only while nothing reveals the holder
      ['invisible', { conditions: ['invisible'] }, { attackAdvantageCount: 1, attackAdvantageReasons: ['Invisible'], targetDisadvantageCount: 1 }],
      ['invisible + seeInvisibility (suppressed)', { conditions: ['invisible'], seeInvisibilityActive: true }, {}],
      // multi-condition accumulation folds additively in one pass
      ['blinded + paralyzed', { conditions: ['blinded', 'paralyzed'] }, { attackDisadvantageCount: 1, cannotAct: true, speedZero: true, autoFailSaves: ['str', 'dex'], targetAdvantageCount: 2, targetAdvantageReasons: ['Blinded', 'Paralyzed'], autoCritWithin5ft: true }],
      ['unknown condition is inert', { conditions: ['not_a_condition'] }, {}],
    ])('%s', (_name, options, expected) => {
      expect(folded(options)).toEqual(expected);
    });
  });

  describe('computeConditionEffects — saveModifiers channels not pinned in compute', () => {
    it.each([
      ['ability-tagged advantage without abilityName tracks abilities, not count', [{ target: 'saving_throw', effect: 'advantage', abilities: ['STR', 'DEX'] }], { saveAdvantageAbilities: ['STR', 'DEX'] }],
      // 'attack_roll' singular is a production target (automationModifiers.js
      // :135/:157/:213) routed by ATTACK_TARGETS — compute pins only the
      // plural 'attack_rolls' sibling.
      ['attack_roll (singular gate target) folds attack advantage', [{ target: 'attack_roll', effect: 'advantage' }], { attackAdvantageCount: 1 }],
    ])('%s', (_name, saveModifiers, expected) => {
      expect(folded({ saveModifiers })).toEqual(expected);
    });
  });

  describe('applyTargetEffect dispatch', () => {
    // Registry-wide dispatch is the compute census lane (exact folds per key).
    // Kept HERE: the two dispatch-order faces no bare-te census can reach.

    it('EARLY handler + generic channel fold in one te (crusher leg)', () => {
      // Early handler folds the advantage; the noOpportunityAttacks generic
      // channel folds on the same te. fixpass#1239: the saveType+condition
      // generic channel is DELETED (save-bundle family — zero readers), so
      // the te's saveType/condition/saveDc bytes fold NOTHING (the fixture
      // keeps them — the producer shape still carries them).
      expect(folded({ targetEffects: [{
        effect: 'crusher_enhanced_critical',
        source: 'Crusher 1',
        noOpportunityAttacks: true,
        saveType: 'DEX',
        condition: 'stunned',
        saveDc: 15,
      }] })).toEqual({
        targetAdvantageCount: 1,
        targetAdvantageReasons: ['Crusher 1'],
        riderCannotOpportunityAttack: true,
      });
    });

    // fixpass#1239: the LATE-over-generic save-bundle order face is RETIRED —
    // the family (generic leg + the topple/incapacitated/death_strike bundle
    // legs) is DELETED (zero readers); both writers of the ordering face are
    // gone, so no ordering remains to pin. The topple te row folds NOTHING —
    // pinned by the compute census ('topple te row is inert', saveType/
    // saveDc face) + the crusher row above (te condition/saveDc bytes fold
    // nothing); the te row's fate is independent — toppleCleanup.js collects it.

    it('#996 foresight APPENDS abilityCheckAdvantageReasons via addUniqueReason — co-existing bolster reason survives', () => {
      // FIXED (was a wholesale assign clobbering the ledger): foresight now
      // mirrors bolster — addUniqueReason append-if-absent on all three reason
      // legs. The reasons list is the canonical display/journal of WHY
      // advantage applies (ConditionEffectBadges.jsx joins all entries).
      const bolster = { effect: 'bolster_advantage', source: 'Empyrean 1' };
      const foresight = { effect: 'foresight' };
      expect(folded({ targetEffects: [bolster, foresight] })).toEqual({
        attackAdvantageCount: 2,
        attackAdvantageReasons: ['Empyrean 1', 'Foresight'],
        saveAdvantageCount: 2,
        saveAdvantageReasons: ['Empyrean 1', 'Foresight'],
        abilityCheckAdvantage: true,
        abilityCheckAdvantageReasons: ['Empyrean 1', 'Foresight'], // BOTH survive
        targetDisadvantageCount: 1,
      });
      // Reverse order: foresight appends first, bolster's addUnique appends after.
      expect(folded({ targetEffects: [foresight, bolster] }).abilityCheckAdvantageReasons).toEqual(['Foresight', 'Empyrean 1']);
      // #1348 arms: dup foresight te lands no duplicate reason but still bumps counts.
      expect(folded({ targetEffects: [foresight, foresight] })).toMatchObject({
        attackAdvantageCount: 2,
        attackAdvantageReasons: ['Foresight'],
        saveAdvantageCount: 2,
        saveAdvantageReasons: ['Foresight'],
        abilityCheckAdvantageReasons: ['Foresight'],
      });
    });
  });

  describe('getNetAttackMode — base net math', () => {
    // One row per return branch; the zero/single-sided faces are the same
    // comparisons and are exercised end-to-end by the combine matrix below.
    it.each([
      [3, 1, 'advantage'],
      [1, 3, 'disadvantage'],
      [2, 2, 'normal'],
    ])('%i adv vs %i dis → %s', (adv, dis, expected) => {
      expect(getNetAttackMode(adv, dis)).toBe(expected);
    });
  });

  describe('combineAttackModes — net-mode consumer matrix (#964; attacksOther leg owned by conditionEffectsCombine.test.js)', () => {
    const ATT = (o = {}) => ({ attackAdvantageCount: 0, attackDisadvantageCount: 0, ...o });
    const TGT = (o = {}) => ({ targetAdvantageCount: 0, targetDisadvantageCount: 0, ...o });
    it.each([
      ['attacker + target advantage stacks', ATT({ attackAdvantageCount: 2 }), TGT({ targetAdvantageCount: 1 }), 10, null, 'advantage'],
      ['attacker + target disadvantage stacks', ATT({ attackDisadvantageCount: 2 }), TGT({ targetDisadvantageCount: 1 }), 10, null, 'disadvantage'],
      ['one advantage cancels one disadvantage', ATT({ attackAdvantageCount: 1 }), TGT({ targetDisadvantageCount: 1 }), 10, null, 'normal'],
      ['vex target named → advantage', ATT({ vexAdvantageTargets: ['Goblin'] }), TGT(), 5, 'Goblin', 'advantage'],
      ['vex target not named → normal', ATT({ vexAdvantageTargets: ['Goblin'] }), TGT(), 5, 'Orc', 'normal'],
      ['vex targets null → normal', ATT({ vexAdvantageTargets: null }), TGT(), 5, 'Goblin', 'normal'],
      ['prone within 5ft → advantage', ATT(), TGT({ targetAdvantageIfWithin5ft: true }), 5, null, 'advantage'],
      ['prone flag idle beyond 5ft → normal', ATT(), TGT({ targetAdvantageIfWithin5ft: true }), 10, null, 'normal'],
      ['prone beyond 5ft → disadvantage', ATT(), TGT({ targetDisadvantageIfBeyond5ft: true }), 10, null, 'disadvantage'],
      ['prone flag idle within 5ft → normal', ATT(), TGT({ targetDisadvantageIfBeyond5ft: true }), 5, null, 'normal'],
      // Null range stays LENIENT (foldFiveFootRangeRiders): `null <= 5` is
      // true in JS, so a removed guard would wrongly fold the within-5ft
      // advantage here.
      ['null range → 5-ft riders stay lenient', ATT(), TGT({ targetAdvantageIfWithin5ft: true, targetDisadvantageIfBeyond5ft: true }), null, null, 'normal'],
      ['noAdvantageAgainst zeroes stacked attacker advantage', ATT({ attackAdvantageCount: 3 }), TGT({ noAdvantageAgainst: true }), 10, null, 'normal'],
    ])('%s', (_name, attacker, target, range, targetName, expected) => {
      expect(combineAttackModes(attacker, target, range, targetName)).toBe(expected);
    });
  });

  describe('hasSaveModifier', () => {
    it.each([
      // null pins the guard removal (`null.some` throws); an empty array is
      // mutant-equivalent — `.some` on [] is already false.
      ['null modifiers', null, 'saving_throw', 'STR', false],
      ['target mismatch', [{ target: 'attack_roll', effect: 'advantage' }], 'saving_throw', 'STR', false],
      ['disadvantage never matches', [{ target: 'saving_throw', effect: 'disadvantage' }], 'saving_throw', 'STR', false],
      ['plain advantage matches any ability', [{ target: 'saving_throw', effect: 'advantage' }], 'saving_throw', 'STR', true],
      ['ability-tagged match', [{ target: 'saving_throw', effect: 'advantage', abilities: ['STR'] }], 'saving_throw', 'STR', true],
      ['ability-tagged miss', [{ target: 'saving_throw', effect: 'advantage', abilities: ['STR'] }], 'saving_throw', 'DEX', false],
      ['ability-tagged, no ability asked', [{ target: 'saving_throw', effect: 'advantage', abilities: ['STR'] }], 'saving_throw', null, false],
    ])('%s', (_name, modifiers, target, ability, expected) => {
      expect(hasSaveModifier(modifiers, target, ability)).toBe(expected);
    });
  });

  describe('hasSaveAdvantage', () => {
    const PLAIN_ADV = computeConditionEffects({ saveModifiers: [{ target: 'saving_throw', effect: 'advantage' }] });
    const CIRCLE = computeConditionEffects({ targetEffects: [{ effect: 'circle_of_power' }] });

    // Count / against_spell / null rows are owned HERE per the
    // restoreBalance.test.js header; the condition-named and ability-list
    // hit seams live there. The restoreBalance rows died with the deleted
    // counter (owner ruling 2026-12-19 Q1 — the flag never fired in
    // production; the cancel legs are gone from the engine).
    it.each([
      // null pins the !effects guard (property access would throw); undefined
      // is the same falsy branch — one row is enough.
      ['null effects', null, 'STR', false],
      ['default (advantage-free) fold', computeConditionEffects(), 'STR', false],
      ['plain advantage count', PLAIN_ADV, 'STR', true],
      ['other save not in saveAdvantage', { saveAdvantage: ['dex'], saveAdvantageCount: 0 }, 'str', false],
      ['ability-list miss', { saveAdvantage: [], saveAdvantageCount: 0, saveAdvantageAbilities: ['STR'] }, 'DEX', false],
      ['against_spell (circle_of_power producer) matches con', CIRCLE, 'con', true],
    ])('%s', (_name, effects, saveType, expected) => {
      expect(hasSaveAdvantage(effects, saveType)).toBe(expected);
    });
  });

  describe('hasBeaconOfHope', () => {
    beforeEach(() => vi.mocked(getRuntimeValue).mockReset());

    it('returns false for nullish target without touching the store', () => {
      expect(hasBeaconOfHope(null, 'test-campaign')).toBe(false);
      expect(hasBeaconOfHope(undefined, 'test-campaign')).toBe(false);
      expect(getRuntimeValue).not.toHaveBeenCalled();
    });

    it.each([
      // null store pins the `|| []` fallback (null.some throws); an empty
      // array is mutant-equivalent — `.some` on [] is already false.
      ['null store', null, false],
      ['beacon on another target', [{ effect: 'beacon_of_hope', target: 'OtherPlayer' }], false],
      ['beacon on Player among unrelated te', [
        { effect: 'beacon_of_hope', target: 'Player' },
        { effect: 'advantage_attacks', target: 'Enemy' },
      ], true],
    ])('reads campaign targetEffects — %s', (_name, store, expected) => {
      vi.mocked(getRuntimeValue).mockReturnValue(store);
      expect(hasBeaconOfHope('Player', 'test-campaign')).toBe(expected);
      expect(getRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects', 'test-campaign');
    });
  });
});