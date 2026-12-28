import { useOverlayEntranceFocus } from '../../hooks/ui/useOverlayEntranceFocus.js';
import { useRef, useState, useEffect } from 'react';
import {
    getElfisLineageWizardCantrip,
    getWizardCantripOptions,
    resolveElfishLineage,
} from '../../services/automation/handlers/class-other/elfishLineageHandler.js';
import './WizardCantripSwapModal.css';

// The High Elf wizard-cantrip swap picker (2024 PHB Elfish Lineage: "You know
// the prestidigitation cantrip. Whenever you finish a Long Rest, you can replace
// that cantrip with a different cantrip from the Wizard spell list"). Opened
// from the "Elfish Lineage" trait row once a swap lineage is selected (the
// elfishLineageHandler handle() router). The current cantrip is disabled (the
// book replaces it with a DIFFERENT cantrip); the eligible list is the disk
// Wizard-cantrip face via the handler's getWizardCantripOptions (never a
// hand-copied roster).
function WizardCantripSwapModal({ wizardCantripSwapModal, handleWizardCantripSwapConfirm, handleWizardCantripSwapSkip }) {
    // Committed latch (ShieldBashChoiceModal fixpass#481 family idiom — the
    // lineage-confirm twins): the picker awaits the host's
    // handleWizardCantripSwapConfirm (CharSpecialActions.jsx useLineageConfirms —
    // `await changeElfisLineageCantrip` → showPayloadPopup →
    // setWizardCantripSwapModal(null)) with this modal still open, and the host
    // unmounts LAST. The ref guards same-tick re-entry; the state drives every
    // face's disabled + the committed note. HELD — no release leg (#519
    // discipline): changeElfisLineageCantrip cannot reject (validate-then-sync
    // setRuntimeValue legs only), and on resolve the host unmounts this modal,
    // so there is no settle this modal could release against. A fresh latch per
    // open (the MODAL_BLOCKS host unmounts when the payload clears).
    const [dispatched, setDispatched] = useState(false);
    const dispatchedRef = useRef(false);
    // Entrance focus + stranded-close restore (sp-overlay adoption idiom).
    const overlayRef = useRef(null);
    useOverlayEntranceFocus(overlayRef);
    // null = the disk Wizard-cantrip list has not resolved yet (honest loading
    // face — never an empty menu dressed as the full list).
    const [cantrips, setCantrips] = useState(null);

    const isOpen = Boolean(wizardCantripSwapModal);
    const { playerStats, campaignName } = wizardCantripSwapModal || {};
    const currentCantrip = isOpen ? getElfisLineageWizardCantrip(playerStats, campaignName) : null;
    const lineageName = isOpen ? resolveElfishLineage(playerStats, campaignName) : null;

    useEffect(() => {
        if (!isOpen) return;
        let cancelled = false;
        getWizardCantripOptions(playerStats).then((names) => {
            if (!cancelled) setCantrips(names);
        });
        return () => { cancelled = true; };
    }, [isOpen, playerStats]);

    const handleConfirm = (cantripName) => {
        if (dispatchedRef.current) return;
        dispatchedRef.current = true;
        setDispatched(true);
        handleWizardCantripSwapConfirm(cantripName, playerStats, campaignName);
    };

    if (!isOpen) return null;
    return (
        <div className="sp-overlay" ref={overlayRef}>
            <div className="sp-modal sp-modal--wide">
                <div className="sp-header">
                    <i className="fa-solid fa-hat-wizard"></i> Wizard Cantrip Swap
                </div>
                <div className="sp-body">
                    <p><b>Replace your known wizard cantrip.</b></p>
                    <p>
                        {lineageName ? `${lineageName} lineage` : 'Elfish lineage'} — current cantrip:{' '}
                        <b>{currentCantrip || '—'}</b>
                    </p>
                    <p>Choose a different cantrip from the Wizard spell list:</p>
                    {cantrips === null ? (
                        <p className="sp-note">Loading the Wizard spell list…</p>
                    ) : cantrips.length === 0 ? (
                        <p className="sp-note">No Wizard cantrips are available — the spell list could not be loaded.</p>
                    ) : (
                        <div className="wizard-cantrip-swap-grid">
                            {cantrips.map((name) => (
                                <button
                                    key={name}
                                    className="sp-roll-btn"
                                    onClick={() => handleConfirm(name)}
                                    disabled={dispatched || name === currentCantrip}
                                >
                                    {name}
                                </button>
                            ))}
                        </div>
                    )}
                    {/* Family committed-note (generic face): the committed dispatch
                        is why every face is inert. */}
                    {dispatched && (
                        <p className="sp-note">
                            Effects are being applied — this choice is already committed.
                        </p>
                    )}
                </div>
                <div className="sp-actions">
                    <button className="sp-dismiss-btn" onClick={handleWizardCantripSwapSkip} disabled={dispatched}>Cancel</button>
                </div>
            </div>
        </div>
    );
}

export default WizardCantripSwapModal;