import React, { useState, useCallback, useEffect, useRef } from 'react';
import { canRollExpression, rollExpression, rollExpressionMaximized } from '../../../../services/dice/diceRoller.js';
import { resolveScaling } from '../../../../services/combat/automation/automationExpressions.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { sendSavePrompt } from '../../../../services/combat/conditions/savePromptService.js';
import { applyDamageToTarget, computeDamageAfterEvasion, computeDamageAfterResistancesWithDetails, resolveSaveLaneDefenses, hasEvasionForSave, normalizeSaveType } from '../../../../services/rules/combat/applyDamage.js';
import { addEntry } from '../../../../services/ui/logService.js';
import { getCombatSummary } from '../../../../services/encounters/combatData.js';
import { getAllyList } from '../../../../hooks/useAllySelection.js';
import { storeSpellLastAttack, addTargetResult } from '../../../../services/automation/common/damageRollback.js';
import { logSaveDismissed, registerLiveSaveListener, unregisterLiveSaveListener, parseRetiredSavePromptEcho, findPendingSavePromptByKeySuffix, refusedNoEffectResult, logSaveRefusedExternally } from '../../../../services/automation/common/savePrompt.js';
import { triggerBewitchingMagic } from '../../../../services/rules/spells/postCastRiderService.js';
import { registerTargetEffect, abilitySaveDisadvantageActive, getEffectDefinition } from '../../../../services/combat/conditions/targetEffectDefinitions.js';
import { isZonesEnforced } from '../../../../services/rules/features/zoneRepeatTurnEndService.js';
import { isCircleOfPowerActive } from '../../../../services/automation/handlers/buffs/circleOfPowerHandler.js';
import { resolveAoESaveEvasion, evasionLedgerName } from '../../../../services/rules/combat/evasionUtils.js';
import { addExpiration, sweepClassForRounds } from '../../../../services/rules/effects/expirationQueue.js';
import { isWithinRange } from '../../../../services/rules/combat/rangeCheck.js';
import { getCoronaSaveDisadvantageSync } from '../../../../services/combat/auras/coronaAuraUtils.js';
// S296 (owner ruling 2026-12-23 — Class C family-extension of S287): the
// Magical Ambush cast-seam signal fold — per-creature save disadvantage on
// the picker lane, the SAME fold aoeService applies on the overlay-armed
// lane (processAoeNpcs + sendAoePlayerSaves). Reused as-is — never forked.
import { ambushDisadvantagesCreature } from '../../../../services/combat/conditions/hiddenStateService.js';
import { loadMapData } from '../../../../services/maps/mapsService.js';
import { stageSleepTargets } from '../../../../services/rules/features/sleepService.js';
import { stageParalysisTargets } from '../../../../services/rules/features/paralyzingBreathService.js';
import { grantWeakeningBreath } from '../../../../services/rules/features/weakeningBreathService.js';
import { stagePetrifyingBiteTargets } from '../../../../services/rules/features/cockatricePetrifyService.js';
import { armDurationClockIfEnforced, durationArmNote } from '../../../../services/rules/effects/zoneDurationClock.js';
import CreatureSelectionModal from './CreatureSelectionModal.jsx';
import Subscriber from '../../../common/Subscriber.jsx';
import AreaEffectTargetModalBase, { TRAP_BLOCKING_EFFECTS, trapEffectBlocksAttack } from './AreaEffectTargetModalBase.jsx';
import { renderTargetList, persistAndNotify } from './AreaEffectTargetModalBase.utils.jsx';
import { saveEquationText } from './AreaEffectSaveFlow.utils.js';
import { handleOverchannelSelfDamage } from '../../../../hooks/combat/handlers/handleOverchannelSelfDamage.js';
import { hasSoulstitchProtection, clearSoulstitchStamp } from '../../../../hooks/combat/loggedDiceRollUtils.js';
import { setTempHp } from '../../../../services/automation/handlers/buffs/tempHpService.js';
import { useOverlayEntranceFocus } from '../../../../hooks/ui/useOverlayEntranceFocus.js';
import { writeTargetEffectsBucket } from '../../../../services/combat/conditions/targetEffectsBucket.js'
import { confirmSaveAttackPickerSpend, hasSaveAttackPickerSpendLane } from '../../../../services/automation/handlers/combat/saveAttackHandler.js';
import { setApplyBusy } from './areaEffectModalInstances.js';
import './SaveAttackAoeModal.css';

// CLA-037: spell-origin school stamp for the Bewitching Magic manual gate.
function resolveActionSpellSchool(action) {
    return action?.spell?.school || null;
}

// CLA-037: Bewitching Magic auto rider — this automation-modal lane never
// reaches runPostCastTriggers; school/slot/casting-time gates run inside the
// trigger. Fire-and-forget so resolution is not blocked.
function fireBewitchingRider(action, playerStats, campaignName, storeLastAttack) {
    if (!action?.spell || storeLastAttack === false) return;
    triggerBewitchingMagic(action.spell, { slotLevel: action.spell.level }, playerStats, campaignName, null)
        .catch((e) => { console.error('[SaveAttackAoeModal] Bewitching Magic rider error:', e); });
}

// Decide the NPC's save roll against the AoE DC, honouring heighten / rider / slow / corona-aura / Magical Ambush disadvantage.
function computeNpcSave(targetName, ctx) {
    const { target, saveType, saveDc, heightenTarget, coronaDisadvantage, magicalAmbush } = ctx;
    const saveBonus = target?.saveBonuses?.[normalizeSaveType(saveType).toLowerCase()] ?? 0;
    const isHeightenTarget = heightenTarget === targetName;
    const targetEffects = getRuntimeValue('campaign', 'targetEffects') || [];
    const hasRiderDisadvantage = targetEffects.some(te => te.target === targetName && te.effect === 'disadvantage_on_next_save');
    const targetActiveConditions = getRuntimeValue(targetName, 'activeConditions') || [];
    const slowDexDisadvantage = saveType.toLowerCase() === 'dex' && (
        (Array.isArray(targetActiveConditions) && targetActiveConditions.some(c => String(c).toLowerCase() === 'slow'))
        || targetEffects.some(te => te.target === targetName && te.effect === 'dex_save_disadvantage')
    );
    // MA-1352: ability-scoped ability_save_disadvantage te (MA-0016 hit-clause
    // producer) — disadvantage only on saves of the te's chosen ability.
    const abilitySaveDisadvantage = abilitySaveDisadvantageActive(targetEffects, targetName, saveType);
    const saveRollRaw1 = Math.floor(Math.random() * 20) + 1;
    const saveRollRaw2 = Math.floor(Math.random() * 20) + 1;
    // Corona of Light (CLA-063): the picker route must honour the aura exactly
    // like the aoeService sync lane — disadvantage resolved by the caller from
    // the active-map tokens (gridless/unplaced pairs stay lenient).
    // S296: Magical Ambush folds per-creature beside every source above — the
    // SAME fold aoeService.processAoeNpcs applies (S287 Decision 1ii): the
    // 2024 Invisible condition (armed) disadvantages EVERY creature in the
    // area; the 2014 leg keys the per-observer hidden state (the cast-seam
    // signal, resolved at the execution/index.js chokepoint). Book text both
    // rulesets: "any saving throw it makes against the spell" (Sage Advice
    // 2017: area saves included) — the picker lane forces exactly those.
    const hasSaveDisadvantage = isHeightenTarget || hasRiderDisadvantage || slowDexDisadvantage || abilitySaveDisadvantage || Boolean(coronaDisadvantage) || ambushDisadvantagesCreature(magicalAmbush, targetName);
    const saveRoll = hasSaveDisadvantage ? Math.min(saveRollRaw1, saveRollRaw2) : saveRollRaw1;
    const saveTotal = saveRoll + saveBonus;
    const success = saveTotal >= saveDc;
    return { saveBonus, hasRiderDisadvantage, hasSaveDisadvantage, saveRollRaw1, saveRollRaw2, saveRoll, saveTotal, success, targetEffects };
}

// Build the campaign-log roll entry for an NPC save + damage resolution.
function buildNpcSaveLogEntry({ action, playerStats, targetDamageFormula, damageRoll, rawDamage, damageType, targetName, saveType, saveDc, dcSuccess, success, saveRoll, saveBonus, saveRollRaw1, saveRollRaw2, hasSaveDisadvantage, finalDamage }) {
    return {
        type: 'roll',
        characterName: playerStats.name,
        rollType: 'save-damage',
        name: action.name,
        formula: targetDamageFormula,
        rolls: damageRoll?.rolls ?? [],
        total: rawDamage,
        modifier: damageRoll?.modifier ?? 0,
        damageType: damageType,
        targetName,
        saveType: saveType,
        saveDc: saveDc,
        dcSuccess: dcSuccess,
        saveResult: success ? 'success' : 'failure',
        saveRoll: saveRoll,
        saveBonus,
        saveRawRolls: [saveRollRaw1, saveRollRaw2],
        mode: hasSaveDisadvantage ? 'disadvantage' : 'normal',
        finalDamage: finalDamage,
        timestamp: Date.now(),
    };
}

// CLA-063 (picker-route pin): prompt disadvantage channel = heighten target OR
// Corona of Light aura OR the S296 Magical Ambush signal — same fold shape as
// sendAoePlayerSaves (aoeService): the 2024 Invisible-condition leg (armed)
// covers EVERY creature; the 2014 hidden-state leg covers only the covered
// observers (the cast-seam signal from the execution/index.js chokepoint).
function promptDisadvantage(heightenTarget, coronaDisadvantage, targetName, magicalAmbush) {
    return heightenTarget === targetName || Boolean(coronaDisadvantage) || ambushDisadvantagesCreature(magicalAmbush, targetName);
}

// Corona gate: read the active map document ONCE per cast (same { players,
// placedItems }-carrying document handleAoeDamage builds for the aoeService
// sync lane) so bearer↔victim distances are measured; no map / failed load
// stays mapData=null → the util's consulted-and-passes lenient convention.
async function loadCoronaMapData(campaignName) {
    const activeMapName = getRuntimeValue('__map__', 'activeMapName');
    if (!activeMapName) return null;
    try {
        return await loadMapData(campaignName, activeMapName);
    } catch (e) {
        console.error('[SaveAttackAoeModal] Active map load for the corona save gate failed:', e);
        return null;
    }
}

function rollDamageFormula(formula, overchannelActive) {
    return overchannelActive ? rollExpressionMaximized(formula) : rollExpression(formula);
}

// fixpass#935 (owner ruling 2026-12-21 THEME 1.1 — #929): validate-first gate
// for the picker's damage rolls. The three roll sites consume the row's damage
// formula verbatim (rollExpression / rollExpressionMaximized); a MISSING or
// CORRUPT damage source upstream — the Elemental Burst `3d{martialArtsDie}`
// face with an absent class-level die, now that ElementalBurstModal's `|| 4`
// fabrication is deleted — parses to junk ('3dundefined' / '3d0'):
// rollExpression returns null and the `damageRoll?.total ?? 0` leg launders
// the null into a SILENT 0-damage resolution AFTER the cost is paid (the #929
// defect). canRollExpression is the roller's own rollability predicate
// (diceRoller.js:113 — the #945/#1072 can/roll contract: rollExpression
// returns non-null only for canRollExpression-true formulas), so the gate
// checks the formula EXACTLY the way the roll consumes it. FAIL CLOSED: loud
// console.error + the caller's visible per-target refusal row; ZERO writes on
// the refusal path (no roll, no save prompt, no damage, no log row).
function guardRollableDamageFormula(formula, lane) {
    // Damageless rows (MA-0063 save-condition rows, the staged sleep/
    // paralysis/petrify ladders, weakening/slowing breaths, save-variant
    // clocks, zone rows) legitimately author NO formula — nothing to roll,
    // byte-inert (the `damageRoll?.total ?? 0` null face is their DESIGN, not
    // a defect: no damage leg is reached). The gate exists for the OTHER
    // face: a formula that EXISTS but is unrollable — junk from a missing/
    // corrupt die — must refuse LOUD instead of rolling null and laundering
    // the silent 0-damage after the cost is paid.
    if (formula == null || formula === '') return true;
    if (canRollExpression(formula)) return true;
    console.error(`[SaveAttackAoeModal] ${lane}: refusing to roll unrollable damage formula "${formula}" — a missing or corrupt damage source (e.g. an absent Martial Arts die); the roll would return null and the silent-zero leg would launder it into 0 damage after the cost is paid. Zero writes: no roll, no save prompt, no damage, no log row.`);
    return false;
}

// fixpass#935 (THEME 1.1): the gate's per-target refusal row — rides the
// results channel (the processing + summary faces render it via resultRowText;
// `refusalCopy` names the defect, the external-clear `refused` row's
// 'Save refused — no effect' copy stays byte-identical). ZERO writes: the row
// never reaches addTargetResult, applyDamageToTarget, or addEntry.
function refusedDamageResult(targetName) {
    return {
        targetName,
        refused: true,
        refusalCopy: 'Damage refused — the damage formula is missing or corrupt; nothing was rolled, no save was prompted, no damage was applied.',
        success: false,
        roll: null,
        total: 0,
        saveBonus: 0,
        rawDamage: 0,
        finalDamage: 0,
    };
}

// fixpass#935 (THEME 1.1 + complexity ratchet — #295-law extraction): the
// defense-in-depth gate face's prompt drain. resolvePcTarget refuses a corrupt
// formula BEFORE the prompt exists, so this is unreachable for a refused cast;
// a stale prompt that surfaces the marker drains with the honest refusal row
// and ZERO writes (no damage, no log rows, no grants — the Empowered
// Evocation stamp stays unconsumed).
function drainRefusedDamagePrompt({ ctx, setResults, setPendingPrompts, detail, targetName, saveRoll, saveTotal }) {
    const setters = ctx || { setResults, setPendingPrompts };
    appendPromptTargetResult(setters.setResults, setters.setPendingPrompts, { ...refusedDamageResult(targetName), roll: saveRoll, total: saveTotal }, detail.promptId);
}

// MA-0563: authored secondary pool on an AoE SAVE row (Death Knight Hellfire
// Orb "Failure: 10d6 Fire plus 10d6 Necrotic") — pre-MA-0563 the picker route
// rolled PRIMARY only and mislabelled the joined type "Fire/Necrotic". Each
// secondary rolls SEPARATELY per target, halves independently via
// computeDamageAfterEvasion (MA-0427 save-path recipe, floors each leg),
// applies its own damage type, and logs its own save-damage entry.
// Byte-inert null for every row without a secondaryDamage prop.
// BUG FIX (beguiling-song-own-damage-strips-its-charm): the apply call is
// AWAITED — the strip lane inside applyDamageToTarget reads activeConditions
// after several internal awaits, so an un-awaited call raced the synchronous
// failed-save grant below and stripped the condition the same row had just
// granted. Mirrors saveProcessing.applySaveDamage (damage fully resolves
// BEFORE applyFailedSaveConditions).
async function applySecondaryNpcDamageLeg({ ctx, success, saveBonus, saveRoll, saveRollRaw1, saveRollRaw2, hasSaveDisadvantage, resistances, immunities, evasionActive, carefulSpellProtected }) {
    if (!ctx.secondaryDamage) return null;
    const damageType = ctx.secondaryDamageType || null;
    if (!damageType) console.error(`[SaveAttackAoeModal] MA-0563 secondary formula "${ctx.secondaryDamage}" has no authored damage_type_secondary — applying typeless.`);
    const damageRoll = rollDamageFormula(ctx.secondaryDamage, ctx.overchannelActive);
    const rawDamage = damageRoll?.total ?? 0;
    const damageAfterSave = computeDamageAfterEvasion(rawDamage, success, ctx.dcSuccess, evasionActive);
    const resResult = computeDamageAfterResistancesWithDetails({ rawDamage: damageAfterSave, damageTypes: [damageType], resistances, immunities, ignoreResistance: false });
    const finalDamage = carefulSpellProtected ? 0 : resResult.finalDamage;
    if (finalDamage > 0) {
        // W8(a) owner ruling (2026-12-18): pre-reduced + ignoreResistance:true convention
        // WITH the preResistanceRawDamage marker — the armed Elemental Absorption consumer
        // sees/consumes on this save instance (the engine must not halve twice).
        await applyDamageToTarget(ctx.combatSummary, ctx.targetName, finalDamage, [damageType], { campaignName: ctx.campaignName, characters: ctx.characters, ignoreResistance: true, preResistanceRawDamage: damageAfterSave, attackerName: ctx.playerStats.name, suppressHpLog: false });
        addEntry(ctx.campaignName, buildNpcSaveLogEntry({ action: ctx.action, playerStats: ctx.playerStats, targetDamageFormula: ctx.secondaryDamage, damageRoll, rawDamage, damageType, targetName: ctx.targetName, saveType: ctx.saveType, saveDc: ctx.saveDc, dcSuccess: ctx.dcSuccess, success, saveRoll, saveBonus, saveRollRaw1, saveRollRaw2, hasSaveDisadvantage, finalDamage })).catch((e) => { console.error('[SaveAttackAoeModal] Error logging secondary save damage:', e); });
    }
    return { rawDamage, finalDamage, damageType };
}

function withSecondaryFields(base, secondary) {
    return secondary ? { ...base, secondaryRawDamage: secondary.rawDamage, secondaryFinalDamage: secondary.finalDamage, secondaryDamageType: secondary.damageType } : base;
}

function appliedDamageTotal(finalDamage, secondary) {
    return secondary ? finalDamage + secondary.finalDamage : finalDamage;
}

// B2-8 owner ruling (2026-12-20): the save lane's local pre-reduction folds the
// FULL canonical runtime source list (resolveSaveLaneDefenses — the W8(a)
// armed-absorption fold extended with aura resistances + Silence thunder
// immunity + the NPC absorption channel): the same readers, merge order, and
// immunity-beats-resistance semantics the attack lane's canonical pipeline
// uses. The applies at :151/:260 ride the pre-reduced + ignoreResistance:true
// convention WITH the preResistanceRawDamage marker so
// consumeElementalAbsorptionOnApply sees and consumes on save damage.
// auraCharacters = the FULL-stat party list (the component prop) — the aura
// fold consults the holders' computedStats; the combatSummary player stubs
// carry none (CLA-237 family) and the fold would be inert on them.
async function getTargetDefenses(combatSummary, target, campaignName, auraCharacters) {
    const { resistances, immunities } = await resolveSaveLaneDefenses({ creature: target, campaignName, characters: auraCharacters });
    const targetChar = (combatSummary.creatures?.filter(c => c.type === 'player') || []).find(c => c.name === target.name);
    return { resistances, immunities, evasionEffects: targetChar?.computedStats?.evasionEffects };
}

function npcSaveBonus(target, saveType) {
    return target?.saveBonuses?.[normalizeSaveType(saveType).toLowerCase()] ?? 0;
}

// Backlog 2026-12-09 (run CK): a Careful Spell exemption silently drops the
// ally from the save queue (no prompt, no save_result row, no damage row), so
// the ledger kept no trace of it. Log exactly ONE audit row per exempted ally,
// naming the ally and stating the protection — mirroring the AOEConditionModal
// careful disclosure copy ('… — Careful Spell protected') in the same-file
// automation audit-row family (grantFailedSaveTempHp below). save_result is
// forbidden on this lane: the ally never rolled a save.
function logCarefulSpellExemption({ campaignName, playerStats, targetName, saveType, saveDc }) {
    addEntry(campaignName, {
        type: 'automation',
        automationType: 'careful_spell_protected',
        characterName: playerStats.name,
        sourceName: playerStats.name,
        targetName,
        abilityName: 'Careful Spell',
        description: `Careful Spell: ${targetName} is protected by ${playerStats.name} — auto-succeeds on the ${saveType} save (DC ${saveDc}) and takes no damage.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[SaveAttackAoeModal] Error logging Careful Spell exemption:', e); });
}

// Resolve an NPC target's save/damage, performing all writes, and return the results row.
// BUG FIX (beguiling-song-own-damage-strips-its-charm): async + damage legs
// AWAITED before resolveSaveFailGrant — same-row damage used to run its
// condition strip (after applyDamageToTarget's internal awaits) while the
// grant had already landed synchronously, self-cannibalizing "damage AND
// charmed" rows (Performer Maestro's Beguiling Song). Sequenced to match
// saveProcessing.applySaveDamage: primary → secondary → grant.
async function resolveNpcTarget(ctx) {
    const { action, targetName, target, combatSummary, characters, resolvedDamage, damageType, saveType, saveDc, dcSuccess, radiantSoulChaMod, radiantSoulTarget, radiantSoulFlagKey, empoweredEvocationIntMod, empoweredEvocationTarget, overchannelActive, isCarefulSpell, isCarefulAlly, pullMarkerEffect, logSaveSuccess, playerStats, campaignName, saveConditions, sleepStaging, pushFeet, slowedClauses, bothOutcomesClause, auraCharacters } = ctx;
    // fixpass#935 (THEME 1.1): validate-first gate — BEFORE any roll, soulstitch
    // write, or log row below. The roll consumes ctx.resolvedDamage (the
    // scaling-resolved face resolveAllSavesAndDamage threaded through ctx); the
    // Radiant Soul / Empowered Evocation folds only append rollable-safe terms
    // (diceRoller strips the bracketed labels), so gating the base formula gates
    // the rolled formula.
    if (!guardRollableDamageFormula(resolvedDamage, 'resolveNpcTarget')) {
        return refusedDamageResult(targetName);
    }
    const carefulSpellProtected = isCarefulSpell && isCarefulAlly(targetName);
    const isSoulstitchProtected = hasSoulstitchProtection(targetName, playerStats.name, campaignName);

    if (isSoulstitchProtected) {
        // CLA-321: Soulstitch Spells — chosen creature auto-succeeds, takes no damage.
        const saveBonus = npcSaveBonus(target, saveType);
        addEntry(campaignName, {
            type: 'roll',
            characterName: playerStats.name,
            rollType: 'save-damage',
            name: `${action.name} (Soulstitch)`,
            formula: resolvedDamage,
            rolls: [],
            total: 0,
            modifier: 0,
            damageType: damageType,
            targetName,
            saveType: saveType,
            saveDc: saveDc,
            dcSuccess: dcSuccess,
            saveResult: 'soulstitch_auto_success',
            saveRoll: null,
            saveBonus,
            saveRawRolls: [],
            finalDamage: 0,
            timestamp: Date.now(),
        }).catch((e) => { console.error('[SaveAttackAoeModal] Error logging soulstitch auto-save:', e); });
        addTargetResult(campaignName, { targetName, saveResult: 'soulstitch_auto_success', roll: null, total: saveBonus, conditions: [], appliedDamage: 0 });
        return { targetName, success: true, roll: null, total: saveBonus, saveBonus, rawDamage: 0, finalDamage: 0, soulstitchProtected: true };
    }

    const { saveBonus, hasRiderDisadvantage, hasSaveDisadvantage, saveRollRaw1, saveRollRaw2, saveRoll, saveTotal, success, targetEffects } = computeNpcSave(targetName, ctx);

    const isRadiantSoulTarget = targetName === radiantSoulTarget;
    // CLA-120: INT folds on the cast-stamped first target's roll only.
    const isEmpoweredEvocationTarget = targetName === empoweredEvocationTarget;
    const targetDamageFormula = foldEmpoweredEvocationOnce(
        isRadiantSoulTarget ? `${resolvedDamage} ${signedModifierTerm(radiantSoulChaMod)} [Radiant Soul]` : resolvedDamage,
        empoweredEvocationIntMod, isEmpoweredEvocationTarget);
    const damageRoll = rollDamageFormula(targetDamageFormula, overchannelActive);
    const rawDamage = damageRoll?.total ?? 0;
    const { resistances, immunities, evasionEffects } = await getTargetDefenses(combatSummary, target, campaignName, auraCharacters);
    const normalizedSaveType = normalizeSaveType(saveType);
    const evasionActive = hasEvasionForSave(evasionEffects, normalizedSaveType);
    const damageAfterSave = computeDamageAfterEvasion(rawDamage, success, dcSuccess, evasionActive);
    const resResult = computeDamageAfterResistancesWithDetails({ rawDamage: damageAfterSave, damageTypes: [damageType], resistances, immunities, ignoreResistance: false });
    let finalDamage = resResult.finalDamage;

    if (carefulSpellProtected) {
        finalDamage = 0;
        logCarefulSpellExemption({ campaignName, playerStats, targetName, saveType, saveDc });
    }

        if (finalDamage > 0) {
            // W8(a) owner ruling (2026-12-18): pre-reduced + ignoreResistance:true convention
            // WITH the preResistanceRawDamage marker — the armed Elemental Absorption consumer
            // sees/consumes on this save instance (the engine must not halve twice).
            await applyDamageToTarget(combatSummary, targetName, finalDamage, [damageType], { campaignName, characters: characters, ignoreResistance: true, preResistanceRawDamage: damageAfterSave, attackerName: playerStats.name, suppressHpLog: false });
            // CLA-120: the cast-stamped INT roll has landed — consume the stamp.
            consumeEmpoweredEvocationStamp(playerStats, campaignName, isEmpoweredEvocationTarget);
            // fixpass#935 (complexity ratchet — #295-law extraction): the CLA-279
            // Radiant Soul NPC block folds into the shared logRadiantSoulOncePerTurn
            // helper (the Q13 NONZERO gate lives inside the helper; the writes are
            // byte-identical).
            logRadiantSoulOncePerTurn({ isRadiantSoulTarget, campaignName, playerStats, damageType, targetName, radiantSoulChaMod, radiantSoulFlagKey });
        addEntry(campaignName, buildNpcSaveLogEntry({ action, playerStats, targetDamageFormula, damageRoll, rawDamage, damageType, targetName, saveType, saveDc, dcSuccess, success, saveRoll, saveBonus, saveRollRaw1, saveRollRaw2, hasSaveDisadvantage, finalDamage })).catch((e) => { console.error('[SaveAttackAoeModal] Error logging save:', e); });
    }

    if (!success && pullMarkerEffect) {
        // CLA-384: feature-flagged save-fail marker (e.g. Warping Implosion pull).
        registerTargetEffect(campaignName, targetName, pullMarkerEffect, action.name, { duration: 'instant' });
    }
    if (success && logSaveSuccess) {
        addEntry(campaignName, {
            type: 'roll',
            rollType: 'save-damage',
            characterName: playerStats.name,
            name: action.name,
            targetName,
            saveType: saveType,
            saveDc: saveDc,
            dcSuccess: dcSuccess,
            saveResult: 'success',
            saveRoll: saveRoll,
            saveBonus,
            finalDamage: 0,
            timestamp: Date.now(),
        }).catch((e) => { console.error('[SaveAttackAoeModal] Error logging save success:', e); });
    }
    if (hasRiderDisadvantage) {
        const updatedEffects = targetEffects.filter(te => !(te.target === targetName && te.effect === 'disadvantage_on_next_save'));
        writeTargetEffectsBucket(updatedEffects, campaignName);
    }
    const secondary = await applySecondaryNpcDamageLeg({ ctx, success, saveBonus, saveRoll, saveRollRaw1, saveRollRaw2, hasSaveDisadvantage, resistances, immunities, evasionActive, carefulSpellProtected });
    // MA-0068 staged sleep / MA-0063 one-shot grant dispatch (byte-inert
    // when neither flag authored). Runs AFTER both damage legs have fully
    // resolved (bug beguiling-song-own-damage-strips-its-charm): the row's
    // own damage strip must never see the condition this same resolution
    // grants — mirrors saveProcessing.applySaveDamage ordering.
    resolveSaveFailGrant({ sleepStaging, stagedParalysis: ctx.stagedParalysis, stagedPetrify: ctx.stagedPetrify, success, saveDc, saveType, targetName, playerStats, action, saveRoll, saveBonus, saveConditions, campaignName, pushFeet, slowedClauses, weakeningBreath: ctx.weakeningBreath, acPenaltyClause: ctx.acPenaltyClause, speedZeroClause: ctx.speedZeroClause, speedReduceClause: ctx.speedReduceClause, bothOutcomesClause, tempHpGrant: ctx.tempHpGrant, conditionDurationNote: ctx.conditionDurationNote, saveVariant: ctx.saveVariant });
    addTargetResult(campaignName, { targetName, saveResult: success ? 'success' : 'failure', roll: saveRoll, total: saveTotal, conditions: [], appliedDamage: appliedDamageTotal(finalDamage, secondary) });
    return withSecondaryFields({ targetName, success, roll: saveRoll, total: saveTotal, saveBonus, rawDamage, finalDamage }, secondary);
}

// Resolve a PC target: soulstitch/careful auto-protect (returns { result }) or a save prompt ({ prompt }).
function resolvePcTarget(ctx) {
    const { action, targetName, combatSummary, characters, resolvedDamage, damageType, saveType, saveDc, dcSuccess, radiantSoulChaMod, radiantSoulTarget, empoweredEvocationIntMod, empoweredEvocationTarget, overchannelActive, isCarefulSpell, isCarefulAlly, heightenTarget, coronaDisadvantage, magicalAmbush, playerStats, campaignName, saveConditions } = ctx;
    // fixpass#935 (THEME 1.1): validate-first gate — BEFORE the soulstitch/careful
    // writes and BEFORE the prompt: the roll below consumes the scaling-resolved
    // face (ctx.resolvedDamage — resolveAllSavesAndDamage resolves it identically
    // to the re-read further down, which is target-independent). A refused
    // formula never reaches sendSavePrompt (the prompt would carry rawDamage 0 —
    // the silent-zero face) and never rolls.
    if (!guardRollableDamageFormula(resolvedDamage, 'resolvePcTarget')) {
        return { result: refusedDamageResult(targetName) };
    }
    const carefulSpellProtected = isCarefulSpell && isCarefulAlly(targetName);
    const isSoulstitchProtected = hasSoulstitchProtection(targetName, playerStats.name, campaignName);

    if (isSoulstitchProtected) {
        // CLA-321: chosen creature auto-succeeds its save — no prompt, no damage.
        applyDamageToTarget(combatSummary, targetName, 0, [damageType], { campaignName, characters: characters, ignoreResistance: true, attackerName: playerStats.name, suppressHpLog: false });
        addEntry(campaignName, {
            type: 'roll',
            characterName: playerStats.name,
            rollType: 'save-damage',
            name: `${action.name} (Soulstitch)`,
            targetName,
            saveType: saveType,
            saveDc: saveDc,
            dcSuccess: dcSuccess,
            saveResult: 'soulstitch_auto_success',
            saveRoll: null,
            finalDamage: 0,
            timestamp: Date.now(),
        }).catch((e) => { console.error('[SaveAttackAoeModal] Error logging soulstitch auto-save:', e); });
        addTargetResult(campaignName, { targetName, saveResult: 'soulstitch_auto_success', roll: null, total: 0, conditions: [], appliedDamage: 0 });
        return { result: { targetName, success: true, roll: null, total: 0, saveBonus: 0, rawDamage: 0, finalDamage: 0, soulstitchProtected: true } };
    }

    if (carefulSpellProtected) {
        applyDamageToTarget(combatSummary, targetName, 0, [damageType], { campaignName, characters: characters, ignoreResistance: true, attackerName: playerStats.name, suppressHpLog: false });
        logCarefulSpellExemption({ campaignName, playerStats, targetName, saveType, saveDc });
        return { result: { targetName, success: true, roll: null, total: 0, saveBonus: 0, rawDamage: 0, finalDamage: 0 } };
    }

    const promptId = `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
    const scalingEntry = resolveScaling(playerStats, action.automation?.scaling);
    const pcResolvedDamage = scalingEntry?.damage || resolvedDamage;
    const isRadiantSoulTarget = targetName === radiantSoulTarget;
    // CLA-120: INT folds on the cast-stamped first target's roll only.
    const isEmpoweredEvocationTarget = targetName === empoweredEvocationTarget;
    const targetDamageFormula = foldEmpoweredEvocationOnce(
        isRadiantSoulTarget ? `${pcResolvedDamage} ${signedModifierTerm(radiantSoulChaMod)} [Radiant Soul]` : pcResolvedDamage,
        empoweredEvocationIntMod, isEmpoweredEvocationTarget);
    const damageRoll = overchannelActive ? rollExpressionMaximized(targetDamageFormula) : rollExpression(targetDamageFormula);
    const rawDamage = damageRoll?.total ?? 0;

    // MA-0563: secondary pool rolled once at prompt-build with the primary;
    // stashed on the prompt record so the save adjudication halves each leg
    // independently. Null for single-damage rows (payload byte-identical).
    // fixpass#935 (complexity ratchet — #295-law extraction): the ternary moved
    // verbatim into buildPromptSecondaryIfAuthored (the gate's +1 guard would
    // exceed the ceiling otherwise).
    const secondary = buildPromptSecondaryIfAuthored(ctx);

    sendSavePrompt(campaignName, {
        promptId,
        targetName,
        saveType: saveType,
        saveDc: saveDc,
        sourceName: playerStats.name,
        rawDamage,
        ...(secondary ? { secondaryRawDamage: secondary.rawDamage, secondaryDamageType: secondary.damageType } : {}),
        dcSuccess,
        // CLA-063: the payload flag is the machine-truth channel consumed by
        // SavePromptModal — heighten target OR corona aura OR the S296 Magical
        // Ambush signal (see promptDisadvantage).
        disadvantage: promptDisadvantage(heightenTarget, coronaDisadvantage, targetName, magicalAmbush),
        // MA-0079: carry the authored failed-save conditions onto the prompt
        // so the quick-roll lastAttack stamp keeps saveConditions (was []).
        saveConditions: saveConditions || [],
    });

    const existingPrompts = Array.from(getRuntimeValue('campaign', 'pendingSaveListenerPrompts', campaignName) || []); // fix#339 (#1520-family): read/write symmetric channel vocabulary per fix#153/#198 — reader is arity-2 (useRuntimeState.js:63), scope = SSE-mirrored active-campaign store until #1520
    existingPrompts.push(promptId);
    setRuntimeValue('campaign', 'pendingSaveListenerPrompts', existingPrompts, campaignName);
    return { prompt: { promptId, targetName, secondary } };
}

// MA-0563: prompt-build roll for the secondary pool (mirrors the primary's
// overchannel/maximize handling at the same moment the prompt is sent).
function buildPromptSecondary(ctx, formula, overchannelActive) {
    const damageRoll = overchannelActive ? rollExpressionMaximized(formula) : rollExpression(formula);
    return {
        formula,
        damageType: ctx.secondaryDamageType || null,
        rolls: damageRoll?.rolls ?? [],
        modifier: damageRoll?.modifier ?? 0,
        rawDamage: damageRoll?.total ?? 0,
    };
}

// fixpass#935 (complexity ratchet — #295-law extraction): the MA-0563
// prompt-build secondary ternary, moved verbatim out of resolvePcTarget.
function buildPromptSecondaryIfAuthored(ctx) {
    return ctx.secondaryDamage ? buildPromptSecondary(ctx, ctx.secondaryDamage, ctx.overchannelActive) : null;
}

// MA-0563: secondary leg at PC-prompt resolution — own computeDamageAfterEvasion
// pass (independent floor-half / evasion), own apply, own save-damage log.
// Returns null when no secondary rides the prompt (single-damage byte-identical).
// MA-0563 soulstitch gate for the prompt secondary leg (zeroes it alongside
// the primary; complexity hoist out of handleSaveResult).
// BUG FIX (beguiling-song-own-damage-strips-its-charm): awaited through the
// chain — handleSaveResult only dispatches resolveSaveFailGrant after every
// same-row damage leg has fully resolved (the applyDamage strip lane reads
// activeConditions after its internal awaits; racing it stripped the fresh
// grant — mirrors saveProcessing.applySaveDamage damage→grant ordering).
async function resolvePromptSecondaryOutcome(args) {
    if (args.isSoulstitchProtected) return null;
    return await applySecondaryPromptDamage(args);
}

async function applySecondaryPromptDamage({ campaignName, combatSummary, playerStats, actionName, targetName, saveType, saveDc, dcSuccess, success, saveBonus, saveRoll, secondary, evasion, characters }) {
    if (!secondary) return null;
    // SP-023: Circle of Power zeroes every half-damage leg of the same save;
    // CLA-124/125: so does evasion on a success (floor-half on a fail).
    const finalDamage = resolveEvasionFinalDamage({ evasion, targetName, rawDamage: secondary.rawDamage, success, dcSuccess, campaignName });
    if (finalDamage <= 0) return { rawDamage: secondary.rawDamage, finalDamage: 0, damageType: secondary.damageType };
    // CLA-237 twin: the secondary leg must resolve defenses from the full-stat
    // characters (threaded from the modal prop), not the CLA-119 combatSummary
    // player stubs — same applyDamageToTarget seam as the primary leg.
    if (!characters?.length) console.error(`[SaveAttackAoeModal] CLA-237 no full-stat characters provided for the ${targetName} secondary save-damage lane — passive resistances may be missed.`);
    await applyDamageToTarget(combatSummary, targetName, finalDamage, [secondary.damageType], { campaignName, characters: characters || [], ignoreResistance: false, attackerName: playerStats.name, suppressHpLog: false });
    addEntry(campaignName, {
        type: 'roll',
        rollType: 'save-damage',
        characterName: playerStats.name,
        name: actionName,
        formula: secondary.formula,
        rolls: secondary.rolls,
        total: secondary.rawDamage,
        modifier: secondary.modifier,
        damageType: secondary.damageType,
        targetName,
        saveType: saveType,
        saveDc: saveDc,
        dcSuccess: dcSuccess,
        saveResult: success ? 'success' : 'failure',
        saveRoll: saveRoll,
        saveBonus,
        finalDamage: finalDamage,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[SaveAttackAoeModal] Error logging secondary player damage:', e); });
    return { rawDamage: secondary.rawDamage, finalDamage: finalDamage, damageType: secondary.damageType };
}

// CLA-321: soulstitch-chosen target auto-succeeds the prompt's save, takes no damage.
function resolveSoulstitchOutcome(detail, isSoulstitchProtected) {
    return {
        success: isSoulstitchProtected ? true : detail.success,
        rawDamage: isSoulstitchProtected ? 0 : (detail.rawDamage ?? 0),
        saveBonus: detail.saveBonus ?? 0,
    };
}

// SP-023: Circle of Power (2024 circle-of-power) — an affected creature takes
// NO damage if it succeeds on a save against a spell/magical effect that lets a
// save take only half damage. Success-only zero: unlike Evasion, a failed save
// still pays the normal half-rule damage (computeDamageAfterEvasion untouched).
// Gate reads the caster-stamped circle_of_power root targetEffect
// (te.source = aura caster, mirrors saveProcessing.js:342 /
// useLoggedDiceRollSaves.js:101), so creatures outside the aura — e.g. the
// attacking dragon itself — are never folded in.
function circleOfPowerZeroOnSave(targetName, success, dcSuccess, campaignName) {
    return success === true && dcSuccess === 'half' && isCircleOfPowerActive(targetName, campaignName);
}

// CLA-124/CLA-125: evasion eligibility comes from resolveAoESaveEvasion —
// full PlayerStats (computedStats.evasionEffects), Incapacitated exemption,
// shared/Leading Evasion and the prompt roller's detail.evasionActive. The old
// combatSummary-stub computedStats read was ALWAYS undefined on persisted
// player entries (CLA-119 minimal-stub family) → fold inert both branches.
// Feature evasion folds via computeDamageAfterEvasion (0 / floor-half);
// Circle of Power keeps its own success-only zero channel (SP-023).
function resolveEvasionFinalDamage({ evasion, targetName, rawDamage, success, dcSuccess, campaignName }) {
    const damage = computeDamageAfterEvasion(rawDamage, success, dcSuccess, evasion.featureEvasionActive);
    return circleOfPowerZeroOnSave(targetName, success, dcSuccess, campaignName) ? 0 : damage;
}

// Human-readable zero-on-save attribution for the prompt lane log — the
// 'Circle of Power'/'Evasion' vocabulary overlaps the evasion ledger-name
// channel (logQuickRollEvasion @useLoggedDiceRollSaves.js), but this is the
// zero-damage attribution, not the ledger entry's name.
function resolvePromptZeroOnSaveReason({ evasion, success, rawDamage, finalDamage }) {
    if (!success || rawDamage <= 0 || finalDamage > 0) return null;
    return evasion.hasCircleOfPower && !evasion.featureEvasionActive ? 'Circle of Power' : 'Evasion';
}

// rollType:'evasion' ledger entry (logEvasionRoll @handleNpcSaveDamage.js /
// logQuickRollEvasion @useLoggedDiceRollSaves.js convention) — fire on
// EVERY adjudicated evasion save, success AND failure (fail still pays the
// floor-half).
// Prompt-leg adjudication: evasion fold + zero attribution + ledger entry,
// hoisted out of handleSaveResult (CLA-120 complexity-cap shape).
function adjudicatePromptEvasion({ campaignName, characters, detail, targetName, rawDamage, success, saveDc, dcSuccess }) {
    const evasion = resolveAoESaveEvasion({ characters, detail, targetName, saveType: detail.saveType, dcSuccess, campaignName });
    const finalDamage = resolveEvasionFinalDamage({ evasion, targetName, rawDamage, success, dcSuccess, campaignName });
    const zeroReason = resolvePromptZeroOnSaveReason({ evasion, success, rawDamage, finalDamage });
    if (evasion.featureEvasionActive || zeroReason) {
        logAoeEvasionLedger({ campaignName, targetName, saveType: detail.saveType, saveDc, dcSuccess, success, finalDamage, evasion, detail });
    }
    return { evasion, finalDamage, zeroReason };
}

function logAoeEvasionLedger({ campaignName, targetName, saveType, saveDc, dcSuccess, success, finalDamage, evasion, detail }) {
    const { rawRolls, mode } = promptRollFidelity(detail);
    addEntry(campaignName, {
        type: 'roll',
        rollType: 'evasion',
        characterName: targetName,
        name: evasionLedgerName(evasion),
        targetName,
        saveType,
        saveDc,
        saveResult: success ? 'success' : 'failure',
        dcSuccess,
        saveRawRolls: rawRolls,
        mode,
        finalDamage,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[SaveAttackAoeModal] Error logging evasion:', e); });
}

// fixpass#935 (complexity ratchet — #295-law extraction): the Q13 NONZERO gate
// (isRadiantSoulTarget) now lives INSIDE this helper, so both call sites are
// straight-line calls — the NPC lane's inline Radiant Soul block (byte-identical
// writes) folds into this one helper instead of duplicating them.
function logRadiantSoulOncePerTurn({ isRadiantSoulTarget, campaignName, playerStats, damageType, targetName, radiantSoulChaMod, radiantSoulFlagKey }) {
    if (!isRadiantSoulTarget) return;
    setRuntimeValue(playerStats.name, radiantSoulFlagKey, true, campaignName);
    setRuntimeValue(playerStats.name, 'pendingRadiantSoulTarget', null, campaignName);
    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: 'Radiant Soul',
        description: `Radiant Soul: ${signedModifierTerm(radiantSoulChaMod)} ${damageType} damage added to ${targetName}'s damage roll (once per turn).`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[SaveAttackAoeModal] Error logging Radiant Soul:', e); });
}

function buildPlayerSaveDamageLog({ playerStats, actionName, targetName, detailRoll, saveBonus, saveResult, saveType, saveDc, dcSuccess, damageType, rawDamage, targetDamageFormula, damageRoll, rawRolls, mode, zeroReason, finalDamage }) {
    return {
        type: 'roll',
        characterName: playerStats.name,
        rollType: 'save-damage',
        name: actionName,
        formula: targetDamageFormula,
        rolls: damageRoll?.rolls ?? [],
        total: rawDamage,
        modifier: damageRoll?.modifier ?? 0,
        damageType: damageType,
        targetName,
        saveType: saveType,
        saveDc: saveDc,
        dcSuccess: dcSuccess,
        saveResult,
        saveRoll: detailRoll,
        saveBonus,
        saveRawRolls: rawRolls,
        mode,
        ...(zeroReason ? { note: zeroReason } : {}),
        finalDamage: finalDamage,
        timestamp: Date.now(),
    };
}

// Advantage/disadvantage fidelity for the chooser-lane prompt logs (§32: mode
// is the only adv/dis truth; rawRolls carry both dice, SavePromptModal
// dispatch detail channel — mirrors buildSaveRollLogData,
// useLoggedDiceRollEventHandlers.js:386).
function promptRollFidelity(detail) {
    const detailRoll = detail.roll ?? 0;
    return {
        rawRolls: Array.isArray(detail.rawRolls) && detail.rawRolls.length === 2 ? detail.rawRolls : [detailRoll, detailRoll],
        mode: detail.mode || 'normal',
    };
}

function saveResultLabel(isSoulstitchProtected, success) {
    if (isSoulstitchProtected) return 'soulstitch_auto_success';
    return success ? 'success' : 'failure';
}

// fixpass#525: ONE canonical ctx-aware pending-queue read shared by the
// save-result and save-dismissed handlers. The overlay lane's handleApply
// arms prompts into the BASE ctx state (ctx.setPendingPrompts), leaving the
// component-local array empty there, while the picker lane keeps them local
// (ctx==null → local closure). Hoisted out of handleSaveResult to stay under
// the complexity ceiling (the #515 claim-fold precedent) instead of inlining
// the same ternary in both handlers.
function pendingQueueFor(ctx, localPendingPrompts) {
    return ctx ? ctx.pendingPrompts : localPendingPrompts;
}

function appendPromptTargetResult(setResultsFn, setPendingPromptsFn, targetResult, promptId) {
    setResultsFn(prev => {
        if (prev.some(r => r.targetName === targetResult.targetName)) return prev;
        return [...prev, targetResult];
    });
    setPendingPromptsFn(prev => prev.filter(p => p.promptId !== promptId));
}

// MA-0031 optional seams (byte-inert when props are null).
function isExcludedByName(name, excludeNames) {
    return (excludeNames || []).includes(name);
}

function isInAllowedRange(name, rangeAllowed) {
    return rangeAllowed == null || rangeAllowed.has(name);
}

function isTargetExcludedByTraps(c, attackerName) {
    if (!attackerName || !c.name) return false;
    const effects = getRuntimeValue('campaign', 'targetEffects') || [];
    return TRAP_BLOCKING_EFFECTS.some(name => trapEffectBlocksAttack(effects, name, attackerName, c.name));
}

// CLA-279: if this PC is the stamped Radiant Soul recipient, its damage roll carries the CHA adder.
// CLA-120: if this PC is the stamped Empowered Evocation recipient, its damage roll carries the INT adder.
function resolveRadiantSoulDamageRoll({ playerStats, action, damage, campaignName, radiantSoulChaMod, empoweredEvocationIntMod, overchannelActive, targetName }) {
    const scalingEntry = resolveScaling(playerStats, action.automation?.scaling);
    const resolvedDamage = scalingEntry?.damage || damage;
    // fixpass#935 (THEME 1.1): validate-first gate at the third roll site —
    // defense-in-depth: resolvePcTarget refuses a corrupt formula BEFORE the
    // prompt exists, so this face is unreachable for a refused cast; a stale
    // prompt that surfaces one refuses the roll LOUD (the caller drains the
    // prompt with the honest refusal row — zero damage/log/grant writes).
    if (!guardRollableDamageFormula(resolvedDamage, 'resolveRadiantSoulDamageRoll')) {
        return { resolvedDamage, radiantSoulFlagKey: null, isRadiantSoulTarget: false, isEmpoweredEvocationTarget: false, targetDamageFormula: resolvedDamage, damageRoll: null, refused: true };
    }
    const radiantSoulFlagKey = `_radiantSoul_${playerStats.name.replace(/\s+/g, '_')}_oncePerTurn`;
    const radiantSoulPending = getRuntimeValue(playerStats.name, 'pendingRadiantSoulTarget', campaignName);
    const isRadiantSoulTarget = radiantSoulChaMod !== 0 && radiantSoulPending === targetName; // Q13 signed fold: NONZERO gate, never `> 0`
    let targetDamageFormula = isRadiantSoulTarget ? `${resolvedDamage} ${signedModifierTerm(radiantSoulChaMod)} [Radiant Soul]` : resolvedDamage;
    const isEmpoweredEvocationTarget = !!empoweredEvocationIntMod && getRuntimeValue(playerStats.name, 'pendingEmpoweredEvocationTarget', campaignName) === targetName;
    targetDamageFormula = foldEmpoweredEvocationOnce(targetDamageFormula, empoweredEvocationIntMod, isEmpoweredEvocationTarget);
    const damageRoll = overchannelActive ? rollExpressionMaximized(targetDamageFormula) : rollExpression(targetDamageFormula);
    return { resolvedDamage, radiantSoulFlagKey, isRadiantSoulTarget, isEmpoweredEvocationTarget, targetDamageFormula, damageRoll };
}

// CLA-120: RAW — Empowered Evocation adds INT to ONE damage roll of the spell.
// The AoE picker rolls separately per target, so only the cast-stamped first
// target folds the adder; every other target's roll stays dice-only (per-cast
// stamp pendingEmpoweredEvocationTarget, pendingRadiantSoulTarget CLA-279 shape).
function foldEmpoweredEvocationOnce(formula, intMod, isStampedTarget) {
    if (!intMod || !isStampedTarget) return formula; // fix#1468(a) signed fold: gate is NONZERO (falsy 0/absent stays byte-inert), NEVER `> 0`
    return `${formula} ${intMod > 0 ? '+' : '-'} ${Math.abs(intMod)} [Empowered Evocation]`; // negatives render ' - N' — diceRoller parses [+-]\d+ segments only ('+-N' never rolls); appendBonusTerm twin (damageCalculation.js:68-77)
}

// Q13 signed-fold law (owner ruling 2026-12-19; fix#1468(a) twin above): the Radiant
// Soul CHA lane folds the SIGNED modifier — the cast-stamp gate (resolveAllSavesAndDamage)
// and the damage-roll gate (resolveRadiantSoulDamageRoll) are NONZERO, never `> 0`, and
// a negative CHA renders ' - N' (diceRoller parses [+-]\d+ segments only; '+-N' never
// rolls). One term idiom shared by the fold AND log sites below.
function signedModifierTerm(mod) {
    return `${mod > 0 ? '+' : '-'} ${Math.abs(mod)}`;
}

// CLA-120: stamp the first selected target at cast — only it folds the INT adder.
function stampEmpoweredEvocationTarget({ playerStats, campaignName, selectedNames, combatSummary, empoweredEvocationIntMod }) {
    if (!empoweredEvocationIntMod) return null; // fix#1468(a): stamp on ANY nonzero adder — a negative INT folds ' - N' too; falsy stays byte-inert
    const stamped = selectedNames.find(n => combatSummary.creatures.some(c => c.name === n)) || null;
    setRuntimeValue(playerStats.name, 'pendingEmpoweredEvocationTarget', stamped, campaignName);
    return stamped;
}

function consumeEmpoweredEvocationStamp(playerStats, campaignName, isStampedTarget) {
    if (isStampedTarget) setRuntimeValue(playerStats.name, 'pendingEmpoweredEvocationTarget', null, campaignName);
}

function maybeStoreLastAttack(enabled, campaignName, cfg) {
    if (enabled) storeSpellLastAttack(campaignName, cfg);
}

// MA-0042: persisting-zone arm seam (byte-inert when zoneTe is null) — on
// area confirm, writes a zone te per covered creature (SP-111 zone te shape)
// plus caster tracking `_<trackingPrefix>_<caster>` {radius/saveDc} for any
// future zone consumer. repeatTurnEnd rows log "repeat <dice> at turn end —
// GM-enforced": no turn-END zone-damage consumer exists in this engine
// (expireStaleEffects zone phases are turn-START passes only), so the
// repeat damage + "until dismissed" duration stay advisory (CLA-325).
// MA-0610: recurring-damage + repeat-save descriptors ride the te to the
// turn-start tick (whirlwindService) + generic turn-END repeat-save roller
// (repeatSaveService). Byte-inert on every existing zone row.
// #217 clobber fix: recurringDie emits ONLY when zoneTe authored it. The
// old unconditional `zoneTe.recurringDie || undefined` key spread AFTER
// h3TeRepeatDescriptors (armZoneTargets) overwrote the H3 damage-derived die
// to undefined — armed lair_insect_cloud tes reached zoneRepeatTurnEndService
// with no die despite repeatTurnEnd + damage:'3d6'. Authored die still wins
// (this spread stays last); derived die survives when unauthored; nothing is
// fabricated when both are absent. Other keys byte-identical.
function ma0610TeDescriptors(zoneTe) {
    return {
        ...(zoneTe.recurringDie ? { recurringDie: zoneTe.recurringDie } : {}),
        recurringType: zoneTe.recurringType || undefined,
        repeatSave: zoneTe.repeatSave || undefined,
        noun: zoneTe.noun || undefined,
    };
}

// H3 (§17): REPEAT rows only — the victim-side te carries the FULL repeat
// contract (saveType + dice) so the turn-end consumer works in every view,
// not just the view that armed the zone. Non-repeat zone te payloads stay
// byte-identical for every legacy row.
function h3TeRepeatDescriptors({ saveType, zoneTe }) {
    if (zoneTe.repeatTurnEnd !== true) return {};
    return {
        ...(saveType ? { saveType } : {}),
        ...(zoneTe.damage ? { recurringDie: String(zoneTe.damage).toLowerCase() } : {}),
    };
}

function armZoneTargets({ zoneTe, selectedNames, casterName, actionName, saveDc, saveType, campaignName }) {
    if (!zoneTe || !zoneTe.effectKey) return;
    for (const targetName of selectedNames) {
        registerTargetEffect(campaignName, targetName, zoneTe.effectKey, casterName, {
            dc: saveDc,
            radiusFt: zoneTe.radiusFt,
            repeatTurnEnd: zoneTe.repeatTurnEnd === true,
            duration: 'until_end_of_zone',
            ...h3TeRepeatDescriptors({ saveType, zoneTe }),
            ...ma0610TeDescriptors(zoneTe),
        });
    }
    const trackingKey = `_${zoneTe.trackingPrefix}_${String(casterName).replace(/\s+/g, '_')}`;
    setRuntimeValue(casterName, trackingKey, {
        saveDc,
        saveType,
        radiusFt: zoneTe.radiusFt,
        repeatTurnEnd: zoneTe.repeatTurnEnd === true,
        damage: zoneTe.damage || null,
        duration: zoneTe.duration || null,
        affectedNames: [...selectedNames],
    }, campaignName);
    const saveNote = saveDc != null ? `${saveType} save DC ${saveDc}` : 'no save';
    // H3 (§17): the turn-end repeat consumer (zoneRepeatTurnEndService,
    // navigationHandlers seam) is LIVE while zones enforcement is engaged —
    // honest split copy instead of the old blanket "GM-enforced" confession.
    const repeatNote = zoneTe.repeatTurnEnd
        ? (isZonesEnforced(campaignName)
            ? ` Repeat ${zoneTe.damage || 'damage'} at turn end engine-consumed: zone repeat save, full damage on fail / half on success (new occupants adjudicated by the GM).`
            : ` Repeat ${zoneTe.damage || 'damage'} at turn end — engine-consumed while zones enforcement is on (currently off — GM-adjudicated).`)
        : '';
    const clauseNote = zoneTe.clause ? ` ${zoneTe.clause}` : '';
    // L5-003 §8.3 (triage #1): authored parseable zone duration + zones
    // enforcement live ⇒ ONE merged expiry clock (§38) that strips every
    // armed zone te + the caster tracking key at expiry. OFF or indefinite
    // ("until dismissed") ⇒ zero writes, advisory prose verbatim.
    const armedRounds = armDurationClockIfEnforced({
        campaignName,
        ownerName: casterName,
        targetName: casterName,
        effects: [
            { type: 'clear_runtime_value', creatureName: casterName, key: trackingKey },
            ...selectedNames.map((n) => ({ type: 'remove_target_effect', effectKey: zoneTe.effectKey, source: casterName, target: n })),
        ],
        durationText: zoneTe.duration,
    });
    const durNote = armedRounds != null
        ? `Duration ${zoneTe.duration} — expiry clock armed (${durationArmNote(armedRounds)}).`
        : `Duration ${zoneTe.duration || 'GM-adjudicated'} — GM-enforced.`;
    addEntry(campaignName, {
        type: 'ability_use',
        characterName: casterName,
        abilityName: actionName,
        description: `${casterName} ${actionName}: ${zoneTe.effectKey} zone armed (radius ${zoneTe.radiusFt} ft, ${saveNote}) over ${selectedNames.join(', ') || 'no targets'}.${repeatNote}${clauseNote} ${durNote}`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[SaveAttackAoeModal] Error logging zone arm:', e); });
}

// MA-0063: damageless failed-save condition grant inside the AoE picker
// (byte-inert when saveConditions is empty — every existing consumer is
// damage-only or zoneOnly). On a failed save the condition lands on the
// target's activeConditions + activeConditionMeta {dc, ability} so the PC
// badge-click repeat-save seam (CharConditions → createRollConditionSaveHandler)
// can strip it on a later success (MA-0017 damageless-save shape). A
// lair_sand_cloud te mirrors the zone with dc for future consumers. NPC
// turn-end auto-repeat and the 1-minute expiry stay GM-enforced (no NPC
// turn-end zone-save consumer — advisory in the log).
// MA-0084: an authored duration clause (Thunderclap "until the end of its
// next turn") replaces the MA-0063 1-minute repeat-save copy when present —
// byte-identical for the sand-cloud rows that have no until-clause.
function failConditionDurationText(conditionDurationNote) {
    return conditionDurationNote
        || '1 minute; repeats the save at the end of each of its turns (success ends it on itself). NPC turn-end auto-repeat and 1-minute expiry GM-enforced.';
}

function applySaveFailConditions({ saveConditions, saveSuccess, saveDc, saveType, targetName, casterName, actionName, campaignName, pushFeet, conditionDurationNote }) {
    if (saveSuccess === true) return;
    if (!saveConditions || saveConditions.length === 0) return;
    const ability = String(saveType || '').toLowerCase().slice(0, 3) || 'con';
    const existing = getRuntimeValue(targetName, 'activeConditions', campaignName) || [];
    const conditions = Array.isArray(existing) ? existing : [];
    const merged = [...conditions];
    for (const cond of saveConditions) {
        if (!merged.some(c => String(c).toLowerCase() === cond)) merged.push(cond);
    }
    setRuntimeValue(targetName, 'activeConditions', merged, campaignName);
    const existingMeta = getRuntimeValue(targetName, 'activeConditionMeta', campaignName) || {};
    const nextMeta = { ...existingMeta };
    for (const cond of saveConditions) {
        nextMeta[cond] = { ...(existingMeta[cond] || {}), dc: saveDc, ability, source: casterName };
    }
    setRuntimeValue(targetName, 'activeConditionMeta', nextMeta, campaignName);
    const conditionNames = saveConditions.map(c => c.charAt(0).toUpperCase() + c.slice(1));
    // MA-0079: authored push clause (Repulsion Breath) — instant marker te
    // on failed saves (CLA-384 pull-marker seam shape; instant te persists
    // as marker, GM moves the token — §7 no position consumer).
    const pushNote = pushFeet != null
        ? ` Pushed up to ${pushFeet} ft straight away from ${casterName} (marker te; token movement GM-enforced).`
        : '';
    if (pushFeet != null) {
        registerTargetEffect(campaignName, targetName, 'push', casterName, { duration: 'instant', value: pushFeet, actionName });
    }
    // MA-0084: an authored duration clause (Thunderclap "until the end of its
    // next turn") replaces the MA-0063 1-minute repeat-save copy when present —
    // byte-identical for the sand-cloud rows that have no until-clause.
    const durationText = failConditionDurationText(conditionDurationNote);
    addEntry(campaignName, {
        type: 'condition',
        action: 'applied',
        characterName: targetName,
        condition: conditionNames.join(', '),
        sourceName: casterName,
        sourceAbility: actionName,
        description: `${targetName} failed the ${saveType} save (DC ${saveDc}) in ${casterName}'s ${actionName} — ${conditionNames.join(', ')} ${durationText}${pushNote}`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[SaveAttackAoeModal] Error logging save-fail condition:', e); });
}

// MA-0068/MA-0248 shared transport guard (lane-1 2026-11-29, no-fallbacks
// law): the MonsterCardModal producers transport the combat-duration verdict
// verbatim — sleepStaging { until: 'combat', unconsciousMinutes } /
// stagedParalysis { until: 'combat', paralyzedMinutes }. Every staged disk
// row authors ≥1 minute (AGENTS owner duration law, restated 2026-11-29:
// 1 round = 6 seconds): the modal reads the AUTHORED MINUTES for display
// copy and threads until/minutes into the staging services, which arm the
// FINITE count at that rate (minutes × 10) carrying the until:'combat' sweep
// marker (expirationQueue.js:7-22 canonical — maturity OR sweep, whichever
// hits first; `rounds: Infinity` RETIRED). The retired CLA-334 lenient
// `?? 100`/`?? 10` defaults are DELETED — an absent/invalid key is a
// producer bug and throws LOUD rather than fabricating an auto-success
// expiration clock (the live silver-dragon defect: the until:'combat'
// marker byte was dropped and a laundered number re-appeared downstream).
function stagedAuthoredMinutes(staging, minutesKey, lane) {
    const minutes = Number(staging?.[minutesKey]);
    if (staging?.until !== 'combat' || !Number.isFinite(minutes) || minutes < 1) {
        console.error(`[SaveAttackAoeModal] ${lane}: expected combat-scoped transport { until: 'combat', ${minutesKey} } — refusing to fabricate a clock; got`, staging);
        throw new Error(`${lane}: missing combat-scoped ${minutesKey} transport`);
    }
    return minutes;
}

// MA-0068: staged Sleep Breath fail (byte-inert unless sleepStaging authored).
// A failed save STAGES the sleep (Incapacitated + sleep_staged te, SP-107
// sleepService shape) instead of the MA-0063 one-shot all-conditions grant:
// the turn-END seam (navigationHandlers applyOutgoingTurnEndPasses →
// sleepService.applySleepTurnEnd) rolls the CON repeat save, and a second
// fail escalates to Unconscious on the owner-law finite clock (authored
// minutes × 10 at 1 round = 6 seconds + the until:'combat' sweep marker —
// spell face 1 minute ⇒ 10, brass breath face 10 minutes ⇒ 100).
// Wake-on-damage lands at the existing applyDamage
// wakeSleepOnDamage seam. Shaking awake within 5 ft was GM-enforced
// (§7 sleep_shake residual) until the Q5-C door wired it 2026-11-29:
// CharActions 'Shake Awake' row → executeHandler('sleep_shake') →
// SleepShakeModal → wakeSleepTarget + handleConfirm. Zero damage — HP
// untouched; roll + condition
// logs written here (no damage = no damage log — MA-0090 fingerprint).
function applyStagedSleepSave({ sleepStaging, success, saveDc, saveType, targetName, casterName, actionName, roll, saveBonus, campaignName }) {
    const failed = success !== true;
    const unconsciousMinutes = stagedAuthoredMinutes(sleepStaging, 'unconsciousMinutes', 'Staged Sleep Breath');
    addEntry(campaignName, {
        type: 'roll',
        rollType: 'save',
        characterName: targetName,
        name: actionName,
        targetName,
        saveType,
        saveDc,
        saveResult: failed ? 'failure' : 'success',
        rolls: [roll ?? 0],
        bonus: saveBonus ?? 0,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[SaveAttackAoeModal] Error logging staged sleep save:', e); });
    if (!failed) return;
    stageSleepTargets(campaignName, casterName, [targetName], saveDc, {
        saveType,
        concentrate: false,
        label: actionName,
        logLabel: actionName,
        unconsciousMinutes: sleepStaging.unconsciousMinutes,
        until: sleepStaging.until,
    }).catch((e) => { console.error('[SaveAttackAoeModal] Error staging sleep:', e); });
    addEntry(campaignName, {
        type: 'condition',
        action: 'applied',
        characterName: targetName,
        condition: 'Incapacitated',
        sourceName: casterName,
        sourceAbility: actionName,
        description: `${targetName} failed ${casterName}'s ${actionName} (${saveType} save DC ${saveDc}) — Incapacitated until the end of its next turn, when it repeats the save; a second failure makes it Unconscious for ${unconsciousMinutes} minutes (lasts ${unconsciousMinutes * 10} rounds at 1 round = 6 seconds; a new combat or a rest ends it earlier); ends early on damage; shaking awake is GM-enforced).`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[SaveAttackAoeModal] Error logging staged sleep condition:', e); });
}

// MA-0248: staged Paralyzing Breath fail (byte-inert unless stagedParalysis
// authored). A failed save STAGES Incapacitated + the paralyzing_staged te
// (MA-0068 staged shape) instead of the MA-0063 flat both-conditions grant:
// the turn-END seam (navigationHandlers applyOutgoingTurnEndPasses →
// paralyzingBreathService.applyParalyzingBreathTurnEnd) rolls the CON repeat
// save, a second fail escalates to Paralyzed on the owner-law finite clock
// (authored paralyzed_minutes × 10 at 1 round = 6 seconds + the until:'combat'
// sweep marker — the
// LIVE DEFECT this lane fixes: the until:'combat' transport byte was dropped
// here by the retired `?? 10` fallback and a laundered auto-success
// clock was fabricated on every silver-dragon cone), and every later repeat
// save ends the effect on a success. No damage-wake (not sleep) — own te
// key keeps sleepService.wakeSleepOnDamage out of the ladder. Zero damage —
// HP untouched; roll + condition logs written here (MA-0090 fingerprint).
function applyStagedParalysisSave({ stagedParalysis, success, saveDc, saveType, targetName, casterName, actionName, roll, saveBonus, campaignName }) {
    const failed = success !== true;
    const paralyzedMinutes = stagedAuthoredMinutes(stagedParalysis, 'paralyzedMinutes', 'Staged Paralyzing Breath');
    addEntry(campaignName, {
        type: 'roll',
        rollType: 'save',
        characterName: targetName,
        name: actionName,
        targetName,
        saveType,
        saveDc,
        saveResult: failed ? 'failure' : 'success',
        rolls: [roll ?? 0],
        bonus: saveBonus ?? 0,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[SaveAttackAoeModal] Error logging staged paralysis save:', e); });
    if (!failed) return;
    stageParalysisTargets(campaignName, casterName, [targetName], saveDc, {
        saveType,
        label: actionName,
        logLabel: actionName,
        paralyzedMinutes: stagedParalysis.paralyzedMinutes,
        until: stagedParalysis.until,
    }).catch((e) => { console.error('[SaveAttackAoeModal] Error staging paralysis:', e); });
    addEntry(campaignName, {
        type: 'condition',
        action: 'applied',
        characterName: targetName,
        condition: 'Incapacitated',
        sourceName: casterName,
        sourceAbility: actionName,
        description: `${targetName} failed ${casterName}'s ${actionName} (${saveType} save DC ${saveDc}) — Incapacitated until the end of its next turn, when it repeats the save; a second failure Paralyzes it (repeats the save at the end of each of its turns, ending on a success; auto-succeeds after ${paralyzedMinutes} minute${paralyzedMinutes === 1 ? '' : 's'} — lasts ${paralyzedMinutes * 10} rounds at 1 round = 6 seconds; a new combat or a rest ends it earlier).`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[SaveAttackAoeModal] Error logging staged paralysis condition:', e); });
}

// MA-0904: Gorgon Petrifying Breath — picker-armed leg of the MA-0501
// staged-petrify ladder. Reuses cockatricePetrifyService verbatim (ONE
// ladder, no fork): failed save → Restrained + petrifying_bite_staged te
// (action-name label is the cone-vs-bite discriminator); a fresh fail on a
// Restrained-staged target escalates to Petrified inside the service; save
// success grants nothing. The existing MA-0501 turn-END repeater
// (navigationHandlers applyPetrifyingBiteTurnEnd, same te key) adjudicates
// the end-of-next-turn repeat save — no second tick. te.saveType is the
// 3-letter abbr the inline seam stamps (picker saveType is full-word).
function applyStagedPetrifySave({ stagedPetrify, success, saveDc, saveType, targetName, casterName, actionName, campaignName }) {
    if (success === true) return;
    stagePetrifyingBiteTargets({
        campaignName,
        casterName,
        targetNames: [targetName],
        saveDc,
        options: { ...stagedPetrify, saveType: String(saveType || '').toUpperCase().slice(0, 3) || 'CON', label: actionName || 'Petrifying Breath' },
    }).catch((e) => { console.error('[SaveAttackAoeModal] Error staging petrify ladder:', e); });
}

// Failed-save dispatch: MA-0068 staged sleep / MA-0248 staged paralysis rows
// route through their staging seams; everything else keeps the MA-0063
// one-shot grant untouched.
// MA-1436: failed-save expiry clock for a GM-chosen save variant (Satyr
// Revelmaster Fey Melody) — ONE §37 expirationQueue clock (rounds, from the
// variant's rounds field) covering the variant's conditions (type:'condition'
// — clearExpirationEffects strips them via removeConditionEverywhere at
// expiry). Successful saves arm nothing (fail-only); every chooserless picker
// row passes saveVariant falsy and stays byte-inert.
// Lane-1 (2026-11-29, no-fallbacks law): the `?? 10` lenient default is
// DELETED — it was unreachable (every disk save-variant row stamps rounds:
// Demogorgon Gaze 2, Satyr Fey Melody 10), so it only ever masked a producer
// that lost its authored clock. A genuinely-finite sub-minute clock is
// policy-legal (AGENTS duration policy: <1 minute converts to rounds) and
// passes through UNCHANGED — Demogorgon's rounds:2 stays a finite countdown.
// An absent/non-finite rounds byte on an armed variant is a producer bug:
// throw LOUD. The SAME-class sibling seam (saveProcessing
// .grantSaveVariantClause) carries the identical guard.
// Q3 LADDER (2026-11-29, owner ruling — AGENTS.md 'Duration policy': the
// UNIVERSAL ELAPSED-TIME LADDER covers save-variant clocks): the sweep marker
// is derived via the canonical sweepClassForRounds (never re-implemented
// here) — Demogorgon Gaze rows author rounds:2 (sub-minute, class 1 ⇒ NO
// marker, byte-identical emission: the until key is never written) and Satyr
// Fey Melody rows author rounds:10 (1 minute ⇒ until:'combat' — maturity OR
// new initiative roll / short rest / long rest, whichever seam hits first).
// N4 ordering fix (2026-11-29): the loud refusal must land BEFORE any
// condition write. The grant used to run after applySaveFailConditions in
// resolveSaveFailGrant, so a broken-bytes variant granted its conditions and
// THEN threw — leaving conditions with no expiry clock (partial state). The
// guard is hoisted to the top of the dispatcher; this seam re-runs the SAME
// guard function (single source, self-contained for the fail-only dispatch).
function guardSaveVariantRounds(saveVariant) {
    if (!Number.isFinite(saveVariant.rounds)) {
        console.error('[SaveAttackAoeModal] armed save variant without a finite authored rounds clock — refusing to fabricate one; got', saveVariant);
        throw new Error('saveVariant requires a finite rounds clock byte');
    }
}

function applySaveVariantClockGrant({ saveVariant, success, targetName, casterName, campaignName }) {
    if (success === true || !saveVariant) return;
    guardSaveVariantRounds(saveVariant);
    const until = sweepClassForRounds(saveVariant.rounds);
    addExpiration({
        attackerName: casterName,
        targetName,
        campaignName,
        rounds: saveVariant.rounds,
        ...(until ? { until } : {}),
        effects: saveVariant.conditions.map(condition => ({ type: 'condition', condition })),
    });
}

function resolveSaveFailGrant({ sleepStaging, stagedParalysis, stagedPetrify, success, saveDc, saveType, targetName, playerStats, action, saveRoll, saveBonus, saveConditions, campaignName, pushFeet, slowedClauses, weakeningBreath, acPenaltyClause, speedZeroClause, speedReduceClause, bothOutcomesClause, tempHpGrant, conditionDurationNote, saveVariant }) {
    // N4 zero-partial-state guard (2026-11-29): a fail-face armed variant
    // with a broken rounds byte refuses HERE, before any clause leg or
    // condition grant below can land state that the refused clock would
    // never expire.
    if (success !== true && saveVariant) guardSaveVariantRounds(saveVariant);
    if (sleepStaging) {
        applyStagedSleepSave({ sleepStaging, success, saveDc, saveType, targetName, casterName: playerStats.name, actionName: action.name, roll: saveRoll, saveBonus, campaignName });
        return;
    }
    if (stagedParalysis) {
        applyStagedParalysisSave({ stagedParalysis, success, saveDc, saveType, targetName, casterName: playerStats.name, actionName: action.name, roll: saveRoll, saveBonus, campaignName });
        return;
    }
    // MA-0904: Gorgon Petrifying Breath — the MA-0501 staged-petrify ladder
    // (cockatricePetrifyService, ONE shared ladder) rides the cone picker.
    // When armed the ladder OWNS the fail leg: the generic saveConditions
    // auto-grant (extractor word-scan yields Petrified+Restrained — a REAL
    // double-grant on ladder-word prose) is SUPPRESSED (§108 clause-supersedes
    // precedent); fail#1 lands Restrained only + petrifying_bite_staged te,
    // adjudicated to Petrified by the existing turn-END repeater.
    if (stagedPetrify) {
        applyStagedPetrifySave({ stagedPetrify, success, saveDc, saveType, targetName, casterName: playerStats.name, actionName: action.name, campaignName });
        return;
    }
    // MA-0303: "Failure or Success:" both-outcomes SUCCESS leg (byte-inert
    // when null) — every fail-only seam above/below skips successful saves,
    // so the clause (Arch-hag: cursed + can't take Reactions) lands here.
    if (success === true && bothOutcomesClause) {
        grantBothOutcomesClause({ bothOutcomesClause, campaignName, targetName, casterName: playerStats.name, actionName: action.name, saveType, saveDc });
    }
    // Authored failed-save te clause legs (MA-0087/0102/0115/0138/0146) —
    // split from the dispatcher to keep both functions under the lint
    // complexity ceiling (saveProcessing applyFailedSaveClauseGrants shape).
    applyPickerFailClauseLegs({ success, saveDc, saveType, targetName, playerStats, action, saveRoll, saveBonus, saveConditions, campaignName, pushFeet, slowedClauses, weakeningBreath, acPenaltyClause, speedZeroClause, speedReduceClause });
    applySaveFailConditions({ saveConditions, saveSuccess: success, saveDc, saveType, targetName, casterName: playerStats.name, actionName: action.name, campaignName, pushFeet, conditionDurationNote });
    applySaveVariantClockGrant({ saveVariant, success, targetName, casterName: playerStats.name, campaignName });
    // MA-0875: failed-save THP clause on the ATTACKER (byte-inert when the
    // prop is null) — the picker IS the Cube row's target-selection seam.
    if (success !== true && tempHpGrant) {
        grantFailedSaveTempHp({ tempHpGrant, campaignName, attackerName: playerStats.name, actionName: action.name });
    }
}

// Failed-save authored te clause dispatch (MA-0087 slowed trio, MA-0102
// weakening breath, MA-0115 AC penalty, MA-0138 push-only marker, MA-0146
// speed zero). Every leg is byte-inert when its clause is null.
function applyPickerFailClauseLegs({ success, saveDc, saveType, targetName, playerStats, action, saveRoll, saveBonus, saveConditions, campaignName, pushFeet, slowedClauses, weakeningBreath, acPenaltyClause, speedZeroClause, speedReduceClause }) {
    // MA-0087: "slowed" rider clauses grant te for each authored clause on a
    // failed save ('slowed' is not a registered condition, so each clause maps
    // to a registered te with a live consumer). Byte-inert when null.
    if (!success && slowedClauses?.effects?.length) {
        grantSlowedClauses({ effects: slowedClauses.effects, campaignName, targetName, casterName: playerStats.name, actionName: action.name, saveType, saveDc });
    }
    // MA-0102: Weakening Breath failed-save grant (Adult Gold Dragon) —
    // weakening_breath te (STR-test disadvantage + 1d6 damage subtract) with
    // the turn-END repeat-save marker and the owner-law finite auto-success
    // clock (weakeningBreathService, MA-0048/MA-0087 shapes; fix#23 threading:
    // the authored minutes + until:'combat' ride the transport VERBATIM — the
    // service counts them at 1 round = 6 seconds, and an absent byte throws
    // LOUD via stagedAuthoredMinutes instead of fabricating a clock).
    // Byte-inert when null.
    if (!success && weakeningBreath) {
        const autoSuccessMinutes = stagedAuthoredMinutes(weakeningBreath, 'autoSuccessMinutes', 'Weakening Breath');
        grantWeakeningBreath({ campaignName, attackerName: playerStats.name, targetName, saveType, saveDc, roll: saveRoll, saveBonus, die: weakeningBreath.damageSubtractDie, autoSuccessMinutes, until: weakeningBreath.until }).catch((e) => { console.error('[SaveAttackAoeModal] Error granting weakening breath:', e); });
    }
    // MA-0115: Noxious Miasma failed-save AC-penalty clause — ac_penalty te
    // (value −2) until the end of the target's next turn, rounds:2 clock
    // (MA-0073 recipe); live consumer conditionEffects → sheet AC fold.
    if (!success && acPenaltyClause) {
        grantAcPenaltyClause({ acPenaltyClause, campaignName, targetName, casterName: playerStats.name, actionName: action.name, saveType, saveDc });
    }
    // MA-0138: push-only failed-save clause (Adult Silver Dragon Cold Gale —
    // "pushed up to 30 feet straight away", zero canonical conditions, so
    // applySaveFailConditions early-returns at its empty-saveConditions guard
    // before the MA-0079 push marker). Fail-only instant marker te + advisory
    // condition log (MA-0079 grant shape; token movement GM-enforced §7).
    // Byte-inert when pushFeet is null or conditions exist — every
    // Repulsion Breath path stays byte-identical.
    if (!success && pushFeet != null && (!saveConditions || saveConditions.length === 0)) {
        grantPushOnlyClause({ pushFeet, campaignName, targetName, casterName: playerStats.name, actionName: action.name, saveType, saveDc });
    }
    // MA-0146/MA-1530 Speed rider legs hoisted to a shared dispatch to keep
    // this dispatcher under the §45 complexity ceiling (byte-identical legs).
    applyPickerSpeedClauseLegs({ success, speedZeroClause, speedReduceClause, campaignName, targetName, playerStats, action, saveType, saveDc });
}

// Failed-save Speed rider dispatch (MA-0146 speed_zero, MA-1530
// speed_reduction). Every leg is byte-inert when its clause is null.
function applyPickerSpeedClauseLegs({ success, speedZeroClause, speedReduceClause, campaignName, targetName, playerStats, action, saveType, saveDc }) {
    // MA-0146: Freezing Burst failed-save speed-zero clause — speed_zero te +
    // activeCondition until the end of the target's next turn, rounds:2 clock
    // (MA-0073/MA-0115 shape); live consumer conditionEffects speedZero →
    // sheet/mob-card Speed 0. Byte-inert when null.
    if (!success && speedZeroClause) {
        grantSpeedZeroClause({ campaignName, targetName, casterName: playerStats.name, actionName: action.name, saveType, saveDc });
    }
    // MA-1530: Steam Breath failed-save Speed-reduce-by-N clause — registered
    // speed_reduction te (value −N, MA-1147 Ocean Spear twin passthrough te)
    // until the end of the ATTACKER's next turn, drained by ONE clock anchored
    // on the caster (MA-0995 §37 single-clock; RAW end-of-turn anchor fires at
    // the caster's next turn-start — the accepted advisory residual, MA-0542
    // twin). registerTargetEffect dedupes per (target, effect, source): repeat
    // breaths REPLACE the te, never stack (consumer conditionEffects:386
    // accumulates across DISTINCT sources only). Byte-inert when null.
    if (!success && speedReduceClause) {
        grantSpeedReduceClause({ speedReduceClause, campaignName, targetName, casterName: playerStats.name, actionName: action.name, saveType, saveDc });
    }
}

// MA-1530: Steam Mephit Steam Breath failed-save Speed-reduce grant (cone
// picker). Registry speed_reduction te with the parsed value (default 10 =
// RAW −10 ft); live consumers conditionEffects speed_reduction fold +
// ConditionEffectBadges "Speed -N" (MA-0995/MA-1147 te reuse — NO new
// registry key, NO new consumer). ONE addExpiration clock anchored on the
// caster (MA-0995 javelin byte-shape).
function grantSpeedReduceClause({ speedReduceClause, campaignName, targetName, casterName, actionName, saveType, saveDc }) {
    const feet = Number(speedReduceClause?.value) || 10;
    registerTargetEffect(campaignName, targetName, 'speed_reduction', casterName, {
        duration: 'until_end_of_next_turn',
        value: feet,
        actionName,
    });
    addExpiration({
        attackerName: casterName,
        targetName,
        campaignName,
        rounds: undefined,
        expireOnCreatureName: casterName,
        effects: [{ type: 'remove_target_effect', effectKey: 'speed_reduction', source: casterName, target: targetName }],
    });
    addEntry(campaignName, {
        type: 'condition',
        action: 'applied',
        characterName: targetName,
        condition: 'Speed Reduced',
        sourceName: casterName,
        sourceAbility: actionName,
        description: `${targetName} failed the ${saveType} save (DC ${saveDc}) in ${casterName}'s ${actionName} — Speed Reduced \u2212${feet} ft until the end of ${casterName}'s next turn.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[SaveAttackAoeModal] Error logging speed reduction:', e); });
}

// MA-0303: both-outcomes clause success-leg grant (Arch-hag Crackling Wave —
// "Failure or Success: The target is cursed until the end of the hag's next
// turn. The target can't take Reactions until the curse ends."). Registered
// te (MA-0087 no_reactions key) + cursed activeCondition/meta (MA-0063
// shape) + ONE rounds:2 clock removing te and condition at the end of the
// caster's next turn (MA-0073/MA-0146 expiry recipe; 'condition' clear type
// is registered in clearExpirationEffects) + named Cursed condition log with
// source meta. The fail legs stay byte-identical (mutually exclusive by the
// success flag). Byte-inert when null.
// Both-outcomes condition stamp (MA-0063 applySaveFailConditions shape,
// success-leg copy): merge activeConditions + {dc, ability, source} meta.
function stampBothOutcomesConditions({ conditions, campaignName, targetName, casterName, saveType, saveDc }) {
    if (conditions.length === 0) return;
    const ability = String(saveType || '').toLowerCase().slice(0, 3) || 'con';
    const existing = getRuntimeValue(targetName, 'activeConditions', campaignName) || [];
    const merged = Array.isArray(existing) ? [...existing] : [];
    for (const cond of conditions) {
        if (!merged.some(c => String(c).toLowerCase() === cond)) merged.push(cond);
    }
    setRuntimeValue(targetName, 'activeConditions', merged, campaignName);
    const existingMeta = getRuntimeValue(targetName, 'activeConditionMeta', campaignName) || {};
    const nextMeta = { ...existingMeta };
    for (const cond of conditions) {
        nextMeta[cond] = { ...(existingMeta[cond] || {}), dc: saveDc, ability, source: casterName };
    }
    setRuntimeValue(targetName, 'activeConditionMeta', nextMeta, campaignName);
}

function grantBothOutcomesClause({ bothOutcomesClause, campaignName, targetName, casterName, actionName, saveType, saveDc }) {
    const teEffects = bothOutcomesClause.effects || [];
    const conditions = bothOutcomesClause.conditions || [];
    for (const effectKey of teEffects) {
        registerTargetEffect(campaignName, targetName, effectKey, casterName, {
            duration: 'until_end_of_next_turn',
            actionName,
        });
    }
    stampBothOutcomesConditions({ conditions, campaignName, targetName, casterName, saveType, saveDc });
    addExpiration({
        attackerName: casterName,
        targetName,
        campaignName,
        rounds: 2,
        effects: [
            ...teEffects.map(effectKey => ({ type: 'remove_target_effect', effectKey, source: casterName, target: targetName })),
            ...conditions.map(condition => ({ type: 'condition', condition })),
        ],
    });
    const label = conditions.map(c => c.charAt(0).toUpperCase() + c.slice(1)).join(', ') || 'No Reactions';
    const reactionsNote = teEffects.includes('no_reactions') ? " and can't take Reactions" : '';
    addEntry(campaignName, {
        type: 'condition',
        action: 'applied',
        characterName: targetName,
        condition: label,
        sourceName: casterName,
        sourceAbility: actionName,
        description: `${targetName} succeeded the ${saveType} save (DC ${saveDc}) in ${casterName}'s ${actionName} — ${label}${reactionsNote} until the end of ${casterName}'s next turn (Failure or Success clause).`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[SaveAttackAoeModal] Error logging both-outcomes grant:', e); });
}

// MA-0138: push-only failed-save grant (Cold Gale registry push te, value 30,
// instant marker — CLA-384/MA-0079 marker semantics, no expiry clock, no
// position consumer; the picker copy says GM positions tokens).
function grantPushOnlyClause({ pushFeet, campaignName, targetName, casterName, actionName, saveType, saveDc }) {
    const feet = Number(pushFeet) || 0;
    registerTargetEffect(campaignName, targetName, 'push', casterName, { duration: 'instant', value: feet, actionName });
    addEntry(campaignName, {
        type: 'condition',
        action: 'applied',
        characterName: targetName,
        condition: 'Pushed',
        sourceName: casterName,
        sourceAbility: actionName,
        description: `${targetName} failed the ${saveType} save (DC ${saveDc}) in ${casterName}'s ${actionName} — pushed up to ${feet} ft straight away from ${casterName} (marker te; token movement GM-enforced).`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[SaveAttackAoeModal] Error logging push clause:', e); });
}

// MA-0115: Noxious Miasma failed-save AC-penalty grant (Adult Green Dragon
// sphere). Registry ac_penalty te with the parsed value; drained by a
// rounds:2 clock (MA-0073/MA-0087 shape). Badge consumer: ConditionEffectBadges.
function grantAcPenaltyClause({ acPenaltyClause, campaignName, targetName, casterName, actionName, saveType, saveDc }) {
    // No-fallback law (B5-13 / charter Class A — fixpass#1247 S207 batch 1):
    // the write-side sibling of the #1241 fold guard + #1245 badge guard and
    // the saveProcessing twin — the retired `|| 2` tail FABRICATED a −2 AC
    // penalty at the WRITE side for a corrupt/absent clause (a valid-looking
    // te value the bucket's guards could never catch). Producer census:
    // parseAcPenaltyClause authors the parsed −N (positive finite or null) and
    // the picker gate (:1197) admits only a truthy clause, so a valueless
    // clause value is corrupt-only → validate-first, refuse LOUDLY, zero
    // writes (no te, no clock, no log).
    const value = Number(acPenaltyClause?.value);
    if (!Number.isFinite(value) || value <= 0) {
        console.error('[SaveAttackAoeModal] ac_penalty clause authors no valid AC-penalty value — refusing to fabricate one (B5-13):', acPenaltyClause?.value);
        return;
    }
    registerTargetEffect(campaignName, targetName, 'ac_penalty', casterName, {
        duration: 'until_end_of_next_turn',
        value,
        actionName,
    });
    addExpiration({
        attackerName: casterName,
        targetName,
        campaignName,
        rounds: 2,
        effects: [{ type: 'remove_target_effect', effectKey: 'ac_penalty', source: casterName, target: targetName }],
    });
    addEntry(campaignName, {
        type: 'condition',
        action: 'applied',
        characterName: targetName,
        condition: 'AC Penalty',
        sourceName: casterName,
        sourceAbility: actionName,
        description: `${targetName} failed the ${saveType} save (DC ${saveDc}) in ${casterName}'s ${actionName} — \u2212${value} AC until the end of ${targetName}'s next turn.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[SaveAttackAoeModal] Error logging AC penalty:', e); });
}

// MA-0146: Freezing Burst failed-save speed-zero grant (Adult White Dragon
// sphere). Registry speed_zero te (badge + provenance, MA-0115 shape) PLUS
// the activeCondition speed_zero (live consumer conditionEffects → sheet
// Speed 0, charSummaryCalc zero). Drained by one rounds:2 clock removing
// both (MA-0073 expiry recipe; 'speed_zero' condition-clear expiry type is
// registered in clearExpirationEffects).
function grantSpeedZeroClause({ campaignName, targetName, casterName, actionName, saveType, saveDc }) {
    registerTargetEffect(campaignName, targetName, 'speed_zero', casterName, {
        duration: 'until_end_of_next_turn',
        actionName,
    });
    const ability = String(saveType || '').toLowerCase().slice(0, 3) || 'con';
    const existing = getRuntimeValue(targetName, 'activeConditions', campaignName) || [];
    const conditions = Array.isArray(existing) ? existing : [];
    if (!conditions.some(c => String(c).toLowerCase() === 'speed_zero')) {
        setRuntimeValue(targetName, 'activeConditions', [...conditions, 'speed_zero'], campaignName);
    }
    const existingMeta = getRuntimeValue(targetName, 'activeConditionMeta', campaignName) || {};
    setRuntimeValue(targetName, 'activeConditionMeta', { ...existingMeta, speed_zero: { ...(existingMeta.speed_zero || {}), dc: saveDc, ability, source: casterName } }, campaignName);
    addExpiration({
        attackerName: casterName,
        targetName,
        campaignName,
        rounds: 2,
        effects: [
            { type: 'remove_target_effect', effectKey: 'speed_zero', source: casterName, target: targetName },
            { type: 'speed_zero' },
        ],
    });
    addEntry(campaignName, {
        type: 'condition',
        action: 'applied',
        characterName: targetName,
        condition: 'Speed 0',
        sourceName: casterName,
        sourceAbility: actionName,
        description: `${targetName} failed the ${saveType} save (DC ${saveDc}) in ${casterName}'s ${actionName} — Speed is 0 until the end of ${targetName}'s next turn.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[SaveAttackAoeModal] Error logging speed zero:', e); });
}

// MA-0087: Slowing Breath failed-save rider te grants (Adult Copper Dragon).
// speed_half (MA-0073 consumer), no_reactions (CharReactions), and
// no_action_and_bonus_action (Stinking Cloud / slow2024 consumer) — each is an
// existing registered te; no new consumers. Duration until the end of the
// target's next turn, drained by a rounds:2 clock (MA-0073 recipe).
function grantSlowedClauses({ effects, campaignName, targetName, casterName, actionName, saveType, saveDc }) {
    for (const effectKey of effects) {
        registerTargetEffect(campaignName, targetName, effectKey, casterName, {
            duration: 'until_end_of_next_turn',
            actionName,
        });
        addExpiration({
            attackerName: casterName,
            targetName,
            campaignName,
            rounds: 2,
            effects: [{ type: 'remove_target_effect', effectKey, source: casterName, target: targetName }],
        });
    }
    const clauseText = 'can\'t take Reactions, Speed halved, and one action or Bonus Action (not both)';
    addEntry(campaignName, {
        type: 'condition',
        action: 'applied',
        characterName: targetName,
        condition: 'Slowed',
        sourceName: casterName,
        sourceAbility: actionName,
        description: `${targetName} failed the ${saveType} save (DC ${saveDc}) in ${casterName}'s ${actionName} — Slowed: ${clauseText} until the end of ${targetName}'s next turn.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[SaveAttackAoeModal] Error logging slowed clauses:', e); });
}

// Result-row copy: damage rows keep the byte-identical damage line; damageless
// rows never print "null null damage" (MA-0090 cosmetic), and staged sleep
// rows state the Incapacitated-until-repeat-save semantics (MA-0068);
// staged-petrify rows state the Restrained-until-repeat-save ladder (fix#347).
// MA-0563: dual-pool results row — "35 Fire + 30 Necrotic" when a secondary
// rode the row; single-damage rows render the legacy byte-identical text.
// Save annotation: saveEquationText's full "rolled R + B = T vs DC D" — never
// the bare raw d20 (its number could sit under the DC beside a Saved verdict).
function damageTotalsText(r, damageType) {
    if (r.secondaryFinalDamage == null) return `${r.finalDamage ?? 0} ${damageType}`;
    return `${r.finalDamage ?? 0} ${damageType} + ${r.secondaryFinalDamage} ${r.secondaryDamageType}`;
}

// fix#347: the three staged-ladder flags ride ONE object param (max-params
// law) — { sleepStaging, stagedParalysis, stagedPetrify }.
// Dismiss hygiene (save-dismissed sweep family, 2026-11-05): a dismissed
// prompt resolves to a neutral row — wrapped here so the outcome-text
// complexity below stays under the lint cap.
function resultRowText(r, damage, damageType, opts) {
    // fixpass#935 (THEME 1.1): the corrupt-damage gate's defect-naming refusal
    // row — checked ahead of the external-clear `refused` row (which carries no
    // refusalCopy and stays byte-identical).
    if (r.refusalCopy) return r.refusalCopy;
    // fixpass#871: the external-clear refusal row — checked ahead of
    // dismissed/success (a refused save is NEVER adjudicated: no roll, no
    // damage, honest "no effect" copy).
    if (r.refused) return 'Save refused — no effect';
    if (r.dismissed) return 'Save dismissed — unaffected';
    return saveOutcomeRowText(r, damage, damageType, opts);
}

function saveOutcomeRowText(r, damage, damageType, { sleepStaging, stagedParalysis, stagedPetrify, saveDc }) {
    if (r.soulstitchProtected) return 'Soulstitch — automatically succeeds, takes no damage';
    if (r.success) {
        return (r.finalDamage ?? 0) > 0
            ? `Saved — takes ${damageTotalsText(r, damageType)} damage (${saveEquationText(r, saveDc)}, halved)`
            : `Saved — takes no damage (${saveEquationText(r, saveDc)})`;
    }
    if (!damage) {
        if (sleepStaging || stagedParalysis) {
            return `Failed — Incapacitated until the end of its next turn, then repeats the save (${saveEquationText(r, saveDc)})`;
        }
        // fix#347 (#1725-era): staged-petrify rows (MA-0501/MA-0904 ladder)
        // mirror the staged-paralysis branch shape above; fail#1 stage is
        // Restrained (cockatricePetrifyService stage-1 vocabulary), the label
        // is the registry's BY-name — never a generic 'Failed the save'.
        if (stagedPetrify) {
            return `Failed — Restrained until the end of its next turn, then repeats the save (${getEffectDefinition('petrifying_bite_staged').label}) (${saveEquationText(r, saveDc)})`;
        }
        return `Failed the save (${saveEquationText(r, saveDc)})`;
    }
    return `Failed — takes ${damageTotalsText(r, damageType)} damage (${saveEquationText(r, saveDc)})`;
}

// MA-0031: advisory cone/area coverage gate — isWithinRange from the attacker
// (gridless lenient §7); null rangeGateFt = no gate (PC-spell default).
function useRangeAllowedSet(eligibleTargets, rangeGateFt, attackerName) {
    const [rangeAllowed, setRangeAllowed] = useState(null);
    useEffect(() => {
        if (rangeGateFt == null) return undefined;
        let cancelled = false;
        Promise.all(eligibleTargets.map(async c => ({ name: c.name, ok: await isWithinRange(attackerName, c.name, rangeGateFt) })))
            .then(rows => { if (!cancelled) setRangeAllowed(new Set(rows.filter(r => r.ok).map(r => r.name))); });
        return () => { cancelled = true; };
    }, [rangeGateFt, eligibleTargets, attackerName]);
    return rangeAllowed;
}

function aoePickerTitle(action, titleOverride) {
    return titleOverride || action.name;
}

// MA-0043: zoneOnly rows (Shroud of Darkness) read as save-less darkness
// copy; every other consumer keeps the byte-identical save picker text.
// MA-0068: staged Sleep Breath picker copy — fail stages Incapacitated
// (repeat save at end of next turn); second fail = Unconscious for N AUTHORED
// minutes (never re-counted from rounds; the round math derives from the
// authored minutes at 1 round = 6 seconds; lane-1 transport guard throws LOUD
// on a missing transport byte rather than inventing a number), ends early on
// damage. No half-damage copy on this damageless row.
function stagedSleepPickerCopy(head, sleepStaging, metamagicHeighten) {
    const minutes = stagedAuthoredMinutes(sleepStaging, 'unconsciousMinutes', 'Staged Sleep Breath picker');
    return {
        icon: 'fa-moon',
        description: head,
        note: `On a failed save, target is Incapacitated until the end of its next turn, then repeats the save. Second failure: Unconscious for ${minutes} minutes (lasts ${minutes * 10} rounds at 1 round = 6 seconds; a new combat or a rest ends it earlier); the effect ends if the target takes damage.${metamagicHeighten ? ' Heightened Spell: one target will have disadvantage.' : ''}`,
    };
}

// MA-0248: staged Paralyzing Breath picker copy — first fail stages
// Incapacitated (repeat save at end of next turn); second fail = Paralyzed,
// repeating each turn with auto-success after N AUTHORED minutes (never
// re-counted from rounds; the round math derives from the authored minutes at
// 1 round = 6 seconds; lane-1 transport guard throws LOUD on a missing
// transport byte). No half-damage copy on this damageless row, no flat
// "Incapacitated, Paralyzed" grant text.
function stagedParalysisPickerCopy(head, stagedParalysis, metamagicHeighten) {
    const minutes = stagedAuthoredMinutes(stagedParalysis, 'paralyzedMinutes', 'Staged Paralyzing Breath picker');
    return {
        icon: 'fa-bolt',
        description: head,
        note: `On a failed save, target is Incapacitated until the end of its next turn, then repeats the save. Second failure: Paralyzed — repeats the save at the end of each of its turns, ending on a success; automatically succeeds after ${minutes} minute${minutes === 1 ? '' : 's'} (lasts ${minutes * 10} rounds at 1 round = 6 seconds; a new combat or a rest ends it earlier).${metamagicHeighten ? ' Heightened Spell: one target will have disadvantage.' : ''}`,
    };
}

// MA-0904: staged Petrifying Breath picker copy (Gorgon) — while the MA-0501
// ladder is ARMED the fail leg stages Restrained ONLY (cockatricePetrifyService
// stage-1 vocabulary); a second failure Petrifies via the turn-END repeater.
// Never the MA-0063 flat "Petrified, Restrained." grant text — that
// copy lies about mechanics that have not resolved yet (fix#240 honest-state).
// OWNER PETRIFICATION RULING (lane B, 2026-11-29): textbook petrification is
// "until cured" — CLASS 5 (AGENTS.md INDETERMINATE DURATIONS). No hours byte
// exists on the transport anymore ({ indefinite: true }), no round count is
// computed here, and the copy promises no auto-end: only a manual GM action
// (or a future stone-to-flesh cure) ends it.
function stagedPetrifyPickerCopy(head, stagedPetrify, metamagicHeighten) {
    return {
        icon: 'fa-diamond',
        description: head,
        note: `On a failed save, target is Restrained and repeats the save at the end of its next turn, ending the effect on itself on a success. Second failure: Petrified — persists until cured (GM-enforced; no rest or new combat ends it).${metamagicHeighten ? ' Heightened Spell: one target will have disadvantage.' : ''}`,
    };
}

// MA-0102: damageless weakening cone (Adult Gold Weakening Breath) —
// failed saves impose STR-test disadvantage + a damage-subtract die and
// repeat at turn end; never a damage line (kills the MA-0090 "null null
// damage" cosmetic). Byte-inert unless the clause authored.
function weakeningPickerCopy(head, weakeningBreath, metamagicHeighten) {
    return {
        icon: 'fa-hand-fist',
        description: head,
        note: `On a failed save, target has Disadvantage on Strength-based D20 Tests and subtracts ${weakeningBreath.damageSubtractDie || '1d6'} from its damage rolls. It repeats the save at the end of each of its turns, ending on a success — auto-succeeds after ${weakeningBreath.autoSuccessMinutes} minute${weakeningBreath.autoSuccessMinutes === 1 ? '' : 's'} (lasts ${weakeningBreath.autoSuccessMinutes * 10} rounds at 1 round = 6 seconds; a new combat or a rest ends it earlier).${metamagicHeighten ? ' Heightened Spell: one target will have disadvantage.' : ''}`,
    };
}

// MA-0087: damageless "slowed" cone (Adult Copper Slowing Breath) —
// failed saves impose Reactions/Speed/action riders, never a damage line.
// Byte-inert unless the clause authored.
function slowedPickerCopy(head, metamagicHeighten) {
    return {
        icon: 'fa-hourglass-half',
        description: head,
        note: `On a failed save, target is Slowed: can't take Reactions, Speed halved, and one action or Bonus Action (not both) until the end of its next turn.${metamagicHeighten ? ' Heightened Spell: one target will have disadvantage.' : ''}`,
    };
}

// Staged-ladder picker copy dispatch (MA-0068 sleep / MA-0248 paralysis /
// MA-0904 petrify) — split from buildPickerCopy to keep both under the lint
// complexity ceiling (applyPickerFailClauseLegs shape). Null when neither flag
// is authored.
function stagedPickerCopy(head, sleepStaging, stagedParalysis, stagedPetrify, metamagicHeighten) {
    if (sleepStaging) return stagedSleepPickerCopy(head, sleepStaging, metamagicHeighten);
    if (stagedParalysis) return stagedParalysisPickerCopy(head, stagedParalysis, metamagicHeighten);
    if (stagedPetrify) return stagedPetrifyPickerCopy(head, stagedPetrify, metamagicHeighten);
    return null;
}

// MA-0084: dc_success 'none' rows (Thunderclap) never print the half-on-
// success sentence. MA-0367: dc_success 'full' rows (Infernal Glaive family) —
// the save gates a NON-damage clause, damage stands in full on either outcome.
function successSaveSentence(dcSuccess) {
    if (dcSuccess === 'none') return 'On a successful save, target takes no damage.';
    if (dcSuccess === 'full') return 'Full damage regardless — this save determines any additional effect only.';
    return 'On a successful save, target takes half damage.';
}

// MA-0563: dual-pool picker phrase — "10d6 Fire plus 10d6 Necrotic" when a
// secondary rides the row; single-damage phrase byte-identical otherwise.
function pickerDamagePhrase(damage, damageType, secondaryDamage, secondaryDamageType) {
    if (!secondaryDamage) return `${damage} ${damageType}`;
    return `${damage} ${damageType} plus ${secondaryDamage} ${secondaryDamageType}`;
}

function buildPickerCopy({ zoneOnly, zoneTe, range, saveType, saveDc, damage, damageType, secondaryDamage, secondaryDamageType, metamagicHeighten, saveConditions, sleepStaging, stagedParalysis, stagedPetrify, slowedClauses, weakeningBreath, dcSuccess }) {
    const successSentence = successSaveSentence(dcSuccess);
    if (!zoneOnly) {
        const head = `Select creatures in the area of effect. Each must make a <strong>${saveType}</strong> saving throw (DC ${saveDc}).`;
        const stagedCopy = stagedPickerCopy(head, sleepStaging, stagedParalysis, stagedPetrify, metamagicHeighten);
        if (stagedCopy) return stagedCopy;
        if (!damage && weakeningBreath) return weakeningPickerCopy(head, weakeningBreath, metamagicHeighten);
        if (!damage && slowedClauses?.effects?.length) return slowedPickerCopy(head, metamagicHeighten);
        // MA-0063: damageless condition row (e.g. Adult Blue Dragon Sand Cloud) —
        // no damage formula, failed saves grant conditions. Byte-inert when empty.
        // Unreachable while a staged ladder is armed (stagedCopy owns the copy).
        if (!damage && saveConditions && saveConditions.length > 0) {
            const names = saveConditions.map(c => c.charAt(0).toUpperCase() + c.slice(1)).join(', ');
            return {
                icon: 'fa-smog',
                description: head,
                note: `On a failed save, target is ${names}.${metamagicHeighten ? ' Heightened Spell: one target will have disadvantage.' : ''}`,
            };
        }
        return {
            icon: 'fa-bomb',
            description: head,
            note: `On a failed save, target takes ${pickerDamagePhrase(damage, damageType, secondaryDamage, secondaryDamageType)} damage. ${successSentence}${metamagicHeighten ? ' Heightened Spell: one target will have disadvantage.' : ''}`,
        };
    }
    return zoneOnlyPickerCopy(zoneTe, range);
}

// MA-0043: save-less zone picker copy (Shroud of Darkness). MA-0085: optional
// zone noun/icon (Adult Bronze Dragon Fog Cloud "fog") — absent → darkness
// defaults, MA-0043 byte-identical.
function zoneOnlyPickerCopy(zoneTe, range) {
    return {
        icon: zoneTe?.icon || 'fa-moon',
        description: `Select creatures inside the <strong>${zoneTe?.radiusFt ?? range}-foot</strong> ${zoneTe?.noun || 'darkness'}. No saving throw — the GM positions the origin (selection advisory).`,
        note: `${zoneTe?.clause || ''} Duration ${zoneTe?.duration || 'GM-adjudicated'} — GM-enforced.`,
    };
}

// MA-0102: RAW Weakening Breath targets "each creature that isn't currently
// affected by this breath" — creatures already carrying this attacker's
// weakening_breath te are merged into the picker's excludeNames. Byte-inert
// (no read) unless the weakening clause is authored on the row.
function weakenedNamesFor(catalog, attackerName, weakeningBreath) {
    if (!weakeningBreath) return [];
    const effects = getRuntimeValue('campaign', 'targetEffects') || [];
    return (catalog || [])
        .map(c => c.name)
        .filter(name => effects.some(te => te.effect === 'weakening_breath' && te.target === name && te.source === attackerName));
}

function buildEligibleTargets(combatSummary, attackerName, isCarefulSpell, isCarefulAlly, excludeNames) {
    if (!combatSummary?.creatures) return [];
    return combatSummary.creatures
        .filter(c => !isTargetExcludedByTraps(c, attackerName))
        .filter(c => !isExcludedByName(c.name, excludeNames))
        .map(c => ({
            ...c,
            carefulSpellProtected: isCarefulSpell && isCarefulAlly(c.name),
        }));
}

// MA-0875: failed-save temporary-hit-point grant (Gnoll Demoniac Hunger of
// Yeenoghu — save_effect "The gnoll or a creature of its choice it can see
// gains 10 Temporary Hit Points."). Armed ONLY by the tempHpGrant prop
// (parseTempHpGrantClause, MonsterCardHelpers — MA-0275 Fortify monster THP
// producer twin): tempHpService replace-if-larger on the ATTACKER (self-
// grant default; the "creature of its choice" chooser is GM-enforced per
// MA-0875 adjudication), + one temp_hp grant row per failed save (#7 family
// conversion — the dedicated temp_hp row class; replace-if-larger collapses
// repeat grants on the value; MA-0816
// count-by-log). No addExpiration clock — THP is consumed by damage,
// mirroring Fortify which carries no clock either. Byte-inert null prop.
function grantFailedSaveTempHp({ tempHpGrant, campaignName, attackerName, actionName }) {
    const amount = Number(tempHpGrant?.tempHp) || 0;
    if (!amount) return;
    const granted = setTempHp(attackerName, amount, campaignName);
    // Dedicated temp-HP row class (owner ruling 2026-12-20 W-LOGFAMILY, digest
    // #7): temp HP is neither the heal hp_change family nor a bare ability_use —
    // the failed-save THP grant rides temp_hp with the family's canonical
    // stamps (targetName/amount/sourceName/description).
    addEntry(campaignName, {
        type: 'temp_hp',
        targetName: attackerName,
        amount,
        sourceName: actionName,
        description: `${attackerName} gains ${amount} temporary hit points (now ${granted} THP, replace-if-larger) — ${actionName} failed-save clause; "creature of its choice" chooser GM-enforced, self-grant default.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[SaveAttackAoeModal] Error logging temp HP grant:', e); });
}

function toPickerTargets(eligibleTargets, rangeAllowed) {
    return eligibleTargets
        .filter(c => isInAllowedRange(c.name, rangeAllowed))
        .map(c => ({
            name: c.name,
            type: c.type,
            currentHp: c.currentHp,
            maxHp: c.maxHp,
            carefulSpellProtected: c.carefulSpellProtected,
        }));
}

// MA-0043: zone-armed confirmation line on the save-less picker results view.
function ZoneArmedNote({ zoneOnly, zoneTe, selected }) {
    if (!zoneOnly) return null;
    return <p>{zoneTe?.effectKey || 'Zone'} armed over {Array.from(selected).join(', ') || 'no targets'} — GM-enforced.</p>;
}

// Damageless rows (MA-0068/MA-0090) never print the half-damage line.
// MA-0084: dc_success 'none' rows state "no damage" on a successful save.
function DamageNote({ damage, damageType, secondaryDamage, secondaryDamageType, dcSuccess }) {
    if (!damage) return null;
    const successText = dcSuccess === 'none' ? 'no damage' : dcSuccess === 'full' ? 'full damage (the save gates any additional effect only)' : 'half damage';
    return <p className="sp-note">On a failed save, target takes {pickerDamagePhrase(damage, damageType, secondaryDamage, secondaryDamageType)} damage. On a successful save, target takes {successText}.</p>;
}

// fixpass#871 (:1127 BATCH-4 fleet — #295 law behavior-preserving extraction):
// the PICKER lane's external-clear TERMINAL face, moved verbatim out of
// SaveAttackAoeModal's tail (the ElementalProcessingResults/
// ElementalResolveFailureActions face-extraction pattern) so the modal's
// own-scope branch density stays within the lint ceiling — the branch that
// SELECTS this face lives in PickerLaneTerminal below. Row bytes are
// unchanged: honest note + the refusal rows + Cancel-only (the zero-progress
// doctrine gates Retry off; the summary commit is ref-gated upstream).
function PickerExternalClearFace({ actionName, results, damage, damageType, sleepStaging, stagedParalysis, stagedPetrify, saveDc, onClose, containerRef }) {
    return (
        <div className="sp-overlay" ref={containerRef}>
            <div className="sp-modal">
                <div className="sp-header">
                    <i className="fa-solid fa-bomb"></i> {actionName}
                </div>
                <div className="sp-body">
                    <p className="sp-note sp-note-danger" role="alert" data-testid="external-clear-refusal">
                        <i className="fa-solid fa-triangle-exclamation"></i> The campaign state was cleared or deleted externally while a save was in flight. The prompt(s) that could no longer be answered were refused with no effect.
                    </p>
                    <div className="abjure-results-list">
                        {results.map(r => (
                            <div key={r.targetName} className={`abjure-result ${r.success ? 'abjure-result-success' : 'abjure-result-fail'}`}>
                                <strong>{r.targetName}</strong>: {resultRowText(r, damage, damageType, { sleepStaging, stagedParalysis, stagedPetrify, saveDc })}
                            </div>
                        ))}
                    </div>
                </div>
                <div className="sp-actions">
                    <button className="sp-dismiss-btn" onClick={onClose} type="button">Cancel</button>
                </div>
            </div>
        </div>
    );
}

// fixpass#871 (#295 law): owns the picker lane's terminal-face branch — the
// external-clear face REPLACES the picker (the former `if (clearedExternally)
// return` early-return semantics preserved as a child swap: React unmounts the
// spent picker and mounts the face exactly as before). The branch counts
// against THIS module-level component's own scope, keeping SaveAttackAoeModal
// within the lint ceiling (#680's SoundUploadLane guard-ownership shape).
function PickerLaneTerminal({ clearedExternally, externalClearFace, children }) {
    if (clearedExternally) return externalClearFace;
    return children;
}

function SaveAttackAoeModal({
    action,
    playerStats,
    // CLA-124/125: full computed characters (computedStats.evasionEffects from
    // rolled features) — the ONLY source evasion eligibility can be resolved
    // from for PC targets (combatSummary player entries are minimal stubs).
    // B2-8: also the aura-fold characters source for the NPC save fold.
    characters,
    campaignName,
    // W10(a) spend-on-confirm: the resolved shape rides the payload (the
    // handler's resolvedShape) — the confirm legs hand it to
    // confirmSaveAttackPickerSpend for the Wild Shape expiration arming.
    shape,
    range,
    damage,
    damageType,
    // MA-0563 optional secondary damage pool (byte-inert undefined default):
    // monster AoE save rows with damage_dice_secondary (Death Knight Hellfire
    // Orb 10d6 Fire + 10d6 Necrotic) roll each pool separately per target,
    // half each independently, log both types. Single-damage rows byte-identical.
    secondaryDamage,
    secondaryDamageType,
    radiantSoulChaMod = 0,
    // CLA-120: Empowered Evocation — signed INT (fix#1468(a)) folded onto ONE damage roll per cast
    // (first selected target); byte-inert absent/0 for every other picker row.
    empoweredEvocationIntMod,
    saveType,
    saveDc,
    dcSuccess,
    activeOverlay,
    metamagicCareful,
    metamagicHeighten,
    // S296 optional Magical Ambush cast-seam signal (byte-inert undefined
    // default): the S287 signal shape { mode, armed, hiddenFromAll, hiddenFrom }
    // stamped at the execution/index.js CLA-219 chokepoint and threaded by
    // savePath's buildSaveAttackAoePopup — ABSENT for casters without the
    // magical_ambush passive (honest absence, the S287 metaCtx shape) and for
    // every monster-card/feature picker row. The modal folds it per-creature
    // beside the heighten/corona/rider/ability sources (computeNpcSave +
    // promptDisadvantage): 2024 Invisible condition (armed) = every creature;
    // 2014 = the covered observers of the per-observer hidden state.
    magicalAmbush,
    overchannelActive = false,
    overchannelUseCount = 0,
    overchannelSpellLevel = 1,
    pullMarkerEffect = null,
    logSaveSuccess = false,
    // MA-0031 optional seams (byte-inert defaults for all PC-spell consumers):
    // monster-card cone rows pass a title label, exclude the attacker itself,
    // an advisory isWithinRange coverage gate, and skip the spell lastAttack
    // stamp (a breath weapon is not spell-origin — keeps counterspell gates clean).
    titleOverride,
    excludeNames,
    rangeGateFt,
    storeLastAttack,
    // MA-0042 optional persisting-zone seam (byte-inert null default):
    // { effectKey, trackingPrefix, radiusFt, repeatTurnEnd, damage, duration, clause? }
    zoneTe = null,
    // MA-0043 zoneOnly (byte-inert false default): save-less zone rows
    // (Shroud of Darkness) — confirm arms the zone and logs, but resolves
    // NO saves and applies NO damage (canonical darkness lair = no save).
    zoneOnly = false,
    // MA-0063 optional failed-save conditions (byte-inert empty default):
    // damageless condition rows (Adult Blue Dragon Sand Cloud) grant these
    // conditions on failed saves inside the picker (MA-0017 shape).
    saveConditions,
    // MA-0068 optional staged sleep (byte-inert when unset): Adult/Ancient
    // Brass Dragon Sleep Breath — failed saves STAGE the sleep (sleepService
    // SP-107 shape) instead of the one-shot grant. Combat-scoped transport
    // { until: 'combat', unconsciousMinutes } (MonsterCardModal
    // sleepStagingForAction verbatim).
    sleepStaging,
    // MA-0248 optional staged paralysis (byte-inert when unset): Ancient
    // Silver Dragon Paralyzing Breath — failed saves STAGE the ladder
    // (paralyzingBreathService MA-0068 shape, NO damage-wake) instead of the
    // MA-0063 flat Incapacitated+Paralyzed grant. Combat-scoped transport
    // { until: 'combat', paralyzedMinutes } (MonsterCardModal
    // stagedParalysisForAction verbatim).
    stagedParalysis,
    // MA-0079 optional failed-save push clause (byte-inert undefined default):
    // Adult Bronze Dragon Repulsion Breath — failed saves grant the registry
    // push te as an instant marker (CLA-384 pull-marker shape; token movement
    // GM-enforced, §7 no position consumer). Feet parsed from save_effect.
    pushFeet,
    // MA-0084 optional authored condition duration (byte-inert undefined
    // default): Adult Bronze Dragon Thunderclap — "until the end of its next
    // turn" replaces the MA-0063 1-minute repeat-save log copy when authored
    // (extractConditionDurationNote shape).
    conditionDurationNote,
    // MA-0087 optional failed-save "slowed" rider clause (byte-inert undefined
    // default): Adult Copper Dragon Slowing Breath — grants speed_half,
    // no_reactions, no_action_and_bonus_action te on each failed save.
    slowedClauses,
    // MA-0102 optional failed-save weakening clause (byte-inert undefined
    // default): Adult Gold Dragon Weakening Breath — grants the registered
    // weakening_breath te (STR-test disadvantage + damageSubtractDie 1d6)
    // with a turn-END repeat save and the combat-duration auto-success
    // transport { until: 'combat', autoSuccessMinutes } — the service counts
    // the authored minutes at 1 round = 6 seconds (finite, never Infinity);
    // targets already affected by this dragon's breath are excluded
    // (RAW "each creature that isn't currently affected by this breath").
    weakeningBreath,
    // MA-0115 optional failed-save AC-penalty clause (byte-inert undefined
    // default): Adult Green Dragon Noxious Miasma — grants the registered
    // ac_penalty te (value −2, until_end_of_next_turn, rounds:2 clock) on
    // each failed save; live consumer conditionEffects → sheet AC fold.
    acPenaltyClause,
    // MA-0146 optional failed-save speed-zero clause (byte-inert undefined
    // default): Adult White Dragon Freezing Burst — grants speed_zero te +
    // activeCondition (until_end_of_next_turn, rounds:2 clock) on each failed
    // save; live consumer conditionEffects speedZero → sheet Speed 0.
    speedZeroClause,
    // MA-1530 optional failed-save Speed-reduce-by-N clause (byte-inert
    // undefined default): Steam Mephit Steam Breath — "the target's Speed
    // decreases by 10 feet until the end of the mephit's next turn" — grants
    // the registered speed_reduction te (value −N, until_end_of_next_turn,
    // ONE attacker-anchored clock MA-0995/MA-1147 twin) on each failed save;
    // registerTargetEffect dedupes per (target, effect, source) so repeat
    // breaths REPLACE not stack; live consumer conditionEffects
    // speed_reduction → "Speed -N" fold + badge.
    speedReduceClause,
    // MA-0303 optional both-outcomes clause (byte-inert undefined default):
    // Arch-hag Crackling Wave — "Failure or Success: The target is cursed
    // until the end of the hag's next turn. The target can't take Reactions
    // until the curse ends." Grants cursed condition + registered
    // no_reactions te on SUCCESSFUL saves with one rounds:2 clock
    // (MA-0073/MA-0087 shape); failed saves keep the fail legs
    // byte-identical.
    bothOutcomesClause,
    // MA-0875 optional failed-save THP grant clause (byte-inert undefined/
    // null — falsy): Gnoll Demoniac Hunger of Yeenoghu — failed saves grant
    // the ATTACKER temp HP via tempHpService replace-if-larger + grant log.
    tempHpGrant,
    // MA-0904 optional staged petrify ladder (byte-inert undefined default):
    // Gorgon Petrifying Breath — the MA-0501 cockatricePetrifyService ladder
    // rides the cone picker; failed saves STAGE Restrained + staged te
    // instead of the MA-0063 flat saveConditions grant (suppressed while
    // armed), adjudicated to Petrified by the turn-END repeater.
    stagedPetrify,
    // MA-1436 optional GM-chosen save variant (falsy default, byte-inert —
    // §398 no default in destructure): Satyr Revelmaster Fey Melody — the
    // choose-one song variant picked upstream at the variant chooser; failed
    // saves arm a rounds-based expiry clock for the variant's conditions via
    // the §37 expiration queue. All other picker rows pass undefined.
    saveVariant,
    onClose,
}) {
    const [summary, setSummary] = useState(null);
    const [selected, setSelected] = useState(new Set());
    const [pendingPrompts, setPendingPrompts] = useState([]);
    const [results, setResults] = useState([]);
    const [heightenTarget, setHeightenTarget] = useState(null);
    // W10(a) unpaid-refusal face (SP-005 transport, LOCAL variant for the
    // AreaEffectTargetModalBase overlay lane — the picker lane rides
    // CreatureSelectionModal's built-in refusal-string transport instead):
    // the confirm leg's cost refusal (bucket drained while the picker
    // dwelled) keeps the overlay picker open with the honest copy. Zero
    // writes; a retry re-arms (the note clears on the next confirm attempt).
    const [unpaidRefusal, setUnpaidRefusal] = useState(null);
    // picker-confirm-live-while-prompts-stack: once the picker dispatches a
    // cast it stays mounted behind the save-prompt/evasion/Results overlay
    // stack until Close. Without this latch the confirm button stays live
    // the whole time and a stray click re-runs the ENTIRE cast (double
    // ability_use log + second savePrompt-* wave). The ref guards same-tick
    // re-entry (before React flushes the state); the state drives the
    // button's disabled attribute for the rest of the queue.
    const [dispatched, setDispatched] = useState(false);
    const dispatchedRef = useRef(false);
    // fixpass#515 FACE-1: claimed-promptId ledger (fixpass#507 EyebiteEffectModal
    // idiom). The picker-lane listener closes over the render-snapshot
    // pendingPrompts, so two save-results for one promptId inside ONE flush
    // would both pass the findIndex in handleSaveResult and double-resolve
    // (double damage application + duplicate target results + duplicate log rows).
    const claimedPromptIdsRef = useRef(new Set());
    // fixpass#871 (:1127 BATCH-4 fleet — #816 retire-echo honest-exit idiom):
    // the external-clear terminal face + the once-per-face synchronous gate +
    // the OVERLAY-lane ctx mirror (stashed during renderBody/renderActions —
    // the base's own ctxRef idiom; the picker lane keeps its LOCAL queue, no
    // mirror). See the detector comment below for the full stranding/falsifier
    // law. The summary commit gates (the picker-lane drain effect +
    // handleAllResolved) read the synchronous ref — a refused cast never
    // presents the clean summary face.
    const [clearedExternally, setClearedExternally] = useState(false);
    const clearedExternallyRaisedRef = useRef(false);
    const overlayLaneRef = useRef(null);

    const isCarefulSpell = metamagicCareful || false;
    const allyList = isCarefulSpell ? getAllyList(playerStats.name) : null;
    const isCarefulAlly = useCallback((name) => allyList ? allyList.includes(name) : false, [allyList]);

    // fix#229 sweep: removed no-op unmount effect resetting four LOCAL useState
    // values (setState after unmount is a React no-op; no subscription inside).

    useEffect(() => {
        // fixpass#871: the external-clear face is TERMINAL — the synchronous
        // ref gate blocks the summary commit for a refused cast (the ref is
        // set in the same detector call that drains the queue, so the effect
        // re-running on the drain already sees it).
        if (pendingPrompts.length === 0 && results.length > 0 && !summary && !clearedExternallyRaisedRef.current) {
            const selectedNames = results.map(r => r.targetName);
            setSummary({ results, selected: new Set(selectedNames) });
        }
    }, [pendingPrompts.length, results, summary]);

    const resolveAllSavesAndDamage = useCallback(async (selectedNames) => {
        const combatSummary = getCombatSummary(campaignName);
        if (!combatSummary) return;

        maybeStoreLastAttack(storeLastAttack !== false, campaignName, {
            casterName: playerStats.name,
            spellName: action.name,
            saveType,
            saveDc,
            attackScope: 'aoe',
            // CLA-037: spell-origin school stamp for the Bewitching Magic manual gate.
            spellSchool: resolveActionSpellSchool(action),
            // fixpass#1260 (S225 staged plan batch 2 — SaveAttackAoeModal stamp):
            // the in-scope overchannelSpellLevel prop rides the stamp — the
            // arming producer always carries the resolved/paid level
            // (savePath.js:167, slotLevel = metaCtx?.slotLevel || spell.level;
            // #1253 trace §6.2/§7 step 4). Prop read as-is per the trace: the
            // `= 1` destructure floor (:1836) is a separate Class A follow-up,
            // NOT this thread; monster-card rows opt out of the stamp entirely
            // (storeLastAttack: false, MA-0031).
            overchannelSpellLevel,
        });

        const results = [];
        const prompts = [];
        // B2-8: the combatSummary player stubs feed the ctx's engine-apply
        // characters option (CLA-237 family — the stubs carry no
        // computedStats); the FULL-stat characters prop rides ctx as
        // auraCharacters so the NPC fold can consult the aura holders'
        // computedStats (the aura fold is inert on the stubs).
        const summaryCharacters = combatSummary.creatures.filter(c => c.type === 'player');
        const scalingEntry = resolveScaling(playerStats, action.automation?.scaling);
        const resolvedDamage = scalingEntry?.damage || damage;

        // CLA-279: Radiant Soul — CHA mod lands on exactly ONE of the spell's targets (first eligible).
        const radiantSoulFlagKey = `_radiantSoul_${playerStats.name.replace(/\s+/g, '_')}_oncePerTurn`;
        let radiantSoulTarget = null;
        if (radiantSoulChaMod !== 0 && !getRuntimeValue(playerStats.name, radiantSoulFlagKey, campaignName)) { // Q13 signed fold: NONZERO gate — a negative CHA stamps too (the adder subtracts), never `> 0`
            radiantSoulTarget = selectedNames.find(n => combatSummary.creatures.some(c => c.name === n)) || null;
            if (radiantSoulTarget) {
                setRuntimeValue(playerStats.name, 'pendingRadiantSoulTarget', radiantSoulTarget, campaignName);
            }
        }

        // CLA-120: Empowered Evocation — RAW grants INT to ONE damage roll per
        // spell. The picker rolls separately per target, so the adder is stamped
        // onto the first selected target's roll for this cast only (CLA-279 shape);
        // every other target's roll folds zero.
        const empoweredEvocationTarget = stampEmpoweredEvocationTarget({ playerStats, campaignName, selectedNames, combatSummary, empoweredEvocationIntMod });

        // Corona of Light (CLA-063) — the picker route re-implemented save
        // resolution without the aura the verified seams apply; measure
        // bearer↔victim per target from the active-map tokens (see
        // loadCoronaMapData).
        const coronaMapData = await loadCoronaMapData(campaignName);

        for (const targetName of selectedNames) {
            const target = combatSummary.creatures.find(c => c.name === targetName);
            if (!target) continue;

            const coronaDisadvantage = getCoronaSaveDisadvantageSync({ targetName, mapData: coronaMapData, damageType, campaignName }).disadvantage;

            // fixpass#728 fleet canon (B4-1 ruling 2026-12-20): ONLY an exact
            // 'player' type takes the player-prompt branch — 'monster'-typed and
            // type-less targets auto-roll on the monster branch (the former
            // `type === 'npc'` allowlist misrouted both into the PLAYER prompt).
            const isNpc = target.type !== 'player';
            const ctx = { action, targetName, target, combatSummary, characters: summaryCharacters, resolvedDamage, damageType, secondaryDamage, secondaryDamageType, saveType, saveDc, dcSuccess, radiantSoulChaMod, radiantSoulTarget, radiantSoulFlagKey, empoweredEvocationIntMod, empoweredEvocationTarget, overchannelActive, heightenTarget, coronaDisadvantage, magicalAmbush, isCarefulSpell, isCarefulAlly, pullMarkerEffect, logSaveSuccess, playerStats, campaignName, saveConditions, sleepStaging, stagedParalysis, stagedPetrify, pushFeet, slowedClauses, weakeningBreath, acPenaltyClause, speedZeroClause, speedReduceClause, bothOutcomesClause, tempHpGrant, conditionDurationNote, saveVariant, auraCharacters: characters };

            if (isNpc) {
                results.push(await resolveNpcTarget(ctx));
                continue;
            }

            const outcome = resolvePcTarget(ctx);
            if (outcome.result) {
                results.push(outcome.result);
            } else {
                prompts.push(outcome.prompt);
            }
        }

        persistAndNotify(combatSummary, campaignName);

        fireBewitchingRider(action, playerStats, campaignName, storeLastAttack);

        if (overchannelActive) {
            await handleOverchannelSelfDamage(playerStats.name, campaignName,
                { overchannelActive, overchannelUseCount, overchannelSpellLevel },
                (entry) => { addEntry(campaignName, entry).catch((e) => { console.error('[SaveAttackAoeModal] Error logging overchannel self-damage:', e); }); },
                summaryCharacters);
        }

        // CLA-321: Soulstitch protection lasts only for the cast that wrote the stamp.
        clearSoulstitchStamp(playerStats.name, campaignName);

        // MA-0042: persisting-zone arm (byte-inert unless zoneTe authored).
        armZoneTargets({ zoneTe, selectedNames, casterName: playerStats.name, actionName: action.name, saveDc, saveType, campaignName });

        return { results, prompts };
    }, [campaignName, action, playerStats, damage, damageType, secondaryDamage, secondaryDamageType, radiantSoulChaMod, empoweredEvocationIntMod, dcSuccess, saveDc, saveType, isCarefulSpell, isCarefulAlly, heightenTarget, magicalAmbush, overchannelActive, overchannelUseCount, overchannelSpellLevel, pullMarkerEffect, logSaveSuccess, storeLastAttack, zoneTe, saveConditions, sleepStaging, stagedParalysis, stagedPetrify, pushFeet, slowedClauses, weakeningBreath, acPenaltyClause, speedZeroClause, speedReduceClause, bothOutcomesClause, tempHpGrant, conditionDurationNote, saveVariant, characters]);

    // fixpass#935 (complexity ratchet — #295-law extraction): the CLA-321 guard
    // moved inside the helper — the handleSaveResult seam is a straight-line
    // call.
    function logSoulstitchAutoSave({ isSoulstitchProtected, campaignName, playerStats, actionName, targetName, detail, saveBonus }) {
        if (!isSoulstitchProtected) return;
        addEntry(campaignName, {
            type: 'roll',
            rollType: 'save-damage',
            characterName: playerStats.name,
            name: `${actionName} (Soulstitch)`,
            targetName,
            saveType: detail.saveType,
            saveDc: detail.saveDc,
            dcSuccess: detail.dcSuccess,
            saveResult: 'soulstitch_auto_success',
            saveRoll: detail.roll ?? 0,
            saveBonus,
            finalDamage: 0,
            timestamp: Date.now(),
        }).catch((e) => { console.error('[SaveAttackAoeModal] Error logging soulstitch auto-save:', e); });
    }

    // BUG FIX (beguiling-song-own-damage-strips-its-charm): async — the
    // applyDamageToTarget below is AWAITED so handleSaveResult's grant
    // dispatch cannot race this row's own condition strip (the strip reads
    // activeConditions after several internal awaits and was deleting the
    // Charmed the same failed save had just granted).
    async function applyPlayerSaveDamage({ campaignName, combatSummary, playerStats, actionName, targetName, detail, success, saveBonus, saveDc, saveType, dcSuccess, damageType, rawDamage, targetDamageFormula, damageRoll, finalDamage, isRadiantSoulTarget, radiantSoulChaMod, radiantSoulFlagKey, zeroReason, characters }) {
        const saveResult = success ? 'success' : 'failure';
        const detailRoll = detail.roll ?? 0;
        // SP-023: adopt SavePromptModal's dispatch fidelity — distinct raw dice
        // and the mode marker instead of the old [detailRoll, detailRoll] dup.
        const { rawRolls, mode } = promptRollFidelity(detail);
        // The save-adjudication row belongs to the TARGET that rolled (mirrors
        // the verified quick-roll lane buildSaveRollLogData,
        // useLoggedDiceRollEventHandlers.js:415): rollType 'save', characterName
        // = target, attackerName = caster. This row used to carry rollType
        // 'save-damage' with the SAVE equation (total/formula `1d20+<bonus>`)
        // under the CASTER's name, so it rendered and read as
        // "<caster> rolls <spell> damage: 21 (1d20+8)" — the target's saving
        // throw relabelled as a spell damage roll (bug-aoe-live-save-stamped-
        // reload-lapse). The actual damage roll is the save-damage row logged
        // below (buildPlayerSaveDamageLog).
        addEntry(campaignName, {
            type: 'roll',
            characterName: targetName,
            rollType: 'save',
            name: actionName,
            targetName,
            saveDc: saveDc,
            saveType: saveType,
            saveResult,
            total: detail.total ?? 0,
            rolls: [detailRoll],
            saveRawRolls: rawRolls,
            mode,
            bonus: saveBonus,
            attackerName: playerStats.name,
            timestamp: Date.now(),
        }).catch((e) => { console.error('[SaveAttackAoeModal] Error logging player save:', e); });

        // CLA-124/125: the rollType:'evasion' ledger entry is emitted once per
        // adjudicated save in handleSaveResult (logAoeEvasionLedger) — both
        // outcomes, evasion AND Circle-of-Power zero legs.

        if (finalDamage > 0) {
            // CLA-237: persisted combatSummary player entries are minimal stubs
            // (CLA-119 family — no automation/computedStats), so the CLA-336
            // land_resistance fold in resolveCreatureDefenses was inert on this
            // lane. Pass the full-stat characters prop instead — the verified
            // monster-attack/quick-roll lane seam (useLoggedDiceRollSaves.js:367
            // charactersRef.current). HP writes still ride the cs creature entry
            // inside applyDamageToTarget — unchanged.
            if (!characters?.length) console.error(`[SaveAttackAoeModal] CLA-237 no full-stat characters provided for the ${targetName} save-damage lane — passive resistances may be missed.`);
            await applyDamageToTarget(combatSummary, targetName, finalDamage, [damageType], { campaignName, characters: characters || [], ignoreResistance: false, attackerName: playerStats.name, suppressHpLog: false });

            // fixpass#935 (complexity ratchet — #295-law extraction): the Q13
            // NONZERO gate moved inside the helper — straight-line call.
            logRadiantSoulOncePerTurn({ isRadiantSoulTarget, campaignName, playerStats, damageType, targetName, radiantSoulChaMod, radiantSoulFlagKey });
        }

        addEntry(campaignName, buildPlayerSaveDamageLog({ playerStats, actionName, targetName, detailRoll, saveBonus, saveResult, saveType, saveDc, dcSuccess, damageType, rawDamage, targetDamageFormula, damageRoll, rawRolls, mode, zeroReason, finalDamage })).catch((e) => { console.error('[SaveAttackAoeModal] Error logging player damage:', e); });
    }

    function logPlayerSaveSuccess({ campaignName, playerStats, actionName, targetName, detail, saveBonus }) {
        addEntry(campaignName, {
            type: 'roll',
            rollType: 'save-damage',
            characterName: playerStats.name,
            name: actionName,
            targetName,
            saveType: detail.saveType,
            saveDc: detail.saveDc,
            dcSuccess: detail.dcSuccess,
            saveResult: 'success',
            saveRoll: detail.roll ?? 0,
            saveBonus,
            finalDamage: 0,
            timestamp: Date.now(),
        }).catch((e) => { console.error('[SaveAttackAoeModal] Error logging player save success:', e); });
    }

    const handleSaveResult = useCallback(async (event, ctx) => {
        const detail = event.detail;
        if (!detail || !detail.promptId) return;

        // fixpass#525: ctx-aware queue read — see pendingQueueFor. The overlay
        // lane arms prompts into the BASE ctx state, so a local-only findIndex
        // made this lane's save-result lookup always miss (prompt never
        // drained, allResolved never flipped, lane stranded on the waiting row).
        const pendingList = pendingQueueFor(ctx, pendingPrompts);
        // fixpass#515 FACE-1 (fixpass#507 EyebiteEffectModal idiom): claim the
        // prompt SYNCHRONOUSLY before the first await — a claimed promptId no
        // longer matches the lookup, so a second save-result for the same
        // promptId inside ONE flush finds nothing and dies at the guard below:
        // resolution happens exactly ONCE (the tail drain alone cannot stop a
        // same-flush duplicate: both handlers share the stale pendingPrompts
        // closure until React re-renders). The claim folds into the findIndex
        // predicate because this handler sits at the complexity ceiling. No
        // release path: no abort-and-keep-pending branch — every outcome drains.
        const pendingIndex = pendingList.findIndex(p => p.promptId === detail.promptId && !claimedPromptIdsRef.current.has(p.promptId));
        if (pendingIndex === -1) return;
        claimedPromptIdsRef.current.add(detail.promptId);

        const targetName = pendingList[pendingIndex].targetName;
        // CLA-321: soulstitch-chosen target auto-succeeds the prompt's save, takes no damage.
        const isSoulstitchProtected = hasSoulstitchProtection(targetName, playerStats.name, campaignName);
        const { success, rawDamage, saveBonus } = resolveSoulstitchOutcome(detail, isSoulstitchProtected);
        const saveRoll = detail.roll ?? 0;
        const saveTotal = detail.total ?? 0;

        const combatSummary = getCombatSummary(campaignName);
        // CLA-124/CLA-125: evasion eligibility from full PlayerStats/rolled
        // features (mirrors saveProcessing.js:1438 lane), Incapacitated exempt,
        // prompt-roller detail.evasionActive honored first.
        const { evasion, finalDamage, zeroReason } = adjudicatePromptEvasion({ campaignName, characters, detail, targetName, rawDamage, success, saveDc, dcSuccess });

        logSoulstitchAutoSave({ isSoulstitchProtected, campaignName, playerStats, actionName: action.name, targetName, detail, saveBonus });

        const { radiantSoulFlagKey, isRadiantSoulTarget, isEmpoweredEvocationTarget, targetDamageFormula, damageRoll, refused: damageFormulaRefused } = resolveRadiantSoulDamageRoll({ playerStats, action, damage, campaignName, radiantSoulChaMod, empoweredEvocationIntMod, overchannelActive, targetName });

        // fixpass#935 (THEME 1.1): defense-in-depth gate face — resolvePcTarget
        // refuses a corrupt formula BEFORE the prompt exists, so the marker is
        // unreachable for a refused cast; a stale prompt that surfaces one drains
        // with the honest refusal row and ZERO writes (the drain helper owns the
        // ctx-or-local-setters leg — #295-law extraction keeps this handler
        // within the lint ceiling; the Empowered Evocation stamp below stays
        // unconsumed).
        if (damageFormulaRefused) {
            drainRefusedDamagePrompt({ ctx, setResults, setPendingPrompts, detail, targetName, saveRoll, saveTotal });
            return;
        }

        // CLA-120: stamped prompt resolved — the cast's one INT roll is spent.
        consumeEmpoweredEvocationStamp(playerStats, campaignName, isEmpoweredEvocationTarget);

        if (finalDamage > 0 || zeroReason) {
            // BUG FIX (beguiling-song-own-damage-strips-its-charm): awaited —
            // the failed-save grant below must only run once this row's own
            // damage has fully resolved (see applyPlayerSaveDamage note).
            await applyPlayerSaveDamage({ campaignName, combatSummary, playerStats, actionName: action.name, targetName, detail, success, saveBonus, saveDc, saveType, dcSuccess, damageType, rawDamage, targetDamageFormula, damageRoll, finalDamage, isRadiantSoulTarget, radiantSoulChaMod, radiantSoulFlagKey, zeroReason, characters });
        }

        // MA-0563: secondary pool pays its own adjudicated leg (soulstitch
        // protection zeroes it); null when no secondary rides the prompt.
        const secondary = await resolvePromptSecondaryOutcome({ campaignName, combatSummary, playerStats, actionName: action.name, targetName, saveType: detail.saveType, saveDc, dcSuccess, success, saveBonus, saveRoll, isSoulstitchProtected, secondary: pendingList[pendingIndex].secondary, evasion, characters });

        if (!success && pullMarkerEffect) {
            // CLA-384: feature-flagged save-fail marker (e.g. Warping Implosion pull).
            registerTargetEffect(campaignName, targetName, pullMarkerEffect, action.name, { duration: 'instant' });
        }
        // MA-0068 staged sleep / MA-0063 one-shot grant dispatch (byte-inert
        // when neither flag authored).
        resolveSaveFailGrant({ sleepStaging, stagedParalysis, stagedPetrify, success, saveDc, saveType, targetName, playerStats, action, saveRoll, saveBonus, saveConditions, campaignName, pushFeet, slowedClauses, weakeningBreath, acPenaltyClause, speedZeroClause, speedReduceClause, bothOutcomesClause, tempHpGrant, conditionDurationNote, saveVariant });
        if (success && logSaveSuccess) {
            logPlayerSaveSuccess({ campaignName, playerStats, actionName: action.name, targetName, detail, saveBonus });
        }

        addTargetResult(campaignName, {
            targetName,
            saveResult: saveResultLabel(isSoulstitchProtected, success),
            roll: saveRoll,
            total: saveTotal,
            conditions: [],
            appliedDamage: appliedDamageTotal(finalDamage, secondary),
        });

        if (combatSummary) {
            persistAndNotify(combatSummary, campaignName);
        }
        const targetResult = withSecondaryFields({
            targetName,
            success,
            roll: saveRoll,
            total: saveTotal,
            saveBonus,
            rawDamage,
            finalDamage,
            soulstitchProtected: isSoulstitchProtected,
        }, secondary);
        const setters = ctx || { setResults, setPendingPrompts };
        appendPromptTargetResult(setters.setResults, setters.setPendingPrompts, targetResult, detail.promptId);
    }, [campaignName, characters, damage, damageType, radiantSoulChaMod, empoweredEvocationIntMod, dcSuccess, action, playerStats, saveDc, saveType, pendingPrompts, overchannelActive, pullMarkerEffect, logSaveSuccess, saveConditions, sleepStaging, stagedParalysis, stagedPetrify, pushFeet, slowedClauses, weakeningBreath, acPenaltyClause, speedZeroClause, speedReduceClause, bothOutcomesClause, tempHpGrant, conditionDurationNote, saveVariant]);

    // Dismiss hygiene (save-dismissed sweep family, 2026-11-05): the GM's
    // un-rolled Dismiss never dispatches save-result, so the dismissed row
    // used to strand this modal's "Waiting for save roll..." view (selection
    // lane) or block the base's all-resolved gate (overlay lane) forever.
    // Drain with an honest neutral row + save_dismissed log row. Shared
    // (event, ctx) signature serves both lanes: ctx==null → local setters.
    const handleSaveDismissed = useCallback(async (event, ctx) => {
        const detail = event.detail;
        if (!detail || !detail.promptId) return;

        const pendingList = pendingQueueFor(ctx, pendingPrompts);
        const pending = pendingList.find(p => p.promptId === detail.promptId);
        if (!pending) return;

        await logSaveDismissed(campaignName, {
            casterName: playerStats.name,
            abilityName: action.name,
            targetName: pending.targetName,
            saveDc,
            saveType,
            logPrefix: '[SaveAttackAoeModal]',
        });

        const setters = ctx || { setResults, setPendingPrompts };
        appendPromptTargetResult(setters.setResults, setters.setPendingPrompts, {
            targetName: pending.targetName,
            success: true,
            dismissed: true,
            roll: null,
            total: 0,
            saveBonus: 0,
            rawDamage: 0,
            finalDamage: 0,
        }, detail.promptId);
    }, [campaignName, action, playerStats, saveDc, saveType, pendingPrompts]);

    // fixpass#871 (:1127 BATCH-4 fleet — #816 retire-echo honest-exit): the
    // admin-clear / campaign-DELETE lanes null-echo every live savePrompt-*
    // key before the wipe (campaigns-admin.js publishPromptRetireEchoes) and
    // SavePromptModal retires its queued prompt SILENTLY on that echo — no
    // save-result / save-dismissed reaches this producer, so the pending row
    // used to strand BOTH lanes: the picker lane never opened its summary
    // (confirm stays latched behind "Waiting for save roll...") and the
    // overlay lane's all-resolved gate never drained (the buttonless freeze).
    // Detection rides the ONE shared campaign SSE connection (Subscriber;
    // never a second EventSource). TWO homes of state (the #525 pendingQueueFor
    // law): the OVERLAY lane reads the base's LIVE queue through overlayLaneRef
    // (stashed during renderBody/renderActions — the base's own ctxRef idiom)
    // and drains through the ctx setters; the PICKER lane reads/drain its LOCAL
    // queue. A normal save can NEVER false-positive: the drain runs
    // synchronously on the window event BEFORE SavePromptModal's clearPrompt
    // DELETE publishes the cleared-key echo — the membership check misses a
    // drained prompt (the #816 falsifier, pinned per-face). Honest exit:
    // refuse-drain through this file's own row vocabulary (refusal row +
    // save_refused log row + queue drain) + the TERMINAL Cancel-only face
    // (the summary commit gates — the picker-lane drain effect +
    // handleAllResolved — read the synchronous ref and never present the
    // clean summary for a refused cast). No damage applied.
    const handlePromptRetireEcho = useCallback((event) => {
        const keySuffix = parseRetiredSavePromptEcho(event, campaignName);
        if (!keySuffix) return;
        const pendingList = pendingQueueFor(overlayLaneRef.current, pendingPrompts);
        const orphaned = findPendingSavePromptByKeySuffix(pendingList, keySuffix);
        if (!orphaned) return;
        const drainSetters = overlayLaneRef.current
            ? { setResults: overlayLaneRef.current.setResults, setPendingPrompts: overlayLaneRef.current.setPendingPrompts }
            : { setResults, setPendingPrompts };

        console.error(`[SaveAttackAoeModal] External clear detected — the save prompt for ${orphaned.targetName} can no longer be answered; refusing the stranded prompt.`);
        drainSetters.setResults(prev => (prev.some(r => r.targetName === orphaned.targetName) ? prev : [...prev, refusedNoEffectResult(orphaned.targetName)]));
        drainSetters.setPendingPrompts(prev => prev.filter(p => p.promptId !== orphaned.promptId));
        logSaveRefusedExternally(campaignName, { casterName: playerStats.name, abilityName: action.name, targetName: orphaned.targetName, saveDc, saveType, logPrefix: '[SaveAttackAoeModal]' });

        if (!clearedExternallyRaisedRef.current) {
            clearedExternallyRaisedRef.current = true;
            // The face's durable record (the terminal face renders no summary —
            // face-3 discipline): the external cause + the terminal posture.
            addEntry(campaignName, {
                type: 'automation',
                automationType: 'save_refused',
                characterName: playerStats.name,
                abilityName: action.name,
                description: `${action.name} — the campaign was cleared or deleted externally while a save prompt was in flight. The outstanding prompt(s) were refused with no effect. No damage was applied.`,
                timestamp: Date.now(),
            }).catch((e) => { console.error('[SaveAttackAoeModal] Error logging external-clear refusal:', e); });
            setClearedExternally(true);
        }
    }, [campaignName, playerStats.name, action.name, saveDc, saveType, pendingPrompts]);

    useEffect(() => {
        if (pendingPrompts.length === 0) return;
        // Live-consumer registration (bug-aoe-live-save-stamped-reload-lapse):
        // the picker lane arms prompts into pendingSaveListenerPrompts but its
        // consumer is THIS listener, not a createSaveListener promise. While
        // it is mounted, the SavePromptModal Done/Dismiss seam's
        // resolveConsumerlessSavePrompt must no-op for these ids — otherwise a
        // fully-live same-page resolution stamps a phantom "resolved after a
        // page reload — effect not applied" save_lapsed pair beside the damage
        // this handler applies. Registering here (not at the arm site) marks
        // the chain live for exactly as long as the listener exists: a reload
        // or an unmount-with-pending leaves no registration, so the honest
        // lapse pair still writes for a genuinely dead chain.
        const promptIds = pendingPrompts.map(p => p.promptId).filter(Boolean);
        promptIds.forEach(id => registerLiveSaveListener(id, campaignName));
        const handleSaveEvent = (event) => {
            handleSaveResult(event, null);
        };
        const handleDismissedEvent = (event) => {
            handleSaveDismissed(event, null);
        };
        window.addEventListener('save-result', handleSaveEvent);
        window.addEventListener('save-dismissed', handleDismissedEvent);
        return () => {
            promptIds.forEach(unregisterLiveSaveListener);
            window.removeEventListener('save-result', handleSaveEvent);
            window.removeEventListener('save-dismissed', handleDismissedEvent);
        };
    }, [pendingPrompts, handleSaveResult, handleSaveDismissed, campaignName]);

    const handleApply = useCallback(async (ctx) => {
        if (!summary) {
            // W10(a) SPEND ON CONFIRM (owner ruling 2026-12-19 BATCH 5 item 5,
            // overlay lane): the overlay apply IS this picker's confirm — the
            // saveAttackHandler cost lane spends HERE (handle() gated only, so
            // a Cancel/dwell wastes nothing). Lane-less actions (the
            // MonsterCardModal monster host, uses-less rows) take NO await —
            // their confirm dispatch stays byte-identical.
            if (hasSaveAttackPickerSpendLane(action)) {
                const refusal = await confirmSaveAttackPickerSpend(action, playerStats, campaignName, shape);
                if (refusal) {
                    // Honest refusal, ZERO spend: release the base's page-wide
                    // apply latch (the refusal committed nothing — the base's
                    // own catch-release takes this exact release, minus the
                    // misleading error log for an honest refusal), keep the
                    // picker open with the danger face, retry or Cancel.
                    setApplyBusy(false);
                    setUnpaidRefusal(refusal.payload.description);
                    return;
                }
            }
            setUnpaidRefusal(null);
            ctx.setProcessing(true);
            addEntry(campaignName, {
                type: 'ability_use',
                characterName: playerStats.name,
                abilityName: action.name,
                description: `${action.name}: Selecting ${ctx.selected.size} target(s) for save (DC ${saveDc} ${saveType})`,
                timestamp: Date.now(),
            }).catch((e) => { console.error('[SaveAttackAoeModal] Error logging feature use:', e); });

            try {
                const { results: newResults, prompts } = await resolveAllSavesAndDamage(Array.from(ctx.selected));
                ctx.setResults(newResults);
                ctx.setPendingPrompts(prompts);
            } catch (e) {
                // Catch release (fixpass#538 — the overlay-lane twin of
                // fixpass#527's picker-lane catch in handleCreatureSelectionConfirm
                // below): the resolve leg REJECTED — a pipeline throw rides the
                // per-target resolveNpcTarget awaits (the #520-M1 class), and a
                // vanished combatSummary makes resolveAllSavesAndDamage return
                // undefined so the destructure itself throws — and NOTHING is
                // committed on this lane: the setResults/setPendingPrompts writes
                // ride AFTER the await. Release processing: while it stays true
                // the base renders the "Resolving..." body and renderActions
                // returns null — no apply, no Cancel, the lane wedged (and the
                // base's apply-busy release effect keys on it). NO re-throw: the
                // button rides the base's latched ctx.handleApply (ruling W19(a)
                // unification), whose catch-release backstop this closure
                // PREEMPTS by catching here — re-throwing would only add the
                // base's second loud log beside this one. #527's picker re-throw
                // rode CreatureSelectionModal's sp-note-danger confirm-error
                // face; this lane draws no error face. The loud log is this
                // lane's error surface.
                ctx.setProcessing(false);
                console.error('[SaveAttackAoeModal] overlay apply rejected:', e);
            }
        }
    }, [summary, campaignName, action, playerStats, shape, saveDc, saveType, resolveAllSavesAndDamage]);

    // #226 overlay apply race — commit seam. This used to be a setSummary call
    // inside renderActions (a setState during the base's render, which drew
    // React's "Cannot update a component ... while rendering a different
    // component" warning and, with allResolved reading the base's empty
    // shadowed selected, fired one microtask early with ctx.results still []).
    // It now rides the base's post-commit onAllResolved effect — the same
    // effect-driven commit the picker lane uses at :1563 — which only fires
    // once allResolved holds against the effective (extraState-merged)
    // selection with the results array carrying every resolved row.
    const handleAllResolved = useCallback(({ results: resolvedResults, selected: resolvedSelected }) => {
        // fixpass#871: the overlay lane's summary commit rides the base's
        // onAllResolved effect — the same synchronous ref gate blocks it for
        // a refused cast (the terminal Cancel-only face stands instead).
        if (clearedExternallyRaisedRef.current) return;
        setSummary(prev => (prev === null ? { results: [...resolvedResults], selected: resolvedSelected } : prev));
    }, []);

    const combatSummary = getCombatSummary(campaignName);
    const isOverlayTargeted = playerStats.targetName?.startsWith('overlay-');

    const eligibleTargets = React.useMemo(
        () => buildEligibleTargets(combatSummary, playerStats.name, isCarefulSpell, isCarefulAlly, [...(excludeNames || []), ...weakenedNamesFor(combatSummary?.creatures, playerStats.name, weakeningBreath)]),
        [combatSummary, isCarefulSpell, isCarefulAlly, playerStats.name, excludeNames, weakeningBreath]);

    const rangeAllowed = useRangeAllowedSet(eligibleTargets, rangeGateFt, playerStats.name);


    const toggleTarget = useCallback((name) => {
        setSelected(prev => {
            const next = new Set(prev);
            if (next.has(name)) {
                next.delete(name);
            } else {
                next.add(name);
            }
            return next;
        });
    }, []);

    const handleCreatureSelectionConfirm = useCallback(async (selectedNames) => {
        if (dispatchedRef.current) return;

        // W10(a) SPEND ON CONFIRM (owner ruling 2026-12-19 BATCH 5 item 5,
        // picker lane): CreatureSelectionModal's handleConfirm latches BEFORE
        // it calls this (the double-press window is the host's), so the spend
        // runs ahead of the commit latch. A cost refusal (bucket drained while
        // the picker dwelled) returns the SP-005 refusal string — the host
        // unlatches its CTA, keeps the selection, and draws its own danger
        // face. ZERO writes, zero commit on this leg; the commit latch below
        // was never taken. Lane-less actions take no await.
        if (hasSaveAttackPickerSpendLane(action)) {
            const refusal = await confirmSaveAttackPickerSpend(action, playerStats, campaignName, shape);
            if (refusal) return refusal.payload.description;
        }

        dispatchedRef.current = true;
        setDispatched(true);
        setSelected(new Set(selectedNames));

        if (zoneOnly) {
            // MA-0043: zone arming only — no saves, no damage, no lastAttack.
            armZoneTargets({ zoneTe, selectedNames, casterName: playerStats.name, actionName: action.name, saveDc, saveType, campaignName });
            setResults([]);
            setPendingPrompts([]);
            setSummary({ results: [], selected: new Set(selectedNames) });
            return;
        }

        addEntry(campaignName, {
            type: 'ability_use',
            characterName: playerStats.name,
            abilityName: action.name,
            description: `${action.name}: Selecting ${selectedNames.length} target(s) for save (DC ${saveDc} ${saveType})`,
            timestamp: Date.now(),
        }).catch((e) => { console.error('[SaveAttackAoeModal] Error logging feature use:', e); });

        const combatSummary = getCombatSummary(campaignName);
        if (!combatSummary) return;

        try {
            const { results, prompts } = await resolveAllSavesAndDamage(selectedNames);

            setResults(results);
            setPendingPrompts(prompts);

            if (prompts.length === 0 && results.length > 0) {
                setSummary({ results, selected: new Set(selectedNames) });
            }
        } catch (e) {
            // Catch release (#510-#512 law, fixpass#527): the resolve leg
            // REJECTED — nothing committed on this lane. Release the host latch
            // (the confirmDisabled={dispatched} face would otherwise wedge the
            // confirm disabled forever) and RE-THROW: the picker's own
            // committed-latch catch (CreatureSelectionModal handleConfirm) is
            // this lane's family error-face transport — it releases its twin
            // latch, logs loud, and rides the sp-note-danger confirm-error
            // face over the retained selection for the retry. A COMMITTED
            // resolve keeps HOLDING: armed prompts keep the latch committed
            // with this picker mounted-but-inert behind the save-prompt stack
            // (dispatch-guard lane) — only a REJECT releases.
            dispatchedRef.current = false;
            setDispatched(false);
            console.error('[SaveAttackAoeModal] creature-selection confirm rejected:', e);
            throw e;
        }
    }, [campaignName, action, playerStats, shape, saveDc, saveType, zoneOnly, zoneTe, resolveAllSavesAndDamage]);

    const handleCreatureSelectionSkip = useCallback(() => {
        onClose();
    }, [onClose]);
    // Entrance focus + stranded-close restore (backlog 2026-11-17 sp-overlay adoption).
    const overlayRef = useRef(null);
    useOverlayEntranceFocus(overlayRef);

    const renderBody = (ctx) => {
        // fixpass#871: mirror the base's fresh ctx during render (the base's
        // own ctxRef idiom) — the overlay-lane retire-echo detector reads the
        // LIVE queue from here, never a stale closure.
        overlayLaneRef.current = ctx;
        if (!ctx.processing && !ctx.allResolved && !summary) {
            return (
                <>
                    {unpaidRefusal && (
                        <p className="sp-note sp-note-danger" role="alert" data-testid="picker-unpaid-refusal">
                            <i className="fa-solid fa-triangle-exclamation"></i> {unpaidRefusal} Nothing was spent — adjust your selection and confirm again, or Cancel.
                        </p>
                    )}
                    <p>Select creatures in the area of effect. Each must make a <strong>{saveType}</strong> saving throw (DC {saveDc}).</p>
                    <DamageNote damage={damage} damageType={damageType} secondaryDamage={secondaryDamage} secondaryDamageType={secondaryDamageType} dcSuccess={dcSuccess} />
                    {metamagicHeighten && <p className="sp-note">Heightened Spell: select one target for disadvantage on its first save.</p>}
                    <p className="sp-note">Targets selected: {ctx.selected.size}/{ctx.eligibleTargets.length}</p>
                    {metamagicCareful && renderTargetList({ eligibleTargets: ctx.eligibleTargets, selected: ctx.selected, toggleTarget: ctx.toggleTarget, heightenTarget: ctx.heightenTarget, setHeightenTarget: ctx.setHeightenTarget, metamagicHeighten: metamagicHeighten })}
                    {!metamagicCareful && renderTargetList({ eligibleTargets: ctx.eligibleTargets, selected: ctx.selected, toggleTarget: ctx.toggleTarget, heightenTarget: ctx.heightenTarget, setHeightenTarget: ctx.setHeightenTarget, metamagicHeighten: metamagicHeighten })}
                </>
            );
        }

        if (ctx.processing || ctx.pendingPrompts.length > 0) {
            return (
                <>
                    {clearedExternally && (
                        <p className="sp-note sp-note-danger" role="alert" data-testid="external-clear-refusal">
                            <i className="fa-solid fa-triangle-exclamation"></i> The campaign state was cleared or deleted externally while a save was in flight. The prompt(s) that could no longer be answered were refused with no effect.
                        </p>
                    )}
                    <p>Resolving {saveType} saving throws (DC {saveDc})...</p>
                    <div className="abjure-results-list">
                        {ctx.results.map(r => (
                            <div key={r.targetName} className={`abjure-result ${r.success ? 'abjure-result-success' : 'abjure-result-fail'}`}>
                                <strong>{r.targetName}</strong>: {resultRowText(r, damage, damageType, { sleepStaging, stagedParalysis, stagedPetrify, saveDc })}
                            </div>
                        ))}
                        {ctx.pendingPrompts.map(p => (
                            <div key={p.promptId} className="abjure-result abjure-result-pending">
                                <strong>{p.targetName}</strong>: <em>Waiting for save roll...</em>
                            </div>
                        ))}
                    </div>
                    {ctx.allResolved && !clearedExternally && (
                        <p className="sp-note save-attack-aoe-resolved-note">All targets resolved.</p>
                    )}
                </>
            );
        }

        return null;
    };

    const renderActions = (ctx) => {
        // fixpass#871: the external-clear face is TERMINAL Cancel-only — the
        // landed zero-progress doctrine gates Retry off, and the summary
        // commit (handleAllResolved) is ref-gated, so the base's null-actions
        // path never presents for a refused cast.
        if (clearedExternally) {
            return (
                <button className="sp-dismiss-btn" onClick={onClose} type="button">Cancel</button>
            );
        }
        if (!ctx.processing && !ctx.allResolved && !summary) {
            return (
                <>
                    {/* ctx.handleApply — the BASE's latched path (page-wide
                        applyBusy re-entrancy guard; ruling W19(a), #538
                        follow-on unification); NEVER the modal's own
                        handleApply closure directly. */}
                    <button className="sp-roll-btn" onClick={() => ctx.handleApply()} disabled={ctx.selected.size === 0 || ctx.processing} type="button">
                        <i className="fa-solid fa-bomb"></i> {action.name} ({ctx.selected.size} target{ctx.selected.size !== 1 ? 's' : ''})
                    </button>
                    <button className="sp-dismiss-btn" onClick={onClose} type="button">Cancel</button>
                </>
            );
        }

        // All-resolved commits the summary via the base's onAllResolved effect
        // (see handleAllResolved above) — never setState during the base render.
        return null;
    };

    const extraState = { selected, setSelected, toggleTarget, heightenTarget, setHeightenTarget };

    if (summary) {
        return (
            <div className="sp-overlay" ref={overlayRef}>
                <div className="sp-modal">
                    <div className="sp-header">
                        <i className="fa-solid fa-bomb"></i> {action.name} — Results
                    </div>
                    <div className="sp-body">
                        <ZoneArmedNote zoneOnly={zoneOnly} zoneTe={zoneTe} selected={summary.selected} />
                        <div className="abjure-results-list">
                            {summary.results.map(r => (
                                <div key={r.targetName} className={`abjure-result ${r.success ? 'abjure-result-success' : 'abjure-result-fail'}`}>
                                    <strong>{r.targetName}</strong>: {resultRowText(r, damage, damageType, { sleepStaging, stagedParalysis, stagedPetrify, saveDc })}
                                </div>
                            ))}
                        </div>
                    </div>
                    <div className="sp-actions">
                        <button className="sp-roll-btn" onClick={onClose} type="button">
                            <i className="fa-solid fa-check"></i> Close
                        </button>
                    </div>
                </div>
            </div>
        );
    }

    if (isOverlayTargeted && activeOverlay) {
        return (
            <>
                <AreaEffectTargetModalBase
                    combatSummary={combatSummary}
                    attackerName={playerStats.name}
                    attackerPos={null}
                    saveDc={saveDc}
                    campaignName={campaignName}
                    mapData={null}
                    featureName={action.name}
                    saveType={saveType}
                    rangeFeet={range}
                    onClose={onClose}
                    icon="fa-solid fa-bomb"
                    handleApplyOverride={handleApply}
                    handleSaveResultOverride={handleSaveResult}
                    handleSaveDismissedOverride={handleSaveDismissed}
                    extraState={extraState}
                    onAllResolved={handleAllResolved}
                    renderBody={renderBody}
                    renderActions={renderActions}
                />
                {/* fixpass#871: the prompt-retire-echo detection lane rides the
                    ONE shared campaign SSE connection (sseClient multiplexes)
                    and stays mounted for the modal's whole life — subsequent
                    orphan echoes drain one prompt each against the live queue
                    while the terminal face stands. */}
                <Subscriber campaignName={campaignName} handleEvent={handlePromptRetireEcho} />
            </>
        );
    }

    // fixpass#871: the PICKER lane's external-clear TERMINAL face is selected
    // by PickerLaneTerminal (module-level — the #295-law extraction keeps this
    // component's own-scope branch density within the lint ceiling; the face
    // bytes live in PickerExternalClearFace above). The summary commit is
    // ref-gated (the drain effect above), so this face is the picker lane's
    // terminal: honest note + the refusal rows + Cancel-only (the
    // zero-progress doctrine gates Retry off). The picker host unmounts (its
    // selection state is spent — the cast committed at confirm); the modal's
    // LOCAL queue/results state stays alive for subsequent orphan echoes (the
    // Subscriber — hoisted beside the gate, mounted for the modal's whole
    // life exactly as the per-branch copies kept it).

    const pickerCopy = buildPickerCopy({ zoneOnly, zoneTe, range, saveType, saveDc, damage, damageType, secondaryDamage, secondaryDamageType, metamagicHeighten, saveConditions, sleepStaging, stagedParalysis, stagedPetrify, slowedClauses, weakeningBreath, dcSuccess });

    return (
        <>
            <PickerLaneTerminal
                clearedExternally={clearedExternally}
                externalClearFace={
                    <PickerExternalClearFace
                        actionName={action.name}
                        results={results}
                        damage={damage}
                        damageType={damageType}
                        sleepStaging={sleepStaging}
                        stagedParalysis={stagedParalysis}
                        stagedPetrify={stagedPetrify}
                        saveDc={saveDc}
                        onClose={onClose}
                        containerRef={overlayRef}
                    />
                }
            >
                <CreatureSelectionModal
                    title={aoePickerTitle(action, titleOverride)}
                    icon={pickerCopy.icon}
                    targets={toPickerTargets(eligibleTargets, rangeAllowed)}
                    description={pickerCopy.description}
                    note={pickerCopy.note}
                    confirmLabel={action.name}
                    confirmIcon="fa-bomb"
                    confirmDisabled={dispatched}
                    onConfirm={handleCreatureSelectionConfirm}
                    onSkip={handleCreatureSelectionSkip}
                    metamagicHeighten={metamagicHeighten}
                    heightenTarget={heightenTarget}
                    setHeightenTarget={setHeightenTarget}
                    // Overlay auto-select + distance badges (mirrors the working single-target
                    // CreatureTargetPopups.jsx:25-27 lane): CreatureSelectionModal's own effect
                    // resolves the attacker's armed `overlay-<id>` cs target via
                    // getCurrentOverlayTarget and pre-selects the creatures inside it. Without
                    // these three props the effect early-returns and arming an overlay was
                    // silently inert for AoE casts.
                    campaignName={campaignName}
                    attackerName={playerStats.name}
                    rangeFt={range}
                />
            </PickerLaneTerminal>
            {/* fixpass#871: the prompt-retire-echo detection lane — the picker
                lane reads the LOCAL queue; the Subscriber stays mounted while
                the picker dwells post-confirm so orphan echoes drain one
                prompt each against the live queue. */}
            <Subscriber campaignName={campaignName} handleEvent={handlePromptRetireEcho} />
        </>
    );
}

export default SaveAttackAoeModal;