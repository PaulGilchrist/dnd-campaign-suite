import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import utils from '../../../ui/utils.js';

const LINEAGE_KEY = '_gnomishLineageSelection';
const LINEAGE_TYPE = 'gnomish_lineage';

// S305 FACE 3 (Class C unification): this handler carries NO hand-copied
// lineage roster. The disk (public/data/2024/races.json — the Gnomish Lineage
// automation options) is the ONE source: the same rows the chooser modal
// presents (GnomishLineageModal reads action.automation.options). The retired
// roster had DIVERGED from the S293-corrected disk ("Level 5: Call Lightning"
// — struck from disk as non-book-true; the Deep Gnome row — absent from disk,
// struck from the chooser by owner ruling B 2026-12-14). The runtime GRANT keys
// (_gnomishLineageAbility/Cantrip/Level3/Level5) are RETIRED with the roster:
// a full-trace census found ZERO production readers — the grant lane reads the
// disk option directly (spellCalc2024's applyLineageFeatureSpells), and the
// spellcasting ability comes off the disk option's own field. The ONE live
// runtime key is the selection (_gnomishLineageSelection — race-rules/2024.js
// getTraits + the Deep Gnome Darkvision honor lane). Deep Gnome legacy
// selections stay honored byte-identically: that lane reads the runtime/race
// channels, never a roster.

export async function handle(action, playerStats, campaignName, _mapName) {
    const storedLineage = getRuntimeValue(playerStats.name, LINEAGE_KEY, campaignName);
    if (storedLineage) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `Gnomish Lineage: ${storedLineage} (already selected).`,
                automation: action.automation,
            },
        };
    }

    return {
        type: 'modal',
        modalName: 'gnomishLineage',
        payload: {
            action,
            playerStats,
            campaignName,
        },
    };
}

// The character's disk Gnomish Lineage automation row — the collector routes the
// disk trait's automation into specialActions/passives (the same two-lane scan
// elfishLineageSpeedBonus uses).
function findLineageEntry(playerStats) {
    const rows = [
        ...(playerStats?.automation?.specialActions || []),
        ...(playerStats?.automation?.passives || []),
    ];
    return rows.find(row => row?.type === LINEAGE_TYPE) || null;
}

export async function confirmGnomishLineage(playerStats, chosenLineage, campaignName) {
    const entry = findLineageEntry(playerStats);
    const option = entry?.options?.find(o => o?.name === chosenLineage);
    if (!option) {
        // No-fallback law: the chosen name is not on the disk row — refuse
        // LOUDLY with zero writes (never stamp a name the book does not carry).
        console.error(`[gnomishLineageHandler] cannot confirm "${chosenLineage}" — no matching option on the disk Gnomish Lineage row for ${playerStats?.name}:`, entry?.options);
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Gnomish Lineage',
                description: 'No lineage selected.',
                automation: { type: LINEAGE_TYPE, options: entry?.options },
            },
        };
    }

    // The selection is the ONE live runtime key (see the header note). The
    // spellcasting ability is disk-sourced (the option's own field — the engine
    // reads it off the disk option) and mapped to its long name for the popup
    // through the canonical mapper — never a second hand-copied vocabulary.
    await setRuntimeValue(playerStats.name, LINEAGE_KEY, chosenLineage, campaignName);

    const abilityName = utils.getAbilityLongName(option.spellcastingAbility);
    if (!abilityName) {
        console.error(`[gnomishLineageHandler] disk option "${chosenLineage}" carries no mappable spellcastingAbility:`, option.spellcastingAbility);
    }
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: 'Gnomish Lineage',
            description: `Selected ${chosenLineage} lineage.${abilityName ? ` Spellcasting ability: ${abilityName}.` : ''}`,
            automation: { type: LINEAGE_TYPE, options: entry.options },
        },
    };
}

export function getGnomishLineageSelection(playerStats, campaignName) {
    return getRuntimeValue(playerStats.name, LINEAGE_KEY, campaignName);
}