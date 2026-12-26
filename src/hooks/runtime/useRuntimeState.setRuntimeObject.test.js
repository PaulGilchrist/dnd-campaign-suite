// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-10
// Canonical home for setRuntimeObject contract tests (useRuntimeState.js).
// Pure in-memory store behaviour with mocked fetch — deterministic, no timers,
// no DOM, no app coupling beyond the exported function signature.
// Scope split: getRuntimeValue/setRuntimeValue/setRuntimeBatch/seedTrackedResources
// and the raw store API live in useRuntimeState.core.test.js; the char-bucket
// PATCH/POST lane SELECTION for setRuntimeValue/setRuntimeBatch lives in
// useRuntimeState.charBucketWrites.test.js — not duplicated here.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  getRuntimeValue,
  clearRuntimeState,
  setRuntimeObject,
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

describe('useRuntimeState — setRuntimeObject', () => {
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

  function getFetchCall(n = 0) {
    return global.fetch.mock.calls[n];
  }

  // Drain the fetch().then(...)/.catch(...) microtask chain before asserting
  // on response handlers (same flush depth as charBucketWrites.test.js).
  async function flush() {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  }

  it('accumulates across calls and POSTs the FULL store mirror to the character-bucket URL', () => {
    setRuntimeObject('test-char', { hp: 15, sp: 10 }, 'test-campaign');
    const [url, init] = getFetchCall();
    expect(url).toBe('/api/campaigns/test-campaign/test-char');
    expect(init.method).toBe('POST');
    expect(init.mode).toBe('cors');
    expect(init.headers).toEqual({ 'Content-Type': 'application/json' });
    expect(JSON.parse(init.body)).toEqual({ value: { hp: 15, sp: 10 } });

    setRuntimeObject('test-char', { maxHp: 20 }, 'test-campaign');
    setRuntimeObject('test-char', { hp: 10 }, 'test-campaign');
    // Whole-mirror REPLACE: the last POST carries every accumulated key — the
    // changed key updated, the unchanged ones preserved.
    expect(JSON.parse(getFetchCall(2)[1].body)).toEqual({ value: { hp: 10, sp: 10, maxHp: 20 } });
    // The local mirror tells the same story.
    expect(getRuntimeValue('test-char', 'hp')).toBe(10);
    expect(getRuntimeValue('test-char', 'sp')).toBe(10);
    expect(getRuntimeValue('test-char', 'maxHp')).toBe(20);
  });

  it('encodes special characters in campaign name and character key', () => {
    setRuntimeObject('my char', { hp: 15 }, 'my campaign');
    expect(getFetchCall()[0]).toBe('/api/campaigns/my%20campaign/my%20char');
  });

  it('updates the store without ever hitting the network when skipSync is true (character and campaign buckets)', () => {
    setRuntimeObject('test-char', { hp: 15, sp: 10, maxHp: 20 }, 'test-campaign', true);
    setRuntimeObject('campaign', { music: { playing: false } }, 'test-campaign', true);
    expect(global.fetch).not.toHaveBeenCalled();
    expect(getRuntimeValue('test-char', 'hp')).toBe(15);
    expect(getRuntimeValue('test-char', 'sp')).toBe(10);
    expect(getRuntimeValue('test-char', 'maxHp')).toBe(20);
    expect(getRuntimeValue('campaign', 'music')).toEqual({ playing: false });
  });

  it('stays silent on empty/identical/coercion-equal writes and notifies exactly once per real commit', () => {
    const listener = vi.fn();
    addStorageChangeListener('test-char', listener);

    setRuntimeObject('test-char', {}, 'test-campaign'); // empty payload: inert
    expect(global.fetch).not.toHaveBeenCalled();
    expect(listener).not.toHaveBeenCalled();

    setRuntimeObject('test-char', { hp: 15, mp: '15' }, 'test-campaign'); // first real commit
    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledTimes(1);

    // Identical and coercion-equal rewrites are no-ops in BOTH directions, and
    // the coercion-equal values never overwrite the stored originals.
    setRuntimeObject('test-char', { hp: 15, mp: '15' }, 'test-campaign');
    setRuntimeObject('test-char', { hp: '15', mp: 15 }, 'test-campaign');
    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(getRuntimeValue('test-char', 'hp')).toBe(15);
    expect(getRuntimeValue('test-char', 'mp')).toBe('15');

    // A multi-key change is still ONE commit: one POST, one notify.
    setRuntimeObject('test-char', { sp: 10, maxHp: 20 }, 'test-campaign');
    expect(global.fetch).toHaveBeenCalledTimes(2);
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('does not seed or POST when passed null, undefined, or a non-object', () => {
    setRuntimeObject('test-char', null, 'test-campaign');
    setRuntimeObject('test-char', undefined, 'test-campaign');
    setRuntimeObject('test-char', 'string', 'test-campaign');
    setRuntimeObject('test-char', 42, 'test-campaign');
    setRuntimeObject('test-char', [], 'test-campaign');
    expect(getRuntimeValue('test-char', 'hp')).toBeNull();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('stores falsy scalars and nested objects/arrays intact', () => {
    setRuntimeObject('test-char', {
      hp: null, active: false, name: '', tempHp: 0,
      stats: { str: 18, dex: 14 },
      spells: ['fireball'],
    }, 'test-campaign');
    expect(getRuntimeValue('test-char', 'hp')).toBeNull();
    expect(getRuntimeValue('test-char', 'active')).toBe(false);
    expect(getRuntimeValue('test-char', 'name')).toBe('');
    expect(getRuntimeValue('test-char', 'tempHp')).toBe(0);
    expect(getRuntimeValue('test-char', 'stats')).toEqual({ str: 18, dex: 14 });
    expect(getRuntimeValue('test-char', 'spells')).toEqual(['fireball']);
  });

  it('compares nested objects deeply — equal nested values post nothing, a changed one POSTs the new value', () => {
    setRuntimeObject('test-char', { stats: { str: 18, dex: 14 } }, 'test-campaign');
    expect(global.fetch).toHaveBeenCalledTimes(1);

    setRuntimeObject('test-char', { stats: { str: 18, dex: 14 } }, 'test-campaign');
    expect(global.fetch).toHaveBeenCalledTimes(1); // deep-equal: no-op

    setRuntimeObject('test-char', { stats: { str: 18, dex: 20 } }, 'test-campaign');
    expect(global.fetch).toHaveBeenCalledTimes(2);
    expect(JSON.parse(getFetchCall(1)[1].body).value.stats).toEqual({ str: 18, dex: 20 });
  });

  it('does not POST without a campaignName but still updates the store and notifies', () => {
    const listener = vi.fn();
    addStorageChangeListener('test-char', listener);
    setRuntimeObject('test-char', { hp: 15 });
    expect(global.fetch).not.toHaveBeenCalled();
    expect(getRuntimeValue('test-char', 'hp')).toBe(15);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('logs the campaign-misuse guard but still writes and POSTs when characterKey === campaignName', () => {
    const consoleErrorSpy = vi.spyOn(console, 'error');
    setRuntimeObject('test-char', { hp: 15 }, 'test-char');
    expect(consoleErrorSpy).toHaveBeenCalledWith(
      expect.stringContaining('[setRuntimeObject] characterKey === campaignName'),
      expect.objectContaining({ characterKey: 'test-char', campaignName: 'test-char' })
    );
    expect(getRuntimeValue('test-char', 'hp')).toBe(15);
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  it('catches a rejected POST and logs the error without throwing, keeping the local write', async () => {
    const consoleErrorSpy = vi.spyOn(console, 'error');
    global.fetch.mockRejectedValueOnce(new Error('network down'));
    expect(() => setRuntimeObject('test-char', { hp: 15 }, 'test-campaign')).not.toThrow();
    await flush();
    expect(consoleErrorSpy).toHaveBeenCalledWith('[useRuntimeState] Error:', expect.any(Error));
    expect(getRuntimeValue('test-char', 'hp')).toBe(15);
  });

  it('is isolated per character key', () => {
    setRuntimeObject('char-a', { hp: 15 }, 'test-campaign');
    setRuntimeObject('char-b', { hp: 25 }, 'test-campaign');
    expect(getRuntimeValue('char-a', 'hp')).toBe(15);
    expect(getRuntimeValue('char-b', 'hp')).toBe(25);
    expect(getRuntimeValue('test-char', 'hp')).toBeNull();
  });

  // Campaign-bucket batch lane (improve 2026-12-05 run-AY quiet arming): the
  // server 400s the deprecated `campaign` wildcard key, so a non-skipSync
  // campaign-bucket write rides POST /batch-change-data carrying JUST the
  // changed partial — one request for the whole arming/plan-commit batch.
  it('campaign-bucket writes ride the batch lane with only the changed partial', () => {
    setRuntimeObject('campaign', { hp: 1 }, 'test-campaign');
    setRuntimeObject('campaign', { 'travel-mode': 'planning', 'travel-started-by': { token: 't', label: 'GM' } }, 'test-campaign');
    const [url, init] = getFetchCall(1);
    expect(url).toBe('/api/campaigns/test-campaign/batch-change-data');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual({
      value: {
        'travel-mode': 'planning',
        'travel-started-by': { token: 't', label: 'GM' },
      },
    });
    // Local bucket still accumulates (the untouched key survives).
    expect(getRuntimeValue('campaign', 'hp')).toBe(1);
  });
});