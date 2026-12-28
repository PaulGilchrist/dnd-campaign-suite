// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 00:44:27
// Expression ENGINE bytes — token table, arithmetic, _min_ clamps, die-token
// refusal contracts (no-fallback law), disk-row pins, and
// reresolveAutomationUsesMax — are owned HERE. Sibling files mock or consume
// this module; automationService.core.test.js cites this file for the engine
// bytes, rules.cla229-usesMax.test.js cites it for the reresolve unit behavior.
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
    name: 'TestCharacter',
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
      // fixpass#1259 twin shape (#18 family) paired pin: the token builder now
      // reads the level-matching row BY LEVEL (fleet .find idiom — the retired
      // index read found these rows positionally without a level field). The
      // fixture is ladder-shaped with level fields, like every disk row is.
      class_levels: [
        { level: 1, rage_damage: 2, bardic_die: 6 },
        { level: 2, rage_damage: 2, bardic_die: 6 },
        { level: 3, rage_damage: 2, bardic_die: 6 },
        { level: 4, rage_damage: 2, bardic_die: 6 },
        { level: 5, rage_damage: 2, bardic_die: 6 },
      ],
    },
    ...overrides,
  }
}

// ── resolveUses ──────────────────────────────────────────────────

describe('resolveUses', () => {
  it('passes numeric specs through and resolves proficiency_bonus from the authored PB', () => {
    expect(resolveUses(makePlayerStats(), 3)).toBe(3)
    expect(resolveUses(makePlayerStats(), 'proficiency_bonus')).toBe(4)
  })

  // No-fallback law (charter Class A — gated.md item 9 census, 2026-12-27):
  // the `proficiency || 0` branch and the `level || 1` tail are CORRUPT-
  // absence carriers (every character authors a PB derived from its level;
  // there is no rule-true absence) — the silent 0/1 fabrication is DELETED.
  // A missing/corrupt face is a corrupt character row: loud console.error +
  // honest null refusal, never a fabricated number. The pre-fix pins (missing
  // PB → 0; falsy level → 1) FLIP.
  it('refuses a missing/corrupt PB for proficiency_bonus — null + loud, never a fabricated 0', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      expect(resolveUses(makePlayerStats({ proficiency: undefined }), 'proficiency_bonus')).toBeNull()
      expect(errSpy).toHaveBeenCalledWith(
        '[automationExpressions] playerStats.proficiency is missing or corrupt — refusing to fabricate a proficiency bonus (derived from level, +2..+6 — never 0 or absent):',
        'TestCharacter',
        undefined,
      )
      errSpy.mockClear()
      expect(resolveUses(makePlayerStats({ proficiency: 0 }), 'proficiency_bonus')).toBeNull()
      expect(resolveUses(makePlayerStats({ proficiency: -3 }), 'proficiency_bonus')).toBeNull()
      expect(resolveUses(makePlayerStats({ proficiency: 2.5 }), 'proficiency_bonus')).toBeNull()
      expect(resolveUses(makePlayerStats({ proficiency: 'abc' }), 'proficiency_bonus')).toBeNull()
      expect(errSpy).toHaveBeenCalledTimes(4)
    } finally {
      errSpy.mockRestore()
    }
  })

  it('resolves "<class>_level" patterns: class-name match, fallback chain, unknown patterns', () => {
    // Class-name match (case-insensitive) → player level.
    expect(resolveUses(makePlayerStats(), 'barbarian_level')).toBe(5)
    expect(resolveUses(makePlayerStats({ class: { name: 'Barbarian' } }), 'barbarian_level')).toBe(5)
    // Name mismatch → class.levels → player level → 0 when level is falsy.
    // (The mismatch chain is NOT the item-9 face — its `|| 0` tail is the
    // honest uses-floor, untouched by the census; only the `|| 1` TAIL below
    // was converted.)
    expect(resolveUses(makePlayerStats({ class: { name: 'wizard', levels: 10 } }), 'barbarian_level')).toBe(10)
    expect(resolveUses(makePlayerStats({ class: { name: 'wizard' } }), 'barbarian_level')).toBe(5)
    expect(resolveUses(makePlayerStats({ class: undefined }), 'barbarian_level')).toBe(5)
    expect(resolveUses({ class: { name: 'wizard' }, level: 0 }, 'barbarian_level')).toBe(0)
    // Unrecognized pattern → player level (valid faces ride, silently).
    expect(resolveUses(makePlayerStats(), 'unknown_pattern')).toBe(5)
  })

  it('refuses a missing/corrupt level for the unrecognized-pattern tail — null + loud, never a fabricated 1', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      expect(resolveUses(makePlayerStats({ level: 0 }), 'unknown_pattern')).toBeNull()
      expect(errSpy).toHaveBeenCalledWith(
        '[automationExpressions] playerStats.level is missing or corrupt — refusing to fabricate a level (every character authors 1-20):',
        'TestCharacter',
        0,
      )
      errSpy.mockClear()
      expect(resolveUses(makePlayerStats({ level: undefined }), 'unknown_pattern')).toBeNull()
      expect(resolveUses(makePlayerStats({ level: -1 }), 'unknown_pattern')).toBeNull()
      expect(resolveUses(makePlayerStats({ level: 'abc' }), 'unknown_pattern')).toBeNull()
      expect(errSpy).toHaveBeenCalledTimes(3)
    } finally {
      errSpy.mockRestore()
    }
  })

  it('an explicit authored level/PB rides silently — no console noise on a healthy row', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      expect(resolveUses(makePlayerStats({ level: 20, proficiency: 6 }), 'unknown_pattern')).toBe(20)
      expect(resolveUses(makePlayerStats({ level: 20, proficiency: 6 }), 'proficiency_bonus')).toBe(6)
      // Numeric-string faces ride too — finiteness, not typeof (the #1006
      // no-over-refusal idiom).
      expect(resolveUses(makePlayerStats({ level: '7', proficiency: '3' }), 'unknown_pattern')).toBe(7)
      expect(resolveUses(makePlayerStats({ level: '7', proficiency: '3' }), 'proficiency_bonus')).toBe(3)
      expect(errSpy).not.toHaveBeenCalled()
    } finally {
      errSpy.mockRestore()
    }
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

  // CLA-208: classes.json stores scaling as object maps, e.g. Land's Aid
  // {"10":"3d6","14":"4d6"} — keys sorted, non-numeric keys dropped.
  it('resolves object-map scaling: sorts unordered keys, drops non-numeric keys, highest threshold <= level wins', () => {
    expect(resolveScaling(makePlayerStats({ level: 20 }), { '10': '3d6', '14': '4d6' }))
      .toEqual({ level: 14, damage: '4d6' })
    expect(resolveScaling(makePlayerStats({ level: 12 }), { '10': '3d6', '14': '4d6' }))
      .toEqual({ level: 10, damage: '3d6' })
    expect(resolveScaling(makePlayerStats({ level: 20 }), { '14': '4d6', foo: 'bad', '10': '3d6' }))
      .toEqual({ level: 14, damage: '4d6' })
    expect(resolveScaling(makePlayerStats({ level: 3 }), { '10': '3d6', '14': '4d6' })).toBe(null)
  })
})

// ── getSaveDc ────────────────────────────────────────────────────

// No-fallback law (charter Class A — gated.md item 2 / ledger #479, the
// spell-save-DC formula family): the retired `(proficiency || 0)` tail
// FABRICATED a DC-0-PB term onto a corrupt/absent proficiency. PB is a
// corrupt-absence carrier (derived from level, +2..+6 — never 0, never
// absent). Validate-first on the raw face — the ONE site that can see it —
// loud console.error + honest null, never a fabricated number. The pre-fix
// pins (omitted PB → 10; prof 0 → 8) FLIP. Full corrupt-face matrix + the
// sibling regression net: automationExpressions.getSaveDc.test.js.
describe('getSaveDc', () => {
  it('computes the exact book-true DC — 8 + proficiency bonus + ability modifier', () => {
    const stats = makePlayerStats()
    expect(getSaveDc(stats, 'strength', 4)).toBe(16) // 8 + STR(+4) + PB 4
    expect(getSaveDc(stats, 'charisma', 4)).toBe(11) // negative modifier rides: 8 + CHA(-1) + PB 4
    expect(getSaveDc(stats, 'unknown', 4)).toBe(12) // unknown ability → modifier 0 (abilityLookup normalize miss)
  })

  it('refuses a missing/corrupt proficiency — loud + null, never a fabricated DC', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      // Omitted PB (the pre-fix `|| 0` fabrication face → a fabricated 10):
      expect(getSaveDc(makePlayerStats(), 'dexterity')).toBeNull()
      expect(errSpy).toHaveBeenCalledWith(
        '[automationExpressions] getSaveDc: proficiency is missing or corrupt — refusing to fabricate a proficiency bonus (derived from level, +2..+6 — never 0 or absent):',
        'TestCharacter',
        undefined,
      )
      errSpy.mockClear()
      // Prof 0 (corrupt — PB is +2..+6, never 0; the pre-fix fabricated 8):
      expect(getSaveDc(makePlayerStats({ abilities: undefined }), 'strength', 0)).toBeNull()
      expect(errSpy).toHaveBeenCalledWith(
        '[automationExpressions] getSaveDc: proficiency is missing or corrupt — refusing to fabricate a proficiency bonus (derived from level, +2..+6 — never 0 or absent):',
        'TestCharacter',
        0,
      )
    } finally {
      errSpy.mockRestore()
    }
  })
})

// ── resolveHealingPoolExpression ─────────────────────────────────

describe('resolveHealingPoolExpression', () => {
  it('returns baseExpression when scaling is falsy (undefined base passes through)', () => {
    expect(resolveHealingPoolExpression('2d6', null)).toBe('2d6')
    expect(resolveHealingPoolExpression(undefined, null)).toBe(undefined)
  })

  it('applies the highest matching level entry, keeps base below all entries, ignores non-numeric keys', () => {
    const scaling = { 3: '3d6', 5: '4d6' }
    expect(resolveHealingPoolExpression('2d6', scaling, makePlayerStats({ level: 5 }))).toBe('4d6')
    expect(resolveHealingPoolExpression('2d6', scaling, makePlayerStats({ level: 4 }))).toBe('3d6')
    expect(resolveHealingPoolExpression('2d6', scaling, makePlayerStats({ level: 10 }))).toBe('4d6')
    expect(resolveHealingPoolExpression('2d6', scaling, makePlayerStats({ level: 1 }))).toBe('2d6')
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

  // FS-010: the Superior Technique fighting style caps the die at d6 for
  // NON-Battle Masters (trackedResources.js mirrors this max-dice gate);
  // Battle Masters (major or subclass) keep the level table.
  it('gates the Superior Technique d6 cap on Battle Master status', () => {
    const nonBattleMaster = {
      level: 18,
      class: { name: 'Fighter', subclass: { name: 'Champion' }, fightingStyles: ['Superior Technique'] },
    }
    expect(getSuperiorityDieSize(nonBattleMaster)).toBe(6)
    const battleMasterMajor = { level: 18, class: { name: 'Fighter', major: { name: 'Battle Master' }, fightingStyles: ['Superior Technique'] } }
    const battleMasterSubclass = { level: 18, class: { name: 'Fighter', subclass: { name: 'Battle Master' } } }
    expect(getSuperiorityDieSize(battleMasterMajor)).toBe(12)
    expect(getSuperiorityDieSize(battleMasterSubclass)).toBe(12)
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
  // the consumer's refusal fires. fixpass#1006 (Theme-1 die family): the
  // finite-and-positive contract is isInteger — a fractional die (1.5 →
  // '1d1.5' junk) is refused too.
  it.each([
    ['a missing die', undefined],
    ['a non-numeric die string (the B6-8 NaN-exposure face)', 'd8'],
    ['a zero die', 0],
    ['an empty-string die', ''],
    ['a null die', null],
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
      proficiency: 5, // honest producer PB (level 14 → floor(13/4)+2 = 5)
      class: { name: 'Rogue', class_levels: [{ level: 14, energy: { energy_die_type: 'd8' } }] },
      abilities: [{ name: 'Intelligence', bonus: 3 }],
    }
    expect(evaluateAutoExpression('psionic_energy_die', stats)).toBe('psionic_energy_die')
    expect(evaluateAutoExpression('psionic_energy_die + INT modifier', stats)).toBe('psionic_energy_die + 3')
    errSpy.mockRestore()
    warnSpy.mockRestore()
  })

  // fixpass#431: null-safe on null playerStats (was a loud-fail toThrow pin) —
  // mirrors getSuperiorityDieSize(null) → 8; falls through to the d6 tier.
  it('uses the level tier table when no class energy entry applies; null-safe on null playerStats', () => {
    expect(getPsionicEnergyDieSize({ level: 17 })).toBe(12)
    expect(getPsionicEnergyDieSize({ level: 13 })).toBe(10)
    expect(getPsionicEnergyDieSize({ level: 9 })).toBe(8)
    expect(getPsionicEnergyDieSize({ level: 3 })).toBe(6)
    expect(getPsionicEnergyDieSize({})).toBe(6)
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
    // The fleet .find idiom reads the row BY LEVEL (fixpass#1259 #18 family —
    // the retired index read was classLevels[level-1]); the die rides the
    // level-5 entry of a dense ladder, as real character data does (every disk
    // row carries a level field).
    const stats = {
      proficiency: 4,
      level: 5,
      class: {
        name: 'Bard',
        class_levels: [
          { level: 1, class_specific: { bardic_inspiration_die: 6 } },
          { level: 2, class_specific: { bardic_inspiration_die: 6 } },
          { level: 3, class_specific: { bardic_inspiration_die: 6 } },
          { level: 4, class_specific: { bardic_inspiration_die: 6 } },
          { level: 5, class_specific: { bardic_inspiration_die: 10 } },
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
      // face rides the level-5 entry (the fleet .find idiom reads the row BY
      // LEVEL; the retired index read was classLevels[level-1])
      const corrupt = {
        proficiency: 4,
        level: 5,
        class: {
          name: 'Bard',
          class_levels: [
            { level: 1, bardic_die: 6 },
            { level: 2, bardic_die: 6 },
            { level: 3, bardic_die: 6 },
            { level: 4, bardic_die: 6 },
            { level: 5, bardic_die: 0 },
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

  // KEEP-WITH-EVIDENCE (gated.md item 9 census, 2026-12-27): the
  // `slotLevel || 1` face STAYS — unlike the level/PB faces (corrupt-absence
  // carriers, converted to loud gates), the slotLevel parameter's absence
  // carrier is RULE-TRUE: a cantrip has NO slot level (book), so the
  // parameter legitimately has no value in a cantrip/slot-less context, and
  // the cast lane carries the cantrip face through the SEPARATE spell_level
  // token (Q7 owner ruling 2026-12-19). Every disk author of spell_slot_level
  // is a slot-ONLY context (Aid / Disciple of Life / Blessed Healer /
  // Divine Smite / Arcane Ward — all "1st level or higher" or slot-consuming)
  // where the caller supplies the slot; the default is inert for every
  // rule-true absence on disk. A future no-fallback sweep MUST NOT convert
  // this face — that would fabricate a loud refusal where the book is silent
  // (the S207 discipline). The rule-true absence stays SILENT: no
  // console.error on the defaulted face.
  it('KEEP-WITH-EVIDENCE: spell_slot_level resolves from the slotLevel argument, defaulting to 1 SILENTLY (rule-true cantrip absence — not a convertible face)', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      expect(resolveDiceExpression('spell_slot_level', makePlayerStats(), undefined)).toBe('1')
      expect(resolveDiceExpression('spell_slot_level', makePlayerStats(), 3)).toBe('3')
      expect(errSpy).not.toHaveBeenCalled()
    } finally {
      errSpy.mockRestore()
    }
  })

  // Class A (#1044) + fixpass#1070 (owner ruling 2026-12-22 — DATA > CODE):
  // the OLD `|| 'intelligence'` pin fabricated an INT fold for a player with
  // NO stored spellCastingAbility. The stored face is now the canonical
  // camelCase `spellCastingAbility` (the key every player producer writes;
  // the token's only disk authors are Heroism's tempHpExpression rows —
  // Bard/Paladin, both CHA casters); the snake_case read is DELETED
  // (no dual-reader). A real CHA caster folds her real modifier, at any
  // casing, standalone or inside a larger expression.
  it('resolves spellcasting_ability_modifier via the STORED camelCase spellCastingAbility', () => {
    const cha = makePlayerStats({ spellAbilities: { spellCastingAbility: 'charisma' } })
    expect(resolveDiceExpression('spellcasting_ability_modifier', cha, 1)).toBe('-1')
    const paladin = makePlayerStats({ spellAbilities: { spellCastingAbility: 'Charisma' } })
    expect(resolveDiceExpression('spellcasting_ability_modifier', paladin, 1)).toBe('-1')
    expect(resolveDiceExpression('1d8 + spellcasting_ability_modifier', paladin, 1)).toBe('1d8-1')
  })

  // Class A (#1044) + fixpass#1070 no-legacy pin: an ABSENT face — a missing
  // key, OR a container carrying ONLY the monster-row-shaped snake_case key
  // (that key lives on MONSTER action rows, a different lane) — emits no
  // pair: the token survives verbatim SILENTLY (the builder runs eagerly for
  // every character). No dual-reader, no INT fabrication.
  it('an absent spellCastingAbility (missing key or snake_case-only) → token verbatim, silently', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      expect(resolveDiceExpression('spellcasting_ability_modifier', makePlayerStats(), 1)).toBe('spellcasting_ability_modifier')
      expect(resolveDiceExpression('1d8 + spellcasting_ability_modifier', makePlayerStats(), 1)).toBe('1d8 + spellcasting_ability_modifier')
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
  // resolveNumericExpression refuses LOUD with null (zero-value path). (The
  // numeric-APPLICATION contract — dice rolls, maximize, clamps — is owned by
  // automationService.core.test.js.)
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

  // fixpass#1006 (Theme-1 die family): the finite-and-positive contract is
  // isInteger — a fractional die (1.5 → '1d1.5' junk vocabulary) is refused
  // by BOTH the martial_arts and bardic resolvers: the token survives
  // verbatim for the consumer's loud refusal, never a fabricated/rolled value.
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

  // No-fallback law (charter Class A — gated.md item 9 census, 2026-12-27):
  // the old clamp pin (prof 0/-1 → '1d4') FLIPS — PB is a corrupt-absence
  // carrier, so prof 0/-1 is a corrupt row: the pair is dropped, the token
  // survives verbatim + loud console.error, never a fabricated '1d4' (the
  // Math.max(1, null) face is guarded at the pair site).
  it('refuses proficiency_bonus_d4 on a corrupt PB (0 / negative) — token verbatim + loud, never a fabricated 1d4', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      expect(resolveDiceExpression('proficiency_bonus_d4', makePlayerStats({ proficiency: 0 }), 1)).toBe('proficiency_bonus_d4')
      expect(resolveDiceExpression('proficiency_bonus_d4', makePlayerStats({ proficiency: -1 }), 1)).toBe('proficiency_bonus_d4')
      expect(errSpy).toHaveBeenCalledTimes(2)
      expect(String(errSpy.mock.calls[0][0])).toContain('playerStats.proficiency is missing or corrupt')
    } finally {
      errSpy.mockRestore()
    }
  })

  // No-fallback law (charter Class A — gated.md item 9 census, 2026-12-27):
  // the `ps.level || 1` face is a CORRUPT-absence carrier (every character
  // authors level 1-20 — there is no rule-true absence) — the fabricated
  // level-1 default is DELETED. A missing/corrupt level refuses LOUDLY at the
  // ONE site that sees the raw value: NO pair is emitted (the trailing
  // no-pair filter), EVERY level token (the generic \blevel\b and all 14
  // <class> level spellings) survives verbatim, and the consumer's loud
  // refusal fires. An explicit authored level rides SILENTLY.
  it.each([
    ['a zero level', 0],
    ['a missing level', undefined],
    ['a null level', null],
    ['a negative level', -1],
    ['a fractional level', 1.5],
    ['a non-numeric level', 'abc'],
  ])('refuses %s — every level token survives verbatim + loud, never a fabricated 1', (_label, corruptLevel) => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const stats = makePlayerStats({ level: corruptLevel })
      expect(resolveDiceExpression('level', stats, 1)).toBe('level')
      expect(resolveDiceExpression('monk level', stats, 1)).toBe('monk level')
      expect(resolveDiceExpression('1d10 + DEX modifier + monk level', stats, 1)).toBe('1d10 + 2 + monk level')
      expect(errSpy).toHaveBeenCalledWith(
        '[automationExpressions] playerStats.level is missing or corrupt — refusing to fabricate a level (every character authors 1-20):',
        'TestCharacter',
        corruptLevel,
      )
    } finally {
      errSpy.mockRestore()
    }
  })

  // The consumer end of the refusal: resolveNumericExpression's loud null
  // (the zero-value path) — the fabricated level never rides into a roll.
  it('resolveNumericExpression refuses LOUD (null) on a corrupt level token', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      expect(resolveNumericExpression('level + 1', makePlayerStats({ level: 0 }))).toBeNull()
      expect(errSpy).toHaveBeenCalled()
    } finally {
      errSpy.mockRestore()
      warnSpy.mockRestore()
    }
  })

  it('an explicit authored level/PB rides silently — no console noise on a healthy row', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      expect(resolveDiceExpression('level + proficiency_bonus', makePlayerStats(), 1)).toBe('5 + 4')
      expect(errSpy).not.toHaveBeenCalled()
    } finally {
      errSpy.mockRestore()
    }
  })

  // fixpass#385: sign-aware fold at the ONE fold site — a negative modifier
  // consumes the authored '+' WITH its spacing, so a dice tail never becomes
  // the unparseable '+-N' shape (diceRoller strips all whitespace before its
  // tail match: '1d8 + -1' and '1d8+-1' both collapse to '1d8+-1' → null).
  // Shipped spaced rows: 2024 classes.json '4d10 + WIS modifier' (Hand of
  // Ultimate Mercy), '1d10 + DEX modifier + monk level' (Deflect Missiles).
  it('consumes the authored "+" for negative modifier folds and stays rollable end-to-end', () => {
    const wis8 = makePlayerStats({ abilities: [{ name: 'Wisdom', bonus: -1 }] })
    expect(resolveDiceExpression('4d10 + WIS modifier', wis8, 1)).toBe('4d10-1')
    expect(resolveDiceExpression('1d8+WIS modifier', wis8, 1)).toBe('1d8-1')
    // Later tokens stay intact around the consumed join: 'monk level' folds
    // first (pair order), then the signed DEX fold → '1d10-1 + 3'
    const dex8 = makePlayerStats({ level: 3, abilities: [{ name: 'Dexterity', bonus: -1 }] })
    expect(resolveDiceExpression('1d10 + DEX modifier + monk level', dex8, 1)).toBe('1d10-1 + 3')
    // The roll seam now succeeds where '4d10 + -1' nulled the consumer's
    // roll (4d10-1 minimum total is 3 — always a positive heal).
    const folded = resolveDiceExpression('4d10 + WIS modifier', wis8, 1)
    expect(canRollExpression(folded)).toBe(true)
    const roll = rollExpression(folded)
    expect(roll).not.toBeNull()
    expect(roll.total).toBeGreaterThanOrEqual(3)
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
    // The honest data rides: the stored camelCase spellCastingAbility is
    // authored on the fixture (fixpass#1070 key) — no fabricated INT fold.
    const negSc = makePlayerStats({ abilities: [{ name: 'Intelligence', bonus: -2 }], spellAbilities: { spellCastingAbility: 'Intelligence' } })
    expect(resolveDiceExpression('1d8 + spellcasting_ability_modifier', negSc, 1)).toBe('1d8-2')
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

  // 5e Healer feat (public/data/feats.json '1d6 + 4 + healer_kit', owner
  // formula ruling 2026-12-14): the resolver's ONLY target-derived token —
  // the value is the target's maximum number of Hit Dice, threaded by the
  // caller that holds target context (healingHandler.js tend lane). No
  // binding (or a non-finite one) → the token survives verbatim and the
  // caller's refusal seam fires loudly — never a fabricated value. The
  // extraTokens merge is additive: ordinary tokens still resolve.
  it('resolves healer_kit only through the caller-supplied target-derived binding (extraTokens)', () => {
    const stats = makePlayerStats()
    expect(resolveDiceExpression('1d6 + 4 + healer_kit', stats, 1, { healerKit: 7 })).toBe('1d6 + 4 + 7')
    expect(resolveDiceExpression('1d6 + 4 + healer_kit', stats, 1)).toBe('1d6 + 4 + healer_kit')
    expect(resolveDiceExpression('1d6 + 4 + healer_kit', stats, 1, {})).toBe('1d6 + 4 + healer_kit')
    expect(resolveDiceExpression('1d6 + 4 + healer_kit', stats, 1, { healerKit: null })).toBe('1d6 + 4 + healer_kit')
    expect(resolveDiceExpression('1d6 + 4 + healer_kit', stats, 1, { healerKit: NaN })).toBe('1d6 + 4 + healer_kit')
    expect(resolveDiceExpression('1d6 + 4 + healer_kit', stats, 1, { healerKit: undefined })).toBe('1d6 + 4 + healer_kit')
    // Composition: proficiency_bonus still resolves, the substituted number
    // collides with no later token.
    expect(resolveDiceExpression('1d6 + 4 + healer_kit + proficiency_bonus', stats, 1, { healerKit: 3 })).toBe('1d6 + 4 + 3 + 4')
  })

  // Q7 owner ruling 2026-12-19 (fixpass#780): 'spell_level' is the
  // cast-context token — the level the spell is cast AT, read from the cast
  // context (the spell data's own level field: cantrips are level 0 in
  // public/data/spells.json + 2024/spells.json). The Evocation Sculpt Spells
  // count row needs the cantrip face: 1 + 0 = 1, which 'spell_slot_level'
  // cannot give (slotLevel || 1 coerces the slotless cantrip to 1 — #755
  // residual). Caller-supplied via extraTokens, the healerKit idiom:
  // unbound → verbatim → the caller's loud refusal fires.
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

  // fixpass#431: was a loud-fail divergence pin (toThrow). The WHOLE null
  // surface is uniform — the psionic token resolves alongside its
  // null-safe siblings, exact values. No-fallback law (charter Class A —
  // gated.md item 9 census, 2026-12-27) SPLITS the surface honestly: the
  // level/PB token faces are corrupt-absence carriers, so a null playerStats
  // refuses them LOUDLY (token verbatim + console.error — the '0'/level-1
  // fabrication is gone); the class-die tier faces (superiority d8 / ally d4
  // / psionic d6) are the fixpass#431-owned tier defaults, untouched by the
  // census.
  it('null playerStats: the level/PB faces refuse loudly (verbatim tokens), the tier-die faces stay null-safe', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      expect(resolveDiceExpression('proficiency_bonus', null, 1)).toBe('proficiency_bonus')
      expect(resolveDiceExpression('level', null, 1)).toBe('level')
      expect(resolveDiceExpression('monk level', null, 1)).toBe('monk level')
      // The tier-die faces are fixpass#431-owned defaults — they still resolve
      // to their tier values (untouched by the census). The eager level/PB
      // gate logs on EVERY call for this corrupt row (the builder runs eagerly
      // for every resolution — the loud face of a corrupt character row).
      expect(resolveDiceExpression('psionic_energy_die', null, 1)).toBe('6')
      expect(resolveDiceExpression('superiority_die', null, 1)).toBe('8')
      expect(resolveDiceExpression('ally_hit_die', null, 1)).toBe('4')
      expect(errSpy).toHaveBeenCalled()
    } finally {
      errSpy.mockRestore()
    }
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

// ── Sculpt Spells count_expression disk rows (Q7 ruling 2026-12-19) ──
// The #755 interim shape '1 + spell_slot_level' is retired by the Q7
// vocabulary extension — ONE canonical shape post-fix (no-legacy: no dual
// readers, no alias tolerance). Both disk rows are pinned verbatim + the
// cantrip face evaluated exactly (strongest form).

describe('Sculpt Spells count_expression disk row', () => {
  it('pins the 5e disk row to the cantrip-accurate shape and evaluates the cantrip face exactly', () => {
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
// '1 + spell_level' count. This pin walks the ACTUAL 2024 disk row (majors
// field, not subclasses — 2024 vocabulary) and proves name + key + count landed
// + the count binds (cantrip level 0 → exactly 1 creature, no ||1 coercion).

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
// BOTH ACTUAL disk ladders verbatim. Ladder sources (web-verified 2026-12-20):
// the 2014 PHB Monk table tops at d10 (d4 L1-4 → d6 L5-10 → d8 L11-16 → d10
// L17-20 — there is NO d12 in the 2014 ladder); the d12 belongs to the 2024
// ladder (d6 L1-4 → d8 L5-10 → d10 L11-16 → d12 L17-20). Each disk ladder
// matches its book, so the pins pin the disk verbatim (2014: level 20 → d10).

describe('martial_arts_die token — 5e class_specific ladder (disk-verbatim)', () => {
  const monk5e = classes5e.find(c => c.name === 'Monk')

  it.each([
    [1, '4'], [4, '4'], [5, '6'], [10, '6'], [11, '8'], [16, '8'], [17, '10'], [20, '10'],
  ])('resolves the 5e disk ladder at level %i → %s', (level, expected) => {
    // The honest producer mirror: the eager level/PB gate (gated.md item 9
    // census) refuses a row without a PB — real playerStats always carry the
    // book PB derived from their level (floor((level-1)/4)+2).
    const stats = { level, proficiency: Math.floor((level - 1) / 4) + 2, class: { name: 'Monk', class_levels: monk5e.class_levels } }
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
      proficiency: 3, // honest producer PB (level 5 → floor(4/4)+2 = 3) — the eager gate refuses a row without one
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
    const stats = { level, proficiency: Math.floor((level - 1) / 4) + 2, class: { name: 'Monk', class_levels: monk2024.class_levels } }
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
      proficiency: 3, // honest producer PB — the CORRUPT face under test is the die, not the row's PB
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
      proficiency: 3, // honest producer PB — the CORRUPT face under test is the die, not the row's PB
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
    const stats = { level: 5, proficiency: 3, class: { name: 'Monk', class_levels: [{ level: 5, martial_arts_die: '8' }] } }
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
  it('re-resolves usesMax/uses across every automation category once abilities exist, honouring the min-1 floor', () => {
    const stats = {
      level: 17,
      proficiency: 6,
      abilities: [{ name: 'Charisma', bonus: 4 }, { name: 'Wisdom', bonus: 3 }],
      automation: {
        specialActions: [{ type: 'free_spell', name: 'Misty Wanderer', spell: 'Misty Step', uses: 1, uses_expression: 'WIS modifier_min_1', usesMax: 1, recharge: 'long_rest' }],
        bonusActions: [{ type: 'steps_of_the_fey', name: 'Steps of the Fey', uses: 1, uses_expression: 'CHA modifier_min_1', usesMax: 1 }],
        actions: [{ type: 'free_spell', name: 'Other', uses: 1, uses_expression: 'WIS modifier_min_1', usesMax: 1 }],
      },
    }
    reresolveAutomationUsesMax(stats)
    expect(stats.automation.specialActions[0]).toMatchObject({ usesMax: 3, uses: 3 })
    expect(stats.automation.bonusActions[0].usesMax).toBe(4)
    expect(stats.automation.actions[0].usesMax).toBe(3)
    // The min-1 floor: a negative modifier clamps to 1, never a zero pool.
    const negative = {
      level: 15,
      proficiency: 5,
      abilities: [{ name: 'Wisdom', bonus: -2 }],
      automation: { specialActions: [{ type: 'free_spell', name: 'Misty Wanderer', uses: 1, uses_expression: 'WIS modifier_min_1', usesMax: 1, recharge: 'long_rest' }] },
    }
    reresolveAutomationUsesMax(negative)
    expect(negative.automation.specialActions[0].usesMax).toBe(1)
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

  it('is defensive on malformed automation: skips non-array values and null entries, null-safe on missing automation', () => {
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
    expect(() => reresolveAutomationUsesMax({})).not.toThrow()
    expect(() => reresolveAutomationUsesMax(null)).not.toThrow()
  })
})