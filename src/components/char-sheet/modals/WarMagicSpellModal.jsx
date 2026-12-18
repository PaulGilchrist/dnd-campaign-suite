import { useRef, useState } from 'react';
import { confirmWarMagicSpell } from '../../../services/automation/handlers/class-fighter-rogue/warMagicSpellHandler.js';
import { sanitizeHtml } from '../../../services/ui/sanitize.js';
import '../CharSheet.css';
import './WarMagicSpellModal.css';
import { useOverlayEntranceFocus } from '../../../hooks/ui/useOverlayEntranceFocus.js';

function WarMagicSpellModal({ action, playerStats, campaignName, options, optionDetails, maxSpellLevel, onClose }) {
    const [selected, setSelected] = useState(null);
    const [applied, setApplied] = useState(false);
    const [result, setResult] = useState(null);
    // Committed latch (ShieldBashChoiceModal fixpass#481 family idiom —
    // fixpass#551 B4-FAMILY SELF-APPLY FLEET, SUB-BATCH A): handleConfirm
    // awaits confirmWarMagicSpell INLINE (self-apply; the result face swaps
    // the view only post-resolve), so a same-tick double-press re-fires the
    // chain over the whole await window: the slot read is the sync mirror, so
    // with ≥2 slots the second press SPENDS A SECOND SLOT (second save
    // listener + second weapon attack + double rows); with 1 slot it renders
    // a FALSE 'no spell slots' refusal row over the successful cast. State
    // drives both footer faces' disabled + the committed note; the ref guards
    // same-tick re-entry. Release assessment (#519 discipline): the only
    // rejection exposure is applyDamageToTarget's corrupt-data guards
    // (applyDamage.js:607 currentHitPoints-not-found leg, :177 class_levels
    // guard) — not a production-props path; every other leg is guarded
    // (loadSpellData's loader-body catch, isWithinRange's internal catch, the
    // save-listener promise caller-try/catch'd, the floating/.catch'd addEntry
    // legs, the sync setRuntimeValue mirror). NO retry face exists (no
    // setError) → HOLDS — and catch-release would be affirmatively WRONG:
    // the slot is spent BEFORE the damage leg, so a rejected resolve on a
    // partially-committed dispatch would re-arm a SECOND slot spend (the
    // #510-#512 'failed dispatch committed nothing' premise fails). The
    // result view replaces the chooser on settle (terminal); the host
    // (CharActionModals.SecondaryModals) unmounts only via onClose.
    const [dispatched, setDispatched] = useState(false);
    const dispatchedRef = useRef(false);
    // Entrance focus + stranded-close restore (backlog 2026-11-17 sp-overlay adoption).
    const overlayRef = useRef(null);
    useOverlayEntranceFocus(overlayRef);

    const handleConfirm = async () => {
        if (!selected || dispatchedRef.current) return;
        dispatchedRef.current = true;
        setDispatched(true);
        const res = await confirmWarMagicSpell(action, playerStats, campaignName, selected);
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
                        warMagicSpellHandler buildWarMagicPopupDescription around the
                        GM-authored targetName — the allowlist (sanitize.js:19) keeps the
                        tags, strips hostile ones. Never return to a raw
                        dangerouslySetInnerHTML here (GM-authored-data face). */}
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
                    <p>Replace one attack with a Wizard spell of level 1–{maxSpellLevel} (casting time: action):</p>
                    <div className="war-magic-spell-list">
                        {options.map(name => (
                            // Option row is a real <button>: the former plain div had no
                            // role (pin pass #271). Selection rides the .selected modifier
                            // class (fix#328 shield-bash-option.selected precedent; button-row
                            // house shape ObjectTransformModal .object-type-btn.selected).
                            <button
                                key={name}
                                type="button"
                                className={`war-magic-spell-option${selected === name ? ' selected' : ''}`}
                                onClick={() => setSelected(name)}
                            >
                                <strong>{name}</strong>
                                {optionDetails?.[name]?.level && (
                                    <span className="war-magic-spell-option-detail">Level {optionDetails?.[name]?.level}</span>
                                )}
                                {optionDetails?.[name]?.casting_time && (
                                    <span className="war-magic-spell-option-detail">({optionDetails?.[name]?.casting_time})</span>
                                )}
                            </button>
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
                        className="sp-roll-btn war-magic-spell-confirm"
                        disabled={!selected || dispatched}
                        onClick={handleConfirm}
                    >
                        <i className="fa-solid fa-bolt"></i> Replace Attack
                    </button>
                    <button className="sp-dismiss-btn" onClick={onClose} disabled={dispatched}>Cancel</button>
                </div>
            </div>
        </div>
    );
}

export default WarMagicSpellModal;
