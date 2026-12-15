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

    const handleActivate = async () => {
        if (!selected) return;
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
                </div>
                <div className="sp-actions">
                    <button className="sp-roll-btn" onClick={handleActivate} disabled={!selected}>
                        <i className="fa-solid fa-crosshairs"></i> Activate
                    </button>
                    <button className="sp-dismiss-btn" onClick={onClose}>Skip</button>
                </div>
            </div>
        </div>
    );
}

export default WeaponMasteryModal;
