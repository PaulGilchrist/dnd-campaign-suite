import { useRef, useState } from 'react';
import './SpellMasteryModal.css';

function SpellMasteryModal({ payload, onConfirm, onClose }) {
    const { level1Options, level2Options, currentLevel1, currentLevel2 } = payload;
    const hasSelection = currentLevel1 && currentLevel2;
    const [selectedLevel1, setSelectedLevel1] = useState(currentLevel1 || '');
    const [selectedLevel2, setSelectedLevel2] = useState(currentLevel2 || '');
    // Committed latch (ShieldBashChoiceModal fixpass#481 family idiom —
    // fixpass#521 A7 arcane wizard-spell trio, held-latch shape per #511/#519):
    // BOTH dispatch paths (Confirm Selection / Clear Selection) dispatch
    // onConfirm, whose host (CharSpecialActions useWizardSpellConfirms →
    // handleSpellMasteryConfirm) awaits onSpellMasterySelected BEHIND the prop
    // and THEN unmounts this modal — the await window leaves the modal mounted
    // and unlatched, so a same-tick double-press would double-dispatch the
    // selection write. State drives both buttons' disabled faces; the ref
    // guards same-tick re-entry. The latch HOLDS on BOTH paths: fire-and-forget
    // dispatch, and the host await cannot reject (onSpellMasterySelected's only
    // awaits are setRuntimeValue — a sync mirror write whose every network leg
    // is .catch'd; validation legs return popups synchronously) — no settle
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
        if (!selectedLevel1 && !selectedLevel2) {
            onConfirm(null, null);
        } else {
            onConfirm(selectedLevel1, selectedLevel2);
        }
    };

    const handleClear = () => {
        if (dispatchedRef.current) return;
        dispatchedRef.current = true;
        setDispatched(true);
        onConfirm(null, null);
    };

    return (
        <div className="popup-overlay" data-testid="spell-mastery-modal" role="presentation" onClick={(e) => {
            if (e.target.closest('.popup-modal')) return;
            onClose?.();
        }}>
            <div className="popup-modal">
                <div className="spell-mastery-body">
                    <h3 className="spell-mastery-title">Spell Mastery</h3>
                    <p>Choose a level 1 and a level 2 spell from your spellbook with casting time of an action. You can cast them at will at their lowest level without expending a spell slot.</p>
                    {hasSelection && <p className="spell-mastery-current">Current: Level 1 - <b>{currentLevel1}</b>, Level 2 - <b>{currentLevel2}</b></p>}
                    <div className="spell-mastery-group">
                        <label className="spell-mastery-label">Level 1 spell:</label>
                        <select
                            className="char-btn ct-btn spell-mastery-select"
                            value={selectedLevel1}
                            onChange={e => setSelectedLevel1(e.target.value)}
                        >
                            <option value="">-- Select a level 1 spell --</option>
                            {level1Options.map(s => (
                                <option key={s} value={s}>{s}</option>
                            ))}
                        </select>
                    </div>
                    <div className="spell-mastery-group-last">
                        <label className="spell-mastery-label">Level 2 spell:</label>
                        <select
                            className="char-btn ct-btn spell-mastery-select"
                            value={selectedLevel2}
                            onChange={e => setSelectedLevel2(e.target.value)}
                        >
                            <option value="">-- Select a level 2 spell --</option>
                            {level2Options.map(s => (
                                <option key={s} value={s}>{s}</option>
                            ))}
                        </select>
                    </div>
                    <button
                        className="char-btn ct-btn ct-btn-primary spell-mastery-confirm-btn"
                        onClick={handleConfirm}
                        disabled={
                            (!selectedLevel1 && !selectedLevel2) ||
                            !selectedLevel1 ||
                            !selectedLevel2 ||
                            selectedLevel1 === selectedLevel2 ||
                            dispatched
                        }
                    >
                        Confirm Selection
                    </button>
                    {hasSelection && (
                        <button
                            className="char-btn ct-btn spell-mastery-clear-btn"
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

export default SpellMasteryModal;
