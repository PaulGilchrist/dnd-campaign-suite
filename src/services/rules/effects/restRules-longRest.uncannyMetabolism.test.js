// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// CLA-372 lane — SOLE OWNER of the uncannyMetabolismUsed latch rest-boundary
// contract. Verified subsumption: the key is absent from LONG_REST_RESOURCES
// and every short-rest reset list (the distinct `uncannyMetabolismUses`
// tracked resource lives in the trackedResources tests), so the base lane's
// full-set batch proof in restRules-longRest.test.js does not cover it, and
// no sibling rest test names the key. Consumers: initiativeHandler.js
// handleUncannyMetabolism stamps `true` and refuses while `=== true`;
// useInitiativeEffects.js recoverPerfectFocus reads `=== true`. The
// initiative-seam no-clear leg lives with the CLA-372 comment in
// initiativeProcessing.js — initiative-lane tests own that seam (not
// re-mocked here, no over-mocking).
// Contract faces, each pinned once:
//   1. Long Rest re-arms the latch with exactly ONE standalone write,
//      byte-exact `false` + skipSync=true (the resetFlags row `['uncannyMetabolismUsed', false]`
//      in the Psionic Strike block of restRules-longRest.js; resetFlags writes
//      skipSync=true).
//   2. Short Rest must NOT re-arm it (once-per-LONG-rest): no standalone
//      write, no delete, and the latch stays out of the atomic batch — which
//      the batch would fan if the key ever joined SHORT_REST_NULL_FLAG_KEYS.
//      Discriminated non-vacuously by the adjacent live row
//      psionicStrikeUsedThisTurn that the short-rest batch DOES null.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { applyLongRest, applyShortRest } from './restRules.js'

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

import { setRuntimeValue, setRuntimeBatch, deleteRuntimeKey } from '../../../hooks/runtime/useRuntimeState.js'

const CAMPAIGN = 'test-campaign'
const NAME = 'Disciplined_Monk'
const LATCH = 'uncannyMetabolismUsed'

function makeMonkStats(overrides = {}) {
  return {
    name: NAME,
    hitPoints: 129,
    level: 18,
    proficiency: 6,
    abilities: [{ name: 'Wisdom', bonus: 4 }],
    automation: { passives: [] },
    ...overrides,
  }
}

// Arity-safe writer set: every standalone setRuntimeValue call for the latch.
function latchWrites() {
  return vi.mocked(setRuntimeValue).mock.calls.filter(c => c[0] === NAME && c[1] === LATCH)
}

beforeEach(() => {
  vi.clearAllMocks()  // clears call records; static vi.fn impls survive
})

describe('CLA-372 — uncannyMetabolismUsed once-per-Long-Rest latch', () => {
  it('long rest re-arms the latch: one byte-exact false+skipSync write', async () => {
    await applyLongRest(makeMonkStats(), CAMPAIGN)

    // Full-set equality over all latch writes: catches a dropped reset row,
    // duplicate re-arm, wrong value (null/true instead of `false`), or a lost
    // skipSync flag (SSE-echo contract — the server already holds the state).
    expect(latchWrites()).toEqual([[NAME, LATCH, false, CAMPAIGN, true]])
  })

  it('short rest does NOT re-arm the latch (once-per-LONG-rest)', async () => {
    await applyShortRest(makeMonkStats(), CAMPAIGN)

    expect(latchWrites()).toEqual([])
    // Non-vacuous bait: the short-rest batch lane ran and actively nulls the
    // adjacent psionicStrikeUsedThisTurn row (SHORT_REST_NULL_FLAG_KEYS) —
    // the latch row is deliberately absent from the same batch. Merged over
    // EVERY batch call, so a future batch split cannot smuggle the key past
    // the absence check.
    const updates = Object.assign(
      {},
      ...vi.mocked(setRuntimeBatch).mock.calls
        .filter(([name]) => name === NAME)
        .map(([, batch]) => batch),
    )
    expect(updates.psionicStrikeUsedThisTurn).toBeNull()
    expect(LATCH in updates).toBe(false)
    // The consumer reads the latch through `=== true`, so a delete would
    // silently clear the spent state too — pin the delete lane empty.
    expect(
      vi.mocked(deleteRuntimeKey).mock.calls.filter(([, key]) => key === LATCH),
      `${LATCH} must not be deleted by a Short Rest`,
    ).toHaveLength(0)
  })
})