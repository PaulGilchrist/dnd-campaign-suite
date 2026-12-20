import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { evaluateAutoExpression } from '../../../combat/automation/automationExpressions.js';
import { addEntry } from '../../../ui/logService.js';

// fixpass#842 census NaN-GATE TIER-2 FENCE W (lanes 1+2, SAME key): both
// Misty Wanderer lanes read the SAME _<FeatureName>_freeCastCount bucket with
// the SAME evaluator-backed usesMax default (`evaluateAutoExpression(...) || 1`
// is not provably finite from this expression) — ONE canonical guard shape per
// file, extracted here instead of duplicated. TWO-operand presence form: only a
// PRESENT non-finite stored bucket is refused ('abc' → NaN, `NaN <= 0` FALSE →
// the zero gate fails open and the spend writes NaN−1 = counter back to "full"
// = infinite free casts); an absent key keeps the rules-true usesMax default.
// Corrupt face: loud console.error naming the defect + ZERO writes + honest
// refusal popup WITHOUT a log row (developer guard — a corrupt store is NOT an
// exhaustion face). Finiteness, not typeof. Returns null on the corrupt face;
// the finite currentCount otherwise.
function readFreeCastCount(playerName, freeCastCountKey, usesMax, campaignName) {
    const stored = getRuntimeValue(playerName, freeCastCountKey, campaignName);
    const currentCount = Number(stored ?? usesMax);
    if (stored != null && !Number.isFinite(currentCount)) {
        console.error(`[mistyWandererHandler] Refusing Misty Wanderer uses gate — stored ${freeCastCountKey} is not a finite number:`, playerName, stored);
        return null;
    }
    return currentCount;
}

// The corrupt-counter refusal face (lanes 1+2): honest popup — see readFreeCastCount.
function mistyWandererCorruptRefusal(featureName, freeCastCountKey, auto) {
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

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;
    const featureName = action.name || 'Misty Wanderer';

    const usesMax = evaluateAutoExpression(auto.uses_expression || 'WIS modifier_min_1', playerStats) || 1;
    const freeCastCountKey = `_${featureName.replace(/\s+/g, '_')}_freeCastCount`;
    const currentCount = readFreeCastCount(playerStats.name, freeCastCountKey, usesMax, campaignName);

    // Corrupt stored bucket (fixpass#842 census FENCE W lane 1): honest refusal,
    // zero writes, no log row — the modal never opens on a corrupt counter.
    if (currentCount === null) {
        return mistyWandererCorruptRefusal(featureName, freeCastCountKey, auto);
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
        modalName: 'mistyWanderer',
        payload: {
            action,
            playerStats,
            campaignName,
            usesMax,
        },
    };
}

export async function confirmMistyWanderer(action, playerStats, campaignName, bringAlly, allyName) {
    const auto = action.automation;
    const playerName = playerStats.name;
    const featureName = action.name || 'Misty Wanderer';

    const usesMax = evaluateAutoExpression(auto.uses_expression || 'WIS modifier_min_1', playerStats) || 1;
    const freeCastCountKey = `_${featureName.replace(/\s+/g, '_')}_freeCastCount`;
    const currentCount = readFreeCastCount(playerName, freeCastCountKey, usesMax, campaignName);

    // Corrupt stored bucket (fixpass#842 census FENCE W lane 2): honest refusal,
    // zero writes, no log row — the spend below never runs on a corrupt counter.
    if (currentCount === null) {
        return mistyWandererCorruptRefusal(featureName, freeCastCountKey, auto);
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

    const newCount = currentCount - 1;
    await setRuntimeValue(playerName, freeCastCountKey, newCount, campaignName);

    let description = `${featureName}: Cast Misty Step (${newCount} remaining).`;

    // Range is "within 5 feet" of the caster; gridless encounters skip the
    // range check by app convention (no positional source for the selection).
    if (bringAlly && allyName) {
        description += ` Brought ${allyName} to an unoccupied space within 5 feet of your destination.`;
    }

    // Every automation use logs to the campaign log (CLA-229): consumption,
    // teleport text, and the bringAlly clause.
    let logDescription = `${playerName} casts Misty Step for free — no spell slot consumed — teleporting up to 30 feet to an unoccupied space they can see (${newCount} of ${usesMax} free casts remaining).`;
    if (bringAlly && allyName) {
        logDescription += ` Brought ${allyName} to an unoccupied space within 5 feet of the destination.`;
    }
    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: featureName,
        description: logDescription,
        broughtAlly: bringAlly ? allyName : null,
        freeCastsRemaining: newCount,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[mistyWanderer] Error logging:', e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: featureName,
            description,
            automation: auto,
            triggerMistyStep: true,
        },
    };
}
