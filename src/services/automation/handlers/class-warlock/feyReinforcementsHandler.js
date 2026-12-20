import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';

// CLA-138: the arm stamps the latch AT usesMax (the working CLA-133 shape) —
// decrementing at arm stamped 0 for once-per-LR features, and the cast-time
// auth (spellPreparationService.checkFreeCastEntry) demands the same latch >0,
// so the free cast was dead on arrival and the slot was consumed anyway.
// The spell row consumes the latch (consumeActionFreeCastCounters), logs the
// consumption, and honors the arm-time no-Concentration choice
// (_Fey_Reinforcements_noConcentration) stamped here.

// fixpass#842 census NaN-GATE TIER-2 FENCE W (lanes 7+8, SAME key): both Fey
// Reinforcements lanes read the SAME _<FeatureName>_freeCastCount bucket with
// the SAME auto.usesMax default leg — ONE canonical guard shape per file,
// extracted here instead of duplicated. TWO-operand presence form: the default
// leg reads automation data (auto.usesMax — not provably finite from this
// expression), so only a PRESENT non-finite stored bucket is refused ('abc' →
// NaN, `NaN <= 0` FALSE → the zero gate fails open and the arm stamps a latch
// over the bucket the gate should have refused); an absent key keeps the
// rules-true default leg. Corrupt face: loud console.error naming the defect +
// ZERO writes + honest refusal popup WITHOUT a log row (developer guard — a
// corrupt store is NOT an exhaustion face). Finiteness, not typeof. Returns
// null on the corrupt face; the finite currentCount otherwise.
function readFreeCastCount(playerName, freeCastCountKey, usesMaxDefault, campaignName) {
    const stored = getRuntimeValue(playerName, freeCastCountKey, campaignName);
    const currentCount = Number(stored ?? usesMaxDefault);
    if (stored != null && !Number.isFinite(currentCount)) {
        console.error(`[feyReinforcementsHandler] Refusing Fey Reinforcements uses gate — stored ${freeCastCountKey} is not a finite number:`, playerName, stored);
        return null;
    }
    return currentCount;
}

// The corrupt-counter refusal face (lanes 7+8): honest popup — see readFreeCastCount.
function feyReinforcementsCorruptRefusal(featureName, freeCastCountKey, auto) {
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: featureName,
            description: `${featureName} could not be used — its stored ${freeCastCountKey} counter is invalid. Nothing was spent.`,
            automation: auto,
        },
    };
}

export async function handle(action, playerStats, campaignName) {
    const auto = action.automation;
    const playerName = playerStats.name;
    const featureName = action.name || 'Fey Reinforcements';

    const freeCastCountKey = `_${featureName.replace(/\s+/g, '_')}_freeCastCount`;
    const currentCount = readFreeCastCount(playerName, freeCastCountKey, auto.usesMax, campaignName);

    // Corrupt stored bucket (fixpass#842 census FENCE W lane 7): honest refusal,
    // zero writes, no log row — the modal never opens on a corrupt counter.
    if (currentCount === null) {
        return feyReinforcementsCorruptRefusal(featureName, freeCastCountKey, auto);
    }

    if (currentCount <= 0) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: featureName,
                description: 'No free casts remaining. Finish a Long Rest to regain them.',
                automation: auto,
            },
        };
    }

    return {
        type: 'modal',
        modalName: 'feyReinforcements',
        payload: {
            action,
            playerStats,
            campaignName,
            noConcentrationOption: true,
        },
    };
}

export async function confirmFeyReinforcement(action, playerStats, campaignName, noConcentration) {
    const auto = action.automation;
    const playerName = playerStats.name;
    const featureName = action.name || 'Fey Reinforcements';
    const featureKeyPrefix = `_${featureName.replace(/\s+/g, '_')}`;

    const freeCastCountKey = `${featureKeyPrefix}_freeCastCount`;
    const currentCount = readFreeCastCount(playerName, freeCastCountKey, auto.usesMax, campaignName);

    // Corrupt stored bucket (fixpass#842 census FENCE W lane 8): honest refusal,
    // zero writes, no log row — the arm below never stamps over a corrupt counter.
    if (currentCount === null) {
        return feyReinforcementsCorruptRefusal(featureName, freeCastCountKey, auto);
    }

    if (currentCount <= 0) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: featureName,
                description: 'No free casts remaining. Finish a Long Rest to regain them.',
                automation: auto,
            },
        };
    }

    // Arm the latch at usesMax — the free cast is consumed by the spell row at
    // CAST time (spellPreparationService), never at arm time.
    const usesMax = auto.usesMax ?? currentCount;
    await setRuntimeValue(playerName, freeCastCountKey, usesMax, campaignName);
    // CLA-138: the no-Concentration checkbox is a runtime write, not popup
    // cosmetics — consumed with the free cast, null re-armed by Long Rest.
    await setRuntimeValue(playerName, `${featureKeyPrefix}_noConcentration`, noConcentration === true, campaignName);

    const spellName = auto.spell || 'Summon Fey';
    const noConcNote = noConcentration ? ' Concentration skipped — duration 1 minute.' : '';

    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: featureName,
        spellName: spellName,
        note: `${featureName}: ${spellName} free cast armed — no spell slot and no Material components consumed.${noConcNote} ${usesMax} free cast${usesMax === 1 ? '' : 's'} available until your next Long Rest.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[feyReinforcementsHandler:log-error]', e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: featureName,
            description: `${featureName}: ${spellName} free cast armed (${usesMax} free cast${usesMax === 1 ? '' : 's'} available).${noConcNote}<br/><br/><em>Open your spell sheet and cast ${spellName} normally — no spell slot will be consumed.</em>`,
            automation: auto,
        },
    };
}
