import { useRef, useState } from 'react';
import { applyShieldBashEffect } from '../../../services/combat/steps/features/shieldBash.js';
import ChooserModalFooter from './shared/ChooserModalFooter.jsx';
import { CHOOSER_FOOTER_LABELS } from './shared/chooserFooterLabels.js';
import '../CharSheet.css';
import './ShieldBashChoiceModal.css';
import { useOverlayEntranceFocus } from '../../../hooks/ui/useOverlayEntranceFocus.js';

function ShieldBashChoiceModal({ action, playerStats, campaignName, targetName, saveDc, characters, onClose }) {
    const [selected, setSelected] = useState(null);
    const [applied, setApplied] = useState(false);
    const [result, setResult] = useState(null);
    const [error, setError] = useState(null);
    // Committed latch (AttackRiderModal :224-225 / OpenHandTechniqueModal
    // fixpass#481 family idiom): pressing Apply Effect dispatches
    // applyShieldBashEffect, which writes the effect rows + ability_use log
    // (and stamps the once-per-turn use) before resolving. The STR save
    // already resolved UPSTREAM in the attack pipeline — no indefinite
    // save-listener wait here (contrast Open Hand) — so the exposure is the
    // short apply await itself: a double-click inside it double-dispatched
    // (double effect rows + double log). State drives the footer's disabled
    // faces; the ref guards same-tick re-entry so a double-click can never
    // write a second effect row. The null face is the one honest unlatch: the
    // handler returns null only for the skip leg (shieldBash.js:221, never on
    // the apply leg the modal dispatches), so a null here wrote nothing —
    // release the latch and the retained selection retries.
    const [dispatched, setDispatched] = useState(false);
    const dispatchedRef = useRef(false);
    // Entrance focus + stranded-close restore (backlog 2026-11-17 sp-overlay adoption).
    const overlayRef = useRef(null);
    useOverlayEntranceFocus(overlayRef);

    // RAW default distance is 5 feet (public/data/2024/feats.json:2633/:2646,
    // Shield Bash: "push the target 5 feet from you or cause it to have the
    // Prone condition (your choice)"). Choice copy derives from caller
    // action.options when present (every current caller passes value: 5 —
    // shieldBash.js:158); 5 feet is the rules-defined fallback. `action` is
    // still forwarded verbatim to apply/skip lanes below (:15/:76-era).
    const RAW_PUSH_FEET = 5;
    const choiceOptions = (action?.options?.length ? action.options : [{ name: 'Push' }, { name: 'Prone' }])
        .map((opt) => ({
            name: opt.name,
            effect: opt.name === 'Push'
                ? `Push target ${typeof opt.value === 'number' ? opt.value : RAW_PUSH_FEET} feet away from you`
                : 'Target gains Prone condition',
        }));

    const handleApply = async () => {
        if (!selected || dispatchedRef.current) return;

        dispatchedRef.current = true;
        setDispatched(true);

        try {
            // fixpass#1075 — ruling #34(i): the characters roster (host prop, the
            // #1073 OpenHandTechniqueModal :81-86 threading shape) rides into the
            // handler so the Prone leg can consult the condition-immunity oracle.
            const res = await applyShieldBashEffect({ action, playerStats, campaignName, targetName, chosenOption: selected, saveDc, characters });
            // Null = nothing written/logged (the real handler returns null only
            // for the skip leg) — the one honest unlatch; stay in selection
            // mode with the choice retained for a retry.
            if (!res) {
                dispatchedRef.current = false;
                setDispatched(false);
                return;
            }
            setResult(res);
            setApplied(true);
        } catch (e) {
            // Failed dispatch releases the latch: the inline error face stays
            // retryable (selection retained), not wedged behind a committed footer.
            dispatchedRef.current = false;
            setDispatched(false);
            console.error('Shield Bash failed', e);
            setError(`Failed to apply Shield Bash: ${e.message}`);
        }
    };

    // Honest zero-spend exit: dispatch the skip leg (no ability_use row, no
    // use consumed) and close immediately — unchanged pre-refactor behavior.
    // The roster rides the skip leg too (symmetric dispatch shape; the skip
    // leg returns null before the #34(i) gate, so it never reads it).
    const handleSkip = () => {
        applyShieldBashEffect({ action, playerStats, campaignName, targetName, chosenOption: 'skip', saveDc, characters }).catch((e) => console.error('Shield Bash skip failed', e));
        onClose();
    };

    if (applied && result) {
        return (
            <div className="sp-overlay" ref={overlayRef}>
                <div className="sp-modal">
                    <div className="sp-header">
                        <i className="fa-solid fa-shield-halved"></i> Shield Bash
                    </div>
                    {/* JSX text render — shieldBash.js builds PLAIN prose
                        ("Shield Bash: <target> pushed 5 ft / has Prone condition"
                        + the skip arm); zero intentional markup. Never
                        dangerouslySetInnerHTML: targetName is GM-authored-data
                        (injection-audit Wave C #19, PLAIN-ESCAPE class —
                        HurlThroughHell/Clairvoyant precedent shape). */}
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
                    <i className="fa-solid fa-shield-halved"></i> Shield Bash
                </div>
                <div className="sp-body">
                    {error && <p>{error}</p>}
                    <p>Choose an effect for <b>{targetName}</b> on failed STR save (DC {saveDc}):</p>
                    <div className="shield-bash-options">
                        {choiceOptions.map((opt, i) => {
                            const isSelected = selected === opt.name;
                            return (
                                <label key={i} className={`shield-bash-option${isSelected ? ' selected' : ''}`}>
                                    <input
                                        type="radio"
                                        name="shieldBashOption"
                                        aria-label={`${opt.name} ${targetName}`}
                                        checked={isSelected}
                                        onChange={() => setSelected(opt.name)}
                                        className="shield-bash-option-input"
                                    />
                                    <strong>{opt.name}</strong>
                                    <span className="shield-bash-option-effect">— {opt.effect}</span>
                                </label>
                            );
                        })}
                    </div>
                    {/* Family committed-note (AttackRiderModal :349-355 generic
                        face — this modal has no paid cost: the apply leg's
                        ability_use row is an outcome log and the once-per-turn
                        stamp is a turn gate written inside the dispatch, not a
                        resource spend with an abandon-the-spend face, so the
                        non-CS copy rides): the pending apply dispatch is why
                        both footer faces are inert. */}
                    {dispatched && (
                        <p className="sp-note">
                            Effects are being applied — this choice is already committed.
                        </p>
                    )}
                </div>
                <ChooserModalFooter
                    confirmIcon="fa-shield-halved"
                    confirmLabel={CHOOSER_FOOTER_LABELS.applyEffect}
                    onConfirm={handleApply}
                    confirmDisabled={!selected}
                    committed={dispatched}
                    declineLabel={CHOOSER_FOOTER_LABELS.skipNoConsumeUse}
                    onDecline={handleSkip}
                />
            </div>
        </div>
    );
}

export default ShieldBashChoiceModal;
