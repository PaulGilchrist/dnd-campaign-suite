// bug-symbol-second-glyph-arm-silently-dropped — the NAMED-RECORDS STRUCTURAL
// write lanes of the char-bucket PATCH writer (patchCharacterBucket). The
// server's by-name merge doctrine (campaigns-changedata.js mergePatchFields,
// pinned-correct) skips a patch record with no stored match and keeps stored
// records the patch omits — so two structural shapes were silently lost behind
// a 200: ADDITIONS behind a standing record (`skipped:[name]` receipt ignored
// by the lane — the second Symbol glyph never existed) and REMOVALS (the
// one-of-many dispel: the omitted stored record survived, no receipt field
// named it). The healed lane:
//  - reads the PATCH receipt's `skipped` and re-ships the writer's intended
//    bytes as the whole-mirror POST (the structural lane) — BOTH records land;
//  - detects a removal from the PRIOR mirror (a named-records array omitting
//    a name the mirror held) and rides the whole-mirror POST directly;
//  - resolves the FINAL write response as the writer-facing receipt so log
//    claimers (symbolHandler) can gate on a confirmed landing; a swallowed
//    transport failure resolves undefined (refusal signal), never a false one.
// Unchanged faces pinned here too: pure refreshes and empty-array (last-
// record) removals stay ONE PATCH, scalar/plain-array writes stay ONE PATCH,
// and an unreadable receipt body means "no verdict" (no fallback).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  clearRuntimeState,
  getAllStoreKeys,
  getRuntimeValue,
  listeners,
  replaceRuntimeObject,
  setRuntimeBatch,
  setRuntimeValue,
} from './useRuntimeState.js';

// A campaign name of this file's OWN: the module-level presence/census maps
// persist within the file, and these tests ride the classic probe lane
// (UNDEFINED presence ⇒ PATCH as usual) — no marking ever happens here.
const CN = 'structural-records-campaign';
const CHAR = 'Wizard1';
const CHAR_URL = `/api/campaigns/${CN}/Wizard1`;

const PAIN = { name: 'Symbol (Pain)', effect: 'symbol', glyph: 'pain' };
const FEAR = { name: 'Symbol (Fear)', effect: 'symbol', glyph: 'fear' };

function clearAll() {
  for (const key of getAllStoreKeys()) clearRuntimeState(key);
  listeners.clear();
}

// A receipt-capable 200 — the real PATCH lane's body shape (the lane reads
// `skipped` off the clone; the caller may still inspect the original).
function patchReceipt({ applied = 0, appliedFields = 1, skipped = [] } = {}) {
  const body = { message: 'Data patched successfully', applied, appliedFields, skipped, staleArmDropped: [] };
  return {
    ok: true,
    status: 200,
    clone: () => ({ json: async () => body }),
    json: async () => body,
  };
}

function postReceipt() {
  return { ok: true, status: 200, json: async () => ({ message: 'Data saved successfully' }) };
}

function mockFetch(response) {
  vi.spyOn(global, 'fetch').mockResolvedValue(response || patchReceipt());
  global.fetch.mockClear();
}

function requests() {
  return global.fetch.mock.calls.map(([url, init]) => ({
    url,
    method: init?.method,
    body: init?.body ? JSON.parse(init.body) : undefined,
  }));
}

describe('useRuntimeState — named-records structural writes (bug-symbol-second-glyph-arm-silently-dropped)', () => {
  beforeEach(() => {
    clearAll();
  });

  it('a second-glyph arm behind a standing record: the skipped receipt re-ships the whole mirror — BOTH records land', async () => {
    mockFetch();
    // First arm: the stored side holds no named records yet → wholesale
    // REPLACE → clean 200, one request (the path that always worked).
    setRuntimeValue(CHAR, 'activeBuffs', [PAIN], CN);
    await vi.waitFor(() => expect(requests()).toHaveLength(1));
    global.fetch.mockClear();

    // Second arm (THE BUG): the writer ships [Pain, Fear]; the server's by-name
    // merge skips Fear (no stored match) — the 200 receipt says so. The lane
    // must re-ship the intended bytes as the whole-mirror POST.
    global.fetch.mockResolvedValueOnce(patchReceipt({ applied: 1, appliedFields: 1, skipped: ['Symbol (Fear)'] }));
    global.fetch.mockResolvedValueOnce(postReceipt());

    const receipt = await setRuntimeValue(CHAR, 'activeBuffs', [PAIN, FEAR], CN);

    const reqs = requests();
    expect(reqs).toHaveLength(2);
    expect(reqs[0].method).toBe('PATCH');
    expect(reqs[0].body).toEqual({ value: { activeBuffs: [PAIN, FEAR] } });
    // The structural fallback: the whole mirror carrying BOTH records — the
    // intended bytes the lying-200 lane used to drop.
    expect(reqs[1].method).toBe('POST');
    expect(reqs[1].url).toBe(CHAR_URL);
    expect(reqs[1].body.value.activeBuffs).toEqual([PAIN, FEAR]);
    // The writer-facing receipt resolves the FINAL (landing) response —
    // symbolHandler's honest-log gate keys off this.
    expect(receipt).toBeTruthy();
    expect(receipt.ok).toBe(true);
  });

  it('the skipped fallback re-ships the WRITER\'S intended slice even when the merged-bucket echo clobbered the mirror first (the bug file\'s race)', async () => {
    mockFetch();
    setRuntimeValue(CHAR, 'activeBuffs', [PAIN], CN);
    await vi.waitFor(() => expect(requests()).toHaveLength(1));
    global.fetch.mockClear();

    // The server can publish the skipped PATCH's merged-bucket echo BEFORE the
    // HTTP response resolves — the app's adoption (replaceRenderTarget) then
    // replaces the mirror's key with the merge verdict, which carries the
    // bucket WITHOUT the skipped record (the optimistic [Pain, Fear] becomes
    // [Pain] inside the async gap). The fallback must still re-ship the
    // writer's intended slice — the `changed` override, not the clobbered
    // mirror (live-witnessed 2026-12-30: the bare-mirror fallback re-shipped
    // [Pain] and Fear was lost a second time).
    global.fetch.mockImplementationOnce(async () => {
      replaceRuntimeObject(CHAR, { activeBuffs: [PAIN] });
      return patchReceipt({ applied: 1, appliedFields: 1, skipped: ['Symbol (Fear)'] });
    });
    global.fetch.mockImplementationOnce(async () => postReceipt());

    await setRuntimeValue(CHAR, 'activeBuffs', [PAIN, FEAR], CN);

    const reqs = requests();
    expect(reqs).toHaveLength(2);
    expect(reqs[1].method).toBe('POST');
    // THE OVERRIDE: the writer's intended slice rides the fallback even though
    // the mirror was clobbered to [Pain] by the echo adoption.
    expect(reqs[1].body.value.activeBuffs).toEqual([PAIN, FEAR]);
    // …and the clobbered mirror is what it was: the adoption happened.
    expect(getRuntimeValue(CHAR, 'activeBuffs')).toEqual([PAIN]);
  });

  it('a one-of-many removal rides the whole-mirror POST directly — zero PATCH (the by-name merge keeps omitted records)', async () => {
    mockFetch();
    setRuntimeValue(CHAR, 'activeBuffs', [PAIN, FEAR], CN);
    await vi.waitFor(() => expect(requests()).toHaveLength(1));
    global.fetch.mockClear();
    global.fetch.mockResolvedValueOnce(postReceipt());

    // The dispel shape (updateSymbolRecord __remove): the mirror-held Fear is
    // omitted from the new list. The PATCH merge would keep stored Fear
    // untouched — the lane must NOT try it; the mirror POST lands [Pain].
    const receipt = await setRuntimeValue(CHAR, 'activeBuffs', [PAIN], CN);

    const reqs = requests();
    expect(reqs).toHaveLength(1);
    expect(reqs[0].method).toBe('POST');
    expect(reqs[0].url).toBe(CHAR_URL);
    expect(reqs[0].body.value.activeBuffs).toEqual([PAIN]);
    expect(receipt.ok).toBe(true);
    expect(getRuntimeValue(CHAR, 'activeBuffs')).toEqual([PAIN]);
  });

  it('a pure refresh (same names, changed fields) stays a single PATCH — the by-name merge is correct semantics there', async () => {
    mockFetch();
    setRuntimeValue(CHAR, 'activeBuffs', [PAIN, FEAR], CN);
    await vi.waitFor(() => expect(requests()).toHaveLength(1));
    global.fetch.mockClear();

    const refreshedPain = { ...PAIN, phase: 'active', activeRound: 2 };
    const receipt = await setRuntimeValue(CHAR, 'activeBuffs', [refreshedPain, FEAR], CN);

    const reqs = requests();
    expect(reqs).toHaveLength(1);
    expect(reqs[0].method).toBe('PATCH');
    expect(reqs[0].body).toEqual({ value: { activeBuffs: [refreshedPain, FEAR] } });
    expect(receipt.ok).toBe(true);
  });

  it('a last-record removal (empty array — not named records) stays a single PATCH: the server REPLACEs wholesale', async () => {
    mockFetch();
    setRuntimeValue(CHAR, 'activeBuffs', [PAIN], CN);
    await vi.waitFor(() => expect(requests()).toHaveLength(1));
    global.fetch.mockClear();

    await setRuntimeValue(CHAR, 'activeBuffs', [], CN);

    const reqs = requests();
    expect(reqs).toHaveLength(1);
    expect(reqs[0].method).toBe('PATCH');
    expect(reqs[0].body).toEqual({ value: { activeBuffs: [] } });
  });

  it('a batch removal is detected the same way (the prior-mirror capture covers multi-key commits)', async () => {
    mockFetch();
    setRuntimeValue(CHAR, 'activeBuffs', [PAIN, FEAR], CN);
    await vi.waitFor(() => expect(requests()).toHaveLength(1));
    global.fetch.mockClear();
    global.fetch.mockResolvedValueOnce(postReceipt());

    await setRuntimeBatch(CHAR, { activeBuffs: [PAIN], gold: 5 }, CN);

    const reqs = requests();
    expect(reqs).toHaveLength(1);
    expect(reqs[0].method).toBe('POST');
    expect(reqs[0].body.value.activeBuffs).toEqual([PAIN]);
    expect(reqs[0].body.value.gold).toBe(5);
  });

  it('scalar and plain-array writes are untouched: ONE PATCH each, no receipt fallback', async () => {
    mockFetch();
    setRuntimeValue(CHAR, 'gold', 25, CN);
    await vi.waitFor(() => expect(requests()).toHaveLength(1));
    global.fetch.mockClear();

    await setRuntimeValue(CHAR, 'hitPoints', 143, CN);
    await setRuntimeBatch(CHAR, { deathSaves: [false, false, false] }, CN);

    const reqs = requests();
    expect(reqs).toHaveLength(2);
    expect(reqs[0]).toMatchObject({ method: 'PATCH', body: { value: { hitPoints: 143 } } });
    expect(reqs[1]).toMatchObject({ method: 'PATCH', body: { value: { deathSaves: [false, false, false] } } });
  });

  it('an unreadable receipt body means "no verdict" — the write stands as PATCHed (no fallback POST)', async () => {
    // A bare response (mocked/non-JSON bodies — the charBucketWrites mock
    // shape): no clone/json to read, so the lane must not invent a fallback.
    mockFetch({ ok: true, status: 200 });
    setRuntimeValue(CHAR, 'gold', 1, CN);
    await vi.waitFor(() => expect(requests()).toHaveLength(1));
    global.fetch.mockClear();

    const receipt = await setRuntimeValue(CHAR, 'hitPoints', 5, CN);

    const reqs = requests();
    expect(reqs).toHaveLength(1);
    expect(reqs[0].method).toBe('PATCH');
    expect(receipt.ok).toBe(true);
  });

  it('a structural fallback whose POST fails transport resolves undefined — the refusal signal, never a false landing', async () => {
    mockFetch();
    setRuntimeValue(CHAR, 'activeBuffs', [PAIN], CN);
    await vi.waitFor(() => expect(requests()).toHaveLength(1));
    global.fetch.mockClear();

    global.fetch.mockResolvedValueOnce(patchReceipt({ applied: 1, skipped: ['Symbol (Fear)'] }));
    global.fetch.mockRejectedValueOnce(new Error('network down'));
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const receipt = await setRuntimeValue(CHAR, 'activeBuffs', [PAIN, FEAR], CN);

    expect(receipt).toBeUndefined();
    expect(errorSpy).toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it('the writer-facing receipt resolves the PATCH response itself (the campaign-key lane already did)', async () => {
    mockFetch();
    const receipt = await setRuntimeValue(CHAR, 'hitPoints', 10, CN);
    expect(receipt.ok).toBe(true);
    expect(receipt.status).toBe(200);
  });
});