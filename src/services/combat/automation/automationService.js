export { buildAttackInfo } from './automationInfoBuilder.js'
export { evaluateAutoExpression, resolveNumericExpression, resolveDiceExpression } from './automationExpressions.js'
export { collectAutomationFromFeatures, processFeatureAutomation, collectTurnStartEffects } from './automationCollector.js'
export { collectSaveModifiers } from './automationModifiers.js'
export { getConditionImmunities, getConditionalImmunities, playerIsImmuneToCondition, hasSelfRestoration } from './automationImmunities.js'
// S65[c] (fixpass#1181): 'getPassiveBuffs' retired from this facade — zero
// production callers repo-wide + EMPTY production git history (deletion record:
// automationPassives.js at the old definition site); the EXPECTED_SURFACE
// existence pin in automationService.core.test.js migrated WITH an evidence
// record (not blessed, not silently dropped).
export { collectWeaponMastery, resolveHealingBonuses, resolveHealingBonusesWithDetails, markFortifiedHealthUsed, markFortifiedHealthUsedIfGranted, hasHealingMaximization, hasHealingMaximizationForTarget, hasRerollHealingOnes, hasTacticalShift, hasSpeedyOpportunityDisadvantage, hasSpeedyDifficultTerrainIgnore, hasIgnoreResistance, hasMinDamage, hasTruesight, hasFastWrestler, hasGreatWeaponFighting, hasTwoWeaponFighting, hasSomaticComponentWaiver, hasNaturallyStealthy, hasInterception, hasProtection, hasThrownWeaponFighting, hasBlessedWarrior, applyGreatWeaponFightingToDamage } from './automationPassives.js'

export function hasAutomation(feature) {
    return !!(feature?.automation)
}

const INTERACTIVE_HANDLER_TYPES = new Set([
    'teleport',
    'signature_spells',
    'spell_mastery',
    'combat_superiority',
    'weapon_kind_mastery',
    'weapon_mastery_choice',
    'tactical_mind',
    'concentration_bonus_attack',
    'font_of_inspiration',
    'defensive_tactics',
    'hunter_prey',
    'resource_pool',
    'natural_recovery',
    'circle_of_the_land_spells',
    'animal_aspect',
    // S77 (fixpass#1144 — WOtE lineage book-honest pass): the fabricated lv6
    // 'Stride of the Elements' row (stride_of_the_elements) and the standalone
    // lv17 'Destructive Stride' row (destructive_stride) were DELETED — the
    // book grants lv6 = Elemental Burst (its own row + lane) and Destructive
    // Stride only INSIDE Elemental Epitome (the mechanic re-homed onto the
    // Epitome row via stepOfTheWindHandler's Step-of-the-Wind integration).
    // No disk row carries either type anymore; the entries are dead (Class E).
    'elemental_epitome',
    // B2 (fixpass#1133 — EA fu1 row-economy re-route): the Special Actions
    // "Elemental Attunement:" row dispatches elementalAttunementHandler,
    // which opens the book-true self-imbue modal (1 FP spend + attunement
    // flag + the 10-minute clock). The row is a START-OF-YOUR-TURN activation
    // (PHB 2024 pp.106-107), NOT a bonus action — its hosting left the
    // bonus-action economy with this re-route (the Superior Defense
    // precedent; the modal host is pinned by
    // CharSpecialActions.elementalAttunement.test.jsx).
    'elemental_attunement',
    'combat_stance',
    'damage_type_choice',
    'wild_magic_surge',
    'wild_magic_tamed',
    'feats_of_chaos',
    'initiative_action',
    'quivering_palm',
    'magical_cunning',
    'bewitching_magic',
    'hurl_through_hell',
    'clairvoyant_combatant',
    'boon_of_energy_resistance',
    'portent',
    'temp_hp_buff',
    'lucky_point',
    'heroic_inspiration_buff',
    'brew_poison',
    'telekinetic_shove',
    'elfish_lineage',
    'gnomish_lineage',
    'fiendish_legacy',
    'fey_reinforcements',
    // CLA-200: the row dispatches inspiringSmiteHandler, which gates on
    // lastAttack=Divine Smite and opens the temp-HP distributor modal (shows a
    // friendly popup when invoked without a qualifying cast).
    'post_cast_inspiring_smite',
    // CLA-218: Mage Hand Legerdemain's actionable half (automation[2]) —
    // dispatched by executeHandler's multi-entry scan to handleMageHandControl
    // (spectral-hand control popup + ability_use log).
    'mage_hand_control',
    // CLA-226: row click dispatches CharSpecialActions' open-short-rest branch,
    // which opens the Short Rest modal hosting the prepared-spell swap UI.
    'memorize_spell',
    // CLA-229: the Special Actions "Misty Wanderer:" row dispatches
    // mistyWandererHandler, which opens MistyWandererModal (free Misty Step +
    // willing-companion carry). NOTE: 'free_spell' is deliberately NOT added —
    // free_spell entries consume their pool via the spell row
    // (spellPreparationService); making those rows clickable would dispatch
    // handleSpellCast on unrelated free-cast features.
    'misty_wanderer',
    // CLA-368: the Special Actions "Twinkling Constellations:" row dispatches
    // twinklingConstellationHandler (lv<10 info-popup gate + constellation
    // chooser modal → applyConstellationOption re-stamps the Starry Form buff).
    'twinkling_constellations',
    // CLA-374: the Special Actions "Use Magic Device:" row dispatches
    // handleUseMagicDevice (GM-adjudicated activation toggle: activeBuffs
    // entry + ability_use log + clause summary popup).
    'use_magic_device',
    // MN-002: the Special Actions movement/skill-check maneuver rows
    // (Bait and Switch, Ambush, Tactical Assessment) dispatch
    // handleCombatSuperiorityMovement / handleCombatSuperioritySkillCheck →
    // executeMovementManeuver / executeSkillCheckManeuver (die roll + spend +
    // baitAndSwitchChoice chooser / pendingSkillCheckBonus fold).
    'combat_superiority_movement',
    'combat_superiority_skill_check',
    // MN-003: the Special Actions "Commander's Strike:" row dispatches
    // handleCombatSuperiorityGrantAttack → executeGrantAttackManeuver (once-per-
    // turn latch + 30-ft gate + die roll/spend + commanderStrikeChoice chooser →
    // executeCommanderStrikeChoice arms commanderStrikeBonus on the ally).
    'combat_superiority_grant_attack',
    // S252 F1: the Special Actions "Lunging Attack:" declaration row (2014)
    // dispatches handleCombatSuperiorityDeclaration → declareManeuverForAttack
    // (validate-first gates + die roll/spend + declaredManeuver stamp + log;
    // the reach extension is consumed by the next melee weapon attack's
    // context build — maneuverDeclaration.js).
    'combat_superiority_declaration',
    // SP-103: the runtime-derived "Shape-Shift:" row (visible while a shapechange
    // targetEffect is active) dispatches shapechangeHandler UNPAID (formChange:true)
    // → chooser reopens and confirmShapechangeTransform swaps forms free (RAW:
    // "an action to shape-shift into a different eligible form").
    'shapechange_form_change',
    // PP133 R1 (item-7 F2): the Special Actions "Healer's Kit Stabilize:" row
    // (5e Healer feat's kit_stabilize disk row — PP67 surface wiring) dispatches
    // handleKitStabilize (HANDLER_MAP 'kit_stabilize'): kit gate + dying-target
    // validation → Stable stamp + 1 HP rider + ability_use log + popup.
    'kit_stabilize',
]);

const INTERACTIVE_PASSIVE_EFFECTS = new Set([
    'abjuration_savant',
    'divination_savant',
    'evocation_savant',
    'illusion_savant',
    'persistent_rage',
    'superior_defense',
    'bonus_healing',
]);

export function isInteractiveAutomation(feature) {
    if (!feature?.automation) return false;
    const automations = Array.isArray(feature.automation) ? feature.automation : [feature.automation];
    // A feature may declare multiple automation halves (e.g. Improved War
    // Magic's [cantrip, spell] array). The row is interactive if ANY
    // declared half has an interactive handler — this mirrors executeHandler,
    // which dispatches the `replacesWarMagic` half when present.
    return automations.some(auto => {
        if (!auto) return false;
        if (auto.type === 'passive_rule') {
            return auto.effect && INTERACTIVE_PASSIVE_EFFECTS.has(auto.effect);
        }
        return INTERACTIVE_HANDLER_TYPES.has(auto.type);
    });
}

export function getEvasionEffects(features) {
    const effects = [];
    if (!features) return effects;
    features.forEach(feature => {
        if (!feature?.automation) return;
        const automations = Array.isArray(feature.automation) ? feature.automation : [feature.automation];
        for (const auto of automations) {
            if (!auto) continue;
            if (auto.type === 'evasion') {
                effects.push({
                    source: feature.name,
                    saveType: (auto.saveType || 'DEX').toUpperCase(),
                    shareable: !!auto.shareable,
                    shareRange: auto.shareRange || 0,
                });
            }
        }
    });
    return effects;
}

// S137 (fixpass#1204, Class E — 2026-12-23): 'getAutomationInfo' was DELETED
// from this facade — ZERO production callers repo-wide (#1181's face-[d] trace,
// re-verified at current bytes: the ONLY references were this definition, the
// facade-test lane, and the EXPECTED_SURFACE pin; deletion records at
// automationService.buildAttackInfo.test.js + automationService.core.test.js).
// Its orphaned `buildAttackInfo` import died WITH it (sole consumer was this
// function; the re-export above is a standalone `export ... from` and stays —
// it is LIVE: rules-fightingStyles.js:4 → :258/:289 ← rules.js:507/:510, the
// getPlayerStats 2024 lane).

function normalizeSaveName(name) {
    return name.charAt(0).toUpperCase() + name.slice(1).toLowerCase()
}

function hasSaveProficiency(saveName, result, classSaves) {
    return result.has(saveName) || classSaves.includes(saveName)
}

function addSaveProficiencyAuto(auto, result, playerStats) {
    const saveName = auto.saveType || ''
    if (!saveName) return
    const normalizedSave = normalizeSaveName(saveName)
    const classSaves = playerStats?.class?.saving_throw_proficiencies || []
    if (!hasSaveProficiency(normalizedSave, result, classSaves)) {
        result.add(normalizedSave)
        return
    }
    // Already proficient — use fallback types in order
    for (const fallback of auto.fallbackTypes || []) {
        const normalizedFallback = normalizeSaveName(fallback)
        if (!hasSaveProficiency(normalizedFallback, result, classSaves)) {
            result.add(normalizedFallback)
            break
        }
    }
}

export function getAllSaveProficiencies(features, playerStats) {
    const allSaves = ['Strength', 'Dexterity', 'Constitution', 'Intelligence', 'Wisdom', 'Charisma']
    if (!features) return allSaves
    const result = new Set()
    features.forEach(feature => {
        if (!feature?.automation) return
        const automations = Array.isArray(feature.automation) ? feature.automation : [feature.automation]
        for (const auto of automations) {
            if (!auto) continue;
            if (auto.type === 'auto_reroll' && auto.target === 'saving_throw') {
                for (const save of allSaves) {
                    result.add(save)
                }
            }
            if (auto.type === 'save_proficiency') {
                addSaveProficiencyAuto(auto, result, playerStats)
            }
        }
    })
    return Array.from(result)
}
