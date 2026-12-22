// @maintained-by-ai 2026-11-27
import { describe, it, expect, vi, afterEach } from 'vitest'
import {
  evaluateAutoExpression,
  resolveUses,
  resolveScaling,
  getSaveDc,
  resolveHealingPoolExpression,
  resolveDiceExpression,
  resolveNumericExpression,
  getSuperiorityDieSize,
  getPsionicEnergyDieSize,
  reresolveAutomationUsesMax,
  STRING_SENTINEL_EXPRESSIONS,
} from './automationExpressions.js'
import { canRollExpression, rollExpression } from '../../dice/diceRoller.js'
import classes5e from '../../../../public/data/classes.json'
import classes2024 from '../../../../public/data/2024/classes.json'

// ── Helpers ──────────────────────────────────────────────────────

function makePlayerStats(overrides = {}) {
  return {
    proficiency: 4,
    level: 5,
    abilities: [
      { name: 'Strength', bonus: 4 },
      { name: 'Dexterity', bonus: 2 },
      { name: 'Constitution', bonus: 3 },
      { name: 'Intelligence', bonus: 1 },
      { name: 'Wisdom', bonus: 0 },
      { name: 'Charisma', bonus: -1 },
    ],
    class: {
      name: 'barbarian',
      class_levels: [
        { rage_damage: 2, bardic_die: 6 },
        { rage_damage: 2, bardic_die: 6 },
        { rage_damage: 2, bardic_die: 6 },
        { rage_damage: 2, bardic_die: 6 },
        { rage_damage: 2, bardic_die: 6 },
      ],
    },
    ...overrides,
  }
}

// ── resolveUses ──────────────────────────────────────────────────

describe('resolveUses', () => {
  it('returns a numeric spec unchanged', () => {
    expect(resolveUses(makePlayerStats(), 3)).toBe(3)
  })

  it('resolves "proficiency_bonus" to proficiency, 0 when missing', () => {
    expect(resolveUses(makePlayerStats(), 'proficiency_bonus')).toBe(4)
    expect(resolveUses(makePlayerStats({ proficiency: undefined }), 'proficiency_bonus')).toBe(0)
  })

  it('returns player level when "<class>_level" matches the class name (case-insensitive)', () => {
    expect(resolveUses(makePlayerStats(), 'barbarian_level')).toBe(5)
    expect(resolveUses(makePlayerStats({ class: { name: 'Barbarian' } }), 'barbarian_level')).toBe(5)
  })

  it('falls back to class.levels then player level then 0 when the class name does not match', () => {
    expect(resolveUses(makePlayerStats({ class: { name: 'wizard', levels: 10 } }), 'barbarian_level')).toBe(10)
    expect(resolveUses(makePlayerStats({ class: { name: 'wizard' } }), 'barbarian_level')).toBe(5)
    expect(resolveUses(makePlayerStats({ class: undefined }), 'barbarian_level')).toBe(5)
    expect(resolveUses({ class: { name: 'wizard' }, level: 0 }, 'barbarian_level')).toBe(0)
  })

  it('falls back to player level for unrecognized patterns, 1 when level is falsy', () => {
    expect(resolveUses(makePlayerStats(), 'unknown_pattern')).toBe(5)
    expect(resolveUses(makePlayerStats({ level: 0 }), 'unknown_pattern')).toBe(1)
  })
})

// ── resolveScaling ───────────────────────────────────────────────

describe('resolveScaling', () => {
  it('returns null for missing, primitive, or empty scalings', () => {
    // '' is the falsy guard; 'abc'/7 exercise the non-object else-branch; [] and
    // {} run the entry loops empty.
    for (const scaling of [null, undefined, '', 'abc', 7, [], {}]) {
      expect(resolveScaling(makePlayerStats(), scaling)).toBe(null)
    }
  })

  it('picks the highest array entry <= player level; null below all entries', () => {
    const scaling = [
      { level: 1, value: 'low' },
      { level: 3, value: 'mid' },
      { level: 7, value: 'high' },
    ]
    expect(resolveScaling(makePlayerStats({ level: 5 }), scaling)).toEqual({ level: 3, value: 'mid' })
    expect(resolveScaling(makePlayerStats({ level: 20 }), scaling)).toEqual({ level: 7, value: 'high' })
    expect(resolveScaling(makePlayerStats({ level: 1 }), [{ level: 3, value: 'mid' }])).toBe(null)
  })

  it('skips entries without a level and honours array order for unsorted input', () => {
    const scaling = [
      { level: 7, value: 'high' },
      { value: 'no-level' },
      { level: 1, value: 'low' },
      { level: 3, value: 'mid' },
    ]
    // Arrays are NOT re-sorted: the LAST qualifying entry wins (3), never 7.
    expect(resolveScaling(makePlayerStats({ level: 5 }), scaling)).toEqual({ level: 3, value: 'mid' })
  })

  // CLA-208: classes.json stores scaling as object maps, e.g. Land's Aid {"10":"3d6","14":"4d6"}
  it('resolves object-map scaling to {level, damage} at the highest threshold <= level', () => {
    expect(resolveScaling(makePlayerStats({ level: 20 }), { '10': '3d6', '14': '4d6' }))
      .toEqual({ level: 14, damage: '4d6' })
    expect(resolveScaling(makePlayerStats({ level: 12 }), { '10': '3d6', '14': '4d6' }))
      .toEqual({ level: 10, damage: '3d6' })
  })

  it('sorts unordered object-map keys, drops non-numeric keys, and returns null below all thresholds', () => {
    expect(resolveScaling(makePlayerStats({ level: 20 }), { '14': '4d6', foo: 'bad', '10': '3d6' }))
      .toEqual({ level: 14, damage: '4d6' })
    expect(resolveScaling(makePlayerStats({ level: 3 }), { '10': '3d6', '14': '4d6' })).toBe(null)
  })
})

// ── getSaveDc ────────────────────────────────────────────────────

describe('getSaveDc', () => {
  it('computes 8 + ability modifier + proficiency, incl. negative modifiers', () => {
    const stats = makePlayerStats()
    expect(getSaveDc(stats, 'strength', 4)).toBe(16)
    expect(getSaveDc(stats, 'charisma', 4)).toBe(11)
  })

  it('defaults proficiency to 0 when omitted', () => {
    expect(getSaveDc(makePlayerStats(), 'dexterity')).toBe(10)
  })

  it('treats unknown abilities and missing abilities arrays as modifier 0', () => {
    expect(getSaveDc(makePlayerStats(), 'unknown', 4)).toBe(12)
    expect(getSaveDc(makePlayerStats({ abilities: undefined }), 'strength', 0)).toBe(8)
  })
})

// ── resolveHealingPoolExpression ─────────────────────────────────

describe('resolveHealingPoolExpression', () => {
  it('returns baseExpression when scaling is falsy (undefined base passes through)', () => {
    expect(resolveHealingPoolExpression('2d6', null)).toBe('2d6')
    expect(resolveHealingPoolExpression(undefined, null)).toBe(undefined)
  })

  it('applies the highest matching level, incl. between entries and beyond all entries', () => {
    const scaling = { 3: '3d6', 5: '4d6' }
    expect(resolveHealingPoolExpression('2d6', scaling, makePlayerStats({ level: 5 }))).toBe('4d6')
    expect(resolveHealingPoolExpression('2d6', scaling, makePlayerStats({ level: 4 }))).toBe('3d6')
    expect(resolveHealingPoolExpression('2d6', scaling, makePlayerStats({ level: 10 }))).toBe('4d6')
  })

  it('keeps baseExpression below all entries and ignores non-numeric scaling keys', () => {
    expect(resolveHealingPoolExpression('2d6', { 3: '3d6', 5: '4d6' }, makePlayerStats({ level: 1 }))).toBe('2d6')
    expect(resolveHealingPoolExpression('2d6', { invalid: 'bad', 3: '3d6', 5: '4d6' }, makePlayerStats({ level: 5 }))).toBe('4d6')
  })
})

// ── getSuperiorityDieSize ────────────────────────────────────────

describe('getSuperiorityDieSize', () => {
  it('returns d12/d10/d8 by level tier, defaulting to d8 for missing stats', () => {
    expect(getSuperiorityDieSize({ level: 18 })).toBe(12)
    expect(getSuperiorityDieSize({ level: 17 })).toBe(10)
    expect(getSuperiorityDieSize({ level: 10 })).toBe(10)
    expect(getSuperiorityDieSize({ level: 5 })).toBe(8)
    expect(getSuperiorityDieSize({})).toBe(8)
    expect(getSuperiorityDieSize(null)).toBe(8)
  })

  // FS-010: style dice beats the level table for non-Battle Masters.
  it('caps at d6 for a Superior Technique fighter who is not a Battle Master', () => {
    const stats = {
      level: 18,
      class: { name: 'Fighter', subclass: { name: 'Champion' }, fightingStyles: ['Superior Technique'] },
    }
    expect(getSuperiorityDieSize(stats)).toBe(6)
  })

  it('keeps the level table for Battle Masters who also list the style (major or subclass)', () => {
    const major = { level: 18, class: { name: 'Fighter', major: { name: 'Battle Master' }, fightingStyles: ['Superior Technique'] } }
    const subclass = { level: 18, class: { name: 'Fighter', subclass: { name: 'Battle Master' } } }
    expect(getSuperiorityDieSize(major)).toBe(12)
    expect(getSuperiorityDieSize(subclass)).toBe(12)
  })
})

// ── getPsionicEnergyDieSize ──────────────────────────────────────

describe('getPsionicEnergyDieSize', () => {
  it('prefers energy_die_type from the class_levels entry matching player level', () => {
    const stats = {
      level: 5,
      class: { class_levels: [{ level: 5, energy: { energy_die_type: 10 } }] },
    }
    expect(getPsionicEnergyDieSize(stats)).toBe(10)
    // An entry at a different level does not count — falls through to the tier table (d6 at 5).
    const stale = {
      level: 5,
      class: { class_levels: [{ level: 4, energy: { energy_die_type: 8 } }] },
    }
    expect(getPsionicEnergyDieSize(stale)).toBe(6)
  })

  // No-fallback law (B5-13 / charter Class A — B6-8 follow-on #3): the old
  // `|| 6` d6-fabrication pin FLIPS — a missing/corrupt energy_die_type is a
  // loud refusal (null + console.error naming holder and raw face), never a
  // fabricated die. The token then survives verbatim (no pair emitted) and
  // the consumer's refusal fires.
  it('refuses a missing energy_die_type — null + loud refusal, never a fabricated d6', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const stats = { name: 'PsiHero', level: 5, class: { class_levels: [{ level: 5, energy: {} }] } }
    expect(getPsionicEnergyDieSize(stats)).toBeNull()
    expect(errSpy).toHaveBeenCalledWith(
      '[automationExpressions] class energy_die_type is missing or corrupt — refusing to fabricate a die:',
      'PsiHero',
      undefined,
    )
    errSpy.mockRestore()
  })

  it.each([
    ['a non-numeric die string (the B6-8 NaN-exposure face)', 'd8'],
    ['a zero die', 0],
    ['an empty-string die', ''],
    ['a null die', null],
    // fixpass#1006 (ledger #10, Theme-1 die family — #953 finding 3): the
    // finite-and-positive contract ADMITTED FRACTIONAL dice (1.5 → '1d1.5'
    // junk). isInteger subsumes isFinite — a fractional die is refused here too.
    ['a FRACTIONAL die (1.5 → 1d1.5 junk vocabulary)', 1.5],
  ])('refuses %s — null + loud refusal, the die never rides into a roll', (_label, corruptDie) => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const stats = {
      name: 'PsiHero',
      level: 14,
      class: { name: 'Rogue', class_levels: [{ level: 14, energy: { energy_die_type: corruptDie } }] },
    }
    expect(getPsionicEnergyDieSize(stats)).toBeNull()
    expect(errSpy).toHaveBeenCalledWith(
      '[automationExpressions] class energy_die_type is missing or corrupt — refusing to fabricate a die:',
      'PsiHero',
      corruptDie,
    )
    errSpy.mockRestore()
  })

  it('uses a numeric-string die as-is — finiteness, not typeof (no over-refusal)', () => {
    const stats = { level: 14, class: { class_levels: [{ level: 14, energy: { energy_die_type: '10' } }] } }
    expect(getPsionicEnergyDieSize(stats)).toBe(10)
  })

  // The refused face at the evaluateAutoExpression contract: the token
  // survives verbatim (no pair), so the expression comes back a NON-NUMERIC
  // string the consumer's Number() guard refuses — never a fabricated number
  // and never a die-shaped string that would roll NaN.
  it('a refused die leaves the psionic token verbatim in the resolved expression', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const stats = {
      name: 'PsiHero',
      level: 14,
      class: { name: 'Rogue', class_levels: [{ level: 14, energy: { energy_die_type: 'd8' } }] },
      abilities: [{ name: 'Intelligence', bonus: 3 }],
    }
    expect(evaluateAutoExpression('psionic_energy_die', stats)).toBe('psionic_energy_die')
    expect(evaluateAutoExpression('psionic_energy_die + INT modifier', stats)).toBe('psionic_energy_die + 3')
    errSpy.mockRestore()
    warnSpy.mockRestore()
  })

  it('uses the level tier table when no class energy entry applies', () => {
    expect(getPsionicEnergyDieSize({ level: 17 })).toBe(12)
    expect(getPsionicEnergyDieSize({ level: 13 })).toBe(10)
    expect(getPsionicEnergyDieSize({ level: 9 })).toBe(8)
    expect(getPsionicEnergyDieSize({ level: 3 })).toBe(6)
    expect(getPsionicEnergyDieSize({})).toBe(6)
  })

  // fixpass#431: was a loud-fail divergence pin (toThrow on the unguarded class
  // deref). Now null-safe, mirroring getSuperiorityDieSize(null) → 8 above.
  it('is null-safe on null playerStats — returns the d6 tier default', () => {
    expect(getPsionicEnergyDieSize(null)).toBe(6)
  })
})

// ── resolveDiceExpression ────────────────────────────────────────

describe('resolveDiceExpression', () => {
  it.each([
    // [expression, expected, why] — base stats: prof 4, level 5, STR +4, CHA -1,
    // barbarian rage_damage 2, bardic_die 6
    ['proficiency_bonus', '4', 'plain proficiency'],
    ['proficiency_bonus_d4', '4d4', 'must beat short proficiency_bonus (else "4_d4")'],
    ['rage_damage_d6', '2d6', 'must beat short rage_damage (else "2_d6")'],
    ['rage_damage', '2', 'numeric rage bonus'],
    ['bardic_inspiration_die', '6', 'bardic die token'],
    ['1bardic_inspiration_die', '16', 'string concat quirk — "1" + "6"'],
    ['superiority_die', '8', 'superiority die size'],
    ['psionic_energy_die', '6', 'psionic energy die size'],
    ['martial_arts_die', 'martial_arts_die', 'no martial-arts row — the token survives verbatim for the consumer refusal (A15 no-fallback; the fabricated d4 default is deleted)'],
    ['favored_enemy', '0', 'default when class_levels has none'],
    ['ally_hit_die', '4', 'companion hit die'],
    ['spellSlotLevel', '2', 'camelCase slot token (slotLevel arg = 2)'],
    ['level', '5', 'generic level'],
    ['1STR modifier', '14', 'positive modifier appends'],
    ['1CHA modifier', '1-1', 'negative modifier concat quirk'],
  ])('resolves %s → %s (%s)', (expression, expected) => {
    expect(resolveDiceExpression(expression, makePlayerStats(), 2)).toBe(expected)
  })

  // Owner ruling 1.5 (2026-12-21 — the `|| 6` token default is DELETED):
  // the die token folds ONLY from the ruleset-correct data key; an absent
  // die leaves the token verbatim for the consumer's loud refusal (the
  // martial-arts/psionic no-fallback idiom); an authored-but-corrupt die
  // refuses loudly instead of fabricating a d6.
  it('folds the 5e class_specific bardic_inspiration_die token from data', () => {
    // pickClassLevelEntry is INDEX-based (classLevels[level-1]) — the die
    // rides the level-5 entry of a dense ladder, as real character data does.
    const stats = {
      proficiency: 4,
      level: 5,
      class: {
        name: 'Bard',
        class_levels: [
          { class_specific: { bardic_inspiration_die: 6 } },
          { class_specific: { bardic_inspiration_die: 6 } },
          { class_specific: { bardic_inspiration_die: 6 } },
          { class_specific: { bardic_inspiration_die: 6 } },
          { class_specific: { bardic_inspiration_die: 10 } },
        ],
      },
      abilities: [],
    }
    expect(resolveDiceExpression('bardic_inspiration_die', stats, 1)).toBe('10')
    expect(resolveDiceExpression('2 * bardic_inspiration_die', stats, 1)).toBe('2 * 10')
  })

  it('a refused Bardic Inspiration die leaves the token verbatim — no fabricated d6', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      // absent die (the non-bard face): SILENT null — the eager builder
      // must not log for every non-bard (the resolveMartialArtsDie policy)
      const noDie = { proficiency: 4, level: 5, class: { name: 'Fighter', class_levels: [{ level: 5 }] }, abilities: [] }
      expect(resolveDiceExpression('bardic_inspiration_die', noDie, 1)).toBe('bardic_inspiration_die')
      expect(errSpy).not.toHaveBeenCalled()
      // authored-but-corrupt die: LOUD refusal, token verbatim — the corrupt
      // face rides the level-5 entry (pickClassLevelEntry is index-based)
      const corrupt = {
        proficiency: 4,
        level: 5,
        class: {
          name: 'Bard',
          class_levels: [
            { bardic_die: 6 },
            { bardic_die: 6 },
            { bardic_die: 6 },
            { bardic_die: 6 },
            { bardic_die: 0 },
          ],
        },
        abilities: [],
      }
      expect(resolveDiceExpression('bardic_inspiration_die', corrupt, 1)).toBe('bardic_inspiration_die')
      expect(errSpy).toHaveBeenCalledTimes(1)
    } finally {
      errSpy.mockRestore()
    }
  })

  it('substitutes every class-level token spelling with the player level', () => {
    const stats = makePlayerStats()
    const tokens = [
      'monk level', 'monk_level', 'fighter_level', 'fighter level',
      'paladin level', 'barbarian_level', 'barbarian level', 'bard level',
      'cleric_level', 'cleric level', 'druid_level', 'rogue_level',
      'warlock_level', 'warlock level',
    ]
    for (const token of tokens) {
      expect(resolveDiceExpression(token, stats, 1)).toBe('5')
    }
  })

  it('resolves spell_slot_level from the slotLevel argument, defaulting to 1', () => {
    const stats = makePlayerStats()
    expect(resolveDiceExpression('spell_slot_level', stats)).toBe('1')
    expect(resolveDiceExpression('spell_slot_level', stats, 3)).toBe('3')
  })

  // Class A flip (#1044): the OLD pin asserted `|| 'intelligence'` — the token
  // folded the FIXTURE's INT +1 for a player with NO stored spellCastingAbility
  // (a fabricated ability/modifier). The token's only disk authors are
  // Heroism's tempHpExpression rows (Bard/Paladin — CHA casters): a CHA caster
  // with a missing/corrupt stored face would have silently folded INT. Now:
  // absent face → NO pair → the token survives verbatim for the consumer's loud
  // refusal (silent at the builder — the eager-builder non-caster precedent);
  // authored-corrupt → loud console.error at the ONE site that sees the raw
  // value. Never a fabricated value.
  // fixpass#1070 (owner ruling 2026-12-22 — DATA > CODE): the stored face is
  // the CANONICAL camelCase `spellCastingAbility` (the key every player
  // producer writes); the snake_case read is DELETED (no dual-reader) and the
  // resolving pins below now prove the lane UN-REFUSES for real players.
  it('Class A (#1044) + #1070: resolves spellcasting_ability_modifier via the STORED camelCase spellCastingAbility', () => {
    const cha = makePlayerStats({ spellAbilities: { spellCastingAbility: 'charisma' } })
    expect(resolveDiceExpression('spellcasting_ability_modifier', cha, 1)).toBe('-1')
  })

  // fixpass#1070 strongest form — Heroism's real authors (Bard/Paladin, CHA)
  // now RESOLVE: a camelCase-container CHA caster folds her real CHA modifier
  // into the tempHp expression instead of the token refusing verbatim.
  it('fixpass#1070: a real CHA caster (Heroism Bard/Paladin) resolves her CHA modifier — no refusal', () => {
    const paladin = makePlayerStats({ spellAbilities: { spellCastingAbility: 'Charisma' } })
    expect(resolveDiceExpression('spellcasting_ability_modifier', paladin, 1)).toBe('-1')
    expect(resolveDiceExpression('1d8 + spellcasting_ability_modifier', paladin, 1)).toBe('1d8-1')
  })

  it('Class A (#1044): no stored spellCastingAbility → the token survives verbatim — no INT fold', () => {
    expect(resolveDiceExpression('spellcasting_ability_modifier', makePlayerStats(), 1)).toBe('spellcasting_ability_modifier')
    expect(resolveDiceExpression('1d8 + spellcasting_ability_modifier', makePlayerStats(), 1)).toBe('1d8 + spellcasting_ability_modifier')
  })

  // fixpass#1070 no-legacy pin: the snake_case read is DELETED, not kept as a
  // fallback — a container carrying ONLY the monster-row-shaped snake_case key
  // is an absent face here (that key lives on MONSTER action rows, a different
  // lane): no pair, token survives verbatim. No dual-reader.
  it('fixpass#1070: a snake_case-only container reads as absent — no dual-reader, token verbatim', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const legacyShape = makePlayerStats({ spellAbilities: { spellcasting_ability: 'charisma' } })
      expect(resolveDiceExpression('spellcasting_ability_modifier', legacyShape, 1)).toBe('spellcasting_ability_modifier')
      expect(errSpy).not.toHaveBeenCalled()
    } finally {
      errSpy.mockRestore()
    }
  })

  it('Class A (#1044): an authored empty-string spellCastingAbility refuses LOUD — no pair, token verbatim', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const corrupt = makePlayerStats({ spellAbilities: { spellCastingAbility: '' } })
      expect(resolveDiceExpression('spellcasting_ability_modifier', corrupt, 1)).toBe('spellcasting_ability_modifier')
      expect(errSpy).toHaveBeenCalled()
    } finally {
      errSpy.mockRestore()
    }
  })

  // Class A (#1044): the consumer end of the refusal — an unfolded token never
  // reaches a number: evaluateAutoExpression warns and returns the string,
  // resolveNumericExpression refuses LOUD with null (zero-value path).
  it('Class A (#1044): resolveNumericExpression refuses LOUD (null) on an unfolded spellcasting token', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      expect(resolveNumericExpression('1d8 + spellcasting_ability_modifier', makePlayerStats(), 1)).toBeNull()
      expect(errSpy).toHaveBeenCalled()
    } finally {
      errSpy.mockRestore()
    }
  })

  it('reads martial_arts_die / favored_enemy from the level-matching class_levels entry', () => {
    const monk = makePlayerStats({ class: { name: 'monk', class_levels: [{ level: 5, martial_arts_die: 6 }] } })
    expect(resolveDiceExpression('martial_arts_die', monk, 1)).toBe('6')
    const ranger = makePlayerStats({ class: { name: 'ranger', class_levels: [{ level: 5, favored_enemy: 2 }] } })
    expect(resolveDiceExpression('favored_enemy', ranger, 1)).toBe('2')
  })

  // fixpass#1006 (ledger #10, Theme-1 die family — #953 finding 3): the
  // finite-and-positive contract ADMITTED FRACTIONAL dice (1.5 → '1d1.5' junk
  // vocabulary). isInteger subsumes isFinite — a fractional die is refused by
  // BOTH the martial_arts and bardic resolvers: the token survives verbatim for
  // the consumer's loud refusal, never a fabricated/rolled value.
  it('fixpass#1006: FRACTIONAL martial_arts_die / bardic_die are refused — tokens survive verbatim, loud refusal', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const monk = makePlayerStats({ class: { name: 'monk', class_levels: [{ level: 5, martial_arts_die: 1.5 }] } })
      expect(resolveDiceExpression('martial_arts_die', monk, 1)).toBe('martial_arts_die')
      const corrupt = {
        proficiency: 4,
        level: 5,
        class: { name: 'Bard', class_levels: [{ bardic_die: 6 }, { bardic_die: 6 }, { bardic_die: 6 }, { bardic_die: 6 }, { bardic_die: 1.5 }] },
        abilities: [],
      }
      expect(resolveDiceExpression('bardic_inspiration_die', corrupt, 1)).toBe('bardic_inspiration_die')
      expect(errSpy).toHaveBeenCalled()
    } finally {
      errSpy.mockRestore()
    }
  })

  it('clamps proficiency_bonus_d4 to a minimum of 1d4 when proficiency is 0 or negative', () => {
    expect(resolveDiceExpression('proficiency_bonus_d4', makePlayerStats({ proficiency: 0 }), 1)).toBe('1d4')
    expect(resolveDiceExpression('proficiency_bonus_d4', makePlayerStats({ proficiency: -1 }), 1)).toBe('1d4')
  })

  it('applies all replacements in one expression, leaving dice notation intact', () => {
    expect(resolveDiceExpression('1d6+proficiency_bonus+STR modifier', makePlayerStats(), 1)).toBe('1d6+4+4')
  })

  // fixpass#385: sign-aware fold at the ONE fold site — a negative modifier
  // consumes the authored '+' WITH its spacing, so a dice tail never becomes
  // the unparseable '+-N' shape. diceRoller.parseExpression strips ALL
  // whitespace before its tail match (diceRoller.js:82-87): '1d8 + -1' and
  // '1d8+-1' both collapse to '1d8+-1', whose '+-' can never match
  // ((?:[+-]\d+)+) → null → the consumer's refusal/silent-zero face. Shipped
  // spaced rows: 2024 classes.json '4d10 + WIS modifier' (Hand of Ultimate
  // Mercy), '1d10 + DEX modifier + monk level' (Deflect Missiles).
  it('consumes the authored "+" for negative modifier folds (spaced + unspaced)', () => {
    const wis8 = makePlayerStats({ abilities: [{ name: 'Wisdom', bonus: -1 }] })
    expect(resolveDiceExpression('4d10 + WIS modifier', wis8, 1)).toBe('4d10-1')
    expect(resolveDiceExpression('1d8+WIS modifier', wis8, 1)).toBe('1d8-1')
    // Later tokens stay intact around the consumed join: 'monk level' folds
    // first (pair order), then the signed DEX fold → '1d10-1 + 3'
    const dex8 = makePlayerStats({ level: 3, abilities: [{ name: 'Dexterity', bonus: -1 }] })
    expect(resolveDiceExpression('1d10 + DEX modifier + monk level', dex8, 1)).toBe('1d10-1 + 3')
  })

  it('folds every negative-capable modifier token sign-aware', () => {
    const neg = name => makePlayerStats({ abilities: [{ name, bonus: -2 }] })
    expect(resolveDiceExpression('1d8 + STR modifier', neg('Strength'), 1)).toBe('1d8-2')
    expect(resolveDiceExpression('1d8 + DEX modifier', neg('Dexterity'), 1)).toBe('1d8-2')
    expect(resolveDiceExpression('1d8 + CON modifier', neg('Constitution'), 1)).toBe('1d8-2')
    expect(resolveDiceExpression('1d8 + INT modifier', neg('Intelligence'), 1)).toBe('1d8-2')
    expect(resolveDiceExpression('1d8 + WIS modifier', neg('Wisdom'), 1)).toBe('1d8-2')
    expect(resolveDiceExpression('1d8 + CHA modifier', neg('Charisma'), 1)).toBe('1d8-2')
    // spellcasting_ability_modifier is the same fold class (a modifier value).
    // Class A flip (#1044): the OLD row rode the `|| 'intelligence'` fabrication
    // (neg('Intelligence') carries NO stored ability — the fold used the
    // fabricated INT). Honest data now rides: the stored camelCase
    // spellCastingAbility is authored on the fixture (fixpass#1070 key).
    const negSc = makePlayerStats({ abilities: [{ name: 'Intelligence', bonus: -2 }], spellAbilities: { spellCastingAbility: 'Intelligence' } })
    expect(resolveDiceExpression('1d8 + spellcasting_ability_modifier', negSc, 1)).toBe('1d8-2')
  })

  it('never produces a "+-" tail: the folded expression stays rollable end-to-end', () => {
    const wis8 = makePlayerStats({ abilities: [{ name: 'Wisdom', bonus: -1 }] })
    const folded = resolveDiceExpression('4d10 + WIS modifier', wis8, 1)
    expect(folded.replace(/\s/g, '')).not.toMatch(/\+-/)
    expect(canRollExpression(folded)).toBe(true)
    // The roll seam now succeeds where '4d10 + -1' nulled the consumer's
    // roll (4d10-1 minimum total is 3 — always a positive heal).
    const roll = rollExpression(folded)
    expect(roll).not.toBeNull()
    expect(roll.total).toBeGreaterThanOrEqual(3)
  })

  it('leaves non-negative and non-plus-adjacent folds byte-identical (untouched-face pins)', () => {
    // Positive modifier: plain in-place substitution, no sign consumption
    const wis16 = makePlayerStats({ abilities: [{ name: 'Wisdom', bonus: 3 }] })
    expect(resolveDiceExpression('1d8 + WIS modifier', wis16, 1)).toBe('1d8 + 3')
    // Leading bare negative token (no authored '+' to consume) — arithmetic
    // lanes evaluate it fine; byte-identical to the pre-fix substitution
    expect(resolveDiceExpression('CHA modifier + proficiency_bonus', makePlayerStats(), 1)).toBe('-1 + 4')
    // Operator-adjacent negative fold (no '+' before the token) stays verbatim
    const wis8 = makePlayerStats({ abilities: [{ name: 'Wisdom', bonus: -1 }] })
    expect(resolveDiceExpression('2 * WIS modifier', wis8, 1)).toBe('2 * -1')
  })

  it('maps ally_hit_die across every level bracket', () => {
    expect(resolveDiceExpression('ally_hit_die', makePlayerStats({ level: 1 }), 1)).toBe('4')
    expect(resolveDiceExpression('ally_hit_die', makePlayerStats({ level: 5 }), 1)).toBe('4')
    expect(resolveDiceExpression('ally_hit_die', makePlayerStats({ level: 9 }), 1)).toBe('6')
    expect(resolveDiceExpression('ally_hit_die', makePlayerStats({ level: 13 }), 1)).toBe('8')
    expect(resolveDiceExpression('ally_hit_die', makePlayerStats({ level: 17 }), 1)).toBe('10')
    expect(resolveDiceExpression('ally_hit_die', makePlayerStats({ level: 20 }), 1)).toBe('12')
  })

  it('resolves healer_kit only through the caller-supplied target-derived binding (extraTokens)', () => {
    // 5e Healer feat (public/data/feats.json '1d6 + 4 + healer_kit', owner
    // formula ruling 2026-12-14): the resolver's ONLY target-derived token —
    // the value is the target's maximum number of Hit Dice, threaded by the
    // caller that holds target context (healingHandler.js tend lane). Every
    // pre-existing caller passes no extraTokens: the token survives verbatim,
    // byte-identical to the pre-binding behaviour (the caller's refusal seam
    // then fires loudly — never a fabricated value).
    const stats = makePlayerStats()
    expect(resolveDiceExpression('1d6 + 4 + healer_kit', stats, 1, { healerKit: 7 })).toBe('1d6 + 4 + 7')
    expect(resolveDiceExpression('1d6 + 4 + healer_kit', stats, 1)).toBe('1d6 + 4 + healer_kit')
    expect(resolveDiceExpression('1d6 + 4 + healer_kit', stats, 1, {})).toBe('1d6 + 4 + healer_kit')
    expect(resolveDiceExpression('1d6 + 4 + healer_kit', stats, 1, { healerKit: null })).toBe('1d6 + 4 + healer_kit')
    expect(resolveDiceExpression('1d6 + 4 + healer_kit', stats, 1, { healerKit: NaN })).toBe('1d6 + 4 + healer_kit')
    expect(resolveDiceExpression('1d6 + 4 + healer_kit', stats, 1, { healerKit: undefined })).toBe('1d6 + 4 + healer_kit')
  })

  it('composes the healer_kit binding with ordinary tokens in one expression', () => {
    // The extraTokens merge is additive: proficiency_bonus still resolves,
    // and the substituted number collides with no later token.
    expect(resolveDiceExpression('1d6 + 4 + healer_kit + proficiency_bonus', makePlayerStats(), 1, { healerKit: 3 })).toBe('1d6 + 4 + 3 + 4')
  })

  // Q7 owner ruling 2026-12-19 (fixpass#780): 'spell_level' is the cast-context
  // token — the level the spell is cast AT, read from the cast context (the
  // spell data's own level field: cantrips are level 0 in public/data/spells.json
  // + 2024/spells.json). The Evocation Sculpt Spells count row needs the
  // cantrip face: 1 + 0 = 1, which 'spell_slot_level' cannot give (slotLevel
  // || 1 coerces the slotless cantrip to 1 — #755 residual). Caller-supplied
  // via extraTokens, the healerKit idiom: unbound → verbatim → the caller's
  // loud refusal fires (never a fabricated value).
  it('resolves spell_level only through the caller-supplied cast-context binding (extraTokens)', () => {
    const stats = makePlayerStats()
    expect(resolveDiceExpression('1 + spell_level', stats, undefined, { spellLevel: 0 })).toBe('1 + 0')
    expect(resolveDiceExpression('1 + spell_level', stats, undefined, { spellLevel: 3 })).toBe('1 + 3')
    expect(resolveDiceExpression('1 + spell_level', stats)).toBe('1 + spell_level')
    expect(resolveDiceExpression('1 + spell_level', stats, 1, {})).toBe('1 + spell_level')
    expect(resolveDiceExpression('1 + spell_level', stats, 1, { spellLevel: null })).toBe('1 + spell_level')
    expect(resolveDiceExpression('1 + spell_level', stats, 1, { spellLevel: NaN })).toBe('1 + spell_level')
    expect(resolveDiceExpression('1 + spell_level', stats, 1, { spellLevel: undefined })).toBe('1 + spell_level')
  })

  it('keeps spell_level distinct from spell_slot_level and the generic level token', () => {
    const stats = makePlayerStats()
    // The slot token's own contract is unchanged (slotLevel arg, default 1).
    expect(resolveDiceExpression('1 + spell_slot_level', stats, 3)).toBe('1 + 3')
    // One expression, three level tokens — each resolves to its own source.
    expect(resolveDiceExpression('spell_level + spell_slot_level + level', stats, 2, { spellLevel: 0 })).toBe('0 + 2 + 5')
  })

  it('returns falsy expressions unchanged', () => {
    expect(resolveDiceExpression(null, makePlayerStats(), 1)).toBe(null)
    expect(resolveDiceExpression('', makePlayerStats(), 1)).toBe('')
  })

  // fixpass#431: was a loud-fail divergence pin (toThrow). The WHOLE null surface
  // is now uniform — the psionic token resolves alongside its null-safe siblings
  // (proficiency 0, superiority d8, ally d4), exact values.
  it('resolves every token null-safe on null playerStats (psionic no longer the exception)', () => {
    expect(resolveDiceExpression('psionic_energy_die', null, 1)).toBe('6')
    expect(resolveDiceExpression('proficiency_bonus', null, 1)).toBe('0')
    expect(resolveDiceExpression('superiority_die', null, 1)).toBe('8')
    expect(resolveDiceExpression('ally_hit_die', null, 1)).toBe('4')
  })
})

// ── evaluateAutoExpression ───────────────────────────────────────
// Lane invariant: token substitution + arithmetic evaluation happen HERE;
// dice notation is returned as a STRING for diceRoller to evaluate later.

describe('evaluateAutoExpression', () => {
  it('returns falsy expressions unchanged', () => {
    expect(evaluateAutoExpression(null, makePlayerStats())).toBe(null)
    expect(evaluateAutoExpression('', makePlayerStats())).toBe('')
  })

  it('evaluates pure arithmetic to a number, auto-prefixing floor/ceil/round', () => {
    const stats = makePlayerStats()
    expect(evaluateAutoExpression('2+3', stats)).toBe(5)
    expect(evaluateAutoExpression('5-5', stats)).toBe(0)
    expect(evaluateAutoExpression('floor(3.7)', stats)).toBe(3)
    expect(evaluateAutoExpression('ceil(3.2)', stats)).toBe(4)
    expect(evaluateAutoExpression('round(3.5)', stats)).toBe(4)
  })

  it('substitutes tokens but keeps dice notation as strings for diceRoller', () => {
    const stats = makePlayerStats()
    expect(evaluateAutoExpression('1d6', stats)).toBe('1d6')
    expect(evaluateAutoExpression('2d8+3', stats)).toBe('2d8+3')
    expect(evaluateAutoExpression('1d6+proficiency_bonus', stats)).toBe('1d6+4')
    expect(evaluateAutoExpression('1d4+STR modifier', stats)).toBe('1d4+4')
  })

  // fixpass#385: the shipped dice row stays rollable through the fold —
  // pre-fix '4d10 + WIS modifier' (2024 classes.json Hand of Ultimate Mercy)
  // folded to '4d10 + -1', which isRollableDiceFormula's collapse check
  // passed but diceRoller could never parse (the consumer's null face).
  it('keeps the shipped spaced dice row rollable through the sign-aware fold', () => {
    const wis8 = makePlayerStats({ abilities: [{ name: 'Wisdom', bonus: -1 }] })
    expect(evaluateAutoExpression('4d10 + WIS modifier', wis8)).toBe('4d10-1')
    // Arithmetic rows are semantically unchanged: '5 + CON modifier' with
    // CON 8 (−1) → '5-1' → 4 (pre-fix '5 + -1' → 4 — the same number).
    const con8 = makePlayerStats({ abilities: [{ name: 'Constitution', bonus: -1 }] })
    expect(evaluateAutoExpression('5 + CON modifier', con8)).toBe(4)
  })

  it('clamps with _min_ across plain, token, and parenthesised expressions', () => {
    const stats = makePlayerStats()
    // The malformed 5_min_-3 falls through to the string-fallback console.warn
    // (logging contract owned by automationService.core.test.js) — silenced here.
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(evaluateAutoExpression('-5_min_3', stats)).toBe(3)
    expect(evaluateAutoExpression('10_min_3', stats)).toBe(10)
    expect(evaluateAutoExpression('-proficiency_bonus_min_2', stats)).toBe(2)
    expect(evaluateAutoExpression('(-proficiency_bonus - 2)_min_5', stats)).toBe(5)
    // Regex quirk: the minimum must be digits-only, so this stays verbatim.
    expect(evaluateAutoExpression('5_min_-3', stats)).toBe('5_min_-3')
    vi.restoreAllMocks()
  })

  it('returns Infinity for 1/0 but the original string when the result is NaN', () => {
    const stats = makePlayerStats()
    expect(evaluateAutoExpression('1/0', stats)).toBe(Infinity)
    expect(evaluateAutoExpression('0/0', stats)).toBe('0/0')
  })

  it('fully evaluates token arithmetic with no dice present', () => {
    expect(evaluateAutoExpression('ally_hit_die + proficiency_bonus', makePlayerStats({ level: 5 }), 1)).toBe(8)
  })

  // Q7 end-to-end count face: the two-step caller idiom (tempHpBuffHandler
  // Q4 2026-12-19 precedent) — resolveDiceExpression binds the cast context,
  // evaluateAutoExpression folds the arithmetic. Book: '1 + the spell's level'
  // (PHB p.117); cantrips are level 0 → 1 creature; 3rd-level slot → 4.
  it('evaluates the Sculpt Spells count cantrip-accurately end-to-end', () => {
    const stats = makePlayerStats()
    const cantripCount = evaluateAutoExpression(resolveDiceExpression('1 + spell_level', stats, undefined, { spellLevel: 0 }), stats)
    expect(cantripCount).toBe(1)
    const leveledCount = evaluateAutoExpression(resolveDiceExpression('1 + spell_level', stats, undefined, { spellLevel: 3 }), stats)
    expect(leveledCount).toBe(4)
  })
})

// ── Sculpt Spells count_expression disk row (Q7 ruling 2026-12-19) ──
// The #755 interim shape '1 + spell_slot_level' is retired by the Q7
// vocabulary extension — ONE canonical shape post-fix (no-legacy: no dual
// readers, no alias tolerance). The disk row is pinned verbatim + the
// cantrip face evaluated exactly (strongest form).

describe('Sculpt Spells count_expression disk row', () => {
  it('pins the disk row to the cantrip-accurate shape and evaluates the cantrip face exactly', () => {
    const sculptSpells = classes5e
      .find(c => c.name === 'Wizard')
      ?.subclasses?.find(sc => sc.index === 'evocation')
      ?.class_levels?.flatMap(cl => cl.features ?? [])
      .find(f => f.name === 'Sculpt Spells')
    expect(sculptSpells, '5e Evocation Sculpt Spells row exists on disk').toBeDefined()
    expect(sculptSpells.automation.count_expression).toBe('1 + spell_level')
    // Cantrip face, exact value: the spell data's level 0 → 1 + 0 = 1 creature.
    const stats = makePlayerStats()
    const resolved = resolveDiceExpression(sculptSpells.automation.count_expression, stats, undefined, { spellLevel: 0 })
    expect(evaluateAutoExpression(resolved, stats)).toBe(1)
  })
})

// ── 2024 Evoker Sculpt Spells count_expression disk row (B1-1 rename 2026-12-20) ──
// The 2024 Evoker major's lv6 feature was authored as the misnomer "Soulstitch
// Spells" / effect key soulstitch_spells with NO count formula. The owner ruling
// renamed it to the book's "Sculpt Spells" and migrated the effect key onto the
// ONE canonical sculpt_spells_allies_auto_save shape shared with 5e, adding the
// '1 + spell_level' count. This pin walks the ACTUAL 2024 disk row (majors field,
// not subclasses — 2024 vocabulary) and proves name + key + count landed + the
// count binds (cantrip level 0 → exactly 1 creature, no ||1 coercion).

describe('2024 Evoker Sculpt Spells count_expression disk row', () => {
  it('pins the renamed disk row (name + effect key + count) and evaluates the cantrip face exactly', () => {
    const sculptSpells = classes2024
      .find(c => c.name === 'Wizard')
      ?.majors?.find(m => m.name === 'Evoker')
      ?.features?.find(f => f.name === 'Sculpt Spells')
    expect(sculptSpells, '2024 Evoker Sculpt Spells row exists on disk (renamed off the soulstitch misnomer)').toBeDefined()
    expect(sculptSpells.automation.type).toBe('passive_rule')
    expect(sculptSpells.automation.effect).toBe('sculpt_spells_allies_auto_save')
    expect(sculptSpells.automation.count_expression).toBe('1 + spell_level')
    // Cantrip face, exact value: the spell data's level 0 → 1 + 0 = 1 creature.
    const stats = makePlayerStats()
    const resolved = resolveDiceExpression(sculptSpells.automation.count_expression, stats, undefined, { spellLevel: 0 })
    expect(evaluateAutoExpression(resolved, stats)).toBe(1)
  })
})

// ── martial_arts_die token — the dual-ruleset disk ladders (B1-2, 2026-12-20) ──
// The token read took ONLY the flat 2024 field (martial_arts_die on the
// class_levels entry), so every 5e monk — whose disk rows carry the ladder as
// class_specific.martial_arts {dice_count, dice_value} — fell through to the
// default d4 at EVERY level. The fix resolves the 5e shape; these pins walk
// BOTH ACTUAL disk ladders verbatim. Ladder sources (web-verified 2026-12-20,
// dnd5e.wikidot.com/monk + the 2024-vs-2014 comparisons): the 2014 PHB Monk
// table tops at d10 (d4 L1-4 → d6 L5-10 → d8 L11-16 → d10 L17-20 — there is
// NO d12 in the 2014 ladder); the d12 belongs to the 2024 ladder (d6 L1-4 →
// d8 L5-10 → d10 L11-16 → d12 L17-20). The dispatch's "d12@20" parenthetical
// conflated the two rulesets; each disk ladder matches its book, so the pins
// pin the disk verbatim (2014: level 20 → d10).

describe('martial_arts_die token — 5e class_specific ladder (disk-verbatim)', () => {
  const monk5e = classes5e.find(c => c.name === 'Monk')

  it.each([
    [1, '4'], [4, '4'], [5, '6'], [10, '6'], [11, '8'], [16, '8'], [17, '10'], [20, '10'],
  ])('resolves the 5e disk ladder at level %i → %s', (level, expected) => {
    const stats = { level, class: { name: 'Monk', class_levels: monk5e.class_levels } }
    expect(resolveDiceExpression('martial_arts_die', stats, 1)).toBe(expected)
  })

  it('the Deflect Missiles redirectAttack damage expression folds + stays rollable per the disk ladder', () => {
    const deflectMissiles = monk5e.class_levels
      .flatMap(l => l.features)
      .find(f => f.name === 'Deflect Missiles')
    // B1-2 data declaration — the byte-shape the missile-throw leg consumes
    // (damageReductionHandler.js handleRedirectAttack: rangePairToFeet dual
    // notation + evaluateAutoExpression rollable face).
    expect(deflectMissiles.automation.redirectAttack).toEqual({
      range: '20/60 ft.',
      damage: '1d[martial_arts_die] + DEX modifier',
    })
    const stats = {
      level: 5,
      abilities: [{ name: 'Dexterity', bonus: 2 }],
      class: { name: 'Monk', class_levels: monk5e.class_levels },
    }
    const resolved = resolveDiceExpression(deflectMissiles.automation.redirectAttack.damage, stats, 1)
    // The bracketed token face folds to the die SIZE inside the dice group
    // ('1d6 + 2') — NOT '1d[6]' (diceRoller strips '[...]' with its content;
    // the consumer's canRollExpression gate would refuse the bracketed face).
    expect(resolved).toBe('1d6 + 2')
    expect(canRollExpression(resolved)).toBe(true)
    expect(evaluateAutoExpression(resolved, stats)).toBe('1d6 + 2')
  })
})

describe('martial_arts_die token — 2024 flat field non-regression (disk-verbatim)', () => {
  const monk2024 = classes2024.find(c => c.name === 'Monk')

  it.each([
    [1, '6'], [4, '6'], [5, '8'], [10, '8'], [11, '10'], [16, '10'], [17, '12'], [20, '12'],
  ])('resolves the 2024 disk ladder at level %i → %s', (level, expected) => {
    const stats = { level, class: { name: 'Monk', class_levels: monk2024.class_levels } }
    expect(resolveDiceExpression('martial_arts_die', stats, 1)).toBe(expected)
  })
})

// ── martial_arts_die token — no-fallback refusal (B5-13 / charter Class A —
// A15; the B6-8 #3 psionic-token precedent, same file) ──
// The pre-fix truthiness reads + the no-data `return 4` silently fabricated a
// d4 for a falsy face (0/''/missing) and laundered it into the default. Both
// disk ladders author the die on EVERY monk level (the pins above), so an
// authored-but-corrupt face is a data defect (loud refusal) and an absent
// face means a non-monk (inert — the token is never legitimately consumed);
// either way the die is refused, never fabricated.
describe('martial_arts_die token — no-fallback refusal (A15)', () => {
  it.each([
    ['a non-numeric die string (the psionic NaN-exposure face)', 'd8'],
    ['a zero die', 0],
    ['an empty-string die', ''],
    ['an authored-null die', null],
    ['a negative die', -4],
  ])('refuses an authored corrupt 2024 flat face (%s) — loud + the token survives, never a fabricated d4', (_label, corruptDie) => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const stats = {
      name: 'BrokenMonk',
      level: 5,
      abilities: [{ name: 'Dexterity', bonus: 2 }],
      class: { name: 'Monk', class_levels: [{ level: 5, martial_arts_die: corruptDie }] },
    }
    // The resolver refuses: no pair is emitted, so the token survives verbatim
    // in BOTH token faces (the bare-token fold and the bracketed fold) — the
    // expression comes back a NON-NUMERIC string the consumer's gates refuse.
    expect(evaluateAutoExpression('martial_arts_die', stats)).toBe('martial_arts_die')
    expect(evaluateAutoExpression('1d[martial_arts_die] + DEX modifier', stats)).toBe('1d[martial_arts_die] + 2')
    expect(errSpy).toHaveBeenCalledWith(
      '[automationExpressions] class martial-arts die is missing or corrupt — refusing to fabricate a die:',
      corruptDie,
      undefined,
    )
    errSpy.mockRestore()
    warnSpy.mockRestore()
  })

  it('refuses a corrupt 5e class_specific dice_value — the Deflect Missiles bracketed face survives, never a fabricated d4', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const stats = {
      name: 'BrokenMonk5e',
      level: 5,
      abilities: [{ name: 'Dexterity', bonus: 2 }],
      class: { name: 'Monk', class_levels: [{ level: 5, class_specific: { martial_arts: { dice_count: 1, dice_value: 'd8' } } }] },
    }
    expect(evaluateAutoExpression('1d[martial_arts_die] + DEX modifier', stats)).toBe('1d[martial_arts_die] + 2')
    expect(errSpy).toHaveBeenCalledWith(
      '[automationExpressions] class martial-arts die is missing or corrupt — refusing to fabricate a die:',
      undefined,
      'd8',
    )
    errSpy.mockRestore()
    warnSpy.mockRestore()
  })

  it('uses a numeric-string die as-is — finiteness, not typeof (no over-refusal)', () => {
    const stats = { level: 5, class: { name: 'Monk', class_levels: [{ level: 5, martial_arts_die: '8' }] } }
    expect(resolveDiceExpression('martial_arts_die', stats, 1)).toBe('8')
  })

  it('an absent martial-arts row (non-monk) yields no pair SILENTLY — the resolver runs eagerly for every character, so the loud site is the consumer', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    // The barbarian fixture carries no martial-arts row on either shape: the
    // token survives verbatim and NO console.error fires here (per-character
    // eager resolution — logging absence would spam every non-monk).
    expect(resolveDiceExpression('martial_arts_die', makePlayerStats(), 1)).toBe('martial_arts_die')
    expect(errSpy).not.toHaveBeenCalled()
    errSpy.mockRestore()
  })
})

// ── STRING_SENTINEL_EXPRESSIONS — data-driven string markers ─────
// "class_level_scaling" (2024 classes.json maxKinds/maxRages/uses_expression)
// is resolved by component-level logic, not the expression engine. It must
// pass through verbatim WITHOUT the string-fallback console.warn (app-load
// noise). The malformed-expression warn-once control is owned by
// automationService.core.test.js (console discipline).

describe('evaluateAutoExpression string sentinels', () => {
  afterEach(() => vi.restoreAllMocks())

  it.each(STRING_SENTINEL_EXPRESSIONS)('returns sentinel %s verbatim without warning', (sentinel) => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    // Level 5 stats would otherwise let \blevel\b-style tokens corrupt a match;
    // the exact-string guard short-circuits before resolveDiceExpression.
    const result = evaluateAutoExpression(sentinel, makePlayerStats({ level: 5 }))
    expect(result).toBe(sentinel)
    expect(typeof result).toBe('string')
    expect(warn).not.toHaveBeenCalled()
  })

  // The malformed-non-sentinel warn-once control is owned by
  // automationService.core.test.js ("console discipline").

  it('reresolveAutomationUsesMax leaves sentinel uses_expression entries untouched and silent', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const stats = {
      level: 5,
      proficiency: 3,
      abilities: [{ name: 'Wisdom', bonus: 3 }],
      automation: {
        specialActions: [{
          type: 'resource_pool',
          name: 'Channel Divinity',
          uses: 2,
          usesMax: 2,
          uses_expression: 'class_level_scaling',
        }],
      },
    }
    reresolveAutomationUsesMax(stats)
    expect(stats.automation.specialActions[0].usesMax).toBe(2)
    expect(stats.automation.specialActions[0].uses).toBe(2)
    expect(warn).not.toHaveBeenCalled()
  })
})

// ── CLA-229: reresolveAutomationUsesMax ─────────────────────────
// Automation with uses_expression is collected by getPlayerStats BEFORE
// rules.getAbilities computes ability .bonus, so WIS-based pools baked at
// the min-1 floor (usesMax 1 despite WIS +3). This pass re-resolves the
// expressions once abilities exist — fixes the whole free-cast family.

describe('reresolveAutomationUsesMax (CLA-229)', () => {
  const wisPool = () => ({
    type: 'free_spell',
    name: 'Misty Wanderer',
    spell: 'Misty Step',
    uses: 1,
    uses_expression: 'WIS modifier_min_1',
    usesMax: 1,
    recharge: 'long_rest',
  })

  it('re-resolves usesMax/uses to the WIS modifier once abilities exist, honouring the min-1 floor', () => {
    const resolve = (wisdomBonus) => {
      const stats = {
        level: 15,
        proficiency: 5,
        abilities: [{ name: 'Wisdom', bonus: wisdomBonus }],
        automation: { specialActions: [wisPool()] },
      }
      reresolveAutomationUsesMax(stats)
      return stats.automation.specialActions[0]
    }
    expect(resolve(3)).toMatchObject({ usesMax: 3, uses: 3 })
    expect(resolve(-2).usesMax).toBe(1)
  })

  it('re-resolves every uses_expression category (Steps of the Fey family)', () => {
    const stats = {
      level: 17,
      proficiency: 6,
      abilities: [{ name: 'Charisma', bonus: 4 }, { name: 'Wisdom', bonus: 3 }],
      automation: {
        bonusActions: [{ type: 'steps_of_the_fey', name: 'Steps of the Fey', uses: 1, uses_expression: 'CHA modifier_min_1', usesMax: 1 }],
        actions: [{ type: 'free_spell', name: 'Other', uses: 1, uses_expression: 'WIS modifier_min_1', usesMax: 1 }],
      },
    }
    reresolveAutomationUsesMax(stats)
    expect(stats.automation.bonusActions[0].usesMax).toBe(4)
    expect(stats.automation.actions[0].usesMax).toBe(3)
  })

  it('leaves entries without uses_expression untouched', () => {
    const stats = {
      level: 5,
      abilities: [{ name: 'Wisdom', bonus: 3 }],
      automation: { specialActions: [{ type: 'free_spell', name: 'Fey Magic', uses: 1, recharge: 'long_rest' }] },
    }
    reresolveAutomationUsesMax(stats)
    expect(stats.automation.specialActions[0].uses).toBe(1)
    expect(stats.automation.specialActions[0].usesMax).toBeUndefined()
  })

  it('skips non-array automation values and null array entries', () => {
    const stats = {
      level: 5,
      abilities: [{ name: 'Wisdom', bonus: 3 }],
      automation: {
        settings: { flag: true },
        actions: [null, { type: 'free_spell', name: 'Other', uses_expression: 'WIS modifier_min_1' }],
      },
    }
    expect(() => reresolveAutomationUsesMax(stats)).not.toThrow()
    expect(stats.automation.settings).toEqual({ flag: true })
    expect(stats.automation.actions[0]).toBe(null)
    expect(stats.automation.actions[1].usesMax).toBe(3)
  })

  it('is null-safe on missing automation', () => {
    expect(() => reresolveAutomationUsesMax({})).not.toThrow()
    expect(() => reresolveAutomationUsesMax(null)).not.toThrow()
  })
})
