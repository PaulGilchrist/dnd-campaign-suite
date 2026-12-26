// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// SP-085: Pass Without Trace confirm previously bypassed prepareSpellCast — no slot
// spent, no concentration tracked. This file is the PWT custom-handler confirm lane:
// it pins the FIVE-POSITIONAL-arg contract of applyPassWithoutTraceEffect (the
// opposite of barkskin's single-object contract — converting it breaks the service),
// the lv2 slot payment, concentration registration on the caster's save DC, the
// cast log, and lane resolution. Covered elsewhere — do NOT re-pin here:
// service internals (+10 bonus build, dedupe/rollback) → passWithoutTraceService.test.js;
// skip-lane inertness → useSpellMetamagicFlow.skip.test.js (PWT row); no-pending
// misfire → useSpellMetamagicFlow.handler-guards.test.js; the custom-lane
// lastSpellCast stamp idiom (B4-6c) → useCustomHandlers.barkskin.test.js (family
// anchor); the corrupt-pending spellLevel belt → useCustomHandlers.stoneSkin.test.js.
import { readFileSync } from 'fs'
import { renderHook, act } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { useCustomHandlers } from './useCustomHandlers.js'
import { applyPassWithoutTraceEffect as mockedApply } from '../../../services/automation/index.js'
import { triggerPrimalCompanionSpellShare as mockedShare } from '../../../services/rules/features/primalCompanionSpellShareService.js'
import { setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js'
import { addEntry } from '../../../services/ui/logService.js'
import { addConcentration } from '../../../services/combat/concentration/concentrationService.js'
import { getCombatSummary } from '../../../services/encounters/combatData.js'
import * as storageService from '../../../services/ui/storage.js'

const CAMPAIGN = 'test-campaign'
const CASTER = 'FeyRanger'
const TARGETS = [CASTER, 'HeroesFeastBard']
const SAVE_DC = 16

const store = {}

vi.mock('../../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}))

vi.mock('../../../services/automation/index.js', () => ({
  applyPassWithoutTraceEffect: vi.fn(() => Promise.resolve({ payload: 'pwt-popup' })),
  applyBarkskinEffect: vi.fn(() => Promise.resolve(null)),
  applyProtectionFromPoisonHandler: vi.fn(() => Promise.resolve(null)),
  applyStoneSkinHandler: vi.fn(() => Promise.resolve(null)),
}))

// PP18: the Share Spells trigger is a CALL-SITE seam here — the service's own
// gates/refusal silence live in primalCompanionSpellShareService.test.js; the
// default null mirrors the service's refusal contract (C-face STOP silence).
vi.mock('../../../services/rules/features/primalCompanionSpellShareService.js', () => ({
  triggerPrimalCompanionSpellShare: vi.fn(() => Promise.resolve(null)),
}))

vi.mock('../../../services/rules/spells/materialComponents.js', () => ({
  consumeMaterial: vi.fn(() => Promise.resolve(true)),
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

// 5e PWT byte-shape (pinned to public/data/spells.json below):
// 2nd level, concentration, self-range with a 30 ft shared area.
const pwtSpell = {
  name: 'Pass Without Trace',
  level: 2,
  concentration: true,
  casting_time: '1 action',
  range: 'Self',
  duration: 'Up to 1 hour',
  automation: {
    type: 'pass_without_trace',
    duration: 'Concentration, up to 1 hour',
    auraRange: 30,
  },
}

function renderPWT() {
  const playerStats = {
    name: CASTER,
    class: { name: 'Ranger' },
    level: 15,
    spellAbilities: { spell_slots_level_2: 3, saveDc: SAVE_DC },
    automation: { passives: [] },
  }
  const cfClearPending = vi.fn()
  const setPopupHtml = vi.fn()
  const pending = {
    spell: pwtSpell,
    spellName: 'Pass Without Trace',
    spellLevel: 2,
    castingTime: '1 action',
    range: 'Self',
    creatureTargets: TARGETS,
  }
  const { result } = renderHook(() =>
    useCustomHandlers({ playerStats, campaignName: CAMPAIGN, cfClearPending, getPending: () => pending, setPopupHtml, characters: [] })
  )
  return { result, cfClearPending, setPopupHtml, playerStats }
}

describe('SP-085 handlePassWithoutTraceConfirm — positional apply + slot payment', () => {
  let ctx, arg

  beforeEach(async () => {
    vi.clearAllMocks()
    for (const k of Object.keys(store)) delete store[k]
    store.spell_slots_level_2 = 3
    sharedCombatSummary.creatures[0].concentration = null
    ctx = renderPWT()

    await act(async () => {
      await ctx.result.current.handlePassWithoutTraceConfirm(TARGETS)
    })

    expect(mockedApply).toHaveBeenCalledTimes(1)
    arg = mockedApply.mock.calls[0]
  })

  it('calls applyPassWithoutTraceEffect with FIVE positional args carrying the lane context, spell by reference', () => {
    // One positional slot per applyPassWithoutTraceEffect(spell, playerStats,
    // campaignName, mapName, targetNames). Converting to barkskin's single-object
    // contract fails this — the service destructures positionally and would read
    // targetNames as undefined (SP-013's barkskin defect, mirrored). The spell
    // rides by reference (bare disk forward): the service reads level/casting_time
    // off the row itself, and the fixture tripwire below pins the row to disk.
    expect(arg).toHaveLength(5)
    expect(arg[0]).toBe(pwtSpell)
    expect(arg[1]).toEqual(expect.objectContaining({ name: CASTER }))
    expect(arg[2]).toBe(CAMPAIGN)
    expect(arg[3]).toBeNull()
    expect(arg[4]).toEqual(TARGETS)
  })

  it('pays exactly ONE lv2 spell slot via prepareSpellCast', () => {
    const slotWrites = setRuntimeValue.mock.calls.filter(c => String(c[1]).startsWith('spell_slots_'))
    expect(slotWrites).toEqual([[CASTER, 'spell_slots_level_2', 2, CAMPAIGN]])
    expect(store.spell_slots_level_2).toBe(2)
  })

  it('registers caster concentration on the caster save DC and persists combatSummary', () => {
    expect(addConcentration).toHaveBeenCalledWith(expect.anything(), CASTER, 'Pass Without Trace', SAVE_DC, null)
    expect(storageService.default.set).toHaveBeenCalledWith('combatSummary', expect.anything(), CAMPAIGN)
    expect(getCombatSummary(CAMPAIGN).creatures.find(c => c.name === CASTER).concentration.spell).toBe('Pass Without Trace')
  })

  it('logs the spell cast to the campaign log', () => {
    expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
      type: 'spell',
      characterName: CASTER,
      spellName: 'Pass Without Trace',
      spellLevel: 2,
      targetName: CASTER,
      targets: TARGETS,
    }))
  })

  it('resolves the lane: clears pending and shows the apply popup payload', () => {
    expect(ctx.cfClearPending).toHaveBeenCalledWith('passWithoutTrace')
    expect(ctx.setPopupHtml).toHaveBeenCalledWith('pwt-popup')
  })
})

// PP18 owner ruling (bug-fix-handoff-notes SESSION 10): the Share Spells success
// popup return renders through this lane's setPopupHtml idiom. Pins: the success
// payload surfaces AFTER the spell popup (single slot, last write wins), the
// null refusal faces stay silent (C-face STOP contract — no popup, no console
// byte), and the rejection leg logs its exact console byte without breaking the
// lane. The service's trigger gates live in primalCompanionSpellShareService.test.js.
describe('PP18 handlePassWithoutTraceConfirm — Share Spells success popup surfacing', () => {
  let consoleError

  const renderAndConfirm = async (shareImpl) => {
    mockedShare.mockImplementation(shareImpl)
    const ctx = renderPWT()
    await act(async () => {
      await ctx.result.current.handlePassWithoutTraceConfirm(TARGETS)
    })
    return ctx
  }

  beforeEach(() => {
    vi.clearAllMocks()
    for (const k of Object.keys(store)) delete store[k]
    store.spell_slots_level_2 = 3
    sharedCombatSummary.creatures[0].concentration = null
    consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    consoleError.mockRestore()
  })

  it('surfaces the share success popup payload after the spell popup, with the exact trigger tuple', async () => {
    const sharePopup = { type: 'popup', payload: { type: 'automation_info', name: 'Share Spells', description: 'Pass Without Trace shared with Primal Companion (Wolf).' } }
    const ctx = await renderAndConfirm(() => Promise.resolve(sharePopup))

    expect(mockedShare).toHaveBeenCalledTimes(1)
    expect(mockedShare).toHaveBeenCalledWith(pwtSpell, { slotLevel: 2 }, ctx.playerStats, CAMPAIGN, null)
    expect(ctx.setPopupHtml).toHaveBeenNthCalledWith(1, 'pwt-popup')
    expect(ctx.setPopupHtml).toHaveBeenNthCalledWith(2, sharePopup.payload)
    expect(ctx.setPopupHtml).toHaveBeenCalledTimes(2)
  })

  it('refusal faces stay silent: a null return shows only the spell popup (C-face STOP contract)', async () => {
    const ctx = await renderAndConfirm(() => Promise.resolve(null))

    expect(mockedShare).toHaveBeenCalledTimes(1)
    expect(ctx.setPopupHtml).toHaveBeenCalledTimes(1)
    expect(ctx.setPopupHtml).toHaveBeenCalledWith('pwt-popup')
    expect(consoleError).not.toHaveBeenCalled()
  })

  it('error leg: a rejecting trigger logs its exact console byte and the lane still resolves', async () => {
    const err = new Error('share boom')
    const ctx = await renderAndConfirm(() => Promise.reject(err))

    expect(consoleError).toHaveBeenCalledWith('[useCustomHandlers] Share Spells trigger failed:', err)
    expect(ctx.cfClearPending).toHaveBeenCalledWith('passWithoutTrace')
    expect(ctx.setPopupHtml).toHaveBeenCalledTimes(1)
    expect(ctx.setPopupHtml).toHaveBeenCalledWith('pwt-popup')
  })
})

describe('PWT fixture vs published data', () => {
  it('fixture byte-shape matches public/data/spells.json Pass Without Trace', () => {
    // Data-authority tripwire: the slot-payment and concentration tests above
    // are only honest while the fixture matches the canonical 5e disk row.
    const spells = JSON.parse(readFileSync('public/data/spells.json', 'utf8'))
    const data = spells.find(s => s.index === 'pass-without-trace' || s.name === 'Pass Without Trace')
    expect({
      level: pwtSpell.level,
      concentration: pwtSpell.concentration,
      casting_time: pwtSpell.casting_time,
      range: pwtSpell.range,
      duration: pwtSpell.duration,
      auraRange: pwtSpell.automation.auraRange,
    }).toEqual({
      level: data.level,
      concentration: data.concentration,
      casting_time: data.casting_time,
      range: data.range,
      duration: data.duration,
      auraRange: data.automation.auraRange,
    })
  })
})