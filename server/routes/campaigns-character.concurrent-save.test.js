// @maintained-by-ai 2026-12-07
// Concurrent-save guard for the character wizard's full-file PUT lane
// (improve 2026-12-07 "players author their own characters"): the lane gained
// a second class of writer (players: level-ups, prepared spells, kit trades)
// while carrying no guard — a player↔GM wizard overlap used to lose the
// loser's edit silently. Now the client echoes the load-time `updatedAt` and
// the server refuses a mismatched (or missing) echo against a stamped file
// with 409 + the npcs/settlements/factions family copy and ZERO disk write,
// re-stamping every accepted PUT. Rides the in-memory-fs harness of
// campaigns-character-put-any-origin.test.js.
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

const IMAGE_OPS = { deleted: [], uploaded: [] };
vi.mock('../utils/imageUtils.js', () => ({
    processImageUpload: vi.fn(() => { IMAGE_OPS.uploaded.push('upload'); }),
    deleteCharacterImage: vi.fn((p) => { IMAGE_OPS.deleted.push(p); }),
}));

let publishedEvents = [];
vi.mock('../utils/changeData.js', () => ({
    warnIfNewTopLevelKey: vi.fn(),
    publish: vi.fn((key, data) => { publishedEvents.push({ key, data }); }),
    removeChangeDataKey: vi.fn(),
}));

import campaignsCharacter from './campaigns-character.js';

const CHAR_FILE = '/mock/campaigns/test-campaign/Thorin.json';
const PUT_URL = '/api/campaigns/test-campaign/Thorin.json';

// Wizard-shaped full-file body (passes the section-shape guard, same fixture
// recipe as campaigns-character-put-any-origin.test.js).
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

const readDisk = () => JSON.parse(FILE_SYSTEM.get(CHAR_FILE));
const putChar = (body, url = PUT_URL) => request(createTestApp()).put(url).send(body);

beforeEach(() => {
    FILE_SYSTEM.clear();
    publishedEvents = [];
    IMAGE_OPS.deleted = [];
    IMAGE_OPS.uploaded = [];
});

describe('campaigns-character PUT — concurrent-save conflict detection', () => {
    it('409s a stale echo with the family copy and ZERO disk write', async () => {
        setupFs({ [CHAR_FILE]: validBody({ level: 5, updatedAt: 1000 }) });
        const before = FILE_SYSTEM.get(CHAR_FILE);

        const res = await putChar(validBody({ level: 6, updatedAt: 999 }));

        expect(res.status).toBe(409);
        expect(res.body.conflict).toBe(true);
        expect(res.body.error).toBe(
            'Character "Thorin" was modified in another tab or session since you loaded it — ' +
            'reload the list and re-apply your edit — it was NOT saved.'
        );
        // Fully disk-inert: bytes unchanged, nothing published, no image side effects.
        expect(FILE_SYSTEM.get(CHAR_FILE)).toBe(before);
        expect(publishedEvents).toHaveLength(0);
        expect(IMAGE_OPS.deleted).toEqual([]);
        expect(IMAGE_OPS.uploaded).toEqual([]);
    });

    it('fail-CLOSED: a MISSING echo against a stamped file 409s too', async () => {
        setupFs({ [CHAR_FILE]: validBody({ level: 5, updatedAt: 1000 }) });
        const before = FILE_SYSTEM.get(CHAR_FILE);

        const res = await putChar(validBody({ level: 6 }));

        expect(res.status).toBe(409);
        expect(res.body.conflict).toBe(true);
        expect(FILE_SYSTEM.get(CHAR_FILE)).toBe(before);
        expect(publishedEvents).toHaveLength(0);
    });

    it('a rename carrying a stale stamp 409s BEFORE the source unlink', async () => {
        setupFs({ [CHAR_FILE]: validBody({ updatedAt: 1000 }) });

        const res = await putChar(validBody({
            name: 'Thorin Oakenshield',
            originalFileName: 'Thorin.json',
            updatedAt: 500,
        }));

        expect(res.status).toBe(409);
        expect(FILE_SYSTEM.has(CHAR_FILE)).toBe(true);
        expect(FILE_SYSTEM.has('/mock/campaigns/test-campaign/Thorin_Oakenshield.json')).toBe(false);
        expect(publishedEvents).toHaveLength(0);
    });

    it('accepts a fresh echo: 200, disk re-stamped strictly newer, response + broadcast carry the stamp', async () => {
        setupFs({ [CHAR_FILE]: validBody({ level: 5, updatedAt: 1000 }) });

        const res = await putChar(validBody({ level: 6, updatedAt: 1000 }));

        expect(res.status).toBe(200);
        expect(res.body.message).toBe('Character updated successfully');
        expect(res.body.updatedAt).toBeGreaterThan(1000);
        expect(readDisk().updatedAt).toBe(res.body.updatedAt);
        expect(readDisk().level).toBe(6);
        const echo = publishedEvents.find((e) => e.key === 'character-test-campaign-Thorin.json');
        expect(echo.data.updatedAt).toBe(res.body.updatedAt);
    });

    it('consecutive saves from one tab chain without a false conflict', async () => {
        setupFs({ [CHAR_FILE]: validBody({ updatedAt: 1000 }) });

        const first = await putChar(validBody({ level: 6, updatedAt: 1000 }));
        expect(first.status).toBe(200);
        const second = await putChar(validBody({ level: 7, updatedAt: first.body.updatedAt }));
        expect(second.status).toBe(200);
        expect(second.body.updatedAt).toBeGreaterThan(first.body.updatedAt);
        expect(readDisk().updatedAt).toBe(second.body.updatedAt);
    });

    it('bootstraps a legacy un-stamped file: an echo-less PUT is accepted and stamped', async () => {
        setupFs({ [CHAR_FILE]: validBody() }); // no updatedAt on disk

        const res = await putChar(validBody({ level: 6 }));

        expect(res.status).toBe(200);
        expect(typeof readDisk().updatedAt).toBe('number');
        expect(res.body.updatedAt).toBe(readDisk().updatedAt);
    });

    it('a fresh-name PUT still 404s (UPDATE-only semantics unchanged)', async () => {
        setupFs({});

        const res = await putChar(
            validBody({ name: 'NoSuch Char', updatedAt: 12345 }),
            '/api/campaigns/test-campaign/__NoSuch_Char__.json'
        );

        expect(res.status).toBe(404);
        expect(res.body.error).toBe('Character file not found');
        expect(FILE_SYSTEM.has('/mock/campaigns/test-campaign/__NoSuch_Char__.json')).toBe(false);
    });
});
