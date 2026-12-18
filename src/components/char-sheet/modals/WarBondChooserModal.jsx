import { useRef, useState } from 'react';
import './WarBondChooserModal.css';
import { useOverlayEntranceFocus } from '../../../hooks/ui/useOverlayEntranceFocus.js';

function WarBondChooserModal({ title, icon, options, maxChoices, existing, confirmLabel, onConfirm, onClose }) {
    const [selected, setSelected] = useState(maxChoices > 1 && Array.isArray(existing) ? [...existing] : []);
    const [result, setResult] = useState(null);
    // Committed latch (#481 family idiom, fixpass#520 M2 — the chooser behind
    // the bond row (CharBonusActions handleBond) and the summon modal
    // (SecondaryModals handleSummon) awaited onConfirm with zero guard: a
    // same-tick double-press inside the service await double-bonded /
    // double-summoned (double warBondWeapons write + double log rows). State
    // drives the CTA's disabled face + the committed note; the ref guards
    // same-tick re-entry. The latch HOLDS on a truthy resolve — the result
    // face replaces the chooser, so the committed footer is moot (host
    // onClose unmounts). Two honest unlatches: the falsy resolve (a contract
    // breach — warBondHandler's handleBond/handleSummon ALWAYS resolve a popup
    // object, so a falsy one committed nothing; release + loud log, the
    // OpenHandTechniqueModal null-breach idiom) and the dispatch catch (the
    // host await is a setRuntimeValue fetch that CAN reject — #510-#512 law:
    // release, never wedge, honest error face). Skip stays live (the chooser's
    // only dismiss lane — closing mid-write leaves the bond landing host-side;
    // the MagicMissileTargetPopup fixpass#518 transport twin's shape).
    const [dispatched, setDispatched] = useState(false);
    const dispatchedRef = useRef(false);
    const [confirmError, setConfirmError] = useState(null);
    // Entrance focus + stranded-close restore (backlog 2026-11-17 sp-overlay adoption).
    const overlayRef = useRef(null);
    useOverlayEntranceFocus(overlayRef);

    const toggle = (name) => {
        setSelected(prev => {
            if (prev.includes(name)) return prev.filter(w => w !== name);
            if (maxChoices <= 1) return [name];
            if (prev.length >= maxChoices) return prev;
            return [...prev, name];
        });
    };

    const handleConfirm = async () => {
        if (selected.length === 0 || dispatchedRef.current) return;
        dispatchedRef.current = true;
        setDispatched(true);
        setConfirmError(null);
        try {
            const res = await onConfirm(selected);
            if (res) {
                setResult(res);
                return; // result face replaces the chooser — latch moot (HOLD)
            }
            // Contract breach: a falsy resolve committed nothing — release the
            // latch so the retained selection retries, never a dead-end chooser.
            dispatchedRef.current = false;
            setDispatched(false);
            console.error('WarBondChooserModal: onConfirm resolved without a result payload');
        } catch (e) {
            // Catch release (#510-#512 law): the host's confirm REJECTED —
            // nothing committed on this leg; release and the retained selection
            // retries, never a wedged committed face.
            dispatchedRef.current = false;
            setDispatched(false);
            console.error('War Bond confirm failed', e);
            setConfirmError(`Failed to confirm War Bond: ${e.message}`);
        }
    };

    if (result) {
        return (
            <div className="sp-overlay" ref={overlayRef}>
                <div className="sp-modal">
                    <div className="sp-header">
                        <i className={`fa-solid ${icon || 'fa-link'}`}></i> {title}
                    </div>
                    {/* JSX text render — description carries no markup: built by
                        warBondHandler.js handleBond/handleSummon/handleBond-family
                        refusals (inventory weapon names). Never
                        dangerouslySetInnerHTML — PLAIN-ESCAPE shape (Wave D1 #28). */}
                    <div className="sp-body">{result.payload?.description || ''}</div>
                    <div className="sp-actions">
                        <button className="sp-roll-btn" onClick={onClose}>Done</button>
                    </div>
                </div>
            </div>
        );
    }

    const capReached = selected.length >= maxChoices;

    return (
        <div className="sp-overlay" ref={overlayRef}>
            <div className="sp-modal">
                <div className="sp-header">
                    <i className={`fa-solid ${icon || 'fa-link'}`}></i> {title}
                </div>
                <div className="sp-body">
                    <p>{maxChoices > 1 ? <>Choose up to <b>{maxChoices}</b> weapons:</> : <>Choose one weapon:</>}</p>
                    <div className="war-bond-chooser-list">
                        {(options || []).map((name) => {
                            const isSelected = selected.includes(name);
                            const isDisabled = capReached && !isSelected;
                            return (
                                <label key={name} className={'war-bond-chooser-option' + (isSelected ? ' selected' : '') + (isDisabled ? ' capped' : '')}>
                                    <input
                                        type="checkbox"
                                        checked={isSelected}
                                        disabled={isDisabled}
                                        onChange={() => toggle(name)}
                                    />
                                    <strong>{name}</strong>
                                </label>
                            );
                        })}
                    </div>
                    <p className="war-bond-chooser-count">Selected: {selected.length}/{maxChoices}</p>
                    {/* Family committed/catch-release faces (fixpass#520 M2 —
                        the #510–#512 latch family, MassHealModal fixpass#519
                        generic committed copy). PLAIN-ESCAPE shape (Wave D1
                        #28): e.message is React-escaped JSX text, never a
                        dangerouslySetInnerHTML sink. */}
                    {confirmError && (
                        <p className="sp-note sp-note-danger" role="alert" data-testid="warbond-confirm-error">
                            <i className="fa-solid fa-triangle-exclamation"></i> {confirmError}
                        </p>
                    )}
                    {dispatched && !confirmError && (
                        <p className="sp-note" data-testid="warbond-committed">
                            Effects are being applied — this choice is already committed.
                        </p>
                    )}
                </div>
                <div className="sp-actions">
                    <button className="sp-roll-btn" onClick={handleConfirm} disabled={selected.length === 0 || dispatched}>
                        <i className="fa-solid fa-check"></i> {confirmLabel}
                    </button>
                    <button className="sp-dismiss-btn" onClick={onClose}>Skip</button>
                </div>
            </div>
        </div>
    );
}

export default WarBondChooserModal;
