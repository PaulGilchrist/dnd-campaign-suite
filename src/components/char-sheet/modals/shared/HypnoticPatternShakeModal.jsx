import { useRef, useState, useCallback } from 'react';
import { executeHandler } from '../../../../services/automation/index.js';
import { addEntry } from '../../../../services/ui/logService.js';
import { chargeSlot, chargeSlotState } from '../../../../services/combat/chargeEconomy.js';
import { logFeatureRefusal } from '../../../../services/automation/common/refusalLog.js';
import { useOverlayEntranceFocus } from '../../../../hooks/ui/useOverlayEntranceFocus.js';

// W9=B (owner ruling 2026-11-30): the confirm HARD-CONSUMES the shaker's
// Action slot, same deferred-charge seam as the SleepShakeModal mirror — RAW:
// Hypnotic Pattern ends "if someone else uses an action to shake the creature
// out of its stupor" (spells.json). The ability_use row below already claims
// "used an action"; the economy ledger now agrees. Cancel spends nothing.
function HypnoticPatternShakeModal({ attackerName, campaignName, targets, rangeFeet, featureName, onClose }) {
    const [selected, setSelected] = useState(null);
    const [processing, setProcessing] = useState(false);
    // G8a=B error face (SleepShakeModal twin; global `.error` class): the
    // exhausted-economy deny keeps the modal OPEN with an honest reason.
    const [error, setError] = useState(null);
    // W9=B double-spend guard (MassSuggestionModal SP-079 confirmStartedRef
    // idiom): one opened modal = at most one committed confirm.
    const confirmStartedRef = useRef(false);

    // Single source for the capability name (fix#164 interpolate-single-source,
    // COMPLETED fixpass#654 — #484/#625/#636 naming law): header, chooser
    // button, refusal row, and the dispatched action name all read this one
    // value, so a variant featureName can never log a name the action never
    // claimed.
    const displayName = featureName || 'Shake Out Stupor';

    const handleShake = useCallback(async () => {
        if (!selected) return;
        if (confirmStartedRef.current) return;

        // G8a=B (lane GY, owner ruling 2026-11-30) — confirm-time DENY
        // (SleepShakeModal twin): enforcement ON + Action already spent ⇒
        // refuse — the stupor shake is RAW-priced as an action, so no run,
        // no ability_use row, no charge; error face + the displayName-slug
        // refusal row (shake_out_stupor_refused by default). Enforcement OFF ⇒
        // 'inactive', never a deny (pre-G8
        // play byte-identical). Checked BEFORE confirmStartedRef latches.
        if (chargeSlotState({ creatureName: attackerName, bucket: 'action', campaignName }) === 'exhausted') {
            logFeatureRefusal(campaignName, {
                featureName: displayName,
                characterName: attackerName,
                reason: 'no action remaining',
                why: `${attackerName} has no Action remaining this turn.`,
            });
            setError(`${displayName} refused: ${attackerName} has no Action remaining this turn. Nothing spent.`);
            return;
        }

        confirmStartedRef.current = true;
        setProcessing(true);

        const action = {
            automation: {
                type: 'hypnotic_pattern_shake',
                range: `${rangeFeet} ft`,
            },
            name: displayName,
        };

        try {
            const result = await executeHandler(action, { name: attackerName }, campaignName, null);
            if (result) {
                await addEntry(campaignName, {
                    type: 'ability_use',
                    characterName: attackerName,
                    abilityName: displayName,
                    description: `${attackerName} used an action to shake ${selected} out of its hypnotic stupor.`,
                    targetName: selected,
                    timestamp: Date.now(),
                }).catch((e) => { console.error("[HypnoticPatternShakeModal] Error:", e); });
                // W9=B charge-on-resolve: a resolved shake spends the Action
                // slot exactly once (bucket 'action' = classifyBucket default
                // for this row, same seam posture as SleepShakeModal and the
                // BonusActionChoiceModal chooser). No-result/rejected run
                // charges nothing; enforcement OFF ⇒ chargeSlot no-ops itself.
                chargeSlot({ creatureName: attackerName, bucket: 'action', campaignName });
            }
        } catch (e) {
            console.error('[HypnoticPatternShakeModal] Shake failed for target:', selected, e);
        }

        setProcessing(false);
        onClose();
    }, [selected, attackerName, campaignName, rangeFeet, displayName, onClose]);
    // Entrance focus + stranded-close restore (backlog 2026-11-17 sp-overlay adoption).
    const overlayRef = useRef(null);
    useOverlayEntranceFocus(overlayRef);

    return (
        <div className="sp-overlay" ref={overlayRef}>
            <div className="sp-modal">
                <div className="sp-header">
                    <i className="fa-solid fa-brain"></i> {displayName}
                </div>
                <div className="sp-body">
                    {!processing ? (
                        <>
                            {error && <p className="error">{error}</p>}
                            <p>Select a creature to shake out of its hypnotic stupor. The target must be within {rangeFeet} feet and affected by Hypnotic Pattern.</p>
                            <div className="abjure-targets-list">
                                {targets.map(t => (
                                    <label key={t} className={`abjure-target-row ${selected === t ? 'abjure-target-selected' : ''}`}>
                                        <input
                                            type="radio"
                                            name="hypnoticShakeTarget"
                                            checked={selected === t}
                                            onChange={() => setSelected(t)}
                                        />
                                        <span className="abjure-target-name">{t}</span>
                                    </label>
                                ))}
                            </div>
                        </>
                    ) : (
                        <p>Shaking target free...</p>
                    )}
                </div>
                <div className="sp-actions">
                    {!processing ? (
                        <>
                            <button className="sp-roll-btn" onClick={handleShake} disabled={!selected} type="button">
                                <i className="fa-solid fa-hand"></i> {displayName} ({selected ? selected : 'none'})
                            </button>
                            <button className="sp-dismiss-btn" onClick={onClose} type="button">
                                Cancel
                            </button>
                        </>
                    ) : null}
                </div>
            </div>
        </div>
    );
}

export default HypnoticPatternShakeModal;
