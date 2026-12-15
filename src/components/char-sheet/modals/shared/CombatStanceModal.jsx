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
    // Entrance focus + stranded-close restore (backlog 2026-11-17 sp-overlay adoption).
    const overlayRef = useRef(null);
    useOverlayEntranceFocus(overlayRef);

    const options = action.automation?.options || [];

    const handleApply = async () => {
        if (!selected) return;
        try {
            const res = await applyStanceOption(action, playerStats, campaignName, selected);
            setResult(res);
            setApplied(true);
        } catch (e) {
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
                </div>
                <div className="sp-actions">
                    <button className="sp-roll-btn" onClick={handleApply} disabled={!selected}>
                        <i className={`fa-solid ${action.name === 'Rage' ? 'fa-paw' : 'fa-wind'}`}></i> {action.name === 'Rage' ? 'Activate Rage' : 'Activate ' + action.name}
                    </button>
                    <button className="sp-dismiss-btn" onClick={onClose}>Cancel</button>
                </div>
            </div>
        </div>
    );
}

export default CombatStanceModal;
