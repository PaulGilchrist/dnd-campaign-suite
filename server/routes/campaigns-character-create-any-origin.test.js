// @maintained-by-ai 2026-12-07
// Character CREATE is a PLAYER lane (owner ruling 2026-12-07): "+ Add
// Character" is how someone joins a table with a sheet of their own, so the
// POST lane answers every origin — this replaces the GM-only guard filed as
// bug-player-view-can-create-characters, withdrawn with that ruling. The
// guards BELOW the route entry are origin-neutral and stay load-bearing here:
// a network create still meets the same plain-English 400s (section shape,
// duplicate name) a GM create always has. DELETE remains GM-only
// (campaigns-character-delete-localhost-guard.test.js); the partial-merge PATCH
// lane has always been open (campaigns-character-put-any-origin.test.js pins
// it alongside the wizard save).
import express from 'express';
import { request } from '../test-utils/localhostSupertest.js';

// Shape-guard-compatible: all six standard abilities with numeric baseScore
// (entry-shape guard in campaigns-character.js).
const standardAbilities = () => (
    ['Strength', 'Dexterity', 'Constitution', 'Intelligence', 'Wisdom', 'Charisma']
        .map((name) => ({ name, baseScore: 10 }))
);

const loadableCharacter = (name) => ({
    name,
    level: 1,
    race: { name: 'Human' },
    class: { name: 'Fighter', subclass: { name: 'Champion' } },
    abilities: standardAbilities(),
    inventory: { magicItems: [], equipped: [] },
});

const FILE_SYSTEM = new Map();

function setupFs(entries) {
    FILE_SYSTEM.clear();
    FILE_SYSTEM.set('/mock/campaigns/test-campaign', '');
    for (const [p, content] of Object.entries(entries)) {
        FILE_SYSTEM.set(p, typeof content === 'string' ? content : JSON.stringify(content, null, 2));
    }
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
        unlinkSync: (p) => { FILE_SYSTEM.delete(p); },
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
    writeFileSync: (p, c) => FILE_SYSTEM.set(p, c),
    unlinkSync: (p) => { FILE_SYSTEM.delete(p); },
    renameSync: (oldPath, newPath) => {
        const data = FILE_SYSTEM.get(oldPath);
        if (data !== undefined) {
            FILE_SYSTEM.set(newPath, data);
            FILE_SYSTEM.delete(oldPath);
        }
    },
}));

vi.mock('../utils/campaignPaths.js', () => ({
    campaignDir: vi.fn((campaign) => `/mock/campaigns/${campaign}`),
    campaignImagesDir: vi.fn((campaign) => `/mock/campaigns/${campaign}/images`),
}));

vi.mock('../utils/imageUtils.js', () => ({
    processImageUpload: vi.fn(),
    deleteCharacterImage: vi.fn(),
}));

let publishedEvents = [];
vi.mock('../utils/changeData.js', () => ({
    warnIfNewTopLevelKey: vi.fn(),
    publish: vi.fn((key, data) => { publishedEvents.push({ key, data }); }),
    removeChangeDataKey: vi.fn(),
}));

import campaignsCharacter from './campaigns-character.js';

const PLAYER_HOSTS = ['192.168.0.239', '100.92.171.80', 'example.test'];

function createTestApp() {
    const app = express();
    app.use(express.json());
    app.use(campaignsCharacter);
    return app;
}

beforeEach(() => {
    FILE_SYSTEM.clear();
    publishedEvents = [];
});

describe('campaignsCharacter — POST create answers every origin', () => {
    it.each(PLAYER_HOSTS)(
        'POST /api/campaigns/:campaign from %s ⇒ 201 + file written + broadcast',
        async (host) => {
            setupFs({});

            const res = await request(createTestApp())
                .post('/api/campaigns/test-campaign')
                .set('Host', host)
                .send({ campaignName: 'test-campaign', character: loadableCharacter('LANPlayer') });

            expect(res.status).toBe(201);
            expect(res.body).toHaveProperty('fileName', 'LANPlayer.json');
            expect(FILE_SYSTEM.has('/mock/campaigns/test-campaign/LANPlayer.json')).toBe(true);
            expect(publishedEvents.find((e) => e.key === 'character-create-test-campaign-LANPlayer.json')).toBeTruthy();
        }
    );

    it('the GM (localhost) create lane is unchanged (201 + file + broadcast)', async () => {
        setupFs({});

        const res = await request(createTestApp())
            .post('/api/campaigns/test-campaign')
            .set('Host', 'localhost')
            .send({ campaignName: 'test-campaign', character: loadableCharacter('GMProbe') });

        expect(res.status).toBe(201);
        expect(res.body).toHaveProperty('fileName', 'GMProbe.json');
        expect(FILE_SYSTEM.has('/mock/campaigns/test-campaign/GMProbe.json')).toBe(true);
        expect(publishedEvents.find((e) => e.key === 'character-create-test-campaign-GMProbe.json')).toBeTruthy();
    });

    it('127.0.0.1 create still succeeds for the loopback GM host', async () => {
        setupFs({});

        const res = await request(createTestApp())
            .post('/api/campaigns/test-campaign')
            .set('Host', '127.0.0.1')
            .send({ character: loadableCharacter('LoopbackProbe') });

        expect(res.status).toBe(201);
        expect(FILE_SYSTEM.has('/mock/campaigns/test-campaign/LoopbackProbe.json')).toBe(true);
    });

    describe('the guards under the open route entry stay origin-neutral', () => {
        it('a network create of an unloadable body answers the same shape 400, disk-inert', async () => {
            setupFs({});

            const res = await request(createTestApp())
                .post('/api/campaigns/test-campaign')
                .set('Host', '192.168.0.239')
                .send({ campaignName: 'test-campaign', character: { name: 'HalfBuilt', level: 1 } });

            expect(res.status).toBe(400);
            expect(res.body.error).toMatch(/missing required data/i);
            expect(FILE_SYSTEM.has('/mock/campaigns/test-campaign/HalfBuilt.json')).toBe(false);
            expect(publishedEvents).toHaveLength(0);
        });

        it('a network create of an existing name answers the same duplicate 400, never overwriting', async () => {
            setupFs({
                '/mock/campaigns/test-campaign/Taken.json': loadableCharacter('Taken'),
            });
            const before = FILE_SYSTEM.get('/mock/campaigns/test-campaign/Taken.json');

            const res = await request(createTestApp())
                .post('/api/campaigns/test-campaign')
                .set('Host', '192.168.0.239')
                .send({ campaignName: 'test-campaign', character: loadableCharacter('Taken') });

            expect(res.status).toBe(400);
            expect(res.body.error).toBe('A character with that name already exists');
            expect(FILE_SYSTEM.get('/mock/campaigns/test-campaign/Taken.json')).toBe(before);
            expect(publishedEvents).toHaveLength(0);
        });
    });

    it('existing-character read lane (GET on the .json file) stays reachable from the network view', async () => {
        setupFs({
            '/mock/campaigns/test-campaign/AasimarTest.json': { name: 'AasimarTest', level: 20 },
        });

        const res = await request(createTestApp())
            .get('/api/campaigns/test-campaign/AasimarTest.json')
            .set('Host', '192.168.0.239');
        expect(res.status).toBe(200);
        expect(res.body).toHaveProperty('name', 'AasimarTest');
    });
});
