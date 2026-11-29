import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { toggleBuff } from '../../common/buffToggle.js';
import { addEntry } from '../../../ui/logService.js';
import { handle as handleBuff } from '../buffs/buffHandler.js';
import { handle as handleCondition } from '../buffs/conditionHandler.js';

const TRANSFORMATION_EFFECTS = {
    'Heavenly Wings': {
        buffEffect: 'fly_speed_equals_walk_speed',
        description: 'Two spectral wings sprout from your back. You gain a Fly Speed equal to your Speed.',
    },
    'Inner Radiance': {
        buffEffect: 'inner_radiance',
        description: 'Searing light radiates from your eyes and mouth. You shed Bright Light in a 10-foot radius and Dim Light for an additional 10 feet. At the end of each of your turns, each creature within 10 feet takes Radiant damage equal to your Proficiency Bonus.',
    },
    'Necrotic Shroud': {
        buffEffect: 'necrotic_shroud',
        description: 'Your eyes become pools of darkness, and flightless wings sprout from your back.',
    },
};

// Shared level + uses gate for Celestial Revelation (handle + confirm).
// Returns a refusal popup, or null when the feature may proceed.
// When consumeUses is true, decrements the resource before returning null.
async function celestialRevelationGates(playerStats, auto, displayName, campaignName, consumeUses) {
    // Check level gate
    if (auto.minLevel && playerStats.level < auto.minLevel) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: displayName,
                description: `Celestial Revelation requires character level ${auto.minLevel}. You are currently level ${playerStats.level}.`,
                automation: auto,
            },
        };
    }

    // Check uses-based recharge (shared across all three options)
    const maxUses = auto.usesMax ?? auto.uses ?? 1;
    if (maxUses > 0) {
        const usesKey = auto.resourceKey || '_celestialRevelationUses';
        const currentUses = Number(getRuntimeValue(playerStats.name, usesKey, campaignName) ?? maxUses);
        if (currentUses <= 0) {
            return {
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: displayName,
                    description: `${displayName} has been used and cannot be used again until a Long Rest.`,
                    automation: auto,
                },
            };
        }
        if (consumeUses) {
            await setRuntimeValue(playerStats.name, usesKey, currentUses - 1, campaignName);
        }
    }
    return null;
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;

    const refusal = await celestialRevelationGates(playerStats, auto, action.name, campaignName, false);
    if (refusal) return refusal;

    // Present choice modal for transformation option
    return {
        type: 'modal',
        modalName: 'celestialRevelation',
        payload: {
            action,
            playerStats,
            campaignName,
        },
    };
}

async function applyHeavenlyWings(chosenOption, playerStats, campaignName) {
    const popupDescriptions = [];

    // temp_buff for fly speed
    const buffResult = await handleBuff({
        name: chosenOption,
        automation: {
            type: 'temp_buff',
            effect: 'fly_speed_equals_walk_speed',
            duration: '1_minute',
            recharge: 'long_rest',
            casting_time: '1 bonus action',
        },
    }, playerStats, campaignName, null);
    if (buffResult?.type === 'popup' && buffResult.payload?.description) {
        popupDescriptions.push(buffResult.payload.description);
    }

    // CLA-048: no handleAttackRider dispatch here — the Radiant rider is a
    // passive consumed by buildCelestialRevelationStep (attackRollBonuses.js)
    // off the collected automation.passives, same as Inner Radiance/Necrotic
    // Shroud (dispatch parity). The old dispatch only double-logged a second
    // ability_use and appended a false "ready" line to the confirm popup.
    return popupDescriptions;
}

async function applyNecroticShroud(chosenOption, playerStats, campaignName) {
    const conditionResult = await handleCondition({
        name: chosenOption,
        automation: {
            type: 'set_condition',
            saveType: 'CHA',
            saveAbility: 'CHA',
            saveDc: 'ability',
            condition: 'frightened',
            range: '10 ft',
            duration: 'until_end_of_next_turn',
            casting_time: '1 bonus action',
        },
    }, playerStats, campaignName, null);

    if (conditionResult?.type === 'modal' && conditionResult.modalName === 'setCondition') {
        return {
            type: 'setCondition',
            payload: conditionResult.payload,
        };
    }
    return null;
}

export async function confirmCelestialRevelation(playerStats, chosenOption, campaignName) {
    const auto = {
        type: 'celestial_revelation',
        options: ['Heavenly Wings', 'Inner Radiance', 'Necrotic Shroud'],
        chooseOne: true,
        recharge: 'long_rest',
        casting_time: '1 bonus action',
        minLevel: 3,
    };

    const refusal = await celestialRevelationGates(playerStats, auto, 'Celestial Revelation', campaignName, true);
    if (refusal) return refusal;

    // Store the chosen transformation option
    await setRuntimeValue(playerStats.name, '_celestialRevelationOption', chosenOption, campaignName);

    // 2026-11-29 OWNER-LAW reversion (CLA-048 clock; the fix#24-era Infinity
    // sentinel is RETIRED): disk RAW (2024 races.json, Celestial Revelation):
    // "The transformation lasts for 1 minute or until you end it" — FINITE
    // count at 1 round = 6 seconds ⇒ 10 rounds, carrying the until:'combat'
    // sweep marker so sweepCombatScopedExpirations drains it at a new
    // initiative roll, short rest, or long rest even before the count
    // matures (expirationQueue.js:9-22; AGENTS.md Duration policy). The RAW
    // popup copy below stands (the transformation still ends when the player
    // ends it — the earliest seam wins).
    addExpiration({ attackerName: playerStats.name, targetName: playerStats.name, effects: [
        { type: 'remove_active_buff', buffName: chosenOption }
    ], campaignName, rounds: 10, until: 'combat' });

    // Apply the chosen transformation's buff with the correct effect type
    const effectConfig = TRANSFORMATION_EFFECTS[chosenOption] || { buffEffect: chosenOption, description: '' };
    toggleBuff(
        playerStats.name,
        chosenOption,
        { effect: effectConfig.buffEffect, duration: '1_minute' },
        campaignName,
        playerStats.name
    );

    // Dispatch sub-feature automations for the chosen option
    const popupDescriptions = [];

    if (chosenOption === 'Heavenly Wings') {
        popupDescriptions.push(...await applyHeavenlyWings(chosenOption, playerStats, campaignName));
    } else if (chosenOption === 'Inner Radiance') {
        // BUG CLA-198: arm the aura only — the recurring Radiant tick is applied
        // by applyTurnStartEffects (inner_radiance_turn_start) at the turn boundary,
        // never as a burst at the activation moment.
        setRuntimeValue(playerStats.name, 'innerRadianceActive', true, campaignName);
    } else if (chosenOption === 'Necrotic Shroud') {
        const earlyReturn = await applyNecroticShroud(chosenOption, playerStats, campaignName);
        if (earlyReturn) return earlyReturn;
    }

    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: chosenOption,
        description: `${chosenOption} used`,
    }).catch((e) => { console.error('[celestialRevelation] Error:', e); });

    const description = popupDescriptions.length > 0
        ? popupDescriptions.join('. ') + '.'
        : effectConfig.description;

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: 'Celestial Revelation',
            description: `Transforming into ${chosenOption}. ${description} The transformation lasts for 1 minute or until you end it.`,
            automation: auto,
        },
    };
}
