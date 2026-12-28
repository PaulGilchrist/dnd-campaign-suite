import { getSaveDc, resolveUses, resolveDiceExpression, resolveScaling } from '../automationExpressions.js'
import { normalizeCastingTime } from '../../../shared/castingTimeUtils.js'
import { withAutoDefaults } from './infoDefaults.js'

const ACTION_BY_CASTING_TIME = {
    '1 bonus action': 'bonus_action',
    '1 action': 'action',
    '1 reaction': 'reaction',
}

function resolveCastingAction(auto, castingTime) {
    if (auto.action) return auto.action
    if (!castingTime) return null
    return ACTION_BY_CASTING_TIME[normalizeCastingTime(castingTime)] || null
}

// Cluster saveDc contract — fixpass#629 (:541-census Baked-10, adjudicated
// once for the whole cluster): 'ability' resolves via getSaveDc; a declared
// NUMBER rides through as-is — the typeof leg keeps an authored 0 at 0 (the
// #495 buildSaveDc contract; || would collapse it); any other truthy token
// ('spell_save_dc') rides through to the resolution lane; absent/'' renders
// null — honest absence, NEVER a fabricated DC. The old `|| 10` baked a
// DC-10 no rule authorizes for these rows (spells resolve at the caster's
// spell save DC; the rows lacking a contract are a gated data gap — the
// GF-2/G5b absent-display idiom: the data authors its own contract or the
// info row shows nothing).
function resolveAbilitySaveDc(auto, playerStats, abilityFallback) {
    if (auto.saveDc !== 'ability') return typeof auto.saveDc === 'number' ? auto.saveDc : auto.saveDc || null
    // Class A (gated item 2 / ledger #479): the `|| 0` tail is struck — PB rides
    // RAW so getSaveDc is the ONE site that validates it (loud refusal on a
    // corrupt/absent face, never a fabricated 0).
    return getSaveDc(playerStats, auto.saveAbility || abilityFallback, playerStats.proficiency)
}

function resolveHealExpression(auto, playerStats) {
    let healExpression = auto.healExpression || ''
    if (auto.healScaling) {
        const healScaling = resolveScaling(playerStats, auto.healScaling)
        if (healScaling?.damage) {
            healExpression = healScaling.damage
        }
    }
    if (healExpression) {
        healExpression = resolveDiceExpression(healExpression, playerStats)
    }
    return healExpression
}

const SAVE_ATTACK_DEFAULTS = {
    damageType: '',
    saveType: 'DEX',
    saveAbility: 'CON',
    shape: '',
    range: '',
    conditionInflicted: null,
    duration: '',
    recharge: 'long_rest',
    resourceCost: '',
    options: [],
    optionDetails: {},
    dcSuccess: null,
}

function resolveSaveAttackDamage(auto, playerStats) {
    const scaling = resolveScaling(playerStats, auto.scaling)
    return resolveDiceExpression(scaling?.damage || auto.damage || '', playerStats)
}

function resolveSaveAttackUses(auto, playerStats) {
    if (auto.resourceCost !== 'wild_shape') return resolveUses(playerStats, auto.uses)
    return playerStats.class?.class_levels?.find(cl => cl.level === playerStats.level)?.wild_shape || 0
}

export const saveHandlers = {
    'save_attack': (feature, playerStats) => {
        const auto = feature.automation
        const uses = resolveSaveAttackUses(auto, playerStats)
        const castingTime = auto.casting_time || ''
        return {
            type: 'save_attack',
            name: feature.name,
            action: resolveCastingAction(auto, castingTime) || 'action',
            damage: resolveSaveAttackDamage(auto, playerStats),
            saveDc: resolveAbilitySaveDc(auto, playerStats, 'CON'),
            uses,
            usesMax: uses,
            hasOptions: !!auto.hasOptions,
            healExpression: resolveHealExpression(auto, playerStats),
            casting_time: castingTime,
            ...withAutoDefaults(auto, SAVE_ATTACK_DEFAULTS),
            hasAutomation: true
        }
    },

    'elemental_burst': (feature, playerStats) => {
        const auto = feature.automation
        const damage = resolveSaveAttackDamage(auto, playerStats)
        const saveDc = resolveAbilitySaveDc(auto, playerStats, 'CON')
        const castingTime = auto.casting_time || ''
        const action = resolveCastingAction(auto, castingTime)
        return {
            type: 'elemental_burst',
            name: feature.name,
            action: action || 'action',
            damage,
            damageType: auto.damageType || '',
            saveType: auto.saveType || 'DEX',
            saveDc,
            saveAbility: auto.saveAbility || 'CON',
            shape: auto.shape || '',
            range: auto.range || '',
            conditionInflicted: auto.conditionInflicted || null,
            duration: auto.duration || '',
            uses: playerStats.level,
            usesMax: playerStats.level,
            recharge: 'long_rest',
            resourceCost: 'focus_points',
            hasOptions: false,
            options: [],
            optionDetails: {},
            healExpression: '',
            dcSuccess: auto.dcSuccess || null,
            casting_time: castingTime,
            hasAutomation: true
        }
    },

    'save_only': (feature, playerStats) => {
        const auto = feature.automation
        return {
            type: 'save_only',
            name: feature.name,
            saveType: auto.saveType || 'DEX',
            saveDc: resolveAbilitySaveDc(auto, playerStats, 'CON'),
            conditionInflicted: auto.conditionInflicted || null,
            duration: auto.duration || '',
            successEffect: auto.successEffect || null,
            hasAutomation: true,
        }
    },

    'charm_person': (feature, playerStats) => {
        const auto = feature.automation
        return {
            type: 'charm_person',
            name: feature.name,
            saveType: auto.saveType || 'WIS',
            // charm_person exception: the 'ability' leg hardcodes WIS and never
            // reads saveAbility (pinned in save.test.js) — so it can't route
            // through resolveAbilitySaveDc; the else-leg carries the SAME
            // cluster contract (fixpass#629): number passthrough, token
            // passthrough, honest null absence — never a fabricated DC-10.
            saveDc: (auto.saveDc === 'ability') ? getSaveDc(playerStats, 'WIS', playerStats.proficiency) : (typeof auto.saveDc === 'number' ? auto.saveDc : auto.saveDc || null),
            range: auto.range || '',
            duration: auto.duration || '',
            hasAutomation: true,
        }
    },

    'flesh_to_stone': (feature, playerStats) => {
        const auto = feature.automation
        return {
            type: 'flesh_to_stone',
            name: feature.name,
            saveType: auto.saveType || 'CON',
            saveDc: resolveAbilitySaveDc(auto, playerStats, 'CON'),
            conditionInflicted: 'restrained',
            duration: 'Concentration, up to 1 minute',
            hasAutomation: true,
        }
    },

    'hold_monster': (feature, playerStats) => {
        const auto = feature.automation
        return {
            type: 'hold_monster',
            name: feature.name,
            saveType: auto.saveType || 'WIS',
            saveDc: resolveAbilitySaveDc(auto, playerStats, 'WIS'),
            conditionInflicted: 'paralyzed',
            duration: 'Concentration, up to 1 minute',
            hasAutomation: true,
        }
    },

    'banishment': (feature, playerStats) => {
        const auto = feature.automation
        return {
            type: 'banishment',
            name: feature.name,
            saveType: auto.saveType || 'CHA',
            saveDc: resolveAbilitySaveDc(auto, playerStats, 'CHA'),
            conditionInflicted: 'incapacitated',
            duration: 'Concentration, up to 1 minute',
            range: auto.range || '',
            hasAutomation: true,
        }
    },

    'resilient_sphere': (feature, playerStats) => {
        const auto = feature.automation
        return {
            type: 'resilient_sphere',
            name: feature.name,
            saveType: auto.saveType || 'DEX',
            saveDc: resolveAbilitySaveDc(auto, playerStats, 'DEX'),
            duration: auto.duration || 'Concentration, up to 1 minute',
            hasAutomation: true,
        }
    },

    'ottos_dance': (feature, playerStats) => {
        const auto = feature.automation
        return {
            type: 'ottos_dance',
            name: feature.name,
            saveType: auto.saveType || 'WIS',
            saveDc: resolveAbilitySaveDc(auto, playerStats, 'WIS'),
            duration: 'Concentration, up to 1 minute',
            hasAutomation: true,
        }
    },

    'power_word_stun': (feature, playerStats) => {
        const auto = feature.automation
        return {
            type: 'power_word_stun',
            name: feature.name,
            saveType: auto.saveType || 'CON',
            saveDc: resolveAbilitySaveDc(auto, playerStats, 'CON'),
            hasAutomation: true,
        }
    },

    'sleep': (feature, playerStats) => {
        const auto = feature.automation
        return {
            type: 'sleep',
            name: feature.name,
            saveType: auto.saveType || 'WIS',
            saveDc: resolveAbilitySaveDc(auto, playerStats, 'WIS'),
            conditionInflicted: 'incapacitated',
            duration: auto.duration || '',
            hasAutomation: true,
        }
    },

    'stinking_cloud': (feature, playerStats) => {
        const auto = feature.automation
        return {
            type: 'stinking_cloud',
            name: feature.name,
            saveType: auto.saveType || 'CON',
            saveDc: resolveAbilitySaveDc(auto, playerStats, 'CON'),
            conditionInflicted: 'poisoned',
            duration: auto.duration || '',
            hasAutomation: true,
        }
    },

    'sleet_storm': (feature, playerStats) => {
        const auto = feature.automation
        return {
            type: 'sleet_storm',
            name: feature.name,
            saveType: auto.saveType || 'DEX',
            saveDc: resolveAbilitySaveDc(auto, playerStats, 'DEX'),
            conditionInflicted: 'prone',
            duration: auto.duration || '',
            hasAutomation: true,
        }
    },

    'confusion': (feature, playerStats) => {
        const auto = feature.automation
        return {
            type: 'confusion',
            name: feature.name,
            saveType: auto.saveType || 'WIS',
            saveDc: resolveAbilitySaveDc(auto, playerStats, 'WIS'),
            // 4.3 re-model: the inflicted conditions are Incapacitated + Speed
            // 0 (the Tasha's array idiom — both stamped conditions named);
            // the old 'charmed' claim taught the table wrong rules.
            conditionInflicted: ['incapacitated', 'speed_zero'],
            duration: auto.duration || 'Concentration, up to 1 minute',
            hasAutomation: true,
        }
    },

    'tashas_laughter': (feature, playerStats) => {
        const auto = feature.automation
        return {
            type: 'tashas_laughter',
            name: feature.name,
            saveType: auto.saveType || 'WIS',
            saveDc: resolveAbilitySaveDc(auto, playerStats, 'WIS'),
            conditionInflicted: ['prone', 'incapacitated'],
            duration: auto.duration || '',
            hasAutomation: true,
        }
    },

    'imprisonment': (feature, playerStats) => {
        const auto = feature.automation
        return {
            type: 'imprisonment',
            name: feature.name,
            saveType: auto.saveType || 'WIS',
            saveDc: resolveAbilitySaveDc(auto, playerStats, 'WIS'),
            duration: 'Until dispelled',
            options: auto.options || [],
            hasAutomation: true,
        }
    },

    'prismatic_spray': (feature, playerStats) => {
        const auto = feature.automation
        const scaling = resolveScaling(playerStats, auto.scaling)
        const damage = scaling?.damage || auto.damage || '10d6'
        return {
            type: 'prismatic_spray',
            name: feature.name,
            saveType: auto.saveType || 'DEX',
            saveDc: resolveAbilitySaveDc(auto, playerStats, 'DEX'),
            damage,
            hasAutomation: true,
        }
    },

    'forcecage': (feature, playerStats) => {
        const auto = feature.automation
        return {
            type: 'forcecage',
            name: feature.name,
            saveType: auto.saveType || 'CHA',
            saveDc: resolveAbilitySaveDc(auto, playerStats, 'CHA'),
            // GF-2 kill (lane G12a, no-fallbacks law): this default was RULESET-BLIND —
            // it fabricated the 2024 text 'Concentration, up to 1 hour' for rows that
            // author nothing, while the divergent 5e disk row is '1 hour' NON-
            // concentration (D3=B textbook verification). Both disk rows author their
            // duration; absent renders '' per the sibling idiom in this file.
            duration: auto.duration || '',
            concentration: !!auto.concentration,
            ruleset: auto.ruleset || '5e',
            hasAutomation: true,
        }
    },
}
