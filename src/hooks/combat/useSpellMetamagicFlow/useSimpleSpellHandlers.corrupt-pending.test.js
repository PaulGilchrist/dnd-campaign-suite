// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 01:27:28
// useSimpleSpellHandlers corrupt-pending belt pins — S193/#1218 spellLevel
// sibling-tail census. The two faces with a retired `pending.spellLevel || 0`
// tail in this file:
//  - runRevivify's refusal refund (rollbackSpellSlot — the slot ledger), and
//  - refundGreaterRestorationNoEffects' paid-leg refund + row
//    (greaterRestoration is a FREE_CAST_SPELLS name — the refund increments
//    the free-cast resource at the fabricated level).
// Both pendings are makePending-armed (spellGates.js:370/:1085 — makePending
// validates spell.level and throws on nullish, spellGateHelpers.js:111-114),
// so the corrupt shapes below are ones no production arm site can build. The
// guard (refuseCorruptPendingSpellLevel) refuses the money leg LOUDLY; the
// unpaid-skip law's dismiss/refusal faces stay unchanged.
//
// BOTH missing forms of the field are pinned (`null` AND `undefined`): the
// belt's `== null` check must catch the common "absent" shape as well as
// `null` — an `=== null` refactor would silently re-open the laundering tail
// this belt exists to close (the useMultiTargetHandler sibling's falsifier;
// same guard family, per-file copies).
//
// Ownership map (defer to siblings):
//  - HEALTHY revivify confirm refusal (refund fires, popup shows, no cast row
//    / lastSpellCast stamp) — useSpellMetamagicFlow.revivifyRefusal.test.js.
//  - UNPAID Greater Restoration no-effects dismiss (zero refund, zero log,
//    pending cleared) — useSpellMetamagicFlow.special-paths.test.js. The
//    control test below is the PAID-leg complement: it proves the refund pair
//    is ALIVE and the belt does not over-fire on a legal level, so the two
//    absence pins here have a falsifier (without it, deleting the paid leg
//    outright would still pass them).
// Harness: the pure-factory recipe (bless-bane-sp011) — useSimpleSpellHandlers
// is a plain factory (no React hooks inside); specs' applyFns are captured via
// createConfirmHandler and handleGreaterRestorationNoEffects rides the returned
// handlers map.
import { describe, it, expect, vi, beforeEach } from 'vitest'

// Auto-mocks neutralize every heavy runner dependency imported by the hook
// (bless-bane-sp011 lane recipe).
vi.mock('../../../services/automation/index.js');
vi.mock('../../../services/rules/features/faerieFireService.js');
vi.mock('../../../services/rules/features/healService.js');
vi.mock('../../../services/rules/features/foresightService.js');
vi.mock('../../../services/rules/features/holdMonsterService.js');
vi.mock('../../../services/rules/features/charmPersonService.js');
vi.mock('../../../services/rules/features/charmMonsterService.js');
vi.mock('../../../services/rules/features/banishmentService.js');
vi.mock('../../../services/rules/features/revivifyService.js');
vi.mock('../../../services/rules/features/healingWordService.js');
vi.mock('../../../services/automation/handlers/spells/polymorphService.js');
vi.mock('../../../services/rules/features/greaterRestorationService.js');
vi.mock('../../../services/rules/features/removeCurseService.js');
vi.mock('../../../services/rules/features/regenerateService.js');
vi.mock('../../../services/rules/spells/materialComponents.js');
vi.mock('../../../services/ui/logService.js', () => ({ addEntry: vi.fn(() => Promise.resolve()) }));
vi.mock('../useConfirmableFlow.js', () => ({ rollbackSpellSlot: vi.fn() }));
vi.mock('../../runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => null),
  setRuntimeValue: vi.fn(),
}));

import { useSimpleSpellHandlers } from './useSimpleSpellHandlers.js'
import { addEntry } from '../../../services/ui/logService.js'
import { rollbackSpellSlot } from '../useConfirmableFlow.js'
import { getRuntimeValue, setRuntimeValue } from '../../runtime/useRuntimeState.js'
import { triggerRevivify } from '../../../services/rules/features/revivifyService.js'

const CAMPAIGN_NAME = 'test-campaign'
const CASTER = 'Cleric'

function setup(overrides = {}) {
  const runs = {}
  const setPopupHtml = vi.fn()
  // Aliased per the bless-bane-sp011 recipe — the factory has no React hooks
  // inside (rules-of-hooks: the name alone trips the lint rule).
  const buildHandlers = useSimpleSpellHandlers
  const handlers = buildHandlers({
    createConfirmHandler: (name, applyFn) => { runs[name] = applyFn; return vi.fn() },
    createSkipHandler: () => vi.fn(),
    playerStats: { name: CASTER },
    campaignName: CAMPAIGN_NAME,
    setPopupHtml,
    getPending: () => null,
    cfClearPending: vi.fn(),
    onExecute: vi.fn(),
    ...overrides,
  })
  return { runs, handlers, setPopupHtml }
}

// Greater Restoration paid-pending shape for the no-effects lane. The corrupt
// faces (spellLevel null/undefined) are ones no production arm site can build
// (makePending validates spell.level), so the harness injects them; the
// control passes the legal 5.
const greaterRestorationPending = (spellLevel) => ({
  spellName: 'Greater Restoration',
  spell: { name: 'Greater Restoration', level: 5, casting_time: '1 Action' },
  spellLevel,
  castingTime: '1 Action',
  range: 'Touch',
  slotConsumed: true,
})

describe('corrupt pending (no spellLevel) — S193/#1218 sibling-tail belt', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  // Both missing forms of the field: the belt's `== null` check must catch
  // `undefined` (the common "absent" shape) as well as `null` — an `=== null`
  // refactor would silently re-open the laundering tail this belt exists to
  // close. Per-row failure locality is kept by the table (vitest reports each
  // row separately).
  it.each([
    ['null', null],
    ['undefined', undefined],
  ])('runRevivify refusal refund refuses a corrupt pending (spellLevel %s) LOUDLY — zero ledger writes; the refusal itself stands', async (_label, spellLevel) => {
    const refusalPayload = { type: 'automation_info', name: 'Revivify', description: 'Goblin C is not dead.' }
    vi.mocked(triggerRevivify).mockResolvedValue({ payload: refusalPayload })
    const { runs, setPopupHtml } = setup()
    const pending = {
      spellName: 'Revivify',
      spell: { name: 'Revivify', level: 3, casting_time: '1 Action' },
      spellLevel, // ← the corrupt face (no production arm site can build this)
      castingTime: '1 Action',
      range: 'Touch',
      creatureTargets: ['Goblin C'],
    }
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

    try {
      await runs['revivify'](pending, { targetName: 'Goblin C' })

      expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining('runRevivify refund'))
      expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining('pending.spellLevel is missing'))
      // The fabricated slot credit never lands; the refund leg is the ONLY
      // refused leg — the refusal flag + popup legs are unchanged.
      expect(rollbackSpellSlot).not.toHaveBeenCalled()
      expect(pending.castRefused).toBe(true)
      expect(setPopupHtml).toHaveBeenCalledWith(refusalPayload)
    } finally {
      consoleSpy.mockRestore()
    }
  })

  it.each([
    ['null', null],
    ['undefined', undefined],
  ])('refundGreaterRestorationNoEffects paid-leg refuses a corrupt pending (spellLevel %s) LOUDLY — no refund, no row; the dismiss still runs', (_label, spellLevel) => {
    const cfClearPending = vi.fn()
    const { handlers } = setup({
      getPending: (type) => (type === 'greaterRestoration'
        ? greaterRestorationPending(spellLevel)
        : null),
      cfClearPending,
    })
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

    try {
      handlers.handleGreaterRestorationNoEffects()

      expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining('refundGreaterRestorationNoEffects'))
      expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining('pending.spellLevel is missing'))
      // No fabricated free-cast credit, no level-0 row.
      expect(setRuntimeValue).not.toHaveBeenCalled()
      expect(addEntry).not.toHaveBeenCalled()
      // The unpaid-skip law's dismiss-without-money-writes shape: the picker
      // dismiss runs BEFORE the belt; only the money leg is refused.
      expect(cfClearPending).toHaveBeenCalledWith('greaterRestoration')
    } finally {
      consoleSpy.mockRestore()
    }
  })

  // Belt over-fire control + paid-leg liveness: a HEALTHY paid pending flows
  // through `== null` and the refund pair fires — stored 2 credited back to 3
  // at the pending's OWN level 5 (no fabricated level), plus the chronicle row.
  // Without this cell the two absence pins above would still pass with the
  // paid leg deleted outright. (The UNPAID dismiss face is owned by
  // useSpellMetamagicFlow.special-paths.test.js — not duplicated here.)
  it('control: a healthy paid level-5 pending flows through the belt — refund at level 5 + row, no refusal', () => {
    vi.mocked(getRuntimeValue).mockReturnValueOnce(2)
    const cfClearPending = vi.fn()
    const { handlers } = setup({
      getPending: (type) => (type === 'greaterRestoration'
        ? greaterRestorationPending(5)
        : null),
      cfClearPending,
    })
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

    try {
      handlers.handleGreaterRestorationNoEffects()

      // The belt stays silent on a legal level; the dismiss still runs first.
      expect(consoleSpy).not.toHaveBeenCalled()
      expect(cfClearPending).toHaveBeenCalledWith('greaterRestoration')
      expect(setRuntimeValue).toHaveBeenCalledWith(CASTER, 'spell_slots_level_5', 3, CAMPAIGN_NAME)
      expect(addEntry).toHaveBeenCalledWith(CAMPAIGN_NAME, expect.objectContaining({
        type: 'spell',
        characterName: CASTER,
        spellName: 'Greater Restoration',
        spellLevel: 5,
      }))
    } finally {
      consoleSpy.mockRestore()
    }
  })
})
