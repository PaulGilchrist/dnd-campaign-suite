import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';

export async function handle(action, playerStats, campaignName, _mapName) {
    const classLevel = (playerStats.class?.class_levels || []).find(cl => cl.level === playerStats.level);
    const rageCount = classLevel?.rages || 0;

    if (rageCount <= 0) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${action.name}: No rage uses available at this level.`,
                automation: action.automation,
            },
        };
    }

    const storedRage = getRuntimeValue(playerStats.name, 'ragePoints', campaignName);
    const currentRage = Number(storedRage ?? rageCount);
    // Validate-first guard (fixpass⚠#361 NaN-GATE family PART 2(3) idiom,
    // zealousPresenceHandler.js:76 / saveAttackHandler.js:266 rage-point
    // templates; fixpass#842 census NaN-GATE TIER-2 FENCE M lane 11): a
    // corrupt stored ragePoints bucket coerces to NaN through Number(), and
    // `NaN >= rageCount` is FALSE — the max gate below would PASS and grant a
    // free once-per-long-rest restore (the finite rageCount write self-heals
    // the store, but the restore face is the fabrication this kills). BARE
    // form: the default leg is class-level data (class_levels[].rages || 0,
    // provably finite canon), so non-finite comes from a corrupt stored
    // bucket or corrupt class data — both fail closed here. Refuse loudly
    // naming the defect, ZERO writes (neither the ragePoints restore nor the
    // persistentRageUsed stamp runs), no refusal-log row (a corrupt store is
    // NOT a uses row). Finiteness, not typeof.
    if (!Number.isFinite(currentRage)) {
        console.error('[persistentRageHandler] Refusing rage-point restore — stored ragePoints is not a finite number:', playerStats.name, storedRage);
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${action.name} could not be used — its stored ragePoints counter is invalid. Nothing was spent.`,
                automation: action.automation,
            },
        };
    }
    if (currentRage >= rageCount) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${action.name}: Rage points already at maximum (${currentRage}/${rageCount}).`,
                automation: action.automation,
            },
        };
    }

    const usedKey = 'persistentRageUsed';
    const alreadyUsed = getRuntimeValue(playerStats.name, usedKey, campaignName) === true;
    if (alreadyUsed) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${action.name}: Already used. Requires a Long Rest to reset.`,
                automation: action.automation,
            },
        };
    }

    await setRuntimeValue(playerStats.name, 'ragePoints', rageCount, campaignName);
    await setRuntimeValue(playerStats.name, usedKey, true, campaignName);

    const logEntry = {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: action.name,
        description: `${playerStats.name} used ${action.name} to restore all rage points (${currentRage} -> ${rageCount}). This feature requires a Long Rest to reset.`,
    };
    await addEntry(campaignName, logEntry).catch((e) => { console.error("[persistentRageHandler:log-error]", e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `Rage points restored to ${rageCount}/${rageCount}.`,
            automation: action.automation,
        },
    };
}
