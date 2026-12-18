import { useRef, useState, useEffect } from 'react';
import { MASTERY_EFFECTS, applyMasteryEffect } from '../../../services/automation/handlers/combat/weaponMasteryHandler.js';
import { loadWeaponMasteries } from '../../../hooks/combat/useActionPopup.js';
import { getCombatContext, getTargetFromAttacker } from '../../../services/rules/combat/damageUtils.js';
import '../CharSheet.css';
import './WeaponMasteryModal.css';
import { useOverlayEntranceFocus } from '../../../hooks/ui/useOverlayEntranceFocus.js';

function WeaponMasteryModal({ attackName, baseMastery, extraMasteries, playerStats, campaignName, targetName: targetNameProp, damageTotal, onClose }) {
    const [selected, setSelected] = useState(null);
    const [applied, setApplied] = useState(false);
    const [result, setResult] = useState(null);
    const [masteryDescriptions, setMasteryDescriptions] = useState(null);
    const [targetName, setTargetName] = useState(targetNameProp || null);
    // Entrance focus + stranded-close restore (backlog 2026-11-17 sp-overlay adoption).
    const overlayRef = useRef(null);
    useOverlayEntranceFocus(overlayRef);

    useEffect(() => {
        if (!targetName) {
            getCombatContext(campaignName).then(cs => {
                const target = cs ? getTargetFromAttacker(cs, playerStats.name) : null;
                if (target?.name) setTargetName(target.name);
            }).catch((e) => { console.error("[WeaponMasteryModal] Error:", e); });
        }
    }, [targetName, campaignName, playerStats.name]);

    useEffect(() => {
        loadWeaponMasteries().then(masteries => {
            const descMap = {};
            for (const m of masteries || []) {
                descMap[m.name] = m.description;
            }
            setMasteryDescriptions(descMap);
        }).catch((e) => { console.error("[WeaponMasteryModal] Error:", e); });
    }, []);

    const allMasteries = [];
    if (baseMastery && baseMastery !== 'Graze') {
        allMasteries.push({ name: baseMastery, source: 'weapon' });
    }
    for (const name of (extraMasteries || [])) {
        if (name === 'Graze') continue;
        if (!allMasteries.find(m => m.name === name)) {
            allMasteries.push({ name, source: 'feature' });
        }
    }

    const damageDealt = damageTotal != null && damageTotal > 0;
    const canShowDamageMasteries = damageTotal == null || damageDealt;

    // Committed latch (ShieldBashChoiceModal fixpass#481 family idiom —
    // fixpass#551 B4-FAMILY SELF-APPLY FLEET, SUB-BATCH B): handleActivate
    // awaits applyMasteryEffect INLINE (self-apply; the result face swaps the
    // view only post-resolve), so a same-tick double-press re-fires the
    // effect write over the whole await window (double targetEffects rows +
    // double log rows on the ungated mastery legs). State drives both footer
    // faces' disabled + the committed note; the ref guards same-tick
    // re-entry. Release assessment (#519 discipline): applyMasteryEffect
    // CANNOT reject on production props (sync store reads +
    // writeTargetEffectsBucket + lenient getCombatContext legs +
    // getMonsterData → loadMonsters resolves [] on failure + floating
    // addEntry .catch) and NO retry face exists (no error state) → HOLDS;
    // the result view replaces the chooser on settle (terminal) and the host
    // (CharActionModals) unmounts only via onClose. The null arm (unknown
    // mastery name — corrupt feature data only) is a RESOLVED settle: the
    // selection view stays COMMITTED-INERT under the held latch.
    const [dispatched, setDispatched] = useState(false);
    const dispatchedRef = useRef(false);

    const handleActivate = async () => {
        if (!selected || dispatchedRef.current) return;
        dispatchedRef.current = true;
        setDispatched(true);
        const res = await applyMasteryEffect(selected, playerStats, campaignName, targetName);
        setResult(res);
        setApplied(true);
    };

    if (applied && result) {
        return (
            <div className="sp-overlay" ref={overlayRef}>
                <div className="sp-modal">
                    <div className="sp-header">
                        <i className="fa-solid fa-crosshairs"></i> Weapon Mastery
                    </div>
                    {/* JSX text render — buildMasteryDescription
                        (weaponMasteryHandler.js) builds PLAIN prose ("Mastery
                        applied to <target> — effect"); zero intentional markup.
                        Never dangerouslySetInnerHTML: targetName is
                        GM-authored-data (injection-audit Wave C #23,
                        PLAIN-ESCAPE class — HurlThroughHell/Clairvoyant precedent
                        shape). */}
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
                    <i className="fa-solid fa-crosshairs"></i> Weapon Mastery — {attackName}
                </div>
                <div className="sp-body">
                    <p>Choose a mastery property to activate{targetName ? <> against <b>{targetName}</b></> : ''}:</p>
                    <div className="wm-mastery-list">
                        {allMasteries.map((m, i) => {
                            const effect = MASTERY_EFFECTS[m.name];
                            const isSelected = selected === m.name;
                            const desc = masteryDescriptions?.[m.name] || effect?.description || '';
                            const isVexOrSlow = m.name === 'Vex' || m.name === 'Slow';
                            if (isVexOrSlow && !canShowDamageMasteries) return null;
                            return (
                                <label key={i} className={`wm-mastery-option${isSelected ? ' selected' : ''}`}>
                                    <input
                                        type="radio"
                                        name="masteryOption"
                                        checked={isSelected}
                                        onChange={() => setSelected(m.name)}
                                        className="wm-mastery-radio"
                                    />
                                    <strong>{effect?.label || m.name}</strong>
                                    {m.source === 'feature' && (
                                        <span className="automation-badge wm-mastery-feature-badge">Feature</span>
                                    )}
                                    {desc && (
                                        <div className="wm-mastery-desc">
                                            {desc}
                                        </div>
                                    )}
                                </label>
                            );
                        })}
                    </div>
                    <p className="wm-mastery-hint">
                        You can activate one mastery property per hit.
                    </p>
                    {/* Family committed-note (generic face): the committed
                        dispatch is why both footer faces are inert. */}
                    {dispatched && (
                        <p className="sp-note">
                            Effects are being applied — this choice is already committed.
                        </p>
                    )}
                </div>
                <div className="sp-actions">
                    <button className="sp-roll-btn" onClick={handleActivate} disabled={!selected || dispatched}>
                        <i className="fa-solid fa-crosshairs"></i> Activate
                    </button>
                    <button className="sp-dismiss-btn" onClick={onClose} disabled={dispatched}>Skip</button>
                </div>
            </div>
        </div>
    );
}

export default WeaponMasteryModal;
