import { buildSaveDc, createSaveListener } from '../../common/savePrompt.js';
import { resolveTarget } from '../../common/targetResolver.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { storeSpellLastAttack, addTargetResult } from '../../common/damageRollback.js';
import { sendFleshToStonePrompt } from '../../../combat/conditions/savePromptService.js';
import { clauseDurationClock } from '../../../rules/effects/zoneDurationClock.js';
import { is2024 } from '../../../rules/rules-helpers.js';
import { writeTargetEffectsBucket } from '../../../combat/conditions/targetEffectsBucket.js'

// G2 fix (owner ruling 2026-11-29 D1=B — fix#32-Hex BACKSTOP clock): Flesh to
// Stone authored 'Up to 1 minute' (disk 5e spells.json, concentration:true) /
// 2024 'Concentration, up to 1 minute' ⇒ {rounds:10, until:'combat'} (canonical
// parser ×10). BACKSTOP ONLY for the RESTRAINED start of the procedure —
// CONCENTRATION remains the primary ender (clearPendingExpirations,
// concentrationService.js:289, untouched); first seam wins. Fix#42 law stands:
// the STAGED-PETRIFY legs (3-fail terminal 'petrified' condition, applySpeedZero
// anchor lane above) stay CLASS 5 — a statue lasts 'until cured', no clock.
const CONCENTRATION_BACKSTOP_AUTHORED_DURATION = 'Up to 1 minute'; // disk-authored duration — PARSED AT CAST TIME via clauseDurationClock (lazy: import-time parses break lanes whose tests mock expirationQueue)


function applySpeedZero(campaignName, casterName, targetName) {
    const storedConditions = getRuntimeValue(targetName, 'activeConditions', campaignName) || [];
    const conditions = Array.isArray(storedConditions) ? storedConditions : [];
    const filtered = conditions.filter(c => String(c).toLowerCase() !== 'speed_zero');
    setRuntimeValue(targetName, 'activeConditions', [...filtered, 'speed_zero'], campaignName);

    addExpiration({ attackerName: casterName, targetName, effects: [
        { type: 'speed_zero' },
    ], campaignName, rounds: undefined, expireOnCreatureName: casterName });
}

function popup(name, description) {
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name,
            description,
        },
    };
}

// The SUCCESS path is EDITION-SPLIT (BOOK > DATA > CODE — #34(iii)
// book-verify, fixpass #1046). 2024 PHB: "On a successful save, its Speed is
// 0 until the start of your next turn. Constructs automatically succeed on the
// save." → the success effect is the Speed 0 anchor (constructs included).
// SRD 5.1: "On a successful save, the creature isn't affected." — and NO
// construct clause (the save applies only "if the target's body is made of
// flesh"; a Construct's body is not) → the success effect is NOTHING
// (unaffected, no save). The disk rows already carry both faces verbatim
// (public/data/spells.json 5e / public/data/2024/spells.json) — the CODE
// diverged by applying the 2024 Speed 0 face to BOTH editions; the is2024
// gate restores the book-true per-edition success path.
function handleConstructAutoSuccess(campaignName, casterName, action, targetName, speedZeroOnSuccess) {
    if (speedZeroOnSuccess) {
        addEntry(campaignName, {
            type: 'ability_use',
            characterName: casterName,
            abilityName: action.name,
            description: `${targetName} is a Construct and automatically succeeds on the save against Flesh to Stone.`,
        }).catch((e) => { console.error("[fleshToStone] Error:", e); });

        // 2024: the construct's auto-success carries the 2024 success effect —
        // Speed 0 until start of your next turn.
        applySpeedZero(campaignName, casterName, targetName);

        return popup(action.name, `${targetName} is a Construct and automatically succeeds on the save. Speed is 0 until the start of your next turn.`);
    }

    // 5e: no construct clause — a Construct makes no save and the spell has no
    // effect (no Speed 0 anchor, no clock).
    addEntry(campaignName, {
        type: 'ability_use',
        characterName: casterName,
        abilityName: action.name,
        description: `${targetName} is a Construct — Flesh to Stone has no effect.`,
    }).catch((e) => { console.error("[fleshToStone] Error:", e); });

    return popup(action.name, `${targetName} is a Construct. Flesh to Stone has no effect.`);
}

async function handleFleshToStoneSaveSuccess({ campaignName, casterName, action, targetName, dc, saveResult, speedZeroOnSuccess }) {
    // The save ledger records the successful save on BOTH editions.
    await addTargetResult(campaignName, {
        targetName,
        saveResult: 'success',
        roll: saveResult.roll ?? 0,
        total: saveResult.total ?? 0,
        conditions: [],
        appliedDamage: 0,
    });

    if (speedZeroOnSuccess) {
        // 2024: Speed 0 until the start of your next turn.
        applySpeedZero(campaignName, casterName, targetName);

        addEntry(campaignName, {
            type: 'save_result',
            characterName: casterName,
            rollType: 'save-flesh-to-stone',
            targetName,
            saveDc: dc,
            saveType: 'CON',
            success: true,
            description: `${targetName} succeeded on CON save against Flesh to Stone. Speed is 0 until the start of ${casterName}'s next turn.`,
        }).catch((e) => { console.error("[fleshToStone] Error:", e); });

        addEntry(campaignName, {
            type: 'condition',
            action: 'applied',
            characterName: targetName,
            condition: 'Speed 0',
            reason: 'Flesh to Stone (successful save)',
            note: `${targetName} succeeded on CON save; Speed is 0 until the start of ${casterName}'s next turn.`,
            timestamp: Date.now(),
        }).catch((e) => { console.error("[fleshToStone] Error:", e); });

        return popup(action.name, `${targetName} succeeded on CON save. Speed is 0 until the start of your next turn.`);
    }

    // 5e: "On a successful save, the creature isn't affected" — no Speed 0,
    // no condition row, no clock.
    addEntry(campaignName, {
        type: 'save_result',
        characterName: casterName,
        rollType: 'save-flesh-to-stone',
        targetName,
        saveDc: dc,
        saveType: 'CON',
        success: true,
        description: `${targetName} succeeded on CON save against Flesh to Stone and is unaffected.`,
    }).catch((e) => { console.error("[fleshToStone] Error:", e); });

    return popup(action.name, `${targetName} succeeded on CON save and is unaffected.`);
}

async function handleFleshToStoneRestrained({ campaignName, casterName, action, targetName, dc, saveResult }) {
    // Failed save: apply Restrained condition
    const storedConditions = getRuntimeValue(targetName, 'activeConditions', campaignName) || [];
    const conditions = Array.isArray(storedConditions) ? storedConditions : [];
    const filtered = conditions.filter(c => String(c).toLowerCase() !== 'restrained');
    setRuntimeValue(targetName, 'activeConditions', [...filtered, 'restrained'], campaignName);

    // Store condition metadata with DC and ability for recurring CON save
    const existingMeta = getRuntimeValue(targetName, 'activeConditionMeta', campaignName) || {};
    setRuntimeValue(targetName, 'activeConditionMeta', {
        ...existingMeta,
        restrained: {
            ...(existingMeta.restrained || {}),
            dc,
            ability: 'con',
        },
    }, campaignName);

    // Register flesh_to_stone targetEffect
    const allTargetEffects = [...getRuntimeValue('campaign', 'targetEffects') || []];
    const existingIndex = allTargetEffects.findIndex(
        te => te.target === targetName && te.effect === 'flesh_to_stone' && te.source === casterName
    );
    const fleshEffect = {
        target: targetName,
        effect: 'flesh_to_stone',
        source: casterName,
        dc,
    };
    if (existingIndex >= 0) {
        allTargetEffects[existingIndex] = fleshEffect;
    } else {
        allTargetEffects.push(fleshEffect);
    }
    writeTargetEffectsBucket(allTargetEffects, campaignName);

    // Set up recurring save tracking for end-of-turn saves
    const saveTrackingKey = `_fleshToStone_${targetName.replace(/\s+/g, '_')}`;
    setRuntimeValue('campaign', saveTrackingKey, {
        successes: 0,
        failures: 0,
        dc,
        casterName,
    }, campaignName);

    // Send prompt to GM to roll recurring saves
    sendFleshToStonePrompt(campaignName, { targetName, dc, casterName });

    await addTargetResult(campaignName, {
        targetName,
        saveResult: 'failure',
        roll: saveResult.roll ?? 0,
        total: saveResult.total ?? 0,
        conditions: ['restrained'],
        appliedDamage: 0,
    });

    addExpiration({ attackerName: casterName, targetName, effects: [
        { type: 'condition', condition: 'restrained' },
    ], campaignName, ...clauseDurationClock(CONCENTRATION_BACKSTOP_AUTHORED_DURATION) });

    addEntry(campaignName, {
        type: 'save_result',
        characterName: casterName,
        rollType: 'save-flesh-to-stone',
        targetName,
        saveDc: dc,
        saveType: 'CON',
        success: false,
        description: `${targetName} failed CON save against Flesh to Stone and is Restrained.`,
    }).catch((e) => { console.error("[fleshToStone] Error:", e); });

    addEntry(campaignName, {
        type: 'condition',
        action: 'applied',
        characterName: targetName,
        condition: 'Restrained',
        reason: 'Flesh to Stone',
        note: `${targetName} is Restrained by Flesh to Stone.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[fleshToStone] Error:", e); });

    return popup(action.name, `${targetName} failed CON save and is Restrained.`);
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation || {};
    const dc = buildSaveDc(auto, playerStats);

    const cs = await getCombatContext(campaignName);
    if (!cs?.creatures || cs.creatures.length === 0) {
        return popup(action.name, 'No creatures in combat. Flesh to Stone has no effect.');
    }

    const casterName = playerStats.name;

    storeSpellLastAttack(campaignName, {
        casterName,
        spellName: action.name,
        saveType: 'CON',
        saveDc: dc,
        attackScope: 'single',
    });

    const targetInfo = await resolveTarget(campaignName, casterName);
    const targetName = targetInfo?.target?.name;

    if (!targetName) {
        return popup(action.name, 'No target selected. Flesh to Stone has no effect.');
    }

    const targetCreature = cs.creatures.find(c => c.name === targetName);

    // The success-path face is decided ONCE by the caster's rules field (the
    // spell row dispatches from the caster's ruleset list — spellCastHandler
    // :393 — so the caster's edition IS the spell's edition): 2024 → Speed 0
    // anchor, 5e → unaffected. See the success-path book-verify note above.
    const speedZeroOnSuccess = is2024(playerStats);

    // Constructs automatically succeed on the save
    const creatureType = targetCreature?.monsterType || '';
    const isConstruct = creatureType.toLowerCase() === 'construct';
    if (isConstruct) {
        return handleConstructAutoSuccess(campaignName, casterName, action, targetName, speedZeroOnSuccess);
    }

    const { promptId, promise } = createSaveListener(campaignName, {
        targetName,
        saveType: 'CON',
        saveDc: dc,
        dcSuccess: 'none',
        disadvantage: !!action.metaCtx?.metamagicHeighten,
    });

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: casterName,
        abilityName: action.name,
        description: `${casterName} casts Flesh to Stone on ${targetName}! ${targetName} must make a CON save (DC ${dc}) or become Restrained.`,
        promptId,
    }).catch((e) => { console.error("[fleshToStone] Error:", e); });

    const saveResult = await promise;

    if (saveResult.success) {
        return handleFleshToStoneSaveSuccess({ campaignName, casterName, action, targetName, dc, saveResult, speedZeroOnSuccess });
    }

    return handleFleshToStoneRestrained({ campaignName, casterName, action, targetName, dc, saveResult });
}
