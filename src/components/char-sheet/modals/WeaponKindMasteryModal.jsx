import { useRef, useState, useEffect } from 'react';
import { applyWeaponKindMastery } from '../../../services/automation/index.js';
import '../CharSheet.css';
import './WeaponKindMasteryModal.css';
import { loadWeapons } from './weapon-kind-mastery-cache.js';
import { useOverlayEntranceFocus } from '../../../hooks/ui/useOverlayEntranceFocus.js';

function WeaponKindMasteryModal({ action, playerStats, campaignName, meleeOnly, onClose, existing }) {
    const [selected, setSelected] = useState(existing || []);
    const [result, setResult] = useState(null);
    const [weapons, setWeapons] = useState([]);
    const [maxKinds, setMaxKinds] = useState(2);
    // Committed latch (ShieldBashChoiceModal fixpass#481 family idiom —
    // fixpass#551 B4-FAMILY SELF-APPLY FLEET): handleSelect awaits
    // applyWeaponKindMastery INLINE (self-apply; the result face swaps the
    // view only post-resolve), so a same-tick double-press re-fires the
    // apply over the whole await window (double runtime write + double
    // ability_use row). State drives both footer faces' disabled + the
    // committed note; the ref guards same-tick re-entry. Release assessment
    // (#519 discipline): applySelections cannot reject (sync setRuntimeValue
    // mirror + floating addEntry .catch) and its null arm (empty/invalid
    // selection) is unreachable from this face — the Select button is gated
    // on selected.length AND the handler re-gates — and NO retry face exists
    // → HOLDS; the result view replaces the chooser on settle (terminal) and
    // the hosts (CharActionModals / CharSpecialActionsModals /
    // CharClassFeatures) unmount only via onClose.
    const [dispatched, setDispatched] = useState(false);
    const dispatchedRef = useRef(false);
    // Entrance focus + stranded-close restore (backlog 2026-11-17 sp-overlay adoption).
    const overlayRef = useRef(null);
    useOverlayEntranceFocus(overlayRef);

    useEffect(() => {
        const auto = action?.automation || {};
        let mk = auto.maxKinds || 2;
        if (mk === 'class_level_scaling') {
            const classLevel = (playerStats.class?.class_levels || []).find(cl => cl.level === playerStats.level);
            mk = classLevel?.weapon_mastery || 2;
        }
        setMaxKinds(mk);

        loadWeapons().then(allItems => {
            const weaponItems = allItems.filter(w =>
                w.equipment_category === 'Weapon' &&
                w.weapon_category &&
                w.weapon_range
            ).sort((a, b) => a.name.localeCompare(b.name));

            const filtered = meleeOnly
                ? weaponItems.filter(w => w.weapon_range === 'Melee')
                : weaponItems;

            setWeapons(filtered);
        }).catch((e) => { console.error("[WeaponKindMasteryModal] Error:", e); });
    }, [action, playerStats, meleeOnly]);

    const toggleWeapon = (weaponName) => {
        setSelected(prev => {
            if (prev.includes(weaponName)) {
                return prev.filter(w => w !== weaponName);
            }
            if (prev.length >= maxKinds) {
                return prev;
            }
            return [...prev, weaponName];
        });
    };

    const handleSelect = async () => {
        if (selected.length === 0 || dispatchedRef.current) return;
        dispatchedRef.current = true;
        setDispatched(true);
        const res = await applyWeaponKindMastery(selected, playerStats, campaignName);
        setResult(res);
    };

    if (result) {
        return (
            <div className="sp-overlay" ref={overlayRef}>
                <div className="sp-modal">
                    <div className="sp-header">
                        <i className="fa-solid fa-crosshairs"></i> Weapon Mastery
                    </div>
                    {/* JSX text render — description carries no markup: built by
                        weaponKindMasteryHandler.js applySelections (:46; log leg
                        :38) interpolating checkbox-picked weapon names from the
                        equipment.json catalog. Never dangerouslySetInnerHTML —
                        PLAIN-ESCAPE shape (Wave D2 #33; sibling of WeaponMasteryModal
                        #23 / WeaponMasteryChoiceModal #26 — family transferred clean). */}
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
                    <i className="fa-solid fa-crosshairs"></i> Weapon Mastery — Choose Weapon Kinds
                </div>
                <div className="sp-body">
                    <p>Choose up to <b>{maxKinds}</b> weapon{maxKinds > 1 ? 's' : ''} to apply Weapon Mastery{meleeOnly ? ' (Melee only)' : ''}:</p>
                    <div className="weapon-kind-mastery-list">
                        {weapons.map((weapon, i) => {
                            const isSelected = selected.includes(weapon.name);
                            return (
                                <label
                                    key={i}
                                    className="weapon-kind-mastery-option"
                                    /* cursor/background/border/opacity are dynamic (ternaries on
                                       isSelected/maxKinds) — dynamic-data exception, stays inline */
                                    style={{
                                        cursor: selected.length >= maxKinds && !isSelected ? 'not-allowed' : 'pointer',
                                        background: isSelected ? 'rgba(255,255,255,0.15)' : 'transparent',
                                        border: isSelected ? '1px solid var(--color-link)' : '1px solid transparent',
                                        opacity: selected.length >= maxKinds && !isSelected ? 0.5 : 1,
                                    }}
                                >
                                    <input
                                        type="checkbox"
                                        checked={isSelected}
                                        onChange={() => toggleWeapon(weapon.name)}
                                        disabled={selected.length >= maxKinds && !isSelected}
                                        className="weapon-kind-mastery-input"
                                    />
                                    <strong>{weapon.name}</strong>
                                    <span className="weapon-kind-mastery-meta">
                                        [{weapon.weapon_category} {weapon.weapon_range}]
                                    </span>
                                    <span className="weapon-kind-mastery-meta">
                                        Mastery: {weapon.mastery || '—'}
                                    </span>
                                </label>
                            );
                        })}
                    </div>
                    <p className="weapon-kind-mastery-count">
                        Selected: {selected.length}/{maxKinds}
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
                    <button className="sp-roll-btn" onClick={handleSelect} disabled={selected.length === 0 || dispatched}>
                        <i className="fa-solid fa-check"></i> Select
                    </button>
                    <button className="sp-dismiss-btn" onClick={onClose} disabled={dispatched}>Skip</button>
                </div>
            </div>
        </div>
    );
}

export default WeaponKindMasteryModal;
