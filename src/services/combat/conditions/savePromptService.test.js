// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// savePromptService lane: this file owns the transport bytes produced by the
// service itself — exact POST/DELETE URLs (campaign encodeURIComponent'd,
// '<family>-<targetName>' and per-promptId keys), exact { value } JSON
// envelopes, DELETEs with no body/headers, fire-and-forget non-propagation,
// the result lanes' POST→ack→DELETE self-sweep ordering, the receipt lanes'
// non-2xx faces (409 false / other error true, neither sweeps — the server's
// first-write-wins claim only exists for the three result prefixes,
// campaigns-changedata.js SAVE_RESULT_KEY_PREFIXES), and the post-POST
// CustomEvent envelopes (flesh-to-stone / prismatic indigo / violet).
// Consumers (CreatureCard, SavePromptModal*,
// useLoggedDiceRollSaves, automation savePrompt.js) all mock this module, so
// they verify CALL-ARGS only; endpoint bytes are here.
// Turn-based canon: the source uses no timers — adjudication prompts wait
// indefinitely and are removed only by explicit clear* calls; the result keys'
// self-sweep is DELETEd event-driven on their own POST response (no timer).
// clearDeathSavePrompt's mirror-gate faces are pinned in
// savePromptService.death-save-evict-mirror.test.js; the CLEARS row here runs
// past the gate via the seeded mirror key.
// Kill-matrix note: the final never-throws sweep doubles as the failed-POST
// lane for ALL chained-delete senders — one macrotask-flushed fetch count of
// exactly one per sender proves no chained DELETE fired for any lane, so no
// per-lane failure test is kept. Verified.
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
 * rows below (same bytes asserted there). */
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

/** Result self-sweep lanes: POST the result, then DELETE the same key ONLY
 * after the POST's ack — never in parallel (a parallel DELETE could let the
 * null echo outrank the value echo on any SSE socket). Every result lane
 * returns a Promise<boolean> adjudication ticket (always true on the 2xx
 * face; the non-2xx faces are pinned in RECEIPT_LANES below); the death-save
 * key is target-wide: a promptId in the payload must NOT leak into the key. */
const RESULT_SELF_SWEEPS = [
  { lane: 'save', send: sendSaveResult, target: 'Goblin', result: { promptId: 'prompt-abc', success: true }, key: 'saveResult-Goblin-prompt-abc' },
  // promptId-less fallback (countercharm/staged results) — bare-target key.
  { lane: 'save bare-target (promptId-less)', send: sendSaveResult, target: 'Goblin', result: { success: true }, key: 'saveResult-Goblin' },
  { lane: 'concentration', send: sendConcentrationResult, target: 'Wizard', result: { promptId: 'prompt-abc', success: false }, key: 'concentrationResult-Wizard-prompt-abc' },
  // promptId-less fallback (staged results) — bare-target key.
  { lane: 'concentration bare-target (promptId-less)', send: sendConcentrationResult, target: 'Wizard', result: { success: true }, key: 'concentrationResult-Wizard' },
  // Target-wide key even when the payload carries a promptId.
  { lane: 'death save (payload promptId never leaks into the key)', send: sendDeathSaveResult, target: 'Fighter', result: { promptId: 'stage-1', success: false }, key: 'deathSaveResult-Fighter' },
];

/** POST families that dispatch a window CustomEvent once the POST resolves. */
const RESULT_EVENTS = [
  { fn: sendFleshToStoneResult, key: 'fleshToStoneResult-Goblin', event: 'flesh-to-stone-result', result: { success: false } },
  { fn: sendPrismaticSprayIndigoResult, key: 'prismaticSprayIndigoResult-Goblin', event: 'prismatic-spray-indigo-result', result: { effect: 'petrified' } },
  { fn: sendPrismaticSprayVioletResult, key: 'prismaticSprayVioletResult-Goblin', event: 'prismatic-spray-violet-result', result: { transported: true } },
];

/** The receipt-returning lanes only (bug-two-tab-simultaneous-roll-race):
 * the server claims the first result POST per promptId in-process (its claim
 * covers exactly these three result-key prefixes) and 409s every later one. */
const RECEIPT_LANES = [
  { lane: 'save', send: sendSaveResult, target: 'Goblin', result: { promptId: 'prompt-abc', success: true } },
  { lane: 'concentration', send: sendConcentrationResult, target: 'Wizard', result: { promptId: 'prompt-abc', success: true } },
  { lane: 'death save', send: sendDeathSaveResult, target: 'Fighter', result: { promptId: 'stage-1', success: false } },
];

/** Every exported entry point (17), for the never-throws sweep. Callers may
 * ignore the return value everywhere: classic senders stay undefined, the
 * three receipt-returning result lanes (save/concentration/death-save) resolve
 * a boolean adjudication ticket instead of rejecting — pinned per-lane above. */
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

  it.each(RESULT_SELF_SWEEPS)(
    '$lane result: posts the exact envelope to $key, then self-sweeps it ONLY after the POST ack',
    async ({ send, target, result, key }) => {
      let resolvePost;
      globalThis.fetch.mockImplementationOnce(() => new Promise((res) => { resolvePost = res; }));

      const ticket = send(CAMPAIGN, target, result);
      await Promise.resolve();
      // No DELETE while the POST is still in flight — the server must publish
      // the value echo before its null-echo can trail it on any SSE socket
      // (double-roll guard order).
      expect(globalThis.fetch).toHaveBeenCalledTimes(1);

      resolvePost({ ok: true, json: () => Promise.resolve({}) });
      await expect(ticket).resolves.toBe(true);
      await vi.waitFor(() => expect(globalThis.fetch).toHaveBeenCalledTimes(2));
      expect(globalThis.fetch.mock.calls[0]).toEqual([url(key), postEnvelope(result)]);
      expect(globalThis.fetch.mock.calls[1]).toEqual([url(key), { method: 'DELETE' }]);
    }
  );

  it.each(RESULT_EVENTS)(
    'posts $key with the exact envelope then dispatches exactly one $event with the full result envelope',
    async ({ fn, key, event, result }) => {
      const details = [];
      const handler = (e) => details.push(e.detail);
      window.addEventListener(event, handler);

      fn(CAMPAIGN, 'Goblin', result);

      await vi.waitFor(() => expect(details).toHaveLength(1));
      expect(globalThis.fetch.mock.calls[0]).toEqual([url(key), postEnvelope(result)]);
      expect(details[0]).toEqual({ campaignName: CAMPAIGN, targetName: 'Goblin', result });

      window.removeEventListener(event, handler);
    }
  );

  it.each(RECEIPT_LANES)(
    "$lane result: a 409 claim resolves false, a validator/infra error resolves true — and NEITHER sweeps (the winner's broadcast must survive)",
    async ({ send, target, result }) => {
      // 409 = the server's first-write-wins claim is already held: false tells
      // the roller to void its roll locally — no log row, no counter write, no
      // result face (pinned in the modal tests).
      globalThis.fetch.mockResolvedValueOnce({ ok: false, status: 409, json: () => Promise.resolve({ staleAdjudication: true }) });
      await expect(send(CAMPAIGN, target, result)).resolves.toBe(false);

      // Any OTHER error face (validator/infra 4xx): nothing was claimed, so the
      // caller keeps its pre-race local-adjudication behavior (true).
      globalThis.fetch.mockResolvedValueOnce({ ok: false, status: 422, json: () => Promise.resolve({ error: 'validator refused' }) });
      await expect(send(CAMPAIGN, target, result)).resolves.toBe(true);

      // Two requests total — neither face chains a hygiene DELETE: the loser
      // never sweeps the WINNER's result key, and a refused write stores
      // nothing to sweep.
      expect(globalThis.fetch).toHaveBeenCalledTimes(2);
    }
  );

  it('never throws to the caller when the network fails (every entry point, fire-and-forget; rejected POSTs skip their chained DELETE)', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    globalThis.fetch.mockRejectedValue(new Error('network fail'));

    // Receipt-returning senders resolve true on transport failure (the modal
    // keeps its pre-race local-adjudication behavior); classic senders stay
    // undefined. Nothing rejects, nothing throws synchronously.
    const settled = await Promise.all(ALL_SENDERS.map((call) => Promise.resolve(call())));
    expect(settled.filter((v) => v !== undefined)).toEqual([true, true, true]);

    // One macrotask flush settles EVERY rejection reaction (the microtask
    // queue drains before the timer callback): exactly one fetch per sender
    // proves no chained DELETE fired for ANY lane's failed POST.
    await new Promise((r) => setTimeout(r, 0));
    expect(globalThis.fetch).toHaveBeenCalledTimes(ALL_SENDERS.length);
    expect(errSpy).toHaveBeenCalledTimes(ALL_SENDERS.length);
  });
});