import { useRef, useState } from 'react';
import { applyOpenHandTechnique } from '../../../services/automation/handlers/class-fighter-rogue/openHandTechniqueHandler.js';
import { sanitizeHtml } from '../../../services/ui/sanitize.js';
import ChooserModalFooter from './shared/ChooserModalFooter.jsx';
import { CHOOSER_FOOTER_LABELS } from './shared/chooserFooterLabels.js';
import '../CharSheet.css';
import { useOverlayEntranceFocus } from '../../../hooks/ui/useOverlayEntranceFocus.js';

function OpenHandTechniqueModal({ action, playerStats, campaignName, targetName, saveDc, characters, onClose, onConfirm }) {
    const [selected, setSelected] = useState(null);
    const [applied, setApplied] = useState(false);
    const [result, setResult] = useState(null);
    const [error, setError] = useState(null);
    // Committed latch (AttackRiderModal :214-225 family idiom): pressing Apply
    // Effect dispatches applyOpenHandTechnique, which arms the save listener and
    // awaits it INDEFINITELY (adjudication law — no timers, no auto-resolve), so
    // the chooser stays open behind a live save prompt. Without the latch Apply
    // stayed clickable through that window and a re-click double-dispatched
    // (double save-prompt + double log — backlog fixpass#481 / run2#1983).
    // State drives the footer's disabled faces; the ref guards same-tick
    // re-entry so a double-click can never arm a second listener. Two honest
    // unlatches: the null contract breach (the handler returns null BEFORE any
    // write/log, so nothing was committed and the player re-picks) and the
    // dispatch catch (ShieldBashChoiceModal :66-73 idiom, fixpass#510 — a
    // REJECT committed nothing either, so the chooser re-arms with the retained
    // selection instead of wedging behind the committed face).
    // BOTH dispatch legs share this one latch — the self-dispatch below and
    // the onConfirm prop (the open-hand-from-flurry host lane; fixpass#488R
    // Face 1: it previously returned BEFORE the latch, leaving a visually
    // ACTIVE Apply over the host's indefinite save-listener wait — the host
    // latch in useModalHandlers (openHandFromFlurryInFlight) enforces
    // one-dispatch, this modal latch is the visual truth). latchTargetRef
    // scopes the latch to the target it was committed against — see the
    // host-advance reset below.
    const [dispatched, setDispatched] = useState(false);
    const dispatchedRef = useRef(false);
    const latchTargetRef = useRef(null);
    // Host-advance reset (render phase — React re-renders before commit, so
    // no stale committed face ever paints): the flurry host re-renders THIS
    // instance in place with the next target's props as the queue advances,
    // and a latch for target N must not freeze target N+1 (#481's report).
    // Unrelated re-renders during the SAME target's wait keep the latch
    // (targetName unchanged); a NEW targetName is the host's advance.
    if (dispatched && latchTargetRef.current !== targetName) {
        dispatchedRef.current = false;
        latchTargetRef.current = null;
        setDispatched(false);
    }
    // Entrance focus + stranded-close restore (backlog 2026-11-17 sp-overlay adoption).
    const overlayRef = useRef(null);
    useOverlayEntranceFocus(overlayRef);

    const options = action.automation?.options || action.options || [];

    // fixpass#1230 (S196 — display honesty, item-29=A: the display shows what
    // the source wrote): the Addle chooser label is RULESET-ALIGNED with the
    // handler's strict-check idiom (openHandTechniqueHandler.js
    // grantsNoReactions = playerStats.rules !== '2024'; falsy resolves to the
    // 5e face per the canonical rulesFactory.js:27 default). #1026 (ledger #25)
    // landed the 5e no_reactions te row ALONGSIDE the OA rider — the label shows
    // the 2014 book copy the source wrote ("It can't take reactions until the
    // end of your next turn.", public/data/classes.json Open Hand Technique
    // verbatim; the window matches the te row's until_end_of_next_turn duration).
    // The 2024 OA copy stays byte-identical (2024/classes.json: "can't make
    // Opportunity Attacks until the start of its next turn").
    const grantsNoReactions = playerStats.rules !== '2024';

    const handleApply = async () => {
        if (!selected || dispatchedRef.current) return;

        // Commit the latch BEFORE either dispatch leg — both are one-shot for
        // this target. The onConfirm leg hands the dispatch to the flurry host,
        // whose own latch enforces one-dispatch while the save-listener wait
        // runs INDEFINITELY behind this still-open chooser; the modal owes the
        // visual truth for that window (fixpass#488R Face 1). The latch stays
        // committed until the host advances the queue (reset above) or closes
        // the lane — progression is the host's on this leg.
        dispatchedRef.current = true;
        latchTargetRef.current = targetName;
        setDispatched(true);

        try {
            if (onConfirm) {
                // The host wrapper returns the dispatch promise (fixpass#510):
                // awaiting it here is the visual latch's ONLY release signal —
                // a host-side applyOpenHandTechnique REJECT (which
                // useModalHandlers propagates after its own finally releases
                // the HOST latch) lands in the catch below instead of wedging
                // the committed face with both buttons disabled.
                await onConfirm(selected);
                return;
            }

            // fixpass#1073 — ruling #34(i): the characters roster (CharActionModals
            // prop, the #1064 AttackRiderModal threading shape) rides into the
            // handler so the Topple→Prone option can consult the condition-
            // immunity oracle. The onConfirm leg's roster rides the host's
            // confirm argument instead (useModalHandlers has no characters prop).
            const res = await applyOpenHandTechnique({ action, playerStats, campaignName, targetName, selectedOptionName: selected, saveDc, characters });
            // Null means the selected option vanished from the handler's list between
            // render and click — a contract breach, never a silent re-render (fix# ledger :174).
            if (!res) {
                dispatchedRef.current = false;
                latchTargetRef.current = null;
                setDispatched(false);
                console.error(`OpenHandTechniqueModal: applyOpenHandTechnique returned no result for option "${selected}" — staying in selection mode`);
                return;
            }
            setResult(res);
            setApplied(true);
        } catch (e) {
            // Catch release (ShieldBashChoiceModal :66-73 family idiom,
            // fixpass#510): the failed dispatch committed nothing — release the
            // latch and the retained selection retries (the host's honest
            // unlatch doctrine: a reject leaves this same target retryable),
            // never a dead-end committed footer.
            dispatchedRef.current = false;
            latchTargetRef.current = null;
            setDispatched(false);
            console.error('Open Hand Technique failed', e);
            setError(`Failed to apply Open Hand Technique: ${e.message}`);
        }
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
                    {/* Catch-release error face (ShieldBashChoiceModal :112 family
                        shape, fixpass#510): a REJECT committed nothing, so the
                        chooser re-armed — this plain-text paragraph (React-escaped;
                        no sanitize sink needed) is the honest explanation. */}
                    {error && <p>{error}</p>}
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
                            if (opt.effect === 'addled') effects.push(grantsNoReactions
                                ? 'Cannot take Reactions until the end of your next turn'
                                : 'Cannot make Opportunity Attacks');
                            if (opt.effect === 'disadvantage_next_attack') effects.push('Disadvantage on next attack roll');
                            // fixpass#1230 (S196): the standalone no_reactions
                            // label branch is DELETED — dead (no source writes a
                            // no_reactions OPTION for this lane; the 5e reaction
                            // denial rides the addled label above, #1026).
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
