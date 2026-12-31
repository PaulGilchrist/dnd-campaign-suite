// P2-05 lane: the list envelope's per-campaign `summaries` fold — the select
// screen's card meta (last-played hook = newest root character-JSON mtime;
// party summary = shaped roster names). Mocks mirror campaigns-basic.test.js,
// with statSync added for the mtime fold.
import { request } from '../test-utils/localhostSupertest.js';
import express from 'express';
import campaignsBasic from './campaigns-basic.js';

const MOCK_REaddir = new Map();
const MOCK_FILES = new Map();
const MOCK_MTIME = new Map();

function setupReaddir(path, entries) {
    MOCK_REaddir.set(path, entries);
}

function clearMockFs() {
    MOCK_REaddir.clear();
    MOCK_FILES.clear();
    MOCK_MTIME.clear();
}

vi.mock('fs', () => ({
    default: {
        readdirSync: vi.fn((dirPath) => {
            const entries = MOCK_REaddir.get(dirPath);
            if (entries === undefined) {
                throw new Error('ENOENT: no such file or directory');
            }
            return entries;
        }),
        existsSync: vi.fn((p) => MOCK_FILES.has(p)),
        readFileSync: vi.fn((p) => {
            if (MOCK_FILES.has(p)) return MOCK_FILES.get(p);
            throw new Error('ENOENT');
        }),
        statSync: vi.fn((p) => {
            if (!MOCK_MTIME.has(p)) throw new Error('ENOENT');
            return { mtimeMs: MOCK_MTIME.get(p) };
        }),
    },
}));

vi.mock('../utils/campaignPaths.js', () => ({
    campaignsRoot: vi.fn(() => '/mock/campaigns/root'),
    campaignDir: vi.fn((campaign) => `/mock/campaigns/root/${campaign}`),
    campaignDataFile: vi.fn((campaign, fileName) => `/mock/campaigns/root/${campaign}/data/${fileName}`),
}));

function createTestApp() {
    const app = express();
    app.use(express.json());
    app.use(campaignsBasic);
    return app;
}

function dirEntry(name, isDir) {
    return {
        name,
        isDirectory: () => isDir,
        isFile: () => !isDir,
    };
}

describe('campaignsBasic - GET /api/campaigns summaries fold (P2-05)', () => {
    afterEach(clearMockFs);

    it('folds lastPlayed (newest character-JSON mtime) + shaped character names per campaign', async () => {
        setupReaddir('/mock/campaigns/root', [dirEntry('alpha', true)]);
        const dir = '/mock/campaigns/root/alpha';
        setupReaddir(dir, [
            dirEntry('Thorin.json', false),
            dirEntry('Gimli.json', false),
            dirEntry('notes.txt', false),
        ]);
        MOCK_FILES.set(`${dir}/Thorin.json`, JSON.stringify({ name: 'Thorin', level: 5 }));
        MOCK_FILES.set(`${dir}/Gimli.json`, JSON.stringify({ name: 'Gimli', level: 7 }));
        MOCK_MTIME.set(`${dir}/Thorin.json`, 1000);
        MOCK_MTIME.set(`${dir}/Gimli.json`, 5000);

        const res = await request(createTestApp()).get('/api/campaigns');
        expect(res.body.summaries.alpha).toEqual({
            lastPlayed: 5000,
            characterCount: 2,
            averageLevel: 6,
        });
    });

    it('skips shapeless and unparseable root JSONs from the summary (never repaired)', async () => {
        setupReaddir('/mock/campaigns/root', [dirEntry('alpha', true)]);
        const dir = '/mock/campaigns/root/alpha';
        setupReaddir(dir, [
            dirEntry('Real.json', false),
            dirEntry('Stray.json', false),
            dirEntry('Broken.json', false),
        ]);
        MOCK_FILES.set(`${dir}/Real.json`, JSON.stringify({ name: 'Real' }));
        MOCK_FILES.set(`${dir}/Stray.json`, JSON.stringify({ hp: 10 }));
        MOCK_FILES.set(`${dir}/Broken.json`, '{not json');
        MOCK_MTIME.set(`${dir}/Real.json`, 42);

        const res = await request(createTestApp()).get('/api/campaigns');
        // A level-less character still counts (party size) but cannot join the
        // average — averageLevel stays null rather than fabricating a 0.
        expect(res.body.summaries.alpha).toEqual({
            lastPlayed: 42,
            characterCount: 1,
            averageLevel: null,
        });
    });

    it('a campaign with no character JSONs reads { lastPlayed: null, characterCount: 0, averageLevel: null }', async () => {
        setupReaddir('/mock/campaigns/root', [dirEntry('empty', true)]);
        setupReaddir('/mock/campaigns/root/empty', [dirEntry('maps', true)]);

        const res = await request(createTestApp()).get('/api/campaigns');
        expect(res.body.summaries.empty).toEqual({
            lastPlayed: null,
            characterCount: 0,
            averageLevel: null,
        });
    });

    it('an unreadable campaign dir yields a null summary — one campaign never blanks the list', async () => {
        setupReaddir('/mock/campaigns/root', [
            dirEntry('good', true),
            dirEntry('broken', true),
        ]);
        const goodDir = '/mock/campaigns/root/good';
        setupReaddir(goodDir, [dirEntry('Finn.json', false)]);
        MOCK_FILES.set(`${goodDir}/Finn.json`, JSON.stringify({ name: 'Finn', level: 3 }));
        MOCK_MTIME.set(`${goodDir}/Finn.json`, 7);
        // 'broken' has NO readdir entry → the fold's catch yields null.

        const res = await request(createTestApp()).get('/api/campaigns');
        expect(res.body.folders).toEqual(['broken', 'good']);
        expect(res.body.summaries.broken).toBeNull();
        expect(res.body.summaries.good).toEqual({
            lastPlayed: 7,
            characterCount: 1,
            averageLevel: 3,
        });
    });
});
