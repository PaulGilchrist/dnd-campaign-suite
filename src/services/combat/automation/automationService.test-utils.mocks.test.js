// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-11
// Contract lane for the vi.mock factories in automationService.test-utils.js — the ONLY
// thing this file owns. Both mocks contain real authored logic (a '+N Name' parser and an
// ability-canonicalization lookup) that 13 automation consumer lanes execute through.
// Pins the mock's exact contract, including deliberate deviations from the real modules
// (non-array tolerance where the real abilityLookup.js:19-23 would throw TypeError).
// The parseMagicItemName mock mirrors the real grammar fixed at the shared source
// (rules/core/attackWeaponUtils.js, #1234): full digit run bonus, digit-less '+ Name'
// read as plain name.
//
// Deleted faces (canonical owners / #923 canon — vi.fn() semantics are not helper behavior):
// - "is a vi.fn() mock function" x2          → vitest itself; covered by vitest docs, not us
// - "mock call tracking" / "resets when cleared" x4 → plain vi.fn() wrapper trivia
// - 12 per-case parse/canonicalization micro-tests → consolidated into the tables below
// - makePlayerStats / makeFeature fixtures   → owner: ./automationService.test-utils.test.js
// - REAL parseMagicItemName / getAbilityModifier → owners: rules/core/attackCalc.test.js,
//   rules/helpers + abilityLookup consumers (this lane pins the MOCK, not the real code)
//
// 2026-12-11 trim pass: removed rows pinning the same branch/transform as a surviving row
// (+2/+3/+0 ≡ +1; 'Rusty Longsword'/''/undefined ≡ 'Longsword'/null; STR/DEX ≡ the
// '  Cha  ' chain; 'Foo'/'   '/[]/(undefined,'str') ≡ stronger survivors). Strengthened:
// fixture Wisdom bonus 0→4 so ['wis', N] falsifies a dropped canonicalMap entry (with 0,
// map-miss and loop-miss were observationally identical — the row was vacuous).

import { describe, it, expect } from 'vitest'

// Import fixtures to activate vi.mock hoisting for mocked modules
import './automationService.test-utils.js'

// Import the mocked implementations to verify their actual behavior
import { parseMagicItemName } from '../../rules/core/attackCalc.js'
import { getAbilityModifier } from '../../shared/abilityLookup.js'

// Wisdom's bonus is deliberately NON-ZERO: with 0, ['wis', 0] would still pass if the
// mock's canonicalMap dropped the wis entry (fallback-loop miss also returns 0).
const testAbilities = [
  { name: 'Strength', bonus: 5 },
  { name: 'Dexterity', bonus: 2 },
  { name: 'Constitution', bonus: 3 },
  { name: 'Intelligence', bonus: -1 },
  { name: 'Wisdom', bonus: 4 },
  { name: 'Charisma', bonus: 1 },
]

describe('parseMagicItemName mock contract (test-utils.js:2-12)', () => {
  it('parses "+N Name" — full digit run is the bonus; digit-less "+" drops only the marker', () => {
    // Grammar fixed at the shared source (rules/core/attackWeaponUtils.js, #1234);
    // the mock mirrors the real parser.
    expect(parseMagicItemName('+1 Longsword')).toEqual({ baseName: 'Longsword', magicBonus: 1 })
    expect(parseMagicItemName('+10 Sword')).toEqual({ baseName: 'Sword', magicBonus: 10 })
    expect(parseMagicItemName('+ Longsword')).toEqual({ baseName: 'Longsword', magicBonus: 0 })
  })

  it('passes non-magic input through by identity with bonus 0', () => {
    expect(parseMagicItemName('Longsword')).toEqual({ baseName: 'Longsword', magicBonus: 0 })
    // null pins the falsy guard: without `itemName &&`, null.charAt would throw —
    // the real parser has the same guard, so the mock must mirror it.
    expect(parseMagicItemName(null)).toEqual({ baseName: null, magicBonus: 0 })
  })
})

describe('getAbilityModifier mock contract (test-utils.js:14-29)', () => {
  it('canonicalizes abbreviations, case, and whitespace, then resolves bonus', () => {
    const cases = [
      ['str', 5], ['dex', 2], ['con', 3], ['int', -1], ['wis', 4], ['cha', 1],
      ['Dexterity', 2], ['sTrEnGtH', 5], ['  Cha  ', 1],
    ]
    for (const [input, expected] of cases) {
      expect(getAbilityModifier(testAbilities, input)).toBe(expected)
    }
  })

  it('returns 0 for missing, malformed, or non-array abilities (mock is lenient where real impl throws)', () => {
    // Falsy guards, one per operand
    expect(getAbilityModifier(null, 'str')).toBe(0)
    expect(getAbilityModifier(testAbilities, null)).toBe(0)
    // Exact-match miss — 'strengthmodifier' must NOT substring-hit Strength
    expect(getAbilityModifier(testAbilities, 'Strength Modifier')).toBe(0)
    // Mock-specific tolerance: real abilityLookup.js:22 TypeErrors on .find of {} or a string
    expect(getAbilityModifier({ Strength: 5 }, 'str')).toBe(0)
    expect(getAbilityModifier('abilities', 'str')).toBe(0)
    // Name miss → ?. short-circuit; absent bonus → ?? 0 coalesce
    expect(getAbilityModifier([{ name: 'Strength', bonus: 5 }], 'dex')).toBe(0)
    expect(getAbilityModifier([{ name: 'Strength' }], 'str')).toBe(0)
  })
})
