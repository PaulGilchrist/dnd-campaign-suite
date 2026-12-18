import { useRef, useState } from 'react';
import { useRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { rollExpression } from '../../../../services/dice/diceRoller.js';
import './BastionOfLawSpendModal.css';
import { useOverlayEntranceFocus } from '../../../../hooks/ui/useOverlayEntranceFocus.js';

function BastionOfLawSpendModal({ featureName, playerName, campaignName, onClose, onConfirm }) {
    const [rollResult, setRollResult] = useState(null);
    // Committed latch (ShieldBashChoiceModal fixpass#481 family idiom —
    // fixpass#517 A3): Roll & Reduce awaits the host's onConfirm
    // (CharReactions.jsx:259-274 — executeHandler's full ward spend: die
    // deduction + heal + ability_use log) with this chooser still open, so a
    // double-click inside the dispatch window double-dispatched (DOUBLE
    // ward-die spend). State drives the disabled faces; the ref guards
    // same-tick re-entry. SCOPED RESET — YES, and here the settle IS the reset
    // (#492 flurry-lane scoping law: a modal-side latch must not freeze a
    // legitimately re-armed chooser): the host NEVER unmounts this modal on
    // success (the popup leg only setPopupHtml) and the ward may still hold
    // dice — so the latch is scoped to ONE dispatch cycle and releases when
    // the dispatch settles, on BOTH legs (resolve re-arms the chooser for the
    // next die; a REJECT releases per ShieldBash's catch-release, #510). A
    // held latch (Stride's terminal truth) would freeze the re-armed chooser
    // forever — the #492 hazard this modal's lifecycle makes real. The host's
    // in-place payload re-injection (result.type==='modal' leg, :270-272)
    // re-renders THIS instance with a fresh payload object; the settle release
    // is what re-arms it — the re-injected payload carries no prop that
    // distinguishes it from the initial one (featureName/playerName/
    // campaignName are value-stable), so there is no latchTargetRef-style key
    // to hold here (contrast OpenHandTechniqueModal fixpass#492, where
    // targetName IS the advancing key). Unrelated re-renders mid-dispatch keep
    // the latch — only the settle releases it.
    const [dispatched, setDispatched] = useState(false);
    const dispatchedRef = useRef(false);
    // Entrance focus + stranded-close restore (backlog 2026-11-17 sp-overlay adoption).
    const overlayRef = useRef(null);
    useOverlayEntranceFocus(overlayRef);

    const wardDice = useRuntimeValue(playerName, 'bastionOfLawWardDice', campaignName) || [];
    const lastAttackDamage = useRuntimeValue(playerName, 'bastionOfLawLastAttackDamage', campaignName) || 0;
    const wardUsed = useRuntimeValue(playerName, 'bastionOfLawWardUsed', campaignName) || 0;
    const remainingDamage = Math.max(0, lastAttackDamage - wardUsed);

    const handleSpendDice = async () => {
        if (wardDice.length === 0 || dispatchedRef.current) return;

        const rollResultData = rollExpression('1d8');
        const total = rollResultData?.total || 0;

        setRollResult({
            dice: 1,
            rolls: rollResultData?.rolls || [],
            total,
            remaining: Math.max(0, wardDice.length - 1),
        });

        dispatchedRef.current = true;
        setDispatched(true);

        try {
            if (onConfirm) {
                await onConfirm(1, rollResultData);
            }
        } catch (e) {
            // Catch release (#510 idiom): the failed dispatch committed nothing
            // — loud log, then the shared settle below re-arms the chooser.
            // The roll feedback still auto-clears (the pre-#517 reject leg
            // leaked an unhandled rejection AND skipped the clear forever —
            // this file's flagged defect #1).
            console.error('Bastion of Law ward spend failed', e);
        }

        // Settle release (the scoped reset): both legs re-arm — the host never
        // unmounts on success, and the next click is a fresh dispatch cycle.
        dispatchedRef.current = false;
        setDispatched(false);

        setTimeout(() => setRollResult(null), 3000);
    };

    return (
        <div className="sp-overlay" ref={overlayRef}>
            <div className="sp-modal">
                <div className="sp-header">
                    <i className="fa-solid fa-shield-halved"></i> {featureName}
                </div>
                <div className="sp-body">
                    <p>Your magical ward is active. When you take damage, spend dice from the ward to reduce it.</p>

                    <div className="bastion-spend-dice-display">
                        <span className="bastion-spend-dice-count">{wardDice.length}d8</span>
                        <span className="bastion-spend-dice-label">dice remaining</span>
                    </div>

                    <div className="bastion-damage-info">
                        <span>Total damage from last attack: {lastAttackDamage}</span>
                        <span>Ward already used: {wardUsed}</span>
                        <span>Remaining damage to ward: {remainingDamage}</span>
                    </div>

                    {wardDice.length > 0 && (
                        <div className="bastion-spend-controls">
                            {/* Latched disabled face (fixpass#517) — replaces the
                                dead `wardDice.length === 0` disjunct that sat
                                inside a block rendering only when dice remain
                                (this file's flagged defect #2). */}
                            <button className="sp-roll-btn" onClick={handleSpendDice} disabled={dispatched}>
                                <i className="fa-solid fa-dice"></i> Roll &amp; Reduce Damage
                            </button>
                        </div>
                    )}

                    {rollResult && (
                        <div className="bastion-roll-result">
                            <div className="bastion-roll-details">
                                <span>{rollResult.dice}d8: [{rollResult.rolls.join(', ')}] = <strong>{rollResult.total}</strong></span>
                                <span className="bastion-remaining">Remaining: {rollResult.remaining}d8</span>
                            </div>
                        </div>
                    )}
                    {/* Family committed-note (AttackRiderModal :377-383 generic
                        face): the pending host dispatch is why both faces are
                        inert. */}
                    {dispatched && (
                        <p className="sp-note">
                            Effects are being applied — this choice is already committed.
                        </p>
                    )}
                </div>
                <div className="sp-actions">
                    <button className="sp-dismiss-btn" onClick={onClose} disabled={dispatched}>
                        <i className="fa-solid fa-check"></i> Done
                    </button>
                </div>
            </div>
        </div>
    );
}

export default BastionOfLawSpendModal;
