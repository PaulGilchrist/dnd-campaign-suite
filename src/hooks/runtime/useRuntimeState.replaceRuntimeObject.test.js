// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// Canonical home for replaceRuntimeObject contract tests (useRuntimeState.js) —
// the SSE-echo adoption lane for full-bucket (character) stores.
// Regression for bug-changedata-key-removal-stale-on-mounted-tab: the server's
// wildcard POST route replaces the whole bucket, so an echo whose payload is
// missing a key means the key is GONE server-side. The old merge-only adoption
// (setRuntimeObject skipSync) left the ghost key in a mounted tab's store, and
// allegiance gates reading getRuntimeValue(...,'selectedAllies') kept enforcing
// the deleted list until reload. These tests lock the eviction, the notify
// contract, and the memory-only (never-POSTs) guarantee.
// Scope split: setRuntimeObject merge semantics live in
// useRuntimeState.setRuntimeObject.test.js (which also pins per-key store
// isolation — not re-tested here); the App-level echo wiring (null echo → {}
// snapshot, scalar echo dropped before reaching this function) lives in
// App.bucket-null-echo.test.jsx.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  getRuntimeValue,
  hasRuntimeValue,
  clearRuntimeState,
  replaceRuntimeObject,
  addStorageChangeListener,
  getAllStoreKeys,
  listeners,
} from './useRuntimeState.js';

function clearAll() {
  const keys = getAllStoreKeys();
  for (const key of keys) {
    clearRuntimeState(key);
  }
  listeners.clear();
}

describe('useRuntimeState — replaceRuntimeObject (full-bucket SSE echo adoption)', () => {
  beforeEach(() => {
    clearAll();
    vi.spyOn(global, 'fetch').mockResolvedValue(undefined);
    global.fetch.mockClear();
  });

  // Spy leakage guard: fetch/console spies are restored after every test so a
  // leaked spy cannot fail (or falsely pass) the next test's assertions.
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('evicts a key absent from the echoed bucket (the exact bug: removed selectedAllies) and never POSTs', () => {
    // Mounted tab holds the Lion-buff bearer bucket WITH the defector ally list.
    replaceRuntimeObject('DraconicDragon', {
      activeBuffs: [{ optionName: 'Lion', range: '5 ft' }],
      selectedAllies: ['DraconicDragon'],
    });
    // Another client replace-POSTs the bucket WITHOUT selectedAllies — the echo
    // is now the complete server truth, so the ghost key must leave the store.
    replaceRuntimeObject('DraconicDragon', {
      activeBuffs: [{ optionName: 'Lion', range: '5 ft' }],
    });
    expect(hasRuntimeValue('DraconicDragon', 'selectedAllies')).toBe(false);
    expect(getRuntimeValue('DraconicDragon', 'selectedAllies')).toBeNull();
    // Keys still present server-side survive untouched.
    expect(getRuntimeValue('DraconicDragon', 'activeBuffs')).toEqual([
      { optionName: 'Lion', range: '5 ft' },
    ]);
    // Memory-only adoption (skipSync law): the echo is never re-POSTed.
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('updates and adds payload keys, preserving falsy values that are present', () => {
    replaceRuntimeObject('test-char', { hp: 10, tempHp: 5, active: true, flag: 'on' });
    replaceRuntimeObject('test-char', { hp: 4, tempHp: 0, active: false, flag: null, fresh: 'new' });
    expect(getRuntimeValue('test-char', 'hp')).toBe(4);
    expect(getRuntimeValue('test-char', 'tempHp')).toBe(0);
    expect(getRuntimeValue('test-char', 'active')).toBe(false);
    expect(getRuntimeValue('test-char', 'flag')).toBeNull();
    // Falsy-but-present keys exist in the store (null/0/false are values, not absence).
    expect(hasRuntimeValue('test-char', 'tempHp')).toBe(true);
    expect(hasRuntimeValue('test-char', 'flag')).toBe(true);
    expect(getRuntimeValue('test-char', 'fresh')).toBe('new');
  });

  it('notifies exactly when the bucket changed — writes, eviction-only — and stays silent on identical/coercion-equal no-ops', () => {
    const listener = vi.fn();
    addStorageChangeListener('test-char', listener);
    replaceRuntimeObject('test-char', { hp: 15, sp: '15', ghost: 'gone-next-echo' });
    expect(listener).toHaveBeenCalledTimes(1);
    // Pure eviction (no value writes) must still wake consumers.
    replaceRuntimeObject('test-char', { hp: 15, sp: '15' });
    expect(listener).toHaveBeenCalledTimes(2);
    expect(hasRuntimeValue('test-char', 'ghost')).toBe(false);
    // Identical and coercion-equal re-echoes are silent no-ops that keep the
    // stored originals (shared valuesEqual law with setRuntimeObject).
    replaceRuntimeObject('test-char', { hp: '15', sp: 15 });
    expect(listener).toHaveBeenCalledTimes(2);
    expect(getRuntimeValue('test-char', 'hp')).toBe(15);
    expect(getRuntimeValue('test-char', 'sp')).toBe('15');
  });

  // Cleared-bucket echo lane (bug-character-bucket-delete-echo-never-self-heals):
  // App.applyStoreUpdate mirrors a character-key null DELETE echo as
  // replaceRuntimeObject(key, {}) — the empty snapshot must evict the WHOLE
  // bucket and wake consumers so their declared defaults win. An empty store is
  // an inert remove (no notify, no resurrected keys).
  it('evicts the whole bucket on an empty {} snapshot (cleared-echo remove)', () => {
    replaceRuntimeObject('ElderPaladin', { activeConditions: ['Poisoned'], currentHitPoints: 224 });
    const listener = vi.fn();
    addStorageChangeListener('ElderPaladin', listener);

    replaceRuntimeObject('ElderPaladin', {});

    expect(hasRuntimeValue('ElderPaladin', 'activeConditions')).toBe(false);
    expect(hasRuntimeValue('ElderPaladin', 'currentHitPoints')).toBe(false);
    expect(getRuntimeValue('ElderPaladin', 'activeConditions')).toBeNull();
    expect(listener).toHaveBeenCalledTimes(1);

    // Inert remove on an already-empty bucket: zero notify, nothing stored.
    replaceRuntimeObject('ElderPaladin', {});
    expect(listener).toHaveBeenCalledTimes(1);
    expect(hasRuntimeValue('ElderPaladin', 'activeConditions')).toBe(false);
  });

  it('ignores null/undefined/non-object payloads and drops an array payload with a console error', () => {
    replaceRuntimeObject('test-char', { hp: 15 });
    replaceRuntimeObject('test-char', null);
    replaceRuntimeObject('test-char', undefined);
    replaceRuntimeObject('test-char', 'corrupt');
    replaceRuntimeObject('test-char', 42);
    expect(getRuntimeValue('test-char', 'hp')).toBe(15);

    // An array is typeof 'object' but is not a bucket snapshot — it must be
    // dropped with an error, never treated as an empty replace that evicts.
    const consoleErrorSpy = vi.spyOn(console, 'error');
    replaceRuntimeObject('test-char', [1, 2]);
    expect(consoleErrorSpy).toHaveBeenCalledWith(
      expect.stringContaining('[replaceRuntimeObject]'),
      expect.objectContaining({ characterKey: 'test-char' })
    );
    expect(getRuntimeValue('test-char', 'hp')).toBe(15);
  });
});