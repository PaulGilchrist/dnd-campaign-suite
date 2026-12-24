import { getRuntimeValue, setRuntimeObject } from '../../../../hooks/runtime/useRuntimeState.js';

const LEGACY_KEY = '_fiendishLegacySelection';
const LEGACY_ABILITY_KEY = '_fiendishLegacyAbility';
const LEGACY_TYPE = 'fiendish_legacy';

// S305 FACE 3 (Class C unification): this handler carries NO hand-copied legacy
// roster. The disk (public/data/2024/races.json — the Fiendish Legacy
// automation options) is the ONE source: the confirm lane validates the chosen
// name against the character's disk row. The retired roster duplicated disk
// fields by hand (the divergence class S305 struck; its values happened to match
// disk today — the class itself was the defect). The runtime GRANT keys
// (_fiendishLegacyCantrip/Level3/Level5) are RETIRED with the roster: a
// full-trace census found ZERO production readers — the grant lane reads the
// disk option directly (spellCalc2024's applyLineageFeatureSpells +
// spellPreparationService's race-grant free-cast channel). The live runtime
// keys: the selection (_fiendishLegacySelection — resolveFiendishLegacy's
// refinement channel for subrace-less Tieflings, read by spellCalc2024,
// spellPreparationService, and race-rules/2024.js) and the ability
// (_fiendishLegacyAbility — the PLAYER's book choice, never a roster field).

// 2024 PHB Fiendish Legacy (races.json:915): "Intelligence, Wisdom, or
// Charisma is your spellcasting ability for the spells you cast with this
// trait (choose the ability when you select the legacy)." The ability is the
// PLAYER's choice at legacy selection — never a per-legacy constant (the
// races.json:918 options carry no spellcastingAbility field, and this seam
// must not invent one). EXPORTED: the wizard's ability-choice step
// (WizardStepSubrace) presents this exact validated set as its UI vocabulary —
// one source for the book's choices, never a second hand-copied list.
export const LEGACY_SPELLCASTING_ABILITIES = ['Intelligence', 'Wisdom', 'Charisma'];

// B1 wizard/validation gate: does this RAW race row carry the Fiendish Legacy
// trait? The gate reads the wizard's racesData feed (the active ruleset's
// races.json — the 5e Tiefling row carries no automation, so the gate is
// inherently 2024-only). Array-shaped automation faces are tolerated the way
// the collector tolerates them (automationCollector.js:160) — the disk row is
// object-shaped today; one predicate serves the step UI and the step-4
// validator so the gate can never drift between them.
export function raceHasFiendishLegacy(race) {
    return (race?.traits || []).some(trait => {
        const automations = Array.isArray(trait?.automation) ? trait.automation : [trait?.automation];
        return automations.some(auto => auto?.type === LEGACY_TYPE);
    });
}

// Ruling 5.5(1): race.subrace IS the legacy in 2024 Tiefling data — the subrace
// name is the fiendish-legacy option name verbatim ("Abyssal"/"Chthonic"/
// "Infernal"), and the wizard-persisted subrace is the authoritative channel.
// Exact match only — no suffix stripping. The runtime _fiendishLegacySelection
// keys refine/fallback for sheet-chooser selections made without a subrace
// (CLA-118 resolve shape).
export function resolveFiendishLegacy(playerStats, campaignName) {
    if (playerStats.race?.name !== 'Tiefling') return null;
    const subraceName = playerStats.race?.subrace?.name;
    if (subraceName) return subraceName;
    return getRuntimeValue(playerStats.name, LEGACY_KEY, campaignName);
}

// The character's disk Fiendish Legacy automation row — the collector routes the
// disk trait's automation into specialActions/passives (the same two-lane scan
// the elfish/gnomish siblings use).
function findLegacyEntry(playerStats) {
    const rows = [
        ...(playerStats?.automation?.specialActions || []),
        ...(playerStats?.automation?.passives || []),
    ];
    return rows.find(row => row?.type === LEGACY_TYPE) || null;
}

// Ruling 5.5(1): stamp the runtime legacy selection when the wizard changes a
// Tiefling's subrace (legacy), so runtime consumers never serve a stale
// selection. S305 FACE 3: the selection is the ONLY key this seam owns — the
// subrace name IS the legacy option name (exact match, no stripping), so the
// stamp needs no roster; the grant lanes validate the name against the disk
// options at READ time (an unknown name matches no option → grants nothing,
// honestly). The retired grant-key stamps (_fiendishLegacyCantrip/Level3/
// Level5) died with the hand-copied roster — full-trace census: zero
// production readers. The spellcasting ability is NOT stamped here: the book
// makes it the PLAYER's choice ("choose the ability when you select the
// legacy"), collected by the FiendishLegacyModal selection lane via
// confirmFiendishLegacy AND by the wizard's ability-choice step via
// stampFiendishLegacyAbilityRuntime (below). setRuntimeObject merges per key,
// so a previously chosen ability survives a legacy change and a never-chosen
// one stays honestly absent — this seam never fabricates it.
export function stampFiendishLegacyRuntime(characterName, subraceName, campaignName) {
    if (!subraceName || typeof subraceName !== 'string') {
        console.error('[fiendishLegacyHandler] cannot stamp runtime legacy — subrace name missing or not a string:', subraceName);
        return;
    }
    setRuntimeObject(characterName, {
        [LEGACY_KEY]: subraceName,
    }, campaignName);
}

// B1 wizard seam: the wizard's ability-choice step (WizardStepSubrace — 2024 PHB:
// "choose the ability when you select the legacy") collected the player's book
// choice. Stamp it into the SAME runtime key the sheet-chooser modal lane writes
// (confirmFiendishLegacy) — one canonical channel for the choice, read by
// spellCalc2024's fiendish-legacy lane. Validate-first (no-fallback law): a
// value outside the book's choice set refuses LOUDLY with zero writes — never
// fabricate, never default to Charisma.
export function stampFiendishLegacyAbilityRuntime(characterName, ability, campaignName) {
    if (!LEGACY_SPELLCASTING_ABILITIES.includes(ability)) {
        console.error('[fiendishLegacyHandler] cannot stamp Fiendish Legacy ability — not one of the book choices (Intelligence/Wisdom/Charisma):', ability);
        return;
    }
    setRuntimeObject(characterName, { [LEGACY_ABILITY_KEY]: ability }, campaignName);
}

export async function handle(action, playerStats, campaignName, _mapName) {
    // CLA-139: report the subrace-authoritative legacy, never a stale runtime value.
    const storedLegacy = resolveFiendishLegacy(playerStats, campaignName);
    if (storedLegacy) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `Fiendish Legacy: ${storedLegacy} (already selected).`,
                automation: action.automation,
            },
        };
    }

    return {
        type: 'modal',
        modalName: 'fiendishLegacy',
        payload: {
            action,
            playerStats,
            campaignName,
        },
    };
}

export async function confirmFiendishLegacy(playerStats, chosenLegacy, chosenAbility, campaignName) {
    const entry = findLegacyEntry(playerStats);
    const option = entry?.options?.find(o => o?.name === chosenLegacy);
    if (!option) {
        // No-fallback law: the chosen name is not on the disk row — refuse
        // LOUDLY with zero writes (never stamp a name the book does not carry).
        console.error(`[fiendishLegacyHandler] cannot confirm "${chosenLegacy}" — no matching option on the disk Fiendish Legacy row for ${playerStats?.name}:`, entry?.options);
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Fiendish Legacy',
                description: 'No legacy selected.',
                automation: { type: LEGACY_TYPE, options: entry?.options },
            },
        };
    }

    // No-fallback law: the spellcasting ability is the player's book choice
    // (Intelligence/Wisdom/Charisma) — validate it and refuse loudly with zero
    // writes. Never default to Charisma, never stamp an unchosen value.
    if (!LEGACY_SPELLCASTING_ABILITIES.includes(chosenAbility)) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Fiendish Legacy',
                description: 'No spellcasting ability selected.',
                automation: { type: LEGACY_TYPE, options: entry.options },
            },
        };
    }

    // CLA-139: single merged runtime write (CLA-118 shape) — the selection and
    // the player's chosen ability land together so consumers never read
    // half-applied state. The retired grant keys (_fiendishLegacyCantrip/
    // Level3/Level5) are NOT stamped — the grant lane reads the disk option.
    await setRuntimeObject(playerStats.name, {
        [LEGACY_KEY]: chosenLegacy,
        [LEGACY_ABILITY_KEY]: chosenAbility,
    }, campaignName);

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: 'Fiendish Legacy',
            description: `Selected ${chosenLegacy} legacy. Spellcasting ability: ${chosenAbility}.`,
            automation: { type: LEGACY_TYPE, options: entry.options },
        },
    };
}

export function getFiendishLegacySelection(playerStats, campaignName) {
    return getRuntimeValue(playerStats.name, LEGACY_KEY, campaignName);
}

export function getFiendishLegacyAbility(playerStats, campaignName) {
    return getRuntimeValue(playerStats.name, LEGACY_ABILITY_KEY, campaignName);
}