import { useEffect, useRef, useState } from 'react';
import { applyTypeChoice } from '../../../services/automation/handlers/class-sorcerer/elementalAffinityHandler.js';
import '../CharSheet.css';
import { useOverlayEntranceFocus } from '../../../hooks/ui/useOverlayEntranceFocus.js';

// Class A #1168 (S68 — the chooser-menu fabrication tail, the #1125[d]/#1131-face-1
// family, modal-lane shape): the validated chooser menu (null = corrupt/missing —
// the modal refuses to render a fabricated option set; the #1125/#1131/#1153
// validator shape VERBATIM). Census at current bytes: the Elemental Affinity disk
// rows (both editions — Acid/Cold/Fire/Lightning/Poison) and the 2024 Elemental
// Adept feat row (Acid/Cold/Fire/Lightning/Thunder) all author damageTypes, so a
// chooser action without a usable face is CORRUPT-ONLY: the retired
// `|| ['Acid', 'Cold', 'Fire', 'Lightning', 'Poison']` tail FABRICATED the five-
// type menu (a book-true literal is still a fabrication — the Death Ward lesson).
// Note the retired `||` never caught an EMPTY array ([] is truthy) — this
// validator does (length === 0 refuses).
function resolveChooserDamageTypes(action) {
    const damageTypes = action?.automation?.damageTypes;
    if (!Array.isArray(damageTypes) || damageTypes.length === 0) return null;
    return damageTypes.every(t => typeof t === 'string' && t.trim() !== '') ? damageTypes : null;
}

function affinityIntroText(action, existingType) {
    if (existingType) return 'Change damage type (currently ' + existingType + '):';
    if (action?.automation?.effect === 'elemental_adept') return 'Choose one of the following damage types (Acid, Cold, Fire, Lightning, or Thunder). Spells you cast ignore Resistance to damage of the chosen type. In addition, when you roll damage for a spell you cast that deals damage of that type, you can treat any 1 on a damage die as a 2.';
    return 'Choose one damage type (Acid, Cold, Fire, Lightning, or Poison). You gain resistance to that type. When you cast a spell that deals damage of that type, add your Charisma modifier to one damage roll.';
}

function ElementalAffinityModal({ action, playerStats, campaignName, onClose }) {
    const [selected, setSelected] = useState(null);
    const [applied, setApplied] = useState(false);
    const [result, setResult] = useState(null);
    // Committed latch (ShieldBashChoiceModal fixpass#481 family idiom —
    // fixpass#551 B4-FAMILY SELF-APPLY FLEET, the #528 B4
    // SingleResistanceSelectionModal shape; NAME-FENCE: this is
    // elementalAffinityHandler applyTypeChoice — NOT the #528-landed
    // ElementalEpitomeModal's applyResistanceChoice). handleApply awaits
    // applyTypeChoice INLINE (self-apply; the result face swaps the view only
    // post-resolve), so a same-tick double-press re-fires the apply over the
    // whole await window (double chosenType write + double ability_use row).
    // State drives both footer faces' disabled + the committed note; the ref
    // guards same-tick re-entry. Release assessment (#519 discipline):
    // applyTypeChoice cannot reject (setChosenRuntimeValue is the SYNC
    // setRuntimeValue mirror; the addEntry leg is floating .catch) → no
    // catch-release; but the handler's null arm (invalid chosenType — the
    // modal's option list derives from automation.damageTypes while the
    // handler validates action.damageTypes || automation.damageTypes, so a
    // prop mismatch makes the null settle observable) is a settle where the
    // modal STAYS as the only UI → RELEASE for the retry (the #528 template
    // leg). A resolved result swaps to the result view → the committed face
    // is terminal there; the hosts (StealthDragonModals /
    // CharSpecialActionsModals) unmount only via onClose.
    const [dispatched, setDispatched] = useState(false);
    const dispatchedRef = useRef(false);
    // Entrance focus + stranded-close restore (backlog 2026-11-17 sp-overlay adoption).
    const overlayRef = useRef(null);
    useOverlayEntranceFocus(overlayRef);

    const damageTypes = resolveChooserDamageTypes(action);
    const existingType = action?.existingType;
    const title = action?.name || 'Elemental Affinity';

    // Class A #1168 (S68): loud data-hole logging for the corrupt-chooser face —
    // once per mount (healthy rows log nothing; deps are exhaustive-deps-legal).
    useEffect(() => {
        if (!damageTypes) {
            console.error('[ElementalAffinityModal] Chooser action carries no usable damageTypes — refusing to render a fabricated menu (zero writes):', action);
        }
    }, [damageTypes, action]);

    const handleApply = async () => {
        if (!selected || dispatchedRef.current) return;
        dispatchedRef.current = true;
        setDispatched(true);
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

    // Class A #1168 (S68): honest absence — a chooser whose row carries no usable
    // damageTypes renders NO option set and no apply face (the retired
    // `|| [5 types]` tail fabricated the five-type menu — the chooser offers only
    // what the rows author). Close-only: the hosts unmount via onClose.
    if (!damageTypes) {
        return (
            <div className="sp-overlay" ref={overlayRef}>
                <div className="sp-modal">
                    <div className="sp-header">
                        <i className="fa-solid fa-bolt"></i> {title}
                    </div>
                    <div className="sp-body">
                        <p>The damage-type chooser refused: the row carries no usable damageTypes — no options are offered and nothing is written (zero writes).</p>
                    </div>
                    <div className="sp-actions">
                        <button className="sp-dismiss-btn" onClick={onClose}>Close</button>
                    </div>
                </div>
            </div>
        );
    }

    if (applied && result) {
        return (
            <div className="sp-overlay" ref={overlayRef}>
                <div className="sp-modal">
                    <div className="sp-header">
                        <i className="fa-solid fa-bolt"></i> {title}
                    </div>
                    {/* JSX text render — description carries no markup: built by
                        elementalAffinityHandler.js applyTypeChoice popupDescription
                        (:79-81) — feature name + chosen damage type, rules-data
                        derived (the Fiendish Resilience delegation leg lands via
                        fiendishResilienceHandler.js:107, also plain). Never
                        dangerouslySetInnerHTML — PLAIN-ESCAPE shape (Wave D2 #35). */}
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
                    <i className="fa-solid fa-bolt"></i> {title}
                </div>
                <div className="sp-body">
                    <p>{affinityIntroText(action, existingType)}</p>
                    <div style={{ textAlign: 'left', marginTop: '12px' }}>
                        {damageTypes.map((type, i) => (
                            <AffinityTypeOption
                                key={i}
                                type={type}
                                selected={selected}
                                setSelected={setSelected}
                                isExisting={type === existingType}
                            />
                        ))}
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
                        <i className="fa-solid fa-bolt"></i> {existingType ? 'Change Damage Type' : 'Choose Damage Type'}
                    </button>
                    <button className="sp-dismiss-btn" onClick={onClose} disabled={dispatched}>Cancel</button>
                </div>
            </div>
        </div>
    );
}

function AffinityTypeOption({ type, selected, setSelected, isExisting }) {
    const isSelected = selected === type;
    return (
        <label style={{ display: 'block', padding: '8px 12px', margin: '4px 0', borderRadius: '6px', cursor: 'pointer', background: isSelected ? 'rgba(255,255,255,0.15)' : (isExisting ? 'rgba(100,200,255,0.1)' : 'transparent'), border: isSelected ? '1px solid var(--color-link)' : (isExisting ? '1px dashed var(--color-link)' : '1px solid transparent') }}>
            <input
                type="radio"
                name="elementalAffinityOption"
                checked={isSelected}
                onChange={() => setSelected(type)}
                style={{ marginRight: '8px' }}
            />
            <strong>{type}</strong>
            {isExisting && !selected && <span style={{ marginLeft: '8px', opacity: 0.7, fontSize: '0.85em' }}>(current)</span>}
        </label>
    );
}

export default ElementalAffinityModal;
