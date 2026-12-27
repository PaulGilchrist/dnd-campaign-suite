// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 20:10:03
// mergeTempHpAbsorb (damageHandlerUtils.js) — combined-row merge of the
// per-leg tempHpAbsorb frames stamped by applyDamageToTarget
// (2026-11-30 temp-HP-absorb-copy backlog): absorbed sums, before comes from
// the first absorbing frame, after from the last; null when nothing absorbed
// so legacy rows stay byte-identical. Non-absorbing legs (null/undefined or
// absorbed 0) are skipped regardless of position. Row-level faces are owned
// by applyDamage.tempHpAbsorb.test.js / handlePlainDamage.tempHpAbsorb.test.js;
// merge-argument wiring (secondary frame first) is pinned there;
// feat-reduction breakdown entries by damageHandlerUtils.featReduction.test.js.
import { describe, it, expect } from 'vitest';
import { mergeTempHpAbsorb } from './damageHandlerUtils.js';

describe('mergeTempHpAbsorb', () => {
  it('returns null when no frame absorbed (empty list, null/undefined legs, or absorbed 0) — legacy rows stay byte-identical', () => {
    expect(mergeTempHpAbsorb([])).toBeNull();
    expect(mergeTempHpAbsorb([null, undefined])).toBeNull();
    expect(mergeTempHpAbsorb([{ absorbed: 0, before: 5, after: 5 }, null])).toBeNull();
  });

  it('passes a single absorbing frame through unchanged — non-absorbing legs are skipped at either position', () => {
    expect(mergeTempHpAbsorb([null, { absorbed: 8, before: 25, after: 17 }]))
      .toEqual({ absorbed: 8, before: 25, after: 17 });
    expect(mergeTempHpAbsorb([{ absorbed: 3, before: 3, after: 0 }, null]))
      .toEqual({ absorbed: 3, before: 3, after: 0 });
  });

  it('merges two legs in application order: summed absorbed, first before, last after', () => {
    // Secondary applies first (THP 10→4), then primary (THP 4→0).
    expect(mergeTempHpAbsorb([
      { absorbed: 6, before: 10, after: 4 },
      { absorbed: 4, before: 4, after: 0 },
    ])).toEqual({ absorbed: 10, before: 10, after: 0 });
  });
});