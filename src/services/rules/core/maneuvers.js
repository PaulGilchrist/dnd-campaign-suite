import { getRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { loadManeuvers } from '../../ui/dataLoader.js';
import { renameMagicInitiateFeatures } from './magicSpells.js';
import { MANEUVER_DECLARATION_TRIGGER } from '../../automation/handlers/class-fighter-rogue/maneuverDeclarationStore.js';

/**
 * Process Battle Master maneuvers for a player character.
 * Adds bonus action, reaction, grant attack, movement, and skill check maneuvers.
 * Re-processes automation after each maneuver type to keep state consistent.
 */
export async function processManeuvers(playerStats, playerSummary, allFeatures, collectAutomationFromFeatures, mergeAutomationSpecialActions) {
    try {
        const maneuverSelection = getRuntimeValue(playerStats.name, 'BattleMasterManeuvers_selection', playerSummary.campaignName);
        const knownNames = Array.isArray(maneuverSelection) ? maneuverSelection : [];
        if (knownNames.length === 0) return;

        const maneuvers = await loadManeuvers(playerStats.rules || '2024');

        // Bonus action maneuvers
        const bonusActionManeuvers = maneuvers.filter(m => knownNames.includes(m.name) && m.actionType === 'bonus_action');
        if (bonusActionManeuvers.length > 0) {
            bonusActionManeuvers.forEach(m => {
                const feature = {
                    name: m.name,
                    description: m.description || '',
                    automation: {
                        type: 'combat_superiority_bonus_action',
                        maneuverName: m.name,
                        actionType: 'bonus_action',
                        effect: m.effect,
                        saveType: m.saveType || null,
                        saveAbility: m.saveAbility || null,
                        conditionInflicted: m.conditionInflicted || null,
                        value: m.value || null,
                        range: m.range || null,
                        damageBonus: m.damageBonus || false,
                        dieExpression: m.dieExpression || 'superiority_die',
                        hasAutomation: true,
                    },
                    hasAutomation: true,
                };
                allFeatures.push(feature);
                playerStats.bonusActions.push(feature);
            });
            playerStats.automation = collectAutomationFromFeatures(allFeatures, playerStats);
            mergeAutomationSpecialActions(playerStats);
        }

        // Reaction maneuvers
        const reactionManeuvers = maneuvers.filter(m => knownNames.includes(m.name) && m.actionType === 'reaction');
        if (reactionManeuvers.length > 0) {
            reactionManeuvers.forEach(m => {
                const feature = {
                    name: m.name,
                    description: m.description || '',
                    automation: {
                        type: 'combat_superiority_reaction',
                        maneuverName: m.name,
                        actionType: 'reaction',
                        // BATCH 4 (owner ruling 2026-12-19): absence-normalization,
                        // not a fabricated fallback — a row without a trigger stays
                        // honestly trigger-less (null). Parry/Riposte author their
                        // trigger tokens on the disk row.
                        trigger: m.trigger || null,
                        effect: m.effect,
                        modifierAbility: m.modifierAbility || null,
                        damageBonus: m.damageBonus || false,
                        dieExpression: m.dieExpression || 'superiority_die',
                        hasAutomation: true,
                    },
                    hasAutomation: true,
                };
                allFeatures.push(feature);
                playerStats.reactions.push(feature);
            });
            playerStats.automation = collectAutomationFromFeatures(allFeatures, playerStats);
            renameMagicInitiateFeatures(playerStats, playerSummary);
            mergeAutomationSpecialActions(playerStats);
        }

        // Grant attack maneuvers
        const grantAttackManeuvers = maneuvers.filter(m => knownNames.includes(m.name) && m.actionType === 'grant_attack');
        if (grantAttackManeuvers.length > 0) {
            grantAttackManeuvers.forEach(m => {
                allFeatures.push({
                    name: m.name,
                    description: m.description || '',
                    automation: {
                        type: 'combat_superiority_grant_attack',
                        maneuverName: m.name,
                        actionType: 'grant_attack',
                        trigger: m.trigger || null,
                        effect: m.effect,
                        damageBonus: m.damageBonus || false,
                        dieExpression: m.dieExpression || 'superiority_die',
                        range: m.range || '30_ft',
                        oncePerTurn: true,
                        hasAutomation: true,
                    },
                    hasAutomation: true,
                });
            });
            playerStats.automation = collectAutomationFromFeatures(allFeatures, playerStats);
            renameMagicInitiateFeatures(playerStats, playerSummary);
            mergeAutomationSpecialActions(playerStats);
        }

        // Movement maneuvers
        const movementManeuvers = maneuvers.filter(m => knownNames.includes(m.name) && m.actionType === 'movement');
        if (movementManeuvers.length > 0) {
            movementManeuvers.forEach(m => {
                allFeatures.push({
                    name: m.name,
                    description: m.description || '',
                    automation: {
                        type: 'combat_superiority_movement',
                        maneuverName: m.name,
                        actionType: 'movement',
                        trigger: m.trigger || null,
                        effect: m.effect,
                        damageBonus: m.damageBonus || false,
                        dieExpression: m.dieExpression || 'superiority_die',
                        // BATCH 4 STAY (owner ruling 2026-12-19): rules-defined
                        // constant — 2024 PHB Bait and Switch: "When you're within
                        // 5 feet of a creature"; the disk row authors range:'5_ft'.
                        range: m.range || '5_ft',
                        hasAutomation: true,
                    },
                    hasAutomation: true,
                });
            });
            playerStats.automation = collectAutomationFromFeatures(allFeatures, playerStats);
            renameMagicInitiateFeatures(playerStats, playerSummary);
            mergeAutomationSpecialActions(playerStats);
        }

        // S252 F1 — pre-roll declaration maneuvers (2014 Lunging Attack):
        // rows whose trigger is the declaration token get a clickable Special
        // Actions row (the MN-002/003 pattern — synthesis + builder + router
        // + interactive gate). The declaration act (roll + expend + stamp +
        // log) runs on press via handleCombatSuperiorityDeclaration; the
        // reach extension is consumed by the next melee weapon attack's
        // context build (maneuverDeclaration.js + contextBuilder-map
        // applyDeclaredManeuverReach). Filtered on the trigger token — the
        // 2024 Lunging Attack (bonus_action dash_and_damage) never matches.
        const declarationManeuvers = maneuvers.filter(m => knownNames.includes(m.name) && m.trigger === MANEUVER_DECLARATION_TRIGGER);
        if (declarationManeuvers.length > 0) {
            declarationManeuvers.forEach(m => {
                allFeatures.push({
                    name: m.name,
                    description: m.description || '',
                    automation: {
                        type: 'combat_superiority_declaration',
                        maneuverName: m.name,
                        trigger: m.trigger,
                        declarationReachFeet: m.declarationReachFeet,
                        dieExpression: m.dieExpression || 'superiority_die',
                        hasAutomation: true,
                    },
                    hasAutomation: true,
                });
            });
            playerStats.automation = collectAutomationFromFeatures(allFeatures, playerStats);
            renameMagicInitiateFeatures(playerStats, playerSummary);
            mergeAutomationSpecialActions(playerStats);
        }

        // Skill check maneuvers
        const skillCheckManeuvers = maneuvers.filter(m => knownNames.includes(m.name) && m.actionType === 'skill_check');
        if (skillCheckManeuvers.length > 0) {
            skillCheckManeuvers.forEach(m => {
                allFeatures.push({
                    name: m.name,
                    description: m.description || '',
                    automation: {
                        type: 'combat_superiority_skill_check',
                        maneuverName: m.name,
                        actionType: 'skill_check',
                        skills: m.skills || [],
                        ability: m.ability || null,
                        initiativeBonus: m.initiativeBonus || false,
                        damageBonus: m.damageBonus || false,
                        dieExpression: m.dieExpression || 'superiority_die',
                        hasAutomation: true,
                    },
                    hasAutomation: true,
                });
                if (m.reactionSaveType) {
                    allFeatures.push({
                        name: m.name + ' (Reaction)',
                        description: m.description || '',
                        automation: {
                            type: 'combat_superiority_commanding_presence_reaction',
                            maneuverName: m.name,
                            reactionSaveType: m.reactionSaveType,
                            // No-fallback law (Q14, 2026-12-19): no builder default — a data
                            // row missing the token rides reactionEffect through as undefined
                            // so executeActionManeuvers.js's W16(a) guard refuses the row
                            // loudly instead of the default silently masking bad data.
                            reactionEffect: m.reactionEffect,
                            // BATCH 4 (owner ruling 2026-12-19): the two sibling
                            // defaults STAY as rules-defined constants — 2024 PHB
                            // Commanding Presence: "within 30 feet" / "before the
                            // end of your next turn"; the disk row
                            // (public/data/2024/maneuvers.json) authors both fields.
                            reactionDuration: m.reactionDuration || 'until_end_of_next_turn',
                            reactionRange: m.reactionRange || '30_ft',
                            saveDc: 'ability',
                            // B2-7 CONVERT (owner ruling 2026-12-20): the maneuver
                            // save DC ability follows the app's own 2024 class data —
                            // classes.json (Battle Master → Combat Superiority)
                            // authors saveAbility ["STR", "DEX"] + saveDc "ability"
                            // ("Saving Throw DC = 8 + Strength/Dexterity modifier +
                            // Proficiency Bonus"); the book agrees (2024 PHB:
                            // "Maneuver save DC = 8 + your proficiency bonus + your
                            // Strength or Dexterity modifier (your choice)"). The
                            // retired 'CHA' lane constant contradicted both. The
                            // builder mirror (automationInfoBuilder/combatSuperiority.js)
                            // resolves the array to the higher modifier via the
                            // canonical combat_superiority path (resolveSaveAbility +
                            // pickBestSaveAbility); the numeric DC still folds at
                            // prompt time via buildSaveDc (MN-020).
                            saveAbility: ['STR', 'DEX'],
                            hasAutomation: true,
                        },
                        hasAutomation: true,
                    });
                }
            });
            playerStats.automation = collectAutomationFromFeatures(allFeatures, playerStats);
            renameMagicInitiateFeatures(playerStats, playerSummary);
            mergeAutomationSpecialActions(playerStats);
        }
    } catch (_e) {
        // Maneuver data not available, skip
        console.warn('[maneuvers] Maneuver data unavailable, skipping:', _e);
    }
}
