// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-11-28
// Lane: conditionUtils direct-helper canon (pure helpers, zero mocks).
// 76 consumer test files vi.mock this module, so the REAL behavior of these
// exports is verified ONLY here. This file owns registry law; consumer
// lanes must not restate these tables.
//
// exports            | consumers (non-test)                                    | here
// -------------------|---------------------------------------------------------|---------------------------
// CONDITIONS         | EffectAdder, createEffectAdderHandlers, HealingPoolModal | golden pin (test 1)
// CONDITION_SAVE_DC  | (reserved rule constant)                                | golden pin (test 1)
// CONDITION_SAVE_MAP | internal via getDefaultAbility                          | golden pin (test 1)
// ABILITY_LABELS     | internal via getAbilityLabel                            | golden pin (test 1)
// getDefaultAbility  | EffectAdder                                             | delegation + coercion rows
// conditionDeclaresSave | EffectAdder (badge-DC prefill, 2026-10-29-Y)         | 15-key golden census + guard
// getAbilityLabel    | CreatureCard, CharConditions, createRollConditionSaveHandler | it.each branch table
// getAbilitySaveBonus | conditionSaveService, SavePromptModal, savePromptHandlers,
//                    | concentrationPromptRoll, CharConditions                 | guard + ladder rows (abilityLookup has no own test file)
//
// Kill-matrix: test 1 dies on any key/label/save-ability/DC/label-table drift;
// coercion rows die on getDefaultAbility/getAbilityLabel fallback changes; the
// census dies on conditionDeclaresSave predicate changes (incl. poisoned
// exclusion re-activation); the guard dies when CONDITIONS gains/loses a key
// without the census being updated; ladder rows die on save/bonus/0 precedence
// flips at the abilityLookup boundary.

import { describe, it, expect } from 'vitest'
import {
  CONDITIONS,
  CONDITION_SAVE_DC,
  CONDITION_SAVE_MAP,
  ABILITY_LABELS,
  getDefaultAbility,
  conditionDeclaresSave,
  getAbilityLabel,
  getAbilitySaveBonus,
} from './conditionUtils.js'

describe('conditionUtils data registry', () => {
  it('pins the rule-constant tables exactly once (drift fails loudly)', () => {
    // Hand-derived from 5e conditions once; any key, label, save-ability,
    // or DC drift breaks here — consumers all mock this module in tests.
    expect(CONDITIONS).toEqual([
      { key: 'blinded', label: 'Blinded' },
      { key: 'charmed', label: 'Charmed' },
      { key: 'cursed', label: 'Cursed' },
      { key: 'deafened', label: 'Deafened' },
      { key: 'frightened', label: 'Frightened' },
      { key: 'grappled', label: 'Grappled' },
      { key: 'incapacitated', label: 'Incapacitated' },
      { key: 'paralyzed', label: 'Paralyzed' },
      { key: 'petrified', label: 'Petrified' },
      { key: 'poisoned', label: 'Poisoned' },
      { key: 'prone', label: 'Prone' },
      { key: 'restrained', label: 'Restrained' },
      { key: 'slow', label: 'Slow' },
      { key: 'stunned', label: 'Stunned' },
      { key: 'unconscious', label: 'Unconscious' },
    ])
    expect(CONDITION_SAVE_MAP).toEqual({
      blinded: null,
      charmed: 'wis',
      cursed: 'con',
      deafened: null,
      frightened: 'wis',
      grappled: 'str',
      incapacitated: null,
      paralyzed: 'con',
      petrified: null,
      poisoned: 'con',
      prone: null,
      restrained: 'str',
      slow: 'wis',
      stunned: 'con',
      unconscious: null,
    })
    expect(CONDITION_SAVE_DC).toBe(10)
    expect(ABILITY_LABELS).toEqual({
      str: 'Strength',
      dex: 'Dexterity',
      con: 'Constitution',
      int: 'Intelligence',
      wis: 'Wisdom',
      cha: 'Charisma',
    })
  })
})

// EffectAdder reads the pinned map through this one-line delegation; only the
// || null coercion branches need rows (map values themselves are locked above).
describe('getDefaultAbility', () => {
  it.each([
    ['charmed', 'wis'],       // map hit passes the pinned value through
    ['blinded', null],        // null map value stays null
    ['invisible', null],      // unknown key coerced to null
    ['', null],               // empty string (blank UI select) → null
    [undefined, null],        // absent arg → null, never undefined
  ])('getDefaultAbility(%s) → %s', (key, expected) => {
    expect(getDefaultAbility(key)).toBe(expected)
  })
})

// condition-badge-saveless-dc-noise (2026-10-29-Y): EffectAdder's DC-prefill
// predicate. Map-declared saves pre-fill DC 10; saveless conditions (and the
// poisoned special case — CON there names the SOURCE's save, not a save wired
// to the condition) start empty → the badge renders without a "DC n" suffix.
// Full registry census: every CONDITIONS key exactly once; the guard below
// fails if the registry grows or renames without updating this table.
const DECLARES_SAVE_CENSUS = [
  ['blinded', false],        // null map value
  ['charmed', true],         // map hit wis
  ['cursed', true],          // map hit con
  ['deafened', false],       // null map value
  ['frightened', true],      // map hit wis
  ['grappled', true],        // map hit str (escape save)
  ['incapacitated', false],  // null map value
  ['paralyzed', true],       // map hit con
  ['petrified', false],      // null map value
  ['poisoned', false],       // EXCLUDED despite map con (source-save semantics)
  ['prone', false],          // null map value
  ['restrained', true],      // map hit str
  ['slow', true],            // map hit wis
  ['stunned', true],         // map hit con
  ['unconscious', false],    // null map value
]

describe('conditionDeclaresSave', () => {
  it.each(DECLARES_SAVE_CENSUS)('conditionDeclaresSave(%s) → %s', (key, expected) => {
    expect(conditionDeclaresSave(key)).toBe(expected)
  })

  it('census covers every CONDITIONS key exactly once', () => {
    expect(DECLARES_SAVE_CENSUS.map(([key]) => key).sort())
      .toEqual(CONDITIONS.map(c => c.key).sort())
  })

  it.each([
    ['invisible'],  // unknown key → no declaration
    [''],           // empty string → false, never throws
    [undefined],    // absent arg → false
  ])('conditionDeclaresSave(%s) → false', (key) => {
    expect(conditionDeclaresSave(key)).toBe(false)
  })
})

describe('getAbilityLabel', () => {
  it.each([
    ['wis', 'Wisdom'],       // known lowercase abbreviation
    ['meh', 'meh'],          // unknown truthy → passthrough
    ['WIS', 'WIS'],          // case-sensitive (unlike abilityLookup) → passthrough
    ['', 'None'],            // empty string → None
    [null, 'None'],          // null → None
  ])('getAbilityLabel(%s) → %s', (abbr, expected) => {
    expect(getAbilityLabel(abbr)).toBe(expected)
  })
})

describe('getAbilitySaveBonus', () => {
  const str = (bonus, save) => ({ name: 'Strength', bonus, save })

  it.each([
    // guards: missing character / abilities / abbreviation → 0
    [null, 'str', 0],
    [{}, 'str', 0],
    [{ abilities: [str(3, 5)] }, '', 0],
    // save ?? bonus ?? 0 ladder (distinct truths survive)
    [{ abilities: [str(3, 5)] }, 'str', 5],      // save wins over bonus
    [{ abilities: [str(3, 0)] }, 'str', 0],      // save 0 does NOT fall back to bonus
    [{ abilities: [str(3, undefined)] }, 'str', 3], // absent save → bonus fallback
    [{ abilities: [str(-1, -2)] }, 'str', -2],   // negative save preserved
    [{ abilities: [str(3, 5)] }, 'dex', 0],      // ability not in list → 0
    // abbreviation normalization at the abilityLookup boundary
    [{ abilities: [str(3, 5)] }, 'STR', 5],
  ])('getAbilitySaveBonus(abilities for %j, %s) → %i', (character, abbr, expected) => {
    expect(getAbilitySaveBonus(character, abbr)).toBe(expected)
  })
})
