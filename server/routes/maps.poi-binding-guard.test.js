// @maintained-by-ai
// ─── Lane: map POI story-binding shape guard (map-campaign-weave) ──────────
// POI rows gained optional binding fields (settlementId / questIds / npcIds /
// factionTags). The canonical UNBOUND shape is the key's ABSENCE; the write
// seams (create, carve, world-map refresh, whole-doc PUT) refuse malformed
// binding rows with the register's plain-English 400 and leave the stored doc
// byte-unchanged. Valid bindings round-trip verbatim. Mirrors the harness of
// maps.outdoor-rows-shape-guard.test.js.
import express from 'express';
import { request } from '../test-utils/localhostSupertest.js';
import maps, { poiBindingShapeError } from './maps.js';

// ─── Mocks (mirrors maps.outdoor-rows-shape-guard.test.js harness) ──────────

const MOCK_FS = new Map();

vi.mock('fs', () => ({
    default: {
        existsSync: vi.fn((path) => MOCK_FS.has(path) || MOCK_FS.has(path + '.json')),
        readFileSync: vi.fn((path) => {
            const content = MOCK_FS.get(path);
            if (content === undefined) {
                throw new Error(`ENOENT: no such file or directory, open '${path}'`);
            }
            return typeof content === 'string' ? content : JSON.stringify(content);
        }),
        writeFileSync: vi.fn((path, data) => {
            MOCK_FS.set(path, data);
        }),
        mkdirSync: vi.fn((dirPath) => {
            MOCK_FS.set(dirPath, { __directory__: true });
        }),
        unlinkSync: vi.fn((path) => {
            MOCK_FS.delete(path);
        }),
    },
}));

vi.mock('../utils/campaignPaths.js', () => ({
    campaignMapsDir: vi.fn((campaign) => `/mock/campaigns/${campaign}/maps`),
    normalizeMapFile: vi.fn((name) => (name.endsWith('.json') ? name : `${name}.json`)),
}));

vi.mock('../utils/changeData.js', () => ({
    warnIfNewTopLevelKey: vi.fn(),
    publish: vi.fn(),
    activeMaps: { get: vi.fn(), set: vi.fn(), delete: vi.fn() },
    characterChangeData: new Map(),
    markDirty: vi.fn(),
}));

const MAPS_DIR = '/mock/campaigns/test-campaign/maps';

function readMockFile(p) {
    const c = MOCK_FS.get(p);
    return JSON.parse(typeof c === 'string' ? c : JSON.stringify(c));
}

function createTestApp() {
    const app = express();
    app.use(express.json());
    app.use(maps);
    return app;
}

const storedOutdoor = () => ({
    displayName: 'Wilds',
    name: 'wilds',
    type: 'outdoor',
    gridSize: 10,
    terrain: { '1,1': 'forest' },
    rivers: [],
    roads: [],
    pois: [
        { id: 'poi-1', type: 'settlement', label: 'Ironhaven', col: 3, row: 3, visible: true, linkedMap: null },
    ],
    zoom: 1,
    panX: 0,
    panY: 0,
});

const putWilds = (body) =>
    request(createTestApp()).put('/api/campaigns/test-campaign/maps/wilds').send(body);

beforeEach(() => {
    MOCK_FS.clear();
    MOCK_FS.set(MAPS_DIR, []);
    vi.clearAllMocks();
});

describe('maps - poiBindingShapeError (pure)', () => {
    it('passes absent/null pois and rows without binding fields', () => {
        expect(poiBindingShapeError({})).toBeNull();
        expect(poiBindingShapeError({ pois: null })).toBeNull();
        expect(poiBindingShapeError({ pois: [{ id: 'a', type: 'camp', col: 0, row: 0 }] })).toBeNull();
    });

    it('passes every canonical binding field', () => {
        const doc = {
            pois: [{
                id: 'poi-1', type: 'settlement', label: 'Ironhaven',
                settlementId: 'Ironhaven',
                dungeonId: 'Undermount',
                encounterId: 'goblin-ambush',
                questIds: ['q-1', 'q-2'],
                npcIds: ['Marta Copperkettle'],
                factionTags: ['faction-1'],
            }],
        };
        expect(poiBindingShapeError(doc)).toBeNull();
    });

    it('refuses a non-array pois', () => {
        expect(poiBindingShapeError({ pois: 'x' })).toMatch(/"pois" must be a list of POI objects — got string/);
    });

    it('refuses a non-object POI row', () => {
        expect(poiBindingShapeError({ pois: ['row'] })).toMatch(/POIs are objects — entry was string/);
    });

    it('refuses malformed settlementId (non-string, empty, whitespace)', () => {
        const cases = [
            [{ settlementId: 42 }, /"settlementId" must be a non-empty settlement name/],
            [{ settlementId: '' }, /"settlementId" must be a non-empty settlement name/],
            [{ settlementId: '   ' }, /"settlementId" must be a non-empty settlement name/],
            [{ settlementId: null }, /"settlementId" must be a non-empty settlement name/],
        ];
        for (const [binding, copy] of cases) {
            const doc = { pois: [{ id: 'poi-1', label: 'X', ...binding }] };
            expect(poiBindingShapeError(doc)).toMatch(copy);
        }
    });

    // encounter-map-bindings (owner ruling 2026-12-28): the sixth binding
    // lane — a single saved-encounter NAME, the dungeonId precedent verbatim.
    it('refuses malformed encounterId (non-string, empty, whitespace)', () => {
        const cases = [
            [{ encounterId: 42 }, /"encounterId" must be a non-empty encounter name/],
            [{ encounterId: '' }, /"encounterId" must be a non-empty encounter name/],
            [{ encounterId: '   ' }, /"encounterId" must be a non-empty encounter name/],
            [{ encounterId: null }, /"encounterId" must be a non-empty encounter name/],
        ];
        for (const [binding, copy] of cases) {
            const doc = { pois: [{ id: 'poi-1', label: 'X', ...binding }] };
            expect(poiBindingShapeError(doc)).toMatch(copy);
        }
    });

    it('refuses malformed list fields (non-array, non-string or empty entries)', () => {
        const cases = [
            [{ questIds: 'q-1' }, /"questIds" must be a list of non-empty strings/],
            [{ questIds: ['q-1', ''] }, /"questIds" must be a list of non-empty strings/],
            [{ npcIds: [42] }, /"npcIds" must be a list of non-empty strings/],
            [{ factionTags: [null] }, /"factionTags" must be a list of non-empty strings/],
        ];
        for (const [binding, copy] of cases) {
            const doc = { pois: [{ id: 'poi-1', label: 'X', ...binding }] };
            expect(poiBindingShapeError(doc)).toMatch(copy);
        }
    });

    it('names the offending row by label and caps the list at 5 (+counted rest)', () => {
        const pois = Array.from({ length: 7 }, (_, i) => ({ id: `p-${i}`, label: `Site ${i}`, questIds: 'nope' }));
        const error = poiBindingShapeError({ pois });
        expect(error).toMatch(/POI "Site 0" \(entry 0\)/);
        expect(error).toMatch(/\(entry 4\)/);
        expect(error).toMatch(/\(\+2 more\)/);
        expect(error).not.toMatch(/Site 5/);
    });
});

describe('maps - POI binding guard on the write seams', () => {
    it('PUT 400s a malformed binding — stored doc byte-unchanged, no echo', async () => {
        const file = `${MAPS_DIR}/wilds.json`;
        const original = storedOutdoor();
        MOCK_FS.set(file, original);

        const res = await putWilds({
            ...original,
            pois: [{ ...original.pois[0], settlementId: '' }],
        });

        expect(res.status).toBe(400);
        expect(res.body.error).toMatch(/Map save rejected/);
        expect(res.body.error).toMatch(/"settlementId" must be a non-empty settlement name/);
        expect(readMockFile(file)).toEqual(original);
        const { publish } = await import('../utils/changeData.js');
        expect(publish).not.toHaveBeenCalled();
    });

    it('PUT 200s a canonical binding and writes it verbatim', async () => {
        const file = `${MAPS_DIR}/wilds.json`;
        MOCK_FS.set(file, storedOutdoor());

        const bound = {
            ...storedOutdoor(),
            pois: [{
                ...storedOutdoor().pois[0],
                settlementId: 'Ironhaven',
                questIds: ['q-1'],
                npcIds: ['Marta Copperkettle'],
                factionTags: ['faction-1'],
            }],
        };
        const res = await putWilds(bound);

        expect(res.status).toBe(200);
        expect(readMockFile(file)).toEqual(bound);
    });

    it('PUT accepts the unbind (key deletion) shape — absent fields pass', async () => {
        const file = `${MAPS_DIR}/wilds.json`;
        MOCK_FS.set(file, storedOutdoor());

        const unbound = { ...storedOutdoor() }; // fixture rows carry no binding keys
        const res = await putWilds(unbound);

        expect(res.status).toBe(200);
        expect(readMockFile(file).pois[0].settlementId).toBeUndefined();
    });

    it('POST create 400s a malformed binding row (both builders pass pois verbatim)', async () => {
        const res = await request(createTestApp())
            .post('/api/campaigns/test-campaign/maps')
            .send({
                name: 'Bound Board',
                type: 'outdoor',
                gridSize: 10,
                pois: [{ id: 'p1', type: 'city', label: 'X', questIds: [1, 2] }],
            });

        expect(res.status).toBe(400);
        expect(res.body.error).toMatch(/"questIds" must be a list of non-empty strings/);
        expect(MOCK_FS.get(`${MAPS_DIR}/bound-board.json`)).toBeUndefined();
    });

    it('does not over-validate: a create body without pois passes the binding guard (absent = canonical unbound doc)', async () => {
        const res = await request(createTestApp())
            .post('/api/campaigns/test-campaign/maps')
            .send({ name: 'Empty Board', type: 'outdoor', gridSize: 10 });

        expect(res.status).toBe(201);
        // The builder stamps pois: [] — the binding guard never invents rows.
        expect(readMockFile(`${MAPS_DIR}/empty-board.json`).pois).toEqual([]);
    });

    // ─── Visitor law (validation item 6): bindings are GM-authored content ───
    // outdoorEditorDelta deep-matches the WHOLE pois rows, so a binding delta
    // (bind, unbind, or a crafted row) from a visitor origin is refused exactly
    // like a terrain paint — no guard change was needed, and these pins record
    // that deliberate coverage.
    it('visitor origin: a binding delta on the pois rows 403s, stored doc byte-unchanged', async () => {
        const file = `${MAPS_DIR}/wilds.json`;
        const original = storedOutdoor();
        MOCK_FS.set(file, original);

        const res = await request(createTestApp())
            .put('/api/campaigns/test-campaign/maps/wilds')
            .set('Host', '192.168.0.224')
            .send({
                ...original,
                pois: [{ ...original.pois[0], settlementId: 'Ironhaven' }],
            });

        expect(res.status).toBe(403);
        expect(res.body.error).toMatch(/GM-only/);
        expect(readMockFile(file)).toEqual(original);
    });

    it('visitor origin: the trail ride-along in travelState PASSES (the party-travel lane is all-tab)', async () => {
        const file = `${MAPS_DIR}/wilds.json`;
        MOCK_FS.set(file, storedOutdoor());

        // A visitor tab advancing the shared trip stamps the trail into the
        // doc's travelState — travelState is NOT an editor field, so the
        // narrow all-tab lane carries it (map-campaign-weave §4).
        const res = await request(createTestApp())
            .put('/api/campaigns/test-campaign/maps/wilds')
            .set('Host', '192.168.0.224')
            .send({
                ...storedOutdoor(),
                travelState: { visitedHexes: [{ col: 3, row: 3 }], visitedPois: ['poi-1'] },
            });

        expect(res.status).toBe(200);
        expect(readMockFile(file).travelState).toEqual({
            visitedHexes: [{ col: 3, row: 3 }],
            visitedPois: ['poi-1'],
        });
    });
});