import { buildSaveDc, createSaveListener } from '../../common/savePrompt.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { addEntry } from '../../../ui/logService.js';

import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { storeSpellLastAttack, addTargetResult } from '../../common/damageRollback.js';
import { addConcentration } from '../../../combat/concentration/concentrationService.js';
import { getCombatSummary } from '../../../encounters/combatData.js';
import storage from '../../../ui/storage.js';
import { clauseDurationClock } from '../../../rules/effects/zoneDurationClock.js';
import { writeTargetEffectsBucket } from '../../../combat/conditions/targetEffectsBucket.js'
import { isConditionImmune2024 } from '../../../rules/features/charmImmunity.js';

// G2 fix (owner ruling 2026-11-29 D1=B — fix#32-Hex BACKSTOP clock): Confusion
// authored 'Up to 1 minute' (disk 5e spells.json, concentration:true) / 2024
// 'Concentration, up to 1 minute' ⇒ {rounds:10, until:'combat'} (canonical
// parser ×10). BACKSTOP ONLY — CONCENTRATION remains the primary ender
// (clearPendingExpirations, concentrationService.js:289, untouched) AND the
// end-of-turn repeat-WIS-save lane is the RAW early ender; first seam wins.
const CONCENTRATION_BACKSTOP_AUTHORED_DURATION = 'Up to 1 minute'; // disk-authored duration — PARSED AT CAST TIME via clauseDurationClock (lazy: import-time parses break lanes whose tests mock expirationQueue)

/**
 * Confusion spell handler (2024 ruleset).
 * Mechanics (owner ruling 4.3 — RAW mechanical core, BOTH editions):
 * - 10-foot-radius Sphere AoE
 * - WIS saving throw
 * - On fail: target is Incapacitated with Speed 0. A confused creature is
 *   NOT Charmed — the Charmed modeling is retired ("Charmed" teaches the
 *   table wrong rules: charmed creatures won't attack their charmer;
 *   confused ones attack the nearest creature regardless).
 * - The per-turn d10 behavior table is GM-adjudicated — documented, NO app
 *   automation (random per-turn behavior has no app precedent).
 * - End of each turn: repeated WIS save, success ends spell
 * - Concentration, up to 1 minute
 */

async function recordConfusionSaveSuccess(campaignName, casterName, targetName, dc, saveResult) {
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
        rollType: 'save-confusion',
        targetName,
        saveDc: dc,
        saveType: 'WIS',
        success: true,
        description: `${targetName} succeeded on WIS save against Confusion.`,
    }).catch((e) => { console.error("[confusion] Error:", e); });
}

async function applyConfusionFailure(campaignName, casterName, targetName, dc, saveResult) {
    // 4.3 re-model: Incapacitated + Speed 0 — the RAW mechanical core (both
    // editions). A confused creature is NOT Charmed; the per-turn d10 behavior
    // table is GM-adjudicated (no automation).
    const storedConditions = getRuntimeValue(targetName, 'activeConditions', campaignName) || [];
    const conditions = Array.isArray(storedConditions) ? storedConditions : [];
    const filtered = conditions.filter(c =>
        String(c).toLowerCase() !== 'incapacitated' &&
        String(c).toLowerCase() !== 'speed_zero'
    );
    setRuntimeValue(targetName, 'activeConditions', [...filtered, 'incapacitated', 'speed_zero'], campaignName);

    await addTargetResult(campaignName, {
        targetName,
        saveResult: 'failure',
        roll: saveResult.roll ?? 0,
        total: saveResult.total ?? 0,
        conditions: ['incapacitated', 'speed_zero'],
        appliedDamage: 0,
    });

    addEntry(campaignName, {
        type: 'condition',
        action: 'applied',
        characterName: targetName,
        condition: 'Confused',
        reason: 'Confusion spell',
        note: `${targetName} is Confused: Incapacitated and Speed 0. The GM adjudicates its behavior each turn (1d10 at the start of each turn). End of turn: repeat WIS save (DC ${dc}) to end effect.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[confusion] Error:", e); });

    // Register expirations: remove conditions + remove the confusion target
    // effect badge. The te leg is ALSO what stops the 1d10 turn-start behavior
    // roll (confusionTurnStartHandler.handleConfusionTurnStart early-returns
    // once the confusion te is gone) — there is deliberately no
    // 'confusion_turn_start' leg here: that type belongs to the turnStartEffects
    // key registry (turnStartEffects.js TURN_START_HANDLERS), not the
    // pendingExpirations effects list, where no EXPIRATION_HANDLERS entry could
    // ever consume it. 4.3: the incapacitated leg rides the GENERIC
    // 'condition' type (the tashasLaughterHandler / HP_TUPLE idiom —
    // clearExpirationEffects strips it with an honest removed row); the typed
    // 'charmed' leg is retired with the re-model.
    addExpiration({ attackerName: casterName, targetName, effects: [
        { type: 'condition', condition: 'incapacitated' },
        { type: 'speed_zero', condition: 'speed_zero' },
        { type: 'remove_target_effect', effectKey: 'confusion', target: targetName, source: casterName },
    ], campaignName, ...clauseDurationClock(CONCENTRATION_BACKSTOP_AUTHORED_DURATION) });

    // Track Confusion effect with DC for cleanup
    const targetEffects = getRuntimeValue('campaign', 'targetEffects') || [];
    const effects = Array.isArray(targetEffects) ? [...targetEffects] : [];
    const confusionEffect = {
        target: targetName,
        effect: 'confusion',
        source: casterName,
        conditions: ['incapacitated', 'speed_zero'],
        dc: dc,
        duration: 'concentration',
    };
    const existingIdx = effects.findIndex(
        te => te.target === targetName && te.effect === 'confusion'
    );
    if (existingIdx >= 0) {
        effects[existingIdx] = confusionEffect;
    } else {
        effects.push(confusionEffect);
    }
    writeTargetEffectsBucket(effects, campaignName);
}

// fixpass#1260 (S225 staged plan batch 2 — the gated-lane CLA-312 face): the
// PAID slot level derivation. action.spell carries the producer's upcastLevel
// IFF the cast is an upcast (SpellDetailPopup :592/:602); the base cast IS at
// base level — so `upcastLevel ?? level` IS the paid level (#1253 trace §5:
// no runner changes). BOTH legs carry `spell` on the action — the G-lane
// areaAction (useSimpleSpellHandlers.js:140) and the non-gated
// confusionService.js:29 passthrough — so both resolve through this one face.
// A spell-less dispatch row (GM/registry lane) carries neither face →
// undefined → the producer's honest-absent face (damageRollback stamps no
// key; the resolver falls to the attackName lookup) — never fabricated.
// Module scope: the `?.`/`??` branches stay out of handle()'s complexity
// budget.
function resolvePaidSpellLevel(action) {
    return action.spell?.upcastLevel ?? action.spell?.level;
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
                description: 'No creatures in combat. Confusion has no effect.',
            },
        };
    }

    const casterName = playerStats.name;

    // Register concentration for this spell
    const combatSummary = getCombatSummary(campaignName);
    if (combatSummary) {
        // SP-103 canonical (shapechangeService.js:15-16 twin): the concentration
        // DC IS the caster's spell-save DC (the cached builder value — 8 + PB +
        // spellcasting-ability mod), never the app-invented 8+PB formula that
        // drops the spellcasting-ability modifier. Class A (gated item 2): the
        // retired `|| 8 + (proficiency || 2)` tail (in the deleted
        // resolveConfusionConcentrationDc) FABRICATED a DC on a corrupt row —
        // loud refusal + skip the stamp.
        const concentrationDc = playerStats.spellAbilities?.saveDc;
        if (!concentrationDc) {
            console.error('[confusion] playerStats.spellAbilities.saveDc is missing — refusing to stamp a fabricated concentration DC (corrupt character row):', casterName);
        } else {
            addConcentration(combatSummary, casterName, 'Confusion', concentrationDc);
            storage.set('combatSummary', combatSummary, campaignName);
            window.dispatchEvent(new CustomEvent('combat-summary-updated'));
        }
    }

    storeSpellLastAttack(campaignName, {
        casterName,
        spellName: action.name,
        saveType: 'WIS',
        saveDc: dc,
        attackScope: 'aoe',
        // fixpass#1260 (S225 staged plan batch 2 — Confusion): the PAID slot
        // level rides the stamp via the CLA-312 face (resolvePaidSpellLevel
        // above — BOTH legs carry `spell`: the G-lane areaAction and the
        // non-gated confusionService passthrough, #1253 trace risk #5).
        overchannelSpellLevel: resolvePaidSpellLevel(action),
    });

    // Get target names from metaCtx (CreatureSelectionModal) or fall back to all creatures except caster
    const selectedTargets = Array.isArray(action.metaCtx?.targets) && action.metaCtx.targets.length > 0
        ? action.metaCtx.targets
        : cs.creatures.filter(c => c.name !== casterName).map(c => c.name);

    const targets = selectedTargets.map(name => cs.creatures.find(c => c.name === name)).filter(Boolean);

    let affectedCount = 0;
    let savedCount = 0;
    const results = [];

    for (const target of targets) {
        const targetName = target.name;

        // Ruling 5.7 (owner ruling 2026-12-21) — the 2024 GENERAL condition-
        // immunity rule (2024 PHB p.28): a 2024 target immune to the Incapacitated
        // condition AUTOMATICALLY SUCCEEDS on this effect regardless of spell text.
        // Confusion's RAW mechanical core (owner ruling 4.3) is Incapacitated +
        // Speed 0; Speed 0 is an app-custom marker, NOT a PHB condition, so the
        // general-rule gate keys on the PHB condition the effect imposes —
        // Incapacitated. Confusion carries NO per-spell immunity clause in either
        // edition → this 2024 gate STANDS ALONE. PER-TARGET: a mixed-immunity face
        // skips only the immune targets. Auto-success face mirrors
        // massSuggestionHandler's landed multi-target 5.7 gate (save_result
        // success + null-roll ledger, counts as saved, zero condition writes, no
        // prompt).
        if (await isConditionImmune2024(target, characters, 'incapacitated')) {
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
                rollType: 'save-confusion',
                targetName,
                saveDc: dc,
                saveType: 'WIS',
                success: true,
                description: `${targetName} automatically succeeds on the save against ${action.name} (immune to the Incapacitated condition).`,
            }).catch((e) => { console.error("[confusion] Error:", e); });
            continue;
        }

        // 4.3: NO condition param — the save is NOT a charm-keyed save. The
        // retired `condition: 'charmed'` fed SavePromptModal's CLA-034
        // saveConditions leg, so charm-keyed conditional-advantage passives
        // ("advantage vs being charmed") fired on confusion saves — a charm
        // interaction the re-model makes inert. Tasha's precedent: the
        // condition-imposing sibling carries no condition param either.
        // B7-A #30 — dead metaCtx.heightenTarget byte removed (S268 family sweep):
        // producers (runConfusion, handleConfusionEarly→triggerConfusion) stamp metaCtx { targets[, metamagicHeighten] } — no heightenTarget.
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
            description: `${casterName} casts Confusion! ${targetName} must make a WIS save (DC ${dc}) or become Confused (Incapacitated and Speed 0; the GM adjudicates its behavior each turn).`,
            promptId,
        }).catch((e) => { console.error("[confusion] Error:", e); });

        const saveResult = await promise;

        if (saveResult.success) {
            savedCount++;
            await recordConfusionSaveSuccess(campaignName, casterName, targetName, dc, saveResult);
        } else {
            affectedCount++;
            await applyConfusionFailure(campaignName, casterName, targetName, dc, saveResult);
            results.push(`${targetName} is Confused.`);
        }
    }

    const summary = affectedCount > 0
        ? `Confusion affects ${affectedCount} creature(s). ${results.join(' ')} ${savedCount} creature(s) saved. Affected creatures are Incapacitated with Speed 0; the GM adjudicates their behavior each turn.`
        : `No creatures affected by Confusion. ${savedCount} creature(s) saved.`;

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: summary,
        },
    };
}
