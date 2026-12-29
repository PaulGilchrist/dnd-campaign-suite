import { setChosenRuntimeValue, getChosenRuntimeValue } from '../../common/choiceStorage.js';
import { addEntry } from '../../../ui/logService.js';
import { handle as handleFiendishResilience, applyTypeChoice as applyFiendishResilience } from '../class-warlock/fiendishResilienceHandler.js';

// Class A #1168 (S68 — the chooser-menu fabrication tail, the #1125[d]/#1131-face-1
// family): the validated chooser option set (null = corrupt/missing — the caller
// refuses loudly, never fabricates a choice; the #1125/#1131/#1153 validator shape
// VERBATIM). Census at current bytes: the Elemental Affinity disk rows (BOTH
// rulesets — 5e classes.json lv6 Draconic Sorcery + 2024 classes.json same) AND
// the 2024 Elemental Adept feat row (2024/feats.json 'Energy Mastery' — the
// elemental_adept effect branch's feeding row) author damageTypes on the
// damage_type_choice automation (EA: Acid/Cold/Fire/Lightning/Poison; Adept:
// Acid/Cold/Fire/Lightning/Thunder), so a row without a usable face is
// CORRUPT-ONLY: the retired `|| DAMAGE_TYPES` tail FABRICATED the chooser's option
// set (a book-true literal is still a fabrication — the Death Ward lesson). The
// `action.damageTypes` FIRST leg is KEPT as an authored READ source (the lane may
// author action-level damageTypes; census found no production site constructing
// it — executeHandler passes the raw feature row); only the fabricated tail dies.
// Note the retired `||` never caught an EMPTY array ([] is truthy) — this
// validator does (length === 0 refuses).
function resolveElementalAffinityDamageTypes(action) {
    const damageTypes = action.damageTypes || action.automation?.damageTypes;
    if (!Array.isArray(damageTypes) || damageTypes.length === 0) return null;
    return damageTypes.every(t => typeof t === 'string' && t.trim() !== '') ? damageTypes : null;
}

// W13-A data-hole shape (owner ruling 2026-12-29 — class-C fleet alignment):
// the disk rows author the face in BOTH editions (+ the 2024 Elemental Adept
// feat row — census above), so a corrupt row is a DEVELOPER data-hole, not a
// rules refusal — console-only: loud console.error + honest popup, NO
// campaign-log row, zero writes (refusalLog.js:7-8; the 'damage_types_missing'
// machine token retired with the row, and the logFeatureRefusal import went
// dead with this last consumer — Class E). playerStats/campaignName were the
// row's only consumers — dropped with it.
function refuseMissingElementalAffinityDamageTypes(action) {
    console.error('[elementalAffinityHandler] Feature row carries no usable damageTypes — refusing the chooser with zero writes (never fabricate a choice):', action);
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
    const name = action.name;

    // Fiendish Resilience has its own handler with long rest tracking
    if (name === 'Fiendish Resilience') {
        return handleFiendishResilience(action, playerStats, campaignName, _mapName);
    }

    // Class A #1168 (S68) + W13-A class-C alignment (owner ruling 2026-12-29):
    // validate-first — a corrupt/missing damageTypes face refuses here (loud +
    // console-only popup, ZERO writes, NO refusal row), before the chosenType
    // read/log: a row that cannot offer a chooser must not report a stored
    // choice for it.
    const damageTypes = resolveElementalAffinityDamageTypes(action);
    if (!damageTypes) return refuseMissingElementalAffinityDamageTypes(action);

    // Check if a damage type has already been chosen
    const chosenType = getChosenRuntimeValue(playerStats, name, 'chosenType', campaignName);

    if (chosenType) {
        addEntry(campaignName, {
            type: 'ability_use',
            characterName: playerStats.name,
            abilityName: name,
            description: `${name} — damage type is ${chosenType}`,
        }).catch((e) => { console.error("[elementalAffinityHandler:log-error]", e); });

        return {
            type: 'modal',
            modalName: 'elementalAffinity',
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
        modalName: 'elementalAffinity',
        payload: {
            action,
            playerStats,
            campaignName,
            damageTypes,
        },
    };
}

export async function applyTypeChoice(action, playerStats, campaignName, chosenType) {
    const name = action.name;

    // Fiendish Resilience has its own handler with long rest tracking
    if (name === 'Fiendish Resilience') {
        return applyFiendishResilience(action, playerStats, campaignName, chosenType);
    }

    // Class A #1168 (S68): validate-first on the apply lane — the #1153
    // post-spend reference shape (loud console.error + honest popup carrying NO
    // spend claim + ZERO writes; no logFeatureRefusal — the W13=A header keeps
    // developer-only data-hole guards console-loud, and this face is a corrupt
    // row, not a rules-blocked press).
    const validTypes = resolveElementalAffinityDamageTypes(action);
    if (!validTypes) {
        console.error('[elementalAffinityHandler] Feature row carries no usable damageTypes — refusing the choice with zero writes (never fabricate):', action);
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

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: name,
        description: `${name} — damage type ${isChange ? 'changed to' : 'set to'} ${chosenType}`,
    }).catch((e) => { console.error("[elementalAffinityHandler:log-error]", e); });

    const isElementalAdept = action.effect === 'elemental_adept';
    const popupDescription = isElementalAdept
        ? `${name}: ${chosenType} selected. Spells you cast ignore Resistance to damage of the chosen type. In addition, when you roll damage for a spell you cast that deals damage of that type, you can treat any 1 on a damage die as a 2.`
        : `${name}: ${chosenType} selected. You gain resistance to ${chosenType} damage. When you cast a spell that deals ${chosenType} damage, add your Charisma modifier.`;

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name,
            automationType: action.type,
            description: popupDescription,
            automation: action,
        },
    };
}
