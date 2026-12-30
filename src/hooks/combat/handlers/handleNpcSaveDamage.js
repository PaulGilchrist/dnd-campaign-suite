import { rollExpression, rollExpressionDoubled, formatDamageFormula } from '../../../services/dice/diceRoller.js';
import { addEntry } from '../../../services/ui/logService.js';
import utils from '../../../services/ui/utils.js';
import {
    computeDamageAfterSave,
    computeDamageAfterEvasion,
    rollSaveForCreature,
    applyDamageToTarget,
    normalizeSaveType,
} from '../../../services/rules/combat/applyDamage.js';
import { getRuntimeValue, setRuntimeValue } from '../../runtime/useRuntimeState.js';
import { hasIgnoreResistance, playerIsImmuneToCondition, evaluateAutoExpression } from '../../../services/combat/automation/automationService.js';
import { endInvisibilityOnHostileAction } from '../../../services/rules/features/invisibilityService.js';
import { hasPotentCantrip, hasSoulstitchProtection, clearSoulstitchStamp } from '../loggedDiceRollUtils.js';
import { getCoronaSaveDisadvantage } from '../../../services/combat/auras/coronaAuraUtils.js';
import { getElderChampionSaveDisadvantage } from '../../../services/combat/auras/elderChampionAuraUtils.js';
import { resolveCreatureType } from '../../../services/combat/creatureTypeResolver.js';
import { isCircleOfPowerActive } from '../../../services/automation/handlers/buffs/circleOfPowerHandler.js';
import { hasBuffEffect } from '../../../services/automation/common/buffToggle.js';
import { handleOverchannelSelfDamage } from './handleOverchannelSelfDamage.js';
import { normalizeSchool } from '../../../services/automation/common/damageRollback.js';
import { triggerViciousMockeryForGeneric } from '../../../services/rules/features/viciousMockeryService.js';
import { grantInfernalWound } from '../../../services/rules/features/infernalWoundService.js';
import { stagePetrifyingBiteTargets } from '../../../services/rules/features/cockatricePetrifyService.js';
import { getHpThreshold, assignSecondaryFields, buildDamageBreakdownEntries, computeGwfAdjustedSecondaryTotal, findTargetByContext, resolveTargetMaxHp, resolveAppliedDamage, mergeTempHpAbsorb } from './damageHandlerUtils.js';
import { abilitySaveDisadvantageActive } from '../../../services/combat/conditions/targetEffectDefinitions.js';
import { writeTargetEffectsBucket } from '../../../services/combat/conditions/targetEffectsBucket.js'

const SECONDARY_LOG_SUFFIXES = ['Name', 'Formula', 'Rolls', 'Total', 'Modifier', 'DamageType', 'FinalDamage', 'SaveResult', 'SaveRoll', 'SaveBonus', 'SaveRawRolls', 'DcSuccess'];
const SECONDARY_POPUP_SUFFIXES = ['Name', 'Formula', 'Rolls', 'Total', 'Modifier', 'DamageType', 'FinalDamage'];

function resolveIgnoreResistanceFor(playerStats, damageType) {
    return (playerStats && hasIgnoreResistance(playerStats, damageType)) || false;
}

// CLA-279: consume Radiant Soul once-per-turn when the save-damage roll carries the
// execution-owned " + N [Radiant Soul]" adder (single-target save spells).
function consumeRadiantSoulOncePerTurn(characterName, formula, appliedDamage, campaignName) {
    if (appliedDamage > 0 && String(formula || '').includes('[Radiant Soul]')) {
        const radiantSoulFlagKey = `_radiantSoul_${characterName.replace(/\s+/g, '_')}_oncePerTurn`;
        setRuntimeValue(characterName, radiantSoulFlagKey, true, campaignName);
    }
}

function applyPostSaveDamageEffects(primaryApplyResult, characterName, campaignName, formula) {
    if (primaryApplyResult && primaryApplyResult.finalDamage > 0) {
        endInvisibilityOnHostileAction(characterName, campaignName);
        consumeRadiantSoulOncePerTurn(characterName, formula, primaryApplyResult.finalDamage, campaignName);
    }
}

// CLA-324: against_spell advantage only on saves against spells — spell-origin is
// identifiable from cast-spell context (school/cantrip/flag) or lastAttack stamps.
function hasSpellOrigin(saveModifiers, context, campaignName) {
    if (!saveModifiers.some(mod => mod.target === 'saving_throw' && mod.effect === 'advantage' && mod.condition === 'against_spell')) return false;
    if (context?.isSpellDamage === true || context?.isCantrip === true || !!context?.autoDamageSchool) return true;
    const lastAttackOrigin = getRuntimeValue('campaign', 'lastAttack', campaignName) || {};
    return lastAttackOrigin.rollType === 'spell-save' || lastAttackOrigin.isSpellDamage === true;
}

// CLA-377: Vicious Mockery disadvantage is applied on the FAILED save only, after the
// save resolves (mirrors the statusEffects-on-fail leg in handleNpcSaveDamage).
async function triggerViciousMockeryOnFailedSave(saveResult, context, target, campaignName, saveDc) {
    if (saveResult.success || !context?.viciousMockerySpell) return;
    try {
        await triggerViciousMockeryForGeneric(
            context.viciousMockerySpell,
            { spellSaveDc: saveDc, targetName: target.name },
            context.playerStats,
            campaignName,
            context.viciousMockeryMapName ?? null
        );
    } catch (e) {
        console.error('[handleNpcSaveDamage] Vicious Mockery trigger failed:', e);
    }
}

// Consume (when present) a 'disadvantage_on_next_save' targetEffect stamp for
// the given target, returning whether one was found.
function consumeDisadvantageStamp(targetName, campaignName) {
    const targetEffects = getRuntimeValue('campaign', 'targetEffects', campaignName) || [];
    const idx = targetEffects.findIndex(te => te.target === targetName && te.effect === 'disadvantage_on_next_save');
    if (idx === -1) return false;
    targetEffects.splice(idx, 1);
    writeTargetEffectsBucket([...targetEffects], campaignName);
    return true;
}

function resolveSaveModifiers(characters, targetName) {
    const character = (characters || []).find(c => utils.getName(c.name) === targetName);
    return character?.saveModifiers || character?.computedStats?.saveModifiers || [];
}

// MA-1352: ability-scoped ability_save_disadvantage te (Psychic Gray Ooze
// Pseudopod hit-clause) — scoped to the save type being rolled, NOT consumed
// (the te persists until its attacker-anchored expiration clock).
function abilityScopedSaveDisadvantage(targetName, campaignName, saveType) {
    return abilitySaveDisadvantageActive(getRuntimeValue('campaign', 'targetEffects', campaignName) || [], targetName, saveType);
}

// Resolve save disadvantage: forced (heightened) → consumed targetEffect stamp →
// ability-scoped te → corona aura → elder champion aura. Short-circuits on the
// first hit, exactly mirroring the original sequential checks.
async function resolveSaveDisadvantage({ targetName, campaignName, damageType, attackerName, attackerStats, forceDisadvantage, consumeTargetEffect, saveType }) {
    if (forceDisadvantage) return true;
    if (consumeTargetEffect && consumeDisadvantageStamp(targetName, campaignName)) {
        return true;
    }
    if (abilityScopedSaveDisadvantage(targetName, campaignName, saveType)) return true;
    // CLA-063: awaited — the util is async; un-awaited it was always undefined.
    // 2026-11-04 range fix: no skipRangeCheck — the util's internal fork
    // measures bearer↔victim distance when the active map tracks both tokens
    // and stays gridless-lenient otherwise (author behaviour was a bug).
    const coronaResult = await getCoronaSaveDisadvantage({ targetName, campaignName, damageType });
    if (coronaResult.disadvantage) return true;
    const elderChampionResult = await getElderChampionSaveDisadvantage({ attackerName, attackerStats, targetName });
    return !!elderChampionResult.disadvantage;
}

function computeEvasionFlags({ target, targetCharacter, characters, targetConditions, normalizedSaveType, dcSuccess, campaignName }) {
    const isIncapacitated = targetConditions.some(c => String(c).toLowerCase() === 'incapacitated');
    const ownEvasion = targetCharacter?.computedStats?.evasionEffects;
    const hasOwnEvasion = !isIncapacitated && dcSuccess === 'half' && ownEvasion?.some(ef => ef.saveType === normalizedSaveType);
    const hasSharedEvasion = !hasOwnEvasion && !isIncapacitated && dcSuccess === 'half' &&
        (characters || []).some(c => {
            if (c.name === target.name) return false;
            const ev = c?.computedStats?.evasionEffects;
            return ev?.some(ef => ef.saveType === normalizedSaveType && ef.shareable && ef.shareRange >= 5);
        });
    const hasEvasion = hasOwnEvasion || hasSharedEvasion || isCircleOfPowerActive(target.name, campaignName);
    return { hasOwnEvasion, hasEvasion };
}

function grantTempHpToAllies(tempHp, combatSummary, campaignName, characterName) {
    if (!(tempHp && !isNaN(tempHp) && tempHp > 0)) return;
    const allies = combatSummary?.creatures?.filter(c =>
        c.type === 'player' || c.type === 'npc' || c.type === 'monster'
    ) || [];
    if (allies.length === 0) return;
    const targets = allies.map(c => ({
        name: c.name,
        currentHp: c.currentHp,
        maxHp: c.maxHp,
        size: c.size,
        type: c.type,
    }));
    window.dispatchEvent(new CustomEvent('potent-spellcasting-temp-hp', {
        detail: {
            title: 'Improved Blessed Strikes — Potent Spellcasting',
            targets,
            tempHp,
            campaignName,
            attackerName: characterName,
            confirmLabel: 'Grant Temp HP',
        },
        bubbles: true,
    }));
}

function maybeGrantBlessedStrikesTempHp(context, combatSummary, campaignName, characterName) {
    const playerStats = context?.playerStats;
    if (!playerStats?.automation?.actions) return;
    const allAutomation = [
        ...(playerStats.automation.actions || []),
        ...(playerStats.automation.passives || []),
    ];
    const cantripBonuses = playerStats.automation.actions.filter(
        a => a.type === 'damage_bonus' && a.options?.length > 0 && a.tempHpExpression
    );
    const upgradedNames = new Set(allAutomation.filter(b => b.upgrades).map(b => b.upgrades));
    const filteredBonuses = cantripBonuses.filter(b => !upgradedNames.has(b.name));
    for (const bonus of filteredBonuses) {
        grantTempHpToAllies(evaluateAutoExpression(bonus.tempHpExpression, playerStats), combatSummary, campaignName, characterName);
    }
}

async function resolveSecondarySaveResult({ target, context, saveResult, advantage, campaignName, characterName, secondaryDamageType }) {
    if (!context.saveDc || !context.saveType) return saveResult;
    const secondaryDisadvantage = await resolveSaveDisadvantage({
        targetName: target.name,
        campaignName,
        damageType: secondaryDamageType,
        attackerName: characterName,
        attackerStats: context?.playerStats,
        forceDisadvantage: context.metamagicHeighten || false,
        consumeTargetEffect: false,
        saveType: context.saveType,
    });
    return rollSaveForCreature(target, context.saveType, context.saveDc, secondaryDisadvantage, advantage);
}

function computeSecondaryRawDamage(secondaryTotal, secondarySaveResult, { isSoulstitchProtected, hasPotentFlag, isCantripFlag, dcSuccess }) {
    if (isSoulstitchProtected) return 0;
    if (hasPotentFlag && isCantripFlag && secondarySaveResult.success && dcSuccess === 'none') {
        return Math.floor(secondaryTotal / 2);
    }
    return computeDamageAfterSave(secondaryTotal, secondarySaveResult.success, dcSuccess);
}

function buildSecondaryResult({ secondaryName, secondaryFormula, secondaryRollResult, secondaryTotal, secondaryDamageType, secondaryFinalDamage, secondaryApplyResult, secondarySaveResult, isSoulstitchProtected, dcSuccess }) {
    return {
        name: secondaryName,
        formula: secondaryFormula,
        rolls: secondaryRollResult.rolls,
        total: secondaryTotal,
        modifier: secondaryRollResult.modifier,
        damageType: secondaryDamageType,
        finalDamage: secondaryFinalDamage,
        resistanceDetails: secondaryApplyResult?.resistanceDetails || [],
        saveResult: isSoulstitchProtected ? 'soulstitch_auto_success' : (secondarySaveResult.success ? 'success' : 'failure'),
        saveRoll: secondarySaveResult.roll,
        saveBonus: secondarySaveResult.bonus,
        saveRawRolls: secondarySaveResult.rawRolls,
        dcSuccess,
        // Temp-HP absorb frame rides the combined-row merge (see
        // damageHandlerUtils.mergeTempHpAbsorb).
        tempHpAbsorb: secondaryApplyResult?.tempHpAbsorb || null,
    };
}

async function rollAndApplySecondarySaveDamage({ context, combatSummary, target, saveResult, advantage, isSoulstitchProtected, hasPotentFlag, isCantripFlag, characters, campaignName, characterName, name }) {
    if (!context?.autoDamageSecondaryFormula) return { secondaryResult: null, secondaryFinalDamage: 0 };
    const secondaryFormula = context.autoDamageSecondaryFormula;
    const secondaryName = context.autoDamageSecondaryName || name;
    const secondaryDamageType = context.autoDamageSecondaryDamageType;
    const secondaryRollResult = context?.isAutoCrit ? rollExpressionDoubled(secondaryFormula) : rollExpression(secondaryFormula);
    if (!secondaryRollResult) return { secondaryResult: null, secondaryFinalDamage: 0 };

    const secondaryTotal = computeGwfAdjustedSecondaryTotal(secondaryRollResult, context?.playerStats, secondaryDamageType);
    const secondarySaveResult = await resolveSecondarySaveResult({ target, context, saveResult, advantage, campaignName, characterName, secondaryDamageType });
    const secondaryRawDamage = computeSecondaryRawDamage(secondaryTotal, secondarySaveResult, { isSoulstitchProtected, hasPotentFlag, isCantripFlag, dcSuccess: context.dcSuccess });
    const secondaryIgnoreResistance = resolveIgnoreResistanceFor(context?.playerStats, secondaryDamageType);
    const secondaryApplyResult = await applyDamageToTarget(combatSummary, target.name, secondaryRawDamage, [secondaryDamageType], { campaignName, characters: characters, ignoreResistance: secondaryIgnoreResistance, attackerName: characterName, suppressHpLog: true, ...{ skipConcentration: true } });
    // fixpass#652 (secondary-leg ??-face, #613 honest-null contract — the
    // secondary sibling of #646's landed primary-leg fix): the old
    // `secondaryApplyResult?.finalDamage ?? secondaryRawDamage` claimed the RAW
    // post-save total on an engine REFUSAL (null applyResult — corrupt-HP leg /
    // unusable raw) or an INTERCEPTED row (damageDealt, never finalDamage), and
    // the fabricated number fed totalDamageDealt → the hp_change delta/oldHp
    // frame, the secondary breakdown chip, the log/popup secondaryFinalDamage
    // fields, and the concentrationTotalDamage branch. Honest read: null on
    // refusal (loud engine contract), damageDealt on intercept, the applied
    // number otherwise; the breakdown consumer gates on != null (see
    // writeNpcDamageOutcome) so a refusal claims NO chip.
    const secondaryFinalDamage = resolveAppliedDamage(secondaryApplyResult, secondaryApplyResult?.intercepted);
    if (secondaryApplyResult && secondaryApplyResult.finalDamage > 0) {
        endInvisibilityOnHostileAction(characterName, campaignName);
    }
    const secondaryResult = buildSecondaryResult({ secondaryName, secondaryFormula, secondaryRollResult, secondaryTotal, secondaryDamageType, secondaryFinalDamage, secondaryApplyResult, secondarySaveResult, isSoulstitchProtected, dcSuccess: context.dcSuccess });
    return { secondaryResult, secondaryFinalDamage, secondaryOldHp: secondaryApplyResult?.oldHp };
}

// F-5.7-C family (Class D log honesty — the NPC-lane twin of #996's landed
// saveProcessing suppression row): every playerIsImmuneToCondition suppression
// on this lane leaves the fleet's established suppression trace — the aura
// row's shape ("X is immune to Y (…) — condition not applied."), type
// 'automation', automationType 'condition_immunity' (the generic sibling of
// 'condition_immunity_aura') — instead of a silent skip. playerIsImmuneToCondition
// returns a boolean verdict (static race / feature automation / active buff /
// PFEG ward — indistinguishable here without duplicating its formula, which
// would fabricate the basis), so the row carries the GENERIC basis with the
// lane's attribution (sourceName = attacker, abilityName = the blocked
// action). This lane carries NO ward-specific row, so the ward basis gets
// this row ALONE — exactly ONE row per suppression, never a double trace.
// Suppression BEHAVIOR unchanged (edition-neutral).
function logConditionImmunitySuppression({ targetName, attackerName, conditionKey, abilityName, campaignName }) {
    const label = conditionKey.charAt(0).toUpperCase() + conditionKey.slice(1);
    addEntry(campaignName, {
        type: 'automation',
        automationType: 'condition_immunity',
        characterName: targetName,
        sourceName: attackerName,
        abilityName,
        description: `${targetName} is immune to ${label} — condition not applied.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[handleNpcSaveDamage:condition-immunity-suppression]', e); });
}

function applyFailedSaveConditions({ context, target, targetCharacter, combatSummary, characterName, campaignName, name }) {
    for (const effect of context.statusEffects) {
        const condKey = String(effect).toLowerCase();
        const targetStats = targetCharacter?.computedStats || targetCharacter;
        const attackerCreature = combatSummary?.creatures?.find(c => c.name === characterName);
        if (targetStats && playerIsImmuneToCondition({
            conditionKey: condKey,
            playerStats: targetStats,
            getRuntimeValue: getRuntimeValue,
            campaignName: campaignName,
            sourceCreatureType: resolveCreatureType(attackerCreature),
        })) {
            logConditionImmunitySuppression({ targetName: target.name, attackerName: characterName, conditionKey: condKey, abilityName: name, campaignName });
            continue;
        }
        const conditions = getRuntimeValue(target.name, 'activeConditions') || [];
        const filtered = conditions.filter(c => String(c).toLowerCase() !== condKey);
        setRuntimeValue(target.name, 'activeConditions', [...filtered, condKey], campaignName);
    }
}

// MA-0501: staged petrify rider arm (byte-inert unless context.stagedPetrify
// authored) split to a sibling helper to keep applyNpcFailedSaveLegs under the
// complexity ceiling (playbook §5, MA-0087 family split model).
async function applyStagedPetrifyNpcLeg({ context, target, campaignName, characterName, name }) {
    if (!context || !context.stagedPetrify) return;
    await stagePetrifyingBiteTargets({
        campaignName,
        casterName: context.attackerName || characterName,
        targetNames: [target.name],
        saveDc: context.saveDc,
        options: { ...context.stagedPetrify, label: name || 'Petrifying Bite' },
    });
}

// Failed-save legs for an NPC save-damage resolution: canonical statusEffects
// (MA-0016 family) + the MA-0367 Infernal Wound te (infernalWoundService;
// already-wounded victims get no second wound) + the MA-0501 Cockatrice staged
// petrify ladder (cockatricePetrifyService — first fail Restrained + ladder
// armed, second fail Petrified 24h; the same service the PC-prompt seam and
// the turn-END seam call). Extracted to keep the main handler under the
// complexity ceiling (playbook §5).
async function applyNpcFailedSaveLegs({ saveResult, context, target, targetCharacter, combatSummary, characterName, campaignName, name }) {
    if (saveResult.success) return;
    if (context?.statusEffects?.length > 0) {
        applyFailedSaveConditions({ context, target, targetCharacter, combatSummary, characterName, campaignName, name });
    }
    await applyStagedPetrifyNpcLeg({ context, target, campaignName, characterName, name });
    if (context?.infernalWound) {
        await grantInfernalWound({
            campaignName,
            attackerName: context?.attackerName || characterName,
            targetName: target.name,
            actionName: name || 'Infernal Glaive',
            bleedDie: context.infernalWound.bleedDie,
        });
    }
}

function buildTwinSaveLogData({ characterName, name, modifier, displayFormula, displayRolls, adjustedTotal, damageType, twinTarget, saveType, saveDc, twinSaveResult, twinDisadvantage, isCrit, gwfBaseRolls, gwfDisplayRolls }) {
    return {
        type: 'roll',
        characterName,
        rollType: 'save-damage',
        name: `${name} (Twinned)`,
        formula: displayFormula,
        rolls: displayRolls,
        total: adjustedTotal,
        modifier,
        damageType,
        targetName: twinTarget.name,
        saveType,
        saveDc,
        saveResult: twinSaveResult.success ? 'success' : 'failure',
        saveRoll: twinSaveResult.roll,
        saveBonus: twinSaveResult.bonus,
        saveRawRolls: twinSaveResult.rawRolls,
        forcedMode: twinDisadvantage ? 'disadvantage' : 'normal',
        finalDamage: null,
        note: 'twin_save_damage_roll_before_apply',
        isCrit,
        gwfApplied: gwfDisplayRolls !== gwfBaseRolls,
        gwfOriginalRolls: gwfDisplayRolls !== gwfBaseRolls ? gwfBaseRolls : null,
        gwfDisplayRolls: displayRolls,
    };
}

async function handleTwinSaveTarget({ name, modifier, context, combatSummary, target, campaignName, characterName, characters, saveType, saveDc, dcSuccess, damageType, adjustedTotal, formula, displayRolls, gwfBaseRolls, gwfDisplayRolls, hasPotentFlag, isCantripFlag, setPopupHtml, logEntry }) {
    const twinTarget = combatSummary?.creatures?.find(c => c.name === context.metamagicTwinTarget);
    if (!twinTarget || twinTarget.name === target.name) return;

    const playerStats = context?.playerStats;
    const twinDisadvantage = await resolveSaveDisadvantage({
        targetName: twinTarget.name,
        campaignName,
        damageType,
        attackerName: characterName,
        attackerStats: playerStats,
        forceDisadvantage: context?.metamagicHeighten || false,
        consumeTargetEffect: true,
        saveType,
    });
    const twinAdvantage = hasSpellOrigin(resolveSaveModifiers(characters, twinTarget.name), context, campaignName);
    const twinSaveResult = rollSaveForCreature(twinTarget, saveType, saveDc, twinDisadvantage, twinAdvantage);
    const twinFinalDamage = applyPotentCantripHalfDamage(computeDamageAfterSave(adjustedTotal, twinSaveResult.success, dcSuccess), { isSoulstitchProtected: false, hasPotentFlag, isCantripFlag, saveSuccess: twinSaveResult.success, dcSuccess, adjustedTotal });
    const ignoreResistance = resolveIgnoreResistanceFor(playerStats, damageType);

    const isCrit = context?.isAutoCrit || false;
    const displayFormula = isCrit ? formatDamageFormula(formula, displayRolls, true) : formula;

    logEntry(buildTwinSaveLogData({ characterName, name, modifier, displayFormula, displayRolls, adjustedTotal, damageType, twinTarget, saveType, saveDc, twinSaveResult, twinDisadvantage, isCrit, gwfBaseRolls, gwfDisplayRolls }));

    const twinApplyResult = await applyDamageToTarget(combatSummary, twinTarget.name, twinFinalDamage, [damageType], { campaignName, characters: characters, ignoreResistance: ignoreResistance, attackerName: characterName });

    // fixpass#671 (INTERCEPT-BLIND census site 5): the old raw gate
    // `twinApplyResult.finalDamage > 0` read the DECOY `finalDamage: 0` the
    // interceptors stamp onto an INTERCEPTED row (applyDamage.js:852 — the
    // applied amount rides damageDealt on EVERY intercept row; Relentless Rage
    // carries NO finalDamage key), so the invisibility break under-claimed on a
    // twinned hit a zero-HP interceptor had absorbed. The twin lane IS
    // player-reachable: twinTarget resolves from context.metamagicTwinTarget
    // with NO type filter (:340), the MetamagicPopup twin selector offers every
    // present creature (getCreatureTargets — useSpellMetamagicHelpers.js:8),
    // and buildSecondTargetPopupPatch below branches on non-npc second targets
    // (the player hitPoints bucket). The PRIMARY lane (:46) and its secondary
    // sibling (:246) stay raw-by-trace: dispatch routes NPC primaries ONLY
    // (useLoggedDiceRollDamage.js:144 target.type === 'npc') and the engine
    // intercepts player drops ONLY (applyDamage.js:1159/:1295) — no intercepted
    // row can reach those gates.
    const twinAppliedDamage = resolveAppliedDamage(twinApplyResult, twinApplyResult?.intercepted);
    if (twinAppliedDamage > 0) {
        endInvisibilityOnHostileAction(characterName, campaignName);
    }
    setPopupHtml(prev => ({ ...prev, ...buildSecondTargetPopupPatch(twinTarget, twinApplyResult) }));
}

// Second-target popup patch shared by the twinned and multi-target save legs.
function buildSecondTargetPopupPatch(secondTarget, applyResult) {
    return {
        twinTargetName: secondTarget.name,
        twinFinalDamage: applyResult?.finalDamage,
        twinTargetCurrentHp: applyResult?.newHp,
        twinTargetMaxHp: secondTarget.type === 'npc'
            ? secondTarget.maxHp
            : (getRuntimeValue(secondTarget.name, 'hitPoints') ?? 0),
    };
}

async function applyMultiTargetPlainDamage({ name, modifier, context, combatSummary, multiTarget, campaignName, characterName, characters, damageType, total, formula, rolls, setPopupHtml, logEntry }) {
    const ignoreResistance = resolveIgnoreResistanceFor(context?.playerStats, damageType);

    const isCrit = context?.isAutoCrit || false;
    const displayFormula = isCrit ? formatDamageFormula(formula, rolls, true) : formula;
    // :1102 pre-save-badge-don't-render (owner ruling 2026-12-19): this row is
    // logged BEFORE any save adjudication exists, so it must carry NO
    // saveType/saveDc/saveResult — SaveInfoBadge (LogRollEntry.jsx) renders only
    // on saveType && saveDc, keeping the badge off PRE-SAVE rows. Do not
    // "complete" the row with save fields; the sibling multi-SAVE row
    // (buildMultiSaveLogData) owns the adjudication stamps.
    logEntry({
        type: 'roll',
        characterName,
        rollType: 'save-damage',
        name: `${name} (Words of Creation)`,
        formula: displayFormula,
        rolls,
        total,
        modifier,
        damageType,
        targetName: multiTarget.name,
        finalDamage: null,
        note: 'multi_plain_damage_roll_before_apply',
        isCrit,
    });

    const multiApplyResult = await applyDamageToTarget(combatSummary, multiTarget.name, total, [damageType], { campaignName, characters, ignoreResistance: ignoreResistance, attackerName: characterName });

    if (multiApplyResult && multiApplyResult.finalDamage > 0) {
        endInvisibilityOnHostileAction(characterName, campaignName);
    }

    setPopupHtml(prev => ({ ...prev, ...buildSecondTargetPopupPatch(multiTarget, multiApplyResult) }));
}

function buildMultiSaveLogData({ characterName, name, modifier, context, multiTarget, saveType, saveDc, multiSaveResult, damageType, adjustedTotal, displayRolls, formula, gwfBaseRolls, gwfDisplayRolls }) {
    const isCrit = context?.isAutoCrit || false;
    return {
        type: 'roll',
        characterName,
        rollType: 'save-damage',
        name: `${name} (Words of Creation)`,
        formula: isCrit ? formatDamageFormula(formula, displayRolls, true) : formula,
        rolls: displayRolls,
        total: adjustedTotal,
        modifier,
        damageType,
        targetName: multiTarget.name,
        saveType,
        saveDc,
        saveResult: multiSaveResult.success ? 'success' : 'failure',
        saveRoll: multiSaveResult.roll,
        saveBonus: multiSaveResult.bonus,
        saveRawRolls: multiSaveResult.rawRolls,
        mode: 'normal',
        finalDamage: null,
        note: 'multi_save_damage_roll_before_apply',
        isCrit,
        gwfApplied: gwfDisplayRolls !== gwfBaseRolls,
        gwfOriginalRolls: gwfDisplayRolls !== gwfBaseRolls ? gwfBaseRolls : null,
    };
}

async function handleMultiSaveTarget({ name, modifier, context, combatSummary, target, characters, campaignName, characterName, saveType, saveDc, dcSuccess, damageType, adjustedTotal, total, formula, rolls, displayRolls, gwfBaseRolls, gwfDisplayRolls, hasPotentFlag, isCantripFlag, setPopupHtml, logEntry }) {
    const multiTarget = combatSummary?.creatures?.find(c => c.name === context.multiTarget);
    if (!multiTarget || multiTarget.name === target.name) return;

    // #52 family (Class-C — the fixpass#897 Contact Patron template): BOTH
    // multi-target faces below hardcoded `characters: null` into the engine —
    // a player multiTarget crashes at findPlayerStatsForTarget (applyDamage.js
    // :1467 → :1360 `characters.find`; the Power Word modal offers EVERY
    // creature, so a player second target is reachable on both faces) and an
    // NPC multiTarget crashes at the unconditional aura leg (resolveCreature-
    // Defenses :1178 → computeAuraComboEffects for-of, auraComboEffects.js:53
    // — the first raw consumption on the NPC face; the concentrating-NPC
    // breaker face at :1014 sits behind it). The twin sibling (:364) already
    // forwards the real list — this leg now does too: the lane's canonical
    // deps input, validated BEFORE any write of the leg (no disadvantage-
    // stamp consume, no save roll, no log row, no engine call, no popup
    // patch). A loud refusal stops the second-target leg — the primary
    // adjudication above is already committed, multiTarget takes zero damage;
    // never a fabricated list or a silent default.
    if (!Array.isArray(characters) || characters.length === 0) {
        console.error(`[handleNpcSaveDamage] Multi-target leg REFUSED for ${characterName} — no character list to resolve ${multiTarget.name}'s stats against (the engine's player and aura legs require the party list): zero writes, no damage applied to the second target.`);
        return;
    }

    if (!saveType || !saveDc) {
        await applyMultiTargetPlainDamage({ name, modifier, context, combatSummary, multiTarget, campaignName, characterName, characters, damageType, total, formula, rolls, setPopupHtml, logEntry });
        return;
    }

    const multiAdvantage = hasSpellOrigin(resolveSaveModifiers(characters, multiTarget.name), context, campaignName);
    const multiDisadvantage = consumeDisadvantageStamp(multiTarget.name, campaignName)
        || abilityScopedSaveDisadvantage(multiTarget.name, campaignName, saveType);
    const multiSaveResult = rollSaveForCreature(multiTarget, saveType, saveDc, multiDisadvantage, multiAdvantage);
    const multiFinalDamage = applyPotentCantripHalfDamage(computeDamageAfterSave(adjustedTotal, multiSaveResult.success, dcSuccess), { isSoulstitchProtected: false, hasPotentFlag, isCantripFlag, saveSuccess: multiSaveResult.success, dcSuccess, adjustedTotal });
    logEntry(buildMultiSaveLogData({ characterName, name, modifier, context, multiTarget, saveType, saveDc, multiSaveResult, damageType, adjustedTotal, displayRolls, formula, gwfBaseRolls, gwfDisplayRolls }));

    // #52 family (Class-C): the real party list is forwarded (the leg-entry
    // guard above proved it) — the engine's player/aura legs require it.
    // REPORTED (not changed here): this face omits attackerName, so a
    // concentrating multi-target's CON save never consults the attacker's
    // concentration_breaker (attackerHasConcentrationBreaker early-returns on
    // a falsy attackerName) — the twin sibling (:364) forwards it. Adding it
    // is an adjudication behavior change (breakers would start applying) →
    // RESOLVED: owner ruling 6.4 (2026-12-21, #956) closed this as
    // close-as-by-design — the falsy-attackerName early return is the honest
    // "nothing to check" face; the documenting comment at that early return
    // in applyDamage.js (attackerHasConcentrationBreaker) records both facts.
    const multiApplyResult = await applyDamageToTarget(combatSummary, multiTarget.name, multiFinalDamage, [damageType], { campaignName, characters });

    setPopupHtml(prev => ({ ...prev, ...buildSecondTargetPopupPatch(multiTarget, multiApplyResult) }));
}

function maybeGrantBlessedStrikesOnFailedSave(context, { isSoulstitchProtected, isCantripFlag, saveSuccess, dcSuccess, combatSummary, campaignName, characterName }) {
    if (isSoulstitchProtected || !isCantripFlag || saveSuccess || dcSuccess !== 'none') return;
    const hasBlessedStrikesOptions = context?.playerStats?.automation?.actions?.some(
        a => a.type === 'damage_bonus' && a.options?.length > 0 && a.options.includes('Potent Spellcasting')
    ) || false;
    if (!hasBlessedStrikesOptions) return;
    maybeGrantBlessedStrikesTempHp(context, combatSummary, campaignName, characterName);
}

function applyPotentCantripHalfDamage(finalDamage, { isSoulstitchProtected, hasPotentFlag, isCantripFlag, saveSuccess, dcSuccess, adjustedTotal }) {
    if (!isSoulstitchProtected && hasPotentFlag && isCantripFlag && saveSuccess && dcSuccess === 'none') {
        return Math.floor(adjustedTotal / 2);
    }
    return finalDamage;
}

function buildSaveLogData({ characterName, name, modifier, formula, target, saveResult, saveDc, saveType, damageType, adjustedTotal, displayRolls, gwfBaseRolls, gwfDisplayRolls, isCrit, disadvantage, isSoulstitchProtected, primaryFinalDamage }) {
    return {
        type: 'roll',
        characterName,
        rollType: 'save-damage',
        name,
        formula: isCrit ? formatDamageFormula(formula, displayRolls, true) : formula,
        rolls: displayRolls,
        total: adjustedTotal,
        modifier,
        damageType,
        targetName: target.name,
        saveType,
        saveDc,
        saveResult: isSoulstitchProtected ? 'soulstitch_auto_success' : (saveResult.success ? 'success' : 'failure'),
        saveRoll: saveResult.roll,
        saveBonus: saveResult.bonus,
        saveRawRolls: saveResult.rawRolls,
        forcedMode: disadvantage ? 'disadvantage' : 'normal',
        finalDamage: primaryFinalDamage,
        note: 'combined_save_damage_roll',
        isCrit,
        gwfApplied: gwfDisplayRolls !== gwfBaseRolls,
        gwfOriginalRolls: gwfDisplayRolls !== gwfBaseRolls ? gwfBaseRolls : null,
        gwfDisplayRolls: gwfDisplayRolls,
    };
}

// Run BT 2026-12-08 backlog: sourceName stamp on damage rows (see
// handlePlainDamage.writePlainHpResults); source-less lanes omit the field.
function writeDamageResults({ campaignName, target, totalDamageDealt, hpLost, newHp, oldHp, isDead, maxHp, threshold, damageBreakdown, tempHpAbsorb, sourceName }) {
    if (totalDamageDealt > 0) {
        const hpEntry = {
            type: 'hp_change',
            targetName: target.name,
            delta: hpLost ? -(hpLost) : 0,
            currentHp: newHp,
            maxHp,
            isHealing: false,
            isUnconscious: isDead,
            damageBreakdown,
        };
        if (threshold) hpEntry.threshold = threshold;
        if (sourceName) hpEntry.sourceName = sourceName;
        // Temp-HP absorb disclosure (2026-11-30 backlog): delta is the honest
        // real-HP movement, the eaten leg rides the stamp.
        if (tempHpAbsorb) {
            hpEntry.tempHpAbsorbed = tempHpAbsorb.absorbed;
            hpEntry.tempHpBefore = tempHpAbsorb.before;
            hpEntry.tempHpAfter = tempHpAbsorb.after;
        }
        // Players at 0 HP are DYING, not dead (5e) — see logDamageApplication:
        // the audio lane voices 'player-down' vs 'monster-death' off this stamp.
        if (target.type === 'player') hpEntry.isPlayer = true;
        addEntry(campaignName, hpEntry).catch((e) => { console.error("[handleNpcSaveDamage] Error:", e); });
    }

    if (target.type === 'player') {
        setRuntimeValue(target.name, 'currentHitPoints', newHp, campaignName);
        if (oldHp > 0 && isDead) {
            setRuntimeValue(target.name, 'deathSaves', [false, false, false], campaignName);
            setRuntimeValue(target.name, 'deathFailures', [false, false, false], campaignName);
        }
    }
}

function buildSavePopupData({ name, formula, rolls, modifier, target, saveResult, saveDc, saveType, dcSuccess, damageType, adjustedTotal, newHp, targetMaxHp, disadvantage, advantage, isCrit, gwfBaseRolls, gwfDisplayRolls, isSoulstitchProtected, primaryFinalDamage, primaryApplyResult }) {
    return {
        type: 'save-damage',
        name,
        formula,
        rolls,
        total: adjustedTotal,
        bonus: 0,
        modifier,
        damageType,
        targetName: target.name,
        targetCurrentHp: newHp,
        // Pre-hit HP: primaryApplyResult.oldHp is exact for single-leg rows; the caller
        // overrides it with the earlier secondary leg's oldHp on dual-damage rows (the
        // secondary applies BEFORE the primary here, unlike saveProcessing's order).
        targetOldHp: primaryApplyResult?.oldHp,
        targetMaxHp,
        saveDc,
        saveType,
        dcSuccess,
        // CLA-321: popup displays the same roll the log records (success forced, damage 0).
        saveResult: isSoulstitchProtected ? { success: true, roll: saveResult.roll, total: saveResult.total, bonus: saveResult.bonus } : saveResult,
        finalDamage: primaryFinalDamage,
        damageApplied: primaryFinalDamage > 0,
        damageReduced: primaryApplyResult?.damageReduced,
        isCrit,
        forcedMode: disadvantage ? 'disadvantage' : (advantage ? 'advantage' : 'normal'),
        gwfApplied: gwfDisplayRolls !== gwfBaseRolls,
        gwfOriginalRolls: gwfDisplayRolls !== gwfBaseRolls ? gwfBaseRolls : null,
        gwfDisplayRolls: gwfDisplayRolls,
    };
}

// fixpass#1214 (S188 — the Counterspell producer-lane stamping, #1211's
// follow-on 1 true-fix): the save-cast row's spell-identity + cast-level faces
// — the two keys the Counterspell resolver reads (MonsterCardModal
// resolveGatedSpellLevel: overchannelSpellLevel > isCantrip > attackName
// lookup). Pre-fix the row stamped NEITHER, so a Counterspell press on a PC
// save cast refused level_corrupt on a level the producer KNEW (the cast
// context carries both — savePath buildSingleTargetSaveContext:
// overchannelSpellLevel = metaCtx.slotLevel || spell.level, the slot level the
// spell was cast at; name = the spell name — threaded like CLA-037 threads
// spellSchool). SRD 5.1 Counterspell resolves "the spell's level" — for an
// upcast that is the SLOT used (a Fireball cast at 5th level is a 5th-level
// spell), so the slot level is the honest face, mirroring the weapon lane's
// stamp (attackPostProcessing LAST_ATTACK_CONTEXT_DEFAULTS) and the sibling
// spell-save producer (damageRollback storeSpellLastAttack stamps
// attackName: spellName). ?? not ||: an authored 0 (cantrip cast level) must
// ride — the #495/#613 honest-null law the sibling saveDc stamp follows; the
// resolver reads the face with != null, so 0 stays distinguishable from the
// honest null absence (which falls to the attackName lookup, never a
// fabricated 0 — the #1211 boundary stays armed). Extracted to a sibling so
// buildSaveLastAttackEntry stays under the complexity ceiling (playbook §5,
// MA-0501 family split model).
function buildCounterspellStampFields({ name, overchannelSpellLevel }) {
    return {
        attackName: name || null,
        overchannelSpellLevel: overchannelSpellLevel ?? null,
    };
}

function buildSaveLastAttackEntry({ attackerName, statusEffects, affectedTargets, target, saveResult, saveType, saveDc, formula, name, damageType, adjustedTotal, isSoulstitchProtected, totalAppliedDamage, spellSchool, overchannelSpellLevel }) {
    const saveOutcome = isSoulstitchProtected ? 'success' : (saveResult.success ? 'success' : 'failure');
    // Census two-leg fix 2026-12-29 (owner ruling): totalAppliedDamage is the
    // lane's COMBINED applied total (both legs' honest resolveAppliedDamage
    // reads summed at the call site — primaryFinalDamage intercept-aware per
    // this lane's #646 stamp law; secondaryFinalDamage, null on a refused
    // secondary leg, folds in addition). This writer stamps the record's ONE
    // canonical applied face for the WHOLE attack. The pre-fix primary-only
    // read undercounted two-leg save-lane riders (absorbed primary + landed
    // secondary stamped 0/false — the 'resolved' gates read a dealt attack as
    // un-dealt).
    const actualDamage = totalAppliedDamage ?? 0;
    return {
        attackerName: attackerName || null,
        targetName: target.name,
        ...buildCounterspellStampFields({ name, overchannelSpellLevel }),
        // CLA-037: spell-origin school stamp threaded from the cast context
        // (savePath buildSingleTargetSaveContext) so the manual Bewitching Magic
        // row gate can ever pass for spell-save lanes.
        spellSchool: normalizeSchool(spellSchool),
        d20: saveResult.roll,
        d20Rolls: saveResult.rawRolls || [saveResult.roll],
        bonus: saveResult.bonus,
        total: saveResult.total,
        rollType: 'attack',
        saveType: saveType || null,
        saveDc: saveDc,
        saveResult: saveOutcome,
        damageFormula: formula || null,
        damageName: name || null,
        damageType: damageType || null,
        rawDamage: adjustedTotal || 0,
        primaryDamage: adjustedTotal || 0,
        primaryDamageType: damageType || null,
        // fixpass#658 (attack-lane stamp law mirrored — the NPC sibling of the
        // useLoggedDiceRollEventHandlers buildSaveAttackDamageFields hunk):
        // this entry OVERWRITES lastAttack after applyDamageToTarget already
        // stamped the PLURAL damageTypes (applyDamage.js buildLastAttackUpdate;
        // handlePlainDamage follows the same law with damageTypes:
        // [damageType]). Without the plural, strict readers — the Thought
        // Shield gate (reactionDamageHandler.js:1050, feature text "whenever
        // a creature deals psychic damage to you"), Energy Redirection (:1251)
        // and damageReductionHandler matchesTrigger — see NO type on a
        // save-based hit and refuse. Canonical shape: the array whose [0] IS
        // the singular stamp (same falsy leg as the `|| null` above);
        // filter(Boolean) drops a missing type to [] — honest, never [null].
        damageTypes: [damageType].filter(Boolean),
        // fixpass#646: the producer's honest null (engine refusal) stamps the
        // #628 site-9 canon — actualDamage 0, damageApplied false. A null here
        // would re-fabricate the RAW claim through the ??-fallback readers
        // (damageRollback/bastionOfLaw/MonsterCardHelpers fall back to
        // primaryDamage+secondaryDamage — the raw roll total — when
        // actualDamage is nullish).
        actualDamage,
        damageApplied: actualDamage > 0,
        statusEffects: statusEffects || null,
        affectedTargets: affectedTargets || [target.name],
        timestamp: Date.now(),
    };
}

function storeSaveLastAttack({ context, campaignName, target, saveResult, saveType, saveDc, formula, name, damageType, adjustedTotal, isSoulstitchProtected, totalAppliedDamage, characterName }) {
    const { attackerName, statusEffects, affectedTargets, spellSchool, overchannelSpellLevel } = context || {};
    if (!attackerName || !target?.name) {
        console.error('[handleNpcSaveDamage] lastAttack missing required fields:', { attackerName, targetName: target?.name, characterName });
    }
    const entry = buildSaveLastAttackEntry({ attackerName, statusEffects, affectedTargets, target, saveResult, saveType, saveDc, formula, name, damageType, adjustedTotal, isSoulstitchProtected, totalAppliedDamage, spellSchool, overchannelSpellLevel });
    setRuntimeValue('campaign', 'lastAttack', entry, campaignName);
}

// CLA-394: Zealous Presence buff (advantage_attacks_and_saves) grants blanket save advantage.
function resolveSaveAdvantage(target, targetSaveModifiers, context, campaignName) {
    return hasSpellOrigin(targetSaveModifiers, context, campaignName) || isCircleOfPowerActive(target.name, campaignName) || hasBuffEffect(target.name, 'advantage_attacks_and_saves', campaignName);
}

function logEvasionRoll({ target, hasOwnEvasion, saveResult, saveType, saveDc, dcSuccess, logEntry }) {
    logEntry({
        type: 'roll',
        characterName: target.name,
        rollType: 'evasion',
        name: hasOwnEvasion ? 'Evasion' : 'Leading Evasion',
        targetName: target.name,
        saveType,
        saveDc,
        saveResult: saveResult.success ? 'success' : 'failure',
        dcSuccess,
        timestamp: Date.now(),
        id: utils.guid(),
    });
}

function writeNpcDamageOutcome({ target, primaryApplyResult, secondaryResult, secondaryFinalDamage, damageType, primaryFinalDamage, campaignName, sourceName }) {
    const totalDamageDealt = (primaryApplyResult?.finalDamage ?? 0) + secondaryFinalDamage;
    const newHp = primaryApplyResult?.newHp ?? target.currentHp;
    // The secondary applies BEFORE the primary here — merge frames in apply order.
    const tempHpAbsorb = mergeTempHpAbsorb([secondaryResult?.tempHpAbsorb, primaryApplyResult?.tempHpAbsorb]);
    const hpLost = totalDamageDealt - (tempHpAbsorb ? tempHpAbsorb.absorbed : 0);
    const oldHp = newHp + hpLost;
    const isDead = newHp <= 0;
    const maxHp = target.type === 'player'
        ? (getRuntimeValue(target.name, 'hitPoints') ?? newHp)
        : target.maxHp;
    const threshold = getHpThreshold({ oldHp, newHp, maxHp });

    // fixpass#646 (consumer-side follow-through of the producer fix, mirroring
    // #628 site 8's landed gate in handlePlainDamage.buildDamageBreakdown): on
    // a primary-leg REFUSAL (primaryFinalDamage null — the leg was never
    // processed) the breakdown claims NO entry: the renderer draws one
    // damage-type chip per entry, so a refusal chip would print a damage type
    // (and a null amount) that never landed. Reachable on the mixed face —
    // secondary applied + primary refused (per-leg raw admission, e.g. a
    // negative primary raw).
    const damageBreakdown = primaryFinalDamage != null
        ? buildDamageBreakdownEntries(primaryApplyResult, damageType, primaryFinalDamage)
        : [];
    // fixpass#652: the secondary leg's mirror of the primary gate above — a
    // REFUSED secondary (finalDamage null — the leg was never processed) claims
    // NO breakdown chip: the renderer draws one damage-type chip per entry, so
    // a refusal chip would print a damage type (and a null amount) that never
    // landed. Reachable on the mixed face — secondary refused + primary applied.
    if (secondaryResult && secondaryResult.finalDamage != null) {
        damageBreakdown.push(...buildDamageBreakdownEntries(secondaryResult, secondaryResult.damageType, secondaryResult.finalDamage));
    }

    writeDamageResults({ campaignName, target, totalDamageDealt, hpLost, oldHp, newHp, isDead, maxHp, threshold, damageBreakdown, tempHpAbsorb, sourceName });
    return { newHp };
}

// Roll the target's save and derive evasion/potent-cantrip damage, in the
// original read/log order (evasion log fires mid-block, before damage adjust).
function rollTargetSaveDamage({ context, target, characters, combatSummary, campaignName, characterName, disadvantage, saveType, saveDc, dcSuccess, adjustedTotal, logEntry }) {
    const isSoulstitchProtected = hasSoulstitchProtection(target.name, characterName, campaignName);
    const targetCharacter = (characters || []).find(c => utils.getName(c.name) === target.name);
    const advantage = resolveSaveAdvantage(target, resolveSaveModifiers(characters, target.name), context, campaignName);
    const saveResult = rollSaveForCreature(target, saveType, saveDc, disadvantage, advantage);
    const normalizedSaveType = normalizeSaveType(saveType);
    const targetConditions = getRuntimeValue(target.name, 'activeConditions', campaignName) || [];
    const { hasOwnEvasion, hasEvasion } = computeEvasionFlags({ target, targetCharacter, characters, targetConditions, normalizedSaveType, dcSuccess, campaignName });
    let finalDamage = isSoulstitchProtected ? 0 : computeDamageAfterEvasion(adjustedTotal, saveResult.success, dcSuccess, hasEvasion);

    if (hasEvasion) {
        logEvasionRoll({ target, hasOwnEvasion, saveResult, saveType, saveDc, dcSuccess, logEntry });
    }

    const isCantripFlag = context?.isCantrip || false;
    const hasPotentFlag = hasPotentCantrip(context?.playerStats);
    finalDamage = applyPotentCantripHalfDamage(finalDamage, { isSoulstitchProtected, hasPotentFlag, isCantripFlag, saveSuccess: saveResult.success, dcSuccess, adjustedTotal });
    maybeGrantBlessedStrikesOnFailedSave(context, { isSoulstitchProtected, isCantripFlag, saveSuccess: saveResult.success, dcSuccess, combatSummary, campaignName, characterName });
    return { targetCharacter, saveResult, advantage, finalDamage, isCantripFlag, hasPotentFlag, isSoulstitchProtected };
}

async function runNpcSaveDamageTail({ context, name, modifier, rolls, total, combatSummary, target, characters, campaignName, characterName, saveType, saveDc, dcSuccess, damageType, adjustedTotal, formula, displayRolls, gwfBaseRolls, gwfDisplayRolls, hasPotentFlag, isCantripFlag, setPopupHtml, logEntry }) {
    handleOverchannelSelfDamage(characterName, campaignName, context, logEntry, characters);

    // CLA-321: Soulstitch protection lasts only for the cast that wrote the stamp.
    if (context?.soulstitchCast) {
        clearSoulstitchStamp(characterName, campaignName);
    }

    if (context?.metamagicTwinTarget) {
        await handleTwinSaveTarget({ context, combatSummary, target, campaignName, characterName, characters, saveType, saveDc, dcSuccess, damageType, adjustedTotal, formula, displayRolls, gwfBaseRolls, gwfDisplayRolls, hasPotentFlag, isCantripFlag, setPopupHtml, logEntry, name, modifier });
    }

    if (context?.multiTarget) {
        await handleMultiSaveTarget({ context, combatSummary, target, campaignName, characterName, characters, saveType, saveDc, dcSuccess, damageType, adjustedTotal, total, formula, rolls, displayRolls, gwfBaseRolls, gwfDisplayRolls, hasPotentFlag, isCantripFlag, setPopupHtml, logEntry, name, modifier });
    }
}

export function createNpcSaveDamageHandler(deps) {
    const { characterName, campaignName, characters, setPopupHtml, logEntry } = deps;

    return async function handleNpcSaveDamage({ name, formula, total, rolls, modifier, context, adjustedTotal, combatSummary, displayRolls, gwfBaseRolls, gwfDisplayRolls }) {
        const { saveDc, saveType, dcSuccess, damageType } = context || {};
        const playerStats = context?.playerStats;
        const target = findTargetByContext(combatSummary, context);
        if (!target) return;
        const targetMaxHp = resolveTargetMaxHp(target);

        const disadvantage = await resolveSaveDisadvantage({
            targetName: target.name,
            campaignName,
            damageType,
            attackerName: characterName,
            attackerStats: playerStats,
            forceDisadvantage: Boolean(context?.metamagicHeighten),
            consumeTargetEffect: true,
            saveType,
        });
        const { targetCharacter, saveResult, advantage, finalDamage, isCantripFlag, hasPotentFlag, isSoulstitchProtected } = rollTargetSaveDamage({
            context, target, characters, combatSummary, campaignName, characterName, disadvantage, saveType, saveDc, dcSuccess, adjustedTotal, logEntry,
        });
        const ignoreResistance = playerStats ? hasIgnoreResistance(playerStats, damageType) : false;

        const { secondaryResult, secondaryFinalDamage, secondaryOldHp } = await rollAndApplySecondarySaveDamage({
            context, combatSummary, target, saveResult, advantage, isSoulstitchProtected, hasPotentFlag, isCantripFlag, characters, campaignName, characterName, name,
        });

        const primaryApplyResult = secondaryFinalDamage > 0
          ? await applyDamageToTarget(combatSummary, target.name, finalDamage, [damageType], { campaignName, characters: characters, ignoreResistance: ignoreResistance, attackerName: characterName, suppressHpLog: true, ...{ concentrationTotalDamage: finalDamage + secondaryFinalDamage } })
          : await applyDamageToTarget(combatSummary, target.name, finalDamage, [damageType], { campaignName, characters: characters, ignoreResistance: ignoreResistance, attackerName: characterName, suppressHpLog: true });

        applyPostSaveDamageEffects(primaryApplyResult, characterName, campaignName, formula);

        const isCrit = Boolean(context?.isAutoCrit);
        // fixpass#646 (??-face sweep, #613 honest-null contract): the old
        // `primaryApplyResult?.finalDamage ?? finalDamage` claimed the RAW
        // pre-application total on an engine REFUSAL (null applyResult — no
        // board / target not on board / corrupt-HP leg) or on an INTERCEPTED
        // row (which carries damageDealt, never finalDamage) — refusal
        // indistinguishable from a resolved hit in the popup's
        // finalDamage/damageApplied:>0 feed and in lastAttack's actualDamage.
        // The honest read (resolveAppliedDamage — the #628 sibling-lane canon):
        // null on refusal, damageDealt on intercept, the applied number
        // (a resolved 0 stays the number 0) otherwise.
        const primaryFinalDamage = resolveAppliedDamage(primaryApplyResult, primaryApplyResult?.intercepted);
        const logEntryData = buildSaveLogData({ characterName, name, modifier, formula, target, saveResult, saveDc, saveType, damageType, adjustedTotal, displayRolls, gwfBaseRolls, gwfDisplayRolls, isCrit, disadvantage, isSoulstitchProtected, primaryFinalDamage });
        assignSecondaryFields(logEntryData, secondaryResult, SECONDARY_LOG_SUFFIXES);
        logEntry(logEntryData);

        // Source mirrors the applyDamageToTarget attribution above.
        const { newHp } = writeNpcDamageOutcome({ target, primaryApplyResult, secondaryResult, secondaryFinalDamage, damageType, primaryFinalDamage, campaignName, sourceName: characterName });

        await applyNpcFailedSaveLegs({ saveResult, context, target, targetCharacter, combatSummary, characterName, campaignName, name });

        await triggerViciousMockeryOnFailedSave(saveResult, context, target, campaignName, saveDc);

        const popupData = buildSavePopupData({ name, formula, rolls, modifier, target, saveResult, saveDc, saveType, dcSuccess, damageType, adjustedTotal, newHp, targetMaxHp, disadvantage, advantage, isCrit, gwfBaseRolls, gwfDisplayRolls, isSoulstitchProtected, primaryFinalDamage, primaryApplyResult });
        // Dual-damage rows: the secondary leg applied BEFORE the primary, so the true
        // pre-hit HP for the popup's transition is the secondary leg's oldHp.
        if (secondaryResult) popupData.targetOldHp = secondaryOldHp ?? popupData.targetOldHp;
        assignSecondaryFields(popupData, secondaryResult, SECONDARY_POPUP_SUFFIXES);

        // Census two-leg fix 2026-12-29 (owner ruling — fleet shared-record
        // semantics): the record's ONE canonical applied face stamps the
        // COMBINED total — both legs' honest resolveAppliedDamage reads
        // (primaryFinalDamage intercept-aware per the #646 stamp law above;
        // secondaryFinalDamage, null on a refused secondary leg — folds in
        // addition), never the primary-only read. A two-leg save-lane attack
        // whose primary leg is absorbed but whose secondary lands now reads
        // as damage-dealt on the fleet faces (findLastAttack totalDamage /
        // the monsterJinx-GuardianProtection-RedirectAttack 'resolved' gates /
        // the portent + reactionBonus undo heals / rollbackDamage / SHD).
        storeSaveLastAttack({ context, campaignName, target, saveResult, saveType, saveDc, formula, name, damageType, adjustedTotal, isSoulstitchProtected, totalAppliedDamage: (primaryFinalDamage ?? 0) + (secondaryFinalDamage ?? 0), characterName });

        setPopupHtml(popupData);

        await runNpcSaveDamageTail({ context, name, modifier, rolls, total, combatSummary, target, characters, campaignName, characterName, saveType, saveDc, dcSuccess, damageType, adjustedTotal, formula, displayRolls, gwfBaseRolls, gwfDisplayRolls, hasPotentFlag, isCantripFlag, setPopupHtml, logEntry });
    };
}
