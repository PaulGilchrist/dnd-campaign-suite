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

// Dedicated to the 2024 Moonlight Step resource_pool automation. Disk law
// (public/data/2024/classes.json "conversionRate": "level_2_plus", description
// "expending level 2+ spell slot") authors exactly one conversion rate, so the
// former conversionRate switch whose else-branch returned all levels (incl. 1)
// was a fantasy read no disk data could ever trigger — removed (test-maintain 🗑 #145).
// Honest clamp at DISPLAY (house idiom: ResourcePoolModal.jsx, WildCompanion
// Modal.jsx, FontOfMagicModal.jsx). Writers census never exceed max at write
// time — this modal Math.min(maxUses, currentUses + 1), tempTeleportHandler
// .js decrements, long rest null-re-arms via LONG_REST_RESOURCES
// (restRules-constants.js), TrackedResourceInput clamps via HiddenInput.jsx —
// but max is dynamic (wisGatedPool over the WIS modifier, trackedResources
// .js), so a WIS drop leaves a higher stored count transiently legal. Not
// writer corruption: silent clamp, no console.error. Shared by the render-time
// face AND the commit-time re-read (single source of truth).
function computeCurrentMoonlightUses(name, maxUses) {
  const stored = getRuntimeValue(name, 'moonlightStepUses')
  return stored != null ? Math.min(maxUses, Number(stored)) : maxUses
}

function MoonlightStepResourceModal({ playerStats, campaignName, onClose }) {
  const name = playerStats.name

  const maxSlots = (() => {
    const slots = {}
    for (let lvl = 1; lvl <= 9; lvl++) {
      slots[lvl] = playerStats.spellAbilities?.[`spell_slots_level_${lvl}`] || 0
    }
    return slots
  })()

  const currentSlots = readCurrentSlots(name, maxSlots)

  const maxUses = playerStats._trackedResources?.moonlightStepUses?.max || 0
  const currentUses = computeCurrentMoonlightUses(name, maxUses)

  const [selectedLevel, setSelectedLevel] = React.useState(2)

  // conversionRate 'level_2_plus' per disk: only levels 2-9 can fund a conversion.
  const availableSlots = (() => {
    const result = {}
    for (let lvl = 2; lvl <= 9; lvl++) {
      result[lvl] = currentSlots[lvl]
    }
    return result
  })()

  // Regain-direction vacancy gate (the 97ba96385 Wild Resurgence law, ported
  // per bug-moonlightstep-restore-at-full-pool-wastes-slot-fakes-regain-row):
  // restoring onto a FULL uses pool regains nothing, so the conversion must
  // not spend a spell slot. Block the whole section with honest copy instead
  // of letting the Math.min clamp silently forfeit the regain.
  const usesPoolFull = currentUses >= maxUses
  const canConvert = !usesPoolFull && availableSlots[selectedLevel] > 0

  // Live-adoption (the 52e60a1aa open-modal echo era, ResourcePoolModal's
  // 12decd2f8 idiom): the modal may dwell across an external seam — a rest or
  // a cast on another tab rewrites this character's buckets and the
  // change-<campaign>-<char> echo lands in the client mirror. Any bucket
  // change re-renders so the render-time reads above re-anchor every face
  // (radio disabled, honest counts) immediately.
  const [, setStoreTick] = React.useState(0)
  React.useEffect(() => {
    const reReadHandler = () => setStoreTick(t => t + 1)
    const removeListener = addStorageChangeListener(name, reReadHandler)
    return () => removeListener()
  }, [name])

  // Stale-dwell commit guard (healingHandler.gateMonkHealCommit refuse-before-
  // spend precedent, bug-resourcepool-siblings-stale-dwell-commit-revives-
  // spend-hazards): the render-time gate only polices the render that produced
  // the button, and the echo can lag the press. Re-read the live buckets at
  // commit time, re-run the same availability predicate, and on refusal spend
  // NOTHING — zero writes, zero log rows, modal stays open; the tick re-render
  // flips the face to the honest disabled copy. Commits write from the live
  // values so a fresher server-side bucket is never stomped.
  const refuseStaleCommit = () => setStoreTick(t => t + 1)

  // Same-tick double-press latch (ArcaneWardRestoreModal fixpass#528 B4 idiom
  // — the direct SYNC setRuntimeBatch commit shape; fixpass#548 fourth-key
  // consumption class, member 1): handleConvert is fully synchronous — the
  // setRuntimeBatch mirror-write (useRuntimeState.js:545-552) + .catch'd
  // addEntry + unconditional onClose all run in one tick — so a same-tick
  // double-press re-enters against the stale render closure: the second
  // press's live re-read still PASSES whenever the window holds (≥2 slots at
  // the selected level, ≥2 pool room) and DOUBLE-CONSUMES the slot while
  // DOUBLE-RESTORING a use. Why NOT the ResourcePoolModal round-scoped
  // used-key sibling: the disk rules author NO frequency limit on this
  // conversion, so a round-scoped marker would add an owner-visible
  // once-per-round restriction (and block a legitimate reopen-and-convert),
  // while a persistent modal-scoped marker is not whitelist-compatible
  // (rest-list clearing lives outside this file). The component-local ref
  // matches the member's own single-payment semantics: the host unmounts on
  // the settle (CharActionModals payload gate — a fresh latch per open), so
  // a fresh instance is free by construction. The latch HOLDS (#519
  // per-member reject-assessment): nothing here can reject — setRuntimeBatch
  // mirror-writes sync and fire-and-forgets the PATCH, addEntry is .catch'd,
  // onClose fires unconditionally — so no catch-release leg exists (#528
  // observable-settle rule). Set AFTER every refuse gate: a stale-dwell
  // refusal spends nothing and leaves the press re-armable. No committed-face
  // chrome (the family's dispatched-state disabled faces): the unconditional
  // onClose unmounts this modal in the same tick, so a committed face would
  // never be observable.
  const dispatchedRef = useRef(false)

  const handleConvert = () => {
    if (!canConvert || dispatchedRef.current) return
    const liveSlots = readCurrentSlots(name, maxSlots)
    const liveUses = computeCurrentMoonlightUses(name, maxUses)
    // Re-run BOTH render-time predicates against the live buckets (slot
    // availability AND the vacancy gate) — a mid-dwell restore (long rest,
    // another tab) that filled the pool must refuse zero-write/zero-log too.
    if (liveSlots[selectedLevel] <= 0 || liveUses >= maxUses) {
      refuseStaleCommit()
      return
    }
    dispatchedRef.current = true
    const newUses = Math.min(maxUses, liveUses + 1)
    const updates = {
      [`spell_slots_level_${selectedLevel}`]: liveSlots[selectedLevel] - 1,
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
            {/* Blocked face mirrors the parent ResourcePoolModal sections
                (97ba96385): full pool ⇒ honest copy, CTA gone entirely. */}
            {usesPoolFull ? (
              <p className="resource-pool-blocked">Your Moonlight Step uses are already full.</p>
            ) : (
              <>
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
              </>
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

export default MoonlightStepResourceModal
