import { computeDamageAfterSave, applyDamageToTarget } from '../../../services/rules/combat/applyDamage.js';
import { getRuntimeValue } from '../../runtime/useRuntimeState.js';
import { getAllyList } from '../../useAllySelection.js';
import { hasIgnoreResistance, evaluateAutoExpression } from '../../../services/combat/automation/automationService.js';
import { endInvisibilityOnHostileAction } from '../../../services/rules/features/invisibilityService.js';
import { getCoronaSaveDisadvantage } from '../../../services/combat/auras/coronaAuraUtils.js';
import { getElderChampionSaveDisadvantage } from '../../../services/combat/auras/elderChampionAuraUtils.js';
import { sendSavePrompt } from '../../../services/combat/conditions/savePromptService.js';
import { computeConditionEffects } from '../../../services/combat/conditions/conditionEffects.js';
import { isCircleOfPowerActive } from '../../../services/automation/handlers/buffs/circleOfPowerHandler.js';
import { hasBuffEffect } from '../../../services/automation/common/buffToggle.js';
// LANE GZ (GX4=C 2026-11-30): shared see-invisible/truesight predicate.
import { buffGrantsSeeInvisible } from '../../../services/combat/buffs/sightBuffs.js';
import { registerPendingSavePrompt } from '../../../services/combat/auras/pendingSaveRegistry.js';
import { registerPendingPopupSetter } from '../../../services/combat/auras/pendingPopupRegistry.js';
import utils from '../../../services/ui/utils.js';
import { getCombatSummary } from '../../../services/encounters/combatData.js';
import { getHolyAuraTargets } from '../../../services/automation/handlers/buffs/holyAuraHandler.js';
import { handleOverchannelSelfDamage } from './handleOverchannelSelfDamage.js';
import { findTargetByContext, resolveAppliedDamage } from './damageHandlerUtils.js';
import { abilitySaveDisadvantageActive } from '../../../services/combat/conditions/targetEffectDefinitions.js';

function computeIndomitableMax(level) {
    return level >= 17 ? 3 : level >= 13 ? 2 : 1;
}

function resolveAutoRerolls({ targetConditionEffects, targetChar, fanaticalFocusUsed, indomitableUses, indomitableMax }) {
    let autoRerollForSaves = targetConditionEffects.autoRerollForSaves;
    // Never disable the Halfling Lucky trait (roll_equals_1 is unlimited/passive;
    // these kill-switches belong to the once-per-rest reroll features).
    const isHalflingLuckyReroll = targetConditionEffects.autoRerollCondition === 'roll_equals_1';
    if (fanaticalFocusUsed && autoRerollForSaves && !isHalflingLuckyReroll) {
        autoRerollForSaves = false;
    }
    if (indomitableUses >= indomitableMax && autoRerollForSaves && !isHalflingLuckyReroll) {
        autoRerollForSaves = false;
    }
    let autoRerollBonus = targetConditionEffects.autoRerollBonus;
    if (autoRerollBonus && targetChar?.computedStats) {
        autoRerollBonus = evaluateAutoExpression(autoRerollBonus, targetChar.computedStats);
    }
    return { autoRerollForSaves, autoRerollBonus };
}

// Shared auto-success save leg for Careful Spell and Contact Patron: the save is
// forced to succeed, damage reduced per dcSuccess, and a popup is shown without
// prompting the player.
async function applyForcedSuccessSave({ context, combatSummary, target, characters, campaignName, characterName, name, formula, modifier, adjustedTotal, displayRolls, saveDc, saveType, dcSuccess, damageType, targetMaxHp, gwfBaseRolls, gwfDisplayRolls, setPopupHtml, logEntry, note, popupFlag }) {
    const autoSuccessDamage = computeDamageAfterSave(adjustedTotal, true, dcSuccess);
    const ignoreResistance = (context?.playerStats && hasIgnoreResistance(context.playerStats, damageType)) || false;

    logEntry({
        type: 'roll',
        characterName,
        rollType: 'save-damage',
        name,
        formula,
        rolls: displayRolls,
        total: adjustedTotal,
        modifier,
        damageType,
        targetName: target.name,
        saveType,
        saveDc,
        saveResult: 'success',
        saveRoll: 20,
        saveBonus: 0,
        finalDamage: null,
        note,
        gwfApplied: gwfDisplayRolls !== gwfBaseRolls,
        gwfOriginalRolls: gwfDisplayRolls !== gwfBaseRolls ? gwfBaseRolls : null,
        gwfDisplayRolls: gwfDisplayRolls,
    });

    const applyResult = await applyDamageToTarget(combatSummary, target.name, autoSuccessDamage, [damageType], { campaignName, characters: characters, ignoreResistance: ignoreResistance, attackerName: characterName, suppressHpLog: false, ...{ isSpellDamage: true } });

    // fixpass#652 (popup raw/constant face, #613 honest-null contract — the
    // forced-success sibling of #646's landed primary-leg fixes): the save is
    // FORCED to succeed here, but the APPLY is a full engine apply —
    // resistance/immunity shrink it, a zero-HP interceptor owns damageDealt
    // instead of finalDamage, and a corrupt-HP/unusable-raw leg REFUSES (null).
    // The old stamps claimed the PRE-APPLY input (`finalDamage:
    // autoSuccessDamage`) under a CONSTANT `damageApplied: true` (and a
    // constant `damageReduced: false`) — a refusal or a reduced hit rendered a
    // damage verdict the engine never made; the happy-path pins masked the
    // divergence by mocking finalDamage === autoSuccessDamage. Honest shape:
    // the resolveAppliedDamage contract + the >0 engine-processed gate + the
    // engine's own damageReduced (the family canon — both sibling lanes stamp
    // applyResult's fields, never constants/raws).
    const appliedDamage = resolveAppliedDamage(applyResult, applyResult?.intercepted);

    // fixpass#671 (INTERCEPT-BLIND census site 1): the old raw gate
    // `applyResult.finalDamage > 0` read the DECOY `finalDamage: 0` the
    // interceptors stamp onto an INTERCEPTED row (applyDamage.js:852 — the
    // applied amount rides damageDealt on EVERY intercept row; Relentless
    // Rage carries NO finalDamage key), so the invisibility break under-claimed
    // on a forced-success hit a zero-HP interceptor had already absorbed (the
    // target lane is player-only — :312 guard — so every interceptor is
    // reachable here). One honest read feeds the gate AND the popup below
    // (#667/#669 template — derive once, never two readings of one result).
    if (appliedDamage > 0) {
        endInvisibilityOnHostileAction(characterName, campaignName);
    }
    setPopupHtml({
        type: 'save-damage',
        name,
        formula,
        rolls: displayRolls,
        total: autoSuccessDamage,
        bonus: 0,
        modifier,
        damageType,
        targetName: target.name,
        targetCurrentHp: applyResult?.newHp,
        targetOldHp: applyResult?.oldHp,
        targetMaxHp,
        saveDc,
        saveType,
        dcSuccess,
        saveResult: { success: true, roll: 20, total: saveDc, bonus: 0 },
        finalDamage: appliedDamage,
        damageApplied: appliedDamage > 0,
        damageReduced: applyResult?.damageReduced,
        [popupFlag]: true,
        gwfApplied: gwfDisplayRolls !== gwfBaseRolls,
        gwfOriginalRolls: gwfDisplayRolls !== gwfBaseRolls ? gwfBaseRolls : null,
    });
    return true;
}

// #52 family (Class-C — the fixpass#897 Contact Patron template): the Careful
// Spell forced-success lane, extracted BEHAVIOR-PRESERVING as the complexity-
// ratchet offset (the applyDamage.js buildDamageResult / handleNpcSaveDamage
// applyStagedPetrifyNpcLeg family-split precedent — playbook §5; the handler's
// ceiling is 15 and the inline guard pushed it to 16). The lane used to
// forward deps.characters UNGUARDED — if a mount omits options.characters
// (useLoggedDiceRoll.js:15 destructures it from the mount options), the
// engine's player branch (findPlayerStatsForTarget, applyDamage.js:1467 →
// :1360 `characters.find`) TypeErrors on undefined — the identical crash face
// #897 closed for Contact Patron (the hunk directly in the handler below,
// deliberately left inline and untouched). Validate-first, #897's exact
// shape: refuse loudly, zero writes, no engine call, never a fabricated list
// or a silent default. The truthy return stops the lane — a falsy return
// would fall through the wrapper to plainDamageHandler (unadjudicated damage,
// a write). The ally bail-out keeps the handler's pinned undefined return
// (early-paths: a careful spell on a non-ally falls through to plain damage).
async function applyCarefulSpellForcedSuccess({ context, combatSummary, target, characters, campaignName, characterName, name, formula, modifier, adjustedTotal, displayRolls, saveDc, saveType, dcSuccess, damageType, targetMaxHp, gwfBaseRolls, gwfDisplayRolls, setPopupHtml, logEntry }) {
    const allyList = getAllyList(characterName);
    if (!allyList.includes(target.name)) return undefined;
    if (!Array.isArray(characters) || characters.length === 0) {
        console.error(`[handlePlayerSaveDamage] Careful Spell forced-success REFUSED for ${characterName} — no character list to resolve ${target.name}'s stats against (the engine's player branch requires the party list): zero writes, no damage applied.`);
        return true;
    }
    return await applyForcedSuccessSave({ context, combatSummary, target, characters, campaignName, characterName, name, formula, modifier, adjustedTotal, displayRolls, saveDc, saveType, dcSuccess, damageType, targetMaxHp, gwfBaseRolls, gwfDisplayRolls, setPopupHtml, logEntry, note: 'careful_spell_damage_roll_before_apply', popupFlag: 'carefulSpell' });
}

async function resolvePlayerSaveDisadvantage({ context, target, campaignName, characterName, targetEffects, saveType }) {
    // CLA-063: awaited — the util is async; un-awaited it was always undefined.
    // 2026-11-04 range fix: no skipRangeCheck — the util measures the 60 ft
    // aura when both tokens are positioned on the active map, gridless-lenient
    // otherwise.
    const coronaDisadvantage = (await getCoronaSaveDisadvantage({
        targetName: target.name,
        campaignName,
        damageType: context?.damageType,
    })).disadvantage || false;
    const elderChampionDisadvantage = await getElderChampionSaveDisadvantage({
        attackerName: characterName,
        attackerStats: context?.playerStats,
        targetName: target.name,
    });
    const hasRiderSaveDisadvantage = targetEffects.some(te => te.effect === 'disadvantage_on_next_save');
    // MA-1352: ability-scoped ability_save_disadvantage te (MA-0016 hit-clause
    // producer) — disadvantage only on saves of the te's chosen ability.
    const hasAbilitySaveDisadvantage = abilitySaveDisadvantageActive(targetEffects, target.name, saveType);
    return (context?.metamagicHeighten || false) || coronaDisadvantage || elderChampionDisadvantage.disadvantage || hasRiderSaveDisadvantage || hasAbilitySaveDisadvantage;
}

function computePlayerSaveAdvantage({ targetConditionEffects, saveType, target, campaignName }) {
    // CLA-394: Zealous Presence buff (advantage_attacks_and_saves) grants blanket save advantage.
    // Owner ruling #20(d) (2026-12-20): the Death Ward disjunct is REMOVED — Death
    // Ward grants NO save advantage in either edition (its true lane is the
    // 0-HP intercept, deathWardService — modeled correctly there); the prompt
    // lane's advantage OR had no book basis.
    return !!(targetConditionEffects.saveAdvantageCount > 0 ||
        (targetConditionEffects.saveAdvantageAbilities && targetConditionEffects.saveAdvantageAbilities.includes((saveType || '').substring(0, 3).toUpperCase())) ||
        isCircleOfPowerActive(target.name, campaignName) ||
        hasBuffEffect(target.name, 'advantage_attacks_and_saves', campaignName));
}

// MA-0298: combo attack+save crit — the attack popup's crit flag rides the
// pending prompt so computeSecondaryRoll doubles the secondary dice via the
// SAME rollExpressionDoubled consumer plain attacks use (the primary total
// arrives pre-doubled from autoDamageRoll). Plus the Soul Tome trap arms —
// consumed at the save-result fail seam. Byte-inert for every other row.
function comboCritAndTrapArms(context) {
    return {
        isAutoCrit: context?.isAutoCrit || false,
        saveConditions: context?.saveConditions || null,
        soulTomeTrap: context?.soulTomeTrap || null,
        repeatSave: context?.repeatSave || null,
        // MA-0367: Infernal Wound arm rides the pending prompt to the
        // save-result fail seam. Byte-inert null elsewhere.
        infernalWound: context?.infernalWound || null,
    };
}

function buildPendingData({ context, target, campaignName, characterName, setPopupHtml, name, formula, modifier, rolls, adjustedTotal, saveDc, saveType, dcSuccess, damageType, saveDisadvantage }) {
    const { attackerName, isCantrip, overchannelActive, overchannelUseCount, overchannelSpellLevel, statusEffects, playerStats, viciousMockerySpell, viciousMockeryMapName, autoDamageSecondaryFormula, autoDamageSecondaryName, autoDamageSecondaryDamageType } = context || {};
    return {
        targetName: target.name, rawDamage: adjustedTotal, saveDc, saveType, dcSuccess,
        damageType, attackerName: attackerName || characterName, name, formula, modifier, rolls, campaignName, setPopupHtml,
        metamagicHeighten: saveDisadvantage,
        isCantrip: isCantrip || false,
        overchannelActive: overchannelActive || false,
        overchannelUseCount: overchannelUseCount || 0,
        overchannelSpellLevel: overchannelSpellLevel || 1,
        statusEffects: statusEffects || [],
        playerStats,
        // CLA-377: Vicious Mockery disadvantage gated on the resolved save outcome.
        viciousMockerySpell: viciousMockerySpell || null,
        viciousMockeryMapName: viciousMockeryMapName || null,
        autoDamageSecondaryFormula: autoDamageSecondaryFormula || null,
        autoDamageSecondaryName: autoDamageSecondaryName || null,
        autoDamageSecondaryDamageType: autoDamageSecondaryDamageType || null,
        ...comboCritAndTrapArms(context),
        // CLA-324: this seam is player-cast save-spell damage — spell-origin.
        isSpellDamage: true,
    };
}

function hasBuffMatching(targetBuffs, predicate) {
    return Array.isArray(targetBuffs) && targetBuffs.some(predicate);
}

// Gather all target-side condition/buff/reroll state for a player save, in the
// original read order (runtime-store reads must stay in sequence).
function resolveTargetSaveContext({ charactersRef, campaignName, target, attackerName, characterName }) {
    const targetChar = (charactersRef.current || []).find(c => c.name === target.name);
    const targetConditions = getRuntimeValue(target.name, 'activeConditions', campaignName) || [];
    const computedStats = targetChar?.computedStats;
    const targetSaveModifiers = computedStats?.saveModifiers || [];
    const targetEffects = (getRuntimeValue('campaign', 'targetEffects') || []).filter(te => te.target === target.name);
    const targetBuffs = getRuntimeValue(target.name, 'activeBuffs', campaignName) || [];
    const isRaging = hasBuffMatching(targetBuffs, b => b.damageBonusExpression);
    const shapeShiftActive = hasBuffMatching(targetBuffs, b => b.effect === 'shape_shift');
    // LANE GZ: truesight (True Seeing) subsumes See Invisibility — shared
    // predicate in combat/buffs/sightBuffs.buffGrantsSeeInvisible.
    const seeInvisibilityActive = hasBuffMatching(targetBuffs, buffGrantsSeeInvisible);
    const isLivingLegendActive = getRuntimeValue(target.name, 'livingLegendActive', campaignName) === true;
    const isElderChampionActive = getRuntimeValue(target.name, 'elderChampionActive', campaignName) === true;
    const effectiveAttackerName = attackerName || characterName;
    const isElderChampionAttackerActive = effectiveAttackerName !== target.name && getRuntimeValue(effectiveAttackerName, 'elderChampionActive', campaignName) === true;
    const holyAuraTargets = getHolyAuraTargets(target.name, campaignName);
    const isProtectionFromPoisonActive = hasBuffMatching(targetBuffs, b => b.name === 'Protection from Poison' && b.effect === 'protection_from_poison');
    const combatContext = getCombatSummary(campaignName);
    const targetConditionEffects = computeConditionEffects({
        conditions: targetConditions,
        saveModifiers: targetSaveModifiers,
        targetEffects,
        isRaging,
        shapeShiftActive,
        combatContext,
        seeInvisibilityActive,
        attackerName: target.name,
        isLivingLegendActive,
        isElderChampionActive,
        isElderChampionAttackerActive,
        holyAuraTargets,
        isProtectionFromPoisonActive,
        // CLA-364: was hardcoded false — holder save-prompt rolls never got
        // the Trance of Order d20-floor-10 leg. Read the real runtime flag
        // (mirrors CharSheet.conditionEffects.js:93 / automationModifiers
        // trance_of_order_active gate; consumed via d20Floor10 downstream).
        isTranceOfOrderActive: getRuntimeValue(target.name, 'tranceOfOrderActive', campaignName) === true,
    });
    const fanaticalFocusUsed = getRuntimeValue(target.name, 'fanaticalFocusUsed', campaignName);
    const indomitableUses = Number(getRuntimeValue(target.name, 'indomitableUses', campaignName) ?? 0);
    const indomitableMax = computeIndomitableMax(computedStats?.level || 0);
    const { autoRerollForSaves, autoRerollBonus } = resolveAutoRerolls({ targetConditionEffects, targetChar, fanaticalFocusUsed, indomitableUses, indomitableMax });
    return { targetEffects, targetConditionEffects, autoRerollForSaves, autoRerollBonus };
}

function hasContactPatronAutoSave(context) {
    return (context?.playerStats?.automation?.passives || []).some(
        p => p.type === 'passive_rule' && p.effect === 'contact_patron_auto_save'
    );
}

function buildSavePromptLogData({ characterName, name, formula, modifier, displayRolls, adjustedTotal, damageType, target, saveType, saveDc, dcSuccess, context, gwfBaseRolls, gwfDisplayRolls }) {
    return {
        type: 'roll',
        characterName,
        rollType: 'save-prompt',
        name,
        formula,
        rolls: displayRolls,
        total: adjustedTotal,
        modifier,
        bonus: modifier,
        damageType,
        targetName: target.name,
        saveType,
        saveDc,
        dcSuccess,
        forcedMode: context?.metamagicHeighten ? 'disadvantage' : 'normal',
        gwfApplied: gwfDisplayRolls !== gwfBaseRolls,
        gwfOriginalRolls: gwfDisplayRolls !== gwfBaseRolls ? gwfBaseRolls : null,
    };
}

function buildWaitingSavePopupData({ name, formula, rolls, modifier, adjustedTotal, damageType, target, saveType, saveDc, dcSuccess, promptId, attackerName, characterName, gwfBaseRolls, gwfDisplayRolls, autoRerollForSaves, autoRerollBonus, autoRerollCondition }) {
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
        saveDc,
        saveType,
        dcSuccess,
        waitingForPlayerSave: true,
        promptId,
        rawDamage: adjustedTotal,
        attackerName: attackerName || characterName,
        gwfApplied: gwfDisplayRolls !== gwfBaseRolls,
        gwfOriginalRolls: gwfDisplayRolls !== gwfBaseRolls ? gwfBaseRolls : null,
        autoReroll: autoRerollForSaves,
        autoRerollBonus: autoRerollBonus,
        autoRerollCondition,
    };
}

export function createPlayerSaveDamageHandler(deps) {
    const { characterName, campaignName, characters, charactersRef, setPopupHtml, logEntry, pendingSaves } = deps;

    return async function handlePlayerSaveDamage({ name, formula, total: _total, rolls, modifier, context, adjustedTotal, combatSummary, displayRolls, gwfBaseRolls, gwfDisplayRolls }) {
        const { saveDc, saveType, dcSuccess, damageType, attackerName } = context || {};
        const target = findTargetByContext(combatSummary, context);
        if (!target || target.type !== 'player') return;
        const targetMaxHp = getRuntimeValue(target.name, 'hitPoints') ?? 0;

        const { targetEffects, targetConditionEffects, autoRerollForSaves, autoRerollBonus } = resolveTargetSaveContext({ charactersRef, campaignName, target, attackerName, characterName });

        if (context?.metamagicCareful) {
            // #52 family (Class-C — the #897 Contact Patron template): the lane
            // (ally gate + validate-first guard + forced-success apply) lives in
            // applyCarefulSpellForcedSuccess above — the complexity-ratchet
            // extraction; the guard mirrors #897's hunk below exactly.
            return await applyCarefulSpellForcedSuccess({ context, combatSummary, target, characters, campaignName, characterName, name, formula, modifier, adjustedTotal, displayRolls, saveDc, saveType, dcSuccess, damageType, targetMaxHp, gwfBaseRolls, gwfDisplayRolls, setPopupHtml, logEntry });
        }

        if (hasContactPatronAutoSave(context) && name === 'Contact Other Plane' && target.name === characterName) {
            // #52 (owner-adjudicated — Class-A no-fallback shape): the engine's
            // player branch resolves the target's stats from the party list
            // (applyDamageToTarget → findPlayerStatsForTarget); a null/empty
            // list there is a TypeError crash, not a silent no-op — this lane
            // used to hardcode `characters: null` into it (masked in tests by
            // the engine mock). Forward the real deps list — the Careful Spell
            // sibling's dispatch shape — and refuse loudly if even THAT is
            // absent: zero writes, no engine call, never a fabricated list or
            // a silent default. The truthy return stops the lane (a falsy
            // return would fall through to plainDamageHandler — unadjudicated
            // damage, a write).
            if (!Array.isArray(characters) || characters.length === 0) {
                console.error(`[handlePlayerSaveDamage] Contact Patron forced-success REFUSED for ${characterName} — no character list to resolve ${target.name}'s stats against (the engine's player branch requires the party list): zero writes, no damage applied.`);
                return true;
            }
            return await applyForcedSuccessSave({ context, combatSummary, target, characters, campaignName, characterName, name, formula, modifier, adjustedTotal, displayRolls, saveDc, saveType, dcSuccess, damageType, targetMaxHp, gwfBaseRolls, gwfDisplayRolls, setPopupHtml, logEntry, note: 'contact_patron_damage_roll_before_apply', popupFlag: 'contactPatron' });
        }

        const promptId = utils.guid();
        const saveDisadvantage = await resolvePlayerSaveDisadvantage({ context, target, campaignName, characterName, targetEffects, saveType });
        const saveAdvantage = computePlayerSaveAdvantage({ targetConditionEffects, saveType, target, campaignName });

        const pendingData = buildPendingData({ context, target, campaignName, characterName, setPopupHtml, name, formula, modifier, rolls, adjustedTotal, saveDc, saveType, dcSuccess, damageType, saveDisadvantage });
        pendingSaves[promptId] = pendingData;
        registerPendingSavePrompt(promptId, pendingData);
        registerPendingPopupSetter(promptId, setPopupHtml);

        sendSavePrompt(campaignName, {
            promptId,
            targetName: target.name,
            saveType,
            saveDc,
            dcSuccess,
            damageFormula: formula,
            damageType,
            sourceName: name,
            sourceAttackerName: attackerName || characterName,
            rawDamage: adjustedTotal,
            disadvantage: saveDisadvantage,
            advantage: saveAdvantage,
            // CLA-324: player-cast save spell — spell-origin marker.
            isSpellDamage: true,
        });

        logEntry(buildSavePromptLogData({ characterName, name, formula, modifier, displayRolls, adjustedTotal, damageType, target, saveType, saveDc, dcSuccess, context, gwfBaseRolls, gwfDisplayRolls }));

        setPopupHtml(buildWaitingSavePopupData({ name, formula, rolls, modifier, adjustedTotal, damageType, target, saveType, saveDc, dcSuccess, promptId, attackerName, characterName, gwfBaseRolls, gwfDisplayRolls, autoRerollForSaves, autoRerollBonus, autoRerollCondition: targetConditionEffects.autoRerollCondition }));

        handleOverchannelSelfDamage(characterName, campaignName, context, logEntry, characters);

        return true;
    };
}
