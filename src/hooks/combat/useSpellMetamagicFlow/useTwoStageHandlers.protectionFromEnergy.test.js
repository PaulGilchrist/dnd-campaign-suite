// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// Protection from Energy lane internals for useTwoStageHandlers (per-handler owner —
// flow orchestration / stage-machine seam lives in ../useSpellMetamagicFlow.gate-two-stage.test.js,
// which ALSO owns the two zero-write faces not re-pinned here: the no-target park
// (type-select with no stage-1 select) and the armed-skip dismiss; the apply-effect
// body itself lives in services/automation/handlers/buffs/protectionFromEnergyHandler.test.js).
// Pins the SP-093 contract: the slot is consumed by prepareSpellCast at TYPE-select confirm
// (exactly once, before applyProtectionFromEnergy) — target-select spends nothing and a skip
// never rolls back an unspent slot ('protection from energy' sits on the FREE_CAST_SPELLS
// ledger, so a misfired rollback would credit a resource that was never spent).
// CLA-312: free-cast authorization is gated on the EFFECTIVE cast level (upcast). Apply call
// is positional 5-arg: (action, playerStats, campaignName, targetName, chosenDamageType) per
// applyProtectionFromEnergy's signature. B4-6c: the confirm stamps the campaign lastSpellCast
// record (reactionDamageHandler gateNearbySpellCast — the Mage Slayer face — reads it),
// observed here exactly as in the Resistance sibling; a skip stamps NOTHING.
// Dismissal is asserted OBSERVABLY (run2#1733 convention, per the EA/Resistance siblings):
// the rig wires a key-strict clear callback into getPending, so a stage that stays null after
// confirm/skip PROVES the pending clear (a missed clear lets the arm effect re-open the stage
// from null back to 'target').
// Data authority: public/data/2024/spells.json protection-from-energy — lv3 Abjuration,
// Action, Touch, concentration, damageTypes Acid/Cold/Fire/Lightning/Thunder.
import { renderHook, act } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { useTwoStageHandlers } from './useTwoStageHandlers.js'
import { rollbackSpellSlot } from '../useConfirmableFlow.js'
import { applyProtectionFromEnergyHandler } from '../../../services/automation/index.js'
import { prepareSpellCast, isFreeCastAuthorized } from '../../../services/rules/spells/spellPreparationService.js'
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
  applyEnhanceAbilityEffect: vi.fn(() => Promise.resolve(null)),
}))

vi.mock('../../../services/rules/spells/spellPreparationService.js', () => ({
  prepareSpellCast: vi.fn(() => Promise.resolve({ slotConsumed: true, modifiedSpell: {} })),
  isFreeCastAuthorized: vi.fn(() => false),
  isWizardRitualAdeptSpell: vi.fn(() => false),
}))

// B4-6c: the two-stage confirm lanes stamp the campaign cast-event record
// (useTwoStageHandlers.js stampConfirmLaneSpellCast) — the store is observed here
// (Resistance sibling idiom) and the stamp's round comes from the SYNC cached board (3).
vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}))

vi.mock('../../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => ({ creatures: [], round: 3 })),
}))

const CAMPAIGN = 'test-campaign'
const CASTER = 'DivinationWizard'
const TARGET = 'HexWarlock'
const DAMAGE_TYPES = ['Acid', 'Cold', 'Fire', 'Lightning', 'Thunder']

function makeSpell(overrides = {}) {
  return {
    name: 'Protection from Energy',
    level: 3,
    concentration: true,
    casting_time: 'Action',
    range: 'Touch',
    // Class A #1089: the disk protection_from_energy automation authors
    // 'Concentration, up to 1 hour' (BOTH rulesets) — the two-stage chooser
    // lane now threads it onto the synthesized automation (the handler
    // validate-first refuses a row without one).
    automation: { type: 'protection_from_energy', damageTypes: DAMAGE_TYPES, duration: 'Concentration, up to 1 hour' },
    ...overrides,
  }
}

function renderPfE(spell = makeSpell()) {
  const playerStats = { name: CASTER, class: { name: 'Wizard' }, level: 20, spellAbilities: { saveDc: 18, spell_slots_level_3: 3 } }
  let cleared = false
  // Key-strict clear: the observable-dismissal proof (header) only holds if the
  // rig flips `cleared` on THIS lane's key alone.
  const cfClearPending = (type) => { if (type === 'protectionFromEnergy') cleared = true }
  const getPending = (type) => (type === 'protectionFromEnergy' && !cleared ? {
    spell,
    spellName: spell.name,
    spellLevel: spell.level,
    castingTime: spell.casting_time,
    range: spell.range,
    creatureTargets: [CASTER, TARGET],
    damageTypes: DAMAGE_TYPES,
  } : null)
  const { result } = renderHook(() =>
    useTwoStageHandlers({ playerStats, campaignName: CAMPAIGN, cfClearPending, getPending, setPopupHtml: vi.fn() })
  )
  return { result, playerStats }
}

async function selectTargetThenType(result, damageType) {
  await act(async () => {
    result.current.handleProtectionFromEnergyTargetSelect(TARGET)
  })
  expect(result.current.protectionFromEnergyStage).toBe('type')
  await act(async () => {
    await result.current.handleProtectionFromEnergyTypeSelect(damageType)
  })
}

// Type-select confirm table: slot consumption, CLA-312 gate level, upcast
// normalization, exact positional apply payload, B4-6c cast-event stamp, and
// stage reset — one shared assertion body. The twin consumeEnhanceAbilitySlot
// copy is pinned lane-locally by useTwoStageHandlers.enhanceAbility.test.js —
// separate production code, so each copy keeps its own level-computation rows.
const castCases = [
  {
    name: 'base-level cast consumes a level-3 slot',
    spell: makeSpell(),
    damageType: 'Lightning',
    freeCastAuthorized: false,
    gateLevel: 3,
    slotOptions: { isUpcast: false, upcastLevel: undefined, freeCastAuthorized: false },
  },
  {
    name: 'upcast gates free-cast authorization on the upcast level (CLA-312)',
    spell: makeSpell({ upcastLevel: 5 }),
    damageType: 'Fire',
    freeCastAuthorized: false,
    gateLevel: 5,
    slotOptions: { isUpcast: true, upcastLevel: 5, freeCastAuthorized: false },
  },
  {
    name: 'an upcastLevel equal to the spell level is not an upcast',
    spell: makeSpell({ upcastLevel: 3 }),
    damageType: 'Cold',
    freeCastAuthorized: false,
    gateLevel: 3,
    slotOptions: { isUpcast: false, upcastLevel: 3, freeCastAuthorized: false },
  },
  {
    name: 'an authorized free cast is threaded through prepareSpellCast',
    spell: makeSpell(),
    damageType: 'Thunder',
    freeCastAuthorized: true,
    gateLevel: 3,
    slotOptions: { isUpcast: false, upcastLevel: undefined, freeCastAuthorized: true },
  },
]

describe('handleProtectionFromEnergyTypeSelect — SP-093 slot consumption at type-select confirm', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  for (const testCase of castCases) {
    it(`${testCase.name} — prepares once before applying, exact 5-positional apply payload`, async () => {
      const { result, playerStats } = renderPfE(testCase.spell)
      if (testCase.freeCastAuthorized) {
        isFreeCastAuthorized.mockReturnValueOnce(true)
      }

      await selectTargetThenType(result, testCase.damageType)

      expect(isFreeCastAuthorized).toHaveBeenCalledWith(CASTER, 'Protection from Energy', testCase.gateLevel, playerStats, CAMPAIGN)
      expect(prepareSpellCast).toHaveBeenCalledTimes(1)
      expect(prepareSpellCast).toHaveBeenCalledWith(testCase.spell, {}, {
        playerName: CASTER,
        playerStats,
        campaignName: CAMPAIGN,
        ...testCase.slotOptions,
      })
      expect(prepareSpellCast.mock.invocationCallOrder[0]).toBeLessThan(applyProtectionFromEnergyHandler.mock.invocationCallOrder[0])

      expect(applyProtectionFromEnergyHandler).toHaveBeenCalledTimes(1)
      expect(applyProtectionFromEnergyHandler.mock.calls[0].length).toBe(5)
      expect(applyProtectionFromEnergyHandler).toHaveBeenCalledWith(
        { name: 'Protection from Energy', spell: testCase.spell, automation: { type: 'protection_from_energy', damageTypes: DAMAGE_TYPES, duration: 'Concentration, up to 1 hour' } },
        playerStats,
        CAMPAIGN,
        TARGET,
        testCase.damageType,
      )

      // B4-6c: the confirm stamps the campaign cast-event record with the cached-board round.
      expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'lastSpellCast', {
        casterName: CASTER,
        spellName: 'Protection from Energy',
        round: 3,
        timestamp: expect.any(Number),
      }, CAMPAIGN)

      // Observable dismissal: stage + target reset, and the rig's getPending goes
      // null on clear — a missed clear would let the arm effect re-open the stage.
      // SP-093: a confirm SPENDS — it never rolls back.
      expect(result.current.protectionFromEnergyStage).toBeNull()
      expect(result.current.protectionFromEnergySelectedTarget).toBeNull()
      expect(rollbackSpellSlot).not.toHaveBeenCalled()
    })
  }

  it('cantrip-level cast skips slot preparation but still applies the effect', async () => {
    const cantrip = makeSpell({ level: 0 })
    const { result } = renderPfE(cantrip)

    await selectTargetThenType(result, 'Acid')

    expect(prepareSpellCast).not.toHaveBeenCalled()
    expect(isFreeCastAuthorized).not.toHaveBeenCalled()
    expect(applyProtectionFromEnergyHandler).toHaveBeenCalledTimes(1)
    expect(applyProtectionFromEnergyHandler.mock.calls[0][0].spell).toBe(cantrip)
  })
})

describe('handleProtectionFromEnergySkip — SP-093 no rollback of an unspent slot', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  // Post-target face (stage 'type', target selected) — the superset state: the
  // skip handler never branches on the selection, so this one face covers both;
  // the armed-at-'target' face's zero-write dismiss is flow-owned by
  // ../useSpellMetamagicFlow.gate-two-stage.test.js.
  it('skipping after target selection never rolls back, never spends, and clears the lane', async () => {
    const { result } = renderPfE()
    await act(async () => {
      result.current.handleProtectionFromEnergyTargetSelect(TARGET)
    })
    expect(result.current.protectionFromEnergyStage).toBe('type')

    act(() => {
      result.current.handleProtectionFromEnergySkip()
    })

    // SP-093: the slot is only spent at type-select confirm — a skip has consumed
    // nothing, and a rollback would credit a FREE_CAST_SPELLS resource that was
    // never spent. Zero writes: no refund, no payment, no apply, no cast-event stamp.
    expect(rollbackSpellSlot).not.toHaveBeenCalled()
    expect(prepareSpellCast).not.toHaveBeenCalled()
    expect(applyProtectionFromEnergyHandler).not.toHaveBeenCalled()
    expect(setRuntimeValue).not.toHaveBeenCalled()
    // Observable dismissal: stage AND target clear (a missed clear lets the arm
    // effect re-open the stage from the still-armed pending).
    expect(result.current.protectionFromEnergyStage).toBeNull()
    expect(result.current.protectionFromEnergySelectedTarget).toBeNull()
  })
})