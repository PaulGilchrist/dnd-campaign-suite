import { getMaxSorceryPoints, spendSorceryPoints, logMetamagicUse } from '../useMetamagic.js'
import { isFreeCastAuthorized } from '../../../services/rules/spells/spellPreparationService.js'
import { prepareSpellCast } from '../../../services/rules/spells/spellPreparationService.js'
import { resolveUnpaidConfirmRefusal, addUnpaidCastRefusalRow } from '../useConfirmableFlow.js'
import { getConsumedMaterial, consumeMaterial } from '../../../services/rules/spells/materialComponents.js'

const METAMAGIC_CONTEXT_FLAGS = {
  'Heightened Spell': 'metamagicHeighten',
  'Careful Spell': 'metamagicCareful',
  'Distant Spell': 'metamagicDistant',
}

function buildMetamagicContext(pending, result, usePsionicPayment) {
  const metaCtx = { ...pending._metaCtx }
  if (result?.options) {
    for (const [option, flagKey] of Object.entries(METAMAGIC_CONTEXT_FLAGS)) {
      if (result.options.includes(option)) metaCtx[flagKey] = true
    }
    if (result.options.includes('Twinned Spell') && result.twinTarget) metaCtx.metamagicTwinTarget = result.twinTarget
  }
  if (usePsionicPayment) {
    metaCtx.psionicSpell = true
  }
  return metaCtx
}

// CLA-312: gate free-cast authorization on the EFFECTIVE cast level.
function resolveGateLevel(spell, spellLevel) {
  return (spell?.isUpcast && spell?.upcastLevel) || (spell?.level ?? spellLevel ?? 0)
}

// ONE `spell` chronicle row per commit (improve attack-spell-double-cast-row,
// 2026-12-03): this chooser lane used to stamp its OWN `type:'spell'` row and
// then hand off to onExecute → executeSpellCast → logGenericSpellCast, which
// writes the canonical cast row (execution/index.js:276-295) that EVERY other
// spell lane lands as its single spell row — so a sorcerer commit stacked two
// near-identical rows. The chooser row carried no content the commit does not
// still disclose: on the Skip face its only bytes were `metamagic: []` /
// `spCost: 0` (zero unique information); on a PAID face `logMetamagicUse` below
// writes the dedicated `metamagic_use` row with the same options + SP cost
// (plus remaining points), rendered by `MetamagicEntry`. Deleting the duplicate
// producer (both confirm and skip) lands every commit — attack spell or
// otherwise — on exactly ONE chronicle `spell` row, byte-identical to what the
// non-sorcerer lanes already write. No legacy dual-write survives (no-legacy).
async function prepareMetamagicCast(playerStats, campaignName, pending, metaCtx, usePsionicPayment) {
  const isUpcast = pending.spell?.isUpcast
  const upcastLevel = pending.spell?.upcastLevel
  const gateLevel = resolveGateLevel(pending.spell, pending.spellLevel)
  const freeCastAuthorized = isFreeCastAuthorized(playerStats.name, pending.spellName, gateLevel, playerStats, campaignName)
  const result = await prepareSpellCast(pending.spell, metaCtx, {
    playerName: playerStats.name,
    playerStats,
    campaignName,
    isUpcast,
    upcastLevel,
    freeCastAuthorized,
    usePsionicPayment,
  })
  const sorcMaterial = getConsumedMaterial(pending.spell)
  if (sorcMaterial) await consumeMaterial(playerStats, sorcMaterial.itemName, campaignName)
  return result
}

// S293 / SP-005 family completion — the shared unpaid-refusal face for this
// lane's confirm + skip legs (audit row + popup; the cast never commits — no
// onExecute, no rider, no cast row; the shared resolveUnpaidConfirmRefusal
// gate keeps the free/psionic/quick-ritual exemptions and an unstamped metaCtx
// non-refusing). Hoisted to keep both handlers under the complexity ceiling
// (§45 idiom). Bounded-scope artifact, cited: the confirm leg spends the
// chooser's metamagic SP ABOVE before any payment knowledge exists (the
// pre-existing ordering of this seam) — a refused cast keeps that spend; the
// free-cast commit itself is closed here.
function refuseUnpaidMetamagicCast(refusal, { campaignName, casterName, spellName, setPopupHtml }) {
  addUnpaidCastRefusalRow(campaignName, casterName, spellName, refusal)
  if (setPopupHtml) {
    setPopupHtml({ type: 'automation_info', name: spellName, automationType: 'unpaid_cast_refused', description: refusal })
  }
}

// The confirm leg's post-payment tail: the unpaid refusal (hoisted out of
// handleConfirm to hold its complexity ceiling) or the commit hand-off.
function commitMetamagicCast(result2, pending, { campaignName, playerStats, setPopupHtml, onExecute }) {
  const refusal = resolveUnpaidConfirmRefusal(result2.metaCtx, resolveGateLevel(pending.spell, pending.spellLevel), pending.spellName)
  if (refusal) {
    refuseUnpaidMetamagicCast(refusal, { campaignName, casterName: playerStats.name, spellName: pending.spellName, setPopupHtml })
    return
  }
  onExecute(result2.modifiedSpell, result2.metaCtx)
}

export function useMetamagicHandler({ playerStats, campaignName, cfClearPending, getPending, onExecute, setPopupHtml }) {
  const handleConfirm = async (result) => {
    const pending = getPending('metamagic')
    if (!pending) return

    cfClearPending('metamagic')

    // CLA-271: the popup confirms Metamagic-options cost only; the Psionic Sorcery
    // SP payment is owned by prepareSpellCast (spends SP, skips the spell slot and
    // logs the canonical psionic_sorcery entry). Do not spend psionic SP here.
    const totalMetamagicCost = result?.totalCost || 0
    const usePsionicPayment = !!(result?.psionicActive || pending.spell?.usePsionicPayment)
    const psionicCost = usePsionicPayment ? (pending.psionicCost || 0) : 0
    const totalCost = totalMetamagicCost + psionicCost

    if (totalMetamagicCost > 0) {
      spendSorceryPoints(playerStats.name, totalMetamagicCost, campaignName, getMaxSorceryPoints(playerStats))
    }

    const metamagicOptions = result?.options || []
    if (usePsionicPayment && !metamagicOptions.includes('Psionic Sorcery')) {
      metamagicOptions.push('Psionic Sorcery')
    }

    if (totalCost > 0) {
      logMetamagicUse(campaignName, playerStats.name, pending.spellName, metamagicOptions, totalCost)
    }

    const metaCtx = buildMetamagicContext(pending, result, usePsionicPayment)
    const result2 = await prepareMetamagicCast(playerStats, campaignName, pending, metaCtx, usePsionicPayment)
    // S293 / SP-005 family completion: the unpaid refusal + commit hand-off
    // (hoisted — see commitMetamagicCast).
    commitMetamagicCast(result2, pending, { campaignName, playerStats, setPopupHtml, onExecute })
  }

  const handleSkip = async () => {
    const pending = getPending('metamagic')
    if (!pending) return

    cfClearPending('metamagic')

    // Skip writes NO cast row of its own (see the one-row law above): the
    // commit's single canonical `spell` row comes from executeSpellCast.
    const freeCastAuthorized = isFreeCastAuthorized(playerStats.name, pending.spellName, pending.spellLevel, playerStats, campaignName)
    const result = await prepareSpellCast(pending.spell, {}, {
      playerName: playerStats.name,
      playerStats,
      campaignName,
      isUpcast: false,
      freeCastAuthorized,
    })
    // S293 / SP-005 family completion — same unpaid refusal face as the
    // confirm leg (the skip lane pays at the base level: isUpcast false above).
    const refusal = resolveUnpaidConfirmRefusal(result.metaCtx, pending.spellLevel, pending.spellName)
    if (refusal) {
      refuseUnpaidMetamagicCast(refusal, { campaignName, casterName: playerStats.name, spellName: pending.spellName, setPopupHtml })
      return
    }
    onExecute(result.modifiedSpell, result.metaCtx)
  }

  return { handleConfirm, handleSkip }
}