// ── passive_rule dedicated envelope builders ─────────────────────────
// The generic fixed field set DROPS effect-specific fields (the #780-trace
// face: count_expression never reached the passive envelope — the row was
// disk-only metadata). Effect-specific envelopes live as dedicated builders
// here (the holy_nimbus_radiant_damage precedent shape), one entry per
// effect; the generic envelope is the fallback builder. (:1097 owner ruling
// 2026-12-19 BATCH 5.)

function buildIgnoreResistanceEnvelope(feature) {
    const auto = feature.automation
    return {
        type: 'passive_rule',
        name: feature.name,
        effect: 'ignore_resistance',
        damageTypes: auto.damageTypes || [],
        hasAutomation: true
    }
}

// Sculpt Spells (5e Evocation, public/data/classes.json): carries the row's
// count_expression ('1 + spell_level' — the ONE canonical count shape,
// resolved at handler runtime through the cast-context spellLevel binding)
// + casting_time.
function buildSculptSpellsEnvelope(feature) {
    const auto = feature.automation
    return {
        type: 'passive_rule',
        name: feature.name,
        effect: 'sculpt_spells_allies_auto_save',
        count_expression: auto.count_expression || '',
        casting_time: auto.casting_time || '',
        hasAutomation: true
    }
}

function buildGenericPassiveRuleEnvelope(feature) {
    const auto = feature.automation
    const effect = auto.effect || ''
    return {
        type: 'passive_rule',
        name: feature.name,
        effect: effect,
        bonusExpression: auto.bonusExpression || '',
        criticalRange: auto.criticalRange || '',
        spells: auto.spells || [],
        riderSave: auto.riderSave || null,
        primalKnowledge: auto.skills || [],
        casting_time: auto.casting_time || '',
        cost: auto.cost || 0,
        resource: auto.resource || '',
        resistanceTypes: auto.resistanceTypes || [],
        duration: auto.duration || '',
        endsOnCondition: auto.endsOnCondition || '',
        hasAutomation: true
    }
}

const PASSIVE_RULE_EFFECT_BUILDERS = {
    ignore_resistance: buildIgnoreResistanceEnvelope,
    sculpt_spells_allies_auto_save: buildSculptSpellsEnvelope,
}

export const conditionalHandlers = {
    'conditional_advantage': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'conditional_advantage',
            name: feature.name,
            target: auto.target || 'saving_throw',
            condition: auto.condition || '',
            effect: auto.effect || 'advantage',
            abilities: auto.abilities || [],
            uses: auto.uses || null,
            recharge: auto.recharge || 'long_rest',
            casting_time: auto.casting_time || 'passive',
            trigger: auto.trigger || '',
            hasAutomation: true
        }
    },

    'conditional_disadvantage': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'conditional_disadvantage',
            name: feature.name,
            target: auto.target || 'attack_roll',
            condition: auto.condition || '',
            effect: auto.effect || 'disadvantage',
            abilities: auto.abilities || [],
            hasAutomation: true
        }
    },

    'conditional_replacement': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'conditional_replacement',
            name: feature.name,
            target: auto.target || 'saving_throw',
            saveType: auto.saveType || '',
            condition: auto.condition || '',
            effect: auto.effect || '',
            replacementAbility: auto.replacementAbility || '',
            hasAutomation: true
        }
    },

    'condition_immunity_while_active': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'condition_immunity_while_active',
            name: feature.name,
            target: auto.target || 'self',
            immunities: auto.immunities || [],
            requiresActive: auto.requiresActive || '',
            hasAutomation: true
        }
    },

    'evasion': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'evasion',
            name: feature.name,
            saveType: auto.saveType || 'DEX',
            shareable: !!auto.shareable,
            shareRange: auto.shareRange || 0,
            hasAutomation: true
        }
    },

    'save_proficiency': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'save_proficiency',
            name: feature.name,
            saveType: auto.saveType || '',
            fallbackTypes: auto.fallbackTypes || [],
            hasAutomation: true
        }
    },

    'passive_rule': (feature, _playerStats) => {
        const auto = feature.automation
        const effect = auto.effect || ''
        const dedicated = PASSIVE_RULE_EFFECT_BUILDERS[effect]
        if (dedicated) return dedicated(feature)
        return buildGenericPassiveRuleEnvelope(feature)
    }
}
