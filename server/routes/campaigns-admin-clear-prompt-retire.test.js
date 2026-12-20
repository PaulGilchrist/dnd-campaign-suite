import { request } from '../test-utils/localhostSupertest.js';
import express from 'express';
import campaignsAdmin from './campaigns-admin.js';

const mockFsState = { exists: new Set(), files: new Map(), readdir: new Map() };

vi.mock('fs', () => ({
    default: {
        existsSync: vi.fn((p) => mockFsState.exists.has(p)),
        mkdirSync: vi.fn((p) => { mockFsState.exists.add(p); }),
        renameSync: vi.fn((oldPath, newPath) => { if (mockFsState.exists.has(oldPath)) mockFsState.exists.delete(oldPath); mockFsState.exists.add(newPath); }),
        rmSync: vi.fn((p) => { mockFsState.exists.delete(p); }),
        writeFileSync: vi.fn((p, data) => { mockFsState.files.set(p, data); }),
        readdirSync: vi.fn((p) => { const entries = mockFsState.readdir.get(p); if (entries === undefined) throw new Error('ENOENT'); return entries; }),
        readFileSync: vi.fn((p) => { if (mockFsState.files.has(p)) return mockFsState.files.get(p); throw new Error('ENOENT'); }),
        unlinkSync: vi.fn((p) => { mockFsState.files.delete(p); mockFsState.exists.delete(p); }),
        createWriteStream: vi.fn(() => ({ on: vi.fn((event, cb) => { if (event === 'error') return { on: () => {} }; if (event === 'close') setTimeout(cb, 0); return {}; }), write: () => {}, end: () => {}, bytesWritten: 1024 })),
        statSync: vi.fn(() => ({ isDirectory: () => true })),
    },
    existsSync: vi.fn((p) => mockFsState.exists.has(p)),
    mkdirSync: vi.fn((p) => { mockFsState.exists.add(p); }),
    renameSync: vi.fn((oldPath, newPath) => { if (mockFsState.exists.has(oldPath)) mockFsState.exists.delete(oldPath); mockFsState.exists.add(newPath); }),
    rmSync: vi.fn((p) => { mockFsState.exists.delete(p); }),
    writeFileSync: vi.fn((p, data) => { mockFsState.files.set(p, data); }),
    readdirSync: vi.fn((p) => { const entries = mockFsState.readdir.get(p); if (entries === undefined) throw new Error('ENOENT'); return entries; }),
    readFileSync: vi.fn((p) => { if (mockFsState.files.has(p)) return mockFsState.files.get(p); throw new Error('ENOENT'); }),
    unlinkSync: vi.fn((p) => { mockFsState.files.delete(p); mockFsState.exists.delete(p); }),
    createWriteStream: vi.fn(() => ({ on: vi.fn((event, cb) => { if (event === 'error') return { on: () => {} }; if (event === 'close') setTimeout(cb, 0); return {}; }), write: () => {}, end: () => {}, bytesWritten: 1024 })),
    statSync: vi.fn(() => ({ isDirectory: () => true })),
}));

vi.mock('../utils/campaignPaths.js', () => ({
    campaignDir: (name) => `/mock/campaigns/${name}`,
    campaignMapsDir: (name) => `/mock/campaigns/${name}/maps`,
    campaignImagesDir: (name) => `/mock/campaigns/${name}/images`,
    campaignDataDir: (name) => `/mock/campaigns/${name}/data`,
    campaignDataFile: (campaign, fileName) => `/mock/campaigns/${campaign}/data/${fileName}`,
    campaignSnapshotDir: () => '/mock/campaigns/.snapshots',
    campaignSnapshotFile: (campaign) => `/mock/campaigns/.snapshots/${campaign}.zip`,
}));

vi.mock('../utils/changeData.js', () => ({
    warnIfNewTopLevelKey: vi.fn(),
    characterChangeData: new Map(),
    spellOverlayData: new Map(),
    activeMaps: new Map(),
    saveFile: vi.fn(),
    markDirty: vi.fn(),
    publish: vi.fn(),
    readFile: vi.fn(),
}));

vi.mock('../utils/campaignSnapshots.js', () => ({
    createSnapshot: vi.fn().mockResolvedValue({ filename: 'test-campaign-2026-12-01.zip', size: 1024 }),
    listSnapshotFiles: vi.fn().mockReturnValue([]),
}));

vi.mock('./log.js', () => ({ logCache: new Map(), flushLogs: vi.fn() }));
vi.mock('archiver', () => ({ default: { ZipArchive: vi.fn().mockImplementation(() => ({ on: vi.fn().mockReturnThis(), pipe: vi.fn().mockReturnThis(), directory: vi.fn().mockReturnThis(), finalize: vi.fn(), abort: vi.fn() })) } }));
vi.mock('extract-zip', () => ({ default: vi.fn().mockResolvedValue(undefined) }));
vi.mock('multer', () => {
    const multerInstance = { single: vi.fn(() => (req, res, next) => next()), array: vi.fn(() => (req, res, next) => next()), fields: vi.fn(() => (req, res, next) => next()) };
    const multerFn = Object.assign(function multer() { return multerInstance; }, { memoryStorage: () => ({}), diskStorage: () => ({}) });
    return { default: multerFn };
});

function createTestApp() { const app = express(); app.use(express.json()); app.use(campaignsAdmin); return app; }
function ensureCampaign(name) { mockFsState.exists.add(`/mock/campaigns/${name}`); }
function removeCampaign(name) { mockFsState.exists.delete(`/mock/campaigns/${name}`); }

// The null-echo keys publish() was called with (2nd arg strictly null).
function nullEchoKeys(publishMock) {
    return publishMock.mock.calls.filter(([, value]) => value === null).map(([key]) => key);
}

// Armed prompt families: per-promptId concentration/death-save/generic-save
// keys plus the bare-target concentration shape. `savePromptCleared-*` and
// unrelated keys are decoys that must NEVER retire-echo (they are not
// prompt-arm keys — the prefix list is dash-anchored).
function armedStore() {
    return {
        'concentrationPrompt-War Cleric-pid-1': { targetName: 'War Cleric', promptId: 'pid-1', dc: 12 },
        'concentrationPrompt-Vax': { targetName: 'Vax', dc: 10 },
        'deathSavePrompt-Rogue': { targetName: 'Rogue' },
        'savePrompt-Bard-pid-9': { targetName: 'Bard', promptId: 'pid-9' },
        'savePromptCleared-Bard-pid-9': { promptId: 'pid-9' },
        'currentHitPoints': 7,
        combatSummary: { creatures: [] },
    };
}

const ARMED_ECHO_KEYS = [
    'change-test-campaign-concentrationPrompt-War Cleric-pid-1',
    'change-test-campaign-concentrationPrompt-Vax',
    'change-test-campaign-deathSavePrompt-Rogue',
    'change-test-campaign-savePrompt-Bard-pid-9',
];

describe('campaignsAdmin — admin clears retire armed prompt overlays (backlog 2026-12-01 L)', () => {
    afterEach(() => { removeCampaign('test-campaign'); vi.clearAllMocks(); });

    describe('POST /admin/clear-change-data', () => {
        it('null-echoes every concentrationPrompt/deathSavePrompt/savePrompt key the store still holds', async () => {
            const { characterChangeData, publish } = await import('../utils/changeData.js');
            ensureCampaign('test-campaign');
            characterChangeData.set('test-campaign', armedStore());
            const res = await request(createTestApp()).post('/api/campaigns/test-campaign/admin/clear-change-data').set('Host', 'localhost');
            expect(res.status).toBe(200);
            const echoes = nullEchoKeys(publish);
            for (const key of ARMED_ECHO_KEYS) {
                expect(echoes).toContain(key);
            }
        });

        it('does not echo non-prompt or savePromptCleared keys, and keeps the combatSummary null echo', async () => {
            const { characterChangeData, publish } = await import('../utils/changeData.js');
            ensureCampaign('test-campaign');
            characterChangeData.set('test-campaign', armedStore());
            await request(createTestApp()).post('/api/campaigns/test-campaign/admin/clear-change-data').set('Host', 'localhost');
            const echoes = nullEchoKeys(publish);
            expect(echoes).not.toContain('change-test-campaign-savePromptCleared-Bard-pid-9');
            expect(echoes).not.toContain('change-test-campaign-currentHitPoints');
            // Pre-existing invariant: combatSummary null echo still published.
            expect(publish).toHaveBeenCalledWith('change-test-campaign-combatSummary', null, 'test-campaign');
        });

        it('publishes no prompt retire echoes when the store is cold', async () => {
            const { characterChangeData, publish } = await import('../utils/changeData.js');
            ensureCampaign('test-campaign');
            expect(characterChangeData.has('test-campaign')).toBe(false);
            const res = await request(createTestApp()).post('/api/campaigns/test-campaign/admin/clear-change-data').set('Host', 'localhost');
            expect(res.status).toBe(200);
            // Exact census (owner ruling 2026-12-15, PP36 follow-on): the
            // cold-store clear's null-echo set is combatSummary + lastAttack.
            // The prompt families echo nothing when the store is cold;
            // lastAttack retires unconditionally like combatSummary so the
            // client mirror cannot survive the clear with stale attack
            // evidence (the pre-ruling census pinned combatSummary alone).
            expect(nullEchoKeys(publish)).toEqual(['change-test-campaign-combatSummary', 'change-test-campaign-lastAttack']);
        });

        it('echoes BEFORE the store map is deleted (helper reads it live)', async () => {
            const { characterChangeData, publish } = await import('../utils/changeData.js');
            ensureCampaign('test-campaign');
            characterChangeData.set('test-campaign', armedStore());
            const seenKeys = [];
            publish.mockImplementation((key) => {
                if (key.startsWith('change-test-campaign-concentrationPrompt-') || key.startsWith('change-test-campaign-deathSavePrompt-') || key.startsWith('change-test-campaign-savePrompt-')) {
                    const store = characterChangeData.get('test-campaign');
                    seenKeys.push(store ? key.slice('change-test-campaign-'.length) : null);
                }
            });
            await request(createTestApp()).post('/api/campaigns/test-campaign/admin/clear-change-data').set('Host', 'localhost');
            expect(seenKeys).toEqual([
                'concentrationPrompt-War Cleric-pid-1',
                'concentrationPrompt-Vax',
                'deathSavePrompt-Rogue',
                'savePrompt-Bard-pid-9',
            ]);
        });
    });

    describe('POST /admin/full-reset', () => {
        it('null-echoes every armed prompt key the store holds at the reset seam too', async () => {
            const { characterChangeData, publish } = await import('../utils/changeData.js');
            ensureCampaign('test-campaign');
            characterChangeData.set('test-campaign', armedStore());
            const res = await request(createTestApp()).post('/api/campaigns/test-campaign/admin/full-reset').set('Host', 'localhost');
            expect(res.status).toBe(200);
            const echoes = nullEchoKeys(publish);
            for (const key of ARMED_ECHO_KEYS) {
                expect(echoes).toContain(key);
            }
            expect(echoes).not.toContain('change-test-campaign-savePromptCleared-Bard-pid-9');
        });
    });

    // fixpass#816 (#744-family leg 2): campaign DELETE now rides the SAME
    // retire-echo seam — a deleted campaign must not leave mounted prompt
    // overlays or their PRODUCERS (ElementalAttunementModal's pending prompts)
    // dangling with answerable prompts whose honest answers re-create store
    // keys and log rows for a campaign that no longer exists.
    describe('DELETE /api/campaigns/:campaign', () => {
        it('null-echoes every armed prompt key at the delete seam too — the same convergence as the clear lanes', async () => {
            const { characterChangeData, publish } = await import('../utils/changeData.js');
            ensureCampaign('test-campaign');
            characterChangeData.set('test-campaign', armedStore());
            const res = await request(createTestApp()).delete('/api/campaigns/test-campaign').set('Host', 'localhost');
            expect(res.status).toBe(200);
            const echoes = nullEchoKeys(publish);
            for (const key of ARMED_ECHO_KEYS) {
                expect(echoes).toContain(key);
            }
            // The decoys stay excluded (dash-anchored prefix list).
            expect(echoes).not.toContain('change-test-campaign-savePromptCleared-Bard-pid-9');
            expect(echoes).not.toContain('change-test-campaign-currentHitPoints');
            // The echoes fired while the store map was still readable (the
            // helper reads it live) — the purge follows.
            expect(characterChangeData.has('test-campaign')).toBe(false);
        });

        // fixpass#816 follow-on (owner ruling 2026-12-19 BATCH 1): the
        // combatSummary/lastAttack retire gap — DELETE now null-echoes both
        // like the clear lanes, so a mounted initiative board on another tab
        // unmounts instead of surviving stale and re-persisting a cleared
        // board against a deleted campaign.
        it('null-echoes combatSummary + lastAttack with the exact clear-lane payload', async () => {
            const { characterChangeData, publish } = await import('../utils/changeData.js');
            ensureCampaign('test-campaign');
            characterChangeData.set('test-campaign', armedStore());
            const res = await request(createTestApp()).delete('/api/campaigns/test-campaign').set('Host', 'localhost');
            expect(res.status).toBe(200);
            expect(publish).toHaveBeenCalledWith('change-test-campaign-combatSummary', null, 'test-campaign');
            expect(publish).toHaveBeenCalledWith('change-test-campaign-lastAttack', null, 'test-campaign');
        });

        it('cold-store DELETE null-echo census is exactly combatSummary + lastAttack', async () => {
            const { characterChangeData, publish } = await import('../utils/changeData.js');
            ensureCampaign('test-campaign');
            expect(characterChangeData.has('test-campaign')).toBe(false);
            const res = await request(createTestApp()).delete('/api/campaigns/test-campaign').set('Host', 'localhost');
            expect(res.status).toBe(200);
            // Exact census (mirrors the cold-store clear census above): the
            // prompt families echo nothing cold; combatSummary + lastAttack
            // retire unconditionally at DELETE — no mounted board or client
            // mirror survives a campaign that no longer exists.
            expect(nullEchoKeys(publish)).toEqual(['change-test-campaign-combatSummary', 'change-test-campaign-lastAttack']);
        });
    });
});
