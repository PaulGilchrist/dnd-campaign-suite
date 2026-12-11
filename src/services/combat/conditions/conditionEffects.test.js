// @maintained-by-ai 2026-12-11
// Base-canon lane for the conditionEffects engine (conditionEffects.js).
// Owned HERE: the CONDITIONS_THAT_* data sets, the per-condition handler census
// (exact changed-fields diff vs defaults = zero-leak falsifier), the
// applyTargetEffect dispatch-order faces (early handler + both generic channels
// in one te; LATE overwriting the generic save branch), the #996
// foresight/bolster reason-ledger pin, the RB=false baseline net-math of
// getNetAttackMode / combineAttackModes, and the hasSaveModifier /
// hasSaveAdvantage / hasBeaconOfHope readers.
//
// Family map (verified — nothing re-driven here):
//   per-te / per-modifier fold canon + registry-wide te dispatch census
//     → conditionEffectsCompute.test.js (#820 golden-once iterates the REAL
//       registry with EXACT folds; the old base "dispatches without throwing"
//       each was strictly weaker → cut) · unregistered-te inertness → compute
//   restoreBalance legs (getNet/combine/hasSaveAdvantage RB seams)
//     → restoreBalance.test.js — its header delegates the count/against_spell/
//       null hasSaveAdvantage rows HERE and owns the condition-named +
//       ability-list seams (RB :131-135)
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
// Added: null-range leniency row — the foldFiveFootRangeRiders guard (:862-867)
// was untested; `null <= 5` is true in JS, so guard removal would wrongly fold
// advantage at unknown range. Consolidated: the hasSaveAdvantage
// null/undefined/default its folded into the matrix; fixed the '%s → %s'
// row-name format (second %s rendered the effects object).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  computeConditionEffects,
  getNetAttackMode,
  combineAttackModes,
  CONDITIONS_THAT_CANNOT_ACT,
  CONDITIONS_THAT_SPEED_ZERO,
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

  describe('CONDITIONS_THAT_SPEED_ZERO', () => {
    it('contains exactly the expected speed-zero conditions', () => {
      const expected = new Set(['grappled', 'paralyzed', 'petrified', 'restrained', 'stunned', 'unconscious', 'speed_zero', 'forcecaged', 'mazed']);
      expect(CONDITIONS_THAT_SPEED_ZERO).toEqual(expected);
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

    it('EARLY handler + both generic channels fold in one te (crusher leg)', () => {
      // Early handler folds the advantage; the noOpportunityAttacks (:680) and
      // saveType+condition (:684) generic channels fold on the same te.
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
        saveType: 'DEX',
        saveDc: 15,
        conditionToApply: 'stunned',
        conditionDuration: 'until_start_of_next_turn',
      });
    });

    it('LATE handler overwrites the generic save branch (topple beats its own condition)', () => {
      // te.saveType+te.condition trips the generic branch first; LATE topple
      // then rewrites saveAbility and wins the conditionToApply byte.
      expect(folded({ targetEffects: [{
        effect: 'topple', saveType: 'STR', saveDc: 13, condition: 'restrained',
      }] })).toEqual({
        toppleEffect: true,
        saveType: 'STR',
        saveDc: 13,
        saveAbility: 'CON',
        conditionToApply: 'prone',
        conditionDuration: 'until_start_of_next_turn',
      });
    });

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

  describe('getNetAttackMode — base net math (restoreBalance owned by restoreBalance.test.js)', () => {
    // One row per return branch; the zero/single-sided faces are the same
    // comparisons and are exercised end-to-end by the combine matrix below.
    it.each([
      [3, 1, 'advantage'],
      [1, 3, 'disadvantage'],
      [2, 2, 'normal'],
    ])('%i adv vs %i dis → %s', (adv, dis, expected) => {
      expect(getNetAttackMode(adv, dis, false)).toBe(expected);
    });
  });

  describe('combineAttackModes — net-mode consumer matrix (#964; RB and attacksOther legs owned by their files)', () => {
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
      // Null range stays LENIENT (:862-867): `null <= 5` is true in JS, so a
      // removed guard would wrongly fold the within-5ft advantage here.
      ['null range → 5-ft riders stay lenient', ATT(), TGT({ targetAdvantageIfWithin5ft: true, targetDisadvantageIfBeyond5ft: true }), null, null, 'normal'],
      ['noAdvantageAgainst zeroes stacked attacker advantage', ATT({ attackAdvantageCount: 3 }), TGT({ noAdvantageAgainst: true }), 10, null, 'normal'],
    ])('%s', (_name, attacker, target, range, targetName, expected) => {
      expect(combineAttackModes(attacker, target, range, targetName)).toBe(expected);
    });
  });

  describe('hasSaveModifier', () => {
    it.each([
      ['empty modifiers', [], 'saving_throw', 'STR', false],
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
    const DOUBLE_ADV = computeConditionEffects({ saveModifiers: [
      { target: 'saving_throw', effect: 'advantage' },
      { target: 'saving_throw', effect: 'advantage' },
    ] });
    const CIRCLE = computeConditionEffects({ targetEffects: [{ effect: 'circle_of_power' }] });

    // Count / against_spell / null rows are owned HERE per the
    // restoreBalance.test.js header; the condition-named and ability-list
    // RB seams live there (stronger: both RB faces per seam).
    it.each([
      ['null effects', null, 'STR', false, false],
      ['undefined effects', undefined, 'STR', false, false],
      ['default (advantage-free) fold', computeConditionEffects(), 'STR', false, false],
      ['plain advantage count', PLAIN_ADV, 'STR', false, true],
      ['other save not in saveAdvantage', { saveAdvantage: ['dex'], saveAdvantageCount: 0 }, 'str', false, false],
      ['ability-list miss', { saveAdvantage: [], saveAdvantageCount: 0, saveAdvantageAbilities: ['STR'] }, 'DEX', false, false],
      ['against_spell (circle_of_power producer) matches con', CIRCLE, 'con', false, true],
      ['against_spell yields to restoreBalance', CIRCLE, 'con', true, false],
      ['single advantage neutralized by restoreBalance', PLAIN_ADV, 'STR', true, false],
      ['double advantage survives restoreBalance', DOUBLE_ADV, 'STR', true, true],
    ])('%s', (_name, effects, saveType, restoreBalance, expected) => {
      expect(hasSaveAdvantage(effects, saveType, restoreBalance)).toBe(expected);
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
      ['empty store', [], false],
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