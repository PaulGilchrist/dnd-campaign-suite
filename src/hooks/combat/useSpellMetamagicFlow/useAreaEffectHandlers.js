import React from 'react'
import { executeHandler } from '../../../services/automation/index.js'
import { consumeMaterial } from '../../../services/rules/spells/materialComponents.js'
import { triggerForcecage } from '../../../services/rules/features/forcecageService.js'

// Bug history (2026-12-01 free casts / 2026-12-09 drained-slot free cast): these
// three area lanes once paid inline via a bespoke payConfirmSlot and stamped
// their OWN type:'spell' row. Consolidated 2026-12-09 (run CK maintainability
// remainder) onto the ONE shared confirm seam (useConfirmableFlow
// .createConfirmHandler — the same consumer pattern as
// useComplexSpellHandlers.handleAnimalShapesTargetConfirm): the SP-005
// unpaid-refusal face (picker stays open, pending stays armed, one
// `<spell>_refused` audit row, zero slot bytes), the single-canonical-row law
// (paid level via paidSpellLevel, CLA-086) and the slot payment all come from
// the seam — nothing here duplicates it. The genuinely-free lanes
// (freeCastUsed/quickRitualUsed/_psionicUsed) still short-circuit unpaid-by-
// design inside resolveUnpaidConfirmRefusal, cantrip-shaped pendings still pay
// nothing, and Skip stays the unpaid-zero-write lane (createSkipHandler).
export function useAreaEffectHandlers({ createConfirmHandler, createSkipHandler, playerStats, campaignName, setPopupHtml }) {
  // The area pickers stamp the CHOSEN roster subset (the confirm result), not
  // the armed full candidate list — the pre-consolidation row bytes.
  const pickedTargets = (pending, result) => result || []

  const handleGlobeConfirm = createConfirmHandler('globe', async (pending, result) => {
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
  }, pickedTargets)

  const handleForcecageConfirm = createConfirmHandler('forcecage', async (pending, result) => {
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
  }, pickedTargets, {
    // The Ruby Dust material is consumed once payment settled (an unpaid
    // refusal never reaches this hook — nothing was paid for) and BEFORE the
    // canonical spell row, keeping the pre-consolidation material_consumed →
    // spell ledger row order byte-identical.
    beforeCastLog: () => consumeMaterial(playerStats, 'Ruby Dust (1,500 gp)', campaignName),
  })

  const handleAntimagicFieldConfirm = createConfirmHandler('antimagicField', async (pending, result) => {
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
  }, pickedTargets)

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
