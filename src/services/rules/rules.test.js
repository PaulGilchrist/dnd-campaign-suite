// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// rules.js FACADE-GLUE lane — owns ONLY the glue inside rules.js that no other lane
// can observe:
//   1. getSubModules CALL-SITE ruleset resolution (rules-core.js:19 passes
//      playerStats/playerSummary to is2024 — the argument-swap/drop seam).
//   2. Wrapper dispatch: every rules.js wrapper (getAbilities, getHitPoints,
//      getCarryingCapacity, getSpellAbilities, getAttacks, getProficiencyChoiceCount)
//      routes via getSubModules to the ruleset-selected collaborator with EXACT
//      forwarded args — including the getSpellAbilities arity fork (5e drops
//      playerSummary, rules.js:425-430) and the #1251 capacity-never-HP regression.
//      The trunk goldens (rules.getPlayerStats.test.js, which cites this file as the
//      dispatch owner) mock collaborators that IGNORE args, so only these exact-args
//      pins kill a wrapper argument mutant.
//   3. Delegate rows with no other owner: getLanguages 5e assembly quirks
//      (dedupe never shrinks the allowed count; race.language_choices channel;
//      non-empty subrace merge) and getMagicItems processing (rules-magicItems.js).
//   4. 2024 AC rows with no sibling: Barbarian unarmored 10+DEX+CON (the 2024 arm;
//      the sibling only pins the armored/shielded gates) and the !is2024 gate on
//      the 5e Defense fighting style (rules-armorClass.js:19-25).
//
// DO-NOT-RE-ADD (owner lives in a sibling — cite, never re-run):
//   Bundle identities (5e + 2024, all slots) + the getSpellMaxLevel truth table
//     -> core/rules-core.test.js; passthrough identities -> the behavioral lanes;
//   the #1251 REAL law (STR x 15 = 225, not HP) -> core/rules-carryingCapacity.test.js
//   is2024/getRulesType precedence + exact '2024' byte, Ranger language level bonus
//   (strict > 5/> 13 boundaries + non-Ranger negative), language/subrace guards,
//   getMagicItems guard -> rules.helpers.test.js
//   Language channel dispatch (2024 major vs 5e subclass) + disk-backed 5e canon
//   (background +2, sort, class/chosen merge, subrace language_options — note the
//   disk High Elf subrace has an EMPTY languages list, so the non-empty subrace
//   merge is pinned here only) -> core/rules-languages.test.js
//   2024 AC: College of Dance unarmored/armored/shield gate + Defense feat matrix +
//   Barbarian armored gate + Cloak/Ring of Protection (+1 each, ungated) +
//   Barbarian UD shield retention (#340) + 2024 Medium Armor Master
//     -> core/rules-armorClass-2024.test.js; 5e AC rows -> core/rules-armorClass.test.js
//   Magic-item BONUS folds (saving_throw_bonus B1-7, ability_score_set/increase
//   THEME 2.1, proficiency_bonus THEME 2.5) + their trunk order ->
//   rules-magicItems.test.js (pure fold faces + disk contract) and
//   rules.getPlayerStats.test.js (trunk integration) — this file owns ONLY the
//   getMagicItems catalog-processing lane below, never the bonus folds.
//   Named/default export census — REMOVED 2026-12-12: rules.js is default-import
//   only app-wide (rulesFactory.js, CharSpellSlots.jsx); the named re-export table
//   has zero consumers and every default key has its individual owner above.
//   Do not re-pin dead surface.
//
// MOCK DISCIPLINE: vi.mock ONLY the eight dispatch seams the wrapper tests observe
// (abilityCalc/2024, spellCalc/2024, attackCalc/2024, proficiencyUtils/2024) with
// ruleset-distinguishable marker values. Everything else loads as the REAL graph —
// mockless loadability is proven by core/rules-core.test.js and
// core/rules-error-handling.test.js — and the AC/languages/magicItems tests run
// against the real delegates. The attackCalc mock keeps parseMagicItemName
// (rules-armorClass.js:1 imports it — #1440 partial-mock lesson).
//
// NO-CLOCK: pure synchronous asserts, zero timers/Date.now.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { cloneDeep } from 'lodash'
import rules from './rules.js'
import EQUIPMENT from '../../../public/data/equipment.json'
import { getAbilities as getAbilities5e, getHitPoints as getHitPoints5e, getCarryingCapacity as getCarryingCapacity5e } from './core/abilityCalc.js'
import { getAbilities as getAbilities2024, getHitPoints as getHitPoints2024, getCarryingCapacity as getCarryingCapacity2024 } from './core/abilityCalc2024.js'
import { getSpellAbilities as getSpellAbilities5e } from './core/spellCalc.js'
import { getSpellAbilities as getSpellAbilities2024 } from './core/spellCalc2024.js'
import { getAttacks as getAttacks5e } from './core/attackCalc.js'
import { getAttacks as getAttacks2024 } from './core/attackCalc2024.js'
import { getProficiencyChoiceCount as getProficiencyChoiceCount5e } from '../character/proficiencyUtils.js'
import { getProficiencyChoiceCount as getProficiencyChoiceCount2024 } from '../character/proficiencyUtils2024.js'

vi.mock('./core/attackCalc.js', () => ({
  parseMagicItemName: vi.fn((name) => ({ baseName: name, magicBonus: 0 })),
  getAttacks: vi.fn(() => [{ marker: 'attackCalc-5e' }]),
}))

vi.mock('./core/abilityCalc.js', () => ({
  getAbilities: vi.fn(() => [{ marker: 'abilities-5e' }]),
  getHitPoints: vi.fn(() => 45),
  getCarryingCapacity: vi.fn(() => 150),
}))

vi.mock('./core/abilityCalc2024.js', () => ({
  getAbilities: vi.fn(() => [{ marker: 'abilities-2024' }]),
  getHitPoints: vi.fn(() => 78),
  getCarryingCapacity: vi.fn(() => 999),
}))

vi.mock('./core/spellCalc.js', () => ({
  getSpellAbilities: vi.fn(() => ({ lane: 'spellCalc-5e' })),
}))

vi.mock('./core/spellCalc2024.js', () => ({
  getSpellAbilities: vi.fn(() => ({ lane: 'spellCalc-2024' })),
}))

vi.mock('./core/attackCalc2024.js', () => ({
  getAttacks: vi.fn(() => [{ marker: 'attackCalc-2024' }]),
}))

vi.mock('../character/proficiencyUtils.js', () => ({
  getProficiencies: vi.fn(() => [5, []]),
  getProficiencyChoiceCount: vi.fn(() => 7),
}))

vi.mock('../character/proficiencyUtils2024.js', () => ({
  getProficiencies: vi.fn(() => [5, []]),
  getProficiencyChoiceCount: vi.fn(() => 8),
}))

describe('rules.js facade glue', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('getSubModules ruleset resolution (call-site seam)', () => {
    it('playerStats.rules wins both directions; summary-only selects; empty defaults to 5e', () => {
      // These rows kill an argument swap/drop at the rules-core.js:19 call site.
      // is2024's own semantics (falsy fall-through, exact '2024' byte) are owned by
      // rules.helpers.test.js ('getRulesType prefers playerStats.rules ...'); bundle
      // identities by core/rules-core.test.js.
      expect(rules.getSubModules({ rules: '2024' }, { rules: '5e' }).use2024).toBe(true)
      expect(rules.getSubModules({ rules: '5e' }, { rules: '2024' }).use2024).toBe(false)
      expect(rules.getSubModules({}, { rules: '2024' }).use2024).toBe(true)
      expect(rules.getSubModules({}, {}).use2024).toBe(false)
    })
  })

  describe('wrapper dispatch — every wrapper routes via getSubModules to the ruleset-selected collaborator with exact forwarded args', () => {
    const equipment = [{ name: 'Longsword' }]
    const spells = [{ name: 'Firebolt' }]
    const skills = [{ name: 'Acrobatics' }]

    it('5e input: the 5e bundle receives the exact args (getSpellAbilities drops playerSummary); the 2024 twins are never called', async () => {
      const stats = { rules: '5e' }
      const summary = { rules: '5e', name: 'ArityProbe' }

      expect(await rules.getAbilities(stats, summary)).toEqual([{ marker: 'abilities-5e' }])
      expect(getAbilities5e.mock.calls).toEqual([[stats]])

      expect(rules.getHitPoints(stats, summary)).toBe(45)
      expect(getHitPoints5e.mock.calls).toEqual([[stats]])

      // #1251 regression: capacity dispatches to getCarryingCapacity. The exact-args
      // pin above proves getHitPoints was called exactly once (by its OWN wrapper),
      // so a capacity->HP regression flips both counts below.
      expect(rules.getCarryingCapacity(stats)).toBe(150)
      expect(getCarryingCapacity5e.mock.calls).toEqual([[stats]])

      // Arity fork (rules.js:425-430): the 5e spellCalc signature is
      // (allSpells, playerStats) — playerSummary is dropped.
      expect(rules.getSpellAbilities(spells, stats, summary)).toEqual({ lane: 'spellCalc-5e' })
      expect(getSpellAbilities5e.mock.calls).toEqual([[spells, stats]])

      expect(rules.getAttacks(equipment, spells, stats, summary)).toEqual([{ marker: 'attackCalc-5e' }])
      expect(getAttacks5e.mock.calls).toEqual([[equipment, spells, stats]])

      expect(rules.getProficiencyChoiceCount(stats, skills, summary)).toBe(7)
      expect(getProficiencyChoiceCount5e.mock.calls).toEqual([[stats, skills]])

      expect(getAbilities2024).not.toHaveBeenCalled()
      expect(getHitPoints2024).not.toHaveBeenCalled()
      expect(getCarryingCapacity2024).not.toHaveBeenCalled()
      expect(getSpellAbilities2024).not.toHaveBeenCalled()
      expect(getAttacks2024).not.toHaveBeenCalled()
      expect(getProficiencyChoiceCount2024).not.toHaveBeenCalled()
    })

    it('2024 input: the 2024 bundle receives the exact args (getSpellAbilities forwards playerSummary); the 5e twins are never called', async () => {
      const stats = { rules: '2024' }
      const summary = { rules: '2024', name: 'ArityProbe' }

      expect(await rules.getAbilities(stats, summary)).toEqual([{ marker: 'abilities-2024' }])
      expect(getAbilities2024.mock.calls).toEqual([[stats]])

      expect(rules.getHitPoints(stats, summary)).toBe(78)
      expect(getHitPoints2024.mock.calls).toEqual([[stats]])

      expect(rules.getCarryingCapacity(stats)).toBe(999)
      expect(getCarryingCapacity2024.mock.calls).toEqual([[stats]])

      // Arity fork, other arm: 2024 forwards playerSummary through
      // (spellCalc2024.js:943 takes the third parameter).
      expect(rules.getSpellAbilities(spells, stats, summary)).toEqual({ lane: 'spellCalc-2024' })
      expect(getSpellAbilities2024.mock.calls).toEqual([[spells, stats, summary]])

      expect(rules.getAttacks(equipment, spells, stats, summary)).toEqual([{ marker: 'attackCalc-2024' }])
      expect(getAttacks2024.mock.calls).toEqual([[equipment, spells, stats]])

      expect(rules.getProficiencyChoiceCount(stats, skills, summary)).toBe(8)
      expect(getProficiencyChoiceCount2024.mock.calls).toEqual([[stats, skills]])

      expect(getAbilities5e).not.toHaveBeenCalled()
      expect(getHitPoints5e).not.toHaveBeenCalled()
      expect(getCarryingCapacity5e).not.toHaveBeenCalled()
      expect(getSpellAbilities5e).not.toHaveBeenCalled()
      expect(getAttacks5e).not.toHaveBeenCalled()
      expect(getProficiencyChoiceCount5e).not.toHaveBeenCalled()
    })
  })

  describe('rules.getArmorClass — 2024 rows with no sibling owner', () => {
    it('calculates barbarian unarmored defense in 2024 (10 + Dex + Con)', () => {
      const stats = {
        rules: '2024',
        abilities: [
          { name: 'Dexterity', bonus: 3 },
          { name: 'Constitution', bonus: 2 },
        ],
        class: { name: 'Barbarian' },
        inventory: { equipped: [] },
        automation: { passives: [] },
      }
      const [ac, formula] = rules.getArmorClass([], stats, {})
      expect(ac).toBe(15)
      expect(formula).toContain('Constitution Bonus (2)')
    })

    it('does not apply the 5e Defense fighting style bonus in 2024 (rules-armorClass.js:19-25 !is2024 gate)', () => {
      // Armored fixture on purpose: the Defense branch requires a truthy armorName
      // (:21), so an unarmored row would pass even with the gate removed. Chain Mail
      // is disk-read (Heavy base 16, no dex) — the 5e twin (+1 Defense) is owned by
      // core/rules-armorClass.test.js.
      const chainMail = EQUIPMENT.find((item) => item.name === 'Chain Mail')
      const stats = {
        rules: '2024',
        abilities: [
          { name: 'Dexterity', bonus: 2 },
        ],
        class: { name: 'Fighter', fightingStyles: ['Defense'] },
        inventory: { equipped: ['Chain Mail'] },
        automation: { passives: [] },
      }
      const [ac, formula] = rules.getArmorClass([chainMail], stats, {})
      expect(ac).toBe(16)
      expect(formula).toContain('Armor (16)')
      expect(formula).not.toContain('Fighting Style Defense')
    })
  })

  describe('rules.getLanguages — 5e assembly rows with no sibling owner', () => {
    it('dedupe never shrinks the allowed count; race.language_choices and non-empty subrace channels add to allowed', () => {
      // Dedupe quirk: all three channels say 'Common' — the Set collapses the list
      // but the allowed count stays 1 (race) + 2 (background) = 3.
      expect(rules.getLanguages({ race: { languages: ['Common'] }, class: { languages: [] }, languages: ['Common'] }, {}))
        .toEqual([3, ['Common']])
      // race.language_choices channel (rules-languages.js:50-52): adds to allowed only.
      expect(rules.getLanguages({ race: { languages: ['Common'], language_choices: { choose: 2 } }, class: { languages: [] }, languages: [] }, {}))
        .toEqual([5, ['Common']])
      // Subrace merge (:13-16): subrace list appends + language_options.choose adds.
      // The sibling's disk-backed Druid row has an EMPTY High Elf subrace list, so
      // the non-empty merge is pinned only here.
      expect(rules.getLanguages({ race: { languages: ['Common'], subrace: { languages: ['Elvish'], language_options: { choose: 1 } } }, class: { languages: [] }, languages: [] }, {}))
        .toEqual([4, ['Common', 'Elvish']])
    })
  })

  describe('rules.getMagicItems — sole processing lane (guards owned by rules.helpers.test.js "getMagicItems guard"; trunk dispatch owned by rules.getPlayerStats.test.js)', () => {
    it('empty inventory or falsy catalog short-circuits: 5e null, 2024 []', () => {
      expect(rules.getMagicItems([], { inventory: { magicItems: [] } }, { rules: '5e' })).toBeNull()
      expect(rules.getMagicItems([], { inventory: { magicItems: [] } }, { rules: '2024' })).toEqual([])
      // Falsy catalog takes the same shortcut — the lookup/filter branches are NOT reached.
      expect(rules.getMagicItems(undefined, { inventory: { magicItems: [{ name: 'Ring of Protection' }] } }, { rules: '5e' })).toBeNull()
      expect(rules.getMagicItems(undefined, { inventory: { magicItems: [{ name: 'Ring of Protection' }] } }, { rules: '2024' })).toEqual([])
    })

    it('catalog hit copies the catalog row and attaches inventory quantity/rarity; string rows gain neither key', () => {
      const ring = { name: 'Ring of Protection', description: 'def' }
      const summary = { inventory: { magicItems: [{ name: 'Ring of Protection', quantity: 3, rarity: 'rare' }] } }
      const before = cloneDeep(summary)
      expect(rules.getMagicItems([ring], summary, { rules: '5e' })).toEqual([{ ...ring, quantity: 3, rarity: 'rare' }])
      expect(summary).toEqual(before)

      // String inventory row: verbatim catalog copy, NO fabricated quantity/rarity keys.
      expect(rules.getMagicItems([ring], { inventory: { magicItems: ['Ring of Protection'] } }, { rules: '2024' })).toEqual([{ ...ring }])
    })

    it.each(['Ring of Spell Storing', 'Spell Ring', 'Spell Scroll'])('%s: details keeps catalog text, description becomes the stored spell byte (rules-magicItems.js:41-42)', (name) => {
      const catalog = [{ name, description: 'catalog text' }]
      const result = rules.getMagicItems(catalog, { inventory: { magicItems: [{ name, spell: 'fireball' }] } }, { rules: '5e' })
      expect(result).toEqual([{ name, description: 'fireball', details: 'catalog text' }])
    })

    it('missing catalog item: 2024 filters the null (real :58 filter), 5e keeps the inventory row spread verbatim', () => {
      const ring = { name: 'Ring of Protection', description: 'def' }
      const ghost = { name: 'Ghost Item' }
      const summary = { inventory: { magicItems: [{ name: 'Ring of Protection' }, ghost] } }

      expect(rules.getMagicItems([ring], summary, { rules: '2024' })).toEqual([ring])
      expect(rules.getMagicItems([ring], summary, { rules: '5e' })).toEqual([ring, ghost])
    })

    it('missing catalog item: 2024 keeps wizard custom objects (custom flag or own description), still drops plain strings', () => {
      const ring = { name: 'Ring of Protection', description: 'def' }
      const flagged = { name: 'Stormcaller Blade', custom: true, description: '' }
      const described = { name: 'Ember Ring', description: 'Warm to the touch.' }
      const summary = { inventory: { magicItems: [ring.name, flagged, described, 'Ghost Item'] } }

      expect(rules.getMagicItems([ring], summary, { rules: '2024' })).toEqual([ring, flagged, described])
    })
  })
})