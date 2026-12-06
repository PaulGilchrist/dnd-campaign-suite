// @maintained-by-ai
// Lane-selection contract for character-bucket commits (bug-two-tab-char-bucket-
// post-reverts-acked-field-edit). setRuntimeValue / setRuntimeBatch used to POST
// the WRITING TAB'S WHOLE LOCAL MIRROR as a whole-bucket replace: two tabs playing
// the same character that committed different fields inside the SSE echo window
// last-writer-won, silently reverting the earlier already-ACKed write (and leaving
// a ghost hp_change ledger row). Post-fix they ride the existing scoped PATCH lane
// with ONLY the changed slice — the server merges and echoes the full bucket.
// Pins here:
//  - single-field char writes send ONE PATCH whose body is JUST {value:{<key>:…}}
//    (stale mirror siblings never reach the wire, so they can never stomp);
//  - multi-key batches send ONE PATCH carrying exactly the changed keys — still
//    one request per commit (the single-write law from the old churn fix holds),
//    arrays (deathSaves) included, unchanged mirror siblings excluded;
//  - a PATCH refused 404 (bucket not stored server-side) falls back to the
//    whole-mirror creation POST exactly once;
//  - undefined values keep the whole-mirror REPLACE POST (JSON drops undefined —
//    only a replace can express "key gone");
//  - the characterKey === propertyName and campaign-key lanes are untouched.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  clearRuntimeState,
  getAllStoreKeys,
  getRuntimeValue,
  listeners,
  markCharBucketServerPresence,
  setRuntimeBatch,
  setRuntimeValue,
  addStorageChangeListener,
} from './useRuntimeState.js';

const CN = 'test-campaign';
const CHAR_URL = `/api/campaigns/${CN}/AasimarTest`;

function clearAll() {
  for (const key of getAllStoreKeys()) clearRuntimeState(key);
  listeners.clear();
}

function mockFetch(status = 200) {
  vi.spyOn(global, 'fetch').mockResolvedValue({ ok: status >= 200 && status < 300, status });
  global.fetch.mockClear();
}

function requests() {
  return global.fetch.mock.calls.map(([url, init]) => ({
    url,
    method: init?.method,
    body: init?.body ? JSON.parse(init.body) : undefined,
  }));
}

describe('useRuntimeState — char-bucket commits ride the scoped PATCH lane', () => {
  beforeEach(() => {
    clearAll();
  });

  it('a single-field char write sends ONE PATCH carrying ONLY the changed key', () => {
    mockFetch();
    // A stale mirror: this tab never saw the other tab's fresher currentHitPoints.
    setRuntimeValue('AasimarTest', 'hitPoints', 143, CN);
    setRuntimeValue('AasimarTest', 'currentHitPoints', 61, CN);
    global.fetch.mockClear();

    setRuntimeValue('AasimarTest', 'gold', 8888, CN);

    const reqs = requests();
    expect(reqs).toHaveLength(1);
    expect(reqs[0].url).toBe(CHAR_URL);
    expect(reqs[0].method).toBe('PATCH');
    expect(reqs[0].body).toEqual({ value: { gold: 8888 } });
    expect(getRuntimeValue('AasimarTest', 'gold')).toBe(8888);
  });

  it('a multi-key batch (HP>0 face) sends ONE PATCH with the changed slice — arrays included, siblings excluded', () => {
    mockFetch();
    // Mirror already carries gold from the last adopted echo…
    setRuntimeValue('AasimarTest', 'gold', 9999, CN);
    global.fetch.mockClear();

    // …CharHitPoints.jsx commits HP + the death-bucket reset in ONE batch.
    setRuntimeBatch('AasimarTest', {
      currentHitPoints: 58,
      deathSaves: [false, false, false],
      deathFailures: [false, false, false],
      isDead: 0,
    }, CN);

    const reqs = requests();
    expect(reqs).toHaveLength(1);
    expect(reqs[0].url).toBe(CHAR_URL);
    expect(reqs[0].method).toBe('PATCH');
    expect(reqs[0].body).toEqual({
      value: {
        currentHitPoints: 58,
        deathSaves: [false, false, false],
        deathFailures: [false, false, false],
        isDead: 0,
      },
    });
    // The (unchanged) mirror sibling is NOT re-shipped, so a fresher server byte
    // for gold can never be reverted by this commit.
    expect(reqs[0].body.value).not.toHaveProperty('gold');
  });

  it('a batch whose keys all equal the mirror sends NOTHING (valuesEqual self-skip survives the lane change)', () => {
    mockFetch();
    setRuntimeValue('AasimarTest', 'currentHitPoints', 61, CN);
    global.fetch.mockClear();

    setRuntimeBatch('AasimarTest', { currentHitPoints: 61 }, CN);
    expect(requests()).toHaveLength(0);
  });

  it('a PATCH refused 404 (bucket not stored server-side) falls back to the whole-mirror creation POST exactly once', async () => {
    mockFetch(404);
    setRuntimeValue('AasimarTest', 'hitPoints', 143, CN);
    await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
    global.fetch.mockClear();

    setRuntimeValue('AasimarTest', 'currentHitPoints', 0, CN);
    await Promise.resolve(); await Promise.resolve(); await Promise.resolve();

    const reqs = requests();
    expect(reqs).toHaveLength(2);
    expect(reqs[0].method).toBe('PATCH');
    expect(reqs[0].body).toEqual({ value: { currentHitPoints: 0 } });
    // Creation fallback: the full mirror, same bytes the pre-fix lane shipped.
    expect(reqs[1].method).toBe('POST');
    expect(reqs[1].url).toBe(CHAR_URL);
    expect(reqs[1].body).toEqual({ value: { hitPoints: 143, currentHitPoints: 0 } });
  });

  it('a batch PATCH refused 404 also falls back to exactly ONE whole-mirror POST', async () => {
    mockFetch(404);
    setRuntimeValue('AasimarTest', 'gold', 25, CN);
    await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
    global.fetch.mockClear();

    setRuntimeBatch('AasimarTest', { currentHitPoints: 0, isDead: 0 }, CN);
    await Promise.resolve(); await Promise.resolve(); await Promise.resolve();

    const reqs = requests();
    expect(reqs).toHaveLength(2);
    expect(reqs[1].method).toBe('POST');
    expect(reqs[1].body).toEqual({ value: { gold: 25, currentHitPoints: 0, isDead: 0 } });
  });

  it('an undefined value keeps the whole-mirror REPLACE POST (key-gone semantics PATCH cannot express)', () => {
    mockFetch();
    setRuntimeValue('AasimarTest', 'gold', 25, CN);
    setRuntimeValue('AasimarTest', 'ghostKey', 'present', CN);
    global.fetch.mockClear();

    setRuntimeValue('AasimarTest', 'ghostKey', undefined, CN);

    const reqs = requests();
    expect(reqs).toHaveLength(1);
    expect(reqs[0].method).toBe('POST');
    // undefined drops out of JSON — the replace is the eviction expression.
    expect(reqs[0].body).toEqual({ value: { gold: 25 } });
  });

  it('a batch carrying an undefined value keeps the whole-mirror REPLACE POST', () => {
    mockFetch();
    setRuntimeValue('AasimarTest', 'gold', 25, CN);
    setRuntimeValue('AasimarTest', 'ghostKey', 'present', CN);
    global.fetch.mockClear();

    setRuntimeBatch('AasimarTest', { ghostKey: undefined }, CN);

    const reqs = requests();
    expect(reqs).toHaveLength(1);
    expect(reqs[0].method).toBe('POST');
    expect(reqs[0].body).toEqual({ value: { gold: 25 } });
  });

  it('the characterKey === propertyName lane still POSTs the raw value (untouched special case)', () => {
    mockFetch();
    setRuntimeValue('hp', 'hp', 5, CN);
    const reqs = requests();
    expect(reqs).toHaveLength(1);
    expect(reqs[0].method).toBe('POST');
    expect(reqs[0].url).toBe(`/api/campaigns/${CN}/hp`);
    expect(reqs[0].body).toEqual({ value: 5 });
  });

  it('campaign-level writes still POST directly to /<campaign>/<key> (untouched lane)', () => {
    mockFetch();
    setRuntimeValue('campaign', 'gameMode', 'dm', CN);
    const reqs = requests();
    expect(reqs).toHaveLength(1);
    expect(reqs[0].method).toBe('POST');
    expect(reqs[0].url).toBe(`/api/campaigns/${CN}/gameMode`);
    expect(reqs[0].body).toEqual({ value: 'dm' });
  });

  it('the local mirror + listeners update synchronously on the PATCH lane (optimistic paint unchanged)', () => {
    mockFetch();
    const listener = vi.fn();
    addStorageChangeListener('AasimarTest', listener);

    setRuntimeValue('AasimarTest', 'gold', 8888, CN);

    expect(listener).toHaveBeenCalledTimes(1);
    expect(getRuntimeValue('AasimarTest', 'gold')).toBe(8888);
  });

  // Benign-404-noise improve (2026-12-06): the enter-seam snapshot already
  // tells the client whether the server holds a bucket (markCharBucketServerPresence,
  // fed by App.jsx adoptCharBucketsFromEntry — zero extra GETs). When it says
  // ABSENT, the first commit must skip the doomed PATCH probe (whose honest
  // 404 dirties the console) and ride the whole-mirror creation POST directly,
  // then fall back onto the PATCH merge lane once the bucket exists.
  it('a bucket marked ABSENT skips the PATCH probe: exactly ONE creation POST, zero PATCH, zero GETs', () => {
    mockFetch();
    markCharBucketServerPresence(CN, 'AasimarTest', false);

    setRuntimeValue('AasimarTest', 'hitPoints', 143, CN);

    const reqs = requests();
    expect(reqs).toHaveLength(1);
    expect(reqs[0].url).toBe(CHAR_URL);
    expect(reqs[0].method).toBe('POST');
    expect(reqs[0].body).toEqual({ value: { hitPoints: 143 } });
  });

  it('the marked-absent creation POST lands merge-lane parity: the NEXT commit PATCHes (presence re-armed by the acknowledged POST)', async () => {
    mockFetch();
    markCharBucketServerPresence(CN, 'AasimarTest', false);

    setRuntimeValue('AasimarTest', 'hitPoints', 143, CN);
    await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
    global.fetch.mockClear();

    setRuntimeValue('AasimarTest', 'gold', 8888, CN);

    const reqs = requests();
    expect(reqs).toHaveLength(1);
    expect(reqs[0].method).toBe('PATCH');
    expect(reqs[0].body).toEqual({ value: { gold: 8888 } });
  });

  it('a bucket marked PRESENT keeps the plain PATCH merge lane (mark never suppresses a live lane)', () => {
    mockFetch();
    markCharBucketServerPresence(CN, 'AasimarTest', true);

    setRuntimeValue('AasimarTest', 'gold', 42, CN);

    const reqs = requests();
    expect(reqs).toHaveLength(1);
    expect(reqs[0].method).toBe('PATCH');
  });
});
