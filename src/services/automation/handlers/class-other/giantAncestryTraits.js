import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { markOncePerTurn } from '../../common/oncePerTurn.js';
import { rollExpression } from '../../../dice/diceRoller.js';
import { addEntry } from '../../../ui/logService.js';
import { findLastAttack } from '../../common/damageRollback.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { applyHealingToTarget } from '../../../rules/combat/applyHealing.js';
import { ancestryNoUsesPopup, ancestryCorruptUsesPopup, ancestryInfoPopup, frostsChillAttackerGate, stormsThunderTargetGate, attackerRollGate, resolveAncestryUses, applyAncestryDamage, ancestryDamagePopup, applySpeedReductionEffect, logSpeedReductionCondition, stormsThunderRangeRefusal, stonesEnduranceDamageGate, stonesEnduranceRoundRefusal, stonesEnduranceCapNote, applyHillsTumbleEffect } from './giantAncestryUtils.js';
import { isWithinRange } from '../../../rules/combat/rangeCheck.js';
import { rangeToFeet } from '../../../rules/combat/rangeValidation.js';

export async function handleCloudsJauntDirect(action, playerStats, campaignName) {
    const optName = "Cloud's Jaunt";
    // FENCE M lane 2 (fixpass#842 census NaN-GATE TIER-2): the inline
    // proficiency-max read was a byte-identical duplicate of
    // resolveAncestryUses — it now rides the resolver so lane 1's
    // validate-first guard closes this gate too (repo law: one canonical
    // read/guard per family). Honest-path behaviour is unchanged.
    const { usesKey, currentUses, corrupt } = resolveAncestryUses(playerStats, optName, campaignName);

    if (corrupt) return ancestryCorruptUsesPopup(optName, action.automation, usesKey);

    // W13=A part iv-d: the zero-uses refusal was an inline popup-only build
    // bypassing ancestryNoUsesPopup — now routed through the shared helper like
    // every other ancestor's uses gate (W13=G12c): byte-identical popup + the
    // logged clouds_jaunt_refused row (reason no_uses_remaining), before any spend.
    if (currentUses <= 0) return ancestryNoUsesPopup(optName, action.automation, currentUses, playerStats.name, campaignName);

    await setRuntimeValue(playerStats.name, usesKey, currentUses - 1, campaignName);

    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: "Cloud's Jaunt",
        description: `${playerStats.name} used Cloud's Jaunt to teleport up to 30 feet to an unoccupied space they can see.`,
    }).catch((e) => { console.error("[giantAncestry] Error:", e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: "Cloud's Jaunt",
            automationType: 'teleport',
            description: `Cloud's Jaunt: Teleported up to 30 feet to an unoccupied space they can see.`,
            automation: action.automation,
        },
    };
}

export async function handleFiresBurnDirect(action, playerStats, campaignName) {
    const optName = "Fire's Burn";
    const { usesKey, currentUses, corrupt } = resolveAncestryUses(playerStats, optName, campaignName);

    // FENCE M lane 3 corrupt face (the resolver guard logged the defect):
    // defect popup before the zero gate — zero writes, no row, never the
    // exhaustion copy.
    if (corrupt) return ancestryCorruptUsesPopup(optName, action.automation, usesKey);

    if (currentUses <= 0) return ancestryNoUsesPopup(optName, action.automation, currentUses, playerStats.name, campaignName);

    const lastAttack = await findLastAttack(campaignName);
    const gateRefusal = attackerRollGate(optName, action.automation, playerStats, lastAttack, campaignName);
    if (gateRefusal) return gateRefusal;

    const targetName = lastAttack.targetName;

    const formula = action.automation.damage || '1d10';
    const damageResult = rollExpression(formula);
    const damageType = action.automation.damageType || 'Fire';

    await setRuntimeValue(playerStats.name, usesKey, currentUses - 1, campaignName);

    const cs = await getCombatContext(campaignName);
    const { actualDamage, oldHp, newHp } = await applyAncestryDamage({ cs, targetName, damageResult, damageType, campaignName, playerStats });

    await addEntry(campaignName, {
        type: 'roll',
        characterName: playerStats.name,
        rollType: 'damage',
        name: optName + ' Damage',
        targetName,
        damageType,
        total: actualDamage,
        formula,
        rolls: damageResult?.rolls,
        description: `${playerStats.name} used ${optName} to deal ${actualDamage} fire damage to ${targetName}.`,
    }).catch((e) => { console.error("[giantAncestry] Error:", e); });

    return ancestryDamagePopup({ optName, formula, damageResult, actualDamage, targetName, oldHp, newHp, damageType });
}

export async function handleFrostsChillDirect(action, playerStats, campaignName) {
    const optName = "Frost's Chill";
    const { usesKey, currentUses, corrupt } = resolveAncestryUses(playerStats, optName, campaignName);

    // FENCE M lane 4 corrupt face (the resolver guard logged the defect):
    // defect popup before the zero gate — zero writes, no row, never the
    // exhaustion copy.
    if (corrupt) return ancestryCorruptUsesPopup(optName, action.automation, usesKey);

    const noUses = ancestryNoUsesPopup(optName, action.automation, currentUses, playerStats.name, campaignName);
    if (noUses) return noUses;

    const lastAttack = await findLastAttack(campaignName);
    const gateRefusal = frostsChillAttackerGate(optName, action.automation, playerStats, lastAttack, campaignName);
    if (gateRefusal) return gateRefusal;

    const targetName = lastAttack.targetName;

    const formula = action.automation.damage || '1d6';
    const damageResult = rollExpression(formula);
    const damageType = action.automation.damageType || 'Cold';
    const speedReduction = parseInt((action.automation.value || '').replace('_ft', ''), 10) || 10;

    await setRuntimeValue(playerStats.name, usesKey, currentUses - 1, campaignName);

    const cs = await getCombatContext(campaignName);
    const { actualDamage, oldHp, newHp } = await applyAncestryDamage({ cs, targetName, damageResult, damageType, campaignName, playerStats });

    await applySpeedReductionEffect(targetName, optName, speedReduction, campaignName, playerStats.name);

    await addEntry(campaignName, {
        type: 'roll',
        characterName: playerStats.name,
        rollType: 'damage',
        name: "Frost's Chill" + ' Damage',
        targetName,
        damageType,
        total: actualDamage,
        formula,
        rolls: damageResult?.rolls,
        description: `${playerStats.name} used Frost's Chill to deal ${actualDamage} cold damage to ${targetName}.`,
    }).catch((e) => { console.error("[giantAncestry] Error:", e); });

    await logSpeedReductionCondition(campaignName, playerStats, optName, targetName, speedReduction);

    return ancestryDamagePopup({ optName, formula, damageResult, actualDamage, targetName, oldHp, newHp, damageType });
}

// CLA-169: rides the shared Fire's Burn / Frost's Chill lane — the Actions-panel
// chip is always clickable; attackerRollGate refuses on click with a logged
// hills_tumble_refused (attack_missed / no_damage_dealt) and ZERO spend.
export async function handleHillsTumbleDirect(action, playerStats, campaignName) {
    const optName = "Hill's Tumble";
    const { usesKey, currentUses, corrupt } = resolveAncestryUses(playerStats, optName, campaignName);

    // FENCE M lane 5 corrupt face (the resolver guard logged the defect):
    // defect popup before the zero gate — zero writes, no row, never the
    // exhaustion copy.
    if (corrupt) return ancestryCorruptUsesPopup(optName, action.automation, usesKey);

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
            automationType: 'hills_tumble',
            description: `${optName}: <strong>${targetName}</strong> has Disadvantage on its next attack roll until the end of its next turn.`,
            automation: action.automation,
        },
    };
}

// FENCE M complexity relief (#295 law — fixpass#842 census FENCE M lane 6):
// the corrupt-face guard pushed handleStonesEnduranceDirect over the
// complexity ratchet; the cap-note composition (two ternaries, one concept —
// the log suffix and the popup suffix both derive from the same capNote)
// moves here unchanged: behavior-preserving extraction per the #846/#851
// complexity-forced precedent. The guard idiom and every landed hunk (the
// CLA-335 round latch, the damage gate, the spend) stay byte-identical.
function stonesEnduranceCapSuffixes(totalHeal, rawHeal, finalHeal) {
    const capNote = stonesEnduranceCapNote(totalHeal, rawHeal, finalHeal);
    return {
        logSuffix: capNote ? `, ${capNote}` : '',
        popupSuffix: capNote ? ` (${capNote})` : '',
    };
}

export async function handleStonesEnduranceDirect(action, playerStats, campaignName) {
    const optName = "Stone's Endurance";
    const { usesKey, currentUses, corrupt } = resolveAncestryUses(playerStats, optName, campaignName);

    // FENCE M lane 6 corrupt face (the resolver guard logged the defect):
    // defect popup before the zero gate — zero writes, no row, never the
    // exhaustion copy.
    if (corrupt) return ancestryCorruptUsesPopup(optName, action.automation, usesKey);

    const noUses = ancestryNoUsesPopup(optName, action.automation, currentUses, playerStats.name, campaignName);
    if (noUses) return noUses;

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
    // W11(a) single-shape read (#822 record-shape convergence — the
    // damageReductionHandler:160-164 twin): the stamp is the canonical
    // { round, activeCreature } record (or absent — the null leg keeps the
    // provably finite 0 default; the round-wrap / initiative-roll clear lanes
    // null this key unconditionally, so the guard below can never brick the
    // latch).
    const storedLatch = getRuntimeValue(playerStats.name, usedRoundKey, campaignName);
    const usedRound = Number(storedLatch == null ? 0 : storedLatch.round);
    // Round-latch ADDENDUM guard (fixpass#860 — the #854 cross-fence finding,
    // the round-latch family's undisputed sibling; the landed Batch A-D
    // canonical shape, the damageReductionHandler:165-182 #361 fail-open
    // LATCH mirror): a corrupt stored latch resolves to a non-finite round (a
    // non-record face has no .round; a record's .round can be NaN/'abc'), and
    // `?.round === currentRound` FAILED OPEN — the trait re-fired in the same
    // round (a DECISION leak, not a NaN write — the markOncePerTurn stamp side
    // writes a finite round). The null-leg 0 default is provably finite and
    // currentRound (`|| 1`) is never 0, so the unset baseline stays
    // byte-identical. FAIL CLOSED: loud console.error + the lane's
    // defect-naming popup — NEVER the stonesEnduranceRoundRefusal exhaustion
    // face (a corrupt store is NOT an already-used row), ZERO writes (no uses
    // spend, no latch stamp), NO stones_endurance_refused row. Finiteness,
    // not typeof.
    if (!Number.isFinite(usedRound)) {
        console.error("[giantAncestryTraits] Refusing Stone's Endurance — stored round latch is not a finite number:", playerStats.name, usedRoundKey);
        return ancestryInfoPopup(optName, `${optName} could not be used — its stored round latch is invalid. Nothing was spent.`, action.automation);
    }
    if (usedRound === currentRound) {
        return stonesEnduranceRoundRefusal(campaignName, playerStats, optName, action.automation);
    }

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

    const capSuffixes = stonesEnduranceCapSuffixes(totalHeal, rawHeal, finalHeal);

    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: optName,
        description: `${playerStats.name} used ${optName} to heal ${finalHeal} HP (rolled ${enduranceRoll.total} + ${conMod} CON modifier = ${totalHeal}${capSuffixes.logSuffix}).`,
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
            automationType: 'stones_endurance',
            description: `${optName}: Rolled <strong>${enduranceRoll.total}</strong> + ${conMod} CON = <strong>${totalHeal}</strong>${capSuffixes.popupSuffix}. Healed <strong>${finalHeal}</strong> HP.`,
            automation: action.automation,
        },
        resolved: true, // ledger #21 Design I — heal applied + uses spent + latch stamped (committed use); charges the reaction
    };
}

export async function handleStormsThunderDirect(action, playerStats, campaignName, _mapName) {
    const optName = "Storm's Thunder";
    const { usesKey, currentUses, corrupt } = resolveAncestryUses(playerStats, optName, campaignName);

    // FENCE M lane 7 corrupt face (the resolver guard logged the defect):
    // defect popup before the zero gate — zero writes, no row, never the
    // exhaustion copy.
    if (corrupt) return ancestryCorruptUsesPopup(optName, action.automation, usesKey);

    const noUses = ancestryNoUsesPopup(optName, action.automation, currentUses, playerStats.name, campaignName);
    if (noUses) return noUses;

    const lastAttack = await findLastAttack(campaignName);
    const gateRefusal = stormsThunderTargetGate(optName, action.automation, playerStats, lastAttack, campaignName);
    if (gateRefusal) return gateRefusal;

    const attackerName = lastAttack.attackerName;

    // CLA-337: 60-ft trigger gate — the attacker must be within the trait's
    // range. Canonical isWithinRange helper (rangeCheck.js): strict token
    // distances on a mapped rig, lenient true when gridless/unpositioned.
    const rangeFt = rangeToFeet(action.automation.range) ?? 60;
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

    await setRuntimeValue(playerStats.name, usesKey, currentUses - 1, campaignName);

    const formula = action.automation.damage || '1d8';
    const damageResult = rollExpression(formula);
    const damageType = action.automation.damageType || 'Thunder';

    const cs = await getCombatContext(campaignName);
    const { actualDamage, oldHp, newHp } = await applyAncestryDamage({ cs, targetName: attackerName, damageResult, damageType, campaignName, playerStats });

    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: optName,
        description: `${playerStats.name} used ${optName} against ${attackerName} (${currentUses - 1} uses remaining), dealing ${actualDamage} ${damageType} damage.`,
    }).catch((e) => { console.error("[giantAncestry] Error:", e); });

    await addEntry(campaignName, {
        type: 'roll',
        characterName: playerStats.name,
        rollType: 'damage',
        name: optName + ' Damage',
        targetName: attackerName,
        damageType,
        total: actualDamage,
        formula,
        rolls: damageResult?.rolls,
        description: `${playerStats.name} used ${optName} to deal ${actualDamage} thunder damage to ${attackerName}.`,
    }).catch((e) => { console.error("[giantAncestry] Error:", e); });

    return ancestryDamagePopup({ optName, formula, damageResult, actualDamage, targetName: attackerName, oldHp, newHp, damageType });
}
