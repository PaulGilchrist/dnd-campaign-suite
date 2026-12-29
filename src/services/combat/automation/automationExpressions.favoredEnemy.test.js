// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 20:05:20
// Favored Enemy SCHEMA-AWARE gate pins (gated.md item 8 adjudication,
// 2026-12-27 — Class A parity). The engine face was ruleset-BLIND
// (`classLevelEntry.favored_enemy || 0` — one silent 0-fabrication for both
// rulesets). CENSUS (the disk pin below proves it): the 2024 disk authors
// favored_enemy on EVERY Ranger class_levels row (20/20: lv1-4=2, lv5-8=3,
// lv9-12=4, lv13-16=5, lv17-20=6) and consumes it through the
// `favored_enemy_min_1` free-cast uses expression; the 5e disk authors ZERO
// rows (the 2014 Favored Enemy grants no use-count). So 2024 absence is a
// CORRUPT row → loud refusal; 5e absence is RULE-TRUE → silent honest 0.
// BOTH faces are pinned in the strongest form — the 5e keep-with-evidence
// face is pinned so a future no-fallback sweep does NOT falsely convert it
// loud. The engine bytes (token table, arithmetic, _min_ clamps) are owned
// by automationExpressions.test.js; this file owns the schema-aware gate.
import { describe, it, expect, vi, afterEach } from 'vitest'
import { resolveDiceExpression, evaluateAutoExpression } from './automationExpressions.js'
import classes5e from '../../../../public/data/classes.json'
import classes2024 from '../../../../public/data/2024/classes.json'

// ── Helpers ──────────────────────────────────────────────────────

function makeStats(overrides = {}) {
  return {
    name: 'TestRanger',
    proficiency: 2,
    level: 5,
    abilities: [],
    class: { name: 'Ranger', class_levels: [{ level: 5, favored_enemy: 3 }] },
    ...overrides,
  }
}

// Ranger row WITHOUT the favored_enemy field — the corrupt face on 2024,
// the rule-true face on 5e.
function makeRangerRowWithoutField() {
  return { name: 'Ranger', class_levels: [{ level: 5 }] }
}

let errSpy
afterEach(() => {
  errSpy?.mockRestore()
  errSpy = undefined
})

function spyError() {
  errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
  return errSpy
}

// ── disk census — the evidence base for the schema-awareness ────

describe('disk census — favored_enemy authorship (the schema-awareness evidence)', () => {
  it('the 2024 disk authors favored_enemy on EVERY Ranger row (20/20, ladder 2-6); the 5e disk authors ZERO (every class, every level)', () => {
    const ranger = classes2024.find(c => c.name === 'Ranger')
    expect(ranger.class_levels).toHaveLength(20)
    for (const row of ranger.class_levels) {
      expect(row.favored_enemy, `2024 Ranger level ${row.level}`).toBeTypeOf('number')
      expect(row.favored_enemy).toBeGreaterThanOrEqual(2)
      expect(row.favored_enemy).toBeLessThanOrEqual(6)
    }
    for (const cls of classes5e) {
      for (const row of cls.class_levels || []) {
        expect(row.favored_enemy, `5e ${cls.name} level ${row.level}`).toBeUndefined()
      }
    }
  })
})

// ── the 2024 face: authored rides silently; absence/corrupt refuses LOUDLY ──

describe('resolveFavoredEnemy — 2024 face (the disk authors every Ranger row)', () => {
  it('an authored favored_enemy rides SILENTLY into the fold', () => {
    const spy = spyError()
    expect(resolveDiceExpression('favored_enemy', makeStats({ rules: '2024' }), 1)).toBe('3')
    expect(spy).not.toHaveBeenCalled()
  })

  it('an authored numeric string rides as-is (Number normalization — the #1006 idiom)', () => {
    const spy = spyError()
    const stats = makeStats({ rules: '2024', class: { name: 'Ranger', class_levels: [{ level: 5, favored_enemy: '5' }] } })
    expect(resolveDiceExpression('favored_enemy', stats, 1)).toBe('5')
    expect(spy).not.toHaveBeenCalled()
  })

  it('an ABSENT face on a Ranger row is a CORRUPT row — loud refusal, the token survives verbatim (never a fabricated 0)', () => {
    const spy = spyError()
    const stats = makeStats({ rules: '2024', class: makeRangerRowWithoutField() })
    expect(resolveDiceExpression('favored_enemy', stats, 1)).toBe('favored_enemy')
    // The loud-refusal CONTRACT: console.error naming the token plus the
    // character identity (name, level, authored value). The prose itself is
    // not pinned — copy edits must not break the pin.
    expect(spy).toHaveBeenCalledWith(
      expect.stringContaining('favored_enemy'),
      'TestRanger',
      5,
      undefined,
    )
  })

  it.each([
    ['zero', 0],
    ['fractional', 2.5],
    ['non-numeric', 'abc'],
    ['null', null],
  ])('an authored-but-corrupt face (%s) refuses LOUDLY — the token survives verbatim', (_label, corrupt) => {
    const spy = spyError()
    const stats = makeStats({ rules: '2024', class: { name: 'Ranger', class_levels: [{ level: 5, favored_enemy: corrupt }] } })
    expect(resolveDiceExpression('favored_enemy', stats, 1)).toBe('favored_enemy')
    expect(spy).toHaveBeenCalledTimes(1)
  })

  it('a 2024 NON-Ranger row (which legitimately lacks the field) stays SILENT — the eager builder must never fire for every non-Ranger', () => {
    const spy = spyError()
    const stats = makeStats({ rules: '2024', class: { name: 'Fighter', class_levels: [{ level: 5 }] } })
    expect(resolveDiceExpression('favored_enemy', stats, 1)).toBe('favored_enemy')
    expect(spy).not.toHaveBeenCalled()
  })
})

// ── the 5e face: KEEP-WITH-EVIDENCE — rule-true absence rides the honest 0 ──
// The AUTHORED 5e face (`authored || 0`) is pinned in the sibling
// automationExpressions.test.js ("reads martial_arts_die / favored_enemy from
// the level-matching class_levels entry") — deliberately NOT duplicated here.

describe('resolveFavoredEnemy — 5e face (the disk authors zero rows)', () => {
  it('an ABSENT face is RULE-TRUE — the honest 0 rides SILENTLY (a future no-fallback sweep must NOT convert this face loud)', () => {
    const spy = spyError()
    const noField = makeStats({ class: makeRangerRowWithoutField() })
    // No rules field = the canonical default '5e' (rulesFactory.js:27).
    expect(resolveDiceExpression('favored_enemy', noField, 1)).toBe('0')
    // Explicit '5e' — the same face.
    expect(resolveDiceExpression('favored_enemy', { ...noField, rules: '5e' }, 1)).toBe('0')
    expect(spy).not.toHaveBeenCalled()
  })
})

// ── the favored_enemy_min_1 consumer — end to end ───────────────

describe('the favored_enemy_min_1 free-cast consumer — end to end', () => {
  it.each([
    ['a 2024 Ranger with the disk ladder', makeStats({ rules: '2024' }), 3],
    ['a 5e Ranger absence — the rule-true 0 folded through the _min_1 clamp', makeStats({ class: makeRangerRowWithoutField() }), 1],
  ])('resolves the free-cast uses expression honestly — %s', (_label, stats, expected) => {
    const spy = spyError()
    expect(evaluateAutoExpression('favored_enemy_min_1', stats, undefined, undefined, 1)).toBe(expected)
    expect(spy).not.toHaveBeenCalled()
  })

  it('a 2024 CORRUPT Ranger row refuses honestly — no fabricated number; the expression survives as a string for the consumer refusal', () => {
    const spy = spyError()
    const stats = makeStats({ rules: '2024', class: makeRangerRowWithoutField() })
    const resolved = evaluateAutoExpression('favored_enemy_min_1', stats, undefined, undefined, 1)
    expect(typeof resolved).toBe('string') // NOT a fabricated number (the pre-fix `|| 0` folded to Math.max(1, 0) = 1)
    expect(resolved).toContain('favored_enemy') // the token survives verbatim
    expect(spy).toHaveBeenCalled() // the gate refused LOUDLY
  })
})
