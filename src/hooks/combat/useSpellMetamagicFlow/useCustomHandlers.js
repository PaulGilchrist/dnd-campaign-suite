import React from 'react'
import { addEntry } from '../../../services/ui/logService.js'
import { rollbackSpellSlot } from '../useConfirmableFlow.js'
import { applyBarkskinEffect } from '../../../services/automation/index.js'
import { applyPassWithoutTraceEffect } from '../../../services/automation/index.js'
import { applyProtectionFromPoisonHandler } from '../../../services/automation/index.js'
import { applyStoneSkinHandler } from '../../../services/automation/index.js'
import { executeHandler } from '../../../services/automation/index.js'
import { consumeMaterial } from '../../../services/rules/spells/materialComponents.js'
import { isFreeCastAuthorized, prepareSpellCast } from '../../../services/rules/spells/spellPreparationService.js'
import { triggerPrimalCompanionSpellShare } from '../../../services/rules/features/primalCompanionSpellShareService.js'
import { getCombatSummary } from '../../../services/encounters/combatData.js'
import { setRuntimeValue } from '../../runtime/useRuntimeState.js'

// B4-6c (PP169/#398 Wave 19 — B4-6b's follow-on #1): the confirm-lane
// cast-event gap B4-6b closed for the gated SIMPLE family extends to the five
// CUSTOM lanes (barkskin/passWithoutTrace/protectionFromPoison/stoneSkin/
// wardingBond) — bespoke confirms that dispatch their effect handlers
// directly, never reaching executeSpellCast's central lastSpellCast stamp
// (#789) — the creature_within_5ft_casts_spell trigger gate
// (reactionDamageHandler.js gateNearbySpellCast — the Mage Slayer face) stayed
// blind to these casts. PROCEEDING-FACE-ONLY stamp mirroring
// useSimpleSpellHandlers.js's stampConfirmLaneSpellCast idiom (the
// blessHandler.js circular-import precedent: the key literal is mirrored
// locally; it is already registered in CAMPAIGN_KEYS). The no-target guard
// faces (stoneSkin/wardingBond nullish park, PfP no-target) return before any
// cast write — a blocked cast is not a cast — and the Skip lanes stamp
// nothing.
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
// level-0 refund (rollbackSpellSlot credits spell_slots_level_0), a level-0
// cast row and a level-0 audit description. Census: every production arm site
// for these five lanes stamps a numeric spellLevel (makePending validates
// spell.level and throws on nullish — spellGateHelpers.js:111-114), so the
// tails fired only on un-armable corrupt shapes — and the laundered 0 WOULD
// reach the slot ledger + the chronicle. This is the custom lane's belt per
// #1215's refuseCorruptSkipPending template. Validate-first (== null — a legal
// level 0, i.e. a cantrip pending, flows through), loud console.error naming
// the defect + the corrupt pending, honest refusal (true — the handler returns
// BEFORE the writes; the unpaid-skip law's dismiss-without-money-writes
// precedent). The passWithoutTrace share-trigger face (`{ slotLevel:
// pending.spellLevel || 0 }`) is NOT covered here: its 0 is the documented
// primalCompanionSpellShareService sentinel (service :50-58 — `||` keeps it
// falling through to spell.level, with #1396's loud refusal backstop).
function refuseCorruptPendingSpellLevel(pending, seam) {
  if (pending.spellLevel == null) {
    console.error(`[useCustomHandlers] ${seam}: refusing for "${pending.spellName}" — pending.spellLevel is missing; corrupt pending. No cast row, no rollback, no write.`);
    return true;
  }
  return false;
}

async function consumeProtectionFromPoisonSlot(pending, playerStats, campaignName) {
  const isCantrip = (pending.spell?.level === 0)
  if (isCantrip || !pending.spell) return
  const upcastLevel = pending.spell.upcastLevel
  const isUpcast = upcastLevel != null && upcastLevel !== pending.spell.level
  // CLA-312: gate free-cast authorization on the EFFECTIVE cast level.
  const gateLevel = isUpcast ? upcastLevel : (pending.spell.level ?? pending.spellLevel ?? 0)
  const freeCastAuthorized = isFreeCastAuthorized(playerStats.name, pending.spellName, gateLevel, playerStats, campaignName)
  const slotResult = await prepareSpellCast(pending.spell, {}, {
    playerName: playerStats.name,
    playerStats,
    campaignName,
    isUpcast,
    upcastLevel,
    freeCastAuthorized,
  })
  if (slotResult && slotResult.slotConsumed) {
    addEntry(campaignName, {
      type: 'ability_use',
      characterName: playerStats.name,
      abilityName: pending.spellName,
      spellName: pending.spellName,
      description: `${pending.spellName}: Expended a level ${(slotResult.modifiedSpell && slotResult.modifiedSpell.level) || pending.spellLevel} spell slot.`,
      timestamp: Date.now(),
    }).catch((e) => { console.error("[useCustomHandlers:log-error]", e); })
  }
}

async function consumeBarkskinSlot(pending, playerStats, campaignName) {
  // SP-013: consume the spell slot via prepareSpellCast, mirroring SP-085/SP-095 —
  // the custom confirm previously bypassed it, so no lv2 slot was ever spent.
  // Concentration is data-driven: 2024 barkskin is concentration:false (no
  // concentration registered); the 5e twin (concentration:true) still registers.
  const isCantrip = (pending.spell?.level === 0)
  if (isCantrip || !pending.spell) return
  const upcastLevel = pending.spell.upcastLevel
  const isUpcast = upcastLevel != null && upcastLevel !== pending.spell.level
  // CLA-312: gate free-cast authorization on the EFFECTIVE cast level.
  const gateLevel = isUpcast ? upcastLevel : (pending.spell.level ?? pending.spellLevel ?? 0)
  const freeCastAuthorized = isFreeCastAuthorized(playerStats.name, pending.spellName, gateLevel, playerStats, campaignName)
  const slotResult = await prepareSpellCast(pending.spell, {}, {
    playerName: playerStats.name,
    playerStats,
    campaignName,
    isUpcast,
    upcastLevel,
    freeCastAuthorized,
  })
  if (slotResult && slotResult.slotConsumed) {
    addEntry(campaignName, {
      type: 'ability_use',
      characterName: playerStats.name,
      abilityName: pending.spellName,
      spellName: pending.spellName,
      description: `${pending.spellName}: Expended a level ${(slotResult.modifiedSpell && slotResult.modifiedSpell.level) || pending.spellLevel} spell slot.`,
      timestamp: Date.now(),
    }).catch((e) => { console.error("[useCustomHandlers:log-error]", e); })
  }
}

async function consumePassWithoutTraceSlot(pending, playerStats, campaignName) {
  // SP-085: consume the spell slot + register concentration via prepareSpellCast,
  // mirroring createConfirmHandler (useConfirmableFlow.js) — the custom confirm
  // previously bypassed it, so no slot was spent and no concentration tracked.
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
}

async function consumeStoneSkinSlot(pending, playerStats, campaignName) {
  // Slot-owe fix (bug-enhance-ability-stone-skin-confirms-never-pay, owner ruling
  // 2026-11-15): Stone Skin previously paid ONLY its Diamond Dust material — RAW is
  // slot AND dust. Mirrors consumeBarkskinSlot/consumeProtectionFromPoisonSlot
  // (SP-013/SP-095): pay via prepareSpellCast at confirm + ability_use audit row.
  const isCantrip = (pending.spell?.level === 0)
  if (isCantrip || !pending.spell) return
  const upcastLevel = pending.spell.upcastLevel
  const isUpcast = upcastLevel != null && upcastLevel !== pending.spell.level
  // CLA-312: gate free-cast authorization on the EFFECTIVE cast level.
  const gateLevel = isUpcast ? upcastLevel : (pending.spell.level ?? pending.spellLevel ?? 0)
  const freeCastAuthorized = isFreeCastAuthorized(playerStats.name, pending.spellName, gateLevel, playerStats, campaignName)
  const slotResult = await prepareSpellCast(pending.spell, {}, {
    playerName: playerStats.name,
    playerStats,
    campaignName,
    isUpcast,
    upcastLevel,
    freeCastAuthorized,
  })
  // Canonical PAID stamp (73bc0c5e7 money-flag law, mirrors createConfirmHandler's
  // pay block): only the leveled-cast leg reaches it; a cantrip/no-spell pending
  // stays unstamped so the skip gate can never inherit a false paid flag.
  pending.slotConsumed = true
  if (slotResult && slotResult.slotConsumed) {
    addEntry(campaignName, {
      type: 'ability_use',
      characterName: playerStats.name,
      abilityName: pending.spellName,
      spellName: pending.spellName,
      description: `${pending.spellName}: Expended a level ${(slotResult.modifiedSpell && slotResult.modifiedSpell.level) || pending.spellLevel} spell slot.`,
      timestamp: Date.now(),
    }).catch((e) => { console.error("[useCustomHandlers:log-error]", e); })
  }
}

export function useCustomHandlers({ playerStats, campaignName, cfClearPending, getPending, setPopupHtml, characters }) {
  const handleBarkskinConfirm = React.useCallback(async (result) => {
    const pending = getPending('barkskin')
    if (!pending) return

    // Charter Class A (S193/#1218 census): corrupt-pending belt — see
    // refuseCorruptPendingSpellLevel.
    if (refuseCorruptPendingSpellLevel(pending, 'handleBarkskinConfirm')) return

    cfClearPending('barkskin')

    const targets = pending.creatureTargets
    addEntry(campaignName, {
      type: 'spell',
      characterName: playerStats.name,
      targetName: result?.[0] || null,
      targets: targets,
      spellName: pending.spellName,
      spellLevel: pending.spellLevel,
      castingTime: pending.castingTime,
      timestamp: Date.now(),
    }).catch((e) => { console.error("[useCustomHandlers:log-error]", e); })

    // SP-013: applyBarkskinEffect destructures a SINGLE object — the previous
    // positional call left targetNames undefined so every cast returned null.
    await consumeBarkskinSlot(pending, playerStats, campaignName)

    const popup = await applyBarkskinEffect({
      action: { name: pending.spellName, spell: pending.spell, automation: { type: 'barkskin', range: pending.range } },
      playerStats,
      campaignName,
      targetNames: result,
      characters,
    })
    stampConfirmLaneSpellCast(pending.spellName, playerStats, campaignName)

    if (popup && setPopupHtml) {
      setPopupHtml(popup.payload)
    }
  }, [playerStats, campaignName, cfClearPending, getPending, setPopupHtml, characters])

  const handleBarkskinSkip = React.useCallback(() => {
    const pending = getPending('barkskin')
    if (!pending) return
    cfClearPending('barkskin')
  }, [cfClearPending, getPending])

  const handlePassWithoutTraceConfirm = React.useCallback(async (result) => {
    const pending = getPending('passWithoutTrace')
    if (!pending) return

    // Charter Class A (S193/#1218 census): corrupt-pending belt — see
    // refuseCorruptPendingSpellLevel.
    if (refuseCorruptPendingSpellLevel(pending, 'handlePassWithoutTraceConfirm')) return

    cfClearPending('passWithoutTrace')

    addEntry(campaignName, {
      type: 'spell',
      characterName: playerStats.name,
      targetName: result?.[0] || null,
      targets: result || [],
      spellName: pending.spellName,
      spellLevel: pending.spellLevel,
      castingTime: pending.castingTime,
      timestamp: Date.now(),
    }).catch((e) => { console.error("[useCustomHandlers:log-error]", e); })

    // SP-085: consume the spell slot + register concentration via prepareSpellCast,
    // mirroring createConfirmHandler (useConfirmableFlow.js) — the custom confirm
    // previously bypassed it, so no slot was spent and no concentration tracked.
    await consumePassWithoutTraceSlot(pending, playerStats, campaignName)

    const popup = await applyPassWithoutTraceEffect(
      pending.spell,
      playerStats,
      campaignName,
      null,
      result
    )
    stampConfirmLaneSpellCast(pending.spellName, playerStats, campaignName)

    if (popup && setPopupHtml) {
      setPopupHtml(popup.payload)
    }

    // CLA-311: Share Spells — self-range spell confirmed on targets; mirror the
    // spell's targetEffects onto the active Primal Companion (within 30 ft).
    // PP18 owner ruling: the success popup return renders through this lane's
    // setPopupHtml idiom — AFTER the spell's own popup (single popup slot,
    // last write wins, so the share success stays visible). Refusal faces
    // return null and stay silent (C-face STOP: passive-rider lane, sibling
    // fleet norm — no refusal row here).
    const sharePopup = await triggerPrimalCompanionSpellShare(
      pending.spell,
      { slotLevel: pending.spellLevel || 0 },
      playerStats,
      campaignName,
      null
    ).catch((e) => { console.error('[useCustomHandlers] Share Spells trigger failed:', e) })

    if (sharePopup && setPopupHtml) {
      setPopupHtml(sharePopup.payload)
    }
  }, [playerStats, campaignName, cfClearPending, getPending, setPopupHtml])

  const handlePassWithoutTraceSkip = React.useCallback(() => {
    const pending = getPending('passWithoutTrace')
    if (!pending) return
    cfClearPending('passWithoutTrace')
  }, [cfClearPending, getPending])

  const handleProtectionFromPoisonConfirm = React.useCallback(async (result) => {
    const pending = getPending('protectionFromPoison')
    if (!pending) return

    // Charter Class A (S193/#1218 census): corrupt-pending belt — see
    // refuseCorruptPendingSpellLevel.
    if (refuseCorruptPendingSpellLevel(pending, 'handleProtectionFromPoisonConfirm')) return

    cfClearPending('protectionFromPoison')

    const targetName = result?.[0]
    if (!targetName) return

    addEntry(campaignName, {
      type: 'spell',
      characterName: playerStats.name,
      targetName: targetName,
      targets: [targetName],
      spellName: pending.spellName,
      spellLevel: pending.spellLevel,
      castingTime: pending.castingTime,
      timestamp: Date.now(),
    }).catch((e) => { console.error("[useCustomHandlers:log-error]", e); })

    // SP-095: consume the spell slot via prepareSpellCast, mirroring SP-085 /
    // createConfirmHandler (useConfirmableFlow.js) — the custom confirm previously
    // bypassed it, so no lv2 slot was ever spent. No concentration is registered
    // because the spell data says concentration:false (RAW 2024: not concentration).
    await consumeProtectionFromPoisonSlot(pending, playerStats, campaignName)

    const popup = await applyProtectionFromPoisonHandler(
      // Class A #1089: thread the disk row's authored automation duration
      // (BOTH rulesets author '1 hour' on the protection_from_poison
      // automation). This gate+confirm picker lane is the PRIMARY production
      // dispatch and used to synthesize the automation WITHOUT it, making the
      // handler's `|| '1 hour'` tail load-bearing on every targeted cast — the
      // handler now validate-first refuses a row without one, so the byte is
      // threaded here (never invent).
      { name: pending.spellName, spell: pending.spell, automation: { type: 'protection_from_poison', range: pending.range, duration: pending.spell.automation?.duration } },
      playerStats,
      campaignName,
      null,
      { targetName }
    )
    stampConfirmLaneSpellCast(pending.spellName, playerStats, campaignName)

    if (popup && setPopupHtml) {
      setPopupHtml(popup.payload)
    }
  }, [playerStats, campaignName, cfClearPending, getPending, setPopupHtml])

  const handleProtectionFromPoisonSkip = React.useCallback(() => {
    const pending = getPending('protectionFromPoison')
    if (pending && pending.slotConsumed) {
      // PAID lane only: this gate arms UNPAID (SP-095 pays at confirm), so a skip
      // today never reaches the log — zero-write dismiss per the 2026-11-15
      // unpaid-skip law (bug-revivify-chooser-skip-rollback-inflates-unspent-slot).
      // Charter Class A (S193/#1218 census): corrupt-pending belt — the
      // fabricated row is refused; the dismiss below still runs.
      if (!refuseCorruptPendingSpellLevel(pending, 'handleProtectionFromPoisonSkip')) {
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
        }).catch((e) => { console.error("[useCustomHandlers:log-error]", e); })
      }
      // SP-095: no rollbackSpellSlot — the gate never spends the slot; it is spent
      // at confirm time in handleProtectionFromPoisonConfirm (mirrors SP-085/SP-093).
    }
    cfClearPending('protectionFromPoison')
  }, [playerStats, campaignName, cfClearPending, getPending])

  const handleStoneSkinConfirm = React.useCallback(async (targetName) => {
    const pending = getPending('stoneSkin')
    if (!pending) return

    // No-target guard (landed EA park idiom — useTwoStageHandlers
    // handleEnhanceAbilityConfirm): Stone Skin targets a willing creature — a
    // nullish confirm would have cleared the pending, eaten the Diamond Dust leg,
    // PAID the lv4 slot, logged the phantom targets:[undefined] cast row AND
    // applied to an undefined target: a paid slot spent on nothing. Guard BEFORE
    // any clear/spend/pay — zero writes, pending stays armed, a real pick still
    // completes once. (Production-unreachable via the SecondaryTargetModal guard:
    // handleConfirm refuses !selected — defense-in-depth twin of the landed EA
    // fix per the no-fallback doctrine.)
    if (!targetName) return

    // Charter Class A (S193/#1218 census): corrupt-pending belt — see
    // refuseCorruptPendingSpellLevel. BEFORE the dust leg + the clear: zero
    // writes, pending stays armed.
    if (refuseCorruptPendingSpellLevel(pending, 'handleStoneSkinConfirm')) return

    cfClearPending('stoneSkin')
    await consumeMaterial(playerStats, 'Diamond Dust (100 gp)', campaignName)

    addEntry(campaignName, {
      type: 'spell',
      characterName: playerStats.name,
      targetName: targetName,
      targets: [targetName],
      spellName: pending.spellName,
      spellLevel: pending.spellLevel,
      castingTime: pending.castingTime,
      timestamp: Date.now(),
    }).catch((e) => { console.error("[useCustomHandlers:log-error]", e); })

    // Slot AND dust (owner ruling 2026-11-15): the material leg above is unchanged;
    // the lv4 slot is consumed here at confirm via the canonical seam (mirrors
    // SP-013/SP-095 — helper owns the pending.slotConsumed stamp) — payment never
    // fires at gate arm, so the unpaid-skip gate below stays a zero-write dismiss.
    await consumeStoneSkinSlot(pending, playerStats, campaignName)

    const popup = await applyStoneSkinHandler(
      // Class A #1089: read the row's AUTHORED automation duration from the
      // disk row (the 2024 'Stone Skin' row authors 'Concentration, up to 1
      // hour' on its automation) instead of HARDCODING the byte — the row is
      // the single source of truth, and the handler now validate-first refuses
      // a row without one. damageTypes/target stay lane constants (S64 note,
      // fixpass#1175: the stoneSkinHandler damageTypes face this comment once
      // called "a SEPARATE unfiled face — out of this pass's scope" was since
      // FILED as S26 and GUARDED — resolveStoneSkinDamageTypes :37 + the
      // validate-first guard :116, fixpass#1153/#1168; the lane constants
      // above stay by design).
      { name: pending.spellName, spell: pending.spell, automation: { type: 'protection_from_energy', damageTypes: ['Bludgeoning', 'Piercing', 'Slashing'], duration: pending.spell.automation?.duration, target: 'willing_creature' } },
      playerStats,
      campaignName,
      targetName
    )
    stampConfirmLaneSpellCast(pending.spellName, playerStats, campaignName)

    if (popup && setPopupHtml) {
      setPopupHtml(popup.payload)
    }
  }, [playerStats, campaignName, cfClearPending, getPending, setPopupHtml])

  const handleStoneSkinSkip = React.useCallback(() => {
    const pending = getPending('stoneSkin')
    // Paid-state gate (2026-11-15 unpaid-skip law, see useConfirmableFlow
    // createSkipHandler): gateStoneSkin arms UNPAID, so the old unconditional
    // log+rollback credited a slot this lane never spent (special-paths.rollback's
    // "gate armed paid" premise was never true in the gate). Refund pair stays
    // byte-identical for a genuinely paid pending.
    if (pending && pending.slotConsumed) {
      // Charter Class A (S193/#1218 census): corrupt-pending belt for the paid
      // leg — the fabricated row + refund are refused; the dismiss below still
      // runs (see refuseCorruptPendingSpellLevel).
      if (!refuseCorruptPendingSpellLevel(pending, 'handleStoneSkinSkip')) {
        const targetName = pending.creatureTargets?.[0] || null
        addEntry(campaignName, {
          type: 'spell',
          characterName: playerStats.name,
          targetName: targetName,
          targets: pending.creatureTargets,
          spellName: pending.spellName,
          spellLevel: pending.spellLevel,
          castingTime: pending.castingTime,
          timestamp: Date.now(),
        }).catch((e) => { console.error("[useCustomHandlers:log-error]", e); })
        rollbackSpellSlot(playerStats.name, pending.spellName, pending.spellLevel, playerStats, campaignName)
      }
    }
    cfClearPending('stoneSkin')
  }, [playerStats, campaignName, cfClearPending, getPending])

  // SP-125: Warding Bond pay-at-confirm chooser lane (SP-013 barkskin template).
  // The gate opens UNPAID; confirm consumes the slot via prepareSpellCast then
  // dispatches wardingBondHandler with the CHOSEN target name on metaCtx —
  // the production producer for metaCtx.wardingBondTargetName (previously set
  // only in tests, so the link target was never threaded outside combat).
  const consumeWardingBondSlot = React.useCallback(async (pending) => {
    const isCantrip = (pending.spell?.level === 0)
    if (isCantrip || !pending.spell) return
    const upcastLevel = pending.spell.upcastLevel
    const isUpcast = upcastLevel != null && upcastLevel !== pending.spell.level
    const gateLevel = isUpcast ? upcastLevel : (pending.spell.level ?? pending.spellLevel ?? 0)
    const freeCastAuthorized = isFreeCastAuthorized(playerStats.name, pending.spellName, gateLevel, playerStats, campaignName)
    const slotResult = await prepareSpellCast(pending.spell, {}, {
      playerName: playerStats.name,
      playerStats,
      campaignName,
      isUpcast,
      upcastLevel,
      freeCastAuthorized,
    })
    if (slotResult && slotResult.slotConsumed) {
      addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: pending.spellName,
        spellName: pending.spellName,
        description: `${pending.spellName}: Expended a level ${(slotResult.modifiedSpell && slotResult.modifiedSpell.level) || pending.spellLevel} spell slot.`,
        timestamp: Date.now(),
      }).catch((e) => { console.error("[useCustomHandlers:log-error]", e); })
    }
  }, [playerStats, campaignName])

  const handleWardingBondConfirm = React.useCallback(async (result) => {
    const pending = getPending('wardingBond')
    if (!pending) return

    // No-target guard BEFORE the clear (landed EA park idiom — useTwoStageHandlers
    // handleEnhanceAbilityConfirm): the old ordering cleared first, so a nullish
    // confirm silently DISMISSED the pending instead of parking it recoverable.
    // Guard-before-clear ordering law: zero writes, pending stays armed, a real
    // pick still completes once. (Production-unreachable via the
    // SecondaryTargetModal guard: handleConfirm refuses !selected —
    // defense-in-depth twin of the landed EA fix.)
    const targetName = Array.isArray(result) ? result[0] : result
    if (!targetName) return

    // Charter Class A (S193/#1218 census): corrupt-pending belt — see
    // refuseCorruptPendingSpellLevel.
    if (refuseCorruptPendingSpellLevel(pending, 'handleWardingBondConfirm')) return

    cfClearPending('wardingBond')

    addEntry(campaignName, {
      type: 'spell',
      characterName: playerStats.name,
      targetName: targetName,
      targets: [targetName],
      spellName: pending.spellName,
      spellLevel: pending.spellLevel,
      castingTime: pending.castingTime,
      timestamp: Date.now(),
    }).catch((e) => { console.error("[useCustomHandlers:log-error]", e); })

    await consumeWardingBondSlot(pending)

    // Class A #1170 (S104 — #1163 F-2, the #1110 bare-disk-forward family):
    // the corrupt-row `|| { type: 'warding_bond', duration: '1 hour', … }`
    // synth tail is DELETED — it FABRICATED a duration that launders PAST
    // wardingBondHandler's validate-first duration guard (#1082, re-shaped
    // #1163: the guard saw the synthesized block's duration as present and
    // the corrupt row proceeded to a fabricated buff pair + clocks). Census:
    // BOTH disk rows (public/data/spells.json + 2024/spells.json Warding
    // Bond) author the full warding_bond block (type/duration/target/
    // casting_time), so the tail was corrupt-only — the honest shape is the
    // bare disk forward (windWalk/auraOfPurity/heroesFeast #1110 precedent:
    // the handler carries its own loud missing-duration refusal, zero
    // writes; an absent-automation row rides executeHandler's pre-existing
    // `!action?.automation` null gate — the lane's plain no-automation face).
    const popup = await executeHandler({
      name: pending.spellName,
      spell: pending.spell,
      automation: pending.spell?.automation,
      metaCtx: { wardingBondTargetName: targetName },
    }, playerStats, campaignName, null, characters)
    stampConfirmLaneSpellCast(pending.spellName, playerStats, campaignName)

    if (popup && setPopupHtml) {
      setPopupHtml(popup.payload)
    }
  }, [playerStats, campaignName, cfClearPending, getPending, setPopupHtml, characters, consumeWardingBondSlot])

  const handleWardingBondSkip = React.useCallback(() => {
    // SP-095 shape: the gate never spent the slot (payment is at confirm), so
    // skip clears pending with no rollback and no cast log.
    cfClearPending('wardingBond')
  }, [cfClearPending])

  return {
    handleBarkskinConfirm, handleBarkskinSkip,
    handlePassWithoutTraceConfirm, handlePassWithoutTraceSkip,
    handleProtectionFromPoisonConfirm, handleProtectionFromPoisonSkip,
    handleStoneSkinConfirm, handleStoneSkinSkip,
    handleWardingBondConfirm, handleWardingBondSkip,
  }
}
