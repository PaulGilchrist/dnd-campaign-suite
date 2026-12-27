// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 21:32:52
// SP-005 unpaid-commit gate on the SHARED gated-chooser confirm seam
// (bug-complexspell-sibling-confirms-missing-unpaid-slot-gate, 2026-12-03):
// every createConfirmHandler lane pays at CONFIRM, so a concurrent tab draining
// the slot while the picker dwells used to still COMMIT the cast UNPAID — live
// reproduced on the Animal Friendship lane (full charm chain + spell row with
// spell_slots_level_1 frozen at 0). The REAL prepareSpellCast (store-backed
// useRuntimeState mock, the useComplexSpellHandlers.magicMissile-unpaid.test.js
// template) honestly reports slotConsumed:false and the lane REFUSES: the
// runner never fires, one automation refusal row lands, zero slot bytes are
// written and pending stays ARMED so the picker remains open (the refusal
// string is returned for the picker's sp-note face).
// Owned here: the refuse census, the paid twin's slot bytes + canonical spell
// row, the mid-dwell refill re-open (ResourcePoolModal stale-dwell law), and
// the upcast-level refusal copy.
// Owned elsewhere — do not duplicate here: the confirm-lane rider seam
// (useConfirmableFlow.cla033-rider.test.js); the unpaid-skip zero-write law
// and the slotConsumed producer (useConfirmableFlow.skip-paid-gate.test.js);
// the same gate on the MM dart / action-metamagic lanes
// (useComplexSpellHandlers.magicMissile-unpaid.test.js,
// useActionSpellMetamagic.confirm.test.js).
import { renderHook, act } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { useConfirmableFlow } from './useConfirmableFlow.js'
import { addEntry } from '../../services/ui/logService.js'
import { setRuntimeValue } from '../runtime/useRuntimeState.js'
import { triggerPostCastRiderSaves, triggerBewitchingMagic } from '../../services/rules/spells/postCastRiderService.js'

const CAMPAIGN = 'test-campaign'
const CASTER = 'Wild_Sage_Druid'
const TARGET = 'Wolf'

const store = {}

vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}))

// REAL prepareSpellCast runs (no vi.mock of spellPreparationService) against a
// store-backed runtime mirror.
vi.mock('../runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn((name, key) => store[key]),
  setRuntimeValue: vi.fn((name, key, value) => { store[key] = value }),
}))

const sharedCombatSummary = { creatures: [{ name: CASTER, type: 'player', concentration: null }] }

vi.mock('../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => sharedCombatSummary),
}))

vi.mock('../../services/combat/concentration/concentrationService.js', () => ({
  addConcentration: vi.fn(),
  breakConcentration: vi.fn(),
  cleanupConcentrationEffects: vi.fn(),
}))

vi.mock('../../services/ui/storage.js', () => ({
  default: { set: vi.fn() },
}))

vi.mock('../../services/rules/spells/metamagicRules.js', () => ({
  isPsionicSpell: vi.fn(() => false),
  hasPsionicSorcery: vi.fn(() => false),
}))

vi.mock('../../services/rules/spells/postCastRiderService.js', () => ({
  triggerPostCastRiderSaves: vi.fn(),
  triggerBewitchingMagic: vi.fn(),
}))

// Mirrors public/data/spells.json Animal Friendship: lv1 Enchantment,
// NON-concentrating (both rulesets), instantaneous payment lane here.
function makeSpell(overrides = {}) {
  return {
    index: 'animal-friendship',
    name: 'Animal Friendship',
    level: 1,
    school: 'Enchantment',
    duration: '24 hours',
    concentration: false,
    casting_time: '1 action',
    range: '30 feet',
    components: ['V', 'S', 'M'],
    ...overrides,
  }
}

function renderAF(spell = makeSpell()) {
  const pending = {
    spell,
    spellName: spell.name,
    spellLevel: spell.level,
    castingTime: spell.casting_time,
    range: spell.range,
    creatureTargets: [TARGET],
    maxTargets: 1,
  }
  const playerStats = {
    name: CASTER,
    class: { name: 'Druid' },
    level: 20,
    spellAbilities: { spell_slots_level_1: 4, spell_slots_level_2: 3 },
  }
  const applyFn = vi.fn(async () => {})
  const { result } = renderHook(() => useConfirmableFlow(playerStats, CAMPAIGN))
  return { result, pending, applyFn }
}

function arm(result, pending) {
  act(() => {
    result.current.setPending('animalFriendship', pending)
  })
}

const buildConfirm = (result, applyFn) =>
  result.current.createConfirmHandler('animalFriendship', applyFn, (pending, sel) => sel)

const slotWrites = () => setRuntimeValue.mock.calls.filter(c => String(c[1]).startsWith('spell_slots_'))

describe('createConfirmHandler — SP-005 refuse-on-unpaid gate (mid-dwell drain race)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    for (const k of Object.keys(store)) delete store[k]
    store.spell_slots_level_1 = 4
    store.spell_slots_level_2 = 3
  })

  it('a mid-dwell drain to 0 refuses: no runner, zero slot bytes, no spell row, one automation row, pending stays armed', async () => {
    const { result, pending, applyFn } = renderAF()
    arm(result, pending)
    store.spell_slots_level_1 = 0 // concurrent tab drains the slot while the picker dwells
    const confirm = buildConfirm(result, applyFn)

    let refusal
    await act(async () => {
      refusal = await confirm([TARGET])
    })

    // The cast NEVER reaches the runner — zero charm lane.
    expect(applyFn).not.toHaveBeenCalled()
    // Honest refusal copy (mirrors the MM/summon wording), returned so the
    // picker renders its sp-note sp-note-danger face.
    expect(refusal).toBe('No spell slot available at level 1 — Animal Friendship refused.')
    // Zero slot bytes: never negative, never another tier, never a clobber.
    expect(slotWrites()).toHaveLength(0)
    expect(store.spell_slots_level_1).toBe(0)
    // NO canonical spell row (nothing was cast) — the ONLY addEntry is the audit row.
    expect(addEntry).toHaveBeenCalledTimes(1)
    const row = addEntry.mock.calls[0][1]
    expect(row).toEqual(expect.objectContaining({
      type: 'automation',
      characterName: CASTER,
      automationType: 'animal_friendship_refused',
      name: 'Animal Friendship',
      description: `${CASTER} — No spell slot available at level 1 — Animal Friendship refused.`,
    }))
    // Picker stays OPEN: pending is NOT cleared and stays UNPAID — the
    // unpaid-skip zero-write law reads this flag (pinned exhaustively in
    // useConfirmableFlow.skip-paid-gate.test.js).
    expect(result.current.getPending('animalFriendship')).toBeTruthy()
    expect(pending.slotConsumed).toBeUndefined()
    // The charm lane NEVER fires on a refused press.
    expect(triggerPostCastRiderSaves).not.toHaveBeenCalled()
    expect(triggerBewitchingMagic).not.toHaveBeenCalled()
  })

  it('paid twin: one lv1 slot spent (4→3, single −1 write), spell row + runner land, pending cleared, no refusal row', async () => {
    const { result, pending, applyFn } = renderAF()
    arm(result, pending)
    const confirm = buildConfirm(result, applyFn)

    let refusal
    await act(async () => {
      refusal = await confirm([TARGET])
    })

    expect(refusal).toBeUndefined()
    expect(slotWrites()).toEqual([[CASTER, 'spell_slots_level_1', 3, CAMPAIGN]])
    expect(store.spell_slots_level_1).toBe(3)
    expect(applyFn).toHaveBeenCalledTimes(1)
    expect(pending.slotConsumed).toBe(true)
    // Exactly ONE row — the canonical spell cast row (no refusal audit row).
    expect(addEntry).toHaveBeenCalledTimes(1)
    expect(addEntry.mock.calls[0][1]).toEqual(expect.objectContaining({
      type: 'spell',
      characterName: CASTER,
      spellName: 'Animal Friendship',
      spellLevel: 1,
      targets: [TARGET],
    }))
    expect(result.current.getPending('animalFriendship')).toBeNull()
  })

  it('mid-dwell refill re-opens the lane: refusal at 0, re-press at 2 pays 2→1 and runs', async () => {
    const { result, pending, applyFn } = renderAF()
    arm(result, pending)
    store.spell_slots_level_1 = 0
    const confirm = buildConfirm(result, applyFn)

    let refusal
    await act(async () => {
      refusal = await confirm([TARGET])
    })
    expect(refusal).toBeTruthy()
    expect(applyFn).not.toHaveBeenCalled()

    // Slots refill from another client while the picker still dwells (pending
    // was kept armed) — the next press pays honestly.
    store.spell_slots_level_1 = 2
    await act(async () => {
      refusal = await confirm([TARGET])
    })
    expect(refusal).toBeUndefined()
    expect(slotWrites()).toEqual([[CASTER, 'spell_slots_level_1', 1, CAMPAIGN]])
    expect(applyFn).toHaveBeenCalledTimes(1)
    expect(result.current.getPending('animalFriendship')).toBeNull()
  })

  it('upcast refuses at the UPCAST level: lv2 slot drained to 0 (lv1 untouched) → "level 2" copy, zero writes on both tiers', async () => {
    const spell = makeSpell({ upcastLevel: 2 })
    const { result, pending, applyFn } = renderAF(spell)
    arm(result, pending)
    store.spell_slots_level_2 = 0
    const confirm = buildConfirm(result, applyFn)

    let refusal
    await act(async () => {
      refusal = await confirm([TARGET])
    })

    expect(refusal).toBe('No spell slot available at level 2 — Animal Friendship refused.')
    expect(applyFn).not.toHaveBeenCalled()
    expect(slotWrites()).toHaveLength(0)
    // The upcast refusal audits too (row SHAPE is the shared
    // addUnpaidCastRefusalRow code — pinned exhaustively by the base census).
    expect(addEntry).toHaveBeenCalledTimes(1)
    // The refusal resolves at the UPCAST tier — the base tier is never touched.
    expect(store.spell_slots_level_1).toBe(4)
    expect(store.spell_slots_level_2).toBe(0)
  })
})
