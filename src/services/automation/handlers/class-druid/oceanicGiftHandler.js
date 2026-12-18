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

    // Validate-first guard (fixpass⚠#573 follow-on — NaN-GATE family, HANDLE-seam
    // mirror of this file's confirm-seam gate above; sibling handle-seam canon:
    // the siblings DO gate their handle reads — naturesSanctuaryHandler.js:62-83
    // (same `?? maxWS` read gated INSIDE handle() itself, refusing to arm the
    // resistance write or open the modal on a corrupt bucket),
    // wrathOfTheSeaHandler.js:70-81 and starryFormHandler.js:88-100 (#360
    // precedent), both on handle()'s call path). A non-numeric wildShapeUses
    // bucket coerces to NaN through Number(), and `NaN < cost` is FALSE — the
    // cost check below would PASS and the modal would open with
    // `availableUses: NaN` (a DISPLAY leak; the confirm write-lane choke point
    // is gated #573, so no corrupt WRITE can land). The `?? maxWS` default leg
    // is provably finite (wild_shape || 0, coerced), so non-finite can ONLY be
    // a corrupt stored bucket. Refuse loudly with this seam's own cost-gate
    // popup, ZERO writes, NO refusal-log row (a corrupt store is NOT a
    // uses-exhausted row). Finiteness, not typeof.
    if (!Number.isFinite(currentWS)) {
        console.error('[oceanicGiftHandler] Refusing activation — stored wildShapeUses is not a finite number:', playerName);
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
    // run2#2449 face (a): the confirm seam reads `?? maxWS` — the sibling canon
    // (this file's handle seam above, wrathOfTheSeaHandler.js:59,
    // naturesSanctuaryHandler.js:223, wildShapeCreatureBuilder.js:103).
    // getRuntimeValue returns null for BOTH an unset key (no lane stamps an
    // initial wildShapeUses — computeTrackedResources seeds only the
    // _trackedResources mirror) and a rest re-arm (restRules-shortRest.js nulls
    // SHORT_REST_RESOURCES): the old `?? 0` spent both from 0 into -1 while the
    // handle gate had just passed on maxWS.
    const maxWS = resolveMaxWildShapeUses(playerStats);
    const currentWS = Number(getRuntimeValue(playerName, 'wildShapeUses', campaignName) ?? maxWS);

    // Validate-first guard (fixpass⚠#361 NaN-GATE family PART 2(3) idiom,
    // naturesSanctuaryHandler.js:232 / wrathOfTheSeaHandler.js:70 templates —
    // same wildShapeUses shape at the confirm WRITE-LANE choke point): a
    // non-numeric wildShapeUses bucket coerces to NaN through Number(), and
    // `NaN < cost` is FALSE — the cost check below would PASS and the spend
    // would write NaN−cost (plus the ally wrath keys behind it). The `?? maxWS`
    // default leg is provably finite (wild_shape || 0, coerced), so non-finite
    // can ONLY be a corrupt stored bucket. Refuse loudly with this seam's own
    // cost-gate popup, ZERO writes, NO refusal-log row (a corrupt store is NOT
    // a uses-exhausted row). Finiteness, not typeof.
    if (!Number.isFinite(currentWS)) {
        console.error('[oceanicGiftHandler] Refusing Wild Shape spend — stored wildShapeUses is not a finite number:', playerName);
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${action.name}: Not enough Wild Shape uses remaining. ${cost} use${cost > 1 ? 's' : ''} required.`,
                automation: action.automation,
            },
        };
    }

    // run2#2449 face (b): BOTH variants re-check cost here — only the double
    // variant used to, so a counter dropping between handle and confirm (a
    // concurrent spend lane on this character's key, e.g. Wild Shape on another
    // tab) let the single variant spend into negatives. The check and the
    // pluralization mirror the handle seam (the cost-1 face is newly reachable).
    // Settle law (#519): the awaits below can never reject — setRuntimeValue's
    // character-key branch is a synchronous local-store write plus a
    // fire-and-forget fetch with an internal catch returning undefined
    // (useRuntimeState.js), and the addEntry awaits carry in-place .catch — so
    // the spend lands before any yield and no partial-spend window exists.
    if (currentWS < cost) {
        // W13=A refusal row (popup kept): oceanic_gift_refused at the confirm seam.
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerName, reason: 'not_enough_wild_shape_uses', why: `not enough Wild Shape uses remaining (${cost} use${cost > 1 ? 's' : ''} required).` });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${action.name}: Not enough Wild Shape uses remaining. ${cost} use${cost > 1 ? 's' : ''} required.`,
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
