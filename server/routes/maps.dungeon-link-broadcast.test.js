// @maintained-by-ai
// ─── Lane: PUT /maps/:mapname — the delta-gated maps-list publish ────────────
// The general map-data PUT can stamp, rebind or unbind the OPTIONAL indoor
// `dungeonId` link (dungeonLinkError's law: non-empty string or key ABSENCE —
// the canonical unbind), and the list row folds it — but the PUT lane used to
// publish NOTHING on maps-list, so a mounted Dungeons view (Linked Maps /
// anchor options / deep-link resolution all derive from the list rows) never
// learned of a remote stamp without a full page reload (backlog 2026-12-30).
// These cases pin BOTH faces of the fix: the publish rides ONLY an actual
// dungeonId delta (stamp / rebind / unbind / create-via-PUT-with-stamp), and
// every unrelated doc delta (same stamp re-saved, gridSize change, wallStyle
// change, unbound create-via-PUT) stays silent on maps-list while map-data
// keeps carrying the doc. Frame shape per the listFrameAdoption contract:
// action 'updated', id = the row's slug, row = the list-GET projection
// (mapListRow — the GET builder's own fold, pinned unit-face below). Harness
// mirrors maps-deactivate.test.js.
import express from 'express';
import { request } from '../test-utils/localhostSupertest.js';
import maps, { mapListRow } from './maps.js';
import * as changeData from '../utils/changeData.js';

// ─── Mocks ─────────────────────────────────────────────────────────────────────

const MOCK_FS = new Map();
const MOCK_ACTIVE_MAPS = new Map();

function setupFs(path, content) {
    if (content === null) {
        MOCK_FS.delete(path);
    } else {
        MOCK_FS.set(path, content);
    }
}

function clearMocks() {
    MOCK_FS.clear();
    MOCK_ACTIVE_MAPS.clear();
    changeData.characterChangeData.clear();
    vi.clearAllMocks();
}

vi.mock('fs', () => ({
    default: {
        existsSync: vi.fn((path) => MOCK_FS.has(path) || MOCK_FS.has(path + '.json') || MOCK_FS.get(path) !== undefined),
        readFileSync: vi.fn((path) => {
            const content = MOCK_FS.get(path);
            if (content === undefined) {
                throw new Error(`ENOENT: no such file or directory, open '${path}'`);
            }
            return JSON.stringify(content);
        }),
        writeFileSync: vi.fn((path, data) => {
            MOCK_FS.set(path, data);
        }),
        readdirSync: vi.fn((dirPath) => {
            const entries = MOCK_FS.get(dirPath);
            if (entries === undefined) {
                throw new Error('ENOENT: no such file or directory');
            }
            return entries;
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
    activeMaps: {
        get: vi.fn((campaign) => MOCK_ACTIVE_MAPS.get(campaign)),
        set: vi.fn((campaign, value) => {
            MOCK_ACTIVE_MAPS.set(campaign, value);
        }),
        delete: vi.fn((campaign) => {
            MOCK_ACTIVE_MAPS.delete(campaign);
        }),
    },
    characterChangeData: new Map(),
    markDirty: vi.fn(),
}));

// ─── Helpers ───────────────────────────────────────────────────────────────────

function createTestApp() {
    const app = express();
    app.use(express.json());
    app.use(maps);
    return app;
}

const mapsDir = '/mock/campaigns/test-campaign/maps';
const putUrl = (mapname) => `/api/campaigns/test-campaign/maps/${mapname}`;

// The canonical indoor stored doc: every erasure-guard field present so the
// body never trips the flatten refusal (the lane under test is the publish
// gate, not the guards above it).
const storedIndoor = (extra = {}) => ({
    displayName: 'Battle Arena',
    name: 'battle-arena',
    type: 'indoor',
    gridSize: 20,
    players: [],
    walls: [],
    placedItems: [],
    ...extra,
});

// Every maps-list frame published during one request (the map-data frames on
// the same lane carry a different key and are excluded by the caller).
const mapsListFrames = () => changeData.publish.mock.calls
    .filter(([key]) => key === 'maps-list-test-campaign')
    .map(([, frame]) => frame);

// ─── Tests ─────────────────────────────────────────────────────────────────────

describe('maps - PUT /maps/:mapname delta-gated maps-list publish', () => {
    afterEach(clearMocks);

    describe('stamp — unbound doc gains a dungeonId', () => {
        beforeEach(() => {
            setupFs(`${mapsDir}/battle-arena.json`, storedIndoor());
        });

        it('publishes an updated frame naming the slug and carrying the list-GET row', async () => {
            const res = await request(createTestApp())
                .put(putUrl('battle-arena'))
                .send({ ...storedIndoor(), dungeonId: 'Undermountain' });

            expect(res.status).toBe(200);
            const frames = mapsListFrames();
            expect(frames).toHaveLength(1);
            expect(frames[0]).toEqual({
                action: 'updated',
                id: 'battle-arena',
                row: {
                    name: 'Battle Arena',
                    fileName: 'battle-arena.json',
                    slug: 'battle-arena',
                    type: 'indoor',
                    description: '',
                    dungeonId: 'Undermountain',
                    isActive: false,
                },
            });
            // The doc lane still rides alongside (both channels, unchanged).
            expect(changeData.publish).toHaveBeenCalledWith(
                'map-data-test-campaign-battle-arena',
                expect.objectContaining({ dungeonId: 'Undermountain' }),
                'test-campaign'
            );
        });

        it('persists the stamp (the frame rides a real write)', async () => {
            await request(createTestApp())
                .put(putUrl('battle-arena'))
                .send({ ...storedIndoor(), dungeonId: 'Undermountain' });

            const stored = JSON.parse(MOCK_FS.get(`${mapsDir}/battle-arena.json`));
            expect(stored.dungeonId).toBe('Undermountain');
        });
    });

    describe('rebind — one dungeon to another', () => {
        it('publishes the delta once', async () => {
            setupFs(`${mapsDir}/battle-arena.json`, storedIndoor({ dungeonId: 'Undermountain' }));

            const res = await request(createTestApp())
                .put(putUrl('battle-arena'))
                .send({ ...storedIndoor({ dungeonId: 'Dungeon of the Dead' }) });

            expect(res.status).toBe(200);
            const frames = mapsListFrames();
            expect(frames).toHaveLength(1);
            expect(frames[0].id).toBe('battle-arena');
            expect(frames[0].row.dungeonId).toBe('Dungeon of the Dead');
        });
    });

    describe('unbind — the canonical key-ABSENCE shape', () => {
        it('publishes a frame whose row carries no dungeonId', async () => {
            setupFs(`${mapsDir}/battle-arena.json`, storedIndoor({ dungeonId: 'Undermountain' }));

            const res = await request(createTestApp())
                .put(putUrl('battle-arena'))
                .send(storedIndoor());

            expect(res.status).toBe(200);
            const frames = mapsListFrames();
            expect(frames).toHaveLength(1);
            expect(frames[0].action).toBe('updated');
            expect(frames[0].id).toBe('battle-arena');
            // The fold is presence-strict: an unbound doc's row omits the key
            // (undefined drops under toEqual) — never an invented value.
            expect(frames[0].row.dungeonId).toBeUndefined();
            const stored = JSON.parse(MOCK_FS.get(`${mapsDir}/battle-arena.json`));
            expect(stored.dungeonId).toBeUndefined();
        });
    });

    describe('no delta — maps-list stays silent (map-data keeps carrying the doc)', () => {
        it('re-saving the SAME stamp publishes no maps-list frame', async () => {
            setupFs(`${mapsDir}/battle-arena.json`, storedIndoor({ dungeonId: 'Undermountain' }));

            const res = await request(createTestApp())
                .put(putUrl('battle-arena'))
                .send({ ...storedIndoor({ dungeonId: 'Undermountain' }) });

            expect(res.status).toBe(200);
            expect(mapsListFrames()).toHaveLength(0);
            expect(changeData.publish).toHaveBeenCalledWith(
                'map-data-test-campaign-battle-arena',
                expect.any(Object),
                'test-campaign'
            );
        });

        it('an unrelated doc delta (gridSize) publishes no maps-list frame', async () => {
            setupFs(`${mapsDir}/battle-arena.json`, storedIndoor());

            const res = await request(createTestApp())
                .put(putUrl('battle-arena'))
                .send({ ...storedIndoor(), gridSize: 25 });

            expect(res.status).toBe(200);
            expect(mapsListFrames()).toHaveLength(0);
        });

        it('a style-only delta (wallStyle) publishes no maps-list frame', async () => {
            setupFs(`${mapsDir}/battle-arena.json`, storedIndoor());

            const res = await request(createTestApp())
                .put(putUrl('battle-arena'))
                .send({ ...storedIndoor(), wallStyle: 'cavern' });

            expect(res.status).toBe(200);
            expect(mapsListFrames()).toHaveLength(0);
        });

        it('an unbound create-via-PUT (no stored doc, no dungeonId) publishes no frame', async () => {
            const res = await request(createTestApp())
                .put(putUrl('fresh-board'))
                .send(storedIndoor({ name: 'fresh-board', displayName: 'Fresh Board' }));

            expect(res.status).toBe(200);
            expect(mapsListFrames()).toHaveLength(0);
        });
    });

    describe('create-via-PUT carrying a stamp', () => {
        it('publishes the frame (the row lands for adopting consumers)', async () => {
            const res = await request(createTestApp())
                .put(putUrl('fresh-board'))
                .send({ ...storedIndoor(), dungeonId: 'Undermountain' });

            expect(res.status).toBe(200);
            const frames = mapsListFrames();
            expect(frames).toHaveLength(1);
            expect(frames[0]).toEqual({
                action: 'updated',
                id: 'fresh-board',
                row: expect.objectContaining({ slug: 'fresh-board', dungeonId: 'Undermountain' }),
            });
        });
    });

    describe('mapListRow — the shared fold (GET builder AND frame row)', () => {
        it('folds a parsed doc into the list-GET projection', () => {
            expect(mapListRow('battle-arena.json', {
                type: 'indoor',
                displayName: 'Battle Arena',
                description: 'A arena',
                draft: true,
                generationOpts: { mode: 'dungeon', seed: 7 },
                settlementId: '',
                dungeonId: 'Undermountain',
            }, true)).toEqual({
                name: 'Battle Arena',
                fileName: 'battle-arena.json',
                slug: 'battle-arena',
                type: 'indoor',
                description: 'A arena',
                settlementId: undefined,
                dungeonId: 'Undermountain',
                draft: true,
                generationOpts: { mode: 'dungeon', seed: 7 },
                isActive: true,
            });
        });

        it('unreadable/null doc keeps the honest default row (GET-builder parity)', () => {
            expect(mapListRow('corrupt.json', null, false)).toEqual({
                name: 'corrupt',
                fileName: 'corrupt.json',
                slug: 'corrupt',
                type: 'indoor',
                description: '',
                settlementId: undefined,
                dungeonId: undefined,
                draft: undefined,
                generationOpts: undefined,
                isActive: false,
            });
        });
    });
});