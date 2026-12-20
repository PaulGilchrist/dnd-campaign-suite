import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { toggleBuff } from '../../common/buffToggle.js';
import { addEntry } from '../../../ui/logService.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';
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
        // W13=A refusal row (popup kept): 'insufficient_level' — no fleet level
        // token exists yet; why mirrors the popup copy. Before any spend.
        logFeatureRefusal(campaignName, {
            featureName: displayName,
            characterName: playerStats.name,
            reason: 'insufficient_level',
            why: `requires character level ${auto.minLevel} (you are currently level ${playerStats.level}).`,
        });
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
        const storedUses = getRuntimeValue(playerStats.name, usesKey, campaignName);
        const currentUses = Number(storedUses ?? maxUses);
        // Validate-first guard (fixpass#842 NaN-GATE TIER-2 FENCE S lane 2 —
        // the reactionDamageHandler:685-703 two-operand precedent): a corrupt
        // stored bucket coerces to NaN, and `NaN <= 0` is FALSE — the zero gate
        // below would PASS and the consumeUses decrement would write NaN−1
        // (counter back to "full" = infinite uses). The maxUses leg reads
        // automation data (auto.usesMax ?? auto.uses ?? 1 — not provably
        // finite from this expression), so only a PRESENT non-finite stored
        // bucket is refused; an absent key keeps the rules-true maxUses
        // baseline. Refuse loudly naming the defect, ZERO writes, no
        // no_uses_remaining refusal row (developer guard — a corrupt store is
        // NOT an exhaustion face). Finiteness, not typeof. The shared gate
        // covers BOTH entry legs (handle + confirmCelestialRevelation).
        if (storedUses != null && !Number.isFinite(currentUses)) {
            console.error(`[celestialRevelationHandler] Refusing Celestial Revelation uses gate — stored ${usesKey} is not a finite number:`, playerStats.name, storedUses);
            return {
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: displayName,
                    description: `${displayName} could not be used — its stored ${usesKey} counter is invalid. Nothing was spent.`,
                    automation: auto,
                },
            };
        }
        if (currentUses <= 0) {
            // W13=A refusal row (popup kept): no_uses_remaining, why matching
            // the autoRerollHandler/tempHpBuffHandler Long Rest precedent.
            // Sits BEFORE the consumeUses decrement — "Nothing spent." is
            // honest on both entry legs (handle + confirm).
            logFeatureRefusal(campaignName, {
                featureName: displayName,
                characterName: playerStats.name,
                reason: 'no_uses_remaining',
                why: 'no uses remaining (recharges on a Long Rest).',
            });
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

    // Apply the chosen transformation's option-specific bookkeeping.
    if (chosenOption === 'Heavenly Wings') {
        // BUG fix 2026-12-03: this lane used to dispatch its own buff back into
        // buffHandler's generic temp_buff lane. Because the toggleBuff above had
        // ALREADY added the buff, buildLongRestRechargePopup's
        // `buffActive && !used` fall-through fired on every successful commit —
        // writing a FALSE `heavenly_wings_refused` chronicle row and laundering
        // the refusal copy into the success popup. The CR handler is the ONE
        // owner of this buff: the clock above (10 rounds, until:'combat') and
        // the ability_use audit below stay; the only CLA-096 bookkeeping owed
        // here is the once-per-Long-Rest flag, stamped directly. CLA-130: the
        // flag is registered in LONG_REST_RESOURCES (restRules-constants.js) so
        // the Long Rest re-arms it.
        // CLA-048: no handleAttackRider dispatch here either — the Radiant rider
        // is a passive consumed by buildCelestialRevelationStep
        // (attackRollBonuses.js) off the collected automation.passives, same as
        // Inner Radiance/Necrotic Shroud (dispatch parity). The old dispatch
        // only double-logged a second ability_use and appended a false "ready"
        // line to the confirm popup.
        await setRuntimeValue(playerStats.name, 'heavenlyWingsUsed', true, campaignName);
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

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: 'Celestial Revelation',
            description: `Transforming into ${chosenOption}. ${effectConfig.description} The transformation lasts for 1 minute or until you end it.`,
            automation: auto,
        },
    };
}
