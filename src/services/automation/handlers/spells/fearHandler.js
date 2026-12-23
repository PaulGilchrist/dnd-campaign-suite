import { buildSaveDc, createSaveListener } from '../../common/savePrompt.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { addEntry } from '../../../ui/logService.js';

import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { storeSpellLastAttack, addTargetResult } from '../../common/damageRollback.js';
import { addConcentration } from '../../../combat/concentration/concentrationService.js';
import storage from '../../../ui/storage.js';
import { clauseDurationClock } from '../../../rules/effects/zoneDurationClock.js';
import { writeTargetEffectsBucket } from '../../../combat/conditions/targetEffectsBucket.js'
import { isConditionImmune2024 } from '../../../rules/features/charmImmunity.js';

// G2 fix (owner ruling 2026-11-29 D1=B — fix#32-Hex BACKSTOP clock): Fear
// authored 'Up to 1 minute' (disk 5e spells.json, concentration:true) / 2024
// 'Concentration, up to 1 minute' ⇒ {rounds:10, until:'combat'} (canonical
// parser ×10). BACKSTOP ONLY — CONCENTRATION remains the primary ender
// (clearPendingExpirations, concentrationService.js:289, untouched); the
// no-line-of-sight repeat-save lane (fear_end_on_los te below) ends it earlier
// by RAW; first seam wins.
const CONCENTRATION_BACKSTOP_AUTHORED_DURATION = 'Up to 1 minute'; // disk-authored duration — PARSED AT CAST TIME via clauseDurationClock (lazy: import-time parses break lanes whose tests mock expirationQueue)

async function applyFearSaveSuccess(campaignName, casterName, targetName, dc, saveResult) {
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
        rollType: 'save-fear',
        targetName,
        saveDc: dc,
        saveType: 'WIS',
        success: true,
        description: `${targetName} succeeded on WIS save against Fear.`,
    }).catch((e) => { console.error("[fear] Error:", e); });
}

async function applyFearSaveFail(campaignName, casterName, targetName, dc, saveResult) {
    await addTargetResult(campaignName, {
        targetName,
        saveResult: 'failure',
        roll: saveResult.roll ?? 0,
        total: saveResult.total ?? 0,
        conditions: ['frightened'],
        appliedDamage: 0,
    });

    addEntry(campaignName, {
        type: 'condition',
        action: 'applied',
        characterName: targetName,
        condition: 'Frightened',
        reason: 'Fear spell',
        note: `${targetName} drops what it was holding, becomes Frightened, and must take the Dash action to move away from ${casterName} on each of its turns.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[fear] Error:", e); });

    addExpiration({ attackerName: casterName, targetName, effects: [
        { type: 'condition', condition: 'frightened' },
    ], campaignName, ...clauseDurationClock(CONCENTRATION_BACKSTOP_AUTHORED_DURATION) });

    // Track Fear-specific effect: affected creature can re-save if it ends its turn
    // without line of sight to the caster
    const targetEffects = getRuntimeValue('campaign', 'targetEffects', campaignName) || [];
    const effects = Array.isArray(targetEffects) ? [...targetEffects] : [];
    const existingIdx = effects.findIndex(
        te => te.target === targetName && te.effect === 'fear_end_on_los'
    );
    const fearEffect = {
        target: targetName,
        effect: 'fear_end_on_los',
        source: casterName,
        condition: 'frightened',
        dc: dc,
        duration: 'concentration',
    };
    if (existingIdx >= 0) {
        effects[existingIdx] = fearEffect;
    } else {
        effects.push(fearEffect);
    }
    writeTargetEffectsBucket(effects, campaignName);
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
                description: 'No creatures in combat. Fear has no effect.',
            },
        };
    }

    const casterName = playerStats.name;

    // Register caster concentration at the caster's spell save DC (sleetStormHandler pattern)
    addConcentration(cs, casterName, 'Fear', dc);
    storage.set('combatSummary', cs, campaignName);
    window.dispatchEvent(new CustomEvent('combat-summary-updated'));

    storeSpellLastAttack(campaignName, {
        casterName,
        spellName: action.name,
        saveType: 'WIS',
        saveDc: dc,
        attackScope: 'aoe',
    });

    const targets = cs.creatures.filter(c => c.name !== casterName);

    let affectedCount = 0;
    let savedCount = 0;
    const results = [];

    for (const target of targets) {
        const targetName = target.name;

        // Ruling 5.7 (owner ruling 2026-12-21) — the 2024 GENERAL condition-
        // immunity rule (2024 PHB p.28): a 2024 target immune to the Frightened
        // condition AUTOMATICALLY SUCCEEDS on this effect regardless of spell
        // text. Fear carries NO per-spell immunity clause in either edition (not
        // one of the B2-4 charm-clause spells), so this 2024 gate STANDS ALONE.
        // PER-TARGET: a mixed-immunity face skips only the immune targets. The
        // auto-success face mirrors massSuggestionHandler's landed multi-target
        // 5.7 gate (save_result success + null-roll ledger, counts as saved,
        // zero condition writes, no prompt).
        if (await isConditionImmune2024(target, characters, 'frightened')) {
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
                rollType: 'save-fear',
                targetName,
                saveDc: dc,
                saveType: 'WIS',
                success: true,
                description: `${targetName} automatically succeeds on the save against ${action.name} (immune to the Frightened condition).`,
            }).catch((e) => { console.error("[fear] Error:", e); });
            continue;
        }

        // B7-A #30 — dead metaCtx.heightenTarget byte removed (S268 family sweep):
        // the lane's producer (handleGenericAutomation) forwards the cast-flow metaCtx — no heightenTarget.
        const { promptId, promise } = createSaveListener(campaignName, {
            targetName,
            saveType: 'WIS',
            saveDc: dc,
            dcSuccess: 'none',
            condition: 'frightened',
        });

        addEntry(campaignName, {
            type: 'ability_use',
            characterName: casterName,
            abilityName: action.name,
            description: `${casterName} casts Fear! ${targetName} must make a WIS save (DC ${dc}) or drop what it's holding and become Frightened.`,
            promptId,
        }).catch((e) => { console.error("[fear] Error:", e); });

        const saveResult = await promise;

        if (saveResult.success) {
            savedCount++;
            await applyFearSaveSuccess(campaignName, casterName, targetName, dc, saveResult);
        } else {
            affectedCount++;

            const storedConditions = getRuntimeValue(targetName, 'activeConditions', campaignName) || [];
            const conditions = Array.isArray(storedConditions) ? storedConditions : [];
            const filtered = conditions.filter(c => String(c).toLowerCase() !== 'frightened');
            setRuntimeValue(targetName, 'activeConditions', [...filtered, 'frightened'], campaignName);

            await applyFearSaveFail(campaignName, casterName, targetName, dc, saveResult);

            results.push(`${targetName} drops what it's holding and is Frightened.`);
        }
    }

    const summary = affectedCount > 0
        ? `Fear affects ${affectedCount} creature(s). ${results.join(' ')} ${savedCount} creature(s) saved. Affected creatures drop what they're holding, are Frightened, and must use the Dash action to move away on each of their turns. An affected creature can repeat the save if it ends its turn without line of sight to you.`
        : `No creatures affected by Fear. ${savedCount} creature(s) saved.`;

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: summary,
        },
    };
}
