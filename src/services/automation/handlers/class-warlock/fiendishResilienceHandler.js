import { setChosenRuntimeValue, getChosenRuntimeValue } from '../../common/choiceStorage.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';

// Class A #1168 (S68 — the chooser-menu fabrication tail, the #1125[d]/#1131-face-1
// family): the validated chooser option set (null = corrupt/missing — the caller
// refuses loudly, never fabricates a choice; the #1125/#1131/#1153 validator shape
// VERBATIM). Census at current bytes: the Fiendish Resilience disk rows (BOTH
// rulesets — 5e classes.json lv10 Fiend patron feature + 2024 classes.json same)
// author damageTypes with the full 12-type list on the damage_type_choice
// automation, so a row without a usable face is CORRUPT-ONLY: the retired
// `|| DAMAGE_TYPES` tail FABRICATED the chooser's option set (a book-true literal
// is still a fabrication — the Death Ward lesson). Note the retired `||` never
// caught an EMPTY array ([] is truthy) — this validator does (length === 0 refuses).
function resolveFiendishResilienceDamageTypes(auto) {
    const damageTypes = auto?.damageTypes;
    if (!Array.isArray(damageTypes) || damageTypes.length === 0) return null;
    return damageTypes.every(t => typeof t === 'string' && t.trim() !== '') ? damageTypes : null;
}

// W13-A data-hole shape (owner ruling 2026-12-29 — class-C fleet alignment):
// the disk rows author the full 12-type list in BOTH editions (census above),
// so a corrupt row is a DEVELOPER data-hole, not a rules refusal —
// console-only: loud console.error + honest popup, NO campaign-log row, zero
// writes (refusalLog.js:7-8; the 'damage_types_missing' machine token retired
// with the row, and the logFeatureRefusal import went dead with this last
// consumer — Class E). playerStats/campaignName were the row's only consumers
// — dropped with it.
function refuseMissingFiendishResilienceDamageTypes(action) {
    console.error('[fiendishResilienceHandler] Feature row carries no usable damageTypes — refusing the chooser with zero writes (never fabricate a choice):', action);
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `${action.name} refused: the feature row's damageTypes could not be resolved. Nothing spent.`,
        },
    };
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;
    const name = action.name;

    // Class A #1168 (S68) + W13-A class-C alignment (owner ruling 2026-12-29):
    // validate-first — a corrupt/missing damageTypes face refuses here (loud +
    // console-only popup, ZERO writes, NO refusal row) BEFORE the rest-latch
    // and the chosenType branch: a row that cannot offer a chooser must not
    // report a stored choice or a rest state for it (the chosenType ability_use
    // row is a write the refusal precedes).
    const damageTypes = resolveFiendishResilienceDamageTypes(auto);
    if (!damageTypes) return refuseMissingFiendishResilienceDamageTypes(action);

    const chosenType = getChosenRuntimeValue(playerStats, name, 'chosenType', campaignName);
    const hasUsedThisRest = getRuntimeValue(playerStats.name, '_fiendishResilienceUsed');

    if (hasUsedThisRest) {
        addEntry(campaignName, {
            type: 'automation',
            automationType: 'fiendish_resilience_refused',
            characterName: playerStats.name,
            description: `${name} has already been chosen since your last rest. Finish a short or long rest to choose again.`,
        }).catch(e => {
                            console.error(`[automation] Failed to log entry:`, e);
                            throw e;
        })

        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name,
                description: `${name} has already been chosen since your last rest. Finish a short or long rest to choose again.`,
                automation: auto,
            },
        };
    }

    if (chosenType) {
        addEntry(campaignName, {
            type: 'ability_use',
            characterName: playerStats.name,
            abilityName: name,
            description: `${name} — damage type is ${chosenType}`,
        }).catch(e => {
                            console.error(`[automation] Failed to log entry:`, e);
                            throw e;
        })

        return {
            type: 'modal',
            modalName: 'fiendishResilience',
            payload: {
                action,
                playerStats,
                campaignName,
                damageTypes,
                existingType: chosenType,
            },
        };
    }

    return {
        type: 'modal',
        modalName: 'fiendishResilience',
        payload: {
            action,
            playerStats,
            campaignName,
            damageTypes,
        },
    };
}

export async function applyTypeChoice(action, playerStats, campaignName, chosenType) {
    const auto = action.automation;
    const name = action.name;

    // Class A #1168 (S68): validate-first on the apply lane — the #1153
    // post-spend reference shape (loud console.error + honest popup carrying NO
    // spend claim + ZERO writes; no logFeatureRefusal — the W13=A header keeps
    // developer-only data-hole guards console-loud, and this face is a corrupt
    // row, not a rules-blocked press).
    const validTypes = resolveFiendishResilienceDamageTypes(auto);
    if (!validTypes) {
        console.error('[fiendishResilienceHandler] Automation carries no usable damageTypes — refusing the choice with zero writes (never fabricate):', action);
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name,
                description: `${name} refused: the feature row's damageTypes could not be resolved — zero writes.`,
            },
        };
    }

    if (!validTypes.includes(chosenType)) {
        return null;
    }

    const existingType = getChosenRuntimeValue(playerStats, name, 'chosenType', campaignName);
    const isChange = existingType && existingType !== chosenType;

    setChosenRuntimeValue(playerStats, name, chosenType, 'chosenType', campaignName);
    setRuntimeValue(playerStats.name, '_fiendishResilienceUsed', true, campaignName);

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: name,
        description: `${name} — damage type ${isChange ? 'changed to' : 'set to'} ${chosenType}`,
    }).catch(e => {
                        console.error(`[automation] Failed to log entry:`, e);
                        throw e;
    })

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name,
            automationType: auto.type,
            description: `${name}: ${chosenType} selected. You gain resistance to ${chosenType} damage.`,
            automation: auto,
        },
    };
}
