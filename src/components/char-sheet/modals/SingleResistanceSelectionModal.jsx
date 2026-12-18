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
    // Committed latch (ShieldBashChoiceModal fixpass#481 family idiom —
    // fixpass#528 B4 self-apply cluster, ONE latch guarding BOTH dispatch
    // paths — the #524 A8 multi-leg shape, held per #511/#519 + the #521
    // arcane trio): the onConfirm path (TargetSpellPopups hosts
    // handleResistanceTypeSelect / handleProtectionFromEnergyTypeSelect await
    // the spell apply BEHIND the prop THEN unmount — the await window leaves
    // this modal mounted and unlatched) and the self-apply path (awaits
    // applyTypeChoice inline; the SecondaryModals fiendishResilience host is
    // close-only). Either path is a same-tick double-press exposure (double
    // confirm / double apply + double log row). Release assessment (#519
    // discipline): the forward leg cannot reject or settle observably from
    // here (host owns the unmount) → HOLDS; the self-apply leg cannot reject
    // (setRuntimeValue sync mirror + caught addEntry) but a null result
    // (the handler's invalid-type arm) is an observable settle where the
    // modal STAYS (selection view, pinned retry face) → RELEASES for the
    // retry; a resolved result swaps to the result view → the committed face
    // is terminal there (contrast BastionOfLawModal's catch-release — no
    // reject exists here). State drives both footer faces' disabled + the
    // committed note; the ref guards same-tick re-entry. No host-advance
    // reset: neither host re-renders this modal in place.
    const [dispatched, setDispatched] = useState(false);
    const dispatchedRef = useRef(false);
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
        if (!selected || dispatchedRef.current) return;
        dispatchedRef.current = true;
        setDispatched(true);
        if (onConfirm) {
            onConfirm(selected);
            return;
        }
        const res = await applyTypeChoice(action, playerStats, campaignName, selected);
        if (!res) {
            // Invalid-type settle — the modal stays the only UI: release for the retry.
            dispatchedRef.current = false;
            setDispatched(false);
            return;
        }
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
                    {/* Family committed-note (generic face — the non-CS copy
                        rides): the committed dispatch on either path is why
                        both footer faces are inert. */}
                    {dispatched && (
                        <p className="sp-note">
                            Effects are being applied — this choice is already committed.
                        </p>
                    )}
                </div>
                <div className="sp-actions">
                    <button className="sp-roll-btn" onClick={handleApply} disabled={!selected || dispatched}>
                        <i className={`fa-solid ${icon || 'fa-shield-halved'}`}></i> {existingType ? 'Change Damage Type' : 'Choose Damage Type'}
                    </button>
                    <button className="sp-dismiss-btn" onClick={onClose} disabled={dispatched}>Cancel</button>
                </div>
            </div>
        </div>
    );
}

export default SingleResistanceSelectionModal;
