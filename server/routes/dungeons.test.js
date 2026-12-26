// Dungeons lane tests (dungeons-lane plan Phase 1) — mirrors the
// settlements-localhost-guard.test.js setup (REAL jsonEntityCrud factory; only
// fs + campaign paths + changeData publish mocked) plus the lane's own guards
// (duplicate-name, name-required, concurrent-save, resurrection). The dungeons
// lane is GM-only with NO player board lane (owner ruling 2026-12-26), so the
// visitor-origin 403 face covers every method with no narrow open read.
import express from 'express';
import { request } from '../test-utils/localhostSupertest.js';

const FILE_SYSTEM = new Map();

const DUNGEONS_PATH = '/mock/campaigns/test-campaign/dungeons.json';

const GM_DUNGEON = {
    name: 'Undermountain',
    description: 'A vast dungeon complex',
    atmosphere: 'Damp stone',
    tags: 'underdark',
    notes: 'GM prep',
    updatedAt: 1793127696761,
};
const GM_DUNGEON_TWO = {
    name: 'Webster\'s Cave',
    description: 'A simple cave',
    updatedAt: 1793127696800,
};

function setupDungeons(dungeons) {
    FILE_SYSTEM.clear();
    FILE_SYSTEM.set('/mock/campaigns/test-campaign', '');
    FILE_SYSTEM.set(DUNGEONS_PATH, JSON.stringify(dungeons, null, 2));
}

vi.mock('fs', () => ({
    default: {
        existsSync: (p) => FILE_SYSTEM.has(p),
        readFileSync: (p) => {
            const val = FILE_SYSTEM.get(p);
            if (val === undefined) throw new Error(`ENOENT: ${p}`);
            return val;
        },
        writeFileSync: (p, c) => FILE_SYSTEM.set(p, c),
        mkdirSync: (p) => { FILE_SYSTEM.set(p, ''); },
    },
    existsSync: (p) => FILE_SYSTEM.has(p),
    readFileSync: (p) => {
        const val = FILE_SYSTEM.get(p);
        if (val === undefined) throw new Error(`ENOENT: ${p}`);
        return val;
    },
    writeFileSync: (p, c) => FILE_SYSTEM.set(p, c),
    mkdirSync: (p) => { FILE_SYSTEM.set(p, ''); },
}));

vi.mock('../utils/campaignPaths.js', () => ({
    campaignDataFile: vi.fn((campaign, fileName) => `/mock/campaigns/${campaign}/${fileName}`),
    ensureDataDir: vi.fn((campaign) => { FILE_SYSTEM.set(`/mock/campaigns/${campaign}/data`, ''); }),
}));

const publishSpy = vi.hoisted(() => vi.fn());
vi.mock('../utils/changeData.js', () => ({
    warnIfNewTopLevelKey: vi.fn(),
    publish: publishSpy,
}));

import dungeons from './dungeons.js';

// Same honest dev-proxy Host values as settlements-localhost-guard.test.js —
// a LAN client browsing http://<en0-ip>:5173 sends these through the :5173
// proxy (changeOrigin:false keeps the real Host), so the server treats them
// as visitors.
const LAN_HOSTS = [
    '10.0.0.5',
    '192.168.0.44',
    '192.168.0.44:5173',
    'example.test',
];

function createTestApp() {
    const app = express();
    app.use(express.json());
    app.use(dungeons);
    return app;
}

beforeEach(() => {
    setupDungeons([GM_DUNGEON, GM_DUNGEON_TWO]);
    publishSpy.mockClear();
});

afterEach(() => {
    FILE_SYSTEM.clear();
});

// ─── GM-only lane gate (visitor-origin 403 on every method) ──────────────────

describe('dungeons — GM-only lane gate (visitor-origin 403 on every method)', () => {
    it.each(LAN_HOSTS)(
        'GET list with Host %s ⇒ 403 GM-only (no dungeon data leaks)',
        async (host) => {
            const res = await request(createTestApp())
                .get('/api/campaigns/test-campaign/dungeons')
                .set('Host', host);

            expect(res.status).toBe(403);
            expect(res.body.error).toBe('Access denied: GM-only feature');
            expect(JSON.stringify(res.body)).not.toContain('Undermountain');
            expect(publishSpy).not.toHaveBeenCalled();
        }
    );

    it.each(LAN_HOSTS)(
        'GET one row with Host %s ⇒ 403 GM-only (row existence unprobed)',
        async (host) => {
            const res = await request(createTestApp())
                .get('/api/campaigns/test-campaign/dungeons/Undermountain')
                .set('Host', host);

            expect(res.status).toBe(403);
            expect(res.body.error).toBe('Access denied: GM-only feature');
            expect(JSON.stringify(res.body)).not.toContain('Undermountain');
        }
    );

    it.each(LAN_HOSTS)(
        'POST full-array with Host %s ⇒ 403 GM-only, disk inert',
        async (host) => {
            const res = await request(createTestApp())
                .post('/api/campaigns/test-campaign/dungeons')
                .set('Host', host)
                .send({
                    dungeons: [
                        { ...GM_DUNGEON },
                        { ...GM_DUNGEON_TWO },
                        { name: 'OP Visitor Hold', description: 'honest visitor append' },
                    ],
                });

            expect(res.status).toBe(403);
            expect(res.body.error).toBe('Access denied: GM-only feature');
            expect(JSON.parse(FILE_SYSTEM.get(DUNGEONS_PATH))).toEqual([GM_DUNGEON, GM_DUNGEON_TWO]);
            expect(publishSpy).not.toHaveBeenCalled();
        }
    );

    it.each(LAN_HOSTS)(
        'PUT upsert with Host %s ⇒ 403 before any conflict logic, disk inert',
        async (host) => {
            const res = await request(createTestApp())
                .put('/api/campaigns/test-campaign/dungeons/Undermountain')
                .set('Host', host)
                .send({ name: 'Undermountain', description: 'visitor tamper' });

            expect(res.status).toBe(403);
            expect(res.body.error).toBe('Access denied: GM-only feature');
            expect(JSON.parse(FILE_SYSTEM.get(DUNGEONS_PATH))).toEqual([GM_DUNGEON, GM_DUNGEON_TWO]);
            expect(publishSpy).not.toHaveBeenCalled();
        }
    );

    it.each(LAN_HOSTS)(
        'DELETE a row with Host %s ⇒ 403 GM-only (row survives)',
        async (host) => {
            const res = await request(createTestApp())
                .delete('/api/campaigns/test-campaign/dungeons/Undermountain')
                .set('Host', host);

            expect(res.status).toBe(403);
            expect(res.body.error).toBe('Access denied: GM-only feature');
            expect(JSON.parse(FILE_SYSTEM.get(DUNGEONS_PATH)).map(d => d.name))
                .toEqual(['Undermountain', 'Webster\'s Cave']);
            expect(publishSpy).not.toHaveBeenCalled();
        }
    );
});

// ─── localhost GM lane (read + write + broadcast) ────────────────────────────

describe('dungeons — localhost GM lane (read + write + broadcast)', () => {
    it('localhost GM GET list returns the rows (200)', async () => {
        const res = await request(createTestApp())
            .get('/api/campaigns/test-campaign/dungeons')
            .set('Host', 'localhost');

        expect(res.status).toBe(200);
        expect(res.body.dungeons.map(d => d.name)).toEqual(['Undermountain', 'Webster\'s Cave']);
    });

    it('localhost GM GET one row resolves (200 + dungeon wrapper)', async () => {
        const res = await request(createTestApp())
            .get('/api/campaigns/test-campaign/dungeons/Undermountain')
            .set('Host', 'localhost');

        expect(res.status).toBe(200);
        expect(res.body.dungeon.name).toBe('Undermountain');
    });

    it('localhost GM PUT upsert creates a row (200 + created broadcast)', async () => {
        const res = await request(createTestApp())
            .put('/api/campaigns/test-campaign/dungeons/New Dungeon')
            .set('Host', 'localhost')
            .send({ name: 'New Dungeon', description: 'fresh' });

        expect(res.status).toBe(200);
        expect(res.body.success).toBe(true);
        expect(res.body.dungeon.name).toBe('New Dungeon');
        const stored = JSON.parse(FILE_SYSTEM.get(DUNGEONS_PATH));
        expect(stored.map(d => d.name)).toEqual(['Undermountain', 'Webster\'s Cave', 'New Dungeon']);
        expect(typeof stored[2].updatedAt).toBe('number');
        expect(publishSpy).toHaveBeenCalledWith(
            'dungeons-list-test-campaign',
            expect.objectContaining({ action: 'created', id: 'New Dungeon' }),
            'test-campaign'
        );
    });

    it('localhost GM PUT upsert updates an existing row (200 + updated broadcast)', async () => {
        const res = await request(createTestApp())
            .put('/api/campaigns/test-campaign/dungeons/Undermountain')
            .set('Host', 'localhost')
            .send({ ...GM_DUNGEON, description: 'edited prose' });

        expect(res.status).toBe(200);
        const stored = JSON.parse(FILE_SYSTEM.get(DUNGEONS_PATH));
        expect(stored[0].description).toBe('edited prose');
        expect(publishSpy).toHaveBeenCalledWith(
            'dungeons-list-test-campaign',
            expect.objectContaining({ action: 'updated', id: 'Undermountain' }),
            'test-campaign'
        );
    });

    it('localhost GM DELETE removes the row (200 + deleted broadcast)', async () => {
        const res = await request(createTestApp())
            .delete('/api/campaigns/test-campaign/dungeons/Undermountain')
            .set('Host', 'localhost');

        expect(res.status).toBe(200);
        expect(res.body).toEqual({ success: true });
        expect(JSON.parse(FILE_SYSTEM.get(DUNGEONS_PATH)).map(d => d.name))
            .toEqual(['Webster\'s Cave']);
        expect(publishSpy).toHaveBeenCalledWith(
            'dungeons-list-test-campaign',
            { action: 'deleted', id: 'Undermountain' },
            'test-campaign'
        );
    });
});

// ─── Lane guards (duplicate-name, name-required, concurrent-save, resurrection) ──

describe('dungeons — PUT lane guards', () => {
    it('a blank name is refused (400)', async () => {
        // The planner disables Save on a blank name, so this is the server-side
        // backstop: a PUT to a valid row URL whose body renames to blank.
        const res = await request(createTestApp())
            .put('/api/campaigns/test-campaign/dungeons/Undermountain')
            .set('Host', 'localhost')
            .send({ name: '   ', description: 'no name' });

        expect(res.status).toBe(400);
        expect(res.body.error).toBe('Dungeon name is required');
    });

    it('a duplicate name (case-insensitive, another row) is refused (400)', async () => {
        const res = await request(createTestApp())
            .put('/api/campaigns/test-campaign/dungeons/New Dungeon')
            .set('Host', 'localhost')
            .send({ name: 'undermountain', description: 'case-insensitive collision' });

        expect(res.status).toBe(400);
        expect(res.body.error).toBe('A dungeon with that name already exists');
    });

    it('a rename that keeps the SAME row\'s name is not a self-collision (200)', async () => {
        const res = await request(createTestApp())
            .put('/api/campaigns/test-campaign/dungeons/Undermountain')
            .set('Host', 'localhost')
            .send({ ...GM_DUNGEON, description: 'edited, same name' });

        expect(res.status).toBe(200);
    });

    it('a stale echoed stamp is refused as a concurrent edit (409)', async () => {
        const stale = { ...GM_DUNGEON, updatedAt: GM_DUNGEON.updatedAt - 5000, description: 'stale edit' };
        const res = await request(createTestApp())
            .put('/api/campaigns/test-campaign/dungeons/Undermountain')
            .set('Host', 'localhost')
            .send(stale);

        expect(res.status).toBe(409);
        expect(res.body.conflict).toBe(true);
        expect(res.body.error).toContain('Undermountain');
    });

    it('a PUT for an absent row that echoes a stamp is refused as a resurrection (409)', async () => {
        const res = await request(createTestApp())
            .put('/api/campaigns/test-campaign/dungeons/Deleted Dungeon')
            .set('Host', 'localhost')
            .send({ name: 'Deleted Dungeon', updatedAt: 1793127696761 });

        expect(res.status).toBe(409);
        expect(res.body.conflict).toBe(true);
        expect(res.body.error).toContain('created or deleted');
    });
});

// ─── Rooms shape guard (dungeons-lane plan Phase 3) ───────────────────────────

describe('dungeons — rooms guard (PUT lane)', () => {
    it('a valid anchored room is accepted (200) and rides the row', async () => {
        const res = await request(createTestApp())
            .put('/api/campaigns/test-campaign/dungeons/Undermountain')
            .set('Host', 'localhost')
            .send({
                ...GM_DUNGEON,
                rooms: [{ id: 'r-1', name: 'Guard Room', description: 'Two sentries', mapName: 'undermountain-l1', poiId: 'poi-3' }],
            });

        expect(res.status).toBe(200);
        expect(res.body.dungeon.rooms).toHaveLength(1);
        expect(res.body.dungeon.rooms[0].name).toBe('Guard Room');
    });

    it('a room without a name is refused (400)', async () => {
        const res = await request(createTestApp())
            .put('/api/campaigns/test-campaign/dungeons/Undermountain')
            .set('Host', 'localhost')
            .send({ ...GM_DUNGEON, rooms: [{ id: 'r-1', name: '  ', description: 'no name' }] });

        expect(res.status).toBe(400);
        expect(res.body.error).toContain('room without a name');
    });

    it('a partial anchor (map without marker) is refused (400)', async () => {
        const res = await request(createTestApp())
            .put('/api/campaigns/test-campaign/dungeons/Undermountain')
            .set('Host', 'localhost')
            .send({ ...GM_DUNGEON, rooms: [{ id: 'r-1', name: 'Room', mapName: 'undermountain-l1' }] });

        expect(res.status).toBe(400);
        expect(res.body.error).toContain('anchor needs both a map and a marker');
    });

    it('a non-array rooms is refused (400)', async () => {
        const res = await request(createTestApp())
            .put('/api/campaigns/test-campaign/dungeons/Undermountain')
            .set('Host', 'localhost')
            .send({ ...GM_DUNGEON, rooms: 'nope' });

        expect(res.status).toBe(400);
        expect(res.body.error).toContain('rooms must be a list');
    });

    it('a dungeon WITHOUT the rooms key stays valid (never-invent)', async () => {
        const res = await request(createTestApp())
            .put('/api/campaigns/test-campaign/dungeons/Undermountain')
            .set('Host', 'localhost')
            .send({ ...GM_DUNGEON, description: 'edited, no rooms key' });

        expect(res.status).toBe(200);
        expect(res.body.dungeon).not.toHaveProperty('rooms');
    });
});
