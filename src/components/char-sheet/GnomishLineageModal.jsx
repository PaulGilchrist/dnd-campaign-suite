import { sanitizeHtml } from '../../services/ui/sanitize.js';
import { useOverlayEntranceFocus } from '../../hooks/ui/useOverlayEntranceFocus.js';
import { useRef, useState } from 'react';

function GnomishLineageModal({ gnomishLineageModal, handleGnomishLineageConfirm, handleGnomishLineageSkip }) {
    // Committed latch (ShieldBashChoiceModal fixpass#481 family idiom —
    // fixpass#544 A1 lineage-confirm twins): the chooser awaits the host's
    // handleGnomishLineageConfirm (CharSpecialActions.jsx useLineageConfirms —
    // `await confirmGnomishLineage` → showPayloadPopup →
    // setGnomishLineageModal(null)) with this modal still open, and the host
    // unmounts LAST. The host's `if (!gnomishLineageModal) return` guard reads
    // RENDER state, so a same-tick second press passes it → double lineage
    // confirm + double popup. The ref guards same-tick re-entry; the state
    // drives every face's disabled + the committed note. HELD — no release leg
    // (#519 discipline, assessed at dispatch): confirmGnomishLineage cannot
    // reject (lookup-then-sync setRuntimeValue legs only — the
    // WeaponMasteryChoiceModal assessment class), and on resolve the host
    // unmounts this modal, so there is no settle this modal could release
    // against — the committed face is the terminal truth (contrast
    // BastionOfLawModal's catch-release). No scoped reset: the host's payload
    // is stable during the dispatch, and the MODAL_BLOCKS host unmounts this
    // component when the payload clears — a fresh latch per open.
    const [dispatched, setDispatched] = useState(false);
    const dispatchedRef = useRef(false);
    // Entrance focus + stranded-close restore (backlog 2026-11-17 sp-overlay adoption).
    const overlayRef = useRef(null);
    useOverlayEntranceFocus(overlayRef);
    if (!gnomishLineageModal) return null;
    const { action, playerStats, campaignName } = gnomishLineageModal;
    const options = action?.automation?.options || [];

    const handleConfirm = (optName) => {
        if (dispatchedRef.current) return;
        dispatchedRef.current = true;
        setDispatched(true);
        handleGnomishLineageConfirm(optName, playerStats, campaignName);
    };
    return (
        <div className="sp-overlay" ref={overlayRef}>
            <div className="sp-modal">
                <div className="sp-header">
                    <i className="fa-solid fa-bolt"></i> {action?.name || 'Gnomish Lineage'}
                </div>
                <div className="sp-body">
                    <p><b>Choose your lineage:</b></p>
                    <p style={{ opacity: 0.8, fontSize: '0.9em' }} dangerouslySetInnerHTML={{ __html: sanitizeHtml(action?.description || '') }}></p>
                    <div style={{ textAlign: 'center', marginTop: '16px' }}>
                        {options.map((opt, i) => {
                            const optName = typeof opt === 'string' ? opt : opt.name;
                            return (
                                <button
                                    key={optName || i}
                                    className="sp-roll-btn"
                                    style={{ margin: '0 6px 8px 6px' }}
                                    onClick={() => handleConfirm(optName)}
                                    disabled={dispatched}
                                >
                                    {optName}
                                </button>
                            );
                        })}
                    </div>
                    {/* Family committed-note (generic face — the non-CS copy
                        rides): the committed dispatch is why every face is
                        inert. */}
                    {dispatched && (
                        <p className="sp-note">
                            Effects are being applied — this choice is already committed.
                        </p>
                    )}
                </div>
                <div className="sp-actions">
                    <button className="sp-dismiss-btn" onClick={handleGnomishLineageSkip} disabled={dispatched}>Cancel</button>
                </div>
            </div>
        </div>
    );
}

export default GnomishLineageModal;
