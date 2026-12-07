// @maintained-by-ai 2026-12-07
// The character-file PUT lane is the character wizard's full-file save/rename,
// and it answers EVERY origin (owner ruling 2026-12-07): a player's daily
// edits — a level-up, re-choosing prepared spells, buying or selling kit — all
// commit through this one save. This replaces the GM-only guard filed as
// bug-visitor-edit-wizard-unguarded-character-file-put, withdrawn with that
// ruling.
//
// What still holds exactly as before: the non-`.json` fall-through to the
// change-data router runs FIRST (shared runtime writes are never captured here),
// the section-shape guard 400s an unloadable body disk-inert on every origin, a
// PUT of a genuinely missing file is update-only 404, and the partial-merge
// PATCH lane (material-component consumption) stays open. DELETE remains
// GM-only (campaigns-character-delete-localhost-guard.test.js).
import express from 'express';
import { request } from '../test-utils/localhostSupertest.js';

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
const CHAR_FILE = '/mock/campaigns/test-campaign/Thorin.json';

// Wizard-shaped full-file body (passes the section-shape guard, same fixture
// recipe as campaigns-character-shape-guard.test.js).
const standardAbilities = () => (
    ['Strength', 'Dexterity', 'Constitution', 'Intelligence', 'Wisdom', 'Charisma']
        .map((name) => ({ name, baseScore: 10, featIncrease: 0, backgroundIncrease: 0, miscIncrease: 0 }))
);

const validBody = (overrides = {}) => ({
    name: 'Thorin',
    rules: '5e',
    level: 5,
    race: { name: 'Human' },
    class: { name: 'Fighter', subclass: { name: 'Champion' } },
    abilities: standardAbilities(),
    inventory: { magicItems: [], equipped: [] },
    ...overrides,
});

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

describe('campaignsCharacter — PUT wizard save answers every origin', () => {
    it.each(PLAYER_HOSTS)(
        'a player tab at %s saves a full replacement file ⇒ 200 + write + broadcast',
        async (host) => {
            setupFs({ [CHAR_FILE]: validBody({ level: 4 }) });

            const res = await request(createTestApp())
                .put('/api/campaigns/test-campaign/Thorin.json')
                .set('Host', host)
                .send(validBody({ level: 5 }));

            expect(res.status).toBe(200);
            expect(res.body.message).toBe('Character updated successfully');
            expect(JSON.parse(FILE_SYSTEM.get(CHAR_FILE))).toMatchObject({ level: 5 });
            expect(publishedEvents.find((e) => e.key === 'character-test-campaign-Thorin.json')).toBeTruthy();
        }
    );

    it('the GM (localhost) wizard save lane is unchanged (200 + write + broadcast)', async () => {
        setupFs({ [CHAR_FILE]: validBody({ level: 20 }) });

        const res = await request(createTestApp())
            .put('/api/campaigns/test-campaign/Thorin.json')
            .set('Host', 'localhost')
            .send(validBody({ level: 21 }));

        expect(res.status).toBe(200);
        expect(JSON.parse(FILE_SYSTEM.get(CHAR_FILE))).toMatchObject({ level: 21 });
        expect(publishedEvents.find((e) => e.key === 'character-test-campaign-Thorin.json')).toBeTruthy();
    });

    it('127.0.0.1 PUT still succeeds for the loopback GM host', async () => {
        setupFs({ [CHAR_FILE]: validBody() });

        const res = await request(createTestApp())
            .put('/api/campaigns/test-campaign/Thorin.json')
            .set('Host', '127.0.0.1')
            .send(validBody({ level: 6 }));

        expect(res.status).toBe(200);
        expect(JSON.parse(FILE_SYSTEM.get(CHAR_FILE))).toMatchObject({ level: 6 });
    });

    it('a player rename rides the same lane (source file unlinked, target written)', async () => {
        setupFs({ [CHAR_FILE]: validBody() });

        const res = await request(createTestApp())
            .put('/api/campaigns/test-campaign/Thorin.json')
            .set('Host', '192.168.0.239')
            .send(validBody({ name: 'Thorin Oakenshield', originalFileName: 'Thorin.json' }));

        expect(res.status).toBe(200);
        expect(FILE_SYSTEM.has(CHAR_FILE)).toBe(false);
        // Canonical filename law (server/utils/characterName.js): every
        // non-alphanumeric becomes `_`, so the rename lands on
        // Thorin_Oakenshield.json, not a space-named file.
        expect(FILE_SYSTEM.has('/mock/campaigns/test-campaign/Thorin_Oakenshield.json')).toBe(true);
    });

    it('the section-shape guard is origin-neutral: a player save of an unloadable body 400s disk-inert', async () => {
        setupFs({ [CHAR_FILE]: validBody() });
        const before = FILE_SYSTEM.get(CHAR_FILE);

        const res = await request(createTestApp())
            .put('/api/campaigns/test-campaign/Thorin.json')
            .set('Host', '192.168.0.239')
            .send({ name: 'Thorin' });

        expect(res.status).toBe(400);
        expect(res.body.error).toMatch(/missing required data/i);
        expect(FILE_SYSTEM.get(CHAR_FILE)).toBe(before);
        expect(publishedEvents).toHaveLength(0);
    });

    it('a PUT of a genuinely missing file 404s from every origin (the lane is update-only)', async () => {
        // Pre-guard behaviour restored: this route creates nothing, and the
        // create door lives on POST. Openness means a network client now learns
        // whether a file exists — accepted, since the same client can already
        // read the roster (GET is open to all).
        setupFs({});

        const res = await request(createTestApp())
            .put('/api/campaigns/test-campaign/__NoSuch_Char__.json')
            .set('Host', '192.168.0.239')
            .send(validBody({ name: 'NoSuch Char' }));

        expect(res.status).toBe(404);
        expect(res.body.error).toBe('Character file not found');
    });

    it('the non-`.json` fall-through still runs first: a foreign PUT of a change-data key is never handled here', async () => {
        // bug-visitor-oa-resolution ordering law: shared runtime writes must
        // reach the change-data router regardless of origin. Router-alone ⇒ no
        // fall-through handler ⇒ supertest 404; the pin is that the answer is
        // NOT a character-file answer from this route.
        setupFs({});

        const res = await request(createTestApp())
            .put('/api/campaigns/test-campaign/someRuntimeKey')
            .set('Host', '192.168.0.239')
            .send({ value: 1 });

        expect(res.status).toBe(404);
        expect(FILE_SYSTEM.has('/mock/campaigns/test-campaign/someRuntimeKey')).toBe(false);
    });

    it('player PATCH lane stays OPEN to network clients by design (materialComponents writes its own file)', async () => {
        // The partial-merge PATCH lane is a live LAN-player gameplay write (spell
        // material-component consumption) and MUST keep answering 200 —
        // refusing it would break player casting (see PATCH handler comment).
        setupFs({ [CHAR_FILE]: validBody() });

        const res = await request(createTestApp())
            .patch('/api/campaigns/test-campaign/Thorin.json')
            .set('Host', '192.168.0.239')
            .send({ inventory: { magicItems: [], equipped: ['Shield'] } });

        expect(res.status).toBe(200);
        expect(res.body.message).toBe('Character updated successfully');
        expect(JSON.parse(FILE_SYSTEM.get(CHAR_FILE))).toMatchObject({
            inventory: { equipped: ['Shield'] },
        });
    });

    it('player read lane unchanged: non-localhost GET of a character file still 200', async () => {
        setupFs({ [CHAR_FILE]: validBody() });

        const res = await request(createTestApp())
            .get('/api/campaigns/test-campaign/Thorin.json')
            .set('Host', '192.168.0.239');
        expect(res.status).toBe(200);
        expect(res.body).toHaveProperty('name', 'Thorin');
    });
});
