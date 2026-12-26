// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// Regression pins for bug-stale-level-down-pool-overshoot: a persisted bucket
// can outlive a shrink of its level-derived max (DM edits a character's level
// down, class resync). The stored-bucket read branch must clamp
// min(stored, maxGetter()) so no badge renders an inverted fraction (95/65)
// and no spend lane bills past the class-derived capacity — on the initial
// read AND on every live re-read. Non-numeric values, non-finite maxes and
// the HP family ride their stored value untouched.
// Seam ownership: the resolution priority chain, write-through/refusal,
// listener lifecycle and event re-resolution live in useTrackedResource.test.js
// (which also pins the stored-0/sub-max pass-through rows); this file owns the
// CLAMP MATH only — no clamp call-count pins here.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

import {
  getRuntimeValue,
  addStorageChangeListener,
  hasRuntimeValue,
} from './useRuntimeState.js';
import useTrackedResource from './useTrackedResource.js';

vi.mock('./useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
  addStorageChangeListener: vi.fn().mockImplementation(() => () => {}),
  hasRuntimeValue: vi.fn(),
}));

describe('useTrackedResource — stored value clamps to derived max', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('clamps an overshoot stored pool on read and keeps every live re-read clamped while the level stays lowered', async () => {
    // The exact bug rig: L20 pool seeded at 100, PATCHed to 95, level then
    // dropped to 13 (derived max 5 × 13 = 65). Badge/modal must read 65 —
    // on the initial read and on every SSE-echo re-read while the level
    // stays lowered (the pool modal dwells and must not adopt 95).
    getRuntimeValue.mockReturnValue(95);
    hasRuntimeValue.mockReturnValue(true);

    let reRead;
    addStorageChangeListener.mockImplementation((name, handler) => {
      reRead = handler;
      return () => {};
    });

    let maxVal = 65;
    const { result } = renderHook(() =>
      useTrackedResource({
        storageKey: 'layOnHandsPool',
        playerName: 'ElderPaladin',
        maxGetter: () => maxVal,
        deps: 'dep1',
      })
    );

    expect(result.current.current).toBe(65);
    expect(result.current.max).toBe(65);

    // SSE echo of the overshooting bucket: re-resolves through the same clamp.
    await act(async () => {
      reRead();
    });
    expect(result.current.current).toBe(65);

    // Negative control: restore capacity (level edited back up) and the SAME
    // re-read lane adopts the stored 95 — proves the handler updates state and
    // the clamp is min(stored, CURRENT max), not a sticky one-shot.
    maxVal = 120;
    await act(async () => {
      reRead();
    });
    expect(result.current.current).toBe(95);
  });

  it('passes a negative stored value through the clamp verbatim (no zero-floor)', () => {
    // The clamp is Math.min, not a floor: a negative stored bucket rides
    // through untouched — the read lane sanitizes nothing. (The 0 row lives
    // in useTrackedResource.test.js's storage-hit family; this pins the
    // sub-zero face the clamp must also leave alone.)
    getRuntimeValue.mockReturnValue(-3);
    hasRuntimeValue.mockReturnValue(true);

    const { result } = renderHook(() =>
      useTrackedResource({ storageKey: 'kiPoints', playerName: 'Monk', maxGetter: () => 10, deps: 'dep1' })
    );
    expect(result.current.current).toBe(-3);
  });

  it.each([
    ['a boolean latch value (the hasInspiration lane)', true, () => 10],
    ['a numeric pool with a non-numeric maxGetter', 95, () => undefined],
    ['a numeric pool with a NaN maxGetter', 95, () => NaN],
  ])('rides the stored value through untouched when a clamp input is not a finite number: %s', (_label, stored, maxGetter) => {
    // clampToMax engages ONLY when BOTH the stored value and the derived max
    // are finite numbers. A blind Math.min recipe would poison the boolean
    // latch into 1 (Math.min(true, 10)) or the pool into NaN.
    getRuntimeValue.mockReturnValue(stored);
    hasRuntimeValue.mockReturnValue(true);

    const { result } = renderHook(() =>
      useTrackedResource({ storageKey: 'pool', playerName: 'Bard', maxGetter, deps: 'dep1' })
    );
    expect(result.current.current).toBe(stored);
  });

  it.each(['currentHitPoints', 'hitPoints'])('exempts the HP family (%s) — HP clamp is a separate ruling', (storageKey) => {
    // The 224/147 level-down side face rides CharHitPoints/store-direct reads
    // with temp-HP semantics; the hook must not start rewriting HP truth.
    getRuntimeValue.mockReturnValue(224);
    hasRuntimeValue.mockReturnValue(true);

    const { result } = renderHook(() =>
      useTrackedResource({ storageKey, playerName: 'ElderPaladin', maxGetter: () => 147, deps: 'dep1' })
    );
    expect(result.current.current).toBe(224);
  });
});
