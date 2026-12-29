import { useRef, useState } from 'react';
import './SignatureSpellsModal.css';

function SignatureSpellsModal({ payload, onConfirm, onClose }) {
    const { level3Options, selectedSpells } = payload;
    const [selected1, setSelected1] = useState(selectedSpells?.[0] || '');
    const [selected2, setSelected2] = useState(selectedSpells?.[1] || '');
    // Committed latch (ShieldBashChoiceModal fixpass#481 family idiom —
    // fixpass#521 A7 arcane wizard-spell trio, held-latch shape per #511/#519):
    // BOTH dispatch paths (Confirm Selection / Clear Selection) dispatch
    // onConfirm, whose host (CharSpecialActions useWizardSpellConfirms →
    // handleSignatureSpellsConfirm) awaits onSignatureSpellsSelected BEHIND the
    // prop and THEN unmounts this modal — the await window leaves the modal
    // mounted and unlatched, so a same-tick double-press would double-dispatch
    // the selection write. State drives both buttons' disabled faces; the ref
    // guards same-tick re-entry. The latch HOLDS on BOTH paths: fire-and-forget
    // dispatch, and the host await cannot reject (onSignatureSpellsSelected's
    // only await is setRuntimeValue — a sync mirror write whose every network
    // leg is .catch'd; validation legs return popups synchronously) — no settle
    // this modal could observe to release against (contrast BastionOfLawModal's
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
        <div className="popup-overlay" data-testid="signature-spells-modal" role="presentation" onClick={(e) => {
            if (e.target.closest('.popup-modal')) return;
            onClose?.();
        }}>
            <div className="popup-modal">
                <div className="signature-spells-body">
                    <h3 className="signature-spells-title">Signature Spells</h3>
                    <p>Choose two level 3 spells in your spellbook as your signature spells. You always have these spells prepared, and you can cast each of them once at level 3 without expending a spell slot. Recharges on a Short or Long Rest.</p>
                    {selectedSpells?.length > 0 && <p className="signature-spells-current">Current: <b>{selectedSpells[0]}</b> and <b>{selectedSpells[1]}</b></p>}
                    <div className="signature-spells-group">
                        <label className="signature-spells-label">Signature spell 1:</label>
                        <select
                            className="char-btn ct-btn signature-spells-select"
                            value={selected1}
                            onChange={e => setSelected1(e.target.value)}
                        >
                            <option value="">-- Select a level 3 spell --</option>
                            {level3Options.map(s => (
                                <option key={s} value={s}>{s}</option>
                            ))}
                        </select>
                    </div>
                    <div className="signature-spells-group-last">
                        <label className="signature-spells-label">Signature spell 2:</label>
                        <select
                            className="char-btn ct-btn signature-spells-select"
                            value={selected2}
                            onChange={e => setSelected2(e.target.value)}
                        >
                            <option value="">-- Select a level 3 spell --</option>
                            {level3Options.map(s => (
                                <option key={s} value={s}>{s}</option>
                            ))}
                        </select>
                    </div>
                    <button
                        className="char-btn ct-btn ct-btn-primary signature-spells-confirm-btn"
                        onClick={handleConfirm}
                        disabled={!selected1 || !selected2 || selected1 === selected2 || dispatched}
                    >
                        Confirm Selection
                    </button>
                    {selectedSpells?.length > 0 && (
                        <button
                            className="char-btn ct-btn signature-spells-clear-btn"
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

export default SignatureSpellsModal;
