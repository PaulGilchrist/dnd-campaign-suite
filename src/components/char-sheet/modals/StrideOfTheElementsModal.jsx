import { useRef, useState } from 'react';
import { STRIDE_OPTIONS } from '../../../services/automation/handlers/combat/strideOfTheElementsHandler.js';
import '../CharSheet.css';
import { useOverlayEntranceFocus } from '../../../hooks/ui/useOverlayEntranceFocus.js';

function StrideOfTheElementsModal({ action, _playerStats, _campaignName, onConfirm, onClose }) {
    const [selected, setSelected] = useState(null);
    // Committed latch (ShieldBashChoiceModal fixpass#481 family idiom — the
    // shorter double-click exposure ShieldBash carried pre-#481; fixpass#511
    // consistency family): Choose dispatches onConfirm, whose host
    // (handleStrideConfirm) writes the buff + ability_use log and closes the
    // lane — no indefinite save-listener wait behind the prop (contrast Open
    // Hand), so the exposure is the same-tick double-press window itself.
    // State drives the footer's disabled faces; the ref guards same-tick
    // re-entry so a double-click can never dispatch a second buff row. The
    // latch HOLDS: the dispatch is fire-and-forget from here (the host closes
    // the modal on the same beat), so there is no null/error settle this modal
    // could observe to release against. No host-advance reset: the host
    // unmounts this modal, never re-renders it in place (contrast the flurry
    // queue's latchTargetRef, OpenHandTechniqueModal fixpass#492).
    const [dispatched, setDispatched] = useState(false);
    const dispatchedRef = useRef(false);
    // Entrance focus + stranded-close restore (backlog 2026-11-17 sp-overlay adoption).
    const overlayRef = useRef(null);
    useOverlayEntranceFocus(overlayRef);

    const handleApply = () => {
        if (!selected || dispatchedRef.current) return;
        const strideOption = STRIDE_OPTIONS.find(o => o.name === selected);
        if (!strideOption) return;

        const buffEntry = { effect: strideOption.effect };
        if (strideOption.speedBonus) buffEntry.speedBonus = strideOption.speedBonus;
        if (strideOption.teleportDistance) buffEntry.teleportDistance = strideOption.teleportDistance;
        if (strideOption.flySpeed) buffEntry.flySpeed = strideOption.flySpeed;

        dispatchedRef.current = true;
        setDispatched(true);
        onConfirm(strideOption.label, buffEntry);
    };

    return (
        <div className="sp-overlay" ref={overlayRef}>
            <div className="sp-modal">
                <div className="sp-header">
                    <i className="fa-solid fa-person-walking"></i> {action?.name || 'Stride of the Elements'}
                </div>
                <div className="sp-body">
                    <p>Choose a special movement type:</p>
                    <div style={{ textAlign: 'left', marginTop: '12px' }}>
                        {STRIDE_OPTIONS.map((opt, i) => {
                            const isSelected = selected === opt.name;
                            return (
                                <label key={i} style={{ display: 'block', padding: '8px 12px', margin: '4px 0', borderRadius: '6px', cursor: 'pointer', background: isSelected ? 'rgba(255,255,255,0.15)' : 'transparent', border: isSelected ? '1px solid var(--color-link)' : '1px solid transparent' }}>
                                    <input
                                        type="radio"
                                        name="strideOption"
                                        checked={isSelected}
                                        onChange={() => setSelected(opt.name)}
                                        style={{ marginRight: '8px' }}
                                    />
                                    <i className={`fa-solid ${opt.icon}`}></i> <strong>{opt.label}</strong> — {opt.description}
                                </label>
                            );
                        })}
                    </div>
                    {/* Family committed-note (AttackRiderModal :349-355 generic
                        face — this modal has no paid cost, so the non-CS copy
                        rides): the committed dispatch is why both footer faces
                        are inert. */}
                    {dispatched && (
                        <p className="sp-note">
                            Effects are being applied — this choice is already committed.
                        </p>
                    )}
                </div>
                <div className="sp-actions">
                    <button className="sp-roll-btn" onClick={handleApply} disabled={!selected || dispatched}>
                        <i className="fa-solid fa-person-walking"></i> Choose
                    </button>
                    <button className="sp-dismiss-btn" onClick={onClose} disabled={dispatched}>Cancel</button>
                </div>
            </div>
        </div>
    );
}

export default StrideOfTheElementsModal;
