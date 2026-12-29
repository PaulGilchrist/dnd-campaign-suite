import { getRuntimeValue, setRuntimeObject, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import utils from '../../../ui/utils.js';
import { loadSpellData } from '../../../ui/dataLoader.js';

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
// (_elfishLineageWizardCantrip — the WIRED swap seam: confirmElfisLineage seeds
// it from disk, changeElfisLineageCantrip swaps it (validate-first),
// getElfisLineageWizardCantrip reads it, and the trait row opens the picker).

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
// The retired grant-key stamps (_elfishLineageAbility/Cantrip/Level3/Level5)
// died with the hand-copied roster — full-trace census: zero production readers.
// The wizard-cantrip swap seed is the ONE exception and is LIVE (wired): the
// swap seam keeps its seed on the sheet-chooser confirm lane (confirmElfisLineage,
// disk-sourced) + the validated swap lane (changeElfisLineageCantrip), read by
// getElfisLineageWizardCantrip.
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
        // High Elf (wizardCantripSwap): the ongoing interaction with this trait
        // IS the cantrip swap — open the picker instead of the info popup. The
        // read leg resolves the swap slot (null for a non-swap lineage / corrupt
        // face → the info popup below, honestly).
        if (getElfisLineageWizardCantrip(playerStats, campaignName) !== null) {
            return {
                type: 'modal',
                modalName: 'wizardCantripSwap',
                payload: {
                    action,
                    playerStats,
                    campaignName,
                },
            };
        }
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

// The eligible replacement list (2024 PHB High Elf: "a different cantrip from
// the Wizard spell list") — the Wizard CANTRIPS on the player's ruleset spell
// disk, through the cached dataLoader + the MagicInitiateModal class-list filter
// pattern (level 0 + the class on the row). The loader is total (loud console.error
// + [] on any failure), so an empty list is an honest absence (the picker shows
// none; the write leg refuses) — never a fabricated menu.
export async function getWizardCantripOptions(playerStats) {
    const spells = await loadSpellData(playerStats);
    return spells
        .filter(s => (s.level === 0 || s.level === '0') && (s.classes || []).includes('Wizard'))
        .map(s => s.name)
        .sort();
}

// The READ leg of the swap seam: the cantrip the character currently knows in
// the swappable slot. The seed (_elfishLineageWizardCantrip) is the REPLACEMENT
// record; when unstamped the known cantrip is the disk baseline (option.cantrips
// [0] — the book: "You know the prestidigitation cantrip"), so the slot resolves
// seed-else-baseline. A corrupt seed (present but not a usable string) is LOUD
// and keeps the disk baseline — never a fabricated value, and never silent:
// the grant leg (spellCalc2024 resolveWizardCantripSwapFace) logs the same
// condition identically, so the read leg is as loud as the grant leg. Null =
// no swap slot (no elfish lineage, an unmatched lineage name, or a lineage
// without wizardCantripSwap) or a corrupt baseline face — honest absence,
// never fabricated. Validate-at-READ (the
// stampElfishLineageRuntime doctrine): the resolved lineage is matched against
// the disk options here, so a stale or changed selection grants nothing.
export function getElfisLineageWizardCantrip(playerStats, campaignName) {
    const lineageName = resolveElfishLineage(playerStats, campaignName);
    const entry = findLineageEntry(playerStats);
    const option = entry?.options?.find(o => o?.name === lineageName);
    if (!option || !option.wizardCantripSwap) return null;
    const seed = getRuntimeValue(playerStats.name, LINEAGE_WIZARD_CANTRIP_KEY, campaignName);
    if (typeof seed === 'string' && seed.trim()) return seed;
    if (seed != null) {
        // No-fallback loudness parity with the grant leg: a present-but-corrupt
        // seed must never be indistinguishable from an unstamped one — log
        // LOUDLY, then keep the disk baseline (the sibling's fall-through).
        console.error(`[elfishLineageHandler] corrupt wizard-cantrip swap seed for ${playerStats.name}: ${JSON.stringify(seed)} — the disk baseline cantrip stands instead`);
    }
    const cantrips = option.cantrips;
    if (Array.isArray(cantrips) && typeof cantrips[0] === 'string' && cantrips[0].trim()) {
        return cantrips[0];
    }
    console.error(`[elfishLineageHandler] wizard-cantrip slot for "${lineageName}" carries no usable baseline cantrips face:`, cantrips);
    return null;
}

export async function changeElfisLineageCantrip(playerStats, newCantrip, campaignName) {
    const refuse = (description) => ({
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: 'Elfish Lineage',
            description,
        },
    });
    // Validate-first (no-fallback law — the set point refuses LOUDLY with zero
    // writes). The book: "replace that cantrip with a DIFFERENT cantrip from the
    // Wizard spell list."
    const current = getElfisLineageWizardCantrip(playerStats, campaignName);
    if (current === null) {
        console.error(`[elfishLineageHandler] cannot swap the wizard cantrip for ${playerStats?.name} — no wizard-cantrip swap slot (the resolved Elfish lineage carries no wizardCantripSwap option):`, newCantrip);
        return refuse('Wizard cantrip swap unavailable for this lineage.');
    }
    if (typeof newCantrip !== 'string' || !newCantrip.trim()) {
        console.error('[elfishLineageHandler] cannot swap the wizard cantrip — the replacement is missing or not a string:', newCantrip);
        return refuse('No replacement cantrip chosen.');
    }
    const wizardCantrips = await getWizardCantripOptions(playerStats);
    if (!wizardCantrips.includes(newCantrip)) {
        console.error(`[elfishLineageHandler] cannot swap the wizard cantrip to "${newCantrip}" — not a cantrip on the Wizard spell list:`, wizardCantrips);
        return refuse(`"${newCantrip}" is not a Wizard cantrip.`);
    }
    if (newCantrip === current) {
        console.error(`[elfishLineageHandler] cannot swap the wizard cantrip to "${newCantrip}" — it is already the known cantrip (the book replaces it with a different cantrip).`);
        return refuse(`You already know ${newCantrip}.`);
    }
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