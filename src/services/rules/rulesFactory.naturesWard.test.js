// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// CLA-237 lane: Nature's Ward compute-time merge inside rulesFactory.getPlayerStats
// (rulesFactory.js:148-176) ONLY. Host feature: "Nature's Ward" 2024 Druid Circle of
// the Land lv10, public/data/2024/classes.json:3943 (automation envelope at :3946-3958,
// 5e mirror at public/data/classes.json:5377-5389).
// Owns: the runtime _circleOfTheLandType governs and flips live; runtime BEATS
// class.major/subclass.type when both are set and disagree (the CLA-237 split —
// CharSheet.jsx display injects class type locally while the damage path consults
// runtime); the poisoned conditionImmunity leg (:170-176) independent of land type;
// and the _circleOfTheLandType call-shape census (:162 threads campaignName as
// channel vocabulary — the arity-2 reader useRuntimeState.js:141 ignores it until
// #1520, so resolution is campaign-blind; the census falsifies an arg drop/reorder
// and pins the raw characterKey first arg, which is what makes campaign-prefixed
// ghost keys invisible without a dedicated test).
// Cited, not duplicated: rulesFactory.test.js T9 owns the class-type ladder
// (match/mismatch, major>subclass, trim, unset — its beforeEach-empty store reads
// null, the same byte the long-rest wipe leaves, so the fallback arm lives there);
// T7 owns the campaign-blind swapped-campaignName census for the sibling :122
// call site; automationPassives.landResistance.test.js owns the combat-lane
// predicate; applyDamage.natures-ward.test.js owns halving arithmetic + log;
// CircleOfTheLandSpellsModal.test.jsx owns the runtime WRITE side.
// Quirk scan: rulesFactory.js:158-161 'Expected class to be an object' guard is
// never-executed in production — real classRules.getClass (:31-33) and
// classRules2024.getClass (:83-85) both fall back to { class_levels: [] }, never
// null; reported, deliberately unpinned (pinning it would require a lying mock).
// Zero timers, zero Date.now, no localStorage, no clock stamps in this lane
// (passive feature, no durations). Mocks audited against live-graph imports of
// rulesFactory.js (:1-8); the factory selector itself is never mocked.
// Input purity: druidSummary() is a fresh object per call (mergeDefenseList
// mutates playerStats, not the summary); NATURES_WARD_PASSIVE is read-only.
// Old -> new: 4 -> 3 tests (2026-12-12 pass): dropped the null-fallback arm
// (duplicate of rulesFactory.test.js T9 — the store mock AND the production
// reader useRuntimeState.js:152 both answer null for a missing key, so
// armLand(null) is the same byte as an empty store at the factory boundary) and
// the campaign-blind test (duplicate of rulesFactory.test.js T7's
// swapped-campaignName census; the ghost-key arm only re-proved the raw-key
// first arg that test 1's census already pins).
import { describe, it, expect, vi, beforeEach } from 'vitest'
import rulesFactory from './rulesFactory.js'
import { getRuntimeValue } from '../../hooks/runtime/useRuntimeState.js'

vi.mock('./rules.js', () => ({
  default: {
    // Sole rules.js export rulesFactory.js consumes (:1, :97).
    getPlayerStats: vi.fn(async ({ playerSummary: summary }) => ({
      ...summary,
      class: summary.class || { name: 'Druid', class_levels: [] },
      race: {},
      immunities: [],
      resistances: summary.resistances || [],
      automation: summary.automation || { passives: [] },
      level: 20,
    })),
  },
}))

vi.mock('../character/race-rules/index.js', () => ({
  rules5e: {
    getRace: vi.fn(() => ({ name: 'Human' })),
    getImmunities: vi.fn(() => []),
    getResistances: vi.fn(() => []),
    getSenses: vi.fn(() => []),
  },
  rules2024: {
    getRace: vi.fn(() => ({ name: 'Human' })),
    getImmunities: vi.fn(() => []),
    getResistances: vi.fn(() => []),
    getSenses: vi.fn(() => []),
  },
}))

// Mirrors the real getClass contract: ALWAYS an object, never null — which is
// exactly why the factory :158 null guard is unreachable (see header).
vi.mock('../character/classRules.js', () => ({
  default: {
    getClass: vi.fn((_allClasses, playerSummary) => ({ ...(playerSummary?.class || {}) })),
  },
}))

vi.mock('../character/classRules2024.js', () => ({
  default: {
    getClass: vi.fn((_allClasses, playerSummary) => ({ ...(playerSummary?.class || {}) })),
  },
}))

vi.mock('./trackedResources.js', () => ({
  computeTrackedResources: vi.fn(() => ({})),
}))

vi.mock('../automation/common/choiceStorage.js', () => ({
  getChosenRuntimeValue: vi.fn(() => null),
}))

// Production-shape reader: keyed characterKey only, null for a missing key
// (useRuntimeState.js:141-154 is arity-2 — the factory's threaded campaignName
// third arg is recorded in the call census but cannot scope resolution until
// #1520). The pre-fix triple-route mock claimed a campaign-scoped read
// production cannot honor; retired per #1348.
const runtimeStore = new Map()
const LAND_STORE_KEY = 'Wild_Sage_Druid:_circleOfTheLandType'
vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn((name, key) => runtimeStore.get(`${name}:${key}`) ?? null),
}))

// Byte-exact Nature's Ward automation envelope from public/data/2024/classes.json
// (:3946-3958; 5e mirror at public/data/classes.json:5377-5389).
const NATURES_WARD_PASSIVE = {
  type: 'land_resistance',
  conditionImmunity: 'poisoned',
  landMappings: { arid: 'Fire', polar: 'Cold', temperate: 'Lightning', tropical: 'Poison' },
  casting_time: 'passive',
}

const druidSummary = () => ({
  name: 'Wild_Sage_Druid',
  campaignName: 'test-campaign',
  rules: '2024',
  resistances: [],
  class: { name: 'Druid', major: { name: 'Circle of the Land' }, subclass: { name: 'Circle of the Land' } },
  automation: { passives: [NATURES_WARD_PASSIVE] },
})

const callFactory = (playerSummary) => rulesFactory.getPlayerStats({
  allClasses: [], allEquipment: [], allMagicItems: [], allRaces: [], allSpells: {}, playerSummary,
})

const armLand = (landByte) => runtimeStore.set(LAND_STORE_KEY, landByte)

describe('rulesFactory Nature\u2019s Ward land resistance (CLA-237)', () => {
  beforeEach(() => {
    runtimeStore.clear()
    vi.clearAllMocks()
  })

  it('resolves the merged resistance from the runtime land byte, exactly once, with the threaded campaignName arg-shape, and flips live', async () => {
    armLand('Temperate')
    const result = await callFactory(druidSummary())
    expect(result.resistances).toEqual(['Lightning'])
    expect(result.immunities).toEqual(['poisoned'])
    // Single land lookup, raw characterKey first arg; campaignName threaded as
    // channel vocabulary (fix#153) — the census falsifies an arg drop/reorder.
    expect(getRuntimeValue.mock.calls).toEqual([['Wild_Sage_Druid', '_circleOfTheLandType', 'test-campaign']])

    armLand('Arid')
    const flipped = await callFactory(druidSummary())
    expect(flipped.resistances).toEqual(['Fire'])
  })

  it('runtime land byte beats class JSON type when both are set and disagree', async () => {
    const summary = druidSummary()
    summary.class.major.type = 'temperate'
    summary.class.subclass.type = 'temperate'
    armLand('Arid') // class JSON still says 'temperate'
    const override = await callFactory(summary)
    expect(override.resistances).toEqual(['Fire'])
  })

  it('grants poisoned immunity independently of land type and maps no resistance for an unset land', async () => {
    const result = await callFactory(druidSummary())
    // :164 falsifier: an unmapped empty land yields [] — never [undefined].
    expect(result.resistances).toEqual([])
    expect(result.immunities).toEqual(['poisoned'])
  })
})