import express from 'express';
import { request } from '../test-utils/localhostSupertest.js';

// ---------------------------------------------------------------------------
// GM-gate on the wildcard DELETE lane (backlog 2026-12-07 run BN, owner
// ruling 2026-12-07): the change-data wildcard DELETE was origin-neutral, so
// a LAN visitor could silently retire GM-only ceremony keys — witnessed:
// visitor-origin DELETE /loot-draft 200'd and the null SSE echo live-wiped
// the mounted GM loot editor with zero toast (loot-draft's only eviction
// writer is the isLocalhost-gated InitiativeLoot panel). The gate refuses a
// non-localhost DELETE of a GM-only ceremony key with the maps-lane
// "Access denied: GM-only feature" family copy + exactly ONE write_rejected
// audit row (gm-guard origin, the maps.js auditWriteRejected precedent),
// touching neither the store nor the SSE lane. Reads and every other key's
// eviction stay open (shared-table posture — targetEffects is the pinned
// still-open control).
// ---------------------------------------------------------------------------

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

const VISITOR_HOST = '192.168.1.50';
const GM_HOST = 'localhost';

function createTestApp() {
    const app = express();
    app.use(express.json());
    app.use(campaignsChangedata);
    return app;
}

// Seed a loot draft exactly like the wildcard POST lane would persist it.
function seedLootDraft() {
    characterChangeData.set('test-campaign', {
        'loot-draft': { text: '50 gp', lootEntries: ['50 gp'], totalEncounterXp: 100 },
        targetEffects: [{ effect: 'petrified', target: 'QAProbe' }],
    });
}

// The debounced server flush must never touch the real campaign log from a
// test process — same logCache evict ritual as the L5 P4-d suite.
let realLog;
beforeEach(async () => {
    vi.mocked(markDirty).mockClear();
    vi.mocked(publish).mockClear();
    characterChangeData.clear();
    const { logCache } = await import('./log.js');
    realLog = logCache.get('test-campaign');
    logCache.set('test-campaign', []);
});
afterEach(async () => {
    const { logCache } = await import('./log.js');
    if (realLog) logCache.set('test-campaign', realLog); else logCache.delete('test-campaign');
    characterChangeData.clear();
});

const rejectedRows = async () => {
    const { logCache } = await import('./log.js');
    return (logCache.get('test-campaign') || []).filter(e => e.type === 'write_rejected');
};

describe('wildcard DELETE — GM-gate on GM-only ceremony keys', () => {
    it('visitor-origin DELETE /loot-draft 403s with the GM-only refusal copy and deletes nothing', async () => {
        seedLootDraft();
        const res = await request(createTestApp())
            .delete('/api/campaigns/test-campaign/loot-draft')
            .set('Host', VISITOR_HOST);
        expect(res.status).toBe(403);
        expect(res.body.error).toMatch(/^Access denied: GM-only feature/);
        expect(res.body.error).toContain('loot-draft');
        // Store truth untouched — GET after the refusal answers the same value.
        expect(characterChangeData.get('test-campaign')['loot-draft'])
            .toEqual({ text: '50 gp', lootEntries: ['50 gp'], totalEncounterXp: 100 });
        const getRes = await request(createTestApp())
            .get('/api/campaigns/test-campaign/loot-draft')
            .set('Host', VISITOR_HOST);
        expect(getRes.status).toBe(200);
        expect(getRes.body['loot-draft']).toEqual({ text: '50 gp', lootEntries: ['50 gp'], totalEncounterXp: 100 });
    });

    it('the refusal is side-effect-free: no markDirty, and no null echo fanning a REMOVE that never happened', async () => {
        seedLootDraft();
        await request(createTestApp())
            .delete('/api/campaigns/test-campaign/loot-draft')
            .set('Host', VISITOR_HOST);
        expect(markDirty).not.toHaveBeenCalled();
        // The addEntry audit row may broadcast its log-<campaign> frame, but
        // the refusal must NEVER publish the change-* null echo (that echo is
        // what live-wiped the GM panel pre-fix).
        expect(publish).not.toHaveBeenCalledWith(
            'change-test-campaign-loot-draft', expect.anything(), 'test-campaign',
        );
    });

    it('the refusal stamps exactly ONE write_rejected row naming the key and reason', async () => {
        seedLootDraft();
        const res = await request(createTestApp())
            .delete('/api/campaigns/test-campaign/loot-draft')
            .set('Host', VISITOR_HOST);
        const rows = await rejectedRows();
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({
            type: 'write_rejected',
            origin: 'gm-guard',
            key: 'loot-draft',
            reason: res.body.error,
        });
        expect(rows[0].description).toBe(`Server rejected eviction of loot-draft: ${res.body.error}`);
    });

    it('the gate is existence-blind: a visitor DELETE of an absent loot-draft still 403s with one row (no honest-404 leak)', async () => {
        characterChangeData.set('test-campaign', {});
        const res = await request(createTestApp())
            .delete('/api/campaigns/test-campaign/loot-draft')
            .set('Host', VISITOR_HOST);
        expect(res.status).toBe(403);
        expect((await rejectedRows()).filter(r => r.key === 'loot-draft')).toHaveLength(1);
    });

    it('GM-origin DELETE /loot-draft still 200s and evicts exactly as before (null echo + markDirty)', async () => {
        seedLootDraft();
        const res = await request(createTestApp())
            .delete('/api/campaigns/test-campaign/loot-draft')
            .set('Host', GM_HOST);
        expect(res.status).toBe(200);
        expect(res.body.message).toBe('Data deleted successfully');
        expect('loot-draft' in characterChangeData.get('test-campaign')).toBe(false);
        expect(markDirty).toHaveBeenCalledWith('test-campaign');
        expect(publish).toHaveBeenCalledWith('change-test-campaign-loot-draft', null, 'test-campaign');
        expect(await rejectedRows()).toHaveLength(0);
    });

    it('visitor DELETE of a still-open shared key (targetEffects) keeps working (200 + eviction)', async () => {
        seedLootDraft();
        const res = await request(createTestApp())
            .delete('/api/campaigns/test-campaign/targetEffects')
            .set('Host', VISITOR_HOST);
        expect(res.status).toBe(200);
        expect(res.body.message).toBe('Data deleted successfully');
        expect('targetEffects' in characterChangeData.get('test-campaign')).toBe(false);
        expect(await rejectedRows()).toHaveLength(0);
    });

    it('visitor honest-404 on a missing non-gated key is unchanged', async () => {
        seedLootDraft();
        const res = await request(createTestApp())
            .delete('/api/campaigns/test-campaign/never-stored')
            .set('Host', VISITOR_HOST);
        expect(res.status).toBe(404);
        expect(res.body.error).toContain('never-stored');
        expect(await rejectedRows()).toHaveLength(0);
    });
});
