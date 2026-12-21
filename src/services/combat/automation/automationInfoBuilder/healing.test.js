// @maintained-by-ai 2026-12-11
import { describe, it, expect, vi } from 'vitest'
import { healingHandlers } from './healing.js'
import { BASE_STATS, makeFeature } from '../automationInfoBuilder.test-utils.js'

vi.mock('../../../../rules/effects/restRules.js', () => ({
    getHitDieSize: () => 8
}))

// ── healing ──────────────────────────────────────────────────────────

describe('healingHandlers.healing', () => {
    it('returns the exact default envelope when automation is empty (numeric 0, not a string)', () => {
        const feature = makeFeature({ type: 'healing' })
        const result = healingHandlers.healing(feature, BASE_STATS)

        expect(result).toEqual({
            type: 'healing',
            name: 'Test Feature',
            healAmount: 0,
            healExpression: '',
            action: 'action',
            uses: null,
            usesMax: null,
            recharge: 'long_rest',
            casting_time: '',
            hasAutomation: true
        })
    })

    it.each([
        ['2d8+4', 0],
        ['2 * proficiency_bonus', 6]
    ])('resolves healExpression %s to numeric healAmount %i — a dice string never enters HP math (the roll happens at execution from healExpression); pure arithmetic does', (healExpression, expected) => {
        const result = healingHandlers.healing(makeFeature({ type: 'healing', healExpression }), BASE_STATS)

        expect(result.healAmount).toBe(expected)
        expect(result.healExpression).toBe(healExpression)
    })

    it('builds the healer-kit branch with a non-evaluable d? expression string and numeric 0 amount, omitting the uses fields', () => {
        const feature = makeFeature({
            type: 'healing',
            requiresHealersKit: true,
            action: 'bonus_action',
            range: 'touch'
        })
        const result = healingHandlers.healing(feature, BASE_STATS)

        // prof is 3 in BASE_STATS; the d? die is intentionally unresolved (kit roll)
        expect(result).toEqual({
            type: 'healing',
            name: 'Test Feature',
            healAmount: 0,
            healExpression: '1d? + 3',
            action: 'bonus_action',
            range: 'touch',
            casting_time: '',
            requiresHealersKit: true,
            hasAutomation: true
        })
        expect(result).not.toHaveProperty('uses')
        expect(result).not.toHaveProperty('usesMax')
    })

    it('overrides action, uses, recharge, and casting_time, and treats uses: 0 as a valid value instead of defaulting to null', () => {
        const feature = makeFeature({
            type: 'healing',
            action: 'bonus_action',
            uses: 3,
            recharge: 'short_rest',
            casting_time: '1 bonus action'
        })
        const result = healingHandlers.healing(feature, BASE_STATS)

        expect(result.action).toBe('bonus_action')
        expect(result.uses).toBe(3)
        expect(result.usesMax).toBe(3)
        expect(result.recharge).toBe('short_rest')
        expect(result.casting_time).toBe('1 bonus action')

        const spent = healingHandlers.healing(makeFeature({ type: 'healing', uses: 0 }), BASE_STATS)
        expect(spent.uses).toBe(0)
        expect(spent.usesMax).toBe(0)
    })
})

// ── kit_stabilize ─────────────────────────────────────────────────────

describe('healingHandlers.kit_stabilize', () => {
    // item-7 surface wiring (PP67 option (a)) — mirrors the spare_the_dying
    // pin contract (core-handlers.test.js): poison inputs (automation.type/
    // name) prove the builder hardcodes type AND the PP133 R1 display name
    // (neither feature.name 'Real Name' nor automation.name 'poison_name' may
    // leak into the envelope — the distinct display name is what keeps the row
    // past CharSpecialActions' name-collision filter); the custom casting_time
    // discriminates vs the '1 action' default so a hardcoded field fails.
    // fixpass#677 ruling (owner 2026-12-18): healExpression + description are
    // TRANSPORTED, not dropped — the old DROPPED pin was fixpass#299's
    // implementation choice (no recorded ruling ratified it), and the drop made
    // the kit click a silent no-op (resolveKitHealAmount NaN → loud refusal).
    // The healExpression '1' + description inputs now discriminate the
    // transport; requiresHealersKit/action remain dropped handler-side reads
    // (the kit gate + heal logic live in kitStabilizeHandler).
    it('transports healExpression and description, reads casting_time from automation, hardcodes type and the display name, and drops requiresHealersKit/action', () => {
        const feature = makeFeature({
            type: 'poison_type',
            name: 'poison_name',
            healExpression: '1',
            description: 'benefit copy',
            requiresHealersKit: true,
            action: 'action',
            casting_time: '1 bonus action'
        }, 'Real Name')
        const result = healingHandlers.kit_stabilize(feature, BASE_STATS)

        expect(result).toEqual({
            type: 'kit_stabilize',
            name: "Healer's Kit Stabilize",
            healExpression: '1',
            description: 'benefit copy',
            casting_time: '1 bonus action',
            hasAutomation: true
        })
    })

    it('returns the exact default envelope when automation is empty', () => {
        const feature = makeFeature({ type: 'kit_stabilize' })
        const result = healingHandlers.kit_stabilize(feature, BASE_STATS)

        expect(result).toEqual({
            type: 'kit_stabilize',
            name: "Healer's Kit Stabilize",
            healExpression: '',
            description: '',
            casting_time: '1 action',
            hasAutomation: true
        })
    })
})

// ── healing_pool ─────────────────────────────────────────────────────

describe('healingHandlers.healing_pool', () => {
    it('returns the exact default envelope when automation is empty', () => {
        const feature = makeFeature({ type: 'healing_pool' })
        const result = healingHandlers.healing_pool(feature, BASE_STATS)

        expect(result).toEqual({
            type: 'healing_pool',
            name: 'Test Feature',
            pool: 0,
            poolExpression: '',
            isDicePool: false,
            dieType: null,
            action: 'action',
            recharge: 'long_rest',
            alsoCures: [],
            cureCost: 5,
            range: '',
            resourceCost: '',
            resourceKey: 'testfeaturePool',
            maxDicePerUse: '',
            hasAutomation: true
        })
    })

    it('splits a dice expression into pool/dieType and evaluates a non-dice expression to a numeric pool', () => {
        const dice = healingHandlers.healing_pool(
            makeFeature({ type: 'healing_pool', poolExpression: '2d8' }),
            BASE_STATS
        )
        expect(dice.isDicePool).toBe(true)
        expect(dice.dieType).toBe(8)
        expect(dice.pool).toBe(2)
        expect(dice.poolExpression).toBe('2d8')

        const numeric = healingHandlers.healing_pool(
            makeFeature({ type: 'healing_pool', poolExpression: '10' }),
            BASE_STATS
        )
        expect(numeric.isDicePool).toBe(false)
        expect(numeric.dieType).toBe(null)
        expect(numeric.pool).toBe(10)
    })

    it('honors an explicit isDicePool flag for a non-dice expression, transporting the authored numeric dieType', () => {
        // B7 residual wave (trace #26): this test formerly carried TWO synthetic
        // pins — isDicePool-without-dieType expecting the retired '|| 6'
        // fallback, and dieType: 'd12' expecting string passthrough. NO disk row
        // authors either face: the sole isDicePool row (2024 classes.json
        // Celestial "Healing Light") authors dieType: 6, and both fallback legs
        // were deleted with it. The pin now mirrors the real row shape: flag
        // honored, authored numeric die transported verbatim, pool evaluated
        // from the expression ('1 + warlock level' at BASE_STATS level 5 → 6).
        const result = healingHandlers.healing_pool(
            makeFeature({ type: 'healing_pool', poolExpression: '1 + warlock level', isDicePool: true, dieType: 6 }),
            BASE_STATS
        )
        expect(result.isDicePool).toBe(true)
        expect(result.dieType).toBe(6)
        expect(result.pool).toBe(6)
    })

    it('resolves the healing-pool scaling ladder before splitting dice: at level 5, 2d8 scales to 4d8', () => {
        const feature = makeFeature({
            type: 'healing_pool',
            poolExpression: '2d8',
            scaling: { 5: '4d8' }
        })
        const result = healingHandlers.healing_pool(feature, BASE_STATS)

        expect(result.poolExpression).toBe('4d8')
        expect(result.isDicePool).toBe(true)
        expect(result.pool).toBe(4)
        expect(result.dieType).toBe(8)
    })

    it('passes through cure options, overriding non-dice defaults like cureCost 5', () => {
        const feature = makeFeature({
            type: 'healing_pool',
            alsoCures: ['diseased'],
            cureCost: 3,
            range: '30_ft',
            resourceCost: 'spell_slot',
            maxDicePerUse: 3
        })
        const result = healingHandlers.healing_pool(feature, BASE_STATS)

        expect(result.alsoCures).toEqual(['diseased'])
        expect(result.cureCost).toBe(3)
        expect(result.range).toBe('30_ft')
        expect(result.resourceCost).toBe('spell_slot')
        expect(result.maxDicePerUse).toBe(3)
    })
})

// ── self_healing ─────────────────────────────────────────────────────

describe('healingHandlers.self_healing', () => {
    it('returns the exact default envelope when automation is empty (uses defaults to 1)', () => {
        const feature = makeFeature({ type: 'self_healing' })
        const result = healingHandlers.self_healing(feature, BASE_STATS)

        expect(result).toEqual({
            type: 'self_healing',
            name: 'Test Feature',
            healAmount: 0,
            healExpression: '',
            action: 'action',
            uses: 1,
            usesMax: 1,
            recharge: 'short_rest',
            bloodiedOnly: false,
            hitDiceCost: 0,
            hasAutomation: true
        })
    })

    it('resolves healExpression modes: hit_die_roll to the hit-die size with uses forced null, a dice formula to numeric 0', () => {
        const hitDie = healingHandlers.self_healing(
            makeFeature({ type: 'self_healing', healExpression: 'hit_die_roll' }),
            BASE_STATS
        )
        expect(hitDie.healAmount).toBe(8)
        expect(hitDie.healExpression).toBe('hit_die_roll')
        expect(hitDie.uses).toBeNull()
        expect(hitDie.usesMax).toBeNull()

        // The dice string never enters the envelope — rolling happens at
        // execution from healExpression (same law as 'healing').
        const dice = healingHandlers.self_healing(
            makeFeature({ type: 'self_healing', healExpression: '2d8+4' }),
            BASE_STATS
        )
        expect(dice.healAmount).toBe(0)
        expect(dice.healExpression).toBe('2d8+4')
    })

    it('overrides action, recharge, bloodiedOnly, and hitDiceCost, and keeps uses: 0 via nullish coalescing', () => {
        const feature = makeFeature({
            type: 'self_healing',
            action: 'bonus_action',
            uses: 2,
            recharge: 'long_rest',
            bloodiedOnly: true,
            hitDiceCost: 1
        })
        const result = healingHandlers.self_healing(feature, BASE_STATS)

        expect(result.action).toBe('bonus_action')
        expect(result.uses).toBe(2)
        expect(result.usesMax).toBe(2)
        expect(result.recharge).toBe('long_rest')
        expect(result.bloodiedOnly).toBe(true)
        expect(result.hitDiceCost).toBe(1)

        const spentAll = healingHandlers.self_healing(
            makeFeature({ type: 'self_healing', uses: 0 }),
            BASE_STATS
        )
        expect(spentAll.uses).toBe(0)
        expect(spentAll.usesMax).toBe(0)
    })
})

// ── buff_ally ────────────────────────────────────────────────────────

describe('healingHandlers.buff_ally', () => {
    it('returns the exact default envelope when automation is empty', () => {
        const feature = makeFeature({ type: 'buff_ally' })
        const result = healingHandlers.buff_ally(feature, BASE_STATS)

        expect(result).toEqual({
            type: 'buff_ally',
            name: 'Test Feature',
            description: '',
            buffExpression: '',
            range: '60_ft',
            action: 'bonus_action',
            usesMax: 0,
            usesRecharge: 'long_rest',
            hasAutomation: true
        })
    })

    it('resolves usesMax from uses_expression and overrides range, action, recharge, and buffExpression', () => {
        const feature = makeFeature({
            type: 'buff_ally',
            uses_expression: 'proficiency_bonus',
            range: '30_ft',
            action: 'action',
            recharge: 'short_rest',
            buffExpression: '1d8+3'
        })
        const result = healingHandlers.buff_ally(feature, BASE_STATS)

        expect(result.usesMax).toBe(3)
        expect(result.range).toBe('30_ft')
        expect(result.action).toBe('action')
        expect(result.usesRecharge).toBe('short_rest')
        expect(result.buffExpression).toBe('1d8+3')
    })
})

// ── heroic_inspiration_buff ──────────────────────────────────────────

describe('healingHandlers.heroic_inspiration_buff', () => {
    it('returns the exact default envelope with heroic-specific values', () => {
        const feature = makeFeature({ type: 'heroic_inspiration_buff' })
        const result = healingHandlers.heroic_inspiration_buff(feature, BASE_STATS)

        expect(result).toEqual({
            type: 'heroic_inspiration_buff',
            name: 'Test Feature',
            description: '',
            buffExpression: '',
            range: '60_ft',
            action: 'action',
            usesMax: 0,
            usesRecharge: 'short_or_long_rest',
            casting_time: '',
            targetsExpression: '',
            hasAutomation: true
        })
    })

    it('overrides range, uses_expression, targetsExpression, and buffExpression', () => {
        const feature = makeFeature({
            type: 'heroic_inspiration_buff',
            range: '30_ft',
            uses_expression: 'proficiency_bonus',
            targetsExpression: '3 creatures',
            buffExpression: '1d8'
        })
        const result = healingHandlers.heroic_inspiration_buff(feature, BASE_STATS)

        expect(result.range).toBe('30_ft')
        expect(result.usesMax).toBe(3)
        expect(result.targetsExpression).toBe('3 creatures')
        expect(result.buffExpression).toBe('1d8')
    })
})

// ── divine_spark ─────────────────────────────────────────────────────

describe('healingHandlers.divine_spark', () => {
    it('returns the exact default envelope when automation is empty', () => {
        const feature = makeFeature({ type: 'divine_spark' })
        const result = healingHandlers.divine_spark(feature, BASE_STATS)

        expect(result).toEqual({
            type: 'divine_spark',
            name: 'Test Feature',
            range: '30 ft',
            healExpression: '',
            damageExpression: '',
            damageTypes: [],
            saveType: 'CON',
            resourceCost: '',
            hasAutomation: true
        })
    })

    it('overrides all custom fields', () => {
        const feature = makeFeature({
            type: 'divine_spark',
            range: '60 ft',
            healExpression: '2d8',
            damageExpression: '3d6',
            damageTypes: ['fire'],
            saveType: 'WIS',
            resourceCost: 'divine Spark'
        })
        const result = healingHandlers.divine_spark(feature, BASE_STATS)

        expect(result.range).toBe('60 ft')
        expect(result.healExpression).toBe('2d8')
        expect(result.damageExpression).toBe('3d6')
        expect(result.damageTypes).toEqual(['fire'])
        expect(result.saveType).toBe('WIS')
        expect(result.resourceCost).toBe('divine Spark')
    })
})

// ── reaction_save_heal ───────────────────────────────────────────────

describe('healingHandlers.reaction_save_heal', () => {
    it('returns the exact default envelope when automation is empty', () => {
        const feature = makeFeature({ type: 'reaction_save_heal' })
        const result = healingHandlers.reaction_save_heal(feature, BASE_STATS)

        expect(result).toEqual({
            type: 'reaction_save_heal',
            name: 'Test Feature',
            saveType: 'CON',
            saveDc: 10,
            dcScaling: 0,
            healExpression: '',
            recharge: 'short_or_long_rest',
            casting_time: '1 reaction',
            hasAutomation: true
        })
    })

    it('overrides save fields, copies healExpression verbatim, and collapses a falsy saveDc to the 10 default', () => {
        const feature = makeFeature({
            type: 'reaction_save_heal',
            saveType: 'WIS',
            saveDc: 15,
            dcScaling: 2,
            healExpression: '2d8+4'
        })
        const result = healingHandlers.reaction_save_heal(feature, BASE_STATS)

        expect(result.saveType).toBe('WIS')
        expect(result.saveDc).toBe(15)
        expect(result.dcScaling).toBe(2)
        expect(result.healExpression).toBe('2d8+4')

        const zeroDc = healingHandlers.reaction_save_heal(
            makeFeature({ type: 'reaction_save_heal', saveDc: 0, dcScaling: 0 }),
            BASE_STATS
        )
        expect(zeroDc.saveDc).toBe(10)
        expect(zeroDc.dcScaling).toBe(0)
    })
})

// ── post_cast_self_heal ──────────────────────────────────────────────

describe('healingHandlers.post_cast_self_heal', () => {
    it('returns the exact default envelope with healExpression 0 and othersOnly true', () => {
        const feature = makeFeature({ type: 'post_cast_self_heal' })
        const result = healingHandlers.post_cast_self_heal(feature, BASE_STATS)

        expect(result).toEqual({
            type: 'post_cast_self_heal',
            name: 'Test Feature',
            healExpression: '0',
            othersOnly: true,
            hasAutomation: true
        })
    })

    it('honors explicit false for othersOnly via nullish coalescing and overrides healExpression', () => {
        const feature = makeFeature({
            type: 'post_cast_self_heal',
            othersOnly: false,
            healExpression: '2d8'
        })
        const result = healingHandlers.post_cast_self_heal(feature, BASE_STATS)

        expect(result.othersOnly).toBe(false)
        expect(result.healExpression).toBe('2d8')
    })
})

// ── post_cast_ally_heal ──────────────────────────────────────────────

describe('healingHandlers.post_cast_ally_heal', () => {
    it('returns the exact default envelope with healExpression 0, othersOnly true, and range 30_ft', () => {
        const feature = makeFeature({ type: 'post_cast_ally_heal' })
        const result = healingHandlers.post_cast_ally_heal(feature, BASE_STATS)

        expect(result).toEqual({
            type: 'post_cast_ally_heal',
            name: 'Test Feature',
            healExpression: '0',
            othersOnly: true,
            range: '30_ft',
            hasAutomation: true
        })
    })

    it('honors explicit false for othersOnly and overrides healExpression and range', () => {
        const feature = makeFeature({
            type: 'post_cast_ally_heal',
            othersOnly: false,
            healExpression: '3d8',
            range: '60_ft'
        })
        const result = healingHandlers.post_cast_ally_heal(feature, BASE_STATS)

        expect(result.othersOnly).toBe(false)
        expect(result.healExpression).toBe('3d8')
        expect(result.range).toBe('60_ft')
    })
})

// ── heroes_feast ─────────────────────────────────────────────────────

describe('healingHandlers.heroes_feast', () => {
    it('returns the exact default envelope: bare renders absent-display empty string for every disk-authored byte', () => {
        const feature = makeFeature({ type: 'heroes_feast' })
        const result = healingHandlers.heroes_feast(feature, BASE_STATS)

        expect(result).toEqual({
            type: 'heroes_feast',
            name: 'Test Feature',
            // No-fallbacks (G5b/G5d): both disk rows author slotLevel 6 /
            // maxTargets 12 / '2d10' / '24_hours', so absent bytes render ''
            // — never an invented value. The 11 is the 2d10-average display
            // constant for an absent hpMaxIncreaseExpression.
            hpMaxIncrease: 11,
            hpMaxIncreaseExpression: '',
            slotLevel: '',
            range: 'Self',
            maxTargets: '',
            duration: '',
            action: 'action',
            hasAutomation: true
        })
    })

    it('keeps a dice hpMaxIncreaseExpression verbatim while overriding slotLevel, range, maxTargets, duration, and action', () => {
        const feature = makeFeature({
            type: 'heroes_feast',
            hpMaxIncreaseExpression: '3d10',
            slotLevel: 7,
            range: 'Touch',
            maxTargets: 6,
            duration: '8 hours',
            action: 'bonus_action'
        })
        const result = healingHandlers.heroes_feast(feature, BASE_STATS)

        expect(result.hpMaxIncrease).toBe('3d10')
        expect(result.hpMaxIncreaseExpression).toBe('3d10')
        expect(result.slotLevel).toBe(7)
        expect(result.range).toBe('Touch')
        expect(result.maxTargets).toBe(6)
        expect(result.duration).toBe('8 hours')
        expect(result.action).toBe('bonus_action')
    })
})

// ── healing_bonus ────────────────────────────────────────────────────

describe('healingHandlers.healing_bonus', () => {
    it('returns a passive_rule with bonus_healing effect and the exact default envelope', () => {
        const feature = makeFeature({ type: 'healing_bonus' })
        const result = healingHandlers.healing_bonus(feature, BASE_STATS)

        expect(result).toEqual({
            type: 'passive_rule',
            effect: 'bonus_healing',
            name: 'Test Feature',
            description: '',
            bonusExpression: '0',
            trigger: '',
            hasAutomation: true
        })
    })

    it('overrides extraHealing (bonusExpression) and trigger', () => {
        const feature = makeFeature({
            type: 'healing_bonus',
            extraHealing: '2d8',
            trigger: 'after_spell'
        })
        const result = healingHandlers.healing_bonus(feature, BASE_STATS)

        expect(result.bonusExpression).toBe('2d8')
        expect(result.trigger).toBe('after_spell')
    })
})
