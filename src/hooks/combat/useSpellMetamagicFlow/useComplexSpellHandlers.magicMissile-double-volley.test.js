// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 03:00:14
// A4 double-volley claim pins (fixpass#518, SESSION-20 latch triage CLASS-A):
// handleMagicMissileConfirm awaits prepareSpellCast (slot payment + cast prep)
// with the pending STILL ARMED — pre-fix, a second confirm inside that window
// re-entered and paid/ran a SECOND volley. The sibling entry-clear shape is
// infeasible on this lane — the SP-005 refusal transport keeps pending armed
// across a refused press (magicMissile-unpaid.test.js pins that release leg) —
// so the host carries the #507 claim-seam idiom instead: the pending object is
// claimed SYNCHRONOUSLY before the first await, identity-keyed (a fresh arm is
// never blocked), released on throw (the #510–#512 law — a reject releases,
// never wedges the retry lane) and HELD on commit/dismiss, because cfClearPending
// is a React state update and the held claim is the only guard across the
// post-commit flush window. The modal-side committed latch
// (MagicMissileTargetPopup.test.jsx) is the UI face of the same law.
import { renderHook, act } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { useComplexSpellHandlers } from './useComplexSpellHandlers.js'
import { prepareSpellCast } from '../../../services/rules/spells/spellPreparationService.js'

const CAMPAIGN = 'test-campaign'
const CASTER = 'DivinationWizard'
const TARGET = 'FeyRanger'

vi.mock('../../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}))

vi.mock('../useConfirmableFlow.js', () => ({
  rollbackSpellSlot: vi.fn(),
  // The MM lane owns its own SP-005 leaf (resolveUnpaidMagicMissileRefusal is
  // local to useComplexSpellHandlers); the shared leaves stay inert doubles so
  // this file loads light (magicMissile-unpaid.test.js precedent).
  resolveUnpaidConfirmRefusal: vi.fn(() => null),
  addUnpaidCastRefusalRow: vi.fn(),
}))

// Controlled payment double (the useAreaEffectHandlers.slot-payment.test.js
// mock shape): slotConsumed:true commits — no SP-005 refusal on this lane.
vi.mock('../../../services/rules/spells/spellPreparationService.js', () => ({
  prepareSpellCast: vi.fn(() => Promise.resolve({
    modifiedSpell: { name: 'Magic Missile', level: 1 },
    metaCtx: { slotConsumed: true },
  })),
  isFreeCastAuthorized: vi.fn(() => false),
}))

// Lane-foreign feature services mocked so this file loads light — the MM
// confirm only touches logService + spellPreparationService.
vi.mock('../../../services/automation/handlers/spells/animalShapesService.js', () => ({ applyAnimalShapes: vi.fn() }))
vi.mock('../../../services/automation/handlers/spells/truePolymorphService.js', () => ({ applyTruePolymorph: vi.fn() }))

function makePending() {
  return {
    spell: {
      index: 'magic-missile',
      name: 'Magic Missile',
      level: 1,
      school: 'Evocation',
      duration: 'Instantaneous',
      concentration: false,
      casting_time: '1 action',
      range: '120 feet',
      components: ['V', 'S'],
    },
    spellName: 'Magic Missile',
    spellLevel: 1,
    castingTime: '1 action',
    range: '120 feet',
    creatureTargets: [TARGET],
    totalMissiles: 3,
  }
}

// The production flush-window double: getPending keeps reporting the SAME
// pending object (cfClearPending is a state update — the real store flips only
// after React re-renders). rearm() swaps in a FRESH pending object the way
// the gate arms the next cast.
function renderMM() {
  let pending = makePending()
  const cfClearPending = vi.fn()
  const getPending = (type) => (type === 'magicMissile' ? pending : null)
  const onExecute = vi.fn()
  const { result } = renderHook(() =>
    useComplexSpellHandlers({
      createConfirmHandler: () => vi.fn(),
      playerStats: {
        name: CASTER,
        class: { name: 'Wizard' },
        level: 20,
        spellAbilities: { spell_slots_level_1: 4 },
      },
      campaignName: CAMPAIGN,
      cfClearPending,
      getPending,
      cfSetPending: vi.fn(),
      setPopupHtml: vi.fn(),
      onExecute,
    })
  )
  return { result, onExecute, cfClearPending, rearm: () => { pending = makePending() } }
}

describe('MM dart-confirm — A4 double-volley claim (fixpass#518)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('same-tick double confirm during the payment await: the second volley is blocked — one payment, one execution', async () => {
    const { result, onExecute, cfClearPending } = renderMM()

    await act(async () => {
      // Both presses dispatch before the first one's payment await resolves —
      // the button-mash face. The claim (set synchronously before the await)
      // is the only guard in this window: without it the second press re-
      // enters and pays/executes a SECOND volley.
      await Promise.all([
        result.current.handleMagicMissileConfirm({ distribution: { [TARGET]: 3 } }),
        result.current.handleMagicMissileConfirm({ distribution: { [TARGET]: 3 } }),
      ])
    })

    expect(prepareSpellCast).toHaveBeenCalledTimes(1)
    expect(onExecute).toHaveBeenCalledTimes(1)
    expect(cfClearPending).toHaveBeenCalledTimes(1)
    expect(cfClearPending).toHaveBeenCalledWith('magicMissile')
  })

  it('post-commit flush window: the held claim blocks a same-tick re-press even while getPending still reports the pending armed', async () => {
    const { result, onExecute, cfClearPending } = renderMM()

    await act(async () => {
      await result.current.handleMagicMissileConfirm({ distribution: { [TARGET]: 3 } })
      // The double's getPending NEVER goes null (production: cfClearPending is
      // a React state update — the flush lands after this tick). The commit
      // path HOLDS the claim, so this second press is still a pure no-op —
      // it must not re-clear either (the early return runs before any work).
      await result.current.handleMagicMissileConfirm({ distribution: { [TARGET]: 3 } })
    })

    expect(prepareSpellCast).toHaveBeenCalledTimes(1)
    expect(onExecute).toHaveBeenCalledTimes(1)
    expect(cfClearPending).toHaveBeenCalledTimes(1)
  })

  it('the next cast arms a FRESH pending: the held claim never blocks a new volley (identity-keyed, not a boolean)', async () => {
    const { result, onExecute, rearm } = renderMM()

    await act(async () => {
      await result.current.handleMagicMissileConfirm({ distribution: { [TARGET]: 3 } })
    })
    expect(onExecute).toHaveBeenCalledTimes(1)

    // The gate re-arms a NEW pending object for the next cast.
    rearm()
    await act(async () => {
      await result.current.handleMagicMissileConfirm({ distribution: { [TARGET]: 3 } })
    })

    expect(prepareSpellCast).toHaveBeenCalledTimes(2)
    expect(onExecute).toHaveBeenCalledTimes(2)
  })

  it('throw releases the claim and re-throws: the retry lane re-enters and pays + executes', async () => {
    const { result, onExecute, cfClearPending } = renderMM()
    prepareSpellCast.mockRejectedValueOnce(new Error('payment exploded'))

    await act(async () => {
      await expect(result.current.handleMagicMissileConfirm({ distribution: { [TARGET]: 3 } }))
        .rejects.toThrow('payment exploded')
    })
    expect(onExecute).not.toHaveBeenCalled()
    expect(cfClearPending).not.toHaveBeenCalled()

    // The claim RELEASED on the throw (re-thrown for the caller's catch):
    // pending stayed armed, so the retry press passes the guard again and the
    // committed volley runs (default paid double).
    await act(async () => {
      await result.current.handleMagicMissileConfirm({ distribution: { [TARGET]: 3 } })
    })

    expect(prepareSpellCast).toHaveBeenCalledTimes(2)
    expect(onExecute).toHaveBeenCalledTimes(1)
    expect(cfClearPending).toHaveBeenCalledTimes(1)
  })
})