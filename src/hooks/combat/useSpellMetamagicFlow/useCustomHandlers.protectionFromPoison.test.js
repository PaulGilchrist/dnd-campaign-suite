// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// SP-095: Protection from Poison confirm previously bypassed prepareSpellCast — no
// slot spent. This file is the PFP custom-handler CONFIRM seam: it runs the REAL
// prepareSpellCast (slot payment + spend log) and pins the FIVE-POSITIONAL-arg
// contract of applyProtectionFromPoisonHandler (action, playerStats, campaignName,
// mapName, result) as ONE full-shape dispatch pin — the synthesized automation
// must carry the disk row's AUTHORED duration ('1 hour', #1089) and range (#1092)
// because the real handler validate-firsts both and refuses a row missing either
// with zero writes (the retired `|| '1 hour'` / `|| 'Touch'` fabrications are
// gone) — plus the RAW 2024 no-concentration rule and the lane lifecycle
// (confirm clears pending; a skip AFTER the paid confirm never refunds the slot).
// The spell fixture is DERIVED from the canonical public/data/2024/spells.json row
// (Data Authority: disk is the single source — the fixture can never silently
// drift, and every pin below runs against the authored bytes: lv2,
// concentration:false, Action, Touch, 1 hour, automation.duration '1 hour').
// Skip-lane money semantics for the UNPAID gate and the guard-before-log
// empty-payload edges live in ../useSpellMetamagicFlow.special-paths.rollback.test.js;
// popup payload authority lives in ./confirm-payloads.test.js; the custom-lane
// lastSpellCast stamp idiom (B4-6c) is pinned by the barkskin sibling — none of
// these are re-pinned here.
import { renderHook, act } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { useCustomHandlers } from './useCustomHandlers.js'
import { applyProtectionFromPoisonHandler as mockedApply } from '../../../services/automation/index.js'
import { setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js'
import { addEntry } from '../../../services/ui/logService.js'
import { addConcentration } from '../../../services/combat/concentration/concentrationService.js'
import { getCombatSummary } from '../../../services/encounters/combatData.js'
import { rollbackSpellSlot } from '../useConfirmableFlow.js'
import spells2024 from '../../../../public/data/2024/spells.json'

const CAMPAIGN = 'test-campaign'
const CASTER = 'Divine_Cleric'
const TARGET = 'AasimarTest'

const store = {}

vi.mock('../../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}))

vi.mock('../../../services/automation/index.js', () => ({
  applyPassWithoutTraceEffect: vi.fn(() => Promise.resolve(null)),
  applyBarkskinEffect: vi.fn(() => Promise.resolve(null)),
  applyProtectionFromPoisonHandler: vi.fn(() => Promise.resolve(null)),
  applyStoneSkinHandler: vi.fn(() => Promise.resolve(null)),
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

// Fixture DERIVED from the canonical 2024 disk row (see header): the lane
// consumes name/level/concentration/casting_time/range/duration/automation only.
const diskRow = spells2024.find(s => s.index === 'protection-from-poison')
if (!diskRow) throw new Error('PFP fixture: protection-from-poison row missing from public/data/2024/spells.json')

const pfpSpell = {
  name: diskRow.name,
  level: diskRow.level,
  concentration: diskRow.concentration,
  casting_time: diskRow.casting_time,
  range: diskRow.range,
  duration: diskRow.duration,
  automation: diskRow.automation,
}

const pending = {
  spell: pfpSpell,
  spellName: diskRow.name,
  spellLevel: diskRow.level,
  castingTime: diskRow.casting_time,
  range: diskRow.range,
  creatureTargets: [TARGET, CASTER],
}

function renderPfp() {
  const playerStats = { name: CASTER, class: { name: 'Cleric' }, level: 17, spellAbilities: { spell_slots_level_2: 3, saveDc: 17 } }
  const cfClearPending = vi.fn()
  const setPopupHtml = vi.fn()
  const { result } = renderHook(() =>
    useCustomHandlers({ playerStats, campaignName: CAMPAIGN, cfClearPending, getPending: () => pending, setPopupHtml, characters: [] })
  )
  return { result, cfClearPending, setPopupHtml }
}

describe('SP-095 handleProtectionFromPoisonConfirm — pay-at-confirm + apply seam', () => {
  let ctx

  beforeEach(async () => {
    vi.clearAllMocks()
    for (const k of Object.keys(store)) delete store[k]
    store.spell_slots_level_2 = 3
    sharedCombatSummary.creatures[0].concentration = null
    ctx = renderPfp()

    await act(async () => {
      await ctx.result.current.handleProtectionFromPoisonConfirm([TARGET])
    })

    expect(mockedApply).toHaveBeenCalledTimes(1)
  })

  // ONE full-shape pin of the FIVE-positional contract of
  // applyProtectionFromPoisonHandler(action, playerStats, campaignName, mapName,
  // result) — toHaveBeenCalledWith matches the exact argument list (arity
  // included), so barkskin's single-object call shape fails this too. The
  // hand-written expected bytes are the regression pins: the synthesized
  // automation must thread the disk row's AUTHORED duration ('1 hour', #1089)
  // and range (#1092) — the real handler validate-firsts both and refuses a row
  // missing either with zero writes.
  it('dispatches the handler with the full five-positional lane context', () => {
    expect(mockedApply).toHaveBeenCalledWith(
      {
        name: 'Protection from Poison',
        spell: pfpSpell,
        automation: { type: 'protection_from_poison', range: 'Touch', duration: '1 hour' },
      },
      expect.objectContaining({ name: CASTER }),
      CAMPAIGN,
      null,
      { targetName: TARGET },
    )
  })

  it('pays exactly ONE lv2 spell slot via the real prepareSpellCast', () => {
    const slotWrites = setRuntimeValue.mock.calls.filter(c => String(c[1]).startsWith('spell_slots_'))
    expect(slotWrites).toEqual([[CASTER, 'spell_slots_level_2', 2, CAMPAIGN]])
    expect(store.spell_slots_level_2).toBe(2)
  })

  it('logs the spell cast and the slot-spend ability_use entry', () => {
    expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
      type: 'spell',
      characterName: CASTER,
      targetName: TARGET,
      spellName: 'Protection from Poison',
      spellLevel: 2,
      castingTime: 'Action',
    }))
    const spendLog = addEntry.mock.calls
      .map(c => c[1])
      .find(e => e && e.type === 'ability_use' && /Expended a level 2 spell slot/.test(e.description))
    expect(spendLog).toBeTruthy()
    expect(spendLog.characterName).toBe(CASTER)
  })

  it('imposes NO caster concentration (spell data concentration:false, RAW 2024)', () => {
    expect(addConcentration).not.toHaveBeenCalled()
    const caster = getCombatSummary(CAMPAIGN).creatures.find(c => c.name === CASTER)
    expect(caster.concentration).toBeNull()
  })

  // Lane lifecycle: the confirm resolves the chooser, and the SP-095 money law —
  // a skip AFTER the paid confirm never refunds the slot (the gate never spends;
  // confirm pays). The UNPAID skip is owned by special-paths.rollback.test.js.
  it('resolves the lane: confirm clears pending; a skip after the paid confirm never rolls the slot back', () => {
    expect(ctx.cfClearPending).toHaveBeenCalledWith('protectionFromPoison')

    act(() => {
      ctx.result.current.handleProtectionFromPoisonSkip()
    })

    expect(store.spell_slots_level_2).toBe(2)
    expect(rollbackSpellSlot).not.toHaveBeenCalled()
  })
})