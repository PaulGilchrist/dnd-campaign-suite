import { useRef, useState, useEffect } from 'react';
import { getRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import './BastionOfLawModal.css';
import { useOverlayEntranceFocus } from '../../../../hooks/ui/useOverlayEntranceFocus.js';

function BastionOfLawModal({ featureName, creatureTargets, playerName, auto, onClose, onConfirm }) {
    const [selectedTarget, setSelectedTarget] = useState(null);
    const [spAmount, setSpAmount] = useState(1);
    // Committed latch (ShieldBashChoiceModal fixpass#481 family idiom —
    // fixpass#517 A2): Create Ward awaits the host's onConfirm
    // (CharActionModals.jsx:568-575 — the full bastionOfLawHandler apply: SP
    // deduction + ward writes + ability_use log) with this chooser still open,
    // and the host unmounts LAST (:574) — so a double-click inside the apply
    // window double-dispatched (DOUBLE SP spend). State drives the disabled
    // faces; the ref guards same-tick re-entry. A REJECTED dispatch releases
    // the latch (ShieldBash's catch-release, fixpass#510): the failed dispatch
    // committed nothing, so the retained selection retries instead of wedging
    // behind the committed face. A resolved dispatch HOLDS: the host unmounts
    // this modal on resolve, so there is no settle this modal could release
    // against — the committed face is the terminal truth. No scoped reset: the
    // host's payload is stable during the dispatch (no in-place re-render lane
    // — contrast the flurry queue's latchTargetRef, OpenHandTechniqueModal
    // fixpass#492).
    const [dispatched, setDispatched] = useState(false);
    const dispatchedRef = useRef(false);
    // Entrance focus + stranded-close restore (backlog 2026-11-17 sp-overlay adoption).
    const overlayRef = useRef(null);
    useOverlayEntranceFocus(overlayRef);

    const maxSP = auto?.maxSP || 5;
    const minSP = auto?.minSP || 1;

    useEffect(() => {
        // Two-arg call — getRuntimeValue(characterKey, propertyName) takes no
        // campaign arg (useRuntimeState.js:141); the pre-#517 third arg was a
        // silently-ignored misleading shape (fixpass⚠#404 Face C backlog rider,
        // landed on the next BastionOfLaw touch as sanctioned there).
        const spPool = getRuntimeValue(playerName, 'sorceryPoints');
        const spMax = 10;
        const spCurrent = Number(spPool) || spMax;
        const maxSpendable = Math.min(maxSP, spCurrent);
        setSpAmount(prev => Math.max(minSP, Math.min(maxSpendable, prev)));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const canCreateWard = selectedTarget != null && spAmount >= minSP;

    const handleCreateWard = async () => {
        if (!canCreateWard || dispatchedRef.current) return;

        dispatchedRef.current = true;
        setDispatched(true);

        try {
            if (onConfirm) {
                await onConfirm(spAmount, selectedTarget);
            }
        } catch (e) {
            // Catch release (#510 idiom): nothing committed — the retained
            // selection retries, never a dead-end committed footer.
            dispatchedRef.current = false;
            setDispatched(false);
            console.error('Bastion of Law ward creation failed', e);
            return;
        }
        onClose();
    };

    const rangeDisplay = auto?.range ? auto.range.replace(/_/g, ' ') : '30 ft';

    return (
        <div className="sp-overlay" ref={overlayRef}>
            <div className="sp-modal">
                <div className="sp-header">
                    <i className="fa-solid fa-shield-halved"></i> {featureName}
                </div>
                <div className="sp-body">
                    <p>Choose a creature to create a magical ward on. Each sorcery point spent creates one d8 in the ward dice pool.</p>

                    <div className="bastion-target-list">
                        {creatureTargets.map((target, i) => (
                            <label
                                key={i}
                                className={`bastion-target-option ${selectedTarget === target.name ? 'selected' : ''}`}
                                onClick={() => setSelectedTarget(target.name)}
                            >
                                <input
                                    type="radio"
                                    name="bastionTarget"
                                    checked={selectedTarget === target.name}
                                    onChange={() => {}}
                                />
                                <span className="target-name">{target.name}</span>
                                <span className="target-type">{target.type}</span>
                                {target.currentHp != null && (
                                    <span className="target-hp">{target.currentHp}/{target.maxHp} HP</span>
                                )}
                            </label>
                        ))}
                    </div>

                    <div className="bastion-sp-section">
                        <label>
                            Sorcery Points to spend:
                            <input
                                type="number"
                                min={minSP}
                                max={maxSP}
                                value={spAmount}
                                onChange={(e) => setSpAmount(Math.max(minSP, Math.min(maxSP, Number(e.target.value) || minSP)))}
                            />
                        </label>
                        <span className="bastion-sp-preview">Creates {spAmount}d8 ward</span>
                    </div>

                    <div className="bastion-details">
                        <ul>
                            <li>Ward dice: {spAmount}d8</li>
                            <li>Range: {rangeDisplay}</li>
                            <li>Duration: Long Rest or until target uses it</li>
                            <li>Target uses Reaction when taking damage to spend dice</li>
                        </ul>
                    </div>
                    {/* Family committed-note (AttackRiderModal :377-383 generic
                        face — the "cost is already committed" copy there is
                        Cunning-Strike-specific, not a generic paid-cost face;
                        CombatSuperiorityModal's paid lane rides this copy): the
                        pending host apply is why both footer faces are inert. */}
                    {dispatched && (
                        <p className="sp-note">
                            Effects are being applied — this choice is already committed.
                        </p>
                    )}
                </div>
                <div className="sp-actions">
                    <button className="sp-roll-btn" onClick={handleCreateWard} disabled={!canCreateWard || dispatched}>
                        <i className="fa-solid fa-shield-halved"></i> Create Ward ({spAmount}d8)
                    </button>
                    <button className="sp-dismiss-btn" onClick={onClose} disabled={dispatched}>Cancel</button>
                </div>
            </div>
        </div>
    );
}

export default BastionOfLawModal;
