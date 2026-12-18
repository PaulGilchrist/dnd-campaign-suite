import { useRef, useState } from 'react';
import { applyBoonFateChoice } from '../../../services/automation/handlers/reactions/boonOfFateHandler.js';
import { sanitizeHtml } from '../../../services/ui/sanitize.js';
import '../../common/SavePromptModal.css';
import { useOverlayEntranceFocus } from '../../../hooks/ui/useOverlayEntranceFocus.js';

function computeBoonFateBonus(lastAttack) {
    if (typeof lastAttack.bonus !== 'object') return lastAttack.bonus || 0;
    return lastAttack.bonus?.modifier || lastAttack.bonus?.total || 0;
}

function BoonFateModal({ action, playerStats, campaignName, roll2d4, lastAttack, attackerName: _attackerName, eventLabel, hitStatus, saveStatus, isAttack, isSave, isCheck: _isCheck, onClose }) {
    const [result, setResult] = useState(null);
    // Entrance focus + stranded-close restore (backlog 2026-11-17 sp-overlay adoption).
    const overlayRef = useRef(null);
    useOverlayEntranceFocus(overlayRef);

    const bonusValue = computeBoonFateBonus(lastAttack);
    const originalTotal = (lastAttack.d20 || 0) + bonusValue;

    // Committed latch (ShieldBashChoiceModal fixpass#481 family idiom —
    // fixpass#551 B4-FAMILY SELF-APPLY FLEET, SUB-BATCH B): handleChoice awaits
    // applyBoonFateChoice INLINE (self-apply; the result face swaps the view
    // only post-resolve), so a same-tick double-press — including a CROSS-leg
    // bonus+penalty press — re-fires the shift/spend over the whole await
    // window (double lastAttack write + double log rows). ONE latch guards
    // BOTH dispatch legs (#524 A8 multi-leg shape); state drives all three
    // footer faces' disabled + the committed note; the ref guards same-tick
    // re-entry. Release assessment (#519 discipline): applyBoonFateChoice →
    // applyD20Modifier CANNOT reject on production props (lenient
    // getCombatContext + sync-mirror setRuntimeValue + array-literal
    // damageTypes + floating addEntry .catch + sync onSpent mirror write) and
    // NO retry face exists (no error state) → HOLDS; the result view replaces
    // the chooser on settle (terminal) and the host (CharReactions) unmounts
    // only via onClose.
    const [dispatched, setDispatched] = useState(false);
    const dispatchedRef = useRef(false);

    const handleChoice = async (mode) => {
        if (dispatchedRef.current) return;
        dispatchedRef.current = true;
        setDispatched(true);
        const res = await applyBoonFateChoice({ action, playerStats, campaignName, roll2d4, lastAttack, mode });
        setResult(res);
    };

    if (result) {
        return (
            <div className="sp-overlay" ref={overlayRef}>
                <div className="sp-modal">
                    <div className="sp-header">
                        <i className="fa-solid fa-hand"></i> {action.name || 'Improve Fate'}
                    </div>
                    {/* sanitizeHtml wrap (fixpass⚠#10 shape, fixpass#31 discovery): the
                        result description carries intentional <strong>/<b>/<br/><i> markup
                        from reactionBonusHandler buildD20ModifierDescription around the
                        GM-authored lastAttack.attackerName — the allowlist (sanitize.js:19)
                        keeps the tags, strips hostile ones. Never return to a raw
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
                    <i className="fa-solid fa-hand"></i> {action.name || 'Improve Fate'}
                </div>
                <div className="sp-body">
                    <p><b>{eventLabel}</b></p>
                    <p>
                        Original roll: d20({lastAttack.d20}) + {bonusValue} = <b>{originalTotal}</b>
                    </p>
                    {/* ?? not || (PP48 discipline mirrored to this modal's verdict lane):
                        hitStatus is boonOfFateHandler rollStatus's TARGETAC-ONLY tri-state
                        (null threshold → null status), so the face shows exactly the verdict's
                        AC — a legal targetAc: 0 renders 0 (never a || fall-through to
                        effectiveAc/'—'), and a nullish targetAc renders the honest unknown
                        face. effectiveAc is never the verdict's AC in this lane, so it is
                        never displayed here. */}
                    {isAttack && hitStatus && (
                        <p>vs AC {lastAttack.targetAc ?? '—'} → <b>{hitStatus}</b></p>
                    )}
                    {isSave && saveStatus && (
                        <p>vs DC {lastAttack.saveDc || '—'} → <b>{saveStatus}</b></p>
                    )}
                    <p>Rolled 2d4: <span className="sp-dc">{roll2d4.total}</span></p>
                    <p>Choose how to apply the modifier:</p>
                    {/* Family committed-note (generic face): the committed
                        dispatch on either leg is why all three footer faces
                        are inert. */}
                    {dispatched && (
                        <p className="sp-note">
                            Effects are being applied — this choice is already committed.
                        </p>
                    )}
                </div>
                <div className="sp-actions">
                    <button className="sp-roll-btn" onClick={() => handleChoice('bonus')} disabled={dispatched}>
                        <i className="fa-solid fa-arrow-up"></i> Apply +{roll2d4.total} (Bonus)
                    </button>
                    <button className="sp-roll-btn" onClick={() => handleChoice('penalty')} disabled={dispatched}>
                        <i className="fa-solid fa-arrow-down"></i> Apply -{roll2d4.total} (Penalty)
                    </button>
                    <button className="sp-dismiss-btn" onClick={onClose} disabled={dispatched}>Cancel</button>
                </div>
            </div>
        </div>
    );
}

export default BoonFateModal;
