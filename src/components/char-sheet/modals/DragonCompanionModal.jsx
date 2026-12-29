import { useRef, useState } from 'react';
import { confirmDragonCompanion } from '../../../services/automation/handlers/class-sorcerer/dragonCompanionHandler.js';
import { sanitizeHtml } from '../../../services/ui/sanitize.js';
import '../CharSheet.css';
import './DragonCompanionModal.css';
import { useOverlayEntranceFocus } from '../../../hooks/ui/useOverlayEntranceFocus.js';

function DragonCompanionModal({ action, playerStats, campaignName, onClose }) {
    const [noConcentration, setNoConcentration] = useState(false);
    const [applied, setApplied] = useState(false);
    const [result, setResult] = useState(null);
    // Committed latch (ShieldBashChoiceModal fixpass#481 family idiom —
    // fixpass#551 B4-FAMILY SELF-APPLY FLEET, SUB-BATCH A): handleConfirm
    // awaits confirmDragonCompanion INLINE (self-apply; the result face swaps
    // the view only post-resolve), so a same-tick double-press re-fires the
    // confirm over the whole await window: the free-cast count read is the
    // sync mirror, so with ≥2 casts the second press DOUBLE-DECREMENTS the
    // counter; with 1 cast it renders a FALSE 'No free casts remaining'
    // refusal over the successful cast. State drives both footer faces'
    // disabled + the committed note; the ref guards same-tick re-entry.
    // Release assessment (#519 discipline): confirmDragonCompanion cannot
    // reject on production props (its only await is setRuntimeValue — the sync
    // mirror + .catch'd fetch leg) and NO retry face exists (no setError) →
    // HOLDS; the result view replaces the chooser on settle (terminal) and the
    // host (CharActionModals.SecondaryModals) unmounts only via onClose.
    const [dispatched, setDispatched] = useState(false);
    const dispatchedRef = useRef(false);
    // Entrance focus + stranded-close restore (backlog 2026-11-17 sp-overlay adoption).
    const overlayRef = useRef(null);
    useOverlayEntranceFocus(overlayRef);

    const handleConfirm = async () => {
        if (dispatchedRef.current) return;
        dispatchedRef.current = true;
        setDispatched(true);
        const res = await confirmDragonCompanion(action, playerStats, campaignName, noConcentration);
        setResult(res);
        setApplied(true);
    };

    if (applied && result) {
        return (
            <div className="sp-overlay" ref={overlayRef}>
                <div className="sp-modal">
                    <div className="sp-header">
                        <i className="fa-solid fa-dragon"></i> {action.name}
                    </div>
                    {/* sanitizeHtml wrap (fixpass⚠#10 shape, fixpass#31 discovery — Wave B
                        SANITIZE bucket): result.payload.description carries intentional
                        <br/><br/><em> markup from dragonCompanionHandler.js:69 around the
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
                    <i className="fa-solid fa-dragon"></i> {action.name}
                </div>
                <div className="sp-body">
                    <p>Cast <strong>Summon Dragon</strong> without material components or spell slot.</p>
                    <div className="dragon-companion-option-group">
                        <label className="dragon-companion-skip-label">
                            <input
                                type="checkbox"
                                checked={noConcentration}
                                onChange={e => setNoConcentration(e.target.checked)}
                            />
                            {' '}Skip Concentration (duration becomes 1 minute)
                        </label>
                        <p className="dragon-companion-duration-hint">
                            {noConcentration
                                ? 'The dragon companion will not require Concentration and will last 1 minute.'
                                : 'The dragon companion will require Concentration and last up to 1 hour (normal Summon Dragon duration).'}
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
                        <i className="fa-solid fa-dragon"></i> Summon Dragon
                    </button>
                    <button className="sp-dismiss-btn" onClick={onClose} disabled={dispatched}>Cancel</button>
                </div>
            </div>
        </div>
    );
}

export default DragonCompanionModal;
