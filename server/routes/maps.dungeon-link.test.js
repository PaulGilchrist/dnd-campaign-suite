// maps.dungeon-link.test.js — dungeons-lane plan Phase 1: the OPTIONAL indoor
// `dungeonId` link (N maps → 1 dungeon). Covers the create builder stamp, the
// canonical absence when unbound, the PUT-lane shape guard (non-empty string or
// absent), and the list-envelope fold the Dungeons planner's "Open map" lookup
// resolves from. Mock harness mirrors maps.create-generation-opts.test.js.

import { request } from '../test-utils/localhostSupertest.js';
import express from 'express';
import maps from './maps.js';

// ─── Mocks (mirrors maps.create-generation-opts.test.js) ─────────────────────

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
            // The list route reads with { withFileTypes: true } and filters on
            // item.isFile()/item.name — wrap the stored names as Dirent-likes.
            return (Array.isArray(entries) ? entries : [])
                .map(name => ({ name, isFile: () => String(name).endsWith('.json') }));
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

describe('maps — indoor dungeonId link (dungeons-lane plan Phase 1)', () => {
    afterEach(clearMocks);

    beforeEach(() => {
        MOCK_FS.set(MAPS_DIR, []);
    });

    it('indoor create stamps body.dungeonId verbatim', async () => {
        const res = await request(createTestApp())
            .post('/api/campaigns/test-campaign/maps')
            .send({ name: 'undermountain-l1', type: 'indoor', gridSize: 30, dungeonId: 'Undermountain' });

        expect(res.status).toBe(201);
        expect(storedDoc('undermountain-l1.json').dungeonId).toBe('Undermountain');
    });

    it('indoor create WITHOUT dungeonId stores no dungeonId key (canonical absence)', async () => {
        const res = await request(createTestApp())
            .post('/api/campaigns/test-campaign/maps')
            .send({ name: 'plain-room', type: 'indoor', gridSize: 30 });

        expect(res.status).toBe(201);
        expect(storedDoc('plain-room.json')).not.toHaveProperty('dungeonId');
    });

    it('indoor create with a BLANK dungeonId is refused (400, nothing written)', async () => {
        const res = await request(createTestApp())
            .post('/api/campaigns/test-campaign/maps')
            .send({ name: 'bad-link', type: 'indoor', gridSize: 30, dungeonId: '   ' });

        expect(res.status).toBe(400);
        expect(res.body.error).toContain('dungeonId');
        expect(MOCK_FS.get(`${MAPS_DIR}/bad-link.json`)).toBeUndefined();
    });

    it('PUT with a non-string dungeonId is refused (400)', async () => {
        // Seed a stored indoor doc so the PUT targets an existing map.
        MOCK_FS.set(`${MAPS_DIR}/undermountain-l1.json`, JSON.stringify({
            name: 'undermountain-l1', type: 'indoor', gridSize: 30, dungeonId: 'Undermountain',
        }));
        MOCK_FS.set(MAPS_DIR, ['undermountain-l1.json']);

        const res = await request(createTestApp())
            .put('/api/campaigns/test-campaign/maps/undermountain-l1')
            .send({ name: 'undermountain-l1', type: 'indoor', gridSize: 30, dungeonId: 42 });

        expect(res.status).toBe(400);
        expect(res.body.error).toContain('dungeonId');
    });

    it('the list envelope folds dungeonId onto an indoor row (planner lookup)', async () => {
        MOCK_FS.set(`${MAPS_DIR}/undermountain-l1.json`, JSON.stringify({
            displayName: 'Undermountain L1', name: 'undermountain-l1', type: 'indoor', gridSize: 30, dungeonId: 'Undermountain',
        }));
        MOCK_FS.set(MAPS_DIR, ['undermountain-l1.json']);

        const res = await request(createTestApp())
            .get('/api/campaigns/test-campaign/maps');

        expect(res.status).toBe(200);
        const row = res.body.maps.find(m => m.fileName === 'undermountain-l1.json');
        expect(row.dungeonId).toBe('Undermountain');
    });

    it('the list envelope omits dungeonId for an unbound map (honest absence)', async () => {
        MOCK_FS.set(`${MAPS_DIR}/plain-room.json`, JSON.stringify({
            name: 'plain-room', type: 'indoor', gridSize: 30,
        }));
        MOCK_FS.set(MAPS_DIR, ['plain-room.json']);

        const res = await request(createTestApp())
            .get('/api/campaigns/test-campaign/maps');

        expect(res.status).toBe(200);
        const row = res.body.maps.find(m => m.fileName === 'plain-room.json');
        expect(row.dungeonId).toBeUndefined();
    });
});
