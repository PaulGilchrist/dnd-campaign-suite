import { useRef, useState } from 'react';
import '../CharSheet.css';
import './MultiResistanceSelectionModal.css';
import { useOverlayEntranceFocus } from '../../../hooks/ui/useOverlayEntranceFocus.js';

function AppliedResultModal({ title, icon, result, onClose }) {
    // Entrance focus + stranded-close restore (backlog 2026-11-17 sp-overlay adoption).
    const overlayRef = useRef(null);
    useOverlayEntranceFocus(overlayRef);
    return (
        <div className="sp-overlay" ref={overlayRef}>
            <div className="sp-modal">
                <div className="sp-header">
                    <i className={`fa-solid ${icon || 'fa-shield-halved'}`}></i> {title || 'Resistance Selection'}
                </div>
                {/* JSX text render — description carries no markup: built by
                    boonOfEnergyResistanceHandler.js applyTypeChoice (feature name
                    + selected damage types, rules-data derived). Never
                    dangerouslySetInnerHTML — PLAIN-ESCAPE shape (Wave D1 #29). */}
                <div className="sp-body">{result?.payload?.description || ''}</div>
                <div className="sp-actions">
                    <button className="sp-roll-btn" onClick={onClose}>Done</button>
                </div>
            </div>
        </div>
    );
}

function MultiResistanceSelectionModal({ title, icon, action: _action, playerStats: _playerStats, campaignName: _campaignName, damageTypes, existingTypes, maxSelections, onConfirm, onClose }) {
    const [selected, setSelected] = useState(existingTypes ? [...existingTypes] : []);
    const [applied, setApplied] = useState(false);
    const [result, setResult] = useState(null);
    // Committed latch (ShieldBashChoiceModal fixpass#481 family idiom —
    // fixpass#534 B5; resistance-family twin of the fixpass#528 B4
    // SingleResistanceSelectionModal latch): the confirm awaits onConfirm,
    // whose host (MultiResistanceBlock, CharSpecialActionsModals) NULLS this
    // modal's state FIRST and THEN awaits applyBoonOfEnergyResistance —
    // React flushes the unmount after the tick, so the same-tick window
    // leaves this modal rendered and unlatched, and a double-press re-fires
    // the dispatch (double chosenTypes runtime write + double log rows).
    // Release assessment (#519 discipline): the forwarded leg cannot reject
    // or settle observably from here — applyTypeChoice's only await is
    // setChosenRuntimeValue over the SYNC setRuntimeValue mirror (no reject
    // path; addEntry's catch leg is floating, never awaited) — and the host
    // owns the unmount (it nulls BEFORE the await), so HOLDS; applyTypeChoice's
    // null arm (invalid types) is no release trigger here either: a host
    // unmount-first hold is the default, and this modal is already gone by the
    // time any settle lands (contrast the #528 self-apply leg, where the
    // modal STAYS as the only UI and the null result releases for retry).
    // No catch-release leg, no scoped reset: the host unmounts this modal,
    // never re-renders it in place. State drives both footer faces' disabled
    // + the committed note; the ref guards same-tick re-entry.
    const [dispatched, setDispatched] = useState(false);
    const dispatchedRef = useRef(false);
    // Entrance focus + stranded-close restore (backlog 2026-11-17 sp-overlay adoption).
    const overlayRef = useRef(null);
    useOverlayEntranceFocus(overlayRef);

    const handleToggle = (type) => {
        if (selected.includes(type)) {
            setSelected(selected.filter(t => t !== type));
        } else if (selected.length < maxSelections) {
            setSelected([...selected, type]);
        }
    };

    const handleConfirm = async () => {
        if (selected.length === 0 || dispatchedRef.current) return;
        dispatchedRef.current = true;
        setDispatched(true);
        const res = await onConfirm(selected);
        setResult(res);
        setApplied(true);
    };

    if (applied && result) {
        return <AppliedResultModal title={title} icon={icon} result={result} onClose={onClose} />;
    }

    return (
        <div className="sp-overlay" ref={overlayRef}>
            <div className="sp-modal">
                <div className="sp-header">
                    <i className={`fa-solid ${icon || 'fa-shield-halved'}`}></i> {title || 'Resistance Selection'}
                </div>
                <div className="sp-body">
                    <p>
                        {existingTypes && existingTypes.length > 0
                            ? `Change resistance types (currently ${existingTypes.join(', ')}):`
                            : `Choose ${maxSelections} damage type${maxSelections > 1 ? 's' : ''} to gain resistance to:`
                        }
                    </p>
                    <div className="multi-resistance-types">
                        {damageTypes.map((type, i) => {
                            const isSelected = selected.includes(type);
                            const isExisting = existingTypes && existingTypes.includes(type);
                            const isDisabled = !isSelected && selected.length >= maxSelections;
                            // fix#327-twin-shape mirror (own CSS file, same static token
                            // values as SingleResistanceSelectionModal.css — no cross-import
                            // to avoid coupling sibling components). Selection/existing/cap
                            // are enumerable states, so they ride modifier classes per fix#328
                            // (.selected) and WarBondChooserModal (.capped) precedents;
                            // .existing is emitted only when !isSelected, preserving the
                            // original inline precedence where selected won both ternaries.
                            return (
                                <label key={i} className={'multi-resistance-option' + (isSelected ? ' selected' : '') + (isExisting && !isSelected ? ' existing' : '') + (isDisabled ? ' capped' : '')}>
                                    <input
                                        type="checkbox"
                                        checked={isSelected}
                                        onChange={() => handleToggle(type)}
                                        disabled={isDisabled}
                                        className="multi-resistance-option-input"
                                    />
                                    <strong>{type}</strong>
                                    {isExisting && !isSelected && <span className="multi-resistance-current">(current)</span>}
                                </label>
                            );
                        })}
                    </div>
                    {/* Family committed-note (generic face — the single forwarded
                        dispatch rides): the committed confirm dispatch is why
                        both footer faces are inert. */}
                    {dispatched && (
                        <p className="sp-note">
                            Effects are being applied — this choice is already committed.
                        </p>
                    )}
                </div>
                <div className="sp-actions">
                    <button className="sp-roll-btn" onClick={handleConfirm} disabled={selected.length === 0 || dispatched}>
                        <i className={`fa-solid ${icon || 'fa-shield-halved'}`}></i> {existingTypes && existingTypes.length > 0 ? 'Change Resistances' : 'Choose Resistances'}
                    </button>
                    <button className="sp-dismiss-btn" onClick={onClose} disabled={dispatched}>Cancel</button>
                </div>
            </div>
        </div>
    );
}

export default MultiResistanceSelectionModal;
