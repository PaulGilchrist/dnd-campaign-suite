// @maintained-by-ai 2026-12-09
// SP-005 unpaid-commit gate on the THREE raw area-effect confirm seams
// (bug-globe-amf-forcecage-confirm-free-casts-drained-slot, 2026-12-09): the
// 2026-12-01 payment fix made these lanes pay at confirm via payConfirmSlot but
// DISCARDED the prepareSpellCast result, so a slot drained by a concurrent
// own-character writer while the picker dwelled (consumeBaseSlot honestly spends
// nothing and reports slotConsumed:false at zero) still committed the FULL
// leveled cast — spell row, effect rows, activeBuffs, clock — for free. They now
// mirror the shipped sibling seams (useConfirmableFlow.createConfirmHandler,
// handleTruePolymorphPathSelect): an honest slotConsumed:false REFUSES — one
// automation refusal row, zero slot bytes, no spell row, no execution, and
// pending stays ARMED so the picker stays open for re-selection/Skip (the refusal
// string is RETURNED for the modal's `picker-unpaid-refusal` face). Control legs:
// the paid twin spends exactly one slot and executes.
// Sibling file `useAreaEffectHandlers.slot-payment.test.js` owns the payment CALL
// shape (it stubs prepareSpellCast with an unstamped metaCtx → never refuses);
// THIS file owns the unpaid REFUSAL branch against the REAL service.
import { renderHook, act } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { useAreaEffectHandlers } from './useAreaEffectHandlers.js'
import { addEntry } from '../../../services/ui/logService.js'
import { setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js'
import { consumeMaterial } from '../../../services/rules/spells/materialComponents.js'
import { executeHandler } from '../../../services/automation/index.js'
import { triggerForcecage } from '../../../services/rules/features/forcecageService.js'

const CAMPAIGN = 'test-campaign'
const CASTER = 'DivinationWizard'

const store = {}

vi.mock('../../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}))

// REAL prepareSpellCast + REAL resolveUnpaidConfirmRefusal/addUnpaidCastRefusalRow
// run (no spellPreparationService / useConfirmableFlow mock): the refusal copy and
// the `<spell>_refused` row type must come from the shipped leaves, not a stub.
vi.mock('../../../services/rules/spells/materialComponents.js', () => ({
  getConsumedMaterial: vi.fn(() => null),
  hasMaterial: vi.fn(() => true),
  consumeMaterial: vi.fn(() => Promise.resolve(true)),
  getMaterialRequirementMessage: vi.fn(() => null),
}))

vi.mock('../../../services/automation/index.js', () => ({
  executeHandler: vi.fn(() => Promise.resolve(null)),
}))

vi.mock('../../../services/rules/features/forcecageService.js', () => ({
  triggerForcecage: vi.fn(() => Promise.resolve(null)),
}))

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn((name, key) => store[key]),
  setRuntimeValue: vi.fn((name, key, value) => { store[key] = value }),
  claimOncePerRoundLatch: vi.fn(() => true),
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

// Disk rows are the ground truth the picker arms: Globe lv6 / Forcecage lv7 /
// Antimagic Field lv8 (identical levels in both ruleset files).
const SPELL_ROWS = Object.fromEntries(
  JSON.parse(readFileSync('public/data/spells.json', 'utf8')).map((s) => [s.name, s])
)

const LANES = [
  {
    spellName: 'Globe of Invulnerability',
    pending: 'globe',
    handler: 'handleGlobeConfirm',
    slotKey: 'spell_slots_level_6',
    refusalType: 'globe_of_invulnerability_refused',
    executes: () => executeHandler,
  },
  {
    spellName: 'Forcecage',
    pending: 'forcecage',
    handler: 'handleForcecageConfirm',
    slotKey: 'spell_slots_level_7',
    refusalType: 'forcecage_refused',
    executes: () => triggerForcecage,
  },
  {
    spellName: 'Antimagic Field',
    pending: 'antimagicField',
    handler: 'handleAntimagicFieldConfirm',
    slotKey: 'spell_slots_level_8',
    refusalType: 'antimagic_field_refused',
    executes: () => executeHandler,
  },
]

function renderLane(row, playerStats = makePlayerStats()) {
  const spell = SPELL_ROWS[row.spellName]
  const pending = {
    spell,
    spellName: spell.name,
    spellLevel: spell.level,
    castingTime: spell.casting_time,
    range: spell.range,
    creatureTargets: ['AasimarTest'],
  }
  let cleared = false
  const cfClearPending = vi.fn(() => { cleared = true })
  const getPending = (type) => (type === row.pending && !cleared ? pending : null)
  const setPopupHtml = vi.fn()
  const { result } = renderHook(() =>
    useAreaEffectHandlers({
      createSkipHandler: () => vi.fn(),
      playerStats,
      campaignName: CAMPAIGN,
      cfClearPending,
      getPending,
      setPopupHtml,
    })
  )
  return { result, cfClearPending, setPopupHtml }
}

function makePlayerStats() {
  return {
    name: CASTER,
    class: { name: 'Wizard' },
    level: 20,
    spellAbilities: { spell_slots_level_6: 2, spell_slots_level_7: 2, spell_slots_level_8: 2 },
  }
}

const slotWrites = () => setRuntimeValue.mock.calls.filter(c => String(c[1]).startsWith('spell_slots_'))
const refusalRows = () => addEntry.mock.calls.filter(([, e]) => String(e.automationType || '').endsWith('_refused'))
const spellRows = () => addEntry.mock.calls.filter(([, e]) => e.type === 'spell')

describe('Globe/Forcecage/Antimagic Field raw confirms — SP-005 refuse-on-unpaid gate (mid-dwell drain race)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    for (const k of Object.keys(store)) delete store[k]
  })

  for (const row of LANES) {
    it(`${row.spellName}: a mid-dwell drain to 0 refuses — no execution, zero slot bytes, one automation row, pending stays armed`, async () => {
      store[row.slotKey] = 0 // concurrent own-character writer drains the last slot mid-dwell

      const { result, cfClearPending, setPopupHtml } = renderLane(row)
      let refusal
      await act(async () => {
        refusal = await result.current[row.handler](['AasimarTest'])
      })

      // Honest refusal copy (the shared leaf's wording), RETURNED so the picker
      // renders its `picker-unpaid-refusal` face.
      expect(refusal).toBe(`No spell slot available at level ${SPELL_ROWS[row.spellName].level} — ${row.spellName} refused.`)
      // Nothing executes and no popup follows.
      expect(row.executes()).not.toHaveBeenCalled()
      expect(setPopupHtml).not.toHaveBeenCalled()
      // Forcecage's Ruby Dust material is NOT consumed on a refused cast either.
      expect(consumeMaterial).not.toHaveBeenCalled()
      // Zero slot bytes.
      expect(slotWrites()).toHaveLength(0)
      expect(store[row.slotKey]).toBe(0)
      // Zero spell cast rows — the gate-refused-phantom-cast-row family law.
      expect(spellRows()).toHaveLength(0)
      // Exactly ONE audit row for the refused press.
      expect(refusalRows()).toHaveLength(1)
      expect(refusalRows()[0][1]).toEqual(expect.objectContaining({
        type: 'automation',
        characterName: CASTER,
        automationType: row.refusalType,
        name: row.spellName,
        description: `${CASTER} — No spell slot available at level ${SPELL_ROWS[row.spellName].level} — ${row.spellName} refused.`,
      }))
      // Picker stays OPEN: pending is NOT cleared (re-selection/Skip face).
      expect(cfClearPending).not.toHaveBeenCalled()
    })

    it(`${row.spellName}: paid twin spends exactly one slot, executes, clears pending, logs no refusal`, async () => {
      store[row.slotKey] = 2

      const { result, cfClearPending } = renderLane(row)
      let refusal
      await act(async () => {
        refusal = await result.current[row.handler](['AasimarTest'])
      })

      expect(refusal).toBeUndefined()
      expect(slotWrites()).toEqual([[CASTER, row.slotKey, 1, CAMPAIGN]])
      expect(row.executes()).toHaveBeenCalledTimes(1)
      expect(cfClearPending).toHaveBeenCalledWith(row.pending)
      expect(refusalRows()).toHaveLength(0)
      expect(spellRows()).toHaveLength(1)
    })
  }
})
