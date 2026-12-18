import { useRef, useState } from 'react';
import { confirmMistyWanderer } from '../../../services/automation/handlers/class-warlock/mistyWandererHandler.js';
import { getCombatSummary } from '../../../services/encounters/combatData.js';
import { getRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import '../CharSheet.css';
import './MistyWandererModal.css';
import { useOverlayEntranceFocus } from '../../../hooks/ui/useOverlayEntranceFocus.js';

// CLA-229: populate the companion select from the live combatSummary — every
// combatant except the caster is a candidate willing creature (gridless
// encounters skip the 5-ft range check by app convention; mirrors the
// ally-picker population used by CreatureSelectionModal/Invoke Duplicity).
function getCompanionOptions(playerStats, campaignName) {
    const combatSummary = getCombatSummary(campaignName);
    const creatures = Array.isArray(combatSummary?.creatures) ? combatSummary.creatures : [];
    return creatures.filter(c => c?.name && c.name !== playerStats?.name);
}

function MistyWandererModal({ action, playerStats, campaignName, usesMax, onClose }) {
    const [selectedAlly, setSelectedAlly] = useState(null);
    const [applied, setApplied] = useState(false);
    const [result, setResult] = useState(null);
    // Committed latch (ShieldBashChoiceModal fixpass#481 family idiom —
    // fixpass#551 B4-FAMILY SELF-APPLY FLEET): handleConfirm awaits
    // confirmMistyWanderer INLINE (self-apply — NOT picker-hosted; the census
    // grep hit was a comment; the result face swaps the view only post-resolve),
    // so a same-tick double-press re-fires the confirm over the whole await
    // window (double freeCastCount decrement + double ability_use row). State
    // drives both footer faces' disabled + the committed note; the ref guards
    // same-tick re-entry. Release assessment (#519 discipline):
    // confirmMistyWanderer cannot reject (sync setRuntimeValue mirror + the
    // awaited addEntry carries its own .catch) and its exhausted-count arm
    // (currentCount <= 0 → refusal popup result) is a RESOLVED settle that
    // swaps to the result view, not a stuck face — and NO retry face exists
    // (no setError) → HOLDS; the result view replaces the chooser on settle
    // (terminal) and the hosts (SecondaryModals / CharSpecialActionsModals)
    // unmount only via onClose.
    const [dispatched, setDispatched] = useState(false);
    const dispatchedRef = useRef(false);
    // Entrance focus + stranded-close restore (backlog 2026-11-17 sp-overlay adoption).
    const overlayRef = useRef(null);
    useOverlayEntranceFocus(overlayRef);

    const companions = getCompanionOptions(playerStats, campaignName);
    const featureName = action?.name || 'Misty Wanderer';
    const freeCastCountKey = `_${featureName.replace(/\s+/g, '_')}_freeCastCount`;
    const max = usesMax || 1;
    const remaining = Number(getRuntimeValue(playerStats?.name, freeCastCountKey, campaignName) ?? max);

    const handleConfirm = async () => {
        if (dispatchedRef.current) return;
        dispatchedRef.current = true;
        setDispatched(true);
        const res = await confirmMistyWanderer(action, playerStats, campaignName, !!selectedAlly, selectedAlly);
        setResult(res);
        setApplied(true);
    };

    if (applied && result) {
        return (
            <div className="sp-overlay" ref={overlayRef}>
                <div className="sp-modal">
                    <div className="sp-header">
                        <i className="fa-solid fa-cloud"></i> {action.name}
                    </div>
                    {/* JSX text render — mistyWandererHandler builds PLAIN prose
                        ("Cast Misty Step (N remaining)" + the bring-ally clause);
                        zero intentional markup. Never dangerouslySetInnerHTML:
                        allyName in the bring-ally clause is GM-authored-data
                        (injection-audit Wave C #16, PLAIN-ESCAPE class —
                        HurlThroughHell/Clairvoyant precedent shape). */}
                    <div className="sp-body">{result.payload.description}</div>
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
                    <i className="fa-solid fa-cloud"></i> {action.name}
                </div>
                <div className="sp-body">
                    <p>Cast <strong>Misty Step</strong> — teleport up to 30 feet to an unoccupied space you can see.</p>
                    <p className="misty-wanderer-uses">Free casts remaining: {remaining} / {max}</p>
                    <div className="misty-wanderer-companion">
                        <p>Bring a willing creature within 5 feet?</p>
                        <select
                            className="misty-wanderer-ally-select"
                            value={selectedAlly || ''}
                            onChange={e => setSelectedAlly(e.target.value || null)}
                        >
                            <option value="">None</option>
                            {companions.map(c => (
                                <option key={c.name} value={c.name}>{c.name}</option>
                            ))}
                        </select>
                        <p className="misty-wanderer-hint">
                            The creature appears in an unoccupied space within 5 feet of your destination.
                        </p>
                    </div>
                    {/* Family committed-note (generic face): the committed
                        dispatch is why both footer faces are inert. */}
                    {dispatched && (
                        <p className="sp-note">
                            Effects are being applied — this choice is already committed.
                        </p>
                    )}
                </div>
                <div className="sp-actions">
                    <button className="sp-roll-btn" onClick={handleConfirm} disabled={dispatched}>
                        <i className="fa-solid fa-cloud"></i> Cast Misty Step
                    </button>
                    <button className="sp-dismiss-btn" onClick={onClose} disabled={dispatched}>Cancel</button>
                </div>
            </div>
        </div>
    );
}

export default MistyWandererModal;
