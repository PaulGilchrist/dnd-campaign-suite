// @maintained-by-ai
// ─── Lane: players[] ENTRY-shape guard (backlog 2026-12-06 run BF) ────────────
// The top-level whitelist (MAP_DOC_TOP_LEVEL_KEYS) and the whole-doc erasure
// guard police the `players` FIELD, but not the shape of its entries: a
// hand-POSTed/PUT token with `x`/`y` (or string/null coords) persisted
// verbatim, and the mounted board then flooded ~68 `Received NaN for the
// cx/cy attribute` console errors per render (Players.jsx feeds gridX/gridY
// straight into <circle>/<text> geometry). Both whole-doc write lanes now run
// playerTokenCoordsError AFTER normalizePlayerIds: a plain-English 400 naming
// EVERY offending token (`player token "…": numeric gridX/gridY required`),
// zero disk writes, and exactly ONE write_rejected audit row (run BA seam —
// the create lane stamps it too, per the run BF criterion). Harness mirrors
// maps.put-write-rejected-audit.test.js (mock-fs + localhostSupertest;
// './log.js' mocked so the audit appender is asserted directly).
import express from 'express';
import { request } from '../test-utils/localhostSupertest.js';
import maps, { playerTokenCoordsError, playerTokenAltitudeError } from './maps.js';
import { addEntry } from './log.js';

const mockFsState = { exists: new Set(), files: new Map() };
let publishedEvents = [];

vi.mock('fs', () => {
    const impl = {
        existsSync: vi.fn((p) => mockFsState.exists.has(p) || mockFsState.files.has(p)),
        mkdirSync: vi.fn((p) => { mockFsState.exists.add(p); }),
        writeFileSync: vi.fn((p, data) => { mockFsState.files.set(p, data); }),
        readFileSync: vi.fn((p) => {
            if (mockFsState.files.has(p)) return mockFsState.files.get(p);
            throw new Error('ENOENT');
        }),
        unlinkSync: vi.fn((p) => { mockFsState.files.delete(p); }),
    };
    return { default: impl, ...impl };
});

vi.mock('../utils/campaignPaths.js', () => ({
    campaignMapsDir: (name) => `/mock/campaigns/${name}/maps`,
    normalizeMapFile: (name) => (name.endsWith('.json') ? name : `${name}.json`),
}));

vi.mock('../utils/changeData.js', () => ({
    warnIfNewTopLevelKey: vi.fn(),
    publish: vi.fn((key, data, campaign) => { publishedEvents.push({ key, data, campaign }); }),
    activeMaps: new Map(),
    characterChangeData: new Map(),
    markDirty: vi.fn(),
}));

vi.mock('./log.js', () => ({
    addEntry: vi.fn(() => ({})),
}));

const MAPS_DIR = '/mock/campaigns/test-campaign/maps';
const INDOOR_FILE = `${MAPS_DIR}/test-map.json`;

const STORED_INDOOR = {
    displayName: 'Test Map',
    name: 'test-map',
    type: 'indoor',
    gridSize: 20,
    walls: ['1,1'],
    placedItems: [],
    paintCells: [],
    items: [],
    players: [{ id: 'p1', name: 'Thorin', gridX: 3, gridY: 4 }],
    fog: [],
    revealed: ['5,5'],
};

// A stored doc that never carries a players array (create-via-PUT twin): the
// omission-vs-null protocol belongs to the erasure guard, so entries absent
// from the fixture keep that lane byte-identical.
const STORED_NO_PLAYERS = { ...STORED_INDOOR };
delete STORED_NO_PLAYERS.players;

function createTestApp() {
    const app = express();
    app.use(express.json());
    app.use(maps);
    return app;
}

const putIndoor = (body, stored = STORED_INDOOR) => {
    mockFsState.files.set(INDOOR_FILE, JSON.stringify(stored));
    return request(createTestApp()).put('/api/campaigns/test-campaign/maps/test-map').send(body);
};

const readIndoor = () => JSON.parse(mockFsState.files.get(INDOOR_FILE));

beforeEach(() => {
    mockFsState.exists.clear();
    mockFsState.files.clear();
    publishedEvents = [];
    vi.clearAllMocks();
    mockFsState.exists.add(MAPS_DIR);
});

describe('maps players[] entry-shape guard — PUT whole-doc lane', () => {
    it('refuses (400) a token hand-authored with x/y instead of gridX/gridY — named copy, disk inert, one audit row', async () => {
        const res = await putIndoor({
            ...STORED_INDOOR,
            players: [
                { id: 'p1', name: 'Thorin', gridX: 3, gridY: 4 },
                { id: 'feyranger', name: 'FeyRanger', x: 5, y: 6 },
            ],
        });

        expect(res.status).toBe(400);
        expect(res.body.error).toBe(
            'Map save rejected: player token "FeyRanger" (entry 1): numeric gridX/gridY required.'
        );
        expect(readIndoor()).toEqual(STORED_INDOOR);
        expect(publishedEvents).toEqual([]);
        expect(addEntry).toHaveBeenCalledTimes(1);
        const [campaign, entry] = addEntry.mock.calls[0];
        expect(campaign).toBe('test-campaign');
        expect(entry).toMatchObject({
            type: 'write_rejected',
            origin: 'server-validator',
            key: 'maps/test-map',
            reason: res.body.error,
        });
        expect(entry.description).toContain('test-map');
        expect(entry.description).toContain(res.body.error);
    });

    it('refuses string, null and NaN-serialized coordinates with every offender named (capped)', async () => {
        const res = await putIndoor({
            ...STORED_INDOOR,
            players: [
                { id: 'a', name: 'A', gridX: '3', gridY: 4 },
                { id: 'b', name: 'B', gridX: 1, gridY: null },
                { id: 'c', gridX: NaN, gridY: 2 },
            ],
        });

        expect(res.status).toBe(400);
        expect(res.body.error).toContain('player token "A" (entry 0): numeric gridX/gridY required');
        expect(res.body.error).toContain('player token "B" (entry 1): numeric gridX/gridY required');
        // gridX: NaN serializes to null over JSON — still refused.
        expect(res.body.error).toContain('player token "c" (entry 2): numeric gridX/gridY required');
        expect(readIndoor()).toEqual(STORED_INDOOR);
        expect(addEntry).toHaveBeenCalledTimes(1);
    });

    it('accepts (200) tokens with numeric gridX/gridY — including 0 and negatives — and persists them', async () => {
        const res = await putIndoor({
            ...STORED_INDOOR,
            players: [
                { id: 'p1', name: 'Thorin', gridX: 0, gridY: 7 },
                { id: 'gimli', name: 'Gimli', gridX: -1, gridY: 2.5 },
            ],
        });

        expect(res.status).toBe(200);
        expect(readIndoor().players).toEqual([
            { id: 'p1', name: 'Thorin', gridX: 0, gridY: 7 },
            { id: 'gimli', name: 'Gimli', gridX: -1, gridY: 2.5 },
        ]);
        expect(addEntry).not.toHaveBeenCalled();
    });

    it('baseline intact: players omitted (stored has none), empty array, and explicit null on a players-less stored doc save exactly as before', async () => {
        const omitted = await putIndoor({ ...STORED_NO_PLAYERS }, STORED_NO_PLAYERS);
        expect(omitted.status).toBe(200);

        const empty = await putIndoor({ ...STORED_INDOOR, players: [] });
        expect(empty.status).toBe(200);
        expect(readIndoor().players).toEqual([]);

        const nullOnPlayersLess = await putIndoor(
            { ...STORED_NO_PLAYERS, players: null },
            STORED_NO_PLAYERS
        );
        expect(nullOnPlayersLess.status).toBe(200);
        expect(addEntry).not.toHaveBeenCalled();
    });

    it('refuses (400) a non-array players container on a players-less stored doc (create-via-PUT twin)', async () => {
        const res = await putIndoor({ ...STORED_NO_PLAYERS, players: { 0: { name: 'Thorin' } } }, STORED_NO_PLAYERS);

        expect(res.status).toBe(400);
        expect(res.body.error).toMatch(/^Map save rejected: "players" must be a list of token objects/);
        expect(readIndoor()).toEqual(STORED_NO_PLAYERS);
        expect(addEntry).toHaveBeenCalledTimes(1);
    });

    it('an entry missing BOTH id and coordinates keeps the normalizePlayerIds refusal (order pinned: id/name first)', async () => {
        const res = await putIndoor({ ...STORED_INDOOR, players: [{ x: 1, y: 2 }] });

        expect(res.status).toBe(400);
        expect(res.body.error).toMatch(/must carry an "id" or a "name"/);
        expect(readIndoor()).toEqual(STORED_INDOOR);
    });
});

describe('maps players[] entry-shape guard — POST create lane', () => {
    it('refuses (400) a create body carrying an x/y token — no file written, one audit row', async () => {
        const res = await request(createTestApp())
            .post('/api/campaigns/test-campaign/maps')
            .send({
                name: 'BF Entry Sbx',
                type: 'indoor',
                players: [{ name: 'Hero', x: 0, y: 0 }],
            });

        expect(res.status).toBe(400);
        expect(res.body.error).toBe(
            'Map save rejected: player token "Hero" (entry 0): numeric gridX/gridY required.'
        );
        expect(mockFsState.files.has(`${MAPS_DIR}/bf-entry-sbx.json`)).toBe(false);
        expect(publishedEvents).toEqual([]);
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry.mock.calls[0][1]).toMatchObject({
            type: 'write_rejected',
            origin: 'server-validator',
            key: 'maps/bf-entry-sbx',
            reason: res.body.error,
        });
    });

    it('accepts (201) a create with numeric-coordinate tokens', async () => {
        const res = await request(createTestApp())
            .post('/api/campaigns/test-campaign/maps')
            .send({
                name: 'BF Valid Sbx',
                type: 'indoor',
                players: [{ name: 'Hero', gridX: 1, gridY: 2 }],
            });

        expect(res.status).toBe(201);
        const saved = JSON.parse(mockFsState.files.get(`${MAPS_DIR}/bf-valid-sbx.json`));
        expect(saved.players).toEqual([{ name: 'Hero', gridX: 1, gridY: 2, id: 'hero' }]);
        expect(addEntry).not.toHaveBeenCalled();
    });

    it('baseline intact: create with players omitted or empty still writes the default empty array', async () => {
        const omitted = await request(createTestApp())
            .post('/api/campaigns/test-campaign/maps')
            .send({ name: 'BF Omit Sbx', type: 'indoor' });
        expect(omitted.status).toBe(201);
        expect(JSON.parse(mockFsState.files.get(`${MAPS_DIR}/bf-omit-sbx.json`)).players).toEqual([]);

        const empty = await request(createTestApp())
            .post('/api/campaigns/test-campaign/maps')
            .send({ name: 'BF Empty Sbx', type: 'indoor', players: [] });
        expect(empty.status).toBe(201);
        expect(addEntry).not.toHaveBeenCalled();
    });
});

describe('playerTokenCoordsError is pure and never over-validates', () => {
    it('undefined doc, absent/null/empty/non-array-handled/valid players return null (or the container refusal)', () => {
        expect(playerTokenCoordsError(undefined)).toBeNull();
        expect(playerTokenCoordsError({})).toBeNull();
        expect(playerTokenCoordsError({ players: null })).toBeNull();
        expect(playerTokenCoordsError({ players: [] })).toBeNull();
        expect(playerTokenCoordsError({ players: [{ id: 'a', gridX: 0, gridY: 0 }] })).toBeNull();
        expect(playerTokenCoordsError({ players: [{ gridX: 1.5, gridY: -2 }] })).toBeNull();
    });

    it('names offenders by name, else id, else entry index; caps the list at 5 with the rest counted', () => {
        expect(playerTokenCoordsError({ players: [null] }))
            .toBe('Map save rejected: player token entry 0: numeric gridX/gridY required.');
        expect(playerTokenCoordsError({ players: [{ id: ' only-id ' }] }))
            .toBe('Map save rejected: player token "only-id" (entry 0): numeric gridX/gridY required.');

        const many = Array.from({ length: 7 }, (_, i) => ({ id: `t${i}` }));
        const error = playerTokenCoordsError({ players: many });
        expect(error).toContain('(+2 more)');
        expect(error.match(/numeric gridX\/gridY required/g)).toHaveLength(5);
    });
});

// ─── Phase 6 flight (owner ruling 2026-12-31): the altitude-shape twin ───────
// `altitudeFt` is OPTIONAL on stored rows (the clean-start field law — absent
// reads as the ground band through the client's getAltitudeFt), but a row that
// CARRIES it must carry legal feet: a real number, finite, ground-or-above.
// Strings/null/NaN are refused, never coerced (the client module's finiteFeet
// is the ONE reading both ends share). Same register as the coords guard.
describe('maps players[] altitude-shape guard (Phase 6 flight)', () => {
    it('pure: absent altitudeFt and legal numbers pass; the container-shape and null cases pass through', () => {
        expect(playerTokenAltitudeError(undefined)).toBeNull();
        expect(playerTokenAltitudeError({})).toBeNull();
        expect(playerTokenAltitudeError({ players: null })).toBeNull();
        expect(playerTokenAltitudeError({ players: [] })).toBeNull();
        // Absent field = the ground band: legal by omission.
        expect(playerTokenAltitudeError({ players: [{ id: 'a', gridX: 1, gridY: 2 }] })).toBeNull();
        expect(playerTokenAltitudeError({ players: [{ id: 'a', gridX: 1, gridY: 2, altitudeFt: 0 }] })).toBeNull();
        expect(playerTokenAltitudeError({ players: [{ id: 'a', gridX: 1, gridY: 2, altitudeFt: 30 }] })).toBeNull();
        // The coords guard owns the container shape, not this one.
        expect(playerTokenAltitudeError({ players: 'nope' })).toBeNull();
    });

    it('pure: strings, null, NaN-serialized and negative altitudes refuse with named copy + row kind', () => {
        const error = playerTokenAltitudeError({ players: [
            { id: 'a', name: 'A', gridX: 1, gridY: 2, altitudeFt: '20' },
            { id: 'b', name: 'B', gridX: 1, gridY: 2, altitudeFt: null },
            { id: 'c', name: 'C', gridX: 1, gridY: 2, altitudeFt: -5 },
        ] });
        expect(error).toBe(
            'Map save rejected: player token "A" (entry 0): altitudeFt must be a finite number of feet ≥ 0 — got string; '
            + 'player token "B" (entry 1): altitudeFt must be a finite number of feet ≥ 0 — got null; '
            + 'player token "C" (entry 2): altitudeFt must be a finite number of feet ≥ 0 — got number.'
        );
    });

    it('PUT refuses a carrying-illegal altitudeFt: named 400, disk inert, one audit row, no SSE', async () => {
        const res = await putIndoor({
            ...STORED_INDOOR,
            players: [
                { id: 'p1', name: 'Thorin', gridX: 3, gridY: 4, altitudeFt: 0 },
                { id: 'feyranger', name: 'FeyRanger', gridX: 5, gridY: 6, altitudeFt: '20' },
            ],
        });
        expect(res.status).toBe(400);
        expect(res.body.error).toBe(
            'Map save rejected: player token "FeyRanger" (entry 1): altitudeFt must be a finite number of feet ≥ 0 — got string.'
        );
        expect(readIndoor()).toEqual(STORED_INDOOR);
        expect(publishedEvents).toEqual([]);
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry.mock.calls[0][1]).toMatchObject({ type: 'write_rejected', reason: res.body.error });
    });

    it('PUT accepts legal altitudeFt rows (ground and airborne) and persists them verbatim', async () => {
        const res = await putIndoor({
            ...STORED_INDOOR,
            players: [
                { id: 'p1', name: 'Thorin', gridX: 3, gridY: 4, altitudeFt: 0 },
                { id: 'feyranger', name: 'FeyRanger', gridX: 5, gridY: 6, altitudeFt: 30 },
            ],
        });
        expect(res.status).toBe(200);
        const stored = readIndoor();
        expect(stored.players[0].altitudeFt).toBe(0);
        expect(stored.players[1].altitudeFt).toBe(30);
    });
});
