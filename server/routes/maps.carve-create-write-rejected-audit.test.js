// @maintained-by-ai
// ─── Lane: carve + create-map write_rejected audit (bug-carve-create-refusals-unaudited) ─
// The world-atlas carve lane and the campaign create-map lane answered every
// GM-gate 403 and shape/name/dupe/bounds/integer/unknown-preset 400 with ZERO
// audit rows, while the sibling whole-doc PUT lane stamps exactly one
// write_rejected row per refusal (owner law since 73a6cae70). Every refusal
// branch now routes through the one auditWriteRejected seam: exactly ONE
// {type:'write_rejected', origin, key:'maps/<name>', reason, description} row
// naming the requested map with the verbatim refusal copy — origin 'gm-guard'
// for the 403s, 'server-validator' for the 400s; successes and parse failures
// that never reach the route stamp nothing. Harness mirrors
// maps.put-write-rejected-audit.test.js (mock-fs + localhostSupertest,
// './log.js' mocked so the audit appender is asserted directly) and the atlas
// fixtures from maps-carve.test.js.
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { request } from '../test-utils/localhostSupertest.js';
import maps from './maps.js';
import { addEntry } from './log.js';

const mockFsState = { exists: new Set(), files: new Map() };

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
        copyFileSync: vi.fn(),
    };
    return { default: impl, ...impl };
});

vi.mock('../utils/campaignPaths.js', () => ({
    campaignMapsDir: (name) => `/mock/campaigns/${name}/maps`,
    normalizeMapFile: (name) => (name.endsWith('.json') ? name : `${name}.json`),
}));

vi.mock('../utils/changeData.js', () => ({
    warnIfNewTopLevelKey: vi.fn(),
    publish: vi.fn(),
    activeMaps: new Map(),
    characterChangeData: new Map(),
    markDirty: vi.fn(),
}));

vi.mock('./log.js', () => ({
    addEntry: vi.fn(() => ({})),
}));

// Same resolve maps.js uses for its atlas dir (test file sits beside it).
const WORLD_MAPS_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public/data/world-maps');
const SECTIONS_FILE = path.join(WORLD_MAPS_DIR, 'faerun-sections.json');
const ATLAS_FILE = path.join(WORLD_MAPS_DIR, 'faerun-world.json');
const MAPS_DIR = '/mock/campaigns/test-campaign/maps';
const FOREIGN_HOST = '192.168.1.50';

// 20×20 atlas; the 'mini' preset window is col 2..5, row 3..7 (square law).
const ATLAS = {
    type: 'worldAtlas',
    id: 'faerun',
    hexCols: 20,
    hexRows: 20,
    terrain: { '2,3': 'plains', '3,3': 'forest', '11,7': 'water' },
    pois: [{ id: 'waterdeep', type: 'city', label: 'Waterdeep', col: 2, row: 3, visible: true }],
    roads: [{ id: 'trade-way', hexes: ['2,3', '3,3', '4,3'] }],
    rivers: ['2,3', '3,3'],
};

const SECTIONS = {
    atlas: 'faerun-world',
    displayName: 'Faerûn',
    miPerHex: 6,
    hexCols: 20,
    hexRows: 20,
    sections: [
        { id: 'mini', name: 'Mini', displayName: 'Faerûn — Mini Section', col: 2, row: 3, rows: 5 },
    ],
};

function createTestApp() {
    const app = express();
    app.use(express.json());
    app.use(maps);
    return app;
}

const carve = (body, host = 'localhost') =>
    request(createTestApp())
        .post('/api/campaigns/test-campaign/maps/carve')
        .set('Host', host)
        .send(body);

const create = (body, host = 'localhost') =>
    request(createTestApp())
        .post('/api/campaigns/test-campaign/maps')
        .set('Host', host)
        .send(body);

// Assert the refusal answered honestly AND stamped EXACTLY ONE audit row of
// the canonical shape with the verbatim refusal copy beside the map name.
function expectOneAuditRow(res, { origin, key }) {
    expect(res.status).toBe(origin === 'gm-guard' ? 403 : 400);
    expect(addEntry).toHaveBeenCalledTimes(1);
    const [campaign, entry] = addEntry.mock.calls[0];
    expect(campaign).toBe('test-campaign');
    expect(entry).toMatchObject({
        type: 'write_rejected',
        origin,
        key,
        reason: res.body.error,
    });
    expect(entry.description).toContain(key.replace('maps/', ''));
    expect(entry.description).toContain(res.body.error);
}

beforeEach(() => {
    mockFsState.exists.clear();
    mockFsState.files.clear();
    vi.clearAllMocks();
    mockFsState.exists.add(MAPS_DIR);
    mockFsState.files.set(SECTIONS_FILE, JSON.stringify(SECTIONS));
    mockFsState.files.set(ATLAS_FILE, JSON.stringify(ATLAS));
});

describe('carve + create refusals — write_rejected audit rows', () => {
    describe('carve refusals → exactly one audit row each', () => {
        it('rows-outside-5-100 400 stamps one server-validator row naming the requested map', async () => {
            const res = await carve({ col: 0, row: 0, rows: 151, name: 'BO Carve Probe' });
            expect(res.body.error).toContain('Section rows must be 5-150 (got 151)');
            expectOneAuditRow(res, { origin: 'server-validator', key: 'maps/bo-carve-probe' });
        });

        it('outside-atlas-bounds 400 stamps one row (positive and negative q)', async () => {
            const res = await carve({ col: 400, row: 0, rows: 20, name: 'BO Carve Probe' });
            expect(res.body.error).toContain('falls outside the atlas');
            expectOneAuditRow(res, { origin: 'server-validator', key: 'maps/bo-carve-probe' });

            addEntry.mockClear();
            const neg = await carve({ col: -5, row: 0, rows: 10, name: 'BO Carve Probe' });
            expect(neg.body.error).toContain('falls outside the atlas');
            expectOneAuditRow(neg, { origin: 'server-validator', key: 'maps/bo-carve-probe' });
        });

        it('non-integer custom window 400 stamps one row', async () => {
            const res = await carve({ col: 1.5, row: 0, rows: 10, name: 'BO Carve Probe' });
            expect(res.body.error).toBe('Carving a custom window needs integer col, row and rows — or pass a preset id');
            expectOneAuditRow(res, { origin: 'server-validator', key: 'maps/bo-carve-probe' });
        });

        it('unknown preset 400 stamps one row carrying the available-ids copy', async () => {
            const res = await carve({ preset: 'underdark', name: 'BO Carve Probe' });
            expect(res.body.error).toContain('Unknown world-map section "underdark" — available:');
            expectOneAuditRow(res, { origin: 'server-validator', key: 'maps/bo-carve-probe' });
        });

        it('duplicate name 400 stamps one row keyed to the existing map slug', async () => {
            mockFsState.exists.add(`${MAPS_DIR}/mini-section.json`);
            const res = await carve({ preset: 'mini', name: 'Mini Section' });
            expect(res.body.error).toBe('A map with that name already exists');
            expectOneAuditRow(res, { origin: 'server-validator', key: 'maps/mini-section' });
        });

        it('missing name 400 stamps one row on the (unnamed) marker target', async () => {
            const res = await carve({ preset: 'mini' });
            expect(res.body.error).toBe('Map name is required');
            expectOneAuditRow(res, { origin: 'server-validator', key: 'maps/(unnamed)' });
        });

        it('visitor 403 stamps exactly one gm-guard row', async () => {
            const res = await carve({ preset: 'mini', name: 'BO Carve Probe' }, FOREIGN_HOST);
            expect(res.body.error).toBe('Access denied: GM-only feature');
            expectOneAuditRow(res, { origin: 'gm-guard', key: 'maps/bo-carve-probe' });
        });

        it('a SUCCESSFUL carve stamps no audit row', async () => {
            const res = await carve({ preset: 'mini', name: 'Mini Section' });
            expect(res.status).toBe(201);
            expect(res.body.message).toBe('Map carved successfully');
            expect(addEntry).not.toHaveBeenCalled();
        });
    });

    describe('create refusals → exactly one audit row each', () => {
        it('missing name 400 stamps one row on the (unnamed) marker target', async () => {
            const res = await create({ type: 'outdoor' });
            expect(res.body.error).toBe('Map name is required');
            expectOneAuditRow(res, { origin: 'server-validator', key: 'maps/(unnamed)' });
        });

        it('empty-kebab name 400 stamps one row naming the raw request text', async () => {
            const res = await create({ name: '!!!' });
            expect(res.body.error).toBe('Map name must contain letters or numbers');
            expectOneAuditRow(res, { origin: 'server-validator', key: 'maps/!!!' });
        });

        it('duplicate name 400 stamps one row keyed to the existing map slug', async () => {
            mockFsState.files.set(`${MAPS_DIR}/test-map.json`, '{}');
            const res = await create({ name: 'Test Map' });
            expect(res.body.error).toBe('A map with that name already exists');
            expectOneAuditRow(res, { origin: 'server-validator', key: 'maps/test-map' });
        });

        it('malformed rivers rows 400 stamps one row', async () => {
            const res = await create({ name: 'BO Create Probe', type: 'outdoor', rivers: [{ nope: true }] });
            expect(res.body.error).toContain('Map save rejected: every river must be a');
            expectOneAuditRow(res, { origin: 'server-validator', key: 'maps/bo-create-probe' });
        });

        it('terrain-outside-grid 400 (create bounds helper) stamps one row', async () => {
            const res = await create({
                name: 'BO Create Probe',
                type: 'outdoor',
                gridSize: 8,
                terrain: { '99,99': 'plains' },
            });
            expect(res.body.error).toContain('outside the grid');
            expectOneAuditRow(res, { origin: 'server-validator', key: 'maps/bo-create-probe' });
        });

        it('id-less AND name-less players[] token 400 stamps one row', async () => {
            const res = await create({
                name: 'BO Create Probe',
                players: [{ gridX: 1, gridY: 2 }],
            });
            expect(res.body.error).toContain('Map save rejected: every player token must carry an "id" or a "name"');
            expectOneAuditRow(res, { origin: 'server-validator', key: 'maps/bo-create-probe' });
        });

        it('visitor 403 stamps exactly one gm-guard row', async () => {
            const res = await create({ name: 'BO Create Probe', type: 'outdoor' }, FOREIGN_HOST);
            expect(res.body.error).toBe('Access denied: GM-only feature');
            expectOneAuditRow(res, { origin: 'gm-guard', key: 'maps/bo-create-probe' });
        });

        it('a SUCCESSFUL create stamps no audit row', async () => {
            const res = await create({ name: 'Fresh Haven', type: 'outdoor', gridSize: 8 });
            expect(res.status).toBe(201);
            expect(res.body.message).toBe('Map created successfully');
            expect(addEntry).not.toHaveBeenCalled();
        });
    });

    describe('no audit where none belongs', () => {
        it('a body-parse failure that never reaches the route stamps no row', async () => {
            const res = await request(createTestApp())
                .post('/api/campaigns/test-campaign/maps/carve')
                .set('Host', 'localhost')
                .set('Content-Type', 'application/json')
                .send('{"broken"');
            expect(res.status).toBe(400);
            expect(addEntry).not.toHaveBeenCalled();
        });
    });

    describe('fire-safety — the audit never changes the refusal', () => {
        it('an addEntry that throws still answers the same 400 with the same copy', async () => {
            addEntry.mockImplementationOnce(() => {
                throw new Error('log disk on fire');
            });
            const res = await carve({ preset: 'underdark', name: 'BO Carve Probe' });
            expect(res.status).toBe(400);
            expect(res.body.error).toContain('Unknown world-map section');
            expect(addEntry).toHaveBeenCalledTimes(1);
        });
    });
});
