import { useRef, useState } from 'react';
import { confirmPrimalCompanionSummon } from '../../../services/automation/handlers/class-ranger/primalCompanionHandler.js';
import { useOverlayEntranceFocus } from '../../../hooks/ui/useOverlayEntranceFocus.js';
import './PrimalCompanionSummonModal.css';

export default function PrimalCompanionSummonModal({ action, playerStats, campaignName, onClose }) {
    const [selectedType, setSelectedType] = useState(null);
    const [applied, setApplied] = useState(false);
    const [result, setResult] = useState(null);
    // Committed latch (ShieldBashChoiceModal fixpass#481 family idiom —
    // fixpass#551 B4-FAMILY SELF-APPLY FLEET, SUB-BATCH A): handleConfirm
    // awaits confirmPrimalCompanionSummon INLINE (self-apply; the result face
    // swaps the view only post-resolve), so a same-tick double-press re-fires
    // the summon over the whole await window: the creature push + sort +
    // storage.set re-run against the sync-mirror summary — a SECOND Primal
    // Companion row on the board (the unconditional creatures.push duplicates
    // the same-named companion; the targetEffects dedupe does not guard the
    // creatures array). State drives both footer faces' disabled + the
    // committed note; the ref guards same-tick re-entry. Release assessment
    // (#519 discipline): confirmPrimalCompanionSummon cannot reject on
    // production props (the internally-caught loadMonsters → [], the sync
    // storage.set/writeTargetEffectsBucket, the sync setRuntimeValue mirrors,
    // the .catch'd addEntry) and NO retry face exists (no setError) → HOLDS;
    // the result view replaces the chooser on settle (terminal) and the host
    // (CharActionModals.SecondaryModals) unmounts only via onClose.
    const [dispatched, setDispatched] = useState(false);
    const dispatchedRef = useRef(false);
    // Entrance focus + stranded-close restore (backlog 2026-11-17 sp-overlay adoption).
    const overlayRef = useRef(null);
    useOverlayEntranceFocus(overlayRef);

    const companionTypes = action?.automation?.companionTypes || [];

    const handleConfirm = async () => {
        if (!selectedType || dispatchedRef.current) return;
        dispatchedRef.current = true;
        setDispatched(true);
        const res = await confirmPrimalCompanionSummon(action, playerStats, campaignName, selectedType);
        setResult(res);
        setApplied(true);
    };

    if (applied && result) {
        return (
            <div className="sp-overlay" ref={overlayRef}>
                <div className="sp-modal">
                    <div className="sp-header">
                        <i className="fa-solid fa-paw"></i> {action.name}
                    </div>
                    <div className="sp-body">
                        {/* JSX text render — description carries no markup: built by
                            primalCompanionHandler.js confirmPrimalCompanionSummon
                            (caster name + companion type, rules-data derived).
                            Never dangerouslySetInnerHTML — PLAIN-ESCAPE shape
                            (Wave D1 #27). */}
                        {result.payload.description}
                    </div>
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
                    <i className="fa-solid fa-paw"></i> Primal Companion
                </div>
                <div className="sp-body">
                    <p>Choose a primal beast to bond with:</p>
                    <div className="primal-companion-options">
                        {companionTypes.map((ct, idx) => {
                            // Omit any stat absent from the row instead of rendering "AC undefined"
                            // (ledger :194; disk BY-name rows Beast of the Land/Sea/Sky all supply both).
                            const statBits = [];
                            if (ct.acFormula) statBits.push(`AC ${ct.acFormula}`);
                            if (ct.hpBase !== undefined) statBits.push(`HP ${ct.hpBase}+${ct.hpPerLevel}xRanger level`);
                            return (
                            <label key={idx} className="primal-companion-option" style={{
                                border: selectedType === ct.name ? '1px solid #4a9eff' : '1px solid transparent',
                                background: selectedType === ct.name ? 'rgba(74, 158, 255, 0.1)' : 'transparent',
                            }}>
                                <input
                                    type="radio"
                                    name="primalCompanion"
                                    value={ct.name}
                                    checked={selectedType === ct.name}
                                    onChange={() => setSelectedType(ct.name)}
                                    className="primal-companion-option-input"
                                />
                                <strong>{ct.name}</strong> ({ct.size})
                                <div className="primal-companion-option-stats">
                                    {statBits.join(', ')}
                                    {ct.speed && <><br/>Speed: {ct.speed}{ct.specialSpeed ? `, ${ct.specialSpeed}` : ''}</>}
                                    {ct.attacks && ct.attacks.length > 0 && (
                                        <><br/>{ct.attacks[0].name}: {ct.attacks[0].damageDice}{ct.attacks[0].damageFlat} {ct.attacks[0].damageType}</>
                                    )}
                                </div>
                            </label>
                            );
                        })}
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
                    <button className="sp-roll-btn" onClick={handleConfirm} disabled={!selectedType || dispatched} type="button" style={{ opacity: !selectedType ? 0.5 : 1 }}>
                        <i className="fa-solid fa-paw"></i> Summon Primal Companion
                    </button>
                    <button className="sp-dismiss-btn" onClick={onClose} type="button" disabled={dispatched}>Cancel</button>
                </div>
            </div>
        </div>
    );
}
