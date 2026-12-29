import { buildSaveDc, createSaveListener } from '../../common/savePrompt.js';
import { getRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { storeSpellLastAttack, addTargetResult } from '../../common/damageRollback.js';
import { addConcentration } from '../../../combat/concentration/concentrationService.js';
import { getCombatSummary } from '../../../encounters/combatData.js';
import { clauseDurationClock } from '../../../rules/effects/zoneDurationClock.js';
import { writeTargetEffectsBucket } from '../../../combat/conditions/targetEffectsBucket.js'

// G2 fix (owner ruling 2026-11-29 D1=B — fix#32-Hex BACKSTOP clock): Compelled
// Duel authored 'Up to 1 minute' (disk 5e spells.json, concentration:true) /
// 2024 'Concentration, up to 1 minute' ⇒ {rounds:10, until:'combat'} (canonical
// parser ×10 — the pre-existing '1 minute = 10 rounds default' comment is now
// actually TRUE). BACKSTOP ONLY — CONCENTRATION remains the primary ender
// (clearPendingExpirations, concentrationService.js:289, untouched); the
// end-of-turn repeat-WIS-save lane ends it earlier by RAW; first seam wins.
const CONCENTRATION_BACKSTOP_AUTHORED_DURATION = 'Up to 1 minute'; // disk-authored duration — PARSED AT CAST TIME via clauseDurationClock (lazy: import-time parses break lanes whose tests mock expirationQueue)

const SPELL_NAME = 'Compelled Duel';
const EFFECT_KEY = 'compelled_duel';

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation || {};
    const dc = buildSaveDc(auto, playerStats);

    storeSpellLastAttack(campaignName, {
        casterName: playerStats.name,
        spellName: SPELL_NAME,
        saveType: 'WIS',
        saveDc: dc,
        attackScope: 'single',
    });

    const targetName = auto.targetName || 'Unknown';

    const { promptId, promise } = createSaveListener(campaignName, {
        targetName,
        // SP-026: attackerName rides the prompt so save_result logs carry the caster
        // (savePrompt.js resolveSaveOutcome) instead of falling back to "Unknown".
        attackerName: playerStats.name,
        saveType: 'WIS',
        saveDc: dc,
        dcSuccess: 'none',
        disadvantage: !!action.metaCtx?.metamagicHeighten,
    });

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: SPELL_NAME,
        description: `${playerStats.name} casts Compelled Duel on ${targetName}. ${targetName} must make a WIS save (DC ${dc}) or be compelled into a duel.`,
        promptId,
    }).catch((e) => { console.error("[compelledDuel] Error:", e); });

    const saveResult = await promise;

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
            characterName: playerStats.name,
            rollType: 'save-compelled-duel',
            targetName,
            saveDc: dc,
            saveType: 'WIS',
            success: true,
            description: `${targetName} succeeded on WIS save against Compelled Duel.`,
        }).catch((e) => { console.error("[compelledDuel] Error:", e); });

        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: SPELL_NAME,
                description: `${targetName} succeeded on the WIS save. Compelled Duel has no effect.`,
            },
        };
    }

    // ── Failed save: apply the compelled duel effect ──
    const allTargetEffects = [...getRuntimeValue('campaign', 'targetEffects') || []];
    const existingIndex = allTargetEffects.findIndex(
        te => te.target === targetName && te.effect === EFFECT_KEY && te.source === playerStats.name
    );

    const duelEffect = {
        target: targetName,
        effect: EFFECT_KEY,
        source: playerStats.name,
        duration: 'concentration',
    };

    if (existingIndex >= 0) {
        allTargetEffects[existingIndex] = duelEffect;
    } else {
        allTargetEffects.push(duelEffect);
    }

    writeTargetEffectsBucket(allTargetEffects, campaignName);

    // Set concentration tracking on the caster
    const combatSummary = getCombatSummary(campaignName);
    if (!combatSummary) {
        // #481 null-guard: addConcentration derefs combatSummary.creatures
        // (concentrationService.js:99) — a null summary would TypeError. The
        // summary is a CACHE read (combatData.js getCombatSummary → `?? null`),
        // evicted by a cleared-board null echo (App.jsx syncCombatSummaryCache)
        // and null pre-load — a mid-transition edge. Loud + skip the stamp
        // (POST-SPEND: the save is resolved and the duel effect already landed
        // — the guard refuses the stamp, never fabricates, never rolls back);
        // the backstop-clock/log legs are unaffected.
        console.error('[compelledDuel] combat summary is not cached — skipping the concentration stamp (null deref guard, zero concentration writes):', playerStats.name);
    } else {
        addConcentration(combatSummary, playerStats.name, SPELL_NAME, dc);
    }

    // Apply expiration (concentration handles duration; authored 1 minute is the
    // G2 D1=B fix#32-Hex BACKSTOP clock {10,'combat'} — see
    // concentrationBackstopClock doc; concentration stays the primary ender).
    addExpiration({ attackerName: playerStats.name, targetName, effects: [
        { type: 'remove_target_effect', effectKey: EFFECT_KEY, source: playerStats.name },
    ], campaignName, ...clauseDurationClock(CONCENTRATION_BACKSTOP_AUTHORED_DURATION) });

    addEntry(campaignName, {
        type: 'condition',
        action: 'applied',
        characterName: targetName,
        condition: 'Compelled Duel',
        reason: 'Compelled Duel (failed save)',
        note: `${targetName} has Disadvantage on attack rolls against creatures other than ${playerStats.name} (Concentration, up to 1 minute).`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[compelledDuel] Error:", e); });

    await addTargetResult(campaignName, {
        targetName,
        saveResult: 'failure',
        roll: saveResult.roll ?? 0,
        total: saveResult.total ?? 0,
        conditions: [EFFECT_KEY],
        appliedDamage: 0,
    });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: SPELL_NAME,
            targetName,
            description: `${targetName} failed the WIS save. ${targetName} has Disadvantage on attack rolls against creatures other than ${playerStats.name} (Concentration, up to 1 minute).`,
            automation: auto,
        },
    };
}

export function endCompelledDuel(casterName, targetName, campaignName, reason) {
    const allTargetEffects = getRuntimeValue('campaign', 'targetEffects') || [];
    const filtered = allTargetEffects.filter(
        te => !(te.target === targetName && te.effect === EFFECT_KEY && te.source === casterName)
    );
    if (filtered.length === allTargetEffects.length) return null;

    writeTargetEffectsBucket(filtered, campaignName, true);

    addEntry(campaignName, {
        type: 'condition',
        action: 'removed',
        characterName: targetName,
        condition: 'Compelled Duel',
        reason: 'Compelled Duel ended',
        note: reason,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[compelledDuel] Error:", e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: SPELL_NAME,
            targetName,
            description: `${targetName} is no longer compelled by Compelled Duel. ${reason}`,
        },
    };
}

export function checkCompelledDuelAttackExpiry(casterName, attackedTargetName, campaignName) {
    if (!attackedTargetName) return null;
    const allTargetEffects = getRuntimeValue('campaign', 'targetEffects') || [];
    const duel = allTargetEffects.find(te => te.effect === EFFECT_KEY && te.source === casterName);
    if (!duel) return null;
    if (duel.target === attackedTargetName) return null;
    return endCompelledDuel(
        casterName,
        duel.target,
        campaignName,
        `${casterName} attacked or forced a saving throw against ${attackedTargetName} instead of the duel target.`
    );
}
