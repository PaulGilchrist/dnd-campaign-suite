import { useRef, useState } from 'react';
import { confirmFeyReinforcement } from '../../../services/automation/handlers/class-warlock/feyReinforcementsHandler.js';
import { sanitizeHtml } from '../../../services/ui/sanitize.js';
import '../CharSheet.css';
import './FeyReinforcementsModal.css';
import { useOverlayEntranceFocus } from '../../../hooks/ui/useOverlayEntranceFocus.js';

function FeyReinforcementsModal({ action, playerStats, campaignName, onClose }) {
    const [noConcentration, setNoConcentration] = useState(false);
    const [applied, setApplied] = useState(false);
    const [result, setResult] = useState(null);
    // Committed latch (ShieldBashChoiceModal fixpass#481 family idiom —
    // fixpass#551 B4-FAMILY SELF-APPLY FLEET): handleConfirm awaits
    // confirmFeyReinforcement INLINE (self-apply; the result face swaps the
    // view only post-resolve), so a same-tick double-press re-fires the arm
    // over the whole await window (double freeCastCount/noConcentration
    // writes + double ability_use row). State drives both footer faces'
    // disabled + the committed note; the ref guards same-tick re-entry.
    // Release assessment (#519 discipline): confirmFeyReinforcement cannot
    // reject (sync setRuntimeValue mirror + the awaited addEntry carries its
    // own .catch) and its exhausted-count arm (currentCount <= 0 → refusal
    // popup result) is a RESOLVED settle that swaps to the result view, not a
    // stuck face — and NO retry face exists (no setError) → HOLDS; the result
    // view replaces the chooser on settle (terminal) and the hosts
    // (SecondaryModals / CharSpecialActionsModals) unmount only via onClose.
    const [dispatched, setDispatched] = useState(false);
    const dispatchedRef = useRef(false);
    // Entrance focus + stranded-close restore (backlog 2026-11-17 sp-overlay adoption).
    const overlayRef = useRef(null);
    useOverlayEntranceFocus(overlayRef);

    const handleConfirm = async () => {
        if (dispatchedRef.current) return;
        dispatchedRef.current = true;
        setDispatched(true);
        const res = await confirmFeyReinforcement(action, playerStats, campaignName, noConcentration);
        setResult(res);
        setApplied(true);
    };

    if (applied && result) {
        return (
            <div className="sp-overlay" ref={overlayRef}>
                <div className="sp-modal">
                    <div className="sp-header">
                        <i className="fa-solid fa-leaf"></i> {action.name}
                    </div>
                    {/* sanitizeHtml wrap (fixpass⚠#10 shape, fixpass#31 discovery — Wave B
                        SANITIZE bucket): result.payload.description carries intentional
                        <br/><br/><em> markup from feyReinforcementsHandler.js:89 around the
                        data-derived feature/spell names. The allowlist (sanitize.js:19) keeps
                        br/em, strips hostile tags. Never return to a raw
                        dangerouslySetInnerHTML here (data-derived face). */}
                    <div className="sp-body" dangerouslySetInnerHTML={{ __html: sanitizeHtml(result.payload.description) }}>
                    </div>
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
                    <i className="fa-solid fa-leaf"></i> {action.name}
                </div>
                <div className="sp-body">
                    <p>Cast <strong>Summon Fey</strong> without material components or spell slot. This use does not consume a spell slot.</p>
                    <div className="fey-reinforcements-modal-options">
                        <label>
                            <input
                                type="checkbox"
                                checked={noConcentration}
                                onChange={e => setNoConcentration(e.target.checked)}
                            />
                            {' '}Skip Concentration (duration becomes 1 minute)
                        </label>
                        <p className="fey-reinforcements-modal-note">
                            {noConcentration
                                ? 'The fey reinforcements will not require Concentration and will last 1 minute.'
                                : 'The fey reinforcements will require Concentration and last up to 1 hour (normal Summon Fey duration).'}
                        </p>
                    </div>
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
                        <i className="fa-solid fa-leaf"></i> Summon Fey
                    </button>
                    <button className="sp-dismiss-btn" onClick={onClose} disabled={dispatched}>Cancel</button>
                </div>
            </div>
        </div>
    );
}

export default FeyReinforcementsModal;
