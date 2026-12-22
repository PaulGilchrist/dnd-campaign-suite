import { getRuntimeValue, setRuntimeObject } from '../../../../hooks/runtime/useRuntimeState.js';

const LEGACY_KEY = '_fiendishLegacySelection';
const LEGACY_CANTRIP_KEY = '_fiendishLegacyCantrip';
const LEGACY_LEVEL3_KEY = '_fiendishLegacyLevel3';
const LEGACY_LEVEL5_KEY = '_fiendishLegacyLevel5';
const LEGACY_ABILITY_KEY = '_fiendishLegacyAbility';

// 2024 PHB Fiendish Legacy (races.json:877): "Intelligence, Wisdom, or
// Charisma is your spellcasting ability for the spells you cast with this
// trait (choose the ability when you select the legacy)." The ability is the
// PLAYER's choice at legacy selection — never a per-legacy constant (the
// races.json:880 options carry no spellcastingAbility field, and this roster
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
        return automations.some(auto => auto?.type === 'fiendish_legacy');
    });
}

// Data mirrors races.json:880 Fiendish Legacy trait options (races are 2024).
const FIENDISH_LEGACIES = [
    { name: 'Abyssal', description: 'Resistance to Poison damage + Poison Spray cantrip. Level 3: Ray of Sickness. Level 5: Hold Person.', cantrip: 'Poison Spray', level3Spell: 'Ray of Sickness', level5Spell: 'Hold Person' },
    { name: 'Chthonic', description: 'Resistance to Necrotic damage + Chill Touch cantrip. Level 3: False Life. Level 5: Ray of Enfeeblement.', cantrip: 'Chill Touch', level3Spell: 'False Life', level5Spell: 'Ray of Enfeeblement' },
    { name: 'Infernal', description: 'Resistance to Fire damage + Fire Bolt cantrip. Level 3: Hellish Rebuke. Level 5: Darkness.', cantrip: 'Fire Bolt', level3Spell: 'Hellish Rebuke', level5Spell: 'Darkness' },
];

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

// Ruling 5.5(1): stamp the runtime legacy keys in ONE merged write when the wizard
// changes a Tiefling's subrace (legacy), so runtime consumers never serve stale grants.
// The subrace name IS the legacy option name — exact match, no stripping.
// The spellcasting ability is NOT stamped here: the book makes it the PLAYER's
// choice ("choose the ability when you select the legacy"), collected by the
// FiendishLegacyModal selection lane via confirmFiendishLegacy AND by the
// wizard's ability-choice step via stampFiendishLegacyAbilityRuntime (below).
// setRuntimeObject merges per key, so a previously chosen ability survives a
// legacy change and a never-chosen one stays honestly absent — this seam never
// fabricates it.
export function stampFiendishLegacyRuntime(characterName, subraceName, campaignName) {
    const legacyData = FIENDISH_LEGACIES.find(l => l.name === subraceName);
    if (!legacyData) {
        console.error('[fiendishLegacyHandler] cannot stamp runtime legacy — unknown tiefling subrace:', subraceName);
        return;
    }
    setRuntimeObject(characterName, {
        [LEGACY_KEY]: legacyData.name,
        [LEGACY_CANTRIP_KEY]: legacyData.cantrip,
        [LEGACY_LEVEL3_KEY]: legacyData.level3Spell,
        [LEGACY_LEVEL5_KEY]: legacyData.level5Spell,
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
    const auto = {
        type: 'fiendish_legacy',
        options: FIENDISH_LEGACIES,
    };

    const legacyData = FIENDISH_LEGACIES.find(l => l.name === chosenLegacy);
    if (!legacyData) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Fiendish Legacy',
                description: 'No legacy selected.',
                automation: auto,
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
                automation: auto,
            },
        };
    }

    // CLA-139: single merged runtime write (CLA-118 shape) — the selection and
    // its derived grants land together so consumers never read half-applied state.
    await setRuntimeObject(playerStats.name, {
        [LEGACY_KEY]: legacyData.name,
        [LEGACY_ABILITY_KEY]: chosenAbility,
        [LEGACY_CANTRIP_KEY]: legacyData.cantrip,
        [LEGACY_LEVEL3_KEY]: legacyData.level3Spell,
        [LEGACY_LEVEL5_KEY]: legacyData.level5Spell,
    }, campaignName);

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: 'Fiendish Legacy',
            description: `Selected ${chosenLegacy} legacy. Spellcasting ability: ${chosenAbility}.`,
            automation: auto,
        },
    };
}

export function getFiendishLegacySelection(playerStats, campaignName) {
    return getRuntimeValue(playerStats.name, LEGACY_KEY, campaignName);
}

export function getFiendishLegacyAbility(playerStats, campaignName) {
    return getRuntimeValue(playerStats.name, LEGACY_ABILITY_KEY, campaignName);
}

export function getFiendishLegacyCantrip(playerStats, campaignName) {
    return getRuntimeValue(playerStats.name, LEGACY_CANTRIP_KEY, campaignName);
}

export function getFiendishLegacyLevel3Spell(playerStats, campaignName) {
    return getRuntimeValue(playerStats.name, LEGACY_LEVEL3_KEY, campaignName);
}

export function getFiendishLegacyLevel5Spell(playerStats, campaignName) {
    return getRuntimeValue(playerStats.name, LEGACY_LEVEL5_KEY, campaignName);
}
