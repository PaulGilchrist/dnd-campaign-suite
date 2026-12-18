import { useRef, useState, useEffect } from 'react';
import { MASTERY_EFFECTS } from '../../../services/automation/handlers/combat/weaponMasteryHandler.js';
import { loadWeaponMasteries } from '../../../hooks/combat/useActionPopup.js';
import { sanitizeHtml } from '../../../services/ui/sanitize.js';
import '../CharSheet.css';
import { useOverlayEntranceFocus } from '../../../hooks/ui/useOverlayEntranceFocus.js';

// WM-003 F3: a once-per-turn refusal comes back as a popup without the
// mastery_rider automation (or an explicit refused flag) — surface its
// description instead of the generic success line.
function refusalTextFor(result) {
    if (!result || result.type !== 'popup') return null;
    const payload = result.payload || {};
    if (!payload.refused && payload.automation) return null;
    return payload.description || 'Mastery not applied.';
}

// Option list: weapon base mastery + feature replaceables, Graze excluded,
// deduped. Module-level pure helper (fixpass#511: the committed-latch catch
// leg pushed the component over the complexity budget — extraction only, no
// behavior change).
function buildMasteryOptions(isChoiceMode, baseMastery, replaceOptions) {
    const allOptions = [];
    if (!isChoiceMode && baseMastery) {
        allOptions.push({ name: baseMastery, source: 'weapon' });
    }
    for (const name of (replaceOptions || [])) {
        if (name === 'Graze') continue;
        if (!allOptions.find(m => m.name === name)) {
            allOptions.push({ name, source: 'feature' });
        }
    }
    return allOptions;
}

function TacticalMasterModal({ attackName, baseMastery, replaceOptions, targetName, playerStats: _playerStats, campaignName: _campaignName, onConfirm, onClose, isChoiceMode, featureName }) {
    const featureTitle = featureName || 'Tactical Master';
    const defaultOption = isChoiceMode && replaceOptions?.[0] ? replaceOptions[0] : baseMastery;
    const [selected, setSelected] = useState(defaultOption);
    const [applied, setApplied] = useState(false);
    const [refusalText, setRefusalText] = useState(null);
    const [masteryDescriptions, setMasteryDescriptions] = useState(null);
    // Committed latch (ShieldBashChoiceModal fixpass#481 family idiom — the
    // shorter double-click exposure ShieldBash carried pre-#481; fixpass#511
    // consistency family): Apply awaits the host's onConfirm (mastery write +
    // pipeline resume) with this chooser still open, so a same-tick
    // double-press double-dispatched. State drives the footer's disabled
    // faces; the ref guards same-tick re-entry. A REJECTED dispatch releases
    // the latch (ShieldBash's catch-release: retryable, selection retained).
    // A resolved dispatch holds — the modal flips to the applied face. NO
    // null-release (contrast ShieldBash's skip-leg null): this host returns
    // null on the Topple SUCCESS leg (useCharActionsCleave
    // handleTacticalMasterConfirm), so null is a committed outcome here, not
    // an honest unlatch. No host-advance reset: the host unmounts this modal,
    // never re-renders it in place (contrast the flurry queue's latchTargetRef,
    // OpenHandTechniqueModal fixpass#492).
    const [dispatched, setDispatched] = useState(false);
    const dispatchedRef = useRef(false);
    // Entrance focus + stranded-close restore (backlog 2026-11-17 sp-overlay adoption).
    const overlayRef = useRef(null);
    useOverlayEntranceFocus(overlayRef);

    useEffect(() => {
        loadWeaponMasteries().then(masteries => {
            const descMap = {};
            for (const m of masteries || []) {
                descMap[m.name] = m.description;
            }
            setMasteryDescriptions(descMap);
        }).catch((e) => { console.error("[TacticalMasterModal] Error:", e); });
    }, []);

    const allOptions = buildMasteryOptions(isChoiceMode, baseMastery, replaceOptions);

    const handleConfirm = async () => {
        if (!selected || dispatchedRef.current) return;

        dispatchedRef.current = true;
        setDispatched(true);

        try {
            setRefusalText(refusalTextFor(await onConfirm(selected)));
            setApplied(true);
        } catch (e) {
            // Failed dispatch releases the latch: the retained selection retries
            // instead of sitting wedged behind a committed footer.
            dispatchedRef.current = false;
            setDispatched(false);
            console.error('[TacticalMasterModal] Apply failed', e);
        }
    };

    if (applied) {
        return (
            <div className="sp-overlay" ref={overlayRef}>
                <div className="sp-modal">
                    <div className="sp-header">
                        <i className="fa-solid fa-crosshairs"></i> {featureTitle}
                    </div>
                    <div className="sp-body">
                        {refusalText || 'Mastery applied successfully.'}
                    </div>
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
                    <i className="fa-solid fa-crosshairs"></i> {featureTitle} — {attackName}
                </div>
                <div className="sp-body">
                    <p dangerouslySetInnerHTML={{ __html: targetName ? sanitizeHtml(`Choose a mastery property against <b>${targetName}</b>:`) : 'Choose a mastery property:' }} />
                    <p style={{ opacity: 0.7, fontSize: '0.85em' }}>
                        {isChoiceMode
                            ? 'When you hit with this weapon, you can activate one of these mastery properties in addition to the mastery property you are already using.'
                            : 'When you attack with a weapon whose mastery property you can use, you can replace that property with the Push, Sap, or Slow property for that attack.'}
                    </p>
                    <div style={{ textAlign: 'left', marginTop: '12px' }}>
                        {allOptions.map((m, i) => {
                            const effect = MASTERY_EFFECTS[m.name];
                            const isSelected = selected === m.name;
                            const desc = masteryDescriptions?.[m.name] || effect?.description || '';
                            return (
                                <label key={i} style={{
                                    display: 'block', padding: '8px 12px', margin: '4px 0',
                                    borderRadius: '6px', cursor: 'pointer',
                                    background: isSelected ? 'rgba(255,255,255,0.15)' : 'transparent',
                                    border: isSelected ? '1px solid var(--color-link)' : '1px solid transparent',
                                }}>
                                    <input
                                        type="radio"
                                        name="tacticalMasterOption"
                                        checked={isSelected}
                                        onChange={() => setSelected(m.name)}
                                        style={{ marginRight: '8px' }}
                                    />
                                    <strong>{effect?.label || m.name}</strong>
                                    {m.source === 'feature' && (
                                        <span className="automation-badge" style={{ marginLeft: '8px', fontSize: '0.75em' }}>Feature</span>
                                    )}
                                    {desc && (
                                        <div style={{ opacity: 0.8, fontSize: '0.85em', marginTop: '4px', paddingLeft: '24px' }}>
                                            {desc}
                                        </div>
                                    )}
                                </label>
                            );
                        })}
                    </div>
                    <p style={{ opacity: 0.7, fontSize: '0.85em', marginTop: '8px' }}>
                        You can choose one mastery property per hit.
                    </p>
                    {/* Family committed-note (AttackRiderModal :349-355 generic
                        face — this modal has no paid cost, so the non-CS copy
                        rides): the pending host dispatch is why both footer
                        faces are inert. */}
                    {dispatched && (
                        <p className="sp-note">
                            Effects are being applied — this choice is already committed.
                        </p>
                    )}
                </div>
                <div className="sp-actions">
                    <button className="sp-roll-btn" onClick={handleConfirm} disabled={!selected || dispatched}>
                        <i className="fa-solid fa-crosshairs"></i> Apply
                    </button>
                    <button className="sp-dismiss-btn" onClick={onClose} disabled={dispatched}>Skip</button>
                </div>
            </div>
        </div>
    );
}

export default TacticalMasterModal;
