// @maintained-by-ai
// NPC board chip lane (map-campaign-weave): the narrow visitor-open chip
// source for the map's POI popover "present here" chips — GET /npcs/board
// answers a field WHITELIST ({ name, attitude, race, classRole }; owner
// ruling 2026-12-10 — a map board must not pull full stat blocks for chips,
// and secrets/goals/notes never cross THIS lane) with draft rows dropped.
// The pre-existing open GET /npcs lane (Initiative mount + the attack
// pipeline consume full rows from every origin) and the GM-only write gate
// must both stay byte-unchanged. Mock setup mirrors npcs-localhost-guard.
// test.js (real jsonEntityCrud + fs/campaignPaths/imageUtils mocks + publish
// spy).
import express from 'express';
import { request } from '../test-utils/localhostSupertest.js';

const FILE_SYSTEM = new Map();
const NPCS_PATH = '/mock/campaigns/test-campaign/data/npcs.json';

const BOARD_NPC = {
    name: 'Marta Copperkettle',
    race: 'lightfoot halfling',
    classRole: 'innkeeper',
    attitude: 'positive',
    appearance: '',
    personality: 'Cheerful but keeps ledger books under the bar.',
    goals: 'GM-ONLY goal text',
    secrets: 'GM-ONLY secret text',
    notes: 'GM-ONLY notes text',
    armorClass: null,
    hitPoints: null,
    actions: [],
    updatedAt: 1793124887756,
};
const DRAFT_NPC = {
    name: 'AI Draft NPC',
    attitude: 'neutral',
    secrets: 'draft spoiler secret',
    draft: true,
    updatedAt: 1793124887999,
};

function setupNPCs(npcs) {
    FILE_SYSTEM.clear();
    FILE_SYSTEM.set('/mock/campaigns/test-campaign/data', '');
    FILE_SYSTEM.set(NPCS_PATH, JSON.stringify(npcs, null, 2));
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
        renameSync: (oldPath, newPath) => {
            const data = FILE_SYSTEM.get(oldPath);
            if (data !== undefined) {
                FILE_SYSTEM.set(newPath, data);
                FILE_SYSTEM.delete(oldPath);
            }
        },
    },
    existsSync: (p) => FILE_SYSTEM.has(p),
    readFileSync: (p) => {
        const val = FILE_SYSTEM.get(p);
        if (val === undefined) throw new Error(`ENOENT: ${p}`);
        return val;
    },
    writeFileSync: (p, c) => { FILE_SYSTEM.set(p, c); },
    mkdirSync: (p) => { FILE_SYSTEM.set(p, ''); },
    renameSync: (oldPath, newPath) => {
        const data = FILE_SYSTEM.get(oldPath);
        if (data !== undefined) {
            FILE_SYSTEM.set(newPath, data);
            FILE_SYSTEM.delete(oldPath);
        }
    },
}));

vi.mock('../utils/campaignPaths.js', () => ({
    campaignDataFile: vi.fn((campaign, fileName) => `/mock/campaigns/${campaign}/data/${fileName}`),
    ensureDataDir: vi.fn((campaign) => { FILE_SYSTEM.set(`/mock/campaigns/${campaign}/data`, ''); }),
    campaignImagesDir: vi.fn((campaign) => `/mock/campaigns/${campaign}/images`),
}));

vi.mock('../utils/imageUtils.js', () => ({
    processImageUpload: vi.fn(),
    deleteCharacterImage: vi.fn(),
}));

const publishSpy = vi.hoisted(() => vi.fn());
vi.mock('../utils/changeData.js', () => ({
    warnIfNewTopLevelKey: vi.fn(),
    publish: publishSpy,
}));

import npcs from './npcs.js';

const LAN_HOSTS = ['10.0.0.5', '192.168.0.44', '192.168.0.44:5173', 'example.test'];
const BOARD_URL = '/api/campaigns/test-campaign/npcs/board';
const WHITELIST = ['name', 'attitude', 'race', 'classRole'];

function createTestApp() {
    const app = express();
    app.use(express.json());
    app.use(npcs);
    return app;
}

beforeEach(() => {
    setupNPCs([BOARD_NPC, DRAFT_NPC]);
    publishSpy.mockClear();
});

afterEach(() => {
    FILE_SYSTEM.clear();
});

describe('npcs /board lane — player-facing chip whitelist read', () => {
    it.each(LAN_HOSTS)(
        'GET board with Host %s ⇒ 200 whitelisted chip rows only (secrets/goals/notes never cross THIS lane)',
        async (host) => {
            const res = await request(createTestApp())
                .get(BOARD_URL)
                .set('Host', host);

            expect(res.status).toBe(200);
            expect(res.body.npcs.map(n => n.name)).toEqual(['Marta Copperkettle']);
            res.body.npcs.forEach(row => {
                expect(Object.keys(row).sort()).toEqual(
                    WHITELIST.filter(field => row[field] !== undefined).sort()
                );
            });
            expect(res.body.npcs[0].attitude).toBe('positive');
            expect(res.body.npcs[0].race).toBe('lightfoot halfling');
            // GM planning text + stat blocks: absent as KEYS and as bytes.
            const wire = JSON.stringify(res.body);
            expect(wire).not.toContain('GM-ONLY');
            expect(wire).not.toContain('"secrets"');
            expect(wire).not.toContain('"goals"');
            expect(wire).not.toContain('"notes"');
            expect(wire).not.toContain('"actions"');
            // Draft rows never reach the board — from ANY origin.
            expect(wire).not.toContain('AI Draft NPC');
            expect(wire).not.toContain('draft spoiler');
            expect(publishSpy).not.toHaveBeenCalled();
        }
    );

    it('localhost board read returns the SAME approved rows', async () => {
        const res = await request(createTestApp())
            .get(BOARD_URL)
            .set('Host', 'localhost');

        expect(res.status).toBe(200);
        expect(res.body.npcs.map(n => n.name)).toEqual(['Marta Copperkettle']);
        expect(JSON.stringify(res.body)).not.toContain('AI Draft NPC');
    });

    it('missing npcs file answers an empty board (200 { npcs: [] })', async () => {
        setupNPCs(null);
        FILE_SYSTEM.delete(NPCS_PATH);
        const res = await request(createTestApp())
            .get(BOARD_URL)
            .set('Host', '10.0.0.5');

        expect(res.status).toBe(200);
        expect(res.body).toEqual({ npcs: [] });
    });
});

describe('npcs — board lane leaves both existing lanes byte-unchanged', () => {
    it('the open GET /npcs lane still answers FULL rows to every origin (Initiative/attack-pipeline contract)', async () => {
        const visitor = await request(createTestApp())
            .get('/api/campaigns/test-campaign/npcs')
            .set('Host', '10.0.0.5');
        expect(visitor.status).toBe(200);
        // Draft invisibility is the factory's existing doctrine (visitors see
        // approved rows only) — but FULL rows: the chip lane is a whitelist,
        // not a replacement for the open lane.
        expect(visitor.body.npcs.map(n => n.name)).toEqual(['Marta Copperkettle']);
        expect(visitor.body.npcs[0].secrets).toBe('GM-ONLY secret text');
        expect(visitor.body.npcs[0].actions).toEqual([]);

        const gm = await request(createTestApp())
            .get('/api/campaigns/test-campaign/npcs')
            .set('Host', 'localhost');
        expect(gm.body.npcs.length).toBe(2);
    });

    it.each(LAN_HOSTS)(
        'POST board with Host %s ⇒ 403 GM-only (the write gate covers the sub-path)',
        async (host) => {
            const res = await request(createTestApp())
                .post(BOARD_URL)
                .set('Host', host)
                .send({ npcs: [] });

            expect(res.status).toBe(403);
            expect(res.body.error).toBe('Access denied: GM-only feature');
            expect(JSON.parse(FILE_SYSTEM.get(NPCS_PATH))).toHaveLength(2);
            expect(publishSpy).not.toHaveBeenCalled();
        }
    );

    it('localhost POST/DELETE on the board path 404s — no write lane exists there', async () => {
        const posted = await request(createTestApp())
            .post(BOARD_URL)
            .set('Host', 'localhost')
            .send({ npcs: [] });
        expect(posted.status).toBe(404);

        const deleted = await request(createTestApp())
            .delete(BOARD_URL)
            .set('Host', 'localhost');
        expect(deleted.status).toBe(404);

        expect(JSON.parse(FILE_SYSTEM.get(NPCS_PATH))).toHaveLength(2);
        expect(publishSpy).not.toHaveBeenCalled();
    });
});