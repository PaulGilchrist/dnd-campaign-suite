// @maintained-by-ai
// Regression: bug-two-tab-simultaneous-roll-race-double-adjudicates-one-prompt —
// two mounted tabs clicking Roll on the SAME prompt head inside the SSE-echo
// window (~3 ms apart) each computed, committed and LOGGED its own save for one
// promptId: contradictory adjudication rows in the shared chronicle and
// permanently divergent per-seat faces. The client guards
// (resolvedPromptIdsRef/rollingPromptIdsRef) are page-local; the close is a
// first-write-wins claim in the POST /:key lane: the save-result write is
// atomic in-process against the shared (racing) POSTs, and the second result
// POST for the same campaign+key+promptId 409s with a distinguishable body —
// storing nothing and publishing nothing. Mock strategy mirrors
// campaigns-changedata.combatsummary-guard.test.js; campaign names are unique
// per row because the claim Set is module state.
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

import { characterChangeData, publish, markDirty } from '../utils/changeData.js';
import campaignsChangedata from './campaigns-changedata.js';

function createTestApp() {
    const app = express();
    app.use(express.json());
    app.use(campaignsChangedata);
    return app;
}

const cnpUrl = (campaign, target, promptId) =>
    `/api/campaigns/${campaign}/concentrationResult-${target}-${promptId}`;
const cnpArmUrl = (campaign, target, promptId) =>
    `/api/campaigns/${campaign}/concentrationPrompt-${target}-${promptId}`;
const dspUrl = (campaign, target) =>
    `/api/campaigns/${campaign}/deathSaveResult-${target}`;
const dspArmUrl = (campaign, target) =>
    `/api/campaigns/${campaign}/deathSavePrompt-${target}`;

const cnpResult = (promptId, total) => ({
    promptId, success: total >= 40, roll: total - 5, total, saveBonus: 5, dc: 40, spellName: 'Hex',
});

beforeEach(() => {
    characterChangeData.clear();
    vi.clearAllMocks();
});

describe('save-result first-write-wins claim (concentration lane)', () => {
    it('claims the first result POST and refuses the racing duplicate with a distinguishable 409, leaving the winner stored and published exactly once', async () => {
        const campaign = 'race-cnp';
        const app = createTestApp();
        const winner = cnpResult('qa-race-1', 16);
        const loser = cnpResult('qa-race-1', 8);

        const first = await request(app).post(cnpUrl(campaign, 'HexWarlock', 'qa-race-1')).send({ value: winner });
        expect(first.status).toBe(200);

        const second = await request(app).post(cnpUrl(campaign, 'HexWarlock', 'qa-race-1')).send({ value: loser });
        expect(second.status).toBe(409);
        expect(second.body.staleAdjudication).toBe(true);
        expect(second.body.error).toMatch(/already adjudicated/);

        // One save per promptId: the winner's bytes survive untouched, and the
        // loser published no second value echo (only the winner's POST did).
        expect(characterChangeData.get(campaign)['concentrationResult-HexWarlock-qa-race-1']).toEqual(winner);
        expect(publish).toHaveBeenCalledTimes(1);
        expect(publish).toHaveBeenCalledWith('change-race-cnp-concentrationResult-HexWarlock-qa-race-1', winner, campaign);
        expect(markDirty).toHaveBeenCalledTimes(1);
    });

    it('distinct promptIds on the same target never collide (multi-hit queue stays answerable)', async () => {
        const campaign = 'race-cnp-multi';
        const app = createTestApp();

        const a = await request(app).post(cnpUrl(campaign, 'HexWarlock', 'hit-1')).send({ value: cnpResult('hit-1', 16) });
        const b = await request(app).post(cnpUrl(campaign, 'HexWarlock', 'hit-2')).send({ value: cnpResult('hit-2', 22) });

        expect(a.status).toBe(200);
        expect(b.status).toBe(200);
        expect(publish).toHaveBeenCalledTimes(2);
    });

    it('a promptId-less result (staged/admin lane) stays ungated — sequential writes pass through', async () => {
        const campaign = 'race-cnp-legacy';
        const app = createTestApp();
        const url = `/api/campaigns/${campaign}/concentrationResult-HexWarlock`;

        const first = await request(app).post(url).send({ value: { success: true, total: 20 } });
        const second = await request(app).post(url).send({ value: { success: false, total: 3 } });

        expect(first.status).toBe(200);
        expect(second.status).toBe(200);
    });

    it('re-ARMING the prompt releases the claim so a replayed/QA re-run of the same promptId is answerable again', async () => {
        const campaign = 'race-cnp-rearm';
        const app = createTestApp();

        expect((await request(app).post(cnpUrl(campaign, 'HexWarlock', 'qa-1')).send({ value: cnpResult('qa-1', 16) })).status).toBe(200);
        expect((await request(app).post(cnpUrl(campaign, 'HexWarlock', 'qa-1')).send({ value: cnpResult('qa-1', 8) })).status).toBe(409);

        // New damage event reuses the promptId after admin-clear-style drain:
        // the arm POST releases the tombstone, the next result is accepted.
        expect((await request(app).post(cnpArmUrl(campaign, 'HexWarlock', 'qa-1')).send({ value: { promptId: 'qa-1', targetName: 'HexWarlock', spellName: 'Hex', dc: 40 } })).status).toBe(200);
        const retry = await request(app).post(cnpUrl(campaign, 'HexWarlock', 'qa-1')).send({ value: cnpResult('qa-1', 8) });
        expect(retry.status).toBe(200);
    });
});

describe('save-result first-write-wins claim (death-save lane)', () => {
    it('refuses the second result POST for one promptId on the target-wide key; the counter-ladder twin with a fresh promptId still lands', async () => {
        const campaign = 'race-dsp';
        const app = createTestApp();
        const loserRoll = { promptId: 'qa-dsp-race', roll: 5, success: false, result: 'failure', newSaves: [false, false, false], newFailures: [true, false, false] };

        const first = await request(app).post(dspUrl(campaign, 'QAGhost')).send({ value: { ...loserRoll, roll: 8, newFailures: [true, false, false] } });
        expect(first.status).toBe(200);

        const second = await request(app).post(dspUrl(campaign, 'QAGhost')).send({ value: loserRoll });
        expect(second.status).toBe(409);
        expect(second.body.staleAdjudication).toBe(true);
        expect(publish).toHaveBeenCalledTimes(1);

        // Queue law: the ladder twin carries a NEW promptId behind the same
        // target-wide key — it must stay adjudicable after the head drained.
        const twin = await request(app).post(dspUrl(campaign, 'QAGhost')).send({ value: { ...loserRoll, promptId: 'qa-dsp-twin' } });
        expect(twin.status).toBe(200);
    });

    it('re-arming the target-wide death-save prompt releases its promptId claim', async () => {
        const campaign = 'race-dsp-rearm';
        const app = createTestApp();

        expect((await request(app).post(dspUrl(campaign, 'QAGhost')).send({ value: { promptId: 'qa-dsp-1', roll: 8, success: false } })).status).toBe(200);
        expect((await request(app).post(dspUrl(campaign, 'QAGhost')).send({ value: { promptId: 'qa-dsp-1', roll: 5, success: false } })).status).toBe(409);

        expect((await request(app).post(dspArmUrl(campaign, 'QAGhost')).send({ value: { promptId: 'qa-dsp-1', targetName: 'QAGhost' } })).status).toBe(200);
        expect((await request(app).post(dspUrl(campaign, 'QAGhost')).send({ value: { promptId: 'qa-dsp-1', roll: 5, success: false } })).status).toBe(200);
    });
});

describe('unguarded lanes', () => {
    it('non-result keys never gain the claim — repeated writes keep last-write-wins pass-through', async () => {
        const campaign = 'race-other';
        const app = createTestApp();
        const url = `/api/campaigns/${campaign}/combatSummary`;

        const a = await request(app).post(url).send({ value: { round: 1, creatures: [] } });
        const b = await request(app).post(url).send({ value: { round: 2, creatures: [] } });

        expect(a.status).toBe(200);
        expect(b.status).toBe(200);
        expect(characterChangeData.get(campaign).combatSummary.round).toBe(2);
    });

    it('other campaigns racing the same key+promptId are independent claims', async () => {
        const app = createTestApp();
        const value = cnpResult('shared-id', 16);

        expect((await request(app).post(cnpUrl('race-c1', 'HexWarlock', 'shared-id')).send({ value })).status).toBe(200);
        expect((await request(app).post(cnpUrl('race-c2', 'HexWarlock', 'shared-id')).send({ value })).status).toBe(200);
    });
});
