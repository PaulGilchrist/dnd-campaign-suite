// @maintained-by-ai
// maps.delete-poi-link-sweep.test.js — backlog 2026-12-05 run BB: deleting a
// linked map used to only LIVE-HIDE the Enter badge on mounted boards while
// every stored doc kept the stale `pois[i].linkedMap` until a GM clicked the
// (hidden) badge and the client's lazy clear fired. The DELETE route now
// sweeps every OTHER map document in the campaign proactively: POI links that
// resolve to the deleted file (slug face AND display-name face, mirroring
// resolveMapFileName's two-face routing) have their `linkedMap` rewritten to
// `null` — the canonical no-link shape the baseline/seeded rows already carry
// (key PRESENT, value null, never removed), every
// other POI field and every still-valid link stays byte-identical, and each
// swept doc is published on its `map-data-` lane so mounted tabs adopt the
// honest document instead of autosaving stale pois. Mock harness mirrors
// maps.delete-ghost-stamp-reconcile.test.js.

import { request } from '../test-utils/localhostSupertest.js';
import express from 'express';
import maps from './maps.js';
import * as changeData from '../utils/changeData.js';

// ─── Mocks (mirrors maps.delete-ghost-stamp-reconcile.test.js) ───────────────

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
    changeData.publish.mockClear();
    changeData.characterChangeData.clear();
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

// ─── Helpers ─────────────────────────────────────────────────────────────────

function createTestApp() {
    const app = express();
    app.use(express.json());
    app.use(maps);
    return app;
}

const mapsDir = '/mock/campaigns/test-campaign/maps';
const fileOf = (name) => `${mapsDir}/${name}.json`;

// The sweep shares pruneStrandedTokenArt's plain-readdir idiom: the mock
// directory is just the list of file names inside it.
function seedDir(fileNames) {
    setupFs(mapsDir, fileNames.map((name) => `${name}.json`));
}

const readDoc = (name) => JSON.parse(MOCK_FS.get(fileOf(name)));

// The run-BB rig: a doomed indoor map, a hex doc carrying one POI linked to it
// BY DISPLAY NAME, one POI linked to a SURVIVING map BY SLUG, one POI with an
// explicit null link, and one POI with no link field at all.
const HEX_DOC = {
    type: 'outdoor',
    displayName: 'BB Hex Sbx',
    pois: [
        { id: 'poi-doomed', col: 10, row: 5, type: 'dungeon', label: 'Doomed Door', visible: true, linkedMap: 'BB Indoor Sbx' },
        { id: 'poi-survivor', col: 11, row: 5, type: 'dungeon', label: 'Survivor Gate', visible: true, linkedMap: 'bb-survivor' },
        { id: 'poi-null', col: 12, row: 5, type: 'camp', label: 'Plain Camp', visible: true, linkedMap: null },
        { id: 'poi-plain', col: 13, row: 5, type: 'ruins', label: 'Old Ruins', visible: false },
    ],
};

async function deleteDoomedMap() {
    return request(createTestApp()).delete('/api/campaigns/test-campaign/maps/bb-indoor-sbx.json');
}

// ─── Sweep behavior ──────────────────────────────────────────────────────────

describe('maps — DELETE sweeps dangling POI linkedMap refs across docs', () => {
    afterEach(clearMocks);

    function seedRig() {
        seedDir(['bb-indoor-sbx', 'bb-hex-sbx', 'bb-survivor', 'battle-arena']);
        setupFs(fileOf('bb-indoor-sbx'), { type: 'indoor', displayName: 'BB Indoor Sbx' });
        setupFs(fileOf('bb-hex-sbx'), HEX_DOC);
        setupFs(fileOf('bb-survivor'), { type: 'indoor', displayName: 'BB Survivor' });
        setupFs(fileOf('battle-arena'), {
            type: 'indoor',
            displayName: 'Battle Arena',
            pois: [{ id: 'poi-arena', col: 1, row: 1, label: 'Arena Gate', linkedMap: null }],
        });
    }

    it('clears the dangling display-name link at delete time, not lazily', async () => {
        seedRig();

        const res = await deleteDoomedMap();

        expect(res.status).toBe(200);
        const swept = readDoc('bb-hex-sbx');
        // canonical no-link shape: key PRESENT with value null (never removed)
        expect(swept.pois[0]).toHaveProperty('linkedMap', null);
        // untouched fields ride byte-for-byte (label/position/visibility kept)
        expect(swept.pois[0]).toEqual({ id: 'poi-doomed', col: 10, row: 5, type: 'dungeon', label: 'Doomed Door', visible: true, linkedMap: null });
    });

    it('keeps every still-valid link and unrelated POI field identical', async () => {
        seedRig();

        await deleteDoomedMap();

        const swept = readDoc('bb-hex-sbx');
        // surviving link (stored as a slug) untouched
        expect(swept.pois[1]).toEqual(HEX_DOC.pois[1]);
        // explicit null link stays an explicit null (not stripped, not rewritten)
        expect(swept.pois[2]).toEqual(HEX_DOC.pois[2]);
        expect(swept.pois[2]).toHaveProperty('linkedMap', null);
        // POI that never carried the field gains nothing
        expect(swept.pois[3]).toEqual(HEX_DOC.pois[3]);
        // a document with no matching link is never rewritten at all
        expect(MOCK_FS.get(fileOf('battle-arena'))).toEqual({
            type: 'indoor',
            displayName: 'Battle Arena',
            pois: [{ id: 'poi-arena', col: 1, row: 1, label: 'Arena Gate', linkedMap: null }],
        });
        expect(MOCK_FS.get(fileOf('bb-survivor'))).toEqual({ type: 'indoor', displayName: 'BB Survivor' });
    });

    it('publishes each swept document on its map-data lane so mounted tabs adopt it', async () => {
        seedRig();

        await deleteDoomedMap();

        const swept = readDoc('bb-hex-sbx');
        expect(changeData.publish).toHaveBeenCalledWith(
            'map-data-test-campaign-bb-hex-sbx',
            swept,
            'test-campaign'
        );
        // untouched docs publish nothing new (only the deleted map's own lanes fire)
        const mapDataPublishes = changeData.publish.mock.calls.filter(([key]) => key.startsWith('map-data-'));
        expect(mapDataPublishes).toHaveLength(1);
    });

    it('matches the slug face of a stored link too, and leaves look-alikes alone', async () => {
        seedDir(['bb-indoor-sbx', 'bb-hex-sbx']);
        setupFs(fileOf('bb-indoor-sbx'), { type: 'indoor', displayName: 'BB Indoor Sbx' });
        setupFs(fileOf('bb-hex-sbx'), {
            type: 'outdoor',
            pois: [
                { id: 'poi-slug', col: 1, row: 1, label: 'Slug Door', linkedMap: 'bb-indoor-sbx' },
                { id: 'poi-file', col: 2, row: 1, label: 'File Door', linkedMap: 'bb-indoor-sbx.json' },
                { id: 'poi-lookalike', col: 3, row: 1, label: 'Neighbour', linkedMap: 'bb-indoor-sb' },
            ],
        });

        await deleteDoomedMap();

        const swept = readDoc('bb-hex-sbx');
        expect(swept.pois[0]).toHaveProperty('linkedMap', null);
        expect(swept.pois[1]).toHaveProperty('linkedMap', null);
        // a near-miss name that resolves to a different (or no) file survives
        expect(swept.pois[2]).toEqual({ id: 'poi-lookalike', col: 3, row: 1, label: 'Neighbour', linkedMap: 'bb-indoor-sb' });
    });

    it('a delete that leaves no dangling refs rewrites nothing', async () => {
        seedDir(['bb-indoor-sbx', 'bb-hex-sbx']);
        setupFs(fileOf('bb-indoor-sbx'), { type: 'indoor', displayName: 'BB Indoor Sbx' });
        const hexBefore = { type: 'outdoor', pois: [{ id: 'poi-survivor', col: 11, row: 5, label: 'Survivor Gate', linkedMap: 'bb-survivor' }] };
        setupFs(fileOf('bb-hex-sbx'), hexBefore);

        const res = await deleteDoomedMap();

        expect(res.status).toBe(200);
        // the mock writeFileSync replaces the value with a STRING — an object
        // still sitting in the map proves the doc was never rewritten
        expect(MOCK_FS.get(fileOf('bb-hex-sbx'))).toBe(hexBefore);
        expect(changeData.publish).not.toHaveBeenCalledWith(
            'map-data-test-campaign-bb-hex-sbx',
            expect.anything(),
            'test-campaign'
        );
    });
});
