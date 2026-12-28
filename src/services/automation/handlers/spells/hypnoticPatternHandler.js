import { buildSaveDc, createSaveListener } from '../../common/savePrompt.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { addEntry } from '../../../ui/logService.js';

import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addExpiration } from '../../../../services/rules/effects/expirations.js';
import { storeSpellLastAttack, addTargetResult } from '../../common/damageRollback.js';
import { addConcentration } from '../../../combat/concentration/concentrationService.js';
import { getCombatSummary } from '../../../encounters/combatData.js';
import storage from '../../../ui/storage.js';
import { clauseDurationClock } from '../../../rules/effects/zoneDurationClock.js';
import { isConditionImmune2024 } from '../../../rules/features/charmImmunity.js';

// G2 fix (owner ruling 2026-11-29 D1=B — fix#32-Hex BACKSTOP clock). Hypnotic
// Pattern authored duration: disk 5e spells.json 'Up to 1 minute' / 2024
// 'Concentration, up to 1 minute' (both concentration:true). Canonical parser
// clauseDurationClock ×10 ⇒ {rounds:10, until:'combat'}.
// DOCTRINE: BACKSTOP ONLY — CONCENTRATION remains the primary ender
// (clearPendingExpirations, concentrationService.js:289 on break/replace/save-
// fail, untouched); whichever seam/clock hits first ends the effect. Also ends
// early on damage / shake-free (repeat-save lane, untouched).
const CONCENTRATION_BACKSTOP_AUTHORED_DURATION = 'Up to 1 minute'; // disk-authored duration — PARSED AT CAST TIME via clauseDurationClock (lazy: import-time parses break lanes whose tests mock expirationQueue)

function registerHypnoticConcentration(combatSummary, casterName, playerStats, campaignName) {
    // SP-103 canonical (shapechangeService.js:15-16 twin): the concentration DC
    // IS the caster's spell-save DC (the cached builder value), never an invented
    // formula. Class A (gated item 2): the retired `|| 8 + (proficiency || 2)`
    // tail FABRICATED a DC on a corrupt row — loud refusal + skip the stamp.
    const dc = playerStats.spellAbilities?.saveDc;
    if (!dc) {
        console.error('[hypnoticPattern] playerStats.spellAbilities.saveDc is missing — refusing to stamp a fabricated concentration DC (corrupt character row):', playerStats.name);
        return;
    }
    addConcentration(combatSummary, casterName, 'Hypnotic Pattern', dc);
    storage.set('combatSummary', combatSummary, campaignName);
    window.dispatchEvent(new CustomEvent('combat-summary-updated'));
}

async function applyHypnoticPatternCharm({ campaignName, casterName, targetName, saveResult, results }) {
    const storedConditions = getRuntimeValue(targetName, 'activeConditions', campaignName) || [];
    const conditions = Array.isArray(storedConditions) ? storedConditions : [];
    const filtered = conditions.filter(c =>
        String(c).toLowerCase() !== 'charmed' &&
        String(c).toLowerCase() !== 'incapacitated' &&
        String(c).toLowerCase() !== 'speed_zero'
    );
    setRuntimeValue(targetName, 'activeConditions', [...filtered, 'charmed', 'incapacitated', 'speed_zero'], campaignName);

    await addTargetResult(campaignName, {
        targetName,
        saveResult: 'failure',
        roll: saveResult.roll ?? 0,
        total: saveResult.total ?? 0,
        conditions: ['charmed', 'incapacitated', 'speed_zero'],
        appliedDamage: 0,
    });

    addEntry(campaignName, {
        type: 'condition',
        action: 'applied',
        characterName: targetName,
        condition: 'Charmed, Incapacitated, Speed 0',
        reason: 'Hypnotic Pattern spell',
        note: `${targetName} is Charmed, Incapacitated, and has Speed 0. The spell ends if the creature takes damage or someone uses an action to shake it free.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[hypnoticPattern] Error:", e); });

    // G2 D1=B backstop clock pin — see concentrationBackstopClock doc above.
    addExpiration({ attackerName: casterName, targetName, effects: [
        { type: 'charmed', condition: 'charmed' },
        { type: 'condition', condition: 'incapacitated' },
        { type: 'speed_zero', condition: 'speed_zero' },
    ], campaignName, ...clauseDurationClock(CONCENTRATION_BACKSTOP_AUTHORED_DURATION) });

    results.push(`${targetName} is Charmed, Incapacitated, and has Speed 0.`);
}

// Ruling 5.7 (owner ruling 2026-12-21) — the 2024 GENERAL condition-immunity
// oracle resolution for Hypnotic Pattern. Hoisted sibling to keep handle() under
// the §45 complexity ceiling (the compulsionHandler BATCH-2 extraction idiom —
// same shape). Returns the matched PHB condition LABEL ('Charmed' /
// 'Incapacitated') for the honest auto-success copy, or null when the target is
// immune to neither (the save proceeds normally). Speed 0 is an app-custom
// marker, NOT a PHB condition, so it is never the matched label.
async function hypnoticPatternImmuneCondition(target, characters) {
    if (await isConditionImmune2024(target, characters, 'charmed')) return 'Charmed';
    if (await isConditionImmune2024(target, characters, 'incapacitated')) return 'Incapacitated';
    return null;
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
                description: 'No creatures in combat. Hypnotic Pattern has no effect.',
            },
        };
    }

    const casterName = playerStats.name;

    // Register concentration for this spell
    const combatSummary = getCombatSummary(campaignName);
    if (combatSummary) {
        registerHypnoticConcentration(combatSummary, casterName, playerStats, campaignName);
    }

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
        // immunity rule (2024 PHB p.28): a 2024 creature immune to a condition
        // AUTOMATICALLY SUCCEEDS on effects imposing it, regardless of spell text.
        // Hypnotic Pattern imposes Charmed + Incapacitated + Speed 0; Charmed and
        // Incapacitated are PHB conditions (Speed 0 is an app-custom marker), so a
        // 2024 target immune to EITHER PHB condition automatically succeeds (auto-
        // success is all-or-nothing at the save level — the whole effect is
        // suppressed); the honest copy names the matched condition. Hypnotic
        // Pattern carries NO per-spell immunity clause in either edition → this
        // 2024 gate STANDS ALONE. PER-TARGET. Auto-success face mirrors
        // massSuggestionHandler's landed multi-target 5.7 gate (save_result
        // success + null-roll ledger, counts as saved, zero condition writes, no
        // prompt).
        const immuneCondition = await hypnoticPatternImmuneCondition(target, characters);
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
                rollType: 'save-hypnotic-pattern',
                targetName,
                saveDc: dc,
                saveType: 'WIS',
                success: true,
                description: `${targetName} automatically succeeds on the save against ${action.name} (immune to the ${immuneCondition} condition).`,
            }).catch((e) => { console.error("[hypnoticPattern] Error:", e); });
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
            description: `${casterName} casts Hypnotic Pattern! ${targetName} must make a WIS save (DC ${dc}) or become Charmed, Incapacitated, and have Speed 0.`,
            promptId,
        }).catch((e) => { console.error("[hypnoticPattern] Error:", e); });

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
                rollType: 'save-hypnotic-pattern',
                targetName,
                saveDc: dc,
                saveType: 'WIS',
                success: true,
                description: `${targetName} succeeded on WIS save against Hypnotic Pattern.`,
            }).catch((e) => { console.error("[hypnoticPattern] Error:", e); });
        } else {
            affectedCount++;
            await applyHypnoticPatternCharm({ campaignName, casterName, targetName, saveResult, results });
        }
    }

    const summary = affectedCount > 0
        ? `Hypnotic Pattern affects ${affectedCount} creature(s). ${results.join(' ')} ${savedCount} creature(s) saved. Affected creatures are Charmed, Incapacitated, and have Speed 0. The spell ends for an affected creature if it takes damage or someone uses an action to shake it free.`
        : `No creatures affected by Hypnotic Pattern. ${savedCount} creature(s) saved.`;

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: summary,
        },
    };
}
