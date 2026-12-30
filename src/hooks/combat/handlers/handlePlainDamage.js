import { rollExpression, rollExpressionDoubled, parseConstant, formatDamageFormula } from '../../../services/dice/diceRoller.js';
import { addEntry } from '../../../services/ui/logService.js';
import utils from '../../../services/ui/utils.js';
import { applyDamageToTarget, clearReTriggeredSequence } from '../../../services/rules/combat/applyDamage.js';
import { applyDynamicHealAfterDamage } from '../../../services/rules/combat/dynamicHeal.js';
import { getRuntimeValue, setRuntimeValue } from '../../runtime/useRuntimeState.js';
import { hasIgnoreResistance, playerIsImmuneToCondition } from '../../../services/combat/automation/automationService.js';
import { resolveCreatureType } from '../../../services/combat/creatureTypeResolver.js';
import { endInvisibilityOnHostileAction } from '../../../services/rules/features/invisibilityService.js';
import { hasBardicInspirationOffense, getBardicInspirationDieSize, getBardicInspirationDieSizeFromClass } from '../../../services/combat/auras/bardicInspirationState.js';
import { hasEmpoweredSpell } from '../../../services/rules/spells/empoweredSpellService.js';
import { getChaModifier } from '../../../services/rules/spells/metamagicRules.js';
import { sendSavePrompt } from '../../../services/combat/conditions/savePromptService.js';
import { logSaveDismissed, parseRetiredSavePromptEcho, findPendingSavePromptByKeySuffix, logSaveRefusedExternally } from '../../../services/automation/common/savePrompt.js';
import { subscribeToSSE } from '../../../services/ui/sseClient.js';
import { registerTargetEffect, getEffectDefinition, getActiveTargetEffect } from '../../../services/combat/conditions/targetEffectDefinitions.js';
import { addExpiration } from '../../../services/rules/effects/expirationQueue.js';
import { sweepClassForRounds } from '../../../services/rules/effects/durationLadder.js';
import { handleOverchannelSelfDamage } from './handleOverchannelSelfDamage.js';
import { consumePendingRedirectOnResolve } from '../../../services/encounters/monsterRedirectAttack.js';
import { consumePendingJinxOnResolve } from '../../../services/encounters/monsterJinx.js';
import { getHpThreshold, assignSecondaryFields, buildDamageBreakdownEntries, computeGwfAdjustedSecondaryTotal, findTargetByContext, resolveTargetMaxHp, resolveAppliedDamage, mergeTempHpAbsorb } from './damageHandlerUtils.js';
import { applyHpMaxReduce } from '../../../services/rules/features/hpMaxReduceService.js';
import { applyHealingToTarget } from '../../../services/rules/combat/applyHealing.js';
import { getMonsterData } from '../../../services/npcs/monsterUtils.js';
import { writeTargetEffectsBucket } from '../../../services/combat/conditions/targetEffectsBucket.js'

const ABILITY_LABELS = { str: 'Strength', dex: 'Dexterity', con: 'Constitution', int: 'Intelligence', wis: 'Wisdom', cha: 'Charisma' };

const SECONDARY_LOG_SUFFIXES = ['Name', 'Formula', 'Rolls', 'Total', 'Modifier', 'DamageType', 'FinalDamage'];
const SECONDARY_POPUP_SUFFIXES = ['Name', 'Formula', 'Rolls', 'Total', 'Modifier', 'DamageType', 'FinalDamage'];

// FT-101: Sentinel — Halt ("When you hit a creature with an Opportunity
// Attack, the creature's Speed becomes 0 for the rest of the current turn").
// OA-hit gate lives at the applyDamageForTarget seam (context.isOpportunityAttack
// + lastAttack identity). Producer mirrors the verified MA-0146 speed_zero
// shape: registry te + activeConditions speed_zero (live consumers:
// conditionEffects speedZero → CharSummary Speed 0), ONE anchor expiry clock
// (expireOnCreatureName=target fires via expireStaleEffects at the target's
// next turn-start — remove_target_effect + registered 'speed_zero' clears),
// plus a granted log row.
function attackerHasSentinel(characterName, characters) {
    const attacker = (characters || []).find(c => c.name === characterName || c.name.startsWith(characterName + ' '));
    return (attacker?.feats || []).some(f => String(f) === 'Sentinel');
}

async function applySentinelHalt(target, characterName, characters, campaignName) {
    if (!attackerHasSentinel(characterName, characters)) return;
    registerTargetEffect(campaignName, target.name, 'speed_zero', characterName, {
        option: 'Halt',
        duration: 'end_of_turn',
    });
    const stored = getRuntimeValue(target.name, 'activeConditions');
    const conditions = Array.isArray(stored) ? stored : [];
    if (!conditions.some(c => String(c).toLowerCase() === 'speed_zero')) {
        await setRuntimeValue(target.name, 'activeConditions', [...conditions, 'speed_zero'], campaignName);
    }
    addExpiration({
        attackerName: characterName,
        targetName: target.name,
        campaignName,
        rounds: undefined,
        expireOnCreatureName: target.name,
        effects: [
            { type: 'remove_target_effect', effectKey: 'speed_zero', source: characterName, target: target.name },
            { type: 'speed_zero' },
        ],
    });
    const granted = getActiveTargetEffect(campaignName, target.name, 'speed_zero');
    await addEntry(campaignName, {
        type: 'automation',
        automationType: 'speed_zero_granted',
        characterName: target.name,
        sourceName: characterName,
        abilityName: 'Sentinel',
        description: `${target.name} was hit by ${characterName}'s Opportunity Attack — Sentinel (Halt): Speed is 0 until the end of the current turn.${granted ? '' : ' (te write unconfirmed)'}`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[handlePlainDamage:sentinel-halt-granted]', e); });
}

function rollRayOfEnfeebleReduction(attacker) {
    const rayTargetEffects = getRuntimeValue('campaign', 'targetEffects') || [];
    const rayDebuffOnAttacker = rayTargetEffects.some(te => te.target === attacker && te.effect === 'ray_of_enfeeble_debuff');
    if (!rayDebuffOnAttacker) return { rayReduction: 0, rayOfEnfeebleRoll: null };
    const rayRoll = rollExpression('1d8');
    return { rayReduction: rayRoll?.total || 0, rayOfEnfeebleRoll: rayRoll?.total ?? null };
}

// fixpass#1279 (S251 F1): the 2014 rider's ENFORCEMENT — PHB p.269 "the target
// deals only half damage with weapon attacks that use Strength until the spell
// ends" (#1276's multi-mirror book verification); the te
// `ray_of_enfeeble_half_damage` is its stamp (#1276 handleAttackFace). The 2024
// sibling's 1d8 leg (rollRayOfEnfeebleReduction above) is the precedent SHAPE —
// same te read, same seam; this leg HALVES (floor) instead of subtracting,
// gated on the book's Strength-weapon-attack discriminator:
//   - identity: the campaign lastAttack — the resolved attack that preceded
//     this damage (the Sentinel OA gate's read in applyDamageForTarget) —
//     names this attacker and hit. A damage event with no resolved attack from
//     this attacker (a fixed-damage chip, a spell cast) never matches.
//   - melee: lastAttack.weaponType === 'melee' — the book's ability
//     discriminator (PHB Making an Attack: ranged weapon attacks use
//     Dexterity, melee weapon attacks use Strength). A ranged press never halves.
//   - not spell-origin: the damage context carries no spell stamp — the
//     handleNpcSaveDamage.js:56 spell-origin trio (isSpellDamage / isCantrip /
//     autoDamageSchool). Spell attacks are not weapon attacks.
// Monster melee weapon attacks are Strength by the book default: the census
// (monsters.json — 636 monsters) carries zero per-row ability fields beyond the
// two Duergar `strength_based` flags, which corroborate the default reading.
// Known boundaries (reported, not fabricated here): a PC finesse-weapon DEX
// choice / thrown-STR edge is not knowable at this seam (the damage context
// carries no ability discriminator — the attack lane's weapon knowledge is
// upstream, out of this fence), and the halving's row-level disclosure
// (RollModifierBadges/RollAdjustmentNotices) is a renderer follow-on — the row
// claims exactly what applied (#628 canon) with the die-reduction fields at
// their honest no-reduction baseline (no d8 rolled).
function rayOfEnfeebleHalfDamageApplies(attacker, lastAttack, context) {
    const rayTargetEffects = getRuntimeValue('campaign', 'targetEffects') || [];
    const halfDamageOnAttacker = rayTargetEffects.some(te => te.target === attacker && te.effect === 'ray_of_enfeeble_half_damage');
    if (!halfDamageOnAttacker) return false;
    if (!lastAttack || lastAttack.attackerName !== attacker || lastAttack.hit !== true) return false;
    if (lastAttack.weaponType !== 'melee') return false;
    if (context?.isSpellDamage === true || context?.isCantrip === true || context?.autoDamageSchool) return false;
    return true;
}

// MA-0102: Weakening Breath (Adult Gold Dragon) — the afflicted attacker
// subtracts its te's damageSubtractDie (1d6) from its damage rolls until the
// effect ends (repeat-save success or 1-minute auto-success). Mirrors the ray
// reduction seam; rolls once per damage roll while the te stands.
function rollWeakeningBreathReduction(attacker) {
    const tes = getRuntimeValue('campaign', 'targetEffects') || [];
    const te = tes.find(t => t.target === attacker && t.effect === 'weakening_breath');
    if (!te) return { weakeningReduction: 0, weakeningBreathRoll: null };
    const roll = rollExpression(te.damageSubtractDie || '1d6');
    return { weakeningReduction: roll?.total || 0, weakeningBreathRoll: roll?.total ?? null };
}

// fixpass#662 (Resistance use settlement, face 1): the ability_use row moved
// OUT of the roll — the row is an APPLIED claim ("reduced damage by N" — the
// #628 canon: the row claims exactly what was applied), and the roll happens
// BEFORE the hit's resolution is knowable (the FT-015 intercept skip and the
// Path-3 malformed-formula refusal can still skip the primary leg the
// reduction shaped). The row + the skip release settle at resolution
// (settleResistanceUse below); the once-per-turn CLAIM stays here,
// synchronous, BEFORE the first await (#580 same-tick doctrine — a same-tick
// second damage roll must see the claim and cannot double-spend the use).
function rollResistanceReduction(target, damageType, campaignName) {
    const resTargetEffects = getRuntimeValue('campaign', 'targetEffects') || [];
    const resEffectOnTarget = resTargetEffects.find(te => te.target === target?.name && te.effect === 'resistance_damage_reduction');
    const applies = resEffectOnTarget && damageType && resEffectOnTarget.chosenType?.toLowerCase() === damageType.toLowerCase();
    if (!applies) return { resistanceReduction: 0, resistanceRoll: null, resistanceRolled: false };
    if (getRuntimeValue(target?.name, 'resistanceUsedThisTurn', campaignName) === true) return { resistanceReduction: 0, resistanceRoll: null, resistanceRolled: false };
    const resRoll = rollExpression('1d4');
    const resistanceReduction = resRoll?.total || 0;
    setRuntimeValue(target?.name, 'resistanceUsedThisTurn', true, campaignName);
    return { resistanceReduction, resistanceRoll: resRoll?.total ?? null, resistanceRolled: true };
}

// fixpass#662 (Resistance use settlement, face 1): adjudicated at RESOLUTION —
// after rollAndApplySecondaryPlainDamage knows the hit's shape. On
// primaryLegSkipped (the rolled reductions never reached the engine — the
// FT-015 Boon-intercept skip, the Path-3 malformed-formula refusal) the
// creature never took reduced damage, so (a) NO ability_use row — the rolled
// value is not what applied (#628 canon; the row used to log at ROLL time
// and claim a reduction that never landed), and (b) the once-per-turn claim
// RELEASES — the RAW economy is per BENEFIT (2024: "the creature reduces the
// total damage taken by 1d4. A creature can benefit from this spell only once
// per turn." — public/data/2024/spells.json Resistance): no benefit, no
// consumption. The release writes the same false shape the turn-boundary
// re-arm writes (turnStartEffects.clearResistanceUsedThisTurnFlags), awaited
// per that lane's sequential-write discipline (pitfall 21). Otherwise the
// reduction shaped the total that DID reach the engine — the #624
// engine-refusal edge included (there the reduced total reached the engine,
// #659's documented adjudication): the row logs exactly as before.
async function settleResistanceUse({ target, resistanceRolled, resistanceReduction, primaryLegSkipped, campaignName }) {
    if (!resistanceRolled) return;
    if (primaryLegSkipped) {
        await setRuntimeValue(target?.name, 'resistanceUsedThisTurn', false, campaignName);
        return;
    }
    addEntry(campaignName, {
        type: 'ability_use',
        characterName: target?.name,
        abilityName: 'Resistance',
        description: `${target?.name} reduced damage by ${resistanceReduction} (1d4) via Resistance.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[resistance] Error:", e); });
}

function withRayReduction(applyResult, rayReduction) {
    return rayReduction > 0 ? { ...applyResult, rayOfEnfeebleReduction: rayReduction } : applyResult;
}

// MA-0530: flat_damage_secondary constant ("1") has no dice to roll —
// resolve verbatim dice-less (MA-0322 lineage); flat NEVER doubles on crit —
// rollExpressionDoubled returns null for constants (CLA-281).
function resolveSecondaryRoll(secondaryFormula, isAutoCrit) {
    const rolled = isAutoCrit ? rollExpressionDoubled(secondaryFormula) : rollExpression(secondaryFormula);
    if (rolled) return rolled;
    const flat = parseConstant(secondaryFormula);
    return flat != null ? { total: flat, rolls: [], modifier: 0 } : null;
}

async function rollAndApplySecondaryDamage({ combatSummary, target, context, secondaryFormula, secondaryName, secondaryDamageType, damageSequenceId, campaignName, characters, characterName }) {
    const secondaryRollResult = resolveSecondaryRoll(secondaryFormula, context?.isAutoCrit);
    if (!secondaryRollResult) return null;

    const secondaryTotal = computeGwfAdjustedSecondaryTotal(secondaryRollResult, context?.playerStats, secondaryDamageType);
    const secondaryRawDamage = secondaryTotal;
    const secondaryIgnoreResistance = (context?.playerStats && hasIgnoreResistance(context.playerStats, secondaryDamageType)) || false;
    const secondaryApplyResultData = await applyDamageToTarget(combatSummary, target.name, secondaryRawDamage, [secondaryDamageType], { campaignName, characters: characters, ignoreResistance: secondaryIgnoreResistance, attackerName: characterName, suppressHpLog: true, damageSequenceId, skipConcentration: true });
    // fixpass#652 (secondary-leg ??-face, #613 honest-null contract — the
    // secondary sibling of #646's landed primary-leg fix): the old
    // `secondaryApplyResultData?.finalDamage ?? secondaryRawDamage` claimed the
    // RAW roll total on an engine REFUSAL (null applyResult — corrupt-HP leg /
    // unusable raw) or an INTERCEPTED row (damageDealt, never finalDamage), and the fabricated number fed totalDamageDealt → the
    // hp_change delta/oldHp frame, the breakdown chip, the log/popup
    // secondaryFinalDamage fields, and the MA-1645 secondary-scope rider pool
    // (resolveHitRiderDamage). Honest read: null on refusal (loud engine
    // contract), damageDealt on intercept, the applied number otherwise; the
    // breakdown consumer gates on != null (see buildDamageBreakdown) so a
    // refusal claims NO chip.
    const secondaryFinalDamage = resolveAppliedDamage(secondaryApplyResultData, secondaryApplyResultData?.intercepted);
    if (secondaryApplyResultData && secondaryApplyResultData.finalDamage > 0) {
        endInvisibilityOnHostileAction(characterName, campaignName);
    }
    const secondaryResult = {
        name: secondaryName,
        formula: secondaryFormula,
        rolls: secondaryRollResult.rolls,
        total: secondaryTotal,
        modifier: secondaryRollResult.modifier,
        damageType: secondaryDamageType,
        finalDamage: secondaryFinalDamage,
        resistanceDetails: secondaryApplyResultData?.resistanceDetails || [],
        // Temp-HP absorb frame rides the combined-row merge (damageHandlerUtils
        // .mergeTempHpAbsorb) so a THP-eaten leg is disclosed on the ONE
        // hp_change row instead of inflating the damage delta.
        tempHpAbsorb: secondaryApplyResultData?.tempHpAbsorb || null,
    };
    return { secondaryResult, secondaryFinalDamage, applyResult: secondaryApplyResultData };
}

// MA-0889: advantage-gated secondary rider (Goblin Boss Scimitar/Shortbow —
// "plus 1d4 … if the attack roll had Advantage"). The rider fires ONLY when
// the attack was resolved with Advantage, read honestly from the campaign
// lastAttack.forcedMode stamp the attack resolver writes post-roll
// (storeCampaignLastAttack — the same channel the advantage-rig te
// `next_attack_advantage` lands on, forcedMode:"advantage", incl. Restore
// Balance cancellation). No advantage → rider skipped, primary-only damage,
// honest `secondary_damage_skipped` log. Rows without the discriminator
// (null) — the MA-0426/0531 additive-rider family — stay byte-identical
// always-roll.
function secondaryRiderBlockedByAdvantageGate(context, lastAttack) {
    return context?.secondaryCondition === 'advantage' && lastAttack?.forcedMode !== 'advantage';
}

// Refusal honesty (artifact head #6, fixpass#624): an engine refusal (null
// applyResult — applyDamage.js:1287/:1288/:1290/:1324; the LIVE co-occurrence
// with an ACTIVE ray reduction is :1324's #395 monster-leg corrupt-HP refusal)
// must NEVER be stamped. withRayReduction deliberately does not paper over a
// null input (no-fallback constitution): its spread would fabricate a
// { rayOfEnfeebleReduction } stand-in carrying no finalDamage — truthy, so it
// slips past every !applyResult guard downstream (popup damageApplied verdict,
// hit-clause riders) and past resolveAppliedDamage's honest-null (#613). The
// three stamp sites below guard instead: a refusal stays null — this lane's
// canonical no-apply shape (the no-secondary early return, the no-target init).
async function rollAndApplySecondaryPlainDamage({ context, combatSummary, target, reducedTotal, damageType, ignoreResistance, rayReduction, characters, campaignName, characterName, name, lastAttack }) {
    if (!context?.autoDamageSecondaryFormula) {
        const primaryApplyResult = await applyDamageToTarget(combatSummary, target.name, reducedTotal, [damageType], { campaignName, characters: characters, ignoreResistance: ignoreResistance, attackerName: characterName, suppressHpLog: true });
        return { applyResult: primaryApplyResult ? withRayReduction(primaryApplyResult, rayReduction) : null, secondaryResult: null, secondaryFinalDamage: 0 };
    }
    const secondaryFormula = context.autoDamageSecondaryFormula;
    const secondaryName = context.autoDamageSecondaryName || name;
    if (secondaryRiderBlockedByAdvantageGate(context, lastAttack)) {
        addEntry(campaignName, {
            type: 'automation',
            automationType: 'secondary_damage_skipped',
            characterName: characterName,
            abilityName: secondaryName,
            targetName: target?.name || null,
            reason: 'no advantage',
            description: `${secondaryName} rider skipped — the attack roll did not have Advantage; primary damage only.`,
            timestamp: Date.now(),
        }).catch((e) => { console.error('[MA-0889] Error logging secondary damage skip:', e); });
        const primaryApplyResult = await applyDamageToTarget(combatSummary, target.name, reducedTotal, [damageType], { campaignName, characters: characters, ignoreResistance: ignoreResistance, attackerName: characterName, suppressHpLog: true });
        return { applyResult: primaryApplyResult ? withRayReduction(primaryApplyResult, rayReduction) : null, secondaryResult: null, secondaryFinalDamage: 0 };
    }
    const secondaryDamageType = context.autoDamageSecondaryDamageType;
    const damageSequenceId = `seq_${Date.now()}_${Math.random()}`;
    const secondaryOutcome = await rollAndApplySecondaryDamage({ combatSummary, target, context, secondaryFormula, secondaryName, secondaryDamageType, damageSequenceId, campaignName, characters, characterName });
    // fixpass#662 (Path-3 refusal edge — malformed secondary formula): the
    // secondary roll resolved null (neither dice nor constant — a data-
    // authoring face; the 2026-12-18 read-only check found every authored
    // secondary formula in monsters.json + both spells.json parses cleanly,
    // so no LIVE row reaches this edge today), and the whole compound hit
    // bails HERE — the primary pool (reducedTotal) never reaches the engine
    // either. Same unconsumed-reduction class as the FT-015 skip below: the
    // rolled reductions only ever shaped the never-applied primary pool, so
    // the skip is stamped explicitly — buildReductionDisclosure gates on it
    // (no-claim baseline) and settleResistanceUse releases the once-per-turn
    // claim + suppresses the applied-claim row.
    if (!secondaryOutcome) return { applyResult: null, secondaryResult: null, secondaryFinalDamage: 0, primaryLegSkipped: true };

    // FT-015: when the SECONDARY leg alone reduced a Boon-of-Recovery holder
    // to 0 HP, checkBoonOfRecoveryLastStand rewrote HP to its granted floor
    // (1 + half max) and latched the one-shot. Applying the primary leg of the
    // SAME hit next would read that freshly-intercepted HP as oldHp and shave it
    // a second time (HP 72 -> 45). The whole hit is consumed by the intercept,
    // so skip the primary leg and bubble the interception so HP stays at the
    // intercepted value. Relentless Endurance / Death Ward / non-holders keep the
    // primary leg below byte-identical (their floor-clamp already prevents a
    // re-kill at HP 1).
    if (secondaryOutcome.applyResult?.intercepted && secondaryOutcome.applyResult?.interceptedFeature === 'Boon of Recovery') {
        clearReTriggeredSequence(damageSequenceId);
        // fixpass#659 (intercept-path disclosure, FT-015): the skip is stamped
        // EXPLICITLY — one of the TWO returns where the rolled reductions never
        // reached the engine (the other: the Path-3 malformed-formula refusal
        // above, #662): the primary pool (reducedTotal) is never applied, and
        // the hit's applied damage is the secondary leg's damageDealt, which
        // never saw them. buildReductionDisclosure gates on it; a PRIMARY-leg
        // Boon intercept (the normal return below) keeps the flag absent — the
        // primary DID apply, the reductions were consumed, disclosure stands.
        return { applyResult: secondaryOutcome.applyResult, secondaryResult: secondaryOutcome.secondaryResult, secondaryFinalDamage: 0, primaryLegSkipped: true };
    }

    const totalConcentrationDamage = reducedTotal + secondaryOutcome.secondaryResult.total;
    const primaryApplyResult = await applyDamageToTarget(combatSummary, target.name, reducedTotal, [damageType], { campaignName, characters: characters, ignoreResistance: ignoreResistance, attackerName: characterName, suppressHpLog: true, damageSequenceId, concentrationTotalDamage: totalConcentrationDamage });
    clearReTriggeredSequence(damageSequenceId);
    return { applyResult: primaryApplyResult ? withRayReduction(primaryApplyResult, rayReduction) : null, secondaryResult: secondaryOutcome.secondaryResult, secondaryFinalDamage: secondaryOutcome.secondaryFinalDamage };
}

// Dismiss hygiene (save-dismissed sweep family, 2026-11-05): an un-rolled
// Dismiss broadcasts ONLY `save-dismissed` (SavePromptModal.jsx) and never a
// save-result, so this waiter carries a promptId-gated companion that detaches
// BOTH listeners and resolves NEUTRAL ({dismissed:true, success:true}) — the
// same shape as StepsOfTheFeyTauntModal's waitForSaveResult. Without it the
// damage pipeline stranded forever on an abandoned prompt and both listeners
// leaked on the window.
//
// fixpass#871 (:1127 BATCH-4 fleet — #816 retire-echo honest-exit): the
// admin-clear / campaign-DELETE lanes null-echo every live savePrompt-* key
// before the wipe (campaigns-admin.js publishPromptRetireEchoes) and
// SavePromptModal retires its queued prompt SILENTLY on that echo — neither
// window event fires, so this wait used to strand the damage pipeline forever.
// The retire-echo listener rides the ONE shared campaign SSE connection
// (subscribeToSSE — never a second EventSource) and detects the null echo
// naming THIS pending prompt through the shared detector
// (parseRetiredSavePromptEcho + findPendingSavePromptByKeySuffix, the fleet's
// one canonical parse+match). Honest exit: resolve {refused:true} — the
// caller's neutral leg (damage NOT doubled, no fabricated save verdict) with
// the shared save_refused row. The falsifier: a normal resolve/dismiss
// dispatches its window event BEFORE the cleared-key echo publishes, so the
// listener is already detached — a trailing hygiene echo is inert.
function waitForSaveResult(campaignName, promptId, targetName) {
    return new Promise(resolve => {
        const handleSaveResult = (event) => {
            if (event.detail.promptId !== promptId) return;
            detachRetireEcho();
            window.removeEventListener('save-result', handleSaveResult);
            window.removeEventListener('save-dismissed', handleSaveDismissed);
            resolve(event.detail);
        };
        const handleSaveDismissed = (event) => {
            if (event.detail.promptId !== promptId) return;
            detachRetireEcho();
            window.removeEventListener('save-dismissed', handleSaveDismissed);
            window.removeEventListener('save-result', handleSaveResult);
            resolve({ dismissed: true, success: true });
        };
        const handleRetireEcho = (event) => {
            const keySuffix = parseRetiredSavePromptEcho(event, campaignName);
            if (!keySuffix) return;
            if (!findPendingSavePromptByKeySuffix([{ targetName, promptId }], keySuffix)) return;
            detachRetireEcho();
            window.removeEventListener('save-result', handleSaveResult);
            window.removeEventListener('save-dismissed', handleSaveDismissed);
            resolve({ refused: true, promptId });
        };
        const detachRetireEcho = subscribeToSSE(campaignName, handleRetireEcho);
        window.addEventListener('save-result', handleSaveResult);
        window.addEventListener('save-dismissed', handleSaveDismissed);
    });
}

// fixpass#871 (#295 law — behavior-preserving extraction): the CLA-080
// failed-save DELTA leg of resolveDeathStrike, moved VERBATIM (the #507
// resolveFailedPlayerSave fail-arm extraction shape) so the caller's own-scope
// branch density stays within the lint ceiling — the leg's branches now count
// against THIS function's scope. Returns the merged apply result: the base
// result when truthy, else the delta leg's (the former `if (!applyResult)
// applyResult = dsApplyResult` merge).
async function applyDeathStrikeDeltaLeg({ applyResult, context, combatSummary, target, characters, campaignName, characterName, adjustedTotal, formula, rolls, modifier, damageType, dsSaveDc, dsSaveType, dsSaveBonus, dsSaveResult, setPopupHtml, logEntry }) {
    // CLA-080: the base damage was already applied eagerly above, so a
    // failed save pays only the EXTRA half as a delta leg — applying
    // 2× here on top of the base dealt 3× total. RAW: total = 2× base.
    const deltaTotal = adjustedTotal;
    const doubledTotal = adjustedTotal * 2;
    const ignoreResistance = (context?.playerStats && hasIgnoreResistance(context.playerStats, damageType)) || false;

    logEntry({
        type: 'roll',
        characterName,
        rollType: 'save-damage',
        name: 'Death Strike',
        formula: `+1× ${formula}`,
        rolls,
        total: deltaTotal,
        modifier,
        damageType,
        targetName: target.name,
        saveType: dsSaveType,
        saveDc: dsSaveDc,
        saveResult: dsSaveResult.success ? 'success' : 'failure',
        saveRoll: dsSaveResult.roll,
        saveBonus: dsSaveBonus,
        saveRawRolls: dsSaveResult.rawRolls,
        finalDamage: null,
        description: `${target.name} failed the save — ${characterName}'s attack damage doubled (total ${doubledTotal}); extra ${deltaTotal} applied on top of the base already dealt.`,
        note: 'death_strike_double_delta',
    });

    const dsApplyResult = await applyDamageToTarget(combatSummary, target.name, deltaTotal, [damageType], { campaignName, characters, ignoreResistance: ignoreResistance || false, attackerName: characterName });
    setPopupHtml(prev => ({
        ...prev,
    }));
    return applyResult ? applyResult : dsApplyResult;
}

async function resolveDeathStrike({ applyResult, context, combatSummary, target, characters, campaignName, characterName, adjustedTotal, formula, rolls, modifier, damageType, setPopupHtml, logEntry }) {
    const storedEffects = getRuntimeValue('campaign', 'targetEffects') || [];
    const deathStrikeEffect = storedEffects.find(te => te.effect === 'death_strike' && te.target === target?.name);
    if (!deathStrikeEffect || !target) return applyResult;

    const dsSaveDc = deathStrikeEffect.saveDc;
    const dsSaveType = deathStrikeEffect.saveType;
    if (dsSaveDc && dsSaveType) {
        const promptId = utils.guid();
        sendSavePrompt(campaignName, {
            promptId,
            targetName: target.name,
            saveType: dsSaveType,
            saveDc: dsSaveDc,
            sourceName: 'Death Strike',
            dcSuccess: false,
            advantage: false,
            disadvantage: false,
        });
        const dsSaveResult = await waitForSaveResult(campaignName, promptId, target.name);
        // The live save-result dispatch (SavePromptModal buildResultDispatchDetail
        // and the App.jsx redispatch) emits saveBonus — never a bare bonus.
        // ONE read shape shared by the failure delta row and the
        // success-verdict row.
        const dsSaveBonus = dsSaveResult.saveBonus ?? dsSaveResult.bonus;
        if (dsSaveResult.refused) {
            // fixpass#871 (:1127 BATCH-4 fleet — #816 retire-echo honest-exit):
            // the GM's clear/delete retired the prompt mid-flight — no roll was
            // adjudicated, so damage is NOT doubled and no fabricated save_result
            // row is written; only the honest refusal trace lands (the shared
            // save_refused row). The death_strike te eviction below still runs —
            // parity with the dismissed branch (the one-shot effect is consumed
            // by any terminal resolution; the campaign wipe already removed it).
            await logSaveRefusedExternally(campaignName, {
                casterName: characterName,
                abilityName: 'Death Strike',
                targetName: target.name,
                saveDc: dsSaveDc,
                saveType: dsSaveType,
                logPrefix: '[deathStrike]',
            });
        } else if (dsSaveResult.dismissed) {
            // Neutral refusal row (save-dismissed family): no roll was
            // adjudicated, so damage is NOT doubled and no fabricated
            // save_result row is written — only the honest dismissal trace.
            await logSaveDismissed(campaignName, {
                casterName: characterName,
                abilityName: 'Death Strike',
                targetName: target.name,
                saveDc: dsSaveDc,
                saveType: dsSaveType,
                logPrefix: '[deathStrike]',
            });
        } else if (!dsSaveResult.success) {
            // fixpass#871 (#295 law — behavior-preserving extraction): the
            // CLA-080 delta leg moved verbatim into the module-level
            // applyDeathStrikeDeltaLeg above so THIS function's own-scope
            // branch density stays within the lint ceiling (the leg's branches
            // count against the helper's scope). The merged result reassigns
            // applyResult exactly as the former in-branch merge did.
            applyResult = await applyDeathStrikeDeltaLeg({ applyResult, context, combatSummary, target, characters, campaignName, characterName, adjustedTotal, formula, rolls, modifier, damageType, dsSaveDc, dsSaveType, dsSaveBonus, dsSaveResult, setPopupHtml, logEntry });
        } else {
            // Every adjudicated resolution logs: the success verdict gets its
            // own save_result row (mirrors the saveOnlyHandler / rider-lane
            // "succeeded — no effect" shape) — the te eviction below used to
            // consume the effect with zero audit trail.
            logEntry({
                type: 'save_result',
                characterName,
                targetName: target.name,
                saveDc: dsSaveDc,
                saveType: dsSaveType,
                success: true,
                roll: dsSaveResult.roll,
                total: dsSaveResult.total,
                saveBonus: dsSaveBonus,
                description: `${target.name} succeeded on ${dsSaveType} save (DC ${dsSaveDc}) — Death Strike: ${characterName}'s attack damage is not doubled.`,
            });
        }
    }
    const cleanedEffects = storedEffects.filter(te => te.effect !== 'death_strike' || te.target !== target.name);
    writeTargetEffectsBucket(cleanedEffects, campaignName);
    return applyResult;
}

function applyRamProneCondition(target, campaignName, logEntry) {
    let wroteProne = false;
    if (target.type === 'player') {
        const conditions = getRuntimeValue(target.name, 'activeConditions', campaignName) || [];
        if (Array.isArray(conditions) && !conditions.some(c => String(c).toLowerCase() === 'prone')) {
            setRuntimeValue(target.name, 'activeConditions', [...conditions, 'Prone'], campaignName);
            wroteProne = true;
        }
    } else {
        const conditions = getRuntimeValue(target.name, 'activeConditions') || [];
        if (!conditions.some(c => String(c).toLowerCase() === 'prone')) {
            setRuntimeValue(target.name, 'activeConditions', [...conditions, 'Prone'], campaignName);
            wroteProne = true;
        }
    }
    // Idempotent ram hits (target already Prone — the write above is skipped)
    // must stay silent: no false "Prone applied" row, no duplicate badge event.
    if (!wroteProne) return;
    logEntry({
        type: 'condition',
        action: 'applied',
        characterName: target.name,
        condition: 'Prone',
        reason: 'Power of the Wilds (Ram)',
        timestamp: Date.now(),
    });
    window.dispatchEvent(new CustomEvent('combat-summary-updated'));
}

function resolveBardicInspirationFlags(context, characterName, campaignName) {
    const playerStats = context?.playerStats;
    return {
        offense: context?.bardicInspirationOffense || (playerStats ? hasBardicInspirationOffense(playerStats, campaignName) : false),
        dieSize: context?.bardicInspirationOffenseDieSize || getBardicInspirationDieSize(characterName, campaignName) || (playerStats ? getBardicInspirationDieSizeFromClass(playerStats) : null),
    };
}

function resolveEmpoweredSpellFlags(context) {
    const playerStats = context?.playerStats;
    return {
        empoweredSpell: context?.empoweredSpell || (playerStats ? hasEmpoweredSpell(playerStats) : false),
        empoweredSpellChaMod: context?.empoweredSpellChaMod || getChaModifier(playerStats),
    };
}

function attachInspirationEmpoweredFlags(popupData, context, characterName, campaignName) {
    const bardic = resolveBardicInspirationFlags(context, characterName, campaignName);
    const empowered = resolveEmpoweredSpellFlags(context);
    popupData.bardicInspirationOffense = bardic.offense;
    popupData.bardicInspirationOffenseDieSize = bardic.dieSize;
    popupData.empoweredSpell = empowered.empoweredSpell;
    popupData.empoweredSpellChaMod = empowered.empoweredSpellChaMod;
    popupData.spellName = context?.spellName || '';
}

function attachPiercerFlag(popupData, context, characterName, campaignName) {
    // Check for Piercer - Puncture availability
    const isPiercing = (popupData.damageType || '').toLowerCase() === 'piercing';
    const hasPiercerFeat = context?.playerStats?.reactions?.some(r =>
        r.automation?.type === 'piercer_puncture'
    ) || false;
    const punctureUsed = hasPiercerFeat ? getRuntimeValue(characterName, 'piercerPunctureUsedThisTurn', campaignName) : false;
    popupData.piercerPuncture = isPiercing && hasPiercerFeat && !punctureUsed;
}

function resolveWeaponTypeFlags(context) {
    // Determine weapon type for popup
    const isUnarmedStrike = context?.isUnarmedStrike || false;
    const isMelee = context?.isMelee != null ? context.isMelee : (context?.damageType === 'ranged' ? false : true);
    return { isUnarmedStrike, isMelee };
}

function attachSavageAttackerFlag(popupData, context, characterName, campaignName, { isMelee, isUnarmedStrike }) {
    // Check for Savage Attacker availability
    const hasSavageAttacker = context?.playerStats?.automation?.passives?.some(p => p.type === 'passive_rule' && p.effect === 'reroll_damage_once_per_turn') || false;
    const isMeleeOrUnarmed = (isMelee || isUnarmedStrike);
    const saUsed = hasSavageAttacker ? getRuntimeValue(characterName, '_Savage_Attacker_usedRound', campaignName) : false;
    popupData.savageAttacker = hasSavageAttacker && isMeleeOrUnarmed && !saUsed;
}

function attachPopupFeatureFlags(popupData, context, characterName, campaignName) {
    attachInspirationEmpoweredFlags(popupData, context, characterName, campaignName);
    attachPiercerFlag(popupData, context, characterName, campaignName);
    const { isUnarmedStrike, isMelee } = resolveWeaponTypeFlags(context);
    popupData.weaponType = isUnarmedStrike ? 'unarmed' : (isMelee ? 'melee' : 'ranged');
    attachSavageAttackerFlag(popupData, context, characterName, campaignName, { isMelee, isUnarmedStrike });
}

async function applyDamageForTarget({ context, target, combatSummary, characters, campaignName, characterName, attackerName, damageType, adjustedTotal, name }) {
    const lastAttack = await getRuntimeValue('campaign', 'lastAttack', campaignName) || null;
    const attackHit = context?.isOpportunityAttack && lastAttack?.hit === true && lastAttack?.attackerName === characterName;
    if (attackHit) {
        await applySentinelHalt(target, characterName, characters, campaignName);
    }
    const attacker = attackerName || characterName;
    const { rayReduction, rayOfEnfeebleRoll } = rollRayOfEnfeebleReduction(attacker);
    const { weakeningReduction, weakeningBreathRoll } = rollWeakeningBreathReduction(attacker);
    const { resistanceReduction, resistanceRoll, resistanceRolled } = rollResistanceReduction(target, damageType, campaignName);
    // fixpass#1279 (S251 F1): the 2014 half-damage rider — halve the rolled
    // total (floor) BEFORE the die reductions (the book: the target "deals only
    // half damage"; the 2024/Weakening/Resistance legs then subtract as before —
    // a mixed-campaign creature carrying both faces composes halve-then-
    // subtract). No disclosure fields are stamped: the halving rolls no die
    // (the row's ray fields stay at their honest no-reduction baseline) and the
    // renderer follow-on is reported, not fabricated.
    const rayOfEnfeebleHalved = rayOfEnfeebleHalfDamageApplies(attacker, lastAttack, context);
    const halvedTotal = rayOfEnfeebleHalved ? Math.floor(adjustedTotal / 2) : adjustedTotal;
    const reducedTotal = Math.max(0, halvedTotal - rayReduction - weakeningReduction - resistanceReduction);
    const ignoreResistance = (context?.playerStats && hasIgnoreResistance(context.playerStats, damageType)) || false;

    const { applyResult, secondaryResult, secondaryFinalDamage, primaryLegSkipped } = await rollAndApplySecondaryPlainDamage({
        context, combatSummary, target, reducedTotal, damageType, ignoreResistance, rayReduction, characters, campaignName, characterName, name, lastAttack,
    });
    // fixpass#662: the Resistance use settles at RESOLUTION — the row (an
    // applied claim) or the claim release, gated on the same skip flag the
    // disclosure builder reads (one decision point, one flag).
    await settleResistanceUse({ target, resistanceRolled, resistanceReduction, primaryLegSkipped, campaignName });
    return { applyResult, secondaryResult, secondaryFinalDamage, primaryLegSkipped, rayReduction, rayOfEnfeebleRoll, weakeningReduction, weakeningBreathRoll, resistanceReduction, resistanceRoll };
}

function resolveCurrentHp(target) {
    if (!target) return 0;
    return target.type === 'player' ? (getRuntimeValue(target.name, 'currentHitPoints') ?? target.currentHp) : target.currentHp;
}

// fixpass#659 (intercept-path disclosure adjudication, FT-015 lane): the six
// reduction fields are APPLIED-CLAIM fields — every consumer renders them as
// damage adjustments (LogRollEntry RollModifierBadges '-1d8 [Enfeeblement]: -N'
// / '-1d4 [Resistance]: -N'; DiceRollResult RollAdjustmentNotices the same
// notices), and the lane contract stamps only what applied (#628's finalDamage
// canon — "the row claims exactly what was applied"; #613 honest-null). On the
// FT-015 Boon-intercept path the primary leg is SKIPPED: the rolled reductions
// only ever shaped the skipped primary pool, and the hit's applied damage is
// the secondary leg's damageDealt, which never saw them — disclosing the rolled
// values claims a reduction ledger that never applied (the row's '→ N final'
// summary would not reconcile), while the engine's own stamped record agrees
// (the intercept return carries no withRayReduction stamp — #639). Honest
// shape: the no-claim fields — the same baseline the builders stamp when no
// reduction rolled at all. The refusal path (null applyResult) keeps
// disclosing (#624's pin): there the reduced total DID reach the engine.
function buildReductionDisclosure({ primaryLegSkipped, rayReduction, rayOfEnfeebleRoll, weakeningReduction, weakeningBreathRoll, resistanceReduction, resistanceRoll }) {
    if (primaryLegSkipped) {
        return {
            rayOfEnfeebleReduction: 0,
            rayOfEnfeebleRoll: null,
            weakeningBreathReduction: 0,
            weakeningBreathRoll: null,
            resistanceReduction: 0,
            resistanceRoll: null,
        };
    }
    return {
        rayOfEnfeebleReduction: rayReduction,
        rayOfEnfeebleRoll: rayOfEnfeebleRoll,
        weakeningBreathReduction: weakeningReduction || 0,
        weakeningBreathRoll: weakeningBreathRoll ?? null,
        resistanceReduction,
        resistanceRoll,
    };
}

function buildPlainDamageLogData({ characterName, name, modifier, formula, rolls, displayRolls, gwfBaseRolls, gwfDisplayRolls, target, damageType, adjustedTotal, appliedDamage, isCrit, primaryLegSkipped, rayReduction, rayOfEnfeebleRoll, weakeningReduction, weakeningBreathRoll, resistanceReduction, resistanceRoll }) {
    return {
        type: 'roll',
        characterName,
        rollType: 'damage',
        name,
        formula: isCrit ? formatDamageFormula(formula, rolls, true) : formula,
        rolls: displayRolls,
        total: adjustedTotal,
        modifier,
        damageType,
        targetName: target?.name,
        // fixpass#628 (||-face sweep, #613 honest-null contract): the old
        // `appliedDamage || reducedTotal` claimed the RAW pre-application total
        // whenever the engine REFUSED (appliedDamage null — no damage was
        // applied) or resolved a legitimate 0 (immunity/resistance floor). The
        // row now claims exactly what was applied: null on refusal (the
        // codebase's no-claim marker — logService.js:104's '→ N final' summary
        // gates on `!= null`, and the twin lane's pre-apply rows stamp the same
        // null), 0 on a resolved floor, the applied number otherwise.
        finalDamage: appliedDamage,
        note: 'combined_damage_roll',
        isCrit,
        gwfApplied: gwfDisplayRolls !== gwfBaseRolls,
        gwfOriginalRolls: gwfDisplayRolls !== gwfBaseRolls ? gwfBaseRolls : null,
        gwfDisplayRolls: gwfDisplayRolls,
        ...buildReductionDisclosure({ primaryLegSkipped, rayReduction, rayOfEnfeebleRoll, weakeningReduction, weakeningBreathRoll, resistanceReduction, resistanceRoll }),
    };
}

function buildPlainPopupData({ name, formula, rolls, modifier, context, target, damageType, adjustedTotal, total, isCrit, gwfBaseRolls, gwfDisplayRolls, primaryLegSkipped, rayReduction, rayOfEnfeebleRoll, weakeningReduction, weakeningBreathRoll, resistanceReduction, resistanceRoll }) {
    return {
        type: 'damage',
        name,
        formula,
        rolls,
        bonus: 0,
        modifier,
        dc: context?.dc,
        dcType: context?.dcType,
        dcSuccess: context?.dcSuccess,
        damageType,
        targetName: target?.name,
        total: adjustedTotal,
        adjustedTotal: adjustedTotal,
        elementalAdeptBonus: adjustedTotal > total ? adjustedTotal - total : 0,
        isCrit,
        gwfApplied: gwfDisplayRolls !== gwfBaseRolls,
        gwfOriginalRolls: gwfDisplayRolls !== gwfBaseRolls ? gwfBaseRolls : null,
        gwfDisplayRolls: gwfDisplayRolls,
        tavernBrawlerRerolls: context?.tavernBrawlerRerolls || null,
        ...buildReductionDisclosure({ primaryLegSkipped, rayReduction, rayOfEnfeebleRoll, weakeningReduction, weakeningBreathRoll, resistanceReduction, resistanceRoll }),
    };
}

function applyPopupApplyResult(popupData, { applyResult, appliedDamage, targetMaxHp, isIntercepted }) {
    if (!applyResult) return;
    popupData.targetCurrentHp = applyResult.newHp;
    popupData.targetOldHp = applyResult.oldHp;
    popupData.targetMaxHp = targetMaxHp;
    popupData.damageApplied = true;
    popupData.finalDamage = appliedDamage || applyResult.finalDamage;
    popupData.damageReduced = applyResult.damageReduced;
    if (isIntercepted) {
        popupData.interceptedFeature = applyResult.interceptedFeature;
    }
    if (applyResult.holyAuraSaveResult) {
        popupData.holyAuraSaveResult = applyResult.holyAuraSaveResult;
    }
}

// Store damage rolls for later access (e.g., Piercer feat) — merge into existing lastAttack
async function storeDamageLastAttack({ context, campaignName, target, damageType, adjustedTotal, displayRolls, totalAppliedDamage }) {
    const { attackerName, targetName, attackName, spellName, statusEffects, affectedTargets } = context || {};
    const existingLastAttack = await getRuntimeValue('campaign', 'lastAttack', campaignName) || {};
    // fixpass#646 (??-face sweep, #613 honest-null contract; sibling of #628
    // site 9's buildSaveAttackDamageFields canon): the old
    // `applyResult?.finalDamage ?? adjustedTotal` claimed the RAW pre-
    // application total on an engine REFUSAL (null applyResult) or an
    // INTERCEPTED row (finalDamage absent — damageDealt carries the applied
    // amount), and `damageApplied: true` was a CONSTANT — the 'resolved' gates
    // in monsterJinx/GuardianProtection/RedirectAttack read exactly these two
    // fields, so a refused hit stamped a dealt one. Honest shape: the damage
    // ACTUALLY applied — 0 on refusal and on a resolved floor (damageApplied
    // false), the applied number otherwise; damageApplied is the engine-
    // processed predicate, never a constant.
    // Census two-leg fix 2026-12-29 (owner ruling): totalAppliedDamage is the
    // lane's COMBINED applied total (computeDamageOutcome totalDamageDealt —
    // primary applied + secondary applied); this writer stamps the record's ONE
    // canonical applied face for the WHOLE attack. The pre-fix primary-only
    // read undercounted two-leg attacks (absorbed primary + landed secondary
    // stamped 0/false — the 'resolved' gates read a dealt attack as un-dealt).
    // The totalDamageDealt sum is always a finite number (a refused leg's null
    // folds in addition); `?? 0` stays the writer's honest-absent idiom.
    const actualDamage = totalAppliedDamage ?? 0;
    setRuntimeValue('campaign', 'lastAttack', {
        ...existingLastAttack,
        // Always populate from context to ensure attack-based spells have these fields
        // even if the attack roll SSE hasn't arrived yet
        attackerName: attackerName || existingLastAttack.attackerName,
        targetName: targetName || existingLastAttack.targetName,
        attackName: attackName || spellName || existingLastAttack.attackName,
        rolls: displayRolls,
        rawDamage: adjustedTotal,
        primaryDamage: adjustedTotal,
        primaryDamageType: damageType,
        // fixpass#668 (plural-gap line remainder — #658's stamp law): the
        // family's ONE canonical shape — damageTypes: [damageType].filter(Boolean)
        // (handleAoeDamage buildAoeLastAttackData · damageRollback
        // storeSpellLastAttack · handleNpcSaveDamage buildSaveLastAttackEntry ·
        // useLoggedDiceRollEventHandlers buildSaveAttackDamageFields): the
        // array NEVER contains undefined. The old unconditional [damageType]
        // stamped [undefined] on an untyped hit — honest today only because
        // the sole caller gates on `popupData.damageType` (untyped plain hits
        // skip storage, pinned); the helper now owns its shape honesty.
        damageTypes: [damageType].filter(Boolean),
        actualDamage,
        damageApplied: actualDamage > 0,
        statusEffects: statusEffects || null,
        affectedTargets: affectedTargets || [target?.name].filter(Boolean),
    }, campaignName);
}

async function handleTwinPlainTarget({ combatSummary, context, target, campaignName, characterName, characters, name, formula, modifier, damageType, adjustedTotal, displayRolls, gwfBaseRolls, gwfDisplayRolls, setPopupHtml, logEntry }) {
    const twinTarget = combatSummary?.creatures?.find(c => c.name === context.metamagicTwinTarget);
    if (!twinTarget || twinTarget.name === target.name) return;

    logEntry({
        type: 'roll',
        characterName,
        rollType: 'damage',
        name: `${name} (Twinned)`,
        formula,
        rolls: displayRolls,
        total: adjustedTotal,
        modifier,
        damageType,
        targetName: twinTarget.name,
        finalDamage: null,
        note: 'twin_damage_roll_before_apply',
        gwfApplied: gwfDisplayRolls !== gwfBaseRolls,
        gwfOriginalRolls: gwfDisplayRolls !== gwfBaseRolls ? gwfBaseRolls : null,
        gwfDisplayRolls: gwfDisplayRolls,
    });

    const twinApplyResult = await applyDamageToTarget(combatSummary, twinTarget.name, adjustedTotal, [damageType], { campaignName, characters: characters, ignoreResistance: false, attackerName: characterName });

    if (twinApplyResult && twinApplyResult.finalDamage > 0) {
        endInvisibilityOnHostileAction(characterName, campaignName);
    }
    setPopupHtml(prev => ({
        ...prev,
        twinTargetName: twinTarget.name,
        twinFinalDamage: twinApplyResult?.finalDamage,
        twinTargetCurrentHp: twinApplyResult?.newHp,
        twinTargetMaxHp: twinTarget.type === 'player'
            ? (getRuntimeValue(twinTarget.name, 'hitPoints') ?? 0)
            : twinTarget.maxHp,
    }));
}

// #941 (a): characters is threaded to the multi leg exactly like the twin leg (:518) — applyDamageToTarget
// derives the player defense profile (resistances/immunities via resolveBaseDefenses), ward events, Dark Ones'
// Blessing and dominate-repeat context from it; characters:null silently dropped that player context on multi-hit.
// #941 (b): the multi leg publishes NO popup bytes. It used to write the twinTarget* namespace (:558-566),
// clobbering the twin handler's fields (:523-531) whenever both follow-ups were distinct. Renderer Venn: no
// popup consumer honors any multi-target second-target key, so inventing multiTarget* keys here would be dead
// payload — consumer gap reported, not papered over.
async function handleMultiPlainTarget({ combatSummary, context, target, campaignName, characterName, characters, name, formula, modifier, damageType, adjustedTotal, displayRolls, gwfBaseRolls, gwfDisplayRolls, logEntry }) {
    const multiTarget = combatSummary?.creatures?.find(c => c.name === context.multiTarget);
    if (!multiTarget || multiTarget.name === target.name) return;

    logEntry({
        type: 'roll',
        characterName,
        rollType: 'damage',
        name: `${name} (Words of Creation)`,
        formula,
        rolls: displayRolls,
        total: adjustedTotal,
        modifier,
        damageType,
        targetName: multiTarget.name,
        finalDamage: null,
        note: 'multi_damage_roll_before_apply',
        gwfApplied: gwfDisplayRolls !== gwfBaseRolls,
        gwfOriginalRolls: gwfDisplayRolls !== gwfBaseRolls ? gwfBaseRolls : null,
        gwfDisplayRolls: gwfDisplayRolls,
    });

    await applyDamageToTarget(combatSummary, multiTarget.name, adjustedTotal, [damageType], { campaignName, characters: characters, ignoreResistance: false, attackerName: characterName });
}

// MA-0553: monsters.json sizes include ranges ("Medium or Small" — Bandit);
// a plain includes() silently swallowed every hit-clause on such victims.
// Gate on the LARGEST size named; unknown sizes stay lenient.
// MA-1459: generalized to any ladder limit — Charged Tendril gates on
// 'Medium', the ram/grapple family stays at 'Large' via the named wrapper.
function isTargetSizeAtMost(size, limit) {
    if (!size) return true;
    const order = ['Tiny', 'Small', 'Medium', 'Large', 'Huge', 'Gargantuan'];
    const parts = String(size).split(/\s+or\s+/i).map(s => s.trim());
    let largest = 0;
    for (const part of parts) {
        const idx = order.indexOf(part);
        if (idx === -1) return false;
        if (idx > largest) largest = idx;
    }
    return largest <= order.indexOf(limit);
}

function isLargeOrSmallerTarget(size) {
    return isTargetSizeAtMost(size, 'Large');
}

function maybeApplyRamProne({ context, target, applyResult, campaignName, logEntry }) {
    if (!(context?.ramActive && context?.isMelee && target && applyResult)) return;
    if (!isLargeOrSmallerTarget(target.size)) return;
    applyRamProneCondition(target, campaignName, logEntry);
}

// MA-0010: monster attack-hit conditions (monsters.json hit_conditions +
// escape_dc, e.g. Aberrant Cultist Tentacle Lash → Grappled/Restrained).
// Applied on the resolved hit via the canonical activeConditions write path,
// with activeConditionMeta {dc, ability} so the target's condition badge
// (CharConditions) offers the escape save. Escape is a badge click —
// GM-enforced re-save; no token/movement grapple subsystem.
// SP-094: split hit-clause conditions by the victim's condition immunities so a
// Protection from Evil and Good ward (or any static/feature immunity) suppresses
// a Charmed/Frightened-on-hit rider from a warded attacker. Blocked conditions land
// an `automation blocked` refusal; the byte-identical path holds when nothing is
// immune (and when the attacker has no resolvable type). Returns whether the ward
// refusal was logged, so resolveHitClauseApplicableConditions can give every NON-ward
// immunity basis its honest suppression row instead of a silent skip (F-5.7-C
// family) — the ward case keeps exactly ONE row (this refusal), never a double trace.
function logWardedHitClauseBlock({ target, attackerName, sourceCreatureType, conditionKey, hitClause, campaignName, logEntry }) {
    if (!sourceCreatureType) return false;
    if (conditionKey !== 'charmed' && conditionKey !== 'frightened') return false;
    const pfegActive = (getRuntimeValue(target.name, 'activeBuffs', campaignName) || []).some(b => b.effect === 'protection_from_evil_and_good');
    if (!pfegActive) return false;
    const wardedTypes = getRuntimeValue(target.name, 'protectionFromEvilAndGoodWardedTypes', campaignName) || [];
    if (!wardedTypes.some(t => String(t).toLowerCase() === String(sourceCreatureType).toLowerCase())) return false;
    logEntry({
        type: 'automation blocked',
        characterName: target.name,
        sourceName: attackerName,
        abilityName: hitClause.attackName,
        description: `${target.name} can't be ${conditionKey.charAt(0).toUpperCase() + conditionKey.slice(1)} by ${attackerName} (${sourceCreatureType}) — Protection from Evil and Good.`,
        timestamp: Date.now(),
    });
    return true;
}

// F-5.7-C family (Class D log honesty — the hit-clause twin of #996's landed
// saveProcessing suppression row): a playerIsImmuneToCondition suppression whose
// basis is NOT the PFEG ward (static race / feature automation / active buff —
// indistinguishable at the boolean verdict without duplicating its formula,
// which would fabricate the basis) leaves the fleet's established suppression
// trace — the ward row's sibling shape ("X is immune to Y (…) — condition not
// applied.", type 'automation', automationType 'condition_immunity', the
// generic sibling of 'condition_immunity_aura') — instead of a silent skip.
// Same attribution as the sibling ward row (sourceName = attacker,
// abilityName = the hit clause's action name). Suppression BEHAVIOR unchanged
// (edition-neutral).
function logConditionImmunitySuppression({ target, attackerName, conditionKey, hitClause, logEntry }) {
    const label = conditionKey.charAt(0).toUpperCase() + conditionKey.slice(1);
    logEntry({
        type: 'automation',
        automationType: 'condition_immunity',
        characterName: target.name,
        sourceName: attackerName,
        abilityName: hitClause.attackName,
        description: `${target.name} is immune to ${label} — condition not applied.`,
        timestamp: Date.now(),
    });
}

function resolveHitClauseApplicableConditions({ hitClause, target, characters, combatSummary, attackerName, campaignName, logEntry }) {
    const targetCharacter = (characters || []).find(c => c.name === target.name);
    // SP-094: guarantee playerStats.name (computedStats omits it) so the PFEG
    // ward lookup keys correctly; preserve computedStats→character precedence.
    const targetStats = { ...(targetCharacter?.computedStats || targetCharacter || {}), name: target.name };
    const sourceCreatureType = resolveCreatureType((combatSummary?.creatures || []).find(c => c.name === attackerName));
    const applicable = [];
    for (const cond of hitClause.conditions) {
        if (targetStats && playerIsImmuneToCondition({ conditionKey: cond, playerStats: targetStats, getRuntimeValue, campaignName, sourceCreatureType })) {
            const wardedLogged = logWardedHitClauseBlock({ target, attackerName, sourceCreatureType, conditionKey: cond, hitClause, campaignName, logEntry });
            if (!wardedLogged) {
                logConditionImmunitySuppression({ target, attackerName, conditionKey: cond, hitClause, logEntry });
            }
            continue;
        }
        applicable.push(cond);
    }
    return applicable;
}

function applyHitClauseConditions({ hitClause, target, campaignName, logEntry, attackerName, characters, combatSummary }) {
    const conditions = resolveHitClauseApplicableConditions({ hitClause, target, characters, combatSummary, attackerName, campaignName, logEntry });
    if (conditions.length <= 0) return;
    const currentConditions = getRuntimeValue(target.name, 'activeConditions', campaignName) || [];
    const newConditions = [...currentConditions];
    for (const cond of conditions) {
        if (!newConditions.some(c => String(c).toLowerCase() === cond)) {
            newConditions.push(cond);
        }
    }
    setRuntimeValue(target.name, 'activeConditions', newConditions, campaignName);
    // MA-0019 provenance: always stamp the inflicting creature into meta
    // (escape dc/ability ride along when authored) so "by <source>"
    // prerequisites can be enforced. Additive for existing dc consumers.
    const existingMeta = getRuntimeValue(target.name, 'activeConditionMeta', campaignName) || {};
    const newMeta = { ...existingMeta };
    for (const cond of conditions) {
        newMeta[cond] = { ...(existingMeta[cond] || {}), source: attackerName };
        if (hitClause.escapeDc != null) {
            newMeta[cond].dc = hitClause.escapeDc;
            newMeta[cond].ability = 'str';
        }
    }
    setRuntimeValue(target.name, 'activeConditionMeta', newMeta, campaignName);
    const conditionLabels = conditions.map(c => c.charAt(0).toUpperCase() + c.slice(1)).join(', ');
    logEntry({
        type: 'condition',
        action: 'applied',
        characterName: target.name,
        condition: conditionLabels,
        reason: hitClause.reasonOverride || `${hitClause.attackName} (escape DC ${hitClause.escapeDc ?? '—'})`,
        note: hitClause.escapeDc != null
            ? `${target.name} is held by a tentacle — escape via the condition badge save (DC ${hitClause.escapeDc}, STR); Restrained lasts until the grapple ends.`
            : null,
        timestamp: Date.now(),
    });
    window.dispatchEvent(new CustomEvent('combat-summary-updated'));
}

// MA-1842: Apep Constrict ongoing grapple-damage grant — the row authors
// structured grapple_ongoing_damage:{dice,damage_type} (parseGrappleOngoingDamage,
// byte-inert for every sibling grapple row — Vine Blight/Constrictor Snake
// stay byte-identical). Rides the MA-0010 hit-clause AFTER the condition leg,
// so the rider arms only once Grappled actually stands on the victim
// (immunity-split victims get a refusal log, zero state). Registers the
// registered constrict_grapple te carrying inflictor + die + escape_dc
// (MA-0367 infernal-wound grant shape — registerTargetEffect REPLACE per
// (target,effect,source) means a re-constrict never duplicates the bleed),
// ONE rounds:100 backstop clock (§343) carrying the until:'combat' sweep
// marker DERIVED via sweepClassForRounds (owner ruling D5 2026-11-29).
// Honest framing: the RAW contract is INDETERMINATE ("until released"), so
// the PRIMARY enders stay the release lanes in constrictGrappleService.js —
// the victim-turn-start Grappled gate (escape badge save / GM removal) and
// the grappler-dead gate; the clock only prunes the marker. Per the owner
// elapsed-time ladder, the derived 'combat' marker is the accepted sweep
// PROXY that strips a stale te across combats (a new initiative roll or any
// rest), whichever hits first alongside the 100-round maturity. Every
// grant/refusal logs.
function applyGrappleOngoingDamageClause({ hitClause, target, attackerName, campaignName, logEntry }) {
    if (!hitClause.grappleOngoingDamage) return;
    const conds = getRuntimeValue(target.name, 'activeConditions', campaignName) || [];
    if (!conds.some(c => String(c).toLowerCase() === 'grappled')) {
        logEntry({
            type: 'automation',
            automationType: 'constrict_grapple_refused',
            characterName: target.name,
            sourceName: attackerName,
            abilityName: hitClause.attackName,
            description: `${target.name} was hit by ${attackerName}'s ${hitClause.attackName} but the Grappled condition did not stand — the ongoing ${hitClause.grappleOngoingDamage.damageType.toLowerCase()} (${hitClause.grappleOngoingDamage.dice}) rider is not armed.`,
            timestamp: Date.now(),
        });
        return;
    }
    const rider = hitClause.grappleOngoingDamage;
    registerTargetEffect(campaignName, target.name, 'constrict_grapple', attackerName, {
        duration: 'until_released',
        die: rider.dice,
        damageType: rider.damageType,
        escapeDc: hitClause.escapeDc ?? null,
        actionName: hitClause.attackName,
    });
    addExpiration({
        attackerName,
        targetName: target.name,
        effects: [{ type: 'remove_target_effect', effectKey: 'constrict_grapple', source: attackerName, target: target.name }],
        campaignName,
        rounds: 100,
        until: sweepClassForRounds(100),
    });
    logEntry({
        type: 'automation',
        automationType: 'constrict_grapple_granted',
        characterName: target.name,
        sourceName: attackerName,
        abilityName: hitClause.attackName,
        description: `${target.name} is constricted by ${attackerName}'s ${hitClause.attackName} — takes ${rider.damageType} damage (${rider.dice}) at the start of each of its turns until released${hitClause.escapeDc != null ? ` (escape DC ${hitClause.escapeDc} via the Grappled badge save)` : ''}. Tick consumer: constrict_grapple te (100-round backstop clock; stops with the Grappled condition or a dead grappler — a new combat or a rest ends it earlier: the clock carries the derived 'combat' sweep marker).`,
        timestamp: Date.now(),
    });
}
// MA-0913 Gray Slaad Chaos Claw condition rider (disk data-lock:
// handlePlainDamage.ma0913-gray-slaad-chaos-claw.test.js; lane-generic
// runtime mechanics: handlePlainDamage.hitConditionRoll.test.js). The disk
// clause authors the face table verbatim — "Until the start of the slaad's
// next turn, the target has a condition determined by rolling 1d4: on a 1,
// Charmed; on a 2, Frightened; on a 3, Poisoned; or on a 4, Incapacitated."
// Rolls the authored die via the existing rollExpression seam on the
// resolved hit, logs the die value transparently, and returns the chosen
// standard condition (no fabricated per-condition mechanics — grant is
// stamp + meta source + log only).
function rollHitConditionChoice({ hitClause, targetName, logEntry, attackerName }) {
    const { die, conditions } = hitClause.conditionRoll;
    const roll = rollExpression(`1d${die}`);
    const value = roll?.rolls?.[0] ?? roll?.total;
    if (!Number.isInteger(value) || value < 1 || value > conditions.length) {
        console.error(`[MA-0575] Chaos condition roll failed for ${hitClause.attackName}: 1d${die} →`, value);
        return null;
    }
    const condition = conditions[value - 1];
    const label = condition.charAt(0).toUpperCase() + condition.slice(1);
    logEntry({
        type: 'roll',
        characterName: attackerName,
        rollType: 'chaos-condition',
        name: hitClause.attackName,
        formula: `1d${die}`,
        rolls: [value],
        total: value,
        targetName,
        description: `1d${die} → ${value} → ${label}`,
        timestamp: Date.now(),
    });
    return { condition, label };
}

// MA-1459: rider-choice block hoisted out of maybeApplyHitClause (§45
// complexity cap — MA-1451 lineage: branch-heavy clause additions push 16).
function rollHitClauseRiderChoice({ hitClause, target, logEntry, characterName }) {
    if (!hitClause.conditionRoll) return { effectiveClause: hitClause, riderChoice: null };
    const riderChoice = rollHitConditionChoice({ hitClause, targetName: target.name, logEntry, attackerName: characterName });
    if (!riderChoice) return { effectiveClause: hitClause, riderChoice: null };
    return {
        riderChoice,
        effectiveClause: {
            ...hitClause,
            conditions: [riderChoice.condition],
            reasonOverride: `${hitClause.attackName} — 1d${hitClause.conditionRoll.die} rolled ${hitClause.conditionRoll.conditions.indexOf(riderChoice.condition) + 1} → ${riderChoice.label}; until the start of ${characterName}'s next turn`,
        },
    };
}

function findStandingDrain(targetName, ability) {
    return (getRuntimeValue('campaign', 'targetEffects') || [])
        .find(te => te.target === targetName && te.effect === 'ability_score_drain' && te.ability === ability);
}

function playerAbilityScore(characters, target, label) {
    const entry = (characters || []).find(c => c.name === target.name)?.abilities?.find(a => a.name === label);
    if (!entry) return null;
    const score = [entry.baseScore, entry.featIncrease, entry.backgroundIncrease, entry.miscIncrease]
        .reduce((sum, v) => sum + (Number(v) || 0), 0);
    return score > 0 ? score : null;
}

// MA-1451: base-score resolution for the drain ledger — NPC/combatant
// victims read the canonical monsters.json statblock via the cached
// getMonsterData seam (dominatePerson twin; strips the " 1" join suffix);
// player victims sum the char-file abilities entry (baseScore + increases).
// Unresolvable = null (never fabricated — honest refusal, console.error).
async function resolveDrainBaseScore({ target, ability, characters }) {
    if (target?.type === 'player') return playerAbilityScore(characters, target, ABILITY_LABELS[ability]);
    const monster = await getMonsterData(target.name, null);
    const raw = monster?.ability_scores?.[ability];
    return Number.isInteger(raw) ? raw : null;
}

function rollAbilityDrain({ hitClause, ability, dice, target, attackerName, logEntry }) {
    const roll = rollExpression(dice);
    const drain = roll?.rolls?.[0] ?? roll?.total;
    if (!Number.isInteger(drain) || drain < 1) {
        console.error(`[MA-1451] ${hitClause.attackName} ability drain roll failed: ${dice} →`, roll);
        return null;
    }
    logEntry({
        type: 'roll',
        characterName: attackerName,
        rollType: 'ability-drain',
        name: hitClause.attackName,
        formula: dice,
        rolls: [drain],
        total: drain,
        targetName: target.name,
        description: `${dice} → ${drain} ${ABILITY_LABELS[ability]} drained from ${target.name}`,
        timestamp: Date.now(),
    });
    return drain;
}

function refuseAbilityDrain({ hitClause, ability, target, attackerName, logEntry }) {
    console.error(`[MA-1451] base ${ability} score not resolvable for ${target.name} — drain not applied`);
    logEntry({
        type: 'automation',
        automationType: 'ability_drain_refused',
        characterName: attackerName,
        abilityName: hitClause.attackName,
        targetName: target.name,
        description: `${attackerName} ${hitClause.attackName} rolled the drain, but ${target.name}'s ${ABILITY_LABELS[ability]} base score is not resolvable — drain recorded advisory only (GM-enforced).`,
        timestamp: Date.now(),
    });
}

// MA-1451: RAW death clause ("The target dies if this reduces that score to
// 0") via the canonical applyDamageToTarget lethal clamp (MA-0352 twin).
async function lethalStrengthDrop({ target, combatSummary, characters, campaignName, attackerName, hitClause, ability, baseScore, drained, logEntry }) {
    const csCreature = combatSummary?.creatures?.find(c => c.name === target.name);
    const currentHp = target.type === 'player'
        ? Number(getRuntimeValue(target.name, 'currentHitPoints', campaignName) ?? csCreature?.currentHp ?? 0)
        : Number(csCreature?.currentHp ?? 0);
    if (currentHp > 0) {
        await applyDamageToTarget(combatSummary, target.name, currentHp, ['Necrotic'], { campaignName, characters, ignoreResistance: true, attackerName });
    }
    logEntry({
        type: 'automation',
        automationType: 'ability_drain_lethal',
        characterName: target.name,
        sourceName: attackerName,
        abilityName: hitClause.attackName,
        description: `${target.name}'s ${ABILITY_LABELS[ability]} was drained to 0 or below (base ${baseScore}, total drained ${drained}) by ${attackerName}'s ${hitClause.attackName} — the target dies (Draining Swipe death clause).`,
        timestamp: Date.now(),
    });
}

// MA-1451: Shadow "Draining Swipe" numeric ability-score drain consumer —
// the row authors structured hit_ability_drain:{ability,dice} (parsed by
// parseHitAbilityDrain onto the MA-0010 hit clause; §942/§107: no numeric-
// score channel existed app-wide). On every RESOLVED hit: rolls the die
// (MA-0575 rollHitConditionChoice logging twin), accumulates the delta onto
// the registered ability_score_drain te (single registerTargetEffect write —
// §39 merged-store discipline). The te carries the full ledger
// {baseScore, drained, score}; RAW states no end ⇒ indeterminate ⇒ class 5
// on the AGENTS.md duration law (owner ruling W22=A, 2026-11-30, superseding
// the MA-1451 'te convention: long-rest restore' ruling): NO seam clears the
// ledger — manual GM paths only (badge ✕ evicts the te-only ledger, which
// restores the score overlay; Greater Restoration early restore). NO combat
// addExpiration clock. Damage legs (necrotic) stay byte-identical — this
// rider rides AFTER them, zero interference.
async function applyHitAbilityDrain({ hitClause, target, combatSummary, characters, campaignName, logEntry, attackerName }) {
    const { ability, dice } = hitClause.abilityDrain;
    const drain = rollAbilityDrain({ hitClause, ability, dice, target, attackerName, logEntry });
    if (drain == null) return;
    const existing = findStandingDrain(target.name, ability);
    const baseScore = Number.isInteger(existing?.baseScore) ? existing.baseScore : await resolveDrainBaseScore({ target, ability, characters });
    if (!Number.isInteger(baseScore)) {
        refuseAbilityDrain({ hitClause, ability, target, attackerName, logEntry });
        return;
    }
    const drained = (Number(existing?.drained) || 0) + drain;
    const score = baseScore - drained;
    registerTargetEffect(campaignName, target.name, 'ability_score_drain', attackerName, {
        // 'until_cured' stamp (W22=A cold migration 2026-11-30: replaces the
        // old 'until_long_rest' label — no seam ends this te; this producer
        // is the only writer and no standing campaign rows carried the old
        // value, so the shape moves in one step per the no-legacy law).
        ability, baseScore, drained, score, duration: 'until_cured',
    });
    logEntry({
        type: 'condition',
        action: 'applied',
        characterName: target.name,
        condition: `${ABILITY_LABELS[ability]} Drain`,
        reason: `${hitClause.attackName} — ${ABILITY_LABELS[ability]} ${baseScore} → ${score} (−${drained})`,
        note: `${target.name} ${ABILITY_LABELS[ability]} decreased by ${drain} (${dice}) — persists until cured, no rest ends it automatically (W22=A: manual GM cure only); ${score <= 0 ? 'score reached 0 — death clause fires' : `dies at 0 ${ABILITY_LABELS[ability]}`}.`,
        timestamp: Date.now(),
    });
    window.dispatchEvent(new CustomEvent('combat-summary-updated'));
    if (score > 0) return;
    await lethalStrengthDrop({ target, combatSummary, characters, campaignName, attackerName, hitClause, ability, baseScore, drained, logEntry });
}

// MA-1489: Specter "Life Drain" HP-max consumers — the drain core moved to
// the shared hpMaxReduceService (MA-1547 save-path twin §1096 extracted the
// reusable machinery out of this file byte-for-byte); this hit-clause wrapper
// keeps the attack-lane call site and every MA-1489 byte identical
// (saveOutcome stays null → no save-face automation entry).
// MA-1645: rider magnitude resolution. equal_to:"secondary" (Vampire
// Nightbringer Bite — RAW scopes the drain/regain to the NECROTIC pool,
// which rides secondaryFinalDamage on combined_damage_roll rows) consumes
// the secondary leg's applied damage; equal_to:"damage" (Specter + every
// legacy single-pool twin) keeps consuming applyResult.finalDamage byte-
// identical. No fallback to primary for the secondary scope (disk wording
// is canonical) — a zero secondary drains/logs zero honestly.
function resolveHitRiderDamage({ hitClause, applyResult, secondaryFinalDamage }) {
    if (String(hitClause?.hpMaxReduce?.equalTo || '') === 'secondary' || String(hitClause?.attackerRecover?.equalTo || '') === 'secondary') {
        return Number(secondaryFinalDamage) || 0;
    }
    return Number(applyResult?.finalDamage) || 0;
}

async function applyHitHpMaxReduce({ hitClause, target, applyResult, secondaryFinalDamage, combatSummary, characters, campaignName, logEntry, attackerName }) {
    const damage = resolveHitRiderDamage({ hitClause, applyResult, secondaryFinalDamage });
    await applyHpMaxReduce({ attackName: hitClause.attackName, target, damage, combatSummary, characters, campaignName, attackerName, logEntry });
}

// MA-1645: hit-lane attacker-recover rider — the attack-row twin of
// MA-1639's applySaveAttackerRecoverLeg, healed through the canonical
// applyHealingToTarget choke point (cs currentHp + clamp + storage.set +
// combat-summary-updated; no_healing / infernal-wound choke points honored,
// MA-0016/MA-0367). Armed ONLY by the structured hit_attacker_recover key
// parsed onto the hit clause (byte-inert for every clauseless row); heals
// the ATTACKER by the SAME rider amount the drain rider consumed (the
// NECROTIC pool on the dual-damage Nightbringer Bite — disk RAW: "the
// vampire regains Hit Points equal to that amount", full amount, NOT half).
// HP truth (§17): monster = cs currentHp. No clock: RAW permanent until
// restored (the drain ledger's rules, MA-1489/MA-1639 convention).
async function applyHitAttackerRecover({ hitClause, target, applyResult, secondaryFinalDamage, combatSummary, campaignName, logEntry, attackerName }) {
    if (!hitClause.attackerRecover) return null;
    const amount = resolveHitRiderDamage({ hitClause, applyResult, secondaryFinalDamage });
    const actionName = hitClause.attackName;
    if (amount <= 0) {
        logEntry({
            type: 'automation',
            automationType: 'hit_attacker_recover',
            characterName: attackerName,
            abilityName: actionName,
            targetName: target?.name,
            description: `${attackerName}'s ${actionName} drained 0 Hit Points from ${target?.name} — ${attackerName} regains 0 Hit Points (equal to the damage drained). No change.`,
            timestamp: Date.now(),
        });
        return 'zero';
    }
    const result = applyHealingToTarget(combatSummary, attackerName, amount, campaignName);
    if (!result) {
        console.error(`[handlePlainDamage] MA-1645 attacker HP unresolvable for ${attackerName} — regain not applied`);
        logEntry({
            type: 'automation',
            automationType: 'hit_attacker_recover_refused',
            characterName: attackerName,
            abilityName: actionName,
            targetName: target?.name,
            description: `${attackerName}'s ${actionName} drained ${amount} Hit Points from ${target?.name}, but ${attackerName}'s Hit Points are not resolvable — regain recorded advisory only (GM-enforced).`,
            timestamp: Date.now(),
        });
        return null;
    }
    logEntry({
        type: 'automation',
        automationType: 'hit_attacker_recover',
        characterName: attackerName,
        abilityName: actionName,
        targetName: target?.name,
        description: `${attackerName} regains ${result.actualHeal} Hit Points equal to the damage drained from ${target?.name} by ${actionName} — ${attackerName} ${result.oldHp} → ${result.newHp} Hit Points (max ${result.maxHp}).`,
        timestamp: Date.now(),
    });
    return result;
}

// MA-1459: Shambling Mound "Charged Tendril" size-conditional pull consumer —
// the row authors structured hit_pull:{distance_ft,size_limit} (parsed by
// parseHitPull onto the MA-0010/MA-1451 hit-clause seam; §944/§205/§101:
// attack-row pull/move clauses were grep-zero-inert app-wide). On every
// RESOLVED hit the victim's size is honestly gated against the ladder
// (MA-0553 range-size semantics reused); a Medium-or-smaller victim gets the
// registered pulled_toward te (value = feet; duration 'instant' + NO clock —
// byte-mirror of the PC Warping Implosion pull-marker grant, whose lane has
// no cleanup consumer: badge-remove/admin clear, §70/§165 lineage) and ONE
// grant log carrying the RAW pull sentence + the GM token-move advisory
// (§42 gridless: no moveToken/setTokenPos/updateToken consumer app-wide, no
// phantom token write). Oversized victims get a pull_refused log, zero state.
// Damage legs stay byte-identical — this rider rides after them.
function applyHitPullClause({ hitClause, target, attackerName, campaignName, logEntry }) {
    const { distanceFt, sizeLimit } = hitClause.pull;
    if (!isTargetSizeAtMost(target.size, sizeLimit)) {
        logEntry({
            type: 'automation',
            automationType: 'pull_refused',
            characterName: attackerName,
            abilityName: hitClause.attackName,
            targetName: target.name,
            description: `${target.name} is ${target.size || 'unknown size'} — larger than ${sizeLimit}; ${attackerName}'s ${hitClause.attackName} pull clause does not apply. No movement, no effect.`,
            timestamp: Date.now(),
        });
        return;
    }
    registerTargetEffect(campaignName, target.name, 'pulled_toward', attackerName, {
        duration: 'instant',
        value: distanceFt,
    });
    logEntry({
        type: 'condition',
        action: 'applied',
        characterName: target.name,
        condition: 'Pulled Toward',
        reason: `${hitClause.attackName} — pulls ${target.name} ${distanceFt} feet straight toward ${attackerName}`,
        note: `${target.name} (Medium or smaller) is pulled ${distanceFt} ft toward ${attackerName}. Token move is GM-enforced advisory — no token-position consumer in this engine (gridless).`,
        timestamp: Date.now(),
    });
    window.dispatchEvent(new CustomEvent('combat-summary-updated'));
}

// MA-1645: drain + regain rider dispatch hoisted out of maybeApplyHitClause
// (§45 complexity cap — MA-1459 rider-choice precedent). Each rider's own
// guard keeps the other byte-inert: Specter (equal_to:"damage", no regain
// key) reduces by finalDamage and heals nothing; Nightbringer (both keys,
// equal_to:"secondary") reduces AND regains by the NECROTIC pool.
async function applyHpMaxReduceAndRecoverRiders({ hitClause, target, applyResult, secondaryFinalDamage, combatSummary, characters, campaignName, logEntry, attackerName }) {
    if (hitClause.hpMaxReduce) {
        await applyHitHpMaxReduce({ hitClause, target, applyResult, secondaryFinalDamage, combatSummary, characters, campaignName, logEntry, attackerName });
    }
    if (hitClause.attackerRecover) {
        await applyHitAttackerRecover({ hitClause, target, applyResult, secondaryFinalDamage, combatSummary, campaignName, logEntry, attackerName });
    }
}

async function maybeApplyHitClause({ context, target, applyResult, secondaryFinalDamage = 0, combatSummary, characters, campaignName, logEntry, characterName }) {
    const hitClause = context?.hitClause;
    if (!hitClause || !target || !applyResult) return;
    // MA-1451: the numeric ability drain rides before the grapple-family
    // size gate — Draining Swipe drains ANY target size (RAW has no size
    // restriction; §127 size-gate honesty). MA-1459: the Charged Tendril
    // pull likewise rides before the gate with its OWN stricter Medium gate
    // (the family gate is Large-or-smaller and would wrongly pass Large
    // victims; §127 size-gate honesty). Every other clause leg keeps the
    // gate byte-identical.
    if (hitClause.abilityDrain) {
        await applyHitAbilityDrain({ hitClause, target, combatSummary, characters, campaignName, logEntry, attackerName: characterName });
    }
    if (hitClause.pull) {
        applyHitPullClause({ hitClause, target, attackerName: characterName, campaignName, logEntry });
    }
    // MA-1489 + MA-1645: the HP-max-drain and attacker-regain riders ride
    // BEFORE the gate — RAW carries no size restriction (§127 size-gate
    // honesty, MA-1451 byte-twin position). The damage legs have already
    // applied above (applyResult carries the damage TAKEN; the NECROTIC
    // secondary pool rides secondaryFinalDamage); these riders never
    // re-touch them. Hoisted to a sibling to hold the §45 complexity cap.
    await applyHpMaxReduceAndRecoverRiders({ hitClause, target, applyResult, secondaryFinalDamage, combatSummary, characters, campaignName, logEntry, attackerName: characterName });
    if (!isLargeOrSmallerTarget(target.size)) return;
    const { effectiveClause, riderChoice } = rollHitClauseRiderChoice({ hitClause, target, logEntry, characterName });
    const hasConditions = Array.isArray(effectiveClause.conditions) && effectiveClause.conditions.length > 0;
    if (hasConditions) {
        applyHitClauseConditions({ hitClause: effectiveClause, target, campaignName, logEntry, attackerName: characterName, characters, combatSummary });
    }
    // MA-1842: the ongoing grapple-damage rider rides AFTER the condition
    // leg (guard hoisted into the consumer — byte-inert for every row
    // without the structured grapple_ongoing_damage key) and arms only while
    // Grappled stands on the victim. fixpass#320: this dispatch is gated by
    // the rider's OWN guard alone — the composite clause-shape early-return
    // that used to sit above (`!hasConditions && !hitClause.targetEffect`)
    // silently skipped an authored grapple_ongoing_damage row carrying no
    // hit_conditions/targetEffect. That gate was dead defense (every leg
    // below is self-guarded: the condition leg on hasConditions, this rider
    // on its key + the Grappled-standing check, the riderChoice clock on
    // riderChoice, the te leg on hitClause.targetEffect) and off the
    // sibling-rider idiom (abilityDrain/pull/hpMaxReduce/attackerRecover
    // each dispatch on their own key). No disk row reaches the skipped shape
    // today (Apep/Ladon Constrict pair the key with hit_conditions); the
    // rider-only shape is pinned synthetically in
    // handlePlainDamage.constrict-grapple.test.js.
    applyGrappleOngoingDamageClause({ hitClause: effectiveClause, target, attackerName: characterName, campaignName, logEntry });
    if (riderChoice) {
        addExpiration({
            attackerName: characterName,
            targetName: target.name,
            effects: [{ type: 'condition', condition: riderChoice.condition, source: characterName }],
            campaignName,
            rounds: undefined,
            expireOnCreatureName: characterName,
        });
    }
    if (hitClause.targetEffect) {
        applyHitClauseTargetEffect({ hitClause, target, attackerName: characterName, campaignName, logEntry });
    }
}

// MA-0016: Aberrant Spirit (Slaad) Claw — "the target can't regain Hit
// Points until the start of the spirit's next turn". Registers the
// registered 'no_healing' te on the target (registry:
// targetEffectDefinitions.js; consumed by applyHealingToTarget /
// applyHealingDirectly via healingBlock.js) and expires it anchored on the
// spirit (attacker) — fires at the spirit's NEXT turn start (stepOfTheWind
// until_start_of_next_turn + CLA-345 expireOnCreatureName pattern).
// MA-1352: ability-scoped riders (ability_save_disadvantage) pass their
// chosen ability on the te payload so save-roll consumers can scope the
// disadvantage to the right save type; rows without hit_target_effect_ability
// register byte-identical to the MA-0016 no_healing shape.
function applyHitClauseTargetEffect({ hitClause, target, attackerName, campaignName, logEntry }) {
    const def = getEffectDefinition(hitClause.targetEffect);
    const ability = hitClause.targetEffectAbility || null;
    registerTargetEffect(campaignName, target.name, hitClause.targetEffect, attackerName, {
        duration: 'until_start_of_next_turn',
        ...(ability ? { ability } : {}),
    });
    addExpiration({
        attackerName,
        targetName: target.name,
        effects: [{ type: 'remove_target_effect', effectKey: hitClause.targetEffect, source: attackerName, target: target.name }],
        campaignName,
        rounds: undefined,
        expireOnCreatureName: attackerName,
    });
    logEntry({
        type: 'condition',
        action: 'applied',
        characterName: target.name,
        condition: `${def?.label || hitClause.targetEffect}${ability ? ` (${ability.toUpperCase()})` : ''}`,
        reason: `${hitClause.attackName} — until the start of ${attackerName}'s next turn`,
        note: hitClause.targetEffect === 'no_healing'
            ? `Healing blocked for ${target.name} (GM-enforced for direct-HP writes: turn-start ticks, rests, initiative-card HP edits).`
            : `${def?.description || hitClause.targetEffect} applied to ${target.name}${ability ? ` (${ability.toUpperCase()} saves only)` : ''} (anchor expiry fires at ${attackerName}'s next turn start; RAW end-of-turn anchor is advisory).`,
        timestamp: Date.now(),
    });
    window.dispatchEvent(new CustomEvent('combat-summary-updated'));
}

function attachPopupHpFallbacks(popupData, target, targetMaxHp) {
    popupData.targetCurrentHp = popupData.targetCurrentHp || (target?.type === 'player' ? (getRuntimeValue(target.name, 'hitPoints') ?? 0) : (target?.currentHp ?? target?.maxHp));
    popupData.targetMaxHp = popupData.targetMaxHp || targetMaxHp;
}

// Run BT 2026-12-08 backlog: a known attacker stamps `sourceName` so the Log
// line and narration name who hit whom ('AasimarTest takes 14 damage from
// Goblin'); source-less lanes omit the field (mirrors the damage_refused shape).
function writePlainHpResults({ campaignName, target, hpLost, hpAfterDamage, maxHp, isUnconscious, threshold, damageBreakdown, tempHpAbsorb, newHp, oldHp, sourceName }) {
    const hpEntry = {
        type: 'hp_change',
        targetName: target?.name,
        delta: hpLost ? -(hpLost) : 0,
        currentHp: hpAfterDamage,
        maxHp,
        isHealing: false,
        isUnconscious: isUnconscious,
        damageBreakdown,
    };
    if (threshold) hpEntry.threshold = threshold;
    if (sourceName) hpEntry.sourceName = sourceName;
    // Temp-HP absorb disclosure (2026-11-30 backlog): delta is the honest
    // real-HP movement; the eaten leg rides the stamp so the row reads
    // '8 damage — absorbed by temp HP (25→17)', never '(103/103 HP)' damage.
    if (tempHpAbsorb) {
        hpEntry.tempHpAbsorbed = tempHpAbsorb.absorbed;
        hpEntry.tempHpBefore = tempHpAbsorb.before;
        hpEntry.tempHpAfter = tempHpAbsorb.after;
    }
    // Players at 0 HP are DYING, not dead (5e) — see logDamageApplication:
    // the audio lane voices 'player-down' vs 'monster-death' off this stamp.
    if (target?.type === 'player') hpEntry.isPlayer = true;
    addEntry(campaignName, hpEntry).catch((e) => { console.error("[handlePlainDamage] Error:", e); });

    if (target?.type === 'player') {
        setRuntimeValue(target.name, 'currentHitPoints', newHp, campaignName);
        if (oldHp > 0 && isUnconscious) {
            setRuntimeValue(target.name, 'deathSaves', [false, false, false], campaignName);
            setRuntimeValue(target.name, 'deathFailures', [false, false, false], campaignName);
        }
    }
}

function buildDamageBreakdown(applyResult, secondaryResult, damageType, appliedDamage) {
    // fixpass#628 (||-face sweep, #613 honest-null contract): the old
    // `appliedDamage || reducedTotal` claimed the RAW pre-application total for
    // the primary leg on BOTH falsy faces — a legitimate resolved 0 (immunity/
    // resistance floor; the entry keeps its engine status frame) AND an engine
    // REFUSAL (appliedDamage null — the leg was never processed, so the row must
    // not claim its damageType/amount at all: NO entry). The renderer
    // (LogHpHealingEntry DamageBreakdown) draws one damage-type chip per entry,
    // so a refusal entry would print a damage type that never landed.
    const damageBreakdown = appliedDamage != null
        ? buildDamageBreakdownEntries(applyResult, damageType, appliedDamage)
        : [];
    // fixpass#652: the secondary leg's mirror of the primary gate above — a
    // REFUSED secondary (finalDamage null — the leg was never processed) claims
    // NO breakdown chip: the renderer draws one damage-type chip per entry, so
    // a refusal chip would print a damage type (and a null amount) that never
    // landed. Reachable on the mixed face — secondary refused + primary applied.
    if (secondaryResult && secondaryResult.finalDamage != null) {
        damageBreakdown.push(...buildDamageBreakdownEntries(secondaryResult, secondaryResult.damageType, secondaryResult.finalDamage));
    }
    return damageBreakdown;
}

async function runFollowupTargets({ context, combatSummary, target, campaignName, characterName, characters, name, formula, modifier, damageType, adjustedTotal, displayRolls, gwfBaseRolls, gwfDisplayRolls, setPopupHtml, logEntry }) {
    if (!target) return;
    if (context?.metamagicTwinTarget) {
        await handleTwinPlainTarget({ combatSummary, context, target, campaignName, characterName, characters, name, formula, modifier, damageType, adjustedTotal, displayRolls, gwfBaseRolls, gwfDisplayRolls, setPopupHtml, logEntry });
    }
    if (context?.multiTarget) {
        await handleMultiPlainTarget({ combatSummary, context, target, campaignName, characterName, characters, name, formula, modifier, damageType, adjustedTotal, displayRolls, gwfBaseRolls, gwfDisplayRolls, logEntry });
    }
}

function computeDamageOutcome({ applyResult, secondaryResult, isIntercepted, appliedDamage, secondaryFinalDamage, target }) {
    const totalDamageDealt = appliedDamage + secondaryFinalDamage;
    const newHp = applyResult?.newHp ?? resolveCurrentHp(target);
    const hpAfterDamage = isIntercepted ? 0 : newHp;
    // Secondary applies BEFORE the primary in this lane — merge order matches.
    const tempHpAbsorb = isIntercepted ? null : mergeTempHpAbsorb([secondaryResult?.tempHpAbsorb, applyResult?.tempHpAbsorb]);
    const hpLost = totalDamageDealt - (tempHpAbsorb ? tempHpAbsorb.absorbed : 0);
    const oldHp = isIntercepted ? applyResult.oldHp : (newHp + hpLost);
    const isUnconscious = hpAfterDamage <= 0;
    const maxHp = target?.type === 'player'
        ? (getRuntimeValue(target.name, 'hitPoints') ?? newHp)
        : target?.maxHp;
    const threshold = getHpThreshold({ oldHp, newHp, maxHp, deadHp: hpAfterDamage });
    return { totalDamageDealt, hpLost, tempHpAbsorb, newHp, hpAfterDamage, oldHp, isUnconscious, maxHp, threshold };
}

export function createPlainDamageHandler(deps) {
    const { characterName, campaignName, characters, setPopupHtml, logEntry } = deps;

    return async function handlePlainDamage({ name, formula, total, rolls, modifier, context, adjustedTotal, combatSummary, displayRolls, gwfBaseRolls, gwfDisplayRolls }) {
        const { damageType, attackerName } = context || {};
        // MA-0891: Goblin Boss Redirect Attack resolve consumer — when a
        // stamped pendingRedirect matches this attack (attacker identity,
        // not yet consumed), the victim is honestly rewritten to the armed
        // ALLY before any target lookup: damage + hp_change land on the
        // ally, the Boss stays unharmed, lastAttack carries redirected +
        // retarget_original/retarget_to fields. No armed redirect (or an
        // unrelated roll) returns null — byte-inert legacy path.
        await consumePendingRedirectOnResolve(campaignName, context, combatSummary);
        // MA-0895: Goblin Hexer Jinx resolve consumer — when a stamped
        // pendingJinx matches this attack (attacker + original-target identity,
        // not yet consumed) the attacker failed its WIS save, so the pending
        // hit is honestly converted to a MISS BEFORE any damage lands:
        // lastAttack hit:false + jinx_negated:true + zero hp_change +
        // auto-miss popup "attack negated — Jinx". No armed jinx (or an
        // unrelated roll) returns null — byte-inert legacy path.
        const jinxNegated = await consumePendingJinxOnResolve(campaignName, context);
        if (jinxNegated) {
            setPopupHtml(jinxNegated.popupData);
            return;
        }
        const target = findTargetByContext(combatSummary, context);
        const targetMaxHp = resolveTargetMaxHp(target);

        let applyResult = null;
        let secondaryResult = null;
        let secondaryFinalDamage = 0;
        let primaryLegSkipped = false;
        let rayReduction = 0;
        let rayOfEnfeebleRoll = null;
        let weakeningReduction = 0;
        let weakeningBreathRoll = null;
        let resistanceReduction = 0;
        let resistanceRoll = null;

        if (target) {
            ({ applyResult, secondaryResult, secondaryFinalDamage, primaryLegSkipped, rayReduction, rayOfEnfeebleRoll, weakeningReduction, weakeningBreathRoll, resistanceReduction, resistanceRoll } = await applyDamageForTarget({
                context, target, combatSummary, characters, campaignName, characterName, attackerName, damageType, adjustedTotal, name,
            }));
        }

        const isIntercepted = applyResult?.intercepted;
        const appliedDamage = resolveAppliedDamage(applyResult, isIntercepted);

        if (appliedDamage > 0) {
            endInvisibilityOnHostileAction(characterName, campaignName);
        }

        const { totalDamageDealt, hpLost, tempHpAbsorb, newHp, hpAfterDamage, oldHp, isUnconscious, maxHp, threshold } = computeDamageOutcome({ applyResult, secondaryResult, isIntercepted, appliedDamage, secondaryFinalDamage, target });

        const isCrit = context?.isAutoCrit || false;

        const logEntryData = buildPlainDamageLogData({ characterName, name, modifier, formula, rolls, displayRolls, gwfBaseRolls, gwfDisplayRolls, target, damageType, adjustedTotal, appliedDamage, isCrit, primaryLegSkipped, rayReduction, rayOfEnfeebleRoll, weakeningReduction, weakeningBreathRoll, resistanceReduction, resistanceRoll });
        assignSecondaryFields(logEntryData, secondaryResult, SECONDARY_LOG_SUFFIXES);
        logEntry(logEntryData);

        const damageBreakdown = buildDamageBreakdown(applyResult, secondaryResult, damageType, appliedDamage);

        writePlainHpResults({ campaignName, target, hpLost, hpAfterDamage, maxHp, isUnconscious, threshold, damageBreakdown, tempHpAbsorb, newHp, oldHp, sourceName: attackerName || characterName });

        // fixpass#300 (#22 warMagic trio — ruling A): the dynamic spell heal.
        // AFTER the hit's damage has applied, a 'half_damage' row (Vampiric
        // Touch) heals its caster floor(finalDamage/2) through the canonical
        // chokepoint. The token rides the attack context (noSavePath → popup
        // transport → normalizeAutoDamage); null/undefined on every non-heal
        // row = byte-inert no-op. The caster identity mirrors this lane's own
        // hp-write source law (attackerName || characterName).
        applyDynamicHealAfterDamage({
            spellName: name,
            token: context?.dynamicHealToken,
            finalDamage: appliedDamage,
            casterName: attackerName || characterName,
            combatSummary,
            campaignName,
        });

        applyResult = await resolveDeathStrike({ applyResult, context, combatSummary, target, characters, campaignName, characterName, adjustedTotal, formula, rolls, modifier, damageType, setPopupHtml, logEntry });

        maybeApplyRamProne({ context, target, applyResult, campaignName, logEntry });
        await maybeApplyHitClause({ context, target, applyResult, secondaryFinalDamage, combatSummary, characters, campaignName, logEntry, characterName });

        handleOverchannelSelfDamage(characterName, campaignName, context, logEntry, characters);

        const popupData = buildPlainPopupData({ name, formula, rolls, modifier, context, target, damageType, adjustedTotal, total, isCrit, gwfBaseRolls, gwfDisplayRolls, primaryLegSkipped, rayReduction, rayOfEnfeebleRoll, weakeningReduction, weakeningBreathRoll, resistanceReduction, resistanceRoll });

        assignSecondaryFields(popupData, secondaryResult, SECONDARY_POPUP_SUFFIXES);

        attachPopupHpFallbacks(popupData, target, targetMaxHp);

        applyPopupApplyResult(popupData, { applyResult, appliedDamage, targetMaxHp, isIntercepted });

        attachPopupFeatureFlags(popupData, context, characterName, campaignName);

        setPopupHtml(popupData);

        if (popupData.rolls && popupData.damageType) {
            // Census two-leg fix 2026-12-29 (owner ruling — fleet shared-record
            // semantics): the record's ONE canonical applied face stamps the
            // COMBINED total — computeDamageOutcome's totalDamageDealt (primary
            // applied + secondary applied, the lane's own canonical combined
            // read, already computed for the hp frame at :1555) — never the
            // primary-leg-only resolveAppliedDamage read. The old stamp
            // UNDERCOUNTED two-leg attacks: a hit whose primary leg was absorbed
            // but whose secondary leg LANDED stamped actualDamage 0 /
            // damageApplied false, so the fleet 'resolved' gates (monsterJinx/
            // GuardianProtection/RedirectAttack), the portent + reactionBonus
            // undo heals, rollbackDamage, and the SHD halve base all read a
            // dealt attack as un-dealt. Refusal/floor/intercept faces are
            // byte-identical (a refused leg's null folds in the sum; the
            // intercept's damageDealt IS the applied number).
            await storeDamageLastAttack({ context, campaignName, target, damageType, adjustedTotal, displayRolls, totalAppliedDamage: totalDamageDealt });
        }

        await runFollowupTargets({ context, combatSummary, target, campaignName, characterName, characters, name, formula, modifier, damageType, adjustedTotal, displayRolls, gwfBaseRolls, gwfDisplayRolls, setPopupHtml, logEntry });
    };
}
