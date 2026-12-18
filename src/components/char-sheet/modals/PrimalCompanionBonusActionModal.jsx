import { useRef, useState } from 'react';
import { applyBonusActionCommand } from '../../../services/automation/handlers/class-ranger/primalCompanionHandler.js';
import '../CharSheet.css';
import './PrimalCompanionBonusActionModal.css';
import { useOverlayEntranceFocus } from '../../../hooks/ui/useOverlayEntranceFocus.js';

const BONUS_ACTION_COMMANDS = [
    { name: 'Dash', description: 'Double movement speed this turn' },
    { name: 'Disengage', description: 'Movement doesn\'t trigger opportunity attacks' },
    { name: 'Dodge', description: 'Attackers have disadvantage against the companion' },
    { name: 'Help', description: 'Next ally attack against a target has advantage' },
];

function PrimalCompanionBonusActionModal({ action, playerStats, campaignName, companionType, onClose }) {
    const [selected, setSelected] = useState(null);
    const [useForceDamage, setUseForceDamage] = useState(false);
    const [applied, setApplied] = useState(false);
    const [result, setResult] = useState(null);
    // Committed latch (ShieldBashChoiceModal fixpass#481 family idiom —
    // fixpass#551 B4-FAMILY SELF-APPLY FLEET, SUB-BATCH A): handleApply
    // awaits applyBonusActionCommand INLINE (self-apply; the result face swaps
    // the view only post-resolve), so a same-tick double-press re-fires the
    // command over the whole await window: a DUPLICATE automation log row for
    // the same commanded bonus action (the command itself is GM-adjudicated
    // flavor text — the row is the commit). State drives both footer faces'
    // disabled + the committed note; the ref guards same-tick re-entry.
    // Release assessment (#519 discipline): applyBonusActionCommand cannot
    // reject on production props (sync reads + the single .catch'd addEntry
    // leg) and NO retry face exists (no setError) → HOLDS; the result view
    // replaces the chooser on settle (terminal) and the host
    // (CharActionModals.SecondaryModals) unmounts only via onClose.
    const [dispatched, setDispatched] = useState(false);
    const dispatchedRef = useRef(false);
    // Entrance focus + stranded-close restore (backlog 2026-11-17 sp-overlay adoption).
    const overlayRef = useRef(null);
    useOverlayEntranceFocus(overlayRef);

    const canUseForceDamage = action.automation?.forceDamageOption;

    const handleApply = async () => {
        if (!selected || dispatchedRef.current) return;
        dispatchedRef.current = true;
        setDispatched(true);
        const res = await applyBonusActionCommand(action, playerStats, campaignName, selected, useForceDamage);
        setResult(res);
        setApplied(true);
    };

    if (applied && result) {
        return (
            <div className="sp-overlay" ref={overlayRef}>
                <div className="sp-modal">
                    <div className="sp-header">
                        <i className="fa-solid fa-hands"></i> {action.name}
                    </div>
                    {/* JSX text render — description carries no markup: built by
                        primalCompanionHandler.js applyBonusActionCommand (action
                        name + companion type + command, rules-data derived).
                        Never dangerouslySetInnerHTML — PLAIN-ESCAPE shape
                        (Wave D1 #30). */}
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
                    <i className="fa-solid fa-hands"></i> {action.name}
                </div>
                <div className="sp-body">
                    <p>Command your <b>{companionType}</b> to take a Bonus Action:</p>
                    <div className="primal-companion-bonus-commands">
                        {BONUS_ACTION_COMMANDS.map((cmd, i) => {
                            const isSelected = selected === cmd.name;
                            return (
                                <label
                                    key={i}
                                    className="primal-companion-bonus-option"
                                    /* background/border are dynamic (derived from isSelected state) — dynamic-data exception, stays inline */
                                    style={{
                                        background: isSelected ? 'rgba(255,255,255,0.15)' : 'transparent',
                                        border: isSelected ? '1px solid var(--color-link)' : '1px solid transparent',
                                    }}
                                >
                                    <input
                                        type="radio"
                                        name="primalCompanionBonusAction"
                                        checked={isSelected}
                                        onChange={() => setSelected(cmd.name)}
                                        className="primal-companion-bonus-input"
                                    />
                                    <strong>{cmd.name}</strong>
                                    <span className="primal-companion-bonus-desc">— {cmd.description}</span>
                                </label>
                            );
                        })}
                    </div>
                    {canUseForceDamage && (
                        <div className="primal-companion-bonus-force">
                            <label className="primal-companion-bonus-force-label">
                                <input
                                    type="checkbox"
                                    checked={useForceDamage}
                                    onChange={() => setUseForceDamage(!useForceDamage)}
                                    className="primal-companion-bonus-input"
                                />
                                <span>Deal Force damage instead of normal damage type</span>
                            </label>
                        </div>
                    )}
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
                        <i className="fa-solid fa-hands"></i> Command Companion
                    </button>
                    <button className="sp-dismiss-btn" onClick={onClose} disabled={dispatched}>Cancel</button>
                </div>
            </div>
        </div>
    );
}

export default PrimalCompanionBonusActionModal;
