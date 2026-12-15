import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';

const LARGE_FORM_KEY = 'largeFormActive';

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;
    const playerName = playerStats.name;

    // Check level 5 gate
    if (playerStats.level < 5) {
        // W13=A refusal row (popup kept): 'insufficient_level' — the fleet
        // level-gate token (celestialRevelationHandler precedent); the sibling
        // long-rest-latch gate below carries long_rest_latched. Before any
        // activation write — "Nothing spent." honest.
        logFeatureRefusal(campaignName, {
            featureName: action.name,
            characterName: playerName,
            reason: 'insufficient_level',
            why: 'requires character level 5.',
        });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                automationType: auto.type,
                description: 'Large Form requires character level 5.',
                automation: auto,
            },
        };
    }

    // Check if already active
    const isActive = getRuntimeValue(playerName, LARGE_FORM_KEY, campaignName);
    if (isActive) {
        // Toggle off
        const stored = getRuntimeValue(playerName, 'activeBuffs', campaignName);
        const activeBuffs = Array.isArray(stored) ? stored : [];
        const newBuffs = activeBuffs.filter(b => b.name !== action.name);
        await setRuntimeValue(playerName, 'activeBuffs', newBuffs, campaignName);
        await setRuntimeValue(playerName, LARGE_FORM_KEY, false, campaignName);
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                automationType: auto.type,
                description: `${action.name} ended.`,
                automation: auto,
            },
        };
    }

    // Check long rest
    const alreadyUsed = getRuntimeValue(playerName, LARGE_FORM_KEY + '_restUsed', campaignName);
    if (alreadyUsed) {
        // W13=A refusal row (popup kept): 'long_rest_latched' — the boolean
        // once-per-LR latch (token family: healer_kit_latched); why mirrors
        // the popup. Before the activation writes — "Nothing spent." honest.
        logFeatureRefusal(campaignName, {
            featureName: action.name,
            characterName: playerName,
            reason: 'long_rest_latched',
            why: 'already used since the last Long Rest.',
        });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                automationType: auto.type,
                description: 'Large Form has been used and cannot be used again until a Long Rest.',
                automation: auto,
            },
        };
    }

    // Activate
    await setRuntimeValue(playerName, LARGE_FORM_KEY, true, campaignName);
    await setRuntimeValue(playerName, LARGE_FORM_KEY + '_restUsed', true, campaignName);

    // Add buff to activeBuffs
    const storedBuffs = getRuntimeValue(playerName, 'activeBuffs', campaignName);
    const activeBuffList = Array.isArray(storedBuffs) ? storedBuffs : [];
    const buffEntry = {
        name: action.name,
        effect: 'large_form',
        duration: auto.duration || '10_minutes',
        hasAutomation: true,
    };
    const newBuffs = activeBuffList.some(b => b.name === action.name)
        ? activeBuffList
        : [...activeBuffList, buffEntry];
    await setRuntimeValue(playerName, 'activeBuffs', newBuffs, campaignName);

    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: action.name,
        description: `${playerName} activated Large Form! Size changes to Large, Speed increases by 10 feet, Advantage on Strength checks for 10 minutes.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[largeForm] Error:", e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: auto.type,
            description: `${action.name} activated! Size changes to Large, Speed increases by 10 feet, Advantage on Strength checks for 10 minutes.`,
            automation: auto,
        },
    };
}
