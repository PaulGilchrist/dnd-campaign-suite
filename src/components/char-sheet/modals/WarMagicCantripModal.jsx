import { useRef, useState } from 'react';
import { confirmWarMagicCantrip } from '../../../services/automation/handlers/class-fighter-rogue/warMagicCantripHandler.js';
import { sanitizeHtml } from '../../../services/ui/sanitize.js';
import '../CharSheet.css';
import { useOverlayEntranceFocus } from '../../../hooks/ui/useOverlayEntranceFocus.js';

function WarMagicCantripModal({ action, playerStats, campaignName, options, optionDetails, onClose }) {
    const [selected, setSelected] = useState(null);
    const [applied, setApplied] = useState(false);
    const [result, setResult] = useState(null);
    // Committed latch (ShieldBashChoiceModal fixpass#481 family idiom —
    // fixpass#551 B4-FAMILY SELF-APPLY FLEET, SUB-BATCH A): handleConfirm
    // awaits confirmWarMagicCantrip INLINE (self-apply; the result face swaps
    // the view only post-resolve). The handler's CLA-381 round-keyed latch
    // (sync mirror stamp before resolution, warMagicCantripHandler.js:305)
    // catches a second same-round press ONLY with a FALSE 'Once per turn'
    // refusal popup + refusal row over the successful cast — the modal-side
    // ref closes that window at the source (a second save listener + duplicate
    // rows never arm). State drives both footer faces' disabled + the
    // committed note; the ref guards same-tick re-entry. Release assessment
    // (#519 discipline): the only rejection exposure is applyDamageToTarget's
    // corrupt-data guards (applyDamage.js:607 currentHitPoints-not-found leg,
    // :177 class_levels guard) — not a production-props path; every other leg
    // is guarded (internally-caught loadMonsters/loadSpellData, the
    // caller-try/catch'd save listener, the floating/.catch'd addEntry legs,
    // the sync setRuntimeValue mirror). NO retry face exists (no setError) →
    // HOLDS; the result view replaces the chooser on settle (terminal) and the
    // host (CharActionModals.SecondaryModals) unmounts only via onClose.
    const [dispatched, setDispatched] = useState(false);
    const dispatchedRef = useRef(false);
    // Entrance focus + stranded-close restore (backlog 2026-11-17 sp-overlay adoption).
    const overlayRef = useRef(null);
    useOverlayEntranceFocus(overlayRef);

    const handleConfirm = async () => {
        if (!selected || dispatchedRef.current) return;
        dispatchedRef.current = true;
        setDispatched(true);
        const res = await confirmWarMagicCantrip(action, playerStats, campaignName, selected);
        setResult(res);
        setApplied(true);
    };

    if (applied && result) {
        return (
            <div className="sp-overlay" ref={overlayRef}>
                <div className="sp-modal">
                    <div className="sp-header">
                        <i className="fa-solid fa-hat-wizard"></i> {action.name}
                    </div>
                    {/* sanitizeHtml wrap (fixpass⚠#10 shape, fixpass#31 discovery): the
                        result description carries intentional <b>/<br/> markup from
                        warMagicCantripHandler around the GM-authored targetName — the
                        allowlist (sanitize.js:19) keeps the tags, strips hostile ones.
                        Never return to a raw dangerouslySetInnerHTML here
                        (GM-authored-data face). */}
                    <div className="sp-body" dangerouslySetInnerHTML={{ __html: sanitizeHtml(result.payload.description) }}>
                    </div>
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
                    <i className="fa-solid fa-hat-wizard"></i> {action.name}
                </div>
                <div className="sp-body">
                    <p>Replace one attack with a Wizard cantrip (casting time: action):</p>
                    <div style={{ maxHeight: '300px', overflowY: 'auto' }}>
                        {options.map(name => (
                            <div
                                key={name}
                                style={{
                                    padding: '8px 12px',
                                    margin: '4px 0',
                                    cursor: 'pointer',
                                    border: selected === name ? '2px solid #007bff' : '1px solid #ccc',
                                    borderRadius: '4px',
                                    backgroundColor: selected === name ? '#e8f0fe' : '#fff',
                                }}
                                onClick={() => setSelected(name)}
                            >
                                <strong>{name}</strong>
                                {optionDetails[name]?.casting_time && (
                                    <span style={{ marginLeft: '8px', color: '#666' }}>({optionDetails[name].casting_time})</span>
                                )}
                            </div>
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
                    <button
                        className="sp-roll-btn"
                        disabled={!selected || dispatched}
                        onClick={handleConfirm}
                        style={!selected ? { opacity: 0.5, cursor: 'not-allowed' } : {}}
                    >
                        <i className="fa-solid fa-bolt"></i> Replace Attack
                    </button>
                    <button className="sp-dismiss-btn" onClick={onClose} disabled={dispatched}>Cancel</button>
                </div>
            </div>
        </div>
    );
}

export default WarMagicCantripModal;
