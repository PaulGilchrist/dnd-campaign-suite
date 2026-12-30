import { addExpiration } from '../../services/rules/effects/expirations.js';
import { rollExpression, rollExpressionDoubled } from '../../services/dice/diceRoller.js';
import { getCombatSummary } from '../../services/encounters/combatData.js';
import { getRuntimeValue, setRuntimeValue } from '../runtime/useRuntimeState.js';
import {
  computeDamageAfterEvasion,
  applyDamageToTarget,
  normalizeSaveType,
} from '../../services/rules/combat/applyDamage.js';
import { hasIgnoreResistance, playerIsImmuneToCondition } from '../../services/combat/automation/automationService.js';
import { getAuraConditionImmunities, auraCoversCondition, logAuraConditionImmunity } from '../../services/combat/auras/auraConditionImmunity.js';
import { stripSummonedFromCombatSummary } from '../../services/combat/summons/summonedCreatureService.js';
import { resolveCreatureType } from '../../services/combat/creatureTypeResolver.js';
import { addEntry } from '../../services/ui/logService.js';
import { endInvisibilityOnHostileAction } from '../../services/rules/features/invisibilityService.js';
import { hasSoulstitchProtection } from './loggedDiceRollUtils.js';
import utils from '../../services/ui/utils.js';
import { getPendingPopupSetter } from '../../services/combat/auras/pendingPopupRegistry.js';
import { getPendingSavePrompt } from '../../services/combat/auras/pendingSaveRegistry.js';
import storage from '../../services/ui/storage.js';
import { isCircleOfPowerActive } from '../../services/automation/handlers/buffs/circleOfPowerHandler.js';
import { isLeadingEvasionSelected } from '../../services/rules/combat/evasionUtils.js';
import { cleanupConcentrationEffects } from '../../services/combat/concentration/concentrationService.js';
import { isResilientSphereActive } from '../../services/combat/automation/automationPassives.js';
import { triggerViciousMockeryForGeneric } from '../../services/rules/features/viciousMockeryService.js';
import { getHpThreshold, assignSecondaryFields, buildDamageBreakdownEntries, resolveAppliedDamage, mergeTempHpAbsorb } from './handlers/damageHandlerUtils.js';
import { grantSoulTomeTrap } from '../../services/rules/features/soulTomeTrapService.js';
import { grantInfernalWound } from '../../services/rules/features/infernalWoundService.js';
import { setSavePromptBucket } from '../../services/automation/common/savePrompt.js';
import { isGmHost } from '../../services/ui/gmHost.js';

const SECONDARY_SUFFIXES = ['Name', 'Formula', 'Rolls', 'Total', 'Modifier', 'DamageType', 'FinalDamage'];

function syncListenerPromptFilters(detail, pending, campaignName) {
    // GM-authority guard: bug-visitor-drains-pending-save-listener-bucket —
    // the resolved-save echo (App.jsx redispatchSaveResult) replays
    // `save-result` on EVERY tab, so this drain-to-evict prune ran on read-only
    // LAN visitors too: DELETE /api/campaigns/:c/pendingSaveListenerPrompts
    // → 403 "Access denied: GM-only feature" (console error per adjudicated
    // save per visitor device) and, with surviving rows, a stale-mirror
    // broadcast-POST racing the GM's write. The bucket is a GM-authority key
    // (the server fail-closes visitor DELETEs via campaigns-character
    // refuseUnlessGm); only the GM client prunes/evicts it, visitors mirror
    // the drain via the null echo. Same GM/localhost ownership-guard idiom as
    // applyTurnStartPass (5049bfad1, sseHandlers.js). isGmHost() follows the
    // HOSTNAME (per-origin law, not per-tab), so the page-singleton handler
    // lane reads the correct value on every client without prop threading.
    if (!isGmHost()) return;
    const listenerPrompts = getRuntimeValue('campaign', 'pendingSaveListenerPrompts', campaignName); // fix#339 (#1520-family): read/write symmetric channel vocabulary per fix#153/#198 — reader is arity-2 (useRuntimeState.js:63), scope = SSE-mirrored active-campaign store until #1520
    const prompts = Array.isArray(listenerPrompts) ? listenerPrompts : [];
    const filteredPrompts = prompts.filter(id => id !== detail.promptId);
    if (filteredPrompts.length === prompts.length) return;
    // createSaveListener prompts are not in the pendingSaveRegistry — read campaignName from the runtime store.
    const pendingSavesStore = getRuntimeValue('campaign', 'pendingSavePrompts') || {};
    const saveCampaignName = pending?.campaignName || pendingSavesStore[detail.promptId]?.campaignName || campaignName;
    // Drain-to-evict: pruning the LAST listener id deletes the bucket key
    // instead of persisting [] (setSavePromptBucket mirrors the concentration
    // lane; rows remaining keep the broadcast-POST as before).
    setSavePromptBucket(saveCampaignName, 'pendingSaveListenerPrompts', filteredPrompts);
}

// CLA-211: shared Leading Evasion folds ONLY when the GM ticked the target
// at the chooser (leadingEvasionSelections[promptId] runtime stamp persisted
// at chooser-confirm). A shareable-holder presence check folded EVERY
// non-holder making the same half-damage save — unselected controls now fall
// through to computeDamageAfterSave (full on fail / half on success, no
// evasion ledger entry).
function determineEvasion({ detail, pending, targetChar, isIncapacitated, normalizedSaveType }) {
    const ownEvasion = targetChar?.computedStats?.evasionEffects;
    const hasOwnEvasion = !isIncapacitated && pending.dcSuccess === 'half' && ownEvasion?.some(ef => ef.saveType === normalizedSaveType);
    const hasSharedEvasion = !hasOwnEvasion && !isIncapacitated && pending.dcSuccess === 'half' &&
        isLeadingEvasionSelected(pending.campaignName, detail.promptId || pending.promptId, detail.targetName);
    const hasEvasion = detail.evasionActive ?? (hasOwnEvasion || hasSharedEvasion || isCircleOfPowerActive(detail.targetName, pending.campaignName));
    return { hasEvasion, hasOwnEvasion };
}

function computeSecondaryRoll(pending) {
    if (!pending.autoDamageSecondaryFormula) return null;
    const secondaryFormula = pending.autoDamageSecondaryFormula;
    const secondaryName = pending.autoDamageSecondaryName || pending.name;
    const secondaryDamageType = pending.autoDamageSecondaryDamageType;
    const isAutoCrit = pending.isAutoCrit || false;
    const secondaryRollResult = isAutoCrit ? rollExpressionDoubled(secondaryFormula) : rollExpression(secondaryFormula);
    if (!secondaryRollResult) return null;
    return {
        formula: secondaryFormula,
        name: secondaryName,
        damageType: secondaryDamageType,
        total: secondaryRollResult.total,
        modifier: secondaryRollResult.modifier,
        rolls: secondaryRollResult.rolls,
        ignoreResistance: (pending.playerStats && hasIgnoreResistance(pending.playerStats, secondaryDamageType)) || false,
    };
}

async function applySecondaryDamage({ combatSummary, pendingTargetName, secondaryData, campaignName, charactersRef, attacker }) {
    const secondaryApplyResultData = await applyDamageToTarget(combatSummary, pendingTargetName, secondaryData.total, [secondaryData.damageType], { campaignName, characters: charactersRef.current, ignoreResistance: secondaryData.ignoreResistance, attackerName: attacker, suppressHpLog: true, ...{ skipConcentration: true } });
    // fixpass#671 (INTERCEPT-BLIND census site 7 — the #652 sibling-lane
    // completion): the old raw gate `secondaryApplyResultData.finalDamage > 0`
    // read the DECOY `finalDamage: 0` the interceptors stamp onto an
    // INTERCEPTED row (applyDamage.js:852 — the applied amount rides
    // damageDealt on EVERY intercept row; Relentless Rage carries NO
    // finalDamage key), and the adjacent `?? secondaryData.total` value read
    // fabricated the RAW roll total on a refusal — the same pair #652 fixed in
    // handleNpcSaveDamage's secondary leg. This PC-prompt-seam lane IS
    // player-reachable (pending.targetName carries the player prompts
    // handlePlayerSaveDamage/handleAoeDamage queue), and the lane's OWN primary
    // leg already reads honestly (:596 resolveAppliedDamage) — proof the lane
    // receives intercepted rows. One honest read feeds the gate AND the return
    // value (#667/#669 template — derive once, never two readings of one
    // result); the breakdown consumer gates on != null below (#652
    // consumer-side follow-through).
    const secondaryFinalDamage = resolveAppliedDamage(secondaryApplyResultData, secondaryApplyResultData?.intercepted);
    if (secondaryFinalDamage > 0) {
        endInvisibilityOnHostileAction(attacker, campaignName);
    }
    return {
        name: secondaryData.name,
        formula: secondaryData.formula,
        rolls: secondaryData.rolls,
        total: secondaryData.total,
        modifier: secondaryData.modifier,
        damageType: secondaryData.damageType,
        finalDamage: secondaryFinalDamage,
        resistanceDetails: secondaryApplyResultData?.resistanceDetails || [],
        // Temp-HP absorb frame rides the combined-row merge (see
        // damageHandlerUtils.mergeTempHpAbsorb).
        tempHpAbsorb: secondaryApplyResultData?.tempHpAbsorb || null,
    };
}

function isTargetImmuneToConditionKey(targetStats, condKey, attackerCreature, campaignName) {
    if (!targetStats) return false;
    return playerIsImmuneToCondition({
        conditionKey: condKey,
        playerStats: targetStats,
        getRuntimeValue: getRuntimeValue,
        campaignName,
        sourceCreatureType: resolveCreatureType(attackerCreature),
    });
}

function resolveStatusEffectTargets(combatSummary, charactersRef, targetName, attackerName) {
    const targetCharacter = (charactersRef.current || []).find(c => utils.getName(c.name) === targetName);
    return {
        targetCreature: combatSummary?.creatures?.find(c => c.name === targetName),
        targetStats: targetCharacter?.computedStats || targetCharacter,
        attackerCreature: combatSummary?.creatures?.find(c => c.name === attackerName),
    };
}

function applyConditionToTarget(targetName, condKey, campaignName) {
    const conditions = getRuntimeValue(targetName, 'activeConditions') || [];
    const filtered = conditions.filter(c => String(c).toLowerCase() !== condKey);
    setRuntimeValue(targetName, 'activeConditions', [...filtered, condKey], campaignName);
}

// F-5.7-C family (Class D log honesty — the PC-prompt twin of #996's landed
// saveProcessing suppression row): every playerIsImmuneToCondition suppression
// on the failed-save statusEffects seam leaves the fleet's established
// suppression trace — the aura sibling's shape ("X is immune to Y (…) —
// condition not applied."), type 'automation', automationType
// 'condition_immunity' (the generic sibling of 'condition_immunity_aura') —
// instead of a silent skip. playerIsImmuneToCondition returns a boolean
// verdict (static race / feature automation / active buff / PFEG ward —
// indistinguishable here without duplicating its formula, which would
// fabricate the basis), so the row carries the GENERIC basis with the lane's
// attribution (sourceName = attacker, abilityName = the blocked action). This
// lane carries NO ward-specific row, so every basis gets this row ALONE —
// exactly ONE row per suppression, never a double trace. Suppression
// BEHAVIOR unchanged (edition-neutral).
function logConditionImmunitySuppression({ campaignName, targetName, attackerName, conditionKey, abilityName }) {
    const label = conditionKey.charAt(0).toUpperCase() + conditionKey.slice(1);
    addEntry(campaignName, {
        type: 'automation',
        automationType: 'condition_immunity',
        characterName: targetName,
        sourceName: attackerName,
        abilityName,
        description: `${targetName} is immune to ${label} — condition not applied.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[useLoggedDiceRollEventHandlers:condition-immunity-suppression]', e); });
}

// CLA-019: aura-granted condition immunities (Aura of Courage Frightened) gate the
// PC-prompt failed-save statusEffects seam via computeAuraComboEffects' verified
// membership + range model; suppressed applications land an automation log.
async function applyFailedSaveStatusEffects({ detail, pending, combatSummary, charactersRef, characterName }) {
    const targetName = pending.targetName;
    const attackerName = pending.attackerName || pending.sourceAttackerName || null;
    const { targetCreature, targetStats, attackerCreature } = resolveStatusEffectTargets(combatSummary, charactersRef, targetName, attackerName);
    const aura = await getAuraConditionImmunities({ targetName, characters: charactersRef.current });
    const effectsToExpire = [];
    for (const effect of pending.statusEffects) {
        const condKey = String(effect).toLowerCase();
        if (!attackerName) {
            console.error('[save-result-handler] Status effect missing attacker for', condKey, ':', { promptId: detail.promptId, pendingKeys: Object.keys(pending), characterName });
        }
        if (auraCoversCondition(aura, condKey)) {
            logAuraConditionImmunity({ campaignName: pending.campaignName, targetName, conditionKey: condKey, auraImmunities: aura });
            continue;
        }
        if (isTargetImmuneToConditionKey(targetStats, condKey, attackerCreature, pending.campaignName)) {
            logConditionImmunitySuppression({ campaignName: pending.campaignName, targetName, attackerName, conditionKey: condKey, abilityName: pending.name || pending.sourceName });
            continue;
        }
        if (!targetCreature) continue;
        applyConditionToTarget(targetName, condKey, pending.campaignName);
        effectsToExpire.push({ type: 'condition', condition: condKey });
    }
    if (effectsToExpire.length > 0) {
        addExpiration({ attackerName: characterName, targetName, effects: effectsToExpire, campaignName: pending.campaignName, rounds: 2 });
    }
}

async function applyOverchannelSelfDamage({ pending, characterName, campaignName, charactersRef, logEntry }) {
    if (!pending.overchannelActive || !(pending.overchannelUseCount > 1)) return;
    const overchannelSpellLevel = pending.overchannelSpellLevel || 1;
    const dicePerLevel = Math.max(2, pending.overchannelUseCount);
    const totalDice = dicePerLevel * overchannelSpellLevel;
    const necroticFormula = `${totalDice}d12`;
    const necroticResult = rollExpression(necroticFormula);
    if (!necroticResult) return;
    const casterCombatSummary = getCombatSummary(campaignName);
    const casterApplyResult = await applyDamageToTarget(casterCombatSummary, characterName, necroticResult.total, ['Necrotic'], { campaignName, characters: charactersRef.current, ignoreResistance: true, attackerName: characterName });
    logEntry({
        type: 'roll',
        characterName,
        rollType: 'overchannel-damage',
        name: 'Overchannel',
        formula: necroticFormula,
        rolls: necroticResult.rolls,
        total: necroticResult.total,
        modifier: necroticResult.modifier,
        damageType: 'Necrotic',
        targetName: characterName,
        finalDamage: casterApplyResult?.finalDamage,
        note: 'Overchannel self-damage (ignores resistance/immunity)',
    });
}

async function triggerViciousMockeryOnFail({ detail, pending }) {
    if (detail.success || !pending.viciousMockerySpell) return;
    try {
        await triggerViciousMockeryForGeneric(
            pending.viciousMockerySpell,
            { spellSaveDc: detail.saveDc, targetName: pending.targetName },
            pending.playerStats,
            pending.campaignName,
            pending.viciousMockeryMapName
        );
    } catch (err) {
        console.error('[save-result-handler] Vicious Mockery trigger failed:', err);
    }
}

function buildSaveOutcomeFields(detail) {
    return {
        d20: detail.roll,
        d20Rolls: detail.rawRolls || [detail.roll],
        bonus: detail.saveBonus,
        total: detail.total,
        rollType: 'attack',
        saveType: detail.saveType,
        saveDc: detail.saveDc,
        saveResult: detail.success ? 'success' : 'failure',
    };
}

function buildSaveAttackDamageFields(pending, detail, totalAppliedDamage) {
    // fixpass#628 (||-face sweep, #613 honest-null contract): the old
    // `appliedDamage || finalDamage` stamped the RAW pre-application total into
    // lastAttack.actualDamage whenever the engine REFUSED (appliedDamage null)
    // or resolved a legitimate 0 — and the `damageApplied: actualDamage > 0`
    // leg below then claimed a dealt hit the engine never applied (the
    // 'resolved' gates in monsterJinx/GuardianProtection/RedirectAttack read
    // exactly these two fields). Honest shape: the damage ACTUALLY applied —
    // 0 on refusal and on a resolved floor (damageApplied false), the applied
    // number otherwise.
    // Census two-leg fix 2026-12-29 (owner ruling): totalAppliedDamage is the
    // lane's COMBINED applied total (computeSaveDamageOutcome totalDamageDealt
    // — primary applied + secondary applied); this writer stamps the record's
    // ONE canonical applied face for the WHOLE save-based attack. The pre-fix
    // primary-only read undercounted two-leg save-attack riders (absorbed
    // primary + landed secondary stamped 0/false — the 'resolved' gates read a
    // dealt attack as un-dealt).
    const actualDamage = totalAppliedDamage ?? 0;
    return {
        damageFormula: pending.formula || null,
        attackName: pending.name || pending.sourceName || null,
        damageType: pending.damageType || null,
        rawDamage: pending.rawDamage || 0,
        primaryDamage: pending.rawDamage || 0,
        primaryDamageType: pending.damageType || null,
        // fixpass#658 (attack-lane stamp law mirrored): this entry OVERWRITES
        // lastAttack after applyDamageToTarget already stamped the PLURAL
        // damageTypes (applyDamage.js buildLastAttackUpdate — the law
        // handlePlainDamage storeDamageLastAttack also follows with
        // damageTypes: [damageType]). Without the plural, strict readers —
        // the Thought Shield gate (reactionDamageHandler.js:1050, feature
        // text "whenever a creature deals psychic damage to you"), Energy
        // Redirection (:1251) and damageReductionHandler matchesTrigger —
        // see NO type on a save-based hit and refuse ("dealt unknown
        // damage"). Canonical shape: the array whose [0] IS the singular
        // stamp (same falsy leg as the `|| null` above); filter(Boolean)
        // drops a missing type to [] — honest, never [null].
        damageTypes: [pending.damageType].filter(Boolean),
        actualDamage,
        damageApplied: actualDamage > 0,
        statusEffects: pending.statusEffects || null,
        affectedTargets: pending.statusEffects ? [detail.targetName] : undefined,
    };
}

function buildSaveLastAttackData({ detail, pending, characterName, totalAppliedDamage }) {
    return {
        attackerName: pending.attackerName || pending.sourceAttackerName || characterName,
        targetName: detail.targetName,
        ...buildSaveOutcomeFields(detail),
        ...buildSaveAttackDamageFields(pending, detail, totalAppliedDamage),
        timestamp: Date.now(),
    };
}

function buildSavePopupData({ detail, pending, applyResult, newHp, maxHp, appliedDamage, secondaryResult }) {
    const popupData = {
        type: 'save-damage',
        name: pending.name,
        formula: pending.formula,
        rolls: pending.rolls,
        // fixpass#628 (||-face sweep, #613 honest-null contract): the old
        // `appliedDamage || finalDamage` (total + finalDamage) claimed the RAW
        // pre-application total on an engine REFUSAL (appliedDamage null) or a
        // resolved 0, and `damageApplied: true` was hardcoded — the renderer's
        // applied-damage row (DiceRollResult HitOutcomeDetails) then printed
        // "N damage applied" for damage that never landed. Honest shape per the
        // renderer contract: the applied value on every face — null on refusal
        // (the renderer's RollSummary gate `finalDamage !== undefined &&
        // finalDamage <= 0` suppresses the roll line), 0 + damageApplied true
        // on an engine-processed floor (the immunity face the renderer expects:
        // "0 damage applied"), the applied number otherwise; damageApplied is
        // the engine-processed predicate, never a constant.
        total: appliedDamage,
        bonus: 0,
        modifier: pending.modifier,
        damageType: pending.damageType,
        targetName: detail.targetName,
        targetCurrentHp: applyResult?.newHp ?? newHp,
        targetOldHp: applyResult?.oldHp,
        targetMaxHp: maxHp,
        saveDc: detail.saveDc,
        saveType: detail.saveType,
        dcSuccess: detail.dcSuccess,
        saveResult: { roll: detail.roll, total: detail.total, bonus: detail.saveBonus, success: detail.success },
        finalDamage: appliedDamage,
        damageApplied: appliedDamage != null,
        damageReduced: applyResult?.damageReduced,
    };
    if (applyResult?.interceptedFeature) {
        popupData.interceptedFeature = applyResult.interceptedFeature;
    }
    assignSecondaryFields(popupData, secondaryResult, SECONDARY_SUFFIXES);
    return popupData;
}

function logEvasionIfNeeded({ detail, targetName, normalizedSaveType, hasEvasion, hasOwnEvasion, logEntry }) {
    if (!hasEvasion) return;
    const evasionName = hasOwnEvasion ? 'Evasion' : 'Leading Evasion';
    logEntry({
        type: 'roll',
        characterName: targetName,
        rollType: 'evasion',
        name: evasionName,
        targetName,
        saveType: normalizedSaveType,
        saveDc: detail.saveDc,
        saveResult: detail.success ? 'success' : 'failure',
        dcSuccess: detail.dcSuccess,
        timestamp: Date.now(),
        id: utils.guid(),
    });
}

function computeSaveDamageOutcome({ applyResult, secondaryResult, isIntercepted, appliedDamage, secondaryFinalDamage, combatSummary, pendingTargetName, targetMaxHp }) {
    const totalDamageDealt = appliedDamage + secondaryFinalDamage;
    const newHp = applyResult?.newHp ?? findCreatureCurrentHp(combatSummary, pendingTargetName);
    const maxHp = targetMaxHp;
    const hpAfterDamage = isIntercepted ? 0 : newHp;
    // The primary applies BEFORE the secondary in this lane — merge order matches.
    const tempHpAbsorb = isIntercepted ? null : mergeTempHpAbsorb([applyResult?.tempHpAbsorb, secondaryResult?.tempHpAbsorb]);
    const hpLost = totalDamageDealt - (tempHpAbsorb ? tempHpAbsorb.absorbed : 0);
    const oldHp = isIntercepted ? applyResult.oldHp : (newHp + hpLost);
    const isUnconscious = hpAfterDamage <= 0;
    const threshold = getHpThreshold({ oldHp, newHp, maxHp, deadHp: hpAfterDamage });
    // Canonical player stamp source (mirrors logDamageApplication): the board row's
    // type byte drives the log lane's player-vs-monster downed copy.
    const isPlayer = (combatSummary?.creatures || []).some(c => c.name === pendingTargetName && c.type === 'player');
    return { totalDamageDealt, hpLost, tempHpAbsorb, newHp, maxHp, hpAfterDamage, oldHp, isUnconscious, threshold, isPlayer };
}

// Run BT 2026-12-08 backlog: sourceName stamp on damage rows (see
// handlePlainDamage.writePlainHpResults); an unknown attacker omits the field.
function postSaveHpChange({ pendingTargetName, campaignName, hpLost, hpAfterDamage, maxHp, isUnconscious, damageBreakdown, threshold, isPlayer, tempHpAbsorb, sourceName }) {
    if (hpLost <= 0 && !tempHpAbsorb) return;
    const hpEntry = {
        type: 'hp_change',
        targetName: pendingTargetName,
        delta: hpLost ? -(hpLost) : 0,
        currentHp: hpAfterDamage,
        maxHp,
        isHealing: false,
        isUnconscious: isUnconscious,
        damageBreakdown,
    };
    if (threshold) hpEntry.threshold = threshold;
    if (sourceName) hpEntry.sourceName = sourceName;
    // Temp-HP absorb disclosure (2026-11-30 backlog): a fully THP-eaten save
    // hit keeps delta 0 (HP untouched) and discloses the absorb instead.
    if (tempHpAbsorb) {
        hpEntry.tempHpAbsorbed = tempHpAbsorb.absorbed;
        hpEntry.tempHpBefore = tempHpAbsorb.before;
        hpEntry.tempHpAfter = tempHpAbsorb.after;
    }
    // Players at 0 HP are DYING, not dead (5e) — see logDamageApplication:
    // the audio lane voices 'player-down' vs 'monster-death' off this stamp.
    if (isPlayer) hpEntry.isPlayer = true;
    addEntry(campaignName, hpEntry).catch((e) => { console.error("[useLoggedDiceRollEventHandlers] Error:", e); });
}

function syncPlayerHpRuntime({ pendingTargetName, campaignName, newHp, oldHp, isUnconscious }) {
    if (!pendingTargetName.startsWith('player-')) return;
    setRuntimeValue(pendingTargetName, 'currentHitPoints', newHp, campaignName);
    if (oldHp > 0 && isUnconscious) {
        setRuntimeValue(pendingTargetName, 'deathSaves', [false, false, false], campaignName);
        setRuntimeValue(pendingTargetName, 'deathFailures', [false, false, false], campaignName);
    }
}

function buildSaveDamageLogData({ detail, pending, attacker, isSoulstitchProtected, appliedDamage, secondaryResult }) {
    const logEntryData = {
        type: 'roll',
        characterName: attacker,
        rollType: 'save-damage',
        name: pending.name,
        formula: pending.formula,
        rolls: pending.rolls,
        total: pending.rawDamage,
        modifier: pending.modifier,
        damageType: pending.damageType,
        targetName: detail.targetName,
        saveType: detail.saveType,
        saveDc: detail.saveDc,
        dcSuccess: detail.dcSuccess,
        saveResult: isSoulstitchProtected ? 'soulstitch_auto_success' : (detail.success ? 'success' : 'failure'),
        saveRoll: detail.roll,
        saveBonus: detail.saveBonus,
        saveRawRolls: detail.rawRolls,
        forcedMode: pending.metamagicHeighten ? 'disadvantage' : 'normal',
        bonusDetail: detail.bonusDetail,
        // fixpass#628 (||-face sweep, #613 honest-null contract): the old
        // `appliedDamage || finalDamage` claimed the RAW pre-application total
        // on an engine REFUSAL (appliedDamage null) or a resolved 0 — the
        // renderer's '→ N TYPE damage' suffix (LogRollEntry.jsx:251, gated on
        // `finalDamage != null`) then printed damage the engine never applied.
        // Honest shape: the applied value — null on refusal (no suffix), 0 on a
        // resolved floor ('→ 0 fire damage'), the applied number otherwise.
        finalDamage: appliedDamage,
        isAoe: pending.isAoe || false,
        aoeAffectedCount: pending.isAoe ? (detail.aoeAffectedCount || null) : null,
        soulstitchProtected: isSoulstitchProtected,
        note: 'combined_save_damage_roll',
    };
    assignSecondaryFields(logEntryData, secondaryResult, SECONDARY_SUFFIXES);
    return logEntryData;
}

function isBlockedByResilientSphere(pending) {
    const rsAttackerSphere = pending.attackerName ? isResilientSphereActive(pending.attackerName, pending.campaignName) : false;
    const rsTargetSphere = pending.targetName ? isResilientSphereActive(pending.targetName, pending.campaignName) : false;
    return rsAttackerSphere || rsTargetSphere;
}

function resolveShieldVsMagicMissile(detail, pending) {
    const targetActiveBuffs = getRuntimeValue(detail.targetName, 'activeBuffs', pending.campaignName) || [];
    const isShieldActive = Array.isArray(targetActiveBuffs) && targetActiveBuffs.some(b => b.effect === 'shield');
    const isMagicMissile = pending.name && pending.name.toLowerCase() === 'magic missile';
    return { isShieldActive, isMagicMissile };
}

function computeInitialSaveDamage({ isSoulstitchProtected, isShieldActive, isMagicMissile, detail, pending, hasEvasion }) {
    if (isSoulstitchProtected || (isShieldActive && isMagicMissile)) return 0;
    // MA-0298: Soul Tome combo (Arcanaloth Banishing Claw) — the attack's hit
    // damage is UNCONDITIONAL (RAW: the CHA save gates only the demiplane
    // trap), so a success pays the FULL rolled hit damage, unhalved. The
    // MA-0218 save-damage rows (dc_success none, no trap arm) keep their
    // zero-on-success semantics byte-identical.
    if (pending.soulTomeTrap) return detail.rawDamage ?? pending.rawDamage;
    return computeDamageAfterEvasion(detail.rawDamage ?? pending.rawDamage, detail.success, detail.dcSuccess, hasEvasion);
}

function resolvePendingTargetMaxHp(combatSummary, pendingTargetName) {
    if (!combatSummary) return 0;
    const t = combatSummary.creatures.find(c => c.name === pendingTargetName);
    if (!t) return 0;
    return t.type === 'player' ? (getRuntimeValue(t.name, 'hitPoints') ?? 0) : t.maxHp;
}

function buildApplyDamageOptions(secondaryData, finalDamage, isSpellDamage) {
    return secondaryData
        ? { concentrationTotalDamage: finalDamage + secondaryData.total, isSpellDamage }
        : { isSpellDamage };
}

function buildSaveDamageBreakdown(applyResult, pending, appliedDamage, secondaryResult) {
    // fixpass#628 (||-face sweep, #613 honest-null contract) — the plain lane's
    // buildDamageBreakdown twin: a refused primary leg (appliedDamage null)
    // produces NO entry (the row must not claim its damageType/amount); a
    // legitimate resolved 0 keeps its entry (amount 0 + the engine status
    // frame). The old `appliedDamage || finalDamage` claimed the RAW
    // pre-application primary total on both falsy faces.
    const damageBreakdown = appliedDamage != null
        ? buildDamageBreakdownEntries(applyResult, pending.damageType, appliedDamage)
        : [];
    // fixpass#671 (#652 consumer-side follow-through, mirroring
    // handleNpcSaveDamage.writeNpcDamageOutcome's secondary gate): the
    // secondary leg's value is now the honest resolveAppliedDamage read —
    // NULL on a refused leg — so a refused secondary claims NO chip (the
    // renderer draws one damage-type chip per entry; a null-amount chip would
    // print a damage type that never landed).
    if (secondaryResult && secondaryResult.finalDamage != null) {
        damageBreakdown.push(...buildDamageBreakdownEntries(secondaryResult, secondaryResult.damageType, secondaryResult.finalDamage));
    }
    return damageBreakdown;
}

function buildSaveRollLogData({ detail, pending, attacker }) {
    return {
        type: 'roll',
        characterName: detail.targetName,
        rollType: 'save',
        name: pending.name,
        rolls: [detail.roll],
        mode: detail.mode || 'normal',
        total: detail.total,
        bonus: detail.saveBonus,
        isNatural20: detail.roll === 20,
        isNatural1: detail.roll === 1,
        targetName: detail.targetName,
        saveType: detail.saveType,
        saveDc: detail.saveDc,
        saveResult: detail.success ? 'success' : 'failure',
        attackerName: attacker,
        dcSuccess: detail.dcSuccess,
        timestamp: Date.now(),
        id: utils.guid(),
    };
}

// A spell handler/modal may already own lastAttack (spell-save) — skip if so.
function spellHandlerOwnsLastAttack(checkLastAttack, pending) {
    return checkLastAttack?.rollType === 'spell-save' && (pending.name || pending.sourceName) === checkLastAttack.attackName;
}

function findTargetCharacter(charactersRef, targetName) {
    return (charactersRef.current || []).find(c => c.name === targetName);
}

function findCreatureCurrentHp(combatSummary, targetName) {
    return combatSummary?.creatures?.find(c => c.name === targetName)?.currentHp ?? 0;
}

function resolvePendingAttacker(pending) {
    return pending.attackerName || pending.sourceAttackerName || null;
}

// MA-0298: Soul Tome trap (Arcanaloth Banishing Claw) — a failed save grants
// the indefinite banished_demiplane te (soulTome flag) + Incapacitated + logs
// via soulTomeTrapService; the turn-END repeat-save seam then drives escape.
// Success grants nothing (zero-state). The MA-0104 Banish te (no soulTome
// flag) is never touched here.
// MA-0367: Infernal Glaive combo attack+save — a failed DC 12 CON save
// inflicts the infernal_wound te + rounds:10 clock via infernalWoundService
// (skips targets already wounded). Success grants nothing — dc_success:"full"
// keeps the attack damage unhalved, the save gates only the wound.
async function maybeGrantInfernalWound({ detail, pending, pendingTargetName, characterName }) {
    if (detail.success || !pending.infernalWound) return;
    await grantInfernalWound({
        campaignName: pending.campaignName,
        attackerName: resolvePendingAttacker(pending) || characterName,
        targetName: pendingTargetName,
        actionName: pending.name || pending.sourceName || 'Infernal Glaive',
        bleedDie: pending.infernalWound.bleedDie,
    });
}

async function maybeGrantSoulTomeTrap({ detail, pending, pendingTargetName, normalizedSaveType, characterName }) {
    if (detail.success || !pending.soulTomeTrap) return;
    await grantSoulTomeTrap({
        campaignName: pending.campaignName,
        attackerName: resolvePendingAttacker(pending) || characterName,
        targetName: pendingTargetName,
        saveDc: detail.saveDc ?? pending.saveDc,
        saveType: normalizedSaveType || pending.saveType,
        actionName: pending.name || pending.sourceName,
    });
}

async function handleSaveResult(detail, { characterName, campaignName, logEntry, charactersRef }) {
    const pending = getPendingSavePrompt(detail.promptId);
    syncListenerPromptFilters(detail, pending, campaignName);

    if (!pending) {
        // createSaveListener resolves its own save via its internal promise — nothing more to do here.
        return;
    }

    // Resilient Sphere — block save-based attacks when attacker or target is enclosed
    if (isBlockedByResilientSphere(pending)) {
        return;
    }

    const normalizedSaveType = normalizeSaveType(detail.saveType || pending.saveType);
    const targetChar = findTargetCharacter(charactersRef, detail.targetName);
    const targetConditions = getRuntimeValue(detail.targetName, 'activeConditions', pending.campaignName) || [];
    const isIncapacitated = targetConditions.some(c => String(c).toLowerCase() === 'incapacitated');

    const isSoulstitchProtected = hasSoulstitchProtection(detail.targetName, characterName, pending.campaignName);

    const { isShieldActive, isMagicMissile } = resolveShieldVsMagicMissile(detail, pending);

    const { hasEvasion, hasOwnEvasion } = determineEvasion({ detail, pending, targetChar, isIncapacitated, normalizedSaveType });
    const finalDamage = computeInitialSaveDamage({ isSoulstitchProtected, isShieldActive, isMagicMissile, detail, pending, hasEvasion });

    logEvasionIfNeeded({ detail, targetName: detail.targetName, normalizedSaveType, hasEvasion, hasOwnEvasion, logEntry });

    const pendingTargetName = pending.targetName;
    const combatSummary = getCombatSummary(campaignName);
    const targetMaxHp = resolvePendingTargetMaxHp(combatSummary, pendingTargetName);
    const ignoreResistance = pending.playerStats ? hasIgnoreResistance(pending.playerStats, pending.damageType) : false;
    const attacker = resolvePendingAttacker(pending);

    // Compute secondary damage info first (dice rolls only, no damage application)
    // so we can use the combined total for the concentration DC
    const secondaryData = computeSecondaryRoll(pending);

    // Apply primary damage with combined concentration total (if secondary exists).
    // CLA-324: carry spell-origin from the pending prompt flag.
    const isSpellDamage = pending.isSpellDamage === true;
    const applyResult = await applyDamageToTarget(combatSummary, pendingTargetName, finalDamage, [pending.damageType], { campaignName: pending.campaignName, characters: charactersRef.current, ignoreResistance: ignoreResistance, attackerName: attacker, suppressHpLog: true, ...buildApplyDamageOptions(secondaryData, finalDamage, isSpellDamage) });

    const isIntercepted = applyResult?.intercepted;
    const appliedDamage = resolveAppliedDamage(applyResult, isIntercepted);

    if (appliedDamage > 0) {
        endInvisibilityOnHostileAction(attacker, pending.campaignName);
    }

    const secondaryResult = secondaryData
        ? await applySecondaryDamage({ combatSummary, pendingTargetName, secondaryData, campaignName: pending.campaignName, charactersRef, attacker })
        : null;
    const secondaryFinalDamage = secondaryResult ? secondaryResult.finalDamage : 0;

    const { totalDamageDealt, hpLost, tempHpAbsorb, newHp, maxHp, hpAfterDamage, oldHp, isUnconscious, threshold, isPlayer } = computeSaveDamageOutcome({ applyResult, secondaryResult, isIntercepted, appliedDamage, secondaryFinalDamage, combatSummary, pendingTargetName, targetMaxHp });

    const damageBreakdown = buildSaveDamageBreakdown(applyResult, pending, appliedDamage, secondaryResult);

    postSaveHpChange({ pendingTargetName, campaignName: pending.campaignName, hpLost, hpAfterDamage, maxHp, isUnconscious, damageBreakdown, threshold, isPlayer, tempHpAbsorb, sourceName: attacker });

    syncPlayerHpRuntime({ pendingTargetName, campaignName: pending.campaignName, newHp, oldHp, isUnconscious });

    logEntry(buildSaveRollLogData({ detail, pending, attacker }));

    logEntry(buildSaveDamageLogData({ detail, pending, attacker, isSoulstitchProtected, appliedDamage, secondaryResult }));

    await applyOverchannelSelfDamage({ pending, characterName, campaignName, charactersRef, logEntry });

    if (!detail.success && pending.statusEffects?.length > 0) {
        await applyFailedSaveStatusEffects({ detail, pending, combatSummary, charactersRef, characterName });
    }

    // MA-0298: Soul Tome trap failed-save grant (fail-only, zero on success).
    await maybeGrantSoulTomeTrap({ detail, pending, pendingTargetName, normalizedSaveType, characterName });

    // MA-0367: Infernal Glaive failed-save wound grant (fail-only).
    await maybeGrantInfernalWound({ detail, pending, pendingTargetName, characterName });

    // CLA-377: Vicious Mockery disadvantage is applied on the FAILED save only,
    // after the save resolves (mirrors the statusEffects-on-fail leg above).
    await triggerViciousMockeryOnFail({ detail, pending });

    // Always write lastAttack for save-based damage (player targets) — counterspell needs this
    const checkLastAttack = await getRuntimeValue('campaign', 'lastAttack', pending.campaignName);
    if (spellHandlerOwnsLastAttack(checkLastAttack, pending)) {
        return;
    }
    // Census two-leg fix 2026-12-29 (owner ruling — fleet shared-record
    // semantics): the record's ONE canonical applied face stamps the lane's
    // COMBINED total (computeSaveDamageOutcome totalDamageDealt — primary
    // applied + secondary applied, the lane's own canonical combined read),
    // never the primary-leg-only appliedDamage read: a two-leg save attack
    // whose primary leg is absorbed but whose secondary lands must read as
    // damage-dealt on the fleet faces (findLastAttack totalDamage / the
    // monsterJinx-GuardianProtection-RedirectAttack 'resolved' gates / the
    // portent + reactionBonus undo heals / rollbackDamage / SHD).
    const saveLastAttackData = buildSaveLastAttackData({ detail, pending, characterName, totalAppliedDamage: totalDamageDealt });
    setRuntimeValue('campaign', 'lastAttack', saveLastAttackData, pending.campaignName);

    const popupData = buildSavePopupData({ detail, pending, applyResult, newHp, maxHp, appliedDamage, secondaryResult });
    const setPopupHtml = getPendingPopupSetter(detail.promptId);
    if (setPopupHtml) {
        setPopupHtml(popupData);
    }
}

export function setupEventListeners(deps) {
    const { characterName, campaignName, logEntry, charactersRef } = deps;

    if (!window.__pendingResultHandlersInstalled) {
        window.__pendingResultHandlersInstalled = true;

        window.addEventListener('save-result', async (e) => {
            await handleSaveResult(e.detail, { characterName, campaignName, logEntry, charactersRef });
        });

        window.addEventListener('death-save-result', (e) => {
            logEntry({
                type: 'death_save',
                characterName: e.detail.targetName,
                roll: e.detail.roll,
                isNatural20: e.detail.isNat20,
                isNatural1: e.detail.isNat1,
                success: e.detail.success,
                totalSuccesses: e.detail.newSaves?.filter(Boolean).length ?? 0,
                totalFailures: e.detail.newFailures?.filter(Boolean).length ?? 0,
            });
        });

        window.addEventListener('concentration-result', (e) => {
            logEntry({
                type: 'roll',
                characterName: e.detail.targetName,
                rollType: 'concentration-save',
                name: 'Constitution',
                rolls: e.detail.rawRolls || [e.detail.roll],
                mode: e.detail.mode || 'normal',
                total: e.detail.total,
                bonus: e.detail.saveBonus,
                bonusDetail: e.detail.bonusDetail,
                condition: `Concentration: ${e.detail.spellName}`,
                dc: e.detail.dc,
                success: e.detail.success,
                timestamp: Date.now(),
                id: utils.guid(),
                advantageSources: e.detail.advantageSources || null,
                // MA-0038: te-driven disadvantage attribution (e.g. Cloud of Insects).
                disadvantageSource: e.detail.disadvantageSource || null,
            });

            const combatSummary = getCombatSummary(campaignName);
            if (combatSummary) {
                const creature = combatSummary.creatures.find(c =>
                    c.name === e.detail.targetName || c.name.startsWith(e.detail.targetName + ' ')
                );
                if (creature && !e.detail.success) {
                    const concentrationSpell = creature.concentration?.spell;
                    creature.concentration = null;
                    stripSummonedFromCombatSummary(combatSummary, creature.name);
                    setRuntimeValue(e.detail.targetName, 'mantleOfMajestyActive', null, campaignName);
                    storage.set('combatSummary', combatSummary, campaignName);
                    window.dispatchEvent(new CustomEvent('combat-summary-updated'));
                    cleanupConcentrationEffects(creature.name, concentrationSpell, campaignName);
                }
            }
        });
    }
}
