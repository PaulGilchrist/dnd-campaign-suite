import { useRef, useState } from 'react';
import { applyTypeChoice } from '../../../services/automation/handlers/class-warlock/fiendishResilienceHandler.js';
import '../CharSheet.css';
import './SingleResistanceSelectionModal.css';
import { useOverlayEntranceFocus } from '../../../hooks/ui/useOverlayEntranceFocus.js';

function ResistanceHeader({ title, icon, action }) {
    return (
        <div className="sp-header">
            <i className={`fa-solid ${icon || 'fa-shield-halved'}`}></i> {title || action?.name || 'Resistance Selection'}
        </div>
    );
}

function ResistanceAppliedView({ title, icon, action, result, onClose }) {
    // Entrance focus + stranded-close restore (backlog 2026-11-17 sp-overlay adoption).
    const overlayRef = useRef(null);
    useOverlayEntranceFocus(overlayRef);
    return (
        <div className="sp-overlay" ref={overlayRef}>
            <div className="sp-modal">
                <ResistanceHeader title={title} icon={icon} action={action} />
                {/* JSX text render — description carries no markup: built by
                    fiendishResilienceHandler.js applyTypeChoice (feature name +
                    chosen damage type, rules-data derived). Never
                    dangerouslySetInnerHTML — PLAIN-ESCAPE shape (Wave D1 #31). */}
                <div className="sp-body">{result.payload.description}</div>
                <div className="sp-actions">
                    <button className="sp-roll-btn" onClick={onClose}>Done</button>
                </div>
            </div>
        </div>
    );
}

function ResistanceTypeRow({ type, isSelected, isExisting, hasSelection, setSelected }) {
    return (
        // Dynamic-data exception (fix#313 precedent): background/border derive
        // from selection/existing state and stay inline; static decoration is
        // class-owned (.single-resistance-option in SingleResistanceSelectionModal.css).
        <label
            className="single-resistance-option"
            style={{ background: isSelected ? 'rgba(255,255,255,0.15)' : (isExisting ? 'rgba(100,200,255,0.1)' : 'transparent'), border: isSelected ? '1px solid var(--color-link)' : (isExisting ? '1px dashed var(--color-link)' : '1px solid transparent') }}
        >
            <input
                type="radio"
                name="resistanceSelectionOption"
                checked={isSelected}
                onChange={() => setSelected(type)}
                className="single-resistance-input"
            />
            <strong>{type}</strong>
            {isExisting && !hasSelection && <span className="single-resistance-current">(current)</span>}
        </label>
    );
}

function SingleResistanceSelectionModal({ title, icon, action, playerStats, campaignName, onClose, onConfirm }) {
    const [selected, setSelected] = useState(null);
    const [applied, setApplied] = useState(false);
    const [result, setResult] = useState(null);
    // Entrance focus + stranded-close restore (backlog 2026-11-17 sp-overlay adoption).
    const overlayRef = useRef(null);
    useOverlayEntranceFocus(overlayRef);

    const damageTypes = action?.automation?.damageTypes || [
        'Acid', 'Bludgeoning', 'Cold', 'Fire', 'Lightning',
        'Necrotic', 'Piercing', 'Poison', 'Psychic', 'Radiant',
        'Slashing', 'Thunder'
    ];
    const existingType = action?.existingType;

    const handleApply = async () => {
        if (!selected) return;
        if (onConfirm) {
            onConfirm(selected);
            return;
        }
        const res = await applyTypeChoice(action, playerStats, campaignName, selected);
        setResult(res);
        setApplied(true);
    };

    if (applied && result && !onConfirm) {
        return <ResistanceAppliedView title={title} icon={icon} action={action} result={result} onClose={onClose} />;
    }

    return (
        <div className="sp-overlay" ref={overlayRef}>
            <div className="sp-modal">
                <ResistanceHeader title={title} icon={icon} action={action} />
                <div className="sp-body">
                    <p>{existingType ? 'Change damage type (currently ' + existingType + '):' : 'Choose one damage type (other than Force). You gain resistance to that type until you choose a different one.'}</p>
                    <div className="single-resistance-types">
                        {damageTypes.map((type) => (
                            <ResistanceTypeRow
                                key={type}
                                type={type}
                                isSelected={selected === type}
                                isExisting={type === existingType}
                                hasSelection={!!selected}
                                setSelected={setSelected}
                            />
                        ))}
                    </div>
                </div>
                <div className="sp-actions">
                    <button className="sp-roll-btn" onClick={handleApply} disabled={!selected}>
                        <i className={`fa-solid ${icon || 'fa-shield-halved'}`}></i> {existingType ? 'Change Damage Type' : 'Choose Damage Type'}
                    </button>
                    <button className="sp-dismiss-btn" onClick={onClose}>Cancel</button>
                </div>
            </div>
        </div>
    );
}

export default SingleResistanceSelectionModal;
