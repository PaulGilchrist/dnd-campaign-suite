// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// Rules lane: PURE decision math behind the concentration service — the CON save
// roll (#969/6.2 RAW-offset dice: equal flags roll ONE plain d20, advantage keeps
// the higher of two, disadvantage the lower; Starry-Dragon floor clamps the KEPT
// die up to 10 when <= 9, never down) plus the break-null contract the service
// assigns back to creature.concentration. The service lane owns break/roll/popup
// orchestration and MOCKS these rules (concentrationService.test.js + family:
// cla107-hex-purge, sp128-er-purge, cleanup #990) — no duplication here; the
// damage-triggered callers mock the roll too (applyDamage.* tests pin advantage
// threading, and applyDamage.test.js pins the DC recompute at its inline site —
// not this math). Single ruleset (no 2024 fork here). Only collaborator is the
// RNG rollD20 — mocked deterministically; the SUT is pure, so every expected byte
// below is hand-derived, no oracle.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { rollConcentrationSave, breakConcentration } from './concentrationRules.js'
import { rollD20 } from '../../dice/diceRoller.js'

vi.mock('../../dice/diceRoller.js', () => ({
  rollD20: vi.fn(),
}))

describe('rollConcentrationSave', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it.each([
    // label, dice, saveBonus, dc, dragon, disadvantage, advantage, expRoll, expTotal, expSuccess, expRawRolls
    ['plain success', [10], 5, 15, false, false, false, 10, 15, true, [10]],
    ['total one below dc fails', [9], 5, 15, false, false, false, 9, 14, false, [9]],
    ['negative bonus reduces total', [10], -2, 15, false, false, false, 10, 8, false, [10]],
    ['dragon clamps 9 up to 10 and flips fail to pass', [9], 3, 13, true, false, false, 10, 13, true, [9]],
    ['dragon never lowers a kept roll above 10', [14], 3, 14, true, false, false, 14, 17, true, [14]],
    ['disadvantage keeps the lower second die', [15, 7], 3, 15, false, true, false, 7, 10, false, [15, 7]],
    ['disadvantage keeps the lower first die', [4, 12], 8, 12, false, true, false, 4, 12, true, [4, 12]],
    ['disadvantage then dragon clamp', [18, 3], 4, 14, true, true, false, 10, 14, true, [18, 3]],
    ['advantage keeps the higher second die (#969/6.2)', [7, 15], 3, 15, false, false, true, 15, 18, true, [7, 15]],
    ['advantage keeps the higher first die (#969/6.2)', [16, 4], 8, 12, false, false, true, 16, 24, true, [16, 4]],
    ['advantage then dragon clamp on the kept die', [6, 8], 4, 14, true, false, true, 10, 14, true, [6, 8]],
    ['advantage + disadvantage offset to ONE plain die (RAW offset)', [13], 3, 15, false, true, true, 13, 16, true, [13]],
    ['undefined flags behave as plain single roll', [12], 3, 15, undefined, undefined, undefined, 12, 15, true, [12]],
  ])('%s', (_label, rolls, bonus, dc, dragon, disadvantage, advantage, expRoll, expTotal, expSuccess, expRawRolls) => {
    rolls.forEach((r) => rollD20.mockReturnValueOnce(r))
    const result = rollConcentrationSave(bonus, dc, dragon, disadvantage, advantage)
    expect(result).toEqual({ roll: expRoll, total: expTotal, success: expSuccess, rawRolls: expRawRolls })
    // RAW-offset doctrine (#969/6.2): the dice column IS the die-consumption
    // contract — equal flags roll exactly ONE d20, unequal flags exactly two.
    expect(rollD20).toHaveBeenCalledTimes(rolls.length)
  })
})

// The service's break leg (concentrationService.js:30-36) captures the spell name,
// then ASSIGNS this return value back to creature.concentration — null IS the
// clearing mechanism, so the rules layer must never hand back a live shape.
describe('breakConcentration', () => {
  it('returns null for the concentration shape the service passes', () => {
    expect(breakConcentration({ spell: 'Bless', dc: 10 })).toBeNull()
  })
})
