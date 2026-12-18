import { useRef, useState } from 'react';
import { useOverlayEntranceFocus } from '../../../hooks/ui/useOverlayEntranceFocus.js';

export default function CreateUndeadModal({ maxTargets, onConfirm, onClose }) {
    const [ghoulCount, setGhoulCount] = useState(1);
    // Committed latch (ShieldBashChoiceModal fixpass#481 family idiom —
    // fixpass#531 B1 undead/summon inline trio): the confirm dispatches
    // onConfirm, whose host (SummonConfirmationModals) NULLS this modal's
    // state FIRST and THEN awaits confirmCreateUndead — React flushes the
    // unmount after the tick, so the same-tick window leaves this modal
    // rendered and unlatched, and a double-press re-fires the dispatch
    // (double board write + double log rows). State drives the confirm
    // button's disabled face; the ref guards same-tick re-entry. The latch
    // HOLDS: fire-and-forget dispatch, the host await cannot reject
    // (loadMonsters' loader-body catch, the storage.set leg is not even
    // awaited, sync writeTargetEffectsBucket, .catch'd addEntry) — no
    // settle this modal could observe to release against. No scoped reset:
    // the host unmounts this modal, never re-renders it in place (contrast
    // the flurry queue's latchTargetRef, OpenHandTechniqueModal fixpass#492).
    const [dispatched, setDispatched] = useState(false);
    const dispatchedRef = useRef(false);
    // Entrance focus + stranded-close restore (backlog 2026-11-17 sp-overlay adoption).
    const overlayRef = useRef(null);
    useOverlayEntranceFocus(overlayRef);

    const adjustGhoul = (delta) => {
        setGhoulCount(prev => Math.max(1, Math.min(maxTargets, prev + delta)));
    };

    const handleConfirm = () => {
        if (dispatchedRef.current) return;
        dispatchedRef.current = true;
        setDispatched(true);
        onConfirm({ ghoulCount });
    };

    return (
        <div className="sp-overlay" ref={overlayRef}>
            <div className="sp-modal">
                <div className="sp-header">
                    <i className="fa-solid fa-skull"></i> Create Undead
                </div>
                <div className="sp-body">
                    <p>You can create up to <b>{maxTargets}</b> ghoul(s). Choose how many to summon.</p>
                    <div style={{ marginTop: '16px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                            <button
                                className="sp-dismiss-btn"
                                onClick={() => adjustGhoul(-1)}
                                type="button"
                                style={{ padding: '4px 10px', fontSize: '1em' }}
                            >
                                <i className="fa-solid fa-minus"></i>
                            </button>
                            <span style={{ width: '40px', textAlign: 'center', fontWeight: 'bold' }}>{ghoulCount}</span>
                            <button
                                className="sp-roll-btn"
                                onClick={() => adjustGhoul(1)}
                                type="button"
                                style={{ padding: '4px 10px', fontSize: '1em' }}
                            >
                                <i className="fa-solid fa-plus"></i>
                            </button>
                            <span style={{ fontWeight: 'bold' }}>Ghoul(s)</span>
                        </div>
                    </div>
                    <div style={{ marginTop: '12px', padding: '8px 12px', background: 'rgba(255,255,255,0.05)', borderRadius: '4px', fontSize: '0.9em' }}>
                        <span>Total creatures: <b>{ghoulCount}</b> / {maxTargets}</span>
                    </div>
                    {/* Family committed-note (generic face — this modal's single
                        dispatch face rides): the committed confirm dispatch is
                        why the confirm face is inert. */}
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
                        disabled={dispatched}
                        type="button"
                    >
                        <i className="fa-solid fa-skull"></i> Create Undead ({ghoulCount})
                    </button>
                    <button className="sp-dismiss-btn" onClick={onClose} type="button">
                        Cancel
                    </button>
                </div>
            </div>
        </div>
    );
}
