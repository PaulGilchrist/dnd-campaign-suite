import { getRuntimeValue, setRuntimeValue } from '../runtime/useRuntimeState.js';
import utils from '../../services/ui/utils.js';
import { rollExpression } from '../../services/dice/diceRoller.js';
import { createSaveListener } from '../../services/automation/common/savePrompt.js';
import { addEntry } from '../../services/ui/logService.js';
import { loadCombatSummary } from '../../services/encounters/combatData.js';
import { normalizeSaveType, computeDamageAfterEvasion, applyDamageToTarget } from '../../services/rules/combat/applyDamage.js';
import { isLeadingEvasionSelected } from '../../services/rules/combat/evasionUtils.js';
import { isCircleOfPowerActive } from '../../services/automation/handlers/buffs/circleOfPowerHandler.js';
import { hasIgnoreResistance, playerIsImmuneToCondition } from '../../services/combat/automation/automationService.js';
import { resolveCreatureType } from '../../services/combat/creatureTypeResolver.js';
import { getAuraConditionImmunities, splitAuraCoveredConditions, logAuraConditionImmunity } from '../../services/combat/auras/auraConditionImmunity.js';
import { spendMonsterAbilityUse } from '../../services/encounters/monsterAbilityUses.js';
import { registerTargetEffect, getActiveTargetEffect, getEffectDefinition, abilitySaveDisadvantageActive } from '../../services/combat/conditions/targetEffectDefinitions.js';
import { addExpiration, sweepClassForRounds, sweepClassEarlyEndCopy } from '../../services/rules/effects/expirationQueue.js';
import { zonesClockEnforcementLive, clauseDurationRounds, clauseDurationClock } from '../../services/rules/effects/zoneDurationClock.js';
import { EXHAUSTION_LEVELS } from '../../services/combat/conditions/exhaustionRules.js';
import { parseSuccessImmunity } from '../../components/encounter/MonsterCardHelpers.js';
import { trackFrightfulPresence } from '../../services/rules/features/frightfulPresenceService.js';
import { grantRepeatSaveEffect } from '../../services/rules/features/repeatSaveService.js';
import { setTempHp } from '../../services/automation/handlers/buffs/tempHpService.js';
import { consumeResistanceSaveBonus } from '../../services/automation/handlers/buffs/resistanceHandler.js';
import { grantInfernalWound } from '../../services/rules/features/infernalWoundService.js';
import { applyEyeRayFailedGrants } from '../../services/rules/features/beholderEyeRayService.js';
import { stagePetrifyingBiteTargets } from '../../services/rules/features/cockatricePetrifyService.js';
import { consumeBurstOfIngenuityBuff } from '../../services/encounters/monsterBurstOfIngenuity.js';
import { applyHpMaxReduce } from '../../services/rules/features/hpMaxReduceService.js';
import { applyHealingToTarget } from '../../services/rules/combat/applyHealing.js';

export async function processSaveRoll({ rollType, target, characterName, campaignName, context, bonus, r1, r2, logEntry, setPopupHtml }) {
    const saveDc = context?.saveDc;
    const saveType = context?.saveType;
    const attackerName = context?.attackerName || characterName;
    const actionName = context?.actionName || context.name;
    const targetType = target?.type;
    const targetIsPlayer = targetType === 'player';
    const targetName = target?.name || context?.targetName;
    const useNpcPath = !saveDc || !targetIsPlayer;

    if (useNpcPath) {
        return await processNpcSave({ rollType, target, characterName, campaignName, context, bonus, r1, r2, logEntry, setPopupHtml, saveDc, saveType, attackerName, actionName, targetName });
    }

    return await processPlayerSave({ target, characterName, campaignName, context, bonus, r1, r2, logEntry, setPopupHtml, saveDc, saveType, attackerName, actionName, targetName });
}

function stampPlayerSaveRolls({ characterName, campaignName, effectiveD20ForSave, saveResult, saveType, saveDc, actionName, targetName }) {
    setRuntimeValue(characterName, 'lastSaveRoll', {
        d20: effectiveD20ForSave,
        bonus: saveResult.saveBonus,
        saveType: saveType || null,
        targetName,
        timestamp: Date.now(),
    }, campaignName);

    setRuntimeValue(characterName, '_lastRollContext', {
        type: 'save',
        saveType: saveType || null,
        saveDc,
        actionName,
        targetName,
        oldTotal: saveResult.total,
        oldSuccess: saveResult.total >= saveDc,
        timestamp: Date.now(),
    }, campaignName);
}

async function stampPlayerSaveLastAttack({ target, context, campaignName, attackerName, effectiveD20ForSave, saveResult, saveSuccess, saveType, saveDc, actionName }) {
    const combatSummary = await loadCombatSummary(campaignName);
    if (!combatSummary) return;
    setRuntimeValue('campaign', 'lastAttack', {
        attackerName,
        targetName: target?.name || context?.targetName,
        d20: effectiveD20ForSave,
        d20Rolls: [saveResult.roll, ...(saveResult.rawRolls || [])],
        bonus: saveResult.saveBonus,
        total: saveResult.total,
        saveType,
        saveDc,
        saveResult: saveSuccess ? 'success' : 'failure',
        isNatural20: saveResult.roll === 20,
        isNatural1: saveResult.roll === 1,
        attackName: context?.actionName || context?.autoDamageName || context.name,
        actionName,
        rollType: 'save',
        // CLA-324: spell-origin stamp for save-based attacks rolled from the monster card.
        isSpellDamage: true,
        saveConditions: context?.saveConditions || [],
        timestamp: Date.now(),
    }, campaignName);
}

function buildPlayerSaveLogData({ targetName, characterName, actionName, effectiveD20ForSave, saveResult, saveSuccess, saveType, saveDc, attackerName, context }) {
    return {
        type: 'roll',
        characterName: targetName || characterName,
        rollType: 'save',
        name: actionName,
        rolls: [effectiveD20ForSave],
        mode: saveResult.mode || 'normal',
        total: saveResult.total,
        bonus: saveResult.saveBonus,
        bonusDetail: saveResult.bonusDetail,
        baneRoll: saveResult.baneRoll,
        isNatural20: effectiveD20ForSave === 20,
        isNatural1: effectiveD20ForSave === 1,
        targetName: targetName,
        saveType: saveType,
        saveDc: saveDc,
        saveResult: saveSuccess ? 'success' : 'failure',
        attackerName: attackerName,
        dcSuccess: context?.dcSuccess,
        timestamp: Date.now(),
        id: utils.guid(),
    };
}

// CLA-034: hoisted so processPlayerSave stays under the complexity cap —
// the ray/save row's own conditions ride the prompt for conditional_advantage gating.
function resolvePromptSaveConditions(context) {
    return context?.saveConditions || null;
}

async function processPlayerSave({ target, characterName, campaignName, context, logEntry, setPopupHtml, saveDc, saveType, attackerName, actionName, targetName }) {
    const hasSecondaryDamage = !!context?.autoDamageSecondaryFormula;
    const { promise } = createSaveListener(campaignName, {
        targetName,
        saveType: saveType || 'CON',
        saveDc,
        dcSuccess: context?.dcSuccess || 'half',
        attackerName: attackerName,
        // CLA-034: the ray/save row's own conditions (e.g. ['frightened']) ride
        // the prompt so conditional_advantage passives (Beguiling Twist) can key
        // on the condition the save is actually rolled against.
        saveConditions: resolvePromptSaveConditions(context),
        // CLA-324: monster-card save-based attacks are spell-like save attacks (eye rays,
        // magical rays) — flag spell-origin so against_spell gates can discriminate.
        isSpellDamage: true,
        // MA-0427: dual-damage rows (Brazen Gorgon Smelting Charge) surface BOTH
        // formulas in the prompt copy honestly; single-formula rows keep every damage
        // field null exactly as before (prompt payload + reroll log byte-identical).
        damageFormula: hasSecondaryDamage ? (context?.autoDamageFormula || null) : null,
        damageType: hasSecondaryDamage ? (context?.autoDamageDamageType || null) : null,
        secondaryFormula: context?.autoDamageSecondaryFormula || null,
        secondaryDamageType: context?.autoDamageSecondaryDamageType || null,
    });

    const saveResult = await promise;
    const saveSuccess = saveResult.success;
    const effectiveD20ForSave = saveResult.roll;
    const saveTotal = saveResult.total;

    stampPlayerSaveRolls({ characterName, campaignName, effectiveD20ForSave, saveResult, saveType, saveDc, actionName, targetName });
    await stampPlayerSaveLastAttack({ target, context, campaignName, attackerName, effectiveD20ForSave, saveResult, saveSuccess, saveType, saveDc, actionName });

    logEntry(buildPlayerSaveLogData({ targetName, characterName, actionName, effectiveD20ForSave, saveResult, saveSuccess, saveType, saveDc, attackerName, context }));

    // Apply save-triggered damage and conditions
    await applySaveOutcome({ context, characterName, campaignName, attackerName, targetName, saveType, saveDc, saveSuccess, effectiveD20ForSave, saveTotal: saveResult.total, logEntry, setPopupHtml, promptId: saveResult.promptId, evasionActive: saveResult.evasionActive });

    return { saveSuccess, effectiveD20ForSave, saveTotal, saveResult };
}

// Cosmic Omen: apply global pending bonus to effectiveD20
function applyCosmicOmenToSave(effectiveD20, campaignName) {
    let adjusted = effectiveD20;
    const cosmicOmenPendingRawSave2 = getRuntimeValue('cosmicOmen', 'cosmicOmenPendingBonus', campaignName);
    if (!cosmicOmenPendingRawSave2) return adjusted;
    try {
        const pending = JSON.parse(cosmicOmenPendingRawSave2);
        if (pending && typeof pending.value === 'number' && pending.value > 0) {
            const isWeal = pending.type === 'Weal';
            adjusted += isWeal ? pending.value : -pending.value;
            setRuntimeValue('cosmicOmen', 'cosmicOmenPendingBonus', null, campaignName, true);
        }
    } catch (_e) { /* ignore */ }
    return adjusted;
}

// Bane/Blade Ward: apply -1d4 penalty to saving throws
function rollBaneSavePenalty(allTargetEffectsForSave, targetName) {
    const baneEffectsForSave = allTargetEffectsForSave.filter(te => te.target === targetName && te.effect === 'bane_penalty');
    if (baneEffectsForSave.length === 0) return { baneSavePenalty: 0, baneSaveRoll: null, baneSaveDisplayLabel: 'Bane' };
    const r = rollExpression('1d4');
    if (!r) return { baneSavePenalty: 0, baneSaveRoll: null, baneSaveDisplayLabel: 'Bane' };
    return { baneSavePenalty: -r.total, baneSaveRoll: r.total, baneSaveDisplayLabel: baneEffectsForSave[0].displayLabel || 'Bane' };
}

// Bane/Blade Ward on attacker: grant +1d4 to the target's save when the attacker is cursed
function rollBaneAttackerBonus(allTargetEffectsForSave, attackerName) {
    if (!attackerName) return { baneAttackerBonus: 0, baneAttackerRoll: null, baneAttackerDisplayLabel: 'Bane' };
    const baneOnAttacker = allTargetEffectsForSave.filter(te => te.target === attackerName && te.effect === 'bane_penalty');
    if (baneOnAttacker.length === 0) return { baneAttackerBonus: 0, baneAttackerRoll: null, baneAttackerDisplayLabel: 'Bane' };
    const r = rollExpression('1d4');
    if (!r) return { baneAttackerBonus: 0, baneAttackerRoll: null, baneAttackerDisplayLabel: 'Bane' };
    return { baneAttackerBonus: r.total, baneAttackerRoll: r.total, baneAttackerDisplayLabel: baneOnAttacker[0].displayLabel || 'Bane' };
}

// Bless: add 1d4 to saving throws for blessed targets
function rollBlessSaveBonus(allTargetEffectsForSave, targetName) {
    const blessEffectsForSave = allTargetEffectsForSave.filter(te => te.target === targetName && te.effect === 'bless_bonus');
    if (blessEffectsForSave.length === 0) return { blessSaveBonus: 0, blessSaveRoll: null };
    const r = rollExpression('1d4');
    if (!r) return { blessSaveBonus: 0, blessSaveRoll: null };
    return { blessSaveBonus: r.total, blessSaveRoll: r.total };
}

// Warding Bond: +1 flat bonus to saving throws. Owner ruling 2026-12-18
// (gated addendum 11, verbatim): "They do not sum or take first. The highest
// AC is used from any single warding bond." Concurrent bonds do not stack —
// take the MAX single-bond saveBonus (was: first via .find); truthy gate
// preserved (zero stays hidden).
function resolveWardingBondSaveBonus(targetName, campaignName) {
    const targetBuffsForSave = getRuntimeValue(targetName, 'activeBuffs', campaignName);
    const targetActiveBuffsForSave = Array.isArray(targetBuffsForSave) ? targetBuffsForSave : [];
    let highest = null;
    for (const buff of targetActiveBuffsForSave) {
        if (buff.effect !== 'warding_bond' || !buff.saveBonus) continue;
        if (highest === null || buff.saveBonus > highest) highest = buff.saveBonus;
    }
    return highest === null ? 0 : highest;
}

function stampNpcSaveLastAttack({ attackerName, target, context, campaignName, effectiveD20ForSave, r1, r2, bonus, saveTotal, saveSuccess, saveType, saveDc, actionName }) {
    setRuntimeValue('campaign', 'lastAttack', {
        attackerName,
        targetName: target?.name || context?.targetName,
        d20: effectiveD20ForSave,
        d20Rolls: [r1, r2],
        bonus,
        total: saveTotal,
        saveType,
        saveDc,
        saveResult: saveSuccess ? 'success' : 'failure',
        isNatural20: r1 === 20,
        isNatural1: r1 === 1,
        attackName: context?.actionName || context?.autoDamageName || context.name,
        actionName,
        rollType: 'save',
        // CLA-324: spell-origin stamp for save-based attacks rolled from the monster card.
        isSpellDamage: true,
        saveConditions: context?.saveConditions || [],
        timestamp: Date.now(),
    }, campaignName);
}

function buildNpcSaveLogData({ targetName, characterName, actionName, effectiveD20ForSave, context, saveTotal, bonus, baneSaveRoll, baneSaveDisplayLabel, baneAttackerRoll, baneAttackerDisplayLabel, blessSaveRoll, wardingBondSaveBonus, burstOfIngenuitySaveBonus, saveType, saveDc, saveSuccess, attackerName }) {
    return {
        type: 'roll',
        characterName: targetName || characterName,
        rollType: 'save',
        name: actionName,
        rolls: [effectiveD20ForSave],
        mode: context?.forcedMode || 'normal',
        total: saveTotal,
        bonus,
        baneRoll: baneSaveRoll,
        baneDisplayLabel: baneSaveDisplayLabel,
        baneAttackerRoll: baneAttackerRoll,
        baneAttackerDisplayLabel: baneAttackerDisplayLabel,
        blessRoll: blessSaveRoll,
        wardingBondSaveBonus,
        // MA-1510: machine truth of the folded Burst of Ingenuity +2.
        burstOfIngenuitySaveBonus: burstOfIngenuitySaveBonus || 0,
        isNatural20: effectiveD20ForSave === 20,
        isNatural1: effectiveD20ForSave === 1,
        targetName: targetName,
        saveType: saveType,
        saveDc: saveDc,
        saveResult: saveSuccess != null ? (saveSuccess ? 'success' : 'failure') : null,
        attackerName: attackerName,
        dcSuccess: context?.dcSuccess,
        timestamp: Date.now(),
        id: utils.guid(),
    };
}

async function processNpcSave({ target, characterName, campaignName, context, bonus, r1, r2, logEntry, setPopupHtml, saveDc, saveType, attackerName, actionName, targetName }) {
    const allTargetEffectsForSave = getRuntimeValue('campaign', 'targetEffects') || [];
    // MA-1352: ability-scoped ability_save_disadvantage te (Psychic Gray Ooze
    // Pseudopod hit-clause) forces Disadvantage on saves of the chosen ability
    // until the source's next turn — card-chip seam consumes min(r1, r2).
    if (abilitySaveDisadvantageActive(allTargetEffectsForSave, targetName, saveType)) {
        context.effectiveD20 = Math.min(r1, r2);
        context.forcedMode = 'disadvantage';
    }
    const effectiveD20ForSave = applyCosmicOmenToSave(context.effectiveD20, campaignName);
    const { baneSavePenalty, baneSaveRoll, baneSaveDisplayLabel } = rollBaneSavePenalty(allTargetEffectsForSave, targetName);
    const { baneAttackerBonus, baneAttackerRoll, baneAttackerDisplayLabel } = rollBaneAttackerBonus(allTargetEffectsForSave, attackerName);
    const { blessSaveBonus, blessSaveRoll } = rollBlessSaveBonus(allTargetEffectsForSave, targetName);
    const wardingBondSaveBonus = resolveWardingBondSaveBonus(targetName, campaignName);
    // MA-1510: Burst of Ingenuity ONE-SHOT +2 (Sphinx of Wonder) — the
    // activeBuffs saveBonus fold twin of warding_bond above; consume reads,
    // strips and logs the stamp on this resolve (arm→next-resolve-consume
    // §214, playbook §76/§185 live inline seam). bonus:0 byte-inert unarmed.
    const burstSave = consumeBurstOfIngenuityBuff(targetName, campaignName, { rollType: 'save', rollName: actionName });
    // #57 (B1-3 parity, owner ruling 2026-12-20): the 2014 Resistance armed
    // d4-to-one-save folds at THIS seam too — the SavePromptModal seam was the
    // only consumer; the inline NPC save-chip lane now consumes the armed row
    // exactly as Bless folds here. Unarmed ⇒ byte-inert zero; the once-then-
    // ends lifecycle (strip the te + end the caster's Resistance concentration
    // + log) is owned by consumeResistanceSaveBonus (resistanceHandler.js).
    const resistanceSave = consumeResistanceSaveBonus(targetName, campaignName, { saveType: normalizeSaveType(saveType) });

    const saveTotal = effectiveD20ForSave + bonus + baneSavePenalty + blessSaveBonus + baneAttackerBonus + wardingBondSaveBonus + burstSave.bonus + resistanceSave.bonus;
    const saveSuccess = saveDc != null ? (saveTotal >= saveDc) : null;
    const saveTypeValue = context?.saveType || null;
    const saveDcValue = context?.saveDc || null;
    const oldSuccess = saveDcValue != null ? (context.effectiveD20 + bonus >= saveDcValue) : null;

    setRuntimeValue(characterName, 'lastSaveRoll', {
        d20: effectiveD20ForSave,
        bonus,
        saveType: saveTypeValue,
        targetName,
        timestamp: Date.now(),
    }, campaignName);

    setRuntimeValue(characterName, '_lastRollContext', {
        type: 'save',
        saveType: saveTypeValue,
        saveDc: saveDcValue,
        actionName: context?.actionName || context.name,
        targetName,
        oldTotal: context.effectiveD20 + context.effectiveBonus,
        oldSuccess,
        timestamp: Date.now(),
    }, campaignName);

    const combatSummary = await loadCombatSummary(campaignName);
    if (saveDc != null && combatSummary) {
        stampNpcSaveLastAttack({ attackerName, target, context, campaignName, effectiveD20ForSave, r1, r2, bonus, saveTotal, saveSuccess, saveType, saveDc, actionName });
    }

    // The NPC row is this seam's DC-save ADJUDICATION record (the monster-card
    // block-save/eye-ray consumers carry saveDc + explicit attacker context, and
    // the saving creature IS the target, hence `targetName || characterName`).
    // A plain manual save-chip press (sheet Abilities Save column, monster card's
    // own save chip) has no saveDc — nothing is adjudicated, and logAndShow has
    // ALREADY honestly logged the roll (raw d20 + signed bonus, attributed to the
    // roller). Writing a second row there duplicated the press with a conflicting
    // final total and credited the roller's own save to any armed board target
    // (bug-manual-save-chip-writes-duplicate-misattributed-rows). Stamps and
    // outcome processing above stay byte-identical.
    if (saveDc != null) {
        logEntry(buildNpcSaveLogData({ targetName, characterName, actionName, effectiveD20ForSave, context, saveTotal, bonus: bonus + burstSave.bonus, baneSaveRoll, baneSaveDisplayLabel, baneAttackerRoll, baneAttackerDisplayLabel, blessSaveRoll, wardingBondSaveBonus, burstOfIngenuitySaveBonus: burstSave.bonus, saveType, saveDc, saveSuccess, attackerName }));
    }

    // Apply save-triggered damage and conditions
    await applySaveOutcome({ context, characterName, campaignName, attackerName, targetName, saveType, saveDc, saveSuccess, effectiveD20ForSave, saveTotal, logEntry, setPopupHtml });

    return { saveSuccess, effectiveD20ForSave, saveTotal };
}

// CLA-211: shared Leading Evasion folds ONLY on the GM's chooser selection.
// The modal's own adjudicated flag (saveResult.evasionActive — dispatched
// synchronously with the save-result event) is preferred; the runtime stamp
// (leadingEvasionSelections[promptId], persisted at chooser confirm) covers
// lanes whose dispatch carries no flag. A flagless prompt-less inline lane
// never folds shared evasion: unselected targets fall through to
// computeDamageAfterSave (full on fail / half on success). The flag must be
// preferred because submitResultAndClear prunes the stamp synchronously
// after dispatch, while this lane's continuation runs as a later microtask.
function resolveSaveEvasion({ context, characters, applyTarget, normalizedSaveType, isIncapacitated, campaignName, promptId, evasionActive }) {
    const targetChar = (characters || []).find(c => c.name === applyTarget);
    const ownEvasion = targetChar?.computedStats?.evasionEffects;
    const hasOwnEvasion = !isIncapacitated && context?.dcSuccess === 'half' && ownEvasion?.some(ef => ef.saveType === normalizedSaveType);
    const hasSelectedEvasion = evasionActive != null ? evasionActive === true : isLeadingEvasionSelected(campaignName, promptId, applyTarget);
    const hasSharedEvasion = !hasOwnEvasion && !isIncapacitated && context?.dcSuccess === 'half' && hasSelectedEvasion;
    const hasEvasion = hasOwnEvasion || hasSharedEvasion || isCircleOfPowerActive(applyTarget, campaignName);
    return { targetChar, hasOwnEvasion, hasEvasion };
}

// Authored outcome-keyed te clause grants (MA-0030 success-immunity,
// MA-0038 failed-save concentration-disadvantage).
async function applyAuthoredClauseGrants({ context, saveSuccess, campaignName, attackerName, applyTarget }) {
    // MA-0030: "Success: immune to this yeti's Chilling Gaze for 1 hour" —
    // 1 hour encoded as 600 rounds (CLA-334 minutes×10).
    if (saveSuccess === true && context?.successImmunity) {
        await grantSuccessImmunity({ context, campaignName, attackerName, applyTarget });
    }
    if (saveSuccess === false) {
        await applyFailedSaveClauseGrants({ context, campaignName, attackerName, applyTarget });
    }
    // MA-0275: Animal Lord variant trio — the GM-chosen clause lands on
    // EITHER outcome (the save gates only the damage). Variant key armed at
    // the chip-click chooser, rides the save context.
    if (context?.animalSpiritVariant) {
        await applyAnimalSpiritVariantGrant({ context, saveSuccess, campaignName, attackerName, applyTarget });
    }
}

// Failed-save te clause grants (MA-0038/0073/0093/0104) — split from the
// dispatcher to keep both functions under the lint complexity ceiling.
async function applyFailedSaveClauseGrants({ context, campaignName, attackerName, applyTarget }) {
    // MA-0038: Cloud of Insects — "Disadvantage on saving throws to maintain
    // Concentration until the end of its next turn". te sourced from the
    // dragon; duration: 'until_end_of_next_turn' with rounds:2 drained by
    // the pendingExpirations clock (HurlThroughHell codebase convention).
    if (context?.concentrationDisadvantage) {
        await grantConcentrationDisadvantage({ context, campaignName, attackerName, applyTarget });
    }
    // MA-0073: Scorching Sands — "the target's Speed is halved until the
    // end of its next turn". te producer mirror of the MA-0038 shape.
    if (context?.speedHalf) {
        await grantSpeedHalf({ context, campaignName, attackerName, applyTarget });
    }
    // MA-0093: Giggling Magic — "the target rolls 1d6 whenever it makes an
    // ability check or attack roll and subtracts the number rolled" until the
    // end of its next turn. te producer mirror of the MA-0073 shape; the
    // subtractDie value rides the te to the generalized roll-time consumer.
    if (context?.subtractDebuff) {
        await grantSubtractDieDebuff({ context, campaignName, attackerName, applyTarget });
    }
    // MA-0104/0107/0115/0146: banishment + movement-penalty clause arms
    // (demiplane transport, dream-plane banishment, AC penalty, speed-zero)
    // extracted to a sibling helper to keep this dispatcher under the
    // complexity ceiling (playbook §5 — split by clause family, MA-0087 model).
    await applyTransportAndMovementClauseGrants({ context, campaignName, attackerName, applyTarget });
    // MA-0367: Bearded Devil Infernal Glaive — failed DC 12 CON save inflicts
    // the infernal_wound te + ONE rounds:10 clock (1 minute, CLA-334) via
    // infernalWoundService (RAW skips targets already carrying a wound).
    if (context?.infernalWound) {
        await grantInfernalWound({
            campaignName,
            attackerName,
            targetName: applyTarget,
            actionName: context?.actionName || context?.name || 'Infernal Glaive',
            bleedDie: context.infernalWound.bleedDie,
        });
    }
    // MA-0374: Beholder Eye Rays per-ray failed-save grants — te grants
    // (Slowing trio / Enervation no_healing / Telekinetic move marker) with
    // ONE rounds clock, plus the Paralyzed and Petrification repeat-save
    // ladders (beholderEyeRayService; turn-end consumer in
    // navigationHandlers). Byte-inert for every row without context.eyeRay.
    if (context?.eyeRay) {
        await applyEyeRayFailedGrants({ campaignName, attackerName, targetName: applyTarget, ray: context.eyeRay });
    }
    // MA-0501: Cockatrice staged petrify ladder arm (byte-inert unless
    // context.stagedPetrify authored; cockatricePetrifyService).
    await applyStagedPetrifyClauseGrant({ context, campaignName, attackerName, applyTarget });
    // MA-0875: failed-save THP grant clause (Gnoll Demoniac Hunger of
    // Yeenoghu) on the INLINE seam — fail-only, byte-inert null elsewhere.
    await grantFailedSaveTempHp({ context, campaignName, attackerName });
    // MA-1847: failed-save TARGET-effect rider (Apep Devour the Boat —
    // "unable to regain Hit Points until the start of Apep's next turn") —
    // the structured save_target_effect key rides the save context
    // (§233 save-rider grammar, MA-0016 hit-lane twin); the registered te
    // + anchored clock grant lands HERE (MA-0556 heal choke points were
    // already live — only the save-lane producer was missing). Self-guarded
    // unguarded-call pattern (MA-0501 split); rows without the key return
    // untouched, dispatcher byte-inert.
    await grantSaveTargetEffectClause({ context, campaignName, attackerName, applyTarget });
    // MA-1877: Demogorgon Tentacle — failed-save max-HP-reduce rider on a
    // COMPOSITE attack+save row (dc_success:"full": the attack chip pays FULL
    // damage on both faces, the DC chip gates ONLY the rider). The
    // hit_hp_max_reduce attack lane is save-blind (fires on every resolved
    // hit, live-proven MA-1877 round 1) and the MA-1547 applySaveHpMaxReduceLeg
    // lives inside applySaveDamage (requires a save-leg damage pool — it
    // would double-pay the verified-exact attack chip), so NO existing lane
    // could express the save-gated rider (§388 code-gap, MA-1847 §511
    // fail-face grant seam precedent). This leg consumes the structured
    // save_hp_max_reduce:{equal_to:"damage"} armed on the rider-only save
    // context, magnitude = the same-action damage TAKEN snapshotted at
    // chip-click (context.saveRiderAttackDamage — stampNpcSaveLastAttack/
    // stampPlayerSaveLastAttack replace lastAttack with a save descriptor
    // BEFORE applySaveOutcome, so the click-time snapshot is the truth).
    // cs maxHp drop + currentHp clamp + te ledger {baseMax,reduced,max} +
    // LR clear + lethal clamp all LIVE in hpMaxReduceService. Byte-inert:
    // the gate requires the structured key AND a formula-less save leg
    // (every damage-bearing save row stays on the MA-1547 both-faces lane).
    await grantFailedSaveHpMaxReduce({ context, campaignName, attackerName, applyTarget });
    // MA-1878: Demogorgon Gaze choose-one save-variant te transport — the
    // MA-1436 chooser lane granted conditions + clock on the PICKER seam
    // (applySaveVariantClockGrant) only; the shapeless single-target Gaze
    // row rides the INLINE save (fake-Line picker killed by the MA-1878
    // LOS guard), where NO lane mapped variant.te → targetEffects (§388
    // code-gap). This leg consumes the pruned context.saveVariant stamp
    // (buildAbilitySaveRollContext), registers the declared te fail-only
    // (MA-0595 zoneTe / MA-1847 save_target_effect byte-shape) and arms
    // ONE merged §80 clock (rounds from the variant payload: "until start
    // of the demogorgon's next turn" → rounds:2, MA-1872 twin) covering
    // the declared conditions AND the te removal. Canonical conditions
    // themselves ride applyDamagelessSaveConditions' saveConditions lane
    // (§159); the te channel (confusion — "Confused" is MA-1863 non-
    // canonical, word-scan-blind) lives HERE. Byte-inert: rows without the
    // chooser stamp never reach the helper (§384 pin); success face never
    // runs this dispatcher (fail-only, §511).
    await grantSaveVariantClause({ context, campaignName, attackerName, applyTarget });
}

// MA-1877: failed-save HP-max-reduce grant (Demogorgon Tentacle "…or its
// Hit Point maximum is reduced by an amount equal to the damage taken. This
// reduction lasts until the target finishes a Long Rest."). Fail-only — this
// dispatcher never runs on a successful save (§87 dc_success:"full" = the
// rider is the ONLY gated clause). Rows whose save leg carries its own
// damage pool (MA-1547/MA-1639 context.autoDamageFormula set) return here
// because applySaveHpMaxReduceLeg already pays the rider on BOTH faces for
// them — consuming here too would double-reduce. A zero/no same-action hit
// rides hpMaxReduceService's honest zero-log ("No change"), never a
// fabricated reduction. No addExpiration clock — RAW ends at Long Rest,
// cleared via LONG_REST_TARGET_EFFECT_CLEAR_KEYS reading the te ledger
// (MA-1489/MA-1547 convention).
// fixpass#500 (no-fallback): the stamped snapshot is the SOLE source — the
// producer (buildAbilitySaveRollContext → saveRiderAttackDamageSnapshot)
// stamps a NUMBER on every row that reaches this seam (honest 0 on a miss;
// keyless/non-composite rows are refused at grantFailedSaveHpMaxReduce's
// rider + autoDamageFormula gates before reaching here), and by grant time
// lastAttack is the save descriptor (no finalDamage), so the former
// `?? lastAttack.finalDamage` dual-read was dead leniency. Number(...) || 0
// normalizes to hpMaxReduceService's honest zero-log ("No change"), never a
// fabricated reduction.
function resolveFailedSaveRiderDamage({ context }) {
    return Number(context.saveRiderAttackDamage) || 0;
}

async function grantFailedSaveHpMaxReduce({ context, campaignName, attackerName, applyTarget }) {
    const rider = context && context.saveHpMaxReduce;
    if (!rider || rider.equalTo !== 'damage') return;
    if (context.autoDamageFormula != null) return;
    const combatSummary = await loadCombatSummary(campaignName);
    const csCreature = ((combatSummary && combatSummary.creatures) || []).find(c => c.name === applyTarget);
    const drainTarget = context._target || { name: applyTarget, type: (csCreature && csCreature.type) || 'npc' };
    const logEntry = (entry) => { addEntry(campaignName, entry).catch((e) => { console.error('[saveProcessing:save-hp-max-reduce-rider]', e); }); };
    await applyHpMaxReduce({ attackName: context.actionName || 'the action', target: drainTarget, damage: resolveFailedSaveRiderDamage({ context }), combatSummary, characters: context._characters || [], campaignName, attackerName, logEntry, saveOutcome: 'failure' });
}

// MA-1847: failed-save target-effect grant — registers the te sourced from
// the attacker (MA-0016 byte-shape: duration until_start_of_next_turn) and
// arms ONE anchored clock (rounds:undefined → expiryRounds:null; the
// expireOnCreatureName leg fires at the ATTACKER's next turn-start,
// §38/currentRound>appliedRound — RAW exact "until the start of Apep's
// next turn"), then logs the `condition applied` grant naming the te key.
// Consumers: applyHealingToTarget/healingRoll via healingBlock.js. Zero
// grant on the success face (fail-only dispatcher); rows without the
// structured key never reach this helper (dispatcher gate byte-inert).
async function grantSaveTargetEffectClause({ context, campaignName, attackerName, applyTarget }) {
    const clause = context?.saveTargetEffect;
    if (!clause) return;
    const effectKey = clause.effect;
    const def = getEffectDefinition(effectKey);
    const actionName = context?.actionName || context?.name || 'the action';
    registerTargetEffect(campaignName, applyTarget, effectKey, attackerName, {
        duration: 'until_start_of_next_turn',
    });
    addExpiration({
        attackerName,
        targetName: applyTarget,
        effects: [{ type: 'remove_target_effect', effectKey, source: attackerName, target: applyTarget }],
        campaignName,
        rounds: undefined,
        expireOnCreatureName: attackerName,
    });
    const granted = getActiveTargetEffect(campaignName, applyTarget, effectKey);
    await addEntry(campaignName, {
        type: 'condition',
        action: 'applied',
        characterName: applyTarget,
        sourceName: attackerName,
        condition: `${def?.label || effectKey}`,
        reason: `${actionName} — until the start of ${attackerName}'s next turn`,
        note: `${effectKey} applied to ${applyTarget} — healing blocked (healingBlock choke points applyHealingToTarget/healingRoll refuse with healing_blocked; anchored clock expires it at ${attackerName}'s next turn start).${granted ? '' : ' (te write unconfirmed)'}`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[saveProcessing:save-target-effect-granted]', e); });
}

// MA-1878: GM-chosen save-variant grant on the INLINE save lane (Demogorgon
// Gaze — variants[] chooser, MA-1436 template). Fail-only: this runs solely
// from applyFailedSaveClauseGrants (saveSuccess===false), so a successful
// save grants nothing (§511). Registers the variant's declared registered te
// on the campaign ROOT targetEffects (MA-1847/MA-0595 byte-shape, source =
// attacker) and arms ONE merged §80 clock (MA-1436 applySaveVariantClockGrant
// picker twin folded with the MA-1872 te-removal twin) covering BOTH the
// declared conditions (type:'condition' — clearExpirationEffects strips them
// via removeConditionEverywhere) AND the te removal
// (type:'remove_target_effect') — never two racing clocks (§5/§38). rounds
// come from the variant payload ("until start of the demogorgon's next
// turn" → rounds:2, §80 fork) — see the lane-1 guard below. The
// Confusion 1d10 behavior-roll leg is §410 dead for EB-NPC victims
// (TURN_START_HANDLERS sit behind the !playerStats guard) — logged
// GM-enforced residual, not silently claimed. Byte-inert: rows without the
// chooser-stamped context.saveVariant return untouched (§384 pin — every
// other inline save row never allocates this key).
async function grantSaveVariantClause({ context, campaignName, attackerName, applyTarget }) {
    const variant = context?.saveVariant;
    if (!variant) return;
    // Lane-1 (2026-11-29, no-fallbacks law): the `?? 10` lenient default is
    // DELETED — it was unreachable (every disk save-variant row stamps
    // rounds: Demogorgon Gaze variants 2, Satyr Fey Melody variants 10,
    // monsters.json), so it only ever masked a producer that lost its
    // authored clock (fix#23 SaveAttackAoeModal.applySaveVariantClockGrant
    // idiom twin). A genuinely-finite sub-minute clock is policy-legal
    // (AGENTS duration policy: <1 minute converts to rounds) and passes
    // through UNCHANGED — Demogorgon's rounds:2 stays a finite countdown.
    // An absent/non-finite rounds byte on an armed variant is a producer
    // bug: throw LOUD, validated BEFORE the te registration so a refused
    // variant leaves zero partial state (no registerTargetEffect, no grant
    // log, no clock).
    if (!Number.isFinite(variant.rounds)) {
        console.error('[saveProcessing] armed save variant without a finite authored rounds clock — refusing to fabricate one; got', variant);
        throw new Error('saveVariant requires a finite rounds clock byte');
    }
    const teKey = typeof variant.te === 'string' && variant.te.length > 0 ? variant.te : null;
    if (teKey) await registerSaveVariantTeGrant({ context, variant, teKey, campaignName, attackerName, applyTarget });
    const clockEffects = (variant.conditions || []).map(condition => ({ type: 'condition', condition }));
    if (teKey) clockEffects.push({ type: 'remove_target_effect', effectKey: teKey, source: attackerName, target: applyTarget });
    if (clockEffects.length === 0) return;
    // Q3 LADDER (2026-11-29, owner ruling — AGENTS.md 'Duration policy': the
    // UNIVERSAL ELAPSED-TIME LADDER covers save-variant clocks): the sweep
    // marker is derived via the canonical sweepClassForRounds (never
    // re-implemented here) — Demogorgon Gaze rows author rounds:2 (sub-minute,
    // class 1 ⇒ NO marker, byte-identical emission: the until key is never
    // written) and Satyr Fey Melody rows author rounds:10 (1 minute ⇒
    // until:'combat' — maturity OR new initiative roll / short rest / long
    // rest, whichever seam hits first).
    const until = sweepClassForRounds(variant.rounds);
    addExpiration({
        attackerName,
        targetName: applyTarget,
        effects: clockEffects,
        campaignName,
        rounds: variant.rounds,
        ...(until ? { until } : {}),
    });
}

// MA-1878 te-registration sibling (§45 ceiling split of the dispatcher leg
// above) — MA-1847 byte-shape: registered te on campaign ROOT targetEffects
// (source = attacker, duration until_start_of_next_turn) + `condition
// applied` grant log naming the te label and the §410 residual. Sole caller
// is grantSaveVariantClause BEHIND its lane-1 finite-rounds guard, so the
// note names the AUTHORED rounds byte directly (the retired `?? 10` is gone
// with it).
async function registerSaveVariantTeGrant({ context, variant, teKey, campaignName, attackerName, applyTarget }) {
    const def = getEffectDefinition(teKey);
    registerTargetEffect(campaignName, applyTarget, teKey, attackerName, { duration: 'until_start_of_next_turn' });
    const granted = getActiveTargetEffect(campaignName, applyTarget, teKey);
    const actionName = context?.actionName || context?.name || 'the action';
    await addEntry(campaignName, {
        type: 'condition',
        action: 'applied',
        characterName: applyTarget,
        sourceName: attackerName,
        condition: `${def?.label || teKey}`,
        reason: `${actionName} — ${variant.label} variant failed save, until the start of ${attackerName}'s next turn`,
        note: `${teKey} applied to ${applyTarget} — ONE rounds:${variant.rounds} clock expires te + declared conditions at expiry; the Confusion 1d10 behavior roll and end-of-turn repeat save are GM-enforced on EB victims.${granted ? '' : ' (te write unconfirmed)'}`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[saveProcessing:save-variant-te-granted]', e); });
}

// MA-0875: failed-save temporary-hit-point grant (Gnoll Demoniac Hunger of
// Yeenoghu — "Failure: ... and the gnoll or a creature of its choice it can
// see gains 10 Temporary Hit Points"). Armed ONLY by context.tempHpGrant
// (parseTempHpGrantClause, MonsterCardHelpers — MA-0275 Fortify monster THP
// producer twin): tempHpService replace-if-larger on the ATTACKER (self-
// grant default; the "creature of its choice" chooser is GM-enforced per
// MA-0875 adjudication). No addExpiration clock — THP is consumed by damage
// (tempHpService semantics), mirroring the Fortify channel which carries no
// clock either. Byte-inert for every clauseless row.
async function grantFailedSaveTempHp({ context, campaignName, attackerName }) {
    const clause = context?.tempHpGrant;
    if (!clause) return;
    const amount = Number(clause.tempHp) || 0;
    if (!amount) return;
    const granted = setTempHp(attackerName, amount, campaignName);
    const actionName = context?.actionName || context?.name || 'the action';
    // Dedicated temp-HP row class (owner ruling 2026-12-20 W-LOGFAMILY, digest
    // #7): temp HP is neither the heal hp_change family nor a bare ability_use —
    // the failed-save THP grant rides temp_hp with the family's canonical
    // stamps (targetName/amount/sourceName/description).
    await addEntry(campaignName, {
        type: 'temp_hp',
        targetName: attackerName,
        amount,
        sourceName: actionName,
        description: `${attackerName} gains ${amount} temporary hit points (now ${granted} THP, replace-if-larger) — ${actionName} failed-save clause; "creature of its choice" chooser GM-enforced, self-grant default.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[saveProcessing:temp-hp-granted]', e); });
}

// MA-0501: Cockatrice Petrifying Bite staged ladder — first failed CON
// save Restrains + arms the petrifying_bite_staged te (turn-END repeat
// save consumer in navigationHandlers); a second failure — repeat save or
// a fresh bite while Restrained — Petrifies until cured (class 5,
// GM-enforced; lane B ruling 2026-11-29 — cockatricePetrifyService,
// MA-0248/MA-0374 ladder shapes). Split to a
// sibling helper to keep applyFailedSaveClauseGrants under the ceiling (§5).
async function applyStagedPetrifyClauseGrant({ context, campaignName, attackerName, applyTarget }) {
    if (!context || !context.stagedPetrify) return;
    await stagePetrifyingBiteTargets({
        campaignName,
        casterName: attackerName,
        targetNames: [applyTarget],
        saveDc: context.saveDc,
        options: { ...context.stagedPetrify, label: context.actionName || context.name || 'Petrifying Bite' },
    });
}

// Banishment-family + movement-penalty te grants (MA-0104/0107/0115/0146),
// split out of applyFailedSaveClauseGrants (complexity ceiling §5).
async function applyTransportAndMovementClauseGrants({ context, campaignName, attackerName, applyTarget }) {
    // MA-0104: Adult Gold Dragon Banish — "transported to a harmless demiplane
    // until the start of the dragon's next turn". Distinct te from the PC spell
    // banishment (concentration/permanent semantics); badge + honest advisory
    // display, reappearance placement GM-enforced (§7).
    if (context?.demiplaneTransport) {
        await grantDemiplaneTransport({ context, campaignName, attackerName, applyTarget });
    }
    // MA-0107: Adult Gold Dragon lair action Dream Plane Banishment —
    // "banished to a dream plane ... the effect ends on initiative count 20 on
    // the next round". Distinct te from banished_demiplane (MA-0104 — the
    // Banish wording never matches, and vice versa); rounds:2 clock mirrors the
    // verified MA-0104 shape (initiative-20 cadence stays GM-enforced §7).
    if (context?.dreamPlaneBanishment) {
        await grantDreamPlaneBanishment({ context, campaignName, attackerName, applyTarget });
    }
    // MA-0115: Adult Green Dragon Noxious Miasma — "the target takes a −2
    // penalty to AC until the end of its next turn". te producer mirror of the
    // MA-0073 shape; the parsed value rides the te to the live consumer
    // (conditionEffects acPenalty → CharSummary AC fold + penalty line).
    if (context?.acPenaltyClause) {
        await grantAcPenaltyClause({ context, campaignName, attackerName, applyTarget });
    }
    // MA-0146: Adult White Dragon Freezing Burst — "the target's Speed is 0
    // until the end of the target's next turn". te + activeCondition producer
    // mirror of the MA-0073 shape (the sphere row normally routes through the
    // radius picker seam; this leg covers any single-target save resolution).
    if (context?.speedZeroClause) {
        await grantSpeedZeroClause({ context, campaignName, attackerName, applyTarget });
    }
    // MA-0711: Faerie Dragon Euphoria Breath — inline failed-save slowed-rider
    // grant (shapeless row, picker never opens, MA-0087 picker-only gap;
    // MA-0146 both-seams twin shape). Grants each registered te named by
    // parseSlowedClauses (no_reactions here) + ONE merged clock; the d6
    // behavior table / repeat-save ender legs are §70 advisory, logged.
    if (context?.slowedClauses) {
        await grantSlowedClausesInline({ context, campaignName, attackerName, applyTarget });
    }
    // MA-0751: Fomorian Warping Hex — failed WIS save "and the target gains
    // 1 Exhaustion level". Level-based grant onto the canonical per-victim
    // runtime exhaustionLevel storage (exhaustionRules/CharConditions/rest
    // rules channel — NOT the boolean condition list, NOT a te; no expiry
    // clock: RAW persistence ends only at a rest, whose consumers already
    // read exhaustionLevel). `condition applied` log names level + source.
    if (context.exhaustionLevel) {
        await grantExhaustionClause({ context, campaignName, attackerName, applyTarget });
    }
}

// MA-0711: inline failed-save slowed-clause grant (Faerie Dragon Euphoria
// Breath — "The target can't take reactions and must roll a d6 at the start
// of each of its turns to determine its behavior ... make a DC 11 Wisdom
// saving throw, ending the effect on itself on a success"). The MA-0087
// picker grant (SaveAttackAoeModal.grantSlowedClauses) never reached this
// shapeless inline row; this is its both-seams twin (MA-0146 speed_zero).
// Grants EACH te named by parseSlowedClauses through the registry
// (no_reactions consumer: CharReactions), duration honest per row — an
// "until … next turn" clause row maps to the MA-0073 rounds:2 clock, else
// 1 minute → rounds:10 (§37 minutes×10) — drained by ONE merged
// addExpiration write (§38 never two racing clocks). Logs the grant in the
// MA-0087 'condition applied' copy and names the unmodelable d6
// start-of-turn behavior table + repeat-save ender as §70 GM-enforced
// advisory (MA-0706 durationNote advisory precedent).
// MA-0711 (complexity hoist, playbook §5): duration honesty per clause row —
// an "until … next turn" clause (Spectator Confusion Ray) maps to the MA-0073
// rounds:2 clock; else the row's RAW 1 minute → rounds:10 (§37 minutes×10).
// OWNER DURATION LAW (AGENTS.md, restated 2026-11-29 — 1 round = 6 seconds)
// splits the sweep marker by the clause's authored magnitude, mirroring the
// save-margin-rider fork in this file (:874-886, clauseDurationRounds /
// clauseDurationClock canonical split, zoneDurationClock.js:44-80):
// the SUB-MINUTE next-turn fork (rounds:2) stays a plain finite L1–4 clock
// (until:null); the authored-1-minute ≥1-minute fork (rounds:10) carries the
// until:'combat' sweep marker (expirationQueue.js:7-22) so a new initiative
// roll / short rest / long rest drains it even before the count matures —
// maturity OR sweep, whichever seam hits first.
function resolveInlineSlowedDuration({ context, applyTarget }) {
    const untilNextTurn = /next turn/i.test(context?.conditionDurationNote || '');
    return untilNextTurn
        ? { rounds: 2, until: null, durationKey: 'until_end_of_next_turn', durationText: `until the end of ${applyTarget}'s next turn` }
        : { rounds: 10, until: 'combat', durationKey: '1_minute', durationText: 'for 1 minute' };
}

async function grantSlowedClausesInline({ context, campaignName, attackerName, applyTarget }) {
    const effects = context.slowedClauses.effects || [];
    if (effects.length === 0) return;
    const actionName = context?.actionName || context?.name || 'the action';
    const { rounds, until, durationKey, durationText } = resolveInlineSlowedDuration({ context, applyTarget });
    const labels = [];
    for (const effectKey of effects) {
        registerTargetEffect(campaignName, applyTarget, effectKey, attackerName, {
            duration: durationKey,
            actionName,
        });
        const def = getEffectDefinition(effectKey);
        labels.push(def?.label || effectKey);
    }
    addExpiration({
        attackerName,
        targetName: applyTarget,
        campaignName,
        rounds,
        until,
        effects: effects.map(effectKey => ({ type: 'remove_target_effect', effectKey, source: attackerName, target: applyTarget })),
    });
    const granted = getActiveTargetEffect(campaignName, applyTarget, effects[0]);
    // Owner-law prose (marker rows only): the finite count states its rate
    // and the sweep seams, the family '(lasts N rounds at 1 round = 6
    // seconds; a new combat or a rest ends it earlier)' idiom. The
    // sub-minute next-turn fork keeps its turn-anchored byte-identical copy.
    const lawNote = until ? ` (lasts ${rounds} rounds at 1 round = 6 seconds; a new combat or a rest ends it earlier)` : '';
    await addEntry(campaignName, {
        type: 'condition',
        action: 'applied',
        characterName: applyTarget,
        condition: labels.join(', '),
        sourceName: attackerName,
        sourceAbility: actionName,
        description: `${applyTarget} failed ${attackerName}'s ${actionName} save — ${labels.join(', ')} ${durationText}${lawNote}.${granted ? '' : ' (te write unconfirmed)'}`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[saveProcessing:slowed-clause-granted]', e); });
    await addEntry(campaignName, {
        type: 'automation',
        automationType: 'condition_clauses_advisory',
        characterName: applyTarget,
        sourceName: attackerName,
        abilityName: actionName,
        description: `${applyTarget}'s ${actionName} d6 start-of-turn behavior table (1-4 random movement; 5-6 no movement + repeat save ending on self) is GM-enforced — no behavior-table subsystem; te clock rounds:${rounds} (${durationText}).`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[saveProcessing:slowed-clause-advisory]', e); });
}

// MA-0751: failed-save exhaustion-level grant (Fomorian Warping Hex — "the
// target gains 1 Exhaustion level"). exhaustionRules.js consumes a NUMERIC
// per-victim level (stackable to 6, rest-removable), and the live storage is
// the per-character runtime key exhaustionLevel (producers:
// useTravelManagement forced march; consumers: CharConditions sheet,
// restRules short/long rest, sleepService immunity) — so this rides THAT
// canonical channel instead of a te or the boolean condition list (neither
// is expressive for levels). Stamps source+level into activeConditionMeta
// (§191 per-victim provenance surface) and logs `condition applied` with
// level + source. NO addExpiration clock — RAW exhaustion persists until a
// rest, whose consumers already read exhaustionLevel (monster rest-rearm
// stays §70 advisory). Exhaustion-immune targets (cs.immunities, §43 partial
// join caveat) get a zero-grant advisory; the level-6 death cap is capped +
// advisory (§7 no 0-HP instakill consumer).
function csIsExhaustionImmune(csCreature) {
    const immunities = Array.isArray(csCreature && csCreature.immunities) ? csCreature.immunities : [];
    return immunities.some(i => String(i).toLowerCase() === 'exhaustion');
}

function stampExhaustionMeta({ campaignName, applyTarget, attackerName, newLevel }) {
    const meta = getRuntimeValue(applyTarget, 'activeConditionMeta', campaignName) || {};
    setRuntimeValue(applyTarget, 'activeConditionMeta', { ...meta, exhaustion: { ...(meta.exhaustion || {}), source: attackerName, level: newLevel } }, campaignName);
}

async function logExhaustionGrant({ campaignName, applyTarget, attackerName, actionName, levels, newLevel }) {
    const stored = getRuntimeValue(applyTarget, 'exhaustionLevel', campaignName);
    await addEntry(campaignName, {
        type: 'condition',
        action: 'applied',
        characterName: applyTarget,
        condition: `Exhaustion ${newLevel}`,
        sourceName: attackerName,
        sourceAbility: actionName,
        description: `${applyTarget} failed ${attackerName}'s ${actionName} save — gains ${levels} Exhaustion level${levels > 1 ? 's' : ''}, now ${newLevel}/${EXHAUSTION_LEVELS} (stacks until a Long Rest; level 6 = death, GM-enforced).${Number(stored) === newLevel ? '' : ' (exhaustionLevel write unconfirmed)'}`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[saveProcessing:exhaustion-granted]', e); });
}

async function grantExhaustionClause({ context, campaignName, attackerName, applyTarget }) {
    const actionName = context.actionName || context.name || 'the action';
    const levels = Number(context.exhaustionLevel.level) || 1;
    const combatSummary = await loadCombatSummary(campaignName) || {};
    const csCreature = (combatSummary.creatures || []).find(c => c.name === applyTarget);
    if (csIsExhaustionImmune(csCreature)) {
        await addEntry(campaignName, {
            type: 'automation',
            automationType: 'exhaustion_immune_advisory',
            characterName: applyTarget,
            sourceName: attackerName,
            abilityName: actionName,
            description: `${applyTarget} is immune to Exhaustion — ${attackerName}'s ${actionName} grants no exhaustion level.`,
            timestamp: Date.now(),
        }).catch((e) => { console.error('[saveProcessing:exhaustion-immune]', e); });
        return;
    }
    // NaN-GATE W2(c) SPLIT ruling (2026-12-18, .opencode/plans/test-maintain-gated.md
    // Wave 2): the old `Number(...) || 0` read was a WRONG-VALUE self-heal — a
    // corrupt stored exhaustionLevel coerced to 0 and silently re-based the
    // grant (the true level is unknowable from a corrupt bucket, so 0
    // fabricates a lower state AND quietly repairs the corrupt face — the
    // class the no-fallback doctrine bars). RULED LOUD REFUSAL: unset (null —
    // useRuntimeState returns null for unset keys) stays the rules-defined
    // baseline (no exhaustion levels yet); stored-but-non-finite = corrupt
    // face → refuse with this lane's own advisory idiom (the immunity advisory
    // above + the MA-1639 unresolvable-HP twin): loud console.error naming the
    // defect + refusal advisory row + ZERO writes — the corrupt bucket is left
    // untouched for GM repair, never silently rewritten. Finiteness, not
    // typeof — a finite numeric-string face still stacks (no over-refusal).
    const storedExhaustion = getRuntimeValue(applyTarget, 'exhaustionLevel', campaignName);
    let current = 0;
    if (storedExhaustion != null) {
        const numeric = Number(storedExhaustion);
        if (!Number.isFinite(numeric)) {
            console.error('[saveProcessing:exhaustion-corrupt-stored] Refusing exhaustion grant — stored exhaustionLevel is not a finite number:', applyTarget, storedExhaustion);
            await addEntry(campaignName, {
                type: 'automation',
                automationType: 'exhaustion_grant_refused',
                characterName: applyTarget,
                sourceName: attackerName,
                abilityName: actionName,
                description: `${applyTarget}'s stored exhaustionLevel is not a finite number (${JSON.stringify(storedExhaustion)}) — ${attackerName}'s ${actionName} exhaustion grant refused: no level written, corrupt value left untouched for GM repair.`,
                timestamp: Date.now(),
            }).catch((e) => { console.error('[saveProcessing:exhaustion-refused-log]', e); });
            return;
        }
        current = numeric;
    }
    const newLevel = Math.min(EXHAUSTION_LEVELS, current + levels);
    await setRuntimeValue(applyTarget, 'exhaustionLevel', newLevel, campaignName);
    stampExhaustionMeta({ campaignName, applyTarget, attackerName, newLevel });
    await logExhaustionGrant({ campaignName, applyTarget, attackerName, actionName, levels, newLevel });
}

// MA-0048/MA-0610: failed-save repeat-save arm (complexity hoist out of
// applySaveOutcome). GENERIC fork — W1(a) ROUTING RULING (2026-12-18,
// .opencode/plans/test-maintain-gated.md SESSION 25 Wave 1): an authored
// repeat_save object that names its te via `effect` routes to the generic
// turn-END repeat-save roller (repeatSaveService); the FP-specific
// trackFrightfulPresence leg fires ONLY for rows keyed
// condition:'frightened' (all seven FP disk rows + both roarService stamps
// author exactly that shape). The fork keys on the CONDITION KEY — never on
// the ABSENCE of `effect` — so a non-FP legacy-shape row can no longer
// misroute into the FP leg (the arcanaloth Banishing Claw's
// repeat_save={save_type:'Charisma'} used to arm a frightful_presence te +
// strip a Frightened condition never held + grant immunity + log a false
// "Frightful Presence" row). Such rows arm NOTHING here: the live instance's
// turn-END repeat is owned by soulTomeTrapService (the soulTomeTrap clause
// arms the banished_demiplane te and applySoulTomeTrapTurnEnd drives the
// escape repeats). Lane 6 (2026-11-29): the authored duration_minutes byte
// rides the FP call as autoSuccessMinutes — all seven FP disk rows author
// duration_minutes:1, so behavior is value-identical to the service's
// FP_FRIGHTENED_MINUTES parameter default (the service guard owns any
// sub-1-minute refusal, this seam fabricates nothing).
async function armRepeatSaveClause({ saveSuccess, context, campaignName, attackerName, applyTarget, saveDc, saveType }) {
    if (saveSuccess !== false || !context?.repeatSave) return;
    if (context.repeatSave.effect) {
        await grantRepeatSaveEffect({ campaignName, attackerName, targetName: applyTarget, repeatSave: context.repeatSave, saveDc, saveType });
        return;
    }
    // W1(a): no `effect` te key + no frightened condition key → this seam
    // arms nothing (never the FP leg — see the block comment).
    if (String(context.repeatSave.condition || '').toLowerCase() !== 'frightened') return;
    await trackFrightfulPresence({ campaignName, attackerName, targetName: applyTarget, saveType: context.repeatSave.save_type || saveType, saveDc, autoSuccessMinutes: context.repeatSave.duration_minutes });
}

async function applySaveOutcome({ context, characterName, campaignName, attackerName, targetName, saveType, saveDc, saveSuccess, effectiveD20ForSave, saveTotal, logEntry, setPopupHtml, promptId = null, evasionActive }) {
    // MA-0020: ability N/Day spend lands here — prompt-confirm seam (reaches
    // this point only once the save has resolved), regardless of the outcome.
    if (context?.monsterAbilityUse) {
        await spendMonsterAbilityUse({ monsterName: attackerName, use: context.monsterAbilityUse, targetName: targetName || characterName, campaignName });
    }
    await applyAuthoredClauseGrants({ context, saveSuccess, campaignName, attackerName, applyTarget: targetName || characterName });
    if (context?.autoDamageFormula && saveDc != null) {
        // No-fallback law (charter Class A — the save-damage twin of the retired
        // `|| 'Radiant'` tails, searingVengeanceHandler/guardianOfFaithHandler
        // precedent): a damage-bearing save context WITHOUT an authored type is
        // corrupt — the retired `|| 'Slashing'` (applySaveDamage) and
        // `|| 'Psychic'` (maybeApplyThresholdKillLeg) tails laundered a
        // fabricated type into resistance resolution, the save-damage
        // log/popup and the threshold-kill popup. Census (2026-12-22): every
        // disk row that authors save damage authors its type (ability rows,
        // Eye Rays, save_damage_dice, damage_dice_secondary — zero typeless);
        // the spell DB's lone typeless formula — Prismatic Spray (seven rays,
        // seven types — no single type exists, cast by no monster Spellcasting
        // row) — was RETIRED by fixpass #1145's B4 sub-option-damage schema
        // (the 5e row joined the 2024 twin's prismatic_spray automation lane,
        // per-ray types resolved in prismaticSprayHandler; its typeless damage
        // face retired to null). ZERO typeless formula rows remain, so this
        // face is corrupt-only: refuse loudly BEFORE both legs, zero
        // fabricated writes (no roll, no damage, no log/popup rows)
        // — console-only per refusalLog.js:7-8 (a data-hole guard is never a
        // campaign-log row; the MA-0427 secondary-leg twin below). The N/Day
        // spend + authored clause grants above are real outcomes of the
        // resolved save, not fabrications — they stay.
        if (!context.autoDamageDamageType) {
            console.error('[saveProcessing] Refusing save damage legs — context carries autoDamageFormula with no autoDamageDamageType (never fabricate):', context?.actionName || context.name);
        } else if (!await maybeApplyThresholdKillLeg({ context, characterName, campaignName, attackerName, targetName, saveSuccess, effectiveD20ForSave, saveTotal, saveType, saveDc, setPopupHtml, characters: context._characters })) {
            await applySaveDamage({ context, characterName, campaignName, attackerName, targetName, saveType, saveDc, saveSuccess, effectiveD20ForSave, saveTotal, logEntry, setPopupHtml, characters: context._characters, promptId, evasionActive });
        }
    } else {
        await applyDamagelessSaveConditions({ context, saveDc, saveSuccess, saveTotal, applyTarget: targetName || characterName, attackerName, campaignName });
    }
    await armRepeatSaveClause({ saveSuccess, context, campaignName, attackerName, applyTarget: targetName || characterName, saveDc, saveType });
}

// MA-0639: failed-save fail-margin rider (Drow Hand Crossbow — "If the
// saving throw fails by 5 or more, the target is also unconscious while
// poisoned in this way"). Armed ONLY by the structured context.saveMargin
// forwarded from the row's save_margin key (parser: parseSaveMarginClause,
// playbook §5 trio) — byte-inert for every clauseless row. The margin rides
// saveTotal (all bane/bless/cosmic-omen adjustments already folded), so
// margin = saveDc − saveTotal. Grants the canonical condition (no new te
// key — unconscious is a canonical activeConditions entry, same machinery as
// the poisoned grant above) with source meta + its own `condition applied`
// log. ONE addExpiration clock carrying BOTH condition legs in a single
// merged write (§5 — never two racing clocks;
// the clock is armed only on save_margin rows, so every legacy condition
// grant stays byte-identical). The clock's expiry shape derives from the
// base clause's AUTHORED duration via the canonical zoneDurationClock.js
// parsers (OWNER DURATION LAW, AGENTS.md restated 2026-11-29 — 1 round = 6
// seconds): sub-minute "N rounds" rows stay plain finite rounds:N clocks;
// ≥1-minute rows ("1 minute" Thri-Kreen, "1 hour" drow/Pseudodragon shapes)
// arm the FINITE count at that rate (minutes×10 / hours×600 — 10 / 600
// rounds) carrying the until:'combat' sweep marker (expirationQueue.js:7-22;
// clauseDurationClock canonical; maturity OR sweep, whichever seam
// hits first). `rounds: Infinity` is RETIRED — never emitted here. A row
// that authors NO numeric duration (the duration-less fallback — note the
// Homunculus bite is NOT one: its duration-less save_effect prose is
// superseded by the description's "for 1 minute", which parseSaveMarginClause
// harvests via the fallback into a FINITE clock) has no count to convert —
// never fabricate one (MA-1215): the until:'combat' sweeper owns its
// boundary, so it rides a marker-bearing clock with NO finite count.
// The former owner-ruling-2026-11-10 minutes×10/hours×600-CEILING and the
// 2026-10 Infinity sentinel are both superseded: the count is the authored
// duration converted at the law rate, not a ceiling or a sentinel. The grant
// log's prose is DATA-DERIVED (bug save-margin-rider-hardcoded-log-prose):
// it names the structured margin.also condition and the base clause's
// authored duration (margin.duration from parseSaveMarginClause; ≥1-minute
// rows state their finite round math; duration-less rows read the
// sweep-owned verdict), with the release advisory forked on the row's
// structured repeat_save key (Thri-Kreen repeats the save at turn end)
// vs the drow-shape wake-on-damage/shake clause. For the sleep_staged SPELL
// lane both early-enders are now consumers: wakeSleepOnDamage (applyDamage) and
// the Q5-C shake door (CharActions 'Shake Awake' row → sleep_shake handler →
// SleepShakeModal, wired 2026-11-29 — supersedes the old §70 "shake awake"
// advisory residual). Rider-granted sleep conditions OUTSIDE the sleep_staged
// ladder still have no te to strip and stay GM-enforced advisory copy.

// Sweep-class early-end copy: SHARED single source
// expirationQueue.js sweepClassEarlyEndCopy (lane C dedupe 2026-11-29);
// Q9 display law wording mirrors SWEEP_CLASS_SEAMS exactly — 'combat'
// drains at a new initiative roll OR any rest; 'rest' at a short OR long
// rest ONLY; 'longRest' at a long rest only; unmarked/indeterminate entries
// drain at NO sweep seam → null.

// Rider grant-clause copy builder (complexity-cap hoist out of
// applySaveMarginRider, §45): names the base clause's authored duration
// (margin.duration), stating the merged clock's finite owner-law round math
// for ≥1-minute conversions and the sweep-owned verdict for duration-less
// rows, and forks the release advisory on the row's structured repeat_save
// key — turn-END repeat-save rows (Thri-Kreen) vs the drow
// wake-on-damage/shake shape. No hardcoded rider condition: margin.also
// is named by the caller. The early-end clause is CLASS-AWARE
// (sweepClassEarlyEndCopy) so 'rest'/'longRest' clocks never borrow the
// 'combat' wording.
function saveMarginRiderClauseText({ margin, context, expiry }) {
    const earlyEnd = sweepClassEarlyEndCopy(expiry.until);
    const durationText = margin.duration
        ? earlyEnd && Number.isFinite(expiry.rounds)
            ? `${margin.duration} — lasts ${expiry.rounds} rounds at 1 round = 6 seconds; ${earlyEnd}`
            : margin.duration
        : 'no authored duration — swept at the next initiative roll or a rest';
    const releaseText = context?.repeatSave
        ? 'the poisoned target can repeat the saving throw at the end of each of its turns, ending the effect on itself on a success'
        : 'waking on damage/shake is GM-enforced';
    return `${durationText}; ${releaseText}`;
}

// Authored rider duration → merged-clock expiry verdict, reusing the
// canonical zoneDurationClock.js parsers (owner duration law, AGENTS.md
// restated 2026-11-29: 1 round = 6 seconds). margin.duration is
// parseSaveMarginClause's captured "N rounds/minutes/hours" text: sub-minute
// "N rounds" stays a plain finite rounds:N clock (no sweep marker — it
// matures inside the round cadence); ≥1-minute durations arm the canonical
// FINITE count via clauseDurationClock (minutes×10 / hours×600 —
// Thri-Kreen "1 minute" ⇒ 10, drow/Pseudodragon "1 hour" ⇒ 600) carrying the
// until:'combat' sweep marker (expirationQueue.js:7-22; maturity OR sweep,
// whichever hits first). A row that authors NO numeric duration has no count
// to convert — MA-1215 never fabricates one: rounds stays null (the
// addExpiration design-hold: no authored duration) and the until:'combat'
// sweeper owns the boundary. `rounds: Infinity` is RETIRED — never emitted.
function saveMarginRiderExpiry(duration) {
    const rounds = clauseDurationRounds(duration);
    if (rounds != null) return { rounds, until: null };
    const combatScoped = clauseDurationClock(duration);
    if (combatScoped) return combatScoped;
    return { rounds: null, until: 'combat' };
}

function applySaveMarginRider({ context, saveDc, saveTotal, applyTarget, attackerName, campaignName }) {
    const margin = context?.saveMargin;
    if (!margin || saveDc == null || !Number.isFinite(Number(saveTotal))) return;
    if ((saveDc - saveTotal) < margin.failsBy) return;
    const condition = margin.also;
    const current = getRuntimeValue(applyTarget, 'activeConditions') || [];
    if (!current.some(c => String(c).toLowerCase() === condition)) {
        setRuntimeValue(applyTarget, 'activeConditions', [...current, condition], campaignName);
    }
    const meta = getRuntimeValue(applyTarget, 'activeConditionMeta') || {};
    setRuntimeValue(applyTarget, 'activeConditionMeta', { ...meta, [condition]: { ...(meta[condition] || {}), source: attackerName } }, campaignName);
    const expiry = saveMarginRiderExpiry(margin.duration);
    addExpiration({
        attackerName,
        targetName: applyTarget,
        campaignName,
        rounds: expiry.rounds,
        until: expiry.until,
        effects: [
            { type: 'condition', condition: 'poisoned' },
            { type: 'condition', condition },
        ],
    });
    const clauseText = saveMarginRiderClauseText({ margin, context, expiry });
    addEntry(campaignName, {
        type: 'condition',
        action: 'applied',
        characterName: applyTarget,
        condition: condition.charAt(0).toUpperCase() + condition.slice(1),
        sourceName: attackerName,
        sourceAbility: context?.actionName || context?.name,
        description: `${applyTarget} failed the save by ${saveDc - saveTotal} (DC ${saveDc}, total ${saveTotal}) — also ${condition} while poisoned (${clauseText}).`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[saveProcessing:save-margin-rider]', e); });
}

// MA-0030: successful-save immunity grant. Writes a registry te (e.g.
// gaze_immunity) on the target sourced from the attacker, with a FINITE
// minutes×10 rounds clock (1 round = 6 seconds, CLA-334) removing the te via
// remove_target_effect, PLUS the save-granted-immunity sweep class from the
// owner duration-law ladder (AGENTS.md restated 2026-11-29; expirationQueue
// .js:207-234 SWEEP_CLASS_SEAMS/entryDrainsAtSweepSeam): marker = the first
// seam whose elapsed time provably exceeds the authored duration —
// <1 hour ⇒ 'combat'; ≥1 hour and <24 hours ⇒ 'rest' (short OR long rest
// only — an initiative roll must NEVER drain a 1-hour immunity); ≥24 hours ⇒
// 'longRest' (long rest only). Disk BY-name truth (public/data/monsters.json):
// the two Chilling Gaze rows (Abominable Yeti :942, Yeti :72292) author
// duration_minutes 60 ⇒ 600 rounds + 'rest'; the seven Frightful Presence
// rows author duration_minutes 1440 ⇒ 14400 rounds + 'longRest'.
function successImmunitySweepClass(durationMinutes) {
    // Lane C dedupe (2026-11-29): body is the shared ladder —
    // sweepClassForRounds(durationMinutes × 10). EQUIVALENCE PROOF for every
    // value this lane can see: disk minutes 60 ⇒ 600 ⇒ 'rest' and 1440 ⇒
    // 14400 ⇒ 'longRest' (the ONLY success_immunity rows on monsters.json,
    // disk-verified 2026-11-29); 1–59 minutes ⇒ 10–590 ⇒ 'combat' (both
    // old and new). A sub-minute row (<10 rounds) now rides NO marker per
    // the class-1 law (old blanket 'combat' was law-false there) — no such
    // disk row exists.
    return sweepClassForRounds(durationMinutes * 10);
}

async function grantSuccessImmunity({ context, campaignName, attackerName, applyTarget }) {
    const immunity = parseSuccessImmunity({ success_immunity: context.successImmunity });
    if (!immunity) return;
    const rounds = immunity.durationMinutes * 10;
    const until = successImmunitySweepClass(immunity.durationMinutes);
    registerTargetEffect(campaignName, applyTarget, immunity.effect, attackerName, { duration: immunity.duration, rounds, until });
    addExpiration({ attackerName, targetName: applyTarget, campaignName, rounds, until, effects: [{ type: 'remove_target_effect', effectKey: immunity.effect, source: attackerName, target: applyTarget }] });
    const actionName = context?.actionName || context?.name || 'the gaze';
    const earlyEndCopy = sweepClassEarlyEndCopy(until);
    await addEntry(campaignName, {
        type: 'automation',
        automationType: `${immunity.effect}_granted`,
        characterName: applyTarget,
        sourceName: attackerName,
        abilityName: actionName,
        description: `${applyTarget} succeeded its save against ${attackerName}'s ${actionName} — immune to it for ${immunity.durationMinutes / 60 >= 1 ? `${immunity.durationMinutes / 60} hour(s)` : `${immunity.durationMinutes} minute(s)`} (${rounds} rounds${earlyEndCopy ? `; ${earlyEndCopy}` : ''}).`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[saveProcessing:gaze-immunity-granted]', e); });
}

// MA-0038: failed-save concentration-disadvantage grant. Writes the
// registry te (concentration_disadvantage) on the target sourced from the
// attacker, duration until_end_of_next_turn (rounds:2 clock), and logs the
// named clause. Consumers: concentrationPromptRoll, applyDamage NPC
// concentration leg, createConcentrationHandlers GM roll.
async function grantConcentrationDisadvantage({ context, campaignName, attackerName, applyTarget }) {
    const actionName = context?.actionName || context?.name || 'the action';
    registerTargetEffect(campaignName, applyTarget, 'concentration_disadvantage', attackerName, {
        duration: 'until_end_of_next_turn',
        actionName,
    });
    addExpiration({
        attackerName,
        targetName: applyTarget,
        campaignName,
        rounds: 2,
        effects: [{ type: 'remove_target_effect', effectKey: 'concentration_disadvantage', source: attackerName, target: applyTarget }],
    });
    const granted = getActiveTargetEffect(campaignName, applyTarget, 'concentration_disadvantage');
    await addEntry(campaignName, {
        type: 'automation',
        automationType: 'concentration_disadvantage_granted',
        characterName: applyTarget,
        sourceName: attackerName,
        abilityName: actionName,
        description: `${applyTarget} failed ${attackerName}'s ${actionName} save — Disadvantage on saving throws to maintain Concentration until the end of ${attackerName}'s next turn.${granted ? '' : ' (te write unconfirmed)'}`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[saveProcessing:concentration-disadvantage-granted]', e); });
}

// MA-0073: failed-save speed-halved grant. Writes the registry te
// (speed_half) on the target sourced from the attacker, duration
// until_end_of_next_turn (rounds:2 clock, MA-0038 shape), and logs the
// named clause. Consumers: ConditionEffectBadges 'Speed Halved' badge,
// computeConditionEffects → CharSummary halved Speed line (PC sheet).
async function grantSpeedHalf({ context, campaignName, attackerName, applyTarget }) {
    const actionName = context?.actionName || context?.name || 'the action';
    registerTargetEffect(campaignName, applyTarget, 'speed_half', attackerName, {
        duration: 'until_end_of_next_turn',
        actionName,
    });
    addExpiration({
        attackerName,
        targetName: applyTarget,
        campaignName,
        rounds: 2,
        effects: [{ type: 'remove_target_effect', effectKey: 'speed_half', source: attackerName, target: applyTarget }],
    });
    const granted = getActiveTargetEffect(campaignName, applyTarget, 'speed_half');
    await addEntry(campaignName, {
        type: 'automation',
        automationType: 'speed_half_granted',
        characterName: applyTarget,
        sourceName: attackerName,
        abilityName: actionName,
        description: `${applyTarget} failed ${attackerName}'s ${actionName} save — Speed halved until the end of ${applyTarget}'s next turn.${granted ? '' : ' (te write unconfirmed)'}`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[saveProcessing:speed-half-granted]', e); });
}

// MA-0093: failed-save subtract-die debuff grant (Giggling Magic). Writes
// the registry te (giggling_magic_debuff) on the target sourced from the
// attacker with subtractDie: '1d6', duration until_end_of_next_turn
// (rounds:2 clock, MA-0073 shape), and logs the named clause. Consumers:
// computeSubtractDiePenalty (attack/check rolls), ConditionEffectBadges.
async function grantSubtractDieDebuff({ context, campaignName, attackerName, applyTarget }) {
    const debuff = context.subtractDebuff;
    const actionName = context?.actionName || context?.name || 'the action';
    registerTargetEffect(campaignName, applyTarget, debuff.effect, attackerName, {
        duration: 'until_end_of_next_turn',
        subtractDie: debuff.die,
        displayLabel: debuff.displayLabel || 'Giggling Magic',
        actionName,
    });
    addExpiration({
        attackerName,
        targetName: applyTarget,
        campaignName,
        rounds: 2,
        effects: [{ type: 'remove_target_effect', effectKey: debuff.effect, source: attackerName, target: applyTarget }],
    });
    const granted = getActiveTargetEffect(campaignName, applyTarget, debuff.effect);
    await addEntry(campaignName, {
        type: 'automation',
        automationType: `${debuff.effect}_granted`,
        characterName: applyTarget,
        sourceName: attackerName,
        abilityName: actionName,
        description: `${applyTarget} failed ${attackerName}'s ${actionName} save — rolls ${debuff.die} and subtracts it from ability checks and attack rolls until the end of ${applyTarget}'s next turn.${granted ? '' : ' (te write unconfirmed)'}`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[saveProcessing:subtract-die-debuff-granted]', e); });
}

// MA-0115: failed-save AC-penalty grant (Adult Green Dragon Noxious
// Miasma). Writes the registry te (ac_penalty) on the target sourced from
// the attacker with the parsed value (−2), duration until_end_of_next_turn
// (rounds:2 clock, MA-0073 shape), and logs the named clause. Consumers:
// conditionEffects acPenalty accumulation → CharSummary AC fold (live).
async function grantAcPenaltyClause({ context, campaignName, attackerName, applyTarget }) {
    const clause = context.acPenaltyClause;
    // No-fallback law (B5-13 / charter Class A — fixpass#1247 S207 batch 1, the
    // write-side sibling of the #1241 fold guard + #1245 badge guard): the
    // retired `|| 2` tail FABRICATED a −2 AC penalty at the WRITE side for a
    // corrupt/absent clause — laundering it into a VALID-looking te value the
    // bucket's guards could never catch (G1: "the bucket never sees a valueless
    // row from these producers"). Producer census: parseAcPenaltyClause always
    // authors the parsed −N (MonsterCardHelpers.js:239 — a positive finite
    // number or null) and both call sites gate on the clause's truthiness, so a
    // valueless clause value is corrupt-only → validate-first with the landed
    // family predicate, refuse LOUDLY, zero writes (no te, no clock, no log).
    const value = Number(clause?.value);
    if (!Number.isFinite(value) || value <= 0) {
        console.error('[saveProcessing] ac_penalty clause authors no valid AC-penalty value — refusing to fabricate one (B5-13):', clause?.value);
        return;
    }
    const actionName = context?.actionName || context?.name || 'the action';
    registerTargetEffect(campaignName, applyTarget, 'ac_penalty', attackerName, {
        duration: 'until_end_of_next_turn',
        value,
        actionName,
    });
    addExpiration({
        attackerName,
        targetName: applyTarget,
        campaignName,
        rounds: 2,
        effects: [{ type: 'remove_target_effect', effectKey: 'ac_penalty', source: attackerName, target: applyTarget }],
    });
    const granted = getActiveTargetEffect(campaignName, applyTarget, 'ac_penalty');
    await addEntry(campaignName, {
        type: 'automation',
        automationType: 'ac_penalty_granted',
        characterName: applyTarget,
        sourceName: attackerName,
        abilityName: actionName,
        description: `${applyTarget} failed ${attackerName}'s ${actionName} save — takes a \u2212${value} penalty to AC until the end of ${applyTarget}'s next turn.${granted ? '' : ' (te write unconfirmed)'}`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[saveProcessing:ac-penalty-granted]', e); });
}

// MA-0275: Animal Spirit variant grant. The GM picked a form variant at the
// chip-click chooser; the clause lands on EITHER save outcome (the save
// gates only the 4d10+6 Radiant damage). Fortify (Forager): the lord gains
// temp HP (replace-if-larger, tempHpService semantics; MonsterCardModal
// reads tempHp for display; the amount rides the context as
// animalSpiritFortifyHp — a non-finite/zero face refuses the grant loudly,
// zero writes, #1197). Marked as Prey (Hunter): registry te
// (marked_as_prey) on the LORD with vexTarget = the save target —
// computeConditionEffects folds Advantage via the verified vexTarget channel
// (CLA-341), rounds:2 clock anchored to the lord (MA-0104 shape,
// until_start_of_attacker_next_turn). Pesky Swarm (Sage): registry te
// (pesky_swarm) on the target — Disadvantage on attack rolls AND ability
// checks until the end of its next turn (rounds:2 clock, MA-0073 shape).
async function applyAnimalSpiritVariantGrant({ context, saveSuccess, campaignName, attackerName, applyTarget }) {
    const variant = context.animalSpiritVariant;
    const actionName = context?.actionName || context?.name || 'Animal Spirit';
    const outcomeNote = saveSuccess ? 'succeeded' : 'failed';
    if (variant === 'fortify') {
        // #1197 (S179 — Class C family-extension of #1195's parser-leg guard):
        // the consumer's OWN `Number(...) || 20` tail is DELETED — post-#1195
        // the chooser ALWAYS threads a validated finite non-zero variant.tempHp
        // (MonsterCardModal.jsx:647), so the tail fired only on corrupt/missing
        // context faces (the test fixture's undefined → 20 laundering was the
        // live instance), laundering them into setTempHp game state + the
        // temp_hp row. Validate-first per B5-13: the guard set is EXACTLY the
        // tail's laundering set (the parser leg's set — missing/non-numeric →
        // NaN, zero/null → 0; the !isFinite leg also refuses Infinity, the
        // recorded #1195 superset). Refusal = loud console.error + ZERO writes
        // (no setTempHp, no temp_hp row) — console-only per refusalLog.js:7-8
        // (a developer-only data-hole guard is never a campaign-log row; this
        // file's autoDamageDamageType refusal gate + the trio's own
        // unknown-variant face are the console-only twins). Healthy faces pass
        // through byte-identical — the disk row's authored 20 rides the parser
        // capture.
        const amount = Number(context.animalSpiritFortifyHp);
        if (!Number.isFinite(amount) || amount === 0) {
            console.error('[saveProcessing:animal-spirit-fortify-corrupt] Refusing MA-0275 Fortify THP grant — animalSpiritFortifyHp is not a finite non-zero number (never fabricate): zero writes (no setTempHp, no temp_hp row; console-only per refusalLog.js:7-8). Got:', context.animalSpiritFortifyHp);
            return;
        }
        setTempHp(attackerName, amount, campaignName);
        const granted = Number(getRuntimeValue(attackerName, 'tempHp', campaignName)) || 0;
        // Dedicated temp-HP row class (owner ruling 2026-12-20 W-LOGFAMILY,
        // digest #7): temp HP is neither the heal hp_change family nor a bare
        // ability_use — the Fortify THP grant rides temp_hp with the family's
        // canonical stamps (targetName/amount/sourceName/description).
        await addEntry(campaignName, {
            type: 'temp_hp',
            targetName: attackerName,
            amount,
            sourceName: actionName,
            description: `Animal Spirit (Fortify, Forager form) — ${applyTarget} ${outcomeNote} the save; ${attackerName} gains ${amount} Temporary Hit Points.${granted >= amount ? '' : ` (tempHp write unconfirmed, now ${granted})`}`,
            timestamp: Date.now(),
        }).catch((e) => { console.error('[saveProcessing:animal-spirit-fortify-granted]', e); });
        return;
    }
    if (variant === 'marked_as_prey') {
        registerTargetEffect(campaignName, attackerName, 'marked_as_prey', attackerName, {
            duration: 'until_start_of_attacker_next_turn',
            vexTarget: applyTarget,
            actionName,
        });
        addExpiration({
            attackerName,
            targetName: attackerName,
            campaignName,
            rounds: 2,
            effects: [{ type: 'remove_target_effect', effectKey: 'marked_as_prey', source: attackerName, target: attackerName }],
        });
        const granted = getActiveTargetEffect(campaignName, attackerName, 'marked_as_prey');
        await addEntry(campaignName, {
            type: 'automation',
            automationType: 'marked_as_prey_granted',
            characterName: attackerName,
            sourceName: attackerName,
            abilityName: actionName,
            description: `Animal Spirit (Marked as Prey, Hunter form) — ${applyTarget} ${outcomeNote} the save; ${attackerName} has Advantage on attack rolls against ${applyTarget} until the start of ${attackerName}'s next turn.${granted ? '' : ' (te write unconfirmed)'}`,
            timestamp: Date.now(),
        }).catch((e) => { console.error('[saveProcessing:marked-as-prey-granted]', e); });
        return;
    }
    if (variant === 'pesky_swarm') {
        registerTargetEffect(campaignName, applyTarget, 'pesky_swarm', attackerName, {
            duration: 'until_end_of_next_turn',
            actionName,
        });
        addExpiration({
            attackerName,
            targetName: applyTarget,
            campaignName,
            rounds: 2,
            effects: [{ type: 'remove_target_effect', effectKey: 'pesky_swarm', source: attackerName, target: applyTarget }],
        });
        const granted = getActiveTargetEffect(campaignName, applyTarget, 'pesky_swarm');
        await addEntry(campaignName, {
            type: 'automation',
            automationType: 'pesky_swarm_granted',
            characterName: applyTarget,
            sourceName: attackerName,
            abilityName: actionName,
            description: `${applyTarget} ${outcomeNote} ${attackerName}'s Animal Spirit save (Pesky Swarm, Sage form) — Disadvantage on attack rolls and ability checks until the end of ${applyTarget}'s next turn.${granted ? '' : ' (te write unconfirmed)'}`,
            timestamp: Date.now(),
        }).catch((e) => { console.error('[saveProcessing:pesky-swarm-granted]', e); });
        return;
    }
    console.error(`[saveProcessing] unknown animalSpiritVariant: ${variant}`);
}

// MA-0146: failed-save speed-zero grant (Adult White Dragon Freezing Burst).
// Writes the registry te (speed_zero) on the target sourced from the attacker
// AND the activeCondition speed_zero (live consumers: conditionEffects
// speedZero → CharSummary/MonsterCardBody Speed 0), duration
// until_end_of_next_turn (rounds:2 clock, MA-0073 shape — the clock removes
// both via remove_target_effect + the registered 'speed_zero' condition-clear
// expiry), and logs the named clause.
async function grantSpeedZeroClause({ context, campaignName, attackerName, applyTarget }) {
    const actionName = context?.actionName || context?.name || 'the action';
    registerTargetEffect(campaignName, applyTarget, 'speed_zero', attackerName, {
        duration: 'until_end_of_next_turn',
        actionName,
    });
    const stored = getRuntimeValue(applyTarget, 'activeConditions');
    const conditions = Array.isArray(stored) ? stored : [];
    if (!conditions.some(c => String(c).toLowerCase() === 'speed_zero')) {
        await setRuntimeValue(applyTarget, 'activeConditions', [...conditions, 'speed_zero'], campaignName);
    }
    addExpiration({
        attackerName,
        targetName: applyTarget,
        campaignName,
        rounds: 2,
        effects: [
            { type: 'remove_target_effect', effectKey: 'speed_zero', source: attackerName, target: applyTarget },
            { type: 'speed_zero' },
        ],
    });
    const granted = getActiveTargetEffect(campaignName, applyTarget, 'speed_zero');
    await addEntry(campaignName, {
        type: 'automation',
        automationType: 'speed_zero_granted',
        characterName: applyTarget,
        sourceName: attackerName,
        abilityName: actionName,
        description: `${applyTarget} failed ${attackerName}'s ${actionName} save — Speed is 0 until the end of ${applyTarget}'s next turn.${granted ? '' : ' (te write unconfirmed)'}`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[saveProcessing:speed-zero-granted]', e); });
}

// MA-0104: failed-save demiplane-transport grant (Adult Gold Dragon Banish).
// Writes the registry te (banished_demiplane) on the target sourced from the
// dragon, duration until_start_of_attacker_next_turn with the MA-0073 rounds:2
// clock, and logs the named clause. Consumers: ConditionEffectBadges 'Banished'
// badge. Incapacitation lands via saveConditions — not duplicated here.
// Reappearing in an unoccupied space of the dragon's choice within 120 feet
// stays GM-enforced advisory (§7 — no grid transport consumer).
async function grantDemiplaneTransport({ context, campaignName, attackerName, applyTarget }) {
    const actionName = context?.actionName || context?.name || 'Banish';
    registerTargetEffect(campaignName, applyTarget, 'banished_demiplane', attackerName, {
        duration: 'until_start_of_attacker_next_turn',
        actionName,
    });
    addExpiration({
        attackerName,
        targetName: applyTarget,
        campaignName,
        rounds: 2,
        effects: [{ type: 'remove_target_effect', effectKey: 'banished_demiplane', source: attackerName, target: applyTarget }],
    });
    const granted = getActiveTargetEffect(campaignName, applyTarget, 'banished_demiplane');
    await addEntry(campaignName, {
        type: 'automation',
        automationType: 'banished_demiplane_granted',
        characterName: applyTarget,
        sourceName: attackerName,
        abilityName: actionName,
        description: `${applyTarget} failed ${attackerName}'s ${actionName} save — transported to a harmless demiplane (Incapacitated) until the start of ${attackerName}'s next turn, then reappears in an unoccupied space of ${attackerName}'s choice within 120 feet (reappearance placement GM-enforced).${granted ? '' : ' (te write unconfirmed)'}`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[saveProcessing:demiplane-transport-granted]', e); });
}

// MA-0107: failed-save dream-plane banishment grant (Adult Gold Dragon lair
// action). Writes the registry te (lair_dream_plane) on the target sourced
// from the dragon with the MA-0104 rounds:2 clock — the RAW "ends on
// initiative count 20 on the next round" cadence maps to the nearest expiry
// seam (initiative-20 lair seam absent §7), so expiry/reappearance stays
// GM-enforced advisory. Consumers: ConditionEffectBadges 'Dream Plane' badge.
async function grantDreamPlaneBanishment({ context, campaignName, attackerName, applyTarget }) {
    const actionName = context?.actionName || context?.name || 'Dream Plane Banishment';
    registerTargetEffect(campaignName, applyTarget, 'lair_dream_plane', attackerName, {
        duration: 'until_initiative_count_20_next_round',
        actionName,
    });
    // L5-003 §8.3 rank 3: zones enforcement live ⇒ rounds:1 matures at the
    // NEXT round wrap (the initiative-20 cadence seam — drainRoundWrapClocks
    // clears it at the top of initiative, RAW-exact). Off ⇒ legacy rounds:2
    // nearest-seam approximation verbatim (byte-identical L1–4).
    const cadenceLive = zonesClockEnforcementLive(campaignName);
    addExpiration({
        attackerName,
        targetName: applyTarget,
        campaignName,
        rounds: cadenceLive ? 1 : 2,
        effects: [{ type: 'remove_target_effect', effectKey: 'lair_dream_plane', source: attackerName, target: applyTarget }],
    });
    const granted = getActiveTargetEffect(campaignName, applyTarget, 'lair_dream_plane');
    await addEntry(campaignName, {
        type: 'automation',
        automationType: 'lair_dream_plane_granted',
        characterName: applyTarget,
        sourceName: attackerName,
        abilityName: actionName,
        description: `${applyTarget} failed ${attackerName}'s ${actionName} save — banished to a dream plane until the effect ends on initiative count 20 on the next round${cadenceLive ? ' (expiry clock armed — enforcement: zones)' : '; escaping early requires a contested Charisma check and reappearance placement is GM-enforced (no initiative lair seam)'}.${granted ? '' : ' (te write unconfirmed)'}`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[saveProcessing:dream-plane-banishment-granted]', e); });
}

// MA-0017: damageless save effects (e.g. Dominate Mind) must still apply conditions on a failed save.
async function applyDamagelessSaveConditions({ context, saveDc, saveSuccess, saveTotal, applyTarget, attackerName, campaignName }) {
    if (saveDc == null || saveSuccess !== false) return;
    const saveConditions = context?.saveConditions || [];
    if (saveConditions.length <= 0) return;
    const targetChar = (context._characters || []).find(c => c.name === applyTarget);
    const applied = await applyFailedSaveConditions({ saveConditions, saveSuccess, targetChar, applyTarget, attackerName, context, campaignName });
    // MA-0639: fail-by-N margin rider lands ONLY when the base condition
    // actually landed (RAW: "unconscious WHILE poisoned" — immunity to the
    // base save_effect blocks the rider too).
    if (applied) applySaveMarginRider({ context, saveDc, saveTotal, applyTarget, attackerName, campaignName });
}

// CLA-019: aura-granted condition immunities (Aura of Courage Frightened, Aura of
// Devotion Charmed) consult computeAuraComboEffects — the same verified membership +
// range model applyDamage consumes for aura-granted resistances. Covered conditions
// are suppressed with an automation log; remaining conditions ride the existing path.
async function resolveAuraConditionSplit({ saveConditions, applyTarget, context, campaignName }) {
    const auraImmunities = await getAuraConditionImmunities({ targetName: applyTarget, characters: context?._characters });
    const { covered, applicable } = splitAuraCoveredConditions(saveConditions, auraImmunities);
    for (const cond of covered) {
        logAuraConditionImmunity({ campaignName, targetName: applyTarget, conditionKey: cond, auraImmunities, sourceAbility: context?.actionName || context.name });
    }
    return applicable;
}

// SP-094: playerIsImmuneToCondition keys its Protection-from-Evil-and-Good
// lookups off playerStats.name. computedStats does not reliably carry a name,
// so guarantee the canonical identity from applyTarget while preserving the
// computedStats → targetChar precedence for static/feature immunities.
function buildWardPlayerStats(targetChar, applyTarget) {
    return { ...(targetChar?.computedStats || targetChar || {}), name: targetChar?.name || applyTarget };
}

// SP-094: attacker creature-type lookup for PFEG ward immunity. Loads the combat
// summary only when the caller did not already carry one (damage lane threads it).
async function resolveAttackerCreatureType(attackerName, combatSummary, campaignName) {
    if (!attackerName) return undefined;
    const cs = combatSummary || await loadCombatSummary(campaignName);
    return resolveCreatureType((cs?.creatures || []).find(c => c.name === attackerName));
}

async function applyFailedSaveConditions({ saveConditions, saveSuccess, targetChar, applyTarget, attackerName, context, campaignName, combatSummary }) {
    if (saveConditions.length <= 0 || saveSuccess) return false;
    const targetStats = buildWardPlayerStats(targetChar, applyTarget);
    const applicable = await resolveAuraConditionSplit({ saveConditions, applyTarget, context, campaignName });
    if (applicable.length <= 0) return false;
    // SP-094: resolve the attacking creature's real type so Protection from Evil
    // and Good ward immunity (Charmed/Frightened from Aberration/Celestial/
    // Elemental/Fey/Fiend/Undead) is enforced on the monster save-chip lane too.
    // EB-joined monsters carry type:'npc' with the true type in monsterType; PCs
    // fall through unchanged → byte-inert null for every non-warded attacker.
    const sourceCreatureType = await resolveAttackerCreatureType(attackerName, combatSummary, campaignName);
    // SP-094 + multi-condition fix: immunity/ward is a PER-CONDITION property (mirroring
    // the aura split above), never a whole-row veto — checking only applicable[0] let a
    // warded first condition (e.g. a hag's Curse "Charmed and Poisoned" under a PFEG
    // ward) suppress its siblings. F-5.7-C (Class D log honesty): every suppression
    // leaves an honest trace — ward-blocked conditions keep the logWardedConditionImmunity
    // `automation blocked` line (one per warded condition), and every OTHER immunity
    // basis (static race / feature automation / active buff) gets the
    // logConditionImmunitySuppression fleet suppression row instead of a silent skip.
    const granted = [];
    for (const conditionKey of applicable) {
        const isImmune = targetStats && playerIsImmuneToCondition({
            conditionKey,
            playerStats: targetStats,
            getRuntimeValue,
            campaignName,
            sourceCreatureType,
        });
        if (isImmune) {
            const wardedLogged = logWardedConditionImmunity({ applyTarget, attackerName, sourceCreatureType, conditionKey, context, campaignName });
            if (!wardedLogged) {
                logConditionImmunitySuppression({ applyTarget, attackerName, conditionKey, context, campaignName });
            }
            continue;
        }
        granted.push(conditionKey);
    }
    if (granted.length <= 0) return false;
    const currentConditions = getRuntimeValue(applyTarget, 'activeConditions') || [];
    const newConditions = [...currentConditions];
    for (const cond of granted) {
        if (!newConditions.some(c => String(c).toLowerCase() === cond)) {
            newConditions.push(cond);
        }
    }
    setRuntimeValue(applyTarget, 'activeConditions', newConditions, campaignName);
    stampConditionMetaAndLogClauses({ applyTarget, saveConditions: granted, attackerName, context, campaignName });
    const conditionNames = granted.map(c => c.charAt(0).toUpperCase() + c.slice(1));
    addEntry(campaignName, {
        type: 'condition',
        action: 'applied',
        characterName: applyTarget,
        condition: conditionNames.join(', '),
        sourceName: attackerName,
        sourceAbility: context?.actionName || context.name,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[saveProcessing:log-error]", e); });
    return true;
}

// SP-094: PFEG suppresses Charmed/Frightened from warded creature types. Reads the
// target's persisted warded-types + active-buff runtime keys (string keys — no PFEG
// handler import, so existing saveProcessing mocks stay byte-inert) and logs the
// refusal only when the ward is genuinely what blocked the condition. Returns whether
// the refusal was logged, so applyFailedSaveConditions can give every NON-ward
// immunity basis its honest suppression row instead of a silent skip (F-5.7-C) —
// the ward case keeps exactly ONE row (this refusal), never a double trace.
function logWardedConditionImmunity({ applyTarget, attackerName, sourceCreatureType, conditionKey, context, campaignName }) {
    if (!sourceCreatureType) return false;
    if (conditionKey !== 'charmed' && conditionKey !== 'frightened') return false;
    const pfegActive = (getRuntimeValue(applyTarget, 'activeBuffs', campaignName) || []).some(b => b.effect === 'protection_from_evil_and_good');
    if (!pfegActive) return false;
    const wardedTypes = getRuntimeValue(applyTarget, 'protectionFromEvilAndGoodWardedTypes', campaignName) || [];
    if (!wardedTypes.some(t => String(t).toLowerCase() === String(sourceCreatureType).toLowerCase())) return false;
    addEntry(campaignName, {
        type: 'automation blocked',
        characterName: applyTarget,
        sourceName: attackerName,
        abilityName: context?.actionName || context.name,
        description: `${applyTarget} can't be ${conditionKey.charAt(0).toUpperCase() + conditionKey.slice(1)} by ${attackerName} (${sourceCreatureType}) — Protection from Evil and Good.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[saveProcessing:pfeg-block]', e); });
    return true;
}

// F-5.7-C (Class D log honesty): the honest suppression trace for condition
// immunities that are NOT the PFEG ward — static race, feature automation, or
// active-buff immunity. Mirrors the lane's established suppression idiom, the
// aura row (auraConditionImmunity.js `condition_immunity_aura`: "X is immune to
// Y (…) — condition not applied"), with the GENERIC basis: playerIsImmuneToCondition
// returns a boolean verdict, so WHICH face granted the immunity is not knowable
// here without duplicating its formula — naming one specific source would
// fabricate the basis. Same attribution as the sibling blocked-action rows
// (sourceName = attacker, abilityName = the blocked action).
function logConditionImmunitySuppression({ applyTarget, attackerName, conditionKey, context, campaignName }) {
    const label = conditionKey.charAt(0).toUpperCase() + conditionKey.slice(1);
    addEntry(campaignName, {
        type: 'automation',
        automationType: 'condition_immunity',
        characterName: applyTarget,
        sourceName: attackerName,
        abilityName: context?.actionName || context.name,
        description: `${applyTarget} is immune to ${label} — condition not applied.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[saveProcessing:condition-immunity-suppression]', e); });
}

// "by <source>" prerequisites (target_prerequisite.by_attacker) can be
// enforced. MA-0020: an authored "until …" clause (Dominate Mind) rides the
// same stamp as a durationNote — advisory only, no auto-expiry subsystem
// (CLA-325). Existing meta consumers read dc/ability only — additive.
function stampConditionMetaAndLogClauses({ applyTarget, saveConditions, attackerName, context, campaignName }) {
    const existingMeta = getRuntimeValue(applyTarget, 'activeConditionMeta', campaignName) || {};
    const newMeta = { ...existingMeta };
    for (const cond of saveConditions) {
        newMeta[cond] = { ...(existingMeta[cond] || {}), source: attackerName };
        if (context?.conditionDurationNote && !newMeta[cond].durationNote) {
            newMeta[cond].durationNote = context.conditionDurationNote;
        }
    }
    setRuntimeValue(applyTarget, 'activeConditionMeta', newMeta, campaignName);
    if (!context?.conditionDurationNote) return;
    const conditionNames = saveConditions.map(c => c.charAt(0).toUpperCase() + c.slice(1));
    addEntry(campaignName, {
        type: 'automation',
        automationType: 'condition_clauses_advisory',
        characterName: applyTarget,
        sourceName: attackerName,
        abilityName: context?.actionName || context.name,
        description: `${applyTarget} is ${conditionNames.join(', ')} ${context.conditionDurationNote} — control/telepathy/repeat-save clauses are GM-enforced (no control subsystem).`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[saveProcessing:clause-advisory-log]", e); });
}

function logSaveEvasionRoll({ applyTarget, hasOwnEvasion, saveType, saveDc, saveSuccess, context, logEntry }) {
    logEntry({
        type: 'roll',
        characterName: applyTarget,
        rollType: 'evasion',
        name: hasOwnEvasion ? 'Evasion' : 'Leading Evasion',
        targetName: applyTarget,
        saveType,
        saveDc,
        saveResult: saveSuccess ? 'success' : 'failure',
        dcSuccess: context?.dcSuccess,
        timestamp: Date.now(),
        id: utils.guid(),
    });
}

// Q10 save-badge parity (owner ruling 2026-12-19 — gated :201 leg-(3)
// optional add-on, fixpass#47 census origin): the monster save-damage row
// carries the SAME saveType/saveDc pass-through stamp as the sibling save rows
// (buildPlayerSaveLogData/buildNpcSaveLogData) so SaveInfoBadge renders on it
// like every other save row. ONE canonical stamp shape — no dual readers.
function buildSaveDamageLogData({ attackerName, context, damageFormula, damageResult, finalDamage, damageType, applyTarget, applyResult, saveSuccess, saveType, saveDc }) {
    return {
        type: 'roll',
        characterName: attackerName,
        rollType: 'save-damage',
        name: context?.actionName || context.name,
        formula: damageFormula,
        rolls: damageResult.rolls,
        total: finalDamage,
        modifier: damageResult.modifier,
        damageType: damageType,
        targetName: applyTarget,
        finalDamage: applyResult?.finalDamage,
        saveType: saveType,
        saveDc: saveDc,
        saveResult: saveSuccess ? 'success' : 'failure',
        timestamp: Date.now(),
        id: utils.guid(),
    };
}

// Split per the MA-0087 complexity-ceiling model: the popup builder reads the
// player/NPC HP mirror exactly once here (graze twin: attackPostProcessing's
// resolveGrazeTargetMaxHp).
function resolveSavePopupTargetMaxHp({ context, targetName }) {
    if (!targetName) return undefined;
    return context._target?.type === 'player'
        ? (getRuntimeValue(targetName, 'hitPoints') ?? 0)
        : context._target?.maxHp ?? 0;
}

function buildSaveDamagePopupData({ context, damageFormula, damageResult, finalDamage, damageType, applyTarget, applyResult, targetName, effectiveD20ForSave, saveTotal, saveSuccess, saveDc, saveType }) {
    return {
        type: 'save-damage',
        name: context?.actionName || context.name,
        formula: damageFormula,
        rolls: damageResult.rolls,
        total: finalDamage,
        bonus: 0,
        modifier: damageResult.modifier,
        damageType: damageType,
        targetName: applyTarget,
        targetCurrentHp: applyResult?.newHp,
        targetOldHp: applyResult?.oldHp,
        targetMaxHp: resolveSavePopupTargetMaxHp({ context, targetName }),
        saveDc,
        saveType,
        dcSuccess: context?.dcSuccess,
        saveResult: { roll: effectiveD20ForSave, total: saveTotal, bonus: context._saveResultData?.saveBonus ?? 0, success: saveSuccess },
        finalDamage: applyResult?.finalDamage,
        damageApplied: true,
        damageReduced: applyResult?.damageReduced,
    };
}

// MA-0427: authored secondary damage on a monster SAVE row (Brazen Gorgon
// Smelting Charge — "Failure: 13 (2d8 + 4) Piercing damage plus 13 (3d8) Fire
// damage"). Rolled SEPARATELY from the primary, each leg passes the SAME
// dc_success/evasion adjudication (computeDamageAfterEvasion — 'half' floors
// each leg independently, matching the MA-0426 attack-path secondary recipe),
// applied against its own damage type, and logged as its own save-damage
// entry. Byte-inert null return for every row without autoDamageSecondaryFormula.
async function applySecondarySaveDamageLeg({ context, combatSummary, attackerName, applyTarget, saveSuccess, saveType, saveDc, hasEvasion, characters, campaignName, logEntry }) {
    const secondaryFormula = context?.autoDamageSecondaryFormula;
    if (!secondaryFormula) return null;
    const secondaryDamageType = context?.autoDamageSecondaryDamageType || null;
    // fixpass#1152 (S83 face [c] — the CLAIM-THEN-CRASH twin): the old face
    // claimed "applying typeless" then passed `[null].filter(Boolean)` → []
    // into applyDamageToTarget — the engine THROWS on an empty damageTypes
    // (applyDamage.js:82 'damageTypes is required'), so the claim was followed
    // by an unhandled crash AFTER the primary leg had already applied (no
    // popup, no fail-conditions). Reachability at dispatch: DEAD/corrupt-only
    // — every producer emits the type beside the formula: MonsterCardModal
    // buildSecondaryDamageTransport reads damage_dice_secondary/
    // flat_damage_secondary + damage_type_secondary (census: zero disk rows
    // carry a secondary formula without its type — the four null-type rows
    // carry null dice too; the lone flat row Ritual Sickle authors Necrotic),
    // the hardcoded Poisoned-Weapons rider sets '2d8'+'Poison' together
    // (attackRollPostDamage.js:487-489), and the save handlers pass through.
    // Guarded per this file's own idiom (the applySaveOutcome primary type
    // gate — loud console.error + refuse + zero writes, console-only per
    // refusalLog.js:7-8 fabricate-bans): refuse BEFORE the roll — nothing
    // rolled, no damage, no log row. The primary leg is untouched.
    if (!secondaryDamageType) {
        console.error(`[saveProcessing] Refusing MA-0427 secondary save-damage leg — formula "${secondaryFormula}" has no authored damage_type_secondary (never fabricate): no roll, no damage, no log row.`);
        return null;
    }
    const secondaryRollResult = rollExpression(secondaryFormula);
    if (!secondaryRollResult) {
        console.error(`[saveProcessing] MA-0427 unparseable secondary formula "${secondaryFormula}" — GM adjudicate manually.`);
        return null;
    }
    const secondarySaveDamage = computeDamageAfterEvasion(secondaryRollResult.total, saveSuccess, context?.dcSuccess, hasEvasion);
    const attackerChar = (characters || []).find(c => c.name === attackerName);
    const secondaryIgnoreResistance = (attackerChar?.computedStats && hasIgnoreResistance(attackerChar.computedStats, secondaryDamageType)) || false;
    // fixpass#1152 (S83 face [c]): the guard above guarantees a typed leg —
    // the bare array matches the primary leg's apply shape (:2018); the old
    // `filter(Boolean)` existed only to launder the typeless crash face.
    const secondaryApplyResult = await applyDamageToTarget(combatSummary, applyTarget, secondarySaveDamage, [secondaryDamageType], { campaignName, characters, ignoreResistance: secondaryIgnoreResistance, attackerName, suppressHpLog: false, ...{ isSpellDamage: true } });
    logEntry(buildSaveDamageLogData({
        attackerName,
        context,
        damageFormula: secondaryFormula,
        damageResult: secondaryRollResult,
        finalDamage: secondarySaveDamage,
        damageType: secondaryDamageType,
        applyTarget,
        applyResult: secondaryApplyResult,
        saveSuccess,
        saveType,
        saveDc,
    }));
    return {
        formula: secondaryFormula,
        rolls: secondaryRollResult.rolls,
        modifier: secondaryRollResult.modifier,
        total: secondaryRollResult.total,
        finalDamage: secondaryApplyResult?.finalDamage ?? secondarySaveDamage,
        damageType: secondaryDamageType,
        applyResult: secondaryApplyResult,
    };
}

// MA-0427 popup fields for the secondary save-damage leg — merged over the
// primary save-damage popup so the DiceRollResult SecondaryDamageSection names
// both dice, both halves, and the after-both-legs HP. {} for single-damage
// rows (popup byte-identical).
function buildSecondarySaveDamagePopupFields({ secondaryOutcome, effectiveD20ForSave, saveTotal, saveSuccess }) {
    if (!secondaryOutcome) return {};
    return {
        targetCurrentHp: secondaryOutcome.applyResult?.newHp,
        secondaryFormula: secondaryOutcome.formula,
        secondaryRolls: secondaryOutcome.rolls,
        secondaryModifier: secondaryOutcome.modifier,
        secondaryTotal: secondaryOutcome.total,
        secondaryFinalDamage: secondaryOutcome.finalDamage,
        secondaryDamageType: secondaryOutcome.damageType,
        secondarySaveResult: { roll: effectiveD20ForSave, total: saveTotal, bonus: 0, success: saveSuccess },
    };
}

// MA-0352: authored HP-threshold kill clause (Banshee Deathly Wail — "If the
// target has 25 Hit Points or fewer, it drops to 0 Hit Points"). Failed-save
// seam ONLY (success takes ZERO — dc_success:"none"): victim currentHp ≤
// threshold → lethal clamp to 0 via the canonical applyDamageToTarget choke
// point (death-clamp family), clause logged, normal 3d6 damage skipped;
// above threshold the row falls through to its normal damage roll unchanged.
// Byte-inert for every row without the authored numeric key.
// HP truth (§2): PC = runtime currentHitPoints, monster = cs currentHp ONLY.
function resolveThresholdVictimHp(csCreature, applyTarget, campaignName) {
    if (csCreature.type === 'player') {
        return Number(getRuntimeValue(applyTarget, 'currentHitPoints', campaignName) ?? 0);
    }
    return Number(csCreature.currentHp ?? 0);
}

async function applyHpThresholdKill({ context, campaignName, attackerName, applyTarget, damageType, characters }) {
    const threshold = Number(context?.hpThresholdKill);
    if (!Number.isFinite(threshold) || threshold <= 0) return false;
    const combatSummary = await loadCombatSummary(campaignName);
    const csCreature = combatSummary?.creatures?.find(c => c.name === applyTarget);
    if (!csCreature) return false;
    const currentHp = resolveThresholdVictimHp(csCreature, applyTarget, campaignName);
    if (!(currentHp > 0) || currentHp > threshold) return false;
    const actionName = context?.actionName || context?.autoDamageName || context?.name || 'the action';
    await applyDamageToTarget(combatSummary, applyTarget, currentHp, [damageType], { campaignName, characters: characters, ignoreResistance: true, attackerName: attackerName, suppressHpLog: false, ...{ isSpellDamage: true } });
    await addEntry(campaignName, {
        type: 'automation',
        automationType: 'hp_threshold_kill',
        characterName: applyTarget,
        sourceName: attackerName,
        abilityName: actionName,
        description: `${applyTarget} failed ${attackerName}'s ${actionName} save at ${currentHp} Hit Points (${currentHp} ≤ ${threshold}) — ${applyTarget} drops to 0 Hit Points (HP threshold kill; no damage rolled).`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[saveProcessing:hp-threshold-kill]', e); });
    return true;
}

function buildThresholdKillPopupData({ context, damageType, applyTarget, effectiveD20ForSave, saveTotal, saveDc, saveType, newHp }) {
    return {
        type: 'save-damage',
        name: context?.actionName || context.name,
        formula: '',
        rolls: [],
        total: 0,
        bonus: 0,
        modifier: 0,
        damageType: damageType,
        targetName: applyTarget,
        targetCurrentHp: newHp,
        targetMaxHp: undefined,
        saveDc,
        saveType,
        dcSuccess: context?.dcSuccess,
        saveResult: { roll: effectiveD20ForSave, total: saveTotal, bonus: context?._saveResultData?.saveBonus ?? 0, success: false },
        finalDamage: 0,
        damageApplied: false,
        thresholdKill: true,
        thresholdNote: `Drops to 0 Hit Points — HP threshold kill (${context?.hpThresholdKill} HP or fewer).`,
    };
}

// MA-0352 damage-skip wrapper: the threshold leg is consulted BEFORE the
// normal damage roll; a completed kill short-circuits the leg and owns its
// own popup. All other rows fall through to applySaveDamage unchanged.
async function maybeApplyThresholdKillLeg({ context, characterName, campaignName, attackerName, targetName, saveSuccess, effectiveD20ForSave, saveTotal, saveType, saveDc, setPopupHtml, characters }) {
    if (saveSuccess !== false || context?.hpThresholdKill == null) return false;
    // Type gate-validated at applySaveOutcome's damage branch (Class A — the
    // retired `|| 'Psychic'` tail fabricated a type into the threshold-kill
    // popup for corrupt typeless contexts).
    const damageType = context.autoDamageDamageType;
    const applyTarget = targetName || characterName;
    const killed = await applyHpThresholdKill({ context, campaignName, attackerName, applyTarget, damageType, characters });
    if (!killed) return false;
    setPopupHtml(buildThresholdKillPopupData({ context, damageType, applyTarget, effectiveD20ForSave, saveTotal, saveDc, saveType, newHp: 0 }));
    return true;
}

// MA-1547: Succubus Draining Kiss save-path HP-max drain (§1096: the
// MA-1489 seam was attack-hit-path-only — this is its save-row twin).
// Armed ONLY by the structured save_hp_max_reduce key parsed onto the
// block-save context (byte-inert for every clauseless save row); pays
// BOTH RAW faces — failure reduces max by the FULL applied damage,
// success by the HALF-floored finalDamage ("equal to the damage taken").
// Reuses the MA-1489 core (npc cs maxHp drop + currentHp clamp, PC
// hpMaxReduction byte-symmetry, te ledger {baseMax,reduced,max}, zero/
// refusal/lethal logs) via hpMaxReduceService; saveOutcome names the
// face on the automation hp_max_reduce log. NO addExpiration clock —
// W22=A (owner ruling 2026-11-30): class 5, the drain ends ONLY by manual
// GM cure (the former LR-restore convention is superseded; no seam clears
// the ledger — see hpMaxReduceManualEnd.js manualEndHpMaxReduce).
// MA-1639: rider amount resolution. On the dual-damage Vampire Bite the RAW
// scopes BOTH riders ("decreases by an amount equal to the Necrotic damage
// taken, and the vampire regains Hit Points equal to that amount") to the
// NECROTIC pool — damage_dice_secondary on this row — so when a necrotic
// secondary leg rides the save transport the riders consume ITS applied
// finalDamage (half-floored success damage already folded upstream via
// dc_success). Single-damage rows (MA-1547 succubus twin, every legacy
// drain row) keep consuming applyResult.finalDamage byte-identically.
function resolveSaveRiderDamage({ applyResult, secondaryOutcome, context }) {
    const secondaryType = String(context?.autoDamageSecondaryDamageType || '').toLowerCase();
    if (secondaryOutcome && secondaryType.includes('necrotic')) return Number(secondaryOutcome.finalDamage) || 0;
    return Number(applyResult?.finalDamage) || 0;
}

async function applySaveHpMaxReduceLeg({ context, applyTarget, riderDamage, combatSummaryForSave, characters, campaignName, attackerName, saveSuccess, logEntry }) {
    if (!context?.saveHpMaxReduce) return null;
    const drainTarget = context?._target || { name: applyTarget, type: combatSummaryForSave?.creatures?.find(c => c.name === applyTarget)?.type || 'npc' };
    return await applyHpMaxReduce({ attackName: context?.actionName || context.name, target: drainTarget, damage: Number(riderDamage) || 0, combatSummary: combatSummaryForSave, characters, campaignName, attackerName, logEntry, saveOutcome: saveSuccess ? 'success' : 'failure' });
}

// MA-1639: Vampire Bite attacker-recover rider (MA-0651 applySummonSelfDamage
// mirrored for HEALING via the canonical applyHealingToTarget choke point —
// cs currentHp + clamp + storage.set + combat-summary-updated, no_healing /
// infernal-wound choke points honored, MA-0016/MA-0367). Armed ONLY by the
// structured save_attacker_recover:{equal_to:"damage"} key parsed onto the
// block-save context (byte-inert for every clauseless save row); heals the
// ATTACKER by the SAME riderDamage the drain rider consumed, on BOTH faces
// ("equal to that amount"), and logs roll face + save outcome + HP ledger.
// HP truth (§17): monster = cs currentHp — applyHealingToTarget owns the
// write. No clock: RAW permanent until restored (the drain ledger's rules,
// MA-1489/MA-1547 convention).
async function applySaveAttackerRecoverLeg({ context, applyTarget, riderDamage, combatSummaryForSave, campaignName, attackerName, saveSuccess, saveDc, logEntry }) {
    if (!context?.saveAttackerRecover) return null;
    const amount = Number(riderDamage) || 0;
    const actionName = context?.actionName || context.name;
    if (amount <= 0) {
        logEntry({
            type: 'automation',
            automationType: 'save_attacker_recover',
            characterName: attackerName,
            abilityName: actionName,
            targetName: applyTarget,
            description: `${attackerName}'s ${actionName} drained 0 Hit Points from ${applyTarget} — ${attackerName} regains 0 Hit Points (equal to the damage taken). No change.`,
            timestamp: Date.now(),
        });
        return 'zero';
    }
    const result = applyHealingToTarget(combatSummaryForSave, attackerName, amount, campaignName);
    if (!result) {
        console.error(`[saveProcessing] MA-1639 attacker HP unresolvable for ${attackerName} — regain not applied`);
        logEntry({
            type: 'automation',
            automationType: 'save_attacker_recover_refused',
            characterName: attackerName,
            abilityName: actionName,
            targetName: applyTarget,
            description: `${attackerName}'s ${actionName} drained ${amount} Hit Points from ${applyTarget}, but ${attackerName}'s Hit Points are not resolvable — regain recorded advisory only (GM-enforced).`,
            timestamp: Date.now(),
        });
        return null;
    }
    logEntry({
        type: 'automation',
        automationType: 'save_attacker_recover',
        characterName: attackerName,
        abilityName: actionName,
        targetName: applyTarget,
        description: `${attackerName} regains ${result.actualHeal} Hit Points equal to the damage drained from ${applyTarget} by ${actionName} (save ${saveSuccess ? 'succeeded' : 'failed'} vs DC ${saveDc}) — ${attackerName} ${result.oldHp} → ${result.newHp} Hit Points (max ${result.maxHp}).`,
        timestamp: Date.now(),
    });
    return result;
}

async function applySaveDamage({ context, characterName, campaignName, attackerName, targetName, saveType, saveDc, saveSuccess, effectiveD20ForSave, saveTotal, logEntry, setPopupHtml, characters, promptId, evasionActive }) {
    const damageFormula = context.autoDamageFormula;
    // Type gate-validated at applySaveOutcome's damage branch (Class A — the
    // retired `|| 'Slashing'` tail fabricated a type into resistance
    // resolution + the save-damage log/popup for corrupt typeless contexts).
    const damageType = context.autoDamageDamageType;
    const saveConditions = context?.saveConditions || [];
    const damageResult = rollExpression(damageFormula);
    if (!damageResult) return;

    const applyTarget = targetName || characterName;
    const normalizedSaveType = normalizeSaveType(saveType);
    const targetConditions = getRuntimeValue(applyTarget, 'activeConditions', campaignName) || [];
    const isIncapacitated = targetConditions.some(c => String(c).toLowerCase() === 'incapacitated');
    const { targetChar, hasOwnEvasion, hasEvasion } = resolveSaveEvasion({ context, characters, applyTarget, normalizedSaveType, isIncapacitated, campaignName, promptId, evasionActive });
    if (hasEvasion) {
        logSaveEvasionRoll({ applyTarget, hasOwnEvasion, saveType, saveDc, saveSuccess, context, logEntry });
    }
    const finalDamage = computeDamageAfterEvasion(damageResult.total, saveSuccess, context?.dcSuccess, hasEvasion);

    const attackerChar = (characters || []).find(c => c.name === attackerName);
    const ignoreResistance = (attackerChar?.computedStats && hasIgnoreResistance(attackerChar.computedStats, damageType)) || false;
    const combatSummaryForSave = await loadCombatSummary(campaignName);
    // CLA-324: save-based spell-like attack damage — flag spell-origin for categorical
    // 'Spell' resistance (Abjurer Spell Resistance).
    const applyResult = await applyDamageToTarget(combatSummaryForSave, applyTarget, finalDamage, [damageType], { campaignName, characters: characters, ignoreResistance: ignoreResistance, attackerName: attackerName, suppressHpLog: false, ...{ isSpellDamage: true } });

    logEntry(buildSaveDamageLogData({ attackerName, context, damageFormula, damageResult, finalDamage, damageType, applyTarget, applyResult, saveSuccess, saveType, saveDc }));

    // MA-0427: authored secondary damage on a SAVE row (Brazen Gorgon Smelting
    // Charge "Failure: 2d8 + 4 Piercing damage plus 3d8 Fire damage") rolls as a
    // SECOND save-damage leg with its own half-on-success pass — dc_success
    // semantics apply to both legs identically via computeDamageAfterEvasion,
    // each leg floor-halved independently. Byte-inert null for every row without
    // damage_dice_secondary (all existing single-damage suites byte-identical).
    const secondaryOutcome = await applySecondarySaveDamageLeg({ context, combatSummary: combatSummaryForSave, attackerName, applyTarget, saveSuccess, saveType, saveDc, hasEvasion, characters, campaignName, logEntry });

    // MA-1547 save-path HP-max drain rider + MA-1639 attacker-recover twin
    // (hoisted siblings, §45 cap) — both ride the damage TAKEN, resolved to the
    // necrotic secondary pool on dual-damage rows (Vampire Bite), PRIMARY
    // finalDamage unchanged on every legacy single-damage drain row.
    const riderDamage = resolveSaveRiderDamage({ applyResult, secondaryOutcome, context });
    await applySaveHpMaxReduceLeg({ context, applyTarget, riderDamage, combatSummaryForSave, characters, campaignName, attackerName, saveSuccess, logEntry });
    await applySaveAttackerRecoverLeg({ context, applyTarget, riderDamage, combatSummaryForSave, campaignName, attackerName, saveSuccess, saveDc, logEntry });

    setPopupHtml({
        ...buildSaveDamagePopupData({ context, damageFormula, damageResult, finalDamage, damageType, applyTarget, applyResult, targetName, effectiveD20ForSave, saveTotal, saveSuccess, saveDc, saveType }),
        // MA-0427: dual-damage rows surface BOTH legs honestly in the popup
        // (DiceRollResult SecondaryDamageSection); single-damage popups byte-identical.
        ...buildSecondarySaveDamagePopupFields({ secondaryOutcome, effectiveD20ForSave, saveTotal, saveSuccess }),
    });

    const applied = await applyFailedSaveConditions({ saveConditions, saveSuccess, targetChar, applyTarget, attackerName, context, campaignName, combatSummary: combatSummaryForSave });
    // MA-1351: damage-bearing save legs (Pseudodragon Sting — the save
    // adjudicates its own 2d4 pool, unlike the MA-0560/MA-1000 rider-only
    // composites) reach applySaveDamage, NOT applyDamagelessSaveConditions —
    // ride the fail-by-N margin rider here too, ONLY when the base condition
    // actually landed ("unconscious WHILE poisoned"). Byte-inert null
    // context.saveMargin for every legacy damage+save row.
    if (applied) applySaveMarginRider({ context, saveDc, saveTotal, applyTarget, attackerName, campaignName });
    maybeLogMemoryGainAtZeroHp({ context, combatSummary: combatSummaryForSave, applyTarget, attackerName, applyResult, saveSuccess, campaignName });
    maybeNoteEyeRayZeroHp({ context, applyResult, applyTarget, attackerName, campaignName });
}

// MA-0374: Disintegration/Death Ray — "Failure or Success: the target dies
// / disintegrates into dust if this damage reduces it to 0 Hit Points."
// No 0-HP instakill subsystem app-wide (§7), so the clause lands as a
// named advisory record the moment the ray's damage actually zeroes the
// target — on EITHER save outcome. Byte-inert without zero_hp_clause.
function maybeNoteEyeRayZeroHp({ context, applyResult, applyTarget, attackerName, campaignName }) {
    const clause = context?.eyeRay?.zero_hp_clause;
    if (!clause || !applyResult || !(Number(applyResult.newHp) <= 0)) return;
    const actionName = context?.actionName || context?.autoDamageName || context?.name || 'Eye Rays';
    addEntry(campaignName, {
        type: 'automation',
        automationType: 'eye_ray_zero_hp_advisory',
        characterName: applyTarget,
        sourceName: attackerName,
        abilityName: actionName,
        description: `${applyTarget} was reduced to 0 Hit Points by ${attackerName}'s ${actionName} — ${applyTarget} ${clause} (GM-enforced; no 0-HP instakill consumer in this engine).`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[saveProcessing:eye-ray-zero-hp]', e); });
}

// MA-0019: "The aboleth gains the target's memories if the target is a
// Humanoid and is reduced to 0 Hit Points by this action." Advisory log —
// no memory subsystem (CLA-325 GM-enforced precedent).
function isHumanoidCreature(csCreature) {
    if (!csCreature) return false;
    if (csCreature.type === 'player') return true;
    return String(csCreature.monsterType || '').toLowerCase() === 'humanoid';
}

function maybeLogMemoryGainAtZeroHp({ context, combatSummary, applyTarget, attackerName, applyResult, saveSuccess, campaignName }) {
    if (!context?.consumeMemoriesClause || saveSuccess !== false) return;
    if (!applyResult || applyResult.newHp > 0) return;
    const csCreature = (combatSummary?.creatures || []).find(c => c.name === applyTarget);
    if (!isHumanoidCreature(csCreature)) return;
    const memoryActionName = context?.actionName || context?.autoDamageName || 'the action';
    addEntry(campaignName, {
        type: 'automation',
        automationType: 'consume_memories',
        characterName: attackerName,
        abilityName: memoryActionName,
        targetName: applyTarget,
        description: `${attackerName} gains ${applyTarget}'s memories — target reduced to 0 Hit Points by ${memoryActionName} (Humanoid, GM-enforced).`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[saveProcessing:consume-memories-log]", e); });
}
