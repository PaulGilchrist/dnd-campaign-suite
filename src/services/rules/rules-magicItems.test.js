// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 06:49:45
// THEME 2 (owner rulings 2026-12-21 — .opencode/plans/owner-rulings-2026-12-21.md
// items 2.1–2.4) — the magic-item ability-score lane, fixpass #992.
//
// Two ownership surfaces in one file:
//   A. applyMagicItemAbilityScoreBonuses (rules-magicItems.js) — the SET/
//      INCREASE twin of applyMagicItemSaveBonuses: pure fold faces (the ruling's
//      test list: Amulet CON 18→19 / CON 20 stays · Ioun DEX 15→17 · cap clamp
//      at row maximum · per-edition cap faces BOTH is2024 branches · Belt-
//      variant faces · save-bonus stacking WITHOUT clobber · malformed-row
//      refusal leg) + the bonus re-derivation the HP flow-through rests on
//      (getHitPoints reads the post-fold CON bonus; the TRUNK order is pinned
//      by rules.getPlayerStats.test.js T9).
//   B. DISK-DATA contract (readFileSync + drift-throw, the
//      magicItemsRawBonusAudit.test.js idiom — THAT file owns the spell-bonus
//      census; this file owns the ability-bonus census, complementary lanes) —
//      the THEME 2 migration's shape law: exact per-row SET {ability, score}
//      and INCREASE {ability, amount, per-edition maximum} censuses with the
//      web-verified book values (Manuals/Tomes 22/30 — SRD 5.1 "as does your
//      maximum for that score" → 22, SRD 5.2.1 "to a maximum of 30"); the
//      ruled-OUT rows (Potion of Giant Strength · Book of Vile Darkness ·
//      Deck of Many Things) carry NO bonuses claim (honest absence — owner
//      rulings 2.2/2.4). The exact-value censuses subsume the legacy-residue
//      sweep: no amount≥19 increases, no 'varies' abilities, no string
//      amounts, no plain-number maximums can survive a toStrictEqual census.
//
// Stubbed seams only: useRuntimeState (complete factory — rules-helpers.js
// imports ONLY getRuntimeValue, the #1440 lesson). console.error spied per the
// local-spy idiom. No clocks; no dice; no trunk (T9 owns the ordering).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { cloneDeep } from 'lodash'
import { applyMagicItemAbilityScoreBonuses, applyMagicItemSaveBonuses } from './rules-magicItems.js'

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => undefined),
}))

const readDisk = (rel) => JSON.parse(readFileSync(resolve(process.cwd(), rel), 'utf8'))
const magicItems = readDisk('public/data/magic-items.json')

const rowByIndex = (index) => {
  const rows = magicItems.filter((m) => m.index === index)
  expect(rows, `${index}: occurrence count`).toHaveLength(1)
  return rows[0]
}

const amulet = rowByIndex('amulet_of_health')
const agility = rowByIndex('ioun_stone_of_agility')
const tome = rowByIndex('tome_of_clear_thought')
const dwarvenBelt = rowByIndex('belt_of_dwarvenkind')
const cloak = rowByIndex('cloak_of_protection')
const stormBelt = rowByIndex('belt_of_giant_strength_storm')
const hillBelt = rowByIndex('belt_of_giant_strength_hill')

const makeAbility = (name, totalScore, { proficient = false, skills = [] } = {}) => ({
  name,
  totalScore,
  bonus: Math.floor((totalScore - 10) / 2),
  save: Math.floor((totalScore - 10) / 2) + (proficient ? 2 : 0),
  proficient,
  skills,
})

const makePlayerStats = (abilities, { rules = '5e', proficiency = 2, inventoryMagicItems = [] } = {}) => ({
  name: 'Fold Test Character',
  rules,
  proficiency,
  abilities,
  inventory: { magicItems: inventoryMagicItems },
})

describe('applyMagicItemAbilityScoreBonuses — pure fold faces (THEME 2.1/2.2/2.3)', () => {
  let errorSpy
  beforeEach(() => {
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
  })
  afterEach(() => {
    errorSpy.mockRestore()
  })

  describe('SET rows (ability_score_set)', () => {
    it('Amulet of Health: CON 18 → 19, bonus re-derived, save re-derived from scratch', () => {
      const con = makeAbility('Constitution', 18)
      const ps = makePlayerStats([con], { inventoryMagicItems: [amulet] })

      applyMagicItemAbilityScoreBonuses(ps)

      expect(con.totalScore).toBe(19)
      expect(con.bonus).toBe(4) // floor(9/2) — 18 and 19 share the +4 band; the fold still re-derives
      expect(con.save).toBe(4) // non-proficient: save = bonus (re-derived, not the stale base)
      expect(errorSpy).not.toHaveBeenCalled()
    })

    it('Belt of Giant Strength (storm): SET 29 lands above the lane hard-20 cap — STR 15 → 29, bonus +9, save re-derived with proficiency', () => {
      const str = makeAbility('Strength', 15, { proficient: true })
      const ps = makePlayerStats([str], { inventoryMagicItems: [stormBelt] })

      applyMagicItemAbilityScoreBonuses(ps)

      expect(str.totalScore).toBe(29)
      expect(str.bonus).toBe(9)
      expect(str.save).toBe(11) // 9 + proficiency 2 — re-derived from scratch
    })

    it('SET rows never lower the score they boost — at/above the item score means ZERO writes (the book no-effect clause)', () => {
      const cases = [
        { item: amulet, ability: makeAbility('Constitution', 20), note: 'CON 20 vs Amulet 19 — max clause' },
        { item: amulet, ability: makeAbility('Constitution', 21), note: 'CON 21 vs Amulet 19 — never-lower clause' },
        { item: hillBelt, ability: makeAbility('Strength', 23), note: 'STR 23 vs Belt (hill) 21 — belt row face' },
      ]
      for (const { item, ability, note } of cases) {
        const before = cloneDeep(ability)
        applyMagicItemAbilityScoreBonuses(makePlayerStats([ability], { inventoryMagicItems: [item] }))
        expect(ability, note).toStrictEqual(before)
      }
      expect(errorSpy).not.toHaveBeenCalled() // a no-effect row is the book's own clause, not a defect
    })
  })

  describe('INCREASE rows (ability_score_increase)', () => {
    it('Ioun Stone of Agility: DEX 15 → 17, bonus +2 → +3, save re-derived, skill bonus delta-preserving', () => {
      const dex = makeAbility('Dexterity', 15, { proficient: true, skills: [{ name: 'Stealth', bonus: 4 }] })
      const ps = makePlayerStats([dex], { inventoryMagicItems: [agility] })

      applyMagicItemAbilityScoreBonuses(ps)

      expect(dex.totalScore).toBe(17)
      expect(dex.bonus).toBe(3)
      expect(dex.save).toBe(5) // 3 + proficiency 2 — re-derived
      expect(dex.skills[0].bonus).toBe(5) // baked proficiency survives the delta (+1)
      expect(errorSpy).not.toHaveBeenCalled()
    })

    it('cap clamp at the row maximum: DEX 19 +2 (max 20) → 20, NOT 21', () => {
      const dex = makeAbility('Dexterity', 19)
      const ps = makePlayerStats([dex], { inventoryMagicItems: [agility] })

      applyMagicItemAbilityScoreBonuses(ps)

      expect(dex.totalScore).toBe(20)
      expect(dex.bonus).toBe(5)
    })

    it('an increase NEVER lowers a score above the row maximum (Primal-Champion 25 edge): CON 25 + Belt of Dwarvenkind (max 20) stays 25', () => {
      const con = makeAbility('Constitution', 25)
      const before = cloneDeep(con)
      const ps = makePlayerStats([con], { inventoryMagicItems: [dwarvenBelt] })

      applyMagicItemAbilityScoreBonuses(ps)

      expect(con).toStrictEqual(before)
    })

    it.each([
      { rules: '5e', expected: 22, note: 'the 2014 cap clamps 21 +2 → 22' },
      { rules: '2024', expected: 23, note: 'the 2024 cap 30 lets 21 +2 reach 23' },
    ])('per-edition cap — $rules: Tome of Clear Thought INT 21 +2 lands at $expected ($note)', ({ rules, expected }) => {
      const intel = makeAbility('Intelligence', 21)
      const ps = makePlayerStats([intel], { rules, inventoryMagicItems: [tome] })

      applyMagicItemAbilityScoreBonuses(ps)

      expect(intel.totalScore).toBe(expected)
      expect(intel.bonus).toBe(6)
    })
  })

  describe('stacking with the save-bonus fold (THEME 2.1 order law)', () => {
    it('trunk order: the score fold re-derives save, THEN the save-bonus fold stacks — Amulet CON + Cloak +1 → 5', () => {
      const con = makeAbility('Constitution', 17, { proficient: true }) // save 5 = 3 + 2
      const ps = makePlayerStats([con], { inventoryMagicItems: [amulet, cloak] })

      applyMagicItemAbilityScoreBonuses(ps) // CON 19 → bonus 4 → save re-derived 6
      expect(con.save).toBe(6)
      applyMagicItemSaveBonuses(ps) // stacks on the RE-DERIVED base
      expect(con.save).toBe(7)
      expect(errorSpy).not.toHaveBeenCalled()
    })

    it('contrast: the REVERSED order clobbers the stacking +1 — the score fold re-derives save FROM SCRATCH (why the trunk order matters)', () => {
      const con = makeAbility('Constitution', 17, { proficient: true })
      const ps = makePlayerStats([con], { inventoryMagicItems: [amulet, cloak] })

      applyMagicItemSaveBonuses(ps) // +1 onto the stale save
      expect(con.save).toBe(6)
      applyMagicItemAbilityScoreBonuses(ps) // re-derives from scratch — the +1 is gone
      expect(con.save).toBe(6) // 4 + 2, NOT 7 — the clobber face
    })
  })

  describe('malformed-row refusal leg (validate-first, loud, zero writes)', () => {
    it('non-numeric SET score: console.error + skip, ability untouched', () => {
      const con = makeAbility('Constitution', 18)
      const before = cloneDeep(con)
      const bad = { name: 'Bad Amulet', bonuses: { ability_score_set: { ability: 'Constitution', score: '19' } } }
      const ps = makePlayerStats([con], { inventoryMagicItems: [bad] })

      applyMagicItemAbilityScoreBonuses(ps)

      expect(con).toStrictEqual(before)
      expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('non-numeric ability_score_set.score'), 'Bad Amulet', '19')
    })

    it('non-numeric INCREASE amount: console.error + skip, ability untouched', () => {
      const dex = makeAbility('Dexterity', 15)
      const before = cloneDeep(dex)
      const bad = { name: 'Bad Stone', bonuses: { ability_score_increase: { ability: 'Dexterity', amount: '2', maximum: { '5e': 20, '2024': 20 } } } }
      const ps = makePlayerStats([dex], { inventoryMagicItems: [bad] })

      applyMagicItemAbilityScoreBonuses(ps)

      expect(dex).toStrictEqual(before)
      expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('non-numeric ability_score_increase.amount'), 'Bad Stone', '2')
    })

    it.each([
      { maximum: { '5e': '20' }, label: 'string per-edition maximum' },
      { maximum: 20, label: 'LEGACY plain-number maximum — the fold never dual-reads the old shape' },
    ])('non-numeric maximum refused loudly — $label', ({ maximum, label }) => {
      const dex = makeAbility('Dexterity', 15)
      const before = cloneDeep(dex)
      const bad = { name: 'Bad Stone', bonuses: { ability_score_increase: { ability: 'Dexterity', amount: 2, maximum } } }
      const ps = makePlayerStats([dex], { inventoryMagicItems: [bad] })

      applyMagicItemAbilityScoreBonuses(ps)

      expect(dex, label).toStrictEqual(before)
      expect(errorSpy, label).toHaveBeenCalledWith(expect.stringContaining('without a numeric per-edition maximum'), 'Bad Stone', maximum)
    })

    it('unknown ability name: console.error + skip, all abilities untouched', () => {
      const str = makeAbility('Strength', 15)
      const before = cloneDeep(str)
      const bad = { name: 'Bad Item', bonuses: { ability_score_set: { ability: 'Luck', score: 19 } } }
      const ps = makePlayerStats([str], { inventoryMagicItems: [bad] })

      applyMagicItemAbilityScoreBonuses(ps)

      expect(str).toStrictEqual(before)
      expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('unknown ability'), 'Luck', '—', 'Bad Item')
    })

    it('missing ability field: console.error + skip, ability untouched', () => {
      const con = makeAbility('Constitution', 18)
      const before = cloneDeep(con)
      const bad = { name: 'Nameless Grant', bonuses: { ability_score_set: { score: 19 } } }
      const ps = makePlayerStats([con], { inventoryMagicItems: [bad] })

      applyMagicItemAbilityScoreBonuses(ps)

      expect(con).toStrictEqual(before)
      expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('without a valid ability'), 'Nameless Grant', { score: 19 })
    })

    it('dual declaration (set AND increase on one row): console.error + skip, ability untouched', () => {
      const con = makeAbility('Constitution', 18)
      const before = cloneDeep(con)
      const bad = {
        name: 'Ambiguous Item',
        bonuses: {
          ability_score_set: { ability: 'Constitution', score: 19 },
          ability_score_increase: { ability: 'Constitution', amount: 2, maximum: { '5e': 20, '2024': 20 } },
        },
      }
      const ps = makePlayerStats([con], { inventoryMagicItems: [bad] })

      applyMagicItemAbilityScoreBonuses(ps)

      expect(con).toStrictEqual(before)
      expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('BOTH ability_score_set and ability_score_increase'), 'Ambiguous Item')
    })

    it('missing trunk proficiency: console.error + fold refused entirely (zero writes), item valid or not', () => {
      const con = makeAbility('Constitution', 18)
      const before = cloneDeep(con)
      const ps = makePlayerStats([con], { inventoryMagicItems: [amulet] })
      delete ps.proficiency

      applyMagicItemAbilityScoreBonuses(ps)

      expect(con).toStrictEqual(before)
      expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('playerStats.proficiency is not a number'), 'Fold Test Character')
    })

    it('null magicItems (the 5e canonical no-items shape): silent return, NO console.error', () => {
      const con = makeAbility('Constitution', 18)
      const ps = makePlayerStats([con], { inventoryMagicItems: null })

      applyMagicItemAbilityScoreBonuses(ps)

      expect(con.totalScore).toBe(18)
      expect(errorSpy).not.toHaveBeenCalled()
    })

    it('ruled-OUT rows are honest absences: Potion of Giant Strength / Book of Vile Darkness / Deck of Many Things carry no bonuses — silent skip', () => {
      const str = makeAbility('Strength', 15)
      const ps = makePlayerStats([str], {
        inventoryMagicItems: [
          rowByIndex('potion_of_giant_strength'),
          rowByIndex('book_of_vile_darkness'),
          rowByIndex('deck_of_many_things'),
        ],
      })

      applyMagicItemAbilityScoreBonuses(ps)

      expect(str).toEqual(expect.objectContaining({ totalScore: 15, bonus: 2 }))
      expect(errorSpy).not.toHaveBeenCalled() // absence is the normal shape, not a defect
    })
  })
})

// Exact-value censuses (web-verified book values; Data Authority — the disk is
// the single source, these maps pin it against drift).
const SET_CENSUS = {
  amulet_of_health: { ability: 'Constitution', score: 19 },
  belt_of_giant_strength_cloud: { ability: 'Strength', score: 27 },
  belt_of_giant_strength_fire: { ability: 'Strength', score: 25 },
  belt_of_giant_strength_frost_or_stone: { ability: 'Strength', score: 23 },
  belt_of_giant_strength_hill: { ability: 'Strength', score: 21 },
  belt_of_giant_strength_storm: { ability: 'Strength', score: 29 },
  gauntlets_of_ogre_power: { ability: 'Strength', score: 19 },
  hand_of_vecna: { ability: 'Strength', score: 20 },
  headband_of_intellect: { ability: 'Intelligence', score: 19 },
  thunderous_greatclub: { ability: 'Strength', score: 20 },
}

const INCREASE_CENSUS = {
  axe_of_the_dwarvish_lords: { ability: 'Constitution', amount: 2, maximum: { '5e': 20, '2024': 20 } },
  belt_of_dwarvenkind: { ability: 'Constitution', amount: 2, maximum: { '5e': 20, '2024': 20 } },
  book_of_exalted_deeds: { ability: 'Wisdom', amount: 2, maximum: { '5e': 24, '2024': 24 } },
  ioun_stone_of_agility: { ability: 'Dexterity', amount: 2, maximum: { '5e': 20, '2024': 20 } },
  ioun_stone_of_fortitude: { ability: 'Constitution', amount: 2, maximum: { '5e': 20, '2024': 20 } },
  ioun_stone_of_insight: { ability: 'Wisdom', amount: 2, maximum: { '5e': 20, '2024': 20 } },
  ioun_stone_of_intellect: { ability: 'Intelligence', amount: 2, maximum: { '5e': 20, '2024': 20 } },
  ioun_stone_of_leadership: { ability: 'Charisma', amount: 2, maximum: { '5e': 20, '2024': 20 } },
  ioun_stone_of_strength: { ability: 'Strength', amount: 2, maximum: { '5e': 20, '2024': 20 } },
  // Manuals/Tomes per-edition caps — 2014: 22 ("as does your maximum" over
  // base 20), 2024: 30 (literal "to a maximum of 30").
  manual_of_bodily_health: { ability: 'Constitution', amount: 2, maximum: { '5e': 22, '2024': 30 } },
  manual_of_gainful_exercise: { ability: 'Strength', amount: 2, maximum: { '5e': 22, '2024': 30 } },
  manual_of_quickness_of_action: { ability: 'Dexterity', amount: 2, maximum: { '5e': 22, '2024': 30 } },
  tome_of_clear_thought: { ability: 'Intelligence', amount: 2, maximum: { '5e': 22, '2024': 30 } },
  tome_of_leadership_and_influence: { ability: 'Charisma', amount: 2, maximum: { '5e': 22, '2024': 30 } },
  tome_of_understanding: { ability: 'Wisdom', amount: 2, maximum: { '5e': 22, '2024': 30 } },
}

describe('THEME 2 migration — disk-data contract (public/data/magic-items.json)', () => {
  it('SET rows census — exactly the ruling-named ten, each {ability, score} with the book value (toStrictEqual also pins the shape: no extra keys, numeric score)', () => {
    const setRows = magicItems.filter((m) => m.bonuses?.ability_score_set)
    expect(setRows.map((m) => m.index).sort()).toStrictEqual(Object.keys(SET_CENSUS).sort())
    for (const row of setRows) {
      expect(row.bonuses.ability_score_set, row.index).toStrictEqual(SET_CENSUS[row.index])
    }
  })

  it('the five Belt of Giant Strength variants carry the web-verified book rarity/name/attunement (SRD 5.1 = SRD 5.2.1) — and the generic pre-migration row is GONE', () => {
    const expected = {
      belt_of_giant_strength_hill: { rarity: 'rare', giant: 'hill' },
      belt_of_giant_strength_frost_or_stone: { rarity: 'very rare', giant: 'frost or stone' },
      belt_of_giant_strength_fire: { rarity: 'very rare', giant: 'fire' },
      belt_of_giant_strength_cloud: { rarity: 'legendary', giant: 'cloud' },
      belt_of_giant_strength_storm: { rarity: 'legendary', giant: 'storm' },
    }
    for (const [index, { rarity, giant }] of Object.entries(expected)) {
      const row = rowByIndex(index)
      expect(row.rarity, index).toBe(rarity)
      expect(row.name, index).toBe(`Belt of Giant Strength (${giant})`)
      expect(row.requiresAttunement, index).toBe(true)
    }
    // one canonical shape, no dual rows
    expect(magicItems.some((m) => m.index === 'belt_of_giant_strength')).toBe(false)
  })

  it('INCREASE rows census — exactly fifteen, each {ability, amount, per-edition numeric maximum} with the book value (edition-neutral 20s, Book of Exalted Deeds 24, Manuals/Tomes 22/30)', () => {
    const incRows = magicItems.filter((m) => m.bonuses?.ability_score_increase)
    expect(incRows.map((m) => m.index).sort()).toStrictEqual(Object.keys(INCREASE_CENSUS).sort())
    for (const row of incRows) {
      expect(row.bonuses.ability_score_increase, row.index).toStrictEqual(INCREASE_CENSUS[row.index])
    }
  })

  it('ruled-OUT rows carry NO bonuses claim (owner rulings 2.2/2.4 — honest absence, documented gaps)', () => {
    for (const index of ['potion_of_giant_strength', 'book_of_vile_darkness', 'deck_of_many_things']) {
      expect(rowByIndex(index).bonuses, index).toBeUndefined()
    }
    // the rows themselves stay in the catalog (real items — descriptions intact)
    expect(rowByIndex('potion_of_giant_strength').description).toContain('Strength score changes for 1 hour')
  })
})
