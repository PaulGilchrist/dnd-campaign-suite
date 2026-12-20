import React, { useState, useCallback, useRef } from 'react';
import { setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { sendSavePrompt, sendSaveResult } from '../../../../services/combat/conditions/savePromptService.js';
import { logSaveDismissed, parseRetiredSavePromptEcho, findPendingSavePromptByKeySuffix, refusedNoEffectResult, logSaveRefusedExternally } from '../../../../services/automation/common/savePrompt.js';
import { dismissedNoEffectResult } from './AreaEffectSaveFlow.utils.js';
import Subscriber from '../../../common/Subscriber.jsx';
import { rollExpression } from '../../../../services/dice/diceRoller.js';
import { addEntry } from '../../../../services/ui/logService.js';
import utils from '../../../../services/ui/utils.js';
import { logHealingToSSE } from '../../../../services/automation/common/healingRoll.js';
import { applyHealingToTarget } from '../../../../services/rules/combat/applyHealing.js';
import { applyDamageToTarget, computeDamageAfterEvasion, hasEvasionForSave, normalizeSaveType } from '../../../../services/rules/combat/applyDamage.js';
import AreaEffectTargetModalBase from './AreaEffectTargetModalBase.jsx';
import { renderTargetList, logSaveEntry, persistAndNotify } from './AreaEffectTargetModalBase.utils.jsx';
import { confirmSaveAttackPickerSpend, hasSaveAttackPickerSpendLane } from '../../../../services/automation/handlers/combat/saveAttackHandler.js';
import { setApplyBusy } from './areaEffectModalInstances.js';
import './SaveAttackHealModal.css';

function computeHealEvasionDamage(combatSummary, targetName, rawDamage, success, saveType) {
    const targetChar = (combatSummary.creatures?.filter(c => c.type === 'player') || []).find(c => c.name === targetName);
    const evasionEffects = targetChar?.computedStats?.evasionEffects;
    const evasionActive = hasEvasionForSave(evasionEffects, normalizeSaveType(saveType));
    return computeDamageAfterEvasion(rawDamage, success, 'half', evasionActive);
}

// fixpass#630 (census :1163): async + awaited engine call (applyDamage.js:1286) —
// un-awaited, the log row's `applyResult?.finalDamage ?? finalDamage` ALWAYS fell
// back to the pre-resistance value (Promise.finalDamage is undefined). Awaited,
// the log row carries the applied damage; the fallback stays only for the
// null-refusal leg.
async function applyAndLogHealNpcDamage({ combatSummary, campaignName, featureName, attackerName, saveDc, saveType, damageExpression, damageType, characters, targetName, success, saveRollTotal, saveBonus, rawDamage, finalDamage, damageRoll }) {
    if (finalDamage <= 0) return;
    const applyResult = await applyDamageToTarget(combatSummary, targetName, finalDamage, [damageType], { campaignName, characters: characters, ignoreResistance: false, attackerName: attackerName, suppressHpLog: false });

    addEntry(campaignName, {
        type: 'roll', characterName: attackerName, rollType: 'save-damage',
        name: featureName, formula: damageExpression,
        rolls: damageRoll?.rolls ?? [], total: rawDamage, modifier: damageRoll?.modifier ?? 0,
        damageType, targetName, saveType, saveDc, dcSuccess: 'half',
        saveResult: success ? 'success' : 'failure',
        saveRoll: saveRollTotal, saveBonus,
        saveRawRolls: [saveRollTotal, saveRollTotal],
        finalDamage: applyResult?.finalDamage ?? finalDamage,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[SaveAttackHealModal] Error logging damage:', e); });
}

async function resolveHealNpcTarget({ combatSummary, campaignName, featureName, attackerName, saveDc, saveType, damageExpression, damageType, characters, targetName, saveBonus }) {
    const saveRoll = rollExpression('1d20');
    const saveRollTotal = saveRoll?.total ?? 0;
    const saveTotal = saveRollTotal + saveBonus;
    const success = saveTotal >= saveDc;

    const damageRoll = rollExpression(damageExpression);
    const rawDamage = damageRoll?.total ?? 0;

    const finalDamage = computeHealEvasionDamage(combatSummary, targetName, rawDamage, success, saveType);

    sendSaveResult(campaignName, targetName, {
        promptId: utils.guid(),
        success,
        roll: saveRollTotal,
        total: saveTotal,
        saveBonus,
        rawRolls: [saveRollTotal, saveRollTotal],
    });

    logSaveEntry({ campaignName, featureName, attackerName, targetName, saveDc, saveType, success, total: saveTotal, rolls: [saveRollTotal], bonus: saveBonus });

    // fixpass#630: awaited so each NPC's damage lands before the next target's
    // resolution (deterministic per-target log/persist order).
    await applyAndLogHealNpcDamage({ combatSummary, campaignName, featureName, attackerName, saveDc, saveType, damageExpression, damageType, characters, targetName, success, saveRollTotal, saveBonus, rawDamage, finalDamage, damageRoll });

    return { targetName, success, roll: saveRollTotal, total: saveTotal, saveBonus, rawDamage, finalDamage };
}

function buildHealLastAttackPayload({ attackerName, damageExpression, damageType, featureName, saveDc, saveType, targets, lastNpcResult }) {
    return {
        attackerName,
        targetName: lastNpcResult.targetName,
        d20: lastNpcResult.roll,
        d20Rolls: [lastNpcResult.roll],
        bonus: 0,
        total: lastNpcResult.total,
        rollType: 'attack',
        saveType: saveType || null,
        saveDc: saveDc,
        saveResult: lastNpcResult.success ? 'success' : 'failure',
        damageFormula: damageExpression || null,
        damageName: featureName || null,
        damageType: damageType || null,
        rawDamage: lastNpcResult.rawDamage || 0,
        primaryDamage: lastNpcResult.rawDamage || 0,
        primaryDamageType: damageType || null,
        actualDamage: lastNpcResult.finalDamage || 0,
        damageApplied: lastNpcResult.finalDamage > 0,
        affectedTargets: targets,
        timestamp: Date.now(),
    };
}

function rollAndComputeSaveDamage(combatSummary, targetName, damageExpression, success, saveType) {
    const damageRoll = rollExpression(damageExpression);
    const rawDamage = damageRoll?.total ?? 0;
    // Same evasion-aware 'half' adjudication as the NPC lane at :46 —
    // success pays floor(raw/2) (0 under active Evasion), failure pays full.
    const finalDamage = computeHealEvasionDamage(combatSummary, targetName, rawDamage, success, saveType);
    return { damageRoll, rawDamage, finalDamage };
}

// fix#156: adjudicated save damage applies on BOTH outcomes. Every disk row routed
// here through saveAttackHandler grants half on a successful save ("Land's Aid",
// 2024/classes.json: half damage on a successful CON save) — half must land, not
// just display. Mirrors this file's NPC lane (applyAndLogHealNpcDamage applies any
// finalDamage > 0) and SaveAttackAoeModal's prompt lane (:1775 applyPlayerSaveDamage).
// fixpass#630 (census :1163): async + awaited engine call (applyDamage.js:1286) —
// un-awaited, the log row's `applyResult?.finalDamage ?? finalDamage` ALWAYS fell
// back to the pre-resistance value. Awaited, the log row carries the applied
// damage; the fallback stays only for the null-refusal leg.
async function applyAndLogSaveDamage({ campaignName, attackerName, featureName, damageExpression, damageType, targetName, saveType, saveDc, saveRoll, saveBonus, success, damageRoll, rawDamage, finalDamage, combatSummary }) {
    if (finalDamage <= 0) return;
    const characters = combatSummary?.creatures?.filter(c => c.type === 'player') || [];
    const applyResult = await applyDamageToTarget(combatSummary, targetName, finalDamage, [damageType], { campaignName, characters: characters, ignoreResistance: false, attackerName: attackerName, suppressHpLog: false });
    addEntry(campaignName, {
        type: 'roll', characterName: attackerName, rollType: 'save-damage',
        name: featureName, formula: damageExpression,
        rolls: damageRoll?.rolls ?? [], total: rawDamage, modifier: damageRoll?.modifier ?? 0,
        damageType, targetName, saveType, saveDc, dcSuccess: 'half',
        saveResult: success ? 'success' : 'failure',
        saveRoll, saveBonus,
        saveRawRolls: [saveRoll, saveRoll],
        finalDamage: applyResult?.finalDamage ?? finalDamage,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[SaveAttackHealModal] Error logging player damage:', e); });
}

function buildSaveAttackPayload({ attackerName, targetName, detail, success, saveType, saveDc, damageExpression, featureName, damageType, rawDamage, finalDamage }) {
    return {
        attackerName,
        targetName,
        d20: detail.roll ?? 0,
        d20Rolls: [detail.roll ?? 0],
        bonus: detail.saveBonus ?? 0,
        total: detail.total ?? 0,
        rollType: 'attack',
        saveType: saveType || null,
        saveDc: saveDc,
        saveResult: success ? 'success' : 'failure',
        damageFormula: damageExpression || null,
        damageName: featureName || null,
        damageType: damageType || null,
        rawDamage: rawDamage || 0,
        primaryDamage: rawDamage || 0,
        primaryDamageType: damageType || null,
        actualDamage: finalDamage || 0,
        damageApplied: finalDamage > 0,
        timestamp: Date.now(),
    };
}

function SaveAttackHealModal({ combatSummary, attackerName, attackerPos, saveDc, campaignName, mapData, featureName, saveType, rangeFeet, damageExpression, damageType, healExpression, action, playerStats, onClose, shape, attackerGridX, attackerGridY }) {
    const [healedTarget, setHealedTarget] = useState(null);
    const [healResult, setHealResult] = useState(null);
    // W10(a) unpaid-refusal face (SP-005 transport, local variant — this lane
    // has no CreatureSelectionModal host): the confirm leg's cost refusal
    // (bucket drained while the picker dwelled) keeps the picker open with
    // the honest copy. Zero writes; a retry re-arms (the note clears on the
    // next confirm attempt).
    const [unpaidRefusal, setUnpaidRefusal] = useState(null);
    // fixpass#871 (:1127 BATCH-4 fleet — #816 retire-echo honest-exit idiom):
    // the external-clear terminal face + the once-per-face synchronous gate +
    // the live-queue mirror (the base's own ctxRef idiom). The terminal face
    // also gates the post-resolution HEAL step off — a refused cast heals
    // nothing (Cancel-only; the zero-progress doctrine gates Retry off).
    const [clearedExternally, setClearedExternally] = useState(false);
    const clearedExternallyRaisedRef = useRef(false);
    const laneCtxRef = useRef(null);

    const resolveAllSavesAndDamage = useCallback(async (targets) => {
        const results = [];
        const prompts = [];
        const characters = combatSummary?.creatures?.filter(c => c.type === 'player') || [];
        let lastNpcResult = null;

        for (const targetName of targets) {
            const target = combatSummary.creatures.find(c => c.name === targetName);
            // fixpass#728 fleet canon (B4-1 ruling 2026-12-20): ONLY an exact
            // 'player' type takes the player-prompt branch — 'monster'-typed and
            // type-less targets auto-roll on the monster branch (the former
            // `type === 'npc'` allowlist misrouted both into the PLAYER prompt).
            const isNpc = !target || target.type !== 'player';
            const saveBonus = target?.saveBonuses?.[normalizeSaveType(saveType).toLowerCase()] ?? 0;

            if (isNpc) {
                // fixpass#630: awaited — the NPC lane's damage now lands before the
                // next target resolves (deterministic per-target order).
                lastNpcResult = await resolveHealNpcTarget({ combatSummary, campaignName, featureName, attackerName, saveDc, saveType, damageExpression, damageType, characters, targetName, saveBonus });
                results.push(lastNpcResult);
            } else {
                const promptId = utils.guid();
                sendSavePrompt(campaignName, { promptId, targetName, saveType, saveDc, sourceName: attackerName });
                prompts.push({ promptId, targetName });
            }
        }

        if (lastNpcResult) {
            await setRuntimeValue('campaign', 'lastAttack', buildHealLastAttackPayload({ attackerName, damageExpression, damageType, featureName, saveDc, saveType, targets, lastNpcResult }), campaignName);
        }

        return { results, prompts };
    }, [combatSummary, campaignName, damageExpression, damageType, featureName, attackerName, saveDc, saveType]);

    const handleApplyOverride = useCallback(async (ctx) => {
        if (ctx.selected.size === 0) return;

        // W10(a) SPEND ON CONFIRM (owner ruling 2026-12-19 BATCH 5 item 5,
        // saveAttackHeal lane): the apply IS this picker's confirm — the
        // saveAttackHandler cost lane (Channel Divinity / Wild Shape /
        // tracked uses) spends HERE; handle() gated only, so a Cancel/dwell
        // wastes nothing. Lane-less actions take no await — their confirm
        // dispatch stays byte-identical.
        if (hasSaveAttackPickerSpendLane(action)) {
            const refusal = await confirmSaveAttackPickerSpend(action, playerStats, campaignName, shape);
            if (refusal) {
                // Honest refusal, ZERO spend: release the base's page-wide
                // apply latch (the refusal committed nothing — the base's own
                // catch-release takes this exact release, minus the misleading
                // error log), keep the picker open with the danger face.
                setApplyBusy(false);
                setUnpaidRefusal(refusal.payload.description);
                return;
            }
        }
        setUnpaidRefusal(null);
        ctx.setProcessing(true);

        addEntry(campaignName, {
            type: 'ability_use', characterName: attackerName, abilityName: featureName,
            description: `${featureName}: Selecting ${ctx.selected.size} target(s) for save (DC ${saveDc} ${saveType})`,
            timestamp: Date.now(),
        }).catch((e) => { console.error('[SaveAttackHealModal] Error logging feature use:', e); });

        const { results, prompts } = await resolveAllSavesAndDamage(Array.from(ctx.selected));
        persistAndNotify(ctx.combatSummary, campaignName);
        ctx.setResults(results);
        ctx.setPendingPrompts(prompts);
    }, [campaignName, attackerName, saveDc, saveType, featureName, action, playerStats, shape, resolveAllSavesAndDamage]);

    // fixpass#515 FACE-1: claimed-promptId ledger (fixpass#507 EyebiteEffectModal
    // idiom). The base forwards the render-snapshot ctx, so two save-results for
    // one promptId inside ONE flush would both pass the findIndex below and
    // double-resolve — this handler rolls AND applies damage at its first await
    // (fixpass#630), so the duplicate would double-dip the HP ledger; the claim
    // below lands synchronously ahead of both legs.
    const claimedPromptIdsRef = useRef(new Set());

    const handleSaveResultOverride = useCallback(async (event, ctx) => {
        const detail = event.detail;
        if (!detail || !detail.promptId) return;

        const pendingIndex = ctx.pendingPrompts.findIndex(p => p.promptId === detail.promptId);
        if (pendingIndex === -1) return;

        // Claim SYNCHRONOUSLY before the first await — the same-flush duplicate
        // dies here, so resolution happens exactly ONCE (the tail drain alone
        // cannot stop it: both handlers share the stale pendingPrompts closure
        // until React re-renders). No release path: this handler has no
        // abort-and-keep-pending branch — every outcome drains the prompt.
        if (claimedPromptIdsRef.current.has(detail.promptId)) return;
        claimedPromptIdsRef.current.add(detail.promptId);

        const targetName = ctx.pendingPrompts[pendingIndex].targetName;
        const success = detail.success;
        // Normalize the prompt answer once (server may omit roll/total/saveBonus).
        const saveRoll = detail.roll ?? 0;
        const saveTotal = detail.total ?? 0;
        const saveBonus = detail.saveBonus ?? 0;

        logSaveEntry({ campaignName, featureName, attackerName, targetName, saveDc, saveType, success, total: saveTotal, rolls: [saveRoll], bonus: saveBonus });

        const { damageRoll, rawDamage, finalDamage } = rollAndComputeSaveDamage(combatSummary, targetName, damageExpression, success, saveType);
        // fixpass#630: awaited — the damage lands before the lastAttack stamp and
        // the result row below (deterministic order; see the #515 claim note above).
        await applyAndLogSaveDamage({ campaignName, attackerName, featureName, damageExpression, damageType, targetName, saveType, saveDc, saveRoll, saveBonus, success, damageRoll, rawDamage, finalDamage, combatSummary });

        await setRuntimeValue('campaign', 'lastAttack', buildSaveAttackPayload({ attackerName, targetName, detail, success, saveType, saveDc, damageExpression, featureName, damageType, rawDamage, finalDamage }), campaignName);

        persistAndNotify(ctx.combatSummary, campaignName);
        ctx.setResults(prev => [...prev, {
            targetName, success, roll: saveRoll, total: saveTotal,
            saveBonus, rawDamage, finalDamage,
        }]);
        ctx.setPendingPrompts(prev => prev.filter(p => p.promptId !== detail.promptId));
    }, [campaignName, attackerName, saveDc, featureName, saveType, damageExpression, damageType, combatSummary]);

    // Dismiss hygiene (save-dismissed sweep family, 2026-11-05): drain the
    // queue's un-rolled Dismiss with a neutral "dismissed — no damage" row +
    // save_dismissed log row (no damage applied) so the base's all-resolved
    // gate fires instead of the buttonless "Waiting for save roll..." freeze.
    const handleSaveDismissedOverride = useCallback((event, ctx) => {
        const detail = event.detail;
        if (!detail || !detail.promptId) return;

        const pending = ctx.pendingPrompts.find(p => p.promptId === detail.promptId);
        if (!pending) return;

        logSaveDismissed(campaignName, { casterName: attackerName, abilityName: featureName, targetName: pending.targetName, saveDc, saveType, logPrefix: '[SaveAttackHealModal]' });

        ctx.setResults(prev => [...prev, { ...dismissedNoEffectResult(pending.targetName), rawDamage: 0, finalDamage: 0 }]);
        ctx.setPendingPrompts(prev => prev.filter(p => p.promptId !== detail.promptId));
    }, [campaignName, attackerName, saveDc, featureName, saveType]);

    // fixpass#871 (:1127 BATCH-4 fleet — #816 retire-echo honest-exit): the
    // admin-clear / campaign-DELETE lanes null-echo every live savePrompt-*
    // key before the wipe (campaigns-admin.js publishPromptRetireEchoes) and
    // SavePromptModal retires its queued prompt SILENTLY on that echo — no
    // save-result / save-dismissed reaches this producer, so the pending row
    // used to strand the "Waiting for save roll..." face and the base's
    // all-resolved gate forever — and with it the post-resolution HEAL step
    // (the buttonless freeze). Detection rides the ONE shared campaign SSE
    // connection (Subscriber; never a second EventSource). A normal save can
    // NEVER false-positive: the drain runs synchronously on the window event
    // BEFORE SavePromptModal's clearPrompt DELETE publishes the cleared-key
    // echo, and laneCtxRef mirrors the base's re-rendered LIVE queue — the
    // membership check misses a drained prompt (the #816 falsifier, pinned
    // per-face). Honest exit: refuse-drain through this file's own row
    // vocabulary (refusal row + save_refused log row + queue drain) + the
    // TERMINAL Cancel-only face (renderActions gates the heal step off; no
    // damage applied, no healing performed).
    const handlePromptRetireEcho = useCallback((event) => {
        const keySuffix = parseRetiredSavePromptEcho(event, campaignName);
        if (!keySuffix) return;
        const ctx = laneCtxRef.current;
        const orphaned = findPendingSavePromptByKeySuffix(ctx?.pendingPrompts, keySuffix);
        if (!orphaned) return;

        console.error(`[SaveAttackHealModal] External clear detected — the save prompt for ${orphaned.targetName} can no longer be answered; refusing the stranded prompt.`);
        ctx.setResults(prev => (prev.some(r => r.targetName === orphaned.targetName) ? prev : [...prev, { ...refusedNoEffectResult(orphaned.targetName), rawDamage: 0, finalDamage: 0 }]));
        ctx.setPendingPrompts(prev => prev.filter(p => p.promptId !== orphaned.promptId));
        logSaveRefusedExternally(campaignName, { casterName: attackerName, abilityName: featureName, targetName: orphaned.targetName, saveDc, saveType, logPrefix: '[SaveAttackHealModal]' });

        if (!clearedExternallyRaisedRef.current) {
            clearedExternallyRaisedRef.current = true;
            // The face's durable record (the terminal face renders no summary —
            // face-3 discipline): the external cause + the terminal posture.
            addEntry(campaignName, {
                type: 'automation',
                automationType: 'save_refused',
                characterName: attackerName,
                abilityName: featureName,
                description: `${featureName} — the campaign was cleared or deleted externally while a save prompt was in flight. The outstanding prompt(s) were refused with no effect. No damage was applied and no healing was performed.`,
                timestamp: Date.now(),
            }).catch((e) => { console.error('[SaveAttackHealModal] Error logging external-clear refusal:', e); });
            setClearedExternally(true);
        }
    }, [campaignName, attackerName, featureName, saveDc, saveType]);

    const handleHeal = useCallback((ctx) => {
        if (!healedTarget) return;
        ctx.setProcessing(true);

        const rollResult = rollExpression(healExpression);
        if (!rollResult) { ctx.setProcessing(false); return; }

        const healAmount = rollResult.total;
        // Canonical HP source: combatSummary.currentHp for monsters, runtime currentHitPoints for players (modifyHitPoints)
        const healResultObj = applyHealingToTarget(ctx.combatSummary, healedTarget, healAmount, campaignName);
        if (!healResultObj) { ctx.setProcessing(false); return; }
        const { newHp, actualHeal } = healResultObj;
        const targetCreature = ctx.combatSummary?.creatures?.find(c => c.name === healedTarget);
        const maxHp = healResultObj.maxHp ?? targetCreature?.maxHp ?? newHp;

        persistAndNotify(ctx.combatSummary, campaignName);

        logHealingToSSE(campaignName, { targetName: healedTarget, sourceName: featureName, actualHeal, newHp, maxHp });

        setHealResult({ targetName: healedTarget, healAmount, actualHeal, newHp, maxHp, formula: healExpression });

        addEntry(campaignName, {
            type: 'roll', name: featureName, characterName: attackerName, rollType: 'healing',
            targetName: healedTarget, formula: healExpression, total: healAmount,
            rolls: rollResult.rolls, bonus: 0, timestamp: Date.now(),
        }).catch((e) => { console.error('[SaveAttackHealModal] Error:', e); });

    }, [healedTarget, healExpression, campaignName, attackerName, featureName]);

    const renderBody = (ctx) => {
        // fixpass#871: mirror the base's fresh ctx during render (the base's
        // own ctxRef idiom) — the retire-echo detector reads the LIVE queue
        // from here, never a stale closure.
        laneCtxRef.current = ctx;
        if (!ctx.processing && !ctx.allResolved) {
            return (
                <>
                    {unpaidRefusal && (
                        <p className="sp-note sp-note-danger" role="alert" data-testid="picker-unpaid-refusal">
                            <i className="fa-solid fa-triangle-exclamation"></i> {unpaidRefusal} Nothing was spent — adjust your selection and confirm again, or Cancel.
                        </p>
                    )}
                    <p>Select creatures within {rangeFeet} feet. Each must make a <strong>{saveType}</strong> saving throw (DC {saveDc}).</p>
                    <p className="sp-note">On a failed save, target takes {damageExpression} {damageType} damage. On a successful save, target takes half damage.</p>
                    <p className="sp-note">After resolving saves, select one creature to heal for {healExpression} HP.</p>
                    <p className="sp-note">Targets selected: {ctx.selected.size}/{ctx.eligibleTargets.length}</p>
                    {renderTargetList({ eligibleTargets: ctx.eligibleTargets, selected: ctx.selected, toggleTarget: ctx.toggleTarget })}
                </>
            );
        }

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
                            <strong>{r.targetName}</strong>: {r.refused
                                ? 'Save refused — no effect'
                                : r.dismissed
                                    ? 'Save dismissed — no damage'
                                    : r.success
                                        ? r.finalDamage > 0
                                            ? `Saved — takes ${r.finalDamage} ${damageType} damage (rolled ${r.rawDamage}, halved)`
                                            : `Saved — takes no damage (rolled ${r.rawDamage})`
                                        : `Failed — takes ${r.finalDamage} ${damageType} damage (rolled ${r.rawDamage})`}
                        </div>
                    ))}
                    {ctx.pendingPrompts.map(p => (
                        <div key={p.promptId} className="abjure-result abjure-result-pending">
                            <strong>{p.targetName}</strong>: <em>Waiting for save roll...</em>
                        </div>
                    ))}
                </div>
                {ctx.allResolved && !clearedExternally && (
                    <>
                        <p className="sp-note save-attack-heal-resolved-note">All targets resolved.</p>
                        <p>Select one creature to heal for {healExpression} HP:</p>
                        <div className="abjure-targets-list">
                            {ctx.results.map(r => (
                                <label key={r.targetName} className={`abjure-target-row ${healedTarget === r.targetName ? 'abjure-target-selected' : ''}`}>
                                    <input type="radio" name="healTarget" checked={healedTarget === r.targetName} onChange={() => setHealedTarget(r.targetName)} />
                                    <span className="abjure-target-name">{r.targetName}</span>
                                </label>
                            ))}
                        </div>
                        {healResult && (
                            <div className="abjure-result abjure-result-success save-attack-heal-result">
                                <strong>{healResult.targetName}</strong> healed for <strong>{healResult.healAmount}</strong> HP (actual: {healResult.actualHeal}). Current HP: {healResult.newHp} / {healResult.maxHp}.
                            </div>
                        )}
                    </>
                )}
            </>
        );
    };

    const renderActions = (ctx) => {
        // fixpass#871: the external-clear face is TERMINAL Cancel-only — the
        // landed zero-progress doctrine gates Retry off, and the post-
        // resolution HEAL step (allResolved) never presents for a refused
        // cast: a refused save heals nothing.
        if (clearedExternally) {
            return (
                <button className="sp-dismiss-btn" onClick={onClose} type="button">Cancel</button>
            );
        }
        if (!ctx.processing && !ctx.allResolved) {
            return (
                <>
                    <button className="sp-roll-btn" onClick={ctx.handleApply} disabled={ctx.selected.size === 0 || ctx.processing} type="button">
                        <i className="fa-solid fa-dice-d20"></i> {featureName} ({ctx.selected.size} target{ctx.selected.size !== 1 ? 's' : ''})
                    </button>
                    <button className="sp-dismiss-btn" onClick={onClose} type="button">Cancel</button>
                </>
            );
        }

        if (ctx.allResolved) {
            if (healResult) {
                return <button className="sp-roll-btn" onClick={onClose} type="button">Done</button>;
            }
            return (
                <>
                    <button className="sp-roll-btn" onClick={() => handleHeal(ctx)} disabled={!healedTarget} type="button">
                        <i className="fa-solid fa-heart"></i> Heal Selected ({healExpression})
                    </button>
                    <button className="sp-dismiss-btn" onClick={onClose} type="button">Cancel</button>
                </>
            );
        }

        return null;
    };

    const extraState = { healedTarget, setHealedTarget, healResult, setHealResult, handleHeal };

    return (
        <>
            <AreaEffectTargetModalBase
                combatSummary={combatSummary} attackerName={attackerName} attackerPos={attackerPos}
                saveDc={saveDc} campaignName={campaignName} mapData={mapData}
                featureName={featureName} saveType={saveType} rangeFeet={rangeFeet}
                onClose={onClose} icon="fa-solid fa-dice-d20"
                handleApplyOverride={handleApplyOverride} handleSaveResultOverride={handleSaveResultOverride}
                handleSaveDismissedOverride={handleSaveDismissedOverride}
                extraState={extraState} renderBody={renderBody} renderActions={renderActions}
                shape={shape} attackerGridX={attackerGridX} attackerGridY={attackerGridY}
            />
            {/* fixpass#871: the prompt-retire-echo detection lane rides the ONE
                shared campaign SSE connection (sseClient multiplexes) and stays
                mounted for the modal's whole life — subsequent orphan echoes
                drain one prompt each against the live queue while the terminal
                face stands. */}
            <Subscriber campaignName={campaignName} handleEvent={handlePromptRetireEcho} />
        </>
    );
}

export default SaveAttackHealModal;
