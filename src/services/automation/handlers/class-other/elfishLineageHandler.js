import { getRuntimeValue, setRuntimeObject, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import utils from '../../../ui/utils.js';

const LINEAGE_KEY = '_elfishLineageSelection';
const LINEAGE_TYPE = 'elfish_lineage';
const LINEAGE_WIZARD_CANTRIP_KEY = '_elfishLineageWizardCantrip';

// S305 FACE 3 (Class C unification): this handler carries NO hand-copied
// lineage roster. The disk (public/data/2024/races.json — the Elfish Lineage
// automation options) is the ONE source: the same rows the chooser modal
// presents (ElfisLineageModal reads action.automation.options). The retired
// roster duplicated disk fields by hand (the divergence class S305 struck). The
// runtime GRANT keys (_elfishLineageAbility/Cantrip/Level3/Level5) are RETIRED
// with the roster: a full-trace census found ZERO production readers — the
// grant lane reads the disk option directly (spellCalc2024's
// applyLineageFeatureSpells), and the spellcasting ability comes off the disk
// option's own field. The live runtime keys: the selection
// (_elfishLineageSelection — resolveElfishLineage's fallback channel, the
// speed-bonus + Darkvision lanes) and the High Elf wizard-cantrip swap seed
// (_elfishLineageWizardCantrip — the dormant swap seam keeps its disk-sourced
// seed; changeElfisLineageCantrip/getElfisLineageWizardCantrip unchanged).

// CLA-118: race.subrace is the wizard-persisted authoritative channel; the
// runtime _elfishLineageSelection keys go stale when the wizard edits the
// subrace, so they are only a fallback for legacy sheet-chooser selections.
export function resolveElfishLineage(playerStats, campaignName) {
    return playerStats.race?.lineage
        || playerStats.race?.subrace?.name
        || getRuntimeValue(playerStats.name, LINEAGE_KEY, campaignName);
}

// Wood Elf ladder grant (races.json speedBonus). 0 when the character lacks
// the elfish_lineage trait, the lineage isn't Wood Elf, or the 5e subrace
// JSON already carries the absolute speed.
export function elfishLineageSpeedBonus(playerStats, campaignName) {
    const autoRows = [
        ...(playerStats.automation?.specialActions || []),
        ...(playerStats.automation?.passives || []),
    ];
    if (!autoRows.some(f => f.type === LINEAGE_TYPE)) return 0;
    if (resolveElfishLineage(playerStats, campaignName) !== 'Wood Elf') return 0;
    if (playerStats.race?.subrace?.speed != null) return 0;
    const option = autoRows.flatMap(f => f.options || []).find(o => o.name === 'Wood Elf');
    if (!option || option.speedBonus == null) {
        console.error('[elfishLineageHandler] Wood Elf lineage selected but races.json option has no speedBonus:', playerStats.name);
        return 0;
    }
    return option.speedBonus;
}

// The character's disk Elfish Lineage automation row — the collector routes the
// disk trait's automation into specialActions/passives (the same two-lane scan
// elfishLineageSpeedBonus uses).
function findLineageEntry(playerStats) {
    const rows = [
        ...(playerStats?.automation?.specialActions || []),
        ...(playerStats?.automation?.passives || []),
    ];
    return rows.find(row => row?.type === LINEAGE_TYPE) || null;
}

// CLA-118: stamp the runtime lineage selection in ONE merged write when the
// wizard changes an Elf's subrace, so runtime consumers never serve a stale
// selection. S305 FACE 3: the selection is the ONLY key this seam owns —
// ruling 5.5(1) makes the subrace name IS the lineage option name, so the stamp
// needs no roster; the grant lanes validate the name against the disk options
// at READ time (an unknown name matches no option → grants nothing, honestly).
// The retired grant-key stamps (_elfishLineageAbility/Cantrip/Level3/Level5 and
// the wizard-cantrip seed) died with the hand-copied roster — full-trace census:
// zero production readers; the swap seam keeps its seed on the sheet-chooser
// confirm lane (confirmElfisLineage, disk-sourced).
export function stampElfishLineageRuntime(characterName, subraceName, campaignName) {
    if (!subraceName || typeof subraceName !== 'string') {
        console.error('[elfishLineageHandler] cannot stamp runtime lineage — subrace name missing or not a string:', subraceName);
        return;
    }
    setRuntimeObject(characterName, {
        [LINEAGE_KEY]: subraceName,
    }, campaignName);
}

export async function handle(action, playerStats, campaignName, _mapName) {
    // Check if lineage is already selected
    const storedLineage = getRuntimeValue(playerStats.name, LINEAGE_KEY, campaignName);
    if (storedLineage) {
        // CLA-118: report the subrace-authoritative lineage, never a stale runtime value.
        const resolvedLineage = resolveElfishLineage(playerStats, campaignName);
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `Elfish Lineage: ${resolvedLineage} (already selected).`,
                automation: action.automation,
            },
        };
    }

    return {
        type: 'modal',
        modalName: 'elfishLineage',
        payload: {
            action,
            playerStats,
            campaignName,
        },
    };
}

export async function confirmElfisLineage(playerStats, chosenLineage, campaignName) {
    const entry = findLineageEntry(playerStats);
    const option = entry?.options?.find(o => o?.name === chosenLineage);
    if (!option) {
        // No-fallback law: the chosen name is not on the disk row — refuse
        // LOUDLY with zero writes (never stamp a name the book does not carry).
        console.error(`[elfishLineageHandler] cannot confirm "${chosenLineage}" — no matching option on the disk Elfish Lineage row for ${playerStats?.name}:`, entry?.options);
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Elfish Lineage',
                description: 'No lineage selected.',
                automation: { type: LINEAGE_TYPE, options: entry?.options },
            },
        };
    }

    // Store lineage selection in runtime state (the ONE live key this lane owns).
    await setRuntimeValue(playerStats.name, LINEAGE_KEY, chosenLineage, campaignName);

    // High Elf wizard-cantrip swap seed (2024 PHB: "You know the prestidigitation
    // cantrip. Whenever you finish a Long Rest, you can replace that cantrip with
    // a different cantrip from the Wizard spell list") — the swappable cantrip IS
    // the option's known cantrip: disk-sourced, never a hardcoded name.
    // Validate-first (no-fallback law): a swap flag without a usable cantrips
    // face refuses the seed LOUDLY — never fabricate.
    if (option.wizardCantripSwap) {
        const cantrips = option.cantrips;
        const seedCantrip = Array.isArray(cantrips) && typeof cantrips[0] === 'string' && cantrips[0].trim()
            ? cantrips[0]
            : null;
        if (!seedCantrip) {
            console.error(`[elfishLineageHandler] disk option "${chosenLineage}" carries wizardCantripSwap but no usable cantrips face:`, cantrips);
        } else {
            await setRuntimeValue(playerStats.name, LINEAGE_WIZARD_CANTRIP_KEY, seedCantrip, campaignName);
        }
    }

    // The spellcasting ability is disk-sourced (the option's own field — the
    // engine reads it off the disk option) and mapped to its long name for the
    // popup through the canonical mapper — never a second hand-copied vocabulary.
    const abilityName = utils.getAbilityLongName(option.spellcastingAbility);
    if (!abilityName) {
        console.error(`[elfishLineageHandler] disk option "${chosenLineage}" carries no mappable spellcastingAbility:`, option.spellcastingAbility);
    }
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: 'Elfish Lineage',
            description: `Selected ${chosenLineage} lineage.${abilityName ? ` Spellcasting ability: ${abilityName}.` : ''}`,
            automation: { type: LINEAGE_TYPE, options: entry.options },
        },
    };
}

export async function changeElfisLineageCantrip(playerStats, newCantrip, campaignName) {
    await setRuntimeValue(playerStats.name, LINEAGE_WIZARD_CANTRIP_KEY, newCantrip, campaignName);
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: 'Elfish Lineage',
            description: `Wizard cantrip changed to ${newCantrip}.`,
        },
    };
}

export function getElfisLineageSelection(playerStats, campaignName) {
    return getRuntimeValue(playerStats.name, LINEAGE_KEY, campaignName);
}

export function getElfisLineageWizardCantrip(playerStats, campaignName) {
    return getRuntimeValue(playerStats.name, LINEAGE_WIZARD_CANTRIP_KEY, campaignName);
}