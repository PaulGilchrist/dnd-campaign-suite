// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-10
// Canonical home for the useRuntimeValue HOOK contract (initial read, subscription,
// equality guard, prop switching, unmount lifecycle, falsy-key guards). Non-hook
// store API lives in useRuntimeState.core.test.js; setRuntimeObject lives in
// useRuntimeState.setRuntimeObject.test.js; valuesEqual semantics in
// useSSEEqualityGuard.test.js.
import { describe, it, expect, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import {
  clearRuntimeState,
  getRuntimeValue,
  seedTrackedResources,
  setRuntimeValue,
  useRuntimeValue,
} from './useRuntimeState.js';

describe('useRuntimeValue', () => {
  beforeEach(() => {
    clearRuntimeState('test-char');
  });

  it('reads an untracked property as null and returns seeded values (including falsy) unchanged', () => {
    const { result: untrackedResult } = renderHook(() =>
      useRuntimeValue('test-char', 'hp', 'test-campaign')
    );
    expect(untrackedResult.current).toBeNull();

    const stats = { str: 18, dex: 14 };
    seedTrackedResources('test-char', { hp: 0, stats });
    const { result: hpResult } = renderHook(() =>
      useRuntimeValue('test-char', 'hp', 'test-campaign')
    );
    const { result: statsResult } = renderHook(() =>
      useRuntimeValue('test-char', 'stats', 'test-campaign')
    );
    expect(hpResult.current).toBe(0);
    expect(statsResult.current).toEqual(stats);
  });

  it('updates on setRuntimeValue and seedTrackedResources, including falsy round-trips and rapid changes', () => {
    seedTrackedResources('test-char', { hp: 15 });
    const { result } = renderHook(() =>
      useRuntimeValue('test-char', 'hp', 'test-campaign')
    );
    expect(result.current).toBe(15);

    act(() => {
      setRuntimeValue('test-char', 'hp', 20, 'test-campaign');
    });
    expect(result.current).toBe(20);

    act(() => {
      setRuntimeValue('test-char', 'hp', 15, 'test-campaign');
    });
    expect(result.current).toBe(15);

    // Falsy round-trip: 0 and null propagate through the listener guard.
    act(() => {
      setRuntimeValue('test-char', 'hp', 0, 'test-campaign');
    });
    expect(result.current).toBe(0);

    act(() => {
      setRuntimeValue('test-char', 'hp', null, 'test-campaign');
    });
    expect(result.current).toBeNull();

    act(() => {
      seedTrackedResources('test-char', { hp: 25 });
    });
    expect(result.current).toBe(25);

    // Rapid sequential updates in a single act block
    act(() => {
      setRuntimeValue('test-char', 'hp', 30, 'test-campaign');
      setRuntimeValue('test-char', 'hp', 40, 'test-campaign');
    });
    expect(result.current).toBe(40);
  });

  it('does not re-render for other properties in the same store, but updates when its own property changes', () => {
    let renderCount = 0;
    seedTrackedResources('test-char', { hp: 15 });
    const { result } = renderHook(() => {
      renderCount++;
      return useRuntimeValue('test-char', 'hp', 'test-campaign');
    });
    expect(result.current).toBe(15);
    const initialRenders = renderCount;

    // Changing a different property fires the store notify; the hook's
    // valuesEqual guard must suppress the re-render for an unchanged hp.
    act(() => {
      seedTrackedResources('test-char', { sp: 10 });
    });
    expect(renderCount).toBe(initialRenders);
    expect(result.current).toBe(15);

    // Now changing hp should update the hook value.
    act(() => {
      seedTrackedResources('test-char', { hp: 25 });
    });
    expect(renderCount).toBe(initialRenders + 1);
    expect(result.current).toBe(25);
  });

  it('skips the re-render and keeps its value when a notify delivers a deep-equal new object', () => {
    // seedTrackedResources compares by identity, so seeding equal-content
    // values with NEW references DOES notify. The hook's own valuesEqual
    // guard is the only thing preventing a re-render here.
    let renderCount = 0;
    const stats = { str: 18 };
    seedTrackedResources('test-char', { stats });
    const { result } = renderHook(() => {
      renderCount++;
      return useRuntimeValue('test-char', 'stats', 'test-campaign');
    });
    expect(result.current).toBe(stats);
    const initialRenders = renderCount;

    // Deep-equal new object reference: store adopts the new object, but
    // the hook keeps the old one and does not re-render.
    const freshStats = { str: 18 };
    act(() => {
      seedTrackedResources('test-char', { stats: freshStats });
    });
    expect(renderCount).toBe(initialRenders);
    expect(result.current).toBe(stats);
    expect(getRuntimeValue('test-char', 'stats')).toBe(freshStats);
  });

  it('re-reads when characterKey or propertyName changes', () => {
    seedTrackedResources('char-a', { hp: 10 });
    seedTrackedResources('char-b', { hp: 20 });
    seedTrackedResources('test-char', { hp: 15, sp: 8 });

    const { result, rerender } = renderHook(
      ({ charKey, prop }) => useRuntimeValue(charKey, prop, 'test-campaign'),
      { initialProps: { charKey: 'char-a', prop: 'hp' } }
    );

    expect(result.current).toBe(10);

    rerender({ charKey: 'char-b', prop: 'hp' });
    expect(result.current).toBe(20);

    rerender({ charKey: 'test-char', prop: 'hp' });
    expect(result.current).toBe(15);

    rerender({ charKey: 'test-char', prop: 'sp' });
    expect(result.current).toBe(8);
  });

  it('removes its listener on unmount so subsequent changes are ignored', () => {
    seedTrackedResources('cleanup-char', { hp: 15 });
    const { result, unmount } = renderHook(() =>
      useRuntimeValue('cleanup-char', 'hp', 'test-campaign')
    );
    expect(result.current).toBe(15);

    unmount();

    act(() => {
      setRuntimeValue('cleanup-char', 'hp', 20, 'test-campaign');
    });
    expect(result.current).toBe(15);
  });

  it('returns null and does not subscribe for falsy characterKey/propertyName ("", null, undefined)', () => {
    // Regression (SpellDetailPopup live latch, live 2026-12-02): a derived key
    // (perSpellFreeCastLatchKey) is null for spells no grant lists. The initial
    // read must not run getRuntimeValue on it — null threw through the sheet's
    // error boundary pre-fix (''-only guards never caught it: ''.startsWith is
    // legal, null.startsWith throws).
    seedTrackedResources('test-char', { hp: 15 });

    const emptyCharKey = renderHook(() => useRuntimeValue('', 'hp', 'test-campaign'));
    const emptyProp = renderHook(() => useRuntimeValue('test-char', '', 'test-campaign'));
    const nullProp = renderHook(() => useRuntimeValue('test-char', null, 'test-campaign'));
    const undefinedProp = renderHook(() =>
      useRuntimeValue('test-char', undefined, 'test-campaign')
    );

    expect(emptyCharKey.result.current).toBeNull();
    expect(emptyProp.result.current).toBeNull();
    expect(nullProp.result.current).toBeNull();
    expect(undefinedProp.result.current).toBeNull();

    // None of them subscribed: the hp change reaches none of them.
    act(() => {
      seedTrackedResources('test-char', { hp: 99 });
    });
    expect(emptyCharKey.result.current).toBeNull();
    expect(emptyProp.result.current).toBeNull();
    expect(nullProp.result.current).toBeNull();
    expect(undefinedProp.result.current).toBeNull();
  });
});