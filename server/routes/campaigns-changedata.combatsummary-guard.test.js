// @maintained-by-ai
// Regression: bug-initiative-concurrent-npc-spawn-lost-update — the generic
// change-data POST replaced combatSummary blindly (last write wins), so two GM
// tabs read-modify-writing the full board silently dropped one tab's accepted
// mutation. New guarded lane (the .ct-* jsonEntityCrud 409 doctrine for the raw
// full-replace store): a POST carrying baseVersion commits ONLY when the stamp
// matches the CURRENT stored board's boardVersion; a stale base 409s with the
// live version so the client can re-read and re-apply once. Writers without
// baseVersion (HP edits, Next/Prev, mount-merge authoring, scripted seeds) keep
// pass-through behaviour; bug-two-tab-quick-spawn-lost-update-audit-divergence
// added the join/load guarded writers and the boardVersion stamp-carry below.
// Mock strategy mirrors campaigns-changedata.test.js.
import { request } from '../test-utils/localhostSupertest.js';
import express from 'express';

vi.mock('../utils/changeData.js', () => ({
    warnIfNewTopLevelKey: vi.fn(),
    characterChangeData: new Map(),
    publish: vi.fn(),
    saveFile: vi.fn(),
    debouncedSave: vi.fn(),
    markDirty: vi.fn(),
}));

import { characterChangeData, markDirty } from '../utils/changeData.js';
import campaignsChangedata from './campaigns-changedata.js';

function createTestApp() {
    const app = express();
    app.use(express.json());
    app.use(campaignsChangedata);
    return app;
}

const CAMPAIGN = 'guard-test';
const url = `/api/campaigns/${CAMPAIGN}/combatSummary`;

const board = (boardVersion, name = 'NPC 1') => ({
    round: 1,
    creatures: [{ name, type: 'npc' }],
    ...(boardVersion === null ? {} : { boardVersion }),
});

beforeEach(() => {
    characterChangeData.clear();
    vi.clearAllMocks();
});

describe('combatSummary guarded POST (baseVersion stamp)', () => {
    it('accepts a write whose baseVersion matches the stored board and persists the stamped value', async () => {
        characterChangeData.set(CAMPAIGN, { combatSummary: board(1, 'NPC 1') });
        const app = createTestApp();

        const res = await request(app).post(url).send({ value: board(2, 'NPC 2'), baseVersion: 1 });

        expect(res.status).toBe(200);
        expect(characterChangeData.get(CAMPAIGN).combatSummary.creatures.map(c => c.name)).toEqual(['NPC 2']);
        expect(characterChangeData.get(CAMPAIGN).combatSummary.boardVersion).toBe(2);
        expect(markDirty).toHaveBeenCalledWith(CAMPAIGN);
    });

    it('409s a stale base WITHOUT touching the store or publishing', async () => {
        characterChangeData.set(CAMPAIGN, { combatSummary: board(1, 'NPC 1') });
        const app = createTestApp();

        const res = await request(app).post(url).send({ value: board(1, 'NPC 1 from the losing tab'), baseVersion: 0 });

        expect(res.status).toBe(409);
        expect(res.body.conflict).toBe(true);
        expect(res.body.boardVersion).toBe(1);
        expect(res.body.error).toMatch(/modified in another tab or session/);
        // The loser's board never landed — the winner's mutation survives.
        expect(characterChangeData.get(CAMPAIGN).combatSummary.creatures.map(c => c.name)).toEqual(['NPC 1']);
    });

    it('treats an absent/never-stamped board as version 0 (first guarded write on a legacy board)', async () => {
        characterChangeData.set(CAMPAIGN, { combatSummary: { round: 1, creatures: [] } });
        const app = createTestApp();

        const res = await request(app).post(url).send({ value: board(1), baseVersion: 0 });

        expect(res.status).toBe(200);
        expect(characterChangeData.get(CAMPAIGN).combatSummary.boardVersion).toBe(1);
    });

    it('accepts baseVersion 0 when the campaign has no stored board at all', async () => {
        const app = createTestApp();

        const res = await request(app).post(url).send({ value: board(1), baseVersion: 0 });

        expect(res.status).toBe(200);
        expect(characterChangeData.get(CAMPAIGN).combatSummary.boardVersion).toBe(1);
    });

    it('baseVersion after an admin-clear-cleared board is stale — 409 forces an honest re-read', async () => {
        characterChangeData.set(CAMPAIGN, { combatSummary: { round: 1, creatures: [{ name: 'Fresh Seed', type: 'npc' }] } });
        const app = createTestApp();

        const res = await request(app).post(url).send({ value: board(4), baseVersion: 3 });

        // Unversioned seed write reset the chain to 0 — the v3-base sender is stale.
        expect(res.status).toBe(409);
        expect(res.body.boardVersion).toBe(0);
        expect(characterChangeData.get(CAMPAIGN).combatSummary.creatures.map(c => c.name)).toEqual(['Fresh Seed']);
    });
});

describe('combatSummary legacy (unguarded) POST passthrough', () => {
    it('writes through without baseVersion even against a versioned board (HP edits, seeds)', async () => {
        characterChangeData.set(CAMPAIGN, { combatSummary: board(7, 'NPC 1') });
        const app = createTestApp();

        const res = await request(app).post(url).send({ value: board(null, 'Goblin') });

        expect(res.status).toBe(200);
        expect(characterChangeData.get(CAMPAIGN).combatSummary.creatures.map(c => c.name)).toEqual(['Goblin']);
    });

    it('other keys never gain the guard — baseVersion on a non-combatSummary key is ignored', async () => {
        characterChangeData.set(CAMPAIGN, { activeCreatureName: 'Alice' });
        const app = createTestApp();

        const res = await request(app)
            .post(`/api/campaigns/${CAMPAIGN}/activeCreatureName`)
            .send({ value: 'Bob', baseVersion: 99 });

        expect(res.status).toBe(200);
        expect(characterChangeData.get(CAMPAIGN).activeCreatureName).toBe('Bob');
    });
});

// Regression: bug-two-tab-quick-spawn-lost-update-audit-divergence — the join
// producers now send baseVersion themselves, but an UNGUARDED full-board write
// (mount-merge authoring, legacy 3-arg callers, scripted seeds) used to STORE a
// stamp-less board, ERASING the chain (witnessed `boardVersion: ABSENT` after two
// unguarded join POSTs) and quietly disarming the guard for every later race —
// both sides read version 0 and both silent-LWW mutations passed.
describe('combatSummary boardVersion stamp carry across unguarded writes', () => {
    it('an unguarded stamp-less board inherits the CURRENT stamp — the chain survives pass-through writes', async () => {
        characterChangeData.set(CAMPAIGN, { combatSummary: board(5, 'Goblin 1') });
        const app = createTestApp();

        const res = await request(app).post(url).send({ value: board(null, 'Goblin 2') });

        expect(res.status).toBe(200);
        expect(characterChangeData.get(CAMPAIGN).combatSummary.boardVersion).toBe(5);
    });

    it('a stale guard writer still 409s AFTER unguarded stamp-less writes cycled through the board (guard never disarmed)', async () => {
        // Fresh unversioned board → a guarded join commits its stamped successor.
        characterChangeData.set(CAMPAIGN, { combatSummary: board(null, 'Alice') });
        const app = createTestApp();
        await request(app).post(url).send({ value: board(1, 'Goblin'), baseVersion: 0 });
        // Unguarded legacy write WITHOUT a stamp — pre-fix this erased the v1
        // stamp (stored board read `boardVersion: ABSENT`).
        await request(app).post(url).send({ value: board(null, 'Goblin edited on a legacy mirror') });
        expect(characterChangeData.get(CAMPAIGN).combatSummary.boardVersion).toBe(1);

        const stale = await request(app).post(url).send({ value: board(1, 'Stale NPC'), baseVersion: 0 });

        expect(stale.status).toBe(409);
        expect(stale.body.boardVersion).toBe(1);
    });

    it('an unguarded write carrying its OWN numeric stamp keeps it (the writer owns its stamp)', async () => {
        characterChangeData.set(CAMPAIGN, { combatSummary: board(7, 'NPC 1') });
        const app = createTestApp();

        const res = await request(app).post(url).send({ value: board(3, 'Mirrored stale board') });

        expect(res.status).toBe(200);
        expect(characterChangeData.get(CAMPAIGN).combatSummary.boardVersion).toBe(3);
    });

    it('a never-stamped campaign stays unstamped — carry invents no version', async () => {
        const app = createTestApp();

        const res = await request(app).post(url).send({ value: board(null, 'Fresh Seed') });

        expect(res.status).toBe(200);
        expect('boardVersion' in characterChangeData.get(CAMPAIGN).combatSummary).toBe(false);
    });
});
