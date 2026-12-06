// @maintained-by-ai 2026-12-04
// Regression: bug-quick-spawn-preack-tear-board-commits-with-zero-log-rows.
// A quick-spawn tab torn between the (already flushed) board POST and its ack
// committed the combatSummary board while the join trio was never even
// issued — the client fired the rows only after the ack resolved, and
// keepalive cannot carry POSTs that were never built. Fix law pinned here:
// the join trio rides the board's OWN POST as a companion field
// (`{ value, logEntries: [...] }`), and the server
//   1. validates EVERY row up-front through the canonical /log gate
//      (log.js validateLogEntryRequest) — one malformed row 400s the WHOLE
//      request with zero writes, zero publishes (post-ack law: toasts and the
//      durable log can never diverge);
//   2. on success stores + publishes the board and appends every row in the
//      SAME synchronous tick, before the ack response — one request, all-or-
//      nothing across any tab tear;
//   3. honors the companion ONLY on combatSummary — on any other key it is
//      refused loudly (dotted-key-trap doctrine) so it can never ghost-bucket
//      another key.
// Mock strategy mirrors campaigns-changedata.combatsummary-guard.test.js,
// with ./log.js mocked to observe the append lane and script gate refusals.
import { request } from '../test-utils/localhostSupertest.js';
import express from 'express';

vi.mock('../utils/changeData.js', () => ({
    warnIfNewTopLevelKey: vi.fn(),
    characterChangeData: new Map(),
    publish: vi.fn(),
    saveFile: vi.fn(),
    debouncedSave: vi.fn(),
    markDirty: vi.fn(),
}));

vi.mock('./log.js', () => ({
    addEntry: vi.fn((campaign, entry) => entry),
    validateLogEntryRequest: vi.fn(() => null),
}));

import { characterChangeData, publish, markDirty } from '../utils/changeData.js';
import { addEntry, validateLogEntryRequest } from './log.js';
import campaignsChangedata, { MAX_COMPANION_LOG_ENTRIES } from './campaigns-changedata.js';

function createTestApp() {
    const app = express();
    app.use(express.json());
    app.use(campaignsChangedata);
    return app;
}

const CAMPAIGN = 'companion-test';
const url = (key) => `/api/campaigns/${CAMPAIGN}/${key}`;

const board = (name = 'Goblin 1') => ({
    round: 1,
    creatures: [{ name, type: 'npc', initiative: '10' }],
});

const trio = () => [
    { type: 'roll', characterName: 'Goblin 1', rollType: 'initiative', description: 'Goblin 1 rolled initiative: d20 10 + 0 = 10' },
    { type: 'automation', automationType: 'party_joined_initiative', characterName: 'Party', description: 'Party joined initiative (1 members)' },
    { type: 'encounter', action: 'joined', encounterName: 'Quick spawn', monsters: ['1x Goblin'], message: 'Encounter Joined — Quick spawn: 1x Goblin' },
];

beforeEach(() => {
    characterChangeData.clear();
    vi.clearAllMocks();
    validateLogEntryRequest.mockReturnValue(null);
    addEntry.mockImplementation((campaign, entry) => entry);
});

describe('combatSummary companion logEntries (atomic join commit)', () => {
    it('stores + publishes the board and appends every row, in that order, before the ack', async () => {
        const order = [];
        publish.mockImplementation(() => order.push('publish'));
        addEntry.mockImplementation(() => order.push('addEntry'));
        const app = createTestApp();
        const entries = trio();

        const res = await request(app).post(url('combatSummary')).send({ value: board(), logEntries: entries });

        expect(res.status).toBe(200);
        expect(res.body).toEqual({ message: 'Data saved successfully', logEntriesWritten: 3 });
        expect(characterChangeData.get(CAMPAIGN).combatSummary.creatures[0].name).toBe('Goblin 1');
        expect(markDirty).toHaveBeenCalledWith(CAMPAIGN);
        // Every row appended through the one canonical /log addEntry (the
        // server stamps id/timestamp/session there, same as the per-row lane).
        expect(addEntry).toHaveBeenCalledTimes(3);
        expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, entries[2]);
        // Board first, then rows — all before the response the client resumes on.
        expect(order).toEqual(['publish', 'addEntry', 'addEntry', 'addEntry']);
    });

    it('one malformed row 400s the WHOLE request before the board is touched — zero writes, zero publishes, zero rows', async () => {
        characterChangeData.set(CAMPAIGN, { combatSummary: board('ElderPaladin') });
        validateLogEntryRequest.mockImplementation((_campaign, _req, entry) =>
            (entry.type === 'note' ? { status: 400, error: 'Log entry requires a "type" string' } : null));
        const app = createTestApp();

        const res = await request(app).post(url('combatSummary')).send({
            value: board('Goblin 1'),
            logEntries: [...trio(), { type: 'note', noteText: 'forged' }],
        });

        expect(res.status).toBe(400);
        expect(res.body.error).toMatch(/^logEntries\[3\] refused — the whole join write was rejected, nothing was committed/);
        expect(res.body.error).toMatch(/forged|type/);
        // The losing join left the LIVE board byte-intact — no half-commit.
        expect(characterChangeData.get(CAMPAIGN).combatSummary.creatures[0].name).toBe('ElderPaladin');
        expect(publish).not.toHaveBeenCalled();
        expect(markDirty).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
    });

    it('a non-array logEntries is refused with the board untouched', async () => {
        const app = createTestApp();

        const res = await request(app).post(url('combatSummary')).send({ value: board(), logEntries: { 0: 'not-an-array' } });

        expect(res.status).toBe(400);
        expect(res.body.error).toMatch(/must be an array/);
        expect(characterChangeData.get(CAMPAIGN)?.combatSummary).toBeUndefined();
        expect(addEntry).not.toHaveBeenCalled();
    });

    it(`refuses more than MAX_COMPANION_LOG_ENTRIES (${MAX_COMPANION_LOG_ENTRIES}) rows`, async () => {
        const app = createTestApp();
        const many = Array.from({ length: MAX_COMPANION_LOG_ENTRIES + 1 }, (_, i) => ({
            type: 'roll', characterName: `M ${i}`, description: `M ${i} rolled`,
        }));

        const res = await request(app).post(url('combatSummary')).send({ value: board(), logEntries: many });

        expect(res.status).toBe(400);
        expect(res.body.error).toMatch(/at most 50/);
        expect(addEntry).not.toHaveBeenCalled();
    });

    it('400s the companion LOUDLY on any other key (dotted-key-trap doctrine) — never ghost-bucketed, never silently dropped', async () => {
        const app = createTestApp();

        const res = await request(app).post(url('targetEffects')).send({ value: [], logEntries: trio() });

        expect(res.status).toBe(400);
        expect(res.body.error).toMatch(/only honored on POST to combatSummary/);
        expect(characterChangeData.get(CAMPAIGN)).toBeUndefined();
        expect(publish).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
    });

    it('a board POST WITHOUT the companion keeps the exact historical bytes (no logEntriesWritten key, no /log touch)', async () => {
        const app = createTestApp();

        const res = await request(app).post(url('combatSummary')).send({ value: board() });

        expect(res.status).toBe(200);
        expect(res.body).toEqual({ message: 'Data saved successfully' });
        expect(addEntry).not.toHaveBeenCalled();
    });

    it('a 409 stale-base refusal lands neither board nor rows (guarded writers keep the trio atomic)', async () => {
        characterChangeData.set(CAMPAIGN, { combatSummary: { ...board('Winner'), boardVersion: 2 } });
        const app = createTestApp();

        const res = await request(app).post(url('combatSummary'))
            .send({ value: board('Loser'), baseVersion: 1, logEntries: trio() });

        expect(res.status).toBe(409);
        expect(res.body.conflict).toBe(true);
        expect(characterChangeData.get(CAMPAIGN).combatSummary.creatures[0].name).toBe('Winner');
        expect(addEntry).not.toHaveBeenCalled();
    });
});
