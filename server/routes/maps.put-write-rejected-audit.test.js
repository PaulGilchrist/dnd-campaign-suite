// @maintained-by-ai
// ─── Lane: whole-doc PUT write_rejected audit (backlog 2026-12-05 run BA) ─
// Map-route refusals used to be audit-invisible: a whole-doc PUT rejected 400
// ("Map save rejected: unknown map field(s)…") or 403 (GM-only / outdoor
// editor-scope) wrote NO log row — contrast the change-data lane where
// validator refusals stamp a persistent write_rejected row (campaigns-
// changedata.js). The PUT refusal branches now mirror that pattern through
// the one addEntry pipeline: exactly ONE {type:'write_rejected', origin,
// key:'maps/<name>', reason, description} row naming the map + the verbatim
// refusal copy; successes and never-reaching-a-map failures stamp nothing.
// Harness mirrors maps.put-unknown-field-guard.test.js (mock-fs +
// localhostSupertest); './log.js' is mocked so the audit appender is asserted
// directly instead of touching a real campaign log.
import express from 'express';
import { request } from '../test-utils/localhostSupertest.js';
import maps from './maps.js';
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

const FOREIGN_HOST = '192.168.0.224';
const MAPS_DIR = '/mock/campaigns/test-campaign/maps';
const HEX_FILE = `${MAPS_DIR}/north-reach.json`;
const INDOOR_FILE = `${MAPS_DIR}/test-map.json`;

const STORED_HEX = {
    displayName: 'North Reach',
    name: 'north-reach',
    type: 'outdoor',
    gridSize: 8,
    terrain: { '0,0': 'plains', '1,0': 'forest' },
    rivers: [],
    roads: [],
    pois: [],
    zoom: 1.4,
    panX: -120.5,
    panY: 30,
    marchingOrder: ['AasimarTest'],
    partyPosition: { col: 8, row: 4 },
    // A canonical weather ROW (the whole-doc PUT's weather row-shape guard
    // refuses any non-row shape — the picker/roll write exactly this shape).
    weather: {
        condition: 'clear',
        label: 'Clear',
        icon: 'sun',
        moveCostMod: 1,
        budgetMod: 1,
        encounterMod: 0,
        description: 'Clear skies — no effect on travel',
    },
    travelState: null,
    fitVersion: 1,
};

const STORED_INDOOR = {
    displayName: 'Test Map',
    name: 'test-map',
    type: 'indoor',
    gridSize: 20,
    walls: ['1,1', '2,2'],
    placedItems: [],
    paintCells: [],
    items: [],
    players: [{ id: 'herow', name: 'HeroW', gridX: 3, gridY: 4 }],
    fog: [],
    revealed: ['5,5'],
    bgFill: '#222',
    zoom: 1,
    panX: 0,
    panY: 0,
};

function createTestApp() {
    const app = express();
    app.use(express.json());
    app.use(maps);
    return app;
}

const putHex = (body, host = 'localhost') =>
    request(createTestApp())
        .put('/api/campaigns/test-campaign/maps/north-reach')
        .set('Host', host)
        .send(body);

const putIndoor = (body, host = 'localhost') =>
    request(createTestApp())
        .put('/api/campaigns/test-campaign/maps/test-map')
        .set('Host', host)
        .send(body);

beforeEach(() => {
    mockFsState.exists.clear();
    mockFsState.files.clear();
    publishedEvents = [];
    vi.clearAllMocks();
    mockFsState.exists.add(MAPS_DIR);
    mockFsState.files.set(HEX_FILE, JSON.stringify(STORED_HEX));
    mockFsState.files.set(INDOOR_FILE, JSON.stringify(STORED_INDOOR));
});

describe('maps whole-doc PUT — write_rejected audit rows', () => {
    describe('refused 400 → exactly one audit row', () => {
        it('unknown-field 400 stamps ONE write_rejected row naming the map with the verbatim refusal copy', async () => {
            const res = await putHex({ ...STORED_HEX, view: { zoom: 2 } });

            expect(res.status).toBe(400);
            expect(addEntry).toHaveBeenCalledTimes(1);
            const [campaign, entry] = addEntry.mock.calls[0];
            expect(campaign).toBe('test-campaign');
            expect(entry).toMatchObject({
                type: 'write_rejected',
                origin: 'server-validator',
                key: 'maps/north-reach',
                reason: res.body.error,
            });
            expect(entry.description).toContain('north-reach');
            expect(entry.description).toContain(res.body.error);
        });

        it('erasure-guard 400 stamps one row naming the map', async () => {
            // indoor body missing the stored `walls` field → flatten refusal
            const body = { ...STORED_INDOOR };
            delete body.walls;
            const res = await putIndoor({ ...body, zoom: 2 });

            expect(res.status).toBe(400);
            expect(res.body.error).toContain('Map save rejected');
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry.mock.calls[0][1]).toMatchObject({
                type: 'write_rejected',
                key: 'maps/test-map',
                reason: res.body.error,
            });
        });

        it('malformed rivers 400 stamps one row naming the map', async () => {
            const res = await putHex({ ...STORED_HEX, rivers: [{ nope: true }] });

            expect(res.status).toBe(400);
            expect(res.body.error).toContain('Map save rejected');
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry.mock.calls[0][1]).toMatchObject({ key: 'maps/north-reach' });
        });
    });

    describe('refused 403 (authority) → exactly one audit row', () => {
        it('visitor whole-doc PUT on an INDOOR doc 403s with one gm-guard row naming the map', async () => {
            const res = await putIndoor({ ...STORED_INDOOR, zoom: 2 }, FOREIGN_HOST);

            expect(res.status).toBe(403);
            expect(res.body.error).toBe('Access denied: GM-only feature');
            expect(addEntry).toHaveBeenCalledTimes(1);
            const [campaign, entry] = addEntry.mock.calls[0];
            expect(campaign).toBe('test-campaign');
            expect(entry).toMatchObject({
                type: 'write_rejected',
                origin: 'gm-guard',
                key: 'maps/test-map',
            });
            expect(entry.reason).toContain('Access denied: GM-only feature');
            expect(entry.description).toContain('test-map');
        });

        it('visitor editor-scope delta on an OUTDOOR doc 403s with one gm-guard row naming the map', async () => {
            const res = await putHex(
                { ...STORED_HEX, terrain: { '0,0': 'swamp' } },
                FOREIGN_HOST
            );

            expect(res.status).toBe(403);
            expect(res.body.error).toBe('Access denied: GM-only feature');
            expect(addEntry).toHaveBeenCalledTimes(1);
            const [, entry] = addEntry.mock.calls[0];
            expect(entry).toMatchObject({
                type: 'write_rejected',
                origin: 'gm-guard',
                key: 'maps/north-reach',
            });
            expect(entry.reason).toContain('outdoor editor fields');
        });
    });

    describe('no audit row where none belongs', () => {
        it('a SUCCESSFUL whole-doc PUT writes no audit row', async () => {
            const res = await putHex({ ...STORED_HEX, panX: -200 });

            expect(res.status).toBe(200);
            expect(addEntry).not.toHaveBeenCalled();
        });

        it('the visitor party-travel narrow lane (200) writes no audit row', async () => {
            const res = await putHex(
                { ...STORED_HEX, panX: -40, partyPosition: { col: 9, row: 4 } },
                FOREIGN_HOST
            );

            expect(res.status).toBe(200);
            expect(addEntry).not.toHaveBeenCalled();
        });

        it('a body-parse failure that never reaches the map route stamps no row', async () => {
            const res = await request(createTestApp())
                .put('/api/campaigns/test-campaign/maps/north-reach')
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

            const res = await putHex({ ...STORED_HEX, bogus: true });

            expect(res.status).toBe(400);
            expect(res.body.error).toContain('unknown map field(s)');
            expect(addEntry).toHaveBeenCalledTimes(1);
        });
    });
});
