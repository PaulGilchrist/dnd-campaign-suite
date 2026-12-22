import { getRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { applyDamageToTarget } from '../../../rules/combat/applyDamage.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { registerTargetEffect } from '../../../combat/conditions/targetEffectDefinitions.js';
import { getRuntimeUsesKey } from '../../../shared/usesKey.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';
import { writeTargetEffectsBucket } from '../../../combat/conditions/targetEffectsBucket.js'

export function ancestryInfoPopup(optName, description, automation) {
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: optName,
            description,
            automation,
        },
    };
}

export function ancestryNoUsesPopup(optName, automation, currentUses, playerName, campaignName) {
    if (currentUses > 0) return null;
    // W13=G12c promotion (G11-a list): press-path zero-uses refusals across
    // the giant-ancestry option handlers were popup-only; log '<opt>_refused'
    // here (all 10 callers are press-path handle* lanes, before any spend).
    logFeatureRefusal(campaignName, { featureName: optName, characterName: playerName, reason: 'no_uses_remaining', why: 'no uses remaining (uses will reset on the next Long Rest).' });
    return ancestryInfoPopup(optName, `${optName} has no uses remaining. Uses will reset on the next Long Rest.`, automation);
}

export function resolveAncestryUses(playerStats, optName, campaignName) {
    const usesKey = getRuntimeUsesKey(optName);
    const usesMax = playerStats.proficiency || 0;
    const storedUses = getRuntimeValue(playerStats.name, usesKey, campaignName);
    const currentUses = Number(storedUses ?? usesMax);
    // Validate-first guard (fixpass#842 census NaN-GATE TIER-2 FENCE M lane 1
    // idiom — the reactionDamageHandler.js:706 / darkOnesLuckHandler.js:44
    // two-operand templates): a corrupt stored bucket coerces to NaN through
    // Number(), and `NaN <= 0` is FALSE — every resolver-fed gate would PASS
    // and the spend would write NaN−1 (counter back to "full" = infinite
    // uses). TWO-operand presence form: the default leg is the
    // proficiency-scaled max (playerStats.proficiency — data, NOT provably
    // finite from this expression), so only a PRESENT non-finite stored
    // bucket is refused; an absent key keeps the rules-true seed. Corrupt
    // face: loud console.error naming the defect + the callers refuse with
    // the defect-naming ancestryCorruptUsesPopup copy, ZERO writes, no
    // '<opt>_refused' row (developer guard — a corrupt store is NOT a
    // no-uses row). Finiteness, not typeof.
    if (storedUses != null && !Number.isFinite(currentUses)) {
        console.error(`[giantAncestryUtils] Refusing ${optName} uses read — stored ${usesKey} is not a finite number:`, playerStats.name, storedUses);
        return { usesKey, currentUses: null, corrupt: true };
    }
    return { usesKey, currentUses };
}

// FENCE M lane 1 corrupt-face refusal (fixpass#842 census NaN-GATE TIER-2):
// resolveAncestryUses' stored-bucket guard fires the console.error and
// returns corrupt:true — every resolver-fed gate (and Cloud's Jaunt, whose
// inline read was a byte-identical duplicate of the resolver and now rides
// it) routes through this popup BEFORE its zero gate. Defect-naming copy
// (NEVER the exhaustion copy — a corrupt store is not a no-uses face),
// ZERO writes, ZERO log rows (developer guard).
export function ancestryCorruptUsesPopup(optName, automation, usesKey) {
    return ancestryInfoPopup(optName, `${optName} could not be used — its stored ${usesKey} counter is invalid. Nothing was spent.`, automation);
}

export async function applyAncestryDamage({ cs, targetName, damageResult, damageType, campaignName, playerStats }) {
    const characters = cs?.creatures?.filter(c => c.type === 'player') || [];
    // fixpass#649 (backlog :1185): ASYNC engine (applyDamage.js:1286) — un-awaited,
    // the `?? damageResult?.total ?? 0` fallback ALWAYS fired (Promise.finalDamage is
    // undefined), so all 6 callers (popups/logs) carried the fabricated
    // pre-resistance roll total and undefined oldHp/newHp. Awaited, `?.` keeps the
    // honest null-refusal leg (#613 contract) — no fabricated fallback (the damage
    // popup's applied row already gates on finalDamage !== undefined).
    const applyResult = await applyDamageToTarget(cs, targetName, damageResult?.total ?? 0, [damageType], { campaignName, characters: characters, ignoreResistance: false, attackerName: playerStats.name });
    return { actualDamage: applyResult?.finalDamage, oldHp: applyResult?.oldHp, newHp: applyResult?.newHp };
}

export async function logAncestryDamageRoll({ campaignName, playerStats, optName, targetName, damageType, actualDamage, formula, damageResult }) {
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
        description: `${playerStats.name} used ${optName} to deal ${actualDamage} ${damageType} damage to ${targetName}.`,
    }).catch((e) => { console.error("[giantAncestry] Error:", e); });
}

export function ancestryDamagePopup({ optName, formula, damageResult, actualDamage, targetName, oldHp, newHp, damageType }) {
    return {
        type: 'popup',
        payload: {
            type: 'damage',
            name: optName,
            formula,
            rolls: damageResult?.rolls,
            total: actualDamage,
            finalDamage: actualDamage,
            damageApplied: true,
            targetName,
            targetCurrentHp: newHp,
            targetOldHp: oldHp,
            damageType,
        },
        // ledger #21 Design I — damage APPLIED (committed use). Storm's Thunder
        // is the reaction-lane caller (charges at CharReactions' result seam);
        // the Fire's Burn / Frost's Chill action-lane callers never read the
        // marker, so it rides inertly for them.
        resolved: true,
    };
}

// CLA-148: RAW duration is "until the START of your next turn" — stamp
// until_start_of_next_turn and arm ONE attacker-anchored clock (fires at the
// attacker's next turn-start, currentRound > appliedRound), mirroring the
// verified FT-082 Hamstring lane (attackRiderHandler.js:612) and the
// hills_tumble anchor seam in this file's consumers.
export async function applySpeedReductionEffect(targetName, sourceName, speedReduction, campaignName, attackerName) {
    const storedEffects = getRuntimeValue('campaign', 'targetEffects') || [];
    const filteredEffects = storedEffects.filter(te => !(te.target === targetName && te.effect === 'speed_reduction'));
    const speedEffect = {
        target: targetName,
        source: sourceName,
        effect: 'speed_reduction',
        value: speedReduction,
        duration: 'until_start_of_next_turn',
    };
    await writeTargetEffectsBucket([...filteredEffects, speedEffect], campaignName);
    addExpiration({
        attackerName,
        targetName,
        effects: [
            { type: 'remove_target_effect', effectKey: 'speed_reduction', source: sourceName, target: targetName },
        ],
        campaignName,
        rounds: undefined,
        expireOnCreatureName: attackerName,
    });
}

export async function logSpeedReductionCondition(campaignName, playerStats, optName, targetName, speedReduction) {
    await addEntry(campaignName, {
        type: 'condition',
        characterName: playerStats.name,
        targetName,
        condition: 'speed_reduction',
        source: optName,
        description: `${playerStats.name} used ${optName} to reduce ${targetName}'s speed by ${speedReduction} ft until the start of ${playerStats.name}'s next turn.`,
    }).catch((e) => { console.error("[giantAncestry] Error:", e); });
}

// CLA-169: Hill's Tumble grant (direct handler). RAW: Disadvantage
// on the target's next attack roll before the end of ITS next turn — stamp the
// registered te with duration until_end_of_next_turn and arm ONE target-anchored
// rounds:2 clock (MA-0038/MA-0073 until_end_of_next_turn shape; the old
// attacker-anchored expireOnCreatureName leg dropped the te at the ATTACKER's
// next turn-start, off the target axis). te disadvantage_next_attack remains the
// one-shot consumed by attackPostProcessing.clearSapDisadvantage on the target's
// next attack roll; the clock is the backstop. Fixes the campaignName-less
// getRuntimeValue('campaign','targetEffects') read (campaign pinned to default).
export function applyHillsTumbleEffect(targetName, playerStats, campaignName) {
    registerTargetEffect(campaignName, targetName, 'disadvantage_next_attack', playerStats.name, {
        duration: 'until_end_of_next_turn',
    });
    addExpiration({
        attackerName: playerStats.name,
        targetName,
        campaignName,
        rounds: 2,
        effects: [{ type: 'remove_target_effect', effectKey: 'disadvantage_next_attack', source: playerStats.name, target: targetName }],
    });
}

// Shared Stone's Endurance trigger gate (direct handler).
// Returns a refusal popup, or null when the trigger is valid.
//
// W13=A (unlogged-refusal residue part iv-d): the three trigger gates below were
// popup-only while this file's sibling refusal helpers log (attackerHitRefusal /
// stonesEnduranceRoundRefusal) — the same divergence class as the fixed
// attackerRollGate (part iv-c). Press lane: the Actions-panel chip is always
// clickable and the production caller (giantAncestryTraits
// handleStonesEnduranceDirect) threads campaignName; the refusal popup is the
// terminal surface (the CLA-335
// round latch and the use spend are downstream of the gate), so each gate
// DENIES the press with nothing spent = Face-D. All three now route through the
// file's OWN attackerHitRefusal helper — automationType stays
// 'stones_endurance_refused' (the optName slug, identical to the round-latch
// sibling's) and the popup text is byte-identical. Tokens: no_recent_attack
// REUSED (the iv-c attackerRollGate twin) · not_target_of_last_attack REUSED
// (reactionDamageHandler:163 — the TARGET direction: this gate checks
// lastAttack.targetName !== playerStats.name, the exact fleet semantics of that
// token; not_your_attack is the ATTACKER direction — "the last attack was not
// made by you" — and stays reserved for attackerName mismatches per the
// dreadAmbushHandler:79-82 / psionicStrikeHandler.test.js:313-314 direction
// notes) · no_damage_dealt REUSED (this file's attackerRollGate logged face).
export function stonesEnduranceDamageGate(optName, automation, playerStats, lastAttack, campaignName) {
    if (!lastAttack?.attackEvent) {
        return attackerHitRefusal({
            campaignName,
            playerStats,
            optName,
            automation,
            reasonToken: 'no_recent_attack',
            refusalText: `${optName} requires a recent attack where you were the target and took damage.`,
        });
    }
    if (lastAttack.targetName !== playerStats.name) {
        return attackerHitRefusal({
            campaignName,
            playerStats,
            optName,
            automation,
            reasonToken: 'not_target_of_last_attack',
            refusalText: `${optName} can only be used when you were the target of the attack and took damage.`,
        });
    }
    const totalDamage = lastAttack.totalDamage || 0;
    if (totalDamage <= 0) {
        return attackerHitRefusal({
            campaignName,
            playerStats,
            optName,
            automation,
            reasonToken: 'no_damage_dealt',
            refusalText: `${optName} requires that you took damage from the attack. No damage was dealt.`,
        });
    }
    return null;
}

// CLA-335: Reaction-economy round latch refusal for Stone's Endurance.
// Logs the refusal and returns the refusal popup.
export function stonesEnduranceRoundRefusal(campaignName, playerStats, optName, automation) {
    const refusalText = `You have already used ${optName} this round — your Reaction is spent until your next turn.`;
    addEntry(campaignName, {
        type: 'automation',
        characterName: playerStats.name,
        automationType: 'stones_endurance_refused',
        name: optName,
        description: refusalText,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[giantAncestry] Error:", e); });
    return ancestryInfoPopup(optName, refusalText, automation);
}

export function stonesEnduranceCapNote(totalHeal, rawHeal, finalHeal) {
    if (totalHeal > rawHeal) return `capped at ${rawHeal} (damage taken)`;
    if (finalHeal < rawHeal) return `capped at ${finalHeal} (HP deficit)`;
    return '';
}

// Shared Storm's Thunder range-gate refusal (direct handler).
export function stormsThunderRangeRefusal({ campaignName, playerStats, optName, automation, attackerName, rangeFt }) {
    const refusalText = `${optName} requires the attacker to be within ${rangeFt} feet of you. ${attackerName} is out of range.`;
    addEntry(campaignName, {
        type: 'automation',
        characterName: playerStats.name,
        automationType: 'storms_thunder_refused',
        name: optName,
        description: refusalText,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[giantAncestry] Error:", e); });
    return ancestryInfoPopup(optName, refusalText, automation);
}

// CLA-141: no-hit trigger refusals log `<feature>_refused` (zero-spend) with a
// reason token, mirroring the stones_endurance_refused / storms_thunder_refused
// pattern in this file. Shared Fire's Burn / Frost's Chill lane.
function attackerHitRefusal({ campaignName, playerStats, optName, automation, reasonToken, refusalText }) {
    const slug = optName.toLowerCase().replace(/'/g, '').replace(/\s+/g, '_');
    addEntry(campaignName, {
        type: 'automation',
        characterName: playerStats.name,
        automationType: `${slug}_refused`,
        name: optName,
        description: `${optName} refused — ${reasonToken}: ${refusalText}`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[giantAncestry] Error:", e); });
    return ancestryInfoPopup(optName, refusalText, automation);
}

// Shared attacker-trigger gate (Fire's Burn / Frost's Chill / Hill's Tumble, direct handlers).
// CLA-141: the trigger is "When you hit a target with an attack roll and deal damage
// to it" — so the last attack must have `hit === true` and have dealt damage
// (canonical machine truth: attackEvent.hit + findLastAttack totalDamage,
// mirroring the verified Psionic Strike CLA-273 gate).
// Returns a refusal popup, or null when the trigger is valid.
//
// W13=A (unlogged-refusal residue part iv-c): the four trigger gates below were
// popup-only while this gate's OWN hit/damage gates log through attackerHitRefusal
// (CLA-141) — an in-file divergence, the same shape as hurlThroughHell's trigger
// gates. Press lane: the Actions-panel chip is always clickable and every
// production caller (giantAncestryTraits handleFiresBurnDirect /
// handleFrostsChillDirect / handleHillsTumbleDirect) threads campaignName; the
// refusal popup is the terminal surface
// (the use spend is downstream of the gate), so each gate DENIES the press with
// nothing spent = Face-D. All four now route through the file's OWN
// attackerHitRefusal helper (LANE idiom — the logged attack_missed /
// no_damage_dealt faces stay byte-identical). Tokens: no_recent_attack REUSED
// (reactionDamageHandler:155 twin) · not_your_attack / not_an_attack MINTED IV-B
// (hurlThroughHell:69/:73 attacker-mismatch / rollType semantics) ·
// no_armed_target REUSED (the registry no-target token).
export function attackerRollGate(optName, automation, playerStats, lastAttack, campaignName) {
    if (!lastAttack?.attackEvent) {
        return attackerHitRefusal({
            campaignName,
            playerStats,
            optName,
            automation,
            reasonToken: 'no_recent_attack',
            refusalText: `${optName} requires a recent attack. Use it after hitting a creature.`,
        });
    }
    if (lastAttack.attackerName !== playerStats.name) {
        return attackerHitRefusal({
            campaignName,
            playerStats,
            optName,
            automation,
            reasonToken: 'not_your_attack',
            refusalText: `${optName} can only be used after you make an attack. Wait for your turn.`,
        });
    }
    if (lastAttack.attackEvent.rollType !== 'attack') {
        return attackerHitRefusal({
            campaignName,
            playerStats,
            optName,
            automation,
            reasonToken: 'not_an_attack',
            refusalText: `${optName} can only be used after an attack roll.`,
        });
    }
    if (!lastAttack.targetName) {
        return attackerHitRefusal({
            campaignName,
            playerStats,
            optName,
            automation,
            reasonToken: 'no_armed_target',
            refusalText: `${optName} requires a target. No target found from the last attack.`,
        });
    }
    if (lastAttack.attackEvent.hit !== true) {
        return attackerHitRefusal({
            campaignName,
            playerStats,
            optName,
            automation,
            reasonToken: 'attack_missed',
            refusalText: `Your last attack missed ${lastAttack.targetName}. ${optName} triggers only when you hit a target with an attack roll and deal damage to it.`,
        });
    }
    if ((lastAttack.totalDamage || 0) <= 0) {
        return attackerHitRefusal({
            campaignName,
            playerStats,
            optName,
            automation,
            reasonToken: 'no_damage_dealt',
            refusalText: `${optName} requires your attack to deal damage. No damage was dealt to ${lastAttack.targetName}.`,
        });
    }
    return null;
}

// Shared Frost's Chill trigger gate (direct handler).
// Returns a refusal popup, or null when the trigger is valid.
export function frostsChillAttackerGate(optName, automation, playerStats, lastAttack, campaignName) {
    return attackerRollGate(optName, automation, playerStats, lastAttack, campaignName);
}

// Shared Storm's Thunder trigger gate (direct handler).
// Returns a refusal popup, or null when the trigger is valid.
//
// W13=A (unlogged-refusal residue part iv-d): same divergence class as the fixed
// attackerRollGate (iv-c) and stonesEnduranceDamageGate above — the four trigger
// gates below were popup-only while the sibling stormsThunderRangeRefusal (and
// this file's attackerHitRefusal) log. Press lane: the Actions-panel chip is
// always clickable and the production caller (giantAncestryTraits
// handleStormsThunderDirect) threads campaignName; the refusal popup is the
// terminal surface (the CLA-337 60-ft
// range gate and the use spend are downstream), so each gate DENIES the press
// with nothing spent = Face-D. All four now route through the file's OWN
// attackerHitRefusal helper — automationType stays 'storms_thunder_refused'
// (the optName slug, identical to the range sibling's) and the popup text is
// byte-identical. Tokens: no_recent_attack / not_target_of_last_attack /
// no_damage_dealt REUSED (the stonesEnduranceDamageGate adjudications above —
// byte-identical gate semantics) · no_attacker MINTED: this gate's semantics
// are "the last attack record lacks attackerName" (the attacker cannot be
// identified, so the downstream range gate cannot run) — grep-proven no fleet
// twin (no_recent_attack names a MISSING record; a record exists here ·
// no_armed_target names a missing TARGET; this gate checks the attacker field —
// the popup's "requires a target" copy is a pre-existing authored conflation,
// left byte-identical per the behavior-neutral law).
export function stormsThunderTargetGate(optName, automation, playerStats, lastAttack, campaignName) {
    if (!lastAttack?.attackEvent) {
        return attackerHitRefusal({
            campaignName,
            playerStats,
            optName,
            automation,
            reasonToken: 'no_recent_attack',
            refusalText: `${optName} requires a recent attack where you were the target and took damage.`,
        });
    }
    if (lastAttack.targetName !== playerStats.name) {
        return attackerHitRefusal({
            campaignName,
            playerStats,
            optName,
            automation,
            reasonToken: 'not_target_of_last_attack',
            refusalText: `${optName} can only be used when you were the target of the attack and took damage.`,
        });
    }
    const totalDamage = lastAttack.totalDamage || 0;
    if (totalDamage <= 0) {
        return attackerHitRefusal({
            campaignName,
            playerStats,
            optName,
            automation,
            reasonToken: 'no_damage_dealt',
            refusalText: `${optName} requires that you took damage from the attack. No damage was dealt.`,
        });
    }
    if (!lastAttack.attackerName) {
        return attackerHitRefusal({
            campaignName,
            playerStats,
            optName,
            automation,
            reasonToken: 'no_attacker',
            refusalText: `${optName} requires a target. No attacker found from the last attack.`,
        });
    }
    return null;
}
