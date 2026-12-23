import { buildSaveDc, createSaveListener } from '../../common/savePrompt.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { addEntry } from '../../../ui/logService.js';

import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { storeSpellLastAttack, addTargetResult } from '../../common/damageRollback.js';
import { spellNoticePopup } from './areaSpellUtils.js';
import { clauseDurationClock } from '../../../rules/effects/zoneDurationClock.js';
import { writeTargetEffectsBucket } from '../../../combat/conditions/targetEffectsBucket.js'
import { isConditionImmune2024 } from '../../../rules/features/charmImmunity.js';

// G2 fix (owner ruling 2026-11-29 D1=B — fix#32-Hex BACKSTOP clock): authored
// 'Concentration, up to 1 minute' (disk 2024 spells.json; 5e 'Up to 1 minute',
// both concentration:true) ⇒ canonical parser ×10 ⇒ {rounds:10, until:'combat'}.
// DOCTRINE: BACKSTOP ONLY — CONCENTRATION remains the primary ender
// (clearPendingExpirations, concentrationService.js:289, untouched); whichever
// seam/clock hits first ends it (target repeats WIS save each turn — that lane
// is untouched too).
const CONCENTRATION_BACKSTOP_AUTHORED_DURATION = 'Concentration, up to 1 minute'; // disk-authored duration — PARSED AT CAST TIME via clauseDurationClock (lazy: import-time parses break lanes whose tests mock expirationQueue)

/**
 * Tasha's Hideous Laughter spell handler for 2024 ruleset.
 * Mechanics:
 * - WIS save or Prone + Incapacitated conditions for duration
 * - Successful save ends the spell
 * - Concentration, up to 1 minute
 * - Higher level: one additional creature per slot level above 1
 * - If metaCtx.targets is provided, only process those targets
 * - Registers tashas_hideous_laughter targetEffect for concentration tracking
 */

// Save-succeeded leg: record the success outcome + log row.
async function tashaSaveSuccess(campaignName, casterName, targetName, dc, saveResult) {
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
        rollType: 'save-tashas-laughter',
        targetName,
        saveDc: dc,
        saveType: 'WIS',
        success: true,
        description: `${targetName} succeeded on WIS save against Tasha's Hideous Laughter.`,
    }).catch((e) => { console.error("[tashasLaughter] Error:", e); });
}

// Save-failed leg: Prone + Incapacitated, condition metadata, expiration,
// concentration badge targetEffect, and the condition/save_result log rows.
async function tashaSaveFailure(campaignName, casterName, targetName, dc, saveResult) {
    // Apply Prone + Incapacitated conditions
    const storedConditions = getRuntimeValue(targetName, 'activeConditions', campaignName) || [];
    const conditions = Array.isArray(storedConditions) ? storedConditions : [];
    const filtered = conditions.filter(c =>
        String(c).toLowerCase() !== 'prone' &&
        String(c).toLowerCase() !== 'incapacitated'
    );
    setRuntimeValue(targetName, 'activeConditions', [...filtered, 'prone', 'incapacitated'], campaignName);

    // Store condition metadata with DC and ability for recurring WIS save
    const existingMeta = getRuntimeValue(targetName, 'activeConditionMeta', campaignName) || {};
    setRuntimeValue(targetName, 'activeConditionMeta', {
        ...existingMeta,
        prone: {
            ...(existingMeta.prone || {}),
            dc,
            ability: 'wis',
        },
        incapacitated: {
            ...(existingMeta.incapacitated || {}),
            dc,
            ability: 'wis',
        },
    }, campaignName);

    await addTargetResult(campaignName, {
        targetName,
        saveResult: 'failure',
        roll: saveResult.roll ?? 0,
        total: saveResult.total ?? 0,
        conditions: ['prone', 'incapacitated'],
        appliedDamage: 0,
    });

    // Add expiration — conditions removed when concentration breaks or the
    // authored-minute backstop clock matures (see concentrationBackstopClock doc)
    addExpiration({ attackerName: casterName, targetName, effects: [
        { type: 'condition', condition: 'prone' },
        { type: 'condition', condition: 'incapacitated' },
    ], campaignName, ...clauseDurationClock(CONCENTRATION_BACKSTOP_AUTHORED_DURATION) });

    // Register the spell badge targetEffect for concentration tracking
    const allTargetEffects = [...getRuntimeValue('campaign', 'targetEffects') || []];
    const existingIndex = allTargetEffects.findIndex(
        te => te.target === targetName && te.effect === 'tashas_hideous_laughter' && te.source === casterName
    );
    const laughterEffect = {
        target: targetName,
        effect: 'tashas_hideous_laughter',
        source: casterName,
        dc,
        duration: 'concentration',
        conditions: ['prone', 'incapacitated'],
    };
    if (existingIndex >= 0) {
        allTargetEffects[existingIndex] = laughterEffect;
    } else {
        allTargetEffects.push(laughterEffect);
    }
    writeTargetEffectsBucket(allTargetEffects, campaignName);

    addEntry(campaignName, {
        type: 'condition',
        action: 'applied',
        characterName: targetName,
        condition: 'Prone, Incapacitated',
        reason: "Tasha's Hideous Laughter spell",
        note: `${targetName} is Prone and Incapacitated by Tasha's Hideous Laughter. The target can't end the Prone condition on itself.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[tashasLaughter] Error:", e); });

    addEntry(campaignName, {
        type: 'save_result',
        characterName: casterName,
        rollType: 'save-tashas-laughter',
        targetName,
        saveDc: dc,
        saveType: 'WIS',
        success: false,
        description: `${targetName} failed WIS save against Tasha's Hideous Laughter and is Prone and Incapacitated.`,
    }).catch((e) => { console.error("[tashasLaughter] Error:", e); });
}

// Ruling 5.7 (owner ruling 2026-12-21) — the 2024 GENERAL condition-immunity
// oracle resolution for Tasha's Hideous Laughter. Hoisted sibling to keep
// handle() under the §45 complexity ceiling (the compulsionHandler BATCH-2
// extraction idiom — same shape). Returns the matched PHB condition LABEL
// ('Prone' / 'Incapacitated') for the honest auto-success copy, or null when the
// target is immune to neither (the save proceeds normally).
async function tashasLaughterImmuneCondition(target, characters) {
    if (await isConditionImmune2024(target, characters, 'prone')) return 'Prone';
    if (await isConditionImmune2024(target, characters, 'incapacitated')) return 'Incapacitated';
    return null;
}

export async function handle(action, playerStats, campaignName, _mapName, characters) {
    const auto = action.automation || {};
    const dc = buildSaveDc(auto, playerStats);

    const cs = await getCombatContext(campaignName);
    if (!cs?.creatures || cs.creatures.length === 0) {
        return spellNoticePopup(action.name, "No creatures in combat. Tasha's Hideous Laughter has no effect.");
    }

    const casterName = playerStats.name;
    const selectedTargets = action.metaCtx?.targets;

    const targets = selectedTargets
        ? cs.creatures.filter(c => selectedTargets.includes(c.name) && c.name !== casterName)
        : cs.creatures.filter(c => c.name !== casterName);

    if (targets.length === 0) {
        return spellNoticePopup(action.name, "No valid targets selected. Tasha's Hideous Laughter has no effect.");
    }

    storeSpellLastAttack(campaignName, {
        casterName,
        spellName: action.name,
        saveType: 'WIS',
        saveDc: dc,
        attackScope: 'single',
    });

    let affectedCount = 0;
    let savedCount = 0;
    const results = [];

    for (const target of targets) {
        const targetName = target.name;

        // Ruling 5.7 (owner ruling 2026-12-21) — the 2024 GENERAL condition-
        // immunity rule (2024 PHB p.28): a 2024 creature immune to a condition
        // AUTOMATICALLY SUCCEEDS on effects imposing it, regardless of spell text.
        // Tasha's imposes Prone AND Incapacitated — BOTH PHB conditions — so a
        // 2024 target immune to EITHER automatically succeeds (auto-success is
        // all-or-nothing at the save level: the whole effect is suppressed, no
        // partial application); the honest copy names the matched condition.
        // Tasha's carries NO per-spell immunity clause in either edition → this
        // 2024 gate STANDS ALONE. PER-TARGET. Auto-success face mirrors
        // massSuggestionHandler's landed multi-target 5.7 gate (save_result
        // success + null-roll ledger, counts as saved, zero condition writes, no
        // prompt).
        const immuneCondition = await tashasLaughterImmuneCondition(target, characters);
        if (immuneCondition) {
            savedCount++;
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
                rollType: 'save-tashas-laughter',
                targetName,
                saveDc: dc,
                saveType: 'WIS',
                success: true,
                description: `${targetName} automatically succeeds on the save against ${action.name} (immune to the ${immuneCondition} condition).`,
            }).catch((e) => { console.error("[tashasLaughter] Error:", e); });
            continue;
        }

        // B7-A #30 — dead metaCtx.heightenTarget byte removed (S268 family sweep):
        // the live lane is the service modal descriptor (no metaCtx); the heighten face is modal-local.
        const { promptId, promise } = createSaveListener(campaignName, {
            targetName,
            saveType: 'WIS',
            saveDc: dc,
            dcSuccess: 'none',
        });

        addEntry(campaignName, {
            type: 'ability_use',
            characterName: casterName,
            abilityName: action.name,
            description: `${casterName} casts Tasha's Hideous Laughter! ${targetName} must make a WIS save (DC ${dc}) or become Prone and Incapacitated.`,
            promptId,
        }).catch((e) => { console.error("[tashasLaughter] Error:", e); });

        const saveResult = await promise;

        if (saveResult.success) {
            savedCount++;
            await tashaSaveSuccess(campaignName, casterName, targetName, dc, saveResult);
        } else {
            affectedCount++;
            await tashaSaveFailure(campaignName, casterName, targetName, dc, saveResult);
            results.push(`${targetName} is Prone and Incapacitated.`);
        }
    }

    const summary = affectedCount > 0
        ? `Tasha's Hideous Laughter affects ${affectedCount} creature(s). ${results.join(' ')} ${savedCount} creature(s) saved. Affected creatures are Prone and Incapacitated.`
        : `No creatures affected by Tasha's Hideous Laughter. ${savedCount} creature(s) saved.`;

    return spellNoticePopup(action.name, summary);
}
