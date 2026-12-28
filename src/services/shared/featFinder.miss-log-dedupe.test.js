// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 10:46:16
import { describe, it, expect, vi, afterEach } from 'vitest';
import { findFeat, resetFeatFinderMissLog } from './featFinder.js';
import feats5e from '../../../public/data/feats.json';

// XY 2026-11-23 dedupe lane: a repeated miss on the SAME feat name logs the
// '[findFeat] NOT FOUND:' console.error AT MOST ONCE per page load. Laws pinned
// here (this file owns the full 4-arg log-shape law; the miss-taxonomy, branch
// order, purity and deref contracts live in featFinder.test.js):
//  1. first miss logs once; repeat misses of the SAME name log nothing further;
//  2. the first-occurrence log shape is pinned byte-exact: same prefix + args
//     (featName, 'allFeats sample:', first-5 names), so console-keyed probes match;
//  3. a DISTINCT missing name still gets its own first-occurrence log
//     (dedupe keyed by name — not a global one-shot suppression);
//  4. the dedupe is log-only — every miss still returns null.
// resetFeatFinderMissLog() is the test-isolation hook (module-scoped Set).

const FIRST5_5E = feats5e.slice(0, 5).map(f => f.name);

afterEach(() => {
  vi.restoreAllMocks();
  resetFeatFinderMissLog();
});

describe('findFeat — miss-log dedupe: once-per-name-per-load (XY 2026-11-23)', () => {
  it('same-name repeat: first miss logs once with the byte-exact 4-arg shape; 2nd and 3rd identical misses are silent and still return null', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const Xmissing = 'X: Zzz Dedupe Probe'; // synthetic miss name; absent from 5e disk table
    expect(findFeat(Xmissing, feats5e)).toBeNull();
    expect(findFeat(Xmissing, feats5e)).toBeNull(); // ×2 render-pass repeats
    expect(findFeat(Xmissing, feats5e)).toBeNull();
    expect(spy).toHaveBeenCalledTimes(1);
    // Full log-shape law: toEqual on the call array pins prefix, raw queried
    // name verbatim, marker and first-5 sample args (and the 4-arg length).
    expect(spy.mock.calls[0]).toEqual([
      '[findFeat] NOT FOUND:', Xmissing, 'allFeats sample:', FIRST5_5E,
    ]);
  });

  it('distinct names: each missing name keeps its own first-occurrence log (per-name key, not a global one-shot)', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const Xa = 'X: Dedupe First';
    const Xb = 'X: Dedupe Second';
    expect(findFeat(Xa, feats5e)).toBeNull();
    expect(findFeat(Xa, feats5e)).toBeNull(); // Xa repeat — silent
    expect(findFeat(Xb, feats5e)).toBeNull(); // distinct name — logs
    expect(findFeat(Xb, feats5e)).toBeNull(); // Xb repeat — silent
    expect(spy).toHaveBeenCalledTimes(2);
    expect(spy.mock.calls.map(c => [c[0], c[1]])).toEqual([
      ['[findFeat] NOT FOUND:', Xa],
      ['[findFeat] NOT FOUND:', Xb],
    ]);
  });
});
