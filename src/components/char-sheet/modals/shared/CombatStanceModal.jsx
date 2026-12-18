import { useRef, useState } from 'react';
import { applyStanceOption } from '../../../../services/automation/handlers/combat/combatStanceHandler.js';
import '../../CharSheet.css';
import './CombatStanceModal.css';
import { useOverlayEntranceFocus } from '../../../../hooks/ui/useOverlayEntranceFocus.js';

const STANCE_EFFECTS = {
    Bear: 'Resistance to all damage except Force, Necrotic, Psychic, Radiant',
    Eagle: 'Disengage and Dash as part of the bonus action; repeatable each turn while raging',
    Wolf: 'Allies have Advantage on attack rolls against enemies within 5 ft of you',
    Falcon: 'Fly Speed equal to your Speed while raging (no armor)',
    Lion: 'Enemies within 5 ft have Disadvantage on attacks against targets other than you',
    Ram: 'Melee hits cause Large or smaller creatures to have the Prone condition',
    Cold: 'Ice Walk: Walk across icy/water surfaces without checks; ignore ice/snow difficult terrain',
    Fire: (opt) => `Speed Boost: +${opt.speedBonus || 10} feet to Speed`,
    Lightning: 'Fly Speed equal to your Speed for 1 round',
    Thunder: (opt) => `Teleport up to ${opt.teleportDistance || '30 ft'} to an unoccupied space you can see`,
};

function stanceEffects(opt) {
    const effect = STANCE_EFFECTS[opt.name];
    if (!effect) return [];
    return [typeof effect === 'function' ? effect(opt) : effect];
}

function CombatStanceModal({ action, playerStats, campaignName, onClose }) {
    const [selected, setSelected] = useState(null);
    const [applied, setApplied] = useState(false);
    const [result, setResult] = useState(null);
    const [error, setError] = useState(null);
    // Committed latch (ShieldBashChoiceModal fixpass#481 family idiom —
    // fixpass#SUB-BATCH-C B4-FAMILY SELF-APPLY FLEET): handleApply awaits
    // applyStanceOption INLINE (self-apply; the result face swaps the view only
    // post-resolve), so a same-tick double-press re-fires the activation over
    // the whole await window (double resource spend + double activeBuffs write
    // + double log rows). State drives both footer faces' disabled + the
    // committed note; the ref guards same-tick re-entry. Release assessment
    // (#519 discipline — THE catch-release member of this batch): the
    // try/catch → setError face IS the retry face (the error paragraph + the
    // still-live selection), so the #510-#512 law makes it concrete — a
    // REJECTED dispatch RELEASES the latch (the failed dispatch committed
    // nothing, so the retained selection retries instead of wedging behind the
    // committed face). A RESOLVED dispatch HOLDS: the result view replaces the
    // chooser on settle (terminal), and a description-less resolve (the latent
    // teleport follow-up arm — no data row authors one — or a synthetic null)
    // leaves the chooser COMMITTED-INERT; the catch leg is the only release
    // path.
    const [dispatched, setDispatched] = useState(false);
    const dispatchedRef = useRef(false);
    // Entrance focus + stranded-close restore (backlog 2026-11-17 sp-overlay adoption).
    const overlayRef = useRef(null);
    useOverlayEntranceFocus(overlayRef);

    const options = action.automation?.options || [];

    const handleApply = async () => {
        if (!selected || dispatchedRef.current) return;
        dispatchedRef.current = true;
        setDispatched(true);
        try {
            const res = await applyStanceOption(action, playerStats, campaignName, selected);
            setResult(res);
            setApplied(true);
        } catch (e) {
            // Catch release (#510 idiom): nothing committed — the retained
            // selection retries, never a dead-end committed footer.
            dispatchedRef.current = false;
            setDispatched(false);
            console.error(`${action.name} failed`, e);
            setError(`Failed to apply ${action.name}: ${e.message}`);
        }
    };

    if (applied && result?.payload?.description) {
        return (
            <div className="sp-overlay" ref={overlayRef}>
                <div className="sp-modal">
                    <div className="sp-header">
                        <i className="fa-solid fa-paw"></i> {action.name}
                    </div>
                    {/* JSX text render — description carries no markup: built by
                        combatStanceHandler.js buildStanceDescription (:148-162) /
                        describeChosenOption (:476-487) + the static
                        STANCE_OPTION_DESCRIPTIONS map — option name + numeric
                        speed/teleport/rage values. No host-lane wrapper synthesizes
                        markup around this description (CharActionModals.jsx:539 mount
                        is plain prop-forward). Never dangerouslySetInnerHTML —
                        PLAIN-ESCAPE shape (Wave D2 #39). */}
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
                    <i className="fa-solid fa-paw"></i> {action.name}
                </div>
                <div className="sp-body">
                    {error && <p>{error}</p>}
                    <p>Choose {action.name === 'Rage' ? 'a primal aspect of your Rage' : 'an elemental movement type'}:</p>
                    <div className="combat-stance-options">
                        {options.map((opt, i) => {
                            const effects = stanceEffects(opt);
                            const isSelected = selected === opt.name;
                            return (
                                <label
                                    key={i}
                                    className="combat-stance-option"
                                    /* background/border are dynamic (derived from isSelected state) — dynamic-data exception, stays inline */
                                    style={{
                                        background: isSelected ? 'rgba(255,255,255,0.15)' : 'transparent',
                                        border: isSelected ? '1px solid var(--color-link)' : '1px solid transparent',
                                    }}
                                >
                                    <input
                                        type="radio"
                                        name="stanceOption"
                                        checked={isSelected}
                                        onChange={() => setSelected(opt.name)}
                                        className="combat-stance-input"
                                    />
                                    <strong>{opt.name}</strong>
                                    {effects.length > 0 && <span className="combat-stance-desc">— {effects.join(', ')}</span>}
                                </label>
                            );
                        })}
                    </div>
                    {/* Family committed-note (generic face): the committed
                        dispatch is why both footer faces are inert — until a
                        reject releases it (the catch leg). */}
                    {dispatched && (
                        <p className="sp-note">
                            Effects are being applied — this choice is already committed.
                        </p>
                    )}
                </div>
                <div className="sp-actions">
                    <button className="sp-roll-btn" onClick={handleApply} disabled={!selected || dispatched}>
                        <i className={`fa-solid ${action.name === 'Rage' ? 'fa-paw' : 'fa-wind'}`}></i> {action.name === 'Rage' ? 'Activate Rage' : 'Activate ' + action.name}
                    </button>
                    <button className="sp-dismiss-btn" onClick={onClose} disabled={dispatched}>Cancel</button>
                </div>
            </div>
        </div>
    );
}

export default CombatStanceModal;
