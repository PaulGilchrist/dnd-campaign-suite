import { useRef, useState } from 'react';
import { applyDamageTypeChoice } from '../../../../services/automation/handlers/class-cleric-paladin/sacredWeaponHandler.js';
import '../../CharSheet.css';
import './SacredWeaponModal.css';
import { useOverlayEntranceFocus } from '../../../../hooks/ui/useOverlayEntranceFocus.js';

function SacredWeaponModal({ action, playerStats, campaignName, onClose, onCancel }) {
    const [selected, setSelected] = useState(null);
    const [applied, setApplied] = useState(false);
    const [result, setResult] = useState(null);
    // Committed latch (ShieldBashChoiceModal fixpass#481 family idiom —
    // fixpass#SUB-BATCH-C B4-FAMILY SELF-APPLY FLEET): handleApply awaits
    // applyDamageTypeChoice INLINE (self-apply; the result face swaps the view
    // only post-resolve), so a same-tick double-press re-fires the activation
    // over the whole await window (double activeBuffs write + double
    // expiration clock + double ability_use row — the Channel Divinity charge
    // itself is spent upstream in handle()). State drives both footer faces'
    // disabled + the committed note; the ref guards same-tick re-entry.
    // Release assessment (#519 discipline): applyDamageTypeChoice cannot
    // reject (sync setRuntimeValue mirror + sync addExpiration + floating
    // addEntry .catch) and NO retry face exists → HOLDS; the result view
    // replaces the chooser on settle (terminal) and the host
    // (CharActionModals.SecondaryModals) unmounts only via onClose. Cancel
    // joins: the dispatch is committed — abandoning mid-flight would race the
    // CLA-301 refund lane against the in-flight activation write.
    const [dispatched, setDispatched] = useState(false);
    const dispatchedRef = useRef(false);
    // Entrance focus + stranded-close restore (backlog 2026-11-17 sp-overlay adoption).
    const overlayRef = useRef(null);
    useOverlayEntranceFocus(overlayRef);

    const options = action.automation?.options || [];

    const handleApply = async () => {
        if (!selected || dispatchedRef.current) return;
        dispatchedRef.current = true;
        setDispatched(true);
        const res = await applyDamageTypeChoice(action, playerStats, campaignName, selected);
        setResult(res);
        setApplied(true);
    };

    const handleCancel = () => {
        if (onCancel) {
            onCancel();
        } else {
            onClose?.();
        }
    };

    if (applied && result) {
        return (
            <div className="sp-overlay" ref={overlayRef}>
                <div className="sp-modal">
                    <div className="sp-header">
                        <i className="fa-solid fa-sun"></i> {action.name}
                    </div>
                    {/* JSX text render — description carries no markup: built by
                        sacredWeaponHandler.js activateSacredWeapon (:178) from the
                        static LIGHT_TEXT (:12), action.name, chosen damageType and
                        numeric charges. Never dangerouslySetInnerHTML — PLAIN-ESCAPE
                        shape (Wave D2 #36). */}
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
                    <i className="fa-solid fa-sun"></i> {action.name}
                </div>
                <div className="sp-body">
                    <p>Choose the damage type for Sacred Weapon:</p>
                    <div className="sacred-weapon-options">
                        {options.map((opt, i) => {
                            const isSelected = selected === opt.name;
                            return (
                                <label key={i} className={`sacred-weapon-option${isSelected ? ' selected' : ''}`}>
                                    <input
                                        type="radio"
                                        name="sacredWeaponOption"
                                        checked={isSelected}
                                        onChange={() => setSelected(opt.name)}
                                    />
                                    <strong>{opt.name}</strong>
                                </label>
                            );
                        })}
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
                    <button className="sp-roll-btn" onClick={handleApply} disabled={!selected || dispatched}>
                        <i className="fa-solid fa-sun"></i> Activate Sacred Weapon
                    </button>
                    <button className="sp-dismiss-btn" onClick={handleCancel} disabled={dispatched}>Cancel</button>
                </div>
            </div>
        </div>
    );
}

export default SacredWeaponModal;
