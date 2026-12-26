// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-10
// askAiNarrate's fetch-abort budget (backlog 2026-12-08 run BU) — the client
// half of the two-sided narration timeout law: the abort fires at the SHARED
// narrationTimeoutMs(aiConfig) budget, never at the retired blind 4000 ms
// constant. The pure formula is pinned in narrationTimeout.test.js; this file
// proves askAiNarrate WIRES it into a real fetch abort. jsdom fake timers
// drive the clock; fetch is stubbed to reject with an AbortError when its
// signal aborts (the real-fetch behavior the catch branch reads).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { askAiNarrate } from './aiClient.js';
import { NARRATION_TIMEOUT_MS } from './narrationTimeout.js';

// Captures the signal of the last stubbed fetch so tests read `aborted` directly.
let lastSignal;

function narrateArgs(aiConfig) {
    return { campaignName: 'test-campaign', event: { type: 'round', round: 1 }, aiConfig };
}

function stubAbortableFetch() {
    global.fetch = vi.fn((_url, opts) => {
        lastSignal = opts.signal;
        return new Promise((_, reject) => {
            opts.signal.addEventListener('abort', () => {
                reject(Object.assign(new Error('The operation was aborted.'), { name: 'AbortError' }));
            });
        });
    });
}

describe('askAiNarrate — derived abort budget', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        lastSignal = null;
        stubAbortableFetch();
    });
    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    it('aborts at the campaign timeoutMs budget, not at the retired blind 4000', async () => {
        const pending = askAiNarrate(narrateArgs({ timeoutMs: 8000 }));
        await vi.advanceTimersByTimeAsync(8000 - 1);
        expect(lastSignal.aborted).toBe(false); // a 4000 ms default would have fired here
        await vi.advanceTimersByTimeAsync(1);
        expect(lastSignal.aborted).toBe(true);
        expect(await pending).toEqual({ ok: false, code: 'AI_ERROR', error: 'narration timed out' });
    });

    it.each([
        ['an unconfigured campaign rides the shared cap (a cold model answers past 4 s)', undefined],
        ['a configured budget over the cap aborts at the cap (client never outwaits the server bound)', { timeoutMs: 30_000 }],
    ])('%s', async (_label, aiConfig) => {
        const pending = askAiNarrate(narrateArgs(aiConfig));
        await vi.advanceTimersByTimeAsync(NARRATION_TIMEOUT_MS - 1);
        expect(lastSignal.aborted).toBe(false);
        await vi.advanceTimersByTimeAsync(1);
        expect(lastSignal.aborted).toBe(true);
        expect((await pending).code).toBe('AI_ERROR');
    });

    it('a resolved answer clears the timer — no abort fires later', async () => {
        global.fetch.mockImplementation((_url, opts) => {
            lastSignal = opts.signal;
            return Promise.resolve({ ok: true, json: async () => ({ ok: true, text: 'A line.' }) });
        });
        const result = await askAiNarrate(narrateArgs({ timeoutMs: 8000 }));
        expect(result).toEqual({ ok: true, text: 'A line.' });
        // The timeout is CLEARED on the settled path — no timer outlives it.
        expect(vi.getTimerCount()).toBe(0);
        await vi.advanceTimersByTimeAsync(60_000); // the budget is long gone
        expect(lastSignal.aborted).toBe(false);
    });
});
