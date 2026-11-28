// @maintained-by-ai 2026-11-28
// savePromptService lane: this file owns the transport bytes produced by the
// service itself — exact POST/DELETE URLs (campaign encodeURIComponent'd,
// '<family>-<targetName>' and per-promptId keys), exact { value } JSON
// envelopes, DELETEs with no body/headers, fire-and-forget non-propagation,
// and the post-POST CustomEvent envelopes (flesh-to-stone / prismatic indigo
// / violet). Consumers (CreatureCard, SavePromptModal*, useLoggedDiceRollSaves,
// automation savePrompt.js) all mock this module, so they verify CALL-ARGS
// only (e.g. createRollConditionSaveHandler #1004 pins call-args through a
// mock; buildConditionPopup envelope is @#1004). Endpoint bytes are here.
// Turn-based canon: the source uses no timers — adjudication prompts wait
// indefinitely and are removed only by explicit clear* calls; the exception-
// shaped lane is the result keys' self-sweep (save 2026-11-03 + concentration
// 2026-10-29-Z + death-save backlog death-save-result-key-never-deleted),
// DELETEd event-driven on their own POST response (no timer).
// Kill-matrix notes: the final sweep row (fetch rejects for every sender)
// doubles as the failed-POST lane for ALL chained-delete senders — one fetch
// per sender proves no chained DELETE fired — so only the save lane keeps a
// dedicated per-lane failure test for localization. clearDeathSavePrompt's
// mirror-gate faces are pinned in
// savePromptService.death-save-evict-mirror.test.js; rows here run past the
// gate via the seeded mirror key. Verified.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import { getStore } from '../../../hooks/runtime/useRuntimeState.js';
import {
  sendSavePrompt,
  sendSaveResult,
  clearSavePrompt,
  clearSaveResult,
  sendDeathSavePrompt,
  clearDeathSavePrompt,
  sendDeathSaveResult,
  clearDeathSaveResult,
  sendConcentrationPrompt,
  sendConcentrationResult,
  clearConcentrationPrompt,
  clearConcentrationResult,
  sendFleshToStonePrompt,
  clearFleshToStonePrompt,
  sendFleshToStoneResult,
  sendPrismaticSprayIndigoResult,
  sendPrismaticSprayVioletResult,
} from './savePromptService.js';

// Campaign name with space/#/& exercised in EVERY row — pins the
// encodeURIComponent output at each URL without a separate encode test.
const CAMPAIGN = 'Campaign #1';
const ENCODED_CAMPAIGN = 'Campaign%20%231';
const url = (key) => `/api/campaigns/${ENCODED_CAMPAIGN}/${key}`;
const postEnvelope = (value) => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ value }),
});

/** POST families: prompts take (campaign, promptData). One row per distinct
 * key branch of each prompt-key helper. */
const PROMPT_POSTS = [
  { fn: sendSavePrompt, key: 'savePrompt-Goblin', data: { targetName: 'Goblin', dc: 13 } },
  // Per-promptId key (save-prompt queue orphan fix 2026-11-03): each save
  // gets its own key so a drained queue never DELETEs the same key twice.
  { fn: sendSavePrompt, key: 'savePrompt-Goblin-prompt-abc', data: { targetName: 'Goblin', promptId: 'prompt-abc' } },
  { fn: sendDeathSavePrompt, key: 'deathSavePrompt-Fighter', data: { targetName: 'Fighter' } },
  // Per-promptId key (multi-hit collapse fix): each damage event's prompt
  // lives under its own key so answering one never DELETEs another's.
  { fn: sendConcentrationPrompt, key: 'concentrationPrompt-Wizard-prompt-abc', data: { targetName: 'Wizard', promptId: 'prompt-abc' } },
  // promptId-less fallback branch — live writers: staged/admin saves.
  { fn: sendConcentrationPrompt, key: 'concentrationPrompt-Wizard', data: { targetName: 'Wizard' } },
  { fn: sendFleshToStonePrompt, key: 'fleshToStonePrompt-Goblin', data: { targetName: 'Goblin', dc: 15, casterName: 'Wizard' } },
];

/** DELETE families: clears take (campaign, ...args). `args` is the exact
 * call; `key` is the byte the URL must end with. bare-target rows for
 * clearSaveResult/clearConcentrationResult live in the result-lane fallback
 * tests below (same bytes asserted there). */
const CLEARS = [
  // Clear takes the arrival key verbatim ('<Target>-<promptId>') so a drained
  // queue never re-DELETEs a swept sibling key (no 404 orphan call).
  { fn: clearSavePrompt, key: 'savePrompt-Goblin-prompt-abc', args: ['Goblin-prompt-abc'] },
  { fn: clearDeathSavePrompt, key: 'deathSavePrompt-Fighter', args: ['Fighter'] },
  { fn: clearDeathSaveResult, key: 'deathSaveResult-Fighter', args: ['Fighter'] },
  { fn: clearConcentrationPrompt, key: 'concentrationPrompt-Wizard', args: ['Wizard'] },
  // promptId arg so sibling multi-hit prompts survive.
  { fn: clearConcentrationPrompt, key: 'concentrationPrompt-Wizard-prompt-abc', args: ['Wizard', 'prompt-abc'] },
  { fn: clearFleshToStonePrompt, key: 'fleshToStonePrompt-Goblin', args: ['Goblin'] },
];

/** POST families that dispatch a window CustomEvent once the POST resolves. */
const RESULT_EVENTS = [
  { fn: sendFleshToStoneResult, key: 'fleshToStoneResult-Goblin', event: 'flesh-to-stone-result', result: { success: false } },
  { fn: sendPrismaticSprayIndigoResult, key: 'prismaticSprayIndigoResult-Goblin', event: 'prismatic-spray-indigo-result', result: { effect: 'petrified' } },
  { fn: sendPrismaticSprayVioletResult, key: 'prismaticSprayVioletResult-Goblin', event: 'prismatic-spray-violet-result', result: { transported: true } },
];

/** Every exported entry point (17), for the fire-and-forget sweep. */
const ALL_SENDERS = [
  () => sendSavePrompt(CAMPAIGN, { targetName: 'Goblin', promptId: 'prompt-abc' }),
  () => sendSaveResult(CAMPAIGN, 'Goblin', { promptId: 'prompt-abc', success: true }),
  () => clearSavePrompt(CAMPAIGN, 'Goblin-prompt-abc'),
  () => clearSaveResult(CAMPAIGN, 'Goblin'),
  () => sendDeathSavePrompt(CAMPAIGN, { targetName: 'Fighter' }),
  () => clearDeathSavePrompt(CAMPAIGN, 'Fighter'),
  () => sendDeathSaveResult(CAMPAIGN, 'Fighter', { success: false }),
  () => clearDeathSaveResult(CAMPAIGN, 'Fighter'),
  () => sendConcentrationPrompt(CAMPAIGN, { targetName: 'Wizard', promptId: 'prompt-abc' }),
  () => sendConcentrationResult(CAMPAIGN, 'Wizard', { promptId: 'prompt-abc', success: true }),
  () => clearConcentrationPrompt(CAMPAIGN, 'Wizard'),
  () => clearConcentrationResult(CAMPAIGN, 'Wizard', 'prompt-abc'),
  () => sendFleshToStonePrompt(CAMPAIGN, { targetName: 'Goblin', dc: 15 }),
  () => clearFleshToStonePrompt(CAMPAIGN, 'Goblin'),
  () => sendFleshToStoneResult(CAMPAIGN, 'Goblin', { success: false }),
  () => sendPrismaticSprayIndigoResult(CAMPAIGN, 'Goblin', { effect: 'stunned' }),
  () => sendPrismaticSprayVioletResult(CAMPAIGN, 'Goblin', { transported: true }),
];

describe('savePromptService', () => {
  beforeEach(() => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: true, json: () => Promise.resolve({}) });
    // clearDeathSavePrompt is mirror-gated (backlog 2026-11-14): seed the
    // prompt key into the campaign mirror so the transport rows below exercise
    // the DELETE as if the prompt lane had materialized the key. The gate's
    // own faces are pinned in savePromptService.death-save-evict-mirror.test.js.
    getStore('campaign').set('deathSavePrompt-Fighter', { promptId: 'seed', targetName: 'Fighter' });
  });

  afterEach(() => {
    getStore('campaign').delete('deathSavePrompt-Fighter');
    vi.restoreAllMocks();
  });

  it.each(PROMPT_POSTS)(
    'posts $key with the exact prompt envelope',
    ({ fn, key, data }) => {
      fn(CAMPAIGN, data);

      expect(globalThis.fetch).toHaveBeenCalledWith(url(key), postEnvelope(data));
    }
  );

  it.each(CLEARS)(
    'deletes $key with no body and no headers',
    ({ fn, key, args }) => {
      fn(CAMPAIGN, ...args);

      expect(globalThis.fetch).toHaveBeenCalledTimes(1);
      const [deleteUrl, init] = globalThis.fetch.mock.calls[0];
      expect(deleteUrl).toBe(url(key));
      expect(init).toEqual({ method: 'DELETE' });
    }
  );

  describe('save result hygiene lane (backlog 2026-11-03 save-prompt-queue-dismiss-orphan)', () => {
    it('posts the result to its own promptId-scoped key, then self-sweeps it after the POST ack', async () => {
      let resolvePost;
      globalThis.fetch.mockImplementationOnce(() => new Promise((res) => { resolvePost = res; }));

      const result = { promptId: 'prompt-abc', success: true };
      sendSaveResult(CAMPAIGN, 'Goblin', result);
      await Promise.resolve();
      // No DELETE while the POST is still in flight — the value echo must
      // lead the null echo on every SSE socket (double-roll guard order).
      expect(globalThis.fetch).toHaveBeenCalledTimes(1);

      resolvePost({ ok: true, json: () => Promise.resolve({}) });
      await vi.waitFor(() => expect(globalThis.fetch).toHaveBeenCalledTimes(2));
      expect(globalThis.fetch.mock.calls[0]).toEqual([
        url('saveResult-Goblin-prompt-abc'),
        postEnvelope(result),
      ]);
      // Chained clearSaveResult(campaign, target, promptId) — exact bytes.
      expect(globalThis.fetch.mock.calls[1]).toEqual([
        url('saveResult-Goblin-prompt-abc'),
        { method: 'DELETE' },
      ]);
    });

    it('falls back to the bare-target key for promptId-less (countercharm/staged) results', async () => {
      const result = { success: true };
      sendSaveResult(CAMPAIGN, 'Goblin', result);
      await vi.waitFor(() => expect(globalThis.fetch).toHaveBeenCalledTimes(2));
      expect(globalThis.fetch.mock.calls[0]).toEqual([
        url('saveResult-Goblin'),
        postEnvelope(result),
      ]);
      expect(globalThis.fetch.mock.calls[1]).toEqual([
        url('saveResult-Goblin'),
        { method: 'DELETE' },
      ]);
    });

    it('never deletes a result key when the POST fails (nothing was written)', async () => {
      globalThis.fetch.mockRejectedValueOnce(new Error('network fail'));

      sendSaveResult(CAMPAIGN, 'Goblin', { promptId: 'prompt-abc', success: true });
      await new Promise((r) => setTimeout(r, 0));
      expect(globalThis.fetch).toHaveBeenCalledTimes(1);
    });
  });

  describe('concentration result hygiene lane (backlog 2026-10-29-Z)', () => {
    it('posts the result to its own promptId-scoped key and self-sweeps after the POST ack (sibling multi-hit results never collide)', async () => {
      let resolvePost;
      globalThis.fetch.mockImplementationOnce(() => new Promise((res) => { resolvePost = res; }));

      const result = { promptId: 'prompt-abc', success: false };
      sendConcentrationResult(CAMPAIGN, 'Wizard', result);
      await Promise.resolve();
      // No DELETE while the POST is still in flight — the server must publish
      // the value echo before its null-echo can trail it on any SSE socket.
      expect(globalThis.fetch).toHaveBeenCalledTimes(1);

      resolvePost({ ok: true, json: () => Promise.resolve({}) });
      await vi.waitFor(() => expect(globalThis.fetch).toHaveBeenCalledTimes(2));
      expect(globalThis.fetch.mock.calls[0]).toEqual([
        url('concentrationResult-Wizard-prompt-abc'),
        postEnvelope(result),
      ]);
      expect(globalThis.fetch.mock.calls[1]).toEqual([
        url('concentrationResult-Wizard-prompt-abc'),
        { method: 'DELETE' },
      ]);
    });

    it('falls back to the bare-target key for promptId-less (staged) results', async () => {
      const result = { success: true };
      sendConcentrationResult(CAMPAIGN, 'Wizard', result);
      await vi.waitFor(() => expect(globalThis.fetch).toHaveBeenCalledTimes(2));
      expect(globalThis.fetch.mock.calls[0]).toEqual([
        url('concentrationResult-Wizard'),
        postEnvelope(result),
      ]);
      expect(globalThis.fetch.mock.calls[1]).toEqual([
        url('concentrationResult-Wizard'),
        { method: 'DELETE' },
      ]);
    });
  });

  describe('death-save result hygiene lane (backlog death-save-result-key-never-deleted)', () => {
    // Target-wide key: unlike the save/concentration lanes, a promptId in the
    // result payload must NOT leak into the key (pinned by the row's payload).
    it('posts the result to the bare-target key and self-sweeps after the POST ack', async () => {
      let resolvePost;
      globalThis.fetch.mockImplementationOnce(() => new Promise((res) => { resolvePost = res; }));

      const result = { promptId: 'stage-1', success: false };
      sendDeathSaveResult(CAMPAIGN, 'Fighter', result);
      await Promise.resolve();
      // No DELETE while the POST is still in flight — the server must publish
      // the value echo before its null-echo can trail it on any SSE socket.
      expect(globalThis.fetch).toHaveBeenCalledTimes(1);

      resolvePost({ ok: true, json: () => Promise.resolve({}) });
      await vi.waitFor(() => expect(globalThis.fetch).toHaveBeenCalledTimes(2));
      expect(globalThis.fetch.mock.calls[0]).toEqual([
        url('deathSaveResult-Fighter'),
        postEnvelope(result),
      ]);
      expect(globalThis.fetch.mock.calls[1]).toEqual([
        url('deathSaveResult-Fighter'),
        { method: 'DELETE' },
      ]);
    });
  });

  it.each(RESULT_EVENTS)(
    'posts $key then dispatches exactly one $event with the full result envelope',
    async ({ fn, key, event, result }) => {
      const details = [];
      const handler = (e) => details.push(e.detail);
      window.addEventListener(event, handler);

      fn(CAMPAIGN, 'Goblin', result);

      await vi.waitFor(() => expect(details).toHaveLength(1));
      expect(globalThis.fetch.mock.calls[0][0]).toBe(url(key));
      expect(details[0]).toEqual({ campaignName: CAMPAIGN, targetName: 'Goblin', result });

      window.removeEventListener(event, handler);
    }
  );

  it('never throws to the caller when the network fails (every entry point, fire-and-forget; rejected POSTs skip their chained DELETE)', async () => {
    globalThis.fetch.mockRejectedValue(new Error('network fail'));

    ALL_SENDERS.forEach((call) => expect(call()).toBeUndefined());

    await vi.waitFor(() => expect(globalThis.fetch).toHaveBeenCalledTimes(ALL_SENDERS.length));
  });
});
