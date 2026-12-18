import { useRef, useState } from 'react';
import { confirmArcaneCharge } from '../../../../services/automation/handlers/class-sorcerer/arcaneChargeHandler.js';
import '../../CharSheet.css';
import { useOverlayEntranceFocus } from '../../../../hooks/ui/useOverlayEntranceFocus.js';

function ArcaneChargeModal({ action, playerStats, campaignName, distance, onClose }) {
    const [applied, setApplied] = useState(false);
    const [result, setResult] = useState(null);
    // Entrance focus + stranded-close restore (backlog 2026-11-17 sp-overlay adoption).
    const overlayRef = useRef(null);
    useOverlayEntranceFocus(overlayRef);

    // Committed latch (ShieldBashChoiceModal fixpass#481 family idiom —
    // fixpass#551 B4-FAMILY SELF-APPLY FLEET, SUB-BATCH B): handleConfirm
    // awaits confirmArcaneCharge INLINE (self-apply; the result face swaps
    // the view only post-resolve), so a same-tick double-press re-fires the
    // confirm over the whole await window (double ability_use log rows).
    // State drives both footer faces' disabled + the committed note; the ref
    // guards same-tick re-entry. Release assessment (#519 discipline):
    // confirmArcaneCharge has ZERO awaits — the addEntry leg is floating
    // with .catch and the popup return is sync — so it CANNOT reject, and NO
    // retry face exists (no error state) → HOLDS; the result view replaces
    // the chooser on settle (terminal — the refusal popup is a RESOLVED
    // result) and the host unmounts only via onClose.
    const [dispatched, setDispatched] = useState(false);
    const dispatchedRef = useRef(false);

    const handleConfirm = async () => {
        if (dispatchedRef.current) return;
        dispatchedRef.current = true;
        setDispatched(true);
        const res = await confirmArcaneCharge(action, playerStats, campaignName);
        setResult(res);
        setApplied(true);
    };

    if (applied && result) {
        return (
            <div className="sp-overlay" ref={overlayRef}>
                <div className="sp-modal">
                    <div className="sp-header">
                        <i className="fa-solid fa-wind"></i> {action.name}
                    </div>
                    {/* JSX text render — description carries no markup: built by
                        arcaneChargeHandler.js confirmArcaneCharge (:78) and the
                        refusal() leg (:42) — action.name + distance/reason strings.
                        Never dangerouslySetInnerHTML — PLAIN-ESCAPE shape (Wave D2 #38). */}
                    <div className="sp-body">{result.payload.description}</div>
                    <div className="sp-actions">
                        <button className="sp-roll-btn" onClick={onClose}>Done</button>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div className="sp-overlay" ref={overlayRef}>
            <div className="sp-modal">
                <div className="sp-header">
                    <i className="fa-solid fa-wind"></i> {action.name}
                </div>
                <div className="sp-body">
                    <p>Teleport up to {distance} to an unoccupied space you can see.</p>
                    {/* Family committed-note (generic face): the committed
                        dispatch is why both footer faces are inert. */}
                    {dispatched && (
                        <p className="sp-note">
                            Effects are being applied — this choice is already committed.
                        </p>
                    )}
                </div>
                <div className="sp-actions">
                    <button className="sp-roll-btn" onClick={handleConfirm} disabled={dispatched}>
                        <i className="fa-solid fa-wind"></i> Teleport
                    </button>
                    <button className="sp-dismiss-btn" onClick={onClose} disabled={dispatched}>Cancel</button>
                </div>
            </div>
        </div>
    );
}

export default ArcaneChargeModal;
