import { useRef, useState } from 'react';
import { applyBendFateChoice } from '../../../services/automation/handlers/reactions/reactionBonusHandler.js';
import { sanitizeHtml } from '../../../services/ui/sanitize.js';
import '../../common/SavePromptModal.css';
import { useOverlayEntranceFocus } from '../../../hooks/ui/useOverlayEntranceFocus.js';

function resolveBendFateBonus(lastAttack) {
    if (typeof lastAttack.bonus === 'object') {
        return lastAttack.bonus?.modifier || lastAttack.bonus?.total || 0;
    }
    return lastAttack.bonus || 0;
}

function BendFateModal({ action, playerStats, campaignName, d4Roll, lastAttack, attackerName: _attackerName, eventLabel, hitStatus, saveStatus, isAttack, isSave, isCheck: _isCheck, onClose }) {
    const [result, setResult] = useState(null);
    const [error, setError] = useState(null);
    // Entrance focus + stranded-close restore (backlog 2026-11-17 sp-overlay adoption).
    const overlayRef = useRef(null);
    useOverlayEntranceFocus(overlayRef);

    const bonusValue = resolveBendFateBonus(lastAttack);
    const originalTotal = (lastAttack.d20 || 0) + bonusValue;

    // Committed latch (ShieldBashChoiceModal fixpass#481 family idiom —
    // fixpass#551 B4-FAMILY SELF-APPLY FLEET, SUB-BATCH B): handleChoice awaits
    // applyBendFateChoice INLINE (self-apply; the result face swaps the view
    // only post-resolve), so a same-tick double-press — including a CROSS-leg
    // bonus+penalty press — re-fires the spend/shift over the whole await
    // window (double Sorcery Point spend + double log rows). ONE latch guards
    // BOTH dispatch legs (#524 A8 multi-leg shape); state drives all three
    // footer faces' disabled + the committed note; the ref guards same-tick
    // re-entry. Release assessment (#519 discipline — THE catch-release member
    // of this batch): the try/catch → setError face IS the retry face (the
    // error paragraph + the still-live legs), so a REJECTED dispatch RELEASES
    // the latch (the failed dispatch committed nothing — FiendishLegacyModal
    // template). A resolved dispatch HOLDS: the result view replaces the
    // chooser (terminal). applyBendFateChoice → applyD20Modifier cannot reject
    // on production props (lenient getCombatContext + sync-mirror
    // setRuntimeValue + floating addEntry .catch) — the catch leg is the
    // law's guard, not a live path.
    const [dispatched, setDispatched] = useState(false);
    const dispatchedRef = useRef(false);

    const handleChoice = async (mode) => {
        if (dispatchedRef.current) return;
        dispatchedRef.current = true;
        setDispatched(true);
        try {
            const res = await applyBendFateChoice({ action, playerStats, campaignName, d4Roll, lastAttack, mode });
            setResult(res);
        } catch (e) {
            // Catch release (#510 idiom): nothing committed — the live legs
            // retry, never a dead-end committed footer.
            dispatchedRef.current = false;
            setDispatched(false);
            console.error('Bend Luck failed', e);
            setError(`Failed to apply Bend Luck: ${e.message}`);
        }
    };

    if (result) {
        return (
            <div className="sp-overlay" ref={overlayRef}>
                <div className="sp-modal">
                    <div className="sp-header">
                        <i className="fa-solid fa-hand"></i> {action.name || 'Bend Luck'}
                    </div>
                    {/* sanitizeHtml wrap (fixpass⚠#10 shape, fixpass#31 discovery): the
                        result description carries intentional <strong>/<b>/<br/><i> markup
                        from the reactionBonusHandler applyD20Modifier family around the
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
                    <i className="fa-solid fa-hand"></i> {action.name || 'Bend Luck'}
                </div>
                <div className="sp-body">
                    <p><b>{eventLabel}</b></p>
                    <p>
                        Original roll: d20({lastAttack.d20}) + {bonusValue} = <b>{originalTotal}</b>
                    </p>
                    {/* ?? not || (PP48 discipline mirrored to this modal's verdict lane):
                        hitStatus is describeBendFateEvent's TARGETAC-ONLY tri-state, so the
                        face shows exactly the verdict's AC — a legal targetAc: 0 renders 0
                        (never a || fall-through to effectiveAc/'—'), and a nullish targetAc
                        renders the honest unknown face. effectiveAc is never the verdict's
                        AC in this lane, so it is never displayed here. */}
                    {isAttack && hitStatus && (
                        <p>vs AC {lastAttack.targetAc ?? '—'} → <b>{hitStatus}</b></p>
                    )}
                    {isSave && saveStatus && (
                        <p>vs DC {lastAttack.saveDc || '—'} → <b>{saveStatus}</b></p>
                    )}
                    <p>Rolled 1d4: <span className="sp-dc">{d4Roll.total}</span></p>
                    {error && <p>{error}</p>}
                    <p>Choose how to apply the modifier:</p>
                    {/* Family committed-note (generic face): the committed
                        dispatch on either leg is why all three footer faces
                        are inert — until a reject releases it (the catch leg). */}
                    {dispatched && (
                        <p className="sp-note">
                            Effects are being applied — this choice is already committed.
                        </p>
                    )}
                </div>
                <div className="sp-actions">
                    <button className="sp-roll-btn" onClick={() => handleChoice('bonus')} disabled={dispatched}>
                        <i className="fa-solid fa-arrow-up"></i> Apply +{d4Roll.total} (Bonus)
                    </button>
                    <button className="sp-roll-btn" onClick={() => handleChoice('penalty')} disabled={dispatched}>
                        <i className="fa-solid fa-arrow-down"></i> Apply -{d4Roll.total} (Penalty)
                    </button>
                    <button className="sp-dismiss-btn" onClick={onClose} disabled={dispatched}>Cancel</button>
                </div>
            </div>
        </div>
    );
}

export default BendFateModal;
