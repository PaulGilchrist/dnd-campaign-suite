import { evaluateAutoExpression } from '../automationExpressions.js'

// ── Core / Basic Handlers ─────────────────────────────────────────────

export const coreHandlers = {
    'cantrip_spellcasting_ability': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'cantrip_spellcasting_ability',
            name: feature.name,
            cantripName: auto.cantripName || '',
            spellcastingAbility: auto.spellcastingAbility || '',
            hasAutomation: true
        }
    },

    'auto_effect': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'auto_effect',
            name: feature.name,
            trigger: auto.trigger || '',
            effect: auto.effect || '',
            value: auto.value || null,
            uses: auto.uses || null,
            recharge: auto.recharge || 'long_rest',
            duration: auto.duration || '',
            casting_time: auto.casting_time || '',
            hasAutomation: true
        }
    },

    'auto_reroll': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'auto_reroll',
            name: feature.name,
            description: feature.description || '',
            target: auto.target || 'd20',
            condition: auto.condition || '',
            effect: auto.effect || 'reroll',
            trigger: auto.trigger || '',
            bonus: auto.bonus ?? null,
            range: auto.range || '',
            resourceCost: auto.resourceCost || '',
            casting_time: auto.casting_time || '',
            bonusExpression: auto.bonusExpression || '',
            oncePerRage: !!auto.oncePerRage,
            oncePerTurn: !!auto.oncePerTurn,
            oncePer: auto.oncePer || '',
            hasAutomation: true
        }
    },

    'restore_balance': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'restore_balance',
            name: feature.name,
            target: auto.target || 'd20',
            range: auto.range || '60_ft',
            hasAutomation: true
        }
    },

    'countercharm': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'countercharm',
            name: feature.name,
            trigger: auto.trigger || '',
            range: auto.range || '',
            conditions: auto.conditions || [],
            effect: auto.effect || '',
            uses: auto.uses || 1,
            recharge: auto.recharge || 'long_rest',
            casting_time: auto.casting_time || '1 reaction',
            hasAutomation: true
        }
    },

    'misty_wanderer': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'misty_wanderer',
            name: feature.name,
            trigger: auto.trigger || '',
            range: auto.range || '5_ft',
            casting_time: auto.casting_time || 'passive',
            hasAutomation: true
        }
    },

    'misty_escape': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'misty_escape',
            name: feature.name,
            spell: auto.spell || 'Misty Step',
            // S282 face #1 — uses/recharge pass through VERBATIM (no fallback):
            // the 2014 disk row (classes.json Archfey Misty Escape) declares
            // uses:1 + recharge:'short_or_long_rest' (S265), and the production
            // reaction lane hands the HANDLER this info row (collector →
            // builder → CharReactions wraps it as the executable .automation) —
            // mistyEscapeHandler's S265 entry validation (resolveRowUses) reads
            // uses HERE. Pre-S282 the builder dropped the pair → every 2014
            // activation was refused in production. The handler's fail-closed
            // entry validation stays the defect gate (an absent/corrupt face on
            // a 2014 row is a true data defect); the 2024 row authors neither
            // (its economy is the Steps-of-the-Fey pool) and rides absent.
            uses: auto.uses,
            recharge: auto.recharge,
            // S282 face #2 — save faces pass through VERBATIM (honest absence):
            // the stripped 2014 row (S273 — no saveType/saveDc/saveAbility;
            // the 2014 book grants this feature NO save) legitimately authors
            // none, and the retired `|| 'WIS'` / `?? 'ability'` / `|| 'CHA'`
            // tails fabricated 2024 save faces onto the book-true 2014 row.
            // The 2024 row authors all three, so its lane is unchanged. A bare
            // pass-through also keeps the #495 idiom: an authored numeric
            // saveDc: 0 rides through the info row (CharReactions wraps it as
            // the executable .automation) to buildSaveDc as 0.
            saveType: auto.saveType,
            saveDc: auto.saveDc,
            saveAbility: auto.saveAbility,
            damageExpression: auto.damageExpression || '',
            damageType: auto.damageType || '',
            condition: auto.condition || 'invisible',
            casting_time: auto.casting_time || '1 reaction',
            hasAutomation: true
        }
    },

    'steps_of_the_fey': (feature, playerStats) => {
        const auto = feature.automation
        let usesMax = auto.uses || 1;
        if (auto.uses_expression) {
            usesMax = evaluateAutoExpression(auto.uses_expression, playerStats) || 1;
        }
        return {
            type: 'steps_of_the_fey',
            name: feature.name,
            spell: auto.spell || 'Misty Step',
            uses: auto.uses || 1,
            uses_expression: auto.uses_expression || '',
            usesMax,
            recharge: auto.recharge || 'long_rest',
            casting_time: auto.casting_time || '1 bonus action',
            saveAbility: auto.saveAbility || 'CHA',
            // ?? not ||: an authored numeric saveDc: 0 must ride through the
            // info row to the save-DC lane as 0 (buildSaveDc contract — #495 idiom).
            saveDc: auto.saveDc ?? 'ability',
            hasAutomation: true
        }
    },

    // S275 — the 2014 Archfey Fey Presence / Dark Delirium builder faces.
    // S282 lesson applied across the board: EVERY face passes through
    // VERBATIM (no `||`/`??` fallback) — the 2014 disk rows author
    // uses:1 + recharge:'short_or_long_rest' + the save/condition/range/
    // duration faces, and a fallback here would fabricate a face the row never
    // authored (charter Class A). The handler's fail-closed entry validation
    // (validateRowFaces) stays the defect gate: an absent/corrupt face on
    // either row refuses loudly rather than riding a laundered default.
    'fey_presence': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'fey_presence',
            name: feature.name,
            uses: auto.uses,
            recharge: auto.recharge,
            saveType: auto.saveType,
            saveDc: auto.saveDc,
            saveAbility: auto.saveAbility,
            condition: auto.condition,
            range: auto.range,
            duration: auto.duration,
            casting_time: auto.casting_time,
            hasAutomation: true
        }
    },

    'dark_delirium': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'dark_delirium',
            name: feature.name,
            uses: auto.uses,
            recharge: auto.recharge,
            saveType: auto.saveType,
            saveDc: auto.saveDc,
            saveAbility: auto.saveAbility,
            condition: auto.condition,
            range: auto.range,
            duration: auto.duration,
            casting_time: auto.casting_time,
            hasAutomation: true
        }
    },

    'moonlight_step_rider': (feature, _playerStats) => {
        return {
            type: 'moonlight_step_rider',
            name: feature.name,
            hasAutomation: true
        }
    },

    'post_cast_rider': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'post_cast_rider',
            name: feature.name,
            saveType: auto.saveType || 'WIS',
            // ?? not ||: an authored numeric saveDc: 0 must ride through the
            // info row — postCastRiderService copies it into the rebuilt
            // action.automation for postCastRiderHandler's buildSaveDc
            // (savePrompt.js contract — #495 idiom).
            saveDc: auto.saveDc ?? 'ability',
            saveAbility: auto.saveAbility || 'CHA',
            condition: auto.condition || '',
            duration: auto.duration || '1_minute',
            range: auto.range || '60 ft',
            spellSchools: auto.spellSchools || [],
            recharge: auto.recharge || 'long_rest',
            hasAutomation: true
        }
    },

    'post_cast_smite_cover': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'post_cast_smite_cover',
            name: feature.name,
            casting_time: auto.casting_time || 'passive',
            hasAutomation: true
        }
    },

    'post_cast_inspiring_smite': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'post_cast_inspiring_smite',
            name: feature.name,
            range: auto.range || '30 ft',
            casting_time: auto.casting_time || 'passive',
            hasAutomation: true
        }
    },

    'resistance': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'resistance',
            name: feature.name,
            damageTypes: auto.damageTypes || [],
            hasAutomation: true
        }
    },

    'land_resistance': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'land_resistance',
            name: feature.name,
            conditionImmunity: auto.conditionImmunity || '',
            landMappings: auto.landMappings || {},
            hasAutomation: true
        }
    },

    'set_condition': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'set_condition',
            name: feature.name,
            target: auto.target,
            condition: auto.condition,
            additionalCondition: auto.additionalCondition || null,
            cost: auto.cost || '',
            range: auto.range || '60 ft',
            saveType: auto.saveType || 'STR',
            effect: auto.effect || '',
            hasAutomation: true
        }
    },

    'shadow_step_rider': (feature, _playerStats) => {
        return {
            type: 'shadow_step_rider',
            name: feature.name,
            hasAutomation: true
        }
    },

    'relentless_avenger': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'relentless_avenger',
            name: feature.name,
            trigger: auto.trigger || 'after_opportunity_attack_hit',
            duration: auto.duration || 'until_end_of_current_turn',
            hasAutomation: true
        }
    },

    'soul_of_vengeance': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'soul_of_vengeance',
            name: feature.name,
            trigger: auto.trigger || 'after_vow_of_enmity_target_attacks',
            hasAutomation: true
        }
    },

    'hunter_prey': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'hunter_prey',
            name: feature.name,
            casting_time: auto.casting_time || 'passive',
            hasAutomation: true
        }
    },

    'defensive_tactics': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'defensive_tactics',
            name: feature.name,
            casting_time: auto.casting_time || 'passive',
            hasAutomation: true
        }
    },

    'superior_hunter_prey': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'superior_hunter_prey',
            name: feature.name,
            casting_time: auto.casting_time || 'passive',
            hasAutomation: true
        }
    },

    'superior_hunter_defense': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'superior_hunter_defense',
            name: feature.name,
            casting_time: auto.casting_time || '1 reaction',
            hasAutomation: true
        }
    },

    'bonus_action_choice': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'bonus_action_choice',
            name: feature.name,
            options: auto.options || [],
            action: auto.action || 'bonus_action',
            casting_time: auto.casting_time || '1 bonus action',
            hasAutomation: true
        }
    },

    'steady_aim': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'steady_aim',
            name: feature.name,
            duration: auto.duration || 'until_end_of_turn',
            casting_time: auto.casting_time || '1 bonus action',
            hasAutomation: true
        }
    },

    'mage_hand_control': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'mage_hand_control',
            name: feature.name,
            range: auto.range || '30_ft',
            action: auto.action || 'bonus_action',
            casting_time: auto.casting_time || '1 bonus action',
            hasAutomation: true
        }
    },

    'stroke_of_luck': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'stroke_of_luck',
            name: feature.name,
            target: auto.target || 'd20',
            recharge: auto.recharge || 'short_or_long_rest',
            hasAutomation: true
        }
    },

    'modify_d20_roll': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'modify_d20_roll',
            name: feature.name,
            modifier: auto.modifier || '2d4',
            range: auto.range || '60 ft',
            canBeBonusOrPenalty: !!auto.canBeBonusOrPenalty,
            recharge: auto.recharge || 'initiative_or_short_or_long_rest',
            casting_time: auto.casting_time || '1 reaction',
            hasAutomation: true
        }
    },

    'fast_hands': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'fast_hands',
            name: feature.name,
            options: auto.options || [],
            casting_time: auto.casting_time || '1 bonus action',
            hasAutomation: true
        }
    },

    'use_magic_device': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'use_magic_device',
            name: feature.name,
            attunementLimit: auto.attunementLimit || 4,
            chargeReroll: auto.chargeReroll || '1d6',
            chargeRerollSuccess: auto.chargeRerollSuccess || 6,
            scrollAbility: auto.scrollAbility || 'INT',
            scrollCheckDC: auto.scrollCheckDC || '10 + spell_level',
            scrollDisintegratesOnFail: !!auto.scrollDisintegratesOnFail,
            casting_time: auto.casting_time || 'passive',
            hasAutomation: true
        }
    },

    'wild_magic_surge': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'wild_magic_surge',
            name: feature.name,
            trigger: auto.trigger || '',
            oncePerTurn: auto.oncePerTurn || false,
            hasAutomation: true
        }
    },

    'wild_magic_tamed': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'wild_magic_tamed',
            name: feature.name,
            trigger: auto.trigger || '',
            recharge: auto.recharge || 'long_rest',
            uses: auto.uses || 1,
            hasAutomation: true
        }
    },

    'feats_of_chaos': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'feats_of_chaos',
            name: feature.name,
            target: auto.target || 'd20',
            condition: auto.condition || 'feats_of_chaos_active',
            effect: 'advantage',
            abilities: auto.abilities || [],
            hasAutomation: true
        }
    },

    'bewitching_magic': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'bewitching_magic',
            name: feature.name,
            casting_time: auto.casting_time || 'passive',
            hasAutomation: true
        }
    },

    'radiant_soul': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'radiant_soul',
            name: feature.name,
            damageTypes: auto.damageTypes || [],
            damageExpression: auto.damageExpression || '',
            oncePerTurn: !!auto.oncePerTurn,
            hasAutomation: true
        }
    },

    'celestial_resilience': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'celestial_resilience',
            name: feature.name,
            tempHpExpression: auto.tempHpExpression || '',
            allyTempHpExpression: auto.allyTempHpExpression || '',
            maxAllies: auto.maxAllies || 5,
            range: auto.range || '60_ft',
            casting_time: auto.casting_time || 'passive',
            hasAutomation: true
        }
    },

    'dark_ones_luck': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'dark_ones_luck',
            name: feature.name,
            diceExpression: auto.diceExpression || '1d10',
            hasAutomation: true
        }
    },

    'hurl_through_hell': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'hurl_through_hell',
            name: feature.name,
            damageExpression: auto.damageExpression || '',
            damageType: auto.damageType || '',
            saveType: auto.saveType || 'CHA',
            // ?? not ||: an authored numeric saveDc: 0 must ride through the
            // info row to the save-DC lane as 0 (buildSaveDc contract — #495 idiom).
            saveDc: auto.saveDc ?? 'ability',
            saveAbility: auto.saveAbility || 'CHA',
            oncePerTurn: !!auto.oncePerTurn,
            uses: auto.uses || 1,
            pactMagicRecharge: !!auto.pactMagicRecharge,
            casting_time: auto.casting_time || 'passive',
            hasAutomation: true
        }
    },

    'clairvoyant_combatant': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'clairvoyant_combatant',
            name: feature.name,
            saveType: auto.saveType || 'WIS',
            // ?? not ||: an authored numeric saveDc: 0 must ride through the
            // info row to the save-DC lane as 0 (buildSaveDc contract — #495 idiom).
            saveDc: auto.saveDc ?? 'ability',
            saveAbility: auto.saveAbility || 'CHA',
            duration: auto.duration || '1_minute',
            uses: auto.uses || 1,
            pactMagicRecharge: !!auto.pactMagicRecharge,
            casting_time: auto.casting_time || '1 bonus action',
            hasAutomation: true
        }
    },

    'memorize_spell': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'memorize_spell',
            name: feature.name,
            casting_time: auto.casting_time || 'passive',
            hasAutomation: true
        }
    },

    'create_thrall': (feature, playerStats) => {
        const auto = feature.automation
        let usesMax = auto.uses || 1;
        if (auto.uses_expression) {
            usesMax = evaluateAutoExpression(auto.uses_expression, playerStats) || 1;
        }
        return {
            type: 'create_thrall',
            name: feature.name,
            spell: auto.spell || '',
            uses: auto.uses || 1,
            uses_expression: auto.uses_expression || '',
            usesMax,
            recharge: auto.recharge || 'long_rest',
            action: auto.action || 'action',
            casting_time: auto.casting_time || '1 action',
            hasAutomation: true
        }
    },

    'portent': (feature, playerStats) => {
        const auto = feature.automation
        const maxDice = (playerStats.level >= 14) ? 3 : 2;
        return {
            type: 'portent',
            name: feature.name,
            effect: auto.effect || '',
            maxDice,
            hasAutomation: true
        }
    },

    'expert_divination': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'expert_divination',
            name: feature.name,
            effect: 'expert_divination',
            casting_time: auto.casting_time || 'passive',
            hasAutomation: true
        }
    },

    'third_eye': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'bonus_action_choice',
            name: feature.name,
            options: [
                { name: 'Darkvision (120 feet)', description: 'You gain Darkvision out to a range of 120 feet.' },
                { name: 'Greater Comprehension', description: 'You can read any language.' },
                { name: 'See Invisibility', description: 'You can see invisible creatures and objects within 10 feet of you that are within line of sight.' },
            ],
            action: 'bonus_action',
            casting_time: '1 bonus action',
            duration: auto.duration || 'short_or_long_rest',
            hasAutomation: true
        }
    },

    'improved_illusions': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'improved_illusions',
            name: feature.name,
            effect: 'improved_illusions',
            casting_time: auto.casting_time || 'passive',
            hasAutomation: true
        }
    },

    'phantasmal_creatures': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'phantasmal_creatures',
            name: feature.name,
            effect: 'phantasmal_creatures',
            casting_time: auto.casting_time || 'passive',
            hasAutomation: true,
            alwaysPreparedSpells: auto.alwaysPreparedSpells || [],
            freeCastSpells: auto.freeCastSpells || [],
            usesMax: auto.usesMax || 1,
            recharge: auto.recharge || 'long_rest',
            halvesHp: auto.halvesHp || false,
        }
    },

    // CLA-308: Shadow Arts (2024 Warrior of Shadow lv3) — per-spell slotless free
    // casts, once per Long Rest each. Passive marker mirrors phantasmal_creatures
    // (CLA-252): spellCalc2024 stamps the grants, spellPreparationService gates and
    // consumes the per-spell counters, restRules-longRest re-arms them.
    'shadow_arts': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'shadow_arts',
            name: feature.name,
            effect: 'shadow_arts',
            casting_time: auto.casting_time || 'passive',
            hasAutomation: true,
            freeCastSpells: auto.freeCastSpells || [],
            usesMax: auto.usesMax || 1,
            recharge: auto.recharge || 'long_rest',
            saveAbility: auto.saveAbility || 'WIS',
        }
    },

    'illusory_reality': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'illusory_reality',
            name: feature.name,
            effect: 'illusory_reality',
            casting_time: auto.casting_time || '1 bonus action',
            objectDuration: auto.objectDuration || '1 minute',
            hasAutomation: true,
        }
    },

    'celestial_revelation': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'celestial_revelation',
            name: feature.name,
            options: auto.options || [],
            chooseOne: !!auto.chooseOne,
            // LANE WW2 PRE-ITEM P2 (G12d ITEM-2 sibling policy, owner 2026-11-30):
            // the disk row (public/data/2024/races.json Celestial Revelation) authors
            // NO duration byte on its automation block — only its child option rows
            // (Heavenly Wings/Inner Radiance/Necrotic Shroud) author '1_minute' on
            // their own temp_buff/damage_aura rows. The old '1_minute' default here
            // fabricated a byte the parent row never authored (MA-1215); absent now
            // renders nothing (G12c-2=A conversion, save.js/healing.js `|| ''`).
            duration: auto.duration || '',
            action: auto.action || 'bonus_action',
            casting_time: auto.casting_time || '1 bonus action',
            recharge: auto.recharge || 'long_rest',
            minLevel: auto.minLevel || 3,
            hasAutomation: true
        }
    },

    'elfish_lineage': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'elfish_lineage',
            name: feature.name,
            options: auto.options || [],
            chooseOne: !!auto.chooseOne,
            hasAutomation: true
        }
    },

    'gnomish_lineage': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'gnomish_lineage',
            name: feature.name,
            options: auto.options || [],
            chooseOne: !!auto.chooseOne,
            hasAutomation: true
        }
    },

    'fiendish_legacy': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'fiendish_legacy',
            name: feature.name,
            options: auto.options || [],
            chooseOne: !!auto.chooseOne,
            hasAutomation: true
        }
    },

    'lesser_restoration': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'lesser_restoration',
            name: feature.name,
            range: auto.range || 'Touch',
            conditions: auto.conditions || ['blinded', 'deafened', 'paralyzed', 'poisoned'],
            casting_time: auto.casting_time || '1 bonus action',
            hasAutomation: true
        }
    },

    'remove_curse': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'remove_curse',
            name: feature.name,
            range: auto.range || 'Touch',
            casting_time: auto.casting_time || '1 action',
            hasAutomation: true
        }
    },

    'spare_the_dying': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'spare_the_dying',
            name: feature.name,
            range: auto.range || '15 feet',
            casting_time: auto.casting_time || 'action',
            hasAutomation: true
        }
    },

    'protection_from_poison': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'protection_from_poison',
            name: feature.name,
            range: auto.range || 'Touch',
            duration: auto.duration || '1 hour',
            casting_time: auto.casting_time || '1 action',
            hasAutomation: true
        }
    },
}
