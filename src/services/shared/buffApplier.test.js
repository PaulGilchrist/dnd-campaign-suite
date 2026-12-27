// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 01:22:34
// Owns: unit canon for mergeDeduplicated in buffApplier.js (case-insensitive
// dedupe, append-not-replace, create-key-on-missing) — the module's sole export.
// Delegated here by consumers: raceBuffService.test.js and useWizardFeatBuffs.test.js
// exercise mergeDeduplicated only through service wiring (real, unmocked) — the
// pure-unit canon lives here.
// No timers, no mocks: pure module (never mock the unit under test).
// Kill matrix (mutants of buffApplier.js vs tests below; T1-T3 = the three
// mergeDeduplicated tests in file order):
//   drop !newItems guard -> T1 TypeError | drop length===0 guard -> semantically
//     equivalent no-op; declared unkillable
//   drop existing.add -> T2/T3 dup appends (incl. within-newItems dups)
//   drop toLowerCase (target-map or item-has side) -> T2/T3 appends cased dup
//   replace-not-push -> T2 in-place identity fails | drop target[key]||[] -> T3 crash
import { describe, it, expect } from 'vitest';
import { mergeDeduplicated } from './buffApplier.js';

describe('mergeDeduplicated', () => {
  it('returns undefined and leaves target untouched when newItems is null, undefined, or empty', () => {
    const target = { languages: ['Common'], name: 'Thorndar' };
    for (const newItems of [null, undefined, []]) {
      expect(mergeDeduplicated(target, 'languages', newItems)).toBeUndefined();
      expect(target).toStrictEqual({ languages: ['Common'], name: 'Thorndar' });
    }
  });

  it('appends only unseen items, case-insensitively, keeping existing casing and mutating in place', () => {
    const target = { languages: ['Common', 'elvish'] };
    const arrRef = target.languages;
    const result = mergeDeduplicated(target, 'languages', [
      'COMMON',   // dup of existing, differing casing -> skipped (existing casing wins)
      'Elvish',   // dup of lowercase existing -> skipped
      'Dwarvish', // new -> appended
      'ELVISH',   // dup within newItems vs 'Elvish' above -> skipped (kills missing toLowerCase)
      'giant',    // new -> appended with its own casing
      '',         // empty string is a DISTINCT value -> appended once
      '',         // deduped against the first '' via per-push existing.add
    ]);
    expect(result).toBeUndefined();
    expect(target.languages).toBe(arrRef); // push-in-place, array never replaced
    expect(target.languages).toStrictEqual(['Common', 'elvish', 'Dwarvish', 'giant', '']);
  });

  it('creates the key array when absent, deduping within newItems, touching no sibling keys', () => {
    const target = { name: 'Thorndar' };
    mergeDeduplicated(target, 'languages', ['Elvish', 'elvish', 'Common', 'Elvish']);
    expect(target).toStrictEqual({
      name: 'Thorndar',
      languages: ['Elvish', 'Common'], // first-occurrence casing kept; no fabricated keys
    });
  });
});
