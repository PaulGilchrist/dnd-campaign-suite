// @maintained-by-ai 2026-12-07
// Regression: bug-aov-free-recast-latch-toctou-double-free-heal — the Aura of
// Vitality once-per-turn free recast latch is a same-field check-then-act across
// clients. The 2bdd32eab PATCH field-merge protects DIFFERENT fields from
// clobbering; two tabs whose mirrors both read "unlatched" both stamped the SAME
// `_auraOfVitalityFree_usedRound` round and both free heals landed (live: two
// 2d6 heals for zero slots, one surviving stamp, zero feedback). The close is the
// PATCH lane's first-write-wins latch guard (the adjudication-claim /
// combatSummary baseVersion doctrine): a RECORD-shaped `<x>_usedRound` stamp whose
// round does not EXCEED the stored one 409s — nothing stored, nothing published —
// and the losing client (claimOncePerRoundLatch) falls back to its paid lane.
// Faces pinned here: same-round 409, first stamp accepted, round-wrap re-arm
// accepted, stale-low round refused, eviction (null) passes, the MA-0013 SCALAR
// reaction-latch shape is untouched, sibling `_fortifiedHealth_usedRound` guarded
// identically, and non-latch fields on a stamped bucket keep merging.
// Mock strategy mirrors campaigns-changedata.combatsummary-guard.test.js.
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

const CAMPAIGN = 'latch-guard-test';
const CASTER = 'ElderPaladinQA';
const url = `/api/campaigns/${CAMPAIGN}/${CASTER}`;
const stamp = (round) => ({ round, activeCreature: CASTER });

function seedBucket(fields = {}) {
    characterChangeData.set(CAMPAIGN, {
        [CASTER]: { currentHitPoints: 201, hitPoints: 224, spell_slots_level_3: 0, ...fields },
    });
}

beforeEach(() => {
    characterChangeData.clear();
    vi.clearAllMocks();
});

describe('once-per-round latch PATCH guard (round-latch first-write-wins)', () => {
    it('first record-shaped stamp on an unstamped bucket lands (200, merged, published)', async () => {
        seedBucket();
        const app = createTestApp();

        const res = await request(app).patch(url).send({ value: { _auraOfVitalityFree_usedRound: stamp(1) } });

        expect(res.status).toBe(200);
        expect(res.body.appliedFields).toBe(1);
        expect(characterChangeData.get(CAMPAIGN)[CASTER]._auraOfVitalityFree_usedRound).toEqual(stamp(1));
        expect(markDirty).toHaveBeenCalledWith(CAMPAIGN);
        expect(publish).toHaveBeenCalledWith(
            `change-${CAMPAIGN}-${CASTER}`,
            expect.objectContaining({ _auraOfVitalityFree_usedRound: stamp(1), currentHitPoints: 201 }),
            CAMPAIGN
        );
    });

    it('a second same-round stamp 409s WITHOUT touching the store or publishing — the loser falls to its paid lane', async () => {
        seedBucket({ _auraOfVitalityFree_usedRound: stamp(1) });
        const app = createTestApp();

        const res = await request(app)
            .patch(url)
            .send({ value: { _auraOfVitalityFree_usedRound: stamp(1), currentHitPoints: 207 } });

        expect(res.status).toBe(409);
        expect(res.body.staleLatch).toBe(true);
        expect(res.body.field).toBe('_auraOfVitalityFree_usedRound');
        expect(res.body.heldRound).toBe(1);
        expect(res.body.error).toMatch(/already spent this round in another tab/);
        // NOTHING landed — not even the OTHER field of the refused patch (the
        // loser's heal never rides on a spent-lane claim).
        const bucket = characterChangeData.get(CAMPAIGN)[CASTER];
        expect(bucket._auraOfVitalityFree_usedRound).toEqual(stamp(1));
        expect(bucket.currentHitPoints).toBe(201);
        expect(publish).not.toHaveBeenCalled();
        expect(markDirty).not.toHaveBeenCalled();
    });

    it('round-wrap re-arm (round > held round) is accepted — the guard never blocks a legitimate new round', async () => {
        seedBucket({ _auraOfVitalityFree_usedRound: stamp(5) });
        const app = createTestApp();

        const res = await request(app).patch(url).send({ value: { _auraOfVitalityFree_usedRound: stamp(6) } });

        expect(res.status).toBe(200);
        expect(characterChangeData.get(CAMPAIGN)[CASTER]._auraOfVitalityFree_usedRound).toEqual(stamp(6));
    });

    it('a stale-low round stamp (lagging mirror) is refused too — it would silently RE-ARM the spent latch', async () => {
        seedBucket({ _auraOfVitalityFree_usedRound: stamp(3) });
        const app = createTestApp();

        const res = await request(app).patch(url).send({ value: { _auraOfVitalityFree_usedRound: stamp(2) } });

        expect(res.status).toBe(409);
        expect(res.body.staleLatch).toBe(true);
        expect(characterChangeData.get(CAMPAIGN)[CASTER]._auraOfVitalityFree_usedRound).toEqual(stamp(3));
    });

    it('eviction writes pass: null clears the latch (board-Clear / rest / active-state sweeps)', async () => {
        seedBucket({ _auraOfVitalityFree_usedRound: stamp(3) });
        const app = createTestApp();

        const res = await request(app).patch(url).send({ value: { _auraOfVitalityFree_usedRound: null } });

        expect(res.status).toBe(200);
        expect(characterChangeData.get(CAMPAIGN)[CASTER]._auraOfVitalityFree_usedRound).toBeNull();
    });

    it('the MA-0013 SCALAR reaction-latch shape is untouched (GM-executed lanes keep their own equality gate)', async () => {
        seedBucket({ _parry_usedRound: 5 });
        const app = createTestApp();

        const res = await request(app).patch(`/api/campaigns/${CAMPAIGN}/Goblin 1`).send({ value: { _parry_usedRound: 2 } });

        // No stored Goblin 1 bucket → honest 404 creation refusal, NOT a latch 409.
        expect(res.status).toBe(404);

        const res2 = await request(app).patch(url).send({ value: { _parry_usedRound: 2 } });
        expect(res2.status).toBe(200);
        expect(characterChangeData.get(CAMPAIGN)[CASTER]._parry_usedRound).toBe(2);
    });

    it('the sibling record latch _fortifiedHealth_usedRound is guarded identically (markOncePerTurn idiom census)', async () => {
        seedBucket({ _fortifiedHealth_usedRound: stamp(4) });
        const app = createTestApp();

        const sameRound = await request(app).patch(url).send({ value: { _fortifiedHealth_usedRound: stamp(4) } });
        expect(sameRound.status).toBe(409);
        expect(sameRound.body.field).toBe('_fortifiedHealth_usedRound');

        const nextRound = await request(app).patch(url).send({ value: { _fortifiedHealth_usedRound: stamp(5) } });
        expect(nextRound.status).toBe(200);
    });

    it('non-latch fields merge normally against a stamped bucket (HP edits never see the guard)', async () => {
        seedBucket({ _auraOfVitalityFree_usedRound: stamp(2) });
        const app = createTestApp();

        const res = await request(app).patch(url).send({ value: { currentHitPoints: 210 } });

        expect(res.status).toBe(200);
        expect(res.body.appliedFields).toBe(1);
        expect(characterChangeData.get(CAMPAIGN)[CASTER].currentHitPoints).toBe(210);
        expect(characterChangeData.get(CAMPAIGN)[CASTER]._auraOfVitalityFree_usedRound).toEqual(stamp(2));
    });
});
