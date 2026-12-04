import React from 'react';
import './TruePolymorphPathModal.css';
import { useOverlayEntranceFocus } from '../../../hooks/ui/useOverlayEntranceFocus.js';

// SP-005 unpaid-commit refusal face (bug-complexspell-sibling-confirms-missing-
// unpaid-slot-gate): the object_into_creature leg pays the lv9 slot at path-select,
// so a concurrent drain mid-dwell comes back from onConfirm as a refusal string —
// pending stays armed, this modal stays open, and the copy renders on the shared
// sp-note sp-note-danger vocabulary (the MagicMissileTargetPopup transport).
function UnpaidRefusalNote({ refusal }) {
    if (!refusal) return null;
    return (
        <p className="sp-note sp-note-danger" role="alert" data-testid="tp-path-unpaid-refusal">
            <i className="fa-solid fa-triangle-exclamation"></i>{' '}
            {refusal} Nothing was spent — Cancel, or cast again once slots are available.
        </p>
    );
}

function TruePolymorphPathModal({ onConfirm, onCancel }) {
    // Entrance focus + stranded-close restore (backlog 2026-11-17 sp-overlay adoption).
    const overlayRef = React.useRef(null);
    const [unpaidRefusal, setUnpaidRefusal] = React.useState(null);
    useOverlayEntranceFocus(overlayRef);
    React.useEffect(() => {
        const handleKey = (e) => { if (e.key === 'Escape') onCancel() };
        document.addEventListener('keydown', handleKey);
        return () => document.removeEventListener('keydown', handleKey);
    }, [onCancel]);

    const handlePath = async (path) => {
        setUnpaidRefusal(null);
        const refusal = await onConfirm(path);
        if (typeof refusal === 'string') setUnpaidRefusal(refusal);
    };

    return (
        <div className="sp-overlay sp-overlay--evasion" ref={overlayRef}>
            <div className="sp-modal">
                <div className="sp-header"><i className="fa-solid fa-paw"></i> True Polymorph</div>
                <div className="sp-body">
                    <p>Choose the type of transformation:</p>
                    <UnpaidRefusalNote refusal={unpaidRefusal} />
                    <div className="tp-path-grid">
                        <button
                            className="tp-path-btn"
                            onClick={() => handlePath('creature_to_creature')}
                        >
                            <div className="tp-path-icon"><i className="fa-solid fa-users"></i></div>
                            <div className="tp-path-label">Creature into Creature</div>
                            <div className="tp-path-desc">Transform a creature into another creature of your choice. The new form can be any kind whose challenge rating is equal to or less than the target's.</div>
                        </button>
                        <button
                            className="tp-path-btn"
                            onClick={() => handlePath('object_into_creature')}
                        >
                            <div className="tp-path-icon"><i className="fa-solid fa-cube"></i></div>
                            <div className="tp-path-label">Object into Creature</div>
                            <div className="tp-path-desc">Transform a nonmagical object into a creature. The creature's size must be no larger than the object's size and its challenge rating must be 9 or lower.</div>
                        </button>
                        <button
                            className="tp-path-btn"
                            onClick={() => handlePath('creature_to_object')}
                        >
                            <div className="tp-path-icon"><i className="fa-solid fa-gem"></i></div>
                            <div className="tp-path-label">Creature into Object</div>
                            <div className="tp-path-desc">Transform a creature into a nonmagical object. The object's size must be no larger than the creature's size. The target gains the incapacitated condition.</div>
                        </button>
                    </div>
                </div>
                <div className="sp-actions">
                    <button className="sp-dismiss-btn" onClick={onCancel}>Cancel</button>
                </div>
            </div>
        </div>
    );
}

export default TruePolymorphPathModal;
