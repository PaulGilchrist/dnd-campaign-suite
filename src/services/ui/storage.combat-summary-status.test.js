// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 22:01:16
// combatSummary awaited-writer status contract (storage.js set()):
//  - 3-arg callers resolve TRUE only on an ok response, FALSE on HTTP error /
//    network failure — EB Join awaits this and aborts its `joined` log row on
//    FALSE (bug-eb-join-swallowed-network-fail-phantom-row); one failed write
//    must never poison the per-campaign queue.
//  - Guarded callers (opts.baseVersion) resolve { ok, status } so a 409
//    conflict is distinguishable from a transport failure (bug-initiative-
//    concurrent-npc-spawn-lost-update); baseVersion rides in the POST body.
//  - Generic (non-combatSummary) keys stay fire-and-forget: a rejection
//    resolves undefined, logging [storage:error].
// Queue serialization, exact URL/body bytes, the logEntries companion lane,
// and PATCH coalescing are pinned in storage.test.js /
// storage.patch-coalesce.test.js — NOT re-tested here. fetch is the ONLY
// mocked boundary; console.error bytes pinned; no clocks.
import { describe, it, expect, vi, afterEach } from 'vitest';
import storage from './storage.js';

afterEach(() => {
    vi.restoreAllMocks();
});

const jsonResponse = (body, ok = true) => ({ ok, json: async () => body });

describe('storage.set — combatSummary awaited-writer status (3-arg callers)', () => {
    it('resolves TRUE when the server acks and FALSE on a not-ok HTTP response — the write never persisted', async () => {
        const spy = vi.spyOn(globalThis, 'fetch');
        for (const [response, expected] of [[jsonResponse({}, true), true], [jsonResponse({ error: 'boom' }, false), false]]) {
            spy.mockResolvedValue(response);
            await expect(
                storage.set('combatSummary', { round: 1 }, 'test-campaign')
            ).resolves.toBe(expected);
        }
        expect(spy).toHaveBeenCalledTimes(2);
    });

    it('network failure resolves FALSE logging [storage:error], and later writes still run and ack (queue never poisoned)', async () => {
        const err = new TypeError('Failed to fetch');
        const spy = vi.spyOn(globalThis, 'fetch')
            .mockRejectedValueOnce(err)
            .mockResolvedValue(jsonResponse({}, true));
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        await expect(
            storage.set('combatSummary', { round: 1 }, 'test-campaign')
        ).resolves.toBe(false);
        expect(errorSpy).toHaveBeenCalledWith('[storage:error]', err);

        // Pre-fix, the rejection landed on queue.pending and stalled every
        // later board write for the campaign; with the swallow preserved the
        // queue stays alive and only the AWAITED caller learns of this one
        // failure — the later write still runs and acks.
        await expect(
            storage.set('combatSummary', { round: 2 }, 'test-campaign')
        ).resolves.toBe(true);
        expect(spy).toHaveBeenCalledTimes(2);
    });
});

describe('storage.set — generic (non-combatSummary) keys keep fire-and-forget bytes', () => {
    it('a rejection resolves undefined logging [storage:error] — no awaited-writer status', async () => {
        const err = new TypeError('Failed to fetch');
        vi.spyOn(globalThis, 'fetch').mockRejectedValue(err);
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        await expect(storage.set('activeCreatureName', 'Goblin', 'test-campaign')).resolves.toBeUndefined();
        expect(errorSpy).toHaveBeenCalledWith('[storage:error]', err);
    });
});

// Guarded-writer lane: opts.baseVersion stamps the board version the caller's
// mutation was built from; the server 409s a stale base (campaigns-
// changedata.combatsummary-guard.test.js), and the { ok, status } byte lets
// the caller tell a conflict from a transport failure. baseVersion: 0 is a
// valid stamp — guarded detection is typeof-number, not truthiness.
describe('storage.set — combatSummary guarded writer (opts.baseVersion)', () => {
    const statusResponse = (ok, status, body = {}) => ({ ok, status, json: async () => body });

    it('stamps baseVersion into the POST body and resolves { ok:true, status } on ack', async () => {
        const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(statusResponse(true, 200));

        await expect(
            storage.set('combatSummary', { round: 1, creatures: [], boardVersion: 2 }, 'test-campaign', { baseVersion: 1 })
        ).resolves.toEqual({ ok: true, status: 200 });

        const body = JSON.parse(spy.mock.calls[0][1].body);
        expect(body).toEqual({ value: { round: 1, creatures: [], boardVersion: 2 }, baseVersion: 1 });
    });

    it('resolves { ok:false, status:409 } on a conflict WITHOUT [storage:error] and issues no retry (caller decides)', async () => {
        const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(statusResponse(false, 409, { conflict: true }));
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        await expect(
            storage.set('combatSummary', { round: 1 }, 'test-campaign', { baseVersion: 0 })
        ).resolves.toEqual({ ok: false, status: 409 });

        expect(spy).toHaveBeenCalledTimes(1); // no automatic retry — the status byte is the caller's signal
        expect(errorSpy).not.toHaveBeenCalled();
    });

    it('network failure resolves { ok:false, status:0 } logging [storage:error] — status 0 separates transport failure from any HTTP status', async () => {
        const err = new TypeError('Failed to fetch');
        vi.spyOn(globalThis, 'fetch').mockRejectedValue(err);
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        await expect(
            storage.set('combatSummary', { round: 1 }, 'test-campaign', { baseVersion: 0 })
        ).resolves.toEqual({ ok: false, status: 0 });
        expect(errorSpy).toHaveBeenCalledWith('[storage:error]', err);
    });
});