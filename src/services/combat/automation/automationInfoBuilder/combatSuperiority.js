import { getAbilityModifier } from '../../../shared/abilityLookup.js'

function resolveSaveAbility(auto) {
    const raw = auto.saveAbility
    if (Array.isArray(raw)) return raw
    if (raw) return [raw]
    return ['STR']
}

function pickBestSaveAbility(abilities, saveAbilities) {
    let best = 'STR'
    let bestMod = -Infinity
    for (const ab of saveAbilities) {
        const mod = getAbilityModifier(abilities, ab)
        if (mod > bestMod) {
            bestMod = mod
            best = ab
        }
    }
    return best
}

function computeMaxOptions(playerStats, auto) {
    const base = auto.maxOptions || 3
    const scaling = auto.maxOptionsScaling || {}
    let total = base
    const level = playerStats.level || 0
    const sortedLevels = Object.keys(scaling)
        .map(Number)
        .filter(l => !isNaN(l))
        .sort((a, b) => a - b)
    for (const scaleLevel of sortedLevels) {
        if (level >= scaleLevel) {
            total += scaling[scaleLevel]
        }
    }
    return total
}

export const combatSuperiorityHandlers = {
    'combat_superiority': (feature, playerStats) => {
        const auto = feature.automation
        const saveAbilities = resolveSaveAbility(auto)
        const saveAbility = pickBestSaveAbility(playerStats.abilities, saveAbilities)
        // MN-020: never bake a numeric DC here — collectAutomationFromFeatures runs
        // BEFORE rules.getAbilities folds ability `.bonus` (CLA-229 fingerprint), so a
        // build-time 8 + mod + PB baked DC 14 for a STR +3 host. Pass the 'ability'
        // token through and let buildSaveDc resolve it against computed abilities at
        // prompt time (CLA-342 Stunning Strike data-fix precedent).
        // ?? not ||: an authored numeric saveDc: 0 must ride through the info row
        // (buildCombatSuperiorityAction reads it with ??) to buildSaveDc as 0
        // (savePrompt.js contract — #495 idiom).
        const saveDc = auto.saveDc ?? 'ability'
        const maxOptions = computeMaxOptions(playerStats, auto)
        return {
            type: 'combat_superiority',
            name: feature.name,
            saveType: auto.saveType || 'WIS',
            saveDc,
            saveAbility,
            saveAbilities,
            dieExpression: auto.dieExpression || 'superiority_die',
            usesMax: auto.uses_max || 4,
            usesRecharge: auto.recharge || 'short_rest',
            options: auto.options || [],
            maxOptions,
            oncePerTurn: !!auto.oncePerTurn,
            chooseOne: !!auto.chooseOne,
            hasAutomation: true
        }
    },

    'tactical_mind': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'tactical_mind',
            name: feature.name,
            bonusExpression: auto.bonusExpression || '',
            hasAutomation: true
        }
    },

    'know_enemy': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'know_enemy',
            name: feature.name,
            range: auto.range || '30_ft',
            usesMax: auto.uses_max || 4,
            hasAutomation: true
        }
    },

    // MN-002: movement maneuvers (Bait and Switch) — the collector dropped these
    // rows pre-render because DISPATCH had no entry and buildAttackInfo returned
    // null (psionic.js telekinetic_movement template). maneuverName must ride the
    // info: handleCombatSuperiorityMovement reads action.automation.maneuverName
    // and the merged special-action row carries the info as its .automation.
    'combat_superiority_movement': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'combat_superiority_movement',
            name: feature.name,
            description: feature.description || '',
            maneuverName: auto.maneuverName || feature.name,
            effect: auto.effect || 'ac_bonus_and_swap',
            range: auto.range || '5_ft',
            hasAutomation: true
        }
    },

    // MN-002 sibling: skill-check maneuvers (e.g. Evasive Footwork). Router
    // routes this type to specialActions and executeSkillCheckManeuver consumes
    // it (pendingSkillCheckBonus) — same builder gap closed.
    'combat_superiority_skill_check': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'combat_superiority_skill_check',
            name: feature.name,
            description: feature.description || '',
            maneuverName: auto.maneuverName || feature.name,
            skills: auto.skills || [],
            ability: auto.ability || null,
            initiativeBonus: !!auto.initiativeBonus,
            hasAutomation: true
        }
    },

    // MN-003: grant_attack maneuvers (Commander's Strike). Same builder gap as
    // MN-002 — without it the collector (`if (!info) continue`) dropped the row
    // before render, so the maneuver was never offered. maneuverName rides the
    // info: handleCombatSuperiorityGrantAttack reads action.automation.maneuverName
    // and executeGrantAttackManeuver consumes it (commanderStrikeChoice chooser).
    'combat_superiority_grant_attack': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'combat_superiority_grant_attack',
            name: feature.name,
            description: feature.description || '',
            maneuverName: auto.maneuverName || feature.name,
            effect: auto.effect || 'grant_attack_damage',
            range: auto.range || '30_ft',
            oncePerTurn: !!auto.oncePerTurn,
            hasAutomation: true
        }
    },

    // S252 F1: declaration maneuvers (2014 Lunging Attack) — same builder gap
    // as MN-002/003 (collector `if (!info) continue` dropped the row, so it
    // never rendered). maneuverName rides VERBATIM (BATCH 4 no-fallback
    // discipline — a missing name rides undefined and handleCombatSuperiority
    // Declaration refuses the row before any pay). declarationReachFeet rides
    // the info for display; the declaration lane reads the DISK row's figure
    // (the row is the contract — maneuverDeclaration.js validate-first).
    'combat_superiority_declaration': (feature, _playerStats) => {
        const auto = feature.automation
        return {
            type: 'combat_superiority_declaration',
            name: feature.name,
            description: feature.description || '',
            maneuverName: auto.maneuverName,
            trigger: auto.trigger,
            declarationReachFeet: auto.declarationReachFeet,
            hasAutomation: true
        }
    },

    // MN-004: Commanding Presence reaction row — same builder gap as MN-002/003
    // (collector `if (!info) continue` dropped the row, so it never rendered in
    // Reactions). maneuverName + reaction fields ride the info; executeCommandingPresenceReaction
    // consumes it. saveDc stays the 'ability' token (MN-020) — buildSaveDc resolves
    // 8 + STR/DEX + PB at prompt time, not at collect time. reactionEffect rides
    // VERBATIM (no-fallback law, Q14 2026-12-19): a missing token stays undefined so
    // executeActionManeuvers.js's W16(a) guard refuses the row loudly instead of the
    // builder silently defaulting it to 'disadvantage_next_attack'.
    // BATCH 4 (owner ruling 2026-12-19, per-field no-fallback analysis):
    // maneuverName now ALSO rides VERBATIM (the retired `|| feature.name` fallback
    // fabricated a non-row display name; the dispatcher refuses a missing name
    // before any pay). The sibling reaction fields keep their rules-defined
    // constants — the per-site comments below carry the verdicts.
    'combat_superiority_commanding_presence_reaction': (feature, playerStats) => {
        const auto = feature.automation
        // B2-7 CONVERT (owner ruling 2026-12-20): the maneuver save DC ability is
        // NOT a CHA lane constant — the 2024 class data (classes.json, Battle
        // Master → Combat Superiority) authors saveAbility ["STR", "DEX"]
        // ("Saving Throw DC = 8 + Strength/Dexterity modifier + Proficiency
        // Bonus"; the 2024 PHB agrees, "your choice"). Resolve the row's ability
        // set through the SAME canonical helpers the combat_superiority handler
        // above uses for the main maneuver DC — higher modifier wins. A row
        // without the field rides the existing resolveSaveAbility default (the
        // one canonical shape); the numeric DC still folds at prompt time via
        // buildSaveDc (MN-020).
        const saveAbilities = resolveSaveAbility(auto)
        const saveAbility = pickBestSaveAbility(playerStats.abilities, saveAbilities)
        return {
            type: 'combat_superiority_commanding_presence_reaction',
            name: feature.name,
            description: feature.description || '',
            // BATCH 4 CONVERT (owner ruling 2026-12-19, #802 shape): VERBATIM — the
            // retired `|| feature.name` fallback fabricated the display name
            // "… (Reaction)", which is NOT a maneuvers.json row name (findManeuver
            // would miss it). A missing maneuverName rides through undefined and the
            // dispatcher (handleCombatSuperiorityCommandingPresenceReaction) refuses
            // the row before any pay — zero writes.
            maneuverName: auto.maneuverName,
            // BATCH 4 STAY (owner ruling 2026-12-19): rules-defined constants — 2024
            // PHB Commanding Presence: a Wisdom save, "within 30 feet", "before the
            // end of your next turn"; the disk row authors all three fields.
            reactionSaveType: auto.reactionSaveType || 'WIS',
            reactionEffect: auto.reactionEffect,
            reactionDuration: auto.reactionDuration || 'until_end_of_next_turn',
            reactionRange: auto.reactionRange || '30_ft',
            saveDc: 'ability',
            // B2-7 CONVERT (owner ruling 2026-12-20): mirrors the maneuvers.js
            // data shape — the builder resolves the row's ["STR", "DEX"] ability
            // set to the higher modifier (canonical combat_superiority path);
            // the retired 'CHA' lane constant contradicted the 2024 class data.
            saveAbility,
            hasAutomation: true
        }
    }
}
