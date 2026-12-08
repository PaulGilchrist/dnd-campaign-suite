// Copy pin for the run BS backlog (2026-12-07): a GM/agent DELETEing a
// character by DISPLAY name hits one of two honest 404s — the change-data
// wildcard ("BS Upload Newbie", non-`.json` falls through the character
// wildcard) or the character-file lane ("BS Upload Newbie.json") — and both
// said nothing about where the file actually lives (`BS_Upload_Newbie.json`,
// the underscored recipe of server/utils/characterName.js). Both 404 bodies
// now append a pointer clause naming the derived filename. The clause is
// gated on the request containing whitespace, so character-unlike keys and
// the working underscored form keep their bare pre-existing copy.
//
// Rig mirrors campaigns-character-delete-changedata-fallthrough.test.js:
// real server.js mount order (character BEFORE changedata) so the
// display-name fall-through actually lands in the change-data router.
import express from 'express';
import { request } from '../test-utils/localhostSupertest.js';

const FILE_SYSTEM = new Map();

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
    },
    existsSync: (p) => FILE_SYSTEM.has(p),
    readFileSync: (p) => {
        const val = FILE_SYSTEM.get(p);
        if (val === undefined) throw new Error(`ENOENT: ${p}`);
        return val;
    },
    writeFileSync: (p, c) => FILE_SYSTEM.set(p, c),
    unlinkSync: (p) => { FILE_SYSTEM.delete(p); },
}));

vi.mock('../utils/campaignPaths.js', () => ({
    campaignDir: vi.fn((campaign) => `/mock/campaigns/${campaign}`),
    campaignImagesDir: vi.fn((campaign) => `/mock/campaigns/${campaign}/images`),
}));

vi.mock('../utils/imageUtils.js', () => ({
    processImageUpload: vi.fn(),
    deleteCharacterImage: vi.fn(),
}));

const { CHANGE_STORE } = vi.hoisted(() => ({ CHANGE_STORE: new Map() }));
vi.mock('../utils/changeData.js', () => ({
    warnIfNewTopLevelKey: vi.fn(),
    publish: vi.fn(),
    removeChangeDataKey: vi.fn(),
    characterChangeData: CHANGE_STORE,
    markDirty: vi.fn(),
    saveFile: vi.fn(),
    debouncedSave: vi.fn(),
}));

import campaignsCharacter from './campaigns-character.js';
import campaignsChangedata from './campaigns-changedata.js';

function createTestApp() {
    const app = express();
    app.use(express.json());
    app.use(campaignsCharacter);
    app.use(campaignsChangedata);
    return app;
}

const POINTER = 'characters are stored as files: try DELETE /api/campaigns/test-campaign/BS_Upload_Newbie.json';

beforeEach(() => {
    FILE_SYSTEM.clear();
    CHANGE_STORE.clear();
    CHANGE_STORE.set('test-campaign', {});
});

describe('display-name DELETE 404s point at the underscored character file', () => {
    it('change-data wildcard fall-through ("BS Upload Newbie"): honest key-not-found concept + pointer clause', async () => {
        const res = await request(createTestApp())
            .delete('/api/campaigns/test-campaign/BS%20Upload%20Newbie')
            .set('Host', 'localhost');

        expect(res.status).toBe(404);
        expect(res.body.error).toMatch(/^Change-data key not found: BS Upload Newbie/);
        expect(res.body.error).toContain(POINTER);
    });

    it('character-file lane ("BS Upload Newbie.json"): honest file-not-found concept + same pointer clause', async () => {
        const res = await request(createTestApp())
            .delete('/api/campaigns/test-campaign/BS%20Upload%20Newbie.json')
            .set('Host', 'localhost');

        expect(res.status).toBe(404);
        expect(res.body.error).toMatch(/^Character file not found/);
        expect(res.body.error).toContain(POINTER);
    });
});

describe('character-unlike and working-form 404s keep the bare copy', () => {
    it('genuinely absent, character-unlike change-data key: byte-identical pre-existing copy', async () => {
        const res = await request(createTestApp())
            .delete('/api/campaigns/test-campaign/savePrompt-Wolf-abc123')
            .set('Host', 'localhost');

        expect(res.status).toBe(404);
        expect(res.body.error).toBe('Change-data key not found: savePrompt-Wolf-abc123');
    });

    it('missing underscored-named .json (already the file form): bare "Character file not found"', async () => {
        const res = await request(createTestApp())
            .delete('/api/campaigns/test-campaign/No_Such_Char.json')
            .set('Host', 'localhost');

        expect(res.status).toBe(404);
        expect(res.body.error).toBe('Character file not found');
    });
});

describe('working underscored-form DELETE round trip unchanged', () => {
    it('DELETE /:c/BS_Upload_Newbie.json still 200s and unlinks the file', async () => {
        FILE_SYSTEM.set('/mock/campaigns/test-campaign/BS_Upload_Newbie.json',
            JSON.stringify({ name: 'BS Upload Newbie', level: 1 }));

        const res = await request(createTestApp())
            .delete('/api/campaigns/test-campaign/BS_Upload_Newbie.json')
            .set('Host', 'localhost');

        expect(res.status).toBe(200);
        expect(res.body.message).toBe('Character deleted successfully');
        expect(FILE_SYSTEM.has('/mock/campaigns/test-campaign/BS_Upload_Newbie.json')).toBe(false);
    });
});
