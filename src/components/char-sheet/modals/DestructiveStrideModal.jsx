import { useRef, useState } from 'react';
import { applyDamageTypeChoice, skipTargetChoice } from '../../../services/automation/handlers/combat/destructiveStrideHandler.js';
import '../CharSheet.css';
import { useOverlayEntranceFocus } from '../../../hooks/ui/useOverlayEntranceFocus.js';

const DAMAGE_TYPES = ['Acid', 'Cold', 'Fire', 'Lightning', 'Thunder'];

const DAMAGE_DATA = {
    Acid: { icon: 'fa-biohazard', description: 'Corrosive acid damage.' },
    Cold: { icon: 'fa-snowflake', description: 'Biting cold damage.' },
    Fire: { icon: 'fa-fire', description: 'Searing fire damage.' },
    Lightning: { icon: 'fa-bolt-lightning', description: 'Crackling lightning damage.' },
    Thunder: { icon: 'fa-volume-high', description: 'Deafening thunder damage.' },
};

function DestructiveStrideModal({ action, playerStats, campaignName, onConfirm, onClose }) {
    const [selected, setSelected] = useState(null);
    // Committed latch (ShieldBashChoiceModal fixpass#481 family idiom —
    // fixpass#528 B4 self-apply cluster): BOTH footer legs dispatch inside
    // this modal (handleApply awaits applyDamageTypeChoice, handleSkip awaits
    // skipTargetChoice; the CLA-113/#516 fix landed host-side in
    // CharActionModals/CharSpecialActions — a host-side latch would be
    // misplaced, triage anomaly 4), so a same-tick double-press
    // double-applies (double ability_use row + double expiration arm from
    // grantStrideSpeedBuff). ONE latch guards BOTH legs (shared committed
    // window — the #524 A8 multi-leg shape); state drives both footer faces'
    // disabled + the committed note; the ref guards same-tick re-entry.
    // Release assessment (#519 discipline): neither handler can reject
    // (setRuntimeValue + caught addEntry legs only), but a NON-FORWARDED
    // apply result (null / unknown type — the handler's invalid-type arm) is
    // an observable settle where the modal STAYS as the only UI (authored
    // "stays open and silent, retry" face — this modal offers NO other close
    // affordance), so that leg RELEASES the latch for the retry. A forwarded
    // result (modal/popup → onConfirm) and every skip settle HOLD: onClose
    // fires unconditionally on skip and the host unmounts on a forwarded
    // apply (contrast BastionOfLawModal's catch-release — no reject exists
    // here). No host-advance reset.
    const [dispatched, setDispatched] = useState(false);
    const dispatchedRef = useRef(false);
    // Entrance focus + stranded-close restore (backlog 2026-11-17 sp-overlay adoption).
    const overlayRef = useRef(null);
    useOverlayEntranceFocus(overlayRef);

    const handleApply = async () => {
        if (!selected || dispatchedRef.current) return;
        dispatchedRef.current = true;
        setDispatched(true);
        const result = await applyDamageTypeChoice(action, playerStats, campaignName, selected);
        if (onConfirm && (result?.type === 'modal' || result?.type === 'popup')) {
            onConfirm(result);
            return;
        }
        // Non-forwarded settle — the modal stays the only UI: release for the retry.
        dispatchedRef.current = false;
        setDispatched(false);
    };

    const handleSkip = async () => {
        if (dispatchedRef.current) return;
        dispatchedRef.current = true;
        setDispatched(true);
        const result = await skipTargetChoice(action, playerStats, campaignName);
        if (result?.type === 'popup' && onConfirm) {
            onConfirm(result);
        }
        onClose();
    };

    return (
        <div className="sp-overlay" ref={overlayRef}>
            <div className="sp-modal">
                <div className="sp-header">
                    <i className="fa-solid fa-person-running"></i> {action?.name || 'Destructive Stride'}
                </div>
                <div className="sp-body">
                    <p>Choose the damage type for Destructive Stride:</p>
                    <div style={{ textAlign: 'left', marginTop: '12px' }}>
                        {DAMAGE_TYPES.map((type, i) => {
                            const isSelected = selected === type;
                            const data = DAMAGE_DATA[type];
                            return (
                                <label key={i} style={{ display: 'block', padding: '8px 12px', margin: '4px 0', borderRadius: '6px', cursor: 'pointer', background: isSelected ? 'rgba(255,255,255,0.15)' : 'transparent', border: isSelected ? '1px solid var(--color-link)' : '1px solid transparent' }}>
                                    <input
                                        type="radio"
                                        name="destructiveStrideType"
                                        checked={isSelected}
                                        onChange={() => setSelected(type)}
                                        style={{ marginRight: '8px' }}
                                    />
                                    <i className={`fa-solid ${data.icon}`}></i> <strong>{type}</strong> — {data.description}
                                </label>
                            );
                        })}
                    </div>
                    <p style={{ fontSize: '0.85em', opacity: 0.7, marginTop: '12px' }}>
                        Note: Choose a creature only if the monk comes within 5 ft. of them while striding.
                    </p>
                    {/* Family committed-note (generic face — the non-CS copy
                        rides): the committed dispatch on either leg is why
                        both footer faces are inert. */}
                    {dispatched && (
                        <p className="sp-note">
                            Effects are being applied — this choice is already committed.
                        </p>
                    )}
                </div>
                <div className="sp-actions">
                    <button className="sp-roll-btn" onClick={handleApply} disabled={!selected || dispatched}>
                        <i className="fa-solid fa-crosshairs"></i> Choose Type
                    </button>
                    <button className="sp-dismiss-btn" onClick={handleSkip} disabled={dispatched}>
                        <i className="fa-solid fa-times"></i> Skip Target
                    </button>
                </div>
            </div>
        </div>
    );
}

export default DestructiveStrideModal;
