// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 03:05:18
// A4 double-pay claim pins (fixpass#523, A4 family — the #518 magicMissile
// shape): handleTruePolymorphPathSelect awaits prepareSpellCast (slot payment
// + cast prep) with the pending STILL ARMED, and cfClearPending runs only
// AFTER that await — pre-fix, a second path-select inside that window re-
// entered the lane and paid/applied a SECOND cast (the applyTruePolymorph
// await after the clear re-opened the same window: the hook takes getPending /
// cfClearPending as INJECTED props, so its claim guard must be self-sufficient
// without assuming the caller's clear is instantly observable by getPending —
// post-#564 the useConfirmableFlow wiring IS ref-synchronous, but the hook's
// contract is caller-independent). Entry-clear
// is infeasible on this lane — the SP-005 refusal transport keeps pending
// armed across a refused press (truePolymorph-unpaid.test.js pins it) — so the
// host carries the #507 claim-seam idiom instead: the pending object is
// claimed SYNCHRONOUSLY before the first await, identity-keyed (a fresh arm is
// never blocked), released on refusal/throw (the #510–#512 law — a reject
// releases, never wedges the retry lane) and HELD on commit. The modal-side
// latch for TruePolymorphPathModal is the A6 central batch's face (#520) —
// this file pins the HOST leg only.
import { renderHook, act } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { useComplexSpellHandlers } from './useComplexSpellHandlers.js'
import { prepareSpellCast } from '../../../services/rules/spells/spellPreparationService.js'
import { addEntry } from '../../../services/ui/logService.js'
import { applyTruePolymorph } from '../../../services/automation/handlers/spells/truePolymorphService.js'

const CAMPAIGN = 'test-campaign'
const CASTER = 'DivinationWizard'

vi.mock('../../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}))

// Controlled payment double (the useAreaEffectHandlers.slot-payment.test.js
// mock shape): the DEFAULT resolves slotConsumed:true — no SP-005 refusal;
// the refusal/throw pins swap in one-shot outcomes inside their tests. The
// object leg consumes only metaCtx (the SP-005 fix made it READ the prepared
// result), so modifiedSpell is not needed here.
vi.mock('../../../services/rules/spells/spellPreparationService.js', () => ({
  prepareSpellCast: vi.fn(() => Promise.resolve({
    metaCtx: { slotConsumed: true },
  })),
  isFreeCastAuthorized: vi.fn(() => false),
  // The REAL useConfirmableFlow imports this alongside the two above.
  incrementFreeCastResource: vi.fn(),
}))

// The REAL shared SP-005 leaves (resolveUnpaidConfirmRefusal /
// addUnpaidCastRefusalRow) run — this lane consumes the SHARED leaf (the MM
// double-volley file mocks them inert because the MM lane owns a local
// refusal leaf): the refusal copy + true_polymorph_refused row in the
// release pin come from the shipped code, not a stub (the unpaid file's
// contract).

// Lane-foreign feature services mocked so this file loads light — the unpaid
// file's proven set for this hook + the real confirm-flow chain
// (postCastRiderService reaches the automation registry).
vi.mock('../../../services/rules/features/healingWordService.js', () => ({ triggerHealingWord: vi.fn() }))
vi.mock('../../../services/rules/features/holdMonsterService.js', () => ({ triggerHoldMonster: vi.fn() }))
vi.mock('../../../services/rules/features/charmPersonService.js', () => ({ triggerCharmPerson: vi.fn() }))
vi.mock('../../../services/rules/features/charmMonsterService.js', () => ({ triggerCharmMonster: vi.fn() }))
vi.mock('../../../services/rules/features/banishmentService.js', () => ({ triggerBanishment: vi.fn() }))
vi.mock('../../../services/rules/features/revivifyService.js', () => ({ triggerRevivify: vi.fn() }))
vi.mock('../../../services/automation/handlers/spells/polymorphService.js', () => ({ applyPolymorph: vi.fn() }))
vi.mock('../../../services/automation/handlers/spells/animalShapesService.js', () => ({ applyAnimalShapes: vi.fn() }))
vi.mock('../../../services/automation/handlers/spells/truePolymorphService.js', () => ({ applyTruePolymorph: vi.fn() }))

// Mirrors public/data/2024/spells.json True Polymorph (the unpaid file's
// fixture shape — the payment seam is ruleset-shared).
function makePending() {
  const spell = {
    index: 'true-polymorph',
    name: 'True Polymorph',
    level: 9,
    school: 'Transmutation',
    duration: 'Concentration, up to 1 hour',
    concentration: true,
    casting_time: '1 action',
    range: '30 feet',
    components: ['V', 'S', 'M'],
  }
  return {
    spell,
    spellName: spell.name,
    spellLevel: spell.level,
    castingTime: spell.casting_time,
    range: spell.range,
    creatureTargets: ['Wolf'],
    characters: [],
  }
}

// Worst-case injection-contract double: getPending keeps reporting the SAME
// pending object even after cfClearPending — the hook receives both as props,
// so its claim guard must not assume the caller's clear is instantly
// observable by getPending. rearm() swaps in a FRESH pending object the way
// the gate arms the next cast.
function renderTP() {
  let pending = makePending()
  const cfClearPending = vi.fn()
  const getPending = (type) => (type === 'truePolymorph' ? pending : null)
  const cfSetPending = vi.fn()
  const { result } = renderHook(() =>
    useComplexSpellHandlers({
      createConfirmHandler: () => vi.fn(),
      playerStats: {
        name: CASTER,
        class: { name: 'Wizard' },
        level: 20,
        spellAbilities: { spell_slots_level_9: 1 },
      },
      campaignName: CAMPAIGN,
      cfClearPending,
      getPending,
      cfSetPending,
      setPopupHtml: vi.fn(),
      onExecute: vi.fn(),
    })
  )
  return { result, cfClearPending, cfSetPending, rearm: () => { pending = makePending() } }
}

describe('TP path-select — A4 double-pay claim (fixpass#523)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('same-tick double path-select during the payment await: the second press is blocked — one payment, one apply', async () => {
    const { result, cfClearPending } = renderTP()

    await act(async () => {
      // Both presses dispatch before the first one's payment await resolves —
      // the button-mash face. The claim (set synchronously before the await)
      // is the only guard in this window: without it the second press re-
      // enters and pays/applies a SECOND cast.
      await Promise.all([
        result.current.handleTruePolymorphPathSelect('object_into_creature'),
        result.current.handleTruePolymorphPathSelect('object_into_creature'),
      ])
    })

    expect(prepareSpellCast).toHaveBeenCalledTimes(1)
    expect(applyTruePolymorph).toHaveBeenCalledTimes(1)
    expect(cfClearPending).toHaveBeenCalledTimes(1)
    expect(cfClearPending).toHaveBeenCalledWith('truePolymorph')
  })

  it('post-commit flush window: the held claim blocks a same-tick re-press even while getPending still reports the pending armed', async () => {
    const { result, cfClearPending } = renderTP()

    await act(async () => {
      await result.current.handleTruePolymorphPathSelect('object_into_creature')
      // The double's getPending NEVER goes null (worst-case injection contract
      // — the hook must not assume the caller's clear is instantly observable).
      // The commit path HOLDS the claim, so this second press is still a pure
      // no-op — it must not re-clear either (the early return runs before any
      // work).
      await result.current.handleTruePolymorphPathSelect('object_into_creature')
    })

    expect(prepareSpellCast).toHaveBeenCalledTimes(1)
    expect(applyTruePolymorph).toHaveBeenCalledTimes(1)
    expect(cfClearPending).toHaveBeenCalledTimes(1)
  })

  it('the next cast arms a FRESH pending: the held claim never blocks a new cast (identity-keyed, not a boolean)', async () => {
    const { result, rearm } = renderTP()

    await act(async () => {
      await result.current.handleTruePolymorphPathSelect('object_into_creature')
    })
    expect(applyTruePolymorph).toHaveBeenCalledTimes(1)

    // The gate re-arms a NEW pending object for the next cast.
    rearm()
    await act(async () => {
      await result.current.handleTruePolymorphPathSelect('object_into_creature')
    })

    expect(prepareSpellCast).toHaveBeenCalledTimes(2)
    expect(applyTruePolymorph).toHaveBeenCalledTimes(2)
  })

  it('refusal releases the claim: the refused press leaves pending armed and the post-refill retry pays + applies', async () => {
    const { result, cfClearPending } = renderTP()
    // One-shot unpaid outcome: the REAL shared leaf derives the refusal copy
    // (slotConsumed:false) — the pending stays armed refusal transport.
    prepareSpellCast.mockResolvedValueOnce({ metaCtx: { slotConsumed: false } })

    let refusal
    await act(async () => {
      refusal = await result.current.handleTruePolymorphPathSelect('object_into_creature')
    })

    expect(refusal).toBe('No spell slot available at level 9 — True Polymorph refused.')
    expect(applyTruePolymorph).not.toHaveBeenCalled()
    expect(cfClearPending).not.toHaveBeenCalled()
    expect(addEntry).toHaveBeenCalledTimes(1)
    expect(addEntry.mock.calls[0][1]).toEqual(expect.objectContaining({
      automationType: 'true_polymorph_refused',
      name: 'True Polymorph',
    }))

    // The claim RELEASED with the refusal: the post-refill retry (slot back,
    // default paid double) re-enters the lane — pay once, apply once, clear.
    await act(async () => {
      await result.current.handleTruePolymorphPathSelect('object_into_creature')
    })

    expect(prepareSpellCast).toHaveBeenCalledTimes(2)
    expect(applyTruePolymorph).toHaveBeenCalledTimes(1)
    expect(cfClearPending).toHaveBeenCalledTimes(1)
  })

  it('throw releases the claim and re-throws: the retry lane re-enters and pays + applies', async () => {
    const { result, cfClearPending } = renderTP()
    prepareSpellCast.mockRejectedValueOnce(new Error('payment exploded'))

    await act(async () => {
      await expect(result.current.handleTruePolymorphPathSelect('object_into_creature'))
        .rejects.toThrow('payment exploded')
    })
    expect(applyTruePolymorph).not.toHaveBeenCalled()
    expect(cfClearPending).not.toHaveBeenCalled()

    // The claim RELEASED on the throw (re-thrown for the caller's catch):
    // pending stayed armed, so the retry press passes the guard again.
    await act(async () => {
      await result.current.handleTruePolymorphPathSelect('object_into_creature')
    })

    expect(prepareSpellCast).toHaveBeenCalledTimes(2)
    expect(applyTruePolymorph).toHaveBeenCalledTimes(1)
    expect(cfClearPending).toHaveBeenCalledTimes(1)
  })
})