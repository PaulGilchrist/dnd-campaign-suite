// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// CLA-226: Memorize Spell once-per-Short-Rest latch re-arm seam (restRules-shortRest.js).
// Mechanism: generic null-latch (not a gated-special). Disk canon (2024 classes.json
// Wizard lv5): "Whenever you finish a Short Rest ... replace one ... prepared ... spell
// ... with another ... from the book." The swap side — stamping
// { preparedSpells: newPrepared, memorizeSpellUsedSinceRest: true } — is owned by
// ShortRestModal.memorizeSwap.test.jsx and is not re-run here. This lane pins the
// REST side only: SHORT_REST_NULL_FLAG_KEYS nulls the latch UNGATED inside
// applyShortRest's single atomic setRuntimeBatch — addShortRestFlagResets runs
// OUTSIDE the skipAutoRecovery gate (which guards only Arcane Recovery, pinned by
// restRules-shortRest.test.js) — and LONG_REST_RESOURCES membership covers the long
// rest, so the feature re-arms only when a rest actually finishes. The batch must
// NOT carry preparedSpells: a short rest rolls the latch back, never the swapped
// list. The plain (non-modal) lane executes the same unconditional call site, so
// the modal face — the lane ShortRestModal actually uses — is the one pinned here.
// Generic batch faces live in restRules-shortRest.test.js; prepared-list mechanics
// in the spellPreparationService lanes — cited, not duplicated.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import classes2024 from '../../../../public/data/2024/classes.json' with { type: 'json' }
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
const WIZARD = 'DivinationWizard'
const LATCH = 'memorizeSpellUsedSinceRest'

// The null fan-out is UNCONDITIONAL (SHORT_REST_NULL_FLAG_KEYS) — applyShortRest
// never probes for the feature, so no memorize_spell automation entry is needed
// on the fixture; a bare wizard exercises the exact lane a holder's does.
function makeWizard() {
  return { name: WIZARD, hitPoints: 157, class: { name: 'Wizard' } }
}

describe('CLA-226 applyShortRest — Memorize Spell latch re-arm', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(getRuntimeValue).mockImplementation(() => undefined)
  })

  it('canon: 2024 classes.json grants Memorize Spell at Wizard lv5 (Short Rest prepared-swap), and the LR reset list carries the latch', () => {
    const wizard = classes2024.find(c => c.name === 'Wizard')
    const feature = (wizard?.class_levels || [])
      .flatMap(lv => lv.features || [])
      .find(f => f?.automation?.type === 'memorize_spell')

    // Data anchor: the disk row keeps the CLA-226 shape — if the text narrows
    // (e.g. to long rest only) or the feature moves, this pin forces the
    // SHORT_REST_NULL_FLAG_KEYS lane to be re-adjudicated.
    expect(feature?.name).toBe('Memorize Spell')
    expect(feature?.level).toBe(5)
    expect(feature?.description).toMatch(/finish a Short Rest/i)
    expect(feature?.description).toMatch(/prepared/i)

    // LR superset (CLA-130 rule: a latch missing from every reset list dies
    // permanently). restRules-longRest.test.js proves every REGISTERED
    // LONG_REST_RESOURCES key nulls in the LR batch by iterating the live
    // list — this membership line is the only guard between the two.
    expect(LONG_REST_RESOURCES).toContain(LATCH)
  })

  it('re-arm is ungated: the modal lane (skipAutoRecovery:true) nulls the latch in the ONE atomic batch without touching the swapped list', async () => {
    await applyShortRest(makeWizard(), CAMPAIGN, { skipAutoRecovery: true })

    // One atomic write carrying both the HP update and the latch null —
    // re-posting via a second batch would SSE-echo against itself.
    expect(setRuntimeBatch).toHaveBeenCalledTimes(1)
    expect(setRuntimeBatch).toHaveBeenCalledWith(
      WIZARD,
      expect.objectContaining({ currentHitPoints: 157, [LATCH]: null }),
      CAMPAIGN,
    )
    // Branch bait: the rest rolls back the latch, NEVER the prepared list the
    // swap wrote — adding preparedSpells to the null-flag lane would silently
    // undo every Memorize Spell swap.
    expect(vi.mocked(setRuntimeBatch).mock.calls[0][1]).not.toHaveProperty('preparedSpells')
  })
})