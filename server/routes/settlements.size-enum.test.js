// @maintained-by-ai
// ─── Lane: settlement size enum guard (run Q backlog 2026-12-02) ─────────────
// The authored editor is a four-value <select> (Settlements.jsx) and the row
// badge icon/colors look up these keys, but both write lanes used to persist
// ANY size verbatim — "citadel" lived on disk and the badge rendered the raw
// word. No sensible clamp exists for an enum, so BOTH the PUT-upsert lane and
// the whole-array POST lane (validateList) refuse with a plain-English 400
// naming the allowed values. Boundaries 'village' and 'metropolis' store
// verbatim; a row WITHOUT the size key stays valid (never-invent — the list
// falls back to village styling for absent sizes).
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

import settlements from './settlements.js';

const SETTLEMENTS_PATH = '/mock/campaigns/test-campaign/data/settlements.json';
const SIZE_COPY = 'size must be one of: village, town, city, metropolis';

function setupFs(rows) {
    FILE_SYSTEM.set(SETTLEMENTS_PATH, JSON.stringify(rows, null, 2));
}

function readStored() {
    return JSON.parse(FILE_SYSTEM.get(SETTLEMENTS_PATH));
}

function createTestApp() {
    const app = express();
    app.use(express.json());
    app.use(settlements);
    return app;
}

function putSettlement(name, body) {
    return request(createTestApp())
        .put(`/api/campaigns/test-campaign/settlements/${encodeURIComponent(name)}`)
        .send(body);
}

function postSettlements(rows) {
    return request(createTestApp())
        .post('/api/campaigns/test-campaign/settlements')
        .send({ settlements: rows });
}

afterEach(() => {
    FILE_SYSTEM.clear();
});

describe('settlements PUT-upsert — size enum guard (run Q 2026-12-02)', () => {
    it('refuses creating a row with size "citadel" and stores nothing', async () => {
        setupFs([]);
        const before = FILE_SYSTEM.get(SETTLEMENTS_PATH);

        const res = await putSettlement('Citadel Probe', { name: 'Citadel Probe', size: 'citadel' });

        expect(res.status).toBe(400);
        expect(res.body).toHaveProperty('error', `Settlement "Citadel Probe" ${SIZE_COPY}`);
        expect(FILE_SYSTEM.get(SETTLEMENTS_PATH)).toBe(before);
    });

    it('refuses updating an existing row to an off-enum size and leaves the row verbatim', async () => {
        setupFs([{ name: 'Ironhaven', size: 'town' }]);
        const before = FILE_SYSTEM.get(SETTLEMENTS_PATH);

        const res = await putSettlement('Ironhaven', { name: 'Ironhaven', size: 'hamlet' });

        expect(res.status).toBe(400);
        expect(res.body).toHaveProperty('error', `Settlement "Ironhaven" ${SIZE_COPY}`);
        expect(FILE_SYSTEM.get(SETTLEMENTS_PATH)).toBe(before);
        expect(readStored()[0].size).toBe('town');
    });

    it.each(['village', 'metropolis'])('accepts the boundary size %s verbatim (create + edit)', async (size) => {
        setupFs([{ name: 'Ironhaven', size: 'town' }]);

        const created = await putSettlement('Edge Hold', { name: 'Edge Hold', size });
        expect(created.status).toBe(200);
        expect(created.body.settlement.size).toBe(size);
        expect(readStored().find(s => s.name === 'Edge Hold').size).toBe(size);

        const edited = await putSettlement('Edge Hold', { name: 'Edge Hold', size });
        expect(edited.status).toBe(200);
        expect(edited.body.settlement.size).toBe(size);
    });

    it('accepts a row without a size key (never invents the field)', async () => {
        setupFs([]);

        const res = await putSettlement('Sizeless Hold', { name: 'Sizeless Hold' });

        expect(res.status).toBe(200);
        expect(readStored()[0]).not.toHaveProperty('size');
    });
});

describe('settlements whole-array POST — size enum guard (validateList)', () => {
    it('refuses a list carrying an off-enum size and leaves disk untouched', async () => {
        setupFs([{ name: 'Ironhaven', size: 'town' }]);
        const before = FILE_SYSTEM.get(SETTLEMENTS_PATH);

        const res = await postSettlements([
            { name: 'Ironhaven', size: 'town' },
            { name: 'Bad Hold', size: 'citadel' },
        ]);

        expect(res.status).toBe(400);
        expect(res.body).toHaveProperty('error', `Settlement "Bad Hold" ${SIZE_COPY}`);
        expect(FILE_SYSTEM.get(SETTLEMENTS_PATH)).toBe(before);
    });

    it('accepts boundary sizes village and metropolis verbatim', async () => {
        setupFs([]);

        const res = await postSettlements([
            { name: 'Small Hold', size: 'village' },
            { name: 'Big Hold', size: 'metropolis' },
        ]);

        expect(res.status).toBe(200);
        expect(readStored().map(s => s.size)).toEqual(['village', 'metropolis']);
    });
});
