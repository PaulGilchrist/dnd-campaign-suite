import { buildSaveDc, createSaveListener } from '../../common/savePrompt.js';
import { resolveTarget } from '../../common/targetResolver.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';

import { addExpiration } from '../../../rules/effects/expirations.js';
import { storeSpellLastAttack, addTargetResult } from '../../common/damageRollback.js';
import { clauseDurationClock } from '../../../rules/effects/zoneDurationClock.js';
import { isCharmedImmune, isConditionImmune2024 } from '../../../rules/features/charmImmunity.js';

// G2 fix (owner ruling 2026-11-29 D1=B — fix#32-Hex BACKSTOP clock): Suggestion
// authored 'Up to 8 hours' (disk 5e spells.json, concentration:true) / 2024
// 'Concentration, up to 8 hours' ⇒ canonical parser ×600 ⇒ {rounds:4800,
// until:'rest'} (≥ 1 h < 24 h ladder rung: a short OR long rest sweeps it; a
// new initiative roll NEVER drains an hour-scale clock; count maturity at +4800
// is the whichever-first partner). BACKSTOP ONLY — CONCENTRATION remains the
// primary ender (clearPendingExpirations, concentrationService.js:289,
// untouched), and the damage-ends-it narrative lane is untouched too.
const CONCENTRATION_BACKSTOP_AUTHORED_DURATION = 'Up to 8 hours'; // disk-authored duration — PARSED AT CAST TIME via clauseDurationClock (lazy: import-time parses break lanes whose tests mock expirationQueue)

export async function handle(action, playerStats, campaignName, _mapName, characters) {
    const auto = action.automation || {};
    const dc = buildSaveDc(auto, playerStats);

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
                description: 'No target selected. Suggestion has no effect.',
            },
        };
    }

    // B2-4 charm-immunity-service-law (W12(a) precedent — sleepService.js
    // isSleepImmune): the 5e Suggestion text ("Creatures that can't be charmed
    // are immune to this effect") is SERVICE-LAW — a charm-immune target in 5e
    // context AUTOMATICALLY SUCCEEDS (no prompt, no Charmed), not a GM reminder.
    // The 2024 text carries no charm clause (is5eCharmContext skips it). The
    // auto-success face mirrors sleepHandler.handleSleepImmuneTarget: save_result
    // success + ledger, zero condition writes.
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
            rollType: 'save-suggestion',
            targetName,
            saveDc: dc,
            saveType: 'WIS',
            success: true,
            description: `${targetName} automatically succeeds on the save against ${action.name} (immune to being charmed).`,
        }).catch((e) => { console.error("[suggestion] Error:", e); });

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
    // rule (2024 PHB p.28): the 2024 Suggestion text carries no charm clause (the
    // gate above skips 2024 targets), but a 2024 creature immune to the Charmed
    // condition AUTOMATICALLY SUCCEEDS on this effect regardless of spell text.
    // Auto-success face mirrors the 5e gate above (save_result success + null-roll
    // ledger, zero condition writes, no prompt) — the honest trace of a suppressed
    // imposition.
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
            rollType: 'save-suggestion',
            targetName,
            saveDc: dc,
            saveType: 'WIS',
            success: true,
            description: `${targetName} automatically succeeds on the save against ${action.name} (immune to the Charmed condition).`,
        }).catch((e) => { console.error("[suggestion] Error:", e); });

        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${targetName} is immune to the Charmed condition — ${action.name} has no effect.`,
            },
        };
    }

    const { promptId, promise } = createSaveListener(campaignName, {
        targetName,
        saveType: 'WIS',
        saveDc: dc,
        dcSuccess: 'none',
        disadvantage: !!action.metaCtx?.metamagicHeighten,
        condition: 'charmed',
    });

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: casterName,
        abilityName: action.name,
        description: `${casterName} casts Suggestion on ${targetName}! ${targetName} must make a WIS save (DC ${dc}) or become Charmed.`,
        promptId,
    }).catch((e) => { console.error("[suggestion] Error:", e); });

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
            characterName: casterName,
            rollType: 'save-suggestion',
            targetName,
            saveDc: dc,
            saveType: 'WIS',
            success: true,
            description: `${targetName} succeeded on WIS save against Suggestion.`,
        }).catch((e) => { console.error("[suggestion] Error:", e); });

        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${targetName} succeeded on WIS save against Suggestion.`,
            },
        };
    }

    // Failed save: apply Charmed condition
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

    addExpiration({ attackerName: casterName, targetName, effects: [
        { type: 'charmed', condition: 'charmed' },
    ], campaignName, ...clauseDurationClock(CONCENTRATION_BACKSTOP_AUTHORED_DURATION) });

    addEntry(campaignName, {
        type: 'condition',
        action: 'applied',
        characterName: targetName,
        condition: 'Charmed',
        reason: 'Suggestion spell',
        note: `${targetName} is Charmed by Suggestion and pursues the suggested course of activity. The spell ends if ${casterName} or allies deal damage to the target.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[suggestion] Error:", e); });

    addEntry(campaignName, {
        type: 'save_result',
        characterName: casterName,
        rollType: 'save-suggestion',
        targetName,
        saveDc: dc,
        saveType: 'WIS',
        success: false,
        description: `${targetName} failed WIS save against Suggestion and is Charmed.`,
    }).catch((e) => { console.error("[suggestion] Error:", e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `${targetName} failed WIS save and is Charmed by Suggestion. The Charmed target pursues the suggested course of activity. The spell ends if ${casterName} or allies deal damage to the target.`,
        },
    };
}
