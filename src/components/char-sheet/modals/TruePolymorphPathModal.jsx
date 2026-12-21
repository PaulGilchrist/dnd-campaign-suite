import React from 'react';
import './TruePolymorphPathModal.css';
import { useOverlayEntranceFocus } from '../../../hooks/ui/useOverlayEntranceFocus.js';

// SP-005 unpaid-commit refusal face (bug-complexspell-sibling-confirms-missing-
// unpaid-slot-gate): the object_into_creature leg pays the lv9 slot at path-select,
// so a concurrent drain mid-dwell comes back from onConfirm as a refusal string —
// pending stays armed, this modal stays open, and the copy renders on the shared
// sp-note sp-note-danger vocabulary (the MagicMissileTargetPopup transport). The
// tail is RESOURCE-NEUTRAL by owner ruling (#49 — the Class-C extension of B6-1,
// whose shared tail in CreatureSelectionModal UnpaidRefusalNote must never name
// slots or "cast"): this host keeps its own "Cancel" dismiss verb (the B6-1 shape
// kept its own "Skip") and rides the generic "try again once the resource is
// available" clause.
function UnpaidRefusalNote({ refusal }) {
    if (!refusal) return null;
    return (
        <p className="sp-note sp-note-danger" role="alert" data-testid="tp-path-unpaid-refusal">
            <i className="fa-solid fa-triangle-exclamation"></i>{' '}
            {refusal} Nothing was spent — Cancel, or try again once the resource is available.
        </p>
    );
}

function TruePolymorphPathModal({ onConfirm, onCancel }) {
    // Entrance focus + stranded-close restore (backlog 2026-11-17 sp-overlay adoption).
    const overlayRef = React.useRef(null);
    const [unpaidRefusal, setUnpaidRefusal] = React.useState(null);
    // Committed latch (#481 family idiom, fixpass#520 M3 — MagicMissileTarget-
    // Popup fixpass#518 is the shape twin: same SP-005 refusal-string transport
    // documented at :5-9). The object_into_creature leg awaits prepareSpellCast
    // with the pending STILL ARMED (the host-side double-pay window is a filed
    // ⚠ line — useComplexSpellHandlers.js is off-limits for this pass), so a
    // same-tick double-press on ANY path button must never dispatch a second
    // path. State drives the buttons' disabled faces + the committed note; the
    // ref guards same-tick re-entry. Two honest unlatches — the refusal-string
    // transport (an unpaid refusal committed NOTHING: pending stays armed
    // host-side, the retained path retries) and the dispatch catch (prepareSpell-
    // Cast/applyTruePolymorph CAN throw — #510-#512 law: release, never wedge).
    // A committed resolve (undefined — cfSetPending/cfClearPending advances the
    // flow and unmounts this modal) HOLDS. Cancel/Escape stay live (the
    // MM-popup transport twin's shape). LANE SCOPING (the #492 flurry law):
    // per-instance latch — one mounted modal IS one lane; the host's path
    // advance UNMOUNTS this instance (the flow guard flips), it never re-renders
    // it in place.
    const [dispatched, setDispatched] = React.useState(false);
    const dispatchedRef = React.useRef(false);
    const [confirmError, setConfirmError] = React.useState(null);
    useOverlayEntranceFocus(overlayRef);
    React.useEffect(() => {
        const handleKey = (e) => { if (e.key === 'Escape') onCancel() };
        document.addEventListener('keydown', handleKey);
        return () => document.removeEventListener('keydown', handleKey);
    }, [onCancel]);

    const handlePath = async (path) => {
        if (dispatchedRef.current) return;
        setUnpaidRefusal(null);
        setConfirmError(null);
        dispatchedRef.current = true;
        setDispatched(true);
        try {
            const refusal = await onConfirm(path);
            if (typeof refusal === 'string') {
                // Honest unlatch: the unpaid refusal committed nothing — re-arm
                // the path buttons for the post-refill retry (the refusal face
                // carries the copy).
                dispatchedRef.current = false;
                setDispatched(false);
                setUnpaidRefusal(refusal);
            }
        } catch (e) {
            // Catch release (#510-#512 law): the host's path select REJECTED —
            // nothing committed on this leg; release and the path retries,
            // never a wedged committed face.
            dispatchedRef.current = false;
            setDispatched(false);
            console.error('TruePolymorphPathModal: onConfirm rejected', e);
            setConfirmError(`Failed to select path: ${e.message}`);
        }
    };

    return (
        <div className="sp-overlay sp-overlay--evasion" ref={overlayRef}>
            <div className="sp-modal">
                <div className="sp-header"><i className="fa-solid fa-paw"></i> True Polymorph</div>
                <div className="sp-body">
                    <p>Choose the type of transformation:</p>
                    <UnpaidRefusalNote refusal={unpaidRefusal} />
                    {/* Family committed/catch-release faces (fixpass#520 M3 —
                        the #510–#512 latch family, MassHealModal fixpass#519
                        generic committed copy). Plain-escape JSX text. */}
                    {confirmError && (
                        <p className="sp-note sp-note-danger" role="alert" data-testid="tp-path-confirm-error">
                            <i className="fa-solid fa-triangle-exclamation"></i> {confirmError}
                        </p>
                    )}
                    {dispatched && !confirmError && (
                        <p className="sp-note" data-testid="tp-path-committed">
                            Effects are being applied — this choice is already committed.
                        </p>
                    )}
                    <div className="tp-path-grid">
                        <button
                            className="tp-path-btn"
                            disabled={dispatched}
                            onClick={() => handlePath('creature_to_creature')}
                        >
                            <div className="tp-path-icon"><i className="fa-solid fa-users"></i></div>
                            <div className="tp-path-label">Creature into Creature</div>
                            <div className="tp-path-desc">Transform a creature into another creature of your choice. The new form can be any kind whose challenge rating is equal to or less than the target's.</div>
                        </button>
                        <button
                            className="tp-path-btn"
                            disabled={dispatched}
                            onClick={() => handlePath('object_into_creature')}
                        >
                            <div className="tp-path-icon"><i className="fa-solid fa-cube"></i></div>
                            <div className="tp-path-label">Object into Creature</div>
                            <div className="tp-path-desc">Transform a nonmagical object into a creature. The creature's size must be no larger than the object's size and its challenge rating must be 9 or lower.</div>
                        </button>
                        <button
                            className="tp-path-btn"
                            disabled={dispatched}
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
