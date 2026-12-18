import { useRef, useState } from 'react';
import { confirmCelestialRevelation } from '../../../services/automation/handlers/class-sorcerer/celestialRevelationHandler.js';
import '../CharSheet.css';
import './CelestialRevelationModal.css';
import { useOverlayEntranceFocus } from '../../../hooks/ui/useOverlayEntranceFocus.js';

const TRANSFORMATION_OPTIONS = [
    { name: 'Heavenly Wings', description: 'Two spectral wings sprout from your back. You gain a Fly Speed equal to your Speed.', icon: 'fa-feather-pointed', damageType: 'Radiant' },
    { name: 'Inner Radiance', description: 'Searing light radiates from your eyes and mouth. You shed Bright Light in a 10-foot radius and Dim Light for an additional 10 feet. Creatures within 10 feet take Radiant damage at the end of each of your turns.', icon: 'fa-sun', damageType: 'Radiant' },
    { name: 'Necrotic Shroud', description: 'Your eyes become pools of darkness, and flightless wings sprout from your back. Creatures within 10 feet (other than allies) must make a CHA saving throw or be Frightened until the end of your next turn.', icon: 'fa-skull', damageType: 'Necrotic' },
];

function CelestialRevelationModal({ action: _action, playerStats, campaignName, onClose, onSetConditionModal }) {
    const [selected, setSelected] = useState(null);
    const [applied, setApplied] = useState(false);
    const [result, setResult] = useState(null);
    // Committed latch (ShieldBashChoiceModal fixpass#481 family idiom —
    // fixpass#551 B4-FAMILY SELF-APPLY FLEET, SUB-BATCH A): handleApply
    // awaits confirmCelestialRevelation INLINE (self-apply; the result face
    // swaps the view only post-resolve), so a same-tick double-press re-fires
    // the transform over the whole await window: the uses gate reads the sync
    // mirror, so a second press with uses exhausted renders a FALSE 'has been
    // used' refusal popup + refusal row over the successful cast (and with
    // uses > 1 it double-decrements). State drives both footer faces'
    // disabled + the committed note; the ref guards same-tick re-entry.
    // Release assessment (#519 discipline): confirmCelestialRevelation cannot
    // reject on production props (sync setRuntimeValue mirror writes + the
    // floating .catch'd addEntry legs; the Necrotic Shroud condition leg rides
    // the LENIENT getCombatContext — transport failure reads as null,
    // damageUtils.js:41 — the internally-caught loadMonsters and the caught
    // log legs) and NO retry face exists (no setError) → HOLDS; the popup
    // branch's result view replaces the chooser on settle (terminal), the
    // setCondition branch unmounts via the host (onClose + onSetConditionModal
    // null celestialRevelationModal and open SetConditionModal —
    // CharActionModals.SecondaryModals LegacyLineageModals).
    const [dispatched, setDispatched] = useState(false);
    const dispatchedRef = useRef(false);
    // Entrance focus + stranded-close restore (backlog 2026-11-17 sp-overlay adoption).
    const overlayRef = useRef(null);
    useOverlayEntranceFocus(overlayRef);

    const handleApply = async () => {
        if (!selected || dispatchedRef.current) return;
        dispatchedRef.current = true;
        setDispatched(true);
        const res = await confirmCelestialRevelation(playerStats, selected, campaignName);
        if (res?.type === 'setCondition') {
            onClose();
            onSetConditionModal({ setConditionModal: res.payload });
            return;
        }
        setResult(res);
        setApplied(true);
    };

    if (applied && result) {
        return (
            <div className="sp-overlay" ref={overlayRef}>
                <div className="sp-modal">
                    <div className="sp-header">
                        <i className="fa-solid fa-star"></i> Celestial Revelation
                    </div>
                    {/* JSX text render — description carries no markup: built by
                        celestialRevelationHandler.js confirmCelestialRevelation
                        (chosen option + static TRANSFORMATION_EFFECTS copy, or
                        the gate refusals — all plain). Never
                        dangerouslySetInnerHTML — PLAIN-ESCAPE shape (Wave D1 #25). */}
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
                    <i className="fa-solid fa-star"></i> Celestial Revelation
                </div>
                <div className="sp-body">
                    <p>Choose a transformation option (Bonus Action, once per Long Rest):</p>
                    <div className="choice-list">
                        {TRANSFORMATION_OPTIONS.map((opt, i) => {
                            const isSelected = selected === opt.name;
                            return (
                                <label key={i} className={`choice-option${isSelected ? ' choice-selected' : ''}`}>
                                    <input
                                        type="radio"
                                        name="celestialRevelationOption"
                                        checked={isSelected}
                                        onChange={() => setSelected(opt.name)}
                                        className="celestial-revelation-radio"
                                    />
                                    <strong><i className={`fa-solid ${opt.icon}`}></i> {opt.name}</strong>
                                    <span className="choice-description">— {opt.description}</span>
                                </label>
                            );
                        })}
                    </div>
                    <p className="celestial-revelation-hint">
                        Extra damage: Proficiency Bonus ({playerStats.proficiency || 0}) of {selected ? TRANSFORMATION_OPTIONS.find(o => o.name === selected)?.damageType : '—'} type per turn during transformation.
                    </p>
                    {/* Family committed-note (generic face): the committed
                        dispatch is why both footer faces are inert. */}
                    {dispatched && (
                        <p className="sp-note">
                            Effects are being applied — this choice is already committed.
                        </p>
                    )}
                </div>
                <div className="sp-actions">
                    <button className="sp-roll-btn" onClick={handleApply} disabled={!selected || dispatched}>
                        <i className="fa-solid fa-star"></i> Transform
                    </button>
                    <button className="sp-dismiss-btn" onClick={onClose} disabled={dispatched}>Cancel</button>
                </div>
            </div>
        </div>
    );
}

export default CelestialRevelationModal;
