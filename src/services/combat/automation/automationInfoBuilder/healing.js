import { evaluateAutoExpression, resolveHealingPoolExpression } from '../automationExpressions.js'
import { getHitDieSize } from '../../../rules/effects/restRules.js'

function resolvePoolDice(auto, resolvedExpression, playerStats, prof, level) {
    const explicitDicePool = auto.isDicePool === true
    const diceMatch = resolvedExpression.match(/^(\d+)d(\d+)$/i)
    const isDicePool = explicitDicePool || !!diceMatch
    let pool = 0
    let dieType = null
    if (explicitDicePool) {
        pool = evaluateAutoExpression(resolvedExpression, playerStats, prof, level)
        dieType = auto.dieType || 6
    } else if (diceMatch) {
        pool = parseInt(diceMatch[1], 10)
        dieType = parseInt(diceMatch[2], 10)
    } else if (resolvedExpression) {
        pool = evaluateAutoExpression(resolvedExpression, playerStats, prof, level)
    }
    return { isDicePool, pool, dieType }
}

export const healingHandlers = {
    'healing': (feature, playerStats) => {
        const auto = feature.automation
        const prof = playerStats.proficiency || 0
        const level = playerStats.level || 1

        if (auto.requiresHealersKit === true) {
            const action = auto.action || 'action'
            const range = auto.range || ''
            return {
                type: 'healing',
                name: feature.name,
                healAmount: 0,
                healExpression: `1d? + ${prof}`,
                action,
                range,
                casting_time: auto.casting_time || '',
                requiresHealersKit: true,
                hasAutomation: true
            }
        }

        // healAmount is a NUMBER-shaped field: HP math consumers must never
        // receive a string. evaluateAutoExpression returns the verbatim string
        // for dice formulas (the roll happens at execution time from
        // healExpression), so only a genuinely numeric (pure-arithmetic)
        // resolution enters the envelope — everything else reports 0.
        const evaluated = auto.healExpression
            ? evaluateAutoExpression(auto.healExpression, playerStats, prof, level)
            : 0
        const healAmount = typeof evaluated === 'number' && Number.isFinite(evaluated) ? evaluated : 0
        const action = auto.action || 'action'
        const usesMax = auto.uses ?? null
        return {
            type: 'healing',
            name: feature.name,
            healAmount,
            healExpression: auto.healExpression || '',
            action,
            uses: usesMax,
            usesMax,
            recharge: auto.recharge || 'long_rest',
            casting_time: auto.casting_time || '',
            hasAutomation: true
        }
    },

    // item-7 surface wiring (PP67 owner ruling, option (a)): the 5e Healer
    // feat's kit_stabilize disk row (public/data/feats.json — Stabilize + 1 HP)
    // needs a DISPATCH builder or buildAttackInfo returns null, the collector
    // drops the row, and it never reaches specialActions. No range: the disk
    // row authors none. Unlisted in automationRouter ROUTES → the specialActions
    // default fallback (the bonus_healing/Replenishing Meal lane).
    // PP133 R1 (item-7 F1): `name` is DISPLAY COPY, not identity — the 5e
    // Healer feat's tend row puts a 'Healer' entry in playerStats.actions,
    // and buildUniqueSpecialActions drops every specialActions row whose name
    // matches (both Healer rows were filtered; the surface never rendered).
    // A distinct display name lets the kit row through; the 'kit_stabilize'
    // type key stays byte-identical (registry-first effect keys).
    // fixpass#677 ruling (owner 2026-12-18): healExpression + description
    // UN-DROPPED. The old 'DROPPED' framing was fixpass#299's implementation
    // choice frozen by two pins — NO recorded ruling ever ratified the drop
    // (PP67 ratified the surface lane only), and the drop made the kit click a
    // silent no-op: the handler's resolveKitHealAmount read the missing
    // healExpression → NaN → loud console.error + null before the stamp.
    // Shape-law: a heal-amount feature's envelope transports its heal
    // expression (the bonus_healing precedent PP67 itself cited); un-dropping
    // does NOT overturn PP67 — the surface lane is unchanged. The description
    // rides for the row body (the disk row authors it verbatim from
    // benefits[0] — Data-Authority sanctioned same ruling). The kit gate +
    // heal logic still live in kitStabilizeHandler: requiresHealersKit/action
    // remain handler-side reads, dropped here.
    'kit_stabilize': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'kit_stabilize',
            name: "Healer's Kit Stabilize",
            healExpression: auto.healExpression || '',
            description: auto.description || '',
            casting_time: auto.casting_time || '1 action',
            hasAutomation: true
        }
    },

    'healing_pool': (feature, playerStats) => {
        const auto = feature.automation
        const prof = playerStats.proficiency || 0
        const level = playerStats.level || 1
        const baseExpression = auto.poolExpression || ''
        const resolvedExpression = resolveHealingPoolExpression(baseExpression, auto.scaling, playerStats)
        const { isDicePool, pool, dieType } = resolvePoolDice(auto, resolvedExpression, playerStats, prof, level)
        return {
            type: 'healing_pool',
            name: feature.name,
            pool,
            poolExpression: resolvedExpression,
            isDicePool,
            dieType,
            action: auto.action || 'action',
            recharge: auto.recharge || 'long_rest',
            alsoCures: auto.alsoCures || [],
            cureCost: auto.cureCost || 5,
            range: auto.range || '',
            resourceCost: auto.resourceCost || '',
            resourceKey: feature.name.toLowerCase().replace(/\s+/g, '') + 'Pool',
            maxDicePerUse: auto.maxDicePerUse || '',
            hasAutomation: true
        }
    },

    'self_healing': (feature, playerStats) => {
        const auto = feature.automation
        const prof = playerStats.proficiency || 0
        const level = playerStats.level || 1
        const hitDiceCost = auto.hitDiceCost || 0
        const isHitDieRoll = auto.healExpression === 'hit_die_roll'
        let healAmount = 0
        if (isHitDieRoll) {
            const hitDieSize = getHitDieSize(playerStats)
            healAmount = hitDieSize
        } else if (auto.healExpression) {
            // Number-shaped healAmount (see 'healing'): dice formulas resolve
            // to a string here and stay 0 until rolled at execution.
            const evaluated = evaluateAutoExpression(auto.healExpression, playerStats, prof, level)
            healAmount = typeof evaluated === 'number' && Number.isFinite(evaluated) ? evaluated : 0
        }
        return {
            type: 'self_healing',
            name: feature.name,
            healAmount,
            healExpression: auto.healExpression || '',
            action: auto.action || 'action',
            uses: isHitDieRoll ? null : (auto.uses ?? 1),
            usesMax: isHitDieRoll ? null : (auto.uses ?? 1),
            recharge: auto.recharge || 'short_rest',
            bloodiedOnly: !!auto.bloodiedOnly,
            hitDiceCost,
            hasAutomation: true
        }
    },

    'buff_ally': (feature, playerStats) => {
        const auto = feature.automation
        const usesMax = auto.uses_expression
            ? evaluateAutoExpression(auto.uses_expression, playerStats)
            : 0
        return {
            type: 'buff_ally',
            name: feature.name,
            description: feature.description || '',
            buffExpression: auto.buffExpression || '',
            range: auto.range || '60_ft',
            action: auto.action || 'bonus_action',
            usesMax,
            usesRecharge: auto.recharge || 'long_rest',
            hasAutomation: true
        }
    },

    'heroic_inspiration_buff': (feature, playerStats) => {
        const auto = feature.automation
        const usesMax = auto.uses_expression
            ? evaluateAutoExpression(auto.uses_expression, playerStats)
            : 0
        return {
            type: 'heroic_inspiration_buff',
            name: feature.name,
            description: feature.description || '',
            buffExpression: auto.buffExpression || '',
            range: auto.range || '60_ft',
            action: auto.action || 'action',
            usesMax,
            usesRecharge: auto.recharge || 'short_or_long_rest',
            casting_time: auto.casting_time || '',
            targetsExpression: auto.targetsExpression || '',
            hasAutomation: true
        }
    },

    'divine_spark': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'divine_spark',
            name: feature.name,
            range: auto.range || '30 ft',
            healExpression: auto.healExpression || '',
            damageExpression: auto.damageExpression || '',
            damageTypes: auto.damageTypes || [],
            saveType: auto.saveType || 'CON',
            resourceCost: auto.resourceCost || '',
            hasAutomation: true
        }
    },

    'reaction_save_heal': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'reaction_save_heal',
            name: feature.name,
            saveType: auto.saveType || 'CON',
            saveDc: auto.saveDc || 10,
            dcScaling: auto.dcScaling || 0,
            healExpression: auto.healExpression || '',
            recharge: auto.recharge || 'short_or_long_rest',
            casting_time: auto.casting_time || '1 reaction',
            hasAutomation: true
        }
    },

    'post_cast_self_heal': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'post_cast_self_heal',
            name: feature.name,
            healExpression: auto.healExpression || '0',
            othersOnly: auto.othersOnly ?? true,
            hasAutomation: true
        }
    },

    'post_cast_ally_heal': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'post_cast_ally_heal',
            name: feature.name,
            healExpression: auto.healExpression || '0',
            othersOnly: auto.othersOnly ?? true,
            range: auto.range || '30_ft',
            hasAutomation: true
        }
    },

    'heroes_feast': (feature, playerStats) => {
        const auto = feature.automation
        // G5d kill (lane G12c, no-fallbacks law): the '|| 6' laundered what
        // BOTH heroes_feast disk rows AUTHOR — 5e + 2024 spells.json carry
        // slotLevel: 6 (the spell's own 6th level), maxTargets: 12 and
        // hpMaxIncreaseExpression: '2d10' (prose: "increases by 2d10", "Up
        // to twelve"). Fallbacks provably dead; absent renders '' (the
        // save.js/healing.js absent-display idiom), never an invented byte.
        const slotLevel = auto.slotLevel || ''
        const prof = playerStats.proficiency || 0
        const level = playerStats.level || 1
        const hpIncrease = auto.hpMaxIncreaseExpression
            ? evaluateAutoExpression(auto.hpMaxIncreaseExpression, playerStats, prof, level, slotLevel)
            : 11
        return {
            type: 'heroes_feast',
            name: feature.name,
            hpMaxIncrease: hpIncrease,
            hpMaxIncreaseExpression: auto.hpMaxIncreaseExpression || '',
            slotLevel,
            range: auto.range || 'Self',
            maxTargets: auto.maxTargets || '',
            // G5b kill (lane G12a, no-fallbacks law, W2 principle): BOTH heroes_feast
            // disk rows author '24_hours' since the W2 cold migration, so this fallback
            // was latent-dead AND fabricated a space-format '24 hours' byte disk never
            // writes. Absent duration now renders '' — the sibling absent-display idiom
            // (save.js `auto.duration || ''` / SAVE_ATTACK_DEFAULTS.duration '').
            duration: auto.duration || '',
            action: auto.action || 'action',
            hasAutomation: true
        }
    },

    'healing_bonus': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'passive_rule',
            effect: 'bonus_healing',
            name: feature.name,
            description: feature.description || '',
            bonusExpression: auto.extraHealing || '0',
            trigger: auto.trigger || '',
            hasAutomation: true
        }
    }
}
