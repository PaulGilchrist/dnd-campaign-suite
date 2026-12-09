// @maintained-by-ai
// maps.outdoor-create-mile-scale.test.js — 2026-12-08 miPerHex canonical-shape
// change: every outdoor map doc stores its OWN miles-per-hex scale (the board
// legend renders `1 hex = <miPerHex> miles`), and the ordinary outdoor create
// builder stamps the shared DEFAULT_MI_PER_HEX (6) — the builder is a
// whitelist, so a body value never overrides the stamp. Indoor docs carry no
// scale (the field is outdoor-only). Mock harness mirrors
// maps.outdoor-create-seed.test.js.

import { request } from '../test-utils/localhostSupertest.js';
import express from 'express';
import maps from './maps.js';
import { DEFAULT_MI_PER_HEX } from '../../src/config/outdoorConfig.js';

// ─── Mocks (mirrors maps.outdoor-create-seed.test.js) ────────────────────────

const MOCK_FS = new Map();
const MOCK_ACTIVE_MAPS = new Map();

function clearMocks() {
    MOCK_FS.clear();
    MOCK_ACTIVE_MAPS.clear();
}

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
}));

function createTestApp() {
    const app = express();
    app.use(express.json());
    app.use(maps);
    return app;
}

const MAPS_DIR = '/mock/campaigns/test-campaign/maps';

// Parse the document actually persisted by the create route (raw writeFileSync
// bytes — exactly what a later GET serves).
const storedDoc = (fileName) => JSON.parse(MOCK_FS.get(`${MAPS_DIR}/${fileName}`));

describe('maps — outdoor create stamps the miPerHex scale (2026-12-08 canonical shape)', () => {
    afterEach(clearMocks);

    beforeEach(() => {
        MOCK_FS.set(MAPS_DIR, []);
    });

    it('outdoor create stamps the shared default scale (6) on the stored doc', async () => {
        const res = await request(createTestApp())
            .post('/api/campaigns/test-campaign/maps')
            .send({ name: 'scale-plain', type: 'outdoor', gridSize: 30 });

        expect(res.status).toBe(201);
        const doc = storedDoc('scale-plain.json');
        expect(doc.type).toBe('outdoor');
        expect(doc.miPerHex).toBe(DEFAULT_MI_PER_HEX);
        expect(doc.miPerHex).toBe(6);
    });

    it('the create whitelist stamps the scale even when the body claims another (no body passthrough)', async () => {
        const res = await request(createTestApp())
            .post('/api/campaigns/test-campaign/maps')
            .send({ name: 'scale-hostile', type: 'outdoor', gridSize: 30, miPerHex: 99 });

        expect(res.status).toBe(201);
        // The builder never reads body.miPerHex — the overview's 24 rides the
        // world-map lanes (seed copy / refresh merge), never an ordinary create.
        expect(storedDoc('scale-hostile.json').miPerHex).toBe(6);
    });

    it('indoor create carries NO scale key (the field is outdoor-only)', async () => {
        const res = await request(createTestApp())
            .post('/api/campaigns/test-campaign/maps')
            .send({ name: 'scale-indoor', type: 'indoor', gridSize: 20 });

        expect(res.status).toBe(201);
        expect(storedDoc('scale-indoor.json')).not.toHaveProperty('miPerHex');
    });
});