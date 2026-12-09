import React from 'react'
import { addEntry } from '../../../services/ui/logService.js'
import { executeHandler } from '../../../services/automation/index.js'
import { consumeMaterial } from '../../../services/rules/spells/materialComponents.js'
import { isFreeCastAuthorized, prepareSpellCast } from '../../../services/rules/spells/spellPreparationService.js'
import { resolveUnpaidConfirmRefusal, addUnpaidCastRefusalRow } from '../useConfirmableFlow.js'
import { triggerForcecage } from '../../../services/rules/features/forcecageService.js'

// Bug (2026-12-01, forcecage/globe/antimagic free casts): these raw confirm
// lanes bypassed payment entirely. Gates arm pendings UNPAID (spellGates.js
// makePending never spends), so — like every paying sibling lane
// (useConfirmableFlow.createConfirmHandler:132-154 and the
// handleTruePolymorphPathSelect block in useComplexSpellHandlers.js) — the
// confirm handler must consume the slot before executing. Respects the
// cantrip short-circuit, the free-cast authorization gate, and the upcast
// effective level.
// Bug (2026-12-09, globe/amf/forcecage confirm free-casts a drained slot): this
// seam DISCARDED the prepareSpellCast result, so a slot drained by a concurrent
// own-character writer while the picker dwelled (consumeBaseSlot honestly spends
// nothing and returns false at zero) still committed the FULL leveled cast for
// free. It now answers the SP-005 unpaid gate exactly like the sibling lanes:
// the refusal string is RETURNED (pending stays armed, the picker stays open on
// its `picker-unpaid-refusal` face) or null when payment/free-cast settled.
async function payConfirmSlot(pending, playerStats, campaignName) {
  if (!pending.spell || pending.spell.level === 0) return null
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
  // Genuinely free lanes (freeCastUsed, quick ritual, psionic) short-circuit
  // inside resolveUnpaidConfirmRefusal — the concentration-recast toggle-off and
  // every other authorized free cast still proceeds unpaid-by-design.
  return resolveUnpaidConfirmRefusal(preparedResult.metaCtx, gateLevel, pending.spellName)
}

export function useAreaEffectHandlers({ createSkipHandler, playerStats, campaignName, cfClearPending, getPending, setPopupHtml }) {
  const handleGlobeConfirm = React.useCallback(async (result) => {
    const pending = getPending('globe')
    if (!pending) return

    // SP-005: an unpaid leveled cast REFUSES here — one `<spell>_refused` audit
    // row, no spell row, no effect rows, zero slot bytes. Pending is deliberately
    // NOT cleared, so the picker stays open on its `picker-unpaid-refusal` face
    // for re-selection or Skip (the unpaid-skip law keeps that zero-write).
    const refusal = await payConfirmSlot(pending, playerStats, campaignName)
    if (refusal) {
      addUnpaidCastRefusalRow(campaignName, playerStats.name, pending.spellName, refusal)
      return refusal
    }

    cfClearPending('globe')

    addEntry(campaignName, {
      type: 'spell',
      characterName: playerStats.name,
      targetName: result?.[0] || null,
      targets: result || [],
      spellName: pending.spellName,
      spellLevel: pending.spellLevel || 0,
      castingTime: pending.castingTime,
      timestamp: Date.now(),
    }).catch((e) => { console.error("[useAreaEffectHandlers:log-error]", e); })

    const action = {
      name: pending.spellName,
      spell: pending.spell,
      automation: { type: 'globe_of_invulnerability', range: pending.range },
      metaCtx: { creatures: result },
    }
    const popup = await executeHandler(action, playerStats, campaignName, null)

    if (popup && setPopupHtml) {
      setPopupHtml(popup.payload)
    }
  }, [playerStats, campaignName, cfClearPending, getPending, setPopupHtml])

  const handleForcecageConfirm = React.useCallback(async (result) => {
    const pending = getPending('forcecage')
    if (!pending) return

    // SP-005: unpaid leveled cast refuses before any spend — the Ruby Dust
    // material is NOT consumed either (nothing was paid for).
    const refusal = await payConfirmSlot(pending, playerStats, campaignName)
    if (refusal) {
      addUnpaidCastRefusalRow(campaignName, playerStats.name, pending.spellName, refusal)
      return refusal
    }

    cfClearPending('forcecage')
    await consumeMaterial(playerStats, 'Ruby Dust (1,500 gp)', campaignName)

    addEntry(campaignName, {
      type: 'spell',
      characterName: playerStats.name,
      targetName: result?.[0] || null,
      targets: result || [],
      spellName: pending.spellName,
      spellLevel: pending.spellLevel || 0,
      castingTime: pending.castingTime,
      timestamp: Date.now(),
    }).catch((e) => { console.error("[useAreaEffectHandlers:log-error]", e); })

    // The #1365 ruleset branch owns the Forcecage diskRow envelope SOLELY in
    // forcecageService.js — this lane previously hardcoded the 2024 block
    // ('Concentration, up to 1 hour', concentration true, ruleset '2024')
    // straight against executeHandler, so a 5e host casting through the area
    // helper persisted the 2024 concentration envelope (te concentration +
    // board-row addConcentration) that the 5e disk row (spells.json '1 hour',
    // concentration FALSE) forbids — bug-5e-forcecage-stamps-2024-concentration-
    // envelope. Delegate to the service exactly like the gated sibling lanes
    // that call their trigger service (useComplexSpellHandlers.js:183
    // handleBanishmentConfirm → triggerBanishment): same playerStats the sheet
    // renders, one branch producer.
    const popup = await triggerForcecage(pending.spell, { creatures: result }, playerStats, campaignName, null)

    if (popup && setPopupHtml) {
      setPopupHtml(popup.payload)
    }
  }, [playerStats, campaignName, cfClearPending, getPending, setPopupHtml])

  const handleAntimagicFieldConfirm = React.useCallback(async (result) => {
    const pending = getPending('antimagicField')
    if (!pending) return

    // SP-005: unpaid leveled cast refuses — see handleGlobeConfirm.
    const refusal = await payConfirmSlot(pending, playerStats, campaignName)
    if (refusal) {
      addUnpaidCastRefusalRow(campaignName, playerStats.name, pending.spellName, refusal)
      return refusal
    }

    cfClearPending('antimagicField')

    addEntry(campaignName, {
      type: 'spell',
      characterName: playerStats.name,
      targetName: result?.[0] || null,
      targets: result || [],
      spellName: pending.spellName,
      spellLevel: pending.spellLevel || 0,
      castingTime: pending.castingTime,
      timestamp: Date.now(),
    }).catch((e) => { console.error("[useAreaEffectHandlers:log-error]", e); })

    const action = {
      name: pending.spellName,
      spell: pending.spell,
      automation: { type: 'antimagic_field', range: pending.range },
      metaCtx: { creatures: result },
    }
    const popup = await executeHandler(action, playerStats, campaignName, null)

    if (popup && setPopupHtml) {
      setPopupHtml(popup.payload)
    }
  }, [playerStats, campaignName, cfClearPending, getPending, setPopupHtml])

  const handleStinkingCloudConfirm = React.useCallback(async (pending, result) => {
    const action = {
      name: pending.spellName,
      spell: pending.spell,
      automation: { type: 'stinking_cloud', saveDc: pending.spellSaveDc || playerStats.spellAbilities?.saveDc || 8 + (playerStats.proficiency || 2), saveType: 'CON' },
      metaCtx: { targets: result },
    }
    await executeHandler(action, playerStats, campaignName, null)
  }, [playerStats, campaignName])

  const handleConfusionConfirm = React.useCallback(async (pending, result) => {
    const targetNames = Array.isArray(result) ? result : [result]
    const action = {
      name: pending.spellName,
      spell: pending.spell,
      automation: { type: 'confusion', saveDc: pending.spellSaveDc || playerStats.spellAbilities?.saveDc || 8 + (playerStats.proficiency || 2), saveType: 'WIS' },
      metaCtx: { targets: targetNames, metamagicHeighten: pending.metamagicHeighten },
    }
    const popup = await executeHandler(action, playerStats, campaignName, null)
    if (popup?.payload && setPopupHtml) {
      setPopupHtml(popup.payload)
    }
  }, [playerStats, campaignName, setPopupHtml])

  const handleSleetStormConfirm = React.useCallback(async (pending, result) => {
    const action = {
      name: pending.spellName,
      spell: pending.spell,
      automation: { type: 'sleet_storm', saveDc: pending.spellSaveDc || playerStats.spellAbilities?.saveDc || 8 + (playerStats.proficiency || 2), saveType: 'DEX' },
      metaCtx: { targets: result },
    }
    await executeHandler(action, playerStats, campaignName, null)
  }, [playerStats, campaignName])

  const handleGlobeSkip = createSkipHandler('globe', (pending) => pending.creatureTargets)
  const handleForcecageSkip = createSkipHandler('forcecage', (pending) => pending.creatureTargets)
  const handleAntimagicFieldSkip = createSkipHandler('antimagicField', (pending) => pending.creatureTargets)

  return {
    handleGlobeConfirm, handleGlobeSkip,
    handleForcecageConfirm, handleForcecageSkip,
    handleAntimagicFieldConfirm, handleAntimagicFieldSkip,
    handleStinkingCloudConfirm,
    handleConfusionConfirm,
    handleSleetStormConfirm,
  }
}
