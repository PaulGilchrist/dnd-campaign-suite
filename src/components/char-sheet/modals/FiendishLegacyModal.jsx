import { useRef, useState } from 'react';
import { confirmFiendishLegacy, LEGACY_SPELLCASTING_ABILITIES } from '../../../services/automation/handlers/class-other/fiendishLegacyHandler.js';
import '../CharSheet.css';
import { useOverlayEntranceFocus } from '../../../hooks/ui/useOverlayEntranceFocus.js';

const FIENDISH_LEGACIES = [
    { name: 'Abyssal', description: 'Resistance to Poison damage + Poison Spray cantrip. Level 3: Ray of Sickness. Level 5: Hold Person.', icon: 'fa-dragon' },
    { name: 'Chthonic', description: 'Resistance to Necrotic damage + Chill Touch cantrip. Level 3: False Life. Level 5: Ray of Enfeeblement.', icon: 'fa-ghost' },
    { name: 'Infernal', description: 'Resistance to Fire damage + Fire Bolt cantrip. Level 3: Hellish Rebuke. Level 5: Darkness.', icon: 'fa-fire' },
];

// S56 drift guard (fixpass #1175): the ability radio vocabulary IS the
// handler's exported LEGACY_SPELLCASTING_ABILITIES (fiendishLegacyHandler.js —
// the wizard's single source, #1124/B1), IMPORTED — never a hand-copied
// second list, so this modal can never offer a vocabulary ≠ validation's set.
// 2024 PHB Fiendish Legacy: "Intelligence, Wisdom, or Charisma is your
// spellcasting ability for the spells you cast with this trait (choose the
// ability when you select the legacy)." The ability is the player's choice,
// never a per-legacy constant.

function FiendishLegacyModal({ action: _action, playerStats, campaignName, onClose }) {
    const [selected, setSelected] = useState(null);
    const [ability, setAbility] = useState(null);
    const [applied, setApplied] = useState(false);
    const [result, setResult] = useState(null);
    const [error, setError] = useState(null);
    // Committed latch (ShieldBashChoiceModal fixpass#481 family idiom —
    // fixpass#551 B4-FAMILY SELF-APPLY FLEET): handleApply awaits
    // confirmFiendishLegacy INLINE (self-apply; the result face swaps the view
    // only post-resolve), so a same-tick double-press re-fires the stamp over
    // the whole await window (double merged runtime write). State drives both
    // footer faces' disabled + the committed note; the ref guards same-tick
    // re-entry. Release assessment (#519 discipline — THE catch-release member
    // of this fleet): the try/catch → setError face IS the retry face (the
    // error paragraph + the still-live selection), so the #510-#512 law makes
    // it concrete — a REJECTED dispatch RELEASES the latch (the failed dispatch
    // committed nothing, so the retained selection retries instead of wedging
    // behind the committed face). A resolved dispatch HOLDS: the result view
    // replaces the chooser (terminal) and the hosts (LegacyLineageModals /
    // CharSpecialActionsModals) unmount only via onClose. confirmFiendishLegacy
    // itself cannot reject on production props (the merged setRuntimeObject is
    // a sync mirror write) — the catch leg is the law's guard, not a live path.
    const [dispatched, setDispatched] = useState(false);
    const dispatchedRef = useRef(false);
    // Entrance focus + stranded-close restore (backlog 2026-11-17 sp-overlay adoption).
    const overlayRef = useRef(null);
    useOverlayEntranceFocus(overlayRef);

    const handleApply = async () => {
        if (!selected || !ability || dispatchedRef.current) return;
        dispatchedRef.current = true;
        setDispatched(true);
        try {
            const res = await confirmFiendishLegacy(playerStats, selected, ability, campaignName);
            setResult(res);
            setApplied(true);
        } catch (e) {
            // Catch release (#510 idiom): nothing committed — the retained
            // selection retries, never a dead-end committed footer.
            dispatchedRef.current = false;
            setDispatched(false);
            console.error('Fiendish Legacy failed', e);
            setError(`Failed to select legacy: ${e.message}`);
        }
    };

    if (applied && result) {
        return (
            <div className="sp-overlay" ref={overlayRef}>
                <div className="sp-modal">
                    <div className="sp-header">
                        <i className="fa-solid fa-dragon"></i> Fiendish Legacy
                    </div>
                    {/* JSX text render — description carries no markup: built by
                        fiendishLegacyHandler.js confirmFiendishLegacy and the
                        handle() already-selected leg — legacy name +
                        spellcasting ability, rules-data derived. Never
                        dangerouslySetInnerHTML — PLAIN-ESCAPE shape (Wave D2 #34). */}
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
                    <i className="fa-solid fa-dragon"></i> Fiendish Legacy
                </div>
                <div className="sp-body">
                    {error && <p>{error}</p>}
                    <p>Choose a fiendish legacy (this determines your granted spells) and the spellcasting ability for those spells — Intelligence, Wisdom, or Charisma, chosen when you select the legacy:</p>
                    <div style={{ textAlign: 'left', marginTop: '12px' }}>
                        {FIENDISH_LEGACIES.map((opt, i) => {
                            const isSelected = selected === opt.name;
                            return (
                                <label key={i} style={{ display: 'block', padding: '8px 12px', margin: '4px 0', borderRadius: '6px', cursor: 'pointer', background: isSelected ? 'rgba(255,255,255,0.15)' : 'transparent', border: isSelected ? '1px solid var(--color-link)' : '1px solid transparent' }}>
                                    <input
                                        type="radio"
                                        name="fiendishLegacyOption"
                                        checked={isSelected}
                                        onChange={() => setSelected(opt.name)}
                                        style={{ marginRight: '8px' }}
                                    />
                                    <strong><i className={`fa-solid ${opt.icon}`}></i> {opt.name}</strong>
                                    <span style={{ opacity: 0.8, marginLeft: '8px' }}>— {opt.description}</span>
                                </label>
                            );
                        })}
                    </div>
                    <p style={{ textAlign: 'left', marginTop: '12px' }}>Spellcasting ability:</p>
                    <div style={{ textAlign: 'left' }}>
                        {LEGACY_SPELLCASTING_ABILITIES.map((abilityName) => {
                            const isAbilitySelected = ability === abilityName;
                            return (
                                <label key={abilityName} style={{ display: 'block', padding: '8px 12px', margin: '4px 0', borderRadius: '6px', cursor: 'pointer', background: isAbilitySelected ? 'rgba(255,255,255,0.15)' : 'transparent', border: isAbilitySelected ? '1px solid var(--color-link)' : '1px solid transparent' }}>
                                    <input
                                        type="radio"
                                        name="fiendishLegacyAbility"
                                        checked={isAbilitySelected}
                                        onChange={() => setAbility(abilityName)}
                                        style={{ marginRight: '8px' }}
                                    />
                                    <strong>{abilityName}</strong>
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
                    <button className="sp-roll-btn" onClick={handleApply} disabled={!selected || !ability || dispatched}>
                        <i className="fa-solid fa-dragon"></i> Select Legacy
                    </button>
                    <button className="sp-dismiss-btn" onClick={onClose} disabled={dispatched}>Cancel</button>
                </div>
            </div>
        </div>
    );
}

export default FiendishLegacyModal;
