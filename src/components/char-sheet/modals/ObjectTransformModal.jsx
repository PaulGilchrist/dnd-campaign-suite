import React from 'react';
import './ObjectTransformModal.css';
import { useOverlayEntranceFocus } from '../../../hooks/ui/useOverlayEntranceFocus.js';

const OBJECT_TYPES = [
    { value: 'stone_block', label: 'Stone Block', icon: 'fa-cube' },
    { value: 'iron_chain', label: 'Iron Chain', icon: 'fa-link' },
    { value: 'wooden_crate', label: 'Wooden Crate', icon: 'fa-box' },
    { value: 'iron_bars', label: 'Iron Bars', icon: 'fa-grip-lines' },
    { value: 'glass_vial', label: 'Glass Vial', icon: 'fa-flask' },
    { value: 'leather_book', label: 'Leather Book', icon: 'fa-book' },
    { value: 'bronze_statue', label: 'Bronze Statue', icon: 'fa-monument' },
    { value: 'other', label: 'Other Object', icon: 'fa-circle' },
];

function ObjectTransformModal({ onConfirm, onCancel }) {
    const [selectedType, setSelectedType] = React.useState('stone_block');
    const [customType, setCustomType] = React.useState('');
    // Committed latch (ShieldBashChoiceModal fixpass#481 family idiom —
    // fixpass#533 B3; PolymorphSelectionModal fixpass#532 B2 sibling shape:
    // the SAME CharSheet.modals.jsx unmount-first lane). Transform dispatches
    // onConfirm, whose host (CharSheet.modals.jsx true_polymorph_object) runs
    // setPopupHtml(null) FIRST (unmount-first) and then fire-and-forgets the
    // handler promise — the same-tick window between the click and React's
    // unmount flush leaves this modal rendered and unlatched, so a double-press
    // re-fires the dispatch (double applyObjectTransform: double save_result
    // log row + double caster-concentration arm). State drives both footer
    // faces' disabled + the committed note; the ref guards same-tick re-entry.
    // The latch HOLDS — no catch-release leg (#519 per-member assessment): the
    // host wrapper is synchronous fire-and-forget and unmounts this modal
    // BEFORE the dispatch call; handleObjectTransformConfirm's service await
    // CAN reject, but the reject settles only after this instance is gone — no
    // settle is observable to release against (contrast TruePolymorphPathModal
    // fixpass#520, whose modal STAYS open for the refusal retry and carries
    // the catch release). No release leg (#528 B4 refinement): onConfirm
    // returns undefined — there is no observable settle face to retry against.
    // No scoped reset: the host unmounts this modal, never re-renders it in
    // place (contrast the flurry queue's latchTargetRef, OpenHandTechniqueModal
    // fixpass#492). Escape stays live — the close lane, zero dispatch exposure
    // (the host's onCancel is the already-nulled setPopupHtml during the
    // window).
    const [dispatched, setDispatched] = React.useState(false);
    const dispatchedRef = React.useRef(false);
    // Entrance focus + stranded-close restore (backlog 2026-11-17 sp-overlay adoption).
    const overlayRef = React.useRef(null);
    useOverlayEntranceFocus(overlayRef);

    React.useEffect(() => {
        const handleKey = (e) => { if (e.key === 'Escape') onCancel() };
        document.addEventListener('keydown', handleKey);
        return () => document.removeEventListener('keydown', handleKey);
    }, [onCancel]);

    const handleConfirm = () => {
        if (dispatchedRef.current) return;
        const objectType = selectedType === 'other' ? (customType.trim() || 'Stone Block') : selectedType;
        dispatchedRef.current = true;
        setDispatched(true);
        onConfirm(objectType);
    };

    return (
        <div className="sp-overlay sp-overlay--evasion" ref={overlayRef}>
            <div className="sp-modal">
                <div className="sp-header"><i className="fa-solid fa-paw"></i> Creature into Object</div>
                <div className="sp-body">
                    <p>Select the object form for the transformation:</p>
                    <div className="object-type-grid">
                        {OBJECT_TYPES.map((obj) => (
                            <button
                                key={obj.value}
                                className={`object-type-btn ${selectedType === obj.value ? 'selected' : ''}`}
                                onClick={() => setSelectedType(obj.value)}
                            >
                                <i className={`fa-solid ${obj.icon}`}></i>
                                <span>{obj.label}</span>
                            </button>
                        ))}
                    </div>
                    {selectedType === 'other' && (
                        <div className="custom-object-input">
                            <input
                                type="text"
                                placeholder="Enter object description..."
                                value={customType}
                                onChange={(e) => setCustomType(e.target.value)}
                            />
                        </div>
                    )}
                    {/* Family committed-note (generic face — the #532 B2
                        sibling copy rides): the committed Transform dispatch
                        is why both footer faces are inert. Plain-escape JSX
                        text. */}
                    {dispatched && (
                        <p className="sp-note">
                            Effects are being applied — this choice is already committed.
                        </p>
                    )}
                </div>
                <div className="sp-actions">
                    <button className="sp-dismiss-btn" onClick={onCancel} disabled={dispatched}>Cancel</button>
                    <button className="sp-roll-btn" onClick={handleConfirm} disabled={dispatched}>
                        <i className="fa-solid fa-paw"></i> Transform
                    </button>
                </div>
            </div>
        </div>
    );
}

export default ObjectTransformModal;
