import { useRef, useState } from 'react';
import { applyStealthAttack } from '../../../../services/automation/handlers/class-fighter-rogue/stealthAttackHandler.js';
import '../../CharSheet.css';
import { useOverlayEntranceFocus } from '../../../../hooks/ui/useOverlayEntranceFocus.js';

function StealthAttackModal({ action, playerStats, campaignName, costD6, availableDice, onClose }) {
    const [applied, setApplied] = useState(false);
    const [result, setResult] = useState(null);
    // Committed latch (ShieldBashChoiceModal fixpass#481 family idiom —
    // fixpass#SUB-BATCH-C B4-FAMILY SELF-APPLY FLEET): handleApply awaits
    // applyStealthAttack INLINE (self-apply; the result face swaps the view
    // only post-resolve), so a same-tick double-press re-fires the apply over
    // the whole await window (double stealthAttackCost write + double
    // ability_use row). State drives both footer faces' disabled + the
    // committed note; the ref guards same-tick re-entry. Release assessment
    // (#519 discipline): applyStealthAttack cannot reject (sync
    // setRuntimeValue mirror + floating addEntry .catch) and BOTH arms are
    // terminal result faces — the success leg and the not-enough-dice refusal
    // popup each render the result view + Done — with NO retry face → HOLDS;
    // the result view replaces the chooser on settle (terminal) and the host
    // (CharActionModals.SecondaryModals) unmounts only via onClose.
    const [dispatched, setDispatched] = useState(false);
    const dispatchedRef = useRef(false);
    // Entrance focus + stranded-close restore (backlog 2026-11-17 sp-overlay adoption).
    const overlayRef = useRef(null);
    useOverlayEntranceFocus(overlayRef);

    const handleApply = async () => {
        if (dispatchedRef.current) return;
        dispatchedRef.current = true;
        setDispatched(true);
        const res = await applyStealthAttack(action, playerStats, campaignName, costD6);
        setResult(res);
        setApplied(true);
    };

    if (applied && result) {
        return (
            <div className="sp-overlay" ref={overlayRef}>
                <div className="sp-modal">
                    <div className="sp-header">
                        <i className="fa-solid fa-eye-slash"></i> {action.name}
                    </div>
                    {/* JSX text render — description carries no markup: built by
                        stealthAttackHandler.js applyStealthAttack (:69; the
                        not-enough-dice leg :48 is plain too) — action.name + numeric
                        dice cost. No host-lane wrapper synthesizes markup around this
                        description (CharActionModals.SecondaryModals.jsx:427 mount is
                        plain prop-forward). Never dangerouslySetInnerHTML —
                        PLAIN-ESCAPE shape (Wave D2 #40). */}
                    <div className="sp-body">{result.payload.description}</div>
                    <div className="sp-actions">
                        <button className="sp-roll-btn" onClick={onClose}>Done</button>
                    </div>
                </div>
            </div>
        );
    }

    // Sneak Attack dice faces are always d6 (RAW both rulesets): disk authors
    // class_specific.sneak_attack.dice_value: 6 for every Rogue level (5e) and omits
    // it in 2024, where the canonical accessors hardcode dice_value: 6
    // (classRules2024.js:269, classRules.js:103-105, contextBuilder-sync.js:539-541).
    // A previous read of a flattened sneak_attack_dice_value per-level key was removed
    // 2026-10-23: that key is authored nowhere in public/data or public/campaigns
    // (key census: 0 producers), so it always fell through to 6 — a fantasy-key read.
    // The real dice count arrives via the availableDice prop (stealthAttackHandler.js:9,:32).
    // Cost face keep-with-cite (derive refuted — no disk variance): the app's ONLY two
    // stealth_attack automation rows author "cost": "1d6" BY-name — Supreme Sneak at
    // public/data/classes.json:9720-9722 and public/data/2024/classes.json:10270-10272 —
    // and the handler parses that exact string via /^(\d+)d6$/ (stealthAttackHandler.js:6).
    // {costD6} below is already derived from that parse; the d6 face is disk-constant,
    // so there is nothing to derive (same shape as fix#328's push-5 keep-with-cite).

    return (
        <div className="sp-overlay" ref={overlayRef}>
            <div className="sp-modal">
                <div className="sp-header">
                    <i className="fa-solid fa-eye-slash"></i> {action.name}
                </div>
                <div className="sp-body">
                    <p>Activate Stealth Attack? This will cost <b>{costD6}d6</b> of your Sneak Attack dice ({availableDice}d6 available). Your Invisible condition will be preserved when you end your turn behind Three-Quarters Cover or Total Cover.</p>
                    {/* Family committed-note (generic face): the committed
                        dispatch is why both footer faces are inert. */}
                    {dispatched && (
                        <p className="sp-note">
                            Effects are being applied — this choice is already committed.
                        </p>
                    )}
                </div>
                <div className="sp-actions">
                    <button className="sp-roll-btn" onClick={handleApply} disabled={dispatched}>
                        <i className="fa-solid fa-eye-slash"></i> Activate Stealth Attack
                    </button>
                    <button className="sp-dismiss-btn" onClick={onClose} disabled={dispatched}>Cancel</button>
                </div>
            </div>
        </div>
    );
}

export default StealthAttackModal;
