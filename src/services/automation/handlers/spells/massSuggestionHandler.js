import { buildSaveDc, createSaveListener } from '../../common/savePrompt.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { addEntry } from '../../../ui/logService.js';

import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { sweepClassForRounds } from '../../../rules/effects/durationLadder.js';
import { storeSpellLastAttack, addTargetResult } from '../../common/damageRollback.js';
import { isCharmedImmune, isConditionImmune2024 } from '../../../rules/features/charmImmunity.js';

// LANE G1 (owner ruling D4=A 2026-11-29): Mass Suggestion authors '24 hours'
// concentration-FALSE on BOTH disk rulesets ⇒ day-scale ladder class:
// FINITE 14,400 rounds (1 round = 6 seconds) + the class DERIVED via
// sweepClassForRounds (14400 ⇒ 'longRest' — only a long rest sweeps it
// early, or count maturity, whichever seam hits first). The pre-fix ghost
// call (no rounds/no until) was an immortal un-sweepable hold; damage-ends-
// the-charm stays the primary ender.
const MASS_SUGGESTION_ROUNDS = 14400;

async function massSuggestionSavedLeg({ campaignName, casterName, targetName, dc, saveResult }) {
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
        rollType: 'save-mass-suggestion',
        targetName,
        saveDc: dc,
        saveType: 'WIS',
        success: true,
        description: `${targetName} succeeded on WIS save against Mass Suggestion.`,
    }).catch((e) => { console.error("[massSuggestion] Error:", e); });
}

async function massSuggestionAffectedLeg({ campaignName, casterName, targetName, saveResult }) {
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

    addEntry(campaignName, {
        type: 'condition',
        action: 'applied',
        characterName: targetName,
        condition: 'Charmed',
        reason: 'Mass Suggestion spell',
        note: `${targetName} is Charmed by Mass Suggestion and pursues the suggested course of activity. The spell ends if ${casterName} or allies deal damage to the target.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[massSuggestion] Error:", e); });

    addExpiration({ attackerName: casterName, targetName, effects: [
        { type: 'charmed', condition: 'charmed' },
    ], campaignName, rounds: MASS_SUGGESTION_ROUNDS, until: sweepClassForRounds(MASS_SUGGESTION_ROUNDS) });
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
                description: 'No creatures in combat. Mass Suggestion has no effect.',
            },
        };
    }

    const casterName = playerStats.name;

    storeSpellLastAttack(campaignName, {
        casterName,
        spellName: action.name,
        saveType: 'WIS',
        saveDc: dc,
        attackScope: 'aoe',
    });

    const targets = cs.creatures.filter(c => c.name !== casterName);

    // Limit to maxTargets (default 12)
    const maxTargets = auto.maxTargets || 12;
    const limitedTargets = targets.slice(0, maxTargets);

    let affectedCount = 0;
    let savedCount = 0;
    const results = [];

    for (const target of limitedTargets) {
        const targetName = target.name;

        // B2-4 charm-immunity-service-law (W12(a) precedent — sleepService.js
        // isSleepImmune): the 5e Mass Suggestion text ("Creatures that can't be
        // charmed are immune to this effect") is SERVICE-LAW — a charm-immune
        // target in 5e context AUTOMATICALLY SUCCEEDS (no prompt, no Charmed),
        // not a GM reminder. The 2024 text carries no charm clause
        // (is5eCharmContext skips it). Auto-success face mirrors the saved leg
        // (save_result success + ledger, zero condition writes) and counts as saved.
        if (await isCharmedImmune(target, characters)) {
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
                rollType: 'save-mass-suggestion',
                targetName,
                saveDc: dc,
                saveType: 'WIS',
                success: true,
                description: `${targetName} automatically succeeds on the save against ${action.name} (immune to being charmed).`,
            }).catch((e) => { console.error("[massSuggestion] Error:", e); });
            continue;
        }

        // Ruling 5.7 (owner ruling 2026-12-21) — the 2024 GENERAL condition-
        // immunity rule (2024 PHB p.28): a 2024 target immune to the Charmed
        // condition automatically succeeds regardless of spell text (the 5e
        // clause gate above skips 2024 targets). Auto-success face mirrors the
        // 5e gate (save_result success + null-roll ledger, zero condition
        // writes, no prompt) and counts as saved.
        if (await isConditionImmune2024(target, characters, 'charmed')) {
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
                rollType: 'save-mass-suggestion',
                targetName,
                saveDc: dc,
                saveType: 'WIS',
                success: true,
                description: `${targetName} automatically succeeds on the save against ${action.name} (immune to the Charmed condition).`,
            }).catch((e) => { console.error("[massSuggestion] Error:", e); });
            continue;
        }

        // B7-A #30 — dead metaCtx.heightenTarget byte removed (S268 family sweep):
        // the live lane is the modalSpells intercept (no metaCtx on the modal descriptor); the heighten face is modal-local.
        const { promptId, promise } = createSaveListener(campaignName, {
            targetName,
            saveType: 'WIS',
            saveDc: dc,
            dcSuccess: 'none',
            condition: 'charmed',
        });

        addEntry(campaignName, {
            type: 'ability_use',
            characterName: casterName,
            abilityName: action.name,
            description: `${casterName} casts Mass Suggestion! ${targetName} must make a WIS save (DC ${dc}) or become Charmed.`,
            promptId,
        }).catch((e) => { console.error("[massSuggestion] Error:", e); });

        const saveResult = await promise;

        if (saveResult.success) {
            savedCount++;
            await massSuggestionSavedLeg({ campaignName, casterName, targetName, dc, saveResult });
        } else {
            affectedCount++;
            await massSuggestionAffectedLeg({ campaignName, casterName, targetName, saveResult });
            results.push(`${targetName} is Charmed by Mass Suggestion.`);
        }
    }

    const summary = affectedCount > 0
        ? `Mass Suggestion affects ${affectedCount} creature(s). ${results.join(' ')} ${savedCount} creature(s) saved. Affected creatures are Charmed and pursue the suggested activity. The spell ends for a target if ${casterName} or allies deal damage to it.`
        : `No creatures affected by Mass Suggestion. ${savedCount} creature(s) saved.`;

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: summary,
        },
    };
}
