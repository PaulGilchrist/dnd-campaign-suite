// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// FT-046: Inspiring Leader (Bolstering Performance) once-per-rest latch re-arm seam
// (restRules-shortRest.js). Mechanism: UNGATED generic null-latch — the key rides
// SHORT_REST_NULL_FLAG_KEYS, applied by addShortRestFlagResets at the UNCONDITIONAL
// call site (:535), OUTSIDE the skipAutoRecovery gate (:503, which guards only
// Arcane Recovery — gate discipline itself is pinned by restRules-shortRest.test.js).
// The modal face is the one pinned here (the lane ShortRestModal actually uses); the
// plain lane executes the identical unconditional call site, so a second run adds
// nothing (CLA-226 twin precedent, cla226-memorize-spell.test.js:14-15). This lane
// run is the ONLY registration proof for the key: SHORT_REST_NULL_FLAG_KEYS is not
// exported and no test iterates it (the sibling crown loop covers SHORT_REST_RESOURCES,
// a disjoint list). Disk canon (2024 feats.json): "When you finish a Short or Long
// Rest..." — LONG_REST_RESOURCES covers the LR superset (CLA-130 rule: a latch
// missing from every reset list dies permanently). The consume side — handle()
// refuse-while-latched and confirmBolsteringPerformance stamping
// { inspiringLeaderUsedSinceRest: true, tempHp? } — is owned by
// tempHpBuffHandler.multiTargetAlly.test.js and is not re-run here.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { applyShortRest } from './restRules.js'
import { LONG_REST_RESOURCES } from './restRules-constants.js'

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
const LATCH = 'inspiringLeaderUsedSinceRest'

// The null fan-out is UNCONDITIONAL (SHORT_REST_NULL_FLAG_KEYS) — applyShortRest
// never probes for the feature, so no temp_hp_buff automation entry is needed on
// the fixture; a bare bard exercises the exact lane a holder's does (CLA-226
// twin precedent).
function makeBard() {
  return { name: BARD, hitPoints: 158, class: { name: 'Bard' } }
}

describe('FT-046 applyShortRest — Inspiring Leader latch re-arm', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(getRuntimeValue).mockImplementation(() => undefined)
  })

  it('disk canon: 2024 feats.json Bolstering Performance is once per Short or Long Rest, and LONG_REST_RESOURCES covers the LR superset', () => {
    const feats = JSON.parse(readFileSync(resolve(process.cwd(), 'public/data/2024/feats.json'), 'utf8'))
    const feat = (Array.isArray(feats) ? feats : feats.feats || []).find(f => f?.name === 'Inspiring Leader')
    const benefit = (feat?.benefits || []).find(b => b?.name === 'Bolstering Performance')

    // The rest clause on disk is what makes null re-arm on EVERY rest the correct
    // registration — if the text narrows (e.g. to long rest only), this pin forces
    // the SHORT_REST_NULL_FLAG_KEYS lane to be re-adjudicated. The automation type
    // is the chain link: temp_hp_buff is the handler family that STAMPS the latch
    // this file proves rest re-arms.
    expect(benefit?.description).toMatch(/finish a Short or Long Rest/i)
    expect(benefit?.automation?.type).toBe('temp_hp_buff')

    // LR superset (CLA-130 family rule: a latch missing from every reset list dies
    // permanently). The SR re-arm is the null-flag batch lane pinned below.
    expect(LONG_REST_RESOURCES).toContain(LATCH)
  })

  it('re-arm is ungated: the modal lane (skipAutoRecovery:true) nulls the latch in the ONE atomic batch without retracting the granted temp HP', async () => {
    await applyShortRest(makeBard(), CAMPAIGN, { skipAutoRecovery: true })

    // One atomic write carrying both the HP update and the latch null —
    // re-posting via a second batch would SSE-echo against itself.
    expect(setRuntimeBatch).toHaveBeenCalledTimes(1)
    expect(setRuntimeBatch).toHaveBeenCalledWith(
      BARD,
      expect.objectContaining({ currentHitPoints: 158, [LATCH]: null }),
      CAMPAIGN,
    )
    // Branch bait: the rest rolls the latch back, NEVER the benefit it granted —
    // confirmBolsteringPerformance's self-grant lives on tempHp (replace-if-larger),
    // and adding it to the null-flag lane would silently wipe inspired temp HP at
    // every short rest. (This bard carries no Celestial subclass, so the only
    // tempHp writer in applyShortRest is inert here.)
    expect(vi.mocked(setRuntimeBatch).mock.calls[0][1]).not.toHaveProperty('tempHp')
  })
})
