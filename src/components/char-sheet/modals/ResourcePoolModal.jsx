import React, { useRef } from 'react'
import { addStorageChangeListener, getRuntimeValue, setRuntimeBatch } from '../../../hooks/runtime/useRuntimeState.js'
import { useOverlayEntranceFocus } from '../../../hooks/ui/useOverlayEntranceFocus.js'
import { getCurrentCombatRound } from '../../../services/encounters/combatData.js'
import { addEntry } from '../../../services/ui/logService.js'
import '../../common/SavePromptModal.css'
import './ResourcePoolModal.css'

const FWD_USED_KEY = 'wildResurgenceFwdUsedRound'
const REV_USED_KEY = 'wildResurgenceReversedThisRest'

function maxTrackedWildShapeUses(playerStats) {
  return playerStats._trackedResources?.wildShapeUses?.max || 0
}

function computeCurrentWildShape(name, maxWS) {
  const stored = getRuntimeValue(name, 'wildShapeUses')
  return stored != null ? Number(stored) : maxWS
}

// Live runtime read of every spell-slot level, clamped to the derived max.
// Shared by the render-time face AND the commit-time re-read so both lanes
// derive the same numbers from the same source (single source of truth).
function readCurrentSlots(name, maxSlots) {
  const slots = {}
  for (let lvl = 1; lvl <= 9; lvl++) {
    const stored = getRuntimeValue(name, `spell_slots_level_${lvl}`)
    slots[lvl] = stored != null ? Math.min(maxSlots[lvl], Number(stored)) : maxSlots[lvl]
  }
  return slots
}

function ForwardConversionSection({ fwdHasConversion, fwdPrereqsMet, currentWS, currentSlots, maxSlots, selectedLevel, setSelectedLevel, canForward, handleForward }) {
  if (!fwdHasConversion) return null
  return (
    <div className="resource-pool-section">
      <h4>Spell Slot &rarr; Wild Shape</h4>
      <p className="resource-pool-hint">Expend a spell slot to regain one use of Wild Shape. Once per turn, when you have no uses left.</p>
      {!fwdPrereqsMet && currentWS > 0 ? (
        <p className="resource-pool-blocked">
          You have {currentWS} Wild Shape use{currentWS > 1 ? 's' : ''} remaining. Use must be 0 to convert.
        </p>
      ) : !fwdPrereqsMet && currentWS === 0 ? (
        <p className="resource-pool-blocked">Already used this conversion this round.</p>
      ) : (
        <>
          <table className="resource-pool-table">
            <thead>
              <tr><th>Level</th><th>Available</th><th>Select</th></tr>
            </thead>
            <tbody>
              {[1, 2, 3, 4, 5, 6, 7, 8, 9].map(lvl => (
                <tr key={`fwd-${lvl}`} className={currentSlots[lvl] === 0 ? 'resource-pool-dim' : ''}>
                  <td>{lvl}</td>
                  <td>{currentSlots[lvl]} / {maxSlots[lvl]}</td>
                  <td>
                    <input
                      type="radio"
                      name="slotLevel"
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
            <button className="char-btn ct-btn ct-btn-primary" onClick={handleForward} disabled={!canForward}>
              <i className="fa-solid fa-check"></i> Expend Level {selectedLevel} Slot
            </button>
          </div>
        </>
      )}
    </div>
  )
}

function ArchdruidConversionSection({ isArchdruid, currentWS, currentSlots, maxSlots, archdruidUses, setArchdruidUses, archdruidTargetLevel, archdruidCanConvert, handleArchdruidConvert }) {
  if (!isArchdruid) return null
  return (
    <div className="resource-pool-section">
      <h4>Nature Magician</h4>
      <p className="resource-pool-hint">Convert Wild Shape uses into a spell slot. Each use contributes 2 spell levels (max level 9).</p>
      {currentWS === 0 ? (
        <p className="resource-pool-blocked">You have no Wild Shape uses remaining.</p>
      ) : (
        <>
          <table className="resource-pool-table">
            <thead>
              <tr><th>Uses</th><th>Slot Level</th><th>Available</th><th>Select</th></tr>
            </thead>
            <tbody>
              {Array.from({ length: Math.min(currentWS, 4) }, (_, i) => i + 1).map(n => {
                const lvl = Math.min(n * 2, 9)
                return (
                  <tr key={`arch-${n}`} className={currentSlots[lvl] >= maxSlots[lvl] || n > currentWS ? 'resource-pool-dim' : ''}>
                    <td>{n}</td>
                    <td>{lvl}</td>
                    <td>{currentSlots[lvl]} / {maxSlots[lvl]}</td>
                    <td>
                      <input
                        type="radio"
                        name="archdruidUses"
                        checked={archdruidUses === n}
                        disabled={currentSlots[lvl] >= maxSlots[lvl] || n > currentWS}
                        onChange={() => setArchdruidUses(n)}
                      />
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          <div className="resource-pool-actions">
            <button className="char-btn ct-btn ct-btn-primary" onClick={handleArchdruidConvert} disabled={!archdruidCanConvert}>
              <i className="fa-solid fa-check"></i> Convert {archdruidUses} Wild Shape &rarr; Level {archdruidTargetLevel} Slot
            </button>
          </div>
        </>
      )}
    </div>
  )
}

function ReverseConversionSection({ isArchdruid, revHasConversion, revPrereqsMet, currentWS, revUsedThisRest, revSlotsFull, handleReverse }) {
  if (!revHasConversion || isArchdruid) return null
  return (
    <div className="resource-pool-section">
      <h4>Wild Shape &rarr; Spell Slot</h4>
      <p className="resource-pool-hint">Expend one Wild Shape use to regain a level 1 spell slot. Once per Long Rest.</p>
      {!revPrereqsMet && currentWS === 0 ? (
        <p className="resource-pool-blocked">You have no Wild Shape uses remaining.</p>
      ) : !revPrereqsMet && revUsedThisRest ? (
        <p className="resource-pool-blocked">Already used this conversion this Long Rest.</p>
      ) : !revPrereqsMet && revSlotsFull ? (
        <p className="resource-pool-blocked">Your level 1 spell slots are already full.</p>
      ) : (
        <div className="resource-pool-actions">
          <button className="char-btn ct-btn ct-btn-primary" onClick={handleReverse}>
            <i className="fa-solid fa-check"></i> Convert 1 Wild Shape &rarr; Level 1 Slot
          </button>
        </div>
      )}
    </div>
  )
}

function ResourcePoolModal({ playerStats, campaignName, automation, onClose }) {
  const name = playerStats.name
  const conversion = automation.conversion || ''
  const reverseConversion = automation.reverseConversion || ''
  const conversionRate = automation.conversionRate || ''

  const maxSlots = (() => {
    const slots = {}
    for (let lvl = 1; lvl <= 9; lvl++) {
      slots[lvl] = playerStats.spellAbilities?.[`spell_slots_level_${lvl}`] || 0
    }
    return slots
  })()

  const currentSlots = readCurrentSlots(name, maxSlots)

  const maxWS = maxTrackedWildShapeUses(playerStats)
  const currentWS = computeCurrentWildShape(name, maxWS)

  const fwdHasConversion = conversion === 'spell_slot_to_wild_shape'
  const revHasConversion = reverseConversion === 'wild_shape_to_spell_slot'
  const isArchdruid = conversion === 'wild_shape_to_spell_slot' && conversionRate === '2_levels_per_use'

  const currentRound = getCurrentCombatRound(campaignName)
  const fwdUsedRound = getRuntimeValue(name, FWD_USED_KEY)
  const fwdPrereqsMet = fwdHasConversion && currentWS === 0 && (fwdUsedRound !== currentRound)

  const revUsedThisRest = getRuntimeValue(name, REV_USED_KEY)
  // Regain-direction vacancy gate: a full level 1 slot regains nothing, so the
  // conversion must not spend a Wild Shape use or the once-per-Long-Rest latch.
  const revSlotsFull = currentSlots[1] >= maxSlots[1]
  const revPrereqsMet = revHasConversion && currentWS > 0 && !revUsedThisRest && !revSlotsFull

  const [selectedLevel, setSelectedLevel] = React.useState(1)
  const [archdruidUses, setArchdruidUses] = React.useState(1)

  // Live-adoption (the 52e60a1aa open-modal echo era, useTrackedResource's
  // store-listener idiom): the modal may dwell across an external seam — a
  // rest or a cast on another tab rewrites this character's buckets and the
  // change-<campaign>-<char> echo lands in the client mirror. Any bucket
  // change re-renders so the render-time reads above re-anchor every section
  // face (button disabled, honest .resource-pool-blocked copy) immediately.
  const [, setStoreTick] = React.useState(0)
  React.useEffect(() => {
    const reReadHandler = () => setStoreTick(t => t + 1)
    const removeListener = addStorageChangeListener(name, reReadHandler)
    return () => removeListener()
  }, [name])

  // Stale-dwell commit guard (healingHandler.gateMonkHealCommit refuse-before-
  // spend precedent, bug-resourcepoolmodal-stale-dwell-commit-revives-full-
  // slot-burn): the render-time gates only police the render that produced the
  // button, and the echo can lag the press. Re-read the live buckets at commit
  // time, re-run the same vacancy/prereq predicate, and on refusal spend
  // NOTHING — zero writes, zero log rows, modal stays open; the tick re-render
  // flips the section to the honest blocked copy. Commits write from the live
  // values so a fresher server-side bucket is never stomped.
  const refuseStaleCommit = () => setStoreTick(t => t + 1)

  const canForward = fwdPrereqsMet && currentSlots[selectedLevel] > 0

  const handleForward = () => {
    if (!canForward) return
    const liveSlots = readCurrentSlots(name, maxSlots)
    const liveWS = computeCurrentWildShape(name, maxWS)
    const liveRound = getCurrentCombatRound(campaignName)
    if (
      liveWS !== 0 ||
      getRuntimeValue(name, FWD_USED_KEY) === liveRound ||
      liveSlots[selectedLevel] <= 0
    ) {
      refuseStaleCommit()
      return
    }
    const updates = {
      [`spell_slots_level_${selectedLevel}`]: liveSlots[selectedLevel] - 1,
      wildShapeUses: liveWS + 1,
      [FWD_USED_KEY]: liveRound,
    }
    setRuntimeBatch(name, updates, campaignName)
    addEntry(campaignName, {
      type: 'ability_use',
      characterName: name,
      abilityName: 'Wild Resurgence',
      description: `${name} expended a level ${selectedLevel} spell slot to regain one use of Wild Shape.`,
      timestamp: Date.now(),
    }).catch((e) => { console.error('[resourcePoolModal:log-error]', e) })
    onClose()
  }

  const handleReverse = () => {
    if (!revPrereqsMet) return
    const liveSlots = readCurrentSlots(name, maxSlots)
    const liveWS = computeCurrentWildShape(name, maxWS)
    if (
      liveWS <= 0 ||
      Boolean(getRuntimeValue(name, REV_USED_KEY)) ||
      liveSlots[1] >= maxSlots[1]
    ) {
      refuseStaleCommit()
      return
    }
    const updates = {
      wildShapeUses: liveWS - 1,
      spell_slots_level_1: Math.min(maxSlots[1], liveSlots[1] + 1),
      [REV_USED_KEY]: true,
    }
    setRuntimeBatch(name, updates, campaignName)
    addEntry(campaignName, {
      type: 'ability_use',
      characterName: name,
      abilityName: 'Wild Resurgence',
      description: `${name} expended one use of Wild Shape to regain a level 1 spell slot.`,
      timestamp: Date.now(),
    }).catch((e) => { console.error('[resourcePoolModal:log-error]', e) })
    onClose()
  }

  const archdruidTargetLevel = Math.min(archdruidUses * 2, 9)
  // Regain-direction vacancy gate: only a level with an open slot can receive one.
  const archdruidCanConvert = isArchdruid && archdruidUses > 0 && archdruidUses <= currentWS && currentSlots[archdruidTargetLevel] < maxSlots[archdruidTargetLevel]
  // Archdruid Nature Magician re-entry latch — owner ruling W11(a)
  // (test-maintain-gated.md SESSION 25) REMOVED the fixpass#546 round-scoped
  // marker (wildResurgenceArchdruidUsedRound): Nature Magician carries NO
  // frequency limit in the 2024 PHB, and the round scope imposed a same-round
  // re-conversion cap the rules don't have (out of combat getCurrentCombatRound
  // returns 1, so the cap persisted until combat advanced the round). The
  // #546 same-tick double-press protection now lives HERE — a modal-side ref
  // (#532/#536 held-latch idiom): the ref guards same-tick re-entry, and the
  // latch is claimed before the commit dispatch and HOLDS (no catch-release
  // leg — the commit is fully synchronous, #528). Both hosts unmount this
  // modal on onClose (CharActionModals/CharSpecialActionsModals conditional
  // render), so a fresh open is a fresh ref: re-conversion is unlimited,
  // matching the rules. No render-time face — the marker was never a
  // displayable cap.
  const archdruidCommittedRef = useRef(false)

  const handleArchdruidConvert = () => {
    // #532/#536 re-entry guard: a claimed latch stands a same-tick double-
    // press down (both clicks dispatch before React flushes the onClose
    // unmount — the ref is the only guard in that window).
    if (archdruidCommittedRef.current) return
    if (!archdruidCanConvert) return
    const liveSlots = readCurrentSlots(name, maxSlots)
    const liveWS = computeCurrentWildShape(name, maxWS)
    // The stale-dwell commit re-read (the sibling arms' refuse-before-spend
    // guard, fixpass#546 B-sev-1 lineage): the render-time gates only police
    // the render that produced the button, so a lapsed predicate refuses with
    // zero writes, zero log rows — the modal stays open on the honest copy.
    // NO round-scope used-key here: ruling W11(a) removed the same-round
    // re-conversion cap (see the latch declaration above).
    if (
      archdruidUses <= 0 ||
      archdruidUses > liveWS ||
      liveSlots[archdruidTargetLevel] >= maxSlots[archdruidTargetLevel]
    ) {
      refuseStaleCommit()
      return
    }
    // Claim the latch BEFORE the dispatch (#532 claim-before-dispatch
    // placement). The latch HOLDS — no catch-release leg: the commit path is
    // fully synchronous (setRuntimeBatch mirror-writes the store in-tick,
    // useRuntimeState.js:545-552, and fire-and-forgets the PATCH; the
    // addEntry leg is already .catch'd — #528 no observable settle).
    archdruidCommittedRef.current = true
    const updates = {
      wildShapeUses: liveWS - archdruidUses,
      [`spell_slots_level_${archdruidTargetLevel}`]: Math.min(maxSlots[archdruidTargetLevel], liveSlots[archdruidTargetLevel] + 1),
    }
    setRuntimeBatch(name, updates, campaignName)
    addEntry(campaignName, {
      type: 'ability_use',
      characterName: name,
      abilityName: 'Nature Magician',
      description: `${name} expended ${archdruidUses} Wild Shape use${archdruidUses > 1 ? 's' : ''} to regain a level ${archdruidTargetLevel} spell slot.`,
      timestamp: Date.now(),
    }).catch((e) => { console.error('[resourcePoolModal:log-error]', e) })
    onClose()
  }

  React.useEffect(() => {
    const handleKey = (e) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', handleKey)
    return () => document.removeEventListener('keydown', handleKey)
  }, [onClose])

  // Overlay-family chrome (backlog 2026-12-02 run AB sp-overlay adoption): the
  // root is the shared `.sp-overlay` shell (SavePromptModal.css) so sheet-modal
  // overlay censuses (`.sp-overlay, .popup-overlay`) find this modal like every
  // sibling chooser. The `resource-pool-*` classes stay on the CONTENT (sections,
  // tables, blocked copy, radios) for styling and test locators.
  const overlayRef = useRef(null)
  useOverlayEntranceFocus(overlayRef)

  return (
    <div className="sp-overlay no-print" ref={overlayRef}>
      <div className="sp-modal sp-modal--wide">
        <div className="sp-header">
          <i className="fas fa-leaf"></i> Wild Resurgence
        </div>
        <div className="sp-body">
          <p className="resource-pool-subtitle">Convert between Wild Shape uses and spell slots</p>

          <ForwardConversionSection fwdHasConversion={fwdHasConversion} fwdPrereqsMet={fwdPrereqsMet} currentWS={currentWS} currentSlots={currentSlots} maxSlots={maxSlots} selectedLevel={selectedLevel} setSelectedLevel={setSelectedLevel} canForward={canForward} handleForward={handleForward} />

          <ArchdruidConversionSection isArchdruid={isArchdruid} currentWS={currentWS} currentSlots={currentSlots} maxSlots={maxSlots} archdruidUses={archdruidUses} setArchdruidUses={setArchdruidUses} archdruidTargetLevel={archdruidTargetLevel} archdruidCanConvert={archdruidCanConvert} handleArchdruidConvert={handleArchdruidConvert} />

          <ReverseConversionSection isArchdruid={isArchdruid} revHasConversion={revHasConversion} revPrereqsMet={revPrereqsMet} currentWS={currentWS} revUsedThisRest={revUsedThisRest} revSlotsFull={revSlotsFull} handleReverse={handleReverse} />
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

export default ResourcePoolModal
