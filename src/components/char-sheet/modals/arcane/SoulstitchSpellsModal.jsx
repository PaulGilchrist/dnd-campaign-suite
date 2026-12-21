import { useRef, useState } from 'react';
import { applySoulstitchSelection } from '../../../../services/automation/handlers/class-wizard/sculptSpellsHandler.js';
import { confirmSoulstitchSelection } from '../../../../services/rules/spells/postCastRiderService.js';
import '../../CharSheet.css';
import './SoulstitchSpellsModal.css';
import { useOverlayEntranceFocus } from '../../../../hooks/ui/useOverlayEntranceFocus.js';

function SoulstitchSpellsModal({ action, playerStats, campaignName, maxSelections = 1, eligibleTargets = [], spellName = 'Unknown', featureName = 'Soulstitch Spells', onClose }) {
    const [selected, setSelected] = useState([]);
    const [applied, setApplied] = useState(false);
    const [result, setResult] = useState(null);
    // Entrance focus + stranded-close restore (backlog 2026-11-17 sp-overlay adoption).
    const overlayRef = useRef(null);
    useOverlayEntranceFocus(overlayRef);

    // Committed latch (ShieldBashChoiceModal fixpass#481 family idiom —
    // fixpass#551 B4-FAMILY SELF-APPLY FLEET, SUB-BATCH B): handleApply awaits
    // applySoulstitchSelection INLINE (CLA-321 single writer; the result face
    // swaps the view only post-resolve), so a same-tick double-press re-fires
    // the stamp over the whole await window (double runtime write + double
    // log rows; the cast release itself is one-shot — confirmSoulstitchSelection
    // nulls its resolver). State drives both footer faces' disabled + the
    // committed note; the ref guards same-tick re-entry AND the decline-close
    // race (handleClose below). Release assessment (#519 discipline):
    // applySoulstitchSelection CANNOT reject on production props (awaited
    // setRuntimeValue sync-mirror + floating addEntry .catch) and NO retry
    // face exists (no error state) → HOLDS; the result view replaces the
    // chooser on settle (terminal) and the host unmounts only via onClose.
    const [dispatched, setDispatched] = useState(false);
    const dispatchedRef = useRef(false);

    const handleToggle = (name) => {
        if (selected.includes(name)) {
            setSelected(selected.filter(n => n !== name));
        } else if (selected.length < maxSelections) {
            setSelected([...selected, name]);
        }
    };

    const handleApply = async () => {
        // CLA-321: single writer — this modal applies the stamp, then releases the cast.
        if (dispatchedRef.current) return;
        dispatchedRef.current = true;
        setDispatched(true);
        const res = await applySoulstitchSelection(action, playerStats, campaignName, selected);
        confirmSoulstitchSelection(selected);
        setResult(res);
        setApplied(true);
    };

    const handleClose = () => {
        // CLA-321: closing without applying is a decline — resolve the cast with an empty selection.
        // Committed-dispatch guard: once the stamp dispatch is committed the cast release
        // belongs to the in-flight apply (confirm(selected) on resolve) — a decline-close
        // inside the pending window must never resolve the cast with [] (the disabled
        // Cancel face pins the user contract; the ref is the real guard for the
        // programmatic-dispatch lane).
        if (!applied && !dispatchedRef.current) {
            confirmSoulstitchSelection([]);
        }
        onClose?.();
    };

    if (applied && result) {
        return (
            <div className="sp-overlay soulstitch-result-overlay" ref={overlayRef}>
                <div className="sp-modal">
                    <div className="sp-header">
                        <i className="fa-solid fa-shield-halved"></i> {featureName}
                    </div>
                    {/* JSX text render — sculptSpellsHandler builds PLAIN prose
                        (featureName + chosen-creature names + static outcome
                        clauses); zero intentional markup. Never
                        dangerouslySetInnerHTML: selectedNames are GM-authored-data
                        (chosen creature names; injection-audit Wave C #17,
                        PLAIN-ESCAPE class — HurlThroughHell/Clairvoyant precedent
                        shape). */}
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
                    <i className="fa-solid fa-shield-halved"></i> {featureName}
                </div>
                <div className="sp-body">
                    <p>Cast <strong>{spellName}</strong>. Choose up to <strong>{maxSelections}</strong> creature(s) you can see to automatically succeed on saving throws and take no damage.</p>
                    <p className="soulstitch-spells-selected-count">Selected: {selected.length} / {maxSelections}</p>
                    <div className="soulstitch-spells-target-list">
                        {eligibleTargets.map((name) => {
                            const isSelected = selected.includes(name);
                            return (
                                <label key={name} className={`soulstitch-spells-target${isSelected ? ' soulstitch-spells-target-selected' : ''}`} title={selected.length >= maxSelections && !isSelected ? `You can choose up to ${maxSelections} creatures` : undefined}>
                                    <input
                                        type="checkbox"
                                        checked={isSelected}
                                        onChange={() => handleToggle(name)}
                                        disabled={selected.length >= maxSelections && !isSelected}
                                    />
                                    <strong>{name}</strong>
                                </label>
                            );
                        })}
                    </div>
                    {/* Family committed-note (generic face): the committed
                        dispatch is why both footer faces are inert — the cast
                        release is owned by the in-flight apply. */}
                    {dispatched && (
                        <p className="sp-note">
                            Effects are being applied — this choice is already committed.
                        </p>
                    )}
                </div>
                <div className="sp-actions">
                    {/* #39 copy alignment (B1-1 rename 2026-12-20 follow-through):
                        the Apply face derives its copy from the SAME featureName
                        prop the header renders — the hardcoded 'Soulstitch'
                        misnomer was the last un-renamed live face. */}
                    <button className="sp-roll-btn" onClick={handleApply} disabled={selected.length === 0 || dispatched}>
                        <i className="fa-solid fa-shield-halved"></i> Apply {featureName} ({selected.length} chosen)
                    </button>
                    <button className="sp-dismiss-btn" onClick={handleClose} disabled={dispatched}>Cancel</button>
                </div>
            </div>
        </div>
    );
}

export default SoulstitchSpellsModal;
