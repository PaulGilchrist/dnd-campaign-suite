// @maintained-by-ai
// ─── Lane: placedEncounters map-doc field (hex-crawl-travel-rework R7) ─
// The outdoor doc gains the top-level `placedEncounters` field — the GM's
// authored ambush placements `[{ id, encounterId, col, row, repeat,
// consumed?, visible? }]`. Three laws pinned here, in the maps.outdoor-put-editor-guard
// idiom: (1) the field passes the whole-doc PUT and persists (it joined
// MAP_DOC_TOP_LEVEL_KEYS + the buildHexEnvelope carry); (2) a visitor PUT
// that changes ANY placedEncounters bytes — add, mutate, or remove — 403s
// exactly like a terrain paint (outdoorEditorDelta editor scope: placement
// is a GM act), while the honest echo of the stored list rides the
// party-travel lane untouched; (3) an unrelated GM edit CARRIES the field
// instead of clobbering it. Plus the rows' shape register (the falloff math
// premises integer col/row — a malformed row would silently never guard a
// hex), first offender wins, one 400, zero bytes written.
import express from 'express';
import fs from 'fs';
import { request } from '../test-utils/localhostSupertest.js';
import maps from './maps.js';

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

const FOREIGN_HOST = '192.168.0.224';
const MAPS_DIR = '/mock/campaigns/test-campaign/maps';
const HEX_FILE = `${MAPS_DIR}/north-reach.json`;

// One authored placement row — the canonical shape the map-side drag door
// writes (encounter-map-bindings: `visible: false` = the ambush-safe hidden
// default) and the travel fire lane consumes.
const PLACED_ENTRY = { id: 'place-1', encounterId: 'goblin-ambush', col: 3, row: 4, repeat: false, visible: false };
// A stored doc that already carries a placement (the carry/echo fixtures).
const STORED_WITH_PLACEMENT = {
    displayName: 'North Reach',
    name: 'north-reach',
    type: 'outdoor',
    gridSize: 8,
    miPerHex: 6,
    terrain: { '0,0': 'plains', '1,0': 'forest' },
    pois: [],
    placedEncounters: [PLACED_ENTRY],
    zoom: 1,
    panX: 0,
    panY: 0,
};

// The hex useMapLoader.buildHexEnvelope shape (the 16-key envelope mirror of
// maps.outdoor-put-editor-guard.test.js), with the placed list as the only
// variable.
function hexEnvelope(overrides = {}) {
    return {
        type: 'outdoor',
        displayName: 'North Reach',
        gridSize: 8,
        miPerHex: 6,
        terrain: { '0,0': 'plains', '1,0': 'forest' },
        rivers: [],
        roads: [],
        pois: [],
        placedEncounters: [],
        zoom: 1,
        panX: 0,
        panY: 0,
        marchingOrder: [],
        partyPosition: { col: 8, row: 4 },
        weather: null,
        travelState: null,
        ...overrides,
    };
}

function createTestApp() {
    const app = express();
    app.use(express.json());
    app.use(maps);
    return app;
}

function seedHexDoc(doc = {
    displayName: 'North Reach',
    name: 'north-reach',
    type: 'outdoor',
    gridSize: 8,
    miPerHex: 6,
    terrain: { '0,0': 'plains', '1,0': 'forest' },
    pois: [],
    zoom: 1,
    panX: 0,
    panY: 0,
}) {
    mockFsState.exists.add(MAPS_DIR);
    mockFsState.files.set(HEX_FILE, JSON.stringify(doc));
}

beforeEach(() => {
    mockFsState.exists.clear();
    mockFsState.files.clear();
    publishedEvents = [];
    vi.clearAllMocks();
});

describe('maps PUT — placedEncounters lane (R7 GM-authored placements)', () => {
    describe('localhost (GM)', () => {
        it('passes the placedEncounters field through the whole-doc PUT and persists it', async () => {
            seedHexDoc();
            const res = await request(createTestApp())
                .put('/api/campaigns/test-campaign/maps/north-reach')
                .set('Host', 'localhost')
                .send(hexEnvelope({ placedEncounters: [PLACED_ENTRY] }));

            expect(res.status).toBe(200);
            const saved = JSON.parse(mockFsState.files.get(HEX_FILE));
            expect(saved.placedEncounters).toEqual([PLACED_ENTRY]);
        });

        it('passes a REVEALED placement (visible: true) through and persists it verbatim', async () => {
            seedHexDoc();
            const res = await request(createTestApp())
                .put('/api/campaigns/test-campaign/maps/north-reach')
                .set('Host', 'localhost')
                .send(hexEnvelope({ placedEncounters: [{ ...PLACED_ENTRY, visible: true }] }));

            expect(res.status).toBe(200);
            const saved = JSON.parse(mockFsState.files.get(HEX_FILE));
            expect(saved.placedEncounters[0].visible).toBe(true);
        });

        it('carries placedEncounters through an unrelated GM edit (terrain repaint) — carry, not clobber', async () => {
            seedHexDoc(STORED_WITH_PLACEMENT);
            const painted = { ...STORED_WITH_PLACEMENT.terrain, '6,2': 'mountain' };
            const res = await request(createTestApp())
                .put('/api/campaigns/test-campaign/maps/north-reach')
                .set('Host', 'localhost')
                .send(hexEnvelope({
                    terrain: painted,
                    pois: [],
                    placedEncounters: STORED_WITH_PLACEMENT.placedEncounters,
                }));

            expect(res.status).toBe(200);
            const saved = JSON.parse(mockFsState.files.get(HEX_FILE));
            expect(saved.terrain).toEqual(painted);
            expect(saved.placedEncounters).toEqual([PLACED_ENTRY]);
        });

        it.each([
            ['non-array container', { placedEncounters: { id: 'x' } }],
            ['non-object row', { placedEncounters: ['3,4'] }],
            ['missing id', { placedEncounters: [{ encounterId: 'goblin-ambush', col: 3, row: 4 }] }],
            ['missing encounterId', { placedEncounters: [{ id: 'place-1', col: 3, row: 4 }] }],
            ['non-integer col', { placedEncounters: [{ id: 'place-1', encounterId: 'goblin-ambush', col: '3', row: 4 }] }],
            ['non-boolean repeat', { placedEncounters: [{ id: 'place-1', encounterId: 'goblin-ambush', col: 3, row: 4, repeat: 'yes' }] }],
            ['non-boolean visible', { placedEncounters: [{ id: 'place-1', encounterId: 'goblin-ambush', col: 3, row: 4, visible: 'yes' }] }],
        ])('refuses a %s with the canonical-shape 400 and writes nothing', async (_label, overrides) => {
            seedHexDoc();
            const seededBytes = mockFsState.files.get(HEX_FILE);
            const res = await request(createTestApp())
                .put('/api/campaigns/test-campaign/maps/north-reach')
                .set('Host', 'localhost')
                .send(hexEnvelope(overrides));

            expect(res.status).toBe(400);
            expect(res.body.error).toMatch(/Map save rejected: /);
            expect(fs.writeFileSync).not.toHaveBeenCalled();
            expect(mockFsState.files.get(HEX_FILE)).toBe(seededBytes);
        });
    });

    describe('non-localhost (network client)', () => {
        it('403s a placedEncounters ADD delta and writes nothing (placement is a GM act)', async () => {
            seedHexDoc();
            const res = await request(createTestApp())
                .put('/api/campaigns/test-campaign/maps/north-reach')
                .set('Host', FOREIGN_HOST)
                .send(hexEnvelope({ placedEncounters: [PLACED_ENTRY] }));

            expect(res.status).toBe(403);
            expect(res.body.error).toBe('Access denied: GM-only feature');
            expect(fs.writeFileSync).not.toHaveBeenCalled();
            expect(publishedEvents).toHaveLength(0);
        });

        it('403s a placedEncounters MUTATE delta (repeat toggle flipped)', async () => {
            seedHexDoc(STORED_WITH_PLACEMENT);
            const res = await request(createTestApp())
                .put('/api/campaigns/test-campaign/maps/north-reach')
                .set('Host', FOREIGN_HOST)
                .send(hexEnvelope({
                    placedEncounters: [{ ...PLACED_ENTRY, repeat: true }],
                }));

            expect(res.status).toBe(403);
            expect(fs.writeFileSync).not.toHaveBeenCalled();
        });

        it('403s a placedEncounters REMOVAL delta (emptying the stored list)', async () => {
            seedHexDoc(STORED_WITH_PLACEMENT);
            const res = await request(createTestApp())
                .put('/api/campaigns/test-campaign/maps/north-reach')
                .set('Host', FOREIGN_HOST)
                .send(hexEnvelope({ placedEncounters: [] }));

            expect(res.status).toBe(403);
            expect(fs.writeFileSync).not.toHaveBeenCalled();
        });

        it('passes the honest echo — stored placedEncounters unchanged + party-travel drift — 200', async () => {
            seedHexDoc(STORED_WITH_PLACEMENT);
            const res = await request(createTestApp())
                .put('/api/campaigns/test-campaign/maps/north-reach')
                .set('Host', FOREIGN_HOST)
                .send(hexEnvelope({
                    placedEncounters: STORED_WITH_PLACEMENT.placedEncounters,
                    partyPosition: { col: 9, row: 4 },
                    travelState: { travelMode: 'planning' },
                }));

            expect(res.status).toBe(200);
            const saved = JSON.parse(mockFsState.files.get(HEX_FILE));
            expect(saved.placedEncounters).toEqual([PLACED_ENTRY]);
            expect(saved.partyPosition).toEqual({ col: 9, row: 4 });
        });

        it('treats a missing stored placedEncounters as empty (a plain echo never 403s)', async () => {
            seedHexDoc();
            const res = await request(createTestApp())
                .put('/api/campaigns/test-campaign/maps/north-reach')
                .set('Host', FOREIGN_HOST)
                .send(hexEnvelope({ panY: 5 }));
            expect(res.status).toBe(200);
        });
    });
});
