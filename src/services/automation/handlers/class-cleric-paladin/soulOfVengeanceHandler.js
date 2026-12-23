import { getRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { findLastAttack } from '../../common/damageRollback.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';
import { MELEE_REACH_FEET } from '../../../combat/baseCombatActions.js';

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;
    const playerName = playerStats.name;
    const featureName = action.name || 'Soul of Vengeance';

    // Check if Vow of Enmity is active
    const vowTarget = getRuntimeValue(playerName, 'vowOfEnmityTarget', campaignName);

    if (!vowTarget) {
        // S256 (Class D refusal-row family, #1292 follow-on): Face-D — the
        // reaction press is denied by a missing prerequisite BEFORE the
        // counterattack dispatch/ability_use below (nothing spent). Token
        // 'vow_not_active' MINTED — no fleet token names the missing-prerequisite
        // blocker generically; 'illusion_not_active' (tempTeleportHandler.js:112)
        // is the X_not_active naming twin (concept-specific, not feature-name).
        // Row before the unchanged popup, why rides the popup copy
        // first-letter-lowercased (the S253 idiom below).
        const refusalText = `${featureName} — Vow of Enmity is not active.`;
        logFeatureRefusal(campaignName, { featureName, characterName: playerName, reason: 'vow_not_active', why: refusalText.charAt(0).toLowerCase() + refusalText.slice(1) });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: featureName,
                automationType: auto.type,
                description: refusalText,
                automation: auto,
            },
        };
    }

    // Check lastAttack — did the Vow of Enmity target attack someone?
    const { attackEvent, attackerName } = await findLastAttack(campaignName);

    // #803 rollType gate (owner ruling 2026-12-19 :1119 BATCH 2): Soul of Vengeance
    // is an ATTACK-ONLY lane — 2014 "when a creature under the effect of your Vow of
    // Enmity makes an attack" + 2024 "immediately after a creature under Vow of
    // Enmity hits or misses with an attack". The save lane stamps attackerName
    // (saveProcessing stampPlayerSaveLastAttack), so without the discriminator a vow
    // target's own save/spell/check stamp could fire the counterattack. A non-attack
    // stamp or a missing rollType is refused — fail-closed, #689 canonical shape.
    if (!attackEvent || attackEvent.rollType !== 'attack' || !attackerName) {
        // S253 (Class D refusal-row family, #1289 follow-on): terminal denial of
        // the reaction press — Face-D, the prerequisite is refused BEFORE the
        // counterattack dispatch/ability_use below (nothing spent). Compound
        // gate: missing record AND #803 non-attack stamp share the one refusal
        // face. Token 'no_recent_attack' REUSED (reactionDebuffHandler.js:577 —
        // the identical compound gate + token adjudication; psionicStrikeHandler.js:82
        // / interceptionHandler.js:31 fleet twins). Row before the unchanged
        // popup, why rides the popup copy first-letter-lowercased (the
        // damageReductionHandler refuse() idiom).
        const refusalText = `${featureName} — No recent attack found. This reaction must be used when a creature under Vow of Enmity makes an attack.`;
        logFeatureRefusal(campaignName, { featureName, characterName: playerName, reason: 'no_recent_attack', why: refusalText.charAt(0).toLowerCase() + refusalText.slice(1) });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: featureName,
                automationType: auto.type,
                description: refusalText,
                automation: auto,
            },
        };
    }

    if (attackerName !== vowTarget) {
        // S256: Face-D, same press lane. Token 'attacker_not_vow_target' MINTED
        // — no fleet token names the wrong-attacker blocker: 'not_your_attack'
        // (psionicStrikeHandler.js:86) is the ATTACKER≠holder check and would
        // MISDESCRIBE this face (the attacker may BE the holder — the blocker is
        // attacker ≠ the Vow target). why rides the popup copy
        // first-letter-lowercased.
        const refusalText = `${featureName} — The last attacker (${attackerName}) is not your Vow of Enmity target (${vowTarget}).`;
        logFeatureRefusal(campaignName, { featureName, characterName: playerName, reason: 'attacker_not_vow_target', why: refusalText.charAt(0).toLowerCase() + refusalText.slice(1) });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: featureName,
                automationType: auto.type,
                description: refusalText,
                automation: auto,
            },
        };
    }

    // Get the Paladin's main melee weapon for the counterattack
    const meleeAttacks = (playerStats.attacks || []).filter(
        a => a.type === 'Action' && a.range === MELEE_REACH_FEET
    );
    const attack = meleeAttacks.length > 0 ? meleeAttacks[0] : (playerStats.attacks || [])[0];

    if (!attack) {
        // S256: Face-D — the counterattack dispatch/ability_use below never runs
        // (nothing spent). Token 'no_melee_attack_available' REUSED
        // (reactionDamageHandler.js:1151 — the fleet no-melee-attack twin).
        // why rides the popup copy first-letter-lowercased.
        const refusalText = `${featureName}: No melee attack available for the counterattack.`;
        logFeatureRefusal(campaignName, { featureName, characterName: playerName, reason: 'no_melee_attack_available', why: refusalText.charAt(0).toLowerCase() + refusalText.slice(1) });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: featureName,
                automationType: auto.type,
                description: refusalText,
                automation: auto,
            },
        };
    }

    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: featureName,
        description: `${playerName} used ${featureName} to make a counterattack against ${vowTarget} after they attacked.`,
        targetName: vowTarget,
    }).catch((e) => { console.error(`[${featureName}] Error:`, e); });

    return {
        type: 'attack_roll',
        payload: {
            attack,
            targetName: vowTarget,
            sourceName: featureName,
        },
    };
}
