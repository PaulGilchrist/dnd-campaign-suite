import { useRef, useState } from 'react';
import './WarBondChooserModal.css';
import { useOverlayEntranceFocus } from '../../../hooks/ui/useOverlayEntranceFocus.js';

function WarBondChooserModal({ title, icon, options, maxChoices, existing, confirmLabel, onConfirm, onClose }) {
    const [selected, setSelected] = useState(maxChoices > 1 && Array.isArray(existing) ? [...existing] : []);
    const [result, setResult] = useState(null);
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
        if (selected.length === 0) return;
        const res = await onConfirm(selected);
        if (res) setResult(res);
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
                </div>
                <div className="sp-actions">
                    <button className="sp-roll-btn" onClick={handleConfirm} disabled={selected.length === 0}>
                        <i className="fa-solid fa-check"></i> {confirmLabel}
                    </button>
                    <button className="sp-dismiss-btn" onClick={onClose}>Skip</button>
                </div>
            </div>
        </div>
    );
}

export default WarBondChooserModal;
