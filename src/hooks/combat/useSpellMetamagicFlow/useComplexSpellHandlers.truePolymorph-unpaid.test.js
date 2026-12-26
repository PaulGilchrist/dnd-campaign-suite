// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// SP-005 unpaid-commit gate on the True Polymorph path-select seam
// (bug-complexspell-sibling-confirms-missing-unpaid-slot-gate, 2026-12-03):
// the object_into_creature leg paid via prepareSpellCast and DISCARDED the
// prepared result, then applied the leveled cast anyway — live reproduced (the
// form chooser opened mid-drain with spell_slots_level_9 frozen at 0). The leg
// now mirrors the shipped MM dart seam (347b25058) + the shared confirm-lane
// gate (useConfirmableFlow.resolveUnpaidConfirmRefusal): an honest
// slotConsumed:false from the REAL prepareSpellCast (store-backed
// useRuntimeState mock, the magicMissile-unpaid template) REFUSES — the service
// never applies, one automation refusal row lands, zero slot bytes are written,
// and pending stays ARMED so the path modal remains open (the refusal string is
// returned for its sp-note face). Control: the paid twin spends exactly one
// lv9 slot and applies.
import { renderHook, act } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { useComplexSpellHandlers } from './useComplexSpellHandlers.js'
import { addEntry } from '../../../services/ui/logService.js'
import { setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js'
import { applyTruePolymorph } from '../../../services/automation/handlers/spells/truePolymorphService.js'

const CAMPAIGN = 'test-campaign'
const CASTER = 'DivinationWizard'

const store = {}

vi.mock('../../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}))

// REAL prepareSpellCast + REAL resolveUnpaidConfirmRefusal run (no
// spellPreparationService / useConfirmableFlow mock): the refusal copy and the
// <spell>_refused row type must come from the shipped leaves, not a stub.

// Lane-foreign feature services mocked so this file loads light — the TP path
// seam only touches logService + spellPreparationService (REAL) +
// truePolymorphService (mocked to spy on the apply leg).
vi.mock('../../../services/rules/features/healingWordService.js', () => ({ triggerHealingWord: vi.fn() }))
vi.mock('../../../services/rules/features/holdMonsterService.js', () => ({ triggerHoldMonster: vi.fn() }))
vi.mock('../../../services/rules/features/charmPersonService.js', () => ({ triggerCharmPerson: vi.fn() }))
vi.mock('../../../services/rules/features/charmMonsterService.js', () => ({ triggerCharmMonster: vi.fn() }))
vi.mock('../../../services/rules/features/banishmentService.js', () => ({ triggerBanishment: vi.fn() }))
vi.mock('../../../services/rules/features/revivifyService.js', () => ({ triggerRevivify: vi.fn() }))
vi.mock('../../../services/automation/handlers/spells/polymorphService.js', () => ({ applyPolymorph: vi.fn() }))
vi.mock('../../../services/automation/handlers/spells/animalShapesService.js', () => ({ applyAnimalShapes: vi.fn() }))
vi.mock('../../../services/automation/handlers/spells/truePolymorphService.js', () => ({ applyTruePolymorph: vi.fn() }))

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn((name, key) => store[key]),
  setRuntimeValue: vi.fn((name, key, value) => { store[key] = value }),
}))

const sharedCombatSummary = {
  creatures: [{ name: CASTER, type: 'player', concentration: null }],
  // B4-6c: the confirm-lane cast-event stamp reads this cached-board round.
  round: 3,
}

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

// Mirrors public/data/2024/spells.json True Polymorph: lv9, concentration,
// up to 1 hour (the payment seam is ruleset-shared — one lane for both).
function makeSpell(overrides = {}) {
  return {
    index: 'true-polymorph',
    name: 'True Polymorph',
    level: 9,
    school: 'Transmutation',
    duration: 'Concentration, up to 1 hour',
    concentration: true,
    casting_time: '1 action',
    range: '30 feet',
    components: ['V', 'S', 'M'],
    ...overrides,
  }
}

function renderTP(spell = makeSpell()) {
  const pending = {
    spell,
    spellName: spell.name,
    spellLevel: spell.level,
    castingTime: spell.casting_time,
    range: spell.range,
    creatureTargets: ['Wolf'],
    characters: [],
  }
  let cleared = false
  const cfClearPending = vi.fn(() => { cleared = true })
  const getPending = (type) => (type === 'truePolymorph' && !cleared ? pending : null)
  const playerStats = {
    name: CASTER,
    class: { name: 'Wizard' },
    level: 20,
    spellAbilities: { spell_slots_level_9: 1 },
  }
  const setPopupHtml = vi.fn()
  const cfSetPending = vi.fn()
  const { result } = renderHook(() =>
    useComplexSpellHandlers({
      createConfirmHandler: () => vi.fn(),
      playerStats,
      campaignName: CAMPAIGN,
      cfClearPending,
      getPending,
      cfSetPending,
      setPopupHtml,
      onExecute: vi.fn(),
    })
  )
  return { result, pending, cfClearPending, cfSetPending, setPopupHtml }
}

const slotWrites = () => setRuntimeValue.mock.calls.filter(c => String(c[1]).startsWith('spell_slots_'))
// B4-6c: the cast-event record (useComplexSpellHandlers.js
// stampConfirmLaneSpellCast — B4-6b's confirm-lane stamp mirrored at the
// complex-lane layer).
const castEventWrites = () => setRuntimeValue.mock.calls.filter(c => c[1] === 'lastSpellCast')

describe('TP path-select object_into_creature — SP-005 refuse-on-unpaid gate (mid-dwell drain race)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    for (const k of Object.keys(store)) delete store[k]
    store.spell_slots_level_9 = 1
  })

  it('a mid-dwell drain to 0 refuses: no apply, zero slot bytes, one automation row, pending stays armed', async () => {
    const { result, cfClearPending, setPopupHtml } = renderTP()
    store.spell_slots_level_9 = 0 // concurrent tab drains the lv9 slot mid-dwell

    let refusal
    await act(async () => {
      refusal = await result.current.handleTruePolymorphPathSelect('object_into_creature')
    })

    // The transformation NEVER applies — zero form chooser, zero consequences.
    expect(applyTruePolymorph).not.toHaveBeenCalled()
    expect(setPopupHtml).not.toHaveBeenCalled()
    // Honest refusal copy (mirrors the MM/summon wording), returned so the path
    // modal renders its sp-note sp-note-danger face.
    expect(refusal).toBe('No spell slot available at level 9 — True Polymorph refused.')
    // Zero slot bytes.
    expect(slotWrites()).toHaveLength(0)
    expect(store.spell_slots_level_9).toBe(0)
    // One audit row for the refused press (the shared leaf derives the type).
    expect(addEntry).toHaveBeenCalledTimes(1)
    const row = addEntry.mock.calls[0][1]
    expect(row).toEqual(expect.objectContaining({
      type: 'automation',
      characterName: CASTER,
      automationType: 'true_polymorph_refused',
      name: 'True Polymorph',
      description: `${CASTER} — No spell slot available at level 9 — True Polymorph refused.`,
    }))
    // Path modal stays OPEN: pending is NOT cleared (re-selection/Cancel face).
    expect(cfClearPending).not.toHaveBeenCalled()
    // B4-6c: the refused cast stamps NO cast event — the SP-005 refusal returns
    // BEFORE applyTruePolymorph, so the proceeding-face stamp never runs
    // (a blocked cast is not a cast, #789).
    expect(castEventWrites()).toHaveLength(0)
  })

  it('paid twin: one lv9 slot spent (1→0, single −1 write), apply runs, pending cleared, no refusal row', async () => {
    const { result, cfClearPending } = renderTP()
    applyTruePolymorph.mockResolvedValue(null)

    let refusal
    await act(async () => {
      refusal = await result.current.handleTruePolymorphPathSelect('object_into_creature')
    })

    expect(refusal).toBeUndefined()
    expect(slotWrites()).toEqual([[CASTER, 'spell_slots_level_9', 0, CAMPAIGN]])
    expect(applyTruePolymorph).toHaveBeenCalledTimes(1)
    expect(applyTruePolymorph).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'True Polymorph' }),
      expect.objectContaining({ truePolymorphTarget: null, truePolymorphPath: 'object_into_creature' }),
      expect.objectContaining({ name: CASTER }),
      CAMPAIGN,
      null,
    )
    expect(cfClearPending).toHaveBeenCalledWith('truePolymorph')
    // The hook lane logs nothing on success (the service owns outcome rows).
    expect(addEntry).not.toHaveBeenCalled()
    // B4-6c: the PROCEEDING face stamps the campaign cast-event record —
    // exactly ONE write, the #789 record shape, with the SYNC cached-board
    // round (3, the fixture's) — the Mage Slayer gate now sees the object-leg
    // cast.
    expect(castEventWrites()).toEqual([[
      'campaign',
      'lastSpellCast',
      { casterName: CASTER, spellName: 'True Polymorph', round: 3, timestamp: expect.any(Number) },
      CAMPAIGN,
    ]])
  })

  it('non-object paths never pay at path-select — persist the path only, no slot, no apply, no stamp', async () => {
    const { result, cfClearPending, cfSetPending } = renderTP()

    let refusal
    await act(async () => {
      refusal = await result.current.handleTruePolymorphPathSelect('creature_to_creature')
    })

    expect(refusal).toBeUndefined()
    // The path IS persisted for the terminal target-confirm (the positive face
    // of this leg); the negative faces are what matters here — nothing pays,
    // applies, clears, or stamps before the chooser's own confirm seam.
    expect(cfSetPending).toHaveBeenCalledWith('truePolymorph', expect.objectContaining({ path: 'creature_to_creature' }))
    expect(slotWrites()).toHaveLength(0)
    expect(addEntry).not.toHaveBeenCalled()
    expect(cfClearPending).not.toHaveBeenCalled()
    expect(applyTruePolymorph).not.toHaveBeenCalled()
    // B4-6c: path-select only persists the path (cfSetPending) — no cast, no
    // stamp; the object-leg stamp rides the paid apply, the target-confirm
    // stamp rides the shared seam's applyFn.
    expect(castEventWrites()).toHaveLength(0)
  })
})
