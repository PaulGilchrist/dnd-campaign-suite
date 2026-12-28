// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 13:50:48
// clearDeathSavePrompt mirror gate + response-leg eviction (backlog
// 2026-11-14 death-save-prompt-evict-404-noise): the recovery clear-leg used
// to DELETE unconditionally, so a transient HP-0 that never armed a prompt
// (external full-store POST, sheet-editor drop) probed a never-created key —
// the wildcard route's honest 404 (campaigns-changedata.js) surfaced as
// console noise. The gate reads the synced runtime-store mirror, which
// materializes the key on exactly two lanes: the campaign-select seed
// ('campaign' store) and the live change-echo bucket (character-style store
// named after the full key). Absent on BOTH ⇒ zero fetch; present on EITHER
// ⇒ the DELETE proceeds. The response leg then EVICTS both lanes on any
// server-confirmed answer (2xx removed / 404 never there), so the
// double-sweep face — the ghost bucket surviving a real arm+resolve because
// the null-echo lane drops non-campaign-key clears — fires its DELETEs at
// most once per client. Refused/network answers keep the mirror (retry, never
// a silent miss); sendDeathSavePrompt itself is never gated. Transport bytes
// (exact URLs/envelopes, the lane's console.error leg) are owned by
// savePromptService.test.js — this file pins the gate and the eviction.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import {
  sendDeathSavePrompt,
  clearDeathSavePrompt,
} from './savePromptService.js';
import {
  getAllStoreKeys,
  getStore,
  hasRuntimeValue,
  setRuntimeObject,
  clearRuntimeState,
} from '../../../hooks/runtime/useRuntimeState.js';

const CAMPAIGN = 'test-campaign';
const TARGET = 'MirrorGatePaladin';
const KEY = `deathSavePrompt-${TARGET}`;

const clearFetchCalls = () =>
  globalThis.fetch.mock.calls.filter(([, init]) => init?.method === 'DELETE');

describe('death-save prompt — mirror-existence gate + response-leg eviction', () => {
  beforeEach(() => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: true, json: () => Promise.resolve({}) });
    // Both mirror lanes start empty (never-created key).
    getStore('campaign').delete(KEY);
    clearRuntimeState(KEY);
  });

  afterEach(() => {
    getStore('campaign').delete(KEY);
    clearRuntimeState(KEY);
    vi.restoreAllMocks();
  });

  it('issues NO fetch when the key is absent from both mirror lanes (never-created prompt stays un-probed)', () => {
    clearDeathSavePrompt(CAMPAIGN, TARGET);

    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it.each([
    {
      lane: 'campaign-select seed lane',
      seed: () => getStore('campaign').set(KEY, { promptId: 'seeded', targetName: TARGET }),
    },
    {
      // Mirrors App.jsx applyStoreUpdate: the object echo lands as a
      // character-style bucket replace (memory-only, skipSync).
      lane: 'live value-echo bucket',
      seed: () => setRuntimeObject(KEY, { promptId: 'echoed', targetName: TARGET }, CAMPAIGN, true),
    },
  ])('issues exactly one DELETE when the $lane holds the key', ({ seed }) => {
    seed();

    clearDeathSavePrompt(CAMPAIGN, TARGET);

    // Gate-pass on EITHER lane issues the DELETE; its exact URL/method bytes
    // are pinned by savePromptService.test.js's CLEARS row.
    expect(clearFetchCalls()).toHaveLength(1);
  });

  it('sendDeathSavePrompt POSTs with an empty mirror — the gate guards clear-legs only, never arming', () => {
    sendDeathSavePrompt(CAMPAIGN, { promptId: 'real-arm', targetName: TARGET });

    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
    expect(globalThis.fetch.mock.calls[0][1].method).toBe('POST');
  });

  it.each([
    { answer: 'a confirmed DELETE (2xx removed)', response: { ok: true } },
    { answer: 'an honest 404 (cross-tab survivor: the key was already gone)', response: { ok: false, status: 404 } },
  ])('evicts BOTH mirror lanes on $answer — a later clear-leg sends nothing', async ({ response }) => {
    // The double-sweep face (backlog LC 2026-11-14): the resolve trio's prompt
    // DELETE succeeds but its null echo is dropped for non-campaign keys, so
    // the ghost bucket used to survive and EVERY later clear-leg (sheet roll
    // press, GM-card revive) re-DELETEd the dead key → one honest 404 each.
    globalThis.fetch.mockResolvedValueOnce(response);
    // Both lanes hold the key: campaign-select seed + live echo bucket.
    getStore('campaign').set(KEY, { promptId: 'armed', targetName: TARGET });
    setRuntimeObject(KEY, { promptId: 'armed', targetName: TARGET }, CAMPAIGN, true);

    clearDeathSavePrompt(CAMPAIGN, TARGET); // resolve leg — DELETE proceeds
    expect(clearFetchCalls()).toHaveLength(1);

    await vi.waitFor(() => {
      expect(hasRuntimeValue('campaign', KEY)).toBe(false); // seed lane evicted
      expect(getAllStoreKeys()).not.toContain(KEY);          // ghost bucket evicted
    });

    clearDeathSavePrompt(CAMPAIGN, TARGET); // later leg — mirror-absent gate
    expect(clearFetchCalls()).toHaveLength(1); // still exactly one request
  });

  it.each([
    { answer: 'a refused (403) answer', respond: () => globalThis.fetch.mockResolvedValueOnce({ ok: false, status: 403 }) },
    { answer: 'a transport failure (network rejection)', respond: () => globalThis.fetch.mockRejectedValueOnce(new Error('offline')) },
  ])('keeps the mirror on $answer — a genuinely pending evict is retried, never silently skipped', async ({ respond }) => {
    // The lane's console.error leg is pinned by savePromptService.test.js's
    // never-throws sweep — spy here only to keep the run noise-free.
    vi.spyOn(console, 'error').mockImplementation(() => {});
    respond();
    setRuntimeObject(KEY, { promptId: 'pending', targetName: TARGET }, CAMPAIGN, true);

    clearDeathSavePrompt(CAMPAIGN, TARGET);
    // One macrotask flush settles the (non-evicting) response leg — the
    // microtask queue drains before the timer callback (sibling transport
    // file's documented flush).
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(getAllStoreKeys()).toContain(KEY); // not an absence answer — mirror stays
    clearDeathSavePrompt(CAMPAIGN, TARGET); // retried until the server confirms
    expect(clearFetchCalls()).toHaveLength(2);
  });
});