import React, { useState, useCallback, useEffect, useRef } from 'react';
import { addEntry } from '../../../../services/ui/logService.js';
import { getCombatSummary } from '../../../../services/encounters/combatData.js';
import { storeSpellLastAttack, addTargetResult } from '../../../../services/automation/common/damageRollback.js';
import { persistAndNotify } from './AreaEffectTargetModalBase.utils.jsx';
import { logSaveResultEntry } from './saveResultLogging.js';
import {
    applyCalmEmotionsImmunity,
    applyCalmEmotionsIndifferent,
    resolveCalmEmotionsEligibility,
    logCalmEmotionsEligibility,
    registerCalmEmotionsExpiration,
} from '../../../../services/automation/handlers/spells/calmEmotionsHandler.js';
import {
    useCarefulSpellSelection,
    useSaveResultListener,
    useSaveDismissedListener,
    useCarefulEligibleTargets,
    rollNpcSave,
    issuePlayerSavePrompt,
    logAbilityUseSelection,
    dropPendingPrompt,
} from './AreaEffectSaveFlow.utils.js';
import { logSaveDismissed, parseRetiredSavePromptEcho, findPendingSavePromptByKeySuffix, logSaveRefusedExternally } from '../../../../services/automation/common/savePrompt.js';
import { useOverlayEntranceFocus } from '../../../../hooks/ui/useOverlayEntranceFocus.js';
import Subscriber from '../../../common/Subscriber.jsx';
import './CalmEmotionsModal.css';

async function resolveCalmNpcSave(ctx, targetName, target) {
    const { campaignName, casterName, saveType, saveDc, isCarefulSpell, isCarefulAlly, choice } = ctx;
    const carefulSpellProtected = isCarefulSpell && isCarefulAlly(targetName);
    const { saveBonus, saveRoll, saveTotal, success } = rollNpcSave(target, saveType, saveDc, ctx.heightenTarget === targetName);

    if (carefulSpellProtected) {
        await addEntry(campaignName, {
            type: 'save_result',
            characterName: casterName,
            targetName,
            saveDc,
            saveType,
            success: true,
            roll: saveRoll,
            total: saveTotal,
            saveBonus,
            description: `${targetName} succeeded on ${saveType} save (DC ${saveDc}, rolled ${saveRoll} + ${saveBonus} = ${saveTotal}) — Careful Spell protected`,
            timestamp: Date.now(),
        }).catch((e) => { console.error('[calmEmotions] Error logging save result:', e); });
        await addTargetResult(campaignName, {
            targetName,
            saveResult: 'success',
            roll: saveRoll,
            total: saveTotal,
            conditions: [],
            appliedDamage: 0,
        });
        return { targetName, success: true, roll: saveRoll, total: saveTotal, saveBonus, conditionApplied: false };
    }

    // SP-020 B6: NPC saves must appear in the log on both lanes.
    await logSaveResultEntry(campaignName, { casterName, targetName, saveDc, saveType, success, detail: { roll: saveRoll, total: saveTotal, saveBonus }, logPrefix: '[calmEmotions]' });

    if (!success) {
        if (choice === 'indifferent') {
            await applyCalmEmotionsIndifferent({ targetName, casterName, campaignName, dc: saveDc });
        } else {
            await applyCalmEmotionsImmunity({ targetName, casterName, campaignName, dc: saveDc });
        }
        await addTargetResult(campaignName, {
            targetName,
            saveResult: 'failure',
            roll: saveRoll,
            total: saveTotal,
            conditions: [],
            appliedDamage: 0,
        });
        return { targetName, success: false, roll: saveRoll, total: saveTotal, saveBonus, conditionApplied: true, choice };
    }
    return { targetName, success: true, roll: saveRoll, total: saveTotal, saveBonus, conditionApplied: false };
}

async function resolveCalmPlayerSave(ctx, targetName, prompts) {
    const { campaignName, casterName, saveType, saveDc, isCarefulSpell, isCarefulAlly, choice } = ctx;
    if (isCarefulSpell && isCarefulAlly(targetName)) {
        return;
    }
    // SP-020 B1: every target (players included) rolls before any effect.
    prompts.push({ ...issuePlayerSavePrompt(campaignName, { targetName, saveType, saveDc, casterName }), choice });
}

function CalmEmotionsModal({
    action,
    playerStats,
    campaignName,
    saveType,
    saveDc,
    activeOverlay,
    metamagicCareful,
    metamagicHeighten,
    onClose,
}) {
    const [pendingPrompts, setPendingPrompts] = useState([]);
    const [heightenTarget, setHeightenTarget] = useState(null);
    const [targetChoices, setTargetChoices] = useState({});
    // SP-020 B7: inclusion is tracked separately from the effect choice so a
    // single click flips it (the old code conflated the two maps).
    const [excludedTargets, setExcludedTargets] = useState({});
    // SP-020 B2/B4: Humanoid-only + sphere gate, resolved async.
    const [gate, setGate] = useState({ ready: false, eligible: [], ineligible: [], advisory: [] });

    // fixpass#871 (:1127 BATCH-4 fleet — #816 retire-echo honest-exit idiom;
    // B4-9 #875-template adoption): the external-clear terminal face + the
    // once-per-face synchronous gate. This file's normal terminal is the
    // drain-to-close (dropPendingPrompt → onClose), so the terminal is a
    // minimal sp-overlay face in the app's modal vocabulary — Cancel-only
    // (the zero-progress doctrine gates Retry off). The ref mutation is
    // synchronous, so two retire echoes inside ONE flush raise the aggregate
    // disclosure row EXACTLY ONCE (the claimedPromptIdsRef same-flush
    // doctrine). Never needs a reset: the face is terminal and the ref dies
    // with the component on close.
    const [clearedExternally, setClearedExternally] = useState(false);
    const clearedExternallyRaisedRef = useRef(false);

    const { isCarefulSpell, isCarefulAlly } = useCarefulSpellSelection(metamagicCareful, playerStats.name);

    const combatSummary = getCombatSummary(campaignName);
    const isOverlayTargeted = playerStats.targetName?.startsWith('overlay-');

    const eligibleTargets = useCarefulEligibleTargets(combatSummary, isCarefulSpell, isCarefulAlly);

    useEffect(() => {
        const defaultChoices = {};
        for (const c of eligibleTargets) {
            if (!(c.name in targetChoices)) defaultChoices[c.name] = 'immunity';
        }
        if (Object.keys(defaultChoices).length > 0) {
            setTargetChoices(prev => ({ ...prev, ...defaultChoices }));
        }
    }, [eligibleTargets, targetChoices]);

    useEffect(() => {
        let cancelled = false;
        (async () => {
            const res = await resolveCalmEmotionsEligibility({
                campaignName,
                casterName: playerStats.name,
                creatures: combatSummary?.creatures || [],
            });
            if (!cancelled) setGate({ ready: true, ...res });
        })();
        return () => { cancelled = true; };
    }, [campaignName, playerStats.name, combatSummary]);

    const resolveAllSaves = useCallback(async (selectedNames) => {
        const casterName = playerStats.name;

        storeSpellLastAttack(campaignName, {
            casterName,
            spellName: action.name,
            saveType,
            saveDc,
            attackScope: 'aoe',
        });

        // SP-020 B2/B4: record who cannot be affected + geometry advisories.
        await logCalmEmotionsEligibility({ campaignName, casterName, ineligible: gate.ineligible, advisory: gate.advisory });

        // SP-020 B5: 1-minute concentration duration clock (10 rounds).
        registerCalmEmotionsExpiration({ casterName, campaignName });

        const prompts = [];

        const saveCtx = { campaignName, casterName, saveType, saveDc, isCarefulSpell, isCarefulAlly, heightenTarget };

        for (const targetName of selectedNames) {
            const target = combatSummary.creatures.find(c => c.name === targetName);
            if (!target) continue;

            const choice = targetChoices[targetName] === 'indifferent' ? 'indifferent' : 'immunity';
            const ctx = { ...saveCtx, choice };

            // SP-020 B1: everyone saves first — effects only on a failed save.
            // fixpass#728 fleet canon (B4-1 ruling 2026-12-20): ONLY an exact
            // 'player' type takes the player-prompt branch — 'monster'-typed and
            // type-less targets auto-roll on the monster branch (the former
            // `type === 'npc'` allowlist misrouted both into the PLAYER prompt).
            const isNpc = target.type !== 'player';

            if (isNpc) {
                await resolveCalmNpcSave(ctx, targetName, target);
            } else {
                // Player — send save prompt
                await resolveCalmPlayerSave(ctx, targetName, prompts);
            }
        }

        persistAndNotify(getCombatSummary(campaignName), campaignName);

        return { prompts };
    }, [campaignName, playerStats.name, action.name, saveDc, saveType, isCarefulSpell, isCarefulAlly, heightenTarget, targetChoices, combatSummary, gate]);

    // fixpass#515 FACE-1: claimed-promptId ledger (fixpass#507 EyebiteEffectModal
    // idiom). This listener closes over the render-snapshot pendingPrompts, so
    // two save-results for one promptId inside ONE flush would both pass the
    // findIndex below and double-resolve (duplicate immunity rows + duplicate
    // target results + duplicate log pairs).
    const claimedPromptIdsRef = useRef(new Set());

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

        const { targetName, choice } = pendingPrompts[pendingIndex];
        const success = detail.success;
        const casterName = playerStats.name;

        if (!success) {
            // SP-020 B3: failure grants immunity or registered advisory
            // indifference — never the Charmed condition.
            if (choice === 'indifferent') {
                await applyCalmEmotionsIndifferent({ targetName, casterName, campaignName, dc: saveDc });
            } else {
                await applyCalmEmotionsImmunity({ targetName, casterName, campaignName, dc: saveDc });
            }

            await addTargetResult(campaignName, {
                targetName,
                saveResult: 'failure',
                roll: detail.roll ?? 0,
                total: detail.total ?? 0,
                conditions: [],
                appliedDamage: 0,
            });

            await logSaveResultEntry(campaignName, { casterName, targetName, saveDc, saveType, success: false, detail, logPrefix: '[calmEmotions]' });
        } else {
            await addTargetResult(campaignName, {
                targetName,
                saveResult: 'success',
                roll: detail.roll ?? 0,
                total: detail.total ?? 0,
                conditions: [],
                appliedDamage: 0,
            });

            await logSaveResultEntry(campaignName, { casterName, targetName, saveDc, saveType, success: true, detail, logPrefix: '[calmEmotions]' });
        }

        persistAndNotify(getCombatSummary(campaignName), campaignName);

        dropPendingPrompt(setPendingPrompts, detail.promptId, onClose);
    }, [campaignName, saveDc, saveType, pendingPrompts, playerStats.name, onClose]);

    // Dismiss hygiene (save-dismissed sweep family, 2026-11-05): drain the
    // un-rolled Dismiss with a save_dismissed log row via the same
    // drain-to-close path as a resolved save; a dismissed target is simply
    // unaffected (no immunity/indifference registered).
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
            logPrefix: '[calmEmotions]',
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
    // terminal (dropPendingPrompt → onClose) never fired and the committed
    // cast dwelled forever with NO exit. Detection rides the ONE shared
    // campaign SSE connection (Subscriber; never a second EventSource). A
    // normal save can NEVER false-positive: the drain runs synchronously on
    // the window event BEFORE SavePromptModal's clearPrompt DELETE publishes
    // the cleared-key echo — the membership check misses a drained prompt
    // (the #816 falsifier, pinned per-face). Honest exit: refuse-drain (queue
    // drain + save_refused per-prompt log row) + the TERMINAL Cancel-only
    // face. No immunity/indifference applied to the refused target(s).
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

        console.error(`[calmEmotions] External clear detected — the save prompt for ${orphaned.targetName} can no longer be answered; refusing the stranded prompt.`);
        setPendingPrompts(prev => prev.filter(p => p.promptId !== orphaned.promptId));
        logSaveRefusedExternally(campaignName, { casterName: playerStats.name, abilityName: action.name, targetName: orphaned.targetName, saveDc, saveType, logPrefix: '[calmEmotions]' });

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
            }).catch((e) => { console.error('[calmEmotions] Error logging external-clear refusal:', e); });
            setClearedExternally(true);
        }
    }, [campaignName, playerStats.name, action.name, saveDc, saveType, pendingPrompts]);

    // fixpass#522 CLASS-A A1 dispatch latch (#481 modal latch idiom —
    // OpenHandTechniqueModal/BastionOfLawSpendModal family): Cast dispatches
    // the whole cast — the ability_use log plus resolveAllSaves (eligibility
    // log, duration clock, per-NPC saves) — with this modal still mounted,
    // then parks on the player save prompts, which resolve INDEFINITELY
    // (adjudication law). Without the latch Cast stayed clickable through that
    // window and a re-click double-dispatched (double duration clock + double
    // eligibility log + double NPC saves/prompts). State drives the disabled
    // faces; the ref guards same-tick re-entry. COEXISTS with the face-1
    // claim seam above — different guards, different jobs (this one guards
    // the DISPATCH; the claim ledger guards the save-result ECHOES).
    // SCOPED-RESET VERDICT (#492 assessment, SecondaryModals host shape —
    // the #517-style verdict): the host mounts this modal ONCE per cast with
    // a fixed payload ({...mergedModalState.calmEmotionsModal}, no onConfirm
    // prop) and the full-screen .sp-overlay makes payload re-injection while
    // mounted unreachable, so there is no prop a latchTargetRef-style reset
    // could key on — the payload props are value-stable for this mount
    // (contrast OpenHandTechniqueModal, where targetName IS the advancing
    // key, and BastionOfLawSpendModal's no-key note). The only in-place
    // re-render is this modal's OWN phase transition (setPendingPrompts): a
    // legitimate continuation of the SAME dispatch, which the latch HOLDS
    // through. A committed RESOLVE also HOLDS (Stride's terminal truth, not
    // Bastion's settle re-arm): the resolve means the spell is committed
    // (clock registered, eligibility logged, NPC saves resolved) and the wait
    // ahead is the indefinite player-save window — re-arming would
    // re-dispatch an already-committed cast. The only exits are onClose (the
    // host unmounts: drain-to-close after the last prompt, or Skip before
    // dispatch). A REJECT releases (ShieldBash/OpenHand catch-release,
    // #510): the failed dispatch is retryable, never a dead-end committed
    // face.
    const [dispatched, setDispatched] = useState(false);
    const dispatchedRef = useRef(false);

    const handleCreatureSelectionConfirm = useCallback(async (selectedNames) => {
        // Commit the latch BEFORE the first await — a same-tick second click
        // dies here; the disabled faces take over once React re-renders.
        if (dispatchedRef.current) return;
        dispatchedRef.current = true;
        setDispatched(true);

        try {
            await logAbilityUseSelection(campaignName, { casterName: playerStats.name, abilityName: action.name, targetCount: selectedNames.length, saveDc, saveType, logPrefix: '[calmEmotions]' });

            const { prompts } = await resolveAllSaves(selectedNames);
            setPendingPrompts(prompts);
        } catch (e) {
            // Catch release (#510 idiom): the failed dispatch commits nothing
            // of value to the player — release the latch and the retained
            // selection retries, never a dead-end committed face.
            dispatchedRef.current = false;
            setDispatched(false);
            console.error('Calm Emotions cast failed', e);
        }
    }, [campaignName, playerStats.name, action.name, saveDc, saveType, resolveAllSaves]);

    const handleToggleTarget = useCallback((targetName) => {
        setExcludedTargets(prev => ({ ...prev, [targetName]: !prev[targetName] }));
    }, []);

    const handleToggleChoice = useCallback((targetName, choice) => {
        setTargetChoices(prev => ({
            ...prev,
            [targetName]: choice,
        }));
    }, []);
    // Entrance focus + stranded-close restore (backlog 2026-11-17 sp-overlay adoption).
    const overlayRef = React.useRef(null);
    useOverlayEntranceFocus(overlayRef);
    // fixpass#871 (B4-9 #875-template): the external-clear TERMINAL face is a
    // second sp-overlay surface mounting on the clearedExternally flip — its
    // own ref + the ready-gated tier (the MassSuggestionModal terminal-face
    // precedent) pull entrance focus to the face's Cancel and restore a
    // stranded focus on close; the main selection face keeps the ungated call
    // above untouched.
    const terminalOverlayRef = React.useRef(null);
    useOverlayEntranceFocus(terminalOverlayRef, clearedExternally);

    if (isOverlayTargeted && activeOverlay) {
        return (
            <React.Fragment>
                {/* Overlay targeting not implemented for Calm Emotions - fall back to target list */}
            </React.Fragment>
        );
    }

    // fixpass#871: the external-clear TERMINAL face — this file's normal
    // terminal is the drain-to-close, so the terminal is a minimal sp-overlay
    // in the app's modal vocabulary: honest note + Cancel-only (the
    // zero-progress doctrine gates Retry off). The committed cast face never
    // presents for a refused cast.
    if (clearedExternally) {
        return (
            <>
                <div className="sp-overlay" ref={terminalOverlayRef}>
                    <div className="sp-modal">
                        <div className="sp-header">
                            <i className="fa-solid fa-hand-holding-heart"></i> {action.name}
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

    const displayedTargets = gate.ready
        ? eligibleTargets.filter(c => gate.eligible.includes(c.name))
        : eligibleTargets;
    const includedTargets = displayedTargets.filter(c => !excludedTargets[c.name]);

    return (
        <>
            <div className="sp-overlay" ref={overlayRef}>
                <div className="sp-modal">
                    <div className="sp-header">
                        <i className="fa-solid fa-hand-holding-heart"></i> Calm Emotions
                    </div>
                    <div className="sp-body">
                        <p>Select <strong>Humanoid</strong> creatures in the <strong>20-foot-radius sphere</strong>. Each must make a <strong>{saveType}</strong> saving throw (DC {saveDc}).</p>
                        <p className="sp-note">On a failed save, choose the effect for each creature. Indifference is a GM-enforced attitude (it ends if the target takes damage or witnesses an ally take damage).</p>
                        <div className="secondary-target-list">
                            {displayedTargets.map((target) => {
                                const name = target.name;
                                const isIncluded = !excludedTargets[name];
                                const choice = targetChoices[name] === 'indifferent' ? 'indifferent' : 'immunity';
                                const isPlayer = target.type === 'player';
                                const hpDisplay = (!isPlayer && target.currentHp != null && target.maxHp != null)
                                    ? `${Math.round((target.currentHp / target.maxHp) * 100)}%`
                                    : null;
                                return (
                                    <div key={name} className={`secondary-target-row ${isIncluded ? 'secondary-target-selected' : ''}`}>
                                        <label className="calm-emotions-target-label">
                                            <input
                                                type="checkbox"
                                                checked={isIncluded}
                                                onChange={() => handleToggleTarget(name)}
                                                onClick={e => e.stopPropagation()}
                                            />
                                            <span className="secondary-target-name">
                                                <strong>{name}</strong>
                                                {hpDisplay && (
                                                    <span className="secondary-target-hp">
                                                        ({hpDisplay} HP)
                                                    </span>
                                                )}
                                            </span>
                                            {target.carefulSpellProtected && (
                                                <span className="calm-emotions-careful-chip">✓ Careful</span>
                                            )}
                                        </label>
                                        {isIncluded && (
                                            <div className="calm-emotions-choice-row">
                                                <label className="calm-emotions-choice-label">
                                                    <input
                                                        type="radio"
                                                        name={`choice-${name}`}
                                                        checked={choice === 'immunity'}
                                                        onChange={() => handleToggleChoice(name, 'immunity')}
                                                        onClick={e => e.stopPropagation()}
                                                    />
                                                    Grant Immunity
                                                </label>
                                                <label className="calm-emotions-choice-label">
                                                    <input
                                                        type="radio"
                                                        name={`choice-${name}`}
                                                        checked={choice === 'indifferent'}
                                                        onChange={() => handleToggleChoice(name, 'indifferent')}
                                                        onClick={e => e.stopPropagation()}
                                                    />
                                                    Become Indifferent
                                                </label>
                                            </div>
                                        )}
                                        {metamagicHeighten && (
                                            <span className="calm-emotions-heighten">
                                                <input
                                                    type="radio"
                                                    name="heightenTarget"
                                                    checked={heightenTarget === name}
                                                    onChange={(e) => { e.stopPropagation(); setHeightenTarget(name); }}
                                                    title="Select this target for Heightened Spell disadvantage"
                                                    onClick={e => e.stopPropagation()}
                                                />
                                                Heighten
                                            </span>
                                        )}
                                    </div>
                                );
                            })}
                            {displayedTargets.length === 0 && (
                                <p className="sp-note">No Humanoid targets available in the sphere.</p>
                            )}
                        </div>
                        {/* Family committed-note (OpenHandTechniqueModal/BastionOfLawSpendModal
                            generic face): the pending dispatch + the indefinite player-save
                            wait behind it are why both action faces are inert. */}
                        {dispatched && (
                            <p className="sp-note">
                                Effects are being applied — this choice is already committed.
                            </p>
                        )}
                    </div>
                    <div className="sp-actions">
                        <button
                            className="sp-roll-btn"
                            onClick={() => handleCreatureSelectionConfirm(includedTargets.map(c => c.name))}
                            disabled={includedTargets.length === 0 || dispatched}
                            type="button"
                        >
                            <i className="fa-solid fa-hand-holding-heart"></i> Cast Calm Emotions ({includedTargets.length})
                        </button>
                        <button className="sp-dismiss-btn" onClick={onClose} disabled={dispatched} type="button">
                            Skip
                        </button>
                    </div>
                </div>
            </div>
            {/* fixpass#871: the prompt-retire-echo detection lane — the cast
                dwells post-confirm while the queue drains, so the Subscriber
                stays mounted for the modal's whole life (orphan echoes drain
                one prompt each against the live queue). */}
            <Subscriber campaignName={campaignName} handleEvent={handlePromptRetireEcho} />
        </>
    );
}

export default CalmEmotionsModal;
