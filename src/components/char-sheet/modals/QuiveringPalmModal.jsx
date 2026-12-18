import { useRef, useState } from 'react';
import { applyShockwave, applyRelease } from '../../../services/automation/handlers/class-monk/quiveringPalmHandler.js';
import '../CharSheet.css';
import { useOverlayEntranceFocus } from '../../../hooks/ui/useOverlayEntranceFocus.js';

function QuiveringPalmModal({ action, playerStats, campaignName, targetName, isRelease, onClose }) {
    const [result, setResult] = useState(null);
    // Committed latch (ShieldBashChoiceModal fixpass#481 family idiom —
    // fixpass#551 B4-FAMILY SELF-APPLY FLEET; the pre-#551 `loading` state
    // was the same concept under a different name — renamed to the family
    // vocabulary, one concept one name). ONE latch guards BOTH dispatch legs
    // (the #524 A8 multi-leg shape, DestructiveStride precedent): the
    // shockwave leg awaits applyShockwave (which itself awaits the save-
    // listener promise — an INDEFINITE GM-adjudication window) and the
    // release leg awaits applyRelease; either leg commits the feature use
    // (vibrations consumed), so a same-tick double-press — including a
    // CROSS-leg press (shockwave + release) — re-fires the apply over the
    // window (double save prompt + double damage/log rows). State drives
    // both footer faces' disabled + the committed note; the ref guards
    // same-tick re-entry. Release assessment (#519 discipline): neither
    // handler can reject (sync setRuntimeValue + sync writeTargetEffectsBucket
    // + the resolve-only save promise + floating addEntry .catch legs) and NO
    // retry face exists (no setError) → HOLDS; the result views replace the
    // chooser on settle (terminal) and the host (CharActionModals) unmounts
    // only via onClose.
    const [dispatched, setDispatched] = useState(false);
    const dispatchedRef = useRef(false);
    // Entrance focus + stranded-close restore (backlog 2026-11-17 sp-overlay adoption).
    const overlayRef = useRef(null);
    useOverlayEntranceFocus(overlayRef);

    const handleShockwave = async () => {
        if (dispatchedRef.current) return;
        dispatchedRef.current = true;
        setDispatched(true);
        const res = await applyShockwave(action, playerStats, campaignName, targetName);
        setResult(res);
    };

    const handleRelease = async () => {
        if (dispatchedRef.current) return;
        dispatchedRef.current = true;
        setDispatched(true);
        const res = await applyRelease(action, playerStats, campaignName, targetName);
        setResult(res);
    };

    if (result?.payload?.isRelease) {
        return (
            <div className="sp-overlay" ref={overlayRef}>
                <div className="sp-modal">
                    <div className="sp-header">
                        <i className="fa-solid fa-hand-fist"></i> {action.name}
                    </div>
                    <div className="sp-body">
                        <p>{result.payload.description}</p>
                    </div>
                    <div className="sp-actions">
                        <button className="sp-roll-btn" onClick={onClose}>Done</button>
                    </div>
                </div>
            </div>
        );
    }

    if (result) {
        const p = result.payload;
        const saveText = p.success ? 'Success' : 'Failure';
        return (
            <div className="sp-overlay" ref={overlayRef}>
                <div className="sp-modal">
                    <div className="sp-header">
                        <i className="fa-solid fa-hand-fist"></i> {action.name}
                    </div>
                    <div className="sp-body">
                        <p>{action.name} — {targetName} rolled a {p.saveType || 'CON'} save (DC {p.saveDc}): <strong>{saveText}</strong>.</p>
                        <p>{p.damageExpression}: {p.rawDamage}<span className="log-dice-values-inline">({p.diceDisplay?.replace(/^\s*\(/, '').replace(/\)$/, '') || '?'})</span></p>
                        <p>{p.success ? 'Half damage' : 'Full damage'}: <strong>{p.finalDamage}</strong> {p.damageType} damage.</p>
                    </div>
                    <div className="sp-actions">
                        <button className="sp-roll-btn" onClick={onClose}>Done</button>
                    </div>
                </div>
            </div>
        );
    }

    if (isRelease) {
        return (
            <div className="sp-overlay" ref={overlayRef}>
                <div className="sp-modal">
                    <div className="sp-header">
                        <i className="fa-solid fa-hand-fist"></i> {action.name}
                    </div>
                    <div className="sp-body">
                        <p>Vibrations are set in <b>{targetName}</b>.</p>
                        <p>Choose an option:</p>
                        {/* Family committed-note (generic face): the committed
                            dispatch on either leg is why both footer faces are
                            inert. */}
                        {dispatched && (
                            <p className="sp-note">
                                Effects are being applied — this choice is already committed.
                            </p>
                        )}
                    </div>
                    <div className="sp-actions">
                        <button className="sp-roll-btn" onClick={handleRelease} disabled={dispatched}>
                            <i className="fa-solid fa-hand"></i> Release the Harmless Vibrations
                        </button>
                        <button className="sp-dismiss-btn" onClick={onClose} disabled={dispatched}>Cancel</button>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div className="sp-overlay" ref={overlayRef}>
            <div className="sp-modal">
                <div className="sp-header">
                    <i className="fa-solid fa-hand-fist"></i> {action.name}
                </div>
                <div className="sp-body">
                    <p>Vibrations are set in <b>{targetName}</b>.</p>
                    <p>Choose an option:</p>
                    {/* Family committed-note (generic face): the committed
                        dispatch on either leg is why both footer faces are
                        inert. */}
                    {dispatched && (
                        <p className="sp-note">
                            Effects are being applied — this choice is already committed.
                        </p>
                    )}
                </div>
                <div className="sp-actions">
                    <button className="sp-roll-btn" onClick={handleShockwave} disabled={dispatched}>
                        <i className="fa-solid fa-bolt"></i> Trigger the Lethal Shockwave
                    </button>
                    <button className="sp-dismiss-btn" onClick={handleRelease} disabled={dispatched}>
                        <i className="fa-solid fa-hand"></i> Release the Harmless Vibrations
                    </button>
                    <button className="sp-dismiss-btn" onClick={onClose} disabled={dispatched}>Cancel</button>
                </div>
            </div>
        </div>
    );
}

export default QuiveringPalmModal;
