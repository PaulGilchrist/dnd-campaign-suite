import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { addConcentration } from '../../../combat/concentration/concentrationService.js';
import { addEntry } from '../../../ui/logService.js';
import { getCombatSummary } from '../../../encounters/combatData.js';
import { clauseCombatScopedDuration } from '../../../rules/effects/zoneDurationClock.js';

const STONE_SKIN_KEY = 'stoneSkinDamageTypes';

export async function applyStoneSkin(action, playerStats, campaignName, targetName) {
    if (!targetName) {
        return null;
    }

    const auto = action.automation || {};
    const duration = auto.duration || 'Concentration, up to 1 hour';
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
    ], campaignName, ...clauseCombatScopedDuration(duration) });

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

export function isStoneSkinActive(playerName, campaignName) {
    const stored = getRuntimeValue(playerName, 'activeBuffs', campaignName);
    const activeBuffs = Array.isArray(stored) ? stored : [];
    return activeBuffs.some(b => b.name === 'Stone Skin' && b.effect === 'damage_resistance');
}

export function getStoneSkinDamageTypes(playerName, campaignName) {
    return getRuntimeValue(playerName, STONE_SKIN_KEY, campaignName);
}
