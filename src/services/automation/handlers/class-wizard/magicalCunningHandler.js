import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { infoPopup } from '../../common/infoPopup.js';
import { handle as handleCelestialResilience } from '../class-warlock/celestialResilienceHandler.js';

const MAGICAL_CUNNING_KEY = 'magicalCunningUsed';

function findHighestSlotLevel(playerStats) {
    const slotLevels = [1, 2, 3, 4, 5, 6, 7, 8, 9];
    let highestSlotLevel = 0;
    for (const level of slotLevels) {
        const slotKey = `spell_slots_level_${level}`;
        const max = playerStats.spellAbilities?.[slotKey] ?? 0;
        if (max > 0) highestSlotLevel = level;
    }
    return highestSlotLevel;
}

function resolveRegainPlan(playerStats, highestSlotLevel, isEldritchMaster, campaignName) {
    // Max Pact Magic slots come from the spell-slot ladder ALONE (S267 Class E:
    // the former `playerStats.resources?.warlockPactMagic?.max` read was DEAD —
    // playerStats.resources is never assigned in src; rulesFactory stamps
    // _trackedResources — so the ladder branch always governed; the dead read
    // and the phantom key are retired, behavior unchanged).
    const maxSlots = playerStats.spellAbilities?.[`spell_slots_level_${highestSlotLevel}`] ?? 0;

    // Calculate max regain: half maximum (round up)
    const maxRegain = Math.ceil(maxSlots / 2);

    const slotKey = `spell_slots_level_${highestSlotLevel}`;
    const storedSlots = getRuntimeValue(playerStats.name, slotKey, campaignName);
    const currentSlots = Number(storedSlots ?? maxSlots);
    // Validate-first guard (fixpass⚠#361 NaN-GATE family PART 2(3) idiom,
    // fontOfInspirationHandler.js:93 slot-counter twin — same slot-table
    // default leg; fixpass#842 census NaN-GATE TIER-2 FENCE M lane 10): a
    // corrupt stored spell_slots_level_N bucket coerces to NaN through
    // Number(), and `NaN <= 0` is FALSE — BOTH handle() gates (expendedSlots
    // / slotsToRegain) would PASS and the write would land
    // currentSlots + slotsToRegain = NaN into the key (a NaN slot pool sails
    // past every `<= 0` comparison forever = FREE slot regain). BARE form:
    // the default leg is the slot table (spellAbilities ?? 0 — provably
    // finite canon), so non-finite comes from a corrupt stored bucket or
    // corrupt slot data — both fail closed here. Refuse loudly naming the
    // defect, ZERO writes, no refusal-log row (a corrupt store is NOT a
    // no-slots row). Finiteness, not typeof.
    if (!Number.isFinite(currentSlots)) {
        console.error(`[magicalCunningHandler] Refusing slot regain — stored ${slotKey} is not a finite number:`, playerStats.name, storedSlots);
        return { slotKey, corrupt: true };
    }
    const expendedSlots = maxSlots - currentSlots;

    // Determine how many slots to regain:
    // Eldritch Master regains ALL expended slots; Magical Cunning max half (round up).
    const slotsToRegain = isEldritchMaster ? expendedSlots : Math.min(expendedSlots, maxRegain);

    return { slotKey, maxSlots, currentSlots, expendedSlots, slotsToRegain };
}

async function resolveCelestialResilienceOutcome(action, playerStats, campaignName, _mapName) {
    const celestialResult = await handleCelestialResilience(action, playerStats, campaignName, _mapName);
    if (!celestialResult) return { celestText: '', celestialModal: null };
    if (celestialResult.type === 'modal') return { celestText: '', celestialModal: celestialResult };
    if (celestialResult.payload?.description) {
        return { celestText: `<br/>Celestial Resilience: ${celestialResult.payload.description}`, celestialModal: null };
    }
    return { celestText: '', celestialModal: null };
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;
    const playerName = playerStats.name;

    // Check long rest restriction
    const alreadyUsed = getRuntimeValue(playerName, MAGICAL_CUNNING_KEY, campaignName);
    if (alreadyUsed) {
        return infoPopup(action.name, `${action.name} has already been used. It regains uses after a Long Rest.`, auto);
    }

    // Determine if Eldritch Master (level 20) applies
    // Check both direct automation flag and passive character advancement feature
    const isEldritchMaster = action.automation?.eldritchMaster === true
        || playerStats.specialActions?.some(f => f.name === 'Eldritch Master');

    const highestSlotLevel = findHighestSlotLevel(playerStats);

    if (highestSlotLevel <= 0) {
        return infoPopup(action.name, `${action.name} requires Pact Magic spell slots to be available.`, auto);
    }

    const { slotKey, maxSlots, currentSlots, expendedSlots, slotsToRegain, corrupt } =
        resolveRegainPlan(playerStats, highestSlotLevel, isEldritchMaster, campaignName);

    // FENCE M lane 10 corrupt face (the resolver guard logged the defect):
    // defect popup BEFORE both zero gates — zero writes (the slot restore and
    // the magicalCunningUsed stamp below never run), no row, never the
    // no-slots copy.
    if (corrupt) {
        return infoPopup(action.name, `${action.name} could not regain slots — its stored ${slotKey} counter is invalid. Nothing was spent.`, auto);
    }

    if (expendedSlots <= 0) {
        return infoPopup(action.name, `${action.name}: No Pact Magic spell slots have been expended.`, auto);
    }

    if (slotsToRegain <= 0) {
        return infoPopup(action.name, `${action.name}: No slots to regain.`, auto);
    }

    // Restore the slots
    const newSlotValue = currentSlots + slotsToRegain;
    await setRuntimeValue(playerName, slotKey, newSlotValue, campaignName);

    // Mark as used for this rest
    await setRuntimeValue(playerName, MAGICAL_CUNNING_KEY, true, campaignName);

    const { celestText, celestialModal } = await resolveCelestialResilienceOutcome(action, playerStats, campaignName, _mapName);

    const elderText = isEldritchMaster ? ' (Eldritch Master)' : '';
    const description = `${action.name}${elderText}: Regained ${slotsToRegain} ${highestSlotLevel}th-level Pact Magic spell slot${slotsToRegain > 1 ? 's' : ''}. (${newSlotValue}/${maxSlots} slots available)${celestText}`;

    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: action.name,
        description: `${playerName} used Magical Cunning, regaining ${slotsToRegain} expended Pact Magic spell slot(s).`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[magicalCunning] Error:", e); });

    if (celestialModal) {
        return celestialModal;
    }

    return infoPopup(action.name, description, auto);
}
