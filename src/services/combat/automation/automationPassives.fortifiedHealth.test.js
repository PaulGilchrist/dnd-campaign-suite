// @maintained-by-ai 2026-11-28
// Lane: Fortified Health RUNTIME consumption — healingPassiveContribution's
// fortified leg, fortifiedHealthLatchBlocks round-scoping, and
// markFortifiedHealthUsedIfGranted owner-store writes in automationPassives.js.
// Family map: automationPassives.test.js (base lane) owns generic dispatch/
// collection (bonus_healing leg, mastery/resistance predicates) — cited, never
// duplicated here; index.genericHealFortified.test.js mocks resolve/mark and
// pins only the call seam. elementalAdept #965 exemplar; landResistance /
// stormbornResistance / wm008-kindgate own their effects.
// Disk parity (2026-11-28): 'fortified_health' exists ONLY in
// public/data/2024/feats.json (Boon Of Fortitude, passive_buff → builder
// automationInfoBuilder/passive.js emits type 'passive_rule', effect
// 'fortified_health', name, alsoSelfHealing { extraHealingExpression
// 'CON modifier', oncePerTurn true }). No 5e row — single-ruleset lane.
// The non-FH owner fixture uses Tough's live bytes (feats.json max_hp_increase
// + bonusExpression '2 * level', builder-mapped type 'passive_rule').
// The legacy 'max_hp_increase' acceptance (#966 dual-literal) was RETIRED by
// the no-legacy sweep (2026-11-16): read and mark lanes both carry the single
// 'fortified_health' literal — legacy bytes contribute nothing and never mark.
// OPEN SOURCE DEFECT (reported, not fixed here): automationPassives.js:162
// still reads a legacy NUMERIC latch stamp, but markOncePerTurn only ever
// writes { round, activeCreature } (or null clears) — dead-writer compat
// branch. The two 'legacy numeric stamp' rows below are honest pins of that
// live branch and must be deleted with it. Turn-based latch: no wall-clock,
// no timers; consumers log at their own seams.
// Old -> new: 10 blocks (21 tests) -> 9 blocks (19 tests). Replaced the
// (latched,latched) matrix cell with the missing (self-armed, target-latched)
// cell — the only row that exercised the TARGET's own latch gate; the
// both-latched outcome is the composition of the two single-latch rows.
// Dropped the redundant 'refuses to mark a legacy byte owner' block (its arm
// is already pinned inside the dead-bytes test's mark half) and the
// numeric-stamp 'ignores earlier rounds' row (pins === vs >= trivia on the
// retired legacy reader). Rewrote the mislabeled 'non-FH owner' block: its
// details ['Other'] short-circuited at the name gate before any owner check,
// so it duplicated the no-details skip; it now carries a real FH detail
// against a Tough-byte owner to pin the ownership gate (automationPassives
// .js:235-237). Mocks hardened to argument-keyed strict fakes that throw on
// unknown expression/key/campaign; unused beforeEach expression-map entries
// removed.

import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('./automationExpressions.js', () => ({
  evaluateAutoExpression: vi.fn(),
}))

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}))

vi.mock('../../encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(),
}))

vi.mock('../../automation/common/oncePerTurn.js', () => ({
  markOncePerTurn: vi.fn(),
}))

import {
  resolveHealingBonuses,
  resolveHealingBonusesWithDetails,
  markFortifiedHealthUsedIfGranted,
} from './automationPassives.js'
import { evaluateAutoExpression } from './automationExpressions.js'
import { getRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js'
import { getCombatSummary } from '../../encounters/combatData.js'
import { markOncePerTurn } from '../../automation/common/oncePerTurn.js'

const CAMPAIGN = 'test-campaign'
const FH_KEY = '_fortifiedHealth_usedRound'

// Builder-emitted bytes for the 2024 Boon Of Fortitude row (trimmed to the
// keys the read/mark lanes consult) — disk-verified in the header.
const FORTIFIED = {
  type: 'passive_rule',
  effect: 'fortified_health',
  name: 'Fortified Health',
  alsoSelfHealing: { extraHealingExpression: 'CON modifier', oncePerTurn: true },
}

const makeChar = (name = 'TestChar', passives = [FORTIFIED]) => ({
  name,
  automation: { passives },
})

// Strict expression fake: unknown expressions throw instead of defaulting to
// 0, so a mis-wired fixture can never silently contribute.
const strictExpressions = (map) => (expression) => {
  if (!(expression in map)) throw new Error(`unexpected expression: ${expression}`)
  return map[expression]
}

// Strict latch reader: a wrong read-key throws (flipping a block row to
// armed can't slip through), and unlisted owners read armed (null).
const latchStore = (stamps) => (charName, key) => {
  if (key !== FH_KEY) throw new Error(`unexpected latch key: ${key}`)
  return stamps[charName] ?? null
}

let currentRound = 1

beforeEach(() => {
  vi.clearAllMocks()
  currentRound = 1
  evaluateAutoExpression.mockImplementation(strictExpressions({ 'CON modifier': 2 }))
  getRuntimeValue.mockImplementation(latchStore({}))
  getCombatSummary.mockImplementation((campaign) => {
    if (campaign !== CAMPAIGN) throw new Error(`unexpected campaign: ${campaign}`)
    return { round: currentRound }
  })
  markOncePerTurn.mockImplementation((featureName, usedKey, stats, campaign) => {
    if (featureName !== 'Fortified Health' || usedKey !== FH_KEY) {
      throw new Error(`unexpected mark: ${featureName}/${usedKey}`)
    }
    if (campaign !== CAMPAIGN) throw new Error(`unexpected campaign: ${campaign}`)
    return Promise.resolve({ round: currentRound, activeCreature: stats.name })
  })
})

describe('resolveHealingBonusesWithDetails — fortified contribution and latch', () => {
  // Per-owner latch independence matrix over (self-latched, target-latched):
  // rows exercise F/F, T/F, F/T and the both-armed stack; the T/T zero is the
  // composition of the two single-latch rows.
  it.each([
    ['armed self grants CON bonus', {}, undefined, 2, ['Fortified Health']],
    ['latched same round blocks self', { TestChar: { round: 1, activeCreature: 'TestChar' } }, undefined, 0, []],
    ['armed self and armed target stack', {}, makeChar('Ally'), 4, ['Fortified Health', 'Fortified Health']],
    ['self latched, armed target still contributes', { TestChar: { round: 1, activeCreature: 'TestChar' } }, makeChar('Ally'), 2, ['Fortified Health']],
    ['target latched, armed self still contributes', { Ally: { round: 1, activeCreature: 'Ally' } }, makeChar('Ally'), 2, ['Fortified Health']],
  ])('%s', (_desc, stamps, targetStats, expectedTotal, expectedNames) => {
    getRuntimeValue.mockImplementation(latchStore(stamps))
    const { totalBonus, details } = resolveHealingBonusesWithDetails(makeChar(), { slotLevel: 3, campaignName: CAMPAIGN, targetStats })
    expect(totalBonus).toBe(expectedTotal)
    expect(details.map(d => d.name)).toEqual(expectedNames)
  })

  it.each([
    ['object stamp blocks on its round', { round: 4 }, 4, 0],
    ['object stamp re-arms once round exceeds it', { round: 4 }, 5, 2],
    // Honest pins of the retired legacy reader at automationPassives.js:162
    // (no live writer emits numeric stamps) — delete with the branch.
    ['legacy numeric stamp blocks on exact match', 3, 3, 0],
    ['legacy numeric stamp re-arms past its round', 3, 4, 2],
  ])('%s', (_desc, stamp, round, expected) => {
    getRuntimeValue.mockImplementation(latchStore({ TestChar: stamp }))
    currentRound = round
    expect(resolveHealingBonuses(makeChar(), 5, 3, 3, CAMPAIGN)).toBe(expected)
  })

  it('does not latch when oncePerTurn is false or campaign scope is missing', () => {
    getRuntimeValue.mockImplementation(latchStore({ TestChar: { round: 1, activeCreature: 'TestChar' } }))
    const notOnce = { ...FORTIFIED, alsoSelfHealing: { ...FORTIFIED.alsoSelfHealing, oncePerTurn: false } }
    expect(resolveHealingBonusesWithDetails(makeChar('TestChar', [notOnce]), { slotLevel: 3, campaignName: CAMPAIGN }).totalBonus).toBe(2)
    expect(resolveHealingBonusesWithDetails(makeChar(), { slotLevel: 3 }).totalBonus).toBe(2)
    expect(getRuntimeValue).not.toHaveBeenCalled()
  })

  // #966 dual-literal acceptance retired by the no-legacy sweep (2026-11-16):
  // Boon Of Fortitude authors 'fortified_health' and stale runtime bytes with
  // effect:'max_hp_increase'+alsoSelfHealing are flushed by the admin clear.
  // Such legacy bytes contribute nothing AND never mark the latch — both
  // halves pinned here (the mark lane's legacy-owner refusal included).
  it('legacy max_hp_increase bytes are DEAD: contribute nothing, never mark the latch', async () => {
    const legacy = { ...FORTIFIED, effect: 'max_hp_increase' }
    const holder = makeChar('Legacy_Round_966', [legacy])
    getRuntimeValue.mockImplementation(latchStore({}))
    currentRound = 2

    expect(resolveHealingBonuses(holder, 5, 3, 3, CAMPAIGN)).toBe(0)
    await markFortifiedHealthUsedIfGranted([{ name: 'Fortified Health', amount: 2 }], holder, null, CAMPAIGN)
    expect(markOncePerTurn).not.toHaveBeenCalled()
  })

  it('details lane requires positive bonuses; plain lane sums negatives and drops NaN', () => {
    evaluateAutoExpression.mockImplementation(strictExpressions({ 'CON modifier': -1 }))
    expect(resolveHealingBonuses(makeChar(), 5, 3, 3, CAMPAIGN)).toBe(-1)
    expect(resolveHealingBonusesWithDetails(makeChar(), { slotLevel: 3, campaignName: CAMPAIGN }))
      .toEqual({ totalBonus: 0, details: [] })

    evaluateAutoExpression.mockImplementation(strictExpressions({ 'CON modifier': NaN }))
    expect(resolveHealingBonuses(makeChar(), 5, 3, 3, CAMPAIGN)).toBe(0)
    expect(resolveHealingBonusesWithDetails(makeChar(), { slotLevel: 3, campaignName: CAMPAIGN }))
      .toEqual({ totalBonus: 0, details: [] })
  })
})

describe('markFortifiedHealthUsedIfGranted — owner-store latch writes', () => {
  const fhDetail = [{ name: 'Fortified Health', amount: 2 }]

  it.each([
    ['marks the target owner, not the plain caster', undefined, makeChar('Disciplined_Monk'), ['Disciplined_Monk']],
    ['marks the caster owner', makeChar('Disciplined_Monk'), makeChar('Ally', []), ['Disciplined_Monk']],
    ['marks both owners once each when both hold the passive', makeChar('CasterHolder'), makeChar('TargetHolder'), ['CasterHolder', 'TargetHolder']],
    ['same-named caster and target mark once', makeChar('SharedName'), makeChar('SharedName'), ['SharedName']],
  ])('%s', async (_desc, caster, target, expectedNames) => {
    await markFortifiedHealthUsedIfGranted(fhDetail, caster, target, CAMPAIGN)
    expect(markOncePerTurn).toHaveBeenCalledTimes(expectedNames.length)
    expectedNames.forEach((name, i) => {
      expect(markOncePerTurn.mock.calls[i]).toEqual(['Fortified Health', FH_KEY, expect.objectContaining({ name }), CAMPAIGN])
    })
  })

  it('skips marking when details carry no Fortified Health entry', async () => {
    await markFortifiedHealthUsedIfGranted(undefined, null, makeChar(), CAMPAIGN)
    await markFortifiedHealthUsedIfGranted([{ name: 'Other', amount: 1 }], null, makeChar(), CAMPAIGN)
    expect(markOncePerTurn).not.toHaveBeenCalled()
  })

  // Real ownership gate: the FH detail IS granted, but neither party's
  // passives carry the 'fortified_health' literal — here Tough's live
  // max_hp_increase bytes (feats.json), which the builder types as
  // 'passive_rule'. (The old block carried a non-FH detail and exited at the
  // name gate before the ownership check ever ran.)
  it('refuses to mark an owner without a fortified_health passive even on an FH grant', async () => {
    const tough = { type: 'passive_rule', effect: 'max_hp_increase', name: 'Tough', bonusExpression: '2 * level' }
    await markFortifiedHealthUsedIfGranted(fhDetail, makeChar('Toughling', [tough]), null, CAMPAIGN)
    expect(markOncePerTurn).not.toHaveBeenCalled()
  })

  it('skips marking when the owner latch is already stamped this round', async () => {
    getRuntimeValue.mockImplementation(latchStore({ Disciplined_Monk: { round: 1, activeCreature: 'Disciplined_Monk' } }))
    await markFortifiedHealthUsedIfGranted(fhDetail, null, makeChar('Disciplined_Monk'), CAMPAIGN)
    expect(markOncePerTurn).not.toHaveBeenCalled()
  })
})
