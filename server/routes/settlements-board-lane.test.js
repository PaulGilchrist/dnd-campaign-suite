// @maintained-by-ai
// Settlement board read lane (map-campaign-weave): the narrow visitor-open
// door on the /settlements path is GET /settlements/board, answering a field
// WHITELIST (owner ruling 2026-12-10: the public settlement fields + the
// authored playerDescription — GM `description`/`notes`/`threat` NEVER leave
// the server) with draft rows dropped for every origin. The GM CRUD gate must
// stay byte-unchanged: every other method on every /settlements path still
// 403s non-localhost and no write lane opened. Mock setup mirrors
// quests-board-lane.test.js (real jsonEntityCrud + fs/campaignPaths mocks +
// publish spy).
import express from 'express';
import { request } from '../test-utils/localhostSupertest.js';

const FILE_SYSTEM = new Map();
const SETTLEMENTS_PATH = '/mock/campaigns/test-campaign/data/settlements.json';

const BOARD_SETTLEMENT = {
    name: 'Ironhaven',
    size: 'town',
    description: 'GM-ONLY: a bustling mining town built into the cliff',
    playerDescription: 'Smoke and forge-light rise from a town carved into the cliff face.',
    atmosphere: 'Gritty but friendly, with a strong sense of community',
    government: 'Merchant council led by Mayor Thorn',
    population: '5,000 souls',
    services: [{ type: 'inn', name: 'The Rusty Anchor', description: 'A fine inn' }],
    notableNPCs: [{ name: 'Mayor Thorn', role: 'Mayor', description: 'Shrewd' }],
    rumors: ['The wards under the town need a sacrifice.', 'Dwarven clan Ironforge rules the mines.'],
    tags: 'mining, cliffside',
    notes: 'GM-ONLY: home to the Ironforge clan',
    threat: 'GM-ONLY: the protective wards require a sacrifice',
    updatedAt: 1793133961018,
};
const DRAFT_SETTLEMENT = {
    name: 'AI Draft Town',
    size: 'village',
    description: 'Unapproved content',
    notes: 'draft spoiler notes',
    draft: true,
    updatedAt: 1793133961999,
};

function setupSettlements(settlements) {
    FILE_SYSTEM.clear();
    FILE_SYSTEM.set('/mock/campaigns/test-campaign/data', '');
    FILE_SYSTEM.set(SETTLEMENTS_PATH, JSON.stringify(settlements, null, 2));
}

vi.mock('fs', () => ({
    default: {
        existsSync: (p) => FILE_SYSTEM.has(p),
        readFileSync: (p) => {
            const val = FILE_SYSTEM.get(p);
            if (val === undefined) throw new Error(`ENOENT: ${p}`);
            return val;
        },
        writeFileSync: (p, c) => { FILE_SYSTEM.set(p, c); },
        mkdirSync: (p) => { FILE_SYSTEM.set(p, ''); },
    },
    existsSync: (p) => FILE_SYSTEM.has(p),
    readFileSync: (p) => {
        const val = FILE_SYSTEM.get(p);
        if (val === undefined) throw new Error(`ENOENT: ${p}`);
        return val;
    },
    writeFileSync: (p, c) => { FILE_SYSTEM.set(p, c); },
    mkdirSync: (p) => { FILE_SYSTEM.set(p, ''); },
}));

vi.mock('../utils/campaignPaths.js', () => ({
    campaignDataFile: vi.fn((campaign, fileName) => `/mock/campaigns/${campaign}/data/${fileName}`),
    ensureDataDir: vi.fn((campaign) => { FILE_SYSTEM.set(`/mock/campaigns/${campaign}/data`, ''); }),
}));

const publishSpy = vi.hoisted(() => vi.fn());
vi.mock('../utils/changeData.js', () => ({
    warnIfNewTopLevelKey: vi.fn(),
    publish: publishSpy,
}));

import settlements from './settlements.js';

const LAN_HOSTS = ['10.0.0.5', '192.168.0.44', '192.168.0.44:5173', 'example.test'];
const BOARD_URL = '/api/campaigns/test-campaign/settlements/board';
const WHITELIST = ['name', 'size', 'government', 'atmosphere', 'population', 'tags', 'services', 'rumors', 'playerDescription'];

function createTestApp() {
    const app = express();
    app.use(express.json());
    app.use(settlements);
    return app;
}

beforeEach(() => {
    setupSettlements([BOARD_SETTLEMENT, DRAFT_SETTLEMENT]);
    publishSpy.mockClear();
});

afterEach(() => {
    FILE_SYSTEM.clear();
});

describe('settlements /board lane — player-facing whitelist read', () => {
    it.each(LAN_HOSTS)(
        'GET board with Host %s ⇒ 200 whitelisted rows only (GM text never leaves the server)',
        async (host) => {
            const res = await request(createTestApp())
                .get(BOARD_URL)
                .set('Host', host);

            expect(res.status).toBe(200);
            expect(res.body.settlements.map(s => s.name)).toEqual(['Ironhaven']);
            res.body.settlements.forEach(row => {
                expect(Object.keys(row).sort()).toEqual(
                    WHITELIST.filter(field => row[field] !== undefined).sort()
                );
            });
            // The authored player-facing line IS on the wire…
            expect(res.body.settlements[0].playerDescription)
                .toBe('Smoke and forge-light rise from a town carved into the cliff face.');
            expect(res.body.settlements[0].services).toHaveLength(1);
            expect(res.body.settlements[0].rumors).toHaveLength(2);
            // …and the GM planning text never crosses: the top-level key check
            // above proves description/notes/threat are NOT row keys (service
            // rows keep their own player-facing description field — the
            // whitelist polices the settlement row, not the service shape),
            // and the GM bytes are absent from the wire entirely.
            const wire = JSON.stringify(res.body);
            expect(wire).not.toContain('GM-ONLY');
            expect(wire).not.toContain('Ironforge clan');
            expect(wire).not.toContain('protective wards require');
            // Draft rows never reach the board — from ANY origin.
            expect(wire).not.toContain('AI Draft Town');
            expect(wire).not.toContain('draft spoiler');
            expect(publishSpy).not.toHaveBeenCalled();
        }
    );

    it('localhost board read returns the SAME approved rows (GM-only fields still withheld)', async () => {
        const res = await request(createTestApp())
            .get(BOARD_URL)
            .set('Host', 'localhost');

        expect(res.status).toBe(200);
        expect(res.body.settlements.map(s => s.name)).toEqual(['Ironhaven']);
        const wire = JSON.stringify(res.body);
        expect(wire).not.toContain('AI Draft Town');
        expect(wire).not.toContain('GM-ONLY');
    });

    it('missing settlements file answers an empty board (200 { settlements: [] })', async () => {
        setupSettlements(null);
        FILE_SYSTEM.delete(SETTLEMENTS_PATH);
        const res = await request(createTestApp())
            .get(BOARD_URL)
            .set('Host', '10.0.0.5');

        expect(res.status).toBe(200);
        expect(res.body).toEqual({ settlements: [] });
    });
});

describe('settlements — board lane opens NO write door and leaves the GM gate intact', () => {
    it.each(LAN_HOSTS)(
        'POST board with Host %s ⇒ 403 GM-only (the gate covers the sub-path)',
        async (host) => {
            const res = await request(createTestApp())
                .post(BOARD_URL)
                .set('Host', host)
                .send({ settlements: [] });

            expect(res.status).toBe(403);
            expect(res.body.error).toBe('Access denied: GM-only feature');
            expect(JSON.parse(FILE_SYSTEM.get(SETTLEMENTS_PATH))).toHaveLength(2);
            expect(publishSpy).not.toHaveBeenCalled();
        }
    );

    it('localhost POST/DELETE on the board path 404s — no write lane exists there', async () => {
        const posted = await request(createTestApp())
            .post(BOARD_URL)
            .set('Host', 'localhost')
            .send({ settlements: [] });
        expect(posted.status).toBe(404);

        const deleted = await request(createTestApp())
            .delete(BOARD_URL)
            .set('Host', 'localhost');
        expect(deleted.status).toBe(404);

        expect(JSON.parse(FILE_SYSTEM.get(SETTLEMENTS_PATH))).toHaveLength(2);
        expect(publishSpy).not.toHaveBeenCalled();
    });

    it('the untouched GM CRUD lanes keep answering (visitor /settlements still 403, GM list still full rows)', async () => {
        const visitor = await request(createTestApp())
            .get('/api/campaigns/test-campaign/settlements')
            .set('Host', '10.0.0.5');
        expect(visitor.status).toBe(403);
        expect(visitor.body.error).toBe('Access denied: GM-only feature');

        const gm = await request(createTestApp())
            .get('/api/campaigns/test-campaign/settlements')
            .set('Host', 'localhost');
        expect(gm.status).toBe(200);
        // The planner keeps seeing everything: GM text + the draft row — the
        // board lane is the ONLY whitelist.
        expect(gm.body.settlements.length).toBe(2);
        expect(gm.body.settlements[0].notes).toContain('Ironforge clan');
    });
});