import { useRef, useState } from 'react';
import { applyResistanceChoice } from '../../../services/automation/handlers/combat/elementalEpitomeHandler.js';
import '../CharSheet.css';
import './ElementalEpitomeModal.css';
import { useOverlayEntranceFocus } from '../../../hooks/ui/useOverlayEntranceFocus.js';

const RESISTANCE_TYPES = ['Acid', 'Cold', 'Fire', 'Lightning', 'Thunder'];

const RESISTANCE_DATA = {
    Acid: { icon: 'fa-biohazard', description: 'Corrosive acid damage resistance.' },
    Cold: { icon: 'fa-snowflake', description: 'Biting cold damage resistance.' },
    Fire: { icon: 'fa-fire', description: 'Searing fire damage resistance.' },
    Lightning: { icon: 'fa-bolt-lightning', description: 'Crackling lightning damage resistance.' },
    Thunder: { icon: 'fa-volume-high', description: 'Deafening thunder damage resistance.' },
};

function ElementalEpitomeModal({ action, playerStats, campaignName, currentResistance, onConfirm, onClose }) {
    const [selected, setSelected] = useState(currentResistance || null);
    // Committed latch (ShieldBashChoiceModal fixpass#481 family idiom —
    // fixpass#528 B4 self-apply cluster, held-latch shape per #511/#519 +
    // the #521 arcane trio / #524 A8): handleApply awaits
    // applyResistanceChoice INLINE (the modal self-applies; the host
    // CharActionModals handleEpitomeConfirm is popup-only close behind the
    // prop, so a host-side latch would be misplaced — triage anomaly 4). A
    // same-tick double-press on Choose re-fired the apply (double activeBuffs
    // write + double epitomeResistanceType write + double ability_use row)
    // AND re-fired onClose. State drives both footer faces' disabled + the
    // committed note; the ref guards same-tick re-entry. The await is wrapped
    // try/catch/finally (bug-list batch #501 fix): the reject faces are real —
    // the handler derefs `action.name` on undefined action (handler jsx:62,
    // before addEntry's own .catch attaches) and any setRuntimeValue leg can
    // throw — so the catch logs the failure honestly (no fabricated success,
    // no silent swallow) and the finally fires onClose UNCONDITIONALLY: a
    // rejection can never strand the modal open with both footer faces latched
    // inert. The latch HOLDS: exactly one apply + one onClose for the whole
    // cycle, no surviving release face (contrast BastionOfLawModal's
    // catch-release — this modal never re-enables, it always closes). No
    // host-advance reset: the host unmounts this modal, never re-renders it.
    const [dispatched, setDispatched] = useState(false);
    const dispatchedRef = useRef(false);
    // Entrance focus + stranded-close restore (backlog 2026-11-17 sp-overlay adoption).
    const overlayRef = useRef(null);
    useOverlayEntranceFocus(overlayRef);

    const handleApply = async () => {
        if (!selected || dispatchedRef.current) return;
        dispatchedRef.current = true;
        setDispatched(true);
        try {
            const result = await applyResistanceChoice(action, playerStats, campaignName, selected);
            if (result?.type === 'popup' && onConfirm) {
                onConfirm(result.payload);
            }
        } catch (error) {
            console.error('[ElementalEpitome] Apply failed:', error);
        } finally {
            onClose();
        }
    };

    return (
        <div className="sp-overlay" ref={overlayRef}>
            <div className="sp-modal">
                <div className="sp-header">
                    <i className="fa-solid fa-shield-halved"></i> {action?.name || 'Elemental Epitome'}
                </div>
                <div className="sp-body">
                    <p>Choose your damage resistance type:</p>
                    <div className="elemental-epitome-types">
                        {RESISTANCE_TYPES.map((type, i) => {
                            const isSelected = selected === type;
                            const data = RESISTANCE_DATA[type];
                            return (
                                <label key={i} className="elemental-epitome-option" style={{ background: isSelected ? 'rgba(255,255,255,0.15)' : 'transparent', border: isSelected ? '1px solid var(--color-link)' : '1px solid transparent' }}>
                                    <input
                                        type="radio"
                                        name="epitomeResistance"
                                        checked={isSelected}
                                        onChange={() => setSelected(type)}
                                        className="elemental-epitome-input"
                                    />
                                    <i className={`fa-solid ${data.icon}`}></i> <strong>{type}</strong> — {data.description}
                                </label>
                            );
                        })}
                    </div>
                    {currentResistance && (
                        <p className="elemental-epitome-current-resistance">
                            Current resistance: <strong>{currentResistance}</strong>
                        </p>
                    )}
                    {/* Family committed-note (generic face — the non-CS copy
                        rides): the committed dispatch is why both footer
                        faces are inert. */}
                    {dispatched && (
                        <p className="sp-note">
                            Effects are being applied — this choice is already committed.
                        </p>
                    )}
                </div>
                <div className="sp-actions">
                    <button className="sp-roll-btn" onClick={handleApply} disabled={!selected || dispatched}>
                        <i className="fa-solid fa-shield-halved"></i> Choose
                    </button>
                    <button className="sp-dismiss-btn" onClick={onClose} disabled={dispatched}>Cancel</button>
                </div>
            </div>
        </div>
    );
}

export default ElementalEpitomeModal;
