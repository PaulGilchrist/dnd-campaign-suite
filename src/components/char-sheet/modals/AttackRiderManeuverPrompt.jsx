import { useRef, useState } from 'react';
import { useOverlayEntranceFocus } from '../../../hooks/ui/useOverlayEntranceFocus.js';
import './AttackRiderManeuverPrompt.css';

function AttackRiderManeuverPrompt({ maneuvers, attack, popupHtml, onUse, onSkip, isMiss }) {
    const [selected, setSelected] = useState(null);
    const [applied, setApplied] = useState(false);
    const [result, setResult] = useState(null);
    // Entrance focus + stranded-close restore (backlog 2026-11-17 sp-overlay adoption).
    const overlayRef = useRef(null);
    useOverlayEntranceFocus(overlayRef);

    const selectedManeuver = maneuvers.find(m => m.name === selected);

    const handleUse = async () => {
        if (!selected) return;
        const res = await onUse(selectedManeuver, attack, popupHtml);
        // MN-018: a modal chooser (Sweeping Attack secondary-target picker) is
        // rendered elsewhere — do NOT fall into the generic "applied" popup here.
        if (res?.chooserOpened) return;
        setResult(res);
        setApplied(true);
    };

    if (applied && result) {
        if (result.isMissResult) {
            return (
                <div className="sp-overlay" ref={overlayRef}>
                    <div className="sp-modal">
                        <div className="sp-header">
                            <i className="fa-solid fa-bolt"></i> Precision Attack
                        </div>
                        {/* JSX text render — the precision-miss lane's dieDesc is
                            PLAIN numeric-only prose (handlePrecisionAttackMiss);
                            zero intentional markup. Never dangerouslySetInnerHTML
                            (injection-audit Wave C #21, PLAIN-ESCAPE class —
                            shape-uniform with the #22 payload face;
                            HurlThroughHell/Clairvoyant precedent shape). */}
                        <div className="sp-body">{result.description}</div>
                        <div className="sp-actions">
                            <button className="sp-roll-btn" onClick={onSkip}>Done</button>
                        </div>
                    </div>
                </div>
            );
        }
        if (result.payload) {
            return (
                <div className="sp-overlay" ref={overlayRef}>
                    <div className="sp-modal">
                        <div className="sp-header">
                            <i className="fa-solid fa-bolt"></i> {result.payload.name || 'Maneuver'}
                        </div>
                        {/* JSX text render — executeAttackRider.js builds PLAIN
                            prose (maneuver name, die description, target/ally
                            names, save outcome); zero intentional markup — the
                            markup-bearing executeActionManeuvers templates ride
                            OTHER lanes, never this sink (§4.1 supplier net).
                            Never dangerouslySetInnerHTML: targetName/allyName
                            are GM-authored-data (injection-audit Wave C #22,
                            PLAIN-ESCAPE class — HurlThroughHell/Clairvoyant
                            precedent shape). */}
                        <div className="sp-body">{result.payload.description}</div>
                        <div className="sp-actions">
                            <button className="sp-roll-btn" onClick={onSkip}>Done</button>
                        </div>
                    </div>
                </div>
            );
        }
        return (
            <div className="sp-overlay" ref={overlayRef}>
                <div className="sp-modal">
                    <div className="sp-header">
                        <i className="fa-solid fa-bolt"></i> Maneuver Applied
                    </div>
                    <div className="sp-body">
                        <p>Maneuver applied. Proceed with damage.</p>
                    </div>
                    <div className="sp-actions">
                        <button className="sp-roll-btn" onClick={onSkip}>Done</button>
                    </div>
                </div>
            </div>
        );
    }

    const headerText = isMiss
        ? 'Battle Master — Precision Attack'
        : 'Battle Master — Attack Rider Maneuver';

    const bodyText = isMiss
        ? 'The attack missed. Choose a maneuver to attempt to turn the miss into a hit:'
        : 'Choose an attack rider maneuver to use on this hit:';

    return (
        <div className="sp-overlay" ref={overlayRef}>
            <div className="sp-modal">
                <div className="sp-header">
                    <i className="fa-solid fa-bolt"></i> {headerText}
                </div>
                <div className="sp-body">
                    <p>{bodyText}</p>
                    <div className="attack-rider-maneuver-options">
                        {maneuvers.map((m, i) => {
                            const isSelected = selected === m.name;
                            return (
                                <label
                                    key={i}
                                    className="attack-rider-maneuver-option"
                                    style={{
                                        background: isSelected ? 'rgba(255,255,255,0.12)' : 'transparent',
                                        border: isSelected ? '1px solid var(--color-link)' : '1px solid transparent',
                                    }}
                                >
                                    <input
                                        type="radio"
                                        name="attackRiderManeuver"
                                        checked={isSelected}
                                        onChange={() => setSelected(m.name)}
                                        className="attack-rider-maneuver-input"
                                    />
                                    <strong>{m.name}</strong>
                                    {m.effect === 'attack_roll_bonus' && <span className="attack-rider-maneuver-hint">— adds superiority die to attack roll</span>}
                                    {m.damageBonus && <span className="attack-rider-maneuver-hint">— adds superiority die to damage</span>}
                                    {m.saveType && <span className="attack-rider-maneuver-hint">— {m.saveType} save</span>}
                                </label>
                            );
                        })}
                    </div>
                </div>
                <div className="sp-actions">
                    <button className="sp-roll-btn" onClick={handleUse} disabled={!selected}>
                        <i className="fa-solid fa-bolt"></i> Use Maneuver
                    </button>
                    <button className="sp-dismiss-btn" onClick={onSkip}>Skip</button>
                </div>
            </div>
        </div>
    );
}

export default AttackRiderManeuverPrompt;
