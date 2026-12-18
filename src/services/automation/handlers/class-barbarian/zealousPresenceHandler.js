import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { addEntry } from '../../../ui/logService.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';
import { getRuntimeUsesKey } from '../../../shared/usesKey.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { toggleBuff } from '../../common/buffToggle.js';
import { isWithinRange } from '../../../rules/combat/rangeCheck.js';
import { rangeToFeet } from '../../../rules/combat/rangeValidation.js';

const ZEALOUS_PRESENCE_KEY = 'zealousPresenceActive';

function infoPopup(action, auto, description) {
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description,
            automation: auto,
        },
    };
}

// Handle uses and rage expenditure (same pattern as saveAttackHandler.js).
// Returns an info-popup when exhausted, or null when a use was consumed.
async function expendUseOrRage(action, auto, playerStats, campaignName) {
    const playerName = playerStats.name;
    const maxUses = auto.usesMax ?? auto.uses ?? 0;
    if (maxUses <= 0) return null;

    const usedUpPopup = infoPopup(action, auto, `${action.name} has been used and cannot be used again until a long rest.`);
    const usesKey = auto.resourceKey || getRuntimeUsesKey(action.name);
    const currentUses = Number(getRuntimeValue(playerName, usesKey, campaignName) ?? maxUses);
    if (currentUses > 0) {
        await setRuntimeValue(playerName, usesKey, currentUses - 1, campaignName);
        return null;
    }

    if (auto.recharge !== 'long_rest_or_expend_rage') {
        // W13=A refusal row (popup kept): uses-exhausted leg. Before any
        // decrement/payment — "Nothing spent." stays honest on both legs.
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerName, reason: 'no_uses_remaining', why: 'no uses remaining (recharges on a Long Rest).' });
        return usedUpPopup;
    }

    const storedRage = getRuntimeValue(playerName, 'ragePoints', campaignName);
    const currentRage = storedRage != null ? Number(storedRage) : (playerStats._trackedResources?.ragePoints?.current ?? 0);
    // Validate-first guard (fixpass#18 NaN-GATE family idiom, revivificationHandler
    // run2#1831 precedent): a non-numeric ragePoints bucket coerces to NaN through
    // Number(), and `NaN <= 0` is FALSE — the gate below would PASS and the spend
    // would write NaN into the runtime store. Refuse loudly naming the defect,
    // ZERO writes; never repair or silently coerce the corrupt bucket. A corrupt
    // store is NOT a uses-exhausted W13=A row, so no refusal-log row is added.
    // Finite faces (numeric strings included) are untouched — this checks
    // finiteness, not typeof.
    if (storedRage != null && !Number.isFinite(currentRage)) {
        console.error('[zealousPresence] Refusing rage-point spend — stored ragePoints is not a finite number:', playerName, storedRage);
        return usedUpPopup;
    }
    if (currentRage <= 0) {
        // W13=A refusal row (popup kept): uses exhausted AND the rage pool is
        // empty — compound token per the illusorySelfHandler
        // no_uses_remaining_no_slots precedent.
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerName, reason: 'no_uses_remaining_no_rage_points', why: 'no uses remaining and no Rage points available to expend instead (recharges on a Long Rest).' });
        return usedUpPopup;
    }

    await setRuntimeValue(playerName, 'ragePoints', currentRage - 1, campaignName);
    return null;
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;
    const playerName = playerStats.name;

    // Check if Zealous Presence is already active
    const isActive = getRuntimeValue(playerName, ZEALOUS_PRESENCE_KEY, campaignName);
    if (isActive) {
        return infoPopup(action, auto, `${action.name} is already active.`);
    }

    const exhausted = await expendUseOrRage(action, auto, playerStats, campaignName);
    if (exhausted) return exhausted;

    // CLA-394: Gather creature targets from combat context (exclude self),
    // range-gated to "within 60 feet" (CLA-378 recipe — gridless resolves
    // lenient, but the gate is consulted).
    const combatSummary = await getCombatContext(campaignName);
    const rangeFt = rangeToFeet(auto.range || '60_ft');
    const creatureTargets = [];
    if (combatSummary?.creatures) {
        for (const c of combatSummary.creatures) {
            if (c.name === playerName) continue;
            const inRange = await isWithinRange(playerName, c.name, rangeFt);
            if (inRange) {
                creatureTargets.push({ name: c.name });
            }
        }
    }

    return {
        type: 'modal',
        modalName: 'zealousPresenceTarget',
        payload: {
            action,
            playerStats,
            campaignName,
            creatureTargets,
            maxTargets: auto.targets || 10,
        },
    };
}

export async function confirmZealousPresence(action, playerStats, campaignName, targetNames) {
    const playerName = playerStats.name;
    const auto = action.automation;
    const finalTargets = (targetNames || []).slice(0, auto.targets || 10);

    // FT-046 slice-then-gate idiom (owner ruling 2026-12-17; siblings
    // confirmEncouragingSong / confirmPsychicWhispers): the ENTIRE mutation
    // commit gates on a NON-EMPTY target slice — the activation flag stamp AND
    // the per-target buff/expiration grants. A zero-target confirm stamps no
    // flag: pre-fix the flag latched with its clear-expiration trapped inside
    // the per-target loop, so an empty selection left zealousPresenceActive
    // STUCK TRUE forever and the handle() already-active gate blocked every
    // future use. Only the honest ability_use row + popup commit on empty.
    if (finalTargets.length > 0) {
        // Activate the Zealous Presence marker
        await setRuntimeValue(playerName, ZEALOUS_PRESENCE_KEY, true, campaignName);

        // Apply buff to each selected creature. CLA-394: toggleBuff signature is
        // (source, name, auto, campaign, target) — pass the barbarian as source so
        // buff attribution reads sourceCharacter=DraconicDragon, not the target.
        for (const targetName of finalTargets) {
            toggleBuff(
                playerName,
                'Zealous Presence',
                {
                    effect: 'advantage_attacks_and_saves',
                    duration: auto.duration || 'until_start_of_next_turn',
                },
                campaignName,
                targetName
            );

            // Register expiration for start of barbarian's next turn
            addExpiration({ attackerName: playerName, targetName, effects: [
                { type: 'remove_active_buff', buffName: 'Zealous Presence' },
                { type: 'clear_runtime_value', creatureName: playerName, key: ZEALOUS_PRESENCE_KEY }
            ], campaignName, rounds: undefined, expireOnCreatureName: playerName });
        }
    }

    // Log the ability use
    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: action.name,
        description: `${playerName} activated Zealous Presence, granting Advantage on attack rolls and saving throws to ${finalTargets.join(', ') || 'no one'} until the start of their next turn.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[zealousPresence] Error:', e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: auto.type,
            description: `${action.name} activated! Granting Advantage on attack rolls and saving throws to ${finalTargets.length} target(s) (${finalTargets.join(', ') || 'none'}).`,
            automation: auto,
        },
    };
}
