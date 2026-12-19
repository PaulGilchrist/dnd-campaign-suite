import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { markOncePerTurn } from '../../common/oncePerTurn.js';
import { rollExpression } from '../../../dice/diceRoller.js';
import { addEntry } from '../../../ui/logService.js';
import { findLastAttack } from '../../common/damageRollback.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { applyHealingToTarget } from '../../../rules/combat/applyHealing.js';
import { getRuntimeUsesKey } from '../../../shared/usesKey.js';
import { ancestryNoUsesPopup, frostsChillAttackerGate, stormsThunderTargetGate, attackerRollGate, resolveAncestryUses, applyAncestryDamage, logAncestryDamageRoll, ancestryDamagePopup, applySpeedReductionEffect, logSpeedReductionCondition, stonesEnduranceDamageGate, stonesEnduranceRoundRefusal, stonesEnduranceCapNote, stormsThunderRangeRefusal, applyHillsTumbleEffect } from './giantAncestryUtils.js';
import { isWithinRange } from '../../../rules/combat/rangeCheck.js';
import { rangeToFeet } from '../../../rules/combat/rangeValidation.js';

export async function handleCloudsJaunt(action, playerStats, campaignName, option) {
    const optName = (option?.name || action.name || "Cloud's Jaunt");
    const usesKey = getRuntimeUsesKey(optName);
    const usesMax = playerStats.proficiency || 0;
    const currentUses = Number(getRuntimeValue(playerStats.name, usesKey, campaignName) ?? usesMax);

    // W13=A part iv-d: the zero-uses refusal was an inline popup-only build
    // bypassing ancestryNoUsesPopup — now routed through the shared helper like
    // every other ancestor's uses gate (W13=G12c): byte-identical popup + the
    // logged <opt>_refused row (reason no_uses_remaining), before any spend.
    if (currentUses <= 0) return ancestryNoUsesPopup(optName, action.automation, currentUses, playerStats.name, campaignName);

    await setRuntimeValue(playerStats.name, usesKey, currentUses - 1, campaignName);

    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: optName,
        description: `${playerStats.name} used ${optName} to teleport up to 30 feet to an unoccupied space they can see.`,
    }).catch((e) => { console.error("[giantAncestry] Error:", e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: optName,
            automationType: 'teleport',
            description: `${optName}: Teleported up to 30 feet to an unoccupied space they can see.`,
            automation: action.automation,
        },
    };
}

export async function handleFiresBurn(action, playerStats, campaignName, option) {
    const optName = (option?.name || action.name || "Fire's Burn");
    const opt = option || action.automation;
    const { usesKey, currentUses } = resolveAncestryUses(playerStats, optName, campaignName);

    if (currentUses <= 0) return ancestryNoUsesPopup(optName, action.automation, currentUses, playerStats.name, campaignName);

    const lastAttack = await findLastAttack(campaignName);
    const gateRefusal = attackerRollGate(optName, action.automation, playerStats, lastAttack, campaignName);
    if (gateRefusal) return gateRefusal;

    const targetName = lastAttack.targetName;

    const damageResult = rollExpression(opt.damage);
    const damageType = opt.damageType || 'Fire';

    await setRuntimeValue(playerStats.name, usesKey, currentUses - 1, campaignName);

    const cs = await getCombatContext(campaignName);
    const { actualDamage, oldHp, newHp } = await applyAncestryDamage({ cs, targetName, damageResult, damageType, campaignName, playerStats });

    await logAncestryDamageRoll({ campaignName, playerStats, optName, targetName, damageType, actualDamage, formula: opt.damage, damageResult });

    return ancestryDamagePopup({ optName, formula: opt.damage, damageResult, actualDamage, targetName, oldHp, newHp, damageType });
}

export async function handleFrostsChill(action, playerStats, campaignName, option) {
    const optName = (option?.name || action.name || "Frost's Chill");
    const opt = option || action.automation;
    const { usesKey, currentUses } = resolveAncestryUses(playerStats, optName, campaignName);

    const noUses = ancestryNoUsesPopup(optName, action.automation, currentUses, playerStats.name, campaignName);
    if (noUses) return noUses;

    const lastAttack = await findLastAttack(campaignName);
    const gateRefusal = frostsChillAttackerGate(optName, action.automation, playerStats, lastAttack, campaignName);
    if (gateRefusal) return gateRefusal;

    const targetName = lastAttack.targetName;

    const damageResult = rollExpression(opt.damage);
    const damageType = opt.damageType || 'Cold';
    const speedReduction = parseInt(opt.value?.replace('_ft', ''), 10) || 10;

    await setRuntimeValue(playerStats.name, usesKey, currentUses - 1, campaignName);

    const cs = await getCombatContext(campaignName);
    const { actualDamage, oldHp, newHp } = await applyAncestryDamage({ cs, targetName, damageResult, damageType, campaignName, playerStats });

    await applySpeedReductionEffect(targetName, optName, speedReduction, campaignName, playerStats.name);

    await logAncestryDamageRoll({ campaignName, playerStats, optName, targetName, damageType, actualDamage, formula: opt.damage, damageResult });
    await logSpeedReductionCondition(campaignName, playerStats, optName, targetName, speedReduction);

    return ancestryDamagePopup({ optName, formula: opt.damage, damageResult, actualDamage, targetName, oldHp, newHp, damageType });
}

// CLA-169: rides the shared Fire's Burn / Frost's Chill lane — attackerRollGate
// refuses on click (miss / no damage / wrong attacker / no target) with a logged
// hills_tumble_refused and ZERO spend; te stamped via applyHillsTumbleEffect.
export async function handleHillsTumble(action, playerStats, campaignName, option) {
    const optName = (option?.name || action.name || "Hill's Tumble");
    const { usesKey, currentUses } = resolveAncestryUses(playerStats, optName, campaignName);

    const noUses = ancestryNoUsesPopup(optName, action.automation, currentUses, playerStats.name, campaignName);
    if (noUses) return noUses;

    const lastAttack = await findLastAttack(campaignName);
    const gateRefusal = attackerRollGate(optName, action.automation, playerStats, lastAttack, campaignName);
    if (gateRefusal) return gateRefusal;

    const targetName = lastAttack.targetName;

    await setRuntimeValue(playerStats.name, usesKey, currentUses - 1, campaignName);

    applyHillsTumbleEffect(targetName, playerStats, campaignName);

    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: optName,
        description: `${playerStats.name} used ${optName} to give ${targetName} Disadvantage on their next attack roll.`,
    }).catch((e) => { console.error("[giantAncestry] Error:", e); });

    await addEntry(campaignName, {
        type: 'condition',
        characterName: playerStats.name,
        targetName,
        condition: 'Disadvantage on next attack',
        source: optName,
        description: `${playerStats.name} used ${optName} to apply Disadvantage on the next attack roll to ${targetName} until the end of their next turn.`,
    }).catch((e) => { console.error("[giantAncestry] Error:", e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: optName,
            automationType: action.automation.type,
            description: `${optName}: <strong>${targetName}</strong> has Disadvantage on its next attack roll until the end of its next turn.`,
            automation: action.automation,
        },
    };
}

async function applyStonesEnduranceHeal({ action, playerStats, campaignName, optName, opt, uses, totalDamage }) {
    const { usesKey, currentUses, usedRoundKey } = uses;
    const enduranceRoll = rollExpression('1d12');
    const conMod = playerStats.abilities?.find(a => a.name === 'Constitution')?.bonus || 0;
    const totalHeal = enduranceRoll.total + conMod;
    const rawHeal = Math.min(totalHeal, totalDamage);

    await setRuntimeValue(playerStats.name, usesKey, currentUses - 1, campaignName);
    // W11(a): canonical markOncePerTurn writer ({ round, activeCreature }).
    await markOncePerTurn(optName, usedRoundKey, playerStats, campaignName);

    const cs = await getCombatContext(campaignName);
    const healResult = applyHealingToTarget(cs, playerStats.name, rawHeal, campaignName);
    const finalHeal = healResult?.actualHeal ?? rawHeal;

    const capNote = stonesEnduranceCapNote(totalHeal, rawHeal, finalHeal);
    const capText = capNote ? `, ${capNote}` : '';

    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: optName,
        description: `${playerStats.name} used ${optName} to heal ${finalHeal} HP (rolled ${enduranceRoll.total} + ${conMod} CON modifier = ${totalHeal}${capText}).`,
    }).catch((e) => { console.error("[giantAncestry] Error:", e); });

    await addEntry(campaignName, {
        type: 'healing',
        characterName: playerStats.name,
        targetName: playerStats.name,
        amount: finalHeal,
        sourceName: optName,
        description: `${playerStats.name} used ${optName} to heal ${finalHeal} HP.`,
    }).catch((e) => { console.error("[giantAncestry] Error:", e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: optName,
            automationType: opt.type,
            description: `${optName}: Rolled <strong>${enduranceRoll.total}</strong> + ${conMod} CON = <strong>${totalHeal}</strong>${capText ? ` (${capNote})` : ''}. Healed <strong>${finalHeal}</strong> HP.`,
            automation: action.automation,
        },
    };
}

export async function handleStonesEndurance(action, playerStats, campaignName, option) {
    const optName = (option?.name || action.name || "Stone's Endurance");
    const opt = option || action.automation;
    const { usesKey, currentUses } = resolveAncestryUses(playerStats, optName, campaignName);

    if (currentUses <= 0) return ancestryNoUsesPopup(optName, action.automation, currentUses, playerStats.name, campaignName);

    const lastAttack = await findLastAttack(campaignName);
    const gateRefusal = stonesEnduranceDamageGate(optName, action.automation, playerStats, lastAttack, campaignName);
    if (gateRefusal) return gateRefusal;

    const totalDamage = lastAttack.totalDamage || 0;

    // CLA-335: Reaction-economy round latch — one triggering hit can only be
    // reduced once. Mirrors the CLA-315 Slow Fall / CLA-297 Retaliation /
    // CLA-310 Shadowy Dodge recipe: stamp holder playerStats.name with a round
    // read from a FRESH getCombatContext (never the stale cs mirror, FT-082);
    // re-arms when the round advances (also cleared at initiative roll in
    // initiative.jsx / navigationHandlers.js).
    const combatContext = await getCombatContext(campaignName);
    const currentRound = combatContext?.round || 1;
    const usedRoundKey = '_Stones_Endurance_usedRound';
    const usedRound = getRuntimeValue(playerStats.name, usedRoundKey, campaignName)?.round;
    if (usedRound === currentRound) {
        return stonesEnduranceRoundRefusal(campaignName, playerStats, optName, action.automation);
    }

    return applyStonesEnduranceHeal({ action, playerStats, campaignName, optName, opt, uses: { usesKey, currentUses, usedRoundKey }, totalDamage });
}

export async function handleStormsThunder(action, playerStats, campaignName, option) {
    const optName = ((option && option.name) || action.name || "Storm's Thunder");
    const opt = option || action.automation;
    const { usesKey, currentUses } = resolveAncestryUses(playerStats, optName, campaignName);

    const noUses = ancestryNoUsesPopup(optName, action.automation, currentUses, playerStats.name, campaignName);
    if (noUses) return noUses;

    const lastAttack = await findLastAttack(campaignName);
    const gateRefusal = stormsThunderTargetGate(optName, action.automation, playerStats, lastAttack, campaignName);
    if (gateRefusal) return gateRefusal;

    const attackerName = lastAttack.attackerName;

    // CLA-337: 60-ft trigger gate — the attacker must be within the trait's
    // range. Canonical isWithinRange helper (rangeCheck.js): strict token
    // distances on a mapped rig, lenient true when gridless/unpositioned.
    const rangeFt = rangeToFeet(opt.range) ?? 60;
    const inRange = await isWithinRange(attackerName, playerStats.name, rangeFt);
    if (!inRange) {
        return stormsThunderRangeRefusal({
    campaignName,
    playerStats,
    optName,
    automation: action.automation,
    attackerName,
    rangeFt,
});
    }

    // Consume the use
    await setRuntimeValue(playerStats.name, usesKey, currentUses - 1, campaignName);

    const formula = opt.damage;
    const damageResult = rollExpression(formula);
    const damageType = opt.damageType || 'Thunder';

    const cs = await getCombatContext(campaignName);
    const { actualDamage, oldHp, newHp } = await applyAncestryDamage({ cs, targetName: attackerName, damageResult, damageType, campaignName, playerStats });

    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: optName,
        description: `${playerStats.name} used ${optName} against ${attackerName} (${currentUses - 1} uses remaining), dealing ${actualDamage} ${damageType} damage.`,
    }).catch((e) => { console.error("[giantAncestry] Error:", e); });

    await logAncestryDamageRoll({ campaignName, playerStats, optName, targetName: attackerName, damageType, actualDamage, formula, damageResult });

    return ancestryDamagePopup({ optName, formula, damageResult, actualDamage, targetName: attackerName, oldHp, newHp, damageType });
}
