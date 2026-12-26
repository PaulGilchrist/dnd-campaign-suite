// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// CLA-053 lane: the conditionEffects ENGINE consumer of the `clairvoyant_combatant`
// te key — the LATE_TARGET_EFFECT_HANDLERS entry (conditionEffects.js:594, map
// opens :535) plus the combineAttackModes consumer (:1044, whose dis leg reads
// attackerEffects.targetAttackDisadvantageCount). Producer: the ClairvoyantCombatantModal
// newEffect stamp (:161-170; featureName = action.name || 'Clairvoyant Combatant' :71) —
// the te rides the BONDED creature's bucket (target = chosen creature). saveType/saveDc
// are producer props consumed by the save-prompt lane only; since fixpass#1239 the
// engine folds NO save-bundle fields, so the producer bytes must not bleed into the
// folded output (pinned below).
//
// Family map (no overlap — verified):
//   • bare-te fold counts — exact census diff, conditionEffectsCompute.test.js:369
//     (targetAdvantageCount 1 / targetAttackDisadvantageCount 1; targetDisadvantageCount
//     absent — the CLA-053 defender-leg fold fix).
//   • generic combineAttackModes net-mode faces — conditionEffects.test.js #964 matrix
//     + conditionEffectsCombine.test.js (attacksOther gating). NEITHER exercises the
//     attacker-side targetAttackDisadvantageCount channel (the slasher badge test only
//     name-drops it in a comment).
//   • registry golden-once — targetEffectDefinitions.test.js:110.
//   • bolster_advantage sibling — conditionEffects.bolster.test.js (#996).
// This file's distinct lanes (both suite-unique):
//   1. PRODUCER-BYTES fold — the exact diff proves the save-bundle family (and any
//      other unexpected field) never bleeds off the stamped row. The compute census
//      cannot catch a bleed: its input carries no saveType and toEqual ignores
//      undefined-valued keys.
//   2. The two ROLE-RESOLVED combine outcomes — which side of an attack matchup the
//      advantage/disadvantage lands on. The 'disadvantage' direction is the suite's
//      ONLY executable coverage of combineAttackModes' attacker-side
//      targetAttackDisadvantageCount channel.
import { describe, it, expect } from 'vitest';
import { computeConditionEffects, combineAttackModes } from './conditionEffects.js';

// Verbatim producer stamp (ClairvoyantCombatantModal.jsx:161-170).
const TE = {
    target: 'Bandit 1',
    source: 'Clairvoyant Combatant',
    effect: 'clairvoyant_combatant',
    duration: '1_minute',
    saveType: 'WIS',
    saveDc: 15,
    attackerAdvantage: true,
    defenderDisadvantage: true,
};

// Same folded() census idiom as conditionEffectsCompute.test.js: diff the fold
// against engine defaults so the pin is exact — any extra or missing field fails.
const DEFAULTS = computeConditionEffects({});
const folded = (options) => {
    const result = computeConditionEffects(options);
    return Object.fromEntries(
        Object.entries(result).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(DEFAULTS[k])),
    );
};

describe('CLA-053 clairvoyant_combatant — engine consumer lanes', () => {
    const empty = DEFAULTS;
    const bonded = computeConditionEffects({ targetEffects: [TE] });

    it('producer-bytes te folds ONLY the two advantage legs — save-bundle fields never bleed', () => {
        // fixpass#1239 deleted the save-bundle family (saveType/saveDc/saveAbility/
        // conditionToApply/conditionDuration — zero readers). The exact diff fails if
        // any of them — or any other unexpected field — reappears off the stamped row.
        expect(folded({ targetEffects: [TE] })).toEqual({
            targetAdvantageCount: 1,
            targetAdvantageReasons: ['Clairvoyant Combatant'],
            targetAttackDisadvantageCount: 1,
        });
    });

    it.each([
        // Holder attacks bonded: the te.attackerAdvantage leg rides the bonded
        // (target) bucket. Regression falsifier for the pre-fix defender-bucket
        // fold: had it bumped targetDisadvantageCount here, the net mode is 'normal'.
        ['holder attacks bonded → advantage', empty, bonded, 'advantage'],
        // Bonded attacks holder: the te.defenderDisadvantage leg must fold on the
        // ATTACKER side (CLA-053 defender-leg fix; byte-shape sibling
        // slasher_enhanced_critical :343) — sole executable coverage of the channel.
        ['bonded attacks holder → disadvantage', bonded, empty, 'disadvantage'],
    ])('combineAttackModes: %s', (_name, attacker, target, expected) => {
        expect(combineAttackModes(attacker, target, null)).toBe(expected);
    });
});
