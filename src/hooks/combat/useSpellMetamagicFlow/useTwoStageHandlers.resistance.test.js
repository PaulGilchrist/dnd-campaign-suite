// @maintained-by-ai 2026-12-14
// Resistance lane internals for useTwoStageHandlers (per-handler owner — flow
// orchestration / stage-machine seam lives in ../useSpellMetamagicFlow.gate-two-stage.test.js;
// no-pending misfire guards live in useSpellMetamagicFlow.handler-guards.test.js).
// Pins the run2#1733 normalization contract (test-maintain-bugs.md): resistanceSelectedTargets
// is ALWAYS an array, so the old `length > 0 ? selection : [selection]` wrap produced [[]] on
// the no-target face — the `targets[0] || null` cast-row fallback never fired ([] is truthy)
// and the empty array leaked into the cast log targetName + applyResistanceEffect's target loop.
// FIXED behavior: with-target face logs targetName/targets from the selection and applies once
// per target (byte-identical shape); no-target face logs targetName:null + targets:[] and NEVER
// calls applyResistanceEffect (loop runs zero times). Both faces keep logging the cast row
// (every automation logs) and pay nothing — Resistance is a FREE_CAST_SPELLS cantrip, so no
// prepareSpellCast/rollbackSpellSlot activity on either face.
// Data authority: public/data/spells.json resistance — lv0 Abjuration, 1 action, Touch,
// concentration, "Up to 1 minute". The hook builds its own inline damage_reduction automation
// object (no casting_time key) — the apply payload is pinned exactly as constructed.
// Dismissal is asserted OBSERVABLY (run2#1733 convention, per the EA sibling): the rig wires
// the clear callback into getPending, so a stage that stays null after confirm PROVES the
// pending clear (a missed clear lets the arm effect re-open the stage from null back to
// 'target').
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
  isWizardRitualAdeptSpell: vi.fn(() => false),
}))

// B4-6c: the two-stage confirm lanes stamp the campaign cast-event record
// (useTwoStageHandlers.js stampConfirmLaneSpellCast — B4-6b's confirm-lane
// stamp mirrored at the two-stage layer) — the store is observed here, and the
// stamp's round comes from the SYNC cached board (3).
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

// Mirrors public/data/spells.json resistance (lv0 Abjuration, 1 action, Touch,
// concentration, "Up to 1 minute").
const resistanceSpell = {
  index: 'resistance',
  name: 'Resistance',
  level: 0,
  school: 'Abjuration',
  concentration: true,
  duration: 'Up to 1 minute',
  casting_time: '1 action',
  range: 'Touch',
  automation: {
    type: 'damage_reduction',
    reductionExpression: '1d4',
    damageTypes: [],
    trigger: 'damage_taken_of_chosen_resistance_type',
    casting_time: '1 action',
  },
}

// ONE rig for the whole lane. The clear callback drives getPending — see header
// for why stage-null after confirm is the observable pending-clear proof.
function renderResistance() {
  const playerStats = { name: CASTER, class: { name: 'Cleric' }, level: 3, spellAbilities: { saveDc: 13 } }
  const pending = {
    spell: resistanceSpell,
    spellName: resistanceSpell.name,
    spellLevel: resistanceSpell.level,
    castingTime: resistanceSpell.casting_time,
    range: resistanceSpell.range,
    creatureTargets: [CASTER, TARGET],
    damageTypes: ['Acid', 'Cold', 'Fire', 'Lightning', 'Thunder'],
  }
  let cleared = false
  const getPending = (type) => (type === 'resistance' && !cleared ? pending : null)
  const { result } = renderHook(() =>
    useTwoStageHandlers({
      playerStats,
      campaignName: CAMPAIGN,
      cfClearPending: () => { cleared = true },
      getPending,
      setPopupHtml: vi.fn(),
    })
  )
  return { result, playerStats }
}

// The hook builds this inline automation object itself (deliberately WITHOUT the
// spell automation's casting_time key) — pinned exactly as constructed.
const resistanceAutomation = {
  type: 'damage_reduction',
  reductionExpression: '1d4',
  damageTypes: [],
  trigger: 'damage_taken_of_chosen_resistance_type',
}

describe('handleResistanceTypeSelect — run2#1733 target normalization', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('with-target face: logs the exact cast row and applies once per selected target', async () => {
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

    expect(applyResistanceEffect).toHaveBeenCalledTimes(1)
    expect(applyResistanceEffect.mock.calls[0].length).toBe(5)
    expect(applyResistanceEffect).toHaveBeenCalledWith(
      { name: 'Resistance', spell: resistanceSpell, automation: resistanceAutomation },
      playerStats,
      CAMPAIGN,
      TARGET,
      'Fire',
    )

    // Confirm clears the lane observably (header) and resets the selection state.
    expect(result.current.resistanceStage).toBeNull()
    expect(result.current.resistanceSelectedTargets).toEqual([])
  })

  it('no-target face: logs targetName:null + targets:[] and NEVER applies the effect', async () => {
    const { result } = renderResistance()
    expect(result.current.resistanceSelectedTargets).toEqual([])

    // No stage-1 select — Resistance has no target guard (gate-two-stage.test.js
    // pins the unguarded contract), so the empty face must normalize to [].
    await act(async () => {
      await result.current.handleResistanceTypeSelect('Fire')
    })

    // Every automation logs: the cast row still lands, with the intended
    // `targets[0] || null` fallback actually firing (null, not []).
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

    expect(result.current.resistanceStage).toBeNull()
    expect(result.current.resistanceSelectedTargets).toEqual([])
    expect(rollbackSpellSlot).not.toHaveBeenCalled()
  })

  it('both faces pay nothing — the free-cast cantrip lane never touches prepareSpellCast', async () => {
    const { result } = renderResistance()

    await act(async () => {
      result.current.handleResistanceTargetSelect(TARGET)
    })
    await act(async () => {
      await result.current.handleResistanceTypeSelect('Fire')
    })
    await act(async () => {
      await result.current.handleResistanceTypeSelect('Fire')
    })

    expect(prepareSpellCast).not.toHaveBeenCalled()
    expect(rollbackSpellSlot).not.toHaveBeenCalled()
    // The second confirm found pending already cleared (misfire guard) — it
    // logged no extra row beyond the with-target cast.
    expect(addEntry).toHaveBeenCalledTimes(1)
  })
})

// B4-6c (PP169/#398 Wave 19 — B4-6b's follow-on #1): the two-stage confirm
// lanes bypass executeSpellCast, so the runner layer stamps the campaign
// lastSpellCast record itself (useTwoStageHandlers.js stampConfirmLaneSpellCast
// — B4-6b's gated-confirm stamp mirrored at this layer). The cast-event gate
// (reactionDamageHandler.js gateNearbySpellCast — the Mage Slayer face) now
// sees Resistance/PfE/EA casts.
describe('B4-6c cast-event stamp — two-stage confirm lanes', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('with-target type-select stamps the campaign lastSpellCast record with the cached-board round', async () => {
    const { result } = renderResistance()
    expect(result.current.resistanceStage).toBe('target')

    await act(async () => {
      result.current.handleResistanceTargetSelect(TARGET)
    })
    await act(async () => {
      await result.current.handleResistanceTypeSelect('Fire')
    })

    expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'lastSpellCast', {
      casterName: CASTER,
      spellName: 'Resistance',
      round: 3,
      timestamp: expect.any(Number),
    }, CAMPAIGN)
  })

  it('the no-target face ALSO stamps — the lane logs its cast row on BOTH faces (run2#1733 law), the stamp follows the row', async () => {
    const { result } = renderResistance()
    // No stage-1 select — the normalized empty face (cast row targetName:null).
    await act(async () => {
      await result.current.handleResistanceTypeSelect('Fire')
    })

    expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'lastSpellCast', {
      casterName: CASTER,
      spellName: 'Resistance',
      round: 3,
      timestamp: expect.any(Number),
    }, CAMPAIGN)
  })

  it('skip stamps NOTHING — a dismissal is not a cast', () => {
    const { result } = renderResistance()
    // The gate arms UNPAID — the skip's paid-state gate returns at once.
    result.current.handleResistanceSkip()

    expect(setRuntimeValue).not.toHaveBeenCalled()
  })
})

// B1-3 (owner ruling 2026-12-20 — resistance-ruleset-aware): the 2014/5e lane.
// The gate arms effectMode 'save_bonus' for 5e/ruleset-ABSENT casters (the
// app-wide default) — NO damage-type chooser: the cast COMPLETES at
// target-select (the target adds a d4 to one saving throw of its choice, then
// the spell ends). The 2024 chooser lane above stays byte-identical.
function renderResistanceLane(pendingExtra = {}) {
  const playerStats = { name: CASTER, class: { name: 'Cleric' }, level: 3, spellAbilities: { saveDc: 13 } }
  const pending = {
    spell: resistanceSpell,
    spellName: resistanceSpell.name,
    spellLevel: resistanceSpell.level,
    castingTime: resistanceSpell.casting_time,
    range: resistanceSpell.range,
    creatureTargets: [CASTER, TARGET],
    ...pendingExtra,
  }
  let cleared = false
  const getPending = (type) => (type === 'resistance' && !cleared ? pending : null)
  const { result } = renderHook(() =>
    useTwoStageHandlers({
      playerStats,
      campaignName: CAMPAIGN,
      cfClearPending: () => { cleared = true },
      getPending,
      setPopupHtml: vi.fn(),
    })
  )
  return { result, playerStats }
}

describe('B1-3 — 2014/5e save-bonus lane (effectMode save_bonus)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('target-select COMPLETES the cast — single stage, the 2014 apply, the cast row, the stamp', async () => {
    const { result, playerStats } = renderResistanceLane({ effectMode: 'save_bonus' })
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
      TARGET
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

  it('the 2024 chooser lane is unchanged — explicit damage_reduction mode advances to the type stage', async () => {
    // The canonical 2024 pending shape (the gate stamps effectMode on every
    // arm): target-select advances exactly as the unmarked rig above.
    const { result } = renderResistanceLane({ effectMode: 'damage_reduction', damageTypes: ['Fire', 'Cold'] })
    expect(result.current.resistanceStage).toBe('target')

    await act(async () => {
      result.current.handleResistanceTargetSelect(TARGET)
    })

    expect(result.current.resistanceStage).toBe('type')
    expect(result.current.resistanceSelectedTargets).toEqual([TARGET])
    expect(applyResistanceSaveBonusEffect).not.toHaveBeenCalled()
    expect(addEntry).not.toHaveBeenCalled()
  })
})
