// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-23
// S293 regression: race-grant free-cast long-rest re-arm (re-arm policy lane —
// consumption lives in spellPreparationService.raceGrantFreeCast.test.js). For
// every book-stated usage spec on a character's race faces (2024 lineage
// automation.options `levelNSpellFreeCast` / 5e traits' `spells` free_cast
// rows), the per-spell latch `_<Feature>_<Spell>_freeCastCount` re-arms to
// null (= fresh/available) at long rest — "you regain the ability to cast it in
// that way when you finish a Long Rest" (restRules-longRest.js
// resetRaceGrantFreeCastCounters; mirrors the verified CLA-252/CLA-308 reset
// shape). NOT subsumed by the cla130 LONG_REST_RESOURCES disk union: these
// per-spell keys are dynamic and emitted solely by the race-grant branch.
// Characters without a race-grant spell face never write these keys, even when
// sibling free-cast features are present.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { readFileSync } from 'fs'
import { resolve } from 'path'
import { applyLongRest } from './restRules.js'

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    deleteRuntimeKey: vi.fn(),
  getRuntimeValue: vi.fn(() => undefined),
  setRuntimeBatch: vi.fn(),
  setRuntimeValue: vi.fn(),
  getAllStoreKeys: vi.fn(() => []),
}))

vi.mock('../../../services/dice/diceRoller.js', () => ({
  rollD20: vi.fn(() => 10),
}))

vi.mock('./expirations.js', () => ({
  clearAllExpirationEffects: vi.fn(),
}))

vi.mock('../../combat/conditions/exhaustionRules.js', () => ({
  getLevelAfterLongRest: vi.fn((level) => Math.max(0, level - 1)),
}))

vi.mock('../../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve({})),
}))

vi.mock('../../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => null),
  setCombatSummaryCache: vi.fn(),
}))

vi.mock('../../../services/combat/concentration/concentrationService.js', () => ({
  clearAllConcentrations: vi.fn(),
}))

vi.mock('../../../services/automation/handlers/class-warlock/celestialResilienceHandler.js', () => ({
  grantCelestialResilience: vi.fn(() => null),
  // automation/index.js imports handle + confirm/skip statically — mock full surface
  handle: vi.fn(() => null),
  confirmCelestialResilience: vi.fn(() => null),
  skipCelestialResilience: vi.fn(() => null),
}))

vi.mock('../../../services/automation/handlers/buffs/tempHpService.js', () => ({
  setTempHp: vi.fn((name, amount) => amount),
}))

vi.mock('../features/invisibilityService.js', () => ({
  endInvisibility: vi.fn(),
  endGreaterInvisibility: vi.fn(),
}))

vi.mock('../../../services/ui/storage.js', () => ({
  default: { set: vi.fn() },
}))

import { setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js'

const CAMPAIGN = 'test-campaign'
const CHAR = 'RaceGrantHero'

// ---- disk bytes (drift-throw if the rows move) -------------------------------------
const races2024 = JSON.parse(readFileSync(resolve(process.cwd(), 'public/data/2024/races.json'), 'utf8'))
const races5e = JSON.parse(readFileSync(resolve(process.cwd(), 'public/data/races.json'), 'utf8'))

const elfTrait2024 = races2024.find(r => r.name === 'Elf').traits.find(t => t.automation?.type === 'elfish_lineage')
const gnomeTrait2024 = races2024.find(r => r.name === 'Gnome').traits.find(t => t.automation?.type === 'gnomish_lineage')
const tieflingTrait5e = races5e.find(r => r.name === 'Tiefling').traits.find(t => t.name === 'Infernal Legacy')
if (!elfTrait2024 || !gnomeTrait2024 || !tieflingTrait5e) {
  throw new Error('disk drift: race-grant spell faces absent — re-read races.json')
}

function makeStats(overrides = {}) {
  return {
    name: CHAR,
    hitPoints: 100,
    level: 17,
    proficiency: 6,
    abilities: [{ name: 'Charisma', bonus: 4 }],
    automation: { passives: [] },
    ...overrides,
  }
}

function raceLatchWrites() {
  return setRuntimeValue.mock.calls
    .filter(call => /_(Elfish_Lineage|Gnomish_Lineage|Infernal_Legacy|Drow_Magic|Merge_With_Stone|Fiendish_legacy|Fiendish_Legacy)_/.test(String(call[1])))
    .map(call => [call[0], call[1], call[2], call[3], call[4]])
    .sort((a, b) => a[1].localeCompare(b[1]))
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('applyLongRest — S293 race-grant free-cast re-arm', () => {
  it('2024 Drow: re-arms exactly one null per-spell latch per ladder grant, skipSync=true', async () => {
    const stats = makeStats({
      race: { name: 'Elf', subrace: { name: 'Drow' } },
      automation: {
        passives: [],
        specialActions: [{ type: 'elfish_lineage', name: 'Elfish Lineage', options: elfTrait2024.automation.options }],
      },
    })
    await applyLongRest(stats, CAMPAIGN)
    const expected = [
      [CHAR, '_Elfish_Lineage_Faerie_Fire_freeCastCount', null, CAMPAIGN, true],
      [CHAR, '_Elfish_Lineage_Darkness_freeCastCount', null, CAMPAIGN, true],
    ].sort((a, b) => a[1].localeCompare(b[1]))
    // Full-set equality: pins key spelling, null (not 0), campaign + skipSync
    // contract args, one write per spell, and no surplus race writes.
    expect(raceLatchWrites()).toEqual(expected)
  })

  it('2024 Forest Gnome: the PB/LR Speak with Animals latch re-arms too', async () => {
    const stats = makeStats({
      race: { name: 'Gnome', subrace: { name: 'Forest Gnome' } },
      automation: {
        passives: [],
        specialActions: [{ type: 'gnomish_lineage', name: 'Gnomish Lineage', options: gnomeTrait2024.automation.options }],
      },
    })
    await applyLongRest(stats, CAMPAIGN)
    expect(raceLatchWrites()).toEqual([
      [CHAR, '_Gnomish_Lineage_Speak_with_Animals_freeCastCount', null, CAMPAIGN, true],
    ])
  })

  it('5e Tiefling: the race traits free_cast rows re-arm through the same leg', async () => {
    const stats = makeStats({
      race: { name: 'Tiefling', traits: races5e.find(r => r.name === 'Tiefling').traits },
    })
    await applyLongRest(stats, CAMPAIGN)
    expect(raceLatchWrites()).toEqual([
      [CHAR, '_Infernal_Legacy_Darkness_freeCastCount', null, CAMPAIGN, true],
      [CHAR, '_Infernal_Legacy_Hellish_Rebuke_freeCastCount', null, CAMPAIGN, true],
    ].sort((a, b) => a[1].localeCompare(b[1])))
  })

  it('writes no race-grant keys for non-holders, even with sibling per-spell free-cast features present', async () => {
    // Bait fixture: the CLA-308 shadow_arts passive exercises the ADJACENT branch
    // of resetPerSpellFreeCastCounters — proving the race re-arm is gated on the
    // race faces specifically, not on free casts existing.
    const stats = makeStats({
      automation: {
        passives: [{
          type: 'shadow_arts',
          name: 'Shadow Arts',
          effect: 'shadow_arts',
          freeCastSpells: ['Darkness'],
          usesMax: 1,
          recharge: 'long_rest',
          saveAbility: 'WIS',
        }],
      },
    })
    await applyLongRest(stats, CAMPAIGN)
    // Bait validity: the adjacent branch fired — so the zero-race assertion below
    // cannot pass vacuously off a silently-broken fixture.
    expect(setRuntimeValue.mock.calls.map(call => String(call[1]))).toContain(
      '_Shadow_Arts_Darkness_freeCastCount',
    )
    expect(raceLatchWrites()).toHaveLength(0)
  })
})