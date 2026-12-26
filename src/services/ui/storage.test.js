// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
/**
 * storage.js — server-first HTTP transport for runtime game state.
 *
 * NOT a localStorage wrapper: every read/write goes to `/api/campaigns/:campaign/:key`
 * via fetch (setup.js installs an inert fetch; nothing here ever touches the network).
 * This is the SERVER-FRONT lane itself: game state (combatSummary ~104 call-sites,
 * activeCreatureName, lastAttack, turnState) POSTed to the server, per repo law
 * ("All game state flows through the runtime store"). Zero localStorage inside module.
 * Local-only localStorage users (theme in App.jsx, filters in EncounterBuilder.jsx,
 * wizard scratch in WizardStepAbilities/useWizardBackgroundAbility) bypass this module —
 * correct split, reported, not our contract.
 *
 * Exporter->caller census (production, excluding tests):
 *   get/set: live (rules/effects/automation/initiative lanes). App.jsx:295 set('combatSummary').
 *   getProperty/setProperty: DELETED (#1547) — zero production callers. Strings don't
 *   call functions: the only remaining repo references are stale signposts inside
 *   server/routes/campaigns-changedata.js error text (:59/:102/:114), queued there for refresh.
 *
 * Sibling coverage (do NOT re-test here): awaited-writer TRUE/FALSE + guarded
 * baseVersion lanes live in storage.combat-summary-status.test.js; coalescing
 * windows/merges + PATCH rejection bytes live in storage.patch-coalesce.test.js.
 *
 * Mock strategy: fetch is the ONLY boundary (vi.spyOn + manual deferreds);
 * storage.get/set are NEVER spied (never mock the unit under test). console.error
 * bytes pinned for guard/error arms. Queue proofs use microtask flush
 * (`await Promise.resolve()`) + manual resolves; only the coalesced PATCH lane
 * (CV 2026-11-05) needs bounded fake-timer advances past its debounce window.
 * Campaign names 'test-campaign'/'test-campaign-2' are synthetic strings against a
 * mocked fetch (campaign lockdown honored; no live route is ever contacted).
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import storage from './storage.js';

afterEach(() => {
    vi.restoreAllMocks();
});

const jsonResponse = (body, ok = true) => ({ ok, json: async () => body });

const fetchCalls = [];
function queueingFetch() {
    return vi.spyOn(globalThis, 'fetch').mockImplementation(
        (url, opts) => new Promise((resolve) => fetchCalls.push({ url, opts, resolve }))
    );
}

describe('storage — server-first fetch transport', () => {
    // ── get(key, campaignName) ──────────────────────────────────────
    describe('get', () => {
        it('GETs the exact encoded /api/campaigns/:campaign/:key URL and returns the parsed value by reference', async () => {
            const value = { hp: 50, name: 'PlayerOne' };
            const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(jsonResponse({ value }));

            const result = await storage.get('my key&t', 'test campaign/e1');

            expect(result).toBe(value); // pass-through: same parsed reference, no clone
            expect(spy).toHaveBeenCalledTimes(1);
            expect(spy).toHaveBeenCalledWith('/api/campaigns/test%20campaign%2Fe1/my%20key%26t'); // GET: no options arg
        });

        it('returns falsy stored values (false, 0, empty string) intact — only null/undefined collapse to null', async () => {
            const spy = vi.spyOn(globalThis, 'fetch');
            for (const [raw, expected] of [[false, false], [0, 0], ['', '']]) {
                spy.mockResolvedValue(jsonResponse({ value: raw }));
                expect(await storage.get('myKey', 'test-campaign')).toBe(expected);
            }
            expect(spy).toHaveBeenCalledTimes(3);
        });

        it('returns null on not-ok, thrown fetch, thrown JSON parse, or null/undefined/missing value — logging console bytes on throws only', async () => {
            const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            const spy = vi.spyOn(globalThis, 'fetch');

            spy.mockResolvedValue(jsonResponse({}, false));
            expect(await storage.get('myKey', 'test-campaign')).toBeNull();

            spy.mockResolvedValue(jsonResponse({ value: null }));
            expect(await storage.get('myKey', 'test-campaign')).toBeNull();

            spy.mockResolvedValue(jsonResponse({})); // missing value key
            expect(await storage.get('myKey', 'test-campaign')).toBeNull();

            spy.mockRejectedValue(new Error('network error'));
            expect(await storage.get('myKey', 'test-campaign')).toBeNull();

            spy.mockResolvedValue({ ok: true, json: async () => { throw new SyntaxError('Unexpected token <'); } });
            expect(await storage.get('myKey', 'test-campaign')).toBeNull();

            const logged = errorSpy.mock.calls.map((c) => c[0]);
            expect(logged).toContain('storage.get failed for key "myKey" in campaign "test-campaign"'); // 2 throw arms
            expect(logged.filter((m) => String(m).startsWith('storage.get failed'))).toHaveLength(2);
        });
    });

    it('all three lanes short-circuit without fetching when campaignName is missing — get stays silent, set/patch log', async () => {
        const spy = vi.spyOn(globalThis, 'fetch');
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        await expect(storage.get('myKey')).resolves.toBeNull();
        await expect(storage.get('myKey', '')).resolves.toBeNull();
        await expect(storage.set('myKey', { foo: 'bar' })).resolves.toBeUndefined();
        await expect(storage.patch('myKey', { foo: 'bar' })).resolves.toBe(false);

        expect(spy).not.toHaveBeenCalled();
        expect(errorSpy).toHaveBeenCalledWith(
            'storage.set called with undefined campaignName',
            expect.objectContaining({ key: 'myKey', value: { foo: 'bar' } }) // stack key present, bytes nondeterministic
        );
        expect(errorSpy).toHaveBeenCalledWith(
            'storage.patch called with undefined campaignName',
            expect.objectContaining({ key: 'myKey', value: { foo: 'bar' } })
        );
        expect(errorSpy).toHaveBeenCalledTimes(2); // get short-circuits SILENTLY — no log arm
    });

    // ── set(key, value, campaignName) ───────────────────────────────
    describe('set', () => {
        it('POSTs to the exact encoded URL with the full option tuple and JSON {value} body bytes', async () => {
            const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(jsonResponse({}, true));

            await storage.set('my key&t', { foo: 'bar' }, 'test campaign/e1');

            expect(spy).toHaveBeenCalledWith(
                '/api/campaigns/test%20campaign%2Fe1/my%20key%26t',
                {
                    method: 'POST',
                    mode: 'cors',
                    headers: { 'Content-Type': 'application/json' },
                    body: '{"value":{"foo":"bar"}}',
                }
            ); // no expect.any — every option byte pinned
        });

        it('serializes combatSummary writes per campaign (second POST fires only after first settles) while different campaigns run in parallel', async () => {
            fetchCalls.length = 0;
            queueingFetch();

            const pA = storage.set('combatSummary', { round: 1 }, 'test-campaign');
            const pB = storage.set('combatSummary', { round: 2 }, 'test-campaign');
            await Promise.resolve(); // flush the queue's queued microtask — A's fetch has now fired

            expect(fetchCalls).toHaveLength(1); // B serialized behind unresolved A — race-condition guard
            expect(fetchCalls[0].url).toBe('/api/campaigns/test-campaign/combatSummary');
            expect(JSON.parse(fetchCalls[0].opts.body)).toEqual({ value: { round: 1 } });

            fetchCalls[0].resolve(jsonResponse({}));
            await pA; // pA settling runs cbB first (registered earlier) — fetchB is now in flight
            expect(fetchCalls).toHaveLength(2);
            fetchCalls[1].resolve(jsonResponse({}));
            await pB;

            expect(fetchCalls.map((c) => JSON.parse(c.opts.body))).toEqual([
                { value: { round: 1 } },
                { value: { round: 2 } },
            ]); // ordered round-1-before-round-2 bytes

            // Separate campaign queues: both fire without waiting on each other.
            const pC = storage.set('combatSummary', { round: 3 }, 'test-campaign');
            const pD = storage.set('combatSummary', { round: 4 }, 'test-campaign-2');
            await Promise.resolve();
            expect(fetchCalls).toHaveLength(4);

            fetchCalls[2].resolve(jsonResponse({}));
            fetchCalls[3].resolve(jsonResponse({}));
            await Promise.all([pC, pD]);
            expect(fetchCalls[3].url).toBe('/api/campaigns/test-campaign-2/combatSummary');
        });

        // Companion logEntries lane (bug-quick-spawn-preack-tear-board-commits-
        // with-zero-log-rows): the join trio rides the board's OWN POST so the
        // server commits board + audit rows in one synchronous tick — a tab
        // torn after the request flushes can no longer leave the board durable
        // while the rows are never issued. Only NON-EMPTY arrays on
        // combatSummary ship; every other writer's body bytes stay byte-identical.
        it('ships logEntries only for combatSummary with a non-empty array — riding the same POST body alongside baseVersion', async () => {
            const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(jsonResponse({}, true));
            const board = { round: 1, creatures: [{ name: 'Goblin 1', type: 'npc' }] };
            const entries = [
                { type: 'roll', characterName: 'Goblin 1', rollType: 'initiative', description: 'Goblin 1 rolled initiative' },
                { type: 'encounter', action: 'joined', message: 'Encounter Joined — Quick spawn: 1x Goblin' },
            ];

            // Non-empty companion + guarded stamp co-exist inside ONE board POST.
            await storage.set('combatSummary', board, 'test-campaign', { logEntries: entries, baseVersion: 4 });
            expect(JSON.parse(spy.mock.calls[0][1].body)).toEqual({
                value: board,
                baseVersion: 4,
                logEntries: entries,
            });

            // Empty array / non-array companions: the key is omitted entirely.
            await storage.set('combatSummary', { round: 2 }, 'test-campaign', { logEntries: [] });
            await storage.set('combatSummary', { round: 3 }, 'test-campaign', { logEntries: 'nope' });
            expect(JSON.parse(spy.mock.calls[1][1].body)).toEqual({ value: { round: 2 } });
            expect(JSON.parse(spy.mock.calls[2][1].body)).toEqual({ value: { round: 3 } });

            // A non-combatSummary key never rides the companion (server refuses it
            // there) — opts are ignored entirely on the generic lane.
            await storage.set('activeCreatureName', 'Goblin 1', 'test-campaign', { logEntries: entries, baseVersion: 4 });
            expect(JSON.parse(spy.mock.calls[3][1].body)).toEqual({ value: 'Goblin 1' });
        });
    });

    // ── patch(key, value, campaignName) — scoped field-write lane ─────
    // (improvement backlog 2026-11-04 CR: arming a target ships only the
    // changed creature slice; the server PATCH lane merges + echoes the FULL
    // bucket. See server/routes/campaigns-changedata.combatsummary-patch.test.js.)
    describe('patch', () => {
        it('PATCHes the exact encoded URL with the JSON {value} wrapper and every option byte pinned', async () => {
            const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(jsonResponse({}, true));

            await storage.patch('my key&t', { creatures: [{ name: 'Bandit', targetName: 'Alice' }] }, 'test campaign/e1');

            expect(spy).toHaveBeenCalledWith(
                '/api/campaigns/test%20campaign%2Fe1/my%20key%26t',
                {
                    method: 'PATCH',
                    mode: 'cors',
                    headers: { 'Content-Type': 'application/json' },
                    body: '{"value":{"creatures":[{"name":"Bandit","targetName":"Alice"}]}}',
                }
            );
        });

        it('serializes combatSummary patches behind full POSTs of the same campaign (shared write queue)', async () => {
            // Coalesced patch lane (CV 2026-11-05): the PATCH now leaves the
            // queue lane only when its debounce window flushes, but when it
            // does it still rides the SAME per-campaign queue — the
            // patch-behind-POST serialization contract is unchanged.
            vi.useFakeTimers();
            try {
                fetchCalls.length = 0;
                queueingFetch();

                const pSet = storage.set('combatSummary', { round: 1, creatures: [] }, 'test-campaign');
                const pPatch = storage.patch('combatSummary', { creatures: [{ name: 'Bandit', targetName: 'Alice' }] }, 'test-campaign');
                await Promise.resolve(); // flush the queue — only the POST has fired

                expect(fetchCalls).toHaveLength(1); // patch serialized behind the unresolved POST
                expect(fetchCalls[0].opts.method).toBe('POST');
                fetchCalls[0].resolve(jsonResponse({}));
                await pSet;
                expect(fetchCalls).toHaveLength(1); // PATCH still buffered in its coalesce window
                await vi.advanceTimersByTimeAsync(300); // beyond quiet + max-wait
                expect(fetchCalls).toHaveLength(2);
                expect(fetchCalls[1].opts.method).toBe('PATCH'); // wire order vs the POST preserved
                fetchCalls[1].resolve(jsonResponse({ ok: true }));
                await expect(pPatch).resolves.toBe(true);
            } finally {
                vi.useRealTimers();
            }
        });

        it('resolves FALSE (not a throw) on a not-ok response', async () => {
            // Rejection bytes ([storage:error] + false) are pinned in the
            // sibling storage.patch-coalesce.test.js transport-failure test.
            vi.spyOn(globalThis, 'fetch').mockResolvedValue(jsonResponse({}, false));

            await expect(storage.patch('combatSummary', {}, 'test-campaign')).resolves.toBe(false);
        });
    });
});
