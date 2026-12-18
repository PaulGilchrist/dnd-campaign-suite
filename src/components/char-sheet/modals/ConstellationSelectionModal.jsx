import { useRef, useState, useEffect } from 'react';
import { applyConstellationOption } from '../../../services/automation/handlers/class-sorcerer/starryFormHandler.js';
import { getRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import '../CharSheet.css';
import { useOverlayEntranceFocus } from '../../../hooks/ui/useOverlayEntranceFocus.js';

function ConstellationSelectionModal({ action, playerStats, campaignName, isTwinkled, onConfirm, onClose, applyOption = applyConstellationOption, autoApply = true }) {
    const [selected, setSelected] = useState(null);
    const [result, setResult] = useState(null);
    // Committed latch (ShieldBashChoiceModal fixpass#481 family idiom —
    // fixpass#524 A8, held-latch shape per #511/#519 + the #521 arcane trio):
    // BOTH dispatch paths commit behind this chooser. The autoApply path
    // (host CharSpecialActionsModals — self-apply) awaits applyOption INLINE,
    // so a same-tick double-press double-applies (double log row + double
    // expiry arm — CLA-368's once-per-turn stamp lives in the handler's OPEN
    // lane, never in the apply). The !autoApply path (host
    // CharActionModals.SecondaryModals → useModalHandlers
    // handleConstellationSelect) fire-and-forgets onConfirm; the host awaits
    // the apply BEHIND the prop and THEN unmounts — the await window leaves
    // this modal mounted and unlatched, same double-dispatch. ONE latch guards
    // BOTH paths (shared committed window — the #521 multi-leg shape). State
    // drives both footer faces' disabled + the committed note; the ref guards
    // same-tick re-entry. The latch HOLDS on BOTH paths: neither dispatch can
    // reject — both apply handlers (twinklingConstellationHandler /
    // starryFormHandler applyConstellationOption) await only setRuntimeValue
    // and cancelStarryFormClock→setRuntimeValue, and setRuntimeValue's every
    // network leg is .catch'd with validation legs returning popups
    // synchronously — so there is no settle this modal could observe to
    // release against (contrast BastionOfLawModal's catch-release). No scoped
    // reset: the self-apply path swaps this modal to its result view and the
    // confirm path's host unmounts it — neither re-renders it in place for a
    // second dispatch (contrast the flurry queue's latchTargetRef,
    // OpenHandTechniqueModal fixpass#492).
    const [dispatched, setDispatched] = useState(false);
    const dispatchedRef = useRef(false);
    // Entrance focus + stranded-close restore (backlog 2026-11-17 sp-overlay adoption).
    const overlayRef = useRef(null);
    useOverlayEntranceFocus(overlayRef);

    const options = ['Archer', 'Chalice', 'Dragon'];

    useEffect(() => {
        const stored = getRuntimeValue(playerStats.name, 'activeBuffs', campaignName);
        const activeBuffs = Array.isArray(stored) ? stored : [];
        const starryBuff = activeBuffs.find(b => b.name === action.name && b.constellation);
        if (starryBuff) {
            setSelected(starryBuff.constellation);
        }
    }, [playerStats.name, campaignName, action.name]);

    const handleApply = async () => {
        if (!selected || dispatchedRef.current) return;
        dispatchedRef.current = true;
        setDispatched(true);
        if (!autoApply) {
            // CLA-368: parent lane owns the single application (apply + log +
            // close) — the modal must not apply too or every Choose double-logs.
            onConfirm(selected);
            return;
        }
        const res = await applyOption(action, playerStats, campaignName, selected);
        setResult(res);
        onConfirm(selected);
    };

    if (result) {
        return (
            <div className="sp-overlay" ref={overlayRef}>
                <div className="sp-modal">
                    <div className="sp-header">
                        <i className="fa-solid fa-star"></i> {action.name}
                    </div>
                    {/* JSX text render — description carries no markup: built by
                        starryFormHandler.js applyConstellationOption
                        (CONSTELLATION_OPTION_DESCRIPTIONS + chosen option name,
                        rules-data derived). Never dangerouslySetInnerHTML —
                        PLAIN-ESCAPE shape (Wave D1 #32). */}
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
                    <i className="fa-solid fa-star"></i> {action.name}
                </div>
                <div className="sp-body">
                    <p>Choose a constellation:</p>
                    <div style={{ textAlign: 'left', marginTop: '12px' }}>
                        {options.map((opt) => {
                            const effects = [];
                            if (opt === 'Archer') {
                                const dice = isTwinkled ? '2d8' : '1d8';
                                effects.push(`Ranged Spell Attack: ${dice} + Wisdom Modifier Radiant damage`);
                            } else if (opt === 'Chalice') {
                                const dice = isTwinkled ? '2d8' : '1d8';
                                effects.push(`Healing Spell: ${dice} + Wisdom Modifier HP to ally within 30 feet`);
                            } else if (opt === 'Dragon') {
                                effects.push('Concentration: Treat d20 rolls of 9 or lower as 10');
                                if (isTwinkled) {
                                    effects.push('Fly Speed 20 feet (hover)');
                                }
                            }
                            const isSelected = selected === opt;
                            return (
                                <button
                                    key={opt}
                                    className="sp-roll-btn"
                                    style={{
                                        margin: '0 6px 8px 6px',
                                        display: 'block',
                                        width: '100%',
                                        textAlign: 'left',
                                        background: isSelected ? 'rgba(255,255,255,0.15)' : 'transparent',
                                        border: isSelected ? '1px solid var(--color-link)' : '1px solid transparent',
                                        borderRadius: '6px',
                                    }}
                                    onClick={() => setSelected(opt)}
                                >
                                    <b>{opt}</b><br/>
                                    <span style={{ fontSize: '0.85em', opacity: 0.8 }}>{effects.join('. ')}</span>
                                </button>
                            );
                        })}
                    </div>
                    {/* Family committed-note (generic face — the non-CS copy
                        rides): the committed dispatch on either path is why
                        both footer faces are inert. */}
                    {dispatched && (
                        <p className="sp-note">
                            Effects are being applied — this choice is already committed.
                        </p>
                    )}
                </div>
                <div className="sp-actions">
                    <button className="sp-dismiss-btn" onClick={onClose} disabled={dispatched}>Cancel</button>
                    <button className="sp-roll-btn" disabled={!selected || dispatched} onClick={handleApply}>Choose</button>
                </div>
            </div>
        </div>
    );
}

export default ConstellationSelectionModal;
