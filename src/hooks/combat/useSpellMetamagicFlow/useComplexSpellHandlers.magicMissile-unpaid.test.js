// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-03: 2026-12-03
// SP-005 unpaid-commit gate on the Magic Missile dart-confirm seam
// (bug-magic-missile-dart-confirm-commits-unpaid-at-zero-slots, 2026-12-03):
// CLA-389 pays at the distribute-popup Confirm, so a concurrent tab draining
// the slot mid-dwell used to still commit the FULL volley UNPAID (3 darts,
// damage, zero slot). handleMagicMissileConfirm now mirrors the summon leaf's
// resolveUnpaidSummonRefusal (summonSpiritHandler.js): an honest
// slotConsumed:false from the REAL prepareSpellCast (store-backed
// useRuntimeState mock, the useTwoStageHandlers.enhanceAbility.pay.test.js
// template) REFUSES — onExecute never fires, one automation refusal row lands,
// zero slot bytes are written, and pending stays ARMED so the dart popup
// remains open (the refusal string is returned for its sp-note face).
// Controls: the paid twin spends exactly one slot and clears pending; a
// mid-dwell refill re-opens the lane (ResourcePoolModal stale-dwell law:
// refusal → refill → re-press pays).
import { renderHook, act } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { useComplexSpellHandlers } from './useComplexSpellHandlers.js'
import { addEntry } from '../../../services/ui/logService.js'
import { setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js'

const CAMPAIGN = 'test-campaign'
const CASTER = 'DivinationWizard'
const TARGET = 'FeyRanger'

const store = {}

vi.mock('../../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}))

vi.mock('../useConfirmableFlow.js', () => ({
  rollbackSpellSlot: vi.fn(),
  // 2026-12-03 sibling-gate fix: useComplexSpellHandlers now imports the shared
  // SP-005 leaf for the True Polymorph path seam — keep the factory complete so
  // this file loads (the MM lane itself never calls them).
  resolveUnpaidConfirmRefusal: vi.fn(() => null),
  addUnpaidCastRefusalRow: vi.fn(),
}))

// Lane-foreign feature services mocked so this file loads light — the MM
// confirm only touches logService + spellPreparationService (REAL).
vi.mock('../../../services/rules/features/healingWordService.js', () => ({ triggerHealingWord: vi.fn() }))
vi.mock('../../../services/rules/features/holdMonsterService.js', () => ({ triggerHoldMonster: vi.fn() }))
vi.mock('../../../services/rules/features/charmPersonService.js', () => ({ triggerCharmPerson: vi.fn() }))
vi.mock('../../../services/rules/features/charmMonsterService.js', () => ({ triggerCharmMonster: vi.fn() }))
vi.mock('../../../services/rules/features/banishmentService.js', () => ({ triggerBanishment: vi.fn() }))
vi.mock('../../../services/rules/features/revivifyService.js', () => ({ triggerRevivify: vi.fn() }))
vi.mock('../../../services/automation/handlers/spells/polymorphService.js', () => ({ applyPolymorph: vi.fn() }))
vi.mock('../../../services/automation/handlers/spells/animalShapesService.js', () => ({ applyAnimalShapes: vi.fn() }))
vi.mock('../../../services/automation/handlers/spells/truePolymorphService.js', () => ({ applyTruePolymorph: vi.fn() }))

// REAL prepareSpellCast runs (no vi.mock of spellPreparationService).

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn((name, key) => store[key]),
  setRuntimeValue: vi.fn((name, key, value) => { store[key] = value }),
}))

const sharedCombatSummary = { creatures: [{ name: CASTER, type: 'player', concentration: null }] }

vi.mock('../../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => sharedCombatSummary),
}))

vi.mock('../../../services/combat/concentration/concentrationService.js', () => ({
  addConcentration: vi.fn(),
  breakConcentration: vi.fn(),
  cleanupConcentrationEffects: vi.fn(),
}))

vi.mock('../../../services/ui/storage.js', () => ({
  default: { set: vi.fn() },
}))

vi.mock('../../../services/rules/spells/metamagicRules.js', () => ({
  isPsionicSpell: vi.fn(() => false),
  hasPsionicSorcery: vi.fn(() => false),
}))

// Mirrors public/data/spells.json Magic Missile: lv1, instantaneous, no
// concentration, no authored automation (dart lane lives in spellCastService).
function makeSpell(overrides = {}) {
  return {
    index: 'magic-missile',
    name: 'Magic Missile',
    level: 1,
    school: 'Evocation',
    duration: 'Instantaneous',
    concentration: false,
    casting_time: '1 action',
    range: '120 feet',
    components: ['V', 'S'],
    ...overrides,
  }
}

function renderMM(spell = makeSpell()) {
  const pending = {
    spell,
    spellName: spell.name,
    spellLevel: spell.level,
    castingTime: spell.casting_time,
    range: spell.range,
    creatureTargets: [TARGET],
    totalMissiles: 3,
  }
  let cleared = false
  const cfClearPending = vi.fn(() => { cleared = true })
  const getPending = (type) => (type === 'magicMissile' && !cleared ? pending : null)
  const playerStats = {
    name: CASTER,
    class: { name: 'Wizard' },
    level: 20,
    spellAbilities: { spell_slots_level_1: 4, spell_slots_level_2: 3 },
  }
  const onExecute = vi.fn()
  const { result } = renderHook(() =>
    useComplexSpellHandlers({
      createConfirmHandler: () => vi.fn(),
      playerStats,
      campaignName: CAMPAIGN,
      cfClearPending,
      getPending,
      cfSetPending: vi.fn(),
      setPopupHtml: vi.fn(),
      onExecute,
    })
  )
  return { result, pending, cfClearPending, onExecute }
}

const slotWrites = () => setRuntimeValue.mock.calls.filter(c => String(c[1]).startsWith('spell_slots_'))

describe('MM dart-confirm — SP-005 refuse-on-unpaid gate (mid-dwell drain race)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    for (const k of Object.keys(store)) delete store[k]
    store.spell_slots_level_1 = 4
    store.spell_slots_level_2 = 3
  })

  it('a mid-dwell drain to 0 refuses: no onExecute, zero slot bytes, one automation row, pending stays armed', async () => {
    store.spell_slots_level_1 = 0
    const { result, cfClearPending, onExecute } = renderMM()

    let refusal
    await act(async () => {
      refusal = await result.current.handleMagicMissileConfirm({ distribution: { [TARGET]: 3 } })
    })

    // The volley NEVER executes — zero damage lane.
    expect(onExecute).not.toHaveBeenCalled()
    // Honest refusal copy (mirrors the summon leaf's wording), returned so the
    // dart popup renders its sp-note face.
    expect(refusal).toBe('No spell slot available at level 1 — Magic Missile refused.')
    // Zero slot bytes: never negative, never another tier, never a clobber.
    expect(slotWrites()).toHaveLength(0)
    expect(store.spell_slots_level_1).toBe(0)
    // One audit row for the refused press.
    expect(addEntry).toHaveBeenCalledTimes(1)
    const row = addEntry.mock.calls[0][1]
    expect(row).toEqual(expect.objectContaining({
      type: 'automation',
      characterName: CASTER,
      automationType: 'magic_missile_refused',
      name: 'Magic Missile',
      description: `${CASTER} — No spell slot available at level 1 — Magic Missile refused.`,
    }))
    // Popup stays OPEN: pending is NOT cleared (re-selection/Cancel face).
    expect(cfClearPending).not.toHaveBeenCalled()
  })

  it('paid twin: one lv1 slot spent (4→3, single −1 write), onExecute carries the distribution, pending cleared, no refusal row', async () => {
    const { result, cfClearPending, onExecute } = renderMM()

    let refusal
    await act(async () => {
      refusal = await result.current.handleMagicMissileConfirm({ distribution: { [TARGET]: 3 } })
    })

    expect(refusal).toBeUndefined()
    expect(slotWrites()).toEqual([[CASTER, 'spell_slots_level_1', 3, CAMPAIGN]])
    expect(store.spell_slots_level_1).toBe(3)
    expect(onExecute).toHaveBeenCalledTimes(1)
    expect(onExecute).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Magic Missile' }),
      expect.objectContaining({
        magicMissileDistribution: { [TARGET]: 3 },
        slotLevel: 1,
        slotConsumed: true,
      }),
    )
    expect(cfClearPending).toHaveBeenCalledWith('magicMissile')
    // The hook lane logs nothing on success (canonical spell row is the
    // engine's); the refusal row is the ONLY addEntry this seam owns.
    expect(addEntry).not.toHaveBeenCalled()
  })

  it('mid-dwell refill re-opens the lane: refusal at 0, re-press at 2 pays 2→1 and executes', async () => {
    store.spell_slots_level_1 = 0
    const { result, cfClearPending, onExecute } = renderMM()

    let refusal
    await act(async () => {
      refusal = await result.current.handleMagicMissileConfirm({ distribution: { [TARGET]: 3 } })
    })
    expect(refusal).toBeTruthy()
    expect(onExecute).not.toHaveBeenCalled()

    // Slots refill from another client while the popup still dwells (pending
    // was kept armed) — the next press pays honestly.
    store.spell_slots_level_1 = 2
    await act(async () => {
      refusal = await result.current.handleMagicMissileConfirm({ distribution: { [TARGET]: 3 } })
    })

    expect(refusal).toBeUndefined()
    expect(onExecute).toHaveBeenCalledTimes(1)
    expect(slotWrites()).toEqual([[CASTER, 'spell_slots_level_1', 1, CAMPAIGN]])
    expect(store.spell_slots_level_1).toBe(1)
    expect(cfClearPending).toHaveBeenCalledWith('magicMissile')
  })

  it('an upcast drained mid-dwell refuses at the UPCAST level (lv2 → slot2=0)', async () => {
    store.spell_slots_level_2 = 0
    const { result, onExecute } = renderMM(makeSpell({ upcastLevel: 2 }))

    let refusal
    await act(async () => {
      refusal = await result.current.handleMagicMissileConfirm({ distribution: { [TARGET]: 4 } })
    })

    expect(refusal).toBe('No spell slot available at level 2 — Magic Missile refused.')
    expect(onExecute).not.toHaveBeenCalled()
    expect(slotWrites()).toHaveLength(0)
    expect(store.spell_slots_level_1).toBe(4) // base tier never touched either
  })
})
