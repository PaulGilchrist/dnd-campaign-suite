// @maintained-by-ai
// ─── Lane: directional map resize (plan .opencode/plans/map-resize.md) ──────
// POST /maps/:mapname/resize grows or shrinks a map's board toward a diagonal
// corner (NE/SE/SW/NW). The PURE MODULE (src/services/maps/mapResize.js) owns
// the transform + every validation; these cases pin the ROUTE's thin contract:
// the GM-only gate + refusal audit, the 404 miss, the kind dispatch, the
// output-guard backstop, the map-data + map-resized publishes, and the indoor
// spell-overlay shift (grid-addressed rows moved with the board + republished
// through the clear/add action vocabulary).
import express from 'express';
import fs from 'fs';
import { request } from '../test-utils/localhostSupertest.js';
import maps from './maps.js';
// vi.mock is hoisted above every import, so this static import binds the MOCK
// changeData module — the same instances the route mutates/publishes through.
import { publish, spellOverlayData } from '../utils/changeData.js';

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
    campaignImagesDir: (name) => `/mock/campaigns/${name}/images`,
    normalizeMapFile: (name) => (name.endsWith('.json') ? name : `${name}.json`),
}));

vi.mock('../utils/changeData.js', () => ({
    warnIfNewTopLevelKey: vi.fn(),
    publish: vi.fn(),
    activeMaps: new Map(),
    characterChangeData: new Map(),
    markDirty: vi.fn(),
    // The resize route shifts the indoor spell-overlay store through this seam
    // (the same in-memory Map the spell-overlay lane mutates).
    spellOverlayData: new Map(),
}));

const MAPS_DIR = '/mock/campaigns/test-campaign/maps';
const FOREIGN_HOST = '100.92.171.80';

function createTestApp() {
    const app = express();
    app.use(express.json());
    app.use(maps);
    return app;
}

function readMockFile(p) {
    const c = mockFsState.files.get(p);
    return JSON.parse(typeof c === 'string' ? c : JSON.stringify(c));
}

function seedMap(fileName, doc) {
    mockFsState.files.set(`${MAPS_DIR}/${fileName}`, JSON.stringify(doc));
}

const indoorDoc = (over = {}) => ({
    displayName: 'Test Dungeon',
    name: 'test-dungeon',
    type: 'indoor',
    gridSize: 20,
    walls: ['3,4', '0,0'],
    revealed: ['1,1'],
    placedItems: [{ id: 'i1', type: 'npc', gridX: 5, gridY: 6 }],
    players: [{ id: 'p1', name: 'Thorin', gridX: 2, gridY: 3 }],
    items: [],
    fog: [],
    paintCells: [],
    pois: [],
    zoom: 1,
    panX: 0,
    panY: 0,
    ...over,
});

const hexDoc = (over = {}) => ({
    displayName: 'Test Wilds',
    name: 'test-wilds',
    type: 'outdoor',
    gridSize: 10,
    hexCols: 9,
    miPerHex: 6,
    terrain: { '4,5': 'forest', '0,0': 'water' },
    pois: [{ id: 'city1', type: 'city', label: 'Luskan', col: 4, row: 5, visible: true }],
    roads: [{ id: 'r1', hexes: ['1,1', '2,2'] }],
    rivers: ['5,5'],
    partyPosition: { col: 4, row: 5 },
    travelState: { travelMode: 'inactive', visitedHexes: [], visitedPois: [] },
    marchingOrder: [],
    weather: null,
    zoom: 1,
    panX: 0,
    panY: 0,
    fitVersion: 2,
    ...over,
});

const settlementDoc = (over = {}) => ({
    displayName: 'Test Town',
    name: 'test-town',
    type: 'settlement',
    gridSize: 40,
    feetPerCell: 10,
    buildings: [{ id: 'b1', type: 'inn', name: 'INN', x: 5, y: 6, w: 3, h: 2, rotation: 0, autoFacing: false, visible: true }],
    roads: [{ id: 'rd1', cells: ['10,10', '11,10'], width: 1, surface: 'dirt' }],
    players: [],
    placedItems: [],
    zoom: 1,
    panX: 0,
    panY: 0,
    ...over,
});

beforeEach(() => {
    mockFsState.exists.clear();
    mockFsState.files.clear();
    mockFsState.exists.add(MAPS_DIR);
    spellOverlayData.clear();
    vi.clearAllMocks();
});

describe('maps POST /api/campaigns/:campaign/maps/:mapname/resize', () => {
    it('grows an indoor map NE: renumbered walls/tokens, square board, map-data published', async () => {
        seedMap('test-dungeon.json', indoorDoc());
        const res = await request(createTestApp())
            .post('/api/campaigns/test-campaign/maps/test-dungeon/resize')
            .send({ direction: 'NE', amount: 5, mode: 'grow' });
        expect(res.status).toBe(200);
        expect(res.body.message).toBe('Map grown successfully');
        expect(res.body.gridSize).toBe(25);

        const doc = readMockFile(`${MAPS_DIR}/test-dungeon.json`);
        expect(doc.gridSize).toBe(25);
        // NE: dCol 0, dRow +5.
        expect(doc.walls).toEqual(['3,9', '0,5']);
        expect(doc.placedItems[0]).toMatchObject({ gridX: 5, gridY: 11 });
        expect(doc.players[0]).toMatchObject({ gridX: 2, gridY: 8 });

        expect(publish).toHaveBeenCalledWith(
            'map-data-test-campaign-test-dungeon',
            expect.objectContaining({ gridSize: 25 }),
            'test-campaign',
        );
        // The map-resized travelState seam is OUTDOOR-only.
        expect(publish).not.toHaveBeenCalledWith(
            'map-resized-test-campaign-test-dungeon',
            expect.anything(),
            'test-campaign',
        );
        expect(fs.writeFileSync).toHaveBeenCalledTimes(1);
    });

    it('grows a hex map SE: both dimensions, terrain strip filled, map-resized seam published', async () => {
        seedMap('test-wilds.json', hexDoc());
        const res = await request(createTestApp())
            .post('/api/campaigns/test-campaign/maps/test-wilds/resize')
            .send({ direction: 'SE', amount: 6, mode: 'grow' });
        expect(res.status).toBe(200);
        expect(res.body.gridSize).toBe(16);
        expect(res.body.hexCols).toBe(15);

        const doc = readMockFile(`${MAPS_DIR}/test-wilds.json`);
        expect(doc.gridSize).toBe(16);
        expect(doc.hexCols).toBe(15);
        // SE: content stays put; the strip is generated. The fixture is SPARSE
        // (2 old keys), so the board holds those 2 + every new strip hex —
        // sample a north-strip, east-strip and south-strip hex to prove the
        // whole L is filled, and the old forest survives at its spot.
        expect(doc.terrain['4,5']).toBe('forest');
        expect(doc.terrain['14,0']).toBeDefined(); // east strip (cols 9..14)
        expect(doc.terrain['4,15']).toBeDefined(); // south strip (rows 10..15)
        expect(doc.terrain['0,12']).toBeDefined(); // south strip, far west
        // The generation stamp + fit stamp are dropped; the seed law rides on.
        expect(doc.fitVersion).toBeUndefined();

        expect(publish).toHaveBeenCalledWith(
            'map-resized-test-campaign-test-wilds',
            expect.objectContaining({ direction: 'SE', amount: 6, mode: 'grow', travelState: expect.anything() }),
            'test-campaign',
        );
    });

    it('grows a settlement map: buildings + roads renumbered', async () => {
        seedMap('test-town.json', settlementDoc());
        const res = await request(createTestApp())
            .post('/api/campaigns/test-campaign/maps/test-town/resize')
            .send({ direction: 'NW', amount: 5, mode: 'grow' });
        expect(res.status).toBe(200);
        const doc = readMockFile(`${MAPS_DIR}/test-town.json`);
        expect(doc.gridSize).toBe(45);
        // NW: dCol +5, dRow +5.
        expect(doc.buildings[0]).toMatchObject({ x: 10, y: 11 });
        expect(doc.roads[0].cells).toEqual(['15,15', '16,15']);
    });

    it('shrinks an indoor map: out-of-bounds content pruned, tokens clamped', async () => {
        seedMap('test-dungeon.json', indoorDoc({ walls: ['1,1', '19,19'], players: [{ id: 'p', gridX: 19, gridY: 19 }] }));
        const res = await request(createTestApp())
            .post('/api/campaigns/test-campaign/maps/test-dungeon/resize')
            .send({ direction: 'NE', amount: 4, mode: 'shrink' });
        expect(res.status).toBe(200);
        expect(res.body.message).toBe('Map shrunk successfully');
        const doc = readMockFile(`${MAPS_DIR}/test-dungeon.json`);
        expect(doc.gridSize).toBe(16);
        // NE shrink: shift (0,-4) then prune — '19,19'→'19,15' out (16 rows), '1,1'→'1,-3' out.
        expect(doc.walls).toEqual([]);
        // The token is CLAMPED into the board, never pruned.
        expect(doc.players[0]).toMatchObject({ gridX: 15, gridY: 15 });
    });

    it('refuses a non-GM origin with the GM-only 403 and writes nothing', async () => {
        seedMap('test-dungeon.json', indoorDoc());
        const res = await request(createTestApp())
            .post('/api/campaigns/test-campaign/maps/test-dungeon/resize')
            .set('Host', FOREIGN_HOST)
            .send({ direction: 'NE', amount: 4, mode: 'grow' });
        expect(res.status).toBe(403);
        expect(res.body.error).toContain('GM-only');
        expect(fs.writeFileSync).not.toHaveBeenCalled();
    });

    it('404s a missing map without writing', async () => {
        const res = await request(createTestApp())
            .post('/api/campaigns/test-campaign/maps/ghost/resize')
            .send({ direction: 'NE', amount: 4, mode: 'grow' });
        expect(res.status).toBe(404);
        expect(fs.writeFileSync).not.toHaveBeenCalled();
    });

    it('refuses an odd hex amount with the 2-row lattice law (no write)', async () => {
        seedMap('test-wilds.json', hexDoc());
        const res = await request(createTestApp())
            .post('/api/campaigns/test-campaign/maps/test-wilds/resize')
            .send({ direction: 'NE', amount: 5, mode: 'grow' });
        expect(res.status).toBe(400);
        expect(res.body.error).toContain('EVEN');
        expect(fs.writeFileSync).not.toHaveBeenCalled();
    });

    it('refuses an atlas-locked (carved) map with the adjacent-sections reasoning', async () => {
        seedMap('carved.json', hexDoc({ name: 'carved', worldAtlas: 'faerun-world' }));
        const res = await request(createTestApp())
            .post('/api/campaigns/test-campaign/maps/carved/resize')
            .send({ direction: 'NE', amount: 4, mode: 'grow' });
        expect(res.status).toBe(400);
        expect(res.body.error).toContain('carved from the faerun-world world atlas');
        expect(fs.writeFileSync).not.toHaveBeenCalled();
    });

    it('refuses a hex resize while a journey is active', async () => {
        seedMap('test-wilds.json', hexDoc({ travelState: { travelMode: 'traveling', path: [{ col: 1, row: 1 }] } }));
        const res = await request(createTestApp())
            .post('/api/campaigns/test-campaign/maps/test-wilds/resize')
            .send({ direction: 'SE', amount: 4, mode: 'grow' });
        expect(res.status).toBe(400);
        expect(res.body.error).toContain('journey in progress');
        expect(fs.writeFileSync).not.toHaveBeenCalled();
    });

    it('refuses a bounds violation (hex ceiling) without writing', async () => {
        seedMap('test-wilds.json', hexDoc({ gridSize: 148, hexCols: 128 }));
        const res = await request(createTestApp())
            .post('/api/campaigns/test-campaign/maps/test-wilds/resize')
            .send({ direction: 'SE', amount: 4, mode: 'grow' });
        expect(res.status).toBe(400);
        expect(res.body.error).toContain('150-row ceiling');
        expect(fs.writeFileSync).not.toHaveBeenCalled();
    });

    it('refuses an unknown direction / mode / amount', async () => {
        seedMap('test-dungeon.json', indoorDoc());
        for (const body of [
            { direction: 'N', amount: 4, mode: 'grow' },
            { direction: 'NE', amount: 4, mode: 'expand' },
            { direction: 'NE', amount: 0, mode: 'grow' },
        ]) {
            const res = await request(createTestApp())
                .post('/api/campaigns/test-campaign/maps/test-dungeon/resize')
                .send(body);
            expect(res.status).toBe(400);
        }
        expect(fs.writeFileSync).not.toHaveBeenCalled();
    });

    it('shifts the indoor spell-overlay rows with the board and republishes clear+add', async () => {
        spellOverlayData.set('test-campaign', [
            { id: 'o1', mapName: 'test-dungeon', startGridX: 5, startGridY: 6, shape: 'sphere', radiusFt: 20, color: '#ff0000' },
            { id: 'o2', mapName: 'other-map', startGridX: 1, startGridY: 1, shape: 'sphere', radiusFt: 20, color: '#00ff00' },
        ]);
        seedMap('test-dungeon.json', indoorDoc());
        const res = await request(createTestApp())
            .post('/api/campaigns/test-campaign/maps/test-dungeon/resize')
            .send({ direction: 'NE', amount: 4, mode: 'grow' });
        expect(res.status).toBe(200);

        // NE: dCol 0, dRow +4 → the row moves to (5, 10); the other map's row is untouched.
        const rows = spellOverlayData.get('test-campaign');
        const mine = rows.find((r) => r.id === 'o1');
        expect(mine.startGridX).toBe(5);
        expect(mine.startGridY).toBe(10);
        expect(rows.find((r) => r.id === 'o2').startGridY).toBe(1);

        // Republished through the clear/add vocabulary so mounted boards converge.
        expect(publish).toHaveBeenCalledWith(
            'spell-overlay-test-campaign',
            { action: 'clear', mapName: 'test-dungeon' },
            'test-campaign',
        );
        expect(publish).toHaveBeenCalledWith(
            'spell-overlay-test-campaign',
            expect.objectContaining({ action: 'add', overlays: [expect.objectContaining({ id: 'o1', startGridY: 10 })] }),
            'test-campaign',
        );
    });

    it('drops the generation stamp so a later Regenerate cannot revert the resize', async () => {
        seedMap('test-dungeon.json', indoorDoc({ seed: 9, generationOpts: { mode: 'dungeon', gridSize: 20, seed: 9 } }));
        await request(createTestApp())
            .post('/api/campaigns/test-campaign/maps/test-dungeon/resize')
            .send({ direction: 'NE', amount: 4, mode: 'grow' });
        const doc = readMockFile(`${MAPS_DIR}/test-dungeon.json`);
        expect(doc.generationOpts).toBeUndefined();
        expect(doc.seed).toBe(9);
    });
});
