import React, { useState, useCallback, useEffect, useRef } from 'react';
import { rollExpression } from '../../../services/dice/diceRoller.js';
import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { computeDamageAfterSave, computeDamageAfterResistancesWithDetails, resolveSaveLaneDefenses, applyDamageToTarget, normalizeSaveType } from '../../../services/rules/combat/applyDamage.js';
import { sendSavePrompt } from '../../../services/combat/conditions/savePromptService.js';
import { registerTargetEffect } from '../../../services/combat/conditions/targetEffectDefinitions.js';
import { logSaveDismissed, buildSaveDc } from '../../../services/automation/common/savePrompt.js';
import { dismissedNoEffectResult, saveEquationText } from './shared/AreaEffectSaveFlow.utils.js';
import { getAffectedCreatures } from '../../../services/rules/combat/aoeService.js';
import { getCombatSummary } from '../../../services/encounters/combatData.js';
import { addEntry } from '../../../services/ui/logService.js';
import { addExpiration } from '../../../services/rules/effects/expirations.js';
import { clauseDurationClock } from '../../../services/rules/effects/zoneDurationClock.js';
import { persistAndNotify } from './shared/AreaEffectTargetModalBase.utils.jsx';
import { loadMapData } from '../../../services/maps/mapsService.js';
import CreatureSelectionModal from './shared/CreatureSelectionModal.jsx';
import Subscriber from '../../common/Subscriber.jsx';
import { useOverlayEntranceFocus } from '../../../hooks/ui/useOverlayEntranceFocus.js';

const ELEMENT_DATA = {
    Cold: {
        icon: 'fa-snowflake',
        saveType: 'DEX',
        shape: 'sphere',
        radius: '5 ft',
        effect: 'speed_reduction',
        effectValue: '15',
    },
    Fire: {
        icon: 'fa-fire',
        saveType: 'DEX',
        shape: 'sphere',
        radius: '5 ft',
        damage: '1d10',
        damageType: 'fire',
        dcSuccess: 'half',
    },
    Lightning: {
        icon: 'fa-bolt',
        saveType: 'DEX',
        shape: 'line',
        lineLength: '60 ft',
        damage: '1d8',
        damageType: 'lightning',
        dcSuccess: 'half',
    },
    Thunder: {
        icon: 'fa-volume-high',
        saveType: 'CON',
        shape: 'sphere',
        radius: '5 ft',
        damage: '1d6',
        damageType: 'thunder',
        effect: 'push',
        effectValue: '10',
        dcSuccess: 'half',
    },
};

const ELEMENT_DESCRIPTIONS = {
    Cold: '5-ft radius area of extreme cold. Dexterity save or speed reduced by 15 ft.',
    Fire: '5-ft radius flames. Dexterity save or 1d10 fire damage (half on save).',
    Lightning: '60-ft line of lightning. Dexterity save or 1d8 lightning damage (half on save).',
    Thunder: '5-ft radius burst of sonic energy. Constitution save or 1d6 thunder damage (half on save) and pushed 10 ft.',
};

async function resolveNpcDamageResult({ combatSummary, characters, target, targetName, saveRoll, saveTotal, saveBonus, success, saveType, saveDc, elementData, playerStatsName, campaignName, actionName, auraCharacters }) {
    const logEntry = {
        type: 'roll',
        characterName: playerStatsName,
        rollType: 'save-damage',
        name: actionName,
        targetName,
        saveType: saveType.toLowerCase(),
        saveDc,
        saveResult: success ? 'success' : 'failure',
        saveRoll,
        saveBonus,
        saveRawRolls: [saveRoll],
        timestamp: Date.now(),
    };

    const damageRoll = rollExpression(elementData.damage);
    const rawDamage = damageRoll?.total ?? 0;
    const damageAfterSave = computeDamageAfterSave(rawDamage, success, elementData.dcSuccess);
    // B2-8 owner ruling (2026-12-20): the lane's pre-reduction folds the FULL
    // canonical runtime source list (the W8(a) armed-absorption fold extended:
    // aura resistances · silence thunder immunity · the NPC absorption channel)
    // — the same readers, merge order, and immunity-beats-resistance semantics
    // the attack lane's canonical pipeline uses (resolveSaveLaneDefenses).
    const { resistances, immunities } = await resolveSaveLaneDefenses({ creature: target, campaignName, characters: auraCharacters });
    const resResult = computeDamageAfterResistancesWithDetails({ rawDamage: damageAfterSave, damageTypes: [elementData.damageType], resistances, immunities });
    const finalDamage = resResult.finalDamage;

    // fixpass#645 (DOUBLE-RESISTANCE): finalDamage above is ALREADY resistance-reduced, so
    // ignoreResistance:true keeps the engine from re-applying it (applyDamage.js:1302 would
    // halve the pre-reduced value AGAIN — a resistant target took floor(raw/4) while the log
    // and summary claimed floor(raw/2)). The landed convention is SaveAttackAoeModal
    // (:151/:260): locally pre-reduced + ignoreResistance:true. W8(a): the
    // preResistanceRawDamage marker tells consumeElementalAbsorptionOnApply the halving
    // already happened upstream, so an armed absorption sees/consumes on this save instance.
    applyDamageToTarget(combatSummary, targetName, finalDamage, [elementData.damageType], { campaignName, characters: characters, ignoreResistance: true, preResistanceRawDamage: damageAfterSave, attackerName: playerStatsName, suppressHpLog: false });

    logEntry.formula = elementData.damage;
    logEntry.rolls = damageRoll?.rolls ?? [];
    logEntry.total = rawDamage;
    logEntry.modifier = damageRoll?.modifier ?? 0;
    logEntry.damageType = elementData.damageType;
    logEntry.finalDamage = finalDamage;

    addEntry(campaignName, logEntry).catch((e) => {
        console.error('[ElementalAttunementModal] Error logging NPC save:', e);
    });

    return {
        targetName,
        success,
        roll: saveRoll,
        total: saveTotal,
        saveBonus,
        rawDamage,
        finalDamage,
        formula: elementData.damage,
        rolls: damageRoll?.rolls ?? [],
        damageType: elementData.damageType,
    };
}

function resolveNpcSpeedReductionResult({ targetName, saveRoll, saveTotal, saveBonus, success, saveType, saveDc, chosenElement, playerStatsName, campaignName, actionName }) {
    if (!success) {
        const activeConditions = getRuntimeValue(targetName, 'activeConditions', campaignName) || [];
        const speedReductionActive = activeConditions.includes('speed_reduction');
        const newConditions = speedReductionActive
            ? activeConditions
            : [...activeConditions, 'speed_reduction'];
        setRuntimeValue(targetName, 'activeConditions', newConditions, campaignName);
    }

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerStatsName,
        abilityName: actionName,
        description: `${actionName} (${chosenElement}) on <strong>${targetName}</strong>: ${success ? 'saved' : 'failed'} ${saveType} save (DC ${saveDc}). ${success ? 'No effect.' : 'Speed reduced by 15 ft.'}`,
        saveRoll,
        saveBonus,
        saveTotal,
        saveDc,
        saveResult: success ? 'success' : 'failure',
    }).catch((e) => { console.error('[ElementalAttunementModal] Error logging speed reduction:', e); });

    return {
        targetName,
        success,
        roll: saveRoll,
        total: saveTotal,
        saveBonus,
        rawDamage: 0,
        finalDamage: 0,
        effect: 'speed_reduction',
    };
}

async function resolveNpcPushDamage({ elementData, success, target, campaignName, auraCharacters }) {
    const damageRoll = rollExpression(elementData.damage);
    const rawDamage = damageRoll?.total ?? 0;
    const damageAfterSave = computeDamageAfterSave(rawDamage, success, elementData.dcSuccess);
    // B2-8 owner ruling (2026-12-20): same full canonical fold as
    // resolveNpcDamageResult — the fold halves the save instance exactly as the
    // attack lane's pipeline would; the apply carries preResistanceRawDamage so
    // the absorption consumer sees/consumes.
    const { resistances, immunities } = await resolveSaveLaneDefenses({ creature: target, campaignName, characters: auraCharacters });
    const resResult = computeDamageAfterResistancesWithDetails({ rawDamage: damageAfterSave, damageTypes: [elementData.damageType], resistances, immunities });
    return { damageRoll, rawDamage, damageAfterSave, finalDamage: resResult.finalDamage };
}

function resolveNpcEffectResult(elementData, npcCtx) {
    if (elementData?.effect === 'speed_reduction') return resolveNpcSpeedReductionResult(npcCtx);
    if (elementData?.effect === 'push') return resolveNpcPushResult(npcCtx);
    return null;
}

// Canonical push lane (fixpass#35; precedents WM-006 applyPushMastery + CLA-393
// wrathOfTheSeaHandler): the REGISTERED 'push' te key via registerTargetEffect lands in the
// CAMPAIGN 'targetEffects' bucket — the lane computeConditionEffects' EARLY push handler
// (effects.pushEffect / pushDistance = te.value || 10) and the badge lane read. Was: a dead
// PER-CREATURE 'targetEffects' key write in a non-canonical shape ({target, direction,
// distance, source, feature}, no effect key) whose only reader app-wide was this modal.
function applyNpcPush({ targetName, elementData, actionName, campaignName }) {
    const pushDistanceFt = Number(elementData.effectValue);
    registerTargetEffect(campaignName, targetName, 'push', actionName, {
        value: pushDistanceFt,
        movedDistanceFt: pushDistanceFt,
        duration: 'instant',
    });
}

async function resolveNpcPushResult({ combatSummary, characters, target, targetName, saveRoll, saveTotal, saveBonus, success, saveType, saveDc, elementData, playerStatsName, campaignName, actionName, auraCharacters }) {
    const logEntry = {
        type: 'roll',
        characterName: playerStatsName,
        rollType: 'save-damage',
        name: actionName,
        targetName,
        saveType: saveType.toLowerCase(),
        saveDc,
        saveResult: success ? 'success' : 'failure',
        saveRoll,
        saveBonus,
        saveRawRolls: [saveRoll],
        timestamp: Date.now(),
    };

    const { damageRoll, rawDamage, damageAfterSave, finalDamage } = await resolveNpcPushDamage({ elementData, success, target, targetName, campaignName, auraCharacters });

    // fixpass#645: same convention as resolveNpcDamageResult — resolveNpcPushDamage
    // pre-reduced resistance locally, so ignoreResistance:true (the engine must not halve twice).
    // W8(a): the preResistanceRawDamage marker carries the absorption consumer.
    applyDamageToTarget(combatSummary, targetName, finalDamage, [elementData.damageType], { campaignName, characters: characters, ignoreResistance: true, preResistanceRawDamage: damageAfterSave, attackerName: playerStatsName, suppressHpLog: false });

    if (!success) {
        applyNpcPush({ targetName, elementData, actionName, campaignName });
    }

    logEntry.formula = elementData.damage;
    logEntry.rolls = damageRoll?.rolls ?? [];
    logEntry.total = rawDamage;
    logEntry.modifier = damageRoll?.modifier ?? 0;
    logEntry.damageType = elementData.damageType;
    logEntry.finalDamage = finalDamage;

    addEntry(campaignName, logEntry).catch((e) => {
        console.error('[ElementalAttunementModal] Error logging Thunder save:', e);
    });

    return {
        targetName,
        success,
        roll: saveRoll,
        total: saveTotal,
        saveBonus,
        rawDamage,
        finalDamage,
        formula: elementData.damage,
        rolls: damageRoll?.rolls ?? [],
        damageType: elementData.damageType,
    };
}

function queuePlayerSavePrompt({ campaignName, targetName, saveType, saveDc, playerStatsName, elementData }) {
    const promptId = `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

    if (elementData?.damage) {
        const damageRoll = rollExpression(elementData.damage);
        const rawDamage = damageRoll?.total ?? 0;

        sendSavePrompt(campaignName, {
            promptId,
            targetName,
            saveType,
            saveDc,
            sourceName: playerStatsName,
            rawDamage,
        });

        return { promptId, targetName };
    } else if (elementData?.effect === 'speed_reduction') {
        sendSavePrompt(campaignName, {
            promptId,
            targetName,
            saveType,
            saveDc,
            sourceName: playerStatsName,
        });

        return { promptId, targetName };
    }
    return null;
}

async function applyAttunementSaveDamage({ detail, targetName, success, saveBonus, rawDamage, combatSummary, logEntry, setResults, elementData, campaignName, playerName, characters }) {
    // run2#1977 leg (a) FIXED — NO re-roll. This lane's damage was rolled ONCE
    // at queue time (queuePlayerSavePrompt) and round-trips on the event echo
    // (SavePromptModal buildResultDispatchDetail echoes current.rawDamage). The
    // old rollExpression() here rolled a SECOND time whose dice could contradict
    // the echoed total on the log row ([5] rolled, total 8). Fleet canon: the
    // log echoes what the math consumes — grease/sleetStorm/web/reactionSaveHeal
    // all echo the event's fields (never re-roll), and
    // useLoggedDiceRollEventHandlers.buildSaveDamageLogData echoes the queue
    // record's rolls+total as ONE consistent set. The echo IS the roll: the
    // queue formulas are single-die, modifier-free (1d10/1d8/1d6 — ELEMENT_DATA
    // is frozen in this file), so the echoed total IS the die face.
    const damageAfterSave = computeDamageAfterSave(rawDamage, success, elementData.dcSuccess);
    const targetCreature = combatSummary.creatures.find(c => c.name === targetName);
    // B2-8 owner ruling (2026-12-20): same full canonical fold as the NPC
    // sites — the player branch folds the generic buff resistanceTypes +
    // epitome + Boon/Elemental-Affinity chooser channels (all damage-type
    // scoped, no attack qualifier) plus the Silence thunder immunity and the
    // aura resistances. A target row missing at resolve time keeps the lane's
    // pre-B2-8 tolerant read (empty defenses — the engine apply refuses a
    // missing creature on its own).
    const { resistances, immunities } = targetCreature
        ? await resolveSaveLaneDefenses({ creature: targetCreature, campaignName, characters })
        : { resistances: [], immunities: [] };
    const resResult = computeDamageAfterResistancesWithDetails({ rawDamage: damageAfterSave, damageTypes: [elementData.damageType], resistances, immunities });
    const finalDamage = resResult.finalDamage;

    // B2-8: the combatSummary player stubs feed the ENGINE apply's characters
    // option (ignoreResistance:true — the engine re-reads defenses itself);
    // the FULL-stat characters prop rides the fold above (auraCharacters).
    const summaryCharacters = combatSummary.creatures.filter(c => c.type === 'player') || [];
    // fixpass#645: same convention as resolveNpcDamageResult — the resistance pre-reduction
    // above is the ONLY halving, so ignoreResistance:true (the engine must not halve twice).
    // W8(a): the preResistanceRawDamage marker tells consumeElementalAbsorptionOnApply the
    // halving already happened upstream, so an armed absorption sees/consumes on save damage.
    applyDamageToTarget(combatSummary, targetName, finalDamage, [elementData.damageType], { campaignName, characters: summaryCharacters, ignoreResistance: true, preResistanceRawDamage: damageAfterSave, attackerName: playerName, suppressHpLog: false });

    logEntry.formula = elementData.damage;
    logEntry.rolls = [rawDamage];
    logEntry.total = rawDamage;
    logEntry.modifier = 0;
    logEntry.damageType = elementData.damageType;
    logEntry.finalDamage = finalDamage;

    addEntry(campaignName, logEntry).catch((e) => {
        console.error('[ElementalAttunementModal] Error logging player save:', e);
    });

    setResults(prev => [...prev, {
        targetName,
        success,
        roll: detail.roll ?? 0,
        total: detail.total ?? 0,
        saveBonus,
        rawDamage,
        finalDamage,
        formula: elementData.damage,
        rolls: [rawDamage],
        damageType: elementData.damageType,
    }]);
}

function applyAttunementSaveEffect({ detail, targetName, success, saveBonus, setResults, elementData, campaignName, playerName, actionName, chosenElement, saveType, saveDc }) {
    if (!success && elementData?.effect === 'speed_reduction') {
        const activeConditions = getRuntimeValue(targetName, 'activeConditions', campaignName) || [];
        const speedReductionActive = activeConditions.includes('speed_reduction');
        const newConditions = speedReductionActive
            ? activeConditions
            : [...activeConditions, 'speed_reduction'];
        setRuntimeValue(targetName, 'activeConditions', newConditions, campaignName);
    }

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: actionName,
        description: `${actionName} (${chosenElement}) on <strong>${targetName}</strong>: ${success ? 'saved' : 'failed'} ${saveType} save (DC ${saveDc}). ${success ? 'No effect.' : 'Speed reduced by 15 ft.'}`,
        saveRoll: detail.roll ?? 0,
        saveBonus,
        saveTotal: detail.total ?? 0,
        saveDc,
        saveResult: success ? 'success' : 'failure',
    }).catch((e) => { console.error('[ElementalAttunementModal] Error logging player effect:', e); });

    setResults(prev => [...prev, {
        targetName,
        success,
        roll: detail.roll ?? 0,
        total: detail.total ?? 0,
        saveBonus,
        effect: elementData?.effect,
    }]);
}

// Player-side push resolver — Wave 7(a) (owner ruling 2026-12-18; the fixpass#35
// documented gap CLOSED): Thunder's 10 ft push applies to PLAYER targets on a
// FAILED save, through the SAME canonical registerTargetEffect push lane as the
// NPC face's applyNpcPush (:174) — the REGISTERED 'push' te key lands in the
// CAMPAIGN 'targetEffects' bucket, read by computeConditionEffects' EARLY push
// handler (effects.pushEffect / pushDistance = te.value || 10) and the badge
// lane. Same wiring as the fleet's save-effect push lanes (CLA-393
// wrathOfTheSeaHandler, SaveAttackAoeModal :795/:1220). The `!success` gate
// mirrors the NPC face's push lane (a saved target is pushed NOWHERE); the
// effect-key guard keeps the resolver a no-op for non-push damage elements.
function applyPlayerPush({ success, targetName, elementData, actionName, campaignName }) {
    if (success || elementData?.effect !== 'push') return;
    const pushDistanceFt = Number(elementData.effectValue);
    registerTargetEffect(campaignName, targetName, 'push', actionName, {
        value: pushDistanceFt,
        movedDistanceFt: pushDistanceFt,
        duration: 'instant',
    });
}

// Neutral result row for a REFUSED save resolution — mirrors the shared
// dismissedNoEffectResult drain shape (AreaEffectSaveFlow.utils.js) with a
// `refused` flag: the processing/summary faces render an honest
// "Save refused — no effect" line (both check `refused` ahead of
// `dismissed`/`success`), and the row counts toward the all-resolved gate so
// the modal drains instead of stranding.
function refusedNoEffectResult(targetName) {
    return { targetName, success: true, refused: true, roll: null, total: 0, saveBonus: 0 };
}

// Loud refusal for a player save result this lane cannot honestly resolve —
// run2#1977 legs (b) missing rawDamage echo and (c) null combat summary at
// resolve time. Two fleet idioms combined: this file's OWN refusal-row pattern
// (the duration-abort lane's EAQ-2 comment — type 'automation' +
// automationType '<slug>_refused', zero state writes) and the save-dismissed
// drain discipline used by the sibling listener below (log row + neutral
// result row + pending removal) so the processing gate still opens — a
// refused prompt must never strand "Waiting for save roll..." forever.
function refusePlayerSaveResolution({ campaignName, targetName, promptId, reason, playerStatsName, actionName, chosenElement, saveType, saveDc, setResults, setPendingPrompts }) {
    const refusalMessage = `Elemental Attunement (${chosenElement}) refused for ${targetName} — ${reason}. No effect applied — no damage written.`;
    console.error(`[ElementalAttunementModal] ${refusalMessage}`, { promptId });
    addEntry(campaignName, {
        type: 'automation',
        automationType: 'elemental_attunement_refused',
        characterName: playerStatsName,
        abilityName: actionName,
        targetName,
        saveType,
        saveDc,
        description: refusalMessage,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[ElementalAttunementModal] Error logging save refusal:', e); });
    setResults(prev => (prev.some(r => r.targetName === targetName) ? prev : [...prev, refusedNoEffectResult(targetName)]));
    setPendingPrompts(prev => prev.filter(p => p.promptId !== promptId));
}

// owner ruling 6.5 (2026-12-21): the save DC is read from the row's saveDc
// contract via the CANONICAL builder (buildSaveDc — savePrompt.js, the single
// source the spell/maneuver handlers ride), NEVER the hardcoded
// 8 + Wisdom + proficiency formula this function used to fabricate. The 2024
// row's contract is saveDc:'ability' + saveAbility:'WIS' (the Monk's Focus DC
// rule: 8 + Wisdom modifier + Proficiency Bonus). Validate-first: a row whose
// contract is unresolvable (no saveDc:'ability' + saveAbility, or no
// playerStats) refuses LOUDLY — console.error + null — and the component's
// refusal face then rolls nothing and writes nothing. That kills the null→0
// silent-success laundering: a null DC in the `saveTotal >= saveDc` comparison
// coerces to 0 and EVERY save would silently pass. buildSaveDc's own fallbacks
// (DC 10, saveAbility 'CON') never fire here — this guard refuses first
// (no-fallback law).
function computeAttunementSaveDc(action, playerStats) {
    const auto = action?.automation;
    if (!auto || auto.saveDc !== 'ability' || !auto.saveAbility || !playerStats) {
        console.error('[ElementalAttunementModal] Elemental Attunement automation row carries no resolvable save DC contract — refusing to compute a DC (expected saveDc: \'ability\' + saveAbility)', {
            actionName: action?.name,
            saveDc: auto?.saveDc ?? null,
            saveAbility: auto?.saveAbility ?? null,
            hasPlayerStats: playerStats != null,
        });
        return null;
    }
    return buildSaveDc(auto, playerStats);
}

// W10(a) owner ruling (2026-12-18) — honest failure copy for the resolve-failure
// face (family face 3): the screen states what happened and what the player can
// do; it never promises what the engine cannot deliver — no "this will succeed"
// claim, no fabricated completeness. Each clause is gated on the outcome-time
// counts so the copy only ever asserts what actually happened (a zero-progress
// failure says so; sent prompts say they resolve normally; resolved saves say
// the campaign log records them).
function resolveFailureNoteText(failure) {
    if (failure.status === 'noCombat') {
        return 'The combat state was unavailable when the resolution began — combat may have ended or been cleared. No saves were rolled.';
    }
    if (failure.status === 'clearedExternally') {
        // fixpass#816 (#744-family leg 2): the campaign state was wiped under
        // an in-flight prompt — the note states the external cause, the
        // refusal outcome (the rows below render "Save refused — no effect"),
        // and the terminal posture. Honest-copy law: no retry promise, no
        // fabricated completeness.
        return 'The campaign state was cleared or deleted externally while a save was in flight. The prompt(s) that could no longer be answered were refused with no effect. The manifestation did not complete — no summary is shown and no attunement flags or duration clock were stamped.';
    }
    let note = 'An error interrupted the resolution.';
    if (failure.resolvedCount > 0) {
        note += ' Saves resolved before the failure stand — the campaign log records them.';
    }
    if (failure.promptCount > 0) {
        note += ' Saves already prompted resolve normally — their results apply when rolled.';
    }
    if (failure.resolvedCount === 0 && failure.promptCount === 0) {
        note += ' No saves were rolled.';
    }
    return note;
}

function ElementalCreatureSelection({ chosenElement, saveType, saveDc, elementData, targets, onConfirm, onSkip }) {
    return (
        <CreatureSelectionModal
            title="Elemental Attunement"
            icon="fa-wand-magic-sparkles"
            targets={targets}
            description={`Select creatures within the ${chosenElement} manifestation. Each must make a <strong>${saveType}</strong> saving throw (DC ${saveDc}).`}
            note={elementData?.damage
                ? `On a failed save, target takes ${elementData.damage} ${elementData.damageType} damage. On a successful save, target takes half damage.`
                : `On a failed save, target suffers the ${chosenElement} effect.`}
            confirmLabel="Activate"
            confirmIcon="fa-wand-magic-sparkles"
            onConfirm={onConfirm}
            onSkip={onSkip}
        />
    );
}

// Processing-face results list — resolved rows above, waiting-save rows below,
// plus the transient "All targets resolved." note. The W10(a) resolve-failure
// face renders the SAME list (its pre-failure result rows + any prompts already
// sent), so the renderer lives here once; the gate logic (the note's
// all-resolved condition, the failure face's Retry/Cancel exits) lives inside
// these small components so the main component's top-level branch density stays
// within the lint cap. Row/note bytes are unchanged.
function ElementalProcessingResults({ results, pendingPrompts, saveDc, showAllResolved }) {
    return (
        <>
            <div className="abjure-results-list">
                {results.map(r => (
                    <div key={r.targetName} className={`abjure-result ${r.success ? 'abjure-result-success' : 'abjure-result-fail'}`}>
                        <strong>{r.targetName}</strong>: {r.refused
                            ? 'Save refused — no effect'
                            : r.dismissed
                            ? 'Save dismissed — unaffected'
                            : r.success
                            ? (r.finalDamage ?? 0) > 0
                                ? `Saved — takes ${r.finalDamage} ${r.damageType || ''} damage (${saveEquationText(r, saveDc)}, halved)`
                                : 'Saved — no effect (' + saveEquationText(r, saveDc) + ')'
                            : 'Failed — ' + (r.effect === 'speed_reduction' ? 'speed reduced by 15 ft.' : 'takes ' + (r.finalDamage ?? 0) + ' ' + (r.damageType ?? '') + ' damage (' + saveEquationText(r, saveDc) + ')') }
                    </div>
                ))}
                {pendingPrompts.map(p => (
                    <div key={p.promptId} className="abjure-result abjure-result-pending">
                        <strong>{p.targetName}</strong>: <em>Waiting for save roll...</em>
                    </div>
                ))}
            </div>
            {showAllResolved && pendingPrompts.length === 0 && results.length > 0 && (
                <p className="sp-note" style={{ marginTop: '8px' }}>All targets resolved.</p>
            )}
        </>
    );
}

// W10(a) owner ruling (2026-12-18) — family face 3 failure exits. Cancel is
// gated on pendingPrompts DRAINING: closing while a player save prompt is
// outstanding would unmount the save-result listener and orphan that prompt
// again (the exact defect this face fixes) — the waiting saves resolve through
// the normal lane first. Retry is offered ONLY on a zero-progress failure (no
// result rows, no prompts sent at outcome time), so a retry can never re-apply
// damage or re-send prompts; a partial-progress failure gets Cancel only. The
// failure face is terminal (the summary gate is blocked while resolveFailure
// is set), so no Close ever raises here. Renders null outside the failure face.
function ElementalResolveFailureActions({ failure, pendingCount, onRetry, onCancel }) {
    if (!failure || pendingCount > 0) return null;
    return (
        <div className="sp-actions">
            {failure.resolvedCount === 0 && failure.promptCount === 0 && (
                <button className="sp-roll-btn" onClick={onRetry} type="button">
                    <i className="fa-solid fa-rotate"></i> Retry
                </button>
            )}
            <button className="sp-dismiss-btn" onClick={onCancel} type="button">Cancel</button>
        </div>
    );
}

// Summary-face results list — one row per resolved target (the d20 breakdown
// byte text). Colocated with ElementalProcessingResults so both result-face
// renderers live as small named components. Row bytes are unchanged.
function ElementalSummaryResults({ results }) {
    return (
        <div className="aoe-results">
            {results.map(r => {
                const resultClass = r.success ? 'abjure-result-success' : 'abjure-result-fail';
                return (
                    <div key={r.targetName} className={resultClass}>
                        <strong>{r.targetName}</strong>: {r.refused
                            ? 'Save refused — no effect.'
                            : r.dismissed
                            ? 'Save dismissed — unaffected.'
                            : r.effect === 'speed_reduction'
                            ? r.success
                                ? `Saved (d20 ${r.roll ?? 0}+${r.saveBonus} = ${r.total}) — no effect.`
                                : `Failed (d20 ${r.roll ?? 0}+${r.saveBonus} = ${r.total}) — speed reduced by 15 ft.`
                            : <span>{r.success ? 'Saved' : 'Failed'} (d20 {r.roll ?? 0}+{r.saveBonus} = {r.total}). {r.formula} {r.damageType}: <strong>{r.formula}</strong> [{(r.rolls || []).join(', ')}] = {r.rawDamage} → <strong>{r.finalDamage}</strong> {r.damageType} damage</span>}
                    </div>
                );
            })}
        </div>
    );
}

function ElementalAttunementModal({ action, playerStats, campaignName, mapName, activeOverlay, onClose, characters }) {
    const [phase, setPhase] = useState('element');
    const [chosenElement, setChosenElement] = useState(null);
    const [targets, setTargets] = useState([]);
    const [selectedTargets, setSelectedTargets] = useState(new Set());
    const [results, setResults] = useState([]);
    const [pendingPrompts, setPendingPrompts] = useState([]);
    // fixpass#515 FACE-1: claimed-promptId ledger (fixpass#507 EyebiteEffectModal
    // idiom). The save-result listener closes over the render-snapshot
    // pendingPrompts, so two save-results for one promptId inside ONE flush
    // would both pass the findIndex and double-resolve (double damage/effect
    // application + duplicate result rows). Declared at component level so the
    // claim survives the effect's re-registration on every pendingPrompts drain.
    const claimedPromptIdsRef = useRef(new Set());
    // fixpass#816 (#744-family leg 2): once-per-face gate for the
    // external-clear failure face. Multiple orphaned prompts drain one
    // prompt-retire echo at a time, but the terminal face + the aggregate
    // disclosure row raise EXACTLY ONCE. The ref mutation is synchronous, so
    // two echoes inside one flush cannot double the face either (the
    // claimedPromptIdsRef same-flush doctrine). Never needs a reset: the face
    // is Cancel-only (no Retry re-entry path) and the ref dies with the
    // component on close.
    const clearedExternallyRaisedRef = useRef(false);

    // W10(a) owner ruling (2026-12-18) — stranding faces 2+3 exits. mapLoadError/
    // mapLoadAttempt drive the map-load ERROR SCREEN (Retry re-runs the load effect
    // via the attempt counter; Cancel is the file's own dismissal idiom). The load
    // is the manifestation's FIRST step, so both exits are truthful: nothing was
    // applied. resolveFailure/resolveAttempt drive the resolve-FAILURE face: Retry
    // re-runs the resolve effect and is offered ONLY when the failed attempt
    // committed zero progress (results AND prompts), so a retry can never
    // double-apply; the failure face is TERMINAL — the summary gate is blocked
    // while resolveFailure is set, so a failed manifestation never presents a
    // clean summary and never stamps the attunement flags/clock.
    const [mapLoadError, setMapLoadError] = useState(null);
    const [mapLoadAttempt, setMapLoadAttempt] = useState(0);
    const [resolveFailure, setResolveFailure] = useState(null);
    const [resolveAttempt, setResolveAttempt] = useState(0);

    const elementData = chosenElement ? ELEMENT_DATA[chosenElement] : null;
    const saveType = elementData?.saveType || 'DEX';
    const saveDc = computeAttunementSaveDc(action, playerStats);
    const resolveFailureNote = resolveFailure ? resolveFailureNoteText(resolveFailure) : null;

    // fix#229 sweep: removed no-op unmount effect resetting six LOCAL useState values
    // (setState after unmount is a React no-op; phase transitions live in other effects).

    // Auto-summary gate: ONLY the processing face may advance (results can only
    // populate while resolving there). The retired `!phase.startsWith('summary')`
    // also matched 'done', so handleResultsClose's setPhase('done') instantly
    // re-armed summary and a second Close tap re-committed the deactivation.
    // W10(a): resolveFailure BLOCKS the gate — a failed manifestation never
    // presents a clean summary (its Close would stamp the attunement flags +
    // duration clock for a resolution that did not complete); the failure face
    // with its Retry/Cancel exits is terminal instead.
    useEffect(() => {
        if (phase === 'processing' && !resolveFailure && pendingPrompts.length === 0 && results.length > 0) {
            setPhase('summary');
        }
    }, [pendingPrompts.length, results.length, phase, resolveFailure]);

    const handleElementChoice = (element) => {
        setChosenElement(element);
        setPhase('targets');
    };

    const handleCreatureSelectionConfirm = useCallback((selectedNames) => {
        setSelectedTargets(new Set(selectedNames));
        setPhase('processing');
    }, []);

    const handleCreatureSelectionSkip = useCallback(() => {
        onClose();
    }, [onClose]);

    // W10(a) owner ruling (2026-12-18) — family face 3 honest exit: the resolve
    // chain used to have NO rejection handler, so ANY throw in here rejected
    // UNHANDLED and stranded phase 'processing' with selectedTargets > 0 (the
    // zero-hit Cancel never showed), and any player prompts already sent
    // server-side orphaned (pendingPrompts never set → the player's
    // SavePromptModal result had no listener and went nowhere). The function now
    // catches its own failure and returns a DISCRIMINATED outcome — 'resolved' /
    // 'failed' (partial progress + the error) / 'noCombat' (the resolve-seam
    // TOCTOU variant: combat cleared/ended between enumeration and resolve — the
    // old graceful empty return that resolved with zero results/prompts and left
    // the results>0 summary gate never firing) — so the promise has NO rejection
    // path and the caller always reaches a truthful exit. Partial progress
    // returns WITH the error: the orphaned prompts get a live listener and the
    // pre-failure result rows surface.
    const resolveAllSavesAndDamage = useCallback(async (selectedNames) => {
        const results = [];
        const prompts = [];
        try {
            const combatSummary = getCombatSummary(campaignName);
            if (!combatSummary) {
                return { status: 'noCombat', results: [], prompts: [] };
            }

            // B2-8: the combatSummary player stubs feed the ENGINE apply's
            // characters option (ignoreResistance:true — the engine re-reads
            // defenses itself); the FULL-stat characters prop rides npcCtx as
            // auraCharacters so the lane's own fold can consult the aura
            // holders' computedStats (the stubs carry none — the aura fold is
            // inert on them, CLA-237 family).
            const summaryCharacters = combatSummary.creatures.filter(c => c.type === 'player') || [];

            for (const targetName of selectedNames) {
                const target = combatSummary.creatures.find(c => c.name === targetName);
                if (!target) continue;

                // fixpass#728 fleet canon (B4-1 ruling 2026-12-20): ONLY an exact
                // 'player' type takes the player-prompt branch — 'monster'-typed and
                // type-less targets auto-roll on the monster branch (the former
                // `type === 'npc'` allowlist misrouted both into the PLAYER prompt).
                const isNpc = target.type !== 'player';
                const saveBonus = target?.saveBonuses?.[normalizeSaveType(saveType).toLowerCase()] ?? 0;

                if (isNpc) {
                    const saveRoll = Math.floor(Math.random() * 20) + 1;
                    const saveTotal = saveRoll + saveBonus;
                    const success = saveTotal >= saveDc;
                    const npcCtx = { combatSummary, characters: summaryCharacters, target, targetName, saveRoll, saveTotal, saveBonus, success, saveType, saveDc, elementData, chosenElement, playerStatsName: playerStats.name, campaignName, actionName: action.name, auraCharacters: characters };
                    // Thunder dispatch fix (effect BEFORE damage): Thunder carries BOTH damage and
                    // effect:'push', and resolveNpcPushResult composes the two in one lane (damage
                    // roll + applyNpcPush on a failed save + the save-damage log row). Damage-first
                    // used to strand the whole push chain for EVERY element. An
                    // unrecognised effect falls through to the damage branch.
                    const effectResult = await resolveNpcEffectResult(elementData, npcCtx);
                    if (effectResult) {
                        results.push(effectResult);
                    } else if (elementData?.damage) {
                        results.push(await resolveNpcDamageResult(npcCtx));
                    }
                } else {
                    const prompt = queuePlayerSavePrompt({ campaignName, targetName, saveType, saveDc, playerStatsName: playerStats.name, elementData });
                    if (prompt) prompts.push(prompt);
                }
            }

            persistAndNotify(combatSummary, campaignName);
            return { status: 'resolved', results, prompts };
        } catch (error) {
            return { status: 'failed', results, prompts, error };
        }
    }, [campaignName, action.name, playerStats.name, chosenElement, elementData, saveType, saveDc, characters]);

    // W10(a) family face 3 failure handling: console disclosure + the
    // table-visible refusal-family log row (EAQ-2 discipline — the failure face
    // renders no summary, so the campaign log is the durable record), then the
    // PARTIAL PROGRESS COMMIT: prompts already sent server-side enter
    // pendingPrompts so the LIVE save-result listener picks them up (the
    // player's SavePromptModal result resolves through the normal lane instead
    // of going nowhere), and the pre-failure result rows render on the failure
    // face. resolveFailure makes the face terminal (the summary gate is blocked).
    const handleResolveFailure = useCallback((outcome) => {
        if (outcome.status === 'failed') {
            console.error('[ElementalAttunementModal] Save resolution failed:', outcome.error);
        } else {
            console.error('[ElementalAttunementModal] Save resolution failed — no combat summary at resolve time.');
        }
        const failureReason = outcome.status === 'noCombat'
            ? 'the combat state was unavailable when the resolution began (combat may have ended or been cleared)'
            : `an unexpected error interrupted the save resolution${outcome.error?.message ? ` (${outcome.error.message})` : ''}`;
        const progressDetails = outcome.results.length === 0 && outcome.prompts.length === 0
            ? 'No saves were rolled.'
            : `Partial progress committed before the failure — ${outcome.results.length} result row(s), ${outcome.prompts.length} prompt(s). Resolved saves stand, sent prompts resolve normally, and targets without a result row were not resolved.`;
        addEntry(campaignName, {
            type: 'automation',
            automationType: 'elemental_attunement_refused',
            characterName: playerStats.name,
            abilityName: action.name,
            description: `Elemental Attunement (${chosenElement}) resolution failed — ${failureReason}. ${progressDetails} No summary was committed and no attunement flags or duration clock were stamped.`,
            timestamp: Date.now(),
        }).catch((e) => { console.error('[ElementalAttunementModal] Error logging resolution failure:', e); });
        setResults(outcome.results);
        setPendingPrompts(outcome.prompts);
        setResolveFailure({
            status: outcome.status,
            resolvedCount: outcome.results.length,
            promptCount: outcome.prompts.length,
        });
    }, [campaignName, playerStats.name, action.name, chosenElement]);

    // fixpass#816 (#744-family leg 2) — admin-clear external stranding honest
    // exit. The admin-clear lane null-echoes every live savePrompt-* key
    // BEFORE the wipe (campaigns-admin.js publishPromptRetireEchoes — the
    // 2026-12-01 retire seam; clear-change-data + full-reset), and campaign
    // DELETE now rides the same seam. SavePromptModal retires its queued
    // prompt on that echo SILENTLY (no save-result / save-dismissed dispatch
    // reaches the producer — SavePromptModal.jsx:824-840), so pendingPrompts
    // used to strand forever on "Waiting for save roll..." with NO exit
    // (selectedTargets > 0 hides the dead-end Cancel; no resolveFailure means
    // no failure exits). That is the external-clear face of the #744
    // stranding family — a GM clear/delete landing mid-prompt left the player
    // a prompt whose underlying state was gone.
    // Detection: a null echo naming a key this modal still waits on = the
    // prompt's server-side state is gone. A normal resolve/dismiss can NEVER
    // false-positive: the drain (save-result / save-dismissed listener) runs
    // synchronously on the window event BEFORE SavePromptModal's clearPrompt
    // DELETE publishes the cleared-key echo (submitResultAndClear dispatches
    // :375 → clearPrompt :393), so the promptId is already out of
    // pendingPrompts when the echo arrives.
    // Honest exit (mirror #744): refuse-drain the orphaned prompt (refusal
    // row + per-prompt log row — a refused prompt never strands), raise the
    // TERMINAL failure face (the summary gate is blocked — no attunement
    // flags/clock for an incomplete manifestation), Cancel-only (progress
    // exists — promptCount ≥ 1 gates the Retry off, the landed zero-progress
    // Retry doctrine: a retry could re-apply damage or re-send prompts).
    const handlePromptRetireEcho = useCallback((event) => {
        if (!event || event.data !== null || event.key == null) return;
        const prefix = `change-${campaignName}-savePrompt-`;
        if (!event.key.startsWith(prefix)) return;
        const keySuffix = event.key.slice(prefix.length);
        // The per-promptId key shape is the ONLY shape this modal produces
        // (queuePlayerSavePrompt always generates a promptId) — the bare
        // legacy target-only key belongs to another writer's lane and is
        // never matched here (no-legacy: one canonical shape).
        const orphaned = pendingPrompts.find(p => `${p.targetName}-${p.promptId}` === keySuffix);
        if (!orphaned) return;

        console.error(`[ElementalAttunementModal] External clear detected — the save prompt for ${orphaned.targetName} can no longer be answered; refusing the stranded prompt.`);
        refusePlayerSaveResolution({
            campaignName, targetName: orphaned.targetName, promptId: orphaned.promptId,
            reason: 'the campaign state was cleared or deleted externally while the save prompt was in flight — the prompt can no longer be answered',
            playerStatsName: playerStats.name, actionName: action.name, chosenElement, saveType, saveDc,
            setResults, setPendingPrompts,
        });
        if (!clearedExternallyRaisedRef.current) {
            clearedExternallyRaisedRef.current = true;
            // The face's durable record (the failure face renders no summary —
            // face-3 discipline): the external cause + the terminal posture.
            addEntry(campaignName, {
                type: 'automation',
                automationType: 'elemental_attunement_refused',
                characterName: playerStats.name,
                abilityName: action.name,
                description: `Elemental Attunement (${chosenElement}) — the campaign was cleared or deleted externally while a save prompt was in flight. The outstanding prompt(s) were refused with no effect. No summary was committed and no attunement flags or duration clock were stamped.`,
                timestamp: Date.now(),
            }).catch((e) => { console.error('[ElementalAttunementModal] Error logging external-clear refusal:', e); });
            setResolveFailure({ status: 'clearedExternally', resolvedCount: results.length, promptCount: pendingPrompts.length });
        }
    }, [pendingPrompts, results, campaignName, playerStats.name, action.name, chosenElement, saveType, saveDc]);

    useEffect(() => {
        if (phase === 'targets') {
            if (activeOverlay) {
                // fixpass⚠#354 (family face 1): NO null-summary bail here — the enumeration
                // authority's own guard IS the declared null-cs contract: getAffectedCreatures
                // (aoeService.js:19 — !combatSummary?.creatures ⇒ []) returns the zero-hit
                // shape, which lands on the fixpass#352-adjudicated dead-end face (Cancel).
                // The bail used to strand phase 'targets' (renders null, onClose never fires,
                // the parent's modal state stuck open — a blank-modal stranding face).
                const cs = getCombatSummary(campaignName);

                let players = [];
                let placedItems = [];

                if (mapName) {
                    (async () => {
                        try {
                            const mapData = await loadMapData(campaignName, mapName);
                            if (mapData) {
                                players = mapData.players || [];
                                placedItems = (mapData.placedItems || []).filter(item => item.type === 'npc' && item.name);
                            }
                            const affected = getAffectedCreatures(activeOverlay, players, placedItems, cs);
                            const targetList = affected.map(a => ({
                                name: a.creature.name,
                                type: a.creature.type,
                                currentHp: a.creature.currentHp,
                                maxHp: a.creature.maxHp,
                            }));
                            setTargets(targetList);
                            setSelectedTargets(new Set(targetList.map(t => t.name)));
                            setPhase('processing');
                        } catch (e) {
                            console.error('[ElementalAttunementModal] Error loading map data:', e);
                            // W10(a) owner ruling (2026-12-18) — family face 2: the
                            // catch used to log and ABANDON — phase stayed 'targets',
                            // which renders null, with NO exit (the strand). The ruled
                            // honest exit is the ERROR SCREEN with Retry/Cancel: the
                            // load is the manifestation's FIRST step, so nothing was
                            // applied — Retry re-attempts the load (the attempt counter
                            // re-runs this effect) and Cancel closes without applying
                            // anything. Both exits are truthful.
                            setMapLoadError(e);
                        }
                    })();
                } else {
                    const affected = getAffectedCreatures(activeOverlay, players, placedItems, cs);
                    const targetList = affected.map(a => ({
                        name: a.creature.name,
                        type: a.creature.type,
                        currentHp: a.creature.currentHp,
                        maxHp: a.creature.maxHp,
                    }));
                    setTargets(targetList);
                    setSelectedTargets(new Set(targetList.map(t => t.name)));
                    setPhase('processing');
                }
            } else {
                // fixpass⚠#354 (family face 1): fleet null-safe degradation — a null summary
                // enumerates to an EMPTY roster (SleepModal:23 / MistyWandererModal:15
                // idiom), which the picker's OWN zero-target face already renders ("No
                // targets available." + inert Activate + Skip/Escape exit — byte-identical
                // to the existing empty-board behavior). The bail used to strand phase
                // 'targets' (renders null, onClose never fires — a blank-modal face).
                const cs = getCombatSummary(campaignName);

                const targetList = (cs?.creatures ?? [])
                    .map(c => ({
                        name: c.name,
                        type: c.type,
                        currentHp: c.currentHp,
                        maxHp: c.maxHp,
                    }));
                setTargets(targetList);
                setPhase('creatureSelection');
            }
        }
    }, [phase, activeOverlay, campaignName, mapName, mapLoadAttempt, playerStats.name]);

    // W10(a) resolve seam (family face 3): the outcome is no longer
    // fire-and-forget — a 'failed'/'noCombat' outcome routes to the honest exit
    // (handleResolveFailure): partial progress commits (orphaned prompts get the
    // LIVE save-result listener), the failure is disclosed (console + the
    // refusal-family log row), and the processing face renders the failure note
    // with its Retry/Cancel exits. resolveAttempt re-runs the resolve for Retry.
    useEffect(() => {
        if (phase === 'processing' && selectedTargets.size > 0) {
            resolveAllSavesAndDamage(Array.from(selectedTargets)).then((outcome) => {
                if (outcome.status === 'resolved') {
                    setResults(outcome.results);
                    setPendingPrompts(outcome.prompts);
                    return;
                }
                handleResolveFailure(outcome);
            });
        }
    }, [phase, selectedTargets, resolveAllSavesAndDamage, resolveAttempt, handleResolveFailure]);

    useEffect(() => {
        if (pendingPrompts.length === 0) return;
        const handleSaveEvent = async (event) => {
            const detail = event.detail;
            if (!detail || !detail.promptId) return;

            const pendingIndex = pendingPrompts.findIndex(p => p.promptId === detail.promptId);
            if (pendingIndex === -1) return;

            // fixpass#515 FACE-1: claim SYNCHRONOUSLY before any application —
            // the same-flush duplicate dies here, so resolution happens exactly
            // ONCE (the tail drain alone cannot stop it: both handlers share the
            // stale pendingPrompts closure until React re-renders). fixpass#507
            // idiom. The two refuse paths below are TERMINAL (they drain the
            // prompt with a refusal row), so the claim is never released — a
            // hung lookup keeps the claim per the No-Game-Timers constitution.
            if (claimedPromptIdsRef.current.has(detail.promptId)) return;
            claimedPromptIdsRef.current.add(detail.promptId);

            const targetName = pendingPrompts[pendingIndex].targetName;

            // run2#1977 leg (b) FIXED — no-fallback doctrine: the damage echo is
            // the queue's rolled rawDamage round-tripped by SavePromptModal
            // (buildResultDispatchDetail echoes current.rawDamage). A
            // damage-branch result WITHOUT it refuses loudly instead of
            // fabricating a zero — the old `detail.rawDamage ?? 0` silently
            // zeroed the promised 1d10. The effect branch queues NO rawDamage
            // by design (Cold pin) and is untouched by this guard.
            if (elementData?.damage && detail.rawDamage == null) {
                refusePlayerSaveResolution({
                    campaignName, targetName, promptId: detail.promptId,
                    reason: `the save result carried no rawDamage echo (the ${elementData.damage} prompt's rolled damage never arrived)`,
                    playerStatsName: playerStats.name, actionName: action.name, chosenElement, saveType, saveDc,
                    setResults, setPendingPrompts,
                });
                return;
            }

            const success = detail.success;
            const saveBonus = detail.saveBonus ?? 0;
            const rawDamage = detail.rawDamage;

            // run2#1977 leg (c) FIXED — a null combat summary at resolve time
            // used to drop the result silently (early return): the prompt
            // stranded pending forever with no log. Now the same loud refusal
            // shape. The guard stays PRE-BRANCH (its defect position): both
            // the damage and effect lanes refuse rather than strand.
            const combatSummary = getCombatSummary(campaignName);
            if (!combatSummary) {
                refusePlayerSaveResolution({
                    campaignName, targetName, promptId: detail.promptId,
                    reason: 'the combat summary was unavailable when the save result arrived',
                    playerStatsName: playerStats.name, actionName: action.name, chosenElement, saveType, saveDc,
                    setResults, setPendingPrompts,
                });
                return;
            }

            const logEntry = {
                type: 'roll',
                characterName: playerStats.name,
                rollType: 'save-damage',
                name: action.name,
                targetName,
                saveType: saveType.toLowerCase(),
                saveDc,
                saveResult: success ? 'success' : 'failure',
                saveRoll: detail.roll ?? 0,
                saveBonus,
                saveRawRolls: [detail.roll ?? 0],
                timestamp: Date.now(),
            };

            // PLAYER FACE stays damage-first ON PURPOSE (adjudicated 2026-12-14, Thunder
            // dispatch fix): Thunder carries BOTH damage and effect:'push', and reordering
            // here would route Thunder into the speed_reduction lane and silently drop its
            // 1d6. Wave 7(a) (owner ruling 2026-12-18) COMPLETED the feature: the
            // player-side push resolver (applyPlayerPush) now wires Thunder's 10 ft push
            // onto failed-save player targets through the SAME canonical
            // registerTargetEffect lane as the NPC face — the fixpass#35 documented gap is
            // CLOSED; the damage-first ordering stands.
            if (elementData?.damage) {
                await applyAttunementSaveDamage({ detail, targetName, success, saveBonus, rawDamage, combatSummary, logEntry, setResults, elementData, campaignName, playerName: playerStats.name, characters });
                // Player-side push resolver (Wave 7(a) ruling): AFTER the damage (the
                // adjudicated damage-first order). The resolver's own `!success` +
                // push-effect gate mirrors the NPC face's push lane — Thunder's 10 ft
                // push lands on a FAILED save only.
                applyPlayerPush({ success, targetName, elementData, actionName: action.name, campaignName });
            } else {
                applyAttunementSaveEffect({ detail, targetName, success, saveBonus, setResults, elementData, campaignName, playerName: playerStats.name, actionName: action.name, chosenElement, saveType, saveDc });
            }

            setPendingPrompts(prev => prev.filter(p => p.promptId !== detail.promptId));
        };

        const handleDismissedEvent = (event) => {
            const detail = event.detail;
            if (!detail || !detail.promptId) return;

            const pending = pendingPrompts.find(p => p.promptId === detail.promptId);
            if (!pending) return;

            // Dismiss hygiene (save-dismissed sweep family, 2026-11-05): drain
            // the un-rolled Dismiss with a neutral "dismissed — no effect" row +
            // save_dismissed log row. Without this the "Waiting for save roll..."
            // view (which has NO buttons) stranded forever.
            logSaveDismissed(campaignName, { casterName: playerStats.name, abilityName: action.name, targetName: pending.targetName, saveDc, saveType, logPrefix: '[ElementalAttunementModal]' });
            setResults(prev => (prev.some(r => r.targetName === pending.targetName) ? prev : [...prev, dismissedNoEffectResult(pending.targetName)]));
            setPendingPrompts(prev => prev.filter(p => p.promptId !== detail.promptId));
        };

        window.addEventListener('save-result', handleSaveEvent);
        window.addEventListener('save-dismissed', handleDismissedEvent);
        return () => {
            window.removeEventListener('save-result', handleSaveEvent);
            window.removeEventListener('save-dismissed', handleDismissedEvent);
        };
    }, [pendingPrompts.length, campaignName, action.name, playerStats.name, chosenElement, elementData, saveType, saveDc, pendingPrompts, characters]);

    const handleSkip = useCallback(() => {
        onClose();
    }, [onClose]);

    // W10(a) Retry exits: each re-runs the failed step by bumping its attempt
    // counter (the effect dependency re-fires the load / resolve) and clearing
    // the failure state. Cancel on both faces is the file's OWN dismissal idiom
    // (handleSkip → onClose).
    const handleMapLoadRetry = useCallback(() => {
        setMapLoadError(null);
        setMapLoadAttempt(attempt => attempt + 1);
    }, []);

    const handleResolveRetry = useCallback(() => {
        setResolveFailure(null);
        setResolveAttempt(attempt => attempt + 1);
    }, []);

    const handleResultsClose = useCallback(() => {
        // Self-guard: the commit below is EXACTLY-ONCE per results face. Close is
        // only reachable from 'summary' and 'done' is terminal (the processing-only
        // summary gate can never re-arm it), so any re-entrant/stale tap is inert.
        if (phase !== 'summary') return;
        // OWNER DURATION LAW — lane-5 RESOLVED (owner rulings Q1 + Q12,
        // 2026-11-29): Elemental Attunement is a 10-MINUTE manifestation.
        // The 2024 classes.json row is internally consistent now — prose
        // "The effects last for 10 minutes." AND automation.duration
        // "10_minutes" — and the engine rides the authored row through the
        // canonical owner-law parser clauseDurationClock (minutes×10
        // at 1 round = 6 seconds ⇒ {rounds: 100, until: 'combat'}, the
        // universal elapsed-time ladder class for ≥1 min <1 h). The
        // lane-5 REVIEW (2026-11-29) had documented the tension: this arm
        // used to be a rounds: Infinity + expireOnCreatureName MONK-NEXT-
        // TURN release (shape-(a) creature-anchor design-hold) contradicting
        // both authored values — RETIRED by the Q1 ruling. Shared lifecycle
        // KEPT and CONFIRMED INTENDED (owner): the clear-list below ends the
        // manifestation flags + Stride of the Elements buff + Elemental
        // Epitome + Destructive Stride keys together at whichever seam hits
        // first — the 100-round maturity (expireStaleEffects turn seam,
        // ungated) or a 'combat'-class sweep (the roller's own new initiative
        // roll via clearAllExpirationEffects, initiativeProcessing.js:71 —
        // which FIRES this entry's release effects there, so
        // Initiative.jsx clearPlayerRoundFlags :111-112 stays a redundant
        // belt-and-braces flag null of the same flags; a short or long rest).
        // Epitome/Stride carry NO clocks of their own: pure runtime keys
        // gated on elementalAttunementActive with round-value once-per-turn
        // latches — they now live/expire with the full 10 minutes.
        // Unparseable authored duration ⇒ LOUD ABORT BEFORE any write (no-clock
        // law: never fabricate one; console.error + zero-write census, dragonWings
        // loud-detect precedent — abort rather than throw so the Close handler can
        // never crash the sheet on a data hole).
        const armedDuration = clauseDurationClock(action.automation?.duration);
        if (!armedDuration) {
            console.error('[ElementalAttunementModal] Elemental Attunement automation row carries no parseable ≥1-minute duration — refusing to stamp state or arm a clock', {
                actionName: action.name, duration: action.automation?.duration,
            });
            // EAQ-2 (owner ruling 2026-11-29): the loud abort is also TABLE
            // VISIBLE. Follows the established refusal-row pattern —
            // type 'automation' + automationType '<slug>_refused' (e.g.
            // elemental_absorption_refused, chilling_gaze_refused (immunity)
            // in MonsterCardHelpers). The log row is the ONLY write on this
            // path: zero-state-write census still holds (no flags, no buffs,
            // no clock).
            addEntry(campaignName, {
                type: 'automation',
                automationType: 'elemental_attunement_refused',
                characterName: playerStats.name,
                abilityName: action.name,
                description: `Elemental Attunement refused — the automation row carries no parseable ≥1-minute duration (authored duration byte: ${JSON.stringify(action.automation?.duration ?? null)}). No effect applied — no state stamped, no clock armed.`,
                timestamp: Date.now(),
            }).catch((e) => { console.error('[ElementalAttunementModal] Error logging attunement refusal:', e); });
            return;
        }
        // Q9 display law: authored time-words straight off the row (the
        // ×10 round math stays in the enforcement code).
        const durationWords = String(action.automation.duration).replace(/_/g, ' ');

        setRuntimeValue(playerStats.name, 'elementalAttunementActive', true, campaignName);
        setRuntimeValue(playerStats.name, 'elementalAttunementElement', chosenElement, campaignName);

        addExpiration({ attackerName: playerStats.name, targetName: playerStats.name, effects: [
                { type: 'clear_runtime_value', creatureName: playerStats.name, key: 'elementalAttunementActive' },
                { type: 'clear_runtime_value', creatureName: playerStats.name, key: 'elementalAttunementElement' },
                { type: 'remove_active_buff', buffName: 'Stride of the Elements' },
                { type: 'clear_runtime_value', creatureName: playerStats.name, key: 'elementalEpitomeActive' },
                { type: 'clear_runtime_value', creatureName: playerStats.name, key: 'epitomeResistanceType' },
                { type: 'clear_runtime_value', creatureName: playerStats.name, key: 'epitomeEmpoweredUsedRound' },
                // CLA-113: deactivation must also drop the epitome resistance activeBuffs
                // entry, the numeric +20 speed_boost buff, and the Destructive Stride
                // keys — otherwise epitome state leaks past Attunement expiry.
                { type: 'remove_active_buff', buffName: 'Elemental Epitome' },
                { type: 'remove_active_buff', buffName: 'Destructive Stride' },
                { type: 'clear_runtime_value', creatureName: playerStats.name, key: 'destructiveStrideActive' },
                { type: 'clear_runtime_value', creatureName: playerStats.name, key: 'destructiveStrideDamageType' },
                { type: 'clear_runtime_value', creatureName: playerStats.name, key: '_Destructive_Stride_usedRound' },
            ], campaignName, rounds: armedDuration.rounds, until: armedDuration.until });

        addEntry(campaignName, {
            type: 'ability_use',
            characterName: playerStats.name,
            abilityName: action.name,
            description: `${playerStats.name}'s <strong>Elemental Attunement (${chosenElement})</strong> lasts ${durationWords}.`,
        }).catch((e) => { console.error('[ElementalAttunementModal] Error logging expiration:', e); });

        setPhase('done');
        onClose();
    }, [phase, playerStats.name, campaignName, chosenElement, action.name, action.automation?.duration, onClose]);
    // Entrance focus + stranded-close restore (backlog 2026-11-17 sp-overlay adoption).
    const overlayRef = React.useRef(null);
    useOverlayEntranceFocus(overlayRef);

    // owner ruling 6.5 (2026-12-21) — validate-first DC refusal face. The row's
    // saveDc contract is unresolvable (computeAttunementSaveDc returned null:
    // missing saveDc:'ability' + saveAbility, or no playerStats). This face
    // REPLACES every phase face, so the phase machine never advances, no save
    // is rolled, and nothing is written — the null→0 silent-success laundering
    // is dead (a null DC never reaches the `saveTotal >= saveDc` comparison).
    // Honest copy (W10(a) discipline): what happened + what the player can do;
    // Cancel is the file's own dismissal idiom (handleSkip → onClose).
    if (saveDc === null) {
        return (
            <div className="sp-overlay" ref={overlayRef}>
                <div className="sp-modal">
                    <div className="sp-header">
                        <i className="fa-solid fa-wand-magic-sparkles"></i> Elemental Attunement
                    </div>
                    <div className="sp-body">
                        <p>The Elemental Attunement automation row carries no resolvable save DC contract. The row must declare a saveDc of 'ability' with a saveAbility.</p>
                        <p className="sp-note">No saves were rolled and no effects were written. Cancel to close without applying anything.</p>
                    </div>
                    <div className="sp-actions">
                        <button className="sp-dismiss-btn" onClick={handleSkip} type="button">Cancel</button>
                    </div>
                </div>
            </div>
        );
    }

    // W10(a) owner ruling (2026-12-18) — family face 2: the map-load failure
    // ERROR SCREEN. Honest copy: what happened (the map could not be loaded, so
    // the manifestation area cannot be enumerated) + what the player can do
    // (Retry the load, or cancel). "Nothing has been applied" is provable here:
    // the load is the manifestation's FIRST step — no save was rolled, no effect
    // written, no log row (the zero-partial-writes contract the stranding pin
    // already proved).
    if (mapLoadError) {
        return (
            <div className="sp-overlay" ref={overlayRef}>
                <div className="sp-modal">
                    <div className="sp-header">
                        <i className="fa-solid fa-wand-magic-sparkles"></i> Elemental Attunement
                    </div>
                    <div className="sp-body">
                        <p>The map "{mapName}" could not be loaded. Elemental Attunement cannot determine which creatures are inside the manifestation area.</p>
                        <p className="sp-note">Nothing has been applied — no saves were rolled and no effects were written. Retry to attempt the load again, or cancel to close without applying anything.</p>
                    </div>
                    <div className="sp-actions">
                        <button className="sp-roll-btn" onClick={handleMapLoadRetry} type="button">
                            <i className="fa-solid fa-rotate"></i> Retry
                        </button>
                        <button className="sp-dismiss-btn" onClick={handleSkip} type="button">Cancel</button>
                    </div>
                </div>
            </div>
        );
    }

    if (phase === 'element') {
        return (
            <div className="sp-overlay" ref={overlayRef}>
                <div className="sp-modal">
                    <div className="sp-header">
                        <i className="fa-solid fa-wand-magic-sparkles"></i> Elemental Attunement
                    </div>
                    <div className="sp-body">
                        <p>Choose the element for your manifestation:</p>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginTop: '16px' }}>
                            {Object.entries(ELEMENT_DATA).map(([name, data]) => (
                                <button
                                    key={name}
                                    className="sp-roll-btn"
                                    style={{
                                        display: 'flex',
                                        alignItems: 'center',
                                        gap: '12px',
                                        padding: '12px 16px',
                                        textAlign: 'left',
                                        margin: '0',
                                    }}
                                    onClick={() => handleElementChoice(name)}
                                >
                                    <i className={`fa-solid ${data.icon}`} style={{ fontSize: '1.4em', width: '30px', textAlign: 'center' }}></i>
                                    <div>
                                        <strong>{name}</strong>
                                        <div style={{ fontSize: '0.85em', opacity: 0.8, marginTop: '2px' }}>
                                            {ELEMENT_DESCRIPTIONS[name]}
                                        </div>
                                    </div>
                                </button>
                            ))}
                        </div>
                    </div>
                    <div className="sp-actions">
                        <button className="sp-dismiss-btn" onClick={handleSkip}>Cancel</button>
                    </div>
                </div>
            </div>
        );
    }

    if (phase === 'creatureSelection') {
        return (
            <ElementalCreatureSelection
                chosenElement={chosenElement}
                saveType={saveType}
                saveDc={saveDc}
                elementData={elementData}
                targets={targets}
                onConfirm={handleCreatureSelectionConfirm}
                onSkip={handleCreatureSelectionSkip}
            />
        );
    }

    if (phase === 'processing') {
        return (
            <div className="sp-overlay" ref={overlayRef} onClick={() => {}}>
                <div className="sp-modal" onClick={e => e.stopPropagation()}>
                    <div className="sp-header">
                        <i className="fa-solid fa-wand-magic-sparkles"></i> Elemental Attunement ({chosenElement})
                    </div>
                    <div className="sp-body">
                        {resolveFailure ? (
                            <p className="sp-note">{resolveFailureNote}</p>
                        ) : (
                            <p>Resolving {saveType} saving throws (DC {saveDc})...</p>
                        )}
                        <ElementalProcessingResults results={results} pendingPrompts={pendingPrompts} saveDc={saveDc} showAllResolved={!resolveFailure} />
                    </div>
                    {/* fixpass#352: the resolve effect gates on selectedTargets.size > 0 — a
                        zero-hit overlay (empty manifestation area, or tokens with no map
                        position that getAffectedCreatures skips) enters 'processing' with
                        nothing ever to resolve, and the results-gated summary/Close never
                        raise: the button-less face stranded with no dismissal path (was the
                        phase-flow FLAG pin). Surface this file's OWN dismissal idiom — the
                        element phase's Cancel (handleSkip → onClose) — on exactly that
                        dead-end condition; the mid-resolution click-guard and the phase
                        machine stay untouched. */}
                    {selectedTargets.size === 0 && (
                        <div className="sp-actions">
                            <button className="sp-dismiss-btn" onClick={handleSkip}>Cancel</button>
                        </div>
                    )}
                    <ElementalResolveFailureActions failure={resolveFailure} pendingCount={pendingPrompts.length} onRetry={handleResolveRetry} onCancel={handleSkip} />
                </div>
                {/* fixpass#816 (#744-family leg 2): the prompt-retire-echo
                    detection lane is live exactly while prompts can be
                    outstanding — pendingPrompts only ever populates in
                    'processing' (the resolve effect runs here; the summary
                    gate drains it before any other phase renders). Subscriber
                    reuses the ONE shared campaign SSE connection (sseClient
                    multiplexes; never a second EventSource). */}
                <Subscriber campaignName={campaignName} handleEvent={handlePromptRetireEcho} />
            </div>
        );
    }

    if (phase === 'summary' && results.length > 0) {
        return (
            <div className="sp-overlay" ref={overlayRef}>
                <div className="sp-modal">
                    <div className="sp-header">
                        <i className="fa-solid fa-wand-magic-sparkles"></i> Elemental Attunement ({chosenElement}) — Results
                    </div>
                    <div className="sp-body">
                        <div className="aoe-summary">
                            <div className="aoe-damage-info">Save DC {saveDc} {saveType}</div>
                            <ElementalSummaryResults results={results} />
                        </div>
                    </div>
                    <div className="sp-actions">
                        <button className="sp-roll-btn" onClick={handleResultsClose} type="button">
                            <i className="fa-solid fa-check"></i> Close
                        </button>
                    </div>
                </div>
            </div>
        );
    }

    return null;
}

export default ElementalAttunementModal;