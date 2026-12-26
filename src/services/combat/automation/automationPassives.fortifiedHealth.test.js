// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Lane: Fortified Health RUNTIME consumption — healingPassiveContribution's
// fortified leg, fortifiedHealthLatchBlocks round-scoping, and
// markFortifiedHealthUsedIfGranted owner-store writes in automationPassives.js.
// Family map: automationPassives.test.js (base lane) owns generic dispatch/
// collection and explicitly cedes resolveHealingBonuses* + the mark latch to
// this file; index.genericHealFortified.test.js mocks the oracle and pins only
// the hub call seam (folding adjudication delegated here);
// automationPassives.discipleOfLife2014.test.js owns bonus_healing
// real-lane consumption. No sibling duplicates the fortified leg.
// Disk parity (re-verified 2026-12-25): 'fortified_health' exists ONLY in
// public/data/2024/feats.json (Boon Of Fortitude: "regain additional Hit
// Points equal to your Constitution modifier ... can't do so again until the
// start of your next turn" → the once-per-turn latch). Raw row type
// 'passive_buff' → builder automationInfoBuilder/passive.js emits type
// 'passive_rule', effect 'fortified_health', alsoSelfHealing {
// extraHealingExpression 'CON modifier', oncePerTurn true }. No 5e row —
// single-ruleset lane. The non-FH owner fixture uses Tough's live bytes
// (feats.json max_hp_increase + bonusExpression '2 * level').
// No-legacy record: the #966 'max_hp_increase'+alsoSelfHealing dual-literal
// acceptance was RETIRED 2026-11-16 — the dead-bytes row pins the retirement
// (legacy bytes contribute nothing and never mark). The legacy NUMERIC latch
// reader was RETIRED 2026-12-14: markOncePerTurn is the only stamp writer and
// emits { round, activeCreature } objects (clears write null). Turn-based
// latch: no wall-clock, no timers.
// 2026-12-25 pass: migrated the round-scope, effect-gate and negative/NaN
// rows OFF the plain resolveHealingBonuses export — a DEAD export (zero
// production callers: only its definition, the automationService.js facade
// re-export, and dead mock keys in two healingHandler test files) — onto the
// LIVE resolveHealingBonusesWithDetails lane, so pinning stops depending on
// dead code and the file stays green when the dead export is deleted
// (Class E). Latch matrix, oncePerTurn/campaign gates, and the mark lane are
// unchanged (all already live-lane).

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
  ])('%s', (_desc, stamp, round, expected) => {
    getRuntimeValue.mockImplementation(latchStore({ TestChar: stamp }))
    currentRound = round
    expect(resolveHealingBonusesWithDetails(makeChar(), { slotLevel: 3, campaignName: CAMPAIGN }).totalBonus).toBe(expected)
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

    expect(resolveHealingBonusesWithDetails(holder, { slotLevel: 3, campaignName: CAMPAIGN }).totalBonus).toBe(0)
    await markFortifiedHealthUsedIfGranted([{ name: 'Fortified Health', amount: 2 }], holder, null, CAMPAIGN)
    expect(markOncePerTurn).not.toHaveBeenCalled()
  })

  it.each([
    ['negative', -1],
    ['NaN', NaN],
  ])('details lane drops %s contributions (requirePositive + NaN guard)', (_desc, conMod) => {
    evaluateAutoExpression.mockImplementation(strictExpressions({ 'CON modifier': conMod }))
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
