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

    const handleChoice = async (mode) => {
        try {
            const res = await applyBendFateChoice({ action, playerStats, campaignName, d4Roll, lastAttack, mode });
            setResult(res);
        } catch (e) {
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
                </div>
                <div className="sp-actions">
                    <button className="sp-roll-btn" onClick={() => handleChoice('bonus')}>
                        <i className="fa-solid fa-arrow-up"></i> Apply +{d4Roll.total} (Bonus)
                    </button>
                    <button className="sp-roll-btn" onClick={() => handleChoice('penalty')}>
                        <i className="fa-solid fa-arrow-down"></i> Apply -{d4Roll.total} (Penalty)
                    </button>
                    <button className="sp-dismiss-btn" onClick={onClose}>Cancel</button>
                </div>
            </div>
        </div>
    );
}

export default BendFateModal;
