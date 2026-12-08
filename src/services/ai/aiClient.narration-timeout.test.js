// askAiNarrate's fetch-abort budget (backlog 2026-12-08 run BU) — the client
// half of the two-sided narration timeout law: the abort fires at the
// SHARED narrationTimeoutMs(aiConfig) budget, never at the retired blind
// 4000 ms constant. jsdom fake timers drive the clock; fetch is stubbed to
// reject with an AbortError when its signal aborts (the real-fetch behavior
// the catch branch reads).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { askAiNarrate } from './aiClient.js';
import { NARRATION_TIMEOUT_MS } from './narrationTimeout.js';

// Captures the signal of the last stubbed fetch so tests read `aborted` directly.
let lastSignal;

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

    it('aborts at the campaign timeoutMs budget, not at the old blind 4000', async () => {
        const pending = askAiNarrate({ campaignName: 'test-campaign', event: { type: 'round', round: 1 }, aiConfig: { timeoutMs: 8000 } });
        await vi.advanceTimersByTimeAsync(4000);
        expect(lastSignal.aborted).toBe(false); // the retired 4000 default must not fire
        await vi.advanceTimersByTimeAsync(3999);
        expect(lastSignal.aborted).toBe(false);
        await vi.advanceTimersByTimeAsync(1);
        expect(lastSignal.aborted).toBe(true);
        expect(await pending).toEqual({ ok: false, code: 'AI_ERROR', error: 'narration timed out' });
    });

    it('an unconfigured campaign rides the shared cap (a cold model answers past 4 s)', async () => {
        const pending = askAiNarrate({ campaignName: 'test-campaign', event: { type: 'round', round: 1 } });
        await vi.advanceTimersByTimeAsync(NARRATION_TIMEOUT_MS - 1);
        expect(lastSignal.aborted).toBe(false);
        await vi.advanceTimersByTimeAsync(1);
        expect(lastSignal.aborted).toBe(true);
        expect((await pending).code).toBe('AI_ERROR');
    });

    it('a configured budget over the cap aborts at the cap (client never outwaits the server bound)', async () => {
        const pending = askAiNarrate({ campaignName: 'test-campaign', event: { type: 'round', round: 1 }, aiConfig: { timeoutMs: 30_000 } });
        await vi.advanceTimersByTimeAsync(NARRATION_TIMEOUT_MS);
        expect(lastSignal.aborted).toBe(true);
        await pending;
    });

    it('a resolved answer clears the timer — no abort fires later', async () => {
        global.fetch.mockResolvedValue({
            ok: true,
            json: async () => ({ ok: true, text: 'A line.' }),
        });
        const result = await askAiNarrate({ campaignName: 'test-campaign', event: { type: 'round', round: 1 }, aiConfig: { timeoutMs: 8000 } });
        expect(result).toEqual({ ok: true, text: 'A line.' });
        // The timeout is CLEARED on the settled path — no timer outlives it.
        expect(vi.getTimerCount()).toBe(0);
        await vi.advanceTimersByTimeAsync(60_000); // the budget is long gone
        expect(lastSignal?.aborted).toBeFalsy();
    });
});
