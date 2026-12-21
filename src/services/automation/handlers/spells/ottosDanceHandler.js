import { buildSaveDc, createSaveListener } from '../../common/savePrompt.js';
import { resolveTarget } from '../../common/targetResolver.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { storeSpellLastAttack, addTargetResult } from '../../common/damageRollback.js';
import { clauseDurationClock } from '../../../rules/effects/zoneDurationClock.js';
import { writeTargetEffectsBucket } from '../../../combat/conditions/targetEffectsBucket.js'
import { isCharmedImmune, isConditionImmune2024 } from '../../../rules/features/charmImmunity.js';
import { is2024 } from '../../../rules/rules-helpers.js';

// G2 fix (owner ruling 2026-11-29 D1=B — fix#32-Hex BACKSTOP clock): Otto's
// Irresistible Dance authors a 1-minute CONCENTRATION duration on BOTH ruleset
// disk rows (5e 'Irresistible Dance' — 'Up to 1 minute' + concentration:true;
// 2024 'Otto\'s Irresistible Dance' — 'Concentration, up to 1 minute') ⇒ one
// edition-neutral backstop, {rounds:10, until:'combat'} (canonical parser ×10).
// BACKSTOP ONLY — CONCENTRATION remains the primary ender
// (clearPendingExpirations, concentrationService.js:289, untouched); the
// repeat-WIS-save escape lane ends it earlier by RAW; first seam wins. The
// save-success next-turn anchor leg (processOttoDanceSuccessSave,
// expireOnCreatureName — a 2024-only lane, fix#37) is NOT a hold — untouched.
const CONCENTRATION_BACKSTOP_AUTHORED_DURATION = 'Concentration, up to 1 minute'; // disk-authored duration — PARSED AT CAST TIME via clauseDurationClock (lazy: import-time parses break lanes whose tests mock expirationQueue)


/**
 * Process the initial save success: target dances until end of next turn, speed_zero.
 */
async function processOttoDanceSuccessSave(casterName, targetName, spellName, campaignName) {
    const storedConds = getRuntimeValue(targetName, 'activeConditions', campaignName) || [];
    const conds = Array.isArray(storedConds) ? storedConds : [];
    const filtered = conds.filter(c =>
        String(c).toLowerCase() !== 'speed_zero'
    );
    setRuntimeValue(targetName, 'activeConditions', [...filtered, 'speed_zero'], campaignName);

    addExpiration({ attackerName: casterName, targetName, effects: [
        { type: 'speed_zero', condition: 'speed_zero' },
    ], campaignName, rounds: undefined, expireOnCreatureName: casterName });

    addEntry(campaignName, {
        type: 'condition',
        action: 'applied',
        characterName: targetName,
        condition: 'Speed 0',
        reason: `${spellName} (successful save)`,
        note: `${targetName} dances comically until the end of its next turn, spending all movement in place.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[ottosDance] Error:", e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: spellName,
            description: `${targetName} succeeded on WIS save and dances comically until the end of its next turn, spending all movement in place.`,
        },
    };
}

export async function handle(action, playerStats, campaignName, _mapName, characters) {
    const auto = action.automation || {};
    const dc = buildSaveDc(auto, playerStats);

    const cs = await getCombatContext(campaignName);
    if (!cs?.creatures || cs.creatures.length === 0) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: 'No creatures in combat. Otto\'s Irresistible Dance has no effect.',
            },
        };
    }

    const casterName = playerStats.name;

    storeSpellLastAttack(campaignName, {
        casterName,
        spellName: action.name,
        saveType: 'WIS',
        saveDc: dc,
        attackScope: 'single',
    });

    const targetInfo = await resolveTarget(campaignName, casterName);
    const targetName = targetInfo?.target?.name;

    if (!targetName) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: 'No target selected. Otto\'s Irresistible Dance has no effect.',
            },
        };
    }

    // B2-4 charm-immunity-service-law (W12(a) precedent — sleepService.js
    // isSleepImmune): the 5e Irresistible Dance text ("Creatures that can't be
    // charmed are immune to this spell") is SERVICE-LAW — a charm-immune target
    // in 5e context is UNAFFECTED (the spell does nothing), not a GM reminder.
    // The 2024 text carries no charm clause (is5eCharmContext skips it). This
    // gate BYPASSES BOTH legs — the success leg's speed_zero AND the failed
    // leg's Charmed+speed_zero — the auto-success face mirrors
    // sleepHandler.handleSleepImmuneTarget (save_result success + ledger, zero
    // condition/effect writes).
    if (await isCharmedImmune(targetInfo.target, characters)) {
        await addTargetResult(campaignName, {
            targetName,
            saveResult: 'success',
            roll: null,
            total: null,
            conditions: [],
            appliedDamage: 0,
        });
        addEntry(campaignName, {
            type: 'save_result',
            characterName: casterName,
            rollType: 'save-ottos-dance',
            targetName,
            saveDc: dc,
            saveType: 'WIS',
            success: true,
            description: `${targetName} automatically succeeds against ${action.name} (immune to being charmed) — the spell has no effect.`,
        }).catch((e) => { console.error("[ottosDance] Error:", e); });

        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${targetName} is immune to being charmed — ${action.name} has no effect.`,
            },
        };
    }

    // Ruling 5.7 (owner ruling 2026-12-21) — the 2024 GENERAL condition-immunity
    // rule (2024 PHB p.28): the 2024 text carries no charm clause (the gate above
    // skips 2024 targets), but a 2024 creature immune to the Charmed condition
    // AUTOMATICALLY SUCCEEDS — this effect imposes Charmed (the 2024 face stamps
    // Charmed + speed_zero), so the general rule suppresses the WHOLE effect.
    // Bypasses both legs exactly like the 5e gate above (the success leg's
    // speed_zero AND the failed leg's Charmed+speed_zero). Placed BEFORE the
    // caster-edition branch below: the target's immunity is enforced whatever
    // the caster's rules field says.
    if (await isConditionImmune2024(targetInfo.target, characters, 'charmed')) {
        await addTargetResult(campaignName, {
            targetName,
            saveResult: 'success',
            roll: null,
            total: null,
            conditions: [],
            appliedDamage: 0,
        });
        addEntry(campaignName, {
            type: 'save_result',
            characterName: casterName,
            rollType: 'save-ottos-dance',
            targetName,
            saveDc: dc,
            saveType: 'WIS',
            success: true,
            description: `${targetName} automatically succeeds against ${action.name} (immune to the Charmed condition) — the spell has no effect.`,
        }).catch((e) => { console.error("[ottosDance] Error:", e); });

        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${targetName} is immune to the Charmed condition — ${action.name} has no effect.`,
            },
        };
    }

    // fix#37 (owner ruling SESSION 29 wave-77: "approve ruleset-gating the
    // initial save (5e: none; 2024: keep)") — web-verified against the books
    // 2026-12-20: the initial WIS save is a 2024 ADDITION (PHB'24 p.303: "One
    // creature that you can see within range must make a Wisdom saving throw");
    // the 2014/SRD 5.1 text grants NO saving throw on casting — "The target
    // begins a comic dance in place". Route by the caster's rules field
    // (canonical is2024 reader — explicit-wins, defaults '5e'): the 5e dance
    // resolves IMMEDIATELY below; 2024 keeps the createSaveListener flow
    // unchanged.
    if (!is2024(playerStats)) {
        return await processOttoDance5eImmediateDance({ casterName, targetName, action, dc, campaignName });
    }

    const { promptId, promise } = createSaveListener(campaignName, {
        targetName,
        saveType: 'WIS',
        saveDc: dc,
        dcSuccess: 'none',
        disadvantage: !!action.metaCtx?.metamagicHeighten,
    });

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: casterName,
        abilityName: action.name,
        description: `${casterName} casts Otto's Irresistible Dance on ${targetName}! ${targetName} must make a WIS save (DC ${dc}) or become Charmed.`,
        promptId,
    }).catch((e) => { console.error("[ottosDance] Error:", e); });

    const saveResult = await promise;

    if (saveResult.success) {
        // Successful save: dances comically until end of next turn, speed_zero
        await addTargetResult(campaignName, {
            targetName,
            saveResult: 'success',
            roll: saveResult.roll ?? 0,
            total: saveResult.total ?? 0,
            conditions: [],
            appliedDamage: 0,
        });
        return await processOttoDanceSuccessSave(casterName, targetName, action.name, campaignName);
    }

    // Failed save: apply Charmed + speed_zero conditions
    return await processOttoDanceFailedSave({ casterName, targetName, action, dc, saveResult, campaignName });
}

/**
 * Process the failed save: Charmed + speed_zero conditions, condition meta,
 * concentration badge targetEffect, and log entries.
 */
async function processOttoDanceFailedSave({ casterName, targetName, action, dc, saveResult, campaignName }) {
    const storedConditions = getRuntimeValue(targetName, 'activeConditions', campaignName) || [];
    const conditions = Array.isArray(storedConditions) ? storedConditions : [];
    const filtered = conditions.filter(c =>
        String(c).toLowerCase() !== 'charmed' &&
        String(c).toLowerCase() !== 'speed_zero'
    );
    setRuntimeValue(targetName, 'activeConditions', [...filtered, 'charmed', 'speed_zero'], campaignName);

    // Store condition metadata with DC and ability for recurring WIS save
    const existingMeta = getRuntimeValue(targetName, 'activeConditionMeta', campaignName) || {};
    setRuntimeValue(targetName, 'activeConditionMeta', {
        ...existingMeta,
        charmed: {
            ...(existingMeta.charmed || {}),
            dc,
            ability: 'wis',
        },
    }, campaignName);

    await addTargetResult(campaignName, {
        targetName,
        saveResult: 'failure',
        roll: saveResult.roll ?? 0,
        total: saveResult.total ?? 0,
        conditions: ['charmed', 'speed_zero'],
        appliedDamage: 0,
    });

    addExpiration({ attackerName: casterName, targetName, effects: [
        { type: 'charmed', condition: 'charmed' },
        { type: 'speed_zero', condition: 'speed_zero' },
    ], campaignName, ...clauseDurationClock(CONCENTRATION_BACKSTOP_AUTHORED_DURATION) });

    // Register the spell badge targetEffect. Its `conditions` array and
    // `duration: 'concentration'` let concentrationService remove the badge and
    // both conditions (with a log entry) when concentration breaks.
    const allTargetEffects = [...getRuntimeValue('campaign', 'targetEffects') || []];
    const existingIndex = allTargetEffects.findIndex(
        te => te.target === targetName && te.effect === 'ottos_irresistible_dance' && te.source === casterName
    );
    const danceEffect = {
        target: targetName,
        effect: 'ottos_irresistible_dance',
        source: casterName,
        dc,
        duration: 'concentration',
        conditions: ['charmed', 'speed_zero'],
    };
    if (existingIndex >= 0) {
        allTargetEffects[existingIndex] = danceEffect;
    } else {
        allTargetEffects.push(danceEffect);
    }
    writeTargetEffectsBucket(allTargetEffects, campaignName);

    addEntry(campaignName, {
        type: 'save_result',
        characterName: casterName,
        rollType: 'save-ottos-dance',
        targetName,
        saveDc: dc,
        saveType: 'WIS',
        success: false,
        description: `${targetName} failed WIS save against Otto's Irresistible Dance and is Charmed with Speed 0.`,
    }).catch((e) => { console.error("[ottosDance] Error:", e); });

    addEntry(campaignName, {
        type: 'condition',
        action: 'applied',
        characterName: targetName,
        condition: 'Charmed, Speed 0',
        reason: action.name,
        note: `${targetName} is Charmed by ${action.name}. While Charmed, the target dances comically, must use all movement to dance in place, has Disadvantage on Dexterity saving throws and attack rolls, and other creatures have Advantage on attack rolls against it.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[ottosDance] Error:", e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `${targetName} failed WIS save and is Charmed with Speed 0. While Charmed, the target has Disadvantage on Dexterity saving throws and attack rolls, and other creatures have Advantage on attack rolls against it.`,
        },
    };
}

/**
 * fix#37 — the 5e (SRD 5.1) lane: NO initial save. The 2014 text has no
 * casting save — the dance resolves the instant the spell lands: "The target
 * begins a comic dance in place: shuffling, tapping its feet, and capering for
 * the duration." Effects applied per the book:
 *  - speed_zero — "must use all its movement to dance without leaving its
 *    space" (the app's dance-in-place model; the same condition the 2024 legs
 *    use);
 *  - the dance te — drives the escape reroll badge (DC from te.dc), the
 *    DEX-save-disadvantage save-modal leg, and concentration-break cleanup;
 *  - NO 'charmed' condition — the 2014 spell grants none; its charm line
 *    ("Creatures that can't be charmed are immune to this spell") is the
 *    IMMUNITY clause honored by the isCharmedImmune gate above, not a
 *    condition grant;
 *  - NO activeConditionMeta row — the escape reroll DC rides te.dc, and a
 *    charmed-meta row without the charmed condition would orphan (the
 *    applyDamage charm-strip-meta hygiene family).
 * Escape per RAW: "As an action, a dancing creature makes a wisdom saving
 * throw to regain control of itself. On a successful save, the spell ends." —
 * the te badge reroll lane (createRollConditionSaveHandler handleOttoSuccess)
 * owns it.
 * LOG HONESTY (B2-3 no-save-no-claim): NO save_result row — no save was
 * rolled. The counterspell-rollback ledger still records the applied effect
 * (saveless-application precedent: powerWordStunHandler.js:28).
 */
async function processOttoDance5eImmediateDance({ casterName, targetName, action, dc, campaignName }) {
    const storedConditions = getRuntimeValue(targetName, 'activeConditions', campaignName) || [];
    const conditions = Array.isArray(storedConditions) ? storedConditions : [];
    const filtered = conditions.filter(c =>
        String(c).toLowerCase() !== 'speed_zero'
    );
    setRuntimeValue(targetName, 'activeConditions', [...filtered, 'speed_zero'], campaignName);

    // Counterspell-rollback ledger — the effect applied with no roll (no save
    // exists at cast time in 5e; the conditions array drives the rollback).
    await addTargetResult(campaignName, {
        targetName,
        saveResult: 'failure',
        roll: 0,
        total: 0,
        conditions: ['speed_zero'],
        appliedDamage: 0,
    });

    // Concentration backstop clock — the 5e disk row is 'Up to 1 minute'
    // concentration, the same authored duration as the 2024 row ⇒ the same
    // {rounds:10, until:'combat'} law shape (parsed at cast time, lazy).
    addExpiration({ attackerName: casterName, targetName, effects: [
        { type: 'speed_zero', condition: 'speed_zero' },
    ], campaignName, ...clauseDurationClock(CONCENTRATION_BACKSTOP_AUTHORED_DURATION) });

    // Register the dance te — escape reroll badge + DEX-save-disadvantage
    // modal + concentration cleanup. `conditions` lists ONLY what this lane
    // applied (no charmed in 5e).
    const allTargetEffects = [...getRuntimeValue('campaign', 'targetEffects') || []];
    const existingIndex = allTargetEffects.findIndex(
        te => te.target === targetName && te.effect === 'ottos_irresistible_dance' && te.source === casterName
    );
    const danceEffect = {
        target: targetName,
        effect: 'ottos_irresistible_dance',
        source: casterName,
        dc,
        duration: 'concentration',
        conditions: ['speed_zero'],
    };
    if (existingIndex >= 0) {
        allTargetEffects[existingIndex] = danceEffect;
    } else {
        allTargetEffects.push(danceEffect);
    }
    writeTargetEffectsBucket(allTargetEffects, campaignName);

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: casterName,
        abilityName: action.name,
        description: `${casterName} casts ${action.name} on ${targetName}! ${targetName} begins a comic dance in place — the 5e spell grants no initial saving throw.`,
    }).catch((e) => { console.error("[ottosDance] Error:", e); });

    addEntry(campaignName, {
        type: 'condition',
        action: 'applied',
        characterName: targetName,
        condition: 'Speed 0',
        reason: action.name,
        note: `${targetName} begins a comic dance in place: shuffling, tapping its feet, and capering. It must use all its movement to dance without leaving its space, has Disadvantage on Dexterity saving throws and attack rolls, and other creatures have Advantage on attack rolls against it. As an action, ${targetName} makes a Wisdom saving throw to regain control of itself; on a successful save, the spell ends.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[ottosDance] Error:", e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `${targetName} begins a comic dance in place — no saving throw (5e rules). It must use all its movement to dance in place, has Disadvantage on Dexterity saving throws and attack rolls, and other creatures have Advantage on attack rolls against it.`,
        },
    };
}
