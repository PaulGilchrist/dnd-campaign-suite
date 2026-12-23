import { buildSaveDc, createSaveListener } from '../../common/savePrompt.js';
import { resolveTarget } from '../../common/targetResolver.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { storeSpellLastAttack, addTargetResult } from '../../common/damageRollback.js';

import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { getAllyList } from '../../../../hooks/useAllySelection.js';
import { clauseDurationClock } from '../../../rules/effects/zoneDurationClock.js';
import { writeTargetEffectsBucket } from '../../../combat/conditions/targetEffectsBucket.js'

// G2 fix (owner ruling 2026-11-29 D1=B — fix#32-Hex BACKSTOP clock): Resilient
// Sphere authored 'Up to 1 minute' (disk 5e spells.json, concentration:true) /
// 2024 'Concentration, up to 1 minute' ⇒ {rounds:10, until:'combat'} (canonical
// parser ×10). BACKSTOP ONLY — CONCENTRATION remains the primary ender
// (clearPendingExpirations, concentrationService.js:289, untouched); the
// toggle-off lane stays; first seam wins.
const CONCENTRATION_BACKSTOP_AUTHORED_DURATION = 'Up to 1 minute'; // disk-authored duration — PARSED AT CAST TIME via clauseDurationClock (lazy: import-time parses break lanes whose tests mock expirationQueue)

// Class A #1089 (the #1082 duration sibling — wardingBondHandler
// resolveWardingBondDuration / refuseMissingWardingBondDuration idiom, VERBATIM
// shape): the validated duration face (null = corrupt/missing — the caller
// refuses loudly, never fabricates). The disk Resilient Sphere rows (BOTH
// rulesets) author the duration on the resilient_sphere automation (5e
// 'Up to 1 minute' / 2024 "Otiluke's Resilient Sphere" 'Concentration, up to
// 1 minute'), and the trigger lane (resilientSphereService — the ONLY
// production dispatch; the name rides SERVICE_HANDLED_SPELLS) now threads it
// onto the synthesized automation. The retired `|| 'Concentration, up to 1
// minute'` tail fabricating the duration onto the buff row is DELETED.
function resolveResilientSphereDuration(auto) {
    const duration = auto?.duration;
    return typeof duration === 'string' && duration.trim() !== '' ? duration : null;
}

// §45-hoist → S98/#1163 re-shape: the missing-duration refusal — the #1062
// idiom (refuseMissingAidDuration twin), re-shaped to the POST-SPEND doctrine.
// handle() IS the applier here (single call site — no separate apply leg, no
// picker popup), and it runs AFTER the slot is paid: the ONLY production
// dispatch is triggerResilientSphere (resilientSphereService — the name rides
// SERVICE_HANDLED_SPELLS), called from triggerSpells INSIDE executeSpellCast —
// downstream of the metamagic confirm/skip prepareSpellCast pay + the runCast
// bucket charge. The W13=A refusal row (logFeatureRefusal — its "Nothing
// spent." tail at refusalLog.js:44 is TRUE only BEFORE a spend) would be a
// FALSE claim here. Loud console.error + honest popup carrying NO spend claim +
// ZERO writes (no buff row, no te stamp, no clock, no saves, no log) — the
// #1153 post-spend reference shape (one row class → one shape).
function refuseMissingResilientSphereDuration(action) {
    console.error('[resilientSphereHandler] Spell row carries no duration — refusing the cast with zero writes (never fabricate):', action);
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `${action.name} refused: the spell row's duration could not be resolved — zero writes.`,
        },
    };
}

async function resolveSphereTarget(action, campaignName, casterName) {
    // 2024 rules: target selected via SecondaryTargetModal (passed through metaCtx)
    let targetName = action.metaCtx?.resilientSphereTargetName;

    // 5e rules: use existing resolveTarget (reads from combat context targetName)
    if (!targetName) {
        const targetInfo = await resolveTarget(campaignName, casterName);
        targetName = targetInfo?.target?.name;
    }
    return targetName;
}

async function encloseInResilientSphere({ action, duration, casterName, targetName, dc, saveResult, campaignName }) {
    // Failed save toggles the enclosure: enclose when inactive, collapse the
    // sphere when the target is already enclosed (re-cast lane).
    const { wasActive } = toggleResilientSphere(
        targetName,
        action.name,
        casterName,
        duration,
        campaignName
    );

    // Keep the targetEffect channel in lockstep with the buff toggle (badge +
    // 2024 rules render from targetEffects): filter-first on toggle-off, append
    // only on a fresh enclosure. The old unconditional re-add left the barrier
    // stuck up after a toggle-off and accumulated duplicate rows per recast.
    const allTargetEffects = getRuntimeValue('campaign', 'targetEffects') || [];
    const newEffects = wasActive
        ? allTargetEffects.filter(te => !(te.effect === 'resilient_sphere' && te.target === targetName))
        : [...allTargetEffects, {
            target: targetName,
            effect: 'resilient_sphere',
            source: casterName,
            duration: 'concentration',
        }];
    writeTargetEffectsBucket(newEffects, campaignName, true);

    if (!wasActive) {
        addExpiration({ attackerName: casterName, targetName, effects: [
            { type: 'remove_active_buff', buffName: action.name, effect: 'resilient_sphere' },
            { type: 'remove_target_effect', effectKey: 'resilient_sphere', target: targetName, source: casterName }
        ], campaignName, ...clauseDurationClock(CONCENTRATION_BACKSTOP_AUTHORED_DURATION) });
    }

    addEntry(campaignName, wasActive ? {
        type: 'condition',
        action: 'removed',
        characterName: targetName,
        condition: 'Resilient Sphere',
        reason: action.name,
        note: `${targetName}'s Resilient Sphere collapses — the barrier opens. Both channels (activeBuffs mirror and campaign targetEffect) cleared by the re-cast toggle.`,
        timestamp: Date.now(),
    } : {
        type: 'condition',
        action: 'applied',
        characterName: targetName,
        condition: 'Resilient Sphere',
        reason: action.name,
        note: `${targetName} is enclosed in Otiluke's Resilient Sphere. Nothing can pass through the barrier. The sphere is immune to all damage. Inside can't be damaged from outside; inside can't damage outside. Enclosed creature can use action to roll sphere at half speed. Others can pick up and move it. Disintegrate destroys it.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[resilientSphere] Error:", e); });

    await addTargetResult(campaignName, {
        targetName,
        saveResult: 'failure',
        roll: saveResult.roll ?? 0,
        total: saveResult.total ?? 0,
        conditions: wasActive ? [] : ['resilient_sphere'],
        appliedDamage: 0,
    });

    addEntry(campaignName, {
        type: 'save_result',
        characterName: casterName,
        rollType: 'save-resilient-sphere',
        targetName,
        saveDc: dc,
        saveType: 'DEX',
        success: false,
        description: wasActive
            ? `${targetName} failed DEX save against ${action.name} and the Resilient Sphere enclosing ${targetName} collapses.`
            : `${targetName} failed DEX save against ${action.name} and is enclosed in a Resilient Sphere.`,
    }).catch((e) => { console.error("[resilientSphere] Error:", e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: wasActive
                ? `${targetName} failed DEX save against ${action.name} and the Resilient Sphere collapses — ${targetName} is no longer enclosed. Nothing passes through the barrier while a sphere is active.`
                : `${targetName} failed DEX save and is enclosed in a Resilient Sphere. Nothing passes through the barrier. The sphere is immune to all damage. Inside can't be damaged from outside; inside can't damage outside. Creature can use action to roll sphere at half speed. Others can move it. Disintegrate destroys it.`,
        },
    };
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation || {};

    // Class A #1089: validate-first — a corrupt/missing duration refuses here
    // (loud + honest popup, zero writes), so the retired fabricated
    // 'Concentration, up to 1 minute' never launders onto the buff row (the
    // #1082 idiom).
    const duration = resolveResilientSphereDuration(auto);
    if (!duration) return refuseMissingResilientSphereDuration(action);

    const dc = buildSaveDc(auto, playerStats);
    const casterName = playerStats.name;

    const cs = await getCombatContext(campaignName);
    if (!cs?.creatures || cs.creatures.length === 0) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `No creatures in combat. ${action.name} has no effect.`,
            },
        };
    }

    storeSpellLastAttack(campaignName, {
        casterName,
        spellName: action.name,
        saveType: 'DEX',
        saveDc: dc,
        attackScope: 'single',
    });

    const targetName = await resolveSphereTarget(action, campaignName, casterName);

    if (!targetName) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `No target selected. ${action.name} has no effect.`,
            },
        };
    }

    // Check if target is an ally — auto-fail save
    const allyList = getAllyList(casterName);
    const isAlly = allyList.includes(targetName);

    // Ally auto-fails the save — no prompt needed
    const saveResult = isAlly
        ? { success: false, roll: 0, total: 0 }
        : await promptResilientSphereSave({ action, campaignName, casterName, targetName, dc });

    if (saveResult.success) {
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
            rollType: 'save-resilient-sphere',
            targetName,
            saveDc: dc,
            saveType: 'DEX',
            success: true,
            description: `${targetName} succeeded on DEX save against ${action.name}.`,
        }).catch((e) => { console.error("[resilientSphere] Error:", e); });

        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${targetName} succeeded on DEX save against ${action.name}.`,
            },
        };
    }

    // Failed save: apply the sphere enclosure
    return encloseInResilientSphere({ action, duration, casterName, targetName, dc, saveResult, campaignName });
}

async function promptResilientSphereSave({ action, campaignName, casterName, targetName, dc }) {
    const { promptId, promise } = createSaveListener(campaignName, {
        targetName,
        saveType: 'DEX',
        saveDc: dc,
        dcSuccess: 'none',
        disadvantage: !!action.metaCtx?.metamagicHeighten,
    });

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: casterName,
        abilityName: action.name,
        description: `${casterName} casts ${action.name} on ${targetName}! ${targetName} must make a DEX save (DC ${dc}) or be enclosed in a Resilient Sphere.`,
        promptId,
    }).catch((e) => { console.error("[resilientSphere] Error:", e); });

    return await promise;
}

function toggleResilientSphere(targetName, buffName, casterName, duration, campaignName) {
    const stored = getRuntimeValue(targetName, 'activeBuffs') || [];
    const activeBuffs = Array.isArray(stored) ? stored : [];
    const wasActive = activeBuffs.some(b => b.name === buffName && b.effect === 'resilient_sphere');

    const newBuffs = wasActive
        ? activeBuffs.filter(b => !(b.name === buffName && b.effect === 'resilient_sphere'))
        : [...activeBuffs, {
            name: buffName,
            effect: 'resilient_sphere',
            duration,
            sourceCharacter: casterName,
        }];

    setRuntimeValue(targetName, 'activeBuffs', newBuffs, campaignName);

    return { isActive: !wasActive, wasActive };
}
