import React, { useState, useCallback, useRef } from 'react';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../../services/ui/logService.js';
import { getCombatSummary } from '../../../../services/encounters/combatData.js';
import { addTargetResult } from '../../../../services/automation/common/damageRollback.js';
import { addExpiration } from '../../../../services/rules/effects/expirations.js';
import { isConditionImmune2024 } from '../../../../services/rules/features/charmImmunity.js';
import CreatureSelectionModal from './CreatureSelectionModal.jsx';
import { persistAndNotify } from './AreaEffectTargetModalBase.utils.jsx';
import { logConditionApplied, logSaveResultEntry } from './saveResultLogging.js';
import {
    useCarefulSpellSelection,
    usePendingPromptsCleanup,
    useSaveResultListener,
    useCarefulEligibleTargets,
    mapCreatureTargets,
    rollNpcSave,
    buildCarefulPlayerSaveResult,
    issuePlayerSavePrompt,
    logAbilityUseSelection,
    resolveAllSavesPreamble,
    resolveNpcCarefulSave,
    logCarefulSpellProtectedSave,
    resolveNpcSaveSuccess,
    resolveNpcSaveFailure,
    dropPendingPrompt,
    useSaveDismissedListener,
} from './AreaEffectSaveFlow.utils.js';
import { logSaveDismissed, parseRetiredSavePromptEcho, findPendingSavePromptByKeySuffix, logSaveRefusedExternally } from '../../../../services/automation/common/savePrompt.js';
import { sweepClassForRounds } from '../../../../services/rules/effects/durationLadder.js';
import Subscriber from '../../../common/Subscriber.jsx';
import { useOverlayEntranceFocus } from '../../../../hooks/ui/useOverlayEntranceFocus.js';

// G2 fix (owner ruling 2026-11-29 D1=B — fix#32-Hex BACKSTOP clock). Component
// lane uses the PURE durationLadder leaf (never drags the queue engine graph).
// Hypnotic Pattern authored 'Up to 1 minute' (disk 5e) / 'Concentration, up to
// 1 minute' (2024) ⇒ 10 rounds ×(1 round=6 s), class DERIVED via
// sweepClassForRounds(10)='combat'. BACKSTOP ONLY: CONCENTRATION remains the
// primary ender (concentrationService.js:289 clearPendingExpirations,
// untouched); whichever seam/clock hits first ends it. Mirrors the modal-lane
// recipe in SilenceModal.jsx.
const concentrationBackstopClock = { rounds: 10, until: sweepClassForRounds(10) };

// Ruling 5.7 (owner ruling 2026-12-21) — the 2024 GENERAL condition-immunity
// oracle resolution for Hypnotic Pattern, on the MODAL-INLINE resolution face
// (ledger #35). The registered handler enforces the same gate
// (hypnoticPatternHandler.js hypnoticPatternImmuneCondition); this modal
// resolves saves INLINE on the dominant player-cast path, so the SAME oracle
// is consulted here — same check (isConditionImmune2024, never a
// reimplementation), same matched-label return. BOOK: condition immunity
// applies REGARDLESS of the resolution lane. Hypnotic Pattern imposes Charmed
// + Incapacitated + Speed 0; Charmed and Incapacitated are PHB conditions
// (Speed 0 is an app-custom marker), so a 2024 target immune to EITHER PHB
// condition automatically succeeds (all-or-nothing — the whole effect is
// suppressed, no partial application). Hypnotic Pattern carries NO per-spell
// immunity clause in either edition → this 2024 gate STANDS ALONE.
async function hypnoticPatternImmuneCondition(target, characters) {
    if (await isConditionImmune2024(target, characters, 'charmed')) return 'Charmed';
    if (await isConditionImmune2024(target, characters, 'incapacitated')) return 'Incapacitated';
    return null;
}

function HypnoticPatternModal({
    action,
    playerStats,
    campaignName,
    saveType,
    saveDc,
    characters,
    activeOverlay,
    metamagicCareful,
    metamagicHeighten,
    onClose,
}) {
    const [pendingPrompts, setPendingPrompts] = useState([]);
    usePendingPromptsCleanup(setPendingPrompts);

    // SP-069: CLA-101 re-entry latch — the spell slot is paid once upstream by
    // gateMetamagic → prepareSpellCast; a repeated confirm click here must never
    // re-run the save lane (sp-roll-btn stayed clickable while PC prompts pended).
    const confirmStartedRef = useRef(false);

    // fixpass#515 FACE-1: claimed-promptId ledger (fixpass#507 EyebiteEffectModal
    // idiom). This listener closes over the render-snapshot pendingPrompts, so
    // two save-results for one promptId inside ONE flush would both pass the
    // findIndex below and double-resolve (duplicate condition application +
    // duplicate target results + duplicate log pairs).
    const claimedPromptIdsRef = useRef(new Set());

    // fixpass#871 (:1127 BATCH-4 fleet — #816 retire-echo honest-exit idiom;
    // B4-9 #875-template adoption): the external-clear terminal face + the
    // once-per-face synchronous gate. This file has NO processing/results
    // face of its own (its normal terminal is the drain-to-close inside
    // dropPendingPrompt), so the terminal is a minimal sp-overlay face in the
    // app's modal vocabulary — Cancel-only (the zero-progress doctrine gates
    // Retry off). The ref mutation is synchronous, so two retire echoes inside
    // ONE flush raise the aggregate disclosure row EXACTLY ONCE (the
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

    const [heightenTarget, setHeightenTarget] = useState(null);

    const { isCarefulSpell, isCarefulAlly } = useCarefulSpellSelection(metamagicCareful, playerStats.name);

    const applyHypnoticConditionsToTarget = useCallback((targetName, campaignName) => {
        const storedConditions = getRuntimeValue(targetName, 'activeConditions') || [];
        const conditions = Array.isArray(storedConditions) ? storedConditions : [];
        const filtered = conditions.filter(c =>
            String(c).toLowerCase() !== 'charmed' &&
            String(c).toLowerCase() !== 'incapacitated' &&
            String(c).toLowerCase() !== 'speed_zero'
        );
        setRuntimeValue(targetName, 'activeConditions', [...filtered, 'charmed', 'incapacitated', 'speed_zero'], campaignName);
    }, []);

    const resolveAllSaves = useCallback(async (selectedNames) => {
        const casterName = playerStats.name;
        const combatSummary = getCombatSummary(campaignName);

        const state = resolveAllSavesPreamble(campaignName, { casterName, spellName: action.name, saveType, saveDc, combatSummary });
        if (!state) return { prompts: [] };
        const { prompts } = state;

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
            // The roster rides the payload (#35 transport) and reaches the
            // oracle BY REFERENCE (caller purity — never stamped onto the
            // caller's object).
            const immuneCondition = await hypnoticPatternImmuneCondition(target, characters);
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
                }).catch((e) => { console.error('[HypnoticPatternModal] Error logging save result:', e); });
                continue;
            }

            // fixpass#728 fleet canon (B4-1 ruling 2026-12-20): ONLY an exact
            // 'player' type takes the player-prompt branch — 'monster'-typed and
            // type-less targets auto-roll on the monster branch (the former
            // `type === 'npc'` allowlist misrouted both into the PLAYER prompt).
            const isNpc = target.type !== 'player';

            if (isNpc) {
                const carefulSpellProtected = isCarefulSpell && isCarefulAlly(targetName);
                const save = rollNpcSave(target, saveType, saveDc, heightenTarget === targetName);

                if (carefulSpellProtected) {
                    await resolveNpcCarefulSave(campaignName, { casterName, targetName, saveDc, saveType, roll: save.saveRoll, total: save.saveTotal, saveBonus: save.saveBonus, logPrefix: '[HypnoticPatternModal]' });
                } else if (!save.success) {
                    await resolveNpcSaveFailure(campaignName, {
                        casterName,
                        targetName,
                        saveDc,
                        saveType,
                        roll: save.saveRoll,
                        total: save.saveTotal,
                        saveBonus: save.saveBonus,
                        logPrefix: '[HypnoticPatternModal]',
                        applyConditions: (targetName, campaignName) => {
                            applyHypnoticConditionsToTarget(targetName, campaignName);
                            addExpiration({ attackerName: casterName, targetName, effects: [
                                { type: 'charmed', condition: 'charmed' },
                                { type: 'condition', condition: 'incapacitated' },
                                { type: 'speed_zero', condition: 'speed_zero' },
                            ], campaignName, rounds: concentrationBackstopClock.rounds, until: concentrationBackstopClock.until });
                        },
                        conditionNames: ['Charmed', 'Incapacitated', 'Speed 0'],
                        failSummary: {
                            condition: 'Charmed, Incapacitated, Speed 0',
                            reason: 'Hypnotic Pattern spell',
                            note: `${targetName} is Charmed, Incapacitated, and has Speed 0. The spell ends if the creature takes damage or someone uses an action to shake it free.`,
                        },
                        conditions: ['charmed', 'incapacitated', 'speed_zero'],
                    });
                } else {
                    await resolveNpcSaveSuccess(campaignName, { casterName, targetName, saveDc, saveType, roll: save.saveRoll, total: save.saveTotal, saveBonus: save.saveBonus, logPrefix: '[HypnoticPatternModal]' });
                }
            } else {
                const carefulSpellProtected = isCarefulSpell && isCarefulAlly(targetName);

                if (carefulSpellProtected) {
                    // Careful Spell auto-success for a player must leave the same audit
                    // trail as the NPC careful leg (resolveNpcCarefulSave): a save_result
                    // log entry plus an addTargetResult stamp. No roll occurs; buildCareful-
                    // PlayerSaveResult carries roll:null, coalesced to 0 here (the numeric
                    // convention this file already uses), with the careful-protection suffix
                    // as the honest auto-success marker.
                    const result = buildCarefulPlayerSaveResult(targetName);
                    await logCarefulSpellProtectedSave(campaignName, { casterName, targetName, saveDc, saveType, roll: result.roll ?? 0, total: result.total, saveBonus: result.saveBonus, logPrefix: '[HypnoticPatternModal]' });
                    addTargetResult(campaignName, {
                        targetName,
                        saveResult: 'success',
                        roll: result.roll ?? 0,
                        total: result.total,
                        conditions: [],
                        appliedDamage: 0,
                    });
                } else {
                    prompts.push(issuePlayerSavePrompt(campaignName, { targetName, saveType, saveDc, casterName }));
                }
            }
        }

        persistAndNotify(getCombatSummary(campaignName), campaignName);

        return { prompts };
    }, [campaignName, playerStats.name, action.name, saveDc, saveType, isCarefulSpell, isCarefulAlly, heightenTarget, applyHypnoticConditionsToTarget, characters]);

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
            applyHypnoticConditionsToTarget(targetName, campaignName);
            addExpiration({ attackerName: casterName, targetName, effects: [
                { type: 'charmed', condition: 'charmed' },
                { type: 'condition', condition: 'incapacitated' },
                { type: 'speed_zero', condition: 'speed_zero' },
            ], campaignName, rounds: concentrationBackstopClock.rounds, until: concentrationBackstopClock.until });

            await logConditionApplied(campaignName, {
                targetName,
                condition: 'Charmed, Incapacitated, Speed 0',
                reason: 'Hypnotic Pattern spell',
                note: `${targetName} is Charmed, Incapacitated, and has Speed 0. The spell ends if the creature takes damage or someone uses an action to shake it free.`,
                logPrefix: '[HypnoticPatternModal]',
            });

            await logSaveResultEntry(campaignName, { casterName, targetName, saveDc, saveType, success: false, detail, logPrefix: '[HypnoticPatternModal]' });

            addTargetResult(campaignName, {
                targetName,
                saveResult: 'failure',
                roll: detail.roll ?? 0,
                total: detail.total ?? 0,
                conditions: ['charmed', 'incapacitated', 'speed_zero'],
                appliedDamage: 0,
            });
        } else {
            await logSaveResultEntry(campaignName, { casterName, targetName, saveDc, saveType, success: true, detail, logPrefix: '[HypnoticPatternModal]' });

            addTargetResult(campaignName, {
                targetName,
                saveResult: 'success',
                roll: detail.roll ?? 0,
                total: detail.total ?? 0,
                conditions: [],
                appliedDamage: 0,
            });
        }

        persistAndNotify(getCombatSummary(campaignName), campaignName);

        dropPendingPrompt(setPendingPrompts, detail.promptId, onClose);
    }, [campaignName, saveDc, saveType, pendingPrompts, applyHypnoticConditionsToTarget, playerStats.name, onClose]);

    // Dismiss hygiene (save-dismissed sweep family, 2026-11-05): drain the
    // un-rolled Dismiss with a save_dismissed log row via the same
    // drain-to-close path as a resolved save; a dismissed target is simply
    // unaffected (no condition applied).
    const handleSaveDismissed = useCallback(async (event) => {
        const detail = event.detail;
        if (!detail || !detail.promptId) return;

        const pending = pendingPrompts.find(p => p.promptId === detail.promptId);
        if (!pending) return;

        await logSaveDismissed(campaignName, {
            casterName: playerStats.name,
            abilityName: action.name,
            targetName: pending.targetName,
            saveDc,
            saveType,
            logPrefix: '[HypnoticPatternModal]',
        });

        dropPendingPrompt(setPendingPrompts, detail.promptId, onClose);
    }, [campaignName, saveDc, saveType, pendingPrompts, action.name, playerStats.name, onClose]);

    useSaveResultListener(pendingPrompts, handleSaveResult, campaignName);
    useSaveDismissedListener(pendingPrompts, handleSaveDismissed, campaignName);

    // fixpass#871 (:1127 BATCH-4 fleet — #816 retire-echo honest-exit; B4-9):
    // the admin-clear / campaign-DELETE lanes null-echo every live
    // savePrompt-* key before the wipe (campaigns-admin.js
    // publishPromptRetireEchoes) and SavePromptModal retires its queued
    // prompt SILENTLY on that echo — no save-result / save-dismissed reaches
    // this producer, so the pending row used to strand: the drain-to-close
    // terminal (dropPendingPrompt) never fired and the picker dwelled forever
    // with NO exit. Detection rides the ONE shared campaign SSE connection
    // (Subscriber; never a second EventSource). A normal save can NEVER
    // false-positive: the drain runs synchronously on the window event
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
        // CLAIM GATE (the false-refusal race this lane used to win — the
        // SymbolTriggerModal 0aeb27f4a fix, extended to the modal family by
        // bug-save-lapsed-false-attribution-family): the arrival-key DELETE a
        // NORMAL resolve issues (SavePromptModal.clearPrompt) publishes the
        // SAME null echo this retire lane reads, and it lands while this
        // modal's async resolution is still awaiting (handleSaveResult claims
        // synchronously, then awaits its log writes BEFORE draining the queue
        // — dropPendingPrompt rides after the awaits). The membership check
        // above would then find the still-queued prompt and stamp a "refused —
        // cleared externally / no condition applied" row that LIES (the effect
        // is landing right now). A promptId this modal has CLAIMED is HANDLED,
        // never stranded — stand down. A genuinely stranded prompt (external
        // clear, no answer in flight) is never claimed, so the honest exit is
        // byte-unchanged.
        if (claimedPromptIdsRef.current.has(orphaned.promptId)) return;

        console.error(`[HypnoticPatternModal] External clear detected — the save prompt for ${orphaned.targetName} can no longer be answered; refusing the stranded prompt.`);
        setPendingPrompts(prev => prev.filter(p => p.promptId !== orphaned.promptId));
        logSaveRefusedExternally(campaignName, { casterName: playerStats.name, abilityName: action.name, targetName: orphaned.targetName, saveDc, saveType, logPrefix: '[HypnoticPatternModal]' });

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
            }).catch((e) => { console.error('[HypnoticPatternModal] Error logging external-clear refusal:', e); });
            setClearedExternally(true);
        }
    }, [campaignName, playerStats.name, action.name, saveDc, saveType, pendingPrompts]);

    const combatSummary = getCombatSummary(campaignName);
    const isOverlayTargeted = playerStats.targetName?.startsWith('overlay-');

    const eligibleTargets = useCarefulEligibleTargets(combatSummary, isCarefulSpell, isCarefulAlly);

    const getCreatureTargets = () => {
        return mapCreatureTargets(eligibleTargets);
    };

    const handleCreatureSelectionConfirm = useCallback(async (selectedNames) => {
        if (confirmStartedRef.current) return;
        confirmStartedRef.current = true;

        await logAbilityUseSelection(campaignName, { casterName: playerStats.name, abilityName: action.name, targetCount: selectedNames.length, saveDc, saveType, logPrefix: '[HypnoticPatternModal]' });

        const { prompts } = await resolveAllSaves(selectedNames);
        setPendingPrompts(prompts);
    }, [campaignName, playerStats.name, action.name, saveDc, saveType, resolveAllSaves]);

    const handleCreatureSelectionSkip = useCallback(() => {
        onClose();
    }, [onClose]);

    if (isOverlayTargeted && activeOverlay) {
        return (
            <React.Fragment>
                {/* Overlay targeting not implemented for Hypnotic Pattern - fall back to CreatureSelectionModal */}
            </React.Fragment>
        );
    }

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
                            <i className="fa-solid fa-eye"></i> {action.name}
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
                icon="fa-eye"
                targets={getCreatureTargets()}
                description={`Select creatures in the 30-foot Cube. Each must make a <strong>${saveType}</strong> saving throw (DC ${saveDc}).`}
                note={`On a failed save, target becomes <strong>Charmed</strong>, <strong>Incapacitated</strong>, and has <strong>Speed 0</strong>. The spell ends if the creature takes damage or someone uses an action to shake it free.${metamagicHeighten ? ' Heightened Spell: one target will have disadvantage.' : ''}`}
                confirmLabel={action.name}
                confirmIcon="fa-eye"
                onConfirm={handleCreatureSelectionConfirm}
                onSkip={handleCreatureSelectionSkip}
                metamagicHeighten={metamagicHeighten}
                heightenTarget={heightenTarget}
                setHeightenTarget={setHeightenTarget}
                // Overlay auto-select (mirrors the working single-target
                // CreatureTargetPopups.jsx:25-27 lane): the picker's effect resolves the
                // attacker's armed `overlay-<id>` cs target itself via
                // getCurrentOverlayTarget and pre-selects creatures inside it.
                campaignName={campaignName}
                attackerName={playerStats.name}
            />
            {/* fixpass#871: the prompt-retire-echo detection lane — the picker
                dwells post-confirm while the queue drains, so the Subscriber
                stays mounted for the picker's whole life (orphan echoes drain
                one prompt each against the live queue). */}
            <Subscriber campaignName={campaignName} handleEvent={handlePromptRetireEcho} />
        </>
    );
}

export default HypnoticPatternModal;
