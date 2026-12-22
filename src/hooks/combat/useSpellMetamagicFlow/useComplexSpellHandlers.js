import React from 'react'
import { addEntry } from '../../../services/ui/logService.js'
import { isFreeCastAuthorized } from '../../../services/rules/spells/spellPreparationService.js'
import { prepareSpellCast } from '../../../services/rules/spells/spellPreparationService.js'
import { resolveUnpaidConfirmRefusal, addUnpaidCastRefusalRow } from '../useConfirmableFlow.js'
import { applyTruePolymorph } from '../../../services/automation/handlers/spells/truePolymorphService.js'
import { getCombatSummary } from '../../../services/encounters/combatData.js'
import { setRuntimeValue } from '../../runtime/useRuntimeState.js'

// B4-6c (PP169/#398 Wave 19 — B4-6b's follow-on #1): the confirm-lane
// cast-event gap B4-6b closed for the gated SIMPLE family extends to this
// lane's TRUE-POLYMORPH confirm faces — the path-select object leg and the
// target-confirm applyFn dispatch applyTruePolymorph (→ truePolymorphHandler)
// directly, never reaching executeSpellCast's central lastSpellCast stamp
// (#789) — the creature_within_5ft_casts_spell trigger gate
// (reactionDamageHandler.js gateNearbySpellCast — the Mage Slayer face) stayed
// blind to these casts. PROCEEDING-FACE-ONLY stamp mirroring
// useSimpleSpellHandlers.js's stampConfirmLaneSpellCast idiom (the
// blessHandler.js circular-import precedent: the key literal is mirrored
// locally; it is already registered in CAMPAIGN_KEYS so the SSE echo adopts
// campaign-level on every mounted tab). The SP-005 unpaid refusal on the
// object leg RETURNS before applyTruePolymorph — a blocked cast is not a
// cast — and the target-confirm's unpaid refusal returns at the shared seam
// before its applyFn.
//
// EXCLUDED by the same trace (do NOT stamp here — B4-6b's four-exclusion
// pattern): magicMissile's confirm hands off via onExecute → castAction →
// executeSpellCast, which stamps at the central seam — a runner stamp would
// double-record the record and mint a phantom cast event when the pipeline's
// block checks refuse mid-execution (the SP-005 unpaid face returns before
// onExecute, so it stamps nothing too). animalShapes' target-confirm is a
// picker-OPENER (setPopupHtml only — no cast, no effect dispatch inside this
// lane): the cast face lives in CharSheet.jsx handleAnimalShapesBeastConfirm
// → applyAnimalShapes, OUTSIDE this wave's fence — stamping the opener would
// mint a record before the beast selection (a Cancel would leave a phantom
// stamp). Follow-on reported, not touched here.
const LAST_SPELL_CAST_KEY = 'lastSpellCast';

function stampConfirmLaneSpellCast(spellName, playerStats, campaignName) {
  setRuntimeValue('campaign', LAST_SPELL_CAST_KEY, {
    casterName: playerStats.name,
    spellName,
    round: getCombatSummary(campaignName)?.round ?? 1,
    timestamp: Date.now(),
  }, campaignName);
}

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

// SP-005 unpaid-commit gate on the TP object_into_creature leg (extracted
// verbatim with fixpass#523's claim seam to keep the handler under the
// complexity ceiling — the claim legs stay in the handler): pay via
// prepareSpellCast, then REFUSE the unpaid cast — one automation row and the
// refusal string RETURNED for the path modal's sp-note face. Pending stays
// armed on refusal (the refusal transport) so the modal remains open for
// re-selection/Cancel and the post-refill retry (truePolymorph-unpaid.test.js
// pins the contract).
async function payTruePolymorphObjectLeg(pending, playerStats, campaignName) {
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
  // the leveled cast unpaid. Refuse: zero slot bytes on the false branch,
  // Magic-Missile-style honest copy from the shared leaf.
  const refusal = resolveUnpaidConfirmRefusal(preparedResult.metaCtx, gateLevel, pending.spellName)
  if (refusal) {
    addUnpaidCastRefusalRow(campaignName, playerStats.name, pending.spellName, refusal)
    return refusal
  }
  return null
}

export function useComplexSpellHandlers({ createConfirmHandler, playerStats, campaignName, cfClearPending, getPending, cfSetPending, setPopupHtml, onExecute }) {
  // A4 double-volley claim (fixpass#518) — the pending object currently claimed
  // by an in-flight handleMagicMissileConfirm; rationale at the claim site.
  const magicMissileClaimRef = React.useRef(null)

  // A4 double-pay claim (fixpass#523) — the pending object currently claimed
  // by an in-flight handleTruePolymorphPathSelect; rationale at the claim site.
  const truePolymorphClaimRef = React.useRef(null)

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

  const handleTruePolymorphPathSelect = React.useCallback(async (path) => {
    const pending = getPending('truePolymorph')
    if (!pending) return

    // A4 double-pay claim (fixpass#523, A4 family — the #518 magicMissile
    // shape): the object_into_creature leg awaits prepareSpellCast (slot
    // payment + cast prep) with the pending STILL ARMED, and cfClearPending
    // runs only AFTER that await — a second path-select inside the window
    // re-entered and paid/applied a SECOND cast. The applyTruePolymorph await
    // after the clear re-opens the same window (cfClearPending is a React
    // state update — useConfirmableFlow.js:300 is not ref-synchronous), so
    // the sibling entry-clear shape is infeasible here for #518's reason: the
    // SP-005 refusal transport keeps pending armed across a refused press (the
    // path modal stays open for re-selection/Cancel + the post-refill retry —
    // truePolymorph-unpaid.test.js pins it). Same claim-seam idiom: claim THIS
    // pending object synchronously before the first await. Identity-keyed —
    // the next cast arms a fresh pending object, so a held claim never blocks
    // it — and RELEASED on every outcome that leaves pending armed (refusal,
    // throw: the #510–#512 law, a reject releases and never wedges the retry
    // lane). Commit HOLDS the claim across the post-clear flush window and
    // the apply await (the cfSetPending leg also holds: it advances the
    // machine; a re-arm is a fresh identity).
    if (truePolymorphClaimRef.current === pending) return
    truePolymorphClaimRef.current = pending

    try {
      if (path === 'object_into_creature') {
        const isCantrip = (pending.spell?.level === 0)
        if (!isCantrip && pending.spell) {
          const refusal = await payTruePolymorphObjectLeg(pending, playerStats, campaignName)
          if (refusal) {
            // The claim releases WITH the refusal: pending stays armed, so the
            // post-refill retry press must pass the guard again (#510–#512 law).
            truePolymorphClaimRef.current = null
            return refusal
          }
        }
        cfClearPending('truePolymorph')
        const popup = await applyTruePolymorph(pending.spell, {
          truePolymorphTarget: null,
          truePolymorphPath: path,
          characters: pending.characters || [],
        }, playerStats, campaignName, null)
        stampConfirmLaneSpellCast(pending.spellName, playerStats, campaignName)
        if (popup?.payload && setPopupHtml) {
          setPopupHtml(popup.payload)
        }
        return
      }
      cfSetPending('truePolymorph', { ...pending, path })
    } catch (e) {
      // A thrown payment/prepare/apply step releases the claim before re-
      // throwing: pending stays armed on the payment throw (nothing cleared
      // it), so the caller's catch can offer a retry that re-enters the lane
      // instead of wedging behind the held claim (the #510–#512 reject law,
      // host half).
      truePolymorphClaimRef.current = null
      throw e
    }
  }, [getPending, cfSetPending, cfClearPending, playerStats, campaignName, setPopupHtml])

  const handleTruePolymorphTargetConfirm = createConfirmHandler('truePolymorph', async (pending, result) => {
    if (!pending?.spell) {
      console.error('[useComplexSpellHandlers] handleTruePolymorphTargetConfirm: no pending spell')
      return
    }
    const targetName = Array.isArray(result) ? result[0] : result
    const path = pending.path || 'creature_to_creature'
    // Charter Class A (B5-13 no-fallback law — #1080 slot-level family): the
    // retired `|| 9` tail fabricated True Polymorph's base level onto a corrupt
    // pending and shipped it to applyTruePolymorph's slot ladder. Validate-first
    // (== null — a legal level 0 flows through), loud console.error naming the
    // defect + the corrupt pending, honest refusal (return — BEFORE
    // applyTruePolymorph: no apply, no popup, no write; the confirm-lane belt
    // shape of useConfirmableFlow's entry guard).
    if (pending.spellLevel == null && pending.spell.level == null) {
      console.error('[useComplexSpellHandlers] handleTruePolymorphTargetConfirm: refusing True Polymorph — slot level is missing (pending.spellLevel and pending.spell.level); corrupt pending "' + pending.spellName + '". No apply, no write.')
      return
    }
    const popup = await applyTruePolymorph(pending.spell, {
      truePolymorphTarget: targetName || null,
      truePolymorphPath: path,
      characters: pending.characters || [],
      slotLevel: pending.spellLevel || pending.spell.level,
    }, playerStats, campaignName, null)
    stampConfirmLaneSpellCast(pending.spellName, playerStats, campaignName)
    if (popup?.payload && setPopupHtml) {
      setPopupHtml(popup.payload)
    }
  }, (pending) => pending.creatureTargets)

  const handleMagicMissileConfirm = React.useCallback(async (result) => {
    const pending = getPending('magicMissile')
    if (!pending) return

    // A4 double-volley claim (fixpass#518, SESSION-20 latch triage): this lane
    // awaits prepareSpellCast (slot payment + cast prep) with the pending STILL
    // ARMED, so a second confirm inside that window re-entered and paid/ran a
    // second volley. The sibling entry-clear shape (useMetamagicHandler:71 /
    // useMultiTargetHandler:8 — cfClearPending before any work) is INFEASIBLE
    // here: the SP-005 refusal transport keeps pending armed across a refused
    // press (the popup stays open for re-selection/Cancel + the post-refill
    // retry — magicMissile-unpaid.test.js pins both), and an entry clear would
    // unmount it on the first press instead. Adapted to the #507 claim-seam
    // idiom: claim THIS pending object synchronously before the first await.
    // Identity-keyed — the next cast arms a fresh pending object, so a held
    // claim never blocks a new volley — and RELEASED on every outcome that
    // leaves pending armed (refusal, throw: the #510–#512 law, a reject
    // releases and never wedges the retry lane). Commit/dismiss clear pending
    // and HOLD the claim: cfClearPending is a React state update
    // (useConfirmableFlow.js:300 is not ref-synchronous), so the held claim is
    // the only guard across the post-commit flush window.
    if (magicMissileClaimRef.current === pending) return
    magicMissileClaimRef.current = pending

    try {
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
        // The claim releases WITH the refusal: pending stays armed, so the
        // post-refill retry press must pass the guard again (#510–#512 law).
        magicMissileClaimRef.current = null
        return refusal
      }

      cfClearPending('magicMissile')
      onExecute(preparedResult.modifiedSpell, preparedResult.metaCtx)
    } catch (e) {
      // A thrown payment/prepare step releases the claim before re-throwing:
      // pending stays armed (nothing cleared it), so the popup's catch-release
      // leg can re-arm the face for a retry instead of wedging behind the
      // committed latch (the #510–#512 reject law, host half).
      magicMissileClaimRef.current = null
      throw e
    }
  }, [getPending, onExecute, cfClearPending, playerStats, campaignName])

  const handleMagicMissileSkip = React.useCallback(() => {
    cfClearPending('magicMissile')
  }, [cfClearPending])

  const handleTruePolymorphSkip = React.useCallback(() => {
    cfClearPending('truePolymorph')
  }, [cfClearPending])

  return {
    handleAnimalShapesTargetConfirm,
    handleTruePolymorphPathSelect,
    handleTruePolymorphTargetConfirm,
    handleTruePolymorphSkip,
    handleMagicMissileConfirm,
    handleMagicMissileSkip,
  }
}
