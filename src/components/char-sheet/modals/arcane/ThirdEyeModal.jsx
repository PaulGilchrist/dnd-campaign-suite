import { useRef, useState } from 'react';
import { applyThirdEye } from '../../../../services/automation/handlers/class-wizard/thirdEyeHandler.js';
import { addEntry } from '../../../../services/ui/logService.js';
import '../../CharSheet.css';
import { useOverlayEntranceFocus } from '../../../../hooks/ui/useOverlayEntranceFocus.js';

const THIRD_EYE_OPTIONS = [
    { name: 'Darkvision (120 feet)', description: 'You gain Darkvision out to a range of 120 feet.' },
    { name: 'Greater Comprehension', description: 'You can read any language.' },
    { name: 'See Invisibility', description: 'You can see invisible creatures and objects within 10 feet of you that are within line of sight.' },
];

function ThirdEyeModal({ action, playerStats, campaignName, onClose }) {
    const [selected, setSelected] = useState(THIRD_EYE_OPTIONS[0]?.name || null);
    const [applied, setApplied] = useState(false);
    const [result, setResult] = useState(null);
    // Entrance focus + stranded-close restore (backlog 2026-11-17 sp-overlay adoption).
    const overlayRef = useRef(null);
    useOverlayEntranceFocus(overlayRef);

    // Committed latch (ShieldBashChoiceModal fixpass#481 family idiom —
    // fixpass#551 B4-FAMILY SELF-APPLY FLEET, SUB-BATCH B): handleApply awaits
    // applyThirdEye INLINE plus the logEntries flush (self-apply; the result
    // face swaps the view only post-resolve), so a same-tick double-press
    // re-fires the whole cycle over the await window (double buff-array write
    // attempt + double ability_use log rows). State drives both footer faces'
    // disabled + the committed note; the ref guards same-tick re-entry
    // (validation-first: the !selected guard precedes the latch, so a
    // refused press never burns it — WildCompanion ordering). Release
    // assessment (#519 discipline): applyThirdEye CANNOT reject on production
    // props (sync store reads + awaited setRuntimeValue sync-mirror) and the
    // flush legs are each .catch'd (resolve-only), and NO retry face exists
    // (no error state — the unknown-option null arm is unreachable: the
    // radios are the handler's own three options) → HOLDS; the result view
    // replaces the chooser on settle (terminal) and the host unmounts only
    // via onClose.
    const [dispatched, setDispatched] = useState(false);
    const dispatchedRef = useRef(false);

    const handleApply = async () => {
        if (!selected || dispatchedRef.current) return;
        dispatchedRef.current = true;
        setDispatched(true);
        const res = await applyThirdEye(action, playerStats, campaignName, selected);
        if (res?.logEntries) {
            for (const entry of res.logEntries) {
                await addEntry(campaignName, entry).catch((e) => { console.error("[thirdEyeModal:log-error]", e); });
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
                        <i className="fa-solid fa-eye"></i> {action.name}
                    </div>
                    <div className="sp-body">
                        {/* JSX text render — description carries no markup: built by
                            thirdEyeHandler.js applyThirdEye (:100) with the static
                            descriptions map (:89-93). Never dangerouslySetInnerHTML —
                            PLAIN-ESCAPE shape (Wave D2 #37). */}
                        {result.payload.description}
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
                    <i className="fa-solid fa-eye"></i> {action.name}
                </div>
                <div className="sp-body">
                    <p>Choose a benefit (lasts until start of Short or Long Rest):</p>
                    <div style={{ textAlign: 'left', marginTop: '12px' }}>
                        {THIRD_EYE_OPTIONS.map((opt, i) => {
                            const isSelected = selected === opt.name;
                            return (
                                <label key={i} style={{ display: 'block', padding: '8px 12px', margin: '4px 0', borderRadius: '6px', cursor: 'pointer', background: isSelected ? 'rgba(255,255,255,0.15)' : 'transparent', border: isSelected ? '1px solid var(--color-link)' : '1px solid transparent' }}>
                                    <input
                                        type="radio"
                                        name="thirdEye"
                                        checked={isSelected}
                                        onChange={() => setSelected(opt.name)}
                                        style={{ marginRight: '8px' }}
                                    />
                                    <strong>{opt.name}</strong>
                                    <span style={{ opacity: 0.8, marginLeft: '8px' }}>— {opt.description}</span>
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
                        <i className="fa-solid fa-eye"></i> Use Bonus Action
                    </button>
                    <button className="sp-dismiss-btn" onClick={onClose} disabled={dispatched}>Cancel</button>
                </div>
            </div>
        </div>
    );
}

export default ThirdEyeModal;
