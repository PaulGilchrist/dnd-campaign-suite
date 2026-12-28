import {
  applyAidEffect, applyHeroesFeastEffect, applyLesserRestorationEffect,
  applyMageArmorEffect,
  applyProtectionFromEvilAndGood,
  applyBaneEffect, applyBlessEffect, applyBeaconOfHopeEffect,
  applyHolyAuraEffect, applyHaste, applyInvisibility,
  applyGreaterInvisibility,
  applyAuraOfLifeEffect, applyAuraOfPurityEffect,
  applyCircleOfPowerEffect, applyCompulsionEffect,
  applyAuraOfVitalityEffect, applyDeathWardEffect,
  applyFeignDeath, applyHeroism,
  applyLongstriderEffect, applySpareTheDyingEffect,
  handleSanctuary, executeHandler,
} from '../../../services/automation/index.js'
import { triggerFaerieFire } from '../../../services/rules/features/faerieFireService.js'
import { triggerHeal } from '../../../services/rules/features/healService.js'
import { triggerForesight } from '../../../services/rules/features/foresightService.js'
import { triggerHoldMonster } from '../../../services/rules/features/holdMonsterService.js'
import { triggerCharmPerson } from '../../../services/rules/features/charmPersonService.js'
import { triggerCharmMonster } from '../../../services/rules/features/charmMonsterService.js'
import { triggerBanishment } from '../../../services/rules/features/banishmentService.js'
import { triggerRevivify } from '../../../services/rules/features/revivifyService.js'
import { triggerHealingWord } from '../../../services/rules/features/healingWordService.js'
import { applyPolymorph } from '../../../services/automation/handlers/spells/polymorphService.js'
import { confirmGreaterRestoration } from '../../../services/rules/features/greaterRestorationService.js'
import { confirmRemoveCurse } from '../../../services/rules/features/removeCurseService.js'
import { confirmRegenerate } from '../../../services/rules/features/regenerateService.js'
import { consumeMaterial } from '../../../services/rules/spells/materialComponents.js'
// LANE GZ (GX4=C 2026-11-30): direct handler import (SP-026 precedent — keeps
// the heavily-mocked automation barrel out of the lane) for the True Seeing
// confirm runner.
import { applyTrueSeeing } from '../../../services/automation/handlers/buffs/trueSeeingHandler.js'
// LANE WW1 (W-WALK sanction 2026-11-30): direct handler import (same
// trueSeeing/SP-026 rationale — keeps the heavily-mocked automation barrel out
// of the lane) for the Wind Walk confirm runner.
import { applyWindWalk } from '../../../services/automation/handlers/spells/windWalkHandler.js'
import { addEntry } from '../../../services/ui/logService.js'
import { getCombatSummary } from '../../../services/encounters/combatData.js'
import { rollbackSpellSlot } from '../useConfirmableFlow.js'
import { getRuntimeValue, setRuntimeValue } from '../../runtime/useRuntimeState.js'

// B4-6b (PP169/#398 Wave 19 — the CONFIRM-LANE gap, the canonical example's
// real break): cast-event stamp for the gated picker-confirm lane. The gated
// confirm lane bypasses executeSpellCast (CLA-033), so the central seam's
// lastSpellCast stamp (#789) never ran for these casts — the
// creature_within_5ft_casts_spell trigger gate (reactionDamageHandler.js
// gateNearbySpellCast — the Mage Slayer face) stayed blind to EVERY gated
// spell family cast (Bless, Aid, Bane, Holy Aura, Haste, Invisibility, …).
// B4-6 closed the feature-action 'bless:' lane; this closes the picker-confirm
// lane. Same record shape as both templates: round from the SYNC cached board
// (getCombatSummary — no per-cast fetch; a cold cache degrades to round 1, the
// documented round-1 aliasing residual). The key literal is MIRRORED here per
// the blessHandler.js circular-import precedent: the central seam's
// stampSpellCastEvent is private to execution/index.js (not exported), and
// that module imports the automation barrel this file imports. The key is
// registered in CAMPAIGN_KEYS (campaignKeys.js) so the SSE echo adopts
// campaign-level on every mounted tab (the casting PC's tab is not the
// holder's). PROCEEDING-FACE-ONLY (#789: a blocked cast is not a cast): the
// stamp fires after the effect service resolves; the revivify runner suppresses
// it on the castRefused refund face (mirroring the deferred cast row). The
// onExecute hand-off runners (runCureWounds/runAnimalFriendship/runHex/
// prismatic_spray) stamp NOTHING: they reach executeSpellCast via onExecute →
// castAction, which stamps at the central seam — a second write there would
// duplicate the record and mint a phantom cast event when the pipeline's
// block checks refuse mid-execution (the B4-6 double-stamp idempotency note
// covers same-record overwrites, not the refuse-after-stamp face).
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
// level-0 slot credit (rollbackSpellSlot credits spell_slots_level_0;
// greaterRestoration's free-cast refund increments at level 0) + a level-0
// cast row. Census: both faces are makePending-armed (spellGates.js:370/:1085
// — makePending validates spell.level and throws on nullish,
// spellGateHelpers.js:111-114), so the tails fired only on un-armable corrupt
// shapes — and the laundered 0 WOULD reach the slot ledger + the chronicle.
// This is the simple lane's belt per #1215's refuseCorruptSkipPending
// template. Validate-first (== null — a legal level 0, i.e. a cantrip pending,
// flows through), loud console.error naming the defect + the corrupt pending,
// honest refusal (true — the caller skips the money leg; the unpaid-skip
// law's dismiss-without-money-writes precedent).
function refuseCorruptPendingSpellLevel(pending, seam) {
    if (pending.spellLevel == null) {
        console.error(`[useSimpleSpellHandlers] ${seam}: refusing for "${pending.spellName}" — pending.spellLevel is missing; corrupt pending. No refund, no cast row, no write.`);
        return true;
    }
    return false;
}

// Shared runner helpers — every handler body is a small module-level function
// invoked with (d, pending, result), where d carries the hook's render-scoped
// deps (playerStats, campaignName, setPopupHtml, onExecute, …).

const allTargets = (d, pending) => pending.creatureTargets
const toArray = (value) => (Array.isArray(value) ? value : [value])
// Class A (gated item 2 — spell-save-DC formula family): the retired
// `|| 8 + (proficiency || 2)` tail FABRICATED a DC on a corrupt row (the
// builder caches spellAbilities.saveDc for EVERY spellcaster — absence is
// corrupt-only). Validate-first: loud console.error + honest null (the
// handler's buildSaveDc no-saveDc contract is the downstream loud face) —
// never a fabricated DC.
const computeSaveDc = (d, pending) => {
  const dc = pending.spellSaveDc || d.playerStats.spellAbilities?.saveDc
  if (!dc) {
    console.error(`[useSimpleSpellHandlers] "${pending.spellName}": spell save DC is missing (pending.spellSaveDc and spellAbilities.saveDc) — refusing to fabricate a DC (corrupt character row):`, d.playerStats?.name)
  }
  return dc
}

function showPopupIfPayload(d, popup) {
  if (popup?.payload && d.setPopupHtml) d.setPopupHtml(popup.payload)
}

function showPopupIfPresent(d, popup) {
  if (popup && d.setPopupHtml) d.setPopupHtml(popup.payload)
}

// getApplyFn/getTriggerFn are thunks so partially-mocked service modules
// (tests using vi.mock factories) only resolve when a handler actually runs.
const applySpell = (getApplyFn, bodyOf, showPopup = null) => async (d, pending, result) => {
  const applyFn = getApplyFn()
  const returned = await applyFn({ name: pending.spellName, spell: pending.spell, ...bodyOf(pending) }, d.playerStats, d.campaignName, null, result)
  stampConfirmLaneSpellCast(pending.spellName, d.playerStats, d.campaignName)
  if (showPopup) showPopup(d, returned)
}

const consumeThenApply = (material, runner) => async (d, pending, result) => {
  await consumeMaterial(d.playerStats, material, d.campaignName)
  await runner(d, pending, result)
}

const triggerSpell = (getTriggerFn, metaOf, showPopup = null) => async (d, pending, result) => {
  const triggerFn = getTriggerFn()
  const returned = await triggerFn(pending.spell, metaOf(pending, result), d.playerStats, d.campaignName, null)
  stampConfirmLaneSpellCast(pending.spellName, d.playerStats, d.campaignName)
  if (showPopup) showPopup(d, returned)
}

function areaAction(d, pending, type, saveType, metaCtx) {
  return {
    name: pending.spellName,
    spell: pending.spell,
    automation: { type, saveDc: computeSaveDc(d, pending), saveType },
    metaCtx,
  }
}

const areaExecute = (type, saveType) => async (d, pending, result) => {
  // d.characters (App roster) threads to the handler's cast-time immunity gate
  // (executeHandler 5th arg — sleep/spellCastService precedent). Handlers that
  // don't consult it ignore the extra arg.
  await executeHandler(areaAction(d, pending, type, saveType, { targets: result }), d.playerStats, d.campaignName, null, d.characters)
  stampConfirmLaneSpellCast(pending.spellName, d.playerStats, d.campaignName)
}

// Condition-lane Results face (improve-condition-aoe-results-face, 2026-11-24):
// Stinking Cloud's handle() awaits every sequential per-target save prompt and
// resolves with per-target save records ({ type: 'aoe_condition_results' }).
// The chooser lane used to DROP that payload — the chain closed silently after
// the last save. Stamping it on the shared popup transport lets renderPopup
// mount the same `.abjure-result`/saveEquationText Results face the condition
// modals ride. Identical executeHandler call shape to areaExecute (roster
// threading preserved for the cast-time immunity gate).
async function runStinkingCloud(d, pending, result) {
  const popup = await executeHandler(areaAction(d, pending, 'stinking_cloud', 'CON', { targets: result }), d.playerStats, d.campaignName, null, d.characters)
  stampConfirmLaneSpellCast(pending.spellName, d.playerStats, d.campaignName)
  showPopupIfPayload(d, popup)
}

// #34(ii) roster transport (the #1002 threading shape): the compulsion
// picker-confirm lane now THREADS the App roster (d.characters — the same
// roster areaExecute/runStinkingCloud forward as executeHandler's 5th arg)
// into applyCompulsionEffect's trailing roster arg, so the service's
// cast-time charm-immunity gate can consult the PLAYER face (isCharmedImmune's
// 2nd arg), not just the bestiary. The applySpell helper's shape has no roster
// slot, hence the dedicated runner (runSlow/runConfusion/runStinkingCloud
// idiom); the envelope + targetNames + stamp + popup legs are byte-identical
// to the applySpell shape this replaces.
async function runCompulsion(d, pending, result) {
  const popup = await applyCompulsionEffect(
    { name: pending.spellName, spell: pending.spell, automation: pending.spell.automation || { type: 'compulsion' } },
    d.playerStats, d.campaignName, result, d.characters
  )
  stampConfirmLaneSpellCast(pending.spellName, d.playerStats, d.campaignName)
  showPopupIfPayload(d, popup)
}

async function runSlow(d, pending, result) {
  const action = {
    name: pending.spellName,
    spell: pending.spell,
    automation: { type: 'slow', range: pending.range, saveDc: computeSaveDc(d, pending), saveType: 'WIS' },
    metaCtx: { targets: result },
  }
  await executeHandler(action, d.playerStats, d.campaignName, null, null)
  stampConfirmLaneSpellCast(pending.spellName, d.playerStats, d.campaignName)
}

async function runConfusion(d, pending, result) {
  const targetNames = toArray(result)
  const action = areaAction(d, pending, 'confusion', 'WIS', { targets: targetNames, metamagicHeighten: pending.metamagicHeighten })
  const popup = await executeHandler(action, d.playerStats, d.campaignName, null)
  stampConfirmLaneSpellCast(pending.spellName, d.playerStats, d.campaignName)
  showPopupIfPayload(d, popup)
}

async function runHeal(d, pending, result) {
  const targetName = result.targetName
  if (!targetName) return
  await triggerHeal(
    { name: pending.spellName, spell: pending.spell, level: pending.spellLevel },
    { targetName },
    d.playerStats,
    d.campaignName,
    null
  )
  stampConfirmLaneSpellCast(pending.spellName, d.playerStats, d.campaignName)
}

async function runForesight(d, pending, result) {
  const targetName = result?.[0] || pending.creatureTargets?.[0]
  if (!targetName) return
  const popup = await triggerForesight(
    { name: pending.spellName, spell: pending.spell },
    { targetName },
    d.playerStats,
    d.campaignName,
    null
  )
  stampConfirmLaneSpellCast(pending.spellName, d.playerStats, d.campaignName)
  showPopupIfPayload(d, popup)
}

async function runRegenerate(d, pending, result) {
  const targetName = result?.targetName
  if (!targetName) return
  const popup = await confirmRegenerate(
    { name: pending.spellName, spell: pending.spell, automation: { type: 'regenerate', range: pending.range } },
    d.playerStats,
    d.campaignName,
    null,
    targetName
  )
  stampConfirmLaneSpellCast(pending.spellName, d.playerStats, d.campaignName)
  showPopupIfPresent(d, popup)
}

async function runSanctuary(d, pending, result) {
  const targetName = result
  if (!targetName) return
  const action = {
    name: pending.spellName,
    spell: pending.spell,
    automation: { type: 'sanctuary', range: pending.range, duration: '1 minute', casting_time: pending.castingTime },
    metaCtx: { targetName },
  }
  const popup = await handleSanctuary(action, d.playerStats, d.campaignName, null)
  stampConfirmLaneSpellCast(pending.spellName, d.playerStats, d.campaignName)
  showPopupIfPresent(d, popup)
}

async function runPolymorph(d, pending, result) {
  const targetName = Array.isArray(result) ? result[0] : result
  if (!targetName) return
  const popup = await applyPolymorph(pending.spell, {
    polymorphTarget: targetName,
    characters: pending.characters || [],
  }, d.playerStats, d.campaignName, null)
  stampConfirmLaneSpellCast(pending.spellName, d.playerStats, d.campaignName)
  showPopupIfPayload(d, popup)
}

// SP-002: createConfirmHandler already paid the slot at the stamped paid level
// (stampPaidSlotLevel / CLA-086). Re-preparing here double-drank a base slot per
// cast AND pinned effectiveSpellLevel to 1 (MA-0127 Aid-family twin) — upcast lv2
// paid lv2 but adjudicated one Beast at lv1. Forward the paid level to the trigger
// so lv2 adjudicates 2 Beasts at lv2 (Banishment SP-012 lane shape).
async function runAnimalFriendship(d, pending, result) {
  const slotLevel = pending.metaCtx?.slotLevel || pending.spellLevel
  const spell = slotLevel && slotLevel !== pending.spell.level
    ? { ...pending.spell, level: slotLevel, baseLevel: pending.spell.level }
    : pending.spell
  // CLA-033: onExecute reaches runPostCastTriggers — opt out of the
  // confirm-lane rider seam so Beguiling Magic fires exactly once.
  pending.postCastTriggersRan = true
  d.onExecute(spell, { targetNames: toArray(result), slotLevel })
}

async function runRevivify(d, pending, result) {
  const targetName = result.targetName
  if (!targetName) return
  const popup = await triggerRevivify(
    pending.spell,
    { targetName },
    d.playerStats,
    d.campaignName,
    targetName
  )
  // SP-100: createConfirmHandler spends the slot before applyFn — refund it
  // when the trigger refuses (target no longer dead / material gone).
  // PX 2026-11-15: flag the refusal so the lane's deferred cast row is
  // suppressed too — a refunded cast must not log as if it fired.
  if (popup?.payload?.type === 'automation_info') {
    pending.castRefused = true
    // Charter Class A (S193/#1218 census): corrupt-pending belt for the refund
    // — the fabricated slot credit is refused; the refusal itself stands
    // (castRefused + popup legs are unchanged). See refuseCorruptPendingSpellLevel.
    if (!refuseCorruptPendingSpellLevel(pending, 'runRevivify refund')) {
      rollbackSpellSlot(d.playerStats.name, pending.spellName, pending.spellLevel, d.playerStats, d.campaignName)
    }
  }
  // B4-6b: the cast-event stamp is PROCEEDING-FACE-ONLY — a refused+refunded
  // Revivify is not a cast (#789 principle), so the castRefused flag that
  // suppresses the deferred cast row suppresses this stamp too.
  if (!pending.castRefused) {
    stampConfirmLaneSpellCast(pending.spellName, d.playerStats, d.campaignName)
  }
  showPopupIfPresent(d, popup)
}

function buildHealingWordPopup(spellName, healResult) {
  const bonusHealDetail = healResult.bonusDetails?.length > 0
    ? healResult.bonusDetails.map(t => `${t.amount} ${t.name}`).join(', ')
    : ''
  const rawTotal = healResult.rawTotal ?? healResult.healAmount
  return {
    type: 'heal',
    name: spellName,
    formula: healResult.formula,
    rolls: healResult.rolls || [],
    total: rawTotal,
    targetName: healResult.targetName,
    finalHeal: healResult.healAmount,
    bonusHeal: healResult.bonusHeal || 0,
    bonusHealDetail,
    healingRerollOriginalRolls: healResult.healingRerollOriginalRolls || null,
    healingRerollDisplayRolls: healResult.healingRerollDisplayRolls || null,
  }
}

// CLA-086: prefer the confirm-handler's canonical paid-slot stamp
// (useConfirmableFlow.stampPaidSlotLevel) over the base makePending spellLevel.
function healSlotLevel(pending) {
  return pending.metaCtx?.slotLevel || pending.spellLevel
}

async function runHealingWord(d, pending, result) {
  const targetName = result.targetName
  if (!targetName) return
  const healResult = await triggerHealingWord(
    pending.spell,
    { targetName, slotLevel: healSlotLevel(pending) },
    d.playerStats,
    d.campaignName,
    null
  )
  stampConfirmLaneSpellCast(pending.spellName, d.playerStats, d.campaignName)
  if (healResult && d.setPopupHtml) {
    d.setPopupHtml(buildHealingWordPopup(pending.spellName, healResult))
  }
}

async function runCureWounds(d, pending, result) {
  const targetName = result.targetName
  if (!targetName) return
  d.onExecute(pending.spell, { targetName, slotLevel: healSlotLevel(pending) })
}

// CLA-107: forward the HexAbilityModal chooser selection (persisted on pending
// by gateHex) onto the execute metaCtx — previously dropped, pinning STR.
async function runHex(d, pending, result) {
  const targetName = Array.isArray(result) ? result[0] : result
  if (!targetName) return
  // CLA-033: onExecute reaches runPostCastTriggers — opt out of the
  // confirm-lane rider seam so Beguiling Magic fires exactly once.
  pending.postCastTriggersRan = true
  d.onExecute(pending.spell, { targetName, hexAbility: pending.hexAbility })
}

function refundGreaterRestorationNoEffects(d) {
  const pending = d.getPending('greaterRestoration')
  if (!pending) return
  d.cfClearPending('greaterRestoration')
  // Paid-state gate (2026-11-15 unpaid-skip law, see useConfirmableFlow
  // createSkipHandler): the "No effects to restore" picker button fires while the
  // chooser is still UNPAID (the slot is only consumed by createConfirmHandler),
  // so the old unconditional refund+log credited a slot never spent. The
  // refund+log pair stays byte-identical for a genuinely paid pending.
  if (!pending.slotConsumed) return
  // Charter Class A (S193/#1218 census): the corrupt-pending belt for the
  // paid leg — see refuseCorruptPendingSpellLevel. The picker dismissal above
  // already ran (the unpaid-skip law's dismiss-without-money-writes shape);
  // the refund + row are refused.
  if (refuseCorruptPendingSpellLevel(pending, 'refundGreaterRestorationNoEffects')) return
  const slotKey = `spell_slots_level_${pending.spellLevel}`
  const current = getRuntimeValue(d.playerStats.name, slotKey, d.campaignName)
  const max = (d.playerStats.spellAbilities && d.playerStats.spellAbilities[slotKey]) || 0
  const available = current != null ? current : max
  if (available >= 0) {
    setRuntimeValue(d.playerStats.name, slotKey, available + 1, d.campaignName)
  }
  addEntry(d.campaignName, {
    type: 'spell',
    characterName: d.playerStats.name,
    targetName: null,
    targets: [],
    spellName: pending.spellName,
    spellLevel: pending.spellLevel,
    castingTime: pending.castingTime,
    timestamp: Date.now(),
  }).catch((e) => { console.error("[useSimpleSpellHandlers:log-error]", e); })
}

// Declarative handler registry: each spec maps a gated spell to its confirm
// runner plus the target selectors handed to createConfirmHandler/createSkipHandler.
//
// SP-127 SWEEP (bug-simple-spell-specs-missing-confirm-targets-cast-log-misstamp,
// 2026-12-06): every picker-gated spec must carry a confirmTargets clause, or the
// createConfirmHandler default stamps targets = pending.creatureTargets (ALL
// picker candidates) with targetName = candidates[0] into the generic type:'spell'
// cast row instead of the chooser selection (the auraOfVitality 8d1c18a30 twin).
// Array-transport lanes (CreatureSelectionModal multi-select, SecondaryTargetModal
// [targetName] wrappers, and the raw-string hex/sanctuary pickers) use
// toArray(sel); the object-transport heal family ({targetName} payloads) uses
// [sel.targetName]. Cast rows without a seam stamp (castLogOwnedByExecution:
// cureWounds/animalFriendship/prismatic_spray) need none.
const SIMPLE_SPELL_SPECS = [
  // SP-127: forward the paid slot level (stampPaidSlotLevel / CLA-086 seam) so an
  // lv3 upcast resolves hpMaxIncreaseExpression at slot 3 (+10), not the base
  // spell.level (+5). confirmTargets reports ONLY the chooser selection — the
  // allTargets default stamped every combatant (plus a stray targetName) in the
  // cast log; revivify/protectionFromEvilAndGood exact-list precedent.
  { name: 'aid', key: 'Aid', run: applySpell(() => applyAidEffect, p => ({ automation: { type: 'aid', range: p.range, maxTargets: p.maxTargets }, spellSlotLevel: p.metaCtx?.slotLevel || p.spellLevel })), confirmTargets: (d, pending, sel) => toArray(sel) },
  // SP-011: forward the paid slot level (stampPaidSlotLevel / CLA-086 seam) so an
  // lv2 upcast stamps te slotLevel:2 and logs spellLevel:2 instead of resolving at
  // the base makePending level.
  { name: 'bane', key: 'Bane', run: applySpell(() => applyBaneEffect, p => ({ automation: { type: 'bane', range: p.range, maxTargets: p.maxTargets }, level: p.metaCtx?.slotLevel || p.spellLevel, casting_time: p.castingTime })), confirmTargets: (d, pending, sel) => toArray(sel) },
  // Class A #1156 (S90 — completes #1151[b]'s bless face): the envelope now
  // stamps casting_time from the pending's bare disk passthrough (makePending
  // — the bane spec's own one-token shape), retiring the #1151 PENDING-FIX
  // entanglement: the bless spec stamped NOTHING, so blessService read
  // undefined on EVERY healthy cast and its `|| '1 action'` tail falsely
  // claimed '1 action' on 2024 rows (disk authors 'Action' — a live Class D
  // false-claim). The service tails are now guarded (honest absence).
  { name: 'bless', key: 'Bless', run: applySpell(() => applyBlessEffect, p => ({ automation: { type: 'bless', range: p.range, maxTargets: p.maxTargets }, level: p.metaCtx?.slotLevel || p.spellLevel, casting_time: p.castingTime })), confirmTargets: (d, pending, sel) => toArray(sel) },
  { name: 'faerieFire', key: 'FaerieFire', run: triggerSpell(() => triggerFaerieFire, (p, r) => ({ targets: toArray(r) }), showPopupIfPayload), confirmTargets: (d, pending, sel) => toArray(sel) },
  { name: 'holyAura', key: 'HolyAura', run: applySpell(() => applyHolyAuraEffect, p => ({ automation: { type: 'holy_aura', duration: p.spell.duration, auraRange: 30, casting_time: p.castingTime } }), showPopupIfPresent), confirmTargets: (d, pending, sel) => toArray(sel) },
  { name: 'slow', key: 'Slow', run: runSlow, confirmTargets: (d, pending, sel) => toArray(sel) },
  { name: 'haste', key: 'Haste', run: applySpell(() => applyHaste, () => ({ automation: { type: 'haste' } })), confirmTargets: (d, pending, sel) => toArray(sel) },
  { name: 'invisibility', key: 'Invisibility', run: applySpell(() => applyInvisibility, () => ({ automation: { type: 'invisibility' } })), confirmTargets: (d, pending, sel) => toArray(sel) },
  { name: 'greaterInvisibility', key: 'GreaterInvisibility', run: applySpell(() => applyGreaterInvisibility, () => ({ automation: { type: 'greater_invisibility' } })), confirmTargets: (d, pending, sel) => toArray(sel) },
  { name: 'feignDeath', key: 'FeignDeath', run: applySpell(() => applyFeignDeath, () => ({ automation: { type: 'feign_death' } }), showPopupIfPresent), confirmTargets: (d, pending, sel) => toArray(sel) },
  { name: 'heal', key: 'Heal', run: runHeal, confirmTargets: (d, pending, sel) => [sel.targetName] },
  { name: 'longstrider', key: 'Longstrider', run: applySpell(() => applyLongstriderEffect, () => ({ automation: { type: 'longstrider' } }), showPopupIfPresent), confirmTargets: (d, pending, sel) => toArray(sel) },
  // LANE GZ (GX4=C 2026-11-30): True Seeing confirm runner — gateTrueSeeing
  // picker → applyTrueSeeing (activeBuffs truesight row + {600,'rest'}
  // ladder clock derived from the disk '1 hour' duration).
  { name: 'trueSeeing', key: 'TrueSeeing', run: applySpell(() => applyTrueSeeing, () => ({ automation: { type: 'true_seeing' } }), showPopupIfPresent), confirmTargets: (d, pending, sel) => toArray(sel) },
  // LANE WW1 (W-WALK sanction 2026-11-30): gateWindWalk picker (up to the disk
  // maxTargets: 10) → applyWindWalk — gaseous form buff/te + {4800,'rest'}
  // ladder clock derived off the disk '8 hours' byte. Log ONLY the chooser
  // selection (aid/trueSeeing toArray(sel) precedent).
  // Class A #1110 (S35): bare DISK automation forward (#1092 deathWard/mageArmor
  // shape) — the `|| { type: 'wind_walk' }` tail fabricated a block on corrupt
  // rows; both disk rows author the wind_walk block and the handler carries its
  // own loud disk-hole faces (maxTargets / duration), so the row is the sole
  // author.
  { name: 'windWalk', key: 'WindWalk', run: applySpell(() => applyWindWalk, p => ({ automation: p.spell.automation }), showPopupIfPresent), confirmTargets: (d, pending, sel) => toArray(sel) },
  // Object-transport lanes ({ targetName } payload, NOT array): the confirm
  // selection is sel.targetName — toArray(sel) would wrap the whole object.
  { name: 'spareTheDying', key: 'SpareTheDying', run: applySpell(() => applySpareTheDyingEffect, () => ({ automation: { type: 'spare_the_dying' } }), showPopupIfPresent), confirmTargets: (d, pending, sel) => [sel.targetName] },
  { name: 'beaconOfHope', key: 'BeaconOfHope', run: applySpell(() => applyBeaconOfHopeEffect, p => ({ automation: { type: 'beacon_of_hope', range: p.range } }), showPopupIfPresent), confirmTargets: (d, pending, sel) => toArray(sel) },
  // BATCH-D (lane G12d, G12c-5=A): forward the DISK automation row (windWalk/
  // auraOfPurity precedent) — the old synth row dropped hpMaxIncreaseExpression
  // and slotLevel, forcing the handler to hardcode the math (both bytes are
  // authored on spells.json + 2024/spells.json heroes-feast).
  // Class A #1110 (S35): the corrupt-row `|| { type: 'heroes_feast', … }` tail
  // is DELETED (#1092 bare-disk-forward shape) — both disk rows author the full
  // block and heroesFeastHandler carries its own MA-1215 loud missing-byte
  // faces (hpMaxIncreaseExpression / slotLevel / maxTargets), so the row is the
  // sole author.
  { name: 'heroesFeast', key: 'HeroesFeast', run: consumeThenApply('Gem-Encrusted Bowl (1,000 gp)', applySpell(() => applyHeroesFeastEffect, p => ({ automation: p.spell.automation }))), confirmTargets: (d, pending, sel) => toArray(sel) },
  { name: 'auraOfLife', key: 'AuraOfLife', run: applySpell(() => applyAuraOfLifeEffect, () => ({ automation: { type: 'aura_of_life' } })), confirmTargets: (d, pending, sel) => toArray(sel) },
  // Class A #1110 (S35): bare DISK automation forward (#1092 shape) — the
  // `|| { type: 'aura_of_purity' }` tail fabricated a block on corrupt rows;
  // the 2024 disk row authors the aura_of_purity block (resistanceTypes /
  // saveAdvantageConditions / auraRange), so the row is the sole author.
  { name: 'auraOfPurity', key: 'AuraOfPurity', run: applySpell(() => applyAuraOfPurityEffect, p => ({ automation: p.spell.automation })), confirmTargets: (d, pending, sel) => toArray(sel) },
  // Class A #1129 (S44): bare DISK automation forward (#1092/#1110 shape) — the
  // `|| { type: 'circle_of_power', auraRange: 30 }` tail fabricated a block on
  // corrupt rows AND fired on every healthy cast (the row authored NO automation);
  // the 2024 disk row now authors the circle_of_power block (PHB'24 p.250: type /
  // duration / auraRange 30), so the row is the sole author. The handler reads
  // only auto.type (popup automationType echo — the popup face renders
  // name+description only) + echoes auto; no mechanic byte rides the block
  // (#1092 INERT precedent: no disk-hole guard needed — a corrupt row honestly
  // surfaces undefined).
  { name: 'circleOfPower', key: 'CircleOfPower', run: applySpell(() => applyCircleOfPowerEffect, p => ({ automation: p.spell.automation }), showPopupIfPayload), confirmTargets: (d, pending, sel) => toArray(sel) },
  { name: 'compulsion', key: 'Compulsion', run: runCompulsion, confirmTargets: (d, pending, sel) => toArray(sel) },
  // SP-127 twins: fold the paid upcast level (same one-liner as aid) —
  // auraOfVitalityHandler.js:39 consumes spellSlotLevel so the fold is live;
  // deathWardHandler never reads it (RAW static) — byte-harmless twin.
  // 2026-12-06 (bug-aura-of-vitality-cast-log-stamps-first-board-creature):
  // the healing-picker selection must be the ONLY cast-log target — the
  // allTargets default stamped targetName = candidates[0] (an Ogre!) plus the
  // full 16-creature candidate list while the hp_change row healed the picked
  // player (aid/trueSeeing/windWalk confirmTargets law).
  // Class A #1110 (S35): the corrupt-row `|| { type: 'aura_of_vitality' }` tail
  // is DELETED (#1092 bare-disk-forward shape) — the 2024 disk row authors the
  // aura_of_vitality block and the handler's #1077 guards refuse a missing
  // slot-level/heal-expression loudly (console-only, zero writes), so the row
  // is the sole author. spellSlotLevel forwarding is UNTOUCHED (it is the
  // spec's own leg, not the tail).
  { name: 'auraOfVitality', key: 'AuraOfVitality', run: applySpell(() => applyAuraOfVitalityEffect, p => ({ automation: p.spell.automation, spellSlotLevel: p.metaCtx?.slotLevel || p.spellLevel }), showPopupIfPayload), confirmTargets: (d, pending, sel) => toArray(sel) },
  // Class A #1092 (S16): bare DISK automation forward (windWalk/auraOfPurity
  // precedent) — the `|| { type: 'death_ward' }` tail fabricated a block on
  // corrupt rows; the field is INERT for applyDeathWard (it reads action.spell,
  // never action.automation), so the honest shape is the bare disk forward.
  { name: 'deathWard', key: 'DeathWard', run: applySpell(() => applyDeathWardEffect, p => ({ automation: p.spell.automation, spellSlotLevel: p.metaCtx?.slotLevel || p.spellLevel }), showPopupIfPayload), confirmTargets: (d, pending, sel) => toArray(sel) },
  // Class A #1110 (S35): bare DISK automation forward (#1092 shape) — the
  // `|| { type: 'heroism' }` tail fabricated a block on corrupt rows; the field
  // is INERT for applyHeroism (it reads action.spell — the row's own automation
  // block carries duration/tempHpExpression — and only ECHOES action.automation
  // on the success popup), so the honest shape is the bare disk forward.
  { name: 'heroism', key: 'Heroism', run: applySpell(() => applyHeroism, p => ({ automation: p.spell.automation }), showPopupIfPayload), confirmTargets: (d, pending, sel) => toArray(sel) },
  { name: 'greaterRestoration', key: 'GreaterRestoration', run: consumeThenApply('Diamond Dust (100 gp)', applySpell(() => confirmGreaterRestoration, p => ({ automation: { type: 'greater_restoration', range: p.range } }))), confirmTargets: (d, pending, sel) => [sel.targetName] },
  { name: 'lesserRestoration', key: 'LesserRestoration', run: applySpell(() => applyLesserRestorationEffect, p => ({ automation: { type: 'lesser_restoration', range: p.range } })), confirmTargets: (d, pending, sel) => [sel.targetName] },
  { name: 'removeCurse', key: 'RemoveCurse', run: applySpell(() => confirmRemoveCurse, p => ({ automation: { type: 'remove_curse', range: p.range } }), showPopupIfPayload), confirmTargets: (d, pending, sel) => [sel.targetName] },
  // Class A #1092 (S16): bare DISK automation forward — the unconditional
  // `{ type: 'mage_armor', range: p.range }` synth ignored the disk row and
  // fabricated a block; the field is INERT for applyMageArmor (it reads
  // action.spell, never action.automation), so the honest shape is the bare
  // disk forward (the row is the sole author).
  { name: 'mageArmor', key: 'MageArmor', run: applySpell(() => applyMageArmorEffect, p => ({ automation: p.spell.automation })), confirmTargets: (d, pending, sel) => toArray(sel) },
  // SP-052: single-target confirm lane — log ONLY the radio selection (aid
  // toArray(sel) precedent). The allTargets default stamped every combatant with
  // creatureTargets[0] ("Bandit 1") as targetName no matter who was picked, so the
  // cast log lied about the target even when the radio worked.
  { name: 'foresight', key: 'Foresight', run: runForesight, confirmTargets: (d, pending, sel) => toArray(sel) },
  {
    name: 'protectionFromEvilAndGood',
    key: 'ProtectionFromEvilAndGood',
    run: consumeThenApply('Flask of Holy Water (25 gp)', applySpell(() => applyProtectionFromEvilAndGood, () => ({ automation: { type: 'protection_from_evil_and_good' } }))),
    confirmTargets: (d, pending) => [pending.creatureTargets.find(n => n === d.playerStats.name) || pending.creatureTargets[0]],
    skipTargets: (d, pending) => [pending.creatureTargets[0]],
  },
  { name: 'regenerate', key: 'Regenerate', run: runRegenerate, confirmTargets: (d, pending, sel) => [sel.targetName] },
  { name: 'sanctuary', key: 'Sanctuary', run: runSanctuary, confirmTargets: (d, pending, sel) => toArray(sel) },
  { name: 'sleetStorm', key: 'SleetStorm', run: areaExecute('sleet_storm', 'DEX'), confirmTargets: (d, pending, sel) => toArray(sel) },
  { name: 'cureWounds', key: 'CureWounds', run: runCureWounds, castLogOwnedByExecution: true },
  { name: 'holdMonster', key: 'HoldMonster', run: triggerSpell(() => triggerHoldMonster, (p, r) => ({ holdMonsterTargets: toArray(r) })), confirmTargets: (d, pending, sel) => toArray(sel) },
  { name: 'holdPerson', key: 'HoldPerson', run: triggerSpell(() => triggerHoldMonster, (p, r) => ({ holdPersonTargets: toArray(r) })), confirmTargets: (d, pending, sel) => toArray(sel) },
  { name: 'polymorph', key: 'Polymorph', run: runPolymorph, confirmTargets: (d, pending, sel) => toArray(sel) },
  // 2026-12-04 (bug-animal-friendship-double-spell-cast-row): runAnimalFriendship
  // hands off to onExecute → executeSpellCast, which lands the canonical full-
  // description spell row — the seam must not stamp a twin (a8c248a0c law).
  { name: 'animalFriendship', key: 'AnimalFriendship', run: runAnimalFriendship, castLogOwnedByExecution: true },
  // Class E #1268 (S230): the dead `...(p._metaCtx || {})` spread is DELETED
  // from both charm runners. Census: the SOLE producer of these pendings
  // (gateCharmPerson/gateCharmMonster → makePending, spellGates.js:292/:309)
  // arms NO metaCtx carrier under ANY key — CLA-219 (a9f464b2c) added the
  // spread and never armed one (dead from birth); `_metaCtx` is a real carrier
  // only on 'metamagic' pendings (useSpellMetamagicGates.js:443), a lane the
  // charm gate short-circuits before (gateMetamagic returns on a handled gate,
  // before queueSorceryMetamagic). The services rebuild action.metaCtx from
  // NAMED fields only (charmPersonService :108-114/:139-143, charmMonsterService
  // :51-55/:81-83), so the spread fed nothing on every reachable pending.
  // CLA-219's Magical Ambush transport is handler-side (foldMagicalAmbush,
  // charmSpellUtils.js) — untouched. Bare-metaOf sibling shape: holdMonster/
  // holdPerson above. Falsifier: charm-runner-transport test (#1268).
  { name: 'charmPerson', key: 'CharmPerson', run: triggerSpell(() => triggerCharmPerson, (p, r) => ({ charmPersonTargets: toArray(r), characters: p.characters || [] })), confirmTargets: (d, pending, sel) => toArray(sel) },
  { name: 'charmMonster', key: 'CharmMonster', run: triggerSpell(() => triggerCharmMonster, (p, r) => ({ charmMonsterTargets: toArray(r), characters: p.characters || [] })), confirmTargets: (d, pending, sel) => toArray(sel) },
  { name: 'banishment', key: 'Banishment', run: triggerSpell(() => triggerBanishment, (p, r) => ({ banishmentTargets: toArray(r) }), showPopupIfPayload), confirmTargets: (d, pending, sel) => toArray(sel) },
  { name: 'prismatic_spray', key: 'PrismaticSpray', run: async (d, pending, result) => d.onExecute(pending.spell, { selectedTargets: toArray(result) }), castLogOwnedByExecution: true },
  { name: 'hex', key: 'Hex', run: runHex, confirmTargets: (d, pending, sel) => toArray(sel) },
  // PX 2026-11-15: deferCastLog — the refusal+refund lane must not stamp a
  // type:'spell' cast row for a cast that did nothing (see runRevivify).
  { name: 'revivify', key: 'Revivify', run: runRevivify, deferCastLog: true, confirmTargets: (d, pending, sel) => (sel?.targetName ? [sel.targetName] : pending.creatureTargets) },
  { name: 'stinkingCloud', key: 'StinkingCloud', run: runStinkingCloud, confirmTargets: (d, pending, sel) => toArray(sel) },
  { name: 'confusion', key: 'Confusion', run: runConfusion, confirmTargets: (d, pending, sel) => toArray(sel) },
  { name: 'healingWord', key: 'HealingWord', run: runHealingWord, confirmTargets: (d, pending, sel) => [sel.targetName] },
  { name: 'web', key: 'Web', run: areaExecute('web_area_save', 'DEX'), confirmTargets: (d, pending, sel) => toArray(sel) },
  // S136 (owner "WIRE IT" 2026-11-19 dispatch wiring): the zone-writer twin of
  // web/sleet — areaExecute fires 'grease_area_save' through the registry
  // (automation/index.js HANDLER_MAP → greaseAreaSaveHandler.handle), the sole
  // writer of the `_grease_<caster>` tracking key the turn-start reader lane
  // (expireStaleEffects Phase 6) consumes.
  { name: 'grease', key: 'Grease', run: areaExecute('grease_area_save', 'DEX'), confirmTargets: (d, pending, sel) => toArray(sel) },
]

export function useSimpleSpellHandlers({ createConfirmHandler, createSkipHandler, playerStats, campaignName, setPopupHtml, getPending, cfClearPending, onExecute, characters }) {
  const deps = { playerStats, campaignName, setPopupHtml, getPending, cfClearPending, onExecute, characters }
  const handlers = {}
  for (const spec of SIMPLE_SPELL_SPECS) {
    const confirmTargets = spec.confirmTargets || allTargets
    const skipTargets = spec.skipTargets || allTargets
    handlers[`handle${spec.key}Confirm`] = createConfirmHandler(spec.name, (pending, result) => spec.run(deps, pending, result), (pending, sel) => confirmTargets(deps, pending, sel), { deferCastLog: !!spec.deferCastLog, castLogOwnedByExecution: !!spec.castLogOwnedByExecution })
    handlers[`handle${spec.key}Skip`] = createSkipHandler(spec.name, (pending) => skipTargets(deps, pending))
  }
  handlers.handleGreaterRestorationNoEffects = () => refundGreaterRestorationNoEffects(deps)
  return handlers
}
