// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-21
// THEME 2 (owner rulings 2026-12-21 — .opencode/plans/owner-rulings-2026-12-21.md
// items 2.1–2.4) — the magic-item ability-score lane, fixpass #992.
//
// Two ownership surfaces in one file:
//   A. applyMagicItemAbilityScoreBonuses (rules-magicItems.js) — the SET/
//      INCREASE twin of applyMagicItemSaveBonuses: pure fold faces (the ruling's
//      test list: Amulet CON 18→19 / CON 20 stays · Ioun DEX 15→17 · cap clamp
//      at row maximum · per-edition cap faces BOTH is2024 branches · Belt-
//      variant faces · save-bonus stacking WITHOUT clobber · malformed-row
//      refusal leg) + the HP flow-through's pure half (bonus re-derivation —
//      getHitPoints reads the post-fold CON bonus; the TRUNK order is pinned by
//      rules.getPlayerStats.test.js T9).
//   B. DISK-DATA contract (readFileSync + drift-throw, the
//      magicItemsRawBonusAudit.test.js idiom) — the THEME 2 migration's shape
//      law: SET rows carry {ability, score}; INCREASE rows carry per-edition
//      {5e, 2024} maximums (Manuals/Tomes 22/30 — web-verified SRD 5.1 "as does
//      your maximum for that score" → 22, SRD 5.2.1 "to a maximum of 30");
//      the ruled-OUT rows (Potion of Giant Strength · Book of Vile Darkness ·
//      Deck of Many Things) carry NO bonuses claim (honest absence — owner
//      rulings 2.2/2.4); no legacy-shape residue (no amount≥19 increases, no
//      'varies' abilities, no string amounts, no plain-number maximums — the
//      fold REFUSES those loudly, it never dual-reads them).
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

    it('Amulet of Health: CON 20 stays — max(20, 19), ZERO writes (the book no-effect clause)', () => {
      const con = makeAbility('Constitution', 20)
      const before = cloneDeep(con)
      const ps = makePlayerStats([con], { inventoryMagicItems: [amulet] })

      applyMagicItemAbilityScoreBonuses(ps)

      expect(con).toStrictEqual(before)
      expect(errorSpy).not.toHaveBeenCalled()
    })

    it('Amulet of Health: CON 21 stays — an item never lowers the score it boosts', () => {
      const con = makeAbility('Constitution', 21)
      const before = cloneDeep(con)
      const ps = makePlayerStats([con], { inventoryMagicItems: [amulet] })

      applyMagicItemAbilityScoreBonuses(ps)

      expect(con).toStrictEqual(before)
    })

    it('Belt of Giant Strength (storm): SET 29 lands above the lane hard-20 cap — STR 15 → 29, bonus +9', () => {
      const str = makeAbility('Strength', 15, { proficient: true })
      const ps = makePlayerStats([str], { inventoryMagicItems: [stormBelt] })

      applyMagicItemAbilityScoreBonuses(ps)

      expect(str.totalScore).toBe(29)
      expect(str.bonus).toBe(9)
      expect(str.save).toBe(11) // 9 + proficiency 2 — re-derived from scratch
    })

    it('Belt of Giant Strength (hill): STR 23 stays — no effect when already at/above the belt score', () => {
      const str = makeAbility('Strength', 23)
      const before = cloneDeep(str)
      const ps = makePlayerStats([str], { inventoryMagicItems: [hillBelt] })

      applyMagicItemAbilityScoreBonuses(ps)

      expect(str).toStrictEqual(before)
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

    it('per-edition cap — 5e branch: Tome of Clear Thought INT 21 +2 clamps at the 2014 cap 22', () => {
      const intel = makeAbility('Intelligence', 21)
      const ps = makePlayerStats([intel], { rules: '5e', inventoryMagicItems: [tome] })

      applyMagicItemAbilityScoreBonuses(ps)

      expect(intel.totalScore).toBe(22) // min(23, 22) — the 2014 cap
      expect(intel.bonus).toBe(6)
    })

    it('per-edition cap — 2024 branch: Tome of Clear Thought INT 21 +2 reaches 23 under the 2024 cap 30', () => {
      const intel = makeAbility('Intelligence', 21)
      const ps = makePlayerStats([intel], { rules: '2024', inventoryMagicItems: [tome] })

      applyMagicItemAbilityScoreBonuses(ps)

      expect(intel.totalScore).toBe(23) // min(23, 30) — the 2024 cap
      expect(intel.bonus).toBe(6)
    })

    it('per-edition cap — 5e never-decrease face: INT 27 +2 stays 27 (already above the 2014 cap 22)', () => {
      const intel = makeAbility('Intelligence', 27)
      const before = cloneDeep(intel)
      const ps = makePlayerStats([intel], { rules: '5e', inventoryMagicItems: [tome] })

      applyMagicItemAbilityScoreBonuses(ps)

      expect(intel).toStrictEqual(before)
    })

    it('per-edition cap — 2024 lifts the same row: INT 27 +2 reaches 29 under the 2024 cap 30', () => {
      const intel = makeAbility('Intelligence', 27)
      const ps = makePlayerStats([intel], { rules: '2024', inventoryMagicItems: [tome] })

      applyMagicItemAbilityScoreBonuses(ps)

      expect(intel.totalScore).toBe(29)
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

    it('contrast: the REVERSED order clobbers the stacking +1 (why the trunk order matters)', () => {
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

    it('non-numeric maximum: console.error + skip, ability untouched', () => {
      const dex = makeAbility('Dexterity', 15)
      const before = cloneDeep(dex)
      const bad = { name: 'Bad Stone', bonuses: { ability_score_increase: { ability: 'Dexterity', amount: 2, maximum: { '5e': '20' } } } }
      const ps = makePlayerStats([dex], { inventoryMagicItems: [bad] })

      applyMagicItemAbilityScoreBonuses(ps)

      expect(dex).toStrictEqual(before)
      expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('without a numeric per-edition maximum'), 'Bad Stone', { '5e': '20' })
    })

    it('LEGACY plain-number maximum is REFUSED loudly — the fold never dual-reads the old shape', () => {
      const dex = makeAbility('Dexterity', 15)
      const before = cloneDeep(dex)
      const legacy = { name: 'Legacy Stone', bonuses: { ability_score_increase: { ability: 'Dexterity', amount: 2, maximum: 20 } } }
      const ps = makePlayerStats([dex], { inventoryMagicItems: [legacy] })

      applyMagicItemAbilityScoreBonuses(ps)

      expect(dex).toStrictEqual(before)
      expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('without a numeric per-edition maximum'), 'Legacy Stone', 20)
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

describe('THEME 2 migration — disk-data contract (public/data/magic-items.json)', () => {
  it('SET rows are exactly the ruling-named ten, each {ability, score} only', () => {
    const setRows = magicItems.filter((m) => m.bonuses?.ability_score_set)
    expect(setRows.map((m) => m.index).sort()).toStrictEqual([
      'amulet_of_health',
      'belt_of_giant_strength_cloud',
      'belt_of_giant_strength_fire',
      'belt_of_giant_strength_frost_or_stone',
      'belt_of_giant_strength_hill',
      'belt_of_giant_strength_storm',
      'gauntlets_of_ogre_power',
      'hand_of_vecna',
      'headband_of_intellect',
      'thunderous_greatclub',
    ])
    for (const row of setRows) {
      expect(Object.keys(row.bonuses.ability_score_set).sort(), row.index).toStrictEqual(['ability', 'score'])
      expect(typeof row.bonuses.ability_score_set.score, row.index).toBe('number')
    }
  })

  it('the five Belt of Giant Strength variants carry the web-verified book scores (SRD 5.1 = SRD 5.2.1)', () => {
    const expected = {
      belt_of_giant_strength_hill: { score: 21, rarity: 'rare', giant: 'hill' },
      belt_of_giant_strength_frost_or_stone: { score: 23, rarity: 'very rare', giant: 'frost or stone' },
      belt_of_giant_strength_fire: { score: 25, rarity: 'very rare', giant: 'fire' },
      belt_of_giant_strength_cloud: { score: 27, rarity: 'legendary', giant: 'cloud' },
      belt_of_giant_strength_storm: { score: 29, rarity: 'legendary', giant: 'storm' },
    }
    for (const [index, { score, rarity, giant }] of Object.entries(expected)) {
      const row = rowByIndex(index)
      expect(row.bonuses.ability_score_set, index).toStrictEqual({ ability: 'Strength', score })
      expect(row.rarity, index).toBe(rarity)
      expect(row.name, index).toBe(`Belt of Giant Strength (${giant})`)
      expect(row.requiresAttunement, index).toBe(true)
    }
    // the generic pre-migration row is GONE — one canonical shape, no dual rows
    expect(magicItems.some((m) => m.index === 'belt_of_giant_strength')).toBe(false)
  })

  it('INCREASE rows are exactly fifteen, each with per-edition numeric maximums', () => {
    const incRows = magicItems.filter((m) => m.bonuses?.ability_score_increase)
    expect(incRows.map((m) => m.index).sort()).toStrictEqual([
      'axe_of_the_dwarvish_lords',
      'belt_of_dwarvenkind',
      'book_of_exalted_deeds',
      'ioun_stone_of_agility',
      'ioun_stone_of_fortitude',
      'ioun_stone_of_insight',
      'ioun_stone_of_intellect',
      'ioun_stone_of_leadership',
      'ioun_stone_of_strength',
      'manual_of_bodily_health',
      'manual_of_gainful_exercise',
      'manual_of_quickness_of_action',
      'tome_of_clear_thought',
      'tome_of_leadership_and_influence',
      'tome_of_understanding',
    ])
    for (const row of incRows) {
      const inc = row.bonuses.ability_score_increase
      expect(typeof inc.amount, row.index).toBe('number')
      expect(typeof inc.maximum['5e'], row.index).toBe('number')
      expect(typeof inc.maximum['2024'], row.index).toBe('number')
      expect(Object.keys(inc).sort(), row.index).toStrictEqual(['ability', 'amount', 'maximum'])
    }
  })

  it('Manuals/Tomes carry the per-edition caps — 2014: 22 ("as does your maximum" over base 20), 2024: 30 (literal "to a maximum of 30")', () => {
    const manuals = [
      ['manual_of_bodily_health', 'Constitution'],
      ['manual_of_gainful_exercise', 'Strength'],
      ['manual_of_quickness_of_action', 'Dexterity'],
      ['tome_of_clear_thought', 'Intelligence'],
      ['tome_of_leadership_and_influence', 'Charisma'],
      ['tome_of_understanding', 'Wisdom'],
    ]
    for (const [index, ability] of manuals) {
      const inc = rowByIndex(index).bonuses.ability_score_increase
      expect(inc.ability, index).toBe(ability)
      expect(inc.amount, index).toBe(2)
      expect(inc.maximum, index).toStrictEqual({ '5e': 22, '2024': 30 })
    }
  })

  it('edition-neutral INCREASE rows keep their book caps in BOTH lanes (Ioun/axe/dwarvenkind 20, Book of Exalted Deeds 24)', () => {
    for (const index of ['axe_of_the_dwarvish_lords', 'belt_of_dwarvenkind', 'ioun_stone_of_agility', 'ioun_stone_of_fortitude', 'ioun_stone_of_insight', 'ioun_stone_of_intellect', 'ioun_stone_of_leadership', 'ioun_stone_of_strength']) {
      expect(rowByIndex(index).bonuses.ability_score_increase.maximum, index).toStrictEqual({ '5e': 20, '2024': 20 })
    }
    expect(rowByIndex('book_of_exalted_deeds').bonuses.ability_score_increase.maximum).toStrictEqual({ '5e': 24, '2024': 24 })
  })

  it('ruled-OUT rows carry NO bonuses claim (owner rulings 2.2/2.4 — honest absence, documented gaps)', () => {
    for (const index of ['potion_of_giant_strength', 'book_of_vile_darkness', 'deck_of_many_things']) {
      expect(rowByIndex(index).bonuses, index).toBeUndefined()
    }
    // the rows themselves stay in the catalog (real items — descriptions intact)
    expect(rowByIndex('potion_of_giant_strength').description).toContain('Strength score changes for 1 hour')
  })

  it('no legacy-shape residue: no amount≥19 increase, no "varies" ability, no string amount, no plain-number maximum', () => {
    for (const row of magicItems) {
      const inc = row.bonuses?.ability_score_increase
      if (!inc) continue
      expect(typeof inc.amount, row.index).toBe('number')
      expect(inc.amount, row.index).toBeLessThan(19)
      expect(inc.ability, row.index).not.toBe('varies')
      expect(typeof inc.maximum, row.index).toBe('object') // per-edition object, never a bare number
    }
    for (const row of magicItems) {
      const set = row.bonuses?.ability_score_set
      if (!set) continue
      expect(typeof set.score, row.index).toBe('number')
    }
  })

  it('the reclassified SET rows carry the book scores (Amulet 19 · Gauntlets 19 · Headband 19 · Hand of Vecna 20 · Thunderous Greatclub 20)', () => {
    expect(rowByIndex('amulet_of_health').bonuses.ability_score_set).toStrictEqual({ ability: 'Constitution', score: 19 })
    expect(rowByIndex('gauntlets_of_ogre_power').bonuses.ability_score_set).toStrictEqual({ ability: 'Strength', score: 19 })
    expect(rowByIndex('headband_of_intellect').bonuses.ability_score_set).toStrictEqual({ ability: 'Intelligence', score: 19 })
    expect(rowByIndex('hand_of_vecna').bonuses.ability_score_set).toStrictEqual({ ability: 'Strength', score: 20 })
    expect(rowByIndex('thunderous_greatclub').bonuses.ability_score_set).toStrictEqual({ ability: 'Strength', score: 20 })
  })
})