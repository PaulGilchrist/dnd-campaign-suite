import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';
import { loadCombatSummary } from '../../../encounters/combatData.js';
import { buildSaveDc } from '../../common/savePrompt.js';

const OCEANIC_GIFT_ALLIES_KEY = 'oceanicGiftAllies';

function resolveMaxWildShapeUses(playerStats) {
    const levels = ((playerStats.class || {}).class_levels || []);
    const levelEntry = levels.find(cl => cl.level === playerStats.level);
    return (levelEntry ? levelEntry.wild_shape : 0) || 0;
}

function resolveAbilityBonus(playerStats, abilityName, fallback) {
    const ability = (playerStats.abilities || []).find(a => a.name === abilityName);
    return (ability ? ability.bonus : fallback) || fallback;
}

function selectAllyCreatures(combatSummary, playerName) {
    const creatures = (combatSummary || {}).creatures;
    if (!creatures) return [];
    return creatures.filter(c => c.name !== playerName && c.type === 'player');
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;
    const playerName = playerStats.name;

    const maxWS = resolveMaxWildShapeUses(playerStats);
    const currentWS = Number(getRuntimeValue(playerName, 'wildShapeUses', campaignName) ?? maxWS);
    const doubleEmanation = !!auto?.doubleEmanation;
    const cost = doubleEmanation ? 2 : 1;

    if (currentWS < cost) {
        // W13=A refusal row (popup kept): oceanic_gift_refused, zero spend.
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerName, reason: 'not_enough_wild_shape_uses', why: `not enough Wild Shape uses remaining (${cost} use${cost > 1 ? 's' : ''} required).` });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${action.name}: Not enough Wild Shape uses remaining. ${cost} use${cost > 1 ? 's' : ''} required.`,
                automation: auto,
            },
        };
    }

    const combatSummary = await loadCombatSummary(campaignName);
    const allyTargets = selectAllyCreatures(combatSummary, playerName);

    const spellSaveDc = buildSaveDc(auto, playerStats);

    return {
        type: 'modal',
        modalName: 'oceanicGiftTarget',
        payload: {
            action,
            playerStats,
            campaignName,
            creatureTargets: allyTargets,
            spellSaveDc,
            wisMod: resolveAbilityBonus(playerStats, 'Wisdom', 1),
            doubleEmanation,
            cost,
            availableUses: currentWS,
        },
    };
}

export async function confirmOceanicGift({ action, playerStats, campaignName, selectedAllyName, spellSaveDc, wisMod, doubleEmanation }) {
    const playerName = playerStats.name;
    const cost = doubleEmanation ? 2 : 1;
    const currentWS = Number(getRuntimeValue(playerName, 'wildShapeUses', campaignName) ?? 0);

    if (doubleEmanation && currentWS < cost) {
        // W13=A refusal row (popup kept): oceanic_gift_refused at the confirm seam.
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerName, reason: 'not_enough_wild_shape_uses', why: `not enough Wild Shape uses remaining (${cost} uses required).` });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${action.name}: Not enough Wild Shape uses remaining. ${cost} uses required.`,
                automation: action.automation,
            },
        };
    }

    await setRuntimeValue(playerName, 'wildShapeUses', currentWS - cost, campaignName);

    if (selectedAllyName) {
        await setRuntimeValue(selectedAllyName, 'wrathOfTheSeaActive', true, campaignName);
        await setRuntimeValue(selectedAllyName, 'wrathOfTheSeaDc', spellSaveDc, campaignName);
        await setRuntimeValue(selectedAllyName, 'wrathOfTheSeaWisMod', wisMod, campaignName);
        await setRuntimeValue(selectedAllyName, 'wrathOfTheSeaSource', playerName, campaignName);

        await addEntry(campaignName, {
            type: 'ability_use',
            characterName: playerName,
            abilityName: action.name,
            description: `${playerName} used ${action.name} to grant Wrath of the Sea to ${selectedAllyName}.`,
            timestamp: Date.now(),
        }).catch((e) => { console.error("[oceanicGiftHandler:log-error]", e); });
    }

    if (doubleEmanation) {
        await setRuntimeValue(playerName, 'wrathOfTheSeaActive', true, campaignName);
        await setRuntimeValue(playerName, 'wrathOfTheSeaDc', spellSaveDc, campaignName);
        await setRuntimeValue(playerName, 'wrathOfTheSeaWisMod', wisMod, campaignName);

        await addEntry(campaignName, {
            type: 'ability_use',
            characterName: playerName,
            abilityName: action.name,
            description: `${playerName} manifested Wrath of the Sea around both themselves and ${selectedAllyName}.`,
            timestamp: Date.now(),
        }).catch((e) => { console.error("[oceanicGiftHandler:log-error]", e); });
    }

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: action.automation?.type,
            description: selectedAllyName
                ? `${action.name} — Wrath of the Sea granted to ${selectedAllyName}. ${doubleEmanation ? 'You also gain the Emanation.' : ''}`
                : `${action.name} skipped.`,
            automation: action.automation,
        },
    };
}

export function clearOceanicGiftAllies(playerName, campaignName) {
    setRuntimeValue(playerName, OCEANIC_GIFT_ALLIES_KEY, null, campaignName);
}
