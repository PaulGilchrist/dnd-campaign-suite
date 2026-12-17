import { useRef, useState } from 'react';
import { applyOpenHandTechnique } from '../../../services/automation/handlers/class-fighter-rogue/openHandTechniqueHandler.js';
import { sanitizeHtml } from '../../../services/ui/sanitize.js';
import ChooserModalFooter from './shared/ChooserModalFooter.jsx';
import { CHOOSER_FOOTER_LABELS } from './shared/chooserFooterLabels.js';
import '../CharSheet.css';
import { useOverlayEntranceFocus } from '../../../hooks/ui/useOverlayEntranceFocus.js';

function OpenHandTechniqueModal({ action, playerStats, campaignName, targetName, saveDc, onClose, onConfirm }) {
    const [selected, setSelected] = useState(null);
    const [applied, setApplied] = useState(false);
    const [result, setResult] = useState(null);
    // Committed latch (AttackRiderModal :214-225 family idiom): pressing Apply
    // Effect dispatches applyOpenHandTechnique, which arms the save listener and
    // awaits it INDEFINITELY (adjudication law — no timers, no auto-resolve), so
    // the chooser stays open behind a live save prompt. Without the latch Apply
    // stayed clickable through that window and a re-click double-dispatched
    // (double save-prompt + double log — backlog fixpass#481 / run2#1983).
    // State drives the footer's disabled faces; the ref guards same-tick
    // re-entry so a double-click can never arm a second listener. The null
    // contract breach is the one honest unlatch: the handler returns null
    // BEFORE any write/log, so nothing was committed and the player re-picks.
    const [dispatched, setDispatched] = useState(false);
    const dispatchedRef = useRef(false);
    // Entrance focus + stranded-close restore (backlog 2026-11-17 sp-overlay adoption).
    const overlayRef = useRef(null);
    useOverlayEntranceFocus(overlayRef);

    const options = action.automation?.options || action.options || [];

    const handleApply = async () => {
        if (!selected || dispatchedRef.current) return;

        if (onConfirm) {
            onConfirm(selected);
            return;
        }

        dispatchedRef.current = true;
        setDispatched(true);
        const res = await applyOpenHandTechnique({ action, playerStats, campaignName, targetName, selectedOptionName: selected, saveDc });
        // Null means the selected option vanished from the handler's list between
        // render and click — a contract breach, never a silent re-render (fix# ledger :174).
        if (!res) {
            dispatchedRef.current = false;
            setDispatched(false);
            console.error(`OpenHandTechniqueModal: applyOpenHandTechnique returned no result for option "${selected}" — staying in selection mode`);
            return;
        }
        setResult(res);
        setApplied(true);
    };

    if (applied && result) {
        return (
            <div className="sp-overlay" ref={overlayRef}>
                <div className="sp-modal">
                    <div className="sp-header">
                        <i className="fa-solid fa-hand-rock"></i> {action.name}
                    </div>
                    {/* sanitizeHtml wrap (fixpass⚠#10 shape, fixpass#31 discovery): the
                        result description carries intentional <i> markup from
                        openHandTechniqueHandler and interpolates the GM-authored
                        targetName — the allowlist (sanitize.js:19) keeps the tags, strips
                        hostile ones. Never return to a raw dangerouslySetInnerHTML here
                        (GM-authored-data face). */}
                    <div className="sp-body" dangerouslySetInnerHTML={{ __html: sanitizeHtml(result.payload.description) }}>
                    </div>
                    <div className="sp-actions">
                        <button className="sp-roll-btn" onClick={onClose}>Done</button>
                    </div>
                </div>
            </div>
        );
    }

    const labelText = targetName
        ? `Choose an effect against <b>${targetName}</b>.`
        : 'Choose an effect.';

    return (
        <div className="sp-overlay" ref={overlayRef}>
            <div className="sp-modal">
                <div className="sp-header">
                    <i className="fa-solid fa-hand-rock"></i> {action.name}
                </div>
                <div className="sp-body">
                    {/* sanitizeHtml wrap (fixpass⚠#10 shape, fixpass#31 discovery):
                        labelText (:55-57) is an intentional-markup template wrapping the
                        GM-authored targetName in <b> — the allowlist (sanitize.js:19)
                        keeps the tag, strips hostile ones. Never return to a raw
                        dangerouslySetInnerHTML here (GM-authored-data face). */}
                    <p dangerouslySetInnerHTML={{ __html: sanitizeHtml(labelText) }}></p>
                    <div style={{ textAlign: 'left', marginTop: '12px' }}>
                        {options.map((opt, i) => {
                            const effects = [];
                            if (opt.effect === 'push_15ft') effects.push('Push 15 ft away (STR save)');
                            if (opt.effect === 'prone') effects.push('Gain Prone condition (DEX save)');
                            if (opt.effect === 'addled') effects.push('Cannot make Opportunity Attacks');
                            if (opt.effect === 'disadvantage_next_attack') effects.push('Disadvantage on next attack roll');
                            if (opt.effect === 'no_reactions') effects.push("Can't take Reactions until start of your next turn");
                            const isSelected = selected === opt.name;
                            return (
                                <label key={i} style={{ display: 'block', padding: '8px 12px', margin: '4px 0', borderRadius: '6px', cursor: 'pointer', background: isSelected ? 'rgba(255,255,255,0.15)' : 'transparent', border: isSelected ? '1px solid var(--color-link)' : '1px solid transparent' }}>
                                    <input
                                        type="radio"
                                        name="openHandOption"
                                        checked={isSelected}
                                        onChange={() => setSelected(opt.name)}
                                        style={{ marginRight: '8px' }}
                                    />
                                    <strong>{opt.name}</strong>
                                    {effects.length > 0 && <span style={{ opacity: 0.8, marginLeft: '8px' }}>— {effects.join(', ')}</span>}
                                </label>
                            );
                        })}
                    </div>
                    {/* Family committed-note (AttackRiderModal :349-355 generic face —
                        this modal has no paid cost, so the non-CS copy rides): the
                        pending save-listener wait is why both footer faces are inert. */}
                    {dispatched && (
                        <p className="sp-note">
                            Effects are being applied — this choice is already committed.
                        </p>
                    )}
                </div>
                <ChooserModalFooter
                    confirmIcon="fa-hand-rock"
                    confirmLabel={CHOOSER_FOOTER_LABELS.applyEffect}
                    onConfirm={handleApply}
                    confirmDisabled={!selected}
                    committed={dispatched}
                    declineLabel={CHOOSER_FOOTER_LABELS.cancel}
                    onDecline={onClose}
                />
            </div>
        </div>
    );
}

export default OpenHandTechniqueModal;
