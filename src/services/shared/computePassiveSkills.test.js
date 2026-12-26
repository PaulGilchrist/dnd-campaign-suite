// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
/**
 * LANE: computePassiveSkills.js (src/services/shared) — pure util, DIRECT unit tests.
 * Callers: race-rules 5e.js / 2024.js getSenses (both push onto the returned
 * array, so fresh-array identity is contract). The caller-merge lane lives in
 * siblings 5e-senses.test.js / 2024-senses.test.js — those pin skill>ability,
 * skills:[]/skills-missing fallback, undefined-skill-bonus→10, input
 * non-mutation and the localeCompare sort THROUGH the real call path, so this
 * file owns only the unit's own arms: shape/case gates, the golden crash,
 * negatives + exact-0 emission, NaN/null/string coercion, the nameless-sort
 * guard, shallow-copy identity, and the no-dedup quirk.
 *
 * RULES LAW (disk): public/data/ability-scores.json — passive score "equals 10 +
 * the creature's Wisdom modifier, as well as any other bonuses or penalties".
 * The module consumes the sheet's PRE-COMBINED abilities[].bonus (proficiency+
 * expertise+misc folded upstream by abilityCalc/abilityCalc2024 — see
 * abilityCalc.expertise-parity.test.js 'parity output matches the RAW law'
 * for the combined shape); it never re-derives from scores. Boundary: NOT
 * spell save-DC, NOT armorClass, NOT initiative. Advantage +5/disadv -5 are
 * not applied here.
 *
 * FIXTURE provenance (STRUCT): abilities rows mirror REAL derived PlayerStats
 * shape { name, totalScore, bonus, skills:[{ name, bonus }] }; sense entries
 * { name, value } mirror the callers' grants. No store/network/timers:
 * NO-CLOCK pure compute; unit-under-test fully REAL (mock census exact-of-0).
 *
 * QUIRKS pinned honest:
 *  - No dedup: computed passives COEXIST with same-named input senses (test 4).
 *  - Unnamed sense entries sort first via the `a.name || ''` guard (test 3).
 *  - String bonus concatenates: 10 + '5' === '105' (test 5 — numeric hygiene
 *    is upstream's job; abilityCalc always emits numbers).
 *  - Exact 0 passes the `!== null` emission gate (test 2).
 *  - Golden crash: no-arg call TypeError on unchained playerStats deref
 *    (test 1) — no fail-open default here, by the no-fallback law.
 *
 * Kills additive-stacking, ??-vs-||, ability-priority, truthy-gate,
 * deep-clone, sort-removal and name-normalization mutants; every table row
 * carries kill-power.
 */
import { describe, it, expect } from 'vitest';
import { computePassiveSkills } from './computePassiveSkills.js';

describe('computePassiveSkills', () => {
  it('input contract: absent/null/empty abilities emit only the given senses; names match case-sensitively; missing playerStats throws', () => {
    // `?.` short-circuit on absent abilities and empty-array find miss both emit nothing
    expect(computePassiveSkills({})).toEqual([]);
    expect(computePassiveSkills({ abilities: [] })).toEqual([]);
    // senses pass through untouched when no passive is derivable (abilities null/absent)
    expect(computePassiveSkills({ abilities: null, senses: [{ name: 'Blindsight', value: '30 ft.' }] }))
      .toEqual([{ name: 'Blindsight', value: '30 ft.' }]);
    expect(computePassiveSkills({
      abilities: [{ name: 'Strength', bonus: 2, skills: [{ name: 'Athletics', bonus: 3 }] }],
      senses: [{ name: 'Blindsight', value: '30 ft.' }],
    })).toEqual([{ name: 'Blindsight', value: '30 ft.' }]);
    // per-ability null gate: Wisdom present (no skills key -> ability fallback for
    // BOTH its passives), Intelligence absent -> Passive Investigation never emitted
    expect(computePassiveSkills({ abilities: [{ name: 'Wisdom', bonus: 2 }] })).toStrictEqual([
      { name: 'Passive Insight', value: '12' },
      { name: 'Passive Perception', value: '12' },
    ]);
    // case-sensitive exact-match gate: lowercase ability/skill names are inert
    expect(computePassiveSkills({
      senses: [],
      abilities: [
        { name: 'wisdom', bonus: 5 },
        { name: 'intelligence', bonus: 3, skills: [{ name: 'investigation', bonus: 9 }] },
      ],
    })).toEqual([]);
    // golden crash: unchained playerStats deref — honest pin, no fail-open default
    expect(() => computePassiveSkills()).toThrow(TypeError);
  });

  it('skill bonus fully outranks ability bonus (no stacking); skill-row miss falls back to ability; negatives and exact 0 emit', () => {
    const result = computePassiveSkills({
      abilities: [
        { name: 'Wisdom', totalScore: 6, bonus: -2, skills: [{ name: 'Perception', bonus: -3 }] },
        { name: 'Intelligence', bonus: -10, skills: [] },
      ],
    });
    // Perception: 10 + (-3) = 7 (ability -2 ignored, NOT added: additive mutant dies)
    // Insight: no skill row -> ability fallback 10 + (-2) = 8
    // Investigation: skills:[] find-miss -> fallback 10 + (-10) = 0; exact 0 PASSES the !== null gate
    expect(result).toStrictEqual([
      { name: 'Passive Insight', value: '8' },
      { name: 'Passive Investigation', value: '0' },
      { name: 'Passive Perception', value: '7' },
    ]);
  });

  it('merges senses shallowly into a fresh sorted array (nameless first); input never mutated', () => {
    const blind = { value: '10 ft.' }; // adversarial nameless row: pins the `a.name || ''` sort guard
    const darkvision = { name: 'Darkvision', value: '60 ft.' };
    const input = {
      senses: [darkvision, blind],
      abilities: [
        { name: 'Wisdom', bonus: 2, skills: [{ name: 'Perception', bonus: 5 }] },
        { name: 'Intelligence', bonus: 1, skills: [{ name: 'Investigation', bonus: 3 }] },
      ],
    };
    const result = computePassiveSkills(input);
    // '' sorts first, then localeCompare order across senses + computed passives
    expect(result).toStrictEqual([
      { value: '10 ft.' },
      darkvision,
      { name: 'Passive Insight', value: '12' },
      { name: 'Passive Investigation', value: '13' },
      { name: 'Passive Perception', value: '15' },
    ]);
    // fresh array (callers push onto it); shallow copy keeps sense object identity
    expect(result).not.toBe(input.senses);
    expect(result[0]).toBe(blind);
    expect(result[1]).toBe(darkvision);
    // input never mutated: length and order intact
    expect(input.senses).toHaveLength(2);
    expect(input.senses[0]).toBe(darkvision);
  });

  it('does not dedupe computed passives against same-named input senses', () => {
    const result = computePassiveSkills({
      senses: [{ name: 'Passive Perception', value: '20' }],
      abilities: [{ name: 'Wisdom', bonus: 2 }],
    });
    // quirk: original '20' AND computed '12' coexist; stable sort keeps the sense first
    expect(result).toStrictEqual([
      { name: 'Passive Insight', value: '12' },
      { name: 'Passive Perception', value: '20' },
      { name: 'Passive Perception', value: '12' },
    ]);
  });

  it('coerces falsy bonuses (0/null/NaN) to 0; pins string-bonus concatenation', () => {
    // one call covers every coercion arm: bonus 0 (Wisdom), NaN (Perception skill),
    // null (Intelligence ability), string '5' (Investigation skill) — ?? would leak 'NaN'
    expect(computePassiveSkills({
      abilities: [
        { name: 'Wisdom', bonus: 0, skills: [{ name: 'Perception', bonus: NaN }] },
        { name: 'Intelligence', bonus: null, skills: [{ name: 'Investigation', bonus: '5' }] },
      ],
    })).toStrictEqual([
      { name: 'Passive Insight', value: '10' },        // 10 + (0 || 0)
      { name: 'Passive Investigation', value: '105' }, // current-behavior pin: 10 + '5' concatenates
      { name: 'Passive Perception', value: '10' },     // 10 + (NaN || 0)
    ]);
  });
});