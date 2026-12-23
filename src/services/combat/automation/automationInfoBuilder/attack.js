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
        // fixpass#1222 (S198 face (a) — THE LIVE CURE of #1220's follow-on):
        // the book's set is BOTH options — 2024 PHB Shield Master
        // (public/data/2024/feats.json:2660): "you either push the target
        // 5 feet from you or cause it to have the Prone condition (your
        // choice)". #1220 aligned the contract-level producer
        // (attackRiderHandler.expandPushOrProneOptions); THIS sibling was the
        // remaining Prone-only synthesis on the face the LIVE click lane
        // actually dispatches — the collector-built row's options come from
        // here (resolveAttackRiderOptions → defaultRiderOptions), so the
        // click-lane chooser rode THIS Prone-only set via handle()'s
        // passthrough. Push mirrors Lane 1 byte-for-byte
        // (shieldBash.js:204 — {name:'Push', effect:'push', value:5}, the
        // book's distance; the row's distance: '5 ft' agrees); Prone keeps
        // the row's save face verbatim. The Prone-only set since batch
        // e385d0a85 was unexplained collateral of the te-row-modeling
        // cleanup — a book-granted player choice dropped with no transport
        // reason (the modal + name-driven apply express both outcomes).
        return [
            { name: 'Push', effect: 'push', value: 5 },
            {
                name: 'Prone',
                effect: 'prone',
                saveType: auto.saveType || 'STR',
                // ?? not ||: the mirrored option's saveDc feeds the rider save-DC
                // lane — numeric 0 must ride through as 0 (buildSaveDc contract).
                saveDc: auto.saveDc ?? 'ability',
                saveAbility: auto.saveAbility || 'STR',
            },
        ];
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
    // No-fallback law (B5-13 / charter Class A — fixpass#1224 face (b)): the
    // `|| '10 ft'` + `|| 10` tails FABRICATED a 10 ft push distance for a row
    // that authored no parsable distance (and laundered an authored 0 into 10).
    // Producer census (current bytes): every live effects-array push row
    // authors a distance — Charger Attack (2024/feats.json:791, '10 ft') and
    // Tavern Brawler Push (2024/feats.json:936, '5 ft'); the 2014 Charger row
    // (feats.json:95) rides the options array and bypasses this mapper. No
    // book row states a universal default push distance (#1222 face (c)
    // census) — 10 is not a rules fact; absence is reachable only by a corrupt
    // row. Validate-first: the value rides as null (the generic branch's
    // honest shape below) and the apply-side guard (attackRiderHandler
    // applyPushEffect, #1222 face (c)) refuses LOUDLY at application with an
    // honest popup — zero fabricated distances anywhere.
    const distMatch = effect.distance ? String(effect.distance).match(/(\d+)/) : null;
    const dist = distMatch ? distMatch[1] : null;
    const value = dist ? parseInt(dist, 10) : null;
    if (value === null) {
        console.error('[attack.js] push effect row authors no parsable distance — refusing to fabricate one:', effect);
    }
    return {
        name: effect.name || (value !== null ? `Push ${value} ft` : 'Push'),
        effect: 'push',
        value,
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
            // F29 (fixpass#973 — charter Class A): the `|| 2` tail FABRICATED a
            // strike count no book row omits. Producer census (public/data/**,
            // both rulesets): the ONLY bonus_attacks rows are 2024 Flurry of
            // Blows (classes.json:5785, attacks: 2), 2024 Heightened Flurry of
            // Blows (classes.json:6128, attacks: 3), 2014 Flurry of Blows
            // (classes.json:6514, attacks: 2), and the 2014 Patient Defense row
            // (classes.json:6537, attacks: 2, attackType 'disengage_dodge') —
            // every producer authors attacks, and NO row authors extraAttacks
            // under this type (the dataset's only extraAttacks author is the
            // dual_wielder_attack row below, carried by its own builder).
            // Absence is reachable only by a row the books do not yet cover →
            // the honest envelope value is null (#972's F28 shape for the
            // sibling concentration_bonus_attack face; #955 dieSize: null
            // honest-absence). Consumer census: ZERO production readers of this
            // info row's .attacks — routeCtPassiveBonusOrAction reads
            // action/casting_time only; the runtime click lane reads the RAW
            // automation (bonusAttacksHandler.handle — guarded in F29), not
            // this envelope; no UI list renders it.
            attacks: auto.attacks ?? auto.extraAttacks ?? null,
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
            // F29 (fixpass#973 — charter Class A): the `|| 1` tail FABRICATED
            // one off-hand attack for any row omitting the count. Producer
            // census: the ONLY dual_wielder_attack row is 2024 feats.json:1083
            // (Dual Wielder feat, "Enhanced Dual Wielding") — it authors
            // extraAttacks: 1, and the count is book-true (2024 PHB: "you can
            // make one extra attack as a Bonus Action"), so the authored value
            // is the pass-through — the tail is dead on valid data. Absence is
            // reachable only by a row the books do not yet cover → the honest
            // envelope value is null (#972's F28 shape). Consumer census: ZERO
            // production readers of this info row's .attacks —
            // dualWielderAttackHandler hardcodes the single attack (reads only
            // the raw automation's gates/weapon rows); attackCalc2024.js:363
            // reads .type/.trigger from the collector row; no UI list renders
            // it.
            attacks: auto.attacks ?? auto.extraAttacks ?? null,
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
            // F28 (fixpass#972 — charter Class A): the `|| 2` tail FABRICATED a
            // strike count the books never authored for an absent row. 2024 PHB
            // fixes the count per row: Telekinetic Master (2024 classes.json,
            // Psi Warrior lv18) — "you can make one attack with a weapon as a
            // Bonus Action" → the disk row now authors attacks: 1 (F28 data
            // micro); Swift Quiver (2024 spells.json) — "two attacks with a
            // weapon that fires Arrows or Bolts" — already authors attacks: 2.
            // Both book producers author the count, so absence is reachable only
            // by a row the books do not yet cover, and the honest envelope value
            // for those is null (the #955 dieSize: null honest-absence shape,
            // mirroring the attack_type face below) — never a fabricated 2.
            // Consumer census: ZERO production readers of this field —
            // concentrationBonusAttackHandler hardcodes a single strike via
            // resolveMeleeWeapon and reads only the raw automation;
            // routeBonusByAction reads action/casting_time only; no UI list
            // renders it (CharBonusActions/CharSpecialActions never touch the
            // envelope's .attacks).
            attacks: auto.attacks ?? null,
            weaponRequirement: auto.weaponRequirement || null,
            // F2 (fixpass#970 — charter Class A): the `|| 'ranged'` tail fabricated
            // a rules fact on valid production data and is DEAD. Producer census:
            // Swift Quiver (2024 spells.json) authors 'ranged' (book: "two attacks
            // with a weapon that fires Arrows or Bolts"); Telekinetic Master (2024
            // classes.json, Psi Warrior lv18) omits the field FAITHFULLY — the book
            // says only "you can make one attack with a weapon as a Bonus Action,"
            // fixing no shape. ABSENCE IS BOOK-LEGAL HERE → the honest envelope
            // value is null (the #955 dieSize: null honest-absence shape), and there
            // is deliberately NO loud console.error: the #955 loud face is
            // conditional on absence being a data defect, and the verbatim book
            // text proves this absence is not one — a defect claim on book-faithful
            // data would itself misstate it. Consumer sweep: ZERO production readers
            // (the runtime handler hardcodes resolveMeleeWeapon() and never reads
            // this field; every automation.bonusActions reader filters by type).
            attack_type: auto.attack_type ?? null,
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
