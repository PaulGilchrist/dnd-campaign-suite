import { getRuntimeValue, setRuntimeBatch, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js'
import { clearAllExpirationEffects } from './expirations.js'
import { rollD20 } from '../../../services/dice/diceRoller.js'
import * as storageService from '../../../services/ui/storage.js'
import { getCombatSummary, setCombatSummaryCache } from '../../../services/encounters/combatData.js'
import { clearAllConcentrations } from '../../../services/combat/concentration/concentrationService.js'
import { addEntry } from '../../../services/ui/logService.js'
import { grantCelestialResilience } from '../../../services/automation/handlers/class-warlock/celestialResilienceHandler.js'
import { setTempHp } from '../../../services/automation/handlers/buffs/tempHpService.js'
import { endInvisibility, endGreaterInvisibility } from '../features/invisibilityService.js'
import { endPsychicVeil } from '../features/psychicVeilService.js'
import { clearHuntersMarkConcentration } from './restRules.js'
import { getLongRestResources, spellSlotLevels, getLevelAfterLongRest } from './restRules-constants.js'
import { GATED_TRACKED_KEYS } from '../trackedResources.js'
import utils from '../../../services/ui/utils.js'
import { sweepRestClocks } from './zoneDurationClock.js'
import { getCelestialResilienceSelfTempHp } from './restRules-celestialResilience.js'
import { writeTargetEffectsBucket } from '../../combat/conditions/targetEffectsBucket.js'
import { collectRaceGrantFreeCastSpecs, raceFreeCastLatchKey } from '../spells/spellPreparationService.js'

// Campaign targetEffect keys cleared on long rest, in original evaluation order.
// Each entry is a list of effect keys removed by one read/filter/write cycle.
const LONG_REST_TARGET_EFFECT_CLEAR_KEYS = [
  // MA-1451 ability_score_drain and MA-1489 hp_max_reduce were REMOVED from
  // this list 2026-11-30 (owner ruling W22=A, superseding the earlier 'te
  // convention: long-rest restore' rulings that lived here and in
  // targetEffectDefinitions.js): both RAW rows state NO end for the drain —
  // an indeterminate duration is class 5 on the AGENTS.md duration law
  // (cleared ONLY by a manual GM action: Greater Restoration on PCs, the
  // badge-✕ manual lane / manualEndHpMaxReduce refund, or GM adjudication).
  // NO seam — initiative roll, short rest, or long rest — auto-clears them.
  ['clairvoyant_combatant'],
  ['pass_without_trace_bonus'],
  ['blur'],
  ['regenerate'],
  ['beacon_of_hope'],
  ['resistance_damage_reduction'],
  // B1-3 (owner ruling 2026-12-20): the 2014/5e Resistance lane's te — the
  // same 'Up to 1 minute' combat-class rung as its 2024 sibling (a long rest
  // clears it; the armed {rounds:10,'combat'} backstop clock coexists under
  // the whichever-first law).
  ['resistance_save_bonus'],
  ['barkskin'],
  ['enhance_ability'],
  ['circle_of_power'],
  ['foresight', 'advantage_attacks', 'advantage_saves', 'advantage_abilities'],
  ['starry_form'],
]

// Set each [key, value] entry for a character with skipSync=true, in order.
function resetFlags(name, campaignName, entries) {
  for (const [key, value] of entries) {
    setRuntimeValue(name, key, value, campaignName, true)
  }
}

// Gated tracked keys (improve tracked-resource-ghost-keys, 2026-11-14
// ownership-classification pass): STATICALLY_OWNABLE keys are seeded ONLY for
// their owners by computeTrackedResources — the full classification lives in
// trackedResources.js GATED_TRACKED_KEYS (single source of truth; this list
// agrees with it BY CONSTRUCTION — it imports the same constant). The first
// three entries are the shipped 03e419d35 pool gate
// (layOnHandsPool/preserveLifePool/healinglightPool); the pass completes the
// catalog (sorceryPoints, ragePoints, kiPoints, class-specific *Uses, ...).
// Their LONG_REST re-arm must not fan `key: null` rows into non-owner
// buckets — unowned = nothing to re-arm; an owner's seed put the key in
// `_trackedResources`, so the guard below keeps every owner reset
// byte-identical.
//
// Every OTHER LONG_REST_RESOURCES key keeps the unconditional null fan-out:
// it is the CLA-130 batch safety net that re-arms handler-owned latches
// (`tranceOfOrderUses`, `warriorofthegodsPool`, `warpingImplosionUses`, the
// automation-derived `*Uses` counters — see trackedResources.js
// HANDLER_OWNED_LATCH_KEYS) which are deliberately NEVER in
// `_trackedResources` even for their owners — gating them here by
// `key in tracked` would retire the owners' only re-arm (CLA-364 BUG-A
// family). RESIDUAL (documented, out of scope): the SHORT_REST_RESOURCES
// fan-out keeps the same unconditional behavior for its listed keys.
const GATED_POOL_KEYS = GATED_TRACKED_KEYS

function buildLongRestCharData(playerStats) {
  const charData = {}

  charData.currentHitPoints = playerStats.hitPoints
  charData.tempHp = null

  if (playerStats.spellAbilities) {
    for (const level of spellSlotLevels()) {
      const key = `spell_slots_level_${level}`
      const max = playerStats.spellAbilities[key]
      if (max != null) {
        charData[key] = max
      }
    }
  }

  charData.shortRestHitDice = playerStats.level

  const tracked = playerStats._trackedResources || {}
  getLongRestResources().forEach((key) => {
    if (GATED_POOL_KEYS.includes(key) && !(key in tracked)) return
    charData[key] = null
  })

  // Clear post-cast rider uses on long rest (e.g. Beguiling Magic)
  const passives = playerStats.automation?.passives ?? []
  for (const p of passives) {
    if ((p.type === 'post_cast_rider' || (p.type === 'passive_rule' && p.riderSave)) && p.riderSave?.recharge === 'long_rest') {
      const riderName = p.name
      const usesKey = `postCastRider_${riderName.replace(/\s+/g, '_')}`
      charData[usesKey] = null
    }
  }

  // Clear active buffs and conditions as part of the atomic batch so SSE echo carries correct final state
  charData.activeBuffs = []
  charData.activeConditions = []
  charData.activeConditionMeta = {}

  return charData
}

// Clear the RESTING creature's Globe of Invulnerability target effects and
// remove THEIR True Polymorph summoned creatures / object transforms on long
// rest (per-creature seam law, owner ruling 2026-11-10: rows cast by / placed
// on the resting character only — other creatures' summons survive).
function clearLongRestSummonEffects(campaignName, name) {
  const mine = utils.getName(name)
  const involvesResting = te => te.target === mine || te.source === mine
  const storedEffects = getRuntimeValue('campaign', 'targetEffects') || []
  if (Array.isArray(storedEffects)) {
    writeTargetEffectsBucket(storedEffects.filter(te => !(involvesResting(te) && (te.effect === 'globe_barrier' || te.effect === 'antimagic_field' || te.effect === 'protection_from_evil_and_good' || te.effect === 'forcecage' || te.effect === 'polymorph' || te.effect === 'animal_shapes' || te.effect === 'true_polymorph' || te.effect === 'object_transform' || te.effect === 'shapechange'))), campaignName)
  }

  const longRestCs = getCombatSummary(campaignName)
  if (!longRestCs?.creatures) return

  const summonedToRemove = longRestCs.creatures.filter(c => c.summonSource === 'true_polymorph' && utils.getName(c.summonedBy) === mine)
  if (summonedToRemove.length > 0) {
    longRestCs.creatures = longRestCs.creatures.filter(c => !(c.summonSource === 'true_polymorph' && utils.getName(c.summonedBy) === mine))
    storageService.default.set('combatSummary', longRestCs, campaignName)
    setCombatSummaryCache(longRestCs, campaignName)
  }

  const objectTransforms = longRestCs.creatures.filter(c => c.polymorphObject && utils.getName(c.polymorphSource) === mine)
  if (objectTransforms.length > 0) {
    for (const creature of objectTransforms) {
      const original = creature.polymorphOriginal || {}
      if (original.maxHp !== undefined) creature.maxHp = original.maxHp
      if (original.ac !== undefined) creature.ac = original.ac
      if (original.speed !== undefined) creature.speed = original.speed
      delete creature.polymorphObject
      delete creature.objectType
      const activeConditions = getRuntimeValue(creature.name, 'activeConditions', campaignName) || []
      const filteredConds = activeConditions.filter(c => String(c).toLowerCase() !== 'incapacitated')
      if (filteredConds.length !== activeConditions.length) {
        setRuntimeValue(creature.name, 'activeConditions', filteredConds, campaignName)
      }
    }
    storageService.default.set('combatSummary', longRestCs, campaignName)
    setCombatSummaryCache(longRestCs, campaignName)
  }
}

function clearLongRestCharacterFlags(charData) {
  // Clear Awakened Mind target on long rest
  charData.awakenedMindTarget = null

  // Clear Clairvoyant Combatant target on long rest
  charData.clairvoyantCombatantTarget = null
  charData.clairvoyantCombatantUses = null

  // Clear death save state on long rest
  charData.deathSaves = [false, false, false]
  charData.deathFailures = [false, false, false]
  charData.isDead = 0

  // Clear Zealous Presence buff marker on long rest (recharges on long rest or rage expenditure)
  charData.zealousPresenceActive = null

  // Clear Living Legend active state on long rest
  charData.livingLegendActive = null
  charData.unerringStrikeUsed = null

  // Clear Holy Nimbus active state on long rest
  charData.holyNimbusActive = null

  // Clear Elder Champion active state on long rest
  charData.elderChampionActive = null

  // Clear Avenging Angel active state on long rest
  charData.avengingAngelActive = null

  // Clear Peerless Athlete active state on long rest
  charData.peerlessAthleteActive = null

  // Clear Trance of Order active state on long rest
  charData.tranceOfOrderActive = null

  // Clear Fanatical Focus used state on long rest (Barbarian feature, per long rest)
  charData.fanaticalFocusUsed = null

  // Clear Wild Magic Surge badge on long rest
  charData.wildMagicSurgeEffects = null

  // Clear Large Form active state and rest-used flag on long rest
  charData.largeFormActive = null
  charData.largeFormActive_restUsed = null

  // Clear Vow of Enmity active state on long rest
  charData.vowOfEnmityTarget = null
  charData.vowOfEnmityCostPaid = null
}

async function clearVowOfEnmityTargets(name, campaignName) {
  const vowTarget = getRuntimeValue(name, 'vowOfEnmityTarget', campaignName)
  if (!vowTarget) return
  // fix#354(b) site 2/4 (unguarded-filtered-activeBuffs-rewrite class, fix#170
  // census / fix#337S stamp ledger :1817): validate-first idiom per
  // invisibilityService.js:20-35 (fix#349(a)) + fix#352 loud-console.error +
  // zero-write refusal. Pre-fix `|| []` clobbered a missing store with [].
  // Valid store -> filter+write verbatim.
  const targetBuffs = getRuntimeValue(vowTarget, 'activeBuffs', campaignName)
  if (!Array.isArray(targetBuffs)) {
    console.error('[restRules] Refusing vow_of_enmity activeBuffs rewrite — stored activeBuffs is not an array:', vowTarget, targetBuffs)
    return
  }
  const filteredTargetBuffs = targetBuffs.filter(b => b.effect !== 'vow_of_enmity')
  await setRuntimeValue(vowTarget, 'activeBuffs', filteredTargetBuffs, campaignName)
}

// Spell Thief: reset uses to 1 and clear blocked/stolen spell tracking on long rest
async function resetSpellThiefTracking(name, playerStats, charData, campaignName) {
  const hasSpellThief = (playerStats.automation?.reactions ?? []).some(
    r => r.type === 'spell_thief'
  )
  if (!hasSpellThief) return

  charData.spellThiefUses = 1
  const blockList = getRuntimeValue(name, '_spellThiefBlockedList', campaignName)
  if (blockList) {
    const entries = JSON.parse(blockList)
    for (const entry of entries) {
      charData[`spellThiefBlocked_${entry.casterName}_${entry.spellName}`] = null
    }
  }
  const stolenList = getRuntimeValue(name, '_spellThiefStolenList', campaignName)
  if (stolenList) {
    const entries = JSON.parse(stolenList)
    for (const entry of entries) {
      charData[`spellThiefStolen_${entry.casterName}_${entry.spellName}`] = null
    }
  }
  charData._spellThiefBlockedList = null
  charData._spellThiefStolenList = null

  // Clear blocked spell entries from each caster's runtime store
  if (blockList) {
    const entries = JSON.parse(blockList)
    for (const entry of entries) {
      const casterBlockList = getRuntimeValue(entry.casterName, '_spellThiefCasterBlock', campaignName)
      if (casterBlockList) {
        const casterEntries = JSON.parse(casterBlockList)
        const updated = casterEntries.filter(e => !(e.thiefName === name && e.spellName === entry.spellName))
        if (updated.length > 0) {
          await setRuntimeValue(entry.casterName, '_spellThiefCasterBlock', JSON.stringify(updated), campaignName)
        } else {
          await setRuntimeValue(entry.casterName, '_spellThiefCasterBlock', null, campaignName)
        }
      }
    }
  }
}

function clearLongRestCampaignTargetEffects(campaignName, name) {
  // Per-creature seam law (owner ruling 2026-11-10): rest clears only rows
  // cast BY or placed ON the resting creature.
  const mine = utils.getName(name)
  for (const effectKeys of LONG_REST_TARGET_EFFECT_CLEAR_KEYS) {
    const effects = getRuntimeValue('campaign', 'targetEffects') || []
    const filtered = effects.filter(e => !effectKeys.includes(e.effect) || (e.target !== mine && e.source !== mine))
    if (filtered.length !== effects.length) {
      writeTargetEffectsBucket(filtered, campaignName, true)
    }
  }
}

// MA-1489 hp_max_reduce long-rest auto-restore lane REMOVED 2026-11-30
// (owner ruling W22=A — see the LONG_REST_TARGET_EFFECT_CLEAR_KEYS note):
// the drain's RAW row states no end ⇒ indeterminate ⇒ class 5 (manual GM
// only). The ledger refund math moved VERBATIM to hpMaxReduceManualEnd.js
// manualEndHpMaxReduce so the badge-✕ manual lane reverses real cs/char
// state honestly; MA-1451 ability_score_drain stays te-only (removing the
// ledger restores the overlay). No rest seam restores or clears either.

function endWildShapesOnLongRest(campaignName, name) {
  // Per-creature seam law (owner ruling 2026-11-10): only the RESTING
  // character's own Wild Shape ends here — another druid's form survives.
  const mine = utils.getName(name)
  const wildShapeEffects = getRuntimeValue('campaign', 'targetEffects') || []
  const wildShapeTargets = wildShapeEffects.filter(te => te.effect === 'wild_shape' && utils.getName(te.source) === mine).map(te => te.source)
  for (const wsSource of wildShapeTargets) {
    const cs = getCombatSummary(campaignName)
    if (cs) {
      const druidCreature = cs.creatures?.find(c => c.name === wsSource && c.type === 'player')
      if (druidCreature) {
        delete druidCreature.wildShapeSource
        delete druidCreature.beastIndex
        delete druidCreature.beastName
      }
      cs.creatures = cs.creatures.filter(c => !(c.wildShapeSource === wsSource && c.type !== 'player'))
      storageService.default.set('combatSummary', cs, campaignName)
      // fix#337S #1312: keep the in-memory cache in lockstep with disk —
      // siblings :102/:121/:270 all pair the set with setCombatSummaryCache;
      // without it the stale beast-form summary serves until page reload.
      setCombatSummaryCache(cs, campaignName)
    }
    const te = getRuntimeValue('campaign', 'targetEffects') || []
    const filtered = te.filter(e => !(e.effect === 'wild_shape' && e.source === wsSource))
    if (filtered.length !== te.length) {
      writeTargetEffectsBucket(filtered, campaignName, true)
    }
    const buffs = getRuntimeValue(wsSource, 'activeBuffs') || []
    setRuntimeValue(wsSource, 'activeBuffs', buffs.filter(b => b.effect !== 'shape_shift'), campaignName)
    setRuntimeValue(wsSource, 'circleFormsAC', null, campaignName)
    setRuntimeValue(wsSource, 'tempHp', 0, campaignName)
  }
}

// Clear the RESTING creature's regenerateActive flag and set them to full HP
// on long rest (per-creature seam law, owner ruling 2026-11-10: only their own
// store is touched — other regenerators survive this rest).
function clearRegenerateActiveFlags(name, campaignName) {
  const regenActive = getRuntimeValue(name, 'regenerateActive', campaignName)
  if (!regenActive) return
  setRuntimeValue(name, 'regenerateActive', false, campaignName)
  const storedMaxHp = getRuntimeValue(name, 'hitPoints', campaignName)
  if (storedMaxHp != null) {
    setRuntimeValue(name, 'currentHitPoints', storedMaxHp, campaignName)
  }
}

// Handle Greater Divine Intervention Wish cooldown (2d4 long rests) — must run AFTER batch reset
function resetWishCooldown(name, campaignName) {
  const wishCooldown = getRuntimeValue(name, '_divineInterventionWishCooldown', campaignName)
  if (wishCooldown == null || !(Number(wishCooldown) > 0)) return
  const newCooldown = Number(wishCooldown) - 1
  if (newCooldown <= 0) {
    setRuntimeValue(name, '_divineInterventionWishCooldown', 0, campaignName, true)
  } else {
    setRuntimeValue(name, '_divineInterventionWishCooldown', newCooldown, campaignName, true)
    setRuntimeValue(name, 'divineInterventionUses', -1, campaignName, true)
  }
}

// Clear Invisibility / Greater Invisibility buffs and conditions (not managed by expiration system)
function endInvisibilityEffects(name, campaignName) {
  const invisKey = `_activeInvisibility_${name}`
  const invisCaster = getRuntimeValue('campaign', invisKey, campaignName)
  if (invisCaster) {
    endInvisibility(name, campaignName, 'target finished a rest')
    setRuntimeValue('campaign', invisKey, null, campaignName)
  }

  const greaterInvisKey = `_activeGreaterInvisibility_${name}`
  const greaterInvisCaster = getRuntimeValue('campaign', greaterInvisKey, campaignName)
  if (greaterInvisCaster) {
    endGreaterInvisibility(name, campaignName, 'target finished a rest')
    setRuntimeValue('campaign', greaterInvisKey, null, campaignName)
  }

  // S316 — Psychic Veil: the veil never arms the spell latch (its own ender
  // family — damage dealt / forced save, 2024 PHB Soulknife 13), so its
  // 1-hour duration's rest-end (elapsed-time ladder: >=1h <24h ⇒ 'rest')
  // rides its own keyed ender — inert when the veil row is not standing.
  endPsychicVeil(name, campaignName, 'target finished a rest')
}

function resetMagicInitiateFreeCasts(name, playerStats, campaignName) {
  // Reset Magic Initiate free cast counters on long rest
  const miInstances = getRuntimeValue(name, '_magicInitiateInstances', campaignName) || playerStats.magicInitiateInstances
  if (miInstances && Array.isArray(miInstances)) {
    miInstances.forEach((inst, idx) => {
      const featureName = `Level 1 Spell [Instance ${idx + 1}]`
      const freeCastKey = `_${featureName.replace(/\s+/g, '_')}_freeCastCount`
      setRuntimeValue(name, freeCastKey, null, campaignName, true)
    })
  }
}

function resetSignatureSpells(name, campaignName) {
  // Reset Signature Spells on long rest
  const selection = getRuntimeValue(name, 'SignatureSpells_selection', campaignName)
  if (selection && Array.isArray(selection)) {
    for (const spell of selection) {
      setRuntimeValue(name, `SignatureSpells_${spell.replace(/\s+/g, '_')}_used`, null, campaignName, true)
    }
  }
}

// Celestial Resilience: Grant temp HP on long rest for Celestial Patron.
// Returns the modal ally-target payload when allies were gifted temp HP, else null.
async function grantCelestialResilienceOnLongRest(name, playerStats, campaignName) {
  const selfTempHp = getCelestialResilienceSelfTempHp(playerStats, 'applyLongRest')
  if (selfTempHp == null) return null

  setTempHp(name, selfTempHp, campaignName)
  // Dedicated temp-HP row class (owner ruling 2026-12-20 W-LOGFAMILY, digest
  // #7): temp HP is neither the heal hp_change family nor a bare ability_use —
  // the grant rides temp_hp with the family's canonical stamps.
  addEntry(campaignName, {
    type: 'temp_hp',
    targetName: name,
    amount: selfTempHp,
    sourceName: 'Celestial Resilience',
    description: `${name} gains ${selfTempHp} temporary hit points from Celestial Resilience (long rest).`,
    timestamp: Date.now(),
  }).catch((e) => { console.error('[celestialResilience] Error:', e); });

  // Gather allies for modal
  const combatSummary = getCombatSummary(campaignName)
  if (!combatSummary) return null
  const celestialResult = await grantCelestialResilience(playerStats, campaignName, 'long_rest')
  if (celestialResult?.allyTempHp && celestialResult?.allies && celestialResult.allies.length > 0) {
    return {
      creatureTargets: celestialResult.allies,
      allyTempHp: celestialResult.allyTempHp,
      selfTempHp: celestialResult.selfTempHp,
      maxTargets: celestialResult.maxAllies,
    }
  }
  return null
}

// Reset Bastion of Law ward on long rest
function resetBastionOfLaw(name, campaignName) {
  const wardTarget = getRuntimeValue(name, 'bastionOfLawWardTarget', campaignName)
  setRuntimeValue(name, 'bastionOfLawActive', false, campaignName, true)
  setRuntimeValue(name, 'bastionOfLawWardDice', [], campaignName, true)
  setRuntimeValue(name, 'bastionOfLawWardTarget', null, campaignName, true)
  // Clear ward from the target character
  if (wardTarget) {
    setRuntimeValue(wardTarget, 'bastionOfLawActive', false, campaignName, true)
    setRuntimeValue(wardTarget, 'bastionOfLawWardDice', [], campaignName, true)
    setRuntimeValue(wardTarget, 'bastionOfLawWardSource', null, campaignName, true)
    setRuntimeValue(wardTarget, 'bastionOfLawWardUsed', null, campaignName, true)
    setRuntimeValue(wardTarget, 'bastionOfLawLastAttackDamage', null, campaignName, true)
  }
}

// Restore Arcane Ward on long rest (only for Abjurers)
function resetArcaneWard(name, playerStats, campaignName) {
  const hasArcaneWard = (playerStats.automation?.passives ?? []).some(p => p.type === 'arcane_ward' || (p.type === 'passive_rule' && p.effect === 'arcane_ward'))
  if (!hasArcaneWard) return
  // Class A (no-fallback law) + family direct-row shape: the hasArcaneWard gate above
  // confirms the passive is present, so a non-finite here can ONLY be a corrupt/missing
  // Intelligence row (the ward max 2*level + INT is a resolving long-rest pool write). The
  // pre-fix `|| 0` tail FABRICATED a 0 INT term. Validate-first: non-finite → loud
  // console.error + honest refusal, ZERO writes (the ward is left byte-untouched — never
  // repaired, never given a fabricated max). Rules-true 0/negative INT is finite and folds
  // into wardMax unchanged.
  const intMod = Number(playerStats.abilities?.find(a => a.name === 'Intelligence')?.bonus)
  if (!Number.isFinite(intMod)) {
    console.error(`[restRules] resetArcaneWard: Intelligence modifier is missing or corrupt for ${name} — refusing to refresh the arcane ward with a fabricated max. No writes.`)
    return
  }
  const wardMax = (2 * playerStats.level) + intMod
  setRuntimeValue(name, 'arcaneWardActive', false, campaignName, true)
  setRuntimeValue(name, 'arcaneWardHp', wardMax, campaignName, true)
  setRuntimeValue(name, 'arcaneWardMax', wardMax, campaignName, true)
}

// Refresh Portent dice on long rest — returns whether the caster has Portent.
function refreshPortentDice(name, playerStats, campaignName) {
  const hasPortent = (playerStats.automation?.specialActions ?? []).some(
    a => a.type === 'portent' || a.name === 'Portent'
  ) || (playerStats.automation?.passives ?? []).some(
    a => a.type === 'portent' || a.name === 'Portent'
  )
  if (!hasPortent) return false
  const maxDice = playerStats.level >= 14 ? 3 : 2
  const dice = []
  for (let i = 0; i < maxDice; i++) {
    dice.push(rollD20())
  }
  setRuntimeValue(name, 'portentDice', JSON.stringify(dice), campaignName, true)
  setRuntimeValue(name, 'portentUsedThisTurn', null, campaignName, true)
  return true
}

// Natural Recovery tracking reset (naturalRecoveryFreeCast / naturalRecoveryFreeCastUsed /
// naturalRecoverySlots) is carried entirely by the atomic long-rest batch: the keys are
// registered in LONG_REST_RESOURCES (restRules-constants.js) and buildLongRestCharData
// nulls every registered key BEFORE setRuntimeBatch fires (#1312 — the post-batch
// resetNaturalRecoveryTracking(charData) helper mutated the already-flushed payload and
// reached no server/SSE carrier; removed as a dead call).

// Chef: Bolstering Treats crafted and Replenishing Meals reset on Long Rest.
// Returns the feature-presence flags used by the long rest log.
function resetChefFeatures(name, playerStats, campaignName) {
  const hasBolsteringTreats = (playerStats.automation?.specialActions ?? []).some(
    p => p.type === 'temp_hp_buff' && p.name === 'Bolstering Treats'
  )
  if (hasBolsteringTreats) {
    const craftCount = playerStats.proficiency || 0
    setRuntimeValue(name, 'chefBolsteringTreats', craftCount, campaignName, true)
  }

  // Clear recipient's bolstering treats on long rest
  setRuntimeValue(name, 'bolsteringTreat', null, campaignName, true)

  const hasReplenishingMeal = (playerStats.automation?.passives ?? []).some(
    p => p.type === 'passive_rule' && p.effect === 'bonus_healing' && p.name === 'Replenishing Meal'
  )
  if (hasReplenishingMeal) {
    const mealMax = 4 + (playerStats.proficiency || 0)
    setRuntimeValue(name, 'replenishingMeals', mealMax, campaignName, true)
  }

  return { hasBolsteringTreats, hasReplenishingMeal }
}

// Flag-driven resource lines restored on Long Rest, in log order.
const LONG_REST_FLAG_RESOURCES = [
  ['hasPortent', 'Portent dice'],
  ['hasBolsteringTreats', 'Bolstering Treats'],
  ['hasReplenishingMeal', 'Replenishing Meals'],
]

function hasCelestialResilience(playerStats) {
  const isCelestialPatron = playerStats.class?.major?.name === 'Celestial Patron'
    || playerStats.class?.subclass?.name === 'Celestial Patron'
  return isCelestialPatron && playerStats.specialActions?.some(f => f.name === 'Celestial Resilience') === true
}

// Resources-restored list for the long rest log, in original push order.
function buildLongRestResourcesList(playerStats, flags) {
  const { hasNaturalRecovery } = flags
  const isWarlock = playerStats.class?.name === 'Warlock'
  const resources = ['All hit dice restored', 'All spell slots restored']
  if (isWarlock) resources.push('Pact Magic (Warlock spell slots)')
  for (const [flag, label] of LONG_REST_FLAG_RESOURCES) {
    if (flags[flag]) resources.push(label)
  }
  if (hasCelestialResilience(playerStats)) resources.push('Celestial Resilience (temp HP)')
  if (hasNaturalRecovery) resources.push('Natural Recovery (spell slots)')
  if (isWarlock) resources.push('Magical Cunning (feature reset)')
  if ((playerStats.automation?.reactions ?? []).some(r => r.type === 'telekinetic_thrust')) resources.push('Telekinetic Thrust (use restored)')
  return resources
}

// Circle of the Stars: Star Map free cast count and Cosmic Omen roll on Long Rest.
// Appends its log lines to logEntries; runtime writes run in original order.
function isCircleOfTheStarsDruid(playerStats) {
  const majorOrSubclass = playerStats.class?.major?.name === 'Circle of the Stars' || playerStats.class?.subclass?.name === 'Circle of the Stars'
  return playerStats.class?.name === 'Druid' && majorOrSubclass
}

function resetStarMapOnLongRest(name, playerStats, campaignName, logEntries) {
  if (!isCircleOfTheStarsDruid(playerStats)) return
  if (playerStats.level >= 3) {
    const wis = playerStats.abilities?.find(a => a.name === 'Wisdom')
    const maxUses = Math.max(wis?.bonus || 0, 1)
    setRuntimeValue(name, '_Star_Map_freeCastCount', maxUses, campaignName, true)
    logEntries.push(`Star Map free casts: ${maxUses}`)
  }
  // Cosmic Omen Star Map roll
  if (playerStats.level >= 6) {
    const starMapRoll = rollD20()
    const isEven = starMapRoll % 2 === 0
    const omenType = isEven ? 'Weal' : 'Woe'
    setRuntimeValue(name, 'cosmicOmenEffect', JSON.stringify({
      type: omenType,
      isEven,
      starMapRoll,
    }), campaignName, true)
    // CLA-065: an armed-but-unspent ±1d6 pending bonus lives under the
    // canonical global 'cosmicOmen' store ("until you finish your next Long
    // Rest" semantics) — a fresh Star Map supersedes it, so clear it here.
    setRuntimeValue('cosmicOmen', 'cosmicOmenPendingBonus', null, campaignName, true)
    clearAllExpirationEffects(name, campaignName, 'longRest')
    logEntries.push(`Cosmic Omen Star Map: ${starMapRoll} → ${omenType}`)
  }
}

// Log long rest to campaign log
function logLongRestSummary(name, playerStats, campaignName, flags) {
  const { currentExhaustion } = flags

  const logEntries = []
  logEntries.push(`${name} takes a long rest.`)
  const resources = buildLongRestResourcesList(playerStats, flags)
  if (resources.length > 0) {
    logEntries.push(`Resources restored: ${resources.join(', ')}`)
  }
  if (typeof currentExhaustion === 'number' && currentExhaustion > 0) {
    const newExhaustion = getLevelAfterLongRest(currentExhaustion);
    logEntries.push(`Exhaustion: ${currentExhaustion} → ${newExhaustion}`)
  }

  resetStarMapOnLongRest(name, playerStats, campaignName, logEntries)

  try {
    addEntry(campaignName, { type: 'long_rest', message: logEntries.join(' | ') });
  } catch (err) {
    console.error('[restRules] Failed to log long rest:', err.message)
  }
}

// CLA-252 + CLA-308: reset passive per-spell free-cast counters on long rest (one
// free cast PER SPELL per long rest — each freeCastSpells counter re-arms to null).
// FT-070 also resets per-spell-tracking free_spell feature counters (Shadow Touched's
// Shadow Magic: chosen spell + Invisibility) — consumer keys in spellPreparationService
// are `_${feature}_${Spell}_freeCastCount`; the old `_shadowTouchedSpell_freeCastCount`
// reset matched no writer/consumer, leaving those free casts permanently spent.
// S293: race-grant free-cast latches — the book-stated usage limits on
// race-granted spells (1/LR or PB/LR per face) re-arm at the Long Rest ("you
// regain the ability to cast it in that way when you finish a Long Rest"). The
// specs resolve off the same disk faces the cast seam reads (2024 lineage
// options / 5e traits' free_cast rows); null = fresh is the same re-arm
// contract as the CLA-252/CLA-308 keys above. Helper hoisted to hold
// resetPerSpellFreeCastCounters' complexity ceiling (§45 idiom).
function resetRaceGrantFreeCastCounters(name, playerStats, campaignName) {
  for (const spec of collectRaceGrantFreeCastSpecs(playerStats, campaignName)) {
    setRuntimeValue(name, raceFreeCastLatchKey(spec.featureName, spec.spellName), null, campaignName, true)
  }
}

function resetPerSpellFreeCastCounters(name, playerStats, campaignName) {
  const passives = playerStats.automation?.passives ?? []
  const phantasmalPassive = passives.find(p => p.type === 'phantasmal_creatures')
  if (phantasmalPassive) {
    (phantasmalPassive.freeCastSpells ?? []).forEach(spellName => setRuntimeValue(name, `_Phantasmal_Creatures_${spellName.replace(/\s+/g, '_')}_freeCastCount`, null, campaignName, true))
    setRuntimeValue(name, '_phantasmalCreatures_list', [], campaignName, true)
  }
  const shadowArtsPassive = passives.find(p => p.type === 'shadow_arts')
  if (shadowArtsPassive) {
    (shadowArtsPassive.freeCastSpells ?? []).forEach(spellName => setRuntimeValue(name, `_Shadow_Arts_${spellName.replace(/\s+/g, '_')}_freeCastCount`, null, campaignName, true))
  }
  const perSpellFreeCastFeatures = [
    ...(playerStats.automation?.actions ?? []),
    ...(playerStats.automation?.bonusActions ?? []),
    ...(playerStats.automation?.specialActions ?? []),
  ].filter(e => e.type === 'free_spell' && e.perSpellTracking)
  for (const feature of perSpellFreeCastFeatures) {
    const featureSpells = Array.isArray(feature.spell) ? feature.spell : [feature.spell]
    featureSpells.forEach(spellName => {
      if (!spellName) return
      setRuntimeValue(name, `_${feature.name.replace(/\s+/g, '_')}_${spellName.replace(/\s+/g, '_')}_freeCastCount`, null, campaignName, true)
    })
  }
  resetRaceGrantFreeCastCounters(name, playerStats, campaignName)
}

export async function applyLongRest(playerStats, campaignName) {
  const name = playerStats.name

  // no-timers plan T4 + per-creature seam law (owner ruling 2026-11-10): a
  // long rest ends ONLY the resting character's combat-scoped clocks.
  await sweepRestClocks(campaignName, 'long', name)
    .catch((e) => { console.error('[applyLongRest:combat-scoped-sweep]', e); });

  const charData = buildLongRestCharData(playerStats)

  clearLongRestSummonEffects(campaignName, name)

  clearLongRestCharacterFlags(charData)

  await clearVowOfEnmityTargets(name, campaignName)

  const currentExhaustion = getRuntimeValue(name, 'exhaustionLevel')
  if (typeof currentExhaustion === 'number' && currentExhaustion > 0) {
    charData.exhaustionLevel = getLevelAfterLongRest(currentExhaustion)
  }

  // Grant Heroic Inspiration from Resourceful trait (Human 2024)
  const hasResourceful = playerStats.specialActions?.some(f => f.name === 'Resourceful')
  if (hasResourceful) {
    charData.hasInspiration = true
  }

  await resetSpellThiefTracking(name, playerStats, charData, campaignName)

  // Single atomic write fires ONE SSE event with the complete final state
  setRuntimeBatch(name, charData, campaignName)

  // W22=A (2026-11-30): the HP-max auto-restore call that used to run here
  // is GONE — drain is class 5 (manual GM only), see the
  // LONG_REST_TARGET_EFFECT_CLEAR_KEYS and manualEndHpMaxReduce notes.
  clearLongRestCampaignTargetEffects(campaignName, name)

  // End the resting character's Wild Shape on long rest
  endWildShapesOnLongRest(campaignName, name)

  clearRegenerateActiveFlags(name, campaignName)

  setRuntimeValue(name, 'resistanceUsedThisTurn', null, campaignName)

  // Clear Wrath of the Sea badge on long rest
  resetFlags(name, campaignName, [
    ['wrathOfTheSeaActive', null],
    ['wrathOfTheSeaDc', null],
    ['wrathOfTheSeaWisMod', null],
    ['wrathOfTheSeaSource', null],
  ])

  // Natural Recovery: log flag only — the tracking-key reset rides the atomic
  // batch above via LONG_REST_RESOURCES registration (#1312: the old gated
  // resetNaturalRecoveryTracking(charData) here ran AFTER setRuntimeBatch had
  // flushed — post-batch charData mutation reaches no server/SSE carrier and
  // wrote byte-identical nulls the registration already carried: dead call,
  // removed. The hasNaturalRecovery flag below stays live for the log.)
  const hasNaturalRecovery = (playerStats.automation?.passives ?? []).some(
    p => p.type === 'natural_recovery'
  )

  resetWishCooldown(name, campaignName)

  clearAllExpirationEffects(name, campaignName, 'longRest')
  clearHuntersMarkConcentration(name, campaignName)
  clearAllConcentrations(campaignName, name)

  endInvisibilityEffects(name, campaignName)

  // Reset Psionic Strike once-per-turn flag on long rest
  resetFlags(name, campaignName, [
    ['psionicStrikeUsedThisTurn', null],
    ['uncannyMetabolismUsed', false],
    ['elementalAttunementActive', null],
    ['elementalAttunementElement', null],
    ['elementalEpitomeActive', null],
    ['epitomeResistanceType', null],
    ['epitomeEmpoweredUsedRound', null],
    ['destructiveStrideActive', null],
    ['destructiveStrideDamageType', null],
    ['_Energy_Resistances_chosenTypes', null],
  ])

  resetMagicInitiateFreeCasts(name, playerStats, campaignName)

  // FT-035: reset the LIVE Fey Touched free-cast latches. Writers spell latch keys by
  // FEATURE name (spellPreparationService): the chosen-spell spell row spends the shared
  // `_Fey_Magic_freeCastCount` (rules.js addFeyTouchedFreeCast uses:1 recharge:long_rest
  // entry, adjustRechargeCounter); the fixed Misty Step row spends the per-spell
  // `_Fey_Magic_Misty_Step_freeCastCount` (automation-collected perSpellTracking entry,
  // adjustPerSpellCounter) — re-armed generically by resetPerSpellFreeCastCounters below.
  // The old `_feyTouchedSpell_freeCastCount` reset matched ZERO writers — dead-key defect,
  // FT-070/CLA-130 family; null = re-armed (featureFreeCastCount `stored ?? uses`
  // fallback restores the free badges). Both keys also registered in LONG_REST_RESOURCES.
  setRuntimeValue(name, '_Fey_Magic_freeCastCount', null, campaignName, true)

  // FT-070: Shadow Touched per-spell free-cast counter resets moved into
  // resetPerSpellFreeCastCounters (aligned consumer keys, shared machinery).

  // FT-068: Reset Ritual Master Quick Ritual counter on long rest
  const hasRitualMasterGrant = (playerStats.automation?.ritualSpells || []).some(f => f.chosenSpells)
    || (playerStats.feats || []).includes('Ritual Master')
  if (hasRitualMasterGrant) {
    setRuntimeValue(name, '_Ritual_Master_quickRitualUsed', null, campaignName, true)
  }

  resetFlags(name, campaignName, [
    ['undyingSentinelUsed', false],
    ['relentlessEnduranceUsed', false],
    ['boonOfFateUsed', false],
    // FT-015: Boon of Recovery (Last Stand) recharges on a long rest.
    ['boonOfRecoveryLastStandUsed', false],
    // SP-091: Prayer of Healing once-per-Long-Rest latch — the ONLY clear is the
    // AFFECTED creature finishing its own Long Rest ("can't be affected by this
    // spell again until that creature finishes a Long Rest"). CLA-288 byte-twin:
    // relentlessEnduranceUsed, re-armed here (CLA-130 rule: a latch missing from
    // the LR reset lists never re-arms). Short Rest must NOT clear it (CLA-048).
    ['prayerOfHealingAffected', null],
    // Healer-feat tend latch (5e feats.json benefit 2: "The creature can't
    // regain hit points from this feat again until it finishes a short or long
    // rest") — the SP-091 twin, but the disk text names BOTH rest seams: the
    // Short-rest half lives in SHORT_REST_NULL_FLAG_KEYS
    // (restRules-shortRest.js); this batch is the Long-rest half. The latch
    // lives on the tended creature's own store (healingHandler.js
    // HEALER_KIT_TENDED_KEY 'healerKitTended').
    ['healerKitTended', null],
  ])

  resetSignatureSpells(name, campaignName)

  const celestialResilienceAllies = await grantCelestialResilienceOnLongRest(name, playerStats, campaignName)

  resetBastionOfLaw(name, campaignName)

  resetArcaneWard(name, playerStats, campaignName)

  const hasPortent = refreshPortentDice(name, playerStats, campaignName)

  // Reset per-spell free-cast counters on long rest — CLA-252 Phantasmal Creatures +
  // CLA-308 Shadow Arts (one free cast PER SPELL per long rest — each freeCastSpells
  // counter re-arms to null; null = re-armed/available).
  resetPerSpellFreeCastCounters(name, playerStats, campaignName)

  // Reset Favored Enemy / Stonecunning / Hurl Through Hell / Adrenaline Rush /
  // Giant Ancestry / Overchannel / Hunter's Prey counters on long rest
  // improve ghost-keys parity: entries for GATED (owned-only seeded) keys
  // fire only for owners — the resting character's load-baked
  // `_trackedResources` carries the key iff computeTrackedResources' owner
  // predicate held. For owners this is the documented idempotent duplicate
  // of the batch null (CLA-130 "null+null is idempotent"); for non-owners
  // the batch guard already skipped the key, and re-fanning it here would
  // reintroduce the very ghost rows the seed gate removed. Handler-owned
  // keys on this list (hurlThroughHell*, cloudsJaunt*, Overchannel_useCount,
  // _Favored_Enemy_freeCastCount, latches' timestamps) are NEVER gated —
  // they are not seeded, so the batch guard cannot see them either.
  const longRestFlagResets = [
    ['_Favored_Enemy_freeCastCount', null],
    // G6b (tidy lane G12a, ledger 2026-11-30): 'stonecunningRestTimestamp'
    // GHOST KEY REMOVED — zero producers repo-wide (G6 census re-verified:
    // the only hits anywhere were this fan + its two pins). The counter
    // reset above is Stonecunning's documented LR re-arm; the app has never
    // shipped, so no legacy timestamp can exist on disk to guard (no-legacy
    // law).
    ['stonecunningUses', null],
    ['hurlThroughHellUses', null],
    ['hurlThroughHellTurnUsed', null],
    ['adrenalineRushUses', null],
    // G6b (tidy lane G12c, ledger 2026-11-30): 'adrenalineRushRestTimestamp'
    // GHOST KEY REMOVED — zero producers repo-wide (census re-verified: the
    // only hits anywhere were this fan + its two pins; the public/** disk
    // rows are null residue from the deleted fan itself). The uses reset
    // above is Adrenaline Rush's documented LR re-arm; the app has never
    // shipped, so no legacy timestamp can exist on disk to guard (no-legacy
    // law).
    ['cloudsJauntUses', null],
    ['firesBurnUses', null],
    ['frostsChillUses', null],
    ['hillsTumbleUses', null],
    ['stonesEnduranceUses', null],
    ['stormsThunderUses', null],
    ['Overchannel_useCount', 0],
    ["_Hunter's_Prey_choice", null],
  ].filter(([key]) => !GATED_POOL_KEYS.includes(key) || key in (playerStats._trackedResources || {}))
  resetFlags(name, campaignName, longRestFlagResets)

  const { hasBolsteringTreats, hasReplenishingMeal } = resetChefFeatures(name, playerStats, campaignName)

  logLongRestSummary(name, playerStats, campaignName, { hasPortent, hasNaturalRecovery, hasBolsteringTreats, hasReplenishingMeal, currentExhaustion })

  return { celestialResilienceAllies }
}
