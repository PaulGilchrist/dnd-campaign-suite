import { useRef, useState, useCallback } from 'react';
import { executeHandler } from '../../../../services/automation/index.js';
import { addEntry } from '../../../../services/ui/logService.js';
import { useOverlayEntranceFocus } from '../../../../hooks/ui/useOverlayEntranceFocus.js';

function HypnoticPatternShakeModal({ attackerName, campaignName, targets, rangeFeet, featureName, onClose }) {
    const [selected, setSelected] = useState(null);
    const [processing, setProcessing] = useState(false);

    // Single source for the capability name (fix#164 interpolate-single-source):
    // action name, ability_use log row, and header all read this one value, so
    // a variant featureName can never make the log disagree with the action.
    const displayName = featureName || 'Shake Out Stupor';

    const handleShake = useCallback(async () => {
        if (!selected) return;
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
                                <i className="fa-solid fa-hand"></i> Shake Free ({selected ? selected : 'none'})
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
