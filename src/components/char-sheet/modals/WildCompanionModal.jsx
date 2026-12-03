import React, { useRef } from 'react'
import { addStorageChangeListener, getRuntimeValue, setRuntimeBatch } from '../../../hooks/runtime/useRuntimeState.js'
import { useOverlayEntranceFocus } from '../../../hooks/ui/useOverlayEntranceFocus.js'
import { addEntry } from '../../../services/ui/logService.js'
import '../../common/SavePromptModal.css'
import './ResourcePoolModal.css'

// Live runtime read of every spell-slot level, clamped to the derived max.
// Shared by the render-time face AND the commit-time re-read so both lanes
// derive the same numbers from the same source (single source of truth).
// (Port of the 12decd2f8 ResourcePoolModal pattern — bug-resourcepool-siblings-
// stale-dwell-commit-revives-spend-hazards.)
function readCurrentSlots(name, maxSlots) {
  const slots = {}
  for (let lvl = 1; lvl <= 9; lvl++) {
    const stored = getRuntimeValue(name, `spell_slots_level_${lvl}`)
    slots[lvl] = stored != null ? Math.min(maxSlots[lvl], Number(stored)) : maxSlots[lvl]
  }
  return slots
}

function computeCurrentWildShape(name, maxWS) {
  const stored = getRuntimeValue(name, 'wildShapeUses')
  return stored != null ? Number(stored) : maxWS
}

function WildCompanionModal({ playerStats, campaignName, onClose }) {
  const name = playerStats.name

  const maxSlots = (() => {
    const slots = {}
    for (let lvl = 1; lvl <= 9; lvl++) {
      slots[lvl] = playerStats.spellAbilities?.[`spell_slots_level_${lvl}`] || 0
    }
    return slots
  })()

  const currentSlots = readCurrentSlots(name, maxSlots)

  const maxWS = playerStats._trackedResources?.wildShapeUses?.max || 0
  const currentWS = computeCurrentWildShape(name, maxWS)

  const [selectedLevel, setSelectedLevel] = React.useState(1)

  const slotHasAvailable = currentSlots[selectedLevel] > 0

  // Live-adoption (the 52e60a1aa open-modal echo era, ResourcePoolModal's
  // 12decd2f8 idiom): the modal may dwell across an external seam — a rest or
  // a cast on another tab rewrites this character's buckets and the
  // change-<campaign>-<char> echo lands in the client mirror. Any bucket
  // change re-renders so the render-time reads above re-anchor every face
  // (radio disabled, honest .resource-pool-blocked copy) immediately.
  const [, setStoreTick] = React.useState(0)
  React.useEffect(() => {
    const reReadHandler = () => setStoreTick(t => t + 1)
    const removeListener = addStorageChangeListener(name, reReadHandler)
    return () => removeListener()
  }, [name])

  // Stale-dwell commit guard (healingHandler.gateMonkHealCommit refuse-before-
  // spend precedent, bug-resourcepool-siblings-stale-dwell-commit-revives-
  // spend-hazards): the render-time gates only police the render that produced
  // the button, and the echo can lag the press. Re-read the live buckets at
  // commit time, re-run the same availability predicate, and on refusal spend
  // NOTHING — zero writes, zero log rows, modal stays open; the tick re-render
  // flips the face to the honest blocked copy. Commits write from the live
  // values so a fresher server-side bucket is never stomped.
  const refuseStaleCommit = () => setStoreTick(t => t + 1)

  // CLA-388: pay BEFORE stamping the grant, in ONE atomic setRuntimeBatch (spend + grant
  // in the same full-store POST — two sequential writes race per §6-#18). Log ability_use
  // directly at confirm (CLA-359: modal legs bypass the generic logEntries flusher).
  const handleSpellSlot = () => {
    if (!slotHasAvailable) return
    const liveSlots = readCurrentSlots(name, maxSlots)
    if (liveSlots[selectedLevel] <= 0) {
      refuseStaleCommit()
      return
    }
    setRuntimeBatch(name, {
      [`spell_slots_level_${selectedLevel}`]: liveSlots[selectedLevel] - 1,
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
    const liveWS = computeCurrentWildShape(name, maxWS)
    if (liveWS <= 0) {
      refuseStaleCommit()
      return
    }
    setRuntimeBatch(name, {
      wildShapeUses: liveWS - 1,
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
