// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// rulesFactory BASE lane: the dual-ruleset SELECTOR MATRIX (getRules strict-equality
// byte gates) + the getPlayerStats hub (lane routing, defense merges, shape guards,
// CLA-110 stamp) + export-surface drift-pin. LIVE surface = getPlayerStats (App.jsx,
// CharSheet.jsx) and getRules (charSummaryCalc.js + the internal router). The four
// DORMANT delegators (getRulesType, getDruidMaxWildShapeChallengeRating,
// getRogueSneakAttack, getSenses) had ZERO production callers (verified src-wide
// 2026-12-12) and were DELETED as the dead-code tail of the test-maintain fix-pass
// (owner blanket approval 2026-12-13) — T1's pin now watches the two-key live
// surface. Their live legs stay owned elsewhere, untouched: rules-helpers
// .getRulesType (rules.helpers.test.js); the classRules/classRules2024 getters
// (classRules.test.js / classRules2024.test.js); the truesight/blindsight merge in
// core/senseUtils.js via rules-senses.js (core/senseUtils.test.js). Sibling owners
// (cited, not duplicated):
// rulesFactory.naturesWard.test.js — runtime _circleOfTheLandType governance/flip,
// poisoned conditionImmunity leg, :104 call census; automationPassives.stormbornResistance.
// test.js — COMBAT-lane Stormborn/Full-of-Stars gates (the COMPUTE-time gates at
// rulesFactory.js:63-75 have no other owner: T7); rulesFactory.fightingStyles.test.js —
// real getClass merge-carry; rules.test.js / rules.getPlayerStats.test.js — rules.js
// trunk internals (mocked at the :39 seam; getPlayerStats is the sole rules.js import).
// Mocks mirror honest contracts: getClass NEVER returns null (classRules.js:32 /
// classRules2024.js:90 fall back to { class_levels: [] }), so the :100-103 class-null
// guard stays deliberately UNPINNED (pinning it would need a lying collaborator);
// getRuntimeValue is arity-2 (useRuntimeState.js:141) — the factory's threaded
// campaignName third arg is recorded in the call censuses but cannot scope resolution
// (campaign-blind: T7). Honest quirk pins (divergence-tolerant by design, pinned not
// fixed): the '2024' selector is strict-equality after `|| '5e'` — '2024 '/numeric/''
// silently route 5e (T1); :45 hands getClass the RAW summary while :46-48 hand the
// race lane the BUILT stats, and the :47-48 lane-overwrite masks summary-borne
// immunities/resistances (T4, T8). NO-CLOCK: zero timers, zero Date.now, no
// localStorage. Input purity: fresh summary objects per call; T4 pins the summary
// byte-unchanged after compute. Old -> new: 12 -> 8 (2026-12-12 pass): removed T2/T3/T6
// dead-export behavior rows (T2's `|| '5e'` byte gate was already pinned by T1's
// routing rows), consolidated T4+T5 into one parameterized 5e/2024 lane-routing test
// (the 2024 row gains the seam/asymmetry/purity assertions the old T5 lacked).
// 8 -> 7 (2026-12-25 pass): consolidated T7b into T7 — kept the swapped-campaignName
// census arm (naturesWard delegates it here), dropped the campaign-prefixed ghost-key
// arm as redundant (T7's census already pins the raw characterKey first arg, so a
// prefixed-key factory bug fails the census); relaxed the trunk-arg ref-identity pins
// to one data-equality toEqual (pass-through reference identity is implementation
// detail; the semantic RAW-vs-BUILT quirk pins stay); refreshed stale source line
// refs to the current 151-line rulesFactory.js.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import _ from 'lodash'
import rulesFactory from './rulesFactory.js'
import rules from './rules.js'
import { rules5e, rules2024 } from '../character/race-rules/index.js'
import classRules from '../character/classRules.js'
import classRules2024 from '../character/classRules2024.js'
import { computeTrackedResources } from './trackedResources.js'
import { getChosenRuntimeValue } from '../automation/common/choiceStorage.js'
import { getRuntimeValue } from '../../hooks/runtime/useRuntimeState.js'

// Sole rules.js export the factory consumes (:1, :39). Fresh object per call so
// mergeDefenseList mutation never bleeds across tests.
vi.mock('./rules.js', () => ({
  default: {
    getPlayerStats: vi.fn(async ({ playerSummary: summary }) => ({
      ...summary,
      class: summary.class || { name: 'Fighter', class_levels: [] },
      race: {},
      immunities: [],
      resistances: summary.resistances || [],
      automation: summary.automation || { passives: [] },
      level: 1,
    })),
  },
}))

vi.mock('../character/race-rules/index.js', () => ({
  rules5e: {
    getRace: vi.fn(() => ({ marker: 'human-5e' })),
    getImmunities: vi.fn(() => ['5e-lane-immunity']),
    getResistances: vi.fn(() => ['5e-lane-resistance']),
  },
  rules2024: {
    getRace: vi.fn(() => ({ marker: 'high-elf-2024' })),
    getImmunities: vi.fn(() => ['2024-lane-immunity']),
    getResistances: vi.fn(() => ['2024-lane-resistance']),
  },
}))

// getClass mirrors the REAL never-null contract (classRules.js:32,
// classRules2024.js:90 fall back to { class_levels: [] }).
vi.mock('../character/classRules.js', () => ({
  default: {
    getClass: vi.fn((_allClasses, playerStats) => ({
      name: 'Fighter',
      class_levels: [],
      ...(playerStats?.class || {}),
    })),
  },
}))

vi.mock('../character/classRules2024.js', () => ({
  default: {
    getClass: vi.fn((_allClasses, playerStats) => ({
      name: 'Fighter',
      class_levels: [],
      ...(playerStats?.class || {}),
    })),
  },
}))

vi.mock('./trackedResources.js', () => ({
  computeTrackedResources: vi.fn(() => ({ marker: 'tracked-sentinel' })),
}))

// Chosen-value store keyed on the EXACT (name, suffix) producer bytes so a
// wrong suffix ('chosenType' vs 'chosenTypes') misses instead of passing.
const chosenStore = new Map()
vi.mock('../automation/common/choiceStorage.js', () => ({
  getChosenRuntimeValue: vi.fn((_playerStats, name, suffix) =>
    chosenStore.get(`${name}:${suffix}`) ?? null
  ),
}))

// Runtime store mock keyed on (characterKey propertyName) — the PRODUCTION shape
// (useRuntimeState.js:141 is arity-2; the factory threads campaignName as channel
// vocabulary per fix#339/#153 — the arg is recorded in the call census but cannot
// scope resolution until the #1520 campaign-scoped store lands).
const runtimeStore = new Map()
vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn((name, key) => runtimeStore.get(`${name}:${key}`) ?? null),
}))

const callFactory = (playerSummary) =>
  rulesFactory.getPlayerStats({
    allClasses: [], allEquipment: [], allMagicItems: [], allRaces: [], allSpells: {},
    playerSummary,
  })

const summary = (over = {}) => ({
  name: 'Test_Hero',
  campaignName: 'test-campaign',
  rules: '5e',
  resistances: [],
  ...over,
})

// Real Nature's Ward land-type bytes (public/data/2024/classes.json, mirrored by
// rulesFactory.naturesWard.test.js); only used here for the synthetic ladder.
const LAND_MAPPINGS = { arid: 'Fire', polar: 'Cold', temperate: 'Lightning', tropical: 'Poison' }

describe('rulesFactory', () => {
  beforeEach(() => {
    runtimeStore.clear()
    chosenStore.clear()
    vi.clearAllMocks()
  })

  it('T1 selector matrix: every rules-form routes to the exact lane modules, and the export surface is the pinned two', () => {
    // Byte-gate rows: strict === '2024' after || '5e'. Trailing-space/'x'/numeric
    // forms SILENTLY route 5e (pinned honestly, not fixed).
    const rows = [
      ['5e', rules5e, classRules],
      ['2024', rules2024, classRules2024],
      ['2024 ', rules5e, classRules],
      ['2024x', rules5e, classRules],
      [2024, rules5e, classRules],
      ['', rules5e, classRules],
      [null, rules5e, classRules],
      [undefined, rules5e, classRules],
    ]
    for (const [form, raceLane, classLane] of rows) {
      const result = rulesFactory.getRules({ rules: form })
      expect([form, result.rules, result.raceRules, result.classRules]).toEqual([form, rules, raceLane, classLane])
      expect(Object.keys(result)).toEqual(['rules', 'raceRules', 'classRules'])
    }
    // missing-field row === undefined row, via || default
    expect(rulesFactory.getRules({}).raceRules).toBe(rules5e)
    // Export surface drift-pin: two keys, exact set (post-deletion truth — the four
    // dormant delegators are gone; see header). Drop or re-add an export -> red.
    expect(Object.keys(rulesFactory)).toEqual([
      'getRules', 'getPlayerStats',
    ])
  })

  it('T4 getPlayerStats lane routing, 5e + 2024 (consolidated with old T5): trunk called once with the exact six inputs; class/race/immunities/resistances re-read from the resolved lane only; tracked resources stamped by identity; summary untouched', async () => {
    const lanes = [
      {
        rules: '5e', raceLane: rules5e, classLane: classRules, otherRaceLane: rules2024, otherClassLane: classRules2024,
        race: { marker: 'human-5e' }, immunity: '5e-lane-immunity', resistance: '5e-lane-resistance',
      },
      {
        rules: '2024', raceLane: rules2024, classLane: classRules2024, otherRaceLane: rules5e, otherClassLane: classRules,
        race: { marker: 'high-elf-2024' }, immunity: '2024-lane-immunity', resistance: '2024-lane-resistance',
      },
    ]

    for (const lane of lanes) {
      vi.clearAllMocks()
      const allClasses = [{ name: 'Fighter' }]
      const allRaces = [{ name: 'Human' }]
      const allEquipment = []
      const allMagicItems = []
      const allSpells = {}
      const input = summary({ rules: lane.rules })
      const puritySnapshot = _.cloneDeep(input)

      const result = await rulesFactory.getPlayerStats({ allClasses, allEquipment, allMagicItems, allRaces, allSpells, playerSummary: input })

      // trunk seam: exactly one call, the exact six inputs (data + shape;
      // pass-through ref identity is implementation detail, not pinned)
      expect(rules.getPlayerStats).toHaveBeenCalledTimes(1)
      expect(rules.getPlayerStats.mock.calls[0][0]).toEqual({ allClasses, allEquipment, allMagicItems, allRaces, allSpells, playerSummary: input })

      // the factory mutates and returns the trunk-built object
      const built = await rules.getPlayerStats.mock.results[0].value
      expect(result).toBe(built)

      // lane re-reads. Asymmetry quirk pinned faithfully: :45 hands getClass the
      // RAW playerSummary (not the built stats); :46-:48 hand the race lane the
      // BUILT stats.
      expect(lane.classLane.getClass).toHaveBeenCalledTimes(1)
      expect(lane.classLane.getClass.mock.calls[0][0]).toEqual(allClasses)
      expect(lane.classLane.getClass.mock.calls[0][1]).toBe(input)
      expect(lane.otherClassLane.getClass).not.toHaveBeenCalled()
      expect(result.class).toEqual({ name: 'Fighter', class_levels: [] })

      expect(lane.raceLane.getRace).toHaveBeenCalledTimes(1)
      expect(lane.raceLane.getRace.mock.calls[0][0]).toEqual(allRaces)
      expect(lane.raceLane.getRace.mock.calls[0][1]).toBe(built)
      expect(lane.otherRaceLane.getRace).not.toHaveBeenCalled()
      expect(result.race).toEqual(lane.race)

      expect(result.immunities).toEqual([lane.immunity])
      expect(result.resistances).toEqual([lane.resistance])
      expect(lane.otherRaceLane.getImmunities).not.toHaveBeenCalled()
      expect(lane.otherRaceLane.getResistances).not.toHaveBeenCalled()

      // _trackedResources stamped by identity from the trackedResources seam (:145)
      expect(computeTrackedResources).toHaveBeenCalledTimes(1)
      expect(computeTrackedResources.mock.calls[0][0]).toBe(result)
      expect(result._trackedResources).toEqual({ marker: 'tracked-sentinel' })

      // no fabricated keys: CLA-110 stamp absent when no chosen value (T11 pins presence)
      expect(Object.prototype.hasOwnProperty.call(result, '_elementalAffinityResistedType')).toBe(false)

      // input purity: the summary bytes survive compute untouched
      expect(input).toEqual(puritySnapshot)
    }
  })

  it('T7 compute-time Stormborn / Full of Stars gates (:63-:75): closed gate emits nothing, open gate merges the exact damageTypes, lookup keys byte-exact; resolution campaign-blind (fix#339 census)', async () => {
    const STORM = { type: 'resistance', name: 'Stormborn', damageTypes: ['Cold', 'Lightning', 'Thunder'] }
    const STARS = { type: 'resistance', name: 'Full of Stars', damageTypes: ['Radiant'] }

    // gate closed (store empty -> null)
    const closed = await callFactory(summary({ automation: { passives: [STORM, STARS] } }))
    expect(closed.resistances).toEqual(['5e-lane-resistance'])
    expect(getRuntimeValue.mock.calls).toEqual([
      ['Test_Hero', 'wrathOfTheSeaActive', 'test-campaign'],
      ['Test_Hero', 'activeBuffs', 'test-campaign'],
    ])

    // Stormborn gate open only
    runtimeStore.set('Test_Hero:wrathOfTheSeaActive', true)
    const stormOpen = await callFactory(summary({ automation: { passives: [STORM, STARS] } }))
    expect(stormOpen.resistances).toEqual(['5e-lane-resistance', 'Cold', 'Lightning', 'Thunder'])

    // Full of Stars gate open only (Starry Form byte name-match)
    runtimeStore.clear()
    runtimeStore.set('Test_Hero:activeBuffs', [{ name: 'Starry Form' }])
    const starsOpen = await callFactory(summary({ automation: { passives: [STORM, STARS] } }))
    expect(starsOpen.resistances).toEqual(['5e-lane-resistance', 'Radiant'])

    // activeBuffs without the Starry Form byte stays closed
    runtimeStore.clear()
    runtimeStore.set('Test_Hero:activeBuffs', [{ name: 'Haste' }])
    const wrongBuff = await callFactory(summary({ automation: { passives: [STARS] } }))
    expect(wrongBuff.resistances).toEqual(['5e-lane-resistance'])

    // un-gated resistance passive ignores both gates
    const ungated = await callFactory(summary({ automation: { passives: [{ type: 'resistance', name: 'Other', damageTypes: ['Acid'] }] } }))
    expect(ungated.resistances).toEqual(['5e-lane-resistance', 'Acid'])

    // fix#339 scope arm (old T7b): campaign-blind resolution — the threaded
    // campaignName third arg is channel vocabulary only (arity-2 reader,
    // useRuntimeState.js:141), so a swapped summary campaignName changes the
    // census bytes but never the gate outcome. The 'test-campaign' census half
    // is pinned by the closed-gate arm above; this arm pins the summary byte
    // is threaded (not hardcoded). The campaign-prefixed ghost-key arm was
    // dropped 2026-12-25 as redundant: the censuses already pin the raw
    // characterKey first arg, so a prefixed-key factory bug fails them.
    getRuntimeValue.mockClear()
    runtimeStore.clear()
    runtimeStore.set('Test_Hero:wrathOfTheSeaActive', true)
    const swapped = await callFactory(summary({ campaignName: 'other-campaign', automation: { passives: [STORM] } }))
    expect(swapped.resistances).toEqual(['5e-lane-resistance', 'Cold', 'Lightning', 'Thunder'])
    expect(getRuntimeValue.mock.calls).toEqual([
      ['Test_Hero', 'wrathOfTheSeaActive', 'other-campaign'],
    ])
  })

  it('T8 resistance merges: resistance + passive_immunity legs append in source order, deduped against existing bytes', async () => {
    const result = await callFactory(summary({
      resistances: ['Fire'],
      automation: {
        passives: [
          { type: 'resistance', damageTypes: ['Fire', 'Cold'] },
          { type: 'passive_immunity', damageResistance: ['Psychic', 'Fire'] },
          { type: 'passive_immunity' },
        ],
      },
    }))
    // :48 OVERWRITES the trunk-built resistances with the rr lane array (the
    // summary's own ['Fire'] byte is masked — pinned honestly), then auto leg
    // (:79) and passive_immunity leg (:87) append; Set-dedupe keeps FIRST
    // occurrence; the passive_immunity passive without a damageResistance array
    // is filtered shape-silent at :84
    expect(result.resistances).toEqual(['5e-lane-resistance', 'Fire', 'Cold', 'Psychic'])
  })

  it('T9 land class-type ladder: match appends, mismatch contributes nothing, major beats subclass, case+whitespace normalized (runtime byte owned by naturesWard lane)', async () => {
    const land = (majorType, subclassType) => ({
      resistances: [],
      class: {
        ...(majorType ? { major: { type: majorType } } : {}),
        ...(subclassType ? { subclass: { type: subclassType } } : {}),
      },
      automation: { passives: [{ type: 'land_resistance', landMappings: LAND_MAPPINGS }] },
    })

    const matched = await callFactory(summary(land('arid')))
    expect(matched.resistances).toEqual(['5e-lane-resistance', 'Fire'])

    const mismatched = await callFactory(summary(land('shadow')))
    expect(mismatched.resistances).toEqual(['5e-lane-resistance'])

    const majorWins = await callFactory(summary(land('temperate', 'arid')))
    expect(majorWins.resistances).toEqual(['5e-lane-resistance', 'Lightning'])

    const subclassFallback = await callFactory(summary(land(null, 'polar')))
    expect(subclassFallback.resistances).toEqual(['5e-lane-resistance', 'Cold'])

    const normalized = await callFactory(summary(land('  TEMPERATE  ')))
    expect(normalized.resistances).toEqual(['5e-lane-resistance', 'Lightning'])

    const noTypes = await callFactory(summary(land(null, null)))
    expect(noTypes.resistances).toEqual(['5e-lane-resistance'])
  })

  it('T10 shape guards fire console.error + throw byte pairs, in source order', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      await expect(callFactory(summary({ automation: { passives: 'not-an-array' } })))
        .rejects.toThrow('Expected passives to be an array')
      expect(spy.mock.calls).toEqual([['rulesFactory.getPlayerStats: expected passives array']])

      spy.mockClear()
      await expect(callFactory(summary({ automation: { passives: [{ type: 'resistance', damageTypes: 'not-an-array' }] } })))
        .rejects.toThrow('Expected damageTypes to be an array')
      expect(spy.mock.calls).toEqual([['rulesFactory.getPlayerStats: expected damageTypes array']])

      spy.mockClear()
      await expect(callFactory(summary({ automation: { passives: [{ type: 'land_resistance', landMappings: null }] } })))
        .rejects.toThrow('Expected landMappings to be an object')
      expect(spy.mock.calls).toEqual([['rulesFactory.getPlayerStats: expected landMappings object']])

      spy.mockClear()
      // landMappings present but scalar -> typeof guard, same pair
      await expect(callFactory(summary({ automation: { passives: [{ type: 'land_resistance', landMappings: 'arid' }] } })))
        .rejects.toThrow('Expected landMappings to be an object')
      expect(spy.mock.calls).toEqual([['rulesFactory.getPlayerStats: expected landMappings object']])
    } finally {
      spy.mockRestore()
    }
    // :100-:103 'Expected class to be an object' guard: deliberately UNPINNED —
    // real getClass never returns null (mirrored by the mock); pinning would
    // require a lying collaborator (naturesWard lane policy, honored here).
    // mergeDefenseList :15-:18 non-array guard likewise UNREACHABLE through an
    // honest seam: :47-:48 overwrite immunities/resistances with the rr lane
    // arrays before any merge — pinning it would require the rr mock to lie.
  })

  it('T11 chosen-runtime consumer keys are the producer bytes; merges exact; CLA-110 stamp written; empty array contributes nothing', async () => {
    chosenStore.set('Elemental Affinity:chosenType', 'Radiant')
    chosenStore.set('Fiendish Resilience:chosenType', 'Fire')
    chosenStore.set('Energy Resistances:chosenTypes', ['Necrotic', 'Poison'])

    const result = await callFactory(summary({ rules: '2024', resistances: [] }))
    // consumer asks the three producer keys, each once, exact (name, suffix) bytes
    expect(getChosenRuntimeValue.mock.calls.map(([, name, suffix]) => [name, suffix])).toEqual([
      ['Elemental Affinity', 'chosenType'],
      ['Fiendish Resilience', 'chosenType'],
      ['Energy Resistances', 'chosenTypes'],
    ])
    expect(result.resistances).toEqual(['2024-lane-resistance', 'Radiant', 'Fire', 'Necrotic', 'Poison'])
    // CLA-110 provenance stamp (:127) — the damage lane REPLACE slot
    expect(result._elementalAffinityResistedType).toBe('Radiant')

    // wrong-suffix lookup misses: 'chosenType' for Energy Resistances is NOT consulted
    chosenStore.clear()
    chosenStore.set('Energy Resistances:chosenType', ['Necrotic'])
    const wrongSuffix = await callFactory(summary({ rules: '2024', resistances: [] }))
    expect(wrongSuffix.resistances).toEqual(['2024-lane-resistance'])
    expect(Object.prototype.hasOwnProperty.call(wrongSuffix, '_elementalAffinityResistedType')).toBe(false)

    // empty chosen array -> no merge, no stamp (:141)
    chosenStore.clear()
    chosenStore.set('Energy Resistances:chosenTypes', [])
    const empty = await callFactory(summary({ rules: '2024', resistances: [] }))
    expect(empty.resistances).toEqual(['2024-lane-resistance'])
  })
})