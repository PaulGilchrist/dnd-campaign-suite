// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 16:32:18
// Regression pin for bug-5e-fighter-extra-attacks-second-wind-zeroed: the
// Second Wind max resolver (computeSecondWindMax) and its seed site
// (computeTrackedResources.addMartialResources). The 2024 table carries a
// top-level second_wind column; the 5e table carries NONE, so the 5e lane
// must derive from its own canon (classes.json Fighter lv1 'Second Wind' —
// one use, recharged by a short or long rest). Before the fix both the sheet
// row and the tracked-resource seed read classLevel.second_wind unconditionally,
// zeroing every 5e Fighter's pool (0/0, silently unusable).
//
// Re-maintained 2026-12-28 (8 -> 6 its):
//   • The two 5e resolver legs (never-0 at every level + ignores the
//     2024-only column) CONSOLIDATED into one contract test — same branch,
//     one rule: 5e is exactly one use at every level, table column or not.
//   • The 2024 L18 seed leg REMOVED as redundant: trackedResourcesOwnership
//     .test.js anchors secondWindUses {current:4,max:4} on the Fighter L18
//     2024 bucket (real getClassFeatures), the verbatim-ladder leg below
//     pins all 20 disk rows through the resolver, and the 5e seed leg pins
//     the seed wiring end-to-end — every mutation the removed leg caught
//     flips one of those three.
// Re-maintained 2026-12-29 (6 -> 6 its, two strengthenings — every assertion
//   re-verified against trackedResources.js computeSecondWindMax +
//   addMartialResources and the sibling charters):
//   • Corrupt-row leg GAINED a null-face row (second_wind: null): the
//     resolver's `== null` check treats null as an absent face — pinning it
//     closes the `=== undefined` simplification mutant, which no sibling
//     catches (the twin's corrupt row is undefined-shaped only).
//   • Class-gate leg GAINED a 2024-Monk row + a NEGATIVE console.error spy:
//     computeTrackedResources calls the resolver for EVERY character, so the
//     class gate must fire BEFORE the 2024 table branch — a reordered gate
//     would log the Fighter-only corrupt-row error on every non-Fighter
//     load. The 0 values cannot distinguish the order; only the spy can.
// Lane scope: resolver + seed only. UI wiring lives in
// CharClassFeatures.fighter.test.jsx (which defers here), the
// classRules2024.getSecondWind twin in classRules2024.test.js, the
// 'Second Wind' -> 'secondWindUses' key derivation in shared/usesKey.test.js.

import { describe, it, expect, vi } from 'vitest';

import classes2024 from '../../../public/data/2024/classes.json';
import classes5e from '../../../public/data/classes.json';

// Lane-isolation seam (justified, not over-mocking): Fighter is NOT in the
// classFeatures FEATURE_GETTERS map, so the real getClassFeatures returns
// null for every Fighter fixture here — the mock changes nothing for the
// lane under test. The Ranger leg below would otherwise trip the real
// getFavoredEnemy corrupt-row console.error on empty class_levels (noise
// unrelated to secondWind). The corrupt-row leg below owns this file's
// positive console.error spy (the twin's paired-pin shape) and the class-gate
// leg the negative one; both are restored in `finally`.
vi.mock('../character/classFeatures.js', () => ({
  getClassFeatures: () => ({}),
}));

import { computeSecondWindMax, computeTrackedResources } from './trackedResources.js';

function fighter(level, rules, classLevels) {
  return {
    name: 'Test Fighter',
    level,
    rules,
    class: { name: 'Fighter', major: {}, subclass: {}, class_levels: classLevels || [] },
  };
}

describe('computeSecondWindMax', () => {
  it('5e Fighter: exactly one use at every level — never 0, never reads a 2024-style column', () => {
    // The regression: the 5e table has no second_wind column, so the old
    // unconditional classLevel.second_wind read zeroed the pool (0/0 dead row).
    for (let level = 1; level <= 20; level++) {
      expect(computeSecondWindMax(fighter(level, '5e', []))).toBe(1);
    }
    // The multi-use ladder is 2024-only canon: even a 2024-shaped row must
    // not leak through the 5e lane (5e derives from feature text, not table).
    expect(computeSecondWindMax(fighter(5, '5e', [{ level: 5, second_wind: 9 }]))).toBe(1);
  });

  it('2024 reads the disk table verbatim (the multi-use ladder is 2024-only)', () => {
    const table = classes2024.find(c => c.name === 'Fighter').class_levels;
    for (const row of table) {
      expect(computeSecondWindMax(fighter(row.level, '2024', table))).toBe(row.second_wind);
    }
  });

  it('2024 corrupt rows (absent second_wind face) → loud console.error + honest zero, never a silent fold', () => {
    // fixpass#18 family twin shape paired pin (classRules2024.test.js
    // getSecondWind): the 2024 disk authors second_wind on EVERY Fighter row
    // (20/20, starting at 2 — never 0), so an absent face — no matching level
    // row, or a row missing/nulling the face — is a CORRUPT row: loud
    // console.error + honest zero, never the old silent `|| 0` fold.
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      expect(computeSecondWindMax(fighter(5, '2024', []))).toBe(0);
      expect(computeSecondWindMax(fighter(5, '2024', [{ level: 5 }]))).toBe(0);
      // null is an absent face too — the resolver's `== null` (not
      // `=== undefined`) IS the contract; a simplification to `=== undefined`
      // would silently return null instead of the honest zero.
      expect(computeSecondWindMax(fighter(5, '2024', [{ level: 5, second_wind: null }]))).toBe(0);
      expect(errSpy).toHaveBeenCalledTimes(3);
      for (const [first] of errSpy.mock.calls) {
        expect(first).toContain('[trackedResources] computeSecondWindMax: refusing to fabricate');
      }
    } finally {
      errSpy.mockRestore();
    }
  });

  it('non-Fighters and missing shapes resolve to 0 silently (the class gate fires before the 2024 table branch)', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      // Rules-independent: the gate short-circuits on BOTH rulesets.
      for (const rules of ['5e', '2024']) {
        const monk = { ...fighter(5, rules, []), class: { name: 'Monk', class_levels: [] } };
        expect(computeSecondWindMax(monk)).toBe(0);
      }
      expect(computeSecondWindMax(undefined)).toBe(0);
      expect(computeSecondWindMax({ level: 5 })).toBe(0);
      // The corrupt-row error is Fighter-only: computeTrackedResources calls
      // the resolver for EVERY character, so a gate reordered after the 2024
      // branch would log a false-alarm error on every non-Fighter load. The
      // 0 values above cannot distinguish the order — only this spy can.
      expect(errSpy).not.toHaveBeenCalled();
    } finally {
      errSpy.mockRestore();
    }
  });
});

describe('computeTrackedResources — secondWindUses seed', () => {
  it('seeds the 5e Fighter pool to 1 from the real 5e disk table (was absent)', () => {
    const table = classes5e.find(c => c.name === 'Fighter').class_levels;
    const bucket = computeTrackedResources(fighter(18, '5e', table));
    expect(bucket.secondWindUses).toEqual({ current: 1, max: 1 });
  });

  it('non-Fighters seed no secondWindUses key under either ruleset (absence = unowned)', () => {
    for (const rules of ['5e', '2024']) {
      const bucket = computeTrackedResources({
        ...fighter(5, rules, []),
        class: { name: 'Ranger', class_levels: [] },
      });
      expect(bucket).not.toHaveProperty('secondWindUses');
    }
  });
});