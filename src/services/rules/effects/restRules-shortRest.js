import { getRuntimeValue, setRuntimeBatch, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js'
import { clearAllExpirationEffects } from './expirations.js'

import * as storageService from '../../../services/ui/storage.js'
import { getCombatSummary, setCombatSummaryCache } from '../../../services/encounters/combatData.js'
import { clearAllConcentrations } from '../../../services/combat/concentration/concentrationService.js'
import { addEntry } from '../../../services/ui/logService.js'
import { grantCelestialResilience } from '../../../services/automation/handlers/class-warlock/celestialResilienceHandler.js'
import { setTempHp } from '../../../services/automation/handlers/buffs/tempHpService.js'
import { endInvisibility, endGreaterInvisibility } from '../features/invisibilityService.js'
import { endPsychicVeil } from '../features/psychicVeilService.js'
import { clearHuntersMarkConcentration } from './restRules.js'
import { getShortRestResources, computeShortRestHpNewCurrent, spellSlotLevels } from './restRules-constants.js'
import utils from '../../../services/ui/utils.js'
import { sweepRestClocks } from './zoneDurationClock.js'
import { getCelestialResilienceSelfTempHp } from './restRules-celestialResilience.js'
import { computeSuperiorityDiceMax, computeSecondWindMax } from '../trackedResources.js'
import { writeTargetEffectsBucket } from '../../combat/conditions/targetEffectsBucket.js'

// Wizard school savants: reset per-spell free cast tracking on short rest,
// in original evaluation order.
const SAVANT_RESETS = [
  { effect: 'evocation_savant', selectionKey: '_Evocation_Savant_selection', usedPrefix: '_Evocation_Savant' },
  { effect: 'illusion_savant', selectionKey: '_Illusion_Savant_selection', usedPrefix: '_Illusion_Savant' },
]

// Campaign targetEffect keys cleared after the batch write, in original
// evaluation order. Each entry is one read/filter/write cycle (skipSync=true).
// GX1=A (lane GY, owner ruling 2026-11-30): the foresight multi-key row
// mirrors the long-rest lane (restRules-longRest.js LONG_REST_TARGET_EFFECT_
// CLEAR_KEYS) — Foresight authors '8 hours' concentration FALSE, so the
// hour-scale ladder rung is 'rest': a SHORT rest clears the set exactly like
// a long one (whichever rest hits first), never waiting for long-rest only.
// The armed {4800,'rest'} clock (foresightService.js) drains on both rest
// seams too; the whichever-first law lets the row filter and the clock
// coexist.
const SHORT_REST_TARGET_EFFECT_CLEAR_KEYS = [
  ['clairvoyant_combatant'],
  ['pass_without_trace_bonus'],
  ['blur'],
  ['regenerate'],
  ['beacon_of_hope'],
  ['resistance_damage_reduction'],
  // B1-3 (owner ruling 2026-12-20): the 2014/5e Resistance lane's te — the
  // same 'Up to 1 minute' combat-class rung as its 2024 sibling (a short rest
  // clears it; the armed {rounds:10,'combat'} backstop clock coexists under
  // the whichever-first law).
  ['resistance_save_bonus'],
  ['barkskin'],
  ['enhance_ability'],
  ['circle_of_power'],
  ['foresight', 'advantage_attacks', 'advantage_saves', 'advantage_abilities'],
  // GX5 normalize (lane G12a): starry_form rides the CLEAR_KEYS idiom on BOTH
  // rest lanes now (was short-only-inline in the summon row-filter below,
  // long-side-key-list) — same per-creature seam law, one shape.
  ['starry_form'],
]

// Character keys nulled in the batch update, in original assignment order.
const SHORT_REST_NULL_FLAG_KEYS = [
  'awakenedMindTarget',
  'clairvoyantCombatantTarget',
  'clairvoyantCombatantUses',
  'portentUsedThisTurn',
  '_Charge_Attack_usedRound',
  'psionicStrikeUsedThisTurn',
  "_Hunter's_Prey_choice",
  'wrathOfTheSeaActive',
  'wrathOfTheSeaDc',
  'wrathOfTheSeaWisMod',
  'wrathOfTheSeaSource',
  'zealousPresenceActive',
  'livingLegendActive',
  'unerringStrikeUsed',
  'holyNimbusActive',
  'elderChampionActive',
  'avengingAngelActive',
  'peerlessAthleteActive',
  'bastionOfLawActive',
  'bastionOfLawWardDice',
  'bastionOfLawWardSource',
  'bastionOfLawWardUsed',
  'bastionOfLawLastAttackDamage',
  'tranceOfOrderActive',
  'largeFormActive',
  'wildMagicSurgeEffects',
  'elementalAttunementActive',
  'elementalAttunementElement',
  'elementalEpitomeActive',
  'epitomeResistanceType',
  'epitomeEmpoweredUsedRound',
  'destructiveStrideActive',
  'destructiveStrideDamageType',
  // CLA-226: Memorize Spell is once per Short Rest — the swap stamps the latch
  // (ShortRestModal handleMemorizeSwap); null here when the rest actually
  // finishes so the feature re-arms for the next rest.
  'memorizeSpellUsedSinceRest',
  // FT-046: Inspiring Leader (Bolstering Performance) is once per Short or
  // Long Rest — confirmBolsteringPerformance stamps the latch; null here when
  // the rest finishes so the row re-arms (CLA-226 twin).
  'inspiringLeaderUsedSinceRest',
  // Healer-feat tend latch (5e feats.json benefit 2: "The creature can't
  // regain hit points from this feat again until it finishes a short or long
  // rest") — the SP-091 Prayer-of-Healing twin on BOTH rest seams: the latch
  // lives on the tended creature's own store (healingHandler.js
  // HEALER_KIT_TENDED_KEY); a Short rest re-arms it like every key here, and
  // the long-rest resetFlags batch (restRules-longRest.js) carries the other
  // half. Monsters have no rest seam in the app, so a tended monster's latch
  // persists — rules-honest (the text lifts it on a rest; a monster never
  // takes one).
  'healerKitTended',
]

function findClassLevel(playerStats) {
  return (playerStats.class?.class_levels || []).find(cl => cl.level === playerStats.level)
}

function addFighterResourceUpdates(name, playerStats, updates, campaignName) {
  // FS-010: restore superiority dice to the character's ACTUAL max
  // (Battle Master level table, or 1 for a pure Superior Technique
  // fighter) — restoring null here armed the ??4 phantom pool.
  const maxSD = computeSuperiorityDiceMax(playerStats)
  if (maxSD > 0) {
    updates.superiorityDice = maxSD
  }
  // 5e table rows carry no top-level second_wind — the shared resolver owns
  // both ruleset shapes (fix bug-5e-fighter-extra-attacks-second-wind-zeroed).
  const maxSW = computeSecondWindMax(playerStats)
  const currentSW = Number(getRuntimeValue(name, 'secondWindUses', campaignName) ?? 0)
  if (currentSW < maxSW) {
    updates.secondWindUses = Math.min(maxSW, currentSW + 1)
  }
}

function addBarbarianRageUpdate(name, playerStats, updates, campaignName) {
  const maxRage = findClassLevel(playerStats)?.rages || 0
  const trackedRage = playerStats._trackedResources?.ragePoints
  const storedRage = getRuntimeValue(name, 'ragePoints', campaignName)
  const currentRage = storedRage != null ? Number(storedRage) : (trackedRage?.current ?? maxRage)
  if (currentRage < maxRage) {
    updates.ragePoints = Math.min(maxRage, currentRage + 1)
  }
}

// Fighter: superiority dice to actual max (FS-010) + Second Wind recharge;
// Barbarian 2024: Rage recharges 1 use on short rest.
function addClassResourceUpdates(name, playerStats, updates, campaignName) {
  if (playerStats.class?.name === 'Fighter') {
    addFighterResourceUpdates(name, playerStats, updates, campaignName)
  }

  if (playerStats.class?.name === 'Barbarian' && playerStats.rules === '2024') {
    addBarbarianRageUpdate(name, playerStats, updates, campaignName)
  }
}

// Owner ruling (gated addendum 6 → SESSION 25 wave 5): the 5e Dark One's Own
// Luck row ("Once you use this feature, you can't use it again until you
// finish a short or long rest") demands a SHORT-rest re-arm the LR-only
// registration (LONG_REST_RESOURCES) never performed. The 2024 row stays
// LR-only ("Regain on Long Rest") — the rules branch is the per-ruleset
// lane, not a tolerance branch. Owned-only (GATED_TRACKED_KEYS): the seed
// exists for Fiend patrons only, so the re-arm fires only for owners whose
// load-baked `_trackedResources` carries the key — the long-rest lane's
// guard idiom (restRules-longRest.js buildLongRestCharData). Null = re-arm
// (the handler reads `stored ?? maxUses`). Deliberately NOT in
// SHORT_REST_RESOURCES: that array fans out unconditionally and would
// re-arm the 2024 row too.
function addDarkOnesLuckShortRestReArm(playerStats, updates) {
  if (playerStats.rules === '2024') return
  if (!playerStats._trackedResources?.darkOnesLuckUses) return
  updates.darkOnesLuckUses = null
}

// S294: the 5e Dragonborn Breath Weapon row (public/data/races.json
// 'breath-weapon') authors uses:1 + recharge:'short_rest' and its own text
// reads "you cannot use it again until you complete a short or long rest"
// (PHB 2014: "Once you use this breath weapon, you can't use it again until
// you finish a short or long rest") — but the spend latch 'breathWeaponUses'
// was registered in LONG_REST_RESOURCES only (restRules-constants.js), so a
// SHORT rest left the breath weapon SPENT. Book-untrue.
//
// Deliberately NOT a SHORT_REST_RESOURCES entry: BOTH rulesets derive the
// SAME latch key (getRuntimeUsesKey('Breath Weapon') === 'breathWeaponUses'),
// and that array fans out unconditionally — adding the key would re-arm the
// 2024 Dragonborn too, whose row is LR-only ("regain all expended uses when
// you finish a Long Rest", public/data/2024/races.json recharge:'long_rest').
// That is exactly the Dark One's Own Luck trap above (owner ruling gated
// addendum 6), so this rides the same ruleset-gated helper shape.
//
// The gate reads the DISK's own recharge face rather than a hardcoded edition
// string (Data Authority: the JSON row decides, code follows) — so the 5e row
// re-arms and the 2024 row provably cannot, from one predicate. Ownership is
// the trait itself: 'breathWeaponUses' is a HANDLER_OWNED latch (never seeded
// in _trackedResources, written lazily by saveAttackHandler and read
// `stored ?? usesMax`), so a `key in _trackedResources` gate would be the
// CLA-364 trap — it would retire the owner's only re-arm.
function addBreathWeaponShortRestReArm(playerStats, updates) {
  const breathWeapon = (playerStats.race?.traits || []).find(t => t?.name === 'Breath Weapon')
  if (breathWeapon?.automation?.recharge !== 'short_rest') return
  updates.breathWeaponUses = null
}

// S300 re-audit (owner doctrine 2026-12-23 — "never defer a book-true
// deviation"): the 2024 "regain ONE expended use on a Short Rest" pools.
// Book-verified across mirrors (dnd2024.wikidot / Roll20 Compendium / dnd-wiki
// / PocketDM / the FoundryVTT official 2024 SRD pack, which encodes recovery
// [lr→recoverAll, sr→formula '1']):
//   - 2024 Channel Divinity (Cleric/Paladin): "You regain one of its expended
//     uses when you finish a Short Rest, and you regain all expended uses when
//     you finish a Long Rest."
//   - 2024 Wild Shape (Druid): "You regain one expended use when you finish a
//     Short Rest, and you regain all expended uses when you finish a Long Rest."
// The 2014 rows are FULL-regain at a short rest (Cleric CD: "When you finish a
// short or long rest, you regain your expended uses"; Wild Shape: "You regain
// expended uses when you finish a short or long rest" — wikidot-verified), so
// the SHORT_REST_RESOURCES null (full pool) stays correct for them. The 2024
// face OVERWRITES the unconditional null with the book's +1 capped at max —
// the addBarbarianRageUpdate overwrite idiom (that array fans out
// unconditionally; the overwrite is the per-ruleset lane). Owned-only via the
// load-baked `_trackedResources` seed (GATED_TRACKED_KEYS): a non-owner writes
// nothing — the long-rest lane's guard idiom.
function add2024OneUseShortRestRecharge(name, playerStats, updates, campaignName) {
  if (playerStats.rules !== '2024') return
  for (const key of ['channelDivinityCharges', 'wildShapeUses']) {
    const tracked = playerStats._trackedResources?.[key]
    const max = tracked?.max ?? 0
    if (!(max > 0)) continue
    const stored = getRuntimeValue(name, key, campaignName)
    const current = stored != null ? Number(stored) : (tracked?.current ?? max)
    if (current < max) {
      updates[key] = Math.min(max, current + 1)
    }
  }
}

// S300 re-audit (owner doctrine 2026-12-23): War Priest's short-rest recharge
// is 2024-ONLY. Book-verified: the 2024 War Domain row — "You regain all
// expended uses when you finish a Short or Long Rest" (dnd2024.wikidot /
// Roll20 / aidedd / PocketDM); the 2014 PHB p.63 row — "You regain all
// expended uses when you finish a long rest" (LR-ONLY; rpg.stackexchange PHB
// quote / Mage Hand Press / Sage Gamers). The SHORT_REST_RESOURCES array fans
// out unconditionally (CLA-048 law), so the key was REMOVED from it and rides
// this ruleset-gated helper instead — the addDarkOnesLuckShortRestReArm shape
// with the edition gate inverted. Owned-only: warPriestUses seeds for Clerics
// only (trackedResources.js addClericDivineResources), so the re-arm fires
// only for owners whose load-baked `_trackedResources` carries the key.
function addWarPriestShortRestReArm(playerStats, updates) {
  if (playerStats.rules !== '2024') return
  if (!playerStats._trackedResources?.warPriestUses) return
  updates.warPriestUses = null
}

function resetReplenishingMeals(name, playerStats, campaignName) {
  // Chef: Replenishing Meals reset on Short Rest
  const hasReplenishingMeal = (playerStats.automation?.passives ?? []).some(
    p => p.type === 'passive_rule' && p.effect === 'bonus_healing' && p.name === 'Replenishing Meal'
  )
  if (hasReplenishingMeal) {
    const mealMax = 4 + (playerStats.proficiency || 0)
    setRuntimeValue(name, 'replenishingMeals', mealMax, campaignName, true)
  }
}

// CLA-145: Font of Inspiration (2024 classes.json lv5, "regain all expended
// uses ... when you finish a Short or Long Rest"). Runs OUTSIDE the
// skipAutoRecovery gate so the ShortRestModal lane writes the restore in the
// same atomic batch (it was a false "Resources restored" label with no write).
// Returns whether a below-max numeric pool was restored — the log label must
// ride the actual write, not the passive's presence.
export function addFontOfInspirationUpdates(name, playerStats, updates, campaignName) {
  const hasFontOfInspiration = (playerStats.automation?.passives ?? []).some(p => p.type === 'font_of_inspiration')
  if (!hasFontOfInspiration) return false
  const charisma = playerStats.abilities?.find(a => a.name === 'Charisma')
  // W1(a) minimum-1 floor (owner ruling SESSION 20 — the B3-2 family: the same
  // Math.max(bonus || 0, 1) shape as trackedResources.js's BI seed and the
  // sibling maxGD/maxWP seed floors there, and as reactionDebuffHandler
  // resolveUsesBudget's budget floor). BI's max is
  // "Charisma modifier (minimum of once)" (both rulesets' Bardic Inspiration
  // text) — a CHA≤10 holder re-seeds the floored 1, never the raw 0/-1
  // (post-B3-2 the un-floored 0 left the grant lane refusing exhausted
  // after the rest instead of RAW's "minimum of once").
  const maxBI = Math.max(charisma?.bonus || 0, 1)
  const storedBI = getRuntimeValue(name, 'bardicInspirationUses', campaignName)
  const currentBI = storedBI != null ? Number(storedBI) : maxBI
  if (storedBI == null || currentBI < maxBI) {
    updates.bardicInspirationUses = maxBI
  }
  return storedBI != null && currentBI < maxBI
}

// CLA-011: budget model — remaining spell-slot levels (null = full/re-armed
// by the LONG_REST_RESOURCES null reset, 0 = spent), capped by ceil(level/2).
function resolveArcaneRecoveryBudget(name, playerStats, campaignName) {
  const maxBudget = Math.ceil(playerStats.level / 2)
  const stored = getRuntimeValue(name, 'arcaneRecoveryLevels', campaignName)
  return Math.min(maxBudget, stored == null ? maxBudget : Number(stored))
}

// CLA-011: refusals log once per rest attempt (automation + arcane_recovery_refused).
function refuseArcaneRecovery(name, campaignName) {
  addEntry(campaignName, {
    type: 'automation',
    automationType: 'arcane_recovery_refused',
    characterName: name,
    description: `${name} cannot use Arcane Recovery — already used since the last long rest.`,
    timestamp: Date.now(),
  }).catch((e) => { console.error('[restRules] Error logging arcane recovery refusal:', e); })
}

// Ascending lv1→5 auto-allocation, budget-capped, no slots level 6+.
// Returns [slotsRecovered, detail].
function recoverArcaneSlotsUpTo(name, playerStats, budget, updates) {
  let slotsRecovered = 0
  const detail = []
  for (const level of [1, 2, 3, 4, 5]) {
    if (slotsRecovered >= budget) break
    const slotKey = `spell_slots_level_${level}`
    const max = playerStats.spellAbilities?.[slotKey] || 0
    const current = Number(getRuntimeValue(name, slotKey) ?? max)
    const toRecover = Math.min(max - current, Math.floor((budget - slotsRecovered) / level))
    if (toRecover > 0) {
      updates[slotKey] = current + toRecover
      detail.push(`${toRecover}x level ${level}`)
      slotsRecovered += level * toRecover
    }
  }
  return [slotsRecovered, detail]
}

// Arcane Recovery: Wizard spell slot recovery on short rest.
// CLA-011: once per long rest (classes.json lv1 automation uses_max:1,
// recharge:'long_rest'). Consumes the budget on apply; refusals logged.
function addArcaneRecoveryUpdates(name, playerStats, updates, campaignName) {
  const hasArcaneRecovery = (playerStats.automation?.passives ?? []).some(
    p => p.type === 'resource_restoration' && p.resourceKey === 'arcaneRecoveryLevels'
  )
  if (!hasArcaneRecovery || playerStats.class?.name !== 'Wizard') return
  if (playerStats.level == null) {
    console.error('[restRules] applyShortRest: playerStats.level is missing for wizard arcane recovery')
    throw new Error('playerStats.level is required for arcane recovery')
  }
  const budget = resolveArcaneRecoveryBudget(name, playerStats, campaignName)
  if (!(budget > 0)) {
    refuseArcaneRecovery(name, campaignName)
    return
  }
  const [slotsRecovered, detail] = recoverArcaneSlotsUpTo(name, playerStats, budget, updates)
  if (slotsRecovered === 0) return
  updates.arcaneRecoveryLevels = 0
  addEntry(campaignName, {
    type: 'automation',
    automationType: 'arcane_recovery_applied',
    characterName: name,
    description: `${name} recovers spell slots via Arcane Recovery: ${detail.join(', ')} (${slotsRecovered}/${Math.ceil(playerStats.level / 2)} levels).`,
    timestamp: Date.now(),
  }).catch((e) => { console.error('[restRules] Error logging arcane recovery apply:', e); })
}

// Signature Spells: Reset per-spell used flags on short or long rest
function addSignatureSpellResets(name, playerStats, updates, campaignName) {
  const hasSignatureSpells = (playerStats.automation?.specialActions ?? []).some(
    a => a.type === 'signature_spells'
  )
  if (!hasSignatureSpells) return
  const selection = getRuntimeValue(name, 'SignatureSpells_selection', campaignName)
  if (selection && Array.isArray(selection)) {
    for (const spell of selection) {
      const usedKey = `SignatureSpells_${spell.replace(/\s+/g, '_')}_used`
      updates[usedKey] = null
    }
  }
}

// Evocation/Illusion Savant: Reset free cast tracking on short or long rest
function addSavantSelectionResets(name, playerStats, updates, campaignName) {
  const passives = playerStats.automation?.passives ?? []
  for (const savant of SAVANT_RESETS) {
    if (!passives.some(p => p.type === 'passive_rule' && p.effect === savant.effect)) continue
    const selection = getRuntimeValue(name, savant.selectionKey, campaignName)
    if (selection && Array.isArray(selection)) {
      for (const spell of selection) {
        updates[`${savant.usedPrefix}_${spell.replace(/\s+/g, '_')}_used`] = null
      }
    }
  }
}

// Pact Magic: Warlock spell slot recovery on short rest
function addPactMagicUpdates(name, playerStats, updates) {
  if (playerStats.class?.name !== 'Warlock') return
  for (const level of spellSlotLevels()) {
    const slotKey = `spell_slots_level_${level}`
    const max = playerStats.spellAbilities?.[slotKey] || 0
    if (max > 0) {
      const current = Number(getRuntimeValue(name, slotKey) ?? max)
      if (current < max) {
        updates[slotKey] = max
      }
    }
  }
}

async function clearVowOfEnmity(name, updates, campaignName) {
  const vowTarget = getRuntimeValue(name, 'vowOfEnmityTarget', campaignName);
  updates.vowOfEnmityTarget = null;
  updates.vowOfEnmityCostPaid = null;
  if (!vowTarget) return
  // fix#354(b) site 1/4 (unguarded-filtered-activeBuffs-rewrite class, fix#170
  // census / fix#337S stamp ledger :1817): validate-first idiom per
  // invisibilityService.js:20-35 (fix#349(a): "validation gates precede every
  // write ... ZERO write/log/state on BOTH legs") + fix#352 (loud console.error
  // naming the data defect, zero-write refusal). Pre-fix `|| []` normalized a
  // missing store by CLOBBERING it with [] and threw mid-rewrite on non-array
  // truthy. Valid store -> filter+write verbatim.
  const targetBuffs = getRuntimeValue(vowTarget, 'activeBuffs', campaignName);
  if (!Array.isArray(targetBuffs)) {
    console.error('[restRules] Refusing vow_of_enmity activeBuffs rewrite — stored activeBuffs is not an array:', vowTarget, targetBuffs);
    return;
  }
  const filteredTargetBuffs = targetBuffs.filter(b => b.effect !== 'vow_of_enmity');
  await setRuntimeValue(vowTarget, 'activeBuffs', filteredTargetBuffs, campaignName);
}

// Celestial Resilience: Grant temp HP on short rest for Celestial Patron.
// Returns the batch tempHp value plus the modal ally-target payload when
// allies were gifted temp HP, else null.
async function grantCelestialResilienceOnShortRest(name, playerStats, campaignName) {
  const selfTempHp = getCelestialResilienceSelfTempHp(playerStats, 'applyShortRest')
  if (selfTempHp == null) return null

  const tempHp = setTempHp(name, selfTempHp, campaignName)
  // Dedicated temp-HP row class (owner ruling 2026-12-20 W-LOGFAMILY, digest
  // #7): temp HP is neither the heal hp_change family nor a bare ability_use —
  // the grant rides temp_hp with the family's canonical stamps.
  addEntry(campaignName, {
    type: 'temp_hp',
    targetName: name,
    amount: selfTempHp,
    sourceName: 'Celestial Resilience',
    description: `${name} gains ${selfTempHp} temporary hit points from Celestial Resilience (short rest).`,
    timestamp: Date.now(),
  }).catch((e) => { console.error('[celestialResilience] Error:', e); });

  // Gather allies for modal
  const combatSummary = getCombatSummary(campaignName);
  if (!combatSummary) return { tempHp, allies: null }
  const celestialResult = await grantCelestialResilience(playerStats, campaignName, 'short_rest');
  if (celestialResult?.allyTempHp && celestialResult?.allies && celestialResult.allies.length > 0) {
    return {
      tempHp,
      allies: {
        creatureTargets: celestialResult.allies,
        allyTempHp: celestialResult.allyTempHp,
        selfTempHp: celestialResult.selfTempHp,
        maxTargets: celestialResult.maxAllies,
      },
    };
  }
  return { tempHp, allies: null }
}

// Clear active buffs and conditions as part of the atomic batch so SSE echo carries correct final state.
// Preserve Mage Armor (8-hour duration, not cleared on short rest) and
// Wild Shape (CLA-391: its te/THP/combatSummary marks already survive a
// short rest — keeping the buff keeps the form's state coherent; a Short
// Rest restores uses rather than ending the form).
// Returns the shape_shift buffs so the caller can re-stamp them after cleanup.
function applyShortRestBuffClears(name, updates) {
  const activeBuffsForShortRest = getRuntimeValue(name, 'activeBuffs') || [];
  const shapeShiftBuffsForShortRest = (Array.isArray(activeBuffsForShortRest) ? activeBuffsForShortRest : [])
    .filter(b => b.effect === 'shape_shift');
  updates.activeBuffs = Array.isArray(activeBuffsForShortRest)
    ? activeBuffsForShortRest.filter(b => b.name === 'Mage Armor' || b.effect === 'shape_shift')
    : [];
  updates.activeConditions = [];
  updates.activeConditionMeta = {};
  return shapeShiftBuffsForShortRest;
}

// Clear Globe of Invulnerability target effects and remove True Polymorph
// summoned creatures / object transforms on short rest.
function clearShortRestSummonEffects(campaignName, name) {
  // Per-creature seam law (owner ruling 2026-11-10): ONE character's rest ends
  // that character's summons/transforms/effect zones — rows cast BY or placed
  // ON the resting creature. Effects other creatures maintain survive.
  const mine = utils.getName(name);
  const involvesResting = te => te.target === mine || te.source === mine;
  const storedEffects = getRuntimeValue('campaign', 'targetEffects') || [];
  if (Array.isArray(storedEffects)) {
    // starry_form MOVED to SHORT_REST_TARGET_EFFECT_CLEAR_KEYS here (GX5, lane
    // G12a) — the loop applies the identical involvesResting filter.
    writeTargetEffectsBucket(storedEffects.filter(te => !(involvesResting(te) && (te.effect === 'globe_barrier' || te.effect === 'antimagic_field' || te.effect === 'protection_from_evil_and_good' || te.effect === 'forcecage' || te.effect === 'polymorph' || te.effect === 'animal_shapes' || te.effect === 'true_polymorph' || te.effect === 'object_transform' || te.effect === 'shapechange'))), campaignName);
  }

  // Remove True Polymorph summoned creatures cast by the resting creature
  const shortRestCs = getCombatSummary(campaignName);
  if (!shortRestCs?.creatures) return

  const summonedToRemove = shortRestCs.creatures.filter(c => c.summonSource === 'true_polymorph' && utils.getName(c.summonedBy) === mine);
  if (summonedToRemove.length > 0) {
    shortRestCs.creatures = shortRestCs.creatures.filter(c => !(c.summonSource === 'true_polymorph' && utils.getName(c.summonedBy) === mine));
    storageService.default.set('combatSummary', shortRestCs, campaignName);
    setCombatSummaryCache(shortRestCs, campaignName);
  }
  const objectTransforms = shortRestCs.creatures.filter(c => c.polymorphObject && utils.getName(c.polymorphSource) === mine);
  if (objectTransforms.length > 0) {
    for (const creature of objectTransforms) {
      const original = creature.polymorphOriginal || {};
      if (original.maxHp !== undefined) creature.maxHp = original.maxHp;
      if (original.ac !== undefined) creature.ac = original.ac;
      if (original.speed !== undefined) creature.speed = original.speed;
      delete creature.polymorphObject;
      delete creature.objectType;
      const activeConditions = getRuntimeValue(creature.name, 'activeConditions', campaignName) || [];
      const filteredConds = activeConditions.filter(c => String(c).toLowerCase() !== 'incapacitated');
      if (filteredConds.length !== activeConditions.length) {
        setRuntimeValue(creature.name, 'activeConditions', filteredConds, campaignName);
      }
    }
    storageService.default.set('combatSummary', shortRestCs, campaignName);
    setCombatSummaryCache(shortRestCs, campaignName);
  }
}

function addShortRestFlagResets(updates) {
  for (const key of SHORT_REST_NULL_FLAG_KEYS) {
    updates[key] = null
  }
}

function clearShortRestCampaignTargetEffects(campaignName, name) {
  // Per-creature seam law (owner ruling 2026-11-10): rest clears only rows
  // cast BY or placed ON the resting creature — identical-effect rows other
  // creatures maintain survive this rest.
  const mine = utils.getName(name);
  for (const effectKeys of SHORT_REST_TARGET_EFFECT_CLEAR_KEYS) {
    const effects = getRuntimeValue('campaign', 'targetEffects') || []
    const filtered = effects.filter(e => !effectKeys.includes(e.effect) || (e.target !== mine && e.source !== mine))
    if (filtered.length !== effects.length) {
      writeTargetEffectsBucket(filtered, campaignName, true)
    }
  }
}

// Clear the RESTING creature's regenerateActive flag and set them to full HP
// on short rest (per-creature seam law: other regenerators are untouched).
function clearRegenerateActiveFlags(name, campaignName) {
  const regenActive = getRuntimeValue(name, 'regenerateActive', campaignName);
  if (!regenActive) return;
  setRuntimeValue(name, 'regenerateActive', false, campaignName);
  const storedMaxHp = getRuntimeValue(name, 'hitPoints', campaignName);
  if (storedMaxHp != null) {
    setRuntimeValue(name, 'currentHitPoints', storedMaxHp, campaignName);
  }
}

// CLA-391: shared rest cleanup preserves only Mage Armor/Death Ward —
// re-stamp the Wild Shape buff so its te/THP/combatSummary state stays coherent.
function restoreWildShapeBuffs(name, shapeShiftBuffsForShortRest, campaignName) {
  if (shapeShiftBuffsForShortRest.length === 0) return;
  const buffsAfterClear = getRuntimeValue(name, 'activeBuffs') || [];
  if (!(Array.isArray(buffsAfterClear) ? buffsAfterClear : []).some(b => b.effect === 'shape_shift')) {
    setRuntimeValue(name, 'activeBuffs', [...(Array.isArray(buffsAfterClear) ? buffsAfterClear : []), ...shapeShiftBuffsForShortRest], campaignName);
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

export async function applyShortRest(playerStats, campaignName, options = {}) {
  const { skipAutoRecovery = false } = options;
  const name = playerStats.name
  // no-timers plan T4 + per-creature seam law (owner ruling 2026-11-10): a
  // rest is one of the three combat-scoped boundaries — but it ends ONLY the
  // RESTING character's clocks, never another creature's.
  await sweepRestClocks(campaignName, 'short', name)
    .catch((e) => { console.error('[applyShortRest:combat-scoped-sweep]', e); });
  const storedHp = getRuntimeValue(name, 'currentHitPoints')
  const currentHp = computeShortRestHpNewCurrent(storedHp, playerStats.hitPoints, 0)

  const updates = { currentHitPoints: currentHp }
  for (const key of getShortRestResources()) {
    updates[key] = null
  }

  addClassResourceUpdates(name, playerStats, updates, campaignName)

  // 5e Dark One's Own Luck short-rest re-arm (gated addendum 6 ruling).
  addDarkOnesLuckShortRestReArm(playerStats, updates)

  // S294: 5e Dragonborn Breath Weapon short-rest re-arm (disk-authored
  // recharge:'short_rest'; the 2024 LR-only row is excluded by the same
  // predicate — see the helper's rationale).
  addBreathWeaponShortRestReArm(playerStats, updates)

  // S300: the 2024 one-use-on-SR pools (Channel Divinity / Wild Shape) — the
  // book's +1 overwrites the unconditional null for 2024 owners (helper
  // rationale above); the 5e full-regain null stands.
  add2024OneUseShortRestRecharge(name, playerStats, updates, campaignName)

  // S300: War Priest short-rest recharge is 2024-only (the 2014 row is
  // LR-only — "when you finish a long rest"); the key left
  // SHORT_REST_RESOURCES for this gated helper (CLA-048 law).
  addWarPriestShortRestReArm(playerStats, updates)

  const hasImprovedWardingFlare = playerStats.specialActions?.some(f => f.name === 'Improved Warding Flare')
  if (hasImprovedWardingFlare) {
    updates.wardingFlareUses = null
  }

  // fix#354(a) REFUTED-VERIFIED (fix#337S stamp ledger :1813 adjudicated by
  // disk law): public/data/2024/feats.json:832 Chef / Replenishing Meal —
  // "As part of a Short Rest, you can cook special food if you have
  // ingredients and Cook's Utensils on hand. You can prepare enough of this
  // food for a number of creatures equal to 4 plus your Proficiency Bonus."
  // The refill is tied to the REST itself, never to auto-recovery; the
  // skipAutoRecovery gate (below) wraps ONLY automatic pool recovery (Arcane
  // Recovery) — an engine UI choice with no RAW analogue — and the meal's
  // extra healing even requires the eater to actively spend Hit Dice.
  // The ungated call is CORRECT per disk text: it re-arms the pool the
  // modal sole spender charges (fix#165; ShortRestModal.jsx:695-704).
  // Do NOT move inside the skipAutoRecovery gate. Pin: restRules-shortRest.test.js
  // 'Chef Replenishing Meal' skipAutoRecovery refute-preservation arm.
  resetReplenishingMeals(name, playerStats, campaignName)

  // CLA-145: Font of Inspiration restores on EVERY short rest (modal lane
  // included); only the UI-choice auto-recoveries stay behind the gate.
  const fontOfInspirationRestored = addFontOfInspirationUpdates(name, playerStats, updates, campaignName)

  if (!skipAutoRecovery) {
    addArcaneRecoveryUpdates(name, playerStats, updates, campaignName)
  }

  addSignatureSpellResets(name, playerStats, updates, campaignName)
  addSavantSelectionResets(name, playerStats, updates, campaignName)
  addPactMagicUpdates(name, playerStats, updates)

  // Clear Vow of Enmity state on short rest
  await clearVowOfEnmity(name, updates, campaignName)

  // Tireless: decrease exhaustion by 1 on short rest
  if (playerStats.class?.name === 'Ranger' && playerStats.level >= 10) {
    const currentExhaustion = getRuntimeValue(name, 'exhaustionLevel', campaignName)
    if (typeof currentExhaustion === 'number' && currentExhaustion > 0) {
      updates.exhaustionLevel = currentExhaustion - 1
    }
  }

  // Reset Boon of Fate (Epic Boon) on short rest
  updates.boonOfFateUsed = false

  // Celestial Resilience: Grant temp HP on short rest for Celestial Patron
  const celestialGrant = await grantCelestialResilienceOnShortRest(name, playerStats, campaignName)
  if (celestialGrant) {
    updates.tempHp = celestialGrant.tempHp
  }

  const shapeShiftBuffsForShortRest = applyShortRestBuffClears(name, updates)

  clearShortRestSummonEffects(campaignName, name)

  addShortRestFlagResets(updates)

  setRuntimeBatch(name, updates, campaignName)

  clearShortRestCampaignTargetEffects(campaignName, name)
  clearRegenerateActiveFlags(name, campaignName)

  setRuntimeValue(name, 'resistanceUsedThisTurn', null, campaignName)
  clearAllExpirationEffects(name, campaignName, 'shortRest')
  restoreWildShapeBuffs(name, shapeShiftBuffsForShortRest, campaignName)
  clearHuntersMarkConcentration(name, campaignName)
  clearAllConcentrations(campaignName, name)

  endInvisibilityEffects(name, campaignName)

  return {
    celestialResilienceAllies: celestialGrant?.allies ?? null,
    fontOfInspirationRestored,
  }
}
