// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// SP-013: Barkskin cast resolved to ZERO effect — handleBarkskinConfirm called
// applyBarkskinEffect with POSITIONAL args while the function destructures a
// SINGLE object (targetNames always undefined → early return null). This file is
// the custom-handler confirm lane seam: gate→confirm dispatch + popup payload
// live in confirm-payloads.test.js, AC-floor internals in the barkskinHandler
// feature lane. Pinned here (unique to this lane): the object-call contract,
// the lv2 slot payment (SP-085 confirm-lane family), the 2024 no-concentration
// semantics, the cast log row, lane resolution, and skip-lane inertness. The
// custom-lane lastSpellCast stamp idiom (B4-6c) is pinned here as the family
// anchor (see useCustomHandlers.protectionFromPoison.test.js).
import { readFileSync } from 'fs'
import { renderHook, act } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { useCustomHandlers } from './useCustomHandlers.js'
import { applyBarkskinEffect as mockedApply } from '../../../services/automation/index.js'
import { setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js'
import { addEntry } from '../../../services/ui/logService.js'
import { addConcentration } from '../../../services/combat/concentration/concentrationService.js'

const CAMPAIGN = 'test-campaign'
const CASTER = 'Wild_Sage_Druid'
const TARGETS = [CASTER, 'Goblin 1']
const CHARACTERS = [{ name: CASTER, computedStats: { armorClass: 9 } }]

const store = {}

vi.mock('../../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}))

vi.mock('../../../services/automation/index.js', () => ({
  applyBarkskinEffect: vi.fn(() => Promise.resolve({ payload: 'barkskin-popup' })),
  applyPassWithoutTraceEffect: vi.fn(() => Promise.resolve(null)),
  applyProtectionFromPoisonHandler: vi.fn(() => Promise.resolve(null)),
  applyStoneSkinHandler: vi.fn(() => Promise.resolve(null)),
}))

vi.mock('../../../services/rules/spells/materialComponents.js', () => ({
  consumeMaterial: vi.fn(() => Promise.resolve(true)),
}))

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn((name, key) => store[key]),
  setRuntimeValue: vi.fn((name, key, value) => { store[key] = value }),
}))

const sharedCombatSummary = {
  creatures: [{ name: CASTER, concentration: null }],
  // B4-6c: the confirm-lane cast-event stamp reads this cached-board round.
  round: 3,
}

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

// 2024 barkskin byte-shape (pinned to public/data/2024/spells.json below):
// Bonus Action, NOT concentration, 1 hour.
const barkskinSpell = {
  name: 'Barkskin',
  level: 2,
  concentration: false,
  casting_time: 'Bonus Action',
  range: 'Touch',
  duration: '1 hour',
}

function renderBarkskin() {
  const playerStats = { name: CASTER, class: { name: 'Druid' }, level: 20, spellAbilities: { spell_slots_level_2: 3 } }
  const cfClearPending = vi.fn()
  const setPopupHtml = vi.fn()
  const pending = {
    spell: barkskinSpell,
    spellName: 'Barkskin',
    spellLevel: 2,
    castingTime: 'Bonus Action',
    range: 'Touch',
    creatureTargets: TARGETS,
  }
  const { result } = renderHook(() =>
    useCustomHandlers({ playerStats, campaignName: CAMPAIGN, cfClearPending, getPending: () => pending, setPopupHtml, characters: CHARACTERS })
  )
  return { result, cfClearPending, setPopupHtml }
}

describe('SP-013 handleBarkskinConfirm — object-call contract + payment', () => {
  let ctx, arg

  beforeEach(async () => {
    vi.clearAllMocks()
    for (const k of Object.keys(store)) delete store[k]
    store.spell_slots_level_2 = 3
    ctx = renderBarkskin()

    await act(async () => {
      await ctx.result.current.handleBarkskinConfirm(TARGETS)
    })

    expect(mockedApply).toHaveBeenCalledTimes(1)
    arg = mockedApply.mock.calls[0][0]
  })

  it('applies with a SINGLE object arg carrying the full lane context (the positional call that caused SP-013 fails this)', () => {
    // SP-013: the positional call passed 5 args, so applyBarkskinEffect's
    // single-object destructure saw targetNames undefined and returned null —
    // every cast resolved to zero effect. One arg, every field the callee
    // destructures must ride on it.
    expect(mockedApply.mock.calls[0]).toHaveLength(1)
    expect(arg).toEqual(expect.objectContaining({
      targetNames: TARGETS,
      campaignName: CAMPAIGN,
      playerStats: expect.objectContaining({ name: CASTER }),
      characters: CHARACTERS,
      action: { name: 'Barkskin', spell: barkskinSpell, automation: { type: 'barkskin', range: 'Touch' } },
    }))
  })

  it('pays exactly ONE lv2 spell slot via prepareSpellCast', () => {
    const slotWrites = setRuntimeValue.mock.calls.filter(c => String(c[1]).startsWith('spell_slots_'))
    expect(slotWrites).toEqual([[CASTER, 'spell_slots_level_2', 2, CAMPAIGN]])
    expect(store.spell_slots_level_2).toBe(2)
  })

  it('stamps the campaign lastSpellCast record with the cached-board round (B4-6c)', () => {
    // B4-6c: the custom-lane confirm-lane cast-event stamp — the proceeding
    // face writes exactly ONE campaign cast record (the #789 shape) carrying
    // the SYNC cached-board round (3, the fixture's): the Mage Slayer gate
    // (reactionDamageHandler gateNearbySpellCast) now sees the cast. The
    // skip face stays zero-write (pinned below) and the no-target guard
    // faces stamp nothing (guard-before-cast).
    expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'lastSpellCast', {
      casterName: CASTER,
      spellName: 'Barkskin',
      round: 3,
      timestamp: expect.any(Number),
    }, CAMPAIGN)
  })

  it('does NOT register concentration for the 2024 non-concentration spell', () => {
    // prepareSpellCast's only concentration writer is concentrationService
    // .addConcentration, gated on spell.concentration — false on the 2024
    // barkskin row (the 5e twin still registers via the same seam).
    expect(addConcentration).not.toHaveBeenCalled()
  })

  it('logs the spell cast to the campaign log', () => {
    expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
      type: 'spell',
      characterName: CASTER,
      spellName: 'Barkskin',
      targetName: TARGETS[0],
      targets: TARGETS,
    }))
  })

  it('resolves the lane: clears pending and shows the apply popup payload', () => {
    expect(ctx.cfClearPending).toHaveBeenCalledWith('barkskin')
    expect(ctx.setPopupHtml).toHaveBeenCalledWith('barkskin-popup')
  })
})

describe('handleBarkskinSkip — inert lane', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    for (const k of Object.keys(store)) delete store[k]
    store.spell_slots_level_2 = 3
  })

  it('clears pending without applying, paying, logging a cast, or popping up', () => {
    const { result, cfClearPending, setPopupHtml } = renderBarkskin()
    result.current.handleBarkskinSkip()

    expect(cfClearPending).toHaveBeenCalledWith('barkskin')
    expect(mockedApply).not.toHaveBeenCalled()
    expect(setRuntimeValue).not.toHaveBeenCalled()
    expect(addEntry).not.toHaveBeenCalled()
    expect(setPopupHtml).not.toHaveBeenCalled()
  })
})

describe('barkskin fixture vs published data', () => {
  it('fixture byte-shape matches public/data/2024/spells.json Barkskin', () => {
    // Data-authority tripwire: the no-concentration semantics test above is
    // only honest while the fixture matches the canonical 2024 disk row.
    const spells = JSON.parse(readFileSync('public/data/2024/spells.json', 'utf8'))
    const data = spells.find(s => s.index === 'barkskin')
    expect({
      level: barkskinSpell.level,
      concentration: barkskinSpell.concentration,
      casting_time: barkskinSpell.casting_time,
      range: barkskinSpell.range,
      duration: barkskinSpell.duration,
    }).toEqual({
      level: data.level,
      concentration: data.concentration,
      casting_time: data.casting_time,
      range: data.range,
      duration: data.duration,
    })
  })
})
