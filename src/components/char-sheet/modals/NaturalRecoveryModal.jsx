import React from 'react'
import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js'
import { addEntry } from '../../../services/ui/logService.js'
import './NaturalRecoveryModal.css'

function NaturalRecoveryModal({ playerStats, campaignName, onClose }) {
    const name = playerStats.name
    const naturalRecoveryFreeCast = getRuntimeValue(name, 'naturalRecoveryFreeCast')
    const naturalRecoveryFreeCastUsed = getRuntimeValue(name, 'naturalRecoveryFreeCastUsed')

    const isCircleOfLand = playerStats.class?.major?.name === 'Circle of the Land';
    const landType = (getRuntimeValue(name, '_circleOfTheLandType') || '').toLowerCase();

    const landTypeSpellNames = React.useMemo(() => {
        return new Set(
            (playerStats.class?.major?.spells || [])
                .filter(s => s.landType && s.landType === landType)
                .map(s => s.name)
        );
    }, [playerStats.class?.major?.spells, landType]);

    const eligibleSpells = React.useMemo(() => {
        return (playerStats.spellAbilities?.spells || []).filter(
            s => s.level >= 1 && s.prepared === 'Always'
        ).filter(s => !isCircleOfLand || (landType && landTypeSpellNames.has(s.name)));
    }, [playerStats.spellAbilities?.spells, isCircleOfLand, landType, landTypeSpellNames]);

    // Committed latch (ShieldBashChoiceModal fixpass#481 family idiom —
    // 2026-12-17 #540-scan adjudication, B-sev-4 SYNC trio member 1):
    // handleSelectSpell is a SYNC dispatch — setRuntimeValue mirror-writes the
    // store in-tick and fire-and-forgets the PATCH, the addEntry leg is
    // .catch'd (console.error only), and onClose fires unconditionally — while
    // the host (CharSpecialActionsModals naturalRecovery lane) unmounts this
    // modal on the same beat via onClose. The same-tick window before the
    // unmount flush re-fires the whole dispatch on a double-press (#531 B1
    // shape): an idempotent value write + a DUPLICATE ability_use log row.
    // State drives the disabled faces; the ref guards same-tick re-entry.
    // Release assessment (#519 discipline): nothing on the dispatch path can
    // reject observably (the log leg cannot change state) and NO retry face
    // exists — the host unmounts the chooser — so the latch HOLDS with no
    // release leg.
    const [dispatched, setDispatched] = React.useState(false);
    const dispatchedRef = React.useRef(false);

    const handleSelectSpell = (spellName) => {
        if (dispatchedRef.current) return;
        dispatchedRef.current = true;
        setDispatched(true);
        setRuntimeValue(name, 'naturalRecoveryFreeCast', [spellName], campaignName);
        addEntry(campaignName, {
            type: 'ability_use',
            characterName: name,
            abilityName: 'Natural Recovery',
            description: `Granted free cast: ${spellName}`,
        }).catch((e) => { console.error("[naturalRecoveryModal:log-error]", e); });
        onClose();
    };

    const alreadyGranted = Array.isArray(naturalRecoveryFreeCast) && naturalRecoveryFreeCast.length > 0;
    const alreadyUsed = naturalRecoveryFreeCastUsed === true;
    // The free-cast question is resolved once it is granted OR used — the
    // chooser section and the footer label derive from this one flag.
    const isResolved = alreadyGranted || alreadyUsed;

    React.useEffect(() => {
        const handleKey = (e) => { if (e.key === 'Escape') onClose(); };
        document.addEventListener('keydown', handleKey);
        return () => document.removeEventListener('keydown', handleKey);
    }, [onClose]);

    return (
        <div className="nr-overlay no-print">
            <div className="nr-modal">
                <h3><i className="fa-solid fa-leaf"></i> Natural Recovery</h3>
                <p className="nr-subtitle">Free Cast &mdash; 1/Long Rest</p>

                {alreadyGranted && (
                    <div className="nr-section">
                        <p>Free cast granted to: <b>{naturalRecoveryFreeCast[0]}</b></p>
                        <p className="nr-hint">Cast this spell without expending a spell slot.</p>
                    </div>
                )}

                {alreadyUsed && (
                    <div className="nr-section">
                        <p className="nr-blocked">Free cast already used this long rest.</p>
                    </div>
                )}

                {!isResolved && (
                    <div className="nr-section">
                        <p className="nr-hint">Choose one prepared spell to cast without expending a spell slot.</p>
                        {eligibleSpells.length === 0 ? (
                            <p className="nr-blocked">No eligible spells found.</p>
                        ) : (
                            <ul className="nr-spell-list">
                                {eligibleSpells.map(spell => (
                                    <li key={spell.name}>
                                        <button
                                            className="nr-spell-btn"
                                            onClick={() => handleSelectSpell(spell.name)}
                                            disabled={dispatched}
                                        >
                                            {spell.name} <span className="nr-spell-level">(level {spell.level})</span>
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </div>
                )}

                {/* Family committed-note (generic face): the committed
                    dispatch is why the footer face is inert. */}
                {dispatched && (
                    <p className="sp-note">
                        Effects are being applied — this choice is already committed.
                    </p>
                )}

                <div className="nr-actions">
                    <button className="char-btn ct-btn" onClick={onClose} disabled={dispatched}>
                        {isResolved ? 'Close' : 'Cancel (save for later)'}
                    </button>
                </div>
            </div>
        </div>
    );
}

export default NaturalRecoveryModal
