import { buildSaveDc, createSaveListener, createAutoResolvedSave } from '../../common/savePrompt.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';

import { addExpiration } from '../../../rules/effects/expirations.js';
import { rollSaveForCreature } from '../../../rules/combat/applyDamage.js';

import { storeSpellLastAttack, addTargetResult } from '../../common/damageRollback.js';
import { isCreatureDead } from '../../../shared/hpModifier.js';

// The took-damage early-end leg is the GENERIC `removeCombatConditionsOnDamage`
// lane (applyDamage.js) — it strips `charmed` with an honest `Condition
// Broken … Charmed` row for every charm, Animal Friendship included. The
// handler's old per-caster/per-target Animal-Friendship tracking trio
// (track/untrack/isActive/endEarly) had ZERO production importers and was
// deleted 2026-12-04 (dead-write hygiene, exact sibling precedent: the
// blindnessDeafness victim-flag delete 14dcc21cf).

async function applyAnimalFriendshipCharm({ campaignName, casterName, targetName, dc, saveResult, affectedTargets }) {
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
    // (AGENTS.md no-game-timers law). The took-damage early-end leg is the
    // generic removeCombatConditionsOnDamage lane in applyDamage.js (see the
    // module note above).

    addExpiration({ attackerName: casterName, targetName, effects: [
        { type: 'charmed', condition: 'charmed' },
    ], campaignName, rounds: 14400, until: 'longRest' });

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

// One target's save lane: an NPC beast rolls synchronously at cast time via
// the prompt-free auto lane (Blindness/Deafness isNpc law — a save this
// handler rolls itself never arms a prompt), everything else parks the
// interactive save prompt through createSaveListener.
function armTargetSave({ campaignName, saveConfig, cs, targetName, dc }) {
    const creature = cs?.creatures?.find(c => c.name === targetName);
    if (creature && creature.type === 'npc') {
        return createAutoResolvedSave(campaignName, saveConfig, rollSaveForCreature(creature, 'WIS', dc, false, false));
    }
    return createSaveListener(campaignName, saveConfig);
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation || {};
    const dc = buildSaveDc(auto, playerStats);

    const casterName = playerStats.name;
    const targetNames = auto.targetNames || [];
    // Class A #1077 (B5-13 no-fallback law — #1072-fu2 handler-side slot family):
    // the retired `|| 1` tail FABRICATED Animal Friendship's base slot onto a
    // corrupt cast row (no paid slot) — the fabricated value drove maxTargets
    // (the target-cap slice) and the save lane. Validate-first (== null — a
    // legal level 0 flows through), loud console.error naming the defect + the
    // corrupt row, honest refusal (null — console-only per the B3-1/A5 family
    // shape), zero writes: the guard sits BEFORE storeSpellLastAttack, so no
    // tracking write, no save prompt, no condition write, no log row. The
    // producer (animalFriendshipService, #1063) folds metaCtx.slotLevel/spell.level
    // into spellSlotLevel and throws when both are missing — this guard is the
    // handler-side belt for any other dispatch lane.
    if (action.spellSlotLevel == null) {
        console.error(`[animalFriendshipHandler] handle: refusing cast — no slot level resolves (action.spellSlotLevel missing); corrupt cast row ${JSON.stringify(action.spell ?? null)} (developer/data issue — console-only per family law). No popup, no write.`);
        return null;
    }
    const slotLevel = action.spellSlotLevel;
    const maxTargets = slotLevel;

    storeSpellLastAttack(campaignName, {
        casterName,
        spellName: action.name,
        saveType: 'WIS',
        saveDc: dc,
        attackScope: 'aoe',
        // fixpass#1256 (S225 staged plan batch 1 — SP-002/CLA-086 lane): the
        // PAID slot level rides the stamp so an upcast cast resolves at the
        // slot the economy charged (the validate-first guard above guarantees
        // it; runAnimalFriendship forwards the CLA-086 carrier as the paid
        // level — the #1253 trace's in-family exception).
        overchannelSpellLevel: slotLevel,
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
        // B7-A #25 (2026-12-20): the metaCtx.metamagicHeighten disadvantage threading was DELETED as dead — the sole producer (animalFriendshipService) never stamps action.metaCtx; re-thread Heightened Spell when a producer lands.
        const saveConfig = {
            targetName,
            saveType: 'WIS',
            saveDc: dc,
            dcSuccess: 'none',
            condition: 'charmed',
        };

        const { promptId, promise } = armTargetSave({ campaignName, saveConfig, cs: csForTracking, targetName, dc });

        addEntry(campaignName, {
            type: 'ability_use',
            characterName: casterName,
            abilityName: action.name,
            description: `${casterName} casts Animal Friendship on ${targetName}! ${targetName} must make a WIS save (DC ${dc}) or become Charmed.`,
            promptId,
        }).catch((e) => { console.error("[animalFriendship] Error:", e); });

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
            await applyAnimalFriendshipCharm({ campaignName, casterName, targetName, dc, saveResult, affectedTargets });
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
