// @maintained-by-ai 2026-12-16
// ─── Lane: settlement map kind — create/list/PUT authority/sweeps (settlement-maps plan §3.4) ─
// The THIRD map type rides the same file+SSE lanes as indoor/outdoor, with its
// own register: the settlement create builder + grid clamp, the settlement row
// guards (scale enums, cell-run roads, building rows), the settlement erasure
// arm, the GM-only editor-delta authority with the all-tab players[] lane
// (owner ruling 8 — the /spell-overlay trust precedent), the list-row
// settlementId exposure for the sidebar Open-Map lookup, and the DELETE
// dangling-link sweep extended to building rows. Mirrors
// maps.outdoor-put-editor-guard.test.js (foreign-Host via .set('Host')).
import express from 'express';
import { request } from '../test-utils/localhostSupertest.js';
import maps from './maps.js';

const mockFsState = { exists: new Set(), files: new Map() };
let publishedEvents = [];
let auditEntries = [];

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
        // Real-fs law: string names by default, Dirent-shaped entries under
        // { withFileTypes: true } (the /maps list route filters on isFile()).
        readdirSync: vi.fn((p, opts) => {
            const dir = p.endsWith('/') ? p : `${p}/`;
            const names = [...mockFsState.files.keys()]
                .filter((k) => k.startsWith(dir))
                .map((k) => k.slice(dir.length));
            if (opts && opts.withFileTypes) return names.map((name) => ({ name, isFile: () => true }));
            return names;
        }),
    };
    return { default: impl, ...impl };
});

vi.mock('../utils/campaignPaths.js', () => ({
    campaignMapsDir: (name) => `/mock/campaigns/${name}/maps`,
    campaignImagesDir: (name) => `/mock/campaigns/${name}/images`,
    normalizeMapFile: (name) => (name.endsWith('.json') ? name : `${name}.json`),
}));

vi.mock('../utils/changeData.js', () => ({
    warnIfNewTopLevelKey: vi.fn(),
    publish: vi.fn((key, data, campaign) => { publishedEvents.push({ key, data, campaign }); }),
    activeMaps: new Map(),
    characterChangeData: new Map(),
    markDirty: vi.fn(),
}));

// The audit seam (auditWriteRejected → addEntry): captured so every refusal
// test can assert its ONE write_rejected row instead of console noise.
vi.mock('./log.js', () => ({
    addEntry: vi.fn((campaign, entry) => { auditEntries.push({ campaign, entry }); }),
}));

const FOREIGN_HOST = '192.168.0.224';
const MAPS_DIR = '/mock/campaigns/test-campaign/maps';
const TOWN_FILE = `${MAPS_DIR}/phandalin.json`;

const STORED_BUILDING = {
    id: 'b1', type: 'inn', name: 'The Prancing Pony',
    x: 10, y: 28, w: 4, h: 3, rotation: 0, autoFacing: true, visible: true, linkedMap: null,
};

// The stored settlement document — the exact shape the create builder writes.
const STORED_TOWN = {
    displayName: 'Phandalin',
    name: 'phandalin',
    type: 'settlement',
    gridSize: 60,
    feetPerCell: 10,
    settlementId: 'Ironhaven',
    roads: [{ id: 'r1', cells: ['2,30', '3,30', '4,30'], width: 1, surface: 'dirt' }],
    buildings: [STORED_BUILDING],
    players: [{ id: 'thorin', name: 'Thorin', gridX: 5, gridY: 5 }],
    placedItems: [],
    zoom: 1,
    panX: 0,
    panY: 0,
};

// The whole-doc envelope the settlement loader PUTs (every guarded key + the
// view trio), overridable per test.
const townEnvelope = (overrides = {}) => ({
    type: 'settlement',
    displayName: 'Phandalin',
    name: 'phandalin',
    gridSize: 60,
    feetPerCell: 10,
    settlementId: 'Ironhaven',
    roads: STORED_TOWN.roads,
    buildings: STORED_TOWN.buildings,
    players: STORED_TOWN.players,
    placedItems: [],
    zoom: 1,
    panX: 0,
    panY: 0,
    ...overrides,
});

function createTestApp() {
    const app = express();
    app.use(express.json());
    app.use(maps);
    return app;
}

function seedTownDoc() {
    mockFsState.exists.add(MAPS_DIR);
    mockFsState.files.set(TOWN_FILE, JSON.stringify(STORED_TOWN));
}

const readMap = (slug) => JSON.parse(mockFsState.files.get(`${MAPS_DIR}/${slug}.json`));
const readTown = () => readMap('phandalin');

const createTown = (body) =>
    request(createTestApp()).post('/api/campaigns/test-campaign/maps').send(body);

const putTown = (body, host) => {
    const req = request(createTestApp()).put('/api/campaigns/test-campaign/maps/phandalin');
    return (host ? req.set('Host', host) : req).send(body);
};

beforeEach(() => {
    mockFsState.exists.clear();
    mockFsState.files.clear();
    publishedEvents = [];
    auditEntries = [];
    vi.clearAllMocks();
});

describe('maps - settlement create lane (GM)', () => {
    it('stamps the canonical empty document (defaults: gridSize 60, feetPerCell 10, empty lanes)', async () => {
        mockFsState.exists.add(MAPS_DIR);
        const res = await createTown({ name: 'Phandalin', type: 'settlement' });

        expect(res.status).toBe(201);
        const saved = readTown();
        expect(saved).toMatchObject({
            displayName: 'Phandalin',
            name: 'phandalin',
            type: 'settlement',
            gridSize: 60,
            feetPerCell: 10,
            roads: [],
            buildings: [],
            players: [],
            placedItems: [],
            zoom: 1,
            panX: 0,
            panY: 0,
        });
        // The optional 1:1 settlement link is ABSENT when not provided (the
        // canonical unbound shape — key absence, never null).
        expect('settlementId' in saved).toBe(false);
        expect(publishedEvents.some(e => e.key === 'maps-list-test-campaign')).toBe(true);
    });

    it('carries the creation choices verbatim (feetPerCell, gridSize, settlementId)', async () => {
        mockFsState.exists.add(MAPS_DIR);
        const res = await createTown({ name: 'Neverwinter', type: 'settlement', feetPerCell: 15, gridSize: 40, settlementId: 'Neverwinter' });

        expect(res.status).toBe(201);
        expect(readMap('neverwinter')).toMatchObject({ feetPerCell: 15, gridSize: 40, settlementId: 'Neverwinter' });
        expect(res.body.gridSize).toBe(40);
    });

    it('clamps an oversized grid with the honest echo (20..120 law)', async () => {
        mockFsState.exists.add(MAPS_DIR);
        const res = await createTown({ name: 'Big Town', type: 'settlement', gridSize: 500 });

        expect(res.status).toBe(201);
        expect(readMap('big-town').gridSize).toBe(120);
        expect(res.body.clamped).toBe(true);
    });

    it('400s a non-enum feetPerCell — nothing written', async () => {
        mockFsState.exists.add(MAPS_DIR);
        const res = await createTown({ name: 'Bad Scale', type: 'settlement', feetPerCell: 7 });

        expect(res.status).toBe(400);
        expect(res.body.error).toMatch(/"feetPerCell" must be one of: 5, 10, 15, 20/);
        expect(mockFsState.files.has(`${MAPS_DIR}/bad-scale.json`)).toBe(false);
        // ONE write_rejected audit row names the refusal (the audit-lane law).
        expect(auditEntries).toHaveLength(1);
        expect(auditEntries[0].entry).toMatchObject({ type: 'write_rejected', key: 'maps/bad-scale' });
    });

    it('400s a blank settlementId — the unbound shape is ABSENCE, never ""', async () => {
        mockFsState.exists.add(MAPS_DIR);
        const res = await createTown({ name: 'Blank Bind', type: 'settlement', settlementId: '  ' });

        expect(res.status).toBe(400);
        expect(res.body.error).toMatch(/"settlementId"/);
    });

    it.each([
        ['unknown type', { type: 'dragon' }, /"type" must be one of/],
        ['blank name', { name: '' }, /"name" must be a non-empty string/],
        ['string x', { x: '5' }, /"x" must be a grid column/],
        ['zero w', { w: 0 }, /"w" must be an integer of at least 1 cell/],
        ['rotation out of range', { rotation: 999 }, /"rotation" must be a number between 0 and 360/],
        // id: null rides the spread verbatim — typeof null is 'object', so the
        // guard's non-empty-string check names it exactly like an absent id.
        ['null id', { id: null }, /"id" must be a non-empty string/],
    ])('400s a building row with %s — nothing written', async (_label, overrides, pattern) => {
        mockFsState.exists.add(MAPS_DIR);
        const row = { ...STORED_BUILDING, ...overrides };
        const res = await createTown({ name: 'Bad Build', type: 'settlement', buildings: [row] });

        expect(res.status).toBe(400);
        expect(res.body.error).toMatch(pattern);
        expect(mockFsState.files.has(`${MAPS_DIR}/bad-build.json`)).toBe(false);
    });

    it('400s an off-grid building anchor (bounds against the stored gridSize)', async () => {
        mockFsState.exists.add(MAPS_DIR);
        const res = await createTown({
            name: 'Off Grid', type: 'settlement', gridSize: 30,
            buildings: [{ ...STORED_BUILDING, x: 40 }],
        });

        expect(res.status).toBe(400);
        expect(res.body.error).toMatch(/"x" must be a grid column \(0\.\.29\)/);
    });

    it('400s two buildings whose occupied cells collide — the overlap law (plan §9.14)', async () => {
        mockFsState.exists.add(MAPS_DIR);
        const res = await createTown({
            name: 'Overlapping', type: 'settlement',
            buildings: [
                STORED_BUILDING, // x10–13
                { ...STORED_BUILDING, id: 'b2', name: 'Neighbour Inn', x: 13 }, // x13–16
            ],
        });

        expect(res.status).toBe(400);
        expect(res.body.error).toMatch(/occupy the same cells/);
        expect(res.body.error).toContain('The Prancing Pony');
        expect(res.body.error).toContain('Neighbour Inn');
        expect(mockFsState.files.has(`${MAPS_DIR}/overlapping.json`)).toBe(false);
    });

    it.each([
        ['non-string cell', { cells: ['abc'] }, /"x,y" cell string/],
        ['bad width', { width: 3 }, /"width" must be one of: 1, 1\.5, 2/],
        ['bad surface', { surface: 'asphalt' }, /"surface" must be one of: dirt, cobble/],
        ['off-grid cell', { cells: ['99,99'] }, /outside the map's 60×60 grid/],
    ])('400s a road row with %s', async (_label, overrides, pattern) => {
        mockFsState.exists.add(MAPS_DIR);
        const res = await createTown({ name: 'Bad Road', type: 'settlement', roads: [{ id: 'r1', cells: ['2,30'], ...overrides }] });

        expect(res.status).toBe(400);
        expect(res.body.error).toMatch(pattern);
    });

    it('normalizes player token ids on the create lane (shared players law)', async () => {
        mockFsState.exists.add(MAPS_DIR);
        const res = await createTown({
            name: 'Token Town', type: 'settlement',
            players: [{ name: 'ElderPaladin', gridX: 1, gridY: 1 }],
        });

        expect(res.status).toBe(201);
        expect(readMap('token-town').players[0].id).toBe('elderpaladin');
    });
});

describe('maps - settlement list rows', () => {
    it('exposes type + settlementId for a bound settlement map; omits the key when unbound', async () => {
        mockFsState.exists.add(MAPS_DIR);
        mockFsState.files.set(TOWN_FILE, JSON.stringify(STORED_TOWN));
        mockFsState.files.set(`${MAPS_DIR}/unbound-town.json`, JSON.stringify({ ...STORED_TOWN, name: 'unbound-town', settlementId: undefined }));
        mockFsState.files.set(`${MAPS_DIR}/cave.json`, JSON.stringify({ type: 'indoor', gridSize: 30 }));

        const res = await request(createTestApp()).get('/api/campaigns/test-campaign/maps');

        expect(res.status).toBe(200);
        const rows = Object.fromEntries(res.body.maps.map(m => [m.slug, m]));
        expect(rows.phandalin).toMatchObject({ type: 'settlement', settlementId: 'Ironhaven' });
        expect(rows['unbound-town']).toMatchObject({ type: 'settlement' });
        expect('settlementId' in rows['unbound-town']).toBe(false);
        expect(rows.cave).toMatchObject({ type: 'indoor' });
    });
});

describe('maps - settlement PUT (GM localhost)', () => {
    it('saves a full document and publishes the map-data lane', async () => {
        seedTownDoc();
        const res = await putTown(townEnvelope({ panX: 12 }));

        expect(res.status).toBe(200);
        expect(readTown().panX).toBe(12);
        expect(publishedEvents.some(e => e.key === 'map-data-test-campaign-phandalin')).toBe(true);
    });

    it('clamps gridSize through the settlement law (500 → 120) with the honest echo', async () => {
        seedTownDoc();
        const res = await putTown(townEnvelope({ gridSize: 500 }));

        expect(res.status).toBe(200);
        expect(readTown().gridSize).toBe(120);
        expect(res.body.clamped).toBe(true);
    });

    it('400s a non-enum feetPerCell and an unknown top-level field', async () => {
        seedTownDoc();
        const scale = await putTown(townEnvelope({ feetPerCell: 7 }));
        expect(scale.status).toBe(400);
        expect(scale.body.error).toMatch(/"feetPerCell"/);

        const bogus = await putTown({ ...townEnvelope(), bogusField: 1 });
        expect(bogus.status).toBe(400);
        expect(bogus.body.error).toMatch(/unknown map field\(s\): "bogusField"/);
        expect(readTown()).toEqual(STORED_TOWN); // byte-inert
    });

    it('400s a body omitting the guarded settlement fields, naming every one', async () => {
        seedTownDoc();
        const stripped = { ...STORED_TOWN };
        for (const key of ['feetPerCell', 'roads', 'buildings', 'players', 'placedItems']) delete stripped[key];

        const res = await putTown(stripped);

        expect(res.status).toBe(400);
        for (const key of ['feetPerCell', 'roads', 'buildings', 'players', 'placedItems']) {
            expect(res.body.error).toContain(`"${key}"`);
        }
        expect(readTown()).toEqual(STORED_TOWN);
    });

    it('the sanctioned unbind lane: omitting settlementId drops the key (200)', async () => {
        seedTownDoc();
        const body = townEnvelope();
        delete body.settlementId;

        const res = await putTown(body);

        expect(res.status).toBe(200);
        expect('settlementId' in readTown()).toBe(false);
    });

    it('400s an overlap the client law should have refused — the backstop, byte-inert', async () => {
        seedTownDoc();
        const res = await putTown(townEnvelope({
            buildings: [
                STORED_BUILDING, // x10–13
                { ...STORED_BUILDING, id: 'b2', name: 'Neighbour Inn', x: 13 }, // x13–16
            ],
        }));

        expect(res.status).toBe(400);
        expect(res.body.error).toMatch(/occupy the same cells/);
        expect(readTown()).toEqual(STORED_TOWN); // byte-inert
        // ONE write_rejected audit row names the refusal (the audit-lane law).
        expect(auditEntries).toHaveLength(1);
        expect(auditEntries[0].entry).toMatchObject({ type: 'write_rejected', key: 'maps/phandalin' });
    });

    it('saves TOUCHING buildings (200) — the law is disjoint CELLS, not disjoint bounding boxes', async () => {
        seedTownDoc();
        const res = await putTown(townEnvelope({
            buildings: [
                STORED_BUILDING, // x10–13
                { ...STORED_BUILDING, id: 'b2', name: 'Neighbour Inn', x: 14 }, // x14–17
            ],
        }));

        expect(res.status).toBe(200);
        expect(readTown().buildings).toHaveLength(2);
    });
});

describe('maps - settlement PUT authority (the all-tab players[] lane, owner ruling 8)', () => {
    it.each([
        ['roads', { roads: [] }],
        ['buildings', { buildings: [] }],
        ['placedItems', { placedItems: [{ id: 'npc1', type: 'npc', gridX: 1, gridY: 1, visible: true }] }],
        ['gridSize', { gridSize: 40 }],
        ['feetPerCell', { feetPerCell: 20 }],
        ['settlementId (a visitor cannot unbind)', {}],
    ])('403s a visitor %s delta — disk byte-inert, zero publishes', async (_label, overrides) => {
        seedTownDoc();
        const body = townEnvelope(overrides);
        if (overrides.settlementId === undefined && _label.includes('unbind')) delete body.settlementId;

        const res = await putTown(body, FOREIGN_HOST);

        expect(res.status).toBe(403);
        expect(res.body.error).toBe('Access denied: GM-only feature');
        expect(readTown()).toEqual(STORED_TOWN);
        expect(publishedEvents).toHaveLength(0);
        // The authority refusal stamps its ONE gm-guard audit row.
        expect(auditEntries).toHaveLength(1);
        expect(auditEntries[0].entry).toMatchObject({ type: 'write_rejected', origin: 'gm-guard', key: 'maps/phandalin' });
        expect(auditEntries[0].entry.reason).toContain('settlement editor fields');
    });

    it('accepts a visitor players[] token move — 200, persisted, editor bytes echoed untouched', async () => {
        seedTownDoc();
        const res = await putTown(townEnvelope({
            players: [{ id: 'thorin', name: 'Thorin', gridX: 9, gridY: 9 }],
            zoom: 1.5,
            panX: -30,
        }), FOREIGN_HOST);

        expect(res.status).toBe(200);
        const saved = readTown();
        expect(saved.players[0]).toMatchObject({ gridX: 9, gridY: 9 });
        expect(saved.zoom).toBe(1.5);
        expect(saved.panX).toBe(-30);
        expect(saved.roads).toEqual(STORED_TOWN.roads);
        expect(saved.buildings).toEqual(STORED_TOWN.buildings);
        expect(saved.feetPerCell).toBe(10);
        expect(publishedEvents.some(e => e.key === 'map-data-test-campaign-phandalin')).toBe(true);
    });

    it('deny-safes a visitor create-via-PUT onto a missing settlement document', async () => {
        mockFsState.exists.add(MAPS_DIR); // file absent
        const res = await putTown(townEnvelope({ displayName: 'Ghost Town', name: 'ghost-town' }), FOREIGN_HOST);

        expect(res.status).toBe(403);
        expect(mockFsState.files.has(`${MAPS_DIR}/phandalin.json`)).toBe(false);
    });
});

describe('maps - settlement row registers are kind-exclusive', () => {
    it('400s outdoor-shaped roads (hexes) on a settlement doc with the settlement register', async () => {
        seedTownDoc();
        const res = await putTown(townEnvelope({ roads: [{ id: 'r1', hexes: ['2,30', '3,30'] }] }));

        expect(res.status).toBe(400);
        expect(res.body.error).toMatch(/must carry "cells"/);
    });

    it('400s settlement-shaped roads (cells) on an outdoor doc with the hex register (control)', async () => {
        mockFsState.exists.add(MAPS_DIR);
        mockFsState.files.set(`${MAPS_DIR}/north-reach.json`, JSON.stringify({
            type: 'outdoor', displayName: 'North Reach', name: 'north-reach', gridSize: 8, miPerHex: 6,
            terrain: {}, roads: [{ id: 'r1', cells: ['2,3', '3,3'] }], pois: [],
        }));
        const res = await request(createTestApp())
            .put('/api/campaigns/test-campaign/maps/north-reach')
            .send({
                type: 'outdoor', gridSize: 8, miPerHex: 6, terrain: {},
                roads: [{ id: 'r1', cells: ['2,3', '3,3'] }], pois: [],
            });

        expect(res.status).toBe(400);
        expect(res.body.error).toMatch(/must carry "hexes"/);
    });
});

describe('maps - DELETE dangling-link sweep reaches settlement buildings', () => {
    it('nulls a settlement building linkedMap when the interior map is deleted, and publishes', async () => {
        seedTownDoc();
        mockFsState.files.set(TOWN_FILE, JSON.stringify({
            ...STORED_TOWN,
            buildings: [{ ...STORED_BUILDING, linkedMap: 'Old Mill Interior' }],
        }));
        mockFsState.files.set(`${MAPS_DIR}/old-mill-interior.json`, JSON.stringify({ type: 'indoor', gridSize: 30 }));

        const res = await request(createTestApp()).delete('/api/campaigns/test-campaign/maps/old-mill-interior');

        expect(res.status).toBe(200);
        expect(readTown().buildings[0].linkedMap).toBeNull();
        expect(publishedEvents.some(e => e.key === 'map-data-test-campaign-phandalin')).toBe(true);
    });

    it('leaves a valid building link untouched when a DIFFERENT map is deleted', async () => {
        seedTownDoc();
        mockFsState.files.set(TOWN_FILE, JSON.stringify({
            ...STORED_TOWN,
            buildings: [{ ...STORED_BUILDING, linkedMap: 'Old Mill Interior' }],
        }));
        mockFsState.files.set(`${MAPS_DIR}/some-cave.json`, JSON.stringify({ type: 'indoor', gridSize: 30 }));

        const res = await request(createTestApp()).delete('/api/campaigns/test-campaign/maps/some-cave');

        expect(res.status).toBe(200);
        expect(readTown().buildings[0].linkedMap).toBe('Old Mill Interior');
        expect(publishedEvents.some(e => e.key === 'map-data-test-campaign-phandalin')).toBe(false);
    });
});
