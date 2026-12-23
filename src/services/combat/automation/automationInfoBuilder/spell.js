import { evaluateAutoExpression } from '../automationExpressions.js'

export const spellHandlers = {
    'free_spell': (feature, playerStats) => {
        const auto = feature.automation
        let usesMax = auto.uses || 1;
        if (auto.uses_expression) {
            usesMax = evaluateAutoExpression(auto.uses_expression, playerStats) || 1;
        }
        return {
            type: 'free_spell',
            name: feature.name,
            description: feature.description || '',
            spell: auto.spell || '',
            uses: usesMax,
            uses_expression: auto.uses_expression || '',
            usesMax,
            // No-fallback law (charter Class A — fixpass#1186 S115, the #1177
            // out-of-fence census's game-value face): the `|| 'long_rest'`
            // tail was corrupt-only at the family's ONE game-value seam —
            // spellPreparationService's entry.recharge gate (:103/:205/:711
            // truthiness reads of THIS collected row) turned every counter-less
            // disk row into a phantom free-cast pool. Census (2026-12-23): the
            // tail fires on 4 disk rows — REACHABLE + CORRUPT on 2 (Wild
            // Companion: the book pays a slot/Wild Shape use and the row's
            // counter-absence is drift-throw-pinned; Mantle of Majesty: the
            // book's free Command is activation + at-will-while-active,
            // `freeCasts: 'at_will_while_active'` — no pool) and gate-INERT on
            // 2 (Star Map — the uses_expression pooled branch; Telekinetic
            // Master — the CLA-356 stamp lane authorizes first). Every
            // pool-declaring row DECLARES recharge (13 disk rows + the rules.js
            // Magic Initiate/Fey Touched/Shadow Touched synths) — zero
            // production consumers of the fabricated value. Honest absence via
            // this builder's own `|| ''` idiom (damage.js:172 control, #1116
            // face [b]); declared values ride verbatim.
            recharge: auto.recharge || '',
            action: auto.action || 'action',
            duration: auto.duration || '',
            concentration: !!auto.concentration,
            noConcentration: !!auto.noConcentration,
            resourceCost: auto.resourceCost || '',
            freeCasts: auto.freeCasts || '',
            casting_time: auto.casting_time || '',
            perSpellTracking: !!auto.perSpellTracking,
            hasAutomation: true
        }
    },

    'fey_reinforcements': (feature, playerStats) => {
        const auto = feature.automation
        let usesMax = auto.uses || 1;
        if (auto.uses_expression) {
            usesMax = evaluateAutoExpression(auto.uses_expression, playerStats) || 1;
        }
        return {
            type: 'fey_reinforcements',
            name: feature.name,
            spell: auto.spell || '',
            uses: usesMax,
            uses_expression: auto.uses_expression || '',
            usesMax,
            // fixpass#1186 S115 census: KEEP-WITH-EVIDENCE (not guarded) — the
            // tail never fires on production data: the sole disk row (2024
            // Ranger Fey Reinforcements lv11) DECLARES recharge 'long_rest'
            // (the book's "regain on Long Rest"), and the row's
            // uses_expression sends the gate down the pooled branch (the
            // recharge channel stays dark regardless — spellPreparationService
            // :103 uses_expression disjunct). 'long_rest' is the rule-defined
            // value for this type — no reachable fabrication.
            recharge: auto.recharge || 'long_rest',
            action: auto.action || 'action',
            duration: auto.duration || '',
            casting_time: auto.casting_time || '',
            hasAutomation: true
        }
    },

    'contact_patron': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'contact_patron',
            name: feature.name,
            spell: auto.spell || '',
            uses: auto.uses || 1,
            uses_expression: auto.uses_expression || '',
            recharge: auto.recharge || 'long_rest',
            action: auto.action || 'action',
            casting_time: auto.casting_time || '',
            hasAutomation: true
        }
    },

    'dragon_companion': (feature, playerStats) => {
        const auto = feature.automation
        let usesMax = auto.uses || 1;
        if (auto.uses_expression) {
            usesMax = evaluateAutoExpression(auto.uses_expression, playerStats) || 1;
        }
        return {
            type: 'dragon_companion',
            name: feature.name,
            spell: auto.spell || '',
            uses: usesMax,
            uses_expression: auto.uses_expression || '',
            usesMax,
            // fixpass#1186 S115 census: KEEP-WITH-EVIDENCE (not guarded) — the
            // tail never fires on production data: the sole disk row (2024
            // Sorcerer Dragon Companion lv18) DECLARES recharge 'long_rest'
            // (the book's "regain on Long Rest"). 'long_rest' is the
            // rule-defined value for this type — no reachable fabrication.
            recharge: auto.recharge || 'long_rest',
            action: auto.action || 'action',
            noConcentration: false,
            hasAutomation: true
        }
    },

    'spell_modifier': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'spell_modifier',
            name: feature.name,
            options: auto.options || [],
            resource: auto.resource || 'sorcery_points',
            hasAutomation: true
        }
    },

    'spell_thief': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'spell_thief',
            name: feature.name,
            saveType: auto.saveType || 'INT',
            // ?? not ||: an authored numeric saveDc: 0 must ride through the
            // info row (CharReactions wraps it as the executable .automation)
            // to buildSaveDc as 0 (savePrompt.js contract — #495 idiom).
            saveDc: auto.saveDc ?? 'ability',
            saveAbility: auto.saveAbility || 'INT',
            trigger: auto.trigger || 'spell_cast',
            oncePerLongRest: !!auto.oncePerLongRest,
            casting_time: auto.casting_time || '1 reaction',
            hasAutomation: true
        }
    },

    'war_magic_cantrip': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'war_magic_cantrip',
            name: feature.name,
            spellList: auto.spellList || 'wizard_cantrips',
            action: auto.action || 'action',
            casting_time: auto.casting_time || '1 action',
            hasAutomation: true
        }
    },

    'war_magic_spell': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'war_magic_spell',
            name: feature.name,
            spellList: auto.spellList || 'wizard_spells',
            maxSpellLevel: auto.maxSpellLevel || 2,
            action: auto.action || 'action',
            casting_time: auto.casting_time || '1 action',
            replacesWarMagic: !!auto.replacesWarMagic,
            hasAutomation: true
        }
    },

    'arcane_charge': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'arcane_charge',
            name: feature.name,
            distance: auto.distance || '30 ft',
            casting_time: auto.casting_time || '1 action',
            hasAutomation: true
        }
    },

    'guarded_mind': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'guarded_mind',
            name: feature.name,
            resource: auto.resource || 'psionicEnergy',
            action: auto.action || 'action',
            casting_time: auto.casting_time || '1 action',
            hasAutomation: true
        }
    },

    'bulwark_of_force': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'bulwark_of_force',
            name: feature.name,
            range: auto.range || '30_ft',
            duration: auto.duration || '1_round',
            casting_time: auto.casting_time || '1 bonus action',
            hasAutomation: true
        }
    },

    'signature_spells': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'signature_spells',
            name: feature.name,
            action: auto.action || 'action',
            casting_time: auto.casting_time || 'passive',
            hasAutomation: true
        }
    },

    'spell_mastery': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'spell_mastery',
            name: feature.name,
            action: auto.action || 'action',
            casting_time: auto.casting_time || 'passive',
            hasAutomation: true
        }
    },

    'overchannel': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'overchannel',
            name: feature.name,
            effect: 'overchannel',
            casting_time: auto.casting_time || 'passive',
            hasAutomation: true
        }
    },

    'pass_without_trace': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'pass_without_trace',
            name: feature.name,
            duration: auto.duration || '1_hour',
            auraRange: auto.auraRange || 30,
            casting_time: auto.casting_time || '1 action',
            hasAutomation: true
        }
    },

    'warding_bond': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'warding_bond',
            name: feature.name,
            range: auto.range || 'touch',
            duration: auto.duration || '1 hour',
            casting_time: auto.casting_time || '1 action',
            hasAutomation: true
        }
    },

    'minor_telekinesis_spell': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'minor_telekinesis_spell',
            name: feature.name,
            spell: auto.spell || '',
            hasAutomation: true
        }
    },

    'sanctuary': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'sanctuary',
            name: feature.name,
            range: auto.range || '30 feet',
            duration: auto.duration || '1 minute',
            casting_time: auto.casting_time || '1 bonus action',
            hasAutomation: true
        }
    }
}
