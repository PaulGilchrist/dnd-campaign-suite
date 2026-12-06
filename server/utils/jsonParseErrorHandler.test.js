// @maintained-by-ai
/**
 * Backlog 2026-12-06 run BI: malformed JSON bodies answered Express's
 * default HTML SyntaxError page (400 honest, shape not) on every lane —
 * entity PUTs (settlements/npcs/factions/…), the log POST, and the wildcard
 * change-data write lane — because express.json() rejects them with an
 * `entity.parse.failed` 400 BEFORE any route runs (playbook §14) and nothing
 * converted it. The one app-level handler in jsonParseErrorHandler.js must
 * answer ALL lanes with the JSON shape the routes themselves use:
 * 400 { error: "Request body is not valid JSON — <parser detail>" },
 * while valid bodies and non-parse errors stay byte-identical.
 *
 * Each family is pinned on its REAL router with the sibling tests' fs/change
 * data mocks; a pass-through leg proves non-parse errors keep existing
 * handling, and a zero-side-effect leg proves refusals never touch the
 * store/log.
 */
import express from 'express';
import { request } from '../test-utils/localhostSupertest.js';
import { createJsonParseErrorHandler } from './jsonParseErrorHandler.js';

const mockFsState = { exists: new Set(), files: new Map() };

vi.mock('fs', () => ({
    default: {
        existsSync: vi.fn((p) => mockFsState.exists.has(p)),
        readFileSync: vi.fn((p) => {
            if (mockFsState.files.has(p)) return mockFsState.files.get(p);
            throw new Error('ENOENT');
        }),
        writeFileSync: vi.fn((p, data) => {
            mockFsState.files.set(p, data);
        }),
    },
    existsSync: vi.fn((p) => mockFsState.exists.has(p)),
    readFileSync: vi.fn((p) => {
        if (mockFsState.files.has(p)) return mockFsState.files.get(p);
        throw new Error('ENOENT');
    }),
    writeFileSync: vi.fn((p, data) => {
        mockFsState.files.set(p, data);
    }),
}));

vi.mock('../utils/campaignPaths.js', () => ({
    campaignDataFile: (campaign, fileName) => `/mock/campaigns/${campaign}/data/${fileName}`,
    campaignDir: (campaign) => `/mock/campaigns/${campaign}`,
    ensureDataDir: vi.fn((name) => {
        mockFsState.exists.add(`/mock/campaigns/${name}/data`);
        return `/mock/campaigns/${name}/data`;
    }),
}));

const publishSpy = vi.hoisted(() => vi.fn());
vi.mock('../utils/changeData.js', () => ({
    warnIfNewTopLevelKey: vi.fn(),
    publish: publishSpy,
    characterChangeData: new Map(),
    saveFile: vi.fn(),
    debouncedSave: vi.fn(),
    markDirty: vi.fn(),
}));

import { characterChangeData } from '../utils/changeData.js';
import settlementsRouter from '../routes/settlements.js';
import logRouter, { logCache } from '../routes/log.js';
import campaignsChangedata from '../routes/campaigns-changedata.js';

// Mirror server.js: JSON parser first, real routers, handler mounted LAST.
function createTestApp() {
    const app = express();
    app.use(express.json({ limit: '5mb' }));
    app.use(settlementsRouter);
    app.use(campaignsChangedata);
    app.use(logRouter);
    app.use(createJsonParseErrorHandler());
    return app;
}

// The malformed-body faces: truncated object, truncated value, and a
// strict-mode violation (first char is neither '{' nor '[').
const MALFORMED_BODIES = [
    ['unclosed object', '{'],
    ['truncated value', '{"a":'],
    ['non-JSON text', '<html>'],
];

describe('jsonParseErrorHandler - malformed JSON bodies answer JSON 400 on every lane', () => {
    beforeEach(() => {
        mockFsState.exists.clear();
        mockFsState.files.clear();
        characterChangeData.clear();
        logCache.clear();
        publishSpy.mockClear();
    });

    // ── entity lane: PUT /api/campaigns/:c/settlements/<name> ───────────────
    it.each(MALFORMED_BODIES)(
        'settlements PUT with %s answers JSON 400 naming the body problem',
        async (_label, body) => {
            const res = await request(createTestApp())
                .put('/api/campaigns/test-campaign/settlements/Qa Probe')
                .set('Content-Type', 'application/json')
                .send(body);

            expect(res.status).toBe(400);
            expect(res.headers['content-type']).toMatch(/application\/json/);
            expect(typeof res.body.error).toBe('string');
            expect(res.body.error).toMatch(/^Request body is not valid JSON — .+/);
            // No HTML page, stack frames, or absolute paths ever leave.
            expect(res.text).not.toMatch(/<!DOCTYPE|SyntaxError|at [A-Za-z]+ \(|\/Users\/|\/home\//);
        }
    );

    // ── log lane: POST /api/campaigns/:c/log ────────────────────────────────
    it.each(MALFORMED_BODIES)(
        'log POST with %s answers JSON 400 (was the same HTML page)',
        async (_label, body) => {
            const res = await request(createTestApp())
                .post('/api/campaigns/test-campaign/log')
                .set('Content-Type', 'application/json')
                .send(body);

            expect(res.status).toBe(400);
            expect(res.headers['content-type']).toMatch(/application\/json/);
            expect(res.body).toEqual(expect.objectContaining({
                error: expect.stringMatching(/^Request body is not valid JSON — .+/),
            }));
        }
    );

    // ── wildcard change-data write lane: POST /:campaign/:key ───────────────
    it.each(MALFORMED_BODIES)(
        'change-data wildcard POST with %s answers JSON 400',
        async (_label, body) => {
            const res = await request(createTestApp())
                .post('/api/campaigns/test-campaign/qa-probe-key')
                .set('Content-Type', 'application/json')
                .send(body);

            expect(res.status).toBe(400);
            expect(res.headers['content-type']).toMatch(/application\/json/);
            expect(res.body.error).toMatch(/^Request body is not valid JSON — .+/);
        }
    );

    it('refuses with zero side effects: no change-data bucket, no log row, no publish', async () => {
        const app = createTestApp();
        await request(app)
            .post('/api/campaigns/test-campaign/qa-probe-key')
            .set('Content-Type', 'application/json')
            .send('{"a":');
        await request(app)
            .post('/api/campaigns/test-campaign/log')
            .set('Content-Type', 'application/json')
            .send('{');
        await request(app)
            .put('/api/campaigns/test-campaign/settlements/Qa Probe')
            .set('Content-Type', 'application/json')
            .send('<html>');

        expect(characterChangeData.has('test-campaign')).toBe(false);
        expect(logCache.get('test-campaign') || []).toHaveLength(0);
        expect(mockFsState.files.size).toBe(0);
        expect(publishSpy).not.toHaveBeenCalled();
    });

    // ── valid bodies stay byte-identical (handler never fires) ──────────────
    it('passes valid JSON through untouched: settlements PUT, log POST, and wildcard POST all answer as before', async () => {
        const app = createTestApp();

        const put = await request(app)
            .put('/api/campaigns/test-campaign/settlements/Fallcrest')
            .send({ name: 'Fallcrest', size: 'village' });
        expect(put.status).toBe(200);
        expect(put.body.settlement).toEqual(
            expect.objectContaining({ name: 'Fallcrest', size: 'village' })
        );

        const log = await request(app)
            .post('/api/campaigns/test-campaign/log')
            .send({ type: 'hp_change', message: 'valid row' });
        expect(log.status).toBe(200);
        expect(log.body).toEqual(expect.objectContaining({ type: 'hp_change', message: 'valid row' }));

        const post = await request(app)
            .post('/api/campaigns/test-campaign/qa-probe-key')
            .send({ value: { hp: 25 } });
        expect(post.status).toBe(200);
        expect(post.body.message).toBe('Data saved successfully');
        expect(characterChangeData.get('test-campaign')['qa-probe-key']).toEqual({ hp: 25 });
    });

    // ── pass-through: non-parse errors keep existing handling ───────────────
    it('passes non-parse errors through to existing handling untouched', async () => {
        const app = express();
        app.use(express.json());
        app.get('/boom', (req, res, next) => {
            next(new Error('route exploded'));
        });
        app.use(createJsonParseErrorHandler());

        const res = await request(app).get('/boom');
        // Express default final handler answers (500), NOT our 400 JSON shape.
        expect(res.status).toBe(500);
        expect(res.body).not.toEqual(
            expect.objectContaining({ error: expect.stringContaining('not valid JSON') })
        );
    });

    it('never echoes non-exposed parse details', async () => {
        const app = express();
        app.use((req, res, next) => {
            const err = new Error('secret internals near /Users/someone/path');
            err.type = 'entity.parse.failed';
            err.expose = false;
            next(err);
        });
        app.use(createJsonParseErrorHandler());

        const res = await request(app).post('/anything');
        expect(res.status).toBe(400);
        expect(res.body).toEqual({
            error: 'Request body is not valid JSON — the request body could not be read as JSON',
        });
        expect(res.text).not.toContain('/Users/someone/path');
        expect(res.text).not.toContain('secret internals');
    });
});
