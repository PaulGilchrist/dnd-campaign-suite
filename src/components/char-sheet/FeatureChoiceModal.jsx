import { sanitizeHtml } from '../../services/ui/sanitize.js';
import { useOverlayEntranceFocus } from '../../hooks/ui/useOverlayEntranceFocus.js';
import { useRef, useState } from 'react';

function FeatureChoiceModal({ featureChoiceModal, handleFeatureChoiceConfirm, handleFeatureChoiceSkip }) {
    // Committed latch (ShieldBashChoiceModal fixpass#481 family idiom —
    // fixpass#545 A2): every confirm branch of the host's
    // handleFeatureChoiceConfirm (CharSpecialActions.jsx:431-) applies with this
    // chooser still mounted — the host unmounts LAST (setFeatureChoiceModal(null)
    // after the branch's applies) — so a same-tick double-press re-dispatched the
    // choice (double runtime write / double log / double popup). State drives the
    // disabled faces; the ref guards same-tick re-entry.
    // HOLDS with NO catch-release (#510 leg not needed — reject-assessment trace,
    // fixpass#545): no branch can reject — defensive_tactics/hunter_prey await
    // setRuntimeValue, whose fetch self-catches (useRuntimeState.js:195), and both
    // handlers' addEntry is self-caught; the damage_bonus fall-through awaits
    // nothing. No reject means no reject-retry face for the latch to release
    // against — the committed face is the terminal truth until the host unmounts
    // (CharSpecialActionsModals.jsx:507 flag gate → fresh mount per prompt, so no
    // scoped reset: the payload is stable during the dispatch).
    const [dispatched, setDispatched] = useState(false);
    const dispatchedRef = useRef(false);
    // Entrance focus + stranded-close restore (backlog 2026-11-17 sp-overlay adoption).
    const overlayRef = useRef(null);
    useOverlayEntranceFocus(overlayRef);

    const handleOptionClick = async (optName) => {
        if (dispatchedRef.current) return;
        dispatchedRef.current = true;
        setDispatched(true);
        await handleFeatureChoiceConfirm(optName);
    };

    if (!featureChoiceModal) return null;
    return (
        <div className="sp-overlay" ref={overlayRef}>
            <div className="sp-modal">
                <div className="sp-header">
                    <i className="fa-solid fa-bolt"></i> {featureChoiceModal.action.name}
                </div>
                <div className="sp-body">
                    <p><b>Choose your option:</b></p>
                    <p style={{ opacity: 0.8, fontSize: '0.9em' }} dangerouslySetInnerHTML={{ __html: sanitizeHtml(featureChoiceModal.action.description) }}></p>
                    <div style={{ textAlign: 'center', marginTop: '16px' }}>
                        {featureChoiceModal.options.map((opt, i) => {
                            const optName = typeof opt === 'string' ? opt : opt.name;
                            return (
                                <button
                                    key={optName || i}
                                    className="sp-roll-btn"
                                    style={{ margin: '0 6px 8px 6px' }}
                                    onClick={() => handleOptionClick(optName)}
                                    disabled={dispatched}
                                >
                                    {optName}
                                </button>
                            );
                        })}
                    </div>
                    {/* Family committed-note (BastionOfLawModal fixpass#517 copy —
                        global .sp-note vocabulary): the pending host apply is why
                        every face is inert. */}
                    {dispatched && (
                        <p className="sp-note">
                            Effects are being applied — this choice is already committed.
                        </p>
                    )}
                </div>
                <div className="sp-actions">
                    <button className="sp-dismiss-btn" onClick={handleFeatureChoiceSkip} disabled={dispatched}>Cancel</button>
                </div>
            </div>
        </div>
    );
}

export default FeatureChoiceModal;
