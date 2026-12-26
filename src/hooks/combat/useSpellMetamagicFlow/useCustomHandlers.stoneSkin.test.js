// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// Stone Skin confirm payment seam (slot-owe fix, bug-enhance-ability-stone-skin-
// confirms-never-pay, owner ruling 2026-11-15: pay BOTH lanes through the canonical
// seam — RAW is slot AND diamond dust). Same template as
// ./useCustomHandlers.protectionFromPoison.test.js (SP-095): the REAL
// prepareSpellCast runs against a store-backed useRuntimeState mock. The spell
// fixture is DERIVED from the canonical public/data/2024/spells.json 'stone-skin'
// row (Data Authority — the fixture can never silently drift; BOTH disk rows, the
// 2024 'Stone Skin' and the 5e 'Stoneskin' twin, author DURATION-ONLY automation
// and the lane is ruleset-agnostic; this file pins against the 2024 row). Pins:
// one confirm consumes the Diamond Dust leg UNCHANGED (byte-identical call) AND
// pays exactly one lv4 slot via prepareSpellCast (CLA-312 effective-level free-cast
// gate) + the family's ability_use audit row when slotConsumed; the type:'spell'
// cast row bytes stay identical; the applyStoneSkinHandler dispatch is ONE
// full-shape four-positional pin — the synth automation must carry the row's
// AUTHORED duration (#1089) AND the lane-stamped B/P/S damageTypes trio +
// willing_creature target, because the real handler validate-firsts duration AND
// damageTypes and refuses a row missing either with zero writes (#1153) and this
// lane is the trio's ONLY producer; a repeat cast decrements AGAIN (3→2→1, no
// double-spend); an upcast pays the upcast key only (CLA-086); zero-slot caster =
// ZERO slot bytes with the precedent's no-invented-refusal answer; the skip money
// laws — pre-confirm Skip stays the zero-write unpaid dismiss (73bc0c5e7 law
// survives), a skip on a PAID pending (the confirm await-window race: clearPending
// is async React state) refunds the pair through the canonical rollback seam, and
// a skip AFTER a settled confirm never rolls the paid slot back; a nullish confirm
// is the zero-write EA park — pending stays armed and recoverable; an unarmed lane
// (no pending) is a pure no-op. The corrupt-pending (no spellLevel) belt for the
// WHOLE custom-lane family lives in the second describe below (owned here per
// useCustomHandlers.passWithoutTrace.test.js). Popup payload authority lives in
// ./confirm-payloads.test.js; the custom-lane lastSpellCast stamp idiom (B4-6c) is
// pinned by the barkskin sibling; the handler's own contract (buffs/key/clock/
// concentration/log) lives in stoneSkinHandler.test.js.
import { renderHook, act } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { useCustomHandlers } from './useCustomHandlers.js'
import { applyStoneSkinHandler } from '../../../services/automation/index.js'
import { consumeMaterial } from '../../../services/rules/spells/materialComponents.js'
import { addEntry } from '../../../services/ui/logService.js'
import { rollbackSpellSlot } from '../useConfirmableFlow.js'
import { setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js'
import spells2024 from '../../../../public/data/2024/spells.json'

const CAMPAIGN = 'test-campaign'
const CASTER = 'Wild_Sage_Druid'
const TARGET = 'AasimarTest'

const store = {}

vi.mock('../../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}))

vi.mock('../../../services/automation/index.js', () => ({
  applyBarkskinEffect: vi.fn(() => Promise.resolve(null)),
  applyPassWithoutTraceEffect: vi.fn(() => Promise.resolve(null)),
  applyProtectionFromPoisonHandler: vi.fn(() => Promise.resolve(null)),
  applyStoneSkinHandler: vi.fn(() => Promise.resolve(null)),
  executeHandler: vi.fn(() => Promise.resolve(null)),
}))

vi.mock('../../../services/rules/spells/materialComponents.js', () => ({
  consumeMaterial: vi.fn(() => Promise.resolve(true)),
}))

vi.mock('../useConfirmableFlow.js', () => ({
  rollbackSpellSlot: vi.fn(),
}))

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn((name, key) => store[key]),
  setRuntimeValue: vi.fn((name, key, value) => { store[key] = value }),
}))

const sharedCombatSummary = { creatures: [{ name: CASTER, concentration: null }] }

vi.mock('../../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => sharedCombatSummary),
}))

vi.mock('../../../services/combat/concentration/concentrationService.js', () => ({
  addConcentration: vi.fn((cs, name, spell, dc, target) => {
    const creature = cs?.creatures?.find(c => c.name === name)
    if (creature) creature.concentration = { spell, dc, target: target || null }
  }),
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

// Fixture DERIVED from the canonical 2024 disk row (PfP sibling idiom): the lane
// consumes name/level/concentration/casting_time/range + automation.duration only.
const diskRow = spells2024.find(s => s.index === 'stone-skin')
if (!diskRow) throw new Error('Stone Skin fixture: stone-skin row missing from public/data/2024/spells.json')

const stoneSkinRow = {
  name: diskRow.name,
  level: diskRow.level,
  concentration: diskRow.concentration,
  casting_time: diskRow.casting_time,
  range: diskRow.range,
  duration: diskRow.duration,
  automation: diskRow.automation,
}

function makeSpell(overrides = {}) {
  return { ...stoneSkinRow, ...overrides }
}

function renderSS(spell = makeSpell()) {
  const playerStats = { name: CASTER, class: { name: 'Druid' }, level: 20, spellAbilities: { saveDc: 17, spell_slots_level_4: 3, spell_slots_level_5: 1 } }
  const pending = {
    spell,
    spellName: spell.name,
    spellLevel: spell.level,
    castingTime: spell.casting_time,
    range: spell.range,
    creatureTargets: [TARGET],
  }
  let cleared = false
  const cfClearPending = vi.fn(() => { cleared = true })
  const getPending = (type) => (type === 'stoneSkin' && !cleared ? pending : null)
  const { result } = renderHook(() =>
    useCustomHandlers({ playerStats, campaignName: CAMPAIGN, cfClearPending, getPending, setPopupHtml: vi.fn(), characters: [] })
  )
  return { result, playerStats, pending, cfClearPending }
}

const slotWrites = () => setRuntimeValue.mock.calls.filter(c => String(c[1]).startsWith('spell_slots_'))

describe('Stone Skin confirm/skip money seams — slot AND dust pay-at-confirm (2026-11-15 slot-owe fix)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    for (const k of Object.keys(store)) delete store[k]
    store.spell_slots_level_4 = 3
    store.spell_slots_level_5 = 1
    sharedCombatSummary.creatures[0].concentration = null
  })

  it('pays its lv4 slot via the canonical seam AND keeps the Diamond Dust leg — slot AND dust, audit rows intact', async () => {
    const spell = makeSpell()
    const { result, playerStats, pending } = renderSS(spell)

    await act(async () => {
      await result.current.handleStoneSkinConfirm(TARGET)
    })

    // Material leg byte-identical (unchanged position/args).
    expect(consumeMaterial).toHaveBeenCalledTimes(1)
    expect(consumeMaterial).toHaveBeenCalledWith(playerStats, 'Diamond Dust (100 gp)', CAMPAIGN)

    // Canonical seam: exactly one lv4 slot write, 3→2.
    expect(slotWrites()).toEqual([[CASTER, 'spell_slots_level_4', 2, CAMPAIGN]])
    expect(store.spell_slots_level_4).toBe(2)

    // Money-flag law (73bc0c5e7): paid stamp lands at the confirm seam.
    expect(pending.slotConsumed).toBe(true)

    // Rows: byte-identical type:'spell' cast row + the consumeBarkskinSlot-family
    // ability_use audit twin (the file's paying lanes all log one).
    expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
      type: 'spell',
      characterName: CASTER,
      targetName: TARGET,
      targets: [TARGET],
      spellName: 'Stone Skin',
      spellLevel: 4,
      castingTime: 'Action',
    }))
    const spendLog = addEntry.mock.calls
      .map(c => c[1])
      .find(e => e && e.type === 'ability_use' && /Expended a level 4 spell slot/.test(e.description))
    expect(spendLog).toBeTruthy()
    expect(spendLog.characterName).toBe(CASTER)

    // ONE full-shape pin of the FOUR-positional contract of applyStoneSkinHandler
    // (action, playerStats, campaignName, targetName) — the SP-095 sibling idiom:
    // the synth automation must carry the disk row's AUTHORED duration (#1089) AND
    // the lane-stamped B/P/S damageTypes trio + willing_creature target — the real
    // handler validate-firsts duration AND damageTypes and refuses a row missing
    // either with zero writes (#1153), and this lane is the trio's ONLY producer
    // (the fabricating `||` tail was deleted as corrupt-only).
    expect(applyStoneSkinHandler).toHaveBeenCalledTimes(1)
    expect(applyStoneSkinHandler).toHaveBeenCalledWith(
      {
        name: 'Stone Skin',
        spell,
        automation: {
          type: 'protection_from_energy',
          damageTypes: ['Bludgeoning', 'Piercing', 'Slashing'],
          duration: 'Concentration, up to 1 hour',
          target: 'willing_creature',
        },
      },
      expect.objectContaining({ name: CASTER }),
      CAMPAIGN,
      TARGET,
    )
  })

  it('a repeat second cast decrements AGAIN (3→2→1, no floor-skip, no double-spend)', async () => {
    const first = renderSS()
    await act(async () => {
      await first.result.current.handleStoneSkinConfirm(TARGET)
    })
    expect(store.spell_slots_level_4).toBe(2)

    const second = renderSS()
    await act(async () => {
      await second.result.current.handleStoneSkinConfirm(TARGET)
    })

    expect(store.spell_slots_level_4).toBe(1)
    expect(slotWrites()).toEqual([
      [CASTER, 'spell_slots_level_4', 2, CAMPAIGN],
      [CASTER, 'spell_slots_level_4', 1, CAMPAIGN],
    ])
  })

  it('an upcast pays the UPCAST key only (CLA-086) — the base lv4 bucket stays byte-untouched', async () => {
    const { result } = renderSS(makeSpell({ upcastLevel: 5 }))

    await act(async () => {
      await result.current.handleStoneSkinConfirm(TARGET)
    })

    expect(slotWrites()).toEqual([[CASTER, 'spell_slots_level_5', 0, CAMPAIGN]])
    expect(store.spell_slots_level_4).toBe(3)
  })

  it('a zero-lv4-slot caster writes ZERO slot bytes (floor guard); the lane takes the precedent answer (no invented refusal) — dust and effect legs ride unchanged', async () => {
    store.spell_slots_level_4 = 0
    const { result, pending } = renderSS()

    await act(async () => {
      await result.current.handleStoneSkinConfirm(TARGET)
    })

    expect(slotWrites()).toHaveLength(0)
    expect(store.spell_slots_level_4).toBe(0)
    // Resource refusal lives in SpellDetailPopup canCast upstream ("No spell slots
    // available for this level."); the confirm lanes never branch on the pay result
    // (PFEG/createConfirmHandler/consumeBarkskinSlot precedent).
    expect(consumeMaterial).toHaveBeenCalledTimes(1)
    expect(applyStoneSkinHandler).toHaveBeenCalledTimes(1)
    expect(pending.slotConsumed).toBe(true) // canonical unconditional stamp twin
    // The ability_use audit twin is gated on slotConsumed — nothing spent, nothing claimed.
    const spendLog = addEntry.mock.calls
      .map(c => c[1])
      .find(e => e && e.type === 'ability_use')
    expect(spendLog).toBeUndefined()
  })

  // Skip money laws, unpaid → paid → settled order.
  it('skip BEFORE confirm stays the zero-write unpaid dismiss — no dust, no slot, no row (73bc0c5e7 survive-check)', () => {
    const { result, pending, cfClearPending } = renderSS()

    act(() => {
      result.current.handleStoneSkinSkip()
    })

    expect(consumeMaterial).not.toHaveBeenCalled()
    expect(slotWrites()).toHaveLength(0)
    expect(store.spell_slots_level_4).toBe(3)
    expect(addEntry).not.toHaveBeenCalled()
    expect(applyStoneSkinHandler).not.toHaveBeenCalled()
    expect(pending.slotConsumed).toBeUndefined()
    expect(cfClearPending).toHaveBeenCalledWith('stoneSkin')
  })

  it('a skip on a PAID pending (confirm awaits in flight — clearPending is async React state) refunds the pair through the canonical seam, then dismisses', () => {
    const { result, playerStats, pending, cfClearPending } = renderSS()
    // The race-window state: confirm has paid (slotConsumed stamped) but the
    // clearPending state update has not committed — getPending still arms it.
    pending.slotConsumed = true

    act(() => {
      result.current.handleStoneSkinSkip()
    })

    // The refund pair: the spell row + the canonical rollback carrying the
    // pending's own level — never a direct ledger write.
    expect(addEntry).toHaveBeenCalledTimes(1)
    expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
      type: 'spell',
      characterName: CASTER,
      targetName: TARGET,
      targets: [TARGET],
      spellName: 'Stone Skin',
      spellLevel: 4,
      castingTime: 'Action',
    }))
    expect(rollbackSpellSlot).toHaveBeenCalledWith(CASTER, 'Stone Skin', 4, playerStats, CAMPAIGN)
    expect(slotWrites()).toHaveLength(0)
    expect(cfClearPending).toHaveBeenCalledWith('stoneSkin')
  })

  it('skip AFTER a settled confirm never rolls the paid slot back (pending already cleared)', async () => {
    const { result } = renderSS()
    await act(async () => {
      await result.current.handleStoneSkinConfirm(TARGET)
    })
    expect(store.spell_slots_level_4).toBe(2)

    act(() => {
      result.current.handleStoneSkinSkip()
    })

    expect(store.spell_slots_level_4).toBe(2)
    expect(rollbackSpellSlot).not.toHaveBeenCalled()
  })

  it('confirm with a nullish target is guarded zero-write (EA park idiom) — no dust, no slot, no row, no apply; pending parked armed and recoverable', async () => {
    const { result, pending, cfClearPending } = renderSS()

    // undefined is the EA pin's no-target payload; null/'' hit the identical
    // `!targetName` branch. Production reachability: none — the SecondaryTargetModal
    // confirm CTA is disabled until a row is picked and handleConfirm guards
    // !selected — defense-in-depth twin of the landed EA guard.
    for (const nullish of [undefined, null]) {
      await act(async () => {
        await result.current.handleStoneSkinConfirm(nullish)
      })

      // Zero writes: no Diamond Dust, no lv4 slot, no phantom cast row, no apply.
      expect(consumeMaterial).not.toHaveBeenCalled()
      expect(slotWrites()).toHaveLength(0)
      expect(store.spell_slots_level_4).toBe(3)
      expect(addEntry).not.toHaveBeenCalled()
      expect(applyStoneSkinHandler).not.toHaveBeenCalled()
      // Parked, not dismissed: the guard returns BEFORE the clear — zero writes,
      // pending stays armed and unstamped.
      expect(cfClearPending).not.toHaveBeenCalled()
      expect(pending.slotConsumed).toBeUndefined()
    }

    // Recoverable: a real pick still completes once.
    await act(async () => {
      await result.current.handleStoneSkinConfirm(TARGET)
    })
    expect(consumeMaterial).toHaveBeenCalledTimes(1)
    expect(slotWrites()).toEqual([[CASTER, 'spell_slots_level_4', 2, CAMPAIGN]])
    expect(applyStoneSkinHandler).toHaveBeenCalledTimes(1)
    expect(pending.slotConsumed).toBe(true)
  })

  it('confirm on an unarmed lane (no pending) is a pure no-op — no dust, no slot, no row (criterion 4)', async () => {
    const playerStats = { name: CASTER, class: { name: 'Druid' }, level: 20 }
    const cfClearPending = vi.fn()
    const { result } = renderHook(() =>
      useCustomHandlers({ playerStats, campaignName: CAMPAIGN, cfClearPending, getPending: () => null, setPopupHtml: vi.fn(), characters: [] })
    )

    await act(async () => {
      await result.current.handleStoneSkinConfirm(TARGET)
    })

    expect(consumeMaterial).not.toHaveBeenCalled()
    expect(slotWrites()).toHaveLength(0)
    expect(addEntry).not.toHaveBeenCalled()
    expect(applyStoneSkinHandler).not.toHaveBeenCalled()
    expect(cfClearPending).not.toHaveBeenCalled()
  })
})

// Charter Class A (B5-13 no-fallback law — #1080 slot-level family, S193/#1218
// spellLevel sibling-tail census): the corrupt-pending belt. The retired
// `pending.spellLevel || 0` tails launders a pending with NO spellLevel into a
// fabricated level-0 refund/row; makePending validates spell.level and throws
// on nullish (spellGateHelpers.js:111-114), so the shapes below are ones no
// production arm site can build.
describe('corrupt pending (no spellLevel) — S193/#1218 sibling-tail belt', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    for (const k of Object.keys(store)) delete store[k]
    store.spell_slots_level_4 = 3
    store.spell_slots_level_5 = 1
    sharedCombatSummary.creatures[0].concentration = null
  })

  it('confirm refuses LOUDLY before the dust leg — zero writes, pending stays armed', async () => {
    const { result, pending, cfClearPending } = renderSS()
    pending.spellLevel = null
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

    try {
      await act(async () => {
        await result.current.handleStoneSkinConfirm(TARGET)
      })

      expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining('handleStoneSkinConfirm'))
      expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining('pending.spellLevel is missing'))
      expect(cfClearPending).not.toHaveBeenCalled()
      expect(consumeMaterial).not.toHaveBeenCalled()
      expect(addEntry).not.toHaveBeenCalled()
      expect(applyStoneSkinHandler).not.toHaveBeenCalled()
      expect(slotWrites()).toEqual([])
    } finally {
      consoleSpy.mockRestore()
    }
  })

  it('skip paid-leg refuses the refund pair LOUDLY — no row, no rollback; the dismiss still runs', async () => {
    const { result, pending, cfClearPending } = renderSS()
    pending.spellLevel = null
    pending.slotConsumed = true
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

    try {
      await act(async () => {
        result.current.handleStoneSkinSkip()
      })

      expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining('handleStoneSkinSkip'))
      expect(addEntry).not.toHaveBeenCalled()
      expect(rollbackSpellSlot).not.toHaveBeenCalled()
      expect(slotWrites()).toEqual([])
      // The unpaid-skip law's dismiss-without-money-writes shape: the picker
      // dismiss runs AFTER the paid block; only the money leg is refused.
      expect(cfClearPending).toHaveBeenCalledWith('stoneSkin')
    } finally {
      consoleSpy.mockRestore()
    }
  })
})