import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';

export async function handle(action, playerStats, campaignName) {
    const auto = action.automation;
    const featureName = action.name || 'Contact Patron';
    const playerName = playerStats.name;

    const usesMax = auto.uses || 1;
    const freeCastCountKey = `_${featureName.replace(/\s+/g, '_')}_freeCastCount`;
    const storedCount = getRuntimeValue(playerName, freeCastCountKey, campaignName);
    const currentCount = Number(storedCount ?? usesMax);

    // Validate-first guard (fixpass#842 census NaN-GATE TIER-2 FENCE W lane 3 —
    // the warpingImplosionHandler readImplosionUses twin, same auto.uses default
    // leg): a corrupt stored bucket coerces to NaN through Number(), and
    // `NaN <= 0` is FALSE — the zero gate below would PASS and the spend would
    // write NaN−1 (counter back to "full" = infinite uses). TWO-operand presence
    // form: the default leg reads automation data (auto.uses || 1 — not provably
    // finite from this expression), so only a PRESENT non-finite stored bucket is
    // refused; an absent key keeps the rules-true default leg. Refuse loudly
    // naming the defect, ZERO writes, no refusal-log row (developer guard — a
    // corrupt store is NOT an exhaustion face). Finiteness, not typeof.
    if (storedCount != null && !Number.isFinite(currentCount)) {
        console.error(`[contactPatronHandler] Refusing Contact Patron uses gate — stored ${freeCastCountKey} is not a finite number:`, playerName, storedCount);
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

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: featureName,
            description: `${featureName}: Contact Other Plane is prepared and ready to cast without expending a spell slot. You automatically succeed on the spell's saving throw. (${newCount} remaining).`,
            automation: auto,
        },
    };
}
