import React, { useState, useCallback, useMemo, useRef } from 'react';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../../services/ui/logService.js';
import { getCombatSummary } from '../../../../services/encounters/combatData.js';
import { storeSpellLastAttack, addTargetResult } from '../../../../services/automation/common/damageRollback.js';
import { addExpiration } from '../../../../services/rules/effects/expirations.js';
import { isConditionImmune2024 } from '../../../../services/rules/features/charmImmunity.js';
import CreatureSelectionModal from './CreatureSelectionModal.jsx';
import { persistAndNotify } from './AreaEffectTargetModalBase.utils.jsx';
import {
    usePendingPromptsCleanup,
    useSaveResultListener,
    useSaveDismissedListener,
    dismissedNoEffectResult,
    rollNpcSave,
    issuePlayerSavePrompt,
    logAbilityUseSelection,
} from './AreaEffectSaveFlow.utils.js';
import { logSaveDismissed, parseRetiredSavePromptEcho, findPendingSavePromptByKeySuffix, logSaveRefusedExternally } from '../../../../services/automation/common/savePrompt.js';
import { sweepClassForRounds } from '../../../../services/rules/effects/durationLadder.js';
import Subscriber from '../../../common/Subscriber.jsx';
import { useOverlayEntranceFocus } from '../../../../hooks/ui/useOverlayEntranceFocus.js';
import { writeTargetEffectsBucket } from '../../../../services/combat/conditions/targetEffectsBucket.js'

// G2 fix (owner ruling 2026-11-29 D1=B — fix#32-Hex BACKSTOP clock). Component
// lane: PURE durationLadder leaf (never drags the queue engine graph into a
// component). Tasha's Hideous Laughter authored 'Up to 1 minute' (disk 5e,
// concentration:true) / 2024 'Concentration, up to 1 minute' ⇒ 10 rounds ×(1
// round = 6 s), class DERIVED via sweepClassForRounds(10)='combat'. BACKSTOP
// ONLY — CONCENTRATION remains the primary ender (concentrationService.js:289
// clearPendingExpirations, untouched); the repeat-WIS-save lane ends it earlier
// by RAW; whichever seam/clock hits first. Mirrors tashasLaughterHandler.js.
const concentrationBackstopClock = { rounds: 10, until: sweepClassForRounds(10) };

// Ruling 5.7 (owner ruling 2026-12-21) — the 2024 GENERAL condition-immunity
// oracle resolution for Tasha's Hideous Laughter, on the MODAL-INLINE
// resolution face (ledger #35). The registered handler enforces the same gate
// (tashasLaughterHandler.js tashasLaughterImmuneCondition); this modal
// resolves saves INLINE on the dominant player-cast path, so the SAME oracle
// is consulted here — same check (isConditionImmune2024, never a
// reimplementation), same matched-label return. BOOK: condition immunity
// applies REGARDLESS of the resolution lane. Tasha's imposes Prone AND
// Incapacitated — BOTH PHB conditions — so a 2024 target immune to EITHER
// automatically succeeds (all-or-nothing — the whole effect is suppressed, no
// partial application). Tasha's carries NO per-spell immunity clause in either
// edition → this 2024 gate STANDS ALONE.
async function tashasLaughterImmuneCondition(target, characters) {
    if (await isConditionImmune2024(target, characters, 'prone')) return 'Prone';
    if (await isConditionImmune2024(target, characters, 'incapacitated')) return 'Incapacitated';
    return null;
}

function buildLaughterConditionEntry(targetName, actionName) {
    return {
        type: 'condition',
        action: 'applied',
        characterName: targetName,
        condition: 'Prone, Incapacitated',
        reason: actionName,
        note: `${targetName} is Prone and Incapacitated by Tasha's Hideous Laughter. The target can't end the Prone condition on itself.`,
        timestamp: Date.now(),
    };
}

function buildLaughterSaveResultEntry({ casterName, targetName, saveDc, saveType, success, detail }) {
    return {
        type: 'save_result',
        characterName: casterName,
        targetName,
        saveDc: saveDc,
        saveType,
        success,
        roll: detail.roll ?? 0,
        total: detail.total ?? 0,
        saveBonus: detail.saveBonus ?? 0,
        description: `${targetName} ${success ? 'succeeded on' : 'failed'} ${saveType} save (DC ${saveDc}, rolled ${detail.roll ?? 0}${(detail.saveBonus ?? 0) !== 0 ? ' + ' + detail.saveBonus : ''} = ${detail.total ?? 0})${success ? '' : ' and is Prone and Incapacitated.'}`,
        timestamp: Date.now(),
    };
}

function buildLaughterTargetResult(targetName, success, detail) {
    return {
        targetName,
        saveResult: success ? 'success' : 'failure',
        roll: detail.roll ?? 0,
        total: detail.total ?? 0,
        conditions: success ? [] : ['prone', 'incapacitated'],
        appliedDamage: 0,
    };
}

function finishLaughterResolution(allResults, actionName, onClose, setPopupHtml) {
    const failedResults = allResults.filter(r => !r.success);
    const dismissedCount = allResults.filter(r => r.dismissed).length;
    const savedCount = allResults.filter(r => r.success && !r.dismissed).length;
    if (failedResults.length > 0 || dismissedCount > 0) {
        const failedNames = failedResults.map(r => r.targetName).join(', ');
        const dismissedClause = dismissedCount > 0 ? ` ${dismissedCount} save(s) dismissed — unaffected.` : '';
        const popupDesc = failedResults.length > 0
            ? `${failedResults.length} creature(s) failed their save and are Prone and Incapacitated: ${failedNames}. ${savedCount} creature(s) saved.${dismissedClause}`
            : `Tasha's Hideous Laughter: no creature failed the save. ${savedCount} creature(s) saved.${dismissedClause}`;
        if (setPopupHtml) {
            setTimeout(() => {
                setPopupHtml({
                    type: 'automation_info',
                    name: actionName,
                    description: popupDesc,
                });
            }, 0);
        }
    }
    setTimeout(() => onClose(), 500);
}

function TashasLaughterModal({
    action,
    playerStats,
    campaignName,
    saveType,
    saveDc,
    characters,
    spellSlotLevel,
    metamagicHeighten,
    onClose,
    setPopupHtml,
}) {
    const [pendingPrompts, setPendingPrompts] = useState([]);
    usePendingPromptsCleanup(setPendingPrompts);
    const [heightenTarget, setHeightenTarget] = useState(null);
    const allResultsRef = useRef([]);
    // fixpass#515 FACE-1: claimed-promptId ledger (fixpass#507 EyebiteEffectModal
    // idiom). This listener closes over the render-snapshot pendingPrompts, so
    // two save-results for one promptId inside ONE flush would both pass the
    // findIndex below and double-resolve — allResultsRef would stack a duplicate
    // tally row and the conditions/target result/log pair would double-land.
    const claimedPromptIdsRef = useRef(new Set());

    // fixpass#871 (:1127 BATCH-4 fleet — #816 retire-echo honest-exit idiom;
    // B4-9 #875-template adoption): the external-clear terminal face + the
    // once-per-face synchronous gate. This file has NO processing/results
    // face of its own (its normal terminal is the drain-to-close inside
    // finishLaughterResolution), so the terminal is a minimal sp-overlay face
    // in the app's modal vocabulary — Cancel-only (the zero-progress doctrine
    // gates Retry off). The ref mutation is synchronous, so two retire echoes
    // inside ONE flush raise the aggregate disclosure row EXACTLY ONCE (the
    // claimedPromptIdsRef same-flush doctrine). Never needs a reset: the face
    // is terminal and the ref dies with the component on close.
    const [clearedExternally, setClearedExternally] = useState(false);
    const clearedExternallyRaisedRef = useRef(false);

    // Entrance focus + stranded-close restore for the TERMINAL face's
    // .sp-overlay root (backlog 2026-11-17 sp-overlay adoption — the
    // MassSuggestionModal terminal-face precedent, ready-gated per the hook's
    // ListenerHost lane): the face mounts INSIDE this component's render on
    // the clearedExternally flip, so `ready` holds the tier until the face
    // exists — the effect then pulls focus to the face's Cancel and the
    // cleanup restores a stranded focus on close.
    const overlayRef = useRef(null);
    useOverlayEntranceFocus(overlayRef, clearedExternally);

    // NaN-guard at the seam (fix#39 strict-presence + fix#121 never-null-interpolate):
    // spellSlotLevel scales the target cap (2024 spells.json "one additional creature for
    // each spell slot level above 1"; disk level 1: spells.json:5422 / 2024 spells.json:13307).
    // Math.max(1, undefined) is NaN, and CreatureSelectionModal's NaN-tolerant guards
    // (:54 `!maxTargets` is true for NaN, :88 `length >= NaN` is false) never bind —
    // selection would go unlimited. Missing/non-finite level binds at the spell's
    // minimum slot (1), matching the producer floor in tashasHideousLaughterService.js:3.
    const safeSlotLevel = Number.isFinite(spellSlotLevel) ? spellSlotLevel : 1;
    const maxTargets = Math.max(1, safeSlotLevel);

    const applyLaughterConditionsToTarget = useCallback((targetName, campaignName, dc, casterName) => {
        const storedConditions = getRuntimeValue(targetName, 'activeConditions', campaignName) || [];
        const conditions = Array.isArray(storedConditions) ? storedConditions : [];
        const filtered = conditions.filter(c =>
            String(c).toLowerCase() !== 'prone' &&
            String(c).toLowerCase() !== 'incapacitated'
        );
        setRuntimeValue(targetName, 'activeConditions', [...filtered, 'prone', 'incapacitated'], campaignName);

        const existingMeta = getRuntimeValue(targetName, 'activeConditionMeta', campaignName) || {};
        setRuntimeValue(targetName, 'activeConditionMeta', {
            ...existingMeta,
            prone: {
                ...(existingMeta.prone || {}),
                dc,
                ability: 'wis',
            },
            incapacitated: {
                ...(existingMeta.incapacitated || {}),
                dc,
                ability: 'wis',
            },
        }, campaignName);

        addExpiration({ attackerName: casterName, targetName, effects: [
            { type: 'condition', condition: 'prone' },
            { type: 'condition', condition: 'incapacitated' },
        ], campaignName, rounds: concentrationBackstopClock.rounds, until: concentrationBackstopClock.until });

        const allTargetEffects = [...getRuntimeValue('campaign', 'targetEffects') || []];
        const existingIndex = allTargetEffects.findIndex(
            te => te.target === targetName && te.effect === 'tashas_hideous_laughter' && te.source === casterName
        );
        const laughterEffect = {
            target: targetName,
            effect: 'tashas_hideous_laughter',
            source: casterName,
            dc,
            duration: 'concentration',
            conditions: ['prone', 'incapacitated'],
        };
        if (existingIndex >= 0) {
            allTargetEffects[existingIndex] = laughterEffect;
        } else {
            allTargetEffects.push(laughterEffect);
        }
        writeTargetEffectsBucket(allTargetEffects, campaignName);
    }, []);

    const resolveAllSaves = useCallback(async (selectedNames) => {
        const combatSummary = getCombatSummary(campaignName);
        if (!combatSummary) return { results: [], prompts: [] };

        const results = [];
        const prompts = [];
        const casterName = playerStats.name;

        storeSpellLastAttack(campaignName, {
            casterName,
            spellName: action.name,
            saveType,
            saveDc: saveDc,
            attackScope: 'single',
            // fixpass#1260 (S225 staged plan batch 2 — Tasha's modal stamp): the
            // in-scope spellSlotLevel prop IS the resolved/paid level (the
            // service throws validate-first when both slot faces are missing, so
            // the payload always carries it — #1253 trace §3/§7 step 3). Prop
            // read as-is: the destructure (:122) has NO default, so an absent
            // prop stays undefined → the producer's honest-absent face (the
            // resolver falls to the attackName lookup) — never fabricated.
            overchannelSpellLevel: spellSlotLevel,
        });

        for (const targetName of selectedNames) {
            const target = combatSummary.creatures.find(c => c.name === targetName);
            if (!target) continue;

            // Ruling 5.7 (owner ruling 2026-12-21) — the 2024 GENERAL
            // condition-immunity rule (2024 PHB p.28): a 2024 creature immune
            // to a condition AUTOMATICALLY SUCCEEDS on effects imposing it,
            // regardless of the resolution lane. The registered handler
            // enforces this gate; this modal resolves saves INLINE on the
            // dominant player-cast path, so the SAME oracle is consulted here
            // — same auto-success face as the handler (null-roll success
            // ledger + immune save_result row naming the matched condition,
            // zero condition writes, no prompt). ALL-OR-NOTHING (#34(iv)):
            // immunity to EITHER PHB condition suppresses the whole effect.
            // The immune target counts as SAVED in the local tally (the
            // popup's saved count — the handler lane's savedCount++ mirror).
            // The roster rides the payload (#35 transport) and reaches the
            // oracle BY REFERENCE (caller purity — never stamped onto the
            // caller's object).
            const immuneCondition = await tashasLaughterImmuneCondition(target, characters);
            if (immuneCondition) {
                await addTargetResult(campaignName, {
                    targetName,
                    saveResult: 'success',
                    roll: null,
                    total: null,
                    conditions: [],
                    appliedDamage: 0,
                });
                await addEntry(campaignName, {
                    type: 'save_result',
                    characterName: casterName,
                    targetName,
                    saveDc,
                    saveType,
                    success: true,
                    description: `${targetName} automatically succeeds on the save against ${action.name} (immune to the ${immuneCondition} condition).`,
                    timestamp: Date.now(),
                }).catch((e) => { console.error('[TashasLaughterModal] Error logging save result:', e); });
                results.push({ targetName, success: true, roll: null, total: 0, saveBonus: 0, conditionApplied: false });
                continue;
            }

            // fixpass#728 fleet canon (B4-1 ruling 2026-12-20): ONLY an exact
            // 'player' type takes the player-prompt branch — 'monster'-typed and
            // type-less targets auto-roll on the monster branch (the former
            // `type === 'npc'` allowlist misrouted both into the PLAYER prompt).
            const isNpc = target.type !== 'player';
            const disadvantage = heightenTarget === targetName;

            if (isNpc) {
                const { saveBonus, saveRoll, saveTotal, success } = rollNpcSave(target, saveType, saveDc, disadvantage);

                if (success) {
                    await addEntry(campaignName, {
                        type: 'save_result',
                        characterName: casterName,
                        targetName,
                        saveDc: saveDc,
                        saveType,
                        success: true,
                        roll: saveRoll,
                        total: saveTotal,
                        saveBonus,
                        description: `${targetName} succeeded on ${saveType} save (DC ${saveDc}, rolled ${saveRoll} + ${saveBonus} = ${saveTotal})`,
                        timestamp: Date.now(),
                    }).catch((e) => { console.error('[TashasLaughterModal] Error logging save result:', e); });

                    addTargetResult(campaignName, {
                        targetName,
                        saveResult: 'success',
                        roll: saveRoll,
                        total: saveTotal,
                        conditions: [],
                        appliedDamage: 0,
                    });

                    results.push({ targetName, success: true, roll: saveRoll, total: saveTotal, saveBonus, conditionApplied: false });
                } else {
                    applyLaughterConditionsToTarget(targetName, campaignName, saveDc, casterName);

                    await addEntry(campaignName, {
                        type: 'condition',
                        action: 'applied',
                        characterName: targetName,
                        condition: 'Prone, Incapacitated',
                        reason: action.name,
                        note: `${targetName} is Prone and Incapacitated by Tasha's Hideous Laughter. The target can't end the Prone condition on itself.`,
                        timestamp: Date.now(),
                    }).catch((e) => { console.error('[TashasLaughterModal] Error logging condition:', e); });

                    await addEntry(campaignName, {
                        type: 'save_result',
                        characterName: casterName,
                        targetName,
                        saveDc: saveDc,
                        saveType,
                        success: false,
                        roll: saveRoll,
                        total: saveTotal,
                        saveBonus,
                        description: `${targetName} failed ${saveType} save (DC ${saveDc}, rolled ${saveRoll} + ${saveBonus} = ${saveTotal}) and is Prone and Incapacitated.`,
                        timestamp: Date.now(),
                    }).catch((e) => { console.error('[TashasLaughterModal] Error logging save result:', e); });

                    addTargetResult(campaignName, {
                        targetName,
                        saveResult: 'failure',
                        roll: saveRoll,
                        total: saveTotal,
                        conditions: ['prone', 'incapacitated'],
                        appliedDamage: 0,
                    });

                    results.push({ targetName, success: false, roll: saveRoll, total: saveTotal, saveBonus, conditionApplied: true });
                }
            } else {
                prompts.push(issuePlayerSavePrompt(campaignName, { targetName, saveType, saveDc, casterName, payloadExtra: { disadvantage } }));
            }
        }

        persistAndNotify(getCombatSummary(campaignName), campaignName);

        return { results, prompts };
    }, [campaignName, playerStats.name, action.name, saveDc, saveType, heightenTarget, applyLaughterConditionsToTarget, characters, spellSlotLevel]);

    const handleSaveResult = useCallback(async (event) => {
        const detail = event.detail;
        if (!detail || !detail.promptId) return;

        const pendingIndex = pendingPrompts.findIndex(p => p.promptId === detail.promptId);
        if (pendingIndex === -1) return;

        // Claim SYNCHRONOUSLY before the first await — the same-flush duplicate
        // dies here, so resolution happens exactly ONCE (the tail drain alone
        // cannot stop it: both handlers share the stale pendingPrompts closure
        // until React re-renders). No release path: this handler has no
        // abort-and-keep-pending branch — every outcome drains the prompt.
        if (claimedPromptIdsRef.current.has(detail.promptId)) return;
        claimedPromptIdsRef.current.add(detail.promptId);

        const targetName = pendingPrompts[pendingIndex].targetName;
        const success = detail.success;
        const casterName = playerStats.name;

        if (!success) {
            applyLaughterConditionsToTarget(targetName, campaignName, saveDc, casterName);
            await addEntry(campaignName, buildLaughterConditionEntry(targetName, action.name)).catch((e) => { console.error('[TashasLaughterModal] Error logging condition:', e); });
        }
        await addEntry(campaignName, buildLaughterSaveResultEntry({ casterName, targetName, saveDc, saveType, success, detail })).catch((e) => { console.error('[TashasLaughterModal] Error logging save result:', e); });
        addTargetResult(campaignName, buildLaughterTargetResult(targetName, success, detail));

        persistAndNotify(getCombatSummary(campaignName), campaignName);

        allResultsRef.current = [...allResultsRef.current, {
            targetName,
            success,
            roll: detail.roll ?? 0,
            total: detail.total ?? 0,
            saveBonus: detail.saveBonus ?? 0,
            conditionApplied: !success,
        }];

        setPendingPrompts(prompts => {
            const updated = prompts.filter(p => p.promptId !== detail.promptId);
            if (updated.length === 0) {
                finishLaughterResolution(allResultsRef.current, action.name, onClose, setPopupHtml);
            }
            return updated;
        });
    }, [campaignName, saveDc, saveType, pendingPrompts, applyLaughterConditionsToTarget, playerStats.name, action.name, onClose, setPopupHtml]);

    // Dismiss hygiene (save-dismissed sweep family, 2026-11-05): drain the
    // un-rolled Dismiss with a save_dismissed log row and a neutral
    // dismissed-no-effect tally entry; a dismissed target never becomes Prone
    // or Incapacitated. Drain-to-empty rides the SAME finishLaughterResolution
    // close path as a resolved save.
    const handleSaveDismissed = useCallback(async (event) => {
        const detail = event.detail;
        if (!detail || !detail.promptId) return;

        const pendingIndex = pendingPrompts.findIndex(p => p.promptId === detail.promptId);
        if (pendingIndex === -1) return;

        const targetName = pendingPrompts[pendingIndex].targetName;

        await logSaveDismissed(campaignName, {
            casterName: playerStats.name,
            abilityName: action.name,
            targetName,
            saveDc,
            saveType,
            logPrefix: '[TashasLaughterModal]',
        });

        allResultsRef.current = [...allResultsRef.current, dismissedNoEffectResult(targetName)];

        setPendingPrompts(prompts => {
            const updated = prompts.filter(p => p.promptId !== detail.promptId);
            if (updated.length === 0) {
                finishLaughterResolution(allResultsRef.current, action.name, onClose, setPopupHtml);
            }
            return updated;
        });
    }, [campaignName, saveDc, saveType, pendingPrompts, playerStats.name, action.name, onClose, setPopupHtml]);

    useSaveResultListener(pendingPrompts, handleSaveResult, campaignName);
    useSaveDismissedListener(pendingPrompts, handleSaveDismissed, campaignName);

    // fixpass#871 (:1127 BATCH-4 fleet — #816 retire-echo honest-exit; B4-9):
    // the admin-clear / campaign-DELETE lanes null-echo every live
    // savePrompt-* key before the wipe (campaigns-admin.js
    // publishPromptRetireEchoes) and SavePromptModal retires its queued
    // prompt SILENTLY on that echo — no save-result / save-dismissed reaches
    // this producer, so the pending row used to strand: the drain-to-close
    // terminal (finishLaughterResolution) never fired and the picker dwelled
    // forever with NO exit. Detection rides the ONE shared campaign SSE
    // connection (Subscriber; never a second EventSource). A normal save can
    // NEVER false-positive: the drain runs synchronously on the window event
    // BEFORE SavePromptModal's clearPrompt DELETE publishes the cleared-key
    // echo — the membership check misses a drained prompt (the #816
    // falsifier, pinned per-face). Honest exit: refuse-drain (queue drain +
    // save_refused per-prompt log row) + the TERMINAL Cancel-only face. No
    // condition applied to the refused target(s).
    const handlePromptRetireEcho = useCallback((event) => {
        const keySuffix = parseRetiredSavePromptEcho(event, campaignName);
        if (!keySuffix) return;
        const orphaned = findPendingSavePromptByKeySuffix(pendingPrompts, keySuffix);
        if (!orphaned) return;
        // CLAIM GATE (the false-refusal race — the SymbolTriggerModal 0aeb27f4a
        // fix, extended to the modal family by bug-save-lapsed-false-attribution-
        // family; full rationale on HypnoticPatternModal.handlePromptRetireEcho):
        // a NORMAL resolve's arrival-key DELETE publishes this same null echo
        // while handleSaveResult is still awaiting its log writes (it claims
        // synchronously, drains AFTER the awaits) — a claimed promptId is
        // HANDLED, never stranded, so stand down rather than stamp a lying
        // "refused — cleared externally" row beside the real application.
        if (claimedPromptIdsRef.current.has(orphaned.promptId)) return;

        console.error(`[TashasLaughterModal] External clear detected — the save prompt for ${orphaned.targetName} can no longer be answered; refusing the stranded prompt.`);
        setPendingPrompts(prev => prev.filter(p => p.promptId !== orphaned.promptId));
        logSaveRefusedExternally(campaignName, { casterName: playerStats.name, abilityName: action.name, targetName: orphaned.targetName, saveDc, saveType, logPrefix: '[TashasLaughterModal]' });

        if (!clearedExternallyRaisedRef.current) {
            clearedExternallyRaisedRef.current = true;
            // The face's durable record (the terminal face renders no summary —
            // face-3 discipline): the external cause + the terminal posture.
            addEntry(campaignName, {
                type: 'automation',
                automationType: 'save_refused',
                characterName: playerStats.name,
                abilityName: action.name,
                description: `${action.name} — the campaign was cleared or deleted externally while a save prompt was in flight. The outstanding prompt(s) were refused with no effect. No condition was applied.`,
                timestamp: Date.now(),
            }).catch((e) => { console.error('[TashasLaughterModal] Error logging external-clear refusal:', e); });
            setClearedExternally(true);
        }
    }, [campaignName, playerStats.name, action.name, saveDc, saveType, pendingPrompts]);

    const combatSummary = getCombatSummary(campaignName);

    const eligibleTargets = useMemo(() => {
        if (!combatSummary?.creatures) return [];
        return combatSummary.creatures;
    }, [combatSummary]);

    const getCreatureTargets = () => {
        return eligibleTargets.map(c => ({
            name: c.name,
            type: c.type,
            currentHp: c.currentHp,
            maxHp: c.maxHp,
        }));
    };

    const handleCreatureSelectionConfirm = useCallback(async (selectedNames) => {
        await logAbilityUseSelection(campaignName, { casterName: playerStats.name, abilityName: action.name, targetCount: selectedNames.length, saveDc, saveType, logPrefix: '[TashasLaughterModal]' });

        const { results, prompts } = await resolveAllSaves(selectedNames);
        allResultsRef.current = results;
        setPendingPrompts(prompts);

        if (prompts.length === 0) {
            const failedResults = results.filter(r => !r.success);
            const savedCount = results.filter(r => r.success).length;
            if (failedResults.length > 0) {
                const failedNames = failedResults.map(r => r.targetName).join(', ');
                const popupDesc = `${failedResults.length} creature(s) failed their save and are Prone and Incapacitated: ${failedNames}. ${savedCount} creature(s) saved.`;
                if (setPopupHtml) {
                    setTimeout(() => {
                        setPopupHtml({
                            type: 'automation_info',
                            name: action.name,
                            description: popupDesc,
                        });
                    }, 0);
                }
            }
            setTimeout(() => onClose(), 500);
        }
    }, [campaignName, playerStats.name, action.name, saveDc, saveType, resolveAllSaves, setPopupHtml, onClose]);

    const handleCreatureSelectionSkip = useCallback(() => {
        onClose();
    }, [onClose]);

    // fixpass#871: the external-clear TERMINAL face — this file has no
    // processing/results face of its own (its normal terminal is the
    // drain-to-close), so the terminal is a minimal sp-overlay in the app's
    // modal vocabulary: honest note + Cancel-only (the zero-progress doctrine
    // gates Retry off). The picker never presents for a refused cast.
    if (clearedExternally) {
        return (
            <>
                <div className="sp-overlay" ref={overlayRef}>
                    <div className="sp-modal">
                        <div className="sp-header">
                            <i className="fa-solid fa-music"></i> {action.name}
                        </div>
                        <div className="sp-body">
                            <p className="sp-note sp-note-danger" role="alert" data-testid="external-clear-refusal">
                                <i className="fa-solid fa-triangle-exclamation"></i> The campaign state was cleared or deleted externally while a save was in flight. The prompt(s) that could no longer be answered were refused with no effect.
                            </p>
                        </div>
                        <div className="sp-actions">
                            <button className="sp-dismiss-btn" onClick={onClose} type="button">Cancel</button>
                        </div>
                    </div>
                </div>
                <Subscriber campaignName={campaignName} handleEvent={handlePromptRetireEcho} />
            </>
        );
    }

    return (
        <>
            <CreatureSelectionModal
                title={action.name}
                icon="fa-music"
                targets={getCreatureTargets()}
                maxTargets={maxTargets}
                description={`Select up to ${maxTargets} creature(s) within range. Each must make a <strong>${saveType}</strong> saving throw (DC ${saveDc}).`}
                note={`On a failed save, target becomes <strong>Prone</strong> and <strong>Incapacitated</strong>. The target can't end the Prone condition on itself. Concentration, up to 1 minute.${metamagicHeighten ? ' Heightened Spell: one target will have disadvantage.' : ''}`}
                confirmLabel={action.name}
                confirmIcon="fa-music"
                onConfirm={handleCreatureSelectionConfirm}
                onSkip={handleCreatureSelectionSkip}
                metamagicHeighten={metamagicHeighten}
                heightenTarget={heightenTarget}
                setHeightenTarget={setHeightenTarget}
            />
            {/* fixpass#871: the prompt-retire-echo detection lane — the picker
                dwells post-confirm while the queue drains, so the Subscriber
                stays mounted for the picker's whole life (orphan echoes drain
                one prompt each against the live queue). */}
            <Subscriber campaignName={campaignName} handleEvent={handlePromptRetireEcho} />
        </>
    );
}

export default TashasLaughterModal;
