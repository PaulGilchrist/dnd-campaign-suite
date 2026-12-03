import React, { useRef } from 'react'
import { getRuntimeValue, setRuntimeBatch } from '../../../hooks/runtime/useRuntimeState.js'
import { useOverlayEntranceFocus } from '../../../hooks/ui/useOverlayEntranceFocus.js'
import { addEntry } from '../../../services/ui/logService.js'
import '../../common/SavePromptModal.css'
import './ResourcePoolModal.css'

function WildCompanionModal({ playerStats, campaignName, onClose }) {
  const name = playerStats.name

  const maxSlots = (() => {
    const slots = {}
    for (let lvl = 1; lvl <= 9; lvl++) {
      slots[lvl] = playerStats.spellAbilities?.[`spell_slots_level_${lvl}`] || 0
    }
    return slots
  })()

  const currentSlots = (() => {
    const slots = {}
    for (let lvl = 1; lvl <= 9; lvl++) {
      const stored = getRuntimeValue(name, `spell_slots_level_${lvl}`)
      slots[lvl] = stored != null ? Math.min(maxSlots[lvl], Number(stored)) : maxSlots[lvl]
    }
    return slots
  })()

  const maxWS = playerStats._trackedResources?.wildShapeUses?.max || 0
  const currentWS = (() => {
    const stored = getRuntimeValue(name, 'wildShapeUses')
    return stored != null ? Number(stored) : maxWS
  })()

  const [selectedLevel, setSelectedLevel] = React.useState(1)

  const slotHasAvailable = currentSlots[selectedLevel] > 0

  // CLA-388: pay BEFORE stamping the grant, in ONE atomic setRuntimeBatch (spend + grant
  // in the same full-store POST — two sequential writes race per §6-#18). Log ability_use
  // directly at confirm (CLA-359: modal legs bypass the generic logEntries flusher).
  const handleSpellSlot = () => {
    if (!slotHasAvailable) return
    setRuntimeBatch(name, {
      [`spell_slots_level_${selectedLevel}`]: currentSlots[selectedLevel] - 1,
      _Wild_Companion_freeCast: ['Find Familiar'],
    }, campaignName)
    addEntry(campaignName, {
      type: 'ability_use',
      characterName: name,
      abilityName: 'Wild Companion',
      spellName: 'Find Familiar',
      description: `Wild Companion: expended a level ${selectedLevel} spell slot to cast Find Familiar without Material components. The familiar is Fey and disappears when you finish a Long Rest.`,
      timestamp: Date.now(),
    }).catch((e) => { console.error('[WildCompanionModal:log-error]', e) })
    onClose()
  }

  const handleWildShape = () => {
    if (currentWS <= 0) return
    setRuntimeBatch(name, {
      wildShapeUses: currentWS - 1,
      _Wild_Companion_freeCast: ['Find Familiar'],
    }, campaignName)
    addEntry(campaignName, {
      type: 'ability_use',
      characterName: name,
      abilityName: 'Wild Companion',
      spellName: 'Find Familiar',
      description: `Wild Companion: expended 1 Wild Shape use to cast Find Familiar without Material components. The familiar is Fey and disappears when you finish a Long Rest.`,
      timestamp: Date.now(),
    }).catch((e) => { console.error('[WildCompanionModal:log-error]', e) })
    onClose()
  }

  React.useEffect(() => {
    const handleKey = (e) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', handleKey)
    return () => document.removeEventListener('keydown', handleKey)
  }, [onClose])

  // Overlay-family chrome (backlog 2026-12-02 run AC sp-overlay adoption — the
  // sibling port of `603e86717`): the root is the shared `.sp-overlay` shell
  // (SavePromptModal.css) so sheet-modal overlay censuses (`.sp-overlay,
  // .popup-overlay`) find this modal like every sibling chooser. The
  // `resource-pool-*` classes stay on the CONTENT for styling and test locators.
  const overlayRef = useRef(null)
  useOverlayEntranceFocus(overlayRef)

  return (
    <div className="sp-overlay no-print" ref={overlayRef}>
      <div className="sp-modal sp-modal--wide">
        <div className="sp-header">
          <i className="fas fa-leaf"></i> Wild Companion
        </div>
        <div className="sp-body">
          <p className="resource-pool-subtitle">Cast Find Familiar without Material components</p>

          <div className="resource-pool-section">
            <h4>Expend a Spell Slot</h4>
            <p className="resource-pool-hint">Choose a spell slot level to expend for Find Familiar.</p>
            <table className="resource-pool-table">
              <thead>
                <tr><th>Level</th><th>Available</th><th>Select</th></tr>
              </thead>
              <tbody>
                {[1, 2, 3, 4, 5, 6, 7, 8, 9].map(lvl => (
                  <tr key={`slot-${lvl}`} className={currentSlots[lvl] === 0 ? 'resource-pool-dim' : ''}>
                    <td>{lvl}</td>
                    <td>{currentSlots[lvl]} / {maxSlots[lvl]}</td>
                    <td>
                      <input
                        type="radio"
                        name="wildCompanionSlotLevel"
                        checked={selectedLevel === lvl}
                        disabled={currentSlots[lvl] === 0}
                        onChange={() => setSelectedLevel(lvl)}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="resource-pool-actions">
              <button className="char-btn ct-btn ct-btn-primary" onClick={handleSpellSlot} disabled={!slotHasAvailable}>
                <i className="fa-solid fa-check"></i> Expend Level {selectedLevel} Slot
              </button>
            </div>
          </div>

          <div className="resource-pool-section">
            <h4>Expend Wild Shape</h4>
            <p className="resource-pool-hint">Use one Wild Shape use instead of a spell slot.</p>
            {currentWS <= 0 ? (
              <p className="resource-pool-blocked">You have no Wild Shape uses remaining.</p>
            ) : (
              <div className="resource-pool-actions">
                <button className="char-btn ct-btn ct-btn-primary" onClick={handleWildShape}>
                  <i className="fa-solid fa-check"></i> Expend 1 Wild Shape
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="sp-actions">
          <button className="sp-dismiss-btn" onClick={onClose}>
            <i className="fa-solid fa-times"></i> Cancel
          </button>
        </div>
      </div>
    </div>
  )
}

export default WildCompanionModal
