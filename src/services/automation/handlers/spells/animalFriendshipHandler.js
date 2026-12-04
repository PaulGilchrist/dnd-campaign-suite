import { buildSaveDc, createSaveListener } from '../../common/savePrompt.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';

import { addExpiration } from '../../../rules/effects/expirations.js';
import { rollSaveForCreature } from '../../../rules/combat/applyDamage.js';

import { sendSaveResult } from '../../../combat/conditions/savePromptService.js';
import { storeSpellLastAttack, addTargetResult } from '../../common/damageRollback.js';
import { isCreatureDead } from '../../../shared/hpModifier.js';

function dispatchSaveResult({ campaignName, promptId, targetName, saveType, saveDc, saveResult }) {
    sendSaveResult(campaignName, targetName, {
        promptId,
        success: saveResult.success,
        roll: saveResult.roll,
        total: saveResult.total,
        saveBonus: saveResult.bonus,
        rawRolls: saveResult.rawRolls,
    });

    window.dispatchEvent(new CustomEvent('save-result', {
        detail: {
            promptId,
            targetName,
            saveType,
            saveDc,
            success: saveResult.success,
            roll: saveResult.roll,
            total: saveResult.total,
            saveBonus: saveResult.bonus,
            rawRolls: saveResult.rawRolls,
        },
    }));
}

/**
 * Track that Animal Friendship was cast on a target so we can end the spell
 * if the caster or allies deal damage to that target.
 */
function trackAnimalFriendshipTarget(casterName, targetName, campaignName) {
    const key = `_animalFriendship_${casterName}_${targetName}`;
    setRuntimeValue('campaign', key, true, campaignName);
}

/**
 * Remove the Animal Friendship tracking for a target (spell ends).
 */
function untrackAnimalFriendshipTarget(casterName, targetName, campaignName) {
    const key = `_animalFriendship_${casterName}_${targetName}`;
    setRuntimeValue('campaign', key, null, campaignName);
}

/**
 * Check if Animal Friendship is active on a target.
 */
function isAnimalFriendshipActive(casterName, targetName, campaignName) {
    const key = `_animalFriendship_${casterName}_${targetName}`;
    return getRuntimeValue('campaign', key, campaignName) === true;
}

/**
 * End Animal Friendship early for a specific target (e.g., due to damage).
 */
export function endAnimalFriendshipEarly(casterName, targetName, campaignName) {
    if (!isAnimalFriendshipActive(casterName, targetName, campaignName)) return;

    // Remove charmed condition
    const conditions = getRuntimeValue(targetName, 'activeConditions', campaignName) || [];
    const filtered = conditions.filter(c => String(c).toLowerCase() !== 'charmed');
    if (filtered.length !== conditions.length) {
        setRuntimeValue(targetName, 'activeConditions', filtered, campaignName);
    }

    untrackAnimalFriendshipTarget(casterName, targetName, campaignName);

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: casterName,
        abilityName: 'Animal Friendship',
        description: `${targetName} knows it was Charmed by ${casterName} as Animal Friendship ends early due to damage.`,
    }).catch((e) => { console.error("[animalFriendshipHandler:log-error]", e); });
}

async function applyAnimalFriendshipCharm({ campaignName, casterName, action: _action, targetName, dc, saveResult, affectedTargets }) {
    // Apply charmed condition
    const storedConditions = getRuntimeValue(targetName, 'activeConditions', campaignName) || [];
    const conditions = Array.isArray(storedConditions) ? storedConditions : [];
    const filtered = conditions.filter(c => String(c).toLowerCase() !== 'charmed');
    setRuntimeValue(targetName, 'activeConditions', [...filtered, 'charmed'], campaignName);

    await addTargetResult(campaignName, {
        targetName,
        saveResult: 'failure',
        roll: saveResult.roll ?? 0,
        total: saveResult.total ?? 0,
        conditions: ['charmed'],
        appliedDamage: 0,
    });

    // Charm expiry (2026-11-29 OWNER-LAW reversion + fix#40 producer flip,
    // AGENTS.md Duration policy: 1 round = 6 seconds, every authored duration
    // stores FINITE at that rate). Disk BY-name law: public/data/spells.json
    // + 2024/spells.json 'Animal Friendship' duration: "24 hours" ⇒ FINITE
    // 14,400 rounds (24h × 60 min × 10 rounds/hr) carrying the DAY-SCALE
    // sweep marker until:'longRest' (AGENTS.md names Animal Friendship in
    // the ≥24-hour class; expirationQueue.js:222-234 SWEEP_CLASS_SEAMS — a
    // long rest (or count maturity / manual GM action) drains it; a new
    // initiative roll or a SHORT rest must NEVER drain a 24-hour charm. The
    // old until:'combat' blanket wiped it at the next initiative roll —
    // over-conversion vs the textbook). The fix#24-era Infinity sentinel is
    // RETIRED. Counts advance only at round seams — never a wall-clock
    // (AGENTS.md no-game-timers law). The took-damage early-end leg
    // (endAnimalFriendshipEarly) stays the engine's RAW "ends if you damage
    // it" path.
    addExpiration({ attackerName: casterName, targetName, effects: [
        { type: 'charmed', condition: 'charmed' },
    ], campaignName, rounds: 14400, until: 'longRest' });

    // Track for early end on damage
    trackAnimalFriendshipTarget(casterName, targetName, campaignName);

    addEntry(campaignName, {
        type: 'condition',
        action: 'applied',
        characterName: targetName,
        condition: 'Charmed',
        reason: 'Animal Friendship spell',
        note: `${targetName} is Charmed by ${casterName} and regards them as a friendly acquaintance. The spell ends if ${casterName} or allies deal damage to ${targetName}.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[animalFriendship] Error:", e); });

    addEntry(campaignName, {
        type: 'save_result',
        characterName: casterName,
        rollType: 'save-animal-friendship',
        targetName,
        saveDc: dc,
        saveType: 'WIS',
        success: false,
        description: `${targetName} failed WIS save against Animal Friendship and is Charmed.`,
    }).catch((e) => { console.error("[animalFriendship] Error:", e); });

    affectedTargets.push(`${targetName} is Charmed by Animal Friendship.`);
}

/**
 * Death-gate belt (canonical isCreatureDead model, gateRevivify sibling):
 * resolveBeasts already keeps corpses out of the picker, but a Beast can
 * still die during the picker dwell — refuse the stale listing with an
 * honest animal_friendship_refused row (the refuse-must-log law, mage_armor_-
 * and revivify_refused family) and ZERO other writes: no save listener, no
 * save roll, no condition, no clock, no tracking key. Returns the living
 * targets and how many corpses were refused.
 */
function refuseDeadTargets(targets, cs, { campaignName, casterName, spellName }) {
    const livingTargets = [];
    let refusedCount = 0;
    for (const targetName of targets) {
        if (isCreatureDead(cs, targetName)) {
            refusedCount++;
            addEntry(campaignName, {
                type: 'automation',
                automationType: 'animal_friendship_refused',
                reason: 'dead_target',
                characterName: casterName,
                abilityName: spellName,
                spellName,
                targetName,
                description: `${targetName} is dead — Animal Friendship requires a living Beast. No effect.`,
                timestamp: Date.now(),
            }).catch((e) => { console.error("[animalFriendship] Error:", e); });
        } else {
            livingTargets.push(targetName);
        }
    }
    return { livingTargets, refusedCount };
}

// Honest disclosure of refused corpses in the result popup copy.
function withRefusalNote(summary, refusedCount) {
    return refusedCount > 0
        ? `${summary} ${refusedCount} target(s) refused — Animal Friendship requires a living Beast.`
        : summary;
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation || {};
    const dc = buildSaveDc(auto, playerStats);

    const casterName = playerStats.name;
    const targetNames = auto.targetNames || [];
    const slotLevel = action.spellSlotLevel || 1;
    const maxTargets = slotLevel;

    storeSpellLastAttack(campaignName, {
        casterName,
        spellName: action.name,
        saveType: 'WIS',
        saveDc: dc,
        attackScope: 'aoe',
    });

    const cs = await getCombatContext(campaignName);
    const csForTracking = cs || await getCombatContext(campaignName);

    let affectedCount = 0;
    let savedCount = 0;
    const affectedTargets = [];

    // Limit to maxTargets based on slot level; corpses are refused at the belt.
    const { livingTargets: targets, refusedCount } = refuseDeadTargets(
        targetNames.slice(0, maxTargets), csForTracking,
        { campaignName, casterName, spellName: action.name },
    );

    for (const targetName of targets) {
        const { promptId, promise } = createSaveListener(campaignName, {
            targetName,
            saveType: 'WIS',
            saveDc: dc,
            dcSuccess: 'none',
            disadvantage: action.metaCtx?.metamagicHeighten,
            condition: 'charmed',
        });

        addEntry(campaignName, {
            type: 'ability_use',
            characterName: casterName,
            abilityName: action.name,
            description: `${casterName} casts Animal Friendship on ${targetName}! ${targetName} must make a WIS save (DC ${dc}) or become Charmed.`,
            promptId,
        }).catch((e) => { console.error("[animalFriendship] Error:", e); });

        // Auto-roll NPC saves
        if (csForTracking?.creatures) {
            const creature = csForTracking.creatures.find(c => c.name === targetName);
            if (creature && creature.type === 'npc') {
                const saveResult = rollSaveForCreature(creature, 'WIS', dc, false, false);
                dispatchSaveResult({ campaignName, promptId, targetName, saveType: 'WIS', saveDc: dc, saveResult });
            }
        }

        const saveResult = await promise;

        if (saveResult.success) {
            savedCount++;
            await addTargetResult(campaignName, {
                targetName,
                saveResult: 'success',
                roll: saveResult.roll ?? 0,
                total: saveResult.total ?? 0,
                conditions: [],
                appliedDamage: 0,
            });
            addEntry(campaignName, {
                type: 'save_result',
                characterName: casterName,
                rollType: 'save-animal-friendship',
                targetName,
                saveDc: dc,
                saveType: 'WIS',
                success: true,
                description: `${targetName} succeeded on WIS save against Animal Friendship.`,
            }).catch((e) => { console.error("[animalFriendship] Error:", e); });
        } else {
            affectedCount++;
            await applyAnimalFriendshipCharm({ campaignName, casterName, action, targetName, dc, saveResult, affectedTargets });
        }
    }

    const summary = affectedCount > 0
        ? `Animal Friendship affects ${affectedCount} creature(s). ${savedCount} creature(s) saved. ${affectedTargets.join(' ')} Affected creatures are Charmed and regard ${casterName} as a friendly acquaintance. The spell ends for a target if ${casterName} or allies deal damage to it.`
        : `No creatures affected by Animal Friendship. ${savedCount} creature(s) saved.`;

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: withRefusalNote(summary, refusedCount),
        },
    };
}

export { isAnimalFriendshipActive };
