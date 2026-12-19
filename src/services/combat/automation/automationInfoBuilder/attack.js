import { evaluateAutoExpression } from '../automationExpressions.js'

function resolveRiderDamageExpression(auto, playerStats) {
    let resolvedExpr = auto.damageExpression || '';
    if (!auto.scaling) return resolvedExpr;
    const entries = Object.entries(auto.scaling)
        .map(([k, v]) => ({ level: parseInt(k, 10), expr: String(v) }))
        .filter(e => !isNaN(e.level))
        .sort((a, b) => a.level - b.level);
    for (const entry of entries) {
        if (playerStats.level >= entry.level) {
            resolvedExpr = entry.expr;
        }
    }
    return resolvedExpr;
}

function defaultRiderOptions(auto) {
    if (Array.isArray(auto.effects)) return null;
    if (auto.effect === 'reduce_speed') {
        const speedMatch = (auto.speedReduction || '10 ft').match(/(\d+)/);
        return [{
            name: 'Reduce Speed',
            effect: 'speed_reduction',
            value: parseInt(speedMatch ? speedMatch[1] : '10', 10) || 10,
        }];
    }
    if (auto.effect === 'push_or_prone') {
        return [{
            name: 'Prone',
            effect: 'prone',
            saveType: auto.saveType || 'STR',
            // ?? not ||: the mirrored option's saveDc feeds the rider save-DC
            // lane — numeric 0 must ride through as 0 (buildSaveDc contract).
            saveDc: auto.saveDc ?? 'ability',
            saveAbility: auto.saveAbility || 'STR',
        }];
    }
    return null;
}

const CONDITION_EFFECT_OPTION_DEFAULTS = {
    prone: { label: 'Prone', saveAbility: 'DEX' },
    poisoned: { label: 'Poisoned', saveAbility: 'CON' },
    unconscious: { label: 'Unconscious', saveAbility: 'CON' },
    blinded: { label: 'Blinded', saveAbility: 'DEX' },
};

function mapPushEffectOption(effect) {
    const distMatch = String(effect.distance || '10 ft').match(/(\d+)/);
    const dist = distMatch ? distMatch[1] : '10';
    return {
        name: effect.name || `Push ${dist} ft`,
        effect: 'push',
        value: parseInt(dist, 10) || 10,
        sizeLimit: effect.sizeLimit || null,
    };
}

function mapAutomationEffectOption(effect) {
    if (effect.option === 'damage_bonus') {
        return {
            name: effect.name || 'Damage Bonus',
            effect: 'damage_bonus',
            damageExpression: effect.dice || '1d6',
            damageType: effect.damageType || '',
        };
    }
    if (effect.option === 'push') {
        return mapPushEffectOption(effect);
    }
    const defaults = CONDITION_EFFECT_OPTION_DEFAULTS[effect.option];
    if (defaults) {
        return {
            name: effect.name || defaults.label,
            effect: effect.option,
            saveType: effect.saveType || defaults.saveAbility,
            // ?? not ||: numeric saveDc: 0 must ride through as 0
            // (buildSaveDc contract — #495 idiom).
            saveDc: effect.saveDc ?? 'ability',
            saveAbility: effect.saveAbility || defaults.saveAbility,
        };
    }
    return {
        name: effect.name || effect.option,
        effect: effect.effect || effect.option,
        value: effect.value || null,
        sizeLimit: effect.sizeLimit || null,
    };
}

function resolveAttackRiderOptions(auto) {
    const options = auto.options || [];
    if (options.length > 0) return options;
    return defaultRiderOptions(auto) || (Array.isArray(auto.effects) ? auto.effects.map(mapAutomationEffectOption) : []);
}

export const attackHandlers = {
    'attack_rider': (feature, playerStats) => {
        const auto = feature.automation
        const resolvedExpr = resolveRiderDamageExpression(auto, playerStats);
        const options = resolveAttackRiderOptions(auto);
        return {
            type: 'attack_rider',
            name: feature.name,
            featureLevel: feature.level ?? null,
            effect: auto.effect || null,
            options,
            cost: auto.cost || null,
            damageExpression: resolvedExpr,
            damageType: auto.damageType || '',
            trigger: auto.trigger || '',
            oncePerTurn: !!auto.oncePerTurn,
            chooseOne: !!auto.chooseOne,
            maxEffects: auto.maxEffects || 1,
            saveType: auto.saveType || null,
            // ?? not ||: an authored numeric saveDc: 0 must ride through the
            // info row (buildSaveDc contract — #495 idiom, the sibling sites
            // in mapAutomationEffectOption + open_hand_technique below); null
            // stays the honest 'no save authored' value for the saveless
            // riders (Sneak Attack / Brutal Strike rows author no save at all).
            saveDc: auto.saveDc ?? null,
            saveAbility: auto.saveAbility || null,
            // Data-driven save-DC authoring (gated ruling SESSION 23 addendum
            // 13b — the baked family evaluates saveDcExpression): the row's own
            // expression rides the flat map so the shieldBash bake lane can
            // evaluate it (reaction.js resolveReactionSaveDc is the reading
            // idiom). null = the honest 'no expression authored' value.
            saveDcExpression: auto.saveDcExpression || null,
            damageDoubled: !!auto.damageDoubled,
            restoreCost: auto.restoreCost || null,
            uses: auto.uses || null,
            recharge: auto.recharge || 'long_rest',
            casting_time: auto.casting_time || 'passive',
            hasAutomation: true
        }
    },

    'open_hand_technique': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'open_hand_technique',
            name: feature.name,
            options: auto.options || [],
            saveType: auto.saveType || 'STR',
            // ?? not ||: an authored numeric saveDc: 0 must ride through the
            // info row to the save-DC lane as 0 (buildSaveDc contract — #495 idiom).
            saveDc: auto.saveDc ?? 'ability',
            saveAbility: auto.saveAbility || 'WIS',
            hasAutomation: true
        }
    },

    'quivering_palm': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'quivering_palm',
            name: feature.name,
            damageExpression: auto.damageExpression || '10d12',
            damageType: auto.damageType || 'Force',
            casting_time: auto.casting_time || 'passive',
            hasAutomation: true
        }
    },

    'mastery_rider': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'mastery_rider',
            name: feature.name,
            masteries: auto.masteries || [],
            extraMastery: auto.extraMastery || [],
            trigger: auto.trigger || 'hit',
            hasAutomation: true
        }
    },

    'weapon_kind_mastery': (feature, playerStats) => {
        const auto = feature.automation
        let maxKinds = auto.maxKinds || 2;
        if (maxKinds === 'class_level_scaling') {
            const classLevel = (playerStats.class?.class_levels || []).find(cl => cl.level === playerStats.level);
            maxKinds = classLevel?.weapon_mastery || 2;
        }
        return {
            type: 'weapon_kind_mastery',
            name: feature.name,
            description: feature.description || '',
            meleeOnly: auto.meleeOnly || false,
            maxKinds,
            hasAutomation: true
        }
    },

    'bonus_action_attack': (feature, playerStats) => {
        const auto = feature.automation
        const usesMax = auto.uses_expression
            ? evaluateAutoExpression(auto.uses_expression, playerStats)
            : 0
        return {
            type: 'bonus_action_attack',
            name: feature.name,
            trigger: auto.trigger || '',
            action: auto.action || 'bonus_action',
            weaponAttack: !!auto.weaponAttack,
            extraDamageExpression: auto.extraDamageExpression || '',
            effect: auto.effect || null,
            usesMax,
            recharge: auto.recharge || 'long_rest',
            resourceKey: 'warPriestUses',
            weaponRequirement: auto.weaponRequirement || null,
            hasAutomation: true
        }
    },

    'bonus_attacks': (feature, _playerStats) => {
        const auto = feature.automation
        let action = null
        const ct = auto.casting_time || ''
        if (/bonus/i.test(ct)) {
            action = 'bonus_action'
        }
        else if (/reaction/i.test(ct)) {
            action = 'reaction'
        }
        else if (/action/i.test(ct)) {
            action = 'action'
        }
        return {
            type: 'bonus_attacks',
            name: feature.name,
            attacks: auto.attacks || auto.extraAttacks || 2,
            attackType: auto.attackType || 'unarmed_strike',
            cost: auto.cost || null,
            trigger: auto.trigger || 'after_attack_action',
            action,
            casting_time: ct || null,
            weaponRequirements: auto.weaponRequirements || null,
            weaponRestriction: auto.weaponRestriction || null,
            hasAutomation: true
        }
    },

    // FT-104: Dual Wielder was routed through the monk Flurry handler
    // (bonus_attacks) — dedicated effect key so its Bonus Actions row
    // dispatches the single off-hand attack lane instead.
    'dual_wielder_attack': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'dual_wielder_attack',
            name: feature.name,
            attacks: auto.attacks || auto.extraAttacks || 1,
            attackType: auto.attackType || 'melee',
            cost: auto.cost || null,
            trigger: auto.trigger || 'attack_action_with_light_weapon',
            action: 'bonus_action',
            casting_time: auto.casting_time || '1 bonus action',
            weaponRequirements: auto.weaponRequirements || null,
            weaponRestriction: auto.weaponRestriction || null,
            hasAutomation: true
        }
    },

    'concentration_bonus_attack': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'concentration_bonus_attack',
            name: feature.name,
            trigger: auto.trigger || 'each_turn',
            action: auto.action || 'bonus_action',
            weaponAttack: !!auto.weaponAttack,
            concentrationSpell: auto.concentrationSpell || '',
            casting_time: auto.casting_time || '1 bonus action',
            attacks: auto.attacks || 2,
            weaponRequirement: auto.weaponRequirement || null,
            attack_type: auto.attack_type || 'ranged',
            hasAutomation: true,
            automation: auto,
        }
    },

    'stealth_attack': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'stealth_attack',
            name: feature.name,
            cost: auto.cost || '1d6',
            casting_time: auto.casting_time || 'passive',
            hasAutomation: true
        }
    },

    'war_bond_summon': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'war_bond_summon',
            name: feature.name,
            action: auto.action || 'bonus_action',
            bondedWeaponCount: auto.bondedWeaponCount || 2,
            casting_time: auto.casting_time || '1 bonus action',
            hasAutomation: true
        }
    }
}
