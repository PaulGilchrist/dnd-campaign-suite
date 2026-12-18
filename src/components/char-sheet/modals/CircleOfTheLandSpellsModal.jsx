import React from 'react'
import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js'
import { addEntry } from '../../../services/ui/logService.js'
import './CircleOfTheLandSpellsModal.css'

function CircleOfTheLandSpellsModal({ playerStats, campaignName, onClose }) {
    const name = playerStats.name
    const [selectedLandType, setSelectedLandType] = React.useState(null)
    const currentLandType = getRuntimeValue(name, '_circleOfTheLandType')

    const landTypes = React.useMemo(() => {
        const spells = playerStats.class?.major?.spells || []
        const types = ['arid', 'polar', 'temperate', 'tropical']
        return types.map(type => ({
            name: type.charAt(0).toUpperCase() + type.slice(1),
            type,
            spells: spells.filter(s => s.landType === type).map(s => ({ name: s.name, level: s.level }))
        }))
    }, [playerStats.class?.major?.spells])

    // Committed latch (ShieldBashChoiceModal fixpass#481 family idiom —
    // 2026-12-17 #540-scan adjudication, B-sev-4 SYNC trio member 2):
    // handleSelectLandType is a SYNC dispatch — setRuntimeValue mirror-writes
    // the store in-tick and fire-and-forgets the PATCH, the addEntry leg is
    // .catch'd (console.error only), and onClose fires unconditionally — while
    // the host (CharSpecialActionsModals circleOfTheLandSpells lane) unmounts
    // this modal on the same beat via onClose. The same-tick window before the
    // unmount flush re-fires the whole dispatch on a double-press (#531 B1
    // shape): an idempotent value write + a DUPLICATE ability_use log row.
    // State drives the disabled faces; the ref guards same-tick re-entry.
    // Release assessment (#519 discipline): nothing on the dispatch path can
    // reject observably (the log leg cannot change state) and NO retry face
    // exists — the host unmounts the chooser — so the latch HOLDS with no
    // release leg.
    const [dispatched, setDispatched] = React.useState(false)
    const dispatchedRef = React.useRef(false)

    const handleSelectLandType = (landType) => {
        if (dispatchedRef.current) return
        dispatchedRef.current = true
        setDispatched(true)
        setRuntimeValue(name, '_circleOfTheLandType', landType.name, campaignName)
        // CLA-050: log the fixed granted levels alongside the choice so the
        // campaign log records the exact prepared-spell decision.
        const levelNote = landType.spells.map(s => `${s.name} (level ${s.level})`).join(', ')
        addEntry(campaignName, {
            type: 'ability_use',
            characterName: name,
            abilityName: 'Circle of the Land Spells',
            description: `Chose land type: ${landType.name}. Always-prepared at fixed levels: ${levelNote}`,
        }).catch((e) => { console.error("[circleOfTheLandSpellsModal:log-error]", e); })
        onClose()
    }

    React.useEffect(() => {
        const handleKey = (e) => { if (e.key === 'Escape') onClose(); }
        document.addEventListener('keydown', handleKey)
        return () => document.removeEventListener('keydown', handleKey)
    }, [onClose])

    return (
        <div className="cotl-overlay no-print">
            <div className="cotl-modal">
                <h3><i className="fa-solid fa-leaf"></i> Circle of the Land Spells</h3>
                <p className="cotl-subtitle">Choose your land type to determine bonus prepared spells. You can change this after each Long Rest.</p>

                <div className="cotl-section">
                    <p className="cotl-hint">Current selection: {currentLandType || 'None chosen'}</p>
                    <p className="cotl-hint">Choose a land type to gain its associated prepared spells:</p>
                    <ul className="cotl-land-list">
                        {landTypes.map(landType => (
                            <li key={landType.type} className="cotl-land-item">
                                <button
                                    className={'cotl-land-btn' + (selectedLandType === landType.type ? ' cotl-land-btn--active' : '')}
                                    onClick={() => handleSelectLandType(landType)}
                                    onMouseEnter={() => setSelectedLandType(landType.type)}
                                    disabled={dispatched}
                                >
                                    <div className="cotl-land-name">
                                        <i className={`fa-solid fa-${landType.type === 'arid' ? 'sun' : landType.type === 'polar' ? 'snowflake' : landType.type === 'temperate' ? 'cloud-sun' : 'leaf'}`}></i>
                                        {landType.name}
                                    </div>
                                    {selectedLandType === landType.type && (
                                        <ul className="cotl-spell-list">
                                            {landType.spells.map(spell => (
                                                <li key={spell.name}>
                                                    <span className="cotl-spell-name">{spell.name}</span>
                                                    <span className="cotl-spell-level">(level {spell.level})</span>
                                                </li>
                                            ))}
                                        </ul>
                                    )}
                                </button>
                            </li>
                        ))}
                    </ul>
                </div>

                {selectedLandType && (
                    <div className="cotl-section">
                        <p>Click a land type above to select it.</p>
                    </div>
                )}

                {/* Family committed-note (generic face): the committed
                    dispatch is why the footer face is inert. */}
                {dispatched && (
                    <p className="sp-note">
                        Effects are being applied — this choice is already committed.
                    </p>
                )}

                <div className="cotl-actions">
                    <button className="char-btn ct-btn" onClick={onClose} disabled={dispatched}>Cancel</button>
                </div>
            </div>
        </div>
    )
}

export default CircleOfTheLandSpellsModal
