// @maintained-by-ai
// ─── Lane: create-leg players container-shape gate (fixpass#49 Cat-1, 2026-12-15) ──
// create-via-PUT (a PUT to a NONEXISTENT map slug) had no players-shape gate at
// all: the erasure guard protects a STORED doc and skips the create leg, and
// BOTH normalizePlayerIds and playerTokenCoordsError pass players: null through —
// so a hand-crafted {players: null} body wrote players: null to disk (the
// external-API-abuse face of the map-lane players-shape hardening item). The
// create leg now refuses any non-array `players` with the canonical plain-English
// 400, zero writes and one write_rejected audit row; a players-ABSENT body stays
// open (the outdoor lane never carries tokens — the erasure guard's create-leg
// openness contract) and a valid array still creates. The PUT-to-existing leg is
// UNTOUCHED: the erasure guard's players arm (array-shape semantics) owns it
// there, pinned below as the leg-separation regression. Harness mirrors
// maps.players-entry-shape-guard.test.js (mock-fs + localhostSupertest;
// './log.js' mocked so the audit appender is asserted directly).
import express from 'express';
import { request } from '../test-utils/localhostSupertest.js';
import maps, { createPlayersShapeError } from './maps.js';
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
const FRESH_FILE = `${MAPS_DIR}/fresh-map.json`;
const INDOOR_FILE = `${MAPS_DIR}/test-map.json`;

// Indoor doc shaped like the real stored fixtures (the entry-shape guard file's
// twin) — used as the create body and as the stored doc for the leg-separation pins.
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

// A stored doc that never carries a players array (the create-via-PUT twin's
// PUT-to-existing counterpart): the create-leg gate must NEVER run on a leg
// with a stored doc, so this fixture keeps that separation pinned.
const STORED_NO_PLAYERS = { ...STORED_INDOOR };
delete STORED_NO_PLAYERS.players;

function createTestApp() {
    const app = express();
    app.use(express.json());
    app.use(maps);
    return app;
}

// create-via-PUT: no stored doc at the slug.
const putFresh = (body, slug = 'fresh-map') =>
    request(createTestApp()).put(`/api/campaigns/test-campaign/maps/${slug}`).send(body);

const putExisting = (body, stored, slug = 'test-map') => {
    mockFsState.files.set(`${MAPS_DIR}/${slug}.json`, JSON.stringify(stored));
    return request(createTestApp()).put(`/api/campaigns/test-campaign/maps/${slug}`).send(body);
};

const readMock = (file) => JSON.parse(mockFsState.files.get(file));

beforeEach(() => {
    mockFsState.exists.clear();
    mockFsState.files.clear();
    publishedEvents = [];
    vi.clearAllMocks();
    mockFsState.exists.add(MAPS_DIR);
});

describe('maps create-leg players container-shape gate — create-via-PUT (no stored doc)', () => {
    it('refuses (400) a hand-crafted {players: null} create — field named, disk untouched, one audit row', async () => {
        const res = await putFresh({ players: null });

        expect(res.status).toBe(400);
        expect(res.body.error).toBe(
            'Map save rejected: "players" must be a list of player token objects — got null.'
        );
        expect(mockFsState.files.has(FRESH_FILE)).toBe(false);
        expect(publishedEvents).toEqual([]);
        expect(addEntry).toHaveBeenCalledTimes(1);
        const [campaign, entry] = addEntry.mock.calls[0];
        expect(campaign).toBe('test-campaign');
        expect(entry).toMatchObject({
            type: 'write_rejected',
            origin: 'server-validator',
            key: 'maps/fresh-map',
            reason: res.body.error,
        });
        expect(entry.description).toContain('fresh-map');
        expect(entry.description).toContain(res.body.error);
    });

    it('refuses (400) the other non-array containers (object, string) with the same register', async () => {
        const asObject = await putFresh({ ...STORED_INDOOR, name: 'fresh-map', players: { 0: { name: 'Thorin' } } });
        expect(asObject.status).toBe(400);
        expect(asObject.body.error).toBe(
            'Map save rejected: "players" must be a list of player token objects — got object.'
        );

        const asString = await putFresh({ ...STORED_INDOOR, name: 'fresh-map', players: 'thorin' });
        expect(asString.status).toBe(400);
        expect(asString.body.error).toBe(
            'Map save rejected: "players" must be a list of player token objects — got string.'
        );
        expect(mockFsState.files.has(FRESH_FILE)).toBe(false);
    });

    it('creates (200) a valid array body and persists the tokens byte-shape', async () => {
        const res = await putFresh({ ...STORED_INDOOR, name: 'fresh-map' });

        expect(res.status).toBe(200);
        expect(readMock(FRESH_FILE).players).toEqual([
            { id: 'p1', name: 'Thorin', gridX: 3, gridY: 4 },
        ]);
        expect(publishedEvents.some((e) => e.key === 'map-data-test-campaign-fresh-map')).toBe(true);
        expect(addEntry).not.toHaveBeenCalled();
    });

    it('keeps the create leg open to a players-ABSENT partial body (erasure-guard contract, indoor)', async () => {
        const res = await putFresh({ type: 'indoor', gridSize: 30, name: 'fresh-map' });

        expect(res.status).toBe(200);
        expect(mockFsState.files.has(FRESH_FILE)).toBe(true);
        expect(addEntry).not.toHaveBeenCalled();
    });

    it('keeps the outdoor create leg (players key absent) working', async () => {
        const res = await putFresh({ type: 'outdoor', gridSize: 20, name: 'fresh-map' });

        expect(res.status).toBe(200);
        expect(readMock(FRESH_FILE).type).toBe('outdoor');
        expect(addEntry).not.toHaveBeenCalled();
    });
});

describe('maps create-leg players container-shape gate — PUT-to-existing leg untouched', () => {
    it('stored players array + {players: null} still rides the ERASURE guard refusal, not the create gate', async () => {
        const res = await putExisting({ ...STORED_INDOOR, players: null }, STORED_INDOOR);

        expect(res.status).toBe(400);
        expect(res.body.error).toMatch(/^Map save rejected: a whole-map save must include/);
        expect(res.body.error).not.toMatch(/must be a list of player token objects/);
        expect(readMock(INDOOR_FILE)).toEqual(STORED_INDOOR);
    });

    it('players-less stored doc + {players: null} still 200s — the create gate never runs on this leg', async () => {
        const res = await putExisting({ ...STORED_NO_PLAYERS, players: null }, STORED_NO_PLAYERS);

        expect(res.status).toBe(200);
        expect(addEntry).not.toHaveBeenCalled();
    });
});

describe('createPlayersShapeError is pure and never over-validates', () => {
    it('null/array/non-object bodies, the absent key and arrays return null', () => {
        expect(createPlayersShapeError(null)).toBeNull();
        expect(createPlayersShapeError([])).toBeNull();
        expect(createPlayersShapeError('nope')).toBeNull();
        expect(createPlayersShapeError({})).toBeNull();
        expect(createPlayersShapeError({ type: 'outdoor', gridSize: 20 })).toBeNull();
        expect(createPlayersShapeError({ players: [] })).toBeNull();
        expect(createPlayersShapeError({ players: [{ id: 'p1', gridX: 1, gridY: 2 }] })).toBeNull();
    });

    it('null/object/string/number players values return the plain-English refusal naming the field', () => {
        expect(createPlayersShapeError({ players: null }))
            .toBe('Map save rejected: "players" must be a list of player token objects — got null.');
        expect(createPlayersShapeError({ players: { 0: {} } }))
            .toBe('Map save rejected: "players" must be a list of player token objects — got object.');
        expect(createPlayersShapeError({ players: 'thorin' }))
            .toBe('Map save rejected: "players" must be a list of player token objects — got string.');
        expect(createPlayersShapeError({ players: 5 }))
            .toBe('Map save rejected: "players" must be a list of player token objects — got number.');
    });
});