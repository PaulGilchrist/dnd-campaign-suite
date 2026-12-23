import React from 'react'
import { addEntry } from '../../../services/ui/logService.js'
import { rollbackSpellSlot } from '../useConfirmableFlow.js'
import { applyEnhanceAbilityEffect } from '../../../services/automation/index.js'
import { applyProtectionFromEnergyHandler } from '../../../services/automation/index.js'
import { applyResistanceEffect, applyResistanceSaveBonusEffect } from '../../../services/automation/index.js'
import { isFreeCastAuthorized, prepareSpellCast } from '../../../services/rules/spells/spellPreparationService.js'
import { getCombatSummary } from '../../../services/encounters/combatData.js'
import { setRuntimeValue } from '../../runtime/useRuntimeState.js'

// B4-6c (PP169/#398 Wave 19 — B4-6b's follow-on #1): the confirm-lane
// cast-event gap B4-6b closed for the gated SIMPLE family extends to the three
// TWO-STAGE lanes (resistance/protectionFromEnergy/enhanceAbility) — bespoke
// stage-machine confirms that dispatch their effect handlers directly, never
// reaching executeSpellCast's central lastSpellCast stamp (#789) — the
// creature_within_5ft_casts_spell trigger gate (reactionDamageHandler.js
// gateNearbySpellCast — the Mage Slayer face) stayed blind to these casts.
// PROCEEDING-FACE-ONLY stamp mirroring useSimpleSpellHandlers.js's
// stampConfirmLaneSpellCast idiom (the blessHandler.js circular-import
// precedent: the key literal is mirrored locally; it is already registered in
// CAMPAIGN_KEYS). The no-target guard faces (EA ability/target parks, PfE
// no-target) return before any cast write — a blocked cast is not a cast —
// and the Skip lanes stamp nothing. Resistance's no-target face is NOT a
// blocked face: the lane logs its cast row on both faces (run2#1733 law —
// "every automation logs"), so the stamp follows the row there too.
const LAST_SPELL_CAST_KEY = 'lastSpellCast';

function stampConfirmLaneSpellCast(spellName, playerStats, campaignName) {
  setRuntimeValue('campaign', LAST_SPELL_CAST_KEY, {
    casterName: playerStats.name,
    spellName,
    round: getCombatSummary(campaignName)?.round ?? 1,
    timestamp: Date.now(),
  }, campaignName);
}

// Charter Class A (B5-13 no-fallback law — #1080 slot-level family, S193/#1218
// spellLevel sibling-tail census): the retired `pending.spellLevel || 0` tails
// in this file laundered a pending with NO spellLevel into a fabricated
// level-0 refund (rollbackSpellSlot credits spell_slots_level_0 / the
// free-cast resource) + a level-0 cast row. Census: every production arm site
// for these three lanes stamps a numeric spellLevel (makePending validates
// spell.level and throws on nullish — spellGateHelpers.js:111-114), so the
// tails fired only on un-armable corrupt shapes — and the laundered 0 WOULD
// reach the slot ledger + the chronicle. This is the two-stage lane's belt per
// #1215's refuseCorruptSkipPending template. Validate-first (== null — a legal
// level 0, i.e. Resistance's own cantrip pending, flows through), loud
// console.error naming the defect + the corrupt pending, honest refusal
// (true — the handler returns BEFORE the writes; the unpaid-skip law's
// dismiss-without-money-writes precedent).
function refuseCorruptPendingSpellLevel(pending, seam) {
  if (pending.spellLevel == null) {
    console.error(`[useTwoStageHandlers] ${seam}: refusing for "${pending.spellName}" — pending.spellLevel is missing; corrupt pending. No cast row, no rollback, no write.`);
    return true;
  }
  return false;
}

// Slot-owe fix (bug-enhance-ability-stone-skin-confirms-never-pay, owner ruling
// 2026-11-15): the EA confirm previously consumed NOTHING — a 2nd-level
// concentration spell was castable unbounded per rest. Pay exactly one casting
// resource through the canonical seam at the FINAL confirm only (ability-select
// stays pay-free), mirroring the SP-093 PFEG leg (handleProtectionFromEnergyTypeSelect)
// + createConfirmHandler's pay block (useConfirmableFlow.js): same options shape,
// CLA-312 effective-level
// free-cast-authorization gate, upcast level paid via prepareSpellCast (CLA-086:
// pending.spell.upcastLevel when carried). A zero-slot caster writes nothing here
// (consumeBaseSlot/consumeUpcastSlot floor-guard) — same precedent answer as
// PFEG/Revivify: the resource refusal face lives in SpellDetailPopup's canCast
// gate ("No spell slots available for this level."), not in the confirm lane.
async function consumeEnhanceAbilitySlot(pending, playerStats, campaignName) {
  const isCantrip = (pending.spell?.level === 0)
  if (isCantrip || !pending.spell) return
  const upcastLevel = pending.spell.upcastLevel
  const isUpcast = upcastLevel != null && upcastLevel !== pending.spell.level
  // CLA-312: gate free-cast authorization on the EFFECTIVE cast level.
  const gateLevel = isUpcast ? upcastLevel : (pending.spell.level ?? pending.spellLevel ?? 0)
  const freeCastAuthorized = isFreeCastAuthorized(playerStats.name, pending.spellName, gateLevel, playerStats, campaignName)
  await prepareSpellCast(pending.spell, {}, {
    playerName: playerStats.name,
    playerStats,
    campaignName,
    isUpcast,
    upcastLevel,
    freeCastAuthorized,
  })
  // Canonical PAID stamp (73bc0c5e7 money-flag law, mirrors createConfirmHandler):
  // the skip gates read pending.slotConsumed; payment only runs at confirm, so a
  // pre-confirm Skip never inherits the flag and stays the zero-write dismiss.
  pending.slotConsumed = true
}

export function useTwoStageHandlers({ playerStats, campaignName, cfClearPending, getPending, setPopupHtml }) {
  const [resistanceStage, setResistanceStage] = React.useState(null)
  const [resistanceSelectedTargets, setResistanceSelectedTargets] = React.useState([])
  const [protectionFromEnergyStage, setProtectionFromEnergyStage] = React.useState(null)
  const [protectionFromEnergySelectedTarget, setProtectionFromEnergySelectedTarget] = React.useState(null)
  const [enhanceAbilityStage, setEnhanceAbilityStage] = React.useState(null)
  const [enhanceAbilitySelectedAbility, setEnhanceAbilitySelectedAbility] = React.useState(null)

  React.useEffect(() => {
    if (getPending('resistance') && resistanceStage === null) {
      setResistanceStage('target')
    }
  }, [getPending, resistanceStage])

  React.useEffect(() => {
    if (getPending('protectionFromEnergy') && protectionFromEnergyStage === null) {
      setProtectionFromEnergyStage('target')
    }
  }, [getPending, protectionFromEnergyStage])

  React.useEffect(() => {
    if (getPending('enhanceAbility') && enhanceAbilityStage === null) {
      setEnhanceAbilityStage('ability')
    }
  }, [getPending, enhanceAbilityStage])

  const handleResistanceTargetSelect = React.useCallback(async (targetName) => {
    const pending = getPending('resistance')
    // B1-3 (2014/5e lane — owner ruling 2026-12-20): no damage-type chooser —
    // the cast COMPLETES at target-select (the target adds a d4 to one saving
    // throw of its choice, then the spell ends). The 2024 chooser lane advances
    // to the 'type' stage exactly as before (effectMode 'damage_reduction', or
    // an unmarked pending — the gate is the sole producer and always stamps).
    if (pending?.effectMode === 'save_bonus') {
      if (refuseCorruptPendingSpellLevel(pending, 'handleResistanceTargetSelect')) return
      cfClearPending('resistance')
      setResistanceStage(null)
      addEntry(campaignName, {
        type: 'spell',
        characterName: playerStats.name,
        targetName,
        targets: [targetName],
        spellName: pending.spellName,
        spellLevel: pending.spellLevel,
        castingTime: pending.castingTime,
        timestamp: Date.now(),
      }).catch((e) => { console.error("[useTwoStageHandlers:log-error]", e); })
      await applyResistanceSaveBonusEffect(
        { name: pending.spellName, spell: pending.spell, automation: { type: 'resistance_save_bonus' } },
        playerStats,
        campaignName,
        targetName
      )
      stampConfirmLaneSpellCast(pending.spellName, playerStats, campaignName)
      return
    }
    setResistanceSelectedTargets([targetName])
    setResistanceStage('type')
  }, [playerStats, campaignName, cfClearPending, getPending])

  const handleResistanceTypeSelect = React.useCallback(async (damageType) => {
    const pending = getPending('resistance')
    if (!pending) return
    // B1-3: the 2014 lane completes at target-select — a type-select on it is
    // a stage-machine misfire (the 'type' stage never arms for it); zero writes.
    if (pending.effectMode === 'save_bonus') return
    // Charter Class A (S193/#1218 census): the corrupt-pending belt for this
    // lane's confirm leg — see refuseCorruptPendingSpellLevel.
    if (refuseCorruptPendingSpellLevel(pending, 'handleResistanceTypeSelect')) return

    // Resistance target normalization (test-maintain-bugs run2#1733): the selection
    // state is ALWAYS an array ([] at rest, [targetName] after the stage-1 select),
    // so the old length>0 else-wrap produced [[]] on the no-target face — the
    // `targets[0] || null` cast-row fallback could never fire ([] is truthy) and the
    // empty array leaked into the log row AND applyResistanceEffect's target loop.
    // The no-target face now yields targets = []: cast row targetName null, the
    // effect loop runs zero times. With-target face is unchanged.
    const targets = resistanceSelectedTargets
    cfClearPending('resistance')
    setResistanceStage(null)
    setResistanceSelectedTargets([])

    addEntry(campaignName, {
      type: 'spell',
      characterName: playerStats.name,
      targetName: targets[0] || null,
      targets,
      spellName: pending.spellName,
      spellLevel: pending.spellLevel,
      castingTime: pending.castingTime,
      timestamp: Date.now(),
    }).catch((e) => { console.error("[useTwoStageHandlers:log-error]", e); })

    for (const target of targets) {
      await applyResistanceEffect(
        { name: pending.spellName, spell: pending.spell, automation: { type: 'damage_reduction', reductionExpression: '1d4', damageTypes: [], trigger: 'damage_taken_of_chosen_resistance_type' } },
        playerStats,
        campaignName,
        target,
        damageType
      )
    }
    stampConfirmLaneSpellCast(pending.spellName, playerStats, campaignName)
  }, [playerStats, campaignName, cfClearPending, getPending, resistanceSelectedTargets])

  const handleResistanceSkip = React.useCallback(() => {
    const pending = getPending('resistance')
    if (!pending) return
    cfClearPending('resistance')
    setResistanceStage(null)
    setResistanceSelectedTargets([])

    // Paid-state gate (2026-11-15 unpaid-skip law, see useConfirmableFlow
    // createSkipHandler): the two-stage gate arms UNPAID (this lane pays nothing
    // at confirm either — Resistance is a FREE_CAST_SPELLS cantrip), so the old
    // unconditional log+rollback credited a free-cast resource that was never
    // spent. Skip is now a zero-write dismiss; the refund pair stays
    // byte-identical for a genuinely paid pending.
    if (!pending.slotConsumed) return

    // Charter Class A (S193/#1218 census): the corrupt-pending belt for the
    // paid leg — see refuseCorruptPendingSpellLevel.
    if (refuseCorruptPendingSpellLevel(pending, 'handleResistanceSkip')) return

    rollbackSpellSlot(playerStats.name, pending.spellName, pending.spellLevel, playerStats, campaignName)

    addEntry(campaignName, {
      type: 'spell',
      characterName: playerStats.name,
      targetName: null,
      spellName: pending.spellName,
      spellLevel: pending.spellLevel,
      castingTime: pending.castingTime,
      timestamp: Date.now(),
    }).catch((e) => { console.error("[useTwoStageHandlers:log-error]", e); })
  }, [playerStats, campaignName, cfClearPending, getPending])

  const handleProtectionFromEnergyTargetSelect = React.useCallback(async (targetName) => {
    setProtectionFromEnergySelectedTarget(targetName)
    setProtectionFromEnergyStage('type')
  }, [])

  const handleProtectionFromEnergyTypeSelect = React.useCallback(async (damageType) => {
    const pending = getPending('protectionFromEnergy')
    if (!pending || !protectionFromEnergySelectedTarget) return
    // Charter Class A (S193/#1218 census): the corrupt-pending belt for this
    // lane's confirm leg — see refuseCorruptPendingSpellLevel.
    if (refuseCorruptPendingSpellLevel(pending, 'handleProtectionFromEnergyTypeSelect')) return

    const targetName = protectionFromEnergySelectedTarget
    cfClearPending('protectionFromEnergy')
    setProtectionFromEnergyStage(null)
    setProtectionFromEnergySelectedTarget(null)

    addEntry(campaignName, {
      type: 'spell',
      characterName: playerStats.name,
      targetName,
      targets: [targetName],
      spellName: pending.spellName,
      spellLevel: pending.spellLevel,
      castingTime: pending.castingTime,
      timestamp: Date.now(),
    }).catch((e) => { console.error("[useTwoStageHandlers:log-error]", e); })

    // SP-093: consume the spell slot via prepareSpellCast at type-select confirm,
    // mirroring createConfirmHandler (useConfirmableFlow.js) / SP-085 — the two-stage
    // confirm previously bypassed it, so no slot was ever spent.
    const isCantrip = (pending.spell?.level === 0)
    if (!isCantrip && pending.spell) {
      const upcastLevel = pending.spell.upcastLevel
      const isUpcast = upcastLevel != null && upcastLevel !== pending.spell.level
      // CLA-312: gate free-cast authorization on the EFFECTIVE cast level.
      const gateLevel = isUpcast ? upcastLevel : (pending.spell.level ?? pending.spellLevel ?? 0)
      const freeCastAuthorized = isFreeCastAuthorized(playerStats.name, pending.spellName, gateLevel, playerStats, campaignName)
      await prepareSpellCast(pending.spell, {}, {
        playerName: playerStats.name,
        playerStats,
        campaignName,
        isUpcast,
        upcastLevel,
        freeCastAuthorized,
      })
    }

    await applyProtectionFromEnergyHandler(
      // Class A #1089: thread the disk row's authored automation duration
      // (BOTH rulesets author 'Concentration, up to 1 hour' on the
      // protection_from_energy automation). This two-stage chooser lane is the
      // PRIMARY production dispatch and used to synthesize the automation
      // WITHOUT it, making the handler's `|| 'Concentration, up to 1 hour'`
      // tail load-bearing on every cast — the handler now validate-first
      // refuses a row without one, so the byte is threaded here (never invent).
      { name: pending.spellName, spell: pending.spell, automation: { type: 'protection_from_energy', damageTypes: pending.damageTypes, duration: pending.spell.automation?.duration } },
      playerStats,
      campaignName,
      targetName,
      damageType
    )
    stampConfirmLaneSpellCast(pending.spellName, playerStats, campaignName)
  }, [playerStats, campaignName, cfClearPending, getPending, protectionFromEnergySelectedTarget])

  const handleProtectionFromEnergySkip = React.useCallback(() => {
    const pending = getPending('protectionFromEnergy')
    if (pending && pending.slotConsumed) {
      // Paid-state gate (2026-11-15 unpaid-skip law, see useConfirmableFlow
      // createSkipHandler): the two-stage gate arms UNPAID (SP-093 pays at
      // type-select confirm), so this lane's old unconditional cast row was a
      // phantom for a cast that never happened. Row bytes stay byte-identical
      // for a genuinely paid pending.
      // Charter Class A (S193/#1218 census): the corrupt-pending belt — the
      // fabricated row is refused; the dismiss below still runs (see
      // refuseCorruptPendingSpellLevel).
      if (!refuseCorruptPendingSpellLevel(pending, 'handleProtectionFromEnergySkip')) {
        const targets = pending.creatureTargets
        addEntry(campaignName, {
          type: 'spell',
          characterName: playerStats.name,
          targetName: targets?.[0] || null,
          targets,
          spellName: pending.spellName,
          spellLevel: pending.spellLevel,
          castingTime: pending.castingTime,
          timestamp: Date.now(),
        }).catch((e) => { console.error("[useTwoStageHandlers:log-error]", e); })
      }
      // SP-093: no rollback — the slot is only spent at type-select confirm, so a
      // skip here has consumed nothing and rolling back would inflate slots above max.
    }
    cfClearPending('protectionFromEnergy')
    setProtectionFromEnergyStage(null)
    setProtectionFromEnergySelectedTarget(null)
  }, [playerStats, campaignName, cfClearPending, getPending])

  const handleEnhanceAbilityAbilitySelect = React.useCallback((ability) => {
    setEnhanceAbilitySelectedAbility(ability)
    setEnhanceAbilityStage('target')
  }, [])

  const handleEnhanceAbilityConfirm = React.useCallback(async (result) => {
    const pending = getPending('enhanceAbility')
    if (!pending) return

    const ability = enhanceAbilitySelectedAbility
    if (!ability) return

    // No-target guard (EA no-target confirm misfire — twin of the filed
    // Resistance [[]] defect): the wrap below folded a no-target confirm into
    // [undefined], and the lane still logged the phantom cast row, PAID the lv2
    // slot AND applied the effect — [undefined] slips past applyEnhanceAbility's
    // length-0 guard and stamps target:undefined into the effects bucket: a paid
    // slot spent on nothing. Enhance Ability targets a creature you can see: no
    // target, no cast. Guard like the ability park above — zero writes, stage
    // stays parked at 'target', pending stays armed, a real pick still completes
    // once. With-target faces (array | {targetName} | bare string) are
    // byte-identical.
    const targets = Array.isArray(result) ? result : [result?.targetName || result]
    if (!targets.some(Boolean)) return

    // Charter Class A (S193/#1218 census): the corrupt-pending belt for this
    // lane's confirm leg — see refuseCorruptPendingSpellLevel.
    if (refuseCorruptPendingSpellLevel(pending, 'handleEnhanceAbilityConfirm')) return

    cfClearPending('enhanceAbility')
    setEnhanceAbilityStage(null)
    setEnhanceAbilitySelectedAbility(null)

    addEntry(campaignName, {
      type: 'spell',
      characterName: playerStats.name,
      targetName: targets[0] || null,
      targets,
      spellName: pending.spellName,
      spellLevel: pending.spellLevel,
      castingTime: pending.castingTime,
      timestamp: Date.now(),
    }).catch((e) => { console.error("[useTwoStageHandlers:log-error]", e); })

    // Slot-owe fix (2026-11-15): pay exactly one casting resource through the
    // canonical seam (consumeEnhanceAbilitySlot above — mirrors the SP-093 PFEG
    // leg + createConfirmHandler's pay block), AFTER the byte-identical cast row
    // and BEFORE the effect legs (PFEG ordering). Payment never fires at
    // ability-select.
    await consumeEnhanceAbilitySlot(pending, playerStats, campaignName)

    // SP-039: applyEnhanceAbility destructures a SINGLE object argument —
    // the positional call sent targetNames/ability as undefined and the
    // handler silently returned null (te never stamped). Match the signature.
    const popup = await applyEnhanceAbilityEffect({
      action: { name: pending.spellName, spell: pending.spell, automation: { type: 'enhance_ability', range: pending.range } },
      playerStats,
      campaignName,
      targetNames: targets,
      ability,
    })
    stampConfirmLaneSpellCast(pending.spellName, playerStats, campaignName)

    if (popup && setPopupHtml) {
      setPopupHtml(popup.payload)
    }
  }, [playerStats, campaignName, cfClearPending, getPending, enhanceAbilitySelectedAbility, setPopupHtml])

  const handleEnhanceAbilitySkip = React.useCallback(() => {
    const pending = getPending('enhanceAbility')
    if (!pending) return
    cfClearPending('enhanceAbility')
    setEnhanceAbilityStage(null)
    setEnhanceAbilitySelectedAbility(null)
    // Paid-state gate (2026-11-15 unpaid-skip law, see useConfirmableFlow
    // createSkipHandler): the gate arms UNPAID and payment only happens at CONFIRM
    // (prepareSpellCast stamp above), so a pre-confirm skip has consumed nothing and
    // the old unconditional rollback credited a slot above max ("rolls back the
    // unspent slot" — the pin even named the inflation). Refund survives only for a
    // genuinely paid pending (the slotConsumed-stamped paid-rig twin).
    if (!pending.slotConsumed) return
    // Charter Class A (S193/#1218 census): the corrupt-pending belt for the
    // paid leg — see refuseCorruptPendingSpellLevel.
    if (refuseCorruptPendingSpellLevel(pending, 'handleEnhanceAbilitySkip')) return
    rollbackSpellSlot(playerStats.name, pending.spellName, pending.spellLevel, playerStats, campaignName)
  }, [cfClearPending, getPending, playerStats, campaignName])

  return {
    resistanceStage, setResistanceStage,
    resistanceSelectedTargets, setResistanceSelectedTargets,
    protectionFromEnergyStage, setProtectionFromEnergyStage,
    protectionFromEnergySelectedTarget, setProtectionFromEnergySelectedTarget,
    enhanceAbilityStage, setEnhanceAbilityStage,
    enhanceAbilitySelectedAbility, setEnhanceAbilitySelectedAbility,
    handleResistanceTargetSelect, handleResistanceTypeSelect, handleResistanceSkip,
    handleProtectionFromEnergyTargetSelect, handleProtectionFromEnergyTypeSelect, handleProtectionFromEnergySkip,
    handleEnhanceAbilityAbilitySelect, handleEnhanceAbilityConfirm, handleEnhanceAbilitySkip,
  }
}
