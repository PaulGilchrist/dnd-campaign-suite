import { rollExpression } from '../../../dice/diceRoller.js';
import { getRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { addConcentration } from '../../../combat/concentration/concentrationService.js';
import { getCombatSummary } from '../../../encounters/combatData.js';
import { applyHealingToTarget } from '../../../rules/combat/applyHealing.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { registerTargetEffect } from '../../../combat/conditions/targetEffectDefinitions.js';
import { featureSlug } from '../../common/refusalLog.js';
import { healTargetIsDead } from '../../../shared/hpModifier.js';

export async function handle(action, playerStats, campaignName, _mapName) {
    const combatSummary = await getCombatSummary(campaignName);
    if (!combatSummary) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `No combat context found. Cannot apply ${action.name}.`,
            },
        };
    }

    const creatureTargets = combatSummary.creatures.map(c => c.name);

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            creatureTargets,
            maxTargets: 1,
            automation: action.automation || {},
        },
    };
}

function resolveHealExpression(auto, action) {
    const healAtSlotLevel = action.spell?.heal_at_slot_level;
    const spellLevel = auto.slotLevel || action.spellSlotLevel || 3;
    if (healAtSlotLevel?.[spellLevel]) return healAtSlotLevel[spellLevel];
    if (healAtSlotLevel) {
        const levels = Object.keys(healAtSlotLevel).map(Number).sort((a, b) => a - b);
        const highestBelow = levels.filter(l => l <= spellLevel).pop();
        if (highestBelow) return healAtSlotLevel[highestBelow];
    }
    return auto.healExpression || '2d6';
}

function targetHpValues(creature, targetName, campaignName) {
    const isPlayer = creature.type === 'player';
    return {
        maxHp: isPlayer ? getRuntimeValue(targetName, 'hitPoints') : creature.maxHp,
        currentHp: isPlayer ? getRuntimeValue(targetName, 'currentHitPoints', campaignName) : creature.currentHp,
    };
}

// Post-payment refusal face for the two unresolved-HP loud-skips (run AN backlog,
// 2026-12-04): the W13=A refuse-must-log law with the animalFriendshipHandler
// dead_target / spellCast unresolved_target_max_hp post-payment idiom (execution/
// index.js:680-708) — this heal lane sits AFTER the casting payment, so the copy
// NEVER claims "Nothing spent." Activation casts (slot already expended) and the
// aura-active free recasts (spellPreparationService.js:379 auraOfVitalityFreeCast)
// each get their own honest disclosure. Exactly ONE aura_of_vitality_refused
// automation row (type 'automation', machine reason token, targets named); zero
// other writes — no heal, no hp_change/ability_use row, no badge, no clock, no
// concentration stamp. The console.error stays as the data-hole belt BEHIND the
// user-facing disclosure, mirroring the converted sibling (:557, pinned by
// index.genericHealFortified.test.js:738).
function unresolvedHpRefusal({ action, casterName, targetName, campaignName, reason, what, consoleMessage }) {
    console.error(consoleMessage);
    const freeRecast = isAuraOfVitalityActive(casterName, campaignName);
    const paidClause = freeRecast
        ? 'aura still active, no additional spell slot expended'
        : 'spell slot expended';
    addEntry(campaignName, {
        type: 'automation',
        automationType: `${featureSlug(action.name)}_refused`,
        reason,
        characterName: casterName,
        abilityName: action.name,
        spellName: action.name,
        targetName,
        description: `${action.name} refused: could not resolve ${targetName}'s ${what} (no runtime row or combatSummary row) — ${paidClause}. No healing.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[auraOfVitality] Error:', e); });
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `${action.name} could not heal ${targetName} — the target's ${what} could not be resolved. ${freeRecast ? 'No additional spell slot was expended (the aura stays active);' : 'The spell slot was expended;'} no healing applied.`,
        },
    };
}

// Death gate (bug-heal-lanes-revive-dead-creatures, 2026-12-06): ordinary
// healing does not revive the dead — a defeated board creature (canonical
// healTargetIsDead verdict: monster row at 0 HP, PC with the terminal isDead
// latch) is refused BEFORE the roll with the lane's own aura_of_vitality_refused
// idiom (reason dead_target per the animalFriendshipHandler token; same
// refuse-must-log stance as unresolvedHpRefusal above — the paid/free honest
// spend clause stays, activation casts already spent the slot). Exactly ONE
// refusal row, zero other writes: no heal, no hp_change/ability_use row, no
// badge, no clock, no concentration stamp.
function deadTargetRefusal({ action, casterName, targetName, campaignName }) {
    const freeRecast = isAuraOfVitalityActive(casterName, campaignName);
    const paidClause = freeRecast
        ? 'aura still active, no additional spell slot expended'
        : 'spell slot expended';
    addEntry(campaignName, {
        type: 'automation',
        automationType: `${featureSlug(action.name)}_refused`,
        reason: 'dead_target',
        characterName: casterName,
        abilityName: action.name,
        spellName: action.name,
        targetName,
        description: `${action.name} refused: ${targetName} is dead — healing does not revive a dead creature (a resurrection feature such as Revivify is required) — ${paidClause}. No healing.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[auraOfVitality] Error:', e); });
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `${action.name} cannot heal ${targetName} — the target is dead and healing does not revive the dead. ${freeRecast ? 'No additional spell slot was expended (the aura stays active);' : 'The spell slot was expended;'} no healing applied.`,
        },
    };
}

// Honesty belt (bug-heal-lanes-revive-dead-creatures): log what the seam
// ACTUALLY committed, not this lane's pre-clamp intent — a target that died
// during the picker dwell is refused at the shared heal gate (as is a
// no_healing-blocked one), and the raw intent bytes would have stamped a
// resurrecting delta over a zero write. Unresolved results (mocked/absent
// seams) keep the historical intent bytes; a zero intent skips the seam call.
function commitAuraHeal({ combatSummary, targetName, healAmount, campaignName, maxHp, currentHp }) {
    const applied = healAmount > 0
        ? applyHealingToTarget(combatSummary, targetName, healAmount, campaignName)
        : null;
    const actualHeal = applied ? (applied.actualHeal ?? healAmount) : healAmount;
    const newHp = applied?.newHp ?? Math.min(maxHp, currentHp + actualHeal);
    return { actualHeal, newHp };
}

export async function applyAuraOfVitality(action, playerStats, campaignName, mapName, targetNames) {
    if (!targetNames || !Array.isArray(targetNames) || targetNames.length === 0) {
        return null;
    }

    const auto = action.automation || {};
    const casterName = playerStats.name;
    const targetName = targetNames[0];
    const combatSummary = await getCombatSummary(campaignName);

    if (!combatSummary) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `No combat context found. Cannot apply ${action.name}.`,
            },
        };
    }

    const creature = combatSummary.creatures.find(c => c.name === targetName);
    if (!creature) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `Target ${targetName} not found in combat.`,
            },
        };
    }

    if (healTargetIsDead(combatSummary, targetName, campaignName)) {
        return deadTargetRefusal({ action, casterName, targetName, campaignName });
    }

    const expression = resolveHealExpression(auto, action);

    const result = rollExpression(expression);
    if (!result) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `Failed to roll healing for ${action.name}.`,
            },
        };
    }

    const { maxHp, currentHp } = targetHpValues(creature, targetName, campaignName);

    if (maxHp == null) {
        return unresolvedHpRefusal({
            action,
            casterName,
            targetName,
            campaignName,
            reason: 'unresolved_target_max_hp',
            what: 'Hit Points maximum',
            consoleMessage: `[auraOfVitality] Cannot determine maxHp for ${targetName} (creature.maxHp=${creature.maxHp}, hitPoints=${getRuntimeValue(targetName, 'hitPoints')})`,
        });
    }

    if (currentHp == null) {
        return unresolvedHpRefusal({
            action,
            casterName,
            targetName,
            campaignName,
            reason: 'unresolved_target_current_hp',
            what: 'current Hit Points',
            consoleMessage: `[auraOfVitality] Cannot determine currentHp for ${targetName} (creature.currentHp=${creature.currentHp}, currentHitPoints=${getRuntimeValue(targetName, 'currentHitPoints', campaignName)})`,
        });
    }

    const healAmount = Math.min(result.total, Math.max(0, maxHp - currentHp));

    const { actualHeal, newHp } = commitAuraHeal({ combatSummary, targetName, healAmount, campaignName, maxHp, currentHp });

    addEntry(campaignName, {
        type: 'hp_change',
        targetName,
        delta: actualHeal,
        currentHp: newHp,
        maxHp,
        isHealing: true,
        sourceName: casterName,
        note: action.name,
        formula: expression,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[auraOfVitality] Error:', e); });

    // Badge on the healed creature (for display on their card)
    registerTargetEffect(campaignName, targetName, 'aura_of_vitality', casterName);

    // Also store on the caster (for free cast checking)
    registerTargetEffect(campaignName, casterName, 'aura_of_vitality', casterName);

    addExpiration({ attackerName: casterName, targetName, effects: [
        { type: 'remove_active_buff', buffName: 'Aura of Vitality' },
    ], campaignName, rounds: undefined, expireOnCreatureName: casterName });

    const cs = getCombatSummary(campaignName);
    addConcentration(cs, casterName, 'Aura of Vitality', 10 + Math.floor(playerStats.concentrationBonus || 0));

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: casterName,
        abilityName: action.name,
        description: `${casterName} casts ${action.name} on ${targetName}. Target heals ${actualHeal} HP (rolled ${expression}: ${result.total}). Concentration, up to 1 minute.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[auraOfVitality] Error:', e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `${casterName} casts ${action.name} on ${targetName}. Target heals ${actualHeal} HP (${expression} rolled ${result.total}). Concentration maintained.`,
            automation: auto,
        },
    };
}

export function isAuraOfVitalityActive(targetName, campaignName) {
    const effects = getRuntimeValue('campaign', 'targetEffects', campaignName) || [];
    return effects.some(te => te.effect === 'aura_of_vitality' && te.target === targetName);
}
