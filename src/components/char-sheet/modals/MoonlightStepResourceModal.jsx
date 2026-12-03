import React, { useRef } from 'react'
import { getRuntimeValue, setRuntimeBatch } from '../../../hooks/runtime/useRuntimeState.js'
import { useOverlayEntranceFocus } from '../../../hooks/ui/useOverlayEntranceFocus.js'
import { addEntry } from '../../../services/ui/logService.js'
import '../../common/SavePromptModal.css'
import './ResourcePoolModal.css'

// Dedicated to the 2024 Moonlight Step resource_pool automation. Disk law
// (public/data/2024/classes.json "conversionRate": "level_2_plus", description
// "expending level 2+ spell slot") authors exactly one conversion rate, so the
// former conversionRate switch whose else-branch returned all levels (incl. 1)
// was a fantasy read no disk data could ever trigger — removed (test-maintain 🗑 #145).
function MoonlightStepResourceModal({ playerStats, campaignName, onClose }) {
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

  const maxUses = playerStats._trackedResources?.moonlightStepUses?.max || 0
  const currentUses = (() => {
    const stored = getRuntimeValue(name, 'moonlightStepUses')
    // Honest clamp at DISPLAY (house idiom: this file :26, ResourcePoolModal
    // .jsx:152, WildCompanionModal.jsx:21, FontOfMagicModal.jsx:42). Writers
    // census never exceed max at write time — this modal :52 Math.min(maxUses,
    // currentUses + 1), tempTeleportHandler.js:239 decrements, long rest
    // null-re-arms via LONG_REST_RESOURCES (restRules-constants.js:226),
    // TrackedResourceInput clamps via HiddenInput.jsx:23 — but max is dynamic
    // (wisGatedPool over the WIS modifier, trackedResources.js:332), so a WIS
    // drop leaves a higher stored count transiently legal. Not writer
    // corruption: silent clamp, no console.error.
    return stored != null ? Math.min(maxUses, Number(stored)) : maxUses
  })()

  const [selectedLevel, setSelectedLevel] = React.useState(2)

  // conversionRate 'level_2_plus' per disk: only levels 2-9 can fund a conversion.
  const availableSlots = (() => {
    const result = {}
    for (let lvl = 2; lvl <= 9; lvl++) {
      result[lvl] = currentSlots[lvl]
    }
    return result
  })()

  const canConvert = availableSlots[selectedLevel] > 0

  const handleConvert = () => {
    if (!canConvert) return
    const newUses = Math.min(maxUses, currentUses + 1)
    const updates = {
      [`spell_slots_level_${selectedLevel}`]: currentSlots[selectedLevel] - 1,
      moonlightStepUses: newUses,
    }
    setRuntimeBatch(name, updates, campaignName)
    addEntry(campaignName, {
      type: 'ability_use',
      characterName: name,
      abilityName: 'Moonlight Step',
      description: `${name} expended a level ${selectedLevel} spell slot to restore 1 use of Moonlight Step (${newUses}/${maxUses}).`,
      timestamp: Date.now(),
    }).catch((e) => { console.error('[MoonlightStepResourceModal] Error logging conversion:', e) })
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
          <i className="fas fa-moon"></i> Moonlight Step — Restore Uses
        </div>
        <div className="sp-body">
          <p className="resource-pool-subtitle">Expend a level 2+ spell slot to regain 1 use of Moonlight Step</p>

          <div className="resource-pool-section">
            <h4>Spell Slot → Moonlight Step Uses</h4>
            <p className="resource-pool-hint">Current uses: {currentUses}/{maxUses}</p>
            <table className="resource-pool-table">
              <thead>
                <tr><th>Level</th><th>Available</th><th>Select</th></tr>
              </thead>
              <tbody>
                {Object.keys(availableSlots).map(Number).map(lvl => (
                  <tr key={`fwd-${lvl}`} className={availableSlots[lvl] === 0 ? 'resource-pool-dim' : ''}>
                    <td>{lvl}</td>
                    <td>{availableSlots[lvl]} / {maxSlots[lvl]}</td>
                    <td>
                      <input
                        type="radio"
                        name="slotLevel"
                        checked={selectedLevel === lvl}
                        disabled={availableSlots[lvl] === 0}
                        onChange={() => setSelectedLevel(lvl)}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="resource-pool-actions">
              <button className="char-btn ct-btn ct-btn-primary" onClick={handleConvert} disabled={!canConvert}>
                <i className="fa-solid fa-check"></i> Expend Level {selectedLevel} Slot
              </button>
            </div>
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

export default MoonlightStepResourceModal
