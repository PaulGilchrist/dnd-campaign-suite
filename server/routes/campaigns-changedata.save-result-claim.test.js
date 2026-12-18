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
// per row and the exported claim Map is cleared in beforeEach because the
// tombstone store is module state.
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
import campaignsChangedata, { adjudicatedSaveClaims } from './campaigns-changedata.js';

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
const saveUrl = (campaign, target, promptId) =>
    `/api/campaigns/${campaign}/saveResult-${target}-${promptId}`;
const saveArmUrl = (campaign, target, promptId) =>
    `/api/campaigns/${campaign}/savePrompt-${target}-${promptId}`;

const cnpResult = (promptId, total) => ({
    promptId, success: total >= 40, roll: total - 5, total, saveBonus: 5, dc: 40, spellName: 'Hex',
});

beforeEach(() => {
    characterChangeData.clear();
    adjudicatedSaveClaims.clear();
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

    it('empty-string and non-string promptIds are entirely ungated — repeats stay 200 by design', async () => {
        const campaign = 'race-cnp-bads-pid';
        const app = createTestApp();

        expect((await request(app).post(cnpUrl(campaign, 'HexWarlock', 'k1')).send({ value: { promptId: '', success: true } })).status).toBe(200);
        expect((await request(app).post(cnpUrl(campaign, 'HexWarlock', 'k1')).send({ value: { promptId: '', success: false } })).status).toBe(200);
        expect((await request(app).post(cnpUrl(campaign, 'HexWarlock', 'k2')).send({ value: { promptId: 42, success: true } })).status).toBe(200);
        expect((await request(app).post(cnpUrl(campaign, 'HexWarlock', 'k2')).send({ value: { promptId: 42, success: false } })).status).toBe(200);
        expect(adjudicatedSaveClaims.has(campaign)).toBe(false);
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

describe('save-result first-write-wins claim (save lane, W4(a) mirror)', () => {
    it('claims the first result POST and refuses the racing duplicate with a distinguishable 409, leaving the winner stored and published exactly once', async () => {
        const campaign = 'race-save';
        const app = createTestApp();
        const winner = { promptId: 'qa-save-1', targetName: 'Goblin', success: true, roll: 16, total: 16, saveBonus: 1, dc: 13 };
        const loser = { ...winner, success: false, roll: 4, total: 4 };

        const first = await request(app).post(saveUrl(campaign, 'Goblin', 'qa-save-1')).send({ value: winner });
        expect(first.status).toBe(200);

        const second = await request(app).post(saveUrl(campaign, 'Goblin', 'qa-save-1')).send({ value: loser });
        expect(second.status).toBe(409);
        expect(second.body.staleAdjudication).toBe(true);
        expect(second.body.error).toMatch(/already adjudicated/);

        // One save per promptId: the winner's bytes survive untouched, and the
        // loser published no second value echo (only the winner's POST did) —
        // App.jsx redispatchSaveResult fires exactly once table-wide.
        expect(characterChangeData.get(campaign)['saveResult-Goblin-qa-save-1']).toEqual(winner);
        expect(publish).toHaveBeenCalledTimes(1);
        expect(publish).toHaveBeenCalledWith('change-race-save-saveResult-Goblin-qa-save-1', winner, campaign);
        expect(markDirty).toHaveBeenCalledTimes(1);
    });

    it('distinct promptIds on the same target never collide (multi-hit save queue stays answerable)', async () => {
        const campaign = 'race-save-multi';
        const app = createTestApp();

        const a = await request(app).post(saveUrl(campaign, 'Goblin', 'hit-1')).send({ value: { promptId: 'hit-1', success: true } });
        const b = await request(app).post(saveUrl(campaign, 'Goblin', 'hit-2')).send({ value: { promptId: 'hit-2', success: false } });

        expect(a.status).toBe(200);
        expect(b.status).toBe(200);
        expect(publish).toHaveBeenCalledTimes(2);
    });

    it('a promptId-less result (staged/admin lane) stays ungated — sequential writes pass through', async () => {
        const campaign = 'race-save-legacy';
        const app = createTestApp();
        const url = `/api/campaigns/${campaign}/saveResult-Goblin`;

        const first = await request(app).post(url).send({ value: { success: true, total: 20 } });
        const second = await request(app).post(url).send({ value: { success: false, total: 3 } });

        expect(first.status).toBe(200);
        expect(second.status).toBe(200);
    });

    it('re-ARMING the save prompt releases the claim so a replayed/QA re-run of the same promptId is answerable again', async () => {
        const campaign = 'race-save-rearm';
        const app = createTestApp();

        expect((await request(app).post(saveUrl(campaign, 'Goblin', 'qa-1')).send({ value: { promptId: 'qa-1', success: true } })).status).toBe(200);
        expect((await request(app).post(saveUrl(campaign, 'Goblin', 'qa-1')).send({ value: { promptId: 'qa-1', success: false } })).status).toBe(409);

        // The save lane's re-arm leg: a POST to the matching savePrompt- key
        // with the same promptId releases the tombstone (result keys mirror
        // prompt keys byte-for-byte).
        expect((await request(app).post(saveArmUrl(campaign, 'Goblin', 'qa-1')).send({ value: { promptId: 'qa-1', targetName: 'Goblin', dc: 13 } })).status).toBe(200);
        const retry = await request(app).post(saveUrl(campaign, 'Goblin', 'qa-1')).send({ value: { promptId: 'qa-1', success: false } });
        expect(retry.status).toBe(200);
    });

    it('a result-key hygiene DELETE does NOT release the save tombstone', async () => {
        const campaign = 'race-save-delete';
        const app = createTestApp();

        expect((await request(app).post(saveUrl(campaign, 'Goblin', 'dl-1')).send({ value: { promptId: 'dl-1', success: true } })).status).toBe(200);

        const cleanup = await request(app).delete(saveUrl(campaign, 'Goblin', 'dl-1'));
        expect(cleanup.status).toBe(200);

        expect((await request(app).post(saveUrl(campaign, 'Goblin', 'dl-1')).send({ value: { promptId: 'dl-1', success: false } })).status).toBe(409);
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

describe('release pair table (only the matched prompt-key re-arm releases)', () => {
    it('a result-key hygiene DELETE does NOT release the tombstone', async () => {
        const campaign = 'release-delete';
        const app = createTestApp();

        expect((await request(app).post(cnpUrl(campaign, 'HexWarlock', 'dl-1')).send({ value: cnpResult('dl-1', 16) })).status).toBe(200);

        const cleanup = await request(app).delete(cnpUrl(campaign, 'HexWarlock', 'dl-1'));
        expect(cleanup.status).toBe(200);

        expect((await request(app).post(cnpUrl(campaign, 'HexWarlock', 'dl-1')).send({ value: cnpResult('dl-1', 8) })).status).toBe(409);
    });

    it('a savePrompt- twin (paired with saveResult-, NOT with the concentration family) does NOT release a concentration claim', async () => {
        const campaign = 'release-pair';
        const app = createTestApp();

        expect((await request(app).post(cnpUrl(campaign, 'HexWarlock', 'pr-1')).send({ value: cnpResult('pr-1', 16) })).status).toBe(200);

        // The save lane's arm key shares nothing with the concentration claim:
        // the pair table is per-family, so this POST releases no claim here.
        const twin = await request(app)
            .post(`/api/campaigns/${campaign}/savePrompt-HexWarlock-pr-1`)
            .send({ value: { promptId: 'pr-1', targetName: 'HexWarlock' } });
        expect(twin.status).toBe(200);
        expect((await request(app).post(cnpUrl(campaign, 'HexWarlock', 'pr-1')).send({ value: cnpResult('pr-1', 8) })).status).toBe(409);

        // The strict pair: the matching concentrationPrompt- re-arm releases.
        expect((await request(app).post(cnpArmUrl(campaign, 'HexWarlock', 'pr-1')).send({ value: { promptId: 'pr-1' } })).status).toBe(200);
        expect((await request(app).post(cnpUrl(campaign, 'HexWarlock', 'pr-1')).send({ value: cnpResult('pr-1', 8) })).status).toBe(200);
    });

    it('cross-target same-pid claims stay key-granular: both families accept the twin under a different target, 409 is per-target only', async () => {
        const app = createTestApp();

        // cnp: the target rides the key, so a different target is a different claim.
        expect((await request(app).post(cnpUrl('gran-cnp', 'HexWarlock', 'shared')).send({ value: cnpResult('shared', 16) })).status).toBe(200);
        expect((await request(app).post(cnpUrl('gran-cnp', 'QAGhost', 'shared')).send({ value: cnpResult('shared', 16) })).status).toBe(200);
        expect((await request(app).post(cnpUrl('gran-cnp', 'HexWarlock', 'shared')).send({ value: cnpResult('shared', 8) })).status).toBe(409);

        // DSP: target-wide key + body promptId — same-pid across targets still lands.
        expect((await request(app).post(dspUrl('gran-dsp', 'HexWarlock')).send({ value: { promptId: 'shared', roll: 8 } })).status).toBe(200);
        expect((await request(app).post(dspUrl('gran-dsp', 'QAGhost')).send({ value: { promptId: 'shared', roll: 8 } })).status).toBe(200);
        expect((await request(app).post(dspUrl('gran-dsp', 'HexWarlock')).send({ value: { promptId: 'shared', roll: 5 } })).status).toBe(409);
    });
});

describe('campaign-scoped tombstone store (backlog 2026-12-01 M)', () => {
    const flood = async (app, campaign, count) => {
        for (let i = 1; i <= count; i++) {
            const promptId = `flood-${i}`;
            const res = await request(app)
                .post(cnpUrl(campaign, 'HexWarlock', promptId))
                .send({ value: cnpResult(promptId, 16) });
            expect(res.status).toBe(200);
        }
    };

    it('flooding campaign A past the cap never evicts campaign B tombstones, and A evicts only its own oldest', async () => {
        const app = createTestApp();

        // Victim campaign B stakes a fresh tombstone first.
        expect((await request(app).post(cnpUrl('flood-victim', 'HexWarlock', 'keep-me')).send({ value: cnpResult('keep-me', 16) })).status).toBe(200);

        // Busy campaign A churns 205 claims — 5 past the per-campaign cap of 200.
        await flood(app, 'flood-churn', 205);

        // A's store holds exactly its own 200 newest tombstones: the five
        // oldest cascaded out, the recent ones survive. (Checked on the store
        // itself — a 200-returning probe POST would RE-CLAIM and cascade.)
        const claims = adjudicatedSaveClaims.get('flood-churn');
        expect(claims.size).toBe(200);
        for (let i = 1; i <= 5; i++) {
            expect(claims.has(`flood-churn|concentrationResult-HexWarlock-flood-${i}|flood-${i}`)).toBe(false);
        }
        expect(claims.has('flood-churn|concentrationResult-HexWarlock-flood-6|flood-6')).toBe(true);
        expect(claims.has('flood-churn|concentrationResult-HexWarlock-flood-205|flood-205')).toBe(true);

        // Behaviourally: a still-held claim 409s (claim-neutral)...
        expect((await request(app).post(cnpUrl('flood-churn', 'HexWarlock', 'flood-205')).send({ value: cnpResult('flood-205', 8) })).status).toBe(409);
        // ...and the evicted oldest is answerable again (this 200 re-claims — last probe).
        expect((await request(app).post(cnpUrl('flood-churn', 'HexWarlock', 'flood-1')).send({ value: cnpResult('flood-1', 8) })).status).toBe(200);

        // B's tombstone survived the entire cross-campaign flood.
        const victim = await request(app).post(cnpUrl('flood-victim', 'HexWarlock', 'keep-me')).send({ value: cnpResult('keep-me', 8) });
        expect(victim.status).toBe(409);
        expect(victim.body.staleAdjudication).toBe(true);
    });

    it('FIFO eviction is strict insertion order at the cap boundary (200 per campaign, cascade one per add)', async () => {
        const app = createTestApp();
        const campaign = 'flood-cascade';
        const claimOf = id => `${campaign}|concentrationResult-HexWarlock-${id}|${id}`;

        await flood(app, campaign, 200);
        expect(adjudicatedSaveClaims.get(campaign).size).toBe(200);

        // Still exactly at cap: nothing evicted yet, flood-1 remains claimed
        // (a 409 probe is claim-neutral).
        expect((await request(app).post(cnpUrl(campaign, 'HexWarlock', 'flood-1')).send({ value: cnpResult('flood-1', 8) })).status).toBe(409);

        // 201st add evicts exactly the OLDEST (flood-1); flood-2 survives.
        expect((await request(app).post(cnpUrl(campaign, 'HexWarlock', 'flood-201')).send({ value: cnpResult('flood-201', 16) })).status).toBe(200);
        const claims = adjudicatedSaveClaims.get(campaign);
        expect(claims.size).toBe(200);
        expect(claims.has(claimOf('flood-1'))).toBe(false);
        expect(claims.has(claimOf('flood-2'))).toBe(true);
        expect(claims.has(claimOf('flood-201'))).toBe(true);

        // 202nd add cascades to flood-2 — strict insertion order continues.
        expect((await request(app).post(cnpUrl(campaign, 'HexWarlock', 'flood-202')).send({ value: cnpResult('flood-202', 16) })).status).toBe(200);
        expect(claims.has(claimOf('flood-2'))).toBe(false);
        expect(claims.has(claimOf('flood-3'))).toBe(true);
        expect(claims.has(claimOf('flood-202'))).toBe(true);
    });

    it('releasing a campaign\'s LAST claim prunes its empty Set so the campaign Map cannot leak', async () => {
        const campaign = 'flood-prune';
        const app = createTestApp();

        expect((await request(app).post(cnpUrl(campaign, 'HexWarlock', 'only-1')).send({ value: cnpResult('only-1', 16) })).status).toBe(200);
        expect(adjudicatedSaveClaims.get(campaign).size).toBe(1);

        expect((await request(app).post(cnpArmUrl(campaign, 'HexWarlock', 'only-1')).send({ value: { promptId: 'only-1' } })).status).toBe(200);
        expect(adjudicatedSaveClaims.has(campaign)).toBe(false);
    });
});
