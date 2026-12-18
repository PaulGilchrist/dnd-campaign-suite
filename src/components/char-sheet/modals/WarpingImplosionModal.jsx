import React, { useState, useCallback } from 'react';
import { applyWarpingImplosion } from '../../../services/automation/handlers/class-sorcerer/warpingImplosionHandler.js';
import SaveAttackAoeModal from './shared/SaveAttackAoeModal.jsx';
import './WarpingImplosionModal.css';
import { useOverlayEntranceFocus } from '../../../hooks/ui/useOverlayEntranceFocus.js';

function WarpingImplosionModal({
    action,
    playerStats,
    campaignName,
    saveDc,
    saveType,
    shape,
    rangeFeet,
    damageExpression,
    damageType,
    teleportRange,
    canRestore,
    restoreCost,
    hasRemaining,
    characters = null,
    onClose,
}) {
    const [phase, setPhase] = useState('choice');
    const [message, setMessage] = useState(null);
    // Committed latch (ShieldBashChoiceModal fixpass#481 family idiom —
    // fixpass#551 B4-FAMILY SELF-APPLY FLEET, SUB-BATCH B): handleConfirm
    // awaits applyWarpingImplosion INLINE (self-apply; the phase swap moves
    // the view only post-resolve), so a same-tick double-press re-fires the
    // apply over the whole await window — the free-use leg decrements the use
    // TWICE (uses 1 → -1) and the restore leg spends the Sorcery Points
    // twice, plus double log rows. ONE latch guards BOTH legs (#524 A8
    // multi-leg shape — the legs are mutually exclusive faces, but either
    // leg commits the feature use); state drives both action faces' +
    // Cancel's disabled + the committed note; the ref guards same-tick
    // re-entry. Release assessment (#519 discipline): applyWarpingImplosion
    // CANNOT reject on production props (sync store reads + awaited
    // setRuntimeValue sync-mirror + sync spendSorceryPoints + floating
    // addEntry .catch) and NO retry face exists (no error state — the
    // message phase is the popup REFUSAL result face, not a reject face)
    // → HOLDS; the phase swap replaces the chooser on settle ('aoe' picker
    // or message Done — terminal) and the host unmounts only via onClose.
    const [dispatched, setDispatched] = useState(false);
    const dispatchedRef = React.useRef(false);

    const handleConfirm = useCallback(async (restoreWithSP) => {
        if (dispatchedRef.current) return;
        dispatchedRef.current = true;
        setDispatched(true);
        const result = await applyWarpingImplosion(action, playerStats, campaignName, restoreWithSP);
        if (result?.type === 'popup') {
            setMessage(result.payload?.description || 'Unable to use this feature.');
            setPhase('message');
            return;
        }
        setPhase('aoe');
    }, [action, playerStats, campaignName]);

    const handleMessageClose = useCallback(() => {
        onClose?.();
    }, [onClose]);
    // Entrance focus + stranded-close restore (backlog 2026-11-17 sp-overlay adoption).
    const overlayRef = React.useRef(null);
    useOverlayEntranceFocus(overlayRef);

    if (phase === 'aoe') {
        return (
            <SaveAttackAoeModal
                action={action}
                playerStats={playerStats}
                campaignName={campaignName}
                shape={shape}
                range={rangeFeet}
                damage={damageExpression}
                damageType={damageType}
                saveType={saveType}
                saveDc={saveDc}
                dcSuccess="none"
                pullMarkerEffect="pulled_toward"
                logSaveSuccess={true}
                characters={characters}
                onClose={onClose}
            />
        );
    }

    if (phase === 'message') {
        return (
            <div className="sp-overlay" ref={overlayRef}>
                <div className="sp-modal">
                    <div className="sp-header">
                        <i className="fa-solid fa-arrow-right-arrow-left"></i> Warping Implosion
                    </div>
                    <div className="sp-body">
                        <p>{message}</p>
                    </div>
                    <div className="sp-actions">
                        <button className="sp-roll-btn" onClick={handleMessageClose}>Done</button>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div className="sp-overlay" ref={overlayRef}>
            <div className="sp-modal">
                <div className="sp-header">
                    <i className="fa-solid fa-arrow-right-arrow-left"></i> Warping Implosion
                </div>
                <div className="sp-body">
                    <p>Teleport to an unoccupied space within <strong>{teleportRange} feet</strong>. Each creature within <strong>{rangeFeet} feet</strong> of the space you leave makes a <strong>{saveType}</strong> saving throw (DC {saveDc}). On a failed save, a creature takes {damageExpression} {damageType} damage and is pulled toward the space you left.</p>
                    <p className="sp-note">{hasRemaining ? 'This use expends your 1 use of this feature (recharges on a Long Rest).' : `No uses remaining — spend ${restoreCost} Sorcery Points to restore and use it.`}</p>
                    <div className="warping-implosion-actions">
                        {hasRemaining && (
                            <button className="sp-roll-btn" onClick={() => handleConfirm(false)} disabled={dispatched}>
                                <i className="fa-solid fa-person-running"></i> Teleport &amp; Implosion
                            </button>
                        )}
                        {!hasRemaining && canRestore && (
                            <button className="sp-roll-btn" onClick={() => handleConfirm(true)} disabled={dispatched}>
                                <i className="fa-solid fa-dice-d20"></i> Restore &amp; Teleport — spend {restoreCost} Sorcery Points
                            </button>
                        )}
                        {!hasRemaining && !canRestore && (
                            <p className="sp-note">No remaining uses and not enough Sorcery Points to restore. Finish a Long Rest to regain.</p>
                        )}
                    </div>
                    {/* Family committed-note (generic face): the committed
                        dispatch is why the action face and Cancel are inert. */}
                    {dispatched && (
                        <p className="sp-note">
                            Effects are being applied — this choice is already committed.
                        </p>
                    )}
                </div>
                <div className="sp-actions">
                    <button className="sp-dismiss-btn" onClick={onClose} disabled={dispatched}>Cancel</button>
                </div>
            </div>
        </div>
    );
}

export default WarpingImplosionModal;
