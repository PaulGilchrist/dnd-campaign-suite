// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Resistance lane internals for useTwoStageHandlers — per-handler ownership.
// Sibling ownership (de-duplicated against — do NOT re-pin here):
//   • ../useSpellMetamagicFlow.gate-two-stage.test.js — flow orchestration,
//     the stage machine, armed-skip zero-writes (incl. setRuntimeValue — the
//     B4-6c "skip stamps nothing" face), the unguarded no-target contract, and
//     the 5e type-select misfire.
//   • useSpellMetamagicFlow.handler-guards.test.js — no-pending misfire guards
//     (a second confirm after clear rides the same `!pending` early return).
//   • confirm-payloads.test.js — full-hook two-stage COMPLETION + no-popup.
//   • useSpellMetamagicFlow.gate.test.js — gate-side S116 damageTypes
//     validate-first + pending.damageTypes threading.
// This file owns the RESISTANCE lane's unique contracts:
//   1. run2#1733 target normalization — the EXACT cast row + EXACT synthesized
//      apply payload on BOTH faces: with-target logs targetName/targets from
//      the selection and applies once per target; no-target logs
//      targetName:null + targets:[] and NEVER calls applyResistanceEffect.
//   2. B4-6c cast-event stamp — the confirm-lane lastSpellCast write follows
//      each cast row on BOTH faces (round from the SYNC cached board).
//   3. Zero-pay — Resistance is a FREE_CAST_SPELLS cantrip: no
//      prepareSpellCast/rollbackSpellSlot activity on either confirm face.
//   4. B1-3 ruleset split — the 2014/5e save_bonus SINGLE-STAGE completion
//      (target-select casts; the 2024 damage_reduction chooser is pinned by
//      the gate flow test, the 5e type-select misfire by gate-two-stage).
//   5. S193/#1218 corrupt-pending belt — the two-stage lane's
//      refuseCorruptPendingSpellLevel seams (the simple/multi-target seams are
//      pinned in useSimpleSpellHandlers.corrupt-pending.test.js /
//      useMultiTargetHandler.test.js).
// Data authority: public/data/2024/spells.json resistance — lv0 Abjuration,
// 1 action, Touch, concentration, "Up to 1 minute". The hook never reads
// spell.automation — it synthesizes the apply object inline (pinned below).
import { renderHook, act } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { useTwoStageHandlers } from './useTwoStageHandlers.js'
import { rollbackSpellSlot } from '../useConfirmableFlow.js'
import { addEntry } from '../../../services/ui/logService.js'
import { applyResistanceEffect, applyResistanceSaveBonusEffect } from '../../../services/automation/index.js'
import { prepareSpellCast } from '../../../services/rules/spells/spellPreparationService.js'
import { setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js'

vi.mock('../../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}))

vi.mock('../useConfirmableFlow.js', () => ({
  rollbackSpellSlot: vi.fn(),
}))

vi.mock('../../../services/automation/index.js', () => ({
  applyProtectionFromEnergyHandler: vi.fn(() => Promise.resolve(null)),
  applyResistanceEffect: vi.fn(() => Promise.resolve(null)),
  applyResistanceSaveBonusEffect: vi.fn(() => Promise.resolve(null)),
  applyEnhanceAbilityEffect: vi.fn(() => Promise.resolve(null)),
}))

vi.mock('../../../services/rules/spells/spellPreparationService.js', () => ({
  prepareSpellCast: vi.fn(() => Promise.resolve({ slotConsumed: true, modifiedSpell: {} })),
  isFreeCastAuthorized: vi.fn(() => false),
}))

// B4-6c: the two-stage confirm lanes stamp the campaign cast-event record
// (useTwoStageHandlers.js stampConfirmLaneSpellCast) — the store is observed
// here, and the stamp's round comes from the SYNC cached board (3).
vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}))

vi.mock('../../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => ({ creatures: [], round: 3 })),
}))

const CAMPAIGN = 'test-campaign'
const CASTER = 'ClericOfTempus'
const TARGET = 'GoblinC'

// The 2024 disk row (public/data/2024/spells.json). The lane passes `spell`
// through to the apply payload (pinned by reference) and never reads its
// automation — the apply object is synthesized inline (resistanceAutomation).
const resistanceSpell = {
  index: 'resistance',
  name: 'Resistance',
  level: 0,
  school: 'Abjuration',
  concentration: true,
  duration: 'Up to 1 minute',
  casting_time: '1 action',
  range: 'Touch',
  automation: { type: 'damage_reduction', reductionExpression: '1d4' },
}

// The hook builds this apply object itself (deliberately WITHOUT the spell
// automation's casting_time key) — pinned exactly as constructed.
const resistanceAutomation = {
  type: 'damage_reduction',
  reductionExpression: '1d4',
  damageTypes: [],
  trigger: 'damage_taken_of_chosen_resistance_type',
}

// ONE rig for the whole lane. The pending carries ONLY the keys this lane
// reads (effectMode/slotConsumed ride in via overrides — the gate is the sole
// producer and always stamps effectMode; the gate-consumed keys range/
// creatureTargets/damageTypes are pinned in the gate tests). The clear
// callback drives getPending: a stage that stays null after confirm is the
// observable pending-clear proof (a missed clear lets the arm effect re-open
// the stage from null back to 'target').
function renderResistance(pendingExtra = {}) {
  const playerStats = { name: CASTER, class: { name: 'Cleric' }, level: 3, spellAbilities: { saveDc: 13 } }
  const pending = {
    spell: resistanceSpell,
    spellName: resistanceSpell.name,
    spellLevel: resistanceSpell.level,
    castingTime: resistanceSpell.casting_time,
    ...pendingExtra,
  }
  let cleared = false
  const cfClearPending = vi.fn(() => { cleared = true })
  const getPending = (type) => (type === 'resistance' && !cleared ? pending : null)
  const { result } = renderHook(() =>
    useTwoStageHandlers({
      playerStats,
      campaignName: CAMPAIGN,
      cfClearPending,
      getPending,
      setPopupHtml: vi.fn(),
    })
  )
  return { result, playerStats, cfClearPending }
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('Resistance two-stage confirm — run2#1733 normalization + B4-6c stamp + zero-pay', () => {
  it('with-target face: exact cast row + synthesized apply payload + stamp; pays nothing, resets state', async () => {
    const { result, playerStats } = renderResistance()

    // Stage-machine entry: the gate arms pending and opens at 'target'.
    expect(result.current.resistanceStage).toBe('target')

    await act(async () => {
      result.current.handleResistanceTargetSelect(TARGET)
    })
    expect(result.current.resistanceStage).toBe('type')

    await act(async () => {
      await result.current.handleResistanceTypeSelect('Fire')
    })

    // The exact cast-row bytes (the sibling gate/confirm tests pin only
    // objectContaining shapes — the byte row is owned here).
    expect(addEntry).toHaveBeenCalledTimes(1)
    expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, {
      type: 'spell',
      characterName: CASTER,
      targetName: TARGET,
      targets: [TARGET],
      spellName: 'Resistance',
      spellLevel: 0,
      castingTime: '1 action',
      timestamp: expect.any(Number),
    })

    // The synthesized apply object, positional arity included.
    expect(applyResistanceEffect).toHaveBeenCalledTimes(1)
    expect(applyResistanceEffect).toHaveBeenCalledWith(
      { name: 'Resistance', spell: resistanceSpell, automation: resistanceAutomation },
      playerStats,
      CAMPAIGN,
      TARGET,
      'Fire',
    )

    // B4-6c: the confirm-lane cast-event stamp follows the row, with the round
    // from the SYNC cached board.
    expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'lastSpellCast', {
      casterName: CASTER,
      spellName: 'Resistance',
      round: 3,
      timestamp: expect.any(Number),
    }, CAMPAIGN)

    // Free-cast cantrip lane: no slot activity on either face. The confirm
    // clears the lane observably (stage stays null — a missed clear lets the
    // arm effect re-open the stage) and resets the selection state.
    expect(prepareSpellCast).not.toHaveBeenCalled()
    expect(rollbackSpellSlot).not.toHaveBeenCalled()
    expect(result.current.resistanceStage).toBeNull()
    expect(result.current.resistanceSelectedTargets).toEqual([])
  })

  it('no-target face: targetName:null + targets:[] row + stamp; NEVER applies the effect; pays nothing', async () => {
    const { result } = renderResistance()
    // No stage-1 select — Resistance has no target guard (gate-two-stage.test.js
    // pins the unguarded contract), so the selection state at rest is [].
    expect(result.current.resistanceSelectedTargets).toEqual([])

    await act(async () => {
      await result.current.handleResistanceTypeSelect('Fire')
    })

    // Every automation logs: the cast row still lands, with the intended
    // `targets[0] || null` fallback actually firing (null, not []) — run2#1733.
    expect(addEntry).toHaveBeenCalledTimes(1)
    expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, {
      type: 'spell',
      characterName: CASTER,
      targetName: null,
      targets: [],
      spellName: 'Resistance',
      spellLevel: 0,
      castingTime: '1 action',
      timestamp: expect.any(Number),
    })

    // The effect loop over targets=[] runs zero times — the leaked `[[]]`
    // iteration is gone.
    expect(applyResistanceEffect).not.toHaveBeenCalled()

    // The no-target face is NOT a blocked face: the stamp follows the row.
    expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'lastSpellCast', {
      casterName: CASTER,
      spellName: 'Resistance',
      round: 3,
      timestamp: expect.any(Number),
    }, CAMPAIGN)

    // Zero-pay + the observable clear + selection reset.
    expect(prepareSpellCast).not.toHaveBeenCalled()
    expect(rollbackSpellSlot).not.toHaveBeenCalled()
    expect(result.current.resistanceStage).toBeNull()
    expect(result.current.resistanceSelectedTargets).toEqual([])
  })
})

// B1-3 (owner ruling 2026-12-20 — resistance-ruleset-aware): the 2014/5e lane.
// The gate arms effectMode 'save_bonus' for 5e/ruleset-ABSENT casters (the
// app-wide default) — NO damage-type chooser: the cast COMPLETES at
// target-select (the target adds a d4 to one saving throw of its choice, then
// the spell ends).
describe('B1-3 — 2014/5e save-bonus lane (effectMode save_bonus)', () => {
  it('target-select COMPLETES the cast — single stage, the 2014 apply, the cast row, the stamp', async () => {
    const { result, playerStats } = renderResistance({ effectMode: 'save_bonus' })
    expect(result.current.resistanceStage).toBe('target')

    await act(async () => {
      await result.current.handleResistanceTargetSelect(TARGET)
    })

    // Single-stage completion: the stage machine never opens 'type' and the
    // selection state stays at rest ([]).
    expect(result.current.resistanceStage).toBeNull()
    expect(result.current.resistanceSelectedTargets).toEqual([])

    // The cast row lands with the selected target — the 2024 lane's row shape.
    expect(addEntry).toHaveBeenCalledTimes(1)
    expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, {
      type: 'spell',
      characterName: CASTER,
      targetName: TARGET,
      targets: [TARGET],
      spellName: 'Resistance',
      spellLevel: 0,
      castingTime: '1 action',
      timestamp: expect.any(Number),
    })

    // The 2014 apply dispatches with the NEW automation type — never the 2024
    // damage_reduction applier (the defect class B1-3 fixes).
    expect(applyResistanceSaveBonusEffect).toHaveBeenCalledTimes(1)
    expect(applyResistanceSaveBonusEffect).toHaveBeenCalledWith(
      { name: 'Resistance', spell: resistanceSpell, automation: { type: 'resistance_save_bonus' } },
      playerStats,
      CAMPAIGN,
      TARGET,
    )
    expect(applyResistanceEffect).not.toHaveBeenCalled()

    // The B4-6c cast-event stamp follows the row (confirm-lane idiom).
    expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'lastSpellCast', {
      casterName: CASTER,
      spellName: 'Resistance',
      round: 3,
      timestamp: expect.any(Number),
    }, CAMPAIGN)
  })
})

// Charter Class A (B5-13 no-fallback law — #1080 slot-level family, S193/#1218
// spellLevel sibling-tail census): the corrupt-pending belt. The retired
// `pending.spellLevel || 0` tails launders a pending with NO spellLevel into a
// fabricated level-0 refund/row; makePending validates spell.level and throws
// on nullish (spellGateHelpers.js:111-114), so the corrupt face is one no
// production arm site can build. The guard (refuseCorruptPendingSpellLevel)
// refuses LOUDLY at the seam — the healthy cantrip lane (spellLevel 0, pinned
// above) flows through `== null` byte-identical.
describe('corrupt pending (no spellLevel) — S193/#1218 sibling-tail belt', () => {
  it('type-select refuses the cast row LOUDLY — zero writes, pending stays armed', async () => {
    const { result, cfClearPending } = renderResistance({ spellLevel: null })
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

    try {
      await act(async () => {
        await result.current.handleResistanceTypeSelect('Fire')
      })

      expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining('handleResistanceTypeSelect'))
      expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining('pending.spellLevel is missing'))
      expect(cfClearPending).not.toHaveBeenCalled()
      expect(addEntry).not.toHaveBeenCalled()
      expect(applyResistanceEffect).not.toHaveBeenCalled()
      expect(result.current.resistanceStage).toBe('target')
    } finally {
      consoleSpy.mockRestore()
    }
  })

  it('skip paid-leg refuses the refund pair LOUDLY — no rollback, no row; the dismiss still runs', async () => {
    const { result, cfClearPending } = renderResistance({ spellLevel: null, slotConsumed: true })
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

    try {
      await act(async () => {
        result.current.handleResistanceSkip()
      })

      expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining('handleResistanceSkip'))
      expect(rollbackSpellSlot).not.toHaveBeenCalled()
      expect(addEntry).not.toHaveBeenCalled()
      // The unpaid-skip law's dismiss-without-money-writes shape: the picker
      // dismiss runs BEFORE the belt; only the money leg is refused.
      expect(cfClearPending).toHaveBeenCalledWith('resistance')
    } finally {
      consoleSpy.mockRestore()
    }
  })
})