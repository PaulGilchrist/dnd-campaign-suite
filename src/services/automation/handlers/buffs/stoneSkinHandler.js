import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { addConcentration } from '../../../combat/concentration/concentrationService.js';
import { addEntry } from '../../../ui/logService.js';
import { getCombatSummary } from '../../../encounters/combatData.js';
import { clauseDurationClock } from '../../../rules/effects/zoneDurationClock.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';

const STONE_SKIN_KEY = 'stoneSkinDamageTypes';

// Class A #1089 (the #1082 duration sibling — wardingBondHandler
// resolveWardingBondDuration / refuseMissingWardingBondDuration idiom, VERBATIM
// shape): the validated duration face (null = corrupt/missing — the caller
// refuses loudly, never fabricates). The 2024 'Stone Skin' disk row authors
// 'Concentration, up to 1 hour' on its automation, and the gate+confirm lane
// (useCustomHandlers handleStoneSkinConfirm — the ONLY production dispatch)
// now reads that byte off the row instead of hardcoding it. The retired
// `|| 'Concentration, up to 1 hour'` tail is DELETED — a row without a
// duration is corrupt and refuses. (The damageTypes fallback below is a
// SEPARATE unfiled face — out of this pass's scope.)
function resolveStoneSkinDuration(auto) {
    const duration = auto?.duration;
    return typeof duration === 'string' && duration.trim() !== '' ? duration : null;
}

// §45-hoist: the missing-duration refusal (validate-first guard + loud
// console.error + logFeatureRefusal + popup, ZERO writes) — the #1062 idiom
// (refuseMissingAidDuration twin). Returns the refusal popup for the caller.
function refuseMissingStoneSkinDuration(action, playerStats, campaignName) {
    console.error('[stoneSkinHandler] Spell row carries no duration — refusing the apply with zero writes (never fabricate):', action);
    logFeatureRefusal(campaignName, {
        featureName: action.name,
        characterName: playerStats.name,
        reason: 'duration_missing',
        why: "the spell row's duration could not be resolved",
    });
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `${action.name} refused: the spell row's duration could not be resolved. Nothing spent.`,
        },
    };
}

export async function applyStoneSkin(action, playerStats, campaignName, targetName) {
    if (!targetName) {
        return null;
    }

    const auto = action.automation || {};
    // Class A #1089: validate-first — a corrupt/missing duration refuses here
    // (loud + refusal row + popup, zero writes), so the retired fabricated
    // 'Concentration, up to 1 hour' never launders onto the buff row or the
    // backstop clock (the #1082 idiom).
    const duration = resolveStoneSkinDuration(auto);
    if (!duration) return refuseMissingStoneSkinDuration(action, playerStats, campaignName);
    const damageTypes = auto.damageTypes || ['Bludgeoning', 'Piercing', 'Slashing'];

    const stored = getRuntimeValue(targetName, 'activeBuffs', campaignName);
    const activeBuffs = Array.isArray(stored) ? stored : [];
    const existingBuff = activeBuffs.find(b => b.name === action.name);

    const newBuff = {
        name: action.name,
        effect: 'damage_resistance',
        duration,
        resistanceTypes: damageTypes,
        sourceCharacter: playerStats.name,
    };

    let newBuffs;
    if (existingBuff) {
        newBuffs = activeBuffs.filter(b => b.name !== action.name);
        newBuffs.push(newBuff);
    } else {
        newBuffs = [...activeBuffs, newBuff];
    }

    setRuntimeValue(targetName, 'activeBuffs', newBuffs, campaignName);
    setRuntimeValue(targetName, STONE_SKIN_KEY, damageTypes, campaignName);

    // G2 fix (owner ruling 2026-11-29 D1=B — fix#32-Hex BACKSTOP clock): the
    // authored `duration` literal above (5e 'Up to 1 hour' / 2024
    // 'Concentration, up to 1 hour', both concentration:true) is PARSED by the
    // canonical law parser at 1 round = 6 seconds ⇒ {rounds:600, until:'rest'}.
    // BACKSTOP ONLY — CONCENTRATION remains the primary ender
    // (clearPendingExpirations, concentrationService.js:289, untouched); first
    // seam wins (a new initiative roll must never drain this hour-scale clock).
    addExpiration({ attackerName: playerStats.name, targetName, effects: [
        { type: 'remove_active_buff', buffName: action.name }
    ], campaignName, ...clauseDurationClock(duration) });

    const spellSaveDc = playerStats.spellAbilities?.saveDc || 8 + playerStats.proficiency;
    const combatSummary = getCombatSummary(campaignName);
    addConcentration(combatSummary, playerStats.name, 'Stone Skin', spellSaveDc, targetName);

    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: action.name,
        description: `${playerStats.name} cast ${action.name} on ${targetName}. Target has Resistance to Bludgeoning, Piercing, and Slashing damage.`,
        targetName,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[stoneSkinHandler] Error:", e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: auto.type,
            description: `${action.name} applied to ${targetName}. They now have Resistance to Bludgeoning, Piercing, and Slashing damage.`,
            automation: auto,
        },
    };
}

export function getStoneSkinDamageTypes(playerName, campaignName) {
    return getRuntimeValue(playerName, STONE_SKIN_KEY, campaignName);
}
