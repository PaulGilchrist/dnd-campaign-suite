import React, { useCallback, useRef, useState } from 'react'
import SecondaryTargetModal from './SecondaryTargetModal.jsx'
import '../../CharSheet.css'

// In-sheet corpse chooser for Hand of Ultimate Mercy (backlog 2026-11-14 NP:
// "HoUoM has no in-sheet target chooser"). NOT a new modal family — this is the
// exact HandOfHealingPickerStage chrome (HandOfHealingModal.jsx): the borrowed
// .short-rest-modal shell IS the dialog root (role/aria-modal/aria-labelledby →
// SecondaryTargetModal's visible .sp-header title via titleId, bc409413d tier
// law), the refusal note rides the same .healing-restriction-note seam, and the
// rows live-echo through SecondaryTargetModal's liveHp lane. Only the roster
// differs: the producer filtered it to bucket-0 board targets at dispatch, and
// confirmResurrect re-gates 0-HP at commit, so a corpse healed mid-dwell
// refuses inline with zero spend (criterion: honest refusal, never a
// silently-empty or wrong-spend commit).
// Skip button: HoUoM has no self-revive semantics, so the shared chooser's
// `Skip` is relabeled honestly `Cancel` and routes straight to the zero-spend
// dismiss (onClose clears only the local modal UI flag — no character POST,
// focus ladder untouched, no log row; the HoH picker's Cancel zero-spend label
// law). Escape rides the same dismiss lane.
function HandOfUltimateMercyModal({ featureName, creatureTargets, costAmount, confirmResurrect, campaignName, onResolved, onClose }) {
    const [refusalNote, setRefusalNote] = useState(null);
    // Committed latch (ShieldBashChoiceModal fixpass#481 family idiom —
    // fixpass#549 A3): handleConfirm awaits the host-injected confirmResurrect
    // (handOfUltimateMercyHandler picker commit — Focus spend + resurrection
    // batch + hp_change|resurrection log row) with this picker MOUNTED: the
    // host opener (useCharActionsAutomation.js handOfUltimateMercy) unmounts
    // only inside onResolved — AFTER the await resolves — and both reject
    // faces keep the picker open, so a same-tick double-press on Revive
    // double-dispatched the commit (setRuntimeValue mirror-writes in-tick, so
    // with FP ≥ 2×cost the second dispatch passes the commit-time gate too:
    // DOUBLE Focus spend + double resurrection rows + double popup). The ref
    // guards same-tick re-entry; the state swaps the picker (which owns every
    // face — rows, Revive CTA, Cancel) for the family committed face. TWO
    // honest unlatches (#519 reject assessment — BOTH reject faces surface the
    // retry picker, TruePolymorphPathModal fixpass#520's shape): the zero-spend
    // refusal and the dispatch catch committed NOTHING, so the picker re-arms
    // with its inline note. A resolved success HOLDS: the host unmounts this
    // modal on onResolved, so there is no settle this modal could release
    // against — the committed face is the terminal truth. No scoped reset: the
    // host's state-spread payload is stable during the dispatch (no in-place
    // re-injection lane).
    const [dispatched, setDispatched] = useState(false);
    const dispatchedRef = useRef(false);

    const handleConfirm = useCallback(async (targetName) => {
        if (dispatchedRef.current) return;
        dispatchedRef.current = true;
        setDispatched(true);
        try {
            const result = await confirmResurrect?.(targetName);
            // Zero-spend refusal (revived mid-dwell / focus drained at commit):
            // release the latch, keep the picker open with the note inline —
            // mirrors the HoH picker's refusalNote placement.
            if (result?.refusal) {
                dispatchedRef.current = false;
                setDispatched(false);
                setRefusalNote(result.refusal);
                return;
            }
            setRefusalNote(null);
            onResolved?.(result?.popup ?? null);
        } catch (e) {
            // Catch release (#510-#512 law): nothing committed — the picker
            // re-arms with the honest note, never a wedged committed face.
            dispatchedRef.current = false;
            setDispatched(false);
            console.error('[HandOfUltimateMercyModal] confirm resurrect failed:', e);
            setRefusalNote(`${targetName} could not be resurrected. No Focus Points spent.`);
        }
    }, [confirmResurrect, onResolved]);

    React.useEffect(() => {
        const handleKey = (e) => {
            if (e.key === 'Escape') {
                // preventDefault marks this Escape handled so the stacked
                // SecondaryTargetModal WINDOW lane stands down (single-fire).
                e.preventDefault();
                onClose();
            }
        };
        document.addEventListener('keydown', handleKey);
        return () => document.removeEventListener('keydown', handleKey);
    }, [onClose]);

    return (
        <div className="short-rest-overlay no-print">
            <div
                className="short-rest-modal"
                role="dialog"
                aria-modal="true"
                aria-labelledby="hand-of-ultimate-mercy-target-modal-title"
            >
                {refusalNote && (
                    <p className="healing-restriction-note">{refusalNote}</p>
                )}
                {dispatched ? (
                    // Committed face (fixpass#549): the picker is swapped out —
                    // every face inert — for the family note (sp-note rides the
                    // SavePromptModal.css family token, not duplicated here;
                    // #547/#521 convention). The h3 takes the shell's
                    // aria-labelledby titleId (mutually exclusive with
                    // SecondaryTargetModal's .sp-header — no duplicate id) so
                    // the dialog keeps its accessible name through the dispatch.
                    <>
                        <h3 id="hand-of-ultimate-mercy-target-modal-title">{featureName}</h3>
                        <p className="sp-note">
                            Effects are being applied — this choice is already committed.
                        </p>
                    </>
                ) : (
                    <SecondaryTargetModal
                        title={`Choose corpse for ${featureName}`}
                        titleId="hand-of-ultimate-mercy-target-modal-title"
                        targets={creatureTargets || []}
                        onTargetSelected={handleConfirm}
                        onSkip={onClose}
                        skipLabel="Cancel"
                        featureDescription={`Return one creature at 0 Hit Points on the combat board to life. Costs ${costAmount} Focus Points.`}
                        confirmLabel="Revive"
                        confirmIcon="fa-hand-holding-heart"
                        showHp={true}
                        liveHp={true}
                        campaignName={campaignName}
                    />
                )}
            </div>
        </div>
    );
}

export default HandOfUltimateMercyModal;
