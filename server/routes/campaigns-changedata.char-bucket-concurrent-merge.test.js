// @maintained-by-ai
// Regression (bug-two-tab-char-bucket-post-reverts-acked-field-edit): two tabs
// playing the SAME character committed different fields inside the SSE echo
// window; each commit shipped the writing tab's WHOLE local mirror as a
// whole-bucket replace POST, and the later arrival silently reverted the
// earlier already-ACKed field (plus a ghost hp_change ledger row for the lost
// transition). Fix: scalar AND array-carrying char-bucket commits ride the
// existing scoped PATCH lane carrying ONLY the changed slice — the server
// merges each patch into its own current truth and SSE-echoes the FULL merged
// bucket (adoption bytes byte-identical to a full POST). This file locks the
// server half of that contract: concurrent same-bucket field PATCHes MERGE,
// array slices replace wholesale, scalars survive beside them, and the whole-
// mirror POST lane stays a faithful REPLACE (documented contrast — why the
// scalar writers had to move lanes). Mock strategy mirrors
// campaigns-changedata.combatsummary-patch.test.js.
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

import { characterChangeData, publish } from '../utils/changeData.js';
import campaignsChangedata from './campaigns-changedata.js';

function createTestApp() {
    const app = express();
    app.use(express.json());
    app.use(campaignsChangedata);
    return app;
}

const CAMPAIGN = 'merge-test';
const CHAR = 'AasimarTest';
const url = `/api/campaigns/${CAMPAIGN}/${CHAR}`;

// The settled bucket from the live repro: HP 61, gold 9999, max 143.
const bucket = () => ({
    hitPoints: 143,
    currentHitPoints: 61,
    gold: 9999,
    deathSaves: [false, true, false],
    deathFailures: [true, true, false],
    isDead: 0,
});

beforeEach(() => {
    characterChangeData.clear();
    vi.clearAllMocks();
});

describe('char-bucket concurrent field PATCHes (two-tab same-character lane)', () => {
    it('two same-bucket field PATCHes (gold then HP) MERGE — both committed fields persist', async () => {
        characterChangeData.set(CAMPAIGN, { [CHAR]: bucket() });
        const app = createTestApp();

        // Tab B commits gold only (post-fix wire shape: changed slice, not the mirror).
        const goldRes = await request(app).patch(url).send({ value: { gold: 8888 } });
        // Tab A commits currentHitPoints only, its mirror stale at gold 9999 — and
        // the slice carries no gold byte at all, so nothing can stomp it.
        const hpRes = await request(app).patch(url).send({ value: { currentHitPoints: 58 } });

        expect(goldRes.status).toBe(200);
        expect(hpRes.status).toBe(200);
        expect(goldRes.body.appliedFields).toBe(1);
        expect(hpRes.body.appliedFields).toBe(1);
        // Response honesty: a char bucket has no named-record arrays — `applied`
        // stays the record counter (0), `appliedFields` carries the truth.
        expect(goldRes.body.applied).toBe(0);

        const stored = characterChangeData.get(CAMPAIGN)[CHAR];
        expect(stored.currentHitPoints).toBe(58);
        expect(stored.gold).toBe(8888);
        // Untouched neighbours.
        expect(stored.hitPoints).toBe(143);
        expect(stored.deathSaves).toEqual([false, true, false]);
    });

    it('the later PATCH echo carries the FULL merged bucket — adopters stay byte-true', async () => {
        characterChangeData.set(CAMPAIGN, { [CHAR]: bucket() });
        const app = createTestApp();

        await request(app).patch(url).send({ value: { gold: 8888 } });
        publish.mockClear();
        await request(app).patch(url).send({ value: { currentHitPoints: 58 } });

        expect(publish).toHaveBeenCalledTimes(1);
        const [eventKey, payload, campaign] = publish.mock.calls[0];
        expect(eventKey).toBe(`change-${CAMPAIGN}-${CHAR}`);
        expect(campaign).toBe(CAMPAIGN);
        // Byte-identical to a full POST echo: the whole bucket, including the
        // field the OTHER tab just committed.
        expect(payload).toEqual({
            hitPoints: 143,
            currentHitPoints: 58,
            gold: 8888,
            deathSaves: [false, true, false],
            deathFailures: [true, true, false],
            isDead: 0,
        });
    });

    it('the HP>0 batch face (scalar + death-bucket reset arrays) merges scalars and REPLACES arrays in one PATCH', async () => {
        characterChangeData.set(CAMPAIGN, { [CHAR]: bucket() });
        const app = createTestApp();

        // CharHitPoints.jsx commit shape: currentHitPoints + fresh death tracks.
        const res = await request(app)
            .patch(url)
            .send({
                value: {
                    currentHitPoints: 58,
                    deathSaves: [false, false, false],
                    deathFailures: [false, false, false],
                    isDead: 0,
                },
            });

        expect(res.status).toBe(200);
        expect(res.body.appliedFields).toBe(4);
        const stored = characterChangeData.get(CAMPAIGN)[CHAR];
        // Booleans are not named records — the array fields replace wholesale.
        expect(stored.deathSaves).toEqual([false, false, false]);
        expect(stored.deathFailures).toEqual([false, false, false]);
        expect(stored.currentHitPoints).toBe(58);
        // Siblings the slice never mentioned survive untouched.
        expect(stored.gold).toBe(9999);
    });

    it('CONTRAST (the locked broken behavior): a whole-mirror replace POST with a stale field still reverts it — why char-field writers left this lane', async () => {
        characterChangeData.set(CAMPAIGN, { [CHAR]: bucket() });
        const app = createTestApp();

        // Tab B's gold PATCH lands (ACKed 200)…
        await request(app).patch(url).send({ value: { gold: 8888 } });

        // …then a stale full-mirror POST (a setRuntimeObject-era byte shape)
        // arrives: the replace contract still reverts gold to the stale byte.
        const staleMirror = { ...bucket(), currentHitPoints: 58 };
        await request(app).post(url).send({ value: staleMirror });

        const stored = characterChangeData.get(CAMPAIGN)[CHAR];
        expect(stored.currentHitPoints).toBe(58);
        expect(stored.gold).toBe(9999); // REVERTED — the documented replace law.
    });

    it('PATCH to a bucket the server does not hold refuses 404 naming the creation lane — the client fallback POST then creates it', async () => {
        characterChangeData.set(CAMPAIGN, {});
        const app = createTestApp();
        const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});

        const missing = await request(app).patch(url).send({ value: { currentHitPoints: 0 } });
        expect(missing.status).toBe(404);
        expect(missing.body.error).toContain('no object stored under this key');

        // Creation lane (the client's 404 fallback): whole-mirror POST.
        const created = await request(app).post(url).send({ value: { currentHitPoints: 0 } });
        expect(created.status).toBe(200);

        // Once the bucket exists, the PATCH lane merges normally.
        const patched = await request(app).patch(url).send({ value: { gold: 25 } });
        expect(patched.status).toBe(200);
        expect(characterChangeData.get(CAMPAIGN)[CHAR]).toEqual({
            currentHitPoints: 0,
            gold: 25,
        });
        logSpy.mockRestore();
    });
});
