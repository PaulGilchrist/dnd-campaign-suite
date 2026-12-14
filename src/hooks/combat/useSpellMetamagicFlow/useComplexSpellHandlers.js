import React from 'react'
import { addEntry } from '../../../services/ui/logService.js'
import { isFreeCastAuthorized } from '../../../services/rules/spells/spellPreparationService.js'
import { prepareSpellCast } from '../../../services/rules/spells/spellPreparationService.js'
import { resolveUnpaidConfirmRefusal, addUnpaidCastRefusalRow } from '../useConfirmableFlow.js'
import { applyAnimalShapes } from '../../../services/automation/handlers/spells/animalShapesService.js'
import { applyTruePolymorph } from '../../../services/automation/handlers/spells/truePolymorphService.js'

// SP-005 unpaid-commit gate (bug-magic-missile-dart-confirm-commits-unpaid-at-
// zero-slots, 2026-12-03): this lane pays at dart-popup Confirm (CLA-389), so a
// concurrent tab draining the slot while the popup dwells makes consumeBaseSlot
// honestly report slotConsumed:false — previously onExecute fired anyway (full
// volley, zero payment). Mirrors the summon leaf's resolveUnpaidSummonRefusal
// (summonSpiritHandler.js): free/psionic/quick-ritual casts stay allowed and an
// UNSTAMPED metaCtx (undefined — cantrip early-return, mocked/unstamped callers)
// never refuses; only an explicit false means the leveled cast could not pay.
function resolveUnpaidMagicMissileRefusal(metaCtx, slotLevel, spellName) {
  if (metaCtx.freeCastUsed === true || metaCtx.quickRitualUsed === true || metaCtx._psionicUsed === true) return null
  if (metaCtx.slotConsumed === false) {
    return `No spell slot available at level ${slotLevel} — ${spellName} refused.`
  }
  return null
}

export function useComplexSpellHandlers({ createConfirmHandler, playerStats, campaignName, cfClearPending, getPending, cfSetPending, setPopupHtml, onExecute }) {
  const handleAnimalShapesTargetConfirm = createConfirmHandler('animalShapes', async (pending, result) => {
    const targetNames = Array.isArray(result) ? result : [result]
    if (!targetNames.length) return
    setPopupHtml({
      type: 'animal_shapes_target_selection',
      targets: targetNames,
      casterName: playerStats.name,
      campaignName,
      spell: pending.spell,
      spellLevel: pending.spellLevel,
      maxCR: pending.maxCR || 4,
    })
  }, (pending) => pending.creatureTargets)

  const handleAnimalShapesBeastConfirm = React.useCallback(async (targetBeastMap) => {
    await applyAnimalShapes({
      targetBeastMap,
      casterName: playerStats.name,
      spell: getPending('animalShapes')?.spell,
      playerStats,
      campaignName,
    })
    // ASLAN-2 (2026-11-29): the old ok:true stamp of
    // animalShapesConcentrationActive/animalShapesConcentrationDc is DELETED —
    // repo-wide grep proved no reader anywhere (components, services, server
    // key validators) and the 8+prof+CON formula contradicted the SP-103
    // concentration-stamp twin the service itself owns
    // (animalShapesService.js stampShapechangeConcentration posture).
    setPopupHtml(null)
  }, [playerStats, campaignName, setPopupHtml, getPending])

  const handleTruePolymorphPathSelect = React.useCallback(async (path) => {
    const pending = getPending('truePolymorph')
    if (!pending) return
    if (path === 'object_into_creature') {
      const isCantrip = (pending.spell?.level === 0)
      if (!isCantrip && pending.spell) {
        const upcastLevel = pending.spell.upcastLevel
        const isUpcast = upcastLevel != null && upcastLevel !== pending.spell.level
        const gateLevel = isUpcast ? upcastLevel : (pending.spell.level ?? pending.spellLevel ?? 0)
        const freeCastAuthorized = isFreeCastAuthorized(playerStats.name, pending.spellName, gateLevel, playerStats, campaignName)
        const preparedResult = await prepareSpellCast(pending.spell, {}, {
          playerName: playerStats.name,
          playerStats,
          campaignName,
          isUpcast,
          upcastLevel,
          freeCastAuthorized,
        })
        // SP-005 (see resolveUnpaidConfirmRefusal): previously this leg DISCARDED
        // the prepared result entirely, so a slot drained mid-dwell still applied
        // the leveled cast unpaid. Refuse: one automation row, zero slot bytes,
        // pending stays armed so the path modal remains open for re-selection/Cancel
        // (the refusal string is RETURNED for the modal's sp-note face).
        const refusal = resolveUnpaidConfirmRefusal(preparedResult.metaCtx, gateLevel, pending.spellName)
        if (refusal) {
          addUnpaidCastRefusalRow(campaignName, playerStats.name, pending.spellName, refusal)
          return refusal
        }
      }
      cfClearPending('truePolymorph')
      const popup = await applyTruePolymorph(pending.spell, {
        truePolymorphTarget: null,
        truePolymorphPath: path,
        characters: pending.characters || [],
      }, playerStats, campaignName, null)
      if (popup?.payload && setPopupHtml) {
        setPopupHtml(popup.payload)
      }
      return
    }
    cfSetPending('truePolymorph', { ...pending, path })
  }, [getPending, cfSetPending, cfClearPending, playerStats, campaignName, setPopupHtml])

  const handleTruePolymorphTargetConfirm = createConfirmHandler('truePolymorph', async (pending, result) => {
    if (!pending?.spell) {
      console.error('[useComplexSpellHandlers] handleTruePolymorphTargetConfirm: no pending spell')
      return
    }
    const targetName = Array.isArray(result) ? result[0] : result
    const path = pending.path || 'creature_to_creature'
    const popup = await applyTruePolymorph(pending.spell, {
      truePolymorphTarget: targetName || null,
      truePolymorphPath: path,
      characters: pending.characters || [],
      slotLevel: pending.spellLevel || pending.spell.level || 9,
    }, playerStats, campaignName, null)
    if (popup?.payload && setPopupHtml) {
      setPopupHtml(popup.payload)
    }
  }, (pending) => pending.creatureTargets)

  const handleMagicMissileConfirm = React.useCallback(async (result) => {
    const pending = getPending('magicMissile')
    if (!pending) return

    const { spell } = pending
    const distribution = result.distribution

    const hasAnyTargets = Object.values(distribution).some(v => v > 0)
    if (!hasAnyTargets) {
      // Pre-existing face: an empty volley dismisses the popup (pending cleared,
      // nothing paid — payment only runs below).
      cfClearPending('magicMissile')
      return
    }

    // SP-075: thread the popup's chosen upcast level through the lane (CLA-312
    // byte-shape, mirrors consumeBarkskinSlot) — previously isUpcast:false made
    // prepareSpellCast pay the base lv1 slot and executeMagicMissile roll 3 darts
    // even when a higher level was selected.
    const upcastLevel = spell.upcastLevel
    const isUpcast = upcastLevel != null && upcastLevel !== spell.level
    const slotLevel = isUpcast ? upcastLevel : (spell.level || 1)
    const finalMetaCtx = { magicMissileDistribution: distribution, slotLevel }
    // CLA-389: the magic-missile gate early-returns before gateMetamagic's generic
    // prepareSpellCast, so the slot was never paid here. Mirror the gated chooser
    // lane (useConfirmableFlow.createConfirmHandler).
    const freeCastAuthorized = isFreeCastAuthorized(playerStats.name, spell.name, slotLevel, playerStats, campaignName)
    const preparedResult = await prepareSpellCast(spell, finalMetaCtx, {
      playerName: playerStats.name,
      playerStats,
      campaignName,
      isUpcast,
      upcastLevel,
      freeCastAuthorized,
    })
    // SP-005 (see resolveUnpaidMagicMissileRefusal): refuse the unpaid volley with
    // zero damage, one automation refusal row and zero slot bytes — pending is
    // deliberately NOT cleared, so the dart popup stays open for re-selection or
    // Cancel (the unpaid-skip law keeps that dismiss zero-write). The refusal
    // string is RETURNED so the popup renders it with its own sp-note blocked-copy
    // face (the 58abb0dfe mm-current-target-blocked pattern on this popup). A
    // refusal reaches here with NO writes: consumeBaseSlot's false branch spends
    // nothing and Magic Missile never touches concentration/material legs.
    const refusal = resolveUnpaidMagicMissileRefusal(preparedResult.metaCtx, slotLevel, spell.name)
    if (refusal) {
      addEntry(campaignName, {
        type: 'automation',
        characterName: playerStats.name,
        automationType: 'magic_missile_refused',
        name: spell.name,
        description: `${playerStats.name} — ${refusal}`,
        timestamp: Date.now(),
      }).catch((e) => { console.error("[useComplexSpellHandlers:log-error]", e); })
      return refusal
    }

    cfClearPending('magicMissile')
    onExecute(preparedResult.modifiedSpell, preparedResult.metaCtx)
  }, [getPending, onExecute, cfClearPending, playerStats, campaignName])

  const handleMagicMissileSkip = React.useCallback(() => {
    cfClearPending('magicMissile')
  }, [cfClearPending])

  const handleTruePolymorphSkip = React.useCallback(() => {
    cfClearPending('truePolymorph')
  }, [cfClearPending])

  return {
    handleAnimalShapesTargetConfirm,
    handleAnimalShapesBeastConfirm,
    handleTruePolymorphPathSelect,
    handleTruePolymorphTargetConfirm,
    handleTruePolymorphSkip,
    handleMagicMissileConfirm,
    handleMagicMissileSkip,
  }
}
