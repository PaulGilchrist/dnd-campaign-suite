import { useRef, useState } from 'react';
import './SavantModal.css';

function SavantModal({ payload, onConfirm, onClose }) {
    const { school, spellOptions, selectedSpells } = payload;
    const [selected1, setSelected1] = useState(selectedSpells?.[0] || '');
    const [selected2, setSelected2] = useState(selectedSpells?.[1] || '');
    // Committed latch (ShieldBashChoiceModal fixpass#481 family idiom —
    // fixpass#521 A7 arcane wizard-spell trio, held-latch shape per #511/#519):
    // BOTH dispatch paths (Confirm Selection / Clear Selection) dispatch
    // onConfirm, whose host (CharSpecialActions useWizardSpellConfirms →
    // handleSavantConfirm) awaits onSavantSelected BEHIND the prop and THEN
    // unmounts this modal — the await window leaves the modal mounted and
    // unlatched, so a same-tick double-press would double-dispatch the
    // selection write. State drives both buttons' disabled faces; the ref
    // guards same-tick re-entry. The latch HOLDS on BOTH paths: fire-and-forget
    // dispatch, and the host await cannot reject (onSavantSelected's only await
    // is setRuntimeValue — a sync mirror write whose every network leg is
    // .catch'd; validation legs return popups synchronously) — no settle this
    // modal could observe to release against (contrast BastionOfLawModal's
    // catch-release). No host-advance reset: the host unmounts this modal,
    // never re-renders it in place (contrast the flurry queue's latchTargetRef,
    // OpenHandTechniqueModal fixpass#492).
    const [dispatched, setDispatched] = useState(false);
    const dispatchedRef = useRef(false);

    const handleConfirm = () => {
        if (dispatchedRef.current) return;
        dispatchedRef.current = true;
        setDispatched(true);
        onConfirm(selected1, selected2);
    };

    const handleClear = () => {
        if (dispatchedRef.current) return;
        dispatchedRef.current = true;
        setDispatched(true);
        onConfirm(null, null);
    };

    return (
        <div className="popup-overlay" data-testid={`${school.toLowerCase()}-savant-modal`} role="presentation" onClick={(e) => {
            if (e.target.closest('.popup-modal')) return;
            onClose?.();
        }}>
            <div className="popup-modal">
                <div className="savant-body">
                    <h3 className="savant-title">{school} Savant</h3>
                    <p>Choose two Wizard spells from the {school} school (no higher than level 2), add to spellbook for free. These are always prepared.</p>
                    {selectedSpells?.length > 0 && (
                        <p className="savant-current">
                            Current: {selectedSpells.map((s, i) => (
                                <span key={s}>{i > 0 && <span> and </span>}<b>{s}</b></span>
                            ))}
                        </p>
                    )}
                    <div className="savant-group">
                        <label className="savant-label">{school} spell 1:</label>
                        <select
                            className="char-btn ct-btn savant-select"
                            value={selected1}
                            onChange={e => setSelected1(e.target.value)}
                        >
                            <option value="">-- Select a {school} spell (level 2 or lower) --</option>
                            {spellOptions.map(s => (
                                <option key={s} value={s}>{s}</option>
                            ))}
                        </select>
                    </div>
                    <div className="savant-group-last">
                        <label className="savant-label">{school} spell 2:</label>
                        <select
                            className="char-btn ct-btn savant-select"
                            value={selected2}
                            onChange={e => setSelected2(e.target.value)}
                        >
                            <option value="">-- Select a {school} spell (level 2 or lower) --</option>
                            {spellOptions.map(s => (
                                <option key={s} value={s}>{s}</option>
                            ))}
                        </select>
                    </div>
                    <button
                        className="char-btn ct-btn ct-btn-primary savant-confirm-btn"
                        onClick={handleConfirm}
                        disabled={!selected1 || !selected2 || selected1 === selected2 || dispatched}
                    >
                        Confirm Selection
                    </button>
                    {selectedSpells?.length > 0 && (
                        <button
                            className="char-btn ct-btn savant-clear-btn"
                            onClick={handleClear}
                            disabled={dispatched}
                        >
                            Clear Selection
                        </button>
                    )}
                    {/* Family committed-note (generic face — the non-CS copy
                        rides): the committed dispatch on either path is why
                        both button faces are inert. */}
                    {dispatched && (
                        <p className="sp-note">
                            Effects are being applied — this choice is already committed.
                        </p>
                    )}
                </div>
            </div>
        </div>
    );
}

export default SavantModal;
