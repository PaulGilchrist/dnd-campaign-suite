import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';

const HANDLER_MODAL = 'dragonCompanion';

// Digest #25 absent-stored DIVERGENT face (SESSION 29 wave-77 absent-stored
// ruling) — the dragonCompanion sibling face, warpingImplosionHandler
// readImplosionUses precedent (the SAME key read in BOTH the handle gate and
// the confirm spend, so ONE canonical guard shape per file). A corrupt stored
// bucket coerces to NaN, AND — the divergent face the TIER-2 two-operand
// presence form missed (stored absent → first operand FALSE) — an ABSENT
// stored bucket flows the corrupt automation-data usesMax leg ('abc' survives
// the `??`) into currentCount the same way. `NaN <= 0` is FALSE: the depleted
// gate would PASS and the confirm's spend would write NaN−1 (counter back to
// "full" = infinite casts). The guard validates the resolved counter's
// finitude REGARDLESS of stored presence (the healingHandler:626 /
// reactionDamageHandler:181 fail-closed idiom). A corrupt max is a
// developer/data defect, NOT an exhaustion face: refuse loudly naming the
// defect, ZERO writes, no depletion popup. Finiteness, not typeof. Returns
// null on the corrupt face; the finite currentCount otherwise.
function readDragonCompanionCount(playerName, freeCastCountKey, usesMax, campaignName) {
    const stored = getRuntimeValue(playerName, freeCastCountKey, campaignName);
    const currentCount = Number(stored ?? usesMax);
    if (!Number.isFinite(currentCount)) {
        console.error(`[dragonCompanionHandler] Refusing Dragon Companion free cast — ${freeCastCountKey} is not a finite number (corrupt stored bucket or corrupt automation usesMax):`, playerName, { stored, usesMax });
        return null;
    }
    return currentCount;
}

// The corrupt-counter refusal face (handle gate + confirm spend): honest
// popup, NO depletion copy, no log row — see readDragonCompanionCount.
function dragonCompanionCorruptRefusal(featureName, freeCastCountKey, auto) {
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
    const featureName = action.name || 'Dragon Companion';

    const freeCastCountKey = `_${featureName.replace(/\s+/g, '_')}_freeCastCount`;
    const currentCount = readDragonCompanionCount(playerName, freeCastCountKey, auto.usesMax, campaignName);

    if (currentCount === null) {
        return dragonCompanionCorruptRefusal(featureName, freeCastCountKey, auto);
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
        modalName: HANDLER_MODAL,
        payload: {
            action,
            playerStats,
            campaignName,
            noConcentrationOption: true,
        },
    };
}

export async function confirmDragonCompanion(action, playerStats, campaignName, noConcentration) {
    const auto = action.automation;
    const playerName = playerStats.name;
    const featureName = action.name || 'Dragon Companion';

    const freeCastCountKey = `_${featureName.replace(/\s+/g, '_')}_freeCastCount`;
    const currentCount = readDragonCompanionCount(playerName, freeCastCountKey, auto.usesMax, campaignName);

    if (currentCount === null) {
        return dragonCompanionCorruptRefusal(featureName, freeCastCountKey, auto);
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

    const spellName = auto.spell || 'Summon Dragon';
    const noConcLabel = noConcentration ? ' Does not require Concentration.' : '';
    const durLabel = noConcentration ? ' Duration: 1 minute.' : '';

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: featureName,
            description: `${featureName}: Free cast of ${spellName} (${newCount} remaining).${noConcLabel}${durLabel}<br/><br/><em>Open your spell sheet and cast ${spellName} normally — no spell slot or material components will be consumed.</em>`,
            automation: { ...auto, noConcentration },
        },
    };
}
