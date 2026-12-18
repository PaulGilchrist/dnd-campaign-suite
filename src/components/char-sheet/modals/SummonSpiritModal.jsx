import { useRef, useState } from 'react';
import './SummonSpiritModal.css';
import { useOverlayEntranceFocus } from '../../../hooks/ui/useOverlayEntranceFocus.js';

export default function SummonSpiritModal({ action, onConfirm, onClose }) {
    const [selectedName, setSelectedName] = useState(null);
    // Committed latch (ShieldBashChoiceModal fixpass#481 family idiom —
    // fixpass#531 B1 undead/summon inline trio): the Summon button dispatches
    // onConfirm, whose host (SummonConfirmationModals) NULLS this modal's
    // state FIRST and THEN awaits confirmSummonSpirit — React flushes the
    // unmount after the tick, so the same-tick window leaves this modal
    // rendered and unlatched, and a double-press re-fires the dispatch
    // (double board write + double log rows). State drives the Summon
    // button's disabled face; the ref guards same-tick re-entry. The latch
    // HOLDS: fire-and-forget dispatch, the host await cannot reject
    // (loadMonsters' loader-body catch, storage.set's combatSummary-queue
    // try/catch, sync writeTargetEffectsBucket, .catch'd addEntry legs) —
    // no settle this modal could observe to release against. No scoped
    // reset: the host unmounts this modal, never re-renders it in place
    // (contrast the flurry queue's latchTargetRef, OpenHandTechniqueModal
    // fixpass#492).
    const [dispatched, setDispatched] = useState(false);
    const dispatchedRef = useRef(false);
    // Entrance focus + stranded-close restore (backlog 2026-11-17 sp-overlay adoption).
    const overlayRef = useRef(null);
    useOverlayEntranceFocus(overlayRef);

    const variants = action?.automation?.variants || [];

    const handleConfirm = () => {
        if (dispatchedRef.current) return;
        if (!selectedName) return;
        dispatchedRef.current = true;
        setDispatched(true);
        onConfirm(selectedName);
    };

    return (
        <div className="sp-overlay" ref={overlayRef}>
            <div className="sp-modal">
                <div className="sp-header">
                    <i className="fa-solid fa-hand-sparkles"></i> {action.name}
                </div>
                <div className="sp-body">
                    <p>Choose the form your summoned creature takes:</p>
                    <div className="summon-spirit-options">
                        {variants.map(variant => (
                            <button
                                key={variant.name}
                                className={`summon-spirit-option ${selectedName === variant.name ? 'summon-spirit-option-selected' : ''}`}
                                onClick={() => setSelectedName(variant.name)}
                                type="button"
                            >
                                <strong>{variant.name}</strong>
                                {variant.description && (
                                    <span className="summon-spirit-option-desc">
                                        {variant.description}
                                    </span>
                                )}
                            </button>
                        ))}
                    </div>
                    {/* Family committed-note (generic face — this modal's single
                        dispatch face rides): the committed Summon dispatch is
                        why the Summon face is inert. */}
                    {dispatched && (
                        <p className="sp-note">
                            Effects are being applied — this choice is already committed.
                        </p>
                    )}
                </div>
                <div className="sp-actions">
                    <button
                        className="sp-roll-btn"
                        onClick={handleConfirm}
                        disabled={!selectedName || dispatched}
                        type="button"
                    >
                        <i className="fa-solid fa-hand-sparkles"></i> Summon
                    </button>
                    <button className="sp-dismiss-btn" onClick={onClose} type="button">
                        Cancel
                    </button>
                </div>
            </div>
        </div>
    );
}
