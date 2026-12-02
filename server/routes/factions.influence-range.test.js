// @maintained-by-ai
// ─── Lane: faction influence scale guard (run Q backlog 2026-12-02) ──────────
// The authored editor is a min=1 max=10 range slider (Factions.jsx), but the
// whole-array POST lane used to persist ANY influence verbatim — 99 lived on
// disk, the list badge rendered "99" while the slider snapped to 10, and a
// save-as-is round-tripped the impossible value. The lane now refuses
// out-of-scale shapes with a plain-English 400 naming the range (the map
// lane's clampGridSize law, expressed as a refusal because a silently
// rewritten 99→10 would hide the rejected write). Boundaries 1 and 10 store
// verbatim; a row WITHOUT the influence key stays valid (never-invent).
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
    },
    existsSync: (p) => FILE_SYSTEM.has(p),
    readFileSync: (p) => {
        const val = FILE_SYSTEM.get(p);
        if (val === undefined) throw new Error(`ENOENT: ${p}`);
        return val;
    },
    writeFileSync: (p, c) => FILE_SYSTEM.set(p, c),
}));

vi.mock('../utils/campaignPaths.js', () => ({
    campaignDataFile: (campaign, name) => `/mock/campaigns/${campaign}/data/${name}`,
    ensureDataDir: vi.fn((campaign) => `/mock/campaigns/${campaign}/data`),
}));

const publishedEvents = [];
vi.mock('../utils/changeData.js', () => ({
    publish: (key, data, campaign) => {
        publishedEvents.push({ key, data, campaign });
    },
}));

import factions from './factions.js';

const FACTIONS_PATH = '/mock/campaigns/test-campaign/data/factions.json';
const RANGE_COPY = 'influence must be a whole number from 1 to 10';

function writeFactions(rows) {
    FILE_SYSTEM.set(FACTIONS_PATH, JSON.stringify(rows, null, 2));
}

function readFactions() {
    return JSON.parse(FILE_SYSTEM.get(FACTIONS_PATH));
}

function createTestApp() {
    const app = express();
    app.use(express.json());
    app.use(factions);
    return app;
}

function postFactions(rows) {
    return request(createTestApp())
        .post('/api/campaigns/test-campaign/factions')
        .send({ factions: rows });
}

afterEach(() => {
    FILE_SYSTEM.clear();
    publishedEvents.length = 0;
});

describe('factions POST — influence scale guard (run Q 2026-12-02)', () => {
    it.each([
        ['99 (backlog probe)', 99],
        ['0 (below the scale)', 0],
        ['-3 (negative)', -3],
        ['20 (above the scale)', 20],
        ['5.5 (non-integer)', 5.5],
        ['"7" (non-number string)', '7'],
        ['"high" (non-number)', 'high'],
        ['null (non-number)', null],
    ])('refuses influence %s with a plain-English 400 and stores nothing', async (_label, influence) => {
        const res = await postFactions([
            { id: 'f1', name: 'Probe Faction', description: '', goals: '', influence, notes: '' },
        ]);

        expect(res.status).toBe(400);
        expect(res.body).toHaveProperty('error', `Faction "Probe Faction" ${RANGE_COPY}`);
        // The refusal runs before the factory touches disk — no file is created.
        expect(FILE_SYSTEM.has(FACTIONS_PATH)).toBe(false);
        expect(publishedEvents).toHaveLength(0);
    });

    it('leaves an existing list byte-untouched when a probe row is out of range', async () => {
        const disk = [
            { id: 'f1', name: 'Iron Consortium', description: '', goals: '', influence: 3, notes: '' },
        ];
        writeFactions(disk);
        const before = FILE_SYSTEM.get(FACTIONS_PATH);

        const res = await postFactions([
            { ...disk[0], influence: 99 },
        ]);

        expect(res.status).toBe(400);
        expect(res.body).toHaveProperty('error', `Faction "Iron Consortium" ${RANGE_COPY}`);
        expect(FILE_SYSTEM.get(FACTIONS_PATH)).toBe(before);
    });

    it('refuses the whole array when ONE row carries an out-of-range influence', async () => {
        const res = await postFactions([
            { id: 'f1', name: 'Good Faction', influence: 7 },
            { id: 'f2', name: 'Bad Faction', influence: 99 },
        ]);

        expect(res.status).toBe(400);
        expect(res.body).toHaveProperty('error', `Faction "Bad Faction" ${RANGE_COPY}`);
        expect(FILE_SYSTEM.has(FACTIONS_PATH)).toBe(false);
    });

    it.each([1, 10])('accepts the boundary influence %i verbatim', async (influence) => {
        const res = await postFactions([
            { id: 'f1', name: 'Boundary Faction', description: '', goals: '', influence, notes: '' },
        ]);

        expect(res.status).toBe(200);
        expect(res.body).toHaveProperty('success', true);
        expect(readFactions()[0].influence).toBe(influence);

        const fetched = await request(createTestApp())
            .get('/api/campaigns/test-campaign/factions/f1');
        expect(fetched.body.faction.influence).toBe(influence);
    });

    it('accepts a row without an influence key (never invents the field)', async () => {
        const res = await postFactions([{ id: 'f1', name: 'No Influence' }]);

        expect(res.status).toBe(200);
        expect(readFactions()[0]).not.toHaveProperty('influence');
    });
});
