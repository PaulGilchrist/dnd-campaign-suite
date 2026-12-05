import express from 'express';
import { request } from '../test-utils/localhostSupertest.js';

// Batched campaign-bucket writes (improve 2026-12-05 run-AY quiet arming):
// the travel arming press used to fan one wildcard POST per travel-* byte.
// The batch lane carries { value: { <key>: <value>, … } }, validates EVERY
// key BEFORE storing ANY (all-or-nothing), stores the named top-level keys,
// and publishes the same per-key change-<campaign>-<key> frames the POST
// sequence broadcast — key set + SSE law unchanged, only the request count
// drops. Lane-guarded keys (combatSummary ceremony, music/positioning/
// overlay/log transports, adjudicated prompt families, the deprecated
// `campaign` key, .json-suffixed keys, key === campaign) are refused 400.
vi.mock('../utils/changeData.js', () => ({
    warnIfNewTopLevelKey: vi.fn(),
    characterChangeData: new Map(),
    publish: vi.fn(),
    saveFile: vi.fn(),
    debouncedSave: vi.fn(),
    markDirty: vi.fn(),
}));

import { characterChangeData, publish, markDirty } from '../utils/changeData.js';
import campaignsChangedata from './campaigns-changedata.js';

function createTestApp() {
    const app = express();
    app.use(express.json());
    app.use(campaignsChangedata);
    return app;
}

beforeEach(() => {
    vi.mocked(markDirty).mockClear();
    vi.mocked(publish).mockClear();
    characterChangeData.set('test-campaign', {});
});

describe('batch-change-data lane', () => {
    it('stores every key and publishes one per-key change frame per key', async () => {
        const stamp = { token: 'tab-1', label: 'GM' };
        const res = await request(createTestApp())
            .post('/api/campaigns/test-campaign/batch-change-data')
            .send({ value: { 'travel-mode': 'planning', 'travel-started-by': stamp } });

        expect(res.status).toBe(200);
        expect(res.body.applied).toEqual(['travel-mode', 'travel-started-by']);
        const data = characterChangeData.get('test-campaign');
        expect(data['travel-mode']).toBe('planning');
        expect(data['travel-started-by']).toEqual(stamp);
        expect(publish).toHaveBeenCalledTimes(2);
        expect(publish).toHaveBeenCalledWith('change-test-campaign-travel-mode', 'planning', 'test-campaign');
        expect(publish).toHaveBeenCalledWith('change-test-campaign-travel-started-by', stamp, 'test-campaign');
        expect(markDirty).toHaveBeenCalledTimes(1);
    });

    it('is all-or-nothing: one validator-blocked key writes NOTHING and publishes no change frames', async () => {
        // enforcement has a registered validator that 400s a mode-less blob.
        const consoleLog = vi.spyOn(console, 'log').mockImplementation(() => {});
        const res = await request(createTestApp())
            .post('/api/campaigns/test-campaign/batch-change-data')
            .send({ value: { 'travel-mode': 'planning', enforcement: { turnLock: true } } });

        expect(res.status).toBe(400);
        const data = characterChangeData.get('test-campaign');
        expect(data['travel-mode']).toBeUndefined();
        expect(data.enforcement).toBeUndefined();
        // No change-* frames landed (a denied-* broadcast is allowed).
        expect(publish.mock.calls.every(([key]) => !key.startsWith('change-'))).toBe(true);
        expect(markDirty).not.toHaveBeenCalled();
        consoleLog.mockRestore();
    });

    it('refuses lane-guarded keys 400 without touching the store', async () => {
        const guarded = ['combatSummary', 'log', 'campaign', 'test-campaign', 'music', 'positioning', 'spell-overlay', 'concentrationPrompt-Hero-1'];
        for (const key of guarded) {
            const res = await request(createTestApp())
                .post('/api/campaigns/test-campaign/batch-change-data')
                .send({ value: { [key]: { any: true } } });
            expect(res.status, key).toBe(400);
            // Non-.json guarded keys keep the exact generic lane-guarded copy,
            // byte-identical (run-AZ pinned face).
            expect(res.body.error, key).toBe(
                `batch-change-data refuses "${key}" — lane-guarded key, route it on its own endpoint ` +
                `(POST /api/campaigns/test-campaign/${key})`
            );
        }
        expect(characterChangeData.get('test-campaign')).toEqual({});
        expect(publish).not.toHaveBeenCalled();
    });

    it('refuses .json-suffixed keys and names the real character-file lanes', async () => {
        const key = 'War Cleric.json';
        const res = await request(createTestApp())
            .post('/api/campaigns/test-campaign/batch-change-data')
            .send({ value: { [key]: { hp: 1 } } });
        expect(res.status).toBe(400);
        // Copy names create + update char-file lanes and NEVER suggests a
        // ghost-persisting POST to the .json wildcard.
        expect(res.body.error).toBe(
            `batch-change-data refuses "${key}" — character files are not change-data keys: ` +
            `create with POST /api/campaigns/test-campaign with a {character:{…}} body, ` +
            `update with PUT /api/campaigns/test-campaign/${key}`
        );
        expect(res.body.error).not.toContain(`POST /api/campaigns/test-campaign/${key}`);
    });

    it('rejects malformed bodies: non-object, empty, unwrapped-empty', async () => {
        const app = createTestApp();
        const empty = await request(app).post('/api/campaigns/test-campaign/batch-change-data').send({ value: {} });
        expect(empty.status).toBe(400);
        const arr = await request(app).post('/api/campaigns/test-campaign/batch-change-data').send({ value: [1, 2] });
        expect(arr.status).toBe(400);
        const bare = await request(app).post('/api/campaigns/test-campaign/batch-change-data').send('nope');
        expect(bare.status).toBe(400);
    });

    it('overwrites existing keys like the wildcard replace, keeping siblings untouched', async () => {
        characterChangeData.get('test-campaign')['travel-dailyBudget'] = 4;
        const res = await request(createTestApp())
            .post('/api/campaigns/test-campaign/batch-change-data')
            .send({ value: { 'travel-mode': 'traveling', 'travel-pathIndex': 2 } });
        expect(res.status).toBe(200);
        const data = characterChangeData.get('test-campaign');
        expect(data['travel-mode']).toBe('traveling');
        expect(data['travel-pathIndex']).toBe(2);
        expect(data['travel-dailyBudget']).toBe(4);
    });

    it('is registered BEFORE the wildcard POST — a batch body never ghost-buckets under the literal key', async () => {
        await request(createTestApp())
            .post('/api/campaigns/test-campaign/batch-change-data')
            .send({ value: { 'travel-mode': 'planning' } });
        expect(characterChangeData.get('test-campaign')['batch-change-data']).toBeUndefined();
    });
});
