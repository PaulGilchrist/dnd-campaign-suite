import React, { useState, useCallback, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import CreatureSelectionModal from '../char-sheet/modals/shared/CreatureSelectionModal.jsx';
import Subscriber from '../common/Subscriber.jsx';
import { triggerSymbolGlyph, resolveSymbolTargetSave } from '../../services/automation/handlers/spells/symbolHandler.js';
import { logSaveDismissed, parseRetiredSavePromptEcho, findPendingSavePromptByKeySuffix, logSaveRefusedExternally, registerLiveSaveListener, unregisterLiveSaveListener } from '../../services/automation/common/savePrompt.js';
import { useOverlayEntranceFocus } from '../../hooks/ui/useOverlayEntranceFocus.js';
import './SymbolTriggerModal.css';

/**
 * THEME 3 (owner ruling 2026-12-21 — Symbol build): the GM TRIGGER surface.
 * Opened from the caster's initiative-card Symbol badge; the GM selects the
 * creatures in the 60-ft sphere (the ruling's documented approximation — the
 * app does NOT auto-detect late-entering creatures; option (a) spatial
 * automation is NOT built) and the per-glyph saves resolve: monsters/unknown
 * rows auto-roll, players receive indefinite save prompts (no-timers law)
 * that this modal drains through the fleet save-result lane (Eyebite twin:
 * claimedPromptIdsRef same-flush claim + dismiss drain + fixpass#871
 * retire-echo honest exit on the ONE shared campaign SSE connection).
 *
 * Two stages: the picker (CreatureSelectionModal — the AOEConditionModal
 * selection idiom) then the resolution face (outcome rows as saves answer;
 * the Done exit is terminal).
 */
function SymbolTriggerModal({ record, casterName, campaignName, creatures = [], characters = [], onClose }) {
    const [stage, setStage] = useState('select');
    const [outcomes, setOutcomes] = useState([]);
    const [pendingPrompts, setPendingPrompts] = useState([]);
    const [dispatched, setDispatched] = useState(false);
    const overlayRef = useRef(null);
    useOverlayEntranceFocus(overlayRef);
    // fixpass#507 face-1 fleet claim idiom: a claimed promptId is RESOLVING
    // or RESOLVED — a second save-result for the same promptId inside one
    // flush dies here (resolution happens exactly ONCE).
    const claimedPromptIdsRef = useRef(new Set());
    // fixpass#871: once-per-face gate for the external-clear aggregate row.
    const clearedExternallyRaisedRef = useRef(false);

    const featureName = `Symbol (${record.label})`;

    const handleConfirm = useCallback(async (selectedNames) => {
        const result = await triggerSymbolGlyph({
            casterName,
            glyphKey: record.glyph,
            campaignName,
            targetNames: selectedNames,
            characters,
        });
        if (!result.triggered) {
            // Fleet refusal transport (CreatureSelectionModal's
            // UnpaidRefusalNote): the picker stays open, the copy rides its
            // own danger note, zero state was written. The latch popup and
            // the honest refusals both carry a description string.
            return result.popup?.payload?.description || result.description || 'The glyph did not fire — see the campaign log.';
        }
        setOutcomes(result.results.map(r => r.text).filter(Boolean));
        setPendingPrompts(result.pending);
        setDispatched(true);
        setStage('resolving');
        return undefined;
    }, [casterName, record.glyph, campaignName, characters]);

    const resolveAnswered = useCallback(async (detail, pending) => {
        const outcome = await resolveSymbolTargetSave({
            record,
            targetName: pending.targetName,
            success: detail.success,
            detail: { roll: detail.roll, total: detail.total, saveBonus: detail.saveBonus },
            characters,
            campaignName,
        });
        setOutcomes(prev => [...prev, outcome.text].filter(Boolean));
    }, [record, characters, campaignName]);

    const handleSaveResult = useCallback(async (event) => {
        const detail = event.detail;
        if (!detail || !detail.promptId) return;
        const pending = pendingPrompts.find(p => p.promptId === detail.promptId);
        if (!pending) return;
        if (claimedPromptIdsRef.current.has(detail.promptId)) return;
        claimedPromptIdsRef.current.add(detail.promptId);
        await resolveAnswered(detail, pending);
        setPendingPrompts(prev => prev.filter(p => p.promptId !== detail.promptId));
    }, [pendingPrompts, resolveAnswered]);

    // Dismiss hygiene (save-dismissed sweep family, playbook §66): the GM's
    // un-rolled Dismiss never dispatches save-result — drain it with the
    // shared save_dismissed row; the target is simply unaffected. Claims the
    // promptId like handleSaveResult: the retire-echo lane skips a CLAIMED
    // prompt, and the arrival-key DELETE's null echo can land while this async
    // drain still awaits (the same false-refusal race the claim gate closes).
    const handleSaveDismissed = useCallback(async (event) => {
        const detail = event.detail;
        if (!detail || !detail.promptId) return;
        const pending = pendingPrompts.find(p => p.promptId === detail.promptId);
        if (!pending) return;
        if (claimedPromptIdsRef.current.has(detail.promptId)) return;
        claimedPromptIdsRef.current.add(detail.promptId);
        await logSaveDismissed(campaignName, {
            casterName,
            abilityName: featureName,
            targetName: pending.targetName,
            saveDc: pending.saveDc,
            saveType: pending.saveType,
            logPrefix: '[symbolTriggerModal]',
        });
        setOutcomes(prev => [...prev, `${pending.targetName}'s save was dismissed — ${pending.targetName} is unaffected.`]);
        setPendingPrompts(prev => prev.filter(p => p.promptId !== detail.promptId));
    }, [pendingPrompts, casterName, campaignName, featureName]);

    // fixpass#871 retire-echo honest exit (Eyebite twin): an external
    // campaign clear null-echoes live savePrompt-* keys before the wipe; the
    // stranded prompts are refused with the shared rows (no effect applied).
    // CLAIM GATE (the false-refusal race this lane used to win): the
    // arrival-key DELETE a NORMAL resolve/dismiss issues publishes the SAME
    // null echo, and it can land while this modal's async resolution/drain is
    // still awaiting — the membership check below would then find the prompt
    // and stamp a "refused — cleared externally" row that LIES (the effect is
    // landing right now; bug-symbol-trigger-modal-vanishes-player-saves-
    // unresolvable, the honesty defect the surviving modal exposed). A
    // promptId the modal has CLAIMED (handleSaveResult / handleSaveDismissed
    // claimed it synchronously, before their awaits) is HANDLED, never
    // stranded — the retire lane stands down on it. A genuinely stranded
    // prompt (external clear, no answer/dismiss in flight) is never claimed,
    // so the honest exit is byte-unchanged.
    const handlePromptRetireEcho = useCallback((event) => {
        const keySuffix = parseRetiredSavePromptEcho(event, campaignName);
        if (!keySuffix) return;
        const orphaned = findPendingSavePromptByKeySuffix(pendingPrompts, keySuffix);
        if (!orphaned) return;
        if (claimedPromptIdsRef.current.has(orphaned.promptId)) return;
        console.error(`[symbolTriggerModal] External clear detected — the save prompt for ${orphaned.targetName} can no longer be answered; refusing the stranded prompt.`);
        setPendingPrompts(prev => prev.filter(p => p.promptId !== orphaned.promptId));
        logSaveRefusedExternally(campaignName, { casterName, abilityName: featureName, targetName: orphaned.targetName, saveDc: orphaned.saveDc, saveType: orphaned.saveType, logPrefix: '[symbolTriggerModal]' });
        setOutcomes(prev => [...prev, `${orphaned.targetName}'s save was refused — the campaign state was cleared or deleted externally while the save prompt was in flight. No effect applied.`]);
        if (!clearedExternallyRaisedRef.current) {
            clearedExternallyRaisedRef.current = true;
        }
    }, [pendingPrompts, casterName, campaignName, featureName]);

    // Fleet save-result listener (Eyebite twin) + LIVE-CONSUMER registration
    // (AreaEffectSaveFlow.useSaveResultListener idiom — bug-aoe-live-save-
    // stamped-reload-lapse): while THIS listener is mounted the queue's
    // promptIds have a same-page consumer, so the SavePromptModal Done seam's
    // resolveConsumerlessSavePrompt check must no-op instead of stamping a
    // phantom "resolved after a page reload" save_lapsed pair beside the glyph
    // effect this very listener applies. Deps key on the ARRAY (not just its
    // length) so a drain/unmount cleans the settled ids and a re-render
    // re-marks the survivors — the createSaveListener registry discipline,
    // scoped to the listener lifetime.
    useEffect(() => {
        if (pendingPrompts.length === 0) return;
        const promptIds = pendingPrompts.map(p => p.promptId).filter(Boolean);
        promptIds.forEach(id => registerLiveSaveListener(id, campaignName));
        const handleSaveEvent = (event) => { handleSaveResult(event); };
        const handleDismissedEvent = (event) => { handleSaveDismissed(event); };
        window.addEventListener('save-result', handleSaveEvent);
        window.addEventListener('save-dismissed', handleDismissedEvent);
        return () => {
            promptIds.forEach(unregisterLiveSaveListener);
            window.removeEventListener('save-result', handleSaveEvent);
            window.removeEventListener('save-dismissed', handleDismissedEvent);
        };
    }, [pendingPrompts, handleSaveResult, handleSaveDismissed, campaignName]);

    if (stage === 'select') {
        const targets = creatures.map(c => ({ name: c.name, type: c.type }));
        const description = `Select the creature${'s'} in the 60-foot sphere when the ${record.label} glyph triggers. Each targeted creature makes a ${record.saveType} save (DC ${record.saveDc}).`;
        return (
            <CreatureSelectionModal
                title={featureName}
                icon="fa-scroll"
                targets={targets}
                description={description}
                confirmLabel="Trigger glyph"
                confirmIcon="fa-solid fa-bolt"
                campaignName={campaignName}
                attackerName={casterName}
                onConfirm={handleConfirm}
                onSkip={onClose}
            />
        );
    }

    const allResolved = pendingPrompts.length === 0;
    return createPortal(
        <div className="sp-overlay symbol-trigger-overlay" ref={overlayRef}>
            <div className="sp-modal">
                <div className="sp-header">
                    <i className="fa-solid fa-bolt"></i> {featureName}
                </div>
                <div className="sp-body">
                    <div className="symbol-trigger-outcomes" data-testid="symbol-trigger-outcomes">
                        {outcomes.map((text, i) => (
                            <p key={i} className="symbol-trigger-outcome">{text}</p>
                        ))}
                    </div>
                    {!allResolved && (
                        <p className="sp-note" data-testid="symbol-trigger-pending">
                            <i className="fa-solid fa-hourglass-half"></i>{' '}
                            Waiting on {pendingPrompts.length} player save{pendingPrompts.length === 1 ? '' : 's'} — prompts wait indefinitely.
                        </p>
                    )}
                    {allResolved && dispatched && (
                        <p className="sp-note" data-testid="symbol-trigger-resolved">
                            <i className="fa-solid fa-check"></i> All saves resolved.
                        </p>
                    )}
                </div>
                <div className="sp-actions">
                    <button className="sp-roll-btn" onClick={onClose} type="button">
                        <i className="fa-solid fa-check"></i> Done
                    </button>
                </div>
            </div>
            <Subscriber campaignName={campaignName} handleEvent={handlePromptRetireEcho} />
        </div>,
        document.body,
    );
}

export default SymbolTriggerModal;