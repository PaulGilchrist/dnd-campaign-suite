// @maintained-by-ai
// ─── Lane: GET /spell-overlay read-path filter (backlog 2026-11-02 BF) ──
// Malformed rows persisted on disk BEFORE the write guards existed (null /
// bare strings / x-y-radius junk) booted into the transport Map and GET
// echoed them verbatim to every viewer. GET must now screen its snapshot
// through the SAME shape guard the POST write lane rejects with, drop the
// junk from the RESPONSE ONLY (disk doc untouched), and log one line per
// drop mirroring the `[spell-overlay] BLOCKED …` convention. Valid rows
// pass byte-identical.
import { request } from '../test-utils/localhostSupertest.js';
import express from 'express';
import { spellOverlayData } from '../utils/changeData.js';

import spellOverlay, { filterRenderableOverlays } from './spell-overlay.js';

function createTestApp() {
    const app = express();
    app.use(express.json());
    app.use(spellOverlay);
    return app;
}

const get = () => request(createTestApp()).get('/spell-overlay?campaign=test-campaign');

const validSphere = (overrides = {}) => ({
    id: 'sph-1',
    shape: 'sphere',
    startGridX: 3,
    startGridY: 4,
    angle: 0,
    radiusFt: 20,
    coneAngle: 0,
    widthFt: 0,
    distanceFt: 0,
    sizeFt: 0,
    heightFt: 0,
    color: 'rgba(255,80,60,0.07)',
    mapName: 'test-map',
    ...overrides,
});

const validCone = (overrides = {}) => ({
    id: 'cone-1',
    shape: 'cone',
    startGridX: 6,
    startGridY: 6,
    angle: 90,
    radiusFt: 0,
    coneAngle: 53,
    widthFt: 0,
    distanceFt: 60,
    sizeFt: 0,
    heightFt: 0,
    color: 'rgba(80,160,255,0.07)',
    mapName: 'test-map',
    ...overrides,
});

afterEach(() => {
    spellOverlayData.clear();
});

describe('spell-overlay - GET read-path filter', () => {
    it('drops the pre-guard junk (null / bare string / x-y-radius row) and ships ONLY the valid rows, order kept', async () => {
        spellOverlayData.set('test-campaign', [
            validSphere({ id: 'sph-1' }),
            null,
            'a bare string',
            { x: 1, y: 2 },
            validCone({ id: 'cone-1' }),
        ]);

        const res = await get();

        expect(res.status).toBe(200);
        expect(res.body.overlays.map(o => o.id)).toEqual(['sph-1', 'cone-1']);
    });

    it('an all-valid doc is byte-identical passthrough (sphere + cone known shapes keep working)', async () => {
        const doc = [validSphere({ id: 'sph-1' }), validCone({ id: 'cone-1' })];
        spellOverlayData.set('test-campaign', doc);

        const res = await get();

        expect(res.status).toBe(200);
        expect(res.text).toBe(JSON.stringify({ overlays: doc }));
    });

    it('preserves unknown EXTRA keys on a valid row verbatim', async () => {
        const row = validSphere({ name: 'Fireball', level: 3, modifiers: { saveDC: 15 } });
        spellOverlayData.set('test-campaign', [row]);

        const res = await get();

        expect(res.body.overlays).toEqual([row]);
    });

    it('absent campaign and stored-empty keep today\'s 200-with-empty behavior', async () => {
        expect((await get()).body).toEqual({ overlays: [] });

        spellOverlayData.set('test-campaign', []);
        const res = await get();
        expect(res.status).toBe(200);
        expect(res.body).toEqual({ overlays: [] });
    });

    it('still 400s a missing campaign query param', async () => {
        const res = await request(createTestApp()).get('/spell-overlay');
        expect(res.status).toBe(400);
        expect(res.body.error).toBe('campaign query param required');
    });

    it('logs one [spell-overlay] dropped N malformed row(s) line naming the count + campaign, and none when the doc is clean', async () => {
        const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
        try {
            spellOverlayData.set('test-campaign', [validSphere(), null, 'junk', 42, []]);
            await get();
            expect(logSpy).toHaveBeenCalledWith(
                expect.stringContaining('[spell-overlay] dropped 4 malformed row(s) GET test-campaign')
            );

            logSpy.mockClear();
            spellOverlayData.set('test-campaign', [validSphere(), validCone()]);
            await get();
            expect(logSpy).not.toHaveBeenCalledWith(expect.stringContaining('dropped'));
        } finally {
            logSpy.mockRestore();
        }
    });

    it('drops WITHOUT mutating the stored array — disk/memory doc keeps its junk rows for honest removal lanes', async () => {
        const junk = [validSphere(), null, 'a bare string', { x: 1, y: 2 }];
        spellOverlayData.set('test-campaign', junk);

        await get();

        const stored = spellOverlayData.get('test-campaign');
        expect(stored).toHaveLength(4);
        expect(stored).toEqual(junk);
    });
    it('drops a persisted out-of-range row (cone coneAngle 400) from the response, disk/memory kept (backlog 2026-12-06 BH)', async () => {
        const outOfRange = validCone({ id: 'cone-400', coneAngle: 400 });
        const doc = [validSphere({ id: 'sph-1' }), outOfRange];
        spellOverlayData.set('test-campaign', doc);

        const res = await get();

        expect(res.status).toBe(200);
        expect(res.body.overlays.map(o => o.id)).toEqual(['sph-1']);
        // Response-only screen: the stored doc keeps its row for honest
        // removal lanes (same law as the junk rows above).
        expect(spellOverlayData.get('test-campaign')).toEqual(doc);
    });

    // Cold migration of the per-active-map scope law (owner ruling
    // 2026-12-06, run BH): rows persisted BEFORE every row learned its
    // mapName belong to no board — the same GET screen drops them, memory
    // and disk stay byte-kept.
    it('drops a persisted mapless row (pre-ruling disk doc) from the response, memory kept', async () => {
        const { mapName, ...mapless } = validSphere({ id: 'ghost-1' });
        void mapName;
        const doc = [validSphere({ id: 'sph-1' }), mapless];
        spellOverlayData.set('test-campaign', doc);

        const res = await get();

        expect(res.status).toBe(200);
        expect(res.body.overlays.map(o => o.id)).toEqual(['sph-1']);
        expect(spellOverlayData.get('test-campaign')).toEqual(doc);
    });

    // Prototype-lookup hardening (owner ticket #265): a row persisted on disk
    // BEFORE the guard with an Object.prototype-member shape used to THROW
    // inside filterRenderableOverlays (bare SHAPE_SIZE_KEYS lookup →
    // sizeKeys.find TypeError), 500-ing GET and wedging the boot screen. The
    // Object.hasOwn-gated lookup drops it like any unknown shape — 200,
    // response-only screen, memory kept.
    it('drops persisted prototype-chain shape rows (constructor/__proto__/toString) — GET 200s, memory kept', async () => {
        const crafted = ['constructor', '__proto__', 'toString'].map((shape, i) =>
            validSphere({ id: `proto-${i}`, shape }));
        const doc = [validSphere({ id: 'sph-1' }), ...crafted];
        spellOverlayData.set('test-campaign', doc);

        const res = await get();

        expect(res.status).toBe(200);
        expect(res.body.overlays.map(o => o.id)).toEqual(['sph-1']);
        expect(spellOverlayData.get('test-campaign')).toEqual(doc);
    });
});

describe('spell-overlay - filterRenderableOverlays helper', () => {
    it('treats a non-array store value as empty (never throws)', () => {
        expect(filterRenderableOverlays('c', undefined)).toEqual([]);
        expect(filterRenderableOverlays('c', null)).toEqual([]);
        expect(filterRenderableOverlays('c', { overlays: [] })).toEqual([]);
    });

    it('rejects the shapes the POST guard rejects — one validator, both lanes', () => {
        const bad = [
            null,
            'string',
            42,
            [],
            { id: 'a', shape: 'blob', startGridX: 1, startGridY: 1, color: 'red' },
            { id: 'b', shape: 'sphere', startGridX: 1, startGridY: 1, radiusFt: 0, color: 'red' },
            { id: 'c', shape: 'sphere', startGridX: 'x', startGridY: 1, radiusFt: 5, color: 'red' },
            { id: 'd', shape: 'sphere', startGridX: 1, startGridY: 1, radiusFt: 5 },
            { id: 'e', shape: 'cone', startGridX: 1, startGridY: 1, distanceFt: 60, coneAngle: 400, color: 'red' },
            // Prototype-chain names (owner ticket #265): rejected like any
            // unknown shape — the bare lookup used to THROW at sizeKeys.find.
            { id: 'f', shape: 'constructor', startGridX: 1, startGridY: 1, radiusFt: 5, color: 'red' },
            { id: 'g', shape: '__proto__', startGridX: 1, startGridY: 1, radiusFt: 5, color: 'red' },
            { id: 'h', shape: 'toString', startGridX: 1, startGridY: 1, radiusFt: 5, color: 'red' },
        ];
        expect(filterRenderableOverlays('c', bad)).toEqual([]);
    });
});
