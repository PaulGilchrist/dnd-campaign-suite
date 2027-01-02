// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Canonical home for the useSyncedState HOOK contract — the preferred read/write
// hook of the server-first architecture (AGENTS.md). Covers the hook's own
// behaviour: defaultValue resolution vs store.has() (incl. stored undefined),
// the local write path (store update + re-render + POST to server), functional
// updaters against the ref, the write-promise pass-through used to serialize
// follow-up writes, external subscription, identity/re-render guards, unmount
// cleanup, and prop switching. Deterministic: fetch is mocked, no timers, no
// app coupling.
// Scope split: raw store API (get/setRuntimeValue/seed/clear, campaign-level URL
// routing, valuesEqual store guards) lives in useRuntimeState.core.test.js;
// setRuntimeObject in useRuntimeState.setRuntimeObject.test.js; the useRuntimeValue
// hook in useRuntimeState.useRuntimeValue.test.jsx; guard valuesEqual semantics in
// useSSEEqualityGuard.test.js.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import {
  clearRuntimeState,
  deleteRuntimeKey,
  getAllStoreKeys,
  seedTrackedResources,
  getRuntimeValue,
  setRuntimeValue,
  getStore,
  listeners,
} from './useRuntimeState.js';
import { useSyncedState } from './useSyncedState.js';

function clearAll() {
  for (const key of getAllStoreKeys()) {
    clearRuntimeState(key);
  }
  listeners.clear();
}

describe('useSyncedState', () => {
  beforeEach(() => {
    clearAll();
    vi.restoreAllMocks();
    vi.spyOn(global, 'fetch').mockResolvedValue(undefined);
  });

  describe('initialization', () => {
    it('uses defaultValue only when the store lacks the key; any stored value (incl. undefined, null, 0, empty structures) wins', () => {
      seedTrackedResources('test-char', {
        nullVal: null,
        hp: 0,
        count: -1,
        spells: [],
        stats: { str: 18, dex: 14 },
        name: 'Gandalf',
        off: false,
      });

      // Absent key -> defaultValue, and the returned tuple is [value, function].
      const { result: unset } = renderHook(() =>
        useSyncedState('test-char', 'missing', 20),
      );
      expect(unset.current).toEqual([20, expect.any(Function)]);

      // Stored falsy/complex values are NOT replaced by defaultValue — a
      // presence check (store.has), not a truthiness or ?? fallback.
      const cases = [
        ['nullVal', 'default'],
        ['hp', 20],
        ['count', 0],
        ['spells', ['fireball']],
        ['stats', {}],
        ['name', 'Unknown'],
        ['off', true],
      ];
      for (const [prop, defaultValue] of cases) {
        const { result } = renderHook(() =>
          useSyncedState('test-char', prop, defaultValue),
        );
        expect(result.current[0]).toEqual(
          getRuntimeValue('test-char', prop),
        );
      }
    });

    // seedTrackedResources cannot express a stored undefined (its change guard
    // treats absent == undefined), so seed the store directly. The hook must
    // still see the key as PRESENT (store.has) and return undefined, not the
    // defaultValue.
    it('returns a stored undefined as a present value instead of defaultValue', () => {
      getStore('test-char').set('value', undefined);
      const { result } = renderHook(() =>
        useSyncedState('test-char', 'value', 'default'),
      );
      expect(result.current[0]).toBeUndefined();
    });
  });

  describe('setValue write path', () => {
    it('updates the store and hook state through sequential, null, and rapid direct writes', async () => {
      seedTrackedResources('test-char', { hp: 15 });
      const { result } = renderHook(() =>
        useSyncedState('test-char', 'hp', 20, 'test-campaign'),
      );
      expect(result.current[0]).toBe(15);

      const setValue = result.current[1];
      await act(async () => {
        setValue(25);
      });
      expect(result.current[0]).toBe(25);
      expect(getRuntimeValue('test-char', 'hp')).toBe(25);

      // null round-trip: null is a real value, not "absent".
      await act(async () => {
        setValue(null);
      });
      expect(result.current[0]).toBeNull();
      expect(getRuntimeValue('test-char', 'hp')).toBeNull();

      await act(async () => {
        setValue(15);
      });
      expect(result.current[0]).toBe(15);

      // Rapid sequential writes in one act land on the last value.
      await act(async () => {
        setValue(20);
        setValue(30);
        setValue(0);
      });
      expect(result.current[0]).toBe(0);
      expect(getRuntimeValue('test-char', 'hp')).toBe(0);
    });

    it('resolves functional updaters against the current value, tracking it between calls', async () => {
      seedTrackedResources('test-char', { hp: 15 });
      const { result } = renderHook(() =>
        useSyncedState('test-char', 'hp', 20, 'test-campaign'),
      );

      const setValue = result.current[1];
      await act(async () => {
        setValue((prev) => prev + 5);
      });
      expect(result.current[0]).toBe(20);

      await act(async () => {
        setValue((prev) => prev * 2);
      });
      expect(result.current[0]).toBe(40);

      // Two updaters in one act must each see the ref the previous write moved.
      await act(async () => {
        setValue((prev) => prev + 1);
        setValue((prev) => prev + 1);
      });
      expect(result.current[0]).toBe(42);
      expect(getRuntimeValue('test-char', 'hp')).toBe(42);
    });

    it('returns the server write promise for campaign-key writes so callers can serialize a follow-up write behind it', async () => {
      // Contract (improve 2026-11-20, SoundPlayer evict order): campaign-key
      // writes hand back setRuntimeValue's POST promise so a second write to
      // the same key can await the first. Character-bucket lanes now hand back
      // their own write-lane receipt promise too (migrated with bug-symbol-
      // second-glyph-arm-silently-dropped — pinned in the server-persistence
      // test below), so both scopes serialize identically.
      seedTrackedResources('campaign', { music: { mood: 'calm' } });
      const { result } = renderHook(() =>
        useSyncedState('campaign', 'music', null, 'test-campaign'),
      );

      let posted;
      await act(async () => {
        posted = result.current[1]({ mood: 'battle' });
      });
      expect(posted).toBeInstanceOf(Promise);
      await posted;
      expect(global.fetch).toHaveBeenCalledTimes(1);
      expect(global.fetch.mock.calls[0][0]).toBe('/api/campaigns/test-campaign/music');
    });

    it('does not re-render when setValue sets the same value (identity guard)', async () => {
      let renders = 0;
      seedTrackedResources('test-char', { hp: 15 });
      const { result } = renderHook(() => {
        renders++;
        return useSyncedState('test-char', 'hp', 20, 'test-campaign');
      });
      expect(result.current[0]).toBe(15);
      const initialRenders = renders;

      await act(async () => {
        result.current[1](15);
      });

      expect(renders).toBe(initialRenders);
      expect(result.current[0]).toBe(15);
    });
  });

  describe('external updates', () => {
    // The store listener is the hook's external-update lane: any write from
    // another source (SSE echo, another hook, an eviction) notifies and the
    // hook re-renders with the new store value.
    //
    // B7-B #44: a FUNCTION defaultValue is a lazy initializer (the useState
    // contract). The listener path's miss-leg must hand back the RESOLVED
    // value too — the admin-clear edge (deleteRuntimeKey → store.delete +
    // notify) used to leak the raw factory into state, flipping the hook's
    // value shape from T to function. Pre-fix discriminator: the delete leg
    // asserted the factory reference itself.
    it('external store writes re-render through the listener; an admin-clear miss leg resolves the function defaultValue, never the factory', async () => {
      const factory = vi.fn(() => 99);
      seedTrackedResources('test-char', { hp: 15 });
      const { result } = renderHook(() =>
        useSyncedState('test-char', 'hp', factory, 'test-campaign'),
      );
      // Stored value wins at mount and the factory is never consulted
      // speculatively while the key is present.
      expect(result.current[0]).toBe(15);
      expect(factory).not.toHaveBeenCalled();

      // Hit leg: a changed write from another source lands in the hook.
      await act(async () => {
        setRuntimeValue('test-char', 'hp', 30, 'test-campaign');
      });
      expect(result.current[0]).toBe(30);

      // Miss leg: the admin-clear lane — delete + notify, exactly as the
      // eviction lanes drive it. The fetch DELETE is silenced with an honest
      // OK response.
      vi.mocked(global.fetch).mockResolvedValue({ ok: true, status: 200 });
      await act(async () => {
        deleteRuntimeKey('test-char', 'hp', 'test-campaign');
      });

      // The RESOLVED default — not the raw function — resolved at most once
      // across the whole mount (memo, not per-tick).
      expect(result.current[0]).toBe(99);
      expect(factory).toHaveBeenCalledTimes(1);
    });

    it('resolves a function defaultValue once at mount when the store lacks the key', () => {
      const factory = vi.fn(() => 7);
      const { result } = renderHook(() =>
        useSyncedState('test-char', 'absent', factory, 'test-campaign'),
      );
      expect(result.current[0]).toBe(7);
      expect(factory).toHaveBeenCalledTimes(1);
    });
  });

  describe('lifecycle', () => {
    it('removes its listener on unmount so subsequent external changes are ignored', async () => {
      const captured = { value: null };
      seedTrackedResources('cleanup-char', { hp: 15 });
      const { unmount } = renderHook(() => {
        const [val] = useSyncedState('cleanup-char', 'hp', 20, 'test-campaign');
        captured.value = val;
        return [val];
      });
      expect(captured.value).toBe(15);

      unmount();

      await act(async () => {
        setRuntimeValue('cleanup-char', 'hp', 99, 'test-campaign');
      });
      expect(captured.value).toBe(15);
    });

    it('switches tracked store/property when characterKey or propertyName changes on rerender', () => {
      seedTrackedResources('char-a', { hp: 10, sp: 7 });
      seedTrackedResources('char-b', { hp: 20 });

      const { result, rerender } = renderHook(
        ({ charKey, prop }) => useSyncedState(charKey, prop, 99, 'test-campaign'),
        { initialProps: { charKey: 'char-a', prop: 'hp' } },
      );
      expect(result.current[0]).toBe(10);

      rerender({ charKey: 'char-b', prop: 'hp' });
      expect(result.current[0]).toBe(20);

      rerender({ charKey: 'char-a', prop: 'sp' });
      expect(result.current[0]).toBe(7);

      // Switching to an absent property falls back to defaultValue.
      rerender({ charKey: 'char-b', prop: 'missing' });
      expect(result.current[0]).toBe(99);
    });
  });

  describe('server persistence', () => {
    it('PATCHes the changed field to the character endpoint when setValue is called', async () => {
      seedTrackedResources('test-char', { hp: 15 });
      vi.mocked(global.fetch).mockResolvedValue({ ok: true, status: 200 });

      const { result } = renderHook(() =>
        useSyncedState('test-char', 'hp', 20, 'test-campaign'),
      );

      let posted;
      await act(async () => {
        posted = result.current[1](25);
      });

      // Two-tab field-merge lane (bug-two-tab-char-bucket-post-reverts-acked-field-edit):
      // the scoped PATCH ships only the changed slice; the server merges and
      // echoes the full bucket.
      expect(global.fetch).toHaveBeenCalledWith(
        '/api/campaigns/test-campaign/test-char',
        expect.objectContaining({
          method: 'PATCH',
          mode: 'cors',
          headers: { 'Content-Type': 'application/json' },
        }),
      );
      const body = JSON.parse(global.fetch.mock.calls.at(-1)[1].body);
      expect(body).toEqual({ value: { hp: 25 } });

      // Return-contract half (migrated with bug-symbol-second-glyph-arm-silently-
      // dropped): character-bucket writes now hand back the write-lane RECEIPT —
      // the FINAL response promise (the PATCH's, or the whole-mirror structural
      // fallback's) — so log-claiming callers (symbolHandler's honest-logging
      // gate) can await a confirmed landing; the campaign-key lane already
      // returned a promise (pinned above in 'returns the server write promise…').
      expect(posted).toBeInstanceOf(Promise);
      await expect(posted).resolves.toEqual({ ok: true, status: 200 });
    });
  });
});