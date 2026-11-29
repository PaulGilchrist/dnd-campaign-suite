import { loadFeatData } from '../ui/dataLoader.js'
import { findFeat } from '../shared/featFinder.js';

function parsePositiveBonus(expression) {
  const bonus = parseInt(expression, 10)
  return isNaN(bonus) ? 0 : bonus
}

// Condition tokens gating per-attack extra reach grants (e.g. Battering Roots:
// "heavy_or_versatile_melee_weapon"). Unknown tokens match nothing — fail closed.
const MELEE_REACH_CONDITIONS = {
  heavy_or_versatile_melee_weapon: (props) => props.has('heavy') || props.has('versatile'),
}

export function matchesExtraReachCondition(condition, attack) {
  if (!condition) return true
  const matcher = MELEE_REACH_CONDITIONS[String(condition).toLowerCase()]
  if (!matcher) return false
  const props = new Set((attack?.properties || []).map(p => String(p).toLowerCase()))
  return matcher(props)
}

// Resolve per-attack melee reach: unconditional grants stay in meleeReachBonus;
// conditional grants only raise it when the attack satisfies the condition.
export function resolveMeleeReachBonus(feats, attack) {
  if (!feats) return feats
  const grants = feats.meleeReachGrants
  if (!grants || grants.length === 0) return feats
  let bonus = feats.meleeReachBonus || 0
  for (const grant of grants) {
    if (matchesExtraReachCondition(grant.condition, attack)) {
      bonus = Math.max(bonus, grant.bonus)
    }
  }
  return { ...feats, meleeReachBonus: bonus }
}

// Scan class/race feature passive buffs for extra reach (e.g. Battering Roots)
// and cantrip range bonus (e.g. Improved Elemental Fury)
function applyPassiveRanges(passives, result) {
  for (const passive of passives) {
    if (passive.effect === 'extra_reach' && passive.bonusExpression) {
      const bonus = parsePositiveBonus(passive.bonusExpression)
      if (passive.condition) {
        result.meleeReachGrants.push({ bonus, condition: passive.condition, source: passive.name || '' })
      } else if (bonus > result.meleeReachBonus) {
        result.meleeReachBonus = bonus
      }
    }
    if (passive.effect === 'cantrip_range_bonus' && passive.bonusExpression) {
      const bonus = parsePositiveBonus(passive.bonusExpression)
      if (bonus > result.cantripRangeBonus) {
        result.cantripRangeBonus = bonus
      }
    }
  }
}

// Spell-range multiplier law, derived from disk feat automation stamps:
// 5e Spell Sniper (public/data/feats.json, automation effect
// 'spell_range_doubled') — "When you cast a spell that requires you to make an
// attack roll, the spell's range is doubled." The 2024 Spell Sniper row scales
// additively instead (rangeEffects.spellRangeBonus 60) and carries no stamp —
// only 5e feats.json has this effect on disk (verified 2026-11-29).
const RANGE_MULTIPLIER_EFFECTS = { spell_range_doubled: 2 }

function applyAutomationRangeMultiplier(feat, result) {
  const automation = feat.automation
  if (automation == null) return
  // Same dual-shape normalization as featBuffService.js:564 (5e rows are
  // arrays, 2024 rows a single object).
  const entries = Array.isArray(automation) ? automation : [automation]
  for (const entry of entries) {
    if (!entry || typeof entry !== 'object') {
      console.error(`[featRange] ${feat.name}: automation stamp is not an object — range multiplier skipped`)
      continue
    }
    if (entry.type !== 'passive_rule') continue
    if (typeof entry.effect !== 'string') {
      console.error(`[featRange] ${feat.name}: passive_rule automation stamp malformed (effect is not a string) — range multiplier skipped`)
      continue
    }
    const multiplier = RANGE_MULTIPLIER_EFFECTS[entry.effect]
    if (multiplier && multiplier > result.rangeMultiplier) {
      result.rangeMultiplier = multiplier
    }
  }
}

function applyFeatRangeEffects(featNames, allFeats, result) {
  for (const featName of featNames) {
    const feat = findFeat(featName, allFeats)
    if (!feat) continue

    applyAutomationRangeMultiplier(feat, result)

    const re = feat.rangeEffects
    if (!re) continue

    if (re.ignoresMeleeDisadvantage) {
      result.ignoresMeleeDisadvantage = true
    }
    if (re.ignoresLongRangeDisadvantage) {
      result.ignoresLongRangeDisadvantage = true
    }
    if (re.spellRangeBonus) {
      result.spellRangeBonus = Math.max(result.spellRangeBonus, re.spellRangeBonus)
    }
  }
}

export async function computeFeatRangeEffects(featNames = [], ruleset = '5e', playerStats = null) {
  const result = {
    ignoresMeleeDisadvantage: false,
    ignoresLongRangeDisadvantage: false,
    spellRangeBonus: 0,
    rangeMultiplier: 1,
    meleeReachBonus: 0,
    meleeReachGrants: [],
    cantripRangeBonus: 0,
  }

  if (playerStats?.automation?.passives) {
    applyPassiveRanges(playerStats.automation.passives, result)
  }

  if (!featNames || featNames.length === 0) {
    return result
  }

  const allFeats = await loadFeatData(ruleset)
  if (!allFeats || allFeats.length === 0) {
    return result
  }

  applyFeatRangeEffects(featNames, allFeats, result)

  return result
}
