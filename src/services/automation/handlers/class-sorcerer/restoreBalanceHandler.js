import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { getAbilityModifier } from '../../../shared/abilityLookup.js';
import { armRestoreBalance, isRestoreBalanceArmed } from '../../../combat/restoreBalanceState.js';
import { getRuntimeUsesKey } from '../../../shared/usesKey.js';

export async function handle(action, playerStats, campaignName) {
    const featureName = action.name || 'Restore Balance';
    const playerName = playerStats.name;

    const chaMod = getAbilityModifier(playerStats.abilities, 'CHA');
    const usesMax = Math.max(1, chaMod);

    const usesKey = getRuntimeUsesKey(featureName);

    const storedUses = getRuntimeValue(playerName, usesKey);
    const currentUses = Number(storedUses ?? usesMax);

    // Validate-first guard (fixpass#842 NaN-GATE TIER-2 FENCE S lane 7, the
    // autoRerollHandler:315-334 twin — SINGLE-operand form per the SESSION 29
    // wave-77 absent-stored ruling, digest #25 residual): a corrupt stored
    // bucket coerces to NaN, AND — the divergent face the TIER-2 two-operand
    // presence form missed (stored absent → first operand FALSE) — an ABSENT
    // stored bucket flows the non-finite usesMax leg (CHA-modifier arithmetic
    // over playerStats — not provably finite) into currentUses the same way.
    // `NaN <= 0` is FALSE: the zero gate below would PASS and the spend would
    // write NaN−1 (counter back to "full" = infinite uses). The guard validates
    // the resolved counter's finitude REGARDLESS of stored presence (the
    // healingHandler:626 / reactionDamageHandler:181 fail-closed idiom). The
    // guard sits ABOVE the armed check (a corrupt counter never consults armed
    // state, matching the zero-uses face). Refuse loudly naming the defect,
    // ZERO writes (no spend, no arm), no refusal row. Finiteness, not typeof.
    if (!Number.isFinite(currentUses)) {
        console.error(`[restoreBalanceHandler] Refusing Restore Balance spend — ${usesKey} is not a finite number (corrupt stored bucket or corrupt uses max):`, playerName, { storedUses, usesMax });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: featureName,
                description: `${featureName} could not be used — its stored ${usesKey} counter is invalid. Nothing was spent.`,
                automation: action.automation,
            },
        };
    }

    if (currentUses <= 0) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: featureName,
                description: `No uses remaining. Recharges on a Long Rest.`,
                automation: action.automation,
            },
        };
    }

    if (isRestoreBalanceArmed(playerName, campaignName)) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: featureName,
                description: `${featureName} is already armed — the next d20 roll with Advantage or Disadvantage by a creature you can see within 60 feet will be a normal roll.`,
                automation: action.automation,
            },
        };
    }

    await setRuntimeValue(playerName, usesKey, currentUses - 1, campaignName);
    await armRestoreBalance(playerName, Date.now(), campaignName);

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: featureName,
        description: `${playerName} used ${featureName} (Reaction). Armed: the next d20 roll with Advantage or Disadvantage by a creature you can see within 60 feet is without Advantage or Disadvantage. Uses: ${currentUses - 1}/${usesMax}.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[restoreBalance] Error:", e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: featureName,
            description: `${featureName} armed: the next d20 roll with Advantage or Disadvantage by a creature you can see within 60 feet will be without Advantage or Disadvantage. Uses: ${currentUses - 1}/${usesMax}.`,
            automation: action.automation,
        },
        resolved: true, // ledger #21 Design I — uses spent + the breaker armed (committed use); charges the reaction
    };
}
