import React, { useState, useCallback, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import CreatureSelectionModal from '../char-sheet/modals/shared/CreatureSelectionModal.jsx';
import Subscriber from '../common/Subscriber.jsx';
import { triggerSymbolGlyph, resolveSymbolTargetSave } from '../../services/automation/handlers/spells/symbolHandler.js';
import { logSaveDismissed, parseRetiredSavePromptEcho, findPendingSavePromptByKeySuffix, logSaveRefusedExternally } from '../../services/automation/common/savePrompt.js';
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
    // shared save_dismissed row; the target is simply unaffected.
    const handleSaveDismissed = useCallback(async (event) => {
        const detail = event.detail;
        if (!detail || !detail.promptId) return;
        const pending = pendingPrompts.find(p => p.promptId === detail.promptId);
        if (!pending) return;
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
    const handlePromptRetireEcho = useCallback((event) => {
        const keySuffix = parseRetiredSavePromptEcho(event, campaignName);
        if (!keySuffix) return;
        const orphaned = findPendingSavePromptByKeySuffix(pendingPrompts, keySuffix);
        if (!orphaned) return;
        console.error(`[symbolTriggerModal] External clear detected — the save prompt for ${orphaned.targetName} can no longer be answered; refusing the stranded prompt.`);
        setPendingPrompts(prev => prev.filter(p => p.promptId !== orphaned.promptId));
        logSaveRefusedExternally(campaignName, { casterName, abilityName: featureName, targetName: orphaned.targetName, saveDc: orphaned.saveDc, saveType: orphaned.saveType, logPrefix: '[symbolTriggerModal]' });
        setOutcomes(prev => [...prev, `${orphaned.targetName}'s save was refused — the campaign state was cleared or deleted externally while the save prompt was in flight. No effect applied.`]);
        if (!clearedExternallyRaisedRef.current) {
            clearedExternallyRaisedRef.current = true;
        }
    }, [pendingPrompts, casterName, campaignName, featureName]);

    useEffect(() => {
        if (pendingPrompts.length === 0) return;
        const handleSaveEvent = (event) => { handleSaveResult(event); };
        const handleDismissedEvent = (event) => { handleSaveDismissed(event); };
        window.addEventListener('save-result', handleSaveEvent);
        window.addEventListener('save-dismissed', handleDismissedEvent);
        return () => {
            window.removeEventListener('save-result', handleSaveEvent);
            window.removeEventListener('save-dismissed', handleDismissedEvent);
        };
    }, [pendingPrompts.length, handleSaveResult, handleSaveDismissed]);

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