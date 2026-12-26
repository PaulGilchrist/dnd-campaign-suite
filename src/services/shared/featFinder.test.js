// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-18
import { describe, it, expect, vi, afterEach } from 'vitest';
import { cloneDeep } from 'lodash';
import { findFeat, resetFeatFinderMissLog } from './featFinder.js';
import feats5e from '../../../public/data/feats.json';
import feats2024 from '../../../public/data/2024/feats.json';

// featFinder lane: pure name-MATCH lookup (featFinder.js: exact === arm, then
// stripParenthetical fallback — NO class_levels/features array-index scan, so the
// #1509 index-bug family does not apply here; this is the name-match case-law
// lane). Store-free, clock-free, pure: reads only its two arguments. Every target
// row below is a REAL disk row imported from public/data/feats.json (5e) and
// public/data/2024/feats.json; synthetic strings are X-labeled and justified by
// the disk census (test 1): BOTH tables contain ZERO TOP-LEVEL
// parenthetical-name rows (the census scans top-level names; a nested option
// row like '1d8 Damage (No Weapons)' in 2024/feats.json carries no top-level
// paren name), so
// any paren query/variant row is necessarily synthetic input shape — it exercises
// findFeat's exact-then-stripped branch order over REAL target rows.
// Mock census: 0 vi.mock; console.error spy only where misses are intentional
// (hit lanes assert the spy stayed silent — the documented 'Boon Of Fortitude
// sheet-mount' noise class, MA-1891/1893 registry citations, is a MISS-side log).
// Lane split with siblings: the once-per-name-per-load dedupe lifecycle and the
// repeat-miss silence law are pinned in featFinder.miss-log-dedupe.test.js;
// stripParenthetical itself (incl. the dict-form TypeError) in nameUtils.test.js.
// THIS file owns: which queries hit/miss, branch order, log CONTENT per miss,
// purity, and the unguarded-deref contract.

const FIRST5_5E = feats5e.slice(0, 5).map(f => f.name);
const FIRST5_2024 = feats2024.slice(0, 5).map(f => f.name);

afterEach(() => {
  vi.restoreAllMocks();
  // once-per-name dedupe is module-scoped — reset between tests so each test
  // observes fresh first-occurrence logs (pins cross-test name reuse in the
  // miss-taxonomy case below).
  resetFeatFinderMissLog();
});

describe('findFeat — exact-then-stripped name lookup over caller table (pure, disk rows)', () => {
  it('disk law: every real row in BOTH tables resolves to identity, silently; census 0 top-level parenthetical names', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    // Census: quantifies the disk shape the X-labeled synthetic rows below rely on.
    expect(feats5e.filter(f => /\(/.test(f.name)).length).toBe(0);
    expect(feats2024.filter(f => /\(/.test(f.name)).length).toBe(0);
    // Full-table round trip: every disk name resolves to its SAME row object
    // (also covers the epic-boon regression: real 2024 rows hit silently).
    for (const f of feats5e) expect(findFeat(f.name, feats5e)).toBe(f);
    for (const f of feats2024) expect(findFeat(f.name, feats2024)).toBe(f);
    expect(spy).not.toHaveBeenCalled();
  });

  it('purity: same-reference hit (no clone) and zero mutation of the caller table across hits AND misses', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {}); // suppress the miss log
    const gwm = feats5e.find(f => f.name === 'Great Weapon Master');
    const before = cloneDeep(feats5e);
    expect(findFeat('Great Weapon Master', feats5e)).toBe(gwm); // identity, not deep-equal
    expect(findFeat('Nowhere To Be Found', feats5e)).toBeNull(); // miss arm must not mutate either
    expect(feats5e).toStrictEqual(before);
  });

  it('branch order: exact hit beats stripped hit; stripped fallback finds the REAL row when exact misses (X synthetic — census: 0 disk rows carry top-level parenthetical names); both hits log-silent', () => {
    const alert = feats5e.find(f => f.name === 'Alert');
    const Xvariant = { name: 'Alert (Variant)', description: 'STRUCT* synthetic precedence probe — no disk feats row carries a top-level parenthetical name (census test 1)' };
    const table = [...feats5e, Xvariant];
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(findFeat('Alert (Variant)', table)).toBe(Xvariant); // exact arm wins over stripped arm
    expect(findFeat('Alert (Human)', feats5e)).toBe(alert); // X query → REAL Alert row by identity
    expect(spy).not.toHaveBeenCalled(); // fallback HIT never logs
  });

  it('miss taxonomy: exact === only (no case-fold, no prefix); every miss arm — paren-included — returns null + one log tuple with the raw name and its own table\'s first-5 sample; empty table samples []', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(findFeat('alert', feats5e)).toBeNull();            // exact === only — lowercase NEVER fires (#1533 contrast)
    expect(findFeat('Alertness', feats5e)).toBeNull();        // prefix near-miss of REAL 'Alert' (#1521 class)
    expect(findFeat('Mounted Combatant (2024)', feats5e)).toBeNull(); // X query; stripped 'Mounted Combatant' absent from 5e (near-miss 'Mounted Combat' NOT prefix-matched) → #1538: paren-miss FALLS THROUGH to the canonical exit — null + NOT FOUND log, never silent undefined
    expect(findFeat('Ritual Caster', feats2024)).toBeNull();  // ruleset drift: 5e-only feat misses 2024 table (#1533 family, disk-proven names)
    expect(findFeat('Alert', [])).toBeNull();                 // empty table: empty sample, still null + log
    // Full 4-arg tuples also pin the #1348/#1538 law: BOTH miss arms (paren and
    // direct) share ONE shape — same prefix, same marker, same-table sample.
    expect(spy).toHaveBeenCalledTimes(5);
    expect(spy.mock.calls).toEqual([
      ['[findFeat] NOT FOUND:', 'alert', 'allFeats sample:', FIRST5_5E],
      ['[findFeat] NOT FOUND:', 'Alertness', 'allFeats sample:', FIRST5_5E],
      ['[findFeat] NOT FOUND:', 'Mounted Combatant (2024)', 'allFeats sample:', FIRST5_5E],
      ['[findFeat] NOT FOUND:', 'Ritual Caster', 'allFeats sample:', FIRST5_2024],
      ['[findFeat] NOT FOUND:', 'Alert', 'allFeats sample:', []],
    ]);
  });

  it('unguarded derefs throw TypeError with console untouched (allFeats missing; dict featName — documented PUT pitfall; golden, do NOT guard)', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => findFeat('Alert', undefined)).toThrow(TypeError);
    expect(() => findFeat({ name: 'Alert' }, feats5e)).toThrow(TypeError); // dict form escapes exact-miss, crashes in stripParenthetical (docs/test-setup-playbook.md; byte-exact message pinned in nameUtils.test.js)
    expect(spy).not.toHaveBeenCalled(); // crash precedes the NOT FOUND log
  });
});
