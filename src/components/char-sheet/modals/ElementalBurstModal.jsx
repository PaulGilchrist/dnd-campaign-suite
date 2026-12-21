import React, { useState, useCallback } from 'react';
import { addEntry } from '../../../services/ui/logService.js';
import { buildSaveDc } from '../../../services/automation/common/savePrompt.js';
import SaveAttackAoeModal from './shared/SaveAttackAoeModal.jsx';
import { useOverlayEntranceFocus } from '../../../hooks/ui/useOverlayEntranceFocus.js';

const DAMAGE_TYPES = [
    { name: 'Acid', icon: 'fa-leaf' },
    { name: 'Cold', icon: 'fa-snowflake' },
    { name: 'Fire', icon: 'fa-fire' },
    { name: 'Lightning', icon: 'fa-bolt' },
    { name: 'Thunder', icon: 'fa-volume-high' },
];

// fixpass#935 (owner ruling 2026-12-21 THEME 1.1 — #929): the `|| 4`
// fabrication is DELETED (no-legacy). An absent/corrupt die now rides through
// ABSENT ('3dundefined' / '3d0') to the shared SaveAttackAoeModal gate, which
// refuses it LOUD with zero writes — never a silent 0-damage roll after the
// Focus cost is paid.
function resolveMartialArtsDie(playerStats) {
    const classLevel = (playerStats.class?.class_levels || []).find(cl => cl.level === playerStats.level);
    return classLevel?.martial_arts_die;
}

function ElementalBurstModal({ action, playerStats, campaignName, characters = null, onClose }) {
    const [phase, setPhase] = useState('element');
    const [aoePayload, setAoePayload] = useState(null);

    const martialArtsDie = resolveMartialArtsDie(playerStats);
    const resolvedDamage = `3d${martialArtsDie}`;
    // B2-6 (owner ruling: DEX): the DC rides the row's saveDc contract through
    // the canonical resolution lane (buildSaveDc — the same lane the saveDc
    // contract feeds), never inline math. A contract-less row (synthetic /
    // undefined action) abstains honestly (null — the #629 absent-renders-null
    // idiom); production rows always carry automation (the router dispatches
    // on its type).
    const saveDc = action?.automation ? buildSaveDc(action.automation, playerStats) : null;

    const handleTypeChoice = useCallback(async (typeName) => {
        setPhase('processing');

        addEntry(campaignName, {
            type: 'ability_use',
            characterName: playerStats.name,
            abilityName: action.name,
            description: `${action.name}: Chose ${typeName} damage type.`,
            timestamp: Date.now(),
        }).catch((e) => { console.error('[ElementalBurstModal] Error logging type choice:', e); });

        const payload = {
            action,
            playerStats,
            campaignName,
            shape: 'sphere',
            range: 20,
            damage: resolvedDamage,
            damageType: typeName.toLowerCase(),
            saveType: 'DEX',
            saveDc,
            dcSuccess: 'half',
        };

        setAoePayload(payload);
        setPhase('aoe');
    }, [action, playerStats, campaignName, resolvedDamage, saveDc]);

    const handleAoeClose = useCallback(() => {
        onClose();
    }, [onClose]);
    // Entrance focus + stranded-close restore (backlog 2026-11-17 sp-overlay adoption).
    const overlayRef = React.useRef(null);
    useOverlayEntranceFocus(overlayRef);

    if (phase === 'element') {
        return (
            <div className="sp-overlay" ref={overlayRef}>
                <div className="sp-modal">
                    <div className="sp-header">
                        <i className="fa-solid fa-wand-magic-sparkles"></i> Elemental Burst
                    </div>
                    <div className="sp-body">
                        <p>Choose a damage type for the elemental burst. Each creature in a 20-foot-radius sphere within 120 feet must make a Dexterity saving throw (DC {saveDc}).</p>
                        <p className="sp-note">On a failed save, a creature takes 3d{martialArtsDie} damage of the chosen type. On a successful save, a creature takes half as much damage.</p>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginTop: '16px' }}>
                            {DAMAGE_TYPES.map(({ name, icon }) => (
                                <button
                                    key={name}
                                    className="sp-roll-btn"
                                    style={{
                                        display: 'flex',
                                        alignItems: 'center',
                                        gap: '12px',
                                        padding: '12px 16px',
                                        textAlign: 'left',
                                        margin: '0',
                                    }}
                                    onClick={() => handleTypeChoice(name)}
                                >
                                    <i className={`fa-solid ${icon}`} style={{ fontSize: '1.4em', width: '30px', textAlign: 'center' }}></i>
                                    <div>
                                        <strong>{name}</strong>
                                    </div>
                                </button>
                            ))}
                        </div>
                    </div>
                    <div className="sp-actions">
                        <button className="sp-dismiss-btn" onClick={onClose}>Cancel</button>
                    </div>
                </div>
            </div>
        );
    }

    if (phase === 'aoe' && aoePayload) {
        return (
            <SaveAttackAoeModal
                {...aoePayload}
                characters={characters}
                onClose={handleAoeClose}
            />
        );
    }

    return null;
}

export default ElementalBurstModal;
