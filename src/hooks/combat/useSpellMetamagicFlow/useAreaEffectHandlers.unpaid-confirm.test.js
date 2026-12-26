// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// SP-005 unpaid-commit gate on the THREE area-effect confirm lanes
// (bug-globe-amf-forcecage-confirm-free-casts-drained-slot, 2026-12-09): the
// 2026-12-01 payment fix made these lanes pay at confirm via a bespoke
// payConfirmSlot but DISCARDED the prepareSpellCast result, so a slot drained by
// a concurrent own-character writer while the picker dwelled (consumeBaseSlot
// honestly spends nothing and reports slotConsumed:false at zero) still committed
// the FULL leveled cast — spell row, effect rows, activeBuffs, clock — for free.
// The fix mirrored the shipped sibling seams; the run-CK consolidation remainder
// then MOVED the three lanes onto the ONE shared seam — they are now built by
// useConfirmableFlow.createConfirmHandler. THIS file therefore renders the REAL
// seam (useConfirmableFlow) feeding the REAL handlers and pins the refusal face
// END-TO-END from the seam itself: an honest slotConsumed:false REFUSES — the
// refusal string is RETURNED (the picker's `picker-unpaid-refusal` transport),
// one automation refusal row, zero slot bytes, no spell row, no execution, and
// pending stays ARMED so the picker stays open for re-selection/Skip. Control
// legs: the paid twin spends exactly one slot, stamps the ONE canonical spell row
// (seam shape: picked targets + paid level), executes, and dismisses the pending.
// Sibling files own the rest of the paid face: dispatch + popup payloads for all
// three lanes (confirm-payloads.test.js), the ruleset envelope (forcecage-
// envelope.test.js), the second-press no-op (slot-payment.test.js), and the
// seam's own payment/refusal mechanics (useConfirmableFlow.unpaid-confirm.test.js).
// THIS file therefore pins only what is LANE-SPECIFIC: the unpaid refusal against
// the REAL prepareSpellCast per lane (each lane's type-key wiring + its derived
// `<spell>_refused` type), and on the paid side the real disk-level slot payment,
// the per-lane B4-6c lastSpellCast stamp call site, and Forcecage's Ruby Dust
// ledger order. Trim pass 2026-12-25: removed the seam-duplicate spell-row field
// pins and the null-resolve popup-noise assertion (popup face owned by
// confirm-payloads.test.js).
import { renderHook, act } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { useConfirmableFlow } from '../useConfirmableFlow.js'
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
  // Arm the pending exactly like spellGates.makePending + the gate extras.
  const pendingData = {
    spell,
    spellName: spell.name,
    spellLevel: spell.level,
    castingTime: spell.casting_time,
    range: spell.range,
    creatureTargets: ['AasimarTest'],
  }
  const setPopupHtml = vi.fn()
  // THE CONSOLIDATION PIN: the handlers are BUILT BY the real shared seam
  // (useConfirmableFlow.createConfirmHandler) — the refusal face below is the
  // seam's, not a lane-local copy.
  const { result } = renderHook(() => {
    const { setPending, getPending, createConfirmHandler, createSkipHandler } =
      useConfirmableFlow(playerStats, CAMPAIGN)
    const area = useAreaEffectHandlers({
      createConfirmHandler,
      createSkipHandler,
      playerStats,
      campaignName: CAMPAIGN,
      setPopupHtml,
    })
    return { ...area, setPending, getPending }
  })
  act(() => {
    result.current.setPending(row.pending, pendingData)
  })
  return { result, setPopupHtml }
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
// B4-6c: the cast-event record (useAreaEffectHandlers.js
// stampConfirmLaneSpellCast — B4-6b's confirm-lane stamp mirrored at the
// area-lane layer).
const castEventWrites = () => setRuntimeValue.mock.calls.filter(c => c[1] === 'lastSpellCast')

describe('Globe/Forcecage/Antimagic Field raw confirms — SP-005 refuse-on-unpaid gate (mid-dwell drain race)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    for (const k of Object.keys(store)) delete store[k]
  })

  for (const row of LANES) {
    it(`${row.spellName}: a mid-dwell drain to 0 refuses — no execution, zero slot bytes, one automation row, pending stays armed`, async () => {
      store[row.slotKey] = 0 // concurrent own-character writer drains the last slot mid-dwell

      const { result, setPopupHtml } = renderLane(row)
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
      // Forcecage's Ruby Dust material is NOT consumed on a refused cast either
      // (the seam's beforeCastLog hook never runs on a refusal).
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
      // Picker stays OPEN: the seam leaves the pending ARMED (re-selection/Skip face).
      expect(result.current.getPending(row.pending)).not.toBeNull()
      // B4-6c: a refused cast stamps NO cast event — a blocked cast is not a
      // cast (#789). The seam's SP-005 refusal returns BEFORE the lane applyFn,
      // so the proceeding-face stamp never runs.
      expect(castEventWrites()).toHaveLength(0)
    })

    it(`${row.spellName}: paid twin spends exactly one slot, stamps one canonical row, executes, clears pending, logs no refusal`, async () => {
      store[row.slotKey] = 2

      const { result } = renderLane(row)
      let refusal
      await act(async () => {
        refusal = await result.current[row.handler](['AasimarTest'])
      })

      expect(refusal).toBeUndefined()
      // Real disk-level payment: exactly one write, the lane's own slot tier.
      expect(slotWrites()).toEqual([[CASTER, row.slotKey, 1, CAMPAIGN]])
      expect(row.executes()).toHaveBeenCalledTimes(1)
      // The seam dismisses the chooser via its own state (no lane-local clear).
      expect(result.current.getPending(row.pending)).toBeNull()
      expect(refusalRows()).toHaveLength(0)
      // ONE canonical spell row (seam-duplicate field shapes are pinned by
      // useConfirmableFlow.unpaid-confirm.test.js — here only the lane-relevant
      // bytes: the picker-chosen targets + the PAID level from the disk row).
      expect(spellRows()).toHaveLength(1)
      expect(spellRows()[0][1]).toEqual(expect.objectContaining({
        type: 'spell',
        characterName: CASTER,
        targets: ['AasimarTest'],
        spellName: row.spellName,
        spellLevel: SPELL_ROWS[row.spellName].level,
      }))
      if (row.spellName === 'Forcecage') {
        // Ruby Dust rides the seam's beforeCastLog: consumed once payment
        // settled and BEFORE the canonical spell row (pre-consolidation order).
        expect(consumeMaterial).toHaveBeenCalledTimes(1)
        expect(consumeMaterial.mock.calls[0].slice(1)).toEqual(['Ruby Dust (1,500 gp)', CAMPAIGN])
        const spellOrder = addEntry.mock.invocationCallOrder[
          addEntry.mock.calls.findIndex(([, e]) => e.type === 'spell')
        ]
        expect(consumeMaterial.mock.invocationCallOrder[0]).toBeLessThan(spellOrder)
      }
      // B4-6c: the PROCEEDING face stamps the campaign cast-event record —
      // exactly ONE write, the #789 record shape, with the SYNC cached-board
      // round (3, the fixture's) — the Mage Slayer gate now sees the cast.
      expect(castEventWrites()).toEqual([[
        'campaign',
        'lastSpellCast',
        { casterName: CASTER, spellName: row.spellName, round: 3, timestamp: expect.any(Number) },
        CAMPAIGN,
      ]])
    })
  }
})
