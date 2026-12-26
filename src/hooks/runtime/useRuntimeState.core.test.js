// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-10
// Core runtime-store contract tests: the raw store API of useRuntimeState.js
// (get/set/seed/clear, listeners, key queries) plus the campaign-key and
// characterKey===propertyName write lanes and the once-per-round latch claim.
// Pure in-memory behaviour with mocked fetch — deterministic, no timers, no DOM.
// Scope split: setRuntimeObject lives in useRuntimeState.setRuntimeObject.test.js,
// the useRuntimeValue hook lives in useRuntimeState.useRuntimeValue.test.jsx,
// and char-bucket PATCH/POST lane SELECTION (scoped-PATCH slice shape, 404
// creation fallback, presence/census probe-skipping) lives in
// useRuntimeState.charBucketWrites.test.js — not duplicated here.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  getRuntimeValue,
  clearRuntimeState,
  getAllStoreKeys,
  seedTrackedResources,
  addStorageChangeListener,
  setRuntimeValue,
  hasRuntimeValue,
  getStore,
  setRuntimeBatch,
  notify,
  listeners,
  getRuntimeKeysByPrefix,
  claimOncePerRoundLatch,
  markCharBucketServerPresence,
} from './useRuntimeState.js';

function clearAll() {
  const keys = getAllStoreKeys();
  for (const key of keys) {
    clearRuntimeState(key);
  }
  listeners.clear();
}

// Per-test console/fetch spies are restored after each test so a leaked spy
// cannot fail (or falsely pass) the next test's assertions.
afterEach(() => {
  vi.restoreAllMocks();
});

describe('useRuntimeState — getRuntimeValue', () => {
  beforeEach(() => {
    clearAll();
  });

  it('reads an unset property as null and round-trips falsy values unchanged', () => {
    expect(getRuntimeValue('test-char', 'hp')).toBeNull();
    seedTrackedResources('test-char', { hp: 0, active: false, name: '', empty: null });
    expect(getRuntimeValue('test-char', 'hp')).toBe(0);
    expect(getRuntimeValue('test-char', 'active')).toBe(false);
    expect(getRuntimeValue('test-char', 'name')).toBe('');
    expect(getRuntimeValue('test-char', 'empty')).toBeNull();
  });

  it('logs an error when reading a campaign-level key with the wrong characterKey', () => {
    const consoleErrorSpy = vi.spyOn(console, 'error');
    getRuntimeValue('test-char', 'targetEffects');
    expect(consoleErrorSpy).toHaveBeenCalledWith(
      expect.stringContaining('[getRuntimeValue] Campaign-level key read with wrong characterKey'),
      expect.objectContaining({ characterKey: 'test-char', propertyName: 'targetEffects' })
    );
  });
});

describe('useRuntimeState — setRuntimeValue', () => {
  beforeEach(() => {
    clearAll();
    vi.spyOn(global, 'fetch').mockResolvedValue(undefined);
    global.fetch.mockClear();
  });

  it('paints the local store and notifies listeners synchronously on a changed write', () => {
    const listener = vi.fn();
    addStorageChangeListener('test-char', listener);
    setRuntimeValue('test-char', 'hp', 15, 'test-campaign');
    expect(getRuntimeValue('test-char', 'hp')).toBe(15);
    expect(listener).toHaveBeenCalledTimes(1);
    // The wire shape of this lane (ONE scoped PATCH carrying only the changed
    // key) is pinned in useRuntimeState.charBucketWrites.test.js.
  });

  it('handles the campaign-level characterKey with a single-property POST (URL-encoded name)', () => {
    setRuntimeValue('campaign', 'gameMode', 'dm', 'my campaign');
    const callArgs = global.fetch.mock.calls[0];
    expect(callArgs[0]).toBe('/api/campaigns/my%20campaign/gameMode');
    expect(callArgs[1].method).toBe('POST');
    expect(JSON.parse(callArgs[1].body)).toEqual({ value: 'dm' });
  });

  it('sends the raw value (not the store object) when characterKey === propertyName', () => {
    setRuntimeValue('hp', 'hp', 5, 'test-campaign');
    const callArgs = global.fetch.mock.calls[0];
    expect(callArgs[0]).toBe('/api/campaigns/test-campaign/hp');
    expect(JSON.parse(callArgs[1].body)).toEqual({ value: 5 });
    expect(getRuntimeValue('hp', 'hp')).toBe(5);
  });

  it('does not write, POST, or notify when the value is unchanged (number-string equality included)', () => {
    const listener = vi.fn();
    addStorageChangeListener('test-char', listener);
    setRuntimeValue('test-char', 'hp', 15, 'test-campaign');
    expect(global.fetch.mock.calls.length).toBe(1);
    expect(listener).toHaveBeenCalledTimes(1);

    setRuntimeValue('test-char', 'hp', 15, 'test-campaign');
    setRuntimeValue('test-char', 'hp', '15', 'test-campaign');
    expect(global.fetch.mock.calls.length).toBe(1);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('logs the campaign-misuse guards (campaign-level key under a char key, key === campaign name, undefined campaign)', () => {
    const consoleErrorSpy = vi.spyOn(console, 'error');

    setRuntimeValue('test-char', 'targetEffects', [], 'test-campaign');
    expect(consoleErrorSpy).toHaveBeenCalledWith(
      expect.stringContaining('[setRuntimeValue] Campaign-level key written with wrong characterKey'),
      expect.objectContaining({ characterKey: 'test-char', propertyName: 'targetEffects' })
    );

    setRuntimeValue('test-campaign', 'hp', 15, 'test-campaign');
    expect(consoleErrorSpy).toHaveBeenCalledWith(
      expect.stringContaining('[setRuntimeValue] characterKey === campaignName'),
      expect.objectContaining({ characterKey: 'test-campaign', propertyName: 'hp' })
    );

    setRuntimeValue('test-char', 'sp', 5, undefined);
    expect(consoleErrorSpy).toHaveBeenCalledWith(
      'setRuntimeValue called with undefined campaignName',
      expect.objectContaining({ characterKey: 'test-char', propertyName: 'sp' })
    );
  });
});

describe('useRuntimeState — setRuntimeBatch', () => {
  beforeEach(() => {
    clearAll();
    vi.spyOn(global, 'fetch').mockResolvedValue(undefined);
    global.fetch.mockClear();
  });

  it('updates multiple properties in the store and sends exactly one request', () => {
    const listener = vi.fn();
    addStorageChangeListener('test-char', listener);
    setRuntimeBatch('test-char', { hp: 15, sp: 10, maxHp: 20 }, 'test-campaign');
    expect(getRuntimeValue('test-char', 'hp')).toBe(15);
    expect(getRuntimeValue('test-char', 'sp')).toBe(10);
    expect(getRuntimeValue('test-char', 'maxHp')).toBe(20);
    // Single-write law: one request per batch commit. The changed-slice shape
    // (unchanged mirror siblings excluded) is pinned in charBucketWrites.
    expect(global.fetch.mock.calls.length).toBe(1);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('does not send or notify when no values changed (number-string equality included)', () => {
    const listener = vi.fn();
    addStorageChangeListener('test-char', listener);
    setRuntimeBatch('test-char', { hp: 15 }, 'test-campaign');
    const firstCallCount = global.fetch.mock.calls.length;
    setRuntimeBatch('test-char', { hp: 15 }, 'test-campaign');
    setRuntimeBatch('test-char', { hp: '15' }, 'test-campaign');
    expect(global.fetch.mock.calls.length).toBe(firstCallCount);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('does not seed when passed null, undefined, or a non-object', () => {
    setRuntimeBatch('test-char', null, 'test-campaign');
    setRuntimeBatch('test-char', undefined, 'test-campaign');
    setRuntimeBatch('test-char', 'string', 'test-campaign');
    expect(getRuntimeValue('test-char', 'hp')).toBeNull();
  });

  it('logs an error when campaignName is undefined', () => {
    const consoleErrorSpy = vi.spyOn(console, 'error');
    setRuntimeBatch('test-char', { hp: 15 }, undefined);
    expect(consoleErrorSpy).toHaveBeenCalledWith(
      'setRuntimeBatch called with undefined campaignName',
      expect.objectContaining({ characterKey: 'test-char' })
    );
  });
});

describe('useRuntimeState — clearRuntimeState', () => {
  beforeEach(() => {
    clearAll();
  });

  it('removes all data for a character key and drops the key from the store list', () => {
    seedTrackedResources('test-char', { hp: 10, sp: 5 });
    expect(getRuntimeValue('test-char', 'hp')).toBe(10);
    expect(getAllStoreKeys()).toContain('test-char');
    clearRuntimeState('test-char');
    // Key-list check BEFORE the value read: getRuntimeValue lazily re-creates
    // the store Map via getStore, which would re-admit the key to the list.
    expect(getAllStoreKeys()).not.toContain('test-char');
    expect(getRuntimeValue('test-char', 'hp')).toBeNull();
  });

  it('does not affect other character keys', () => {
    seedTrackedResources('char-a', { hp: 10 });
    seedTrackedResources('char-b', { hp: 20 });
    clearRuntimeState('char-a');
    expect(getRuntimeValue('char-a', 'hp')).toBeNull();
    expect(getRuntimeValue('char-b', 'hp')).toBe(20);
  });
});

describe('useRuntimeState — seedTrackedResources', () => {
  beforeEach(() => {
    clearAll();
  });

  it('does not seed on null, undefined, string, number, or empty-array input', () => {
    seedTrackedResources('test-char', null);
    seedTrackedResources('test-char', undefined);
    seedTrackedResources('test-char', 'string');
    seedTrackedResources('test-char', 42);
    seedTrackedResources('test-char', []);
    expect(getRuntimeValue('test-char', 'hp')).toBeNull();
    expect(hasRuntimeValue('test-char', 'pendingExpirations')).toBe(false);
  });

  it('updates named keys on re-seed and preserves unmentioned ones', () => {
    seedTrackedResources('test-char', { hp: 10, sp: 5 });
    seedTrackedResources('test-char', { hp: 20 });
    expect(getRuntimeValue('test-char', 'hp')).toBe(20);
    expect(getRuntimeValue('test-char', 'sp')).toBe(5);
  });

  it('notifies listeners only when a value actually changed on re-seed', () => {
    const listener = vi.fn();
    addStorageChangeListener('test-char', listener);
    seedTrackedResources('test-char', { hp: 10 });
    expect(listener).toHaveBeenCalledTimes(1);
    seedTrackedResources('test-char', { hp: 10 });
    expect(listener).toHaveBeenCalledTimes(1);
    seedTrackedResources('test-char', { hp: 10, sp: 5 });
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('creates a pendingExpirations array on the first valid seed', () => {
    seedTrackedResources('test-char', { hp: 10 });
    expect(getStore('test-char').get('pendingExpirations')).toEqual([]);
  });
});

describe('useRuntimeState — addStorageChangeListener', () => {
  beforeEach(() => {
    clearAll();
  });

  it('supports multiple listeners; a cleanup function removes only its own', () => {
    const listener1 = vi.fn();
    const listener2 = vi.fn();
    const cleanup1 = addStorageChangeListener('test-char', listener1);
    addStorageChangeListener('test-char', listener2);

    setRuntimeValue('test-char', 'hp', 10, 'test-campaign');
    expect(listener1).toHaveBeenCalledTimes(1);
    expect(listener2).toHaveBeenCalledTimes(1);

    cleanup1();
    setRuntimeValue('test-char', 'sp', 5, 'test-campaign');
    expect(listener1).toHaveBeenCalledTimes(1);
    expect(listener2).toHaveBeenCalledTimes(2);
  });

  it('isolates listeners per character key', () => {
    const charA = vi.fn();
    const charB = vi.fn();
    addStorageChangeListener('char-a', charA);
    addStorageChangeListener('char-b', charB);

    setRuntimeValue('char-a', 'hp', 10, 'test-campaign');
    expect(charA).toHaveBeenCalledTimes(1);
    expect(charB).toHaveBeenCalledTimes(0);
  });

  it("notify() wakes that character's listeners and is safe when there are none", () => {
    const listener = vi.fn();
    addStorageChangeListener('test-char', listener);
    notify('test-char');
    expect(listener).toHaveBeenCalledTimes(1);
    expect(() => notify('no-listeners')).not.toThrow();
  });
});

describe('useRuntimeState — hasRuntimeValue', () => {
  beforeEach(() => {
    clearAll();
  });

  it('distinguishes existence from value: falsy and null properties exist, unset does not, clear removes', () => {
    seedTrackedResources('test-char', { hp: 15, zero: 0, active: false, name: '', nullVal: null });
    expect(hasRuntimeValue('test-char', 'hp')).toBe(true);
    expect(hasRuntimeValue('test-char', 'zero')).toBe(true);
    expect(hasRuntimeValue('test-char', 'active')).toBe(true);
    expect(hasRuntimeValue('test-char', 'name')).toBe(true);
    expect(hasRuntimeValue('test-char', 'nullVal')).toBe(true);
    expect(hasRuntimeValue('test-char', 'unsetVal')).toBe(false);
    clearRuntimeState('test-char');
    expect(hasRuntimeValue('test-char', 'hp')).toBe(false);
  });
});

describe('useRuntimeState — getStore', () => {
  beforeEach(() => {
    clearAll();
  });

  it('lazily creates an independent store per character key', () => {
    const storeA = getStore('char-a');
    const storeB = getStore('char-b');
    expect(storeA).not.toBe(storeB);
    storeA.set('hp', 10);
    expect(getRuntimeValue('char-a', 'hp')).toBe(10);
    expect(getRuntimeValue('char-b', 'hp')).toBeNull();
  });
});

describe('useRuntimeState — getRuntimeKeysByPrefix', () => {
  beforeEach(() => {
    clearAll();
  });

  it('returns only the property names matching the prefix (empty before seed; null-valued keys included)', () => {
    expect(getRuntimeKeysByPrefix('test-char', 'unbreakableMajestyBlocked_')).toEqual([]);
    seedTrackedResources('test-char', {
      unbreakableMajestyBlocked_Goblin: { round: 1 },
      unbreakableMajestyBlocked_Orc: { round: 2 },
      unbreakableMajestyBlocked_Gone: null,
      unbreakableMajestyActive: true,
      hp: 10,
    });
    expect(getRuntimeKeysByPrefix('test-char', 'unbreakableMajestyBlocked_')).toEqual([
      'unbreakableMajestyBlocked_Goblin',
      'unbreakableMajestyBlocked_Orc',
      'unbreakableMajestyBlocked_Gone',
    ]);
  });

  it('does not leak keys from other character stores', () => {
    seedTrackedResources('char-a', { unbreakableMajestyBlocked_Goblin: { round: 1 } });
    seedTrackedResources('char-b', { hp: 5 });
    expect(getRuntimeKeysByPrefix('char-b', 'unbreakableMajestyBlocked_')).toEqual([]);
  });
});

describe('useRuntimeState — claimOncePerRoundLatch (once-per-round latch claim)', () => {
  // The claim lane awaits the server verdict BEFORE committing the stamp to the
  // local mirror: a loser (409 — another client stamped this round first) or an
  // unconfirmed write must NOT latch this tab's own gate
  // (bug-aov-free-recast-latch-toctou-double-free-heal: two tabs landed two
  // free heals for zero slots). Callers fail toward PAID, never toward free.
  const LATCH = '_auraOfVitalityFree_usedRound';
  const STAMP = { round: 5, activeCreature: 'test-char' };

  beforeEach(() => {
    clearAll();
  });

  it('commits the stamp and returns true when the PATCH is acknowledged', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValue({ ok: true, status: 200 });
    const claimed = await claimOncePerRoundLatch('test-char', LATCH, STAMP, 'test-campaign');
    expect(claimed).toBe(true);
    expect(getRuntimeValue('test-char', LATCH)).toEqual(STAMP);
    const [url, init] = global.fetch.mock.calls[0];
    expect(url).toBe('/api/campaigns/test-campaign/test-char');
    expect(init.method).toBe('PATCH');
    expect(JSON.parse(init.body)).toEqual({ value: { [LATCH]: STAMP } });
  });

  it('returns false and leaves the pre-stamp mirror untouched on a 409 (the losing client)', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValue({ ok: false, status: 409 });
    const claimed = await claimOncePerRoundLatch('test-char', LATCH, STAMP, 'test-campaign');
    expect(claimed).toBe(false);
    expect(hasRuntimeValue('test-char', LATCH)).toBe(false);
  });

  it('fails toward the paid lane — false and no local stamp, logged loudly — when the write cannot be confirmed', async () => {
    const consoleErrorSpy = vi.spyOn(console, 'error');
    vi.spyOn(global, 'fetch').mockRejectedValue(new Error('network down'));
    const claimed = await claimOncePerRoundLatch('test-char', LATCH, STAMP, 'test-campaign');
    expect(claimed).toBe(false);
    expect(hasRuntimeValue('test-char', LATCH)).toBe(false);
    expect(consoleErrorSpy).toHaveBeenCalledWith(
      expect.stringContaining('[claimOncePerRoundLatch]'),
      expect.any(Error)
    );
  });

  it('a known-absent bucket skips the PATCH probe: local commit + ONE creation POST', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValue({ ok: true, status: 200 });
    // Unique campaign name: the presence marking is module state that
    // clearAll() does not (and must not) wipe — same isolation law as the
    // census tests in useRuntimeState.charBucketWrites.test.js.
    markCharBucketServerPresence('claim-absent-campaign', 'test-char', false);
    const claimed = await claimOncePerRoundLatch('test-char', LATCH, STAMP, 'claim-absent-campaign');
    expect(claimed).toBe(true);
    expect(getRuntimeValue('test-char', LATCH)).toEqual(STAMP);
    expect(global.fetch).toHaveBeenCalledTimes(1);
    const [url, init] = global.fetch.mock.calls[0];
    expect(url).toBe('/api/campaigns/claim-absent-campaign/test-char');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual({ value: { [LATCH]: STAMP } });
  });
});