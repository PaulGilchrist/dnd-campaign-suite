import { useRef, useState } from 'react';
import { applyShieldBashEffect } from '../../../services/combat/steps/features/shieldBash.js';
import ChooserModalFooter from './shared/ChooserModalFooter.jsx';
import { CHOOSER_FOOTER_LABELS } from './shared/chooserFooterLabels.js';
import '../CharSheet.css';
import './ShieldBashChoiceModal.css';
import { useOverlayEntranceFocus } from '../../../hooks/ui/useOverlayEntranceFocus.js';

function ShieldBashChoiceModal({ action, playerStats, campaignName, targetName, saveDc, onClose }) {
    const [selected, setSelected] = useState(null);
    const [applied, setApplied] = useState(false);
    const [result, setResult] = useState(null);
    const [error, setError] = useState(null);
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
        if (!selected) return;

        try {
            const res = await applyShieldBashEffect({ action, playerStats, campaignName, targetName, chosenOption: selected, saveDc });
            setResult(res);
            setApplied(true);
        } catch (e) {
            console.error('Shield Bash failed', e);
            setError(`Failed to apply Shield Bash: ${e.message}`);
        }
    };

    // Honest zero-spend exit: dispatch the skip leg (no ability_use row, no
    // use consumed) and close immediately — unchanged pre-refactor behavior.
    const handleSkip = () => {
        applyShieldBashEffect({ action, playerStats, campaignName, targetName, chosenOption: 'skip', saveDc }).catch((e) => console.error('Shield Bash skip failed', e));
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
                </div>
                <ChooserModalFooter
                    confirmIcon="fa-shield-halved"
                    confirmLabel={CHOOSER_FOOTER_LABELS.applyEffect}
                    onConfirm={handleApply}
                    confirmDisabled={!selected}
                    declineLabel={CHOOSER_FOOTER_LABELS.skipNoConsumeUse}
                    onDecline={handleSkip}
                />
            </div>
        </div>
    );
}

export default ShieldBashChoiceModal;
