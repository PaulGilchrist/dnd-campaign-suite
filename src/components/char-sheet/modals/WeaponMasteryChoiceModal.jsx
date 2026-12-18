import { useRef, useState } from 'react';
import { applyWeaponMasteryChoice } from '../../../services/automation/index.js';
import '../CharSheet.css';
import './WeaponMasteryChoiceModal.css';
import { useOverlayEntranceFocus } from '../../../hooks/ui/useOverlayEntranceFocus.js';

function WeaponMasteryChoiceModal({ action: _action, playerStats, campaignName, masteryProperties, onClose, onConfirm }) {
    const [selected, setSelected] = useState(null);
    const [result, setResult] = useState(null);
    // Committed latch (ShieldBashChoiceModal fixpass#481 family idiom —
    // fixpass#528 B4 self-apply cluster, held-latch shape per #511/#519 +
    // the #521 arcane trio): handleSelect awaits applyWeaponMasteryChoice
    // INLINE (the modal self-applies) and BOTH hosts are close-only
    // onConfirm (useModalHandlers handleWeaponMasteryChoice +
    // CharSpecialActionsModals) — a host-side latch would be misplaced
    // (triage anomaly 4). The double-fire window is this modal's own await:
    // a same-tick double-press on Select re-fired the apply (double
    // _Weapon_Master_chosenMastery write + double ability_use row) AND
    // re-fired onConfirm. The latch HOLDS: applyMasterySelection cannot
    // reject (setRuntimeValue sync mirror + caught addEntry leg only), and
    // post-await onConfirm fires (the host closes) or the result view
    // replaces this UI below — no surviving retry face (contrast
    // BastionOfLawModal's catch-release). State drives both footer faces'
    // disabled + the committed note; the ref guards same-tick re-entry. No
    // host-advance reset: the host unmounts this modal, never re-renders it
    // in place.
    const [dispatched, setDispatched] = useState(false);
    const dispatchedRef = useRef(false);
    // Entrance focus + stranded-close restore (backlog 2026-11-17 sp-overlay adoption).
    const overlayRef = useRef(null);
    useOverlayEntranceFocus(overlayRef);

    const handleSelect = async () => {
        if (!selected || dispatchedRef.current) return;
        dispatchedRef.current = true;
        setDispatched(true);
        const res = await applyWeaponMasteryChoice(selected, playerStats, campaignName);
        setResult(res);
        if (onConfirm) onConfirm(selected);
    };

    if (result) {
        return (
            <div className="sp-overlay" ref={overlayRef}>
                <div className="sp-modal">
                    <div className="sp-header">
                        <i className="fa-solid fa-crosshairs"></i> Weapon Master
                    </div>
                    {/* JSX text render — description carries no markup: built by
                        weaponMasteryChoiceHandler.js applyMasterySelection /
                        handleMasterySelection (mastery property name, weapon-data
                        derived). Never dangerouslySetInnerHTML — PLAIN-ESCAPE
                        shape (Wave D1 #26; sibling of WeaponMasteryModal #23). */}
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
                    <i className="fa-solid fa-crosshairs"></i> Weapon Master — Choose Mastery
                </div>
                <div className="sp-body">
                    <p>Choose a mastery property to activate with your weapon attacks:</p>
                    <div className="weapon-mastery-options">
                        {masteryProperties.map((m, i) => {
                            const isSelected = selected === m;
                            return (
                                // Static decoration is class-owned; the selected/unselected
                                // ternaries were enumerable state, so they ride the .selected
                                // modifier class (fix#328 shield-bash-option.selected precedent) —
                                // zero inline styles remain (pin pass #278).
                                <label key={i} className={`weapon-mastery-option${isSelected ? ' selected' : ''}`}>
                                    <input
                                        type="radio"
                                        name="weaponMasteryChoice"
                                        checked={isSelected}
                                        onChange={() => setSelected(m)}
                                        className="weapon-mastery-option-input"
                                    />
                                    <strong>{m}</strong>
                                </label>
                            );
                        })}
                    </div>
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
                    <button className="sp-roll-btn" onClick={handleSelect} disabled={!selected || dispatched}>
                        <i className="fa-solid fa-check"></i> Select
                    </button>
                    <button className="sp-dismiss-btn" onClick={onClose} disabled={dispatched}>Skip</button>
                </div>
            </div>
        </div>
    );
}

export default WeaponMasteryChoiceModal;
