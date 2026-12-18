import { useRef, useState } from 'react';
import { applyRevelationOptions } from '../../../services/automation/handlers/class-warlock/revelationInFleshHandler.js';
import { addEntry } from '../../../services/ui/logService.js';
import '../CharSheet.css';
import { useOverlayEntranceFocus } from '../../../hooks/ui/useOverlayEntranceFocus.js';

function RevelationInFleshModal({ action, playerStats, campaignName, onClose }) {
    const [selected, setSelected] = useState([]);
    const [applied, setApplied] = useState(false);
    const [result, setResult] = useState(null);
    // Committed latch (ShieldBashChoiceModal fixpass#481 family idiom —
    // fixpass#551 B4-FAMILY SELF-APPLY FLEET, SUB-BATCH A): handleApply
    // awaits applyRevelationOptions INLINE (self-apply; the result face swaps
    // the view only post-resolve), so a same-tick double-press re-fires the
    // spend over the whole await window: the sorceryPoints read is the sync
    // mirror, so the second press's spend gate PASSES and DOUBLE-SPENDS
    // (double activeBuffs write + double log rows). State drives both footer
    // faces' disabled + the committed note; the ref guards same-tick re-entry.
    // Release assessment (#519 discipline): applyRevelationOptions cannot
    // reject on production props (sync getClassFeatures/getCurrentSorceryPoints
    // reads + the sync setRuntimeValue mirror + window.dispatchEvent; the
    // modal-side logEntries legs each carry their own .catch) and NO retry
    // face exists (no setError) → HOLDS; the result view replaces the chooser
    // on settle (terminal) and the host (CharActionModals) unmounts only via
    // onClose.
    const [dispatched, setDispatched] = useState(false);
    const dispatchedRef = useRef(false);
    // Entrance focus + stranded-close restore (backlog 2026-11-17 sp-overlay adoption).
    const overlayRef = useRef(null);
    useOverlayEntranceFocus(overlayRef);

    const options = action.automation?.options || [];

    const toggleOption = (optionName) => {
        setSelected(prev =>
            prev.includes(optionName)
                ? prev.filter(n => n !== optionName)
                : [...prev, optionName]
        );
    };

    const handleApply = async () => {
        if (selected.length === 0 || dispatchedRef.current) return;
        dispatchedRef.current = true;
        setDispatched(true);
        const res = await applyRevelationOptions(action, playerStats, campaignName, selected);
        if (res?.logEntries) {
            for (const entry of res.logEntries) {
                await addEntry(campaignName, entry).catch((e) => { console.error("[revelationInFleshModal:log-error]", e); });
            }
        }
        setResult(res);
        setApplied(true);
    };

    if (applied && result) {
        return (
            <div className="sp-overlay" ref={overlayRef}>
                <div className="sp-modal">
                    <div className="sp-header">
                        <i className="fa-solid fa-dna"></i> {action.name}
                    </div>
                    {/* JSX text render — description carries no markup: built by
                        revelationInFleshHandler.js applyRevelationOptions (option
                        names + action.name, rules-data derived). Never
                        dangerouslySetInnerHTML — PLAIN-ESCAPE shape (Wave D1 #24). */}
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
                    <i className="fa-solid fa-dna"></i> {action.name}
                </div>
                <div className="sp-body">
                    <p>Choose bodily alterations (costs 1 Sorcery Point each):</p>
                    <div style={{ textAlign: 'left', marginTop: '12px' }}>
                        {options.map((opt, i) => {
                            const isSelected = selected.includes(opt.name);
                            return (
                                <label key={i} style={{ display: 'block', padding: '8px 12px', margin: '4px 0', borderRadius: '6px', cursor: 'pointer', background: isSelected ? 'rgba(255,255,255,0.15)' : 'transparent', border: isSelected ? '1px solid var(--color-link)' : '1px solid transparent' }}>
                                    <input
                                        type="checkbox"
                                        checked={isSelected}
                                        onChange={() => toggleOption(opt.name)}
                                        style={{ marginRight: '8px' }}
                                    />
                                    <strong>{opt.name}</strong>
                                    {opt.description && <span style={{ opacity: 0.8, marginLeft: '8px' }}>— {opt.description}</span>}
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
                    <button className="sp-roll-btn" onClick={handleApply} disabled={selected.length === 0 || dispatched}>
                        <i className="fa-solid fa-dna"></i> Activate {action.name}
                    </button>
                    <button className="sp-dismiss-btn" onClick={onClose} disabled={dispatched}>Cancel</button>
                </div>
            </div>
        </div>
    );
}

export default RevelationInFleshModal;
