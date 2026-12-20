// @maintained-by-ai 2026-12-12
// CLA-145: Font of Inspiration SHORT-rest re-arm lane (restRules-shortRest.js).
// Mechanism: disk canon (2024 classes.json Bard lv5) says "regain all expended
// uses ... when you finish a Short or Long Rest". 'bardicInspirationUses' is NOT
// in SHORT_REST_RESOURCES, so the short-rest re-arm is a gated-special:
// addFontOfInspirationUpdates runs OUTSIDE the skipAutoRecovery gate and writes
// the numeric CHA max into the same atomic batch ShortRestModal (skipAutoRecovery:
// true) relies on (the CLA-145 bug: modal logged "Resources restored" with no
// write). The honest label rides the return flag — fontOfInspirationRestored is
// true only when a below-max numeric pool was actually restored, never on the
// passive's presence or the null-key pin. LR contrast: LR DOES re-arm, but via
// the generic LONG_REST_RESOURCES null-reset lane (restRules-longRest.test.js
// null-fan-out proof), not this adder. Consume side (slot->use conversion) is
// owned by fontOfInspirationHandler.test.js; the BELOW-MAX restore in both
// lanes (stored 0 -> CHA max, restored:true) and the skipAutoRecovery gate
// boundary are owned by the restRules-shortRest.test.js crown it.each — this
// file keeps only the honest-label boundaries (at max / unset key), the
// non-holder bait, the disk canon, and the W1(a) minimum-1 floor face (owner
// ruling SESSION 20: a CHA≤10 holder re-seeds the FLOORED 1, never the raw
// 0/-1 — the same un-floored read the B3-2 seed floor and the disk rows'
// "CHA modifier_min_1" migration fix; both landed together).
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { applyShortRest } from './restRules.js'
import { SHORT_REST_RESOURCES, LONG_REST_RESOURCES } from './restRules-constants.js'

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    deleteRuntimeKey: vi.fn(),
  getRuntimeValue: vi.fn(() => undefined),
  setRuntimeBatch: vi.fn(),
  setRuntimeValue: vi.fn(),
  getAllStoreKeys: vi.fn(() => []),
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

vi.mock('../features/invisibilityService.js', () => ({
  endInvisibility: vi.fn(),
  endGreaterInvisibility: vi.fn(),
}))

vi.mock('../../../services/ui/storage.js', () => ({
  default: { set: vi.fn() },
}))

import { getRuntimeValue, setRuntimeBatch } from '../../../hooks/runtime/useRuntimeState.js'

const CAMPAIGN = 'test-campaign'
const BARD = 'HeroesFeastBard'

function makeBard(overrides = {}) {
  return {
    name: BARD,
    hitPoints: 163,
    level: 20,
    proficiency: 6,
    rules: '2024',
    class: { name: 'Bard', hit_point_die: 'd8', major: { name: 'College of Glamour' } },
    abilities: [{ name: 'Charisma', bonus: 5 }],
    automation: { passives: [{ type: 'font_of_inspiration' }] },
    ...overrides,
  }
}

function getBatchUpdates() {
  expect(setRuntimeBatch).toHaveBeenCalledTimes(1)
  return vi.mocked(setRuntimeBatch).mock.calls[0][1]
}

function stubRuntime(returns) {
  vi.mocked(getRuntimeValue).mockImplementation((_name, key) => {
    if (key in returns) return returns[key]
    return undefined
  })
}

describe('CLA-145 applyShortRest — Font of Inspiration restore lane', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    stubRuntime({})
  })

  it('disk canon: Bard lv5 feature drives the counter, and the SR lane is a gated-special', () => {
    const classes = JSON.parse(readFileSync(resolve(process.cwd(), 'public/data/2024/classes.json'), 'utf8'))
    const bard = classes.find(c => c.name === 'Bard')
    const font = (bard?.class_levels || [])
      .flatMap(lv => lv.features || [])
      .find(f => f?.automation?.type === 'font_of_inspiration')

    expect(font?.name).toBe('Font of Inspiration')
    expect(font?.level).toBe(5)
    expect(font?.description).toMatch(/Short or Long Rest/i)

    // The key is NOT in the generic short-rest batch — addFontOfInspirationUpdates
    // is the ONLY short-rest path for this counter, and it must stay ungated.
    expect(SHORT_REST_RESOURCES).not.toContain('bardicInspirationUses')
    // LR contrast: the long rest DOES re-arm, via the generic null-reset lane.
    expect(LONG_REST_RESOURCES).toContain('bardicInspirationUses')
  })

  // Below-max restore (0 or mid-pool -> CHA max, restored:true) in BOTH lanes is
  // asserted by the restRules-shortRest.test.js crown it.each — not re-run here.
  // These are the two NO-RESTORE boundaries of the honest label: the write must
  // stay absent (at max) or fabricate nothing claimed as restored (unset key).
  it.each([
    ['already at max writes nothing and reports nothing', 5, undefined, false],
    ['unset key pins CHA max but nothing was expended to restore', undefined, 5, false],
  ])('modal lane (skipAutoRecovery:true): %s', async (_desc, storedBI, wantWrite, wantRestored) => {
    stubRuntime({ bardicInspirationUses: storedBI })
    const result = await applyShortRest(makeBard(), CAMPAIGN, { skipAutoRecovery: true })

    // Restore must ride the ONE atomic batch, alongside the HP write.
    const updates = getBatchUpdates()
    expect(setRuntimeBatch).toHaveBeenCalledWith(BARD, expect.objectContaining({ currentHitPoints: 163 }), CAMPAIGN)
    expect(updates.bardicInspirationUses).toBe(wantWrite)
    // Honest label: true only when a below-max pool was actually restored.
    expect(result.fontOfInspirationRestored).toBe(wantRestored)
  })

  it('branch bait: a Bard WITHOUT the passive keeps its spent pool (SR is not a RAW BI reset)', async () => {
    stubRuntime({ bardicInspirationUses: 1 })
    const nonHolder = makeBard({ automation: { passives: [] } })
    const result = await applyShortRest(nonHolder, CAMPAIGN, { skipAutoRecovery: true })

    // Batch still lands (absence of the key is meaningful, not a missing write).
    const updates = getBatchUpdates()
    expect(updates.currentHitPoints).toBe(163)
    expect(updates.bardicInspirationUses).toBeUndefined()
    expect(result.fontOfInspirationRestored).toBe(false)
  })

  // W1(a) minimum-1 floor (owner ruling SESSION 20 — the B3-2 family): BI's
  // max is "Charisma modifier (minimum of once)" (both rulesets). A CHA≤10
  // holder with the passive re-seeds the FLOORED 1 — the pre-floor raw max
  // (0 / -1) left the spent pool stuck (0 < -1 is false → no write) and,
  // post-B3-2, the grant lane refused exhausted after the rest instead of
  // RAW's "minimum of once". The honest label rides the floored write.
  it.each([
    ['CHA 10 (bonus 0)', 0],
    ['CHA 8 (bonus -1)', -1],
  ])('%s + Font of Inspiration: the short rest re-seeds the floored 1-use budget (restored:true)', async (_desc, chaBonus) => {
    stubRuntime({ bardicInspirationUses: 0 })
    const result = await applyShortRest(makeBard({ abilities: [{ name: 'Charisma', bonus: chaBonus }] }), CAMPAIGN, { skipAutoRecovery: true })

    const updates = getBatchUpdates()
    expect(updates.bardicInspirationUses).toBe(1)
    expect(result.fontOfInspirationRestored).toBe(true)
  })

  it('CHA 8 (bonus -1) at the floored max (1) writes nothing — the at-max boundary holds with the floor', async () => {
    stubRuntime({ bardicInspirationUses: 1 })
    const result = await applyShortRest(makeBard({ abilities: [{ name: 'Charisma', bonus: -1 }] }), CAMPAIGN, { skipAutoRecovery: true })

    const updates = getBatchUpdates()
    expect(updates.bardicInspirationUses).toBeUndefined()
    expect(result.fontOfInspirationRestored).toBe(false)
  })
})
