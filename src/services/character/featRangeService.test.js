// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-11
import { describe, it, expect, vi, afterEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { computeFeatRangeEffects, matchesExtraReachCondition, resolveMeleeReachBonus } from './featRangeService.js'
import { computeRangeEffect } from '../rules/combat/rangeValidation.js'
import * as dataLoader from '../ui/dataLoader.js'

vi.mock('../ui/dataLoader.js', () => ({
  loadFeatData: vi.fn(),
}))

// Disk anchors: fixtures flow the real bestiary rows through the service
// instead of hand-typed copies (verified against disk 2026-10-16).
const feats5e = JSON.parse(readFileSync('public/data/feats.json', 'utf8'))
const feats2024 = JSON.parse(readFileSync('public/data/2024/feats.json', 'utf8'))
const classes2024 = JSON.parse(readFileSync('public/data/2024/classes.json', 'utf8'))

describe('computeFeatRangeEffects', () => {
  const defaultResult = {
    ignoresMeleeDisadvantage: false,
    ignoresLongRangeDisadvantage: false,
    spellRangeBonus: 0,
    rangeMultiplier: 1,
    meleeReachBonus: 0,
    meleeReachGrants: [],
    cantripRangeBonus: 0,
  }

  afterEach(() => {
    vi.resetAllMocks()
  })

  // --- Input validation ---

  it('returns defaults when featNames is null, undefined, or empty', async () => {
    for (const invalid of [null, undefined, []]) {
      const result = await computeFeatRangeEffects(invalid, '5e')
      expect(result).toEqual(defaultResult)
    }
    // short-circuits before touching the data loader
    expect(dataLoader.loadFeatData).not.toHaveBeenCalled()
  })

  // --- Feat range effect detection (disk feats.json rows) ---

  it('Crossbow Expert grants melee disadvantage immunity (5e disk row)', async () => {
    vi.mocked(dataLoader.loadFeatData).mockResolvedValue(feats5e)
    const result = await computeFeatRangeEffects(['Crossbow Expert'], '5e')
    expect(result.ignoresMeleeDisadvantage).toBe(true)
    expect(result.ignoresLongRangeDisadvantage).toBe(false)
  })

  it('5e Spell Sniper grants melee immunity and doubles spell range via its disk stamp', async () => {
    vi.mocked(dataLoader.loadFeatData).mockResolvedValue(feats5e)
    const result = await computeFeatRangeEffects(['Spell Sniper'], '5e')
    expect(result.ignoresMeleeDisadvantage).toBe(true)
    expect(result.ignoresLongRangeDisadvantage).toBe(false)
    // The row's passive_rule/spell_range_doubled automation stamp is the
    // multiplier producer (was a dormant always-1 knob before 2026-11-29).
    expect(result.rangeMultiplier).toBe(2)
  })

  it('Sharpshooter discriminates rulesets: 5e long-range only, 2024 also melee', async () => {
    vi.mocked(dataLoader.loadFeatData).mockResolvedValue(feats5e)
    const result5e = await computeFeatRangeEffects(['Sharpshooter'], '5e')
    expect(result5e.ignoresLongRangeDisadvantage).toBe(true)
    expect(result5e.ignoresMeleeDisadvantage).toBe(false)
    // The 5e row's stamp is an attack_rider, not a range-scaling passive_rule —
    // the multiplier stays at the identity 1 for this feat.
    expect(result5e.rangeMultiplier).toBe(1)
    expect(dataLoader.loadFeatData).toHaveBeenLastCalledWith('5e')

    vi.mocked(dataLoader.loadFeatData).mockResolvedValue(feats2024)
    const result2024 = await computeFeatRangeEffects(['Sharpshooter'], '2024')
    expect(result2024.ignoresLongRangeDisadvantage).toBe(true)
    expect(result2024.ignoresMeleeDisadvantage).toBe(true) // 2024 disk row adds melee immunity
    expect(dataLoader.loadFeatData).toHaveBeenLastCalledWith('2024')
  })

  it('combines multiple feats and skips unknown names', async () => {
    vi.mocked(dataLoader.loadFeatData).mockResolvedValue(feats5e)
    const result = await computeFeatRangeEffects(['Crossbow Expert', 'Sharpshooter', 'Fake Feat'], '5e')
    expect(result.ignoresMeleeDisadvantage).toBe(true)
    expect(result.ignoresLongRangeDisadvantage).toBe(true)
  })

  it('2024 Spell Sniper scales additively: spellRangeBonus 60, no multiplier', async () => {
    vi.mocked(dataLoader.loadFeatData).mockResolvedValue(feats2024)
    const result = await computeFeatRangeEffects(['Spell Sniper'], '2024')
    expect(result.ignoresMeleeDisadvantage).toBe(true)
    expect(result.spellRangeBonus).toBe(60)
    // The 2024 row carries a single-object automation stamp (not an array) with
    // an unrelated passive_rule — normalization + lookup miss leave it at 1.
    expect(result.rangeMultiplier).toBe(1)
  })

  // --- Automation stamp error handling ---

  it('loud-errors and skips malformed automation stamps', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(dataLoader.loadFeatData).mockResolvedValue([
      { name: 'String Stamp', index: 'string-stamp', automation: 'spell_range_doubled' },
      { name: 'Effectless Rule', index: 'effectless-rule', automation: [{ type: 'passive_rule' }] },
    ])
    const result = await computeFeatRangeEffects(['String Stamp', 'Effectless Rule'], '5e')
    expect(result.rangeMultiplier).toBe(1)
    expect(errSpy).toHaveBeenCalledWith(
      expect.stringContaining('[featRange] String Stamp: automation stamp is not an object')
    )
    expect(errSpy).toHaveBeenCalledWith(
      expect.stringContaining('[featRange] Effectless Rule: passive_rule automation stamp malformed')
    )
    errSpy.mockRestore()
  })

  // --- Graceful degradation ---

  it('treats missing, null, undefined, and falsy range effects as not applied', async () => {
    vi.mocked(dataLoader.loadFeatData).mockResolvedValue([
      { name: 'No Effects', index: 'no-effects' },
      { name: 'Null Effects', index: 'null-effects', rangeEffects: null },
      { name: 'Undefined Effects', index: 'undefined-effects', rangeEffects: undefined },
      { name: 'False Feat', index: 'false-feat', rangeEffects: { ignoresMeleeDisadvantage: false } },
      { name: 'Undefined Feat', index: 'undefined-feat', rangeEffects: { ignoresMeleeDisadvantage: undefined } },
    ])
    const result = await computeFeatRangeEffects(
      ['No Effects', 'Null Effects', 'Undefined Effects', 'False Feat', 'Undefined Feat'], '5e')
    expect(result).toEqual(defaultResult)
  })

  // --- spellRangeBonus ---

  it('applies the maximum spellRangeBonus across feats, ignoring falsy or negative values', async () => {
    vi.mocked(dataLoader.loadFeatData).mockResolvedValue([
      { name: 'Feat A', index: 'feat-a', rangeEffects: { spellRangeBonus: 20 } },
      { name: 'Feat B', index: 'feat-b', rangeEffects: { spellRangeBonus: 50 } },
      { name: 'Zero Feat', index: 'zero-feat', rangeEffects: { spellRangeBonus: 0 } },
      { name: 'Negative Feat', index: 'negative-feat', rangeEffects: { spellRangeBonus: -50 } },
      { name: 'Null Feat', index: 'null-feat', rangeEffects: { spellRangeBonus: null } },
      { name: 'Missing Feat', index: 'missing-feat', rangeEffects: {} },
    ])
    const result = await computeFeatRangeEffects(
      ['Feat A', 'Feat B', 'Zero Feat', 'Negative Feat', 'Null Feat', 'Missing Feat'], '5e')
    expect(result.spellRangeBonus).toBe(50)
  })

  // --- Passive automation ---

  it('extracts extra_reach and cantrip_range_bonus passives, highest wins among duplicates', async () => {
    const result = await computeFeatRangeEffects([], '5e', {
      automation: { passives: [
        { type: 'passive_buff', effect: 'extra_reach', bonusExpression: '5' },
        { type: 'passive_buff', effect: 'extra_reach', bonusExpression: '10' },
        { type: 'cantrip_range_bonus', effect: 'cantrip_range_bonus', bonusExpression: '20' },
        { type: 'cantrip_range_bonus', effect: 'cantrip_range_bonus', bonusExpression: '40' },
      ]},
    })
    expect(result.meleeReachBonus).toBe(10)
    expect(result.cantripRangeBonus).toBe(40)
  })

  it('ignores non-matching, non-numeric, missing, negative, or zero bonusExpressions', async () => {
    const result = await computeFeatRangeEffects([], '5e', {
      automation: { passives: [
        { type: 'passive_buff', effect: 'some_other_effect', bonusExpression: '99' },
        { type: 'passive_buff', effect: 'extra_reach', bonusExpression: 'not-a-number' },
        { type: 'passive_buff', effect: 'extra_reach' },
        { type: 'passive_buff', effect: 'extra_reach', bonusExpression: '0' },
        { type: 'passive_buff', effect: 'extra_reach', bonusExpression: '-3' },
        { type: 'cantrip_range_bonus', effect: 'cantrip_range_bonus', bonusExpression: '0' },
        { type: 'cantrip_range_bonus', effect: 'cantrip_range_bonus', bonusExpression: '-20' },
      ]},
    })
    expect(result.meleeReachBonus).toBe(0)
    expect(result.cantripRangeBonus).toBe(0)
  })

  it('combines feat effects with passive automation bonuses', async () => {
    vi.mocked(dataLoader.loadFeatData).mockResolvedValue(feats5e)
    const result = await computeFeatRangeEffects(['Crossbow Expert'], '5e', {
      automation: { passives: [{ type: 'passive_buff', effect: 'extra_reach', bonusExpression: '5' }] },
    })
    expect(result.ignoresMeleeDisadvantage).toBe(true)
    expect(result.meleeReachBonus).toBe(5)
  })

  // --- CLA-029: condition-gated extra reach (Battering Roots) ---

  it('disk anchor: Battering Roots row declares extra_reach with bonus "10 ft"', () => {
    const roots = classes2024
      .flatMap(c => (c.majors || []).flatMap(m => m.features || []))
      .find(f => f.name === 'Battering Roots')
    // The condition token here must stay in sync with the service's
    // MELEE_REACH_CONDITIONS registry — a rename would silently fail closed.
    expect(roots.automation).toMatchObject({
      type: 'passive_buff',
      effect: 'extra_reach',
      bonus: '10 ft',
      condition: 'heavy_or_versatile_melee_weapon',
    })
    // automationInfoBuilder/passive.js maps auto.bonus → bonusExpression,
    // so the shape that reaches this service is bonusExpression: '10 ft'.
  })

  it('routes conditional extra_reach into meleeReachGrants, keeping the ungated bonus separate', async () => {
    const result = await computeFeatRangeEffects([], '2024', {
      automation: { passives: [
        { effect: 'extra_reach', bonusExpression: '5' },
        { name: 'Battering Roots', type: 'passive_buff', effect: 'extra_reach', bonusExpression: '10 ft', condition: 'heavy_or_versatile_melee_weapon' },
      ]},
    })
    // The conditional grant must NOT leak into the ungated bonus (that would be 10).
    expect(result.meleeReachBonus).toBe(5)
    expect(result.meleeReachGrants).toEqual([
      { bonus: 10, condition: 'heavy_or_versatile_melee_weapon', source: 'Battering Roots' },
    ])
  })

  // --- playerStats edge cases ---

  it('handles null, undefined, or partial playerStats gracefully', async () => {
    const results = [
      await computeFeatRangeEffects([], '5e', null),
      await computeFeatRangeEffects([], '5e', undefined),
      await computeFeatRangeEffects([], '5e', { name: 'Test' }),
      await computeFeatRangeEffects([], '5e', { automation: {} }),
      await computeFeatRangeEffects([], '5e', { automation: { passives: [] } }),
    ]
    for (const result of results) {
      expect(result).toEqual(defaultResult)
    }
  })
})

describe('matchesExtraReachCondition', () => {
  it('matches Heavy or Versatile melee weapons, case-insensitively; absent condition matches', () => {
    expect(matchesExtraReachCondition('heavy_or_versatile_melee_weapon', { properties: ['Versatile'] })).toBe(true)
    expect(matchesExtraReachCondition('heavy_or_versatile_melee_weapon', { properties: ['Heavy', 'Two-Handed'] })).toBe(true)
    expect(matchesExtraReachCondition('HEAVY_OR_VERSATILE_MELEE_WEAPON', { properties: ['versatile'] })).toBe(true)
    expect(matchesExtraReachCondition(undefined, { properties: [] })).toBe(true)
  })

  it('rejects weapons without Heavy or Versatile and unknown condition tokens (fail closed)', () => {
    expect(matchesExtraReachCondition('heavy_or_versatile_melee_weapon', { properties: ['Finesse', 'Light', 'Monk'] })).toBe(false)
    expect(matchesExtraReachCondition('heavy_or_versatile_melee_weapon', { properties: [] })).toBe(false)
    expect(matchesExtraReachCondition('unknown_condition', { properties: ['Heavy'] })).toBe(false)
  })
})

describe('resolveMeleeReachBonus', () => {
  const grant = { bonus: 10, condition: 'heavy_or_versatile_melee_weapon', source: 'Battering Roots' }

  it('raises reach to the max of base bonus and a matching grant', () => {
    expect(resolveMeleeReachBonus({ meleeReachBonus: 0, meleeReachGrants: [grant] }, { properties: ['Versatile'] }).meleeReachBonus).toBe(10)
    expect(resolveMeleeReachBonus({ meleeReachBonus: 5, meleeReachGrants: [grant] }, { properties: ['Heavy'] }).meleeReachBonus).toBe(10)
    // A base above the grant is kept, never lowered.
    expect(resolveMeleeReachBonus({ meleeReachBonus: 15, meleeReachGrants: [grant] }, { properties: ['Heavy'] }).meleeReachBonus).toBe(15)
  })

  it('withholds the grant for a weapon that fails the condition', () => {
    const feats = { meleeReachBonus: 0, meleeReachGrants: [grant] }
    expect(resolveMeleeReachBonus(feats, { properties: ['Finesse', 'Light'] }).meleeReachBonus).toBe(0)
  })

  it('returns the feats object untouched when grants are empty or the key is missing', () => {
    const empty = { meleeReachBonus: 5, meleeReachGrants: [] }
    expect(resolveMeleeReachBonus(empty, { properties: [] })).toBe(empty)
    const noKey = { meleeReachBonus: 3 }
    expect(resolveMeleeReachBonus(noKey, { properties: ['Heavy'] })).toBe(noKey)
  })

  it('Battering Roots caps a Versatile Longsword at 18 ft but leaves a Shortsword at 8 ft', () => {
    const feats = { meleeReachBonus: 0, meleeReachGrants: [grant] }
    const longsword = resolveMeleeReachBonus(feats, { properties: ['Versatile'] })
    const shortsword = resolveMeleeReachBonus(feats, { properties: ['Finesse', 'Light', 'Monk'] })
    expect(computeRangeEffect(5, 15, longsword).mode).toBe('normal')
    expect(computeRangeEffect(5, 18, longsword).mode).toBe('normal')
    expect(computeRangeEffect(5, 19, longsword).mode).toBe('miss')
    expect(computeRangeEffect(5, 8, shortsword).mode).toBe('normal')
    expect(computeRangeEffect(5, 9, shortsword).mode).toBe('miss')
  })
})

describe('computeFeatRangeEffects output feeding computeRangeEffect', () => {
  afterEach(() => {
    vi.resetAllMocks()
  })

  it('Spell Sniper output doubles the spell-range bands end to end', async () => {
    vi.mocked(dataLoader.loadFeatData).mockResolvedValue(feats5e)
    const sniper = await computeFeatRangeEffects(['Spell Sniper'], '5e')
    // Fire Bolt-style 120 ft spell: base bands 120 / 240 — ×2 gives 240 / 480.
    expect(computeRangeEffect(120, 200, {}).mode).toBe('disadvantage')
    expect(computeRangeEffect(120, 200, sniper).mode).toBe('normal')
    expect(computeRangeEffect(120, 240, sniper).mode).toBe('normal')
    expect(computeRangeEffect(120, 241, sniper).mode).toBe('disadvantage')
    expect(computeRangeEffect(120, 481, sniper).mode).toBe('miss')
  })
})