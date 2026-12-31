// @maintained-by-ai
// ─── Lane: POST /spell-overlay transport-shape guard (backlog 2026-11-02 BD) ──
// The write route used to answer ok:true for ARBITRARY coord keys (x/y/radius):
// the row then rendered circle cx=NaN (React/SVG error spam) while the panel
// showed a phantom "Active (1)" over an empty board. add/update payloads must
// now carry the canonical transport shape or 400 with the expected-shape copy,
// and a refused request must mutate nothing (memory, disk-debounce, SSE).
import { request } from '../test-utils/localhostSupertest.js';
import express from 'express';
import * as changeDataModule from '../utils/changeData.js';
import { spellOverlayData } from '../utils/changeData.js';

import spellOverlay from './spell-overlay.js';

let markDirtySpy;
let publishSpy;
beforeEach(() => {
    markDirtySpy = vi.spyOn(changeDataModule, 'markDirty').mockImplementation(() => {});
    publishSpy = vi.spyOn(changeDataModule, 'publish').mockImplementation(() => {});
});
afterEach(() => {
    markDirtySpy.mockRestore();
    publishSpy.mockRestore();
    spellOverlayData.clear();
});

function createTestApp() {
    const app = express();
    app.use(express.json());
    app.use(spellOverlay);
    return app;
}

const post = (body) =>
    request(createTestApp()).post('/spell-overlay?campaign=test-campaign').send(body);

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

describe('spell-overlay - transport-shape guard', () => {
    it('400s an add carrying the BD junk probe row (x/y/radius) with expected-shape copy — board, disk lane and SSE untouched', async () => {
        const res = await post({
            action: 'add',
            overlays: [{ id: 'junk-1', shape: 'sphere', x: 5, y: 5, radius: 20, color: 'rgba(255,80,60,0.07)' }],
        });

        expect(res.status).toBe(400);
        expect(res.body.error).toMatch(/Spell overlay rejected/);
        expect(res.body.error).toMatch(/startGridX\/startGridY must be finite numbers/);
        expect(spellOverlayData.has('test-campaign')).toBe(false);
        expect(markDirtySpy).not.toHaveBeenCalled();
        expect(publishSpy).not.toHaveBeenCalled();
    });

    it('400s a row whose shape is unknown, naming the offending shape', async () => {
        const res = await post({ action: 'add', overlays: [{ id: 'junk-2', shape: 'blob', startGridX: 1, startGridY: 1 }] });

        expect(res.status).toBe(400);
        expect(res.body.error).toMatch(/"blob" is not a known overlay shape/);
        expect(spellOverlayData.has('test-campaign')).toBe(false);
    });

    // Prototype-lookup hardening (owner ticket #265): a crafted row naming an
    // Object.prototype member used to pass the bare SHAPE_SIZE_KEYS bracket
    // lookup (prototype members are truthy) and then THROW at sizeKeys.find —
    // asyncHandler answered a 500 instead of this named-400 family. The
    // Object.hasOwn-gated lookup rejects these rows with the same
    // unknown-shape copy, mutating nothing.
    it.each([
        ['constructor', 'constructor'],
        ['__proto__', '__proto__'],
        ['toString', 'toString'],
    ])('400s an add with shape %s — named unknown-shape copy, never a thrown 500', async (_label, shape) => {
        const res = await post({ action: 'add', overlays: [validSphere({ shape })] });

        expect(res.status).toBe(400);
        expect(res.body.error).toMatch(/Spell overlay rejected/);
        expect(res.body.error).toContain(`"${shape}" is not a known overlay shape`);
        expect(spellOverlayData.has('test-campaign')).toBe(false);
        expect(markDirtySpy).not.toHaveBeenCalled();
        expect(publishSpy).not.toHaveBeenCalled();
    });

    it('400s a legacy name/level row with no transport keys at all', async () => {
        const res = await post({ action: 'add', overlays: [{ id: 'legacy-1', name: 'Fireball', level: 3 }] });

        expect(res.status).toBe(400);
        expect(res.body.error).toMatch(/not a known overlay shape/);
        expect(publishSpy).not.toHaveBeenCalled();
    });

    it.each([
        ['cube missing sizeFt', { shape: 'cube' }, /sizeFt must be a positive number for a cube/],
        ['cone missing coneAngle', { shape: 'cone', distanceFt: 60 }, /coneAngle must be a positive number for a cone/],
        ['line missing widthFt', { shape: 'line', distanceFt: 60 }, /widthFt must be a positive number for a line/],
        ['sphere with radiusFt 0', { shape: 'sphere', radiusFt: 0 }, /radiusFt must be a positive number/],
        ['sphere with NaN radiusFt', { shape: 'sphere', radiusFt: 'large' }, /radiusFt must be a positive number/],
        ['sphere missing color', { shape: 'sphere', radiusFt: 20, color: undefined }, /color must be a color string/],
    ])('400s a %s row (per-shape size keys, not a blanket radiusFt)', async (_label, transport, copy) => {
        const res = await post({ action: 'add', overlays: [validSphere(transport)] });

        expect(res.status).toBe(400);
        expect(res.body.error).toMatch(copy);
        expect(spellOverlayData.has('test-campaign')).toBe(false);
    });

    // Backlog 2026-12-06 BH: the panel declares [min,max] per param (the cone
    // spread 1–360) and clamps typing there, but a crafted POST used to sail
    // past the positive-only guard and PERSIST (a coneAngle:400 row lived on
    // disk). Out-of-range params are refused with the same named-400 family,
    // the shared PARAM_BOUNDS table, and zero mutation.
    it('400s the witnessed crafted cone coneAngle:400, naming the ceiling — nothing stored or published', async () => {
        const res = await post({
            action: 'add',
            overlays: [validSphere({ shape: 'cone', coneAngle: 400, distanceFt: 60 })],
        });

        expect(res.status).toBe(400);
        expect(res.body.error).toMatch(/Spell overlay rejected/);
        expect(res.body.error).toMatch(/coneAngle must be at most 360 for a cone \(got 400\)/);
        expect(spellOverlayData.has('test-campaign')).toBe(false);
        expect(markDirtySpy).not.toHaveBeenCalled();
        expect(publishSpy).not.toHaveBeenCalled();
    });

    it.each([
        ['cone coneAngle 0.5 (below min)', { shape: 'cone', coneAngle: 0.5, distanceFt: 60 }, /coneAngle must be at least 1 for a cone/],
        ['sphere radiusFt 2 (below min)', { radiusFt: 2 }, /radiusFt must be at least 5 for a sphere/],
        ['cube sizeFt 4 (below min)', { shape: 'cube', sizeFt: 4 }, /sizeFt must be at least 5 for a cube/],
        ['line widthFt 1 (below min)', { shape: 'line', distanceFt: 60, widthFt: 1 }, /widthFt must be at least 5 for a line/],
        ['cone distanceFt 3 (below min)', { shape: 'cone', coneAngle: 53, distanceFt: 3 }, /distanceFt must be at least 5 for a cone/],
    ])('400s a %s row', async (_label, transport, copy) => {
        const res = await post({ action: 'add', overlays: [validSphere(transport)] });

        expect(res.status).toBe(400);
        expect(res.body.error).toMatch(copy);
        expect(spellOverlayData.has('test-campaign')).toBe(false);
    });

    it('accepts the boundary values the panel clamps TO: coneAngle 360 and radiusFt 5 land', async () => {
        const wideCone = validSphere({ id: 'cone-max', shape: 'cone', coneAngle: 360, distanceFt: 60, radiusFt: 0 });
        const tinySphere = validSphere({ id: 'sph-min', radiusFt: 5 });

        expect((await post({ action: 'add', overlays: [wideCone] })).status).toBe(200);
        expect((await post({ action: 'add', overlays: [tinySphere] })).status).toBe(200);
        expect(spellOverlayData.get('test-campaign').map(o => o.id)).toEqual(['cone-max', 'sph-min']);
    });

    it('never bounds-checks shape-irrelevant params — a sphere row keeps its DEFAULTS coneAngle:0 verbatim', async () => {
        const res = await post({ action: 'add', overlays: [validSphere({ radiusFt: 20, coneAngle: 400 })] });

        expect(res.status).toBe(200);
        expect(spellOverlayData.get('test-campaign')[0].coneAngle).toBe(400);
    });

    it('400s an out-of-range UPDATE payload and leaves the stored row byte-unchanged', async () => {
        const original = validSphere({ id: 'cone-1', shape: 'cone', coneAngle: 53, distanceFt: 60, radiusFt: 0 });
        spellOverlayData.set('test-campaign', [original]);

        const res = await post({
            action: 'update',
            overlays: [validSphere({ id: 'cone-1', shape: 'cone', coneAngle: 720, distanceFt: 60, radiusFt: 0 })],
        });

        expect(res.status).toBe(400);
        expect(res.body.error).toMatch(/coneAngle must be at most 360 for a cone \(got 720\)/);
        expect(spellOverlayData.get('test-campaign')).toEqual([original]);
        expect(publishSpy).not.toHaveBeenCalled();
    });

    it('400s a non-array overlays value on add/update instead of iterating it', async () => {
        for (const action of ['add', 'update']) {
            const res = await post({ action, overlays: 'not-an-array' });
            expect(res.status).toBe(400);
            expect(res.body.error).toMatch(/overlays must be an array/);
        }
        expect(spellOverlayData.has('test-campaign')).toBe(false);
    });

    it('rejects a MIXED valid+malformed payload as a whole — no partial append', async () => {
        spellOverlayData.set('test-campaign', [validSphere({ id: 'keep-1' })]);

        const res = await post({
            action: 'add',
            overlays: [validSphere({ id: 'good-2' }), { id: 'bad-2', shape: 'sphere', x: 1, y: 1, radius: 5 }],
        });

        expect(res.status).toBe(400);
        expect(spellOverlayData.get('test-campaign').map(o => o.id)).toEqual(['keep-1']);
        expect(markDirtySpy).not.toHaveBeenCalled();
        expect(publishSpy).not.toHaveBeenCalled();
    });

    it('400s a malformed update payload and leaves the stored row byte-unchanged', async () => {
        const original = validSphere({ id: 'sph-1', radiusFt: 20 });
        spellOverlayData.set('test-campaign', [original]);

        const res = await post({
            action: 'update',
            overlays: [{ id: 'sph-1', shape: 'sphere', startGridX: 'wide', startGridY: 4, radiusFt: 30, color: 'red' }],
        });

        expect(res.status).toBe(400);
        expect(res.body.error).toMatch(/startGridX\/startGridY must be finite numbers/);
        expect(spellOverlayData.get('test-campaign')).toEqual([original]);
        expect(publishSpy).not.toHaveBeenCalled();
    });

    // Per-active-map scope law (owner ruling 2026-12-06, run BH): every row
    // names the map (slug) it was placed on. An otherwise-perfect row with a
    // missing/empty/non-string mapName belongs to no board and is refused
    // with the same named-400 family, persisting nothing.
    it.each([
        ['absent mapName', {}],
        ['empty mapName', { mapName: '' }],
        ['blank mapName', { mapName: '   ' }],
        ['non-string mapName', { mapName: 42 }],
        ['null mapName', { mapName: null }],
    ])('400s an add with %s, naming the mapName field — nothing stored or published', async (_label, extra) => {
        // undefined drops the key entirely through JSON serialization.
        const res = await post({ action: 'add', overlays: [validSphere({ mapName: undefined, ...extra })] });

        expect(res.status).toBe(400);
        expect(res.body.error).toMatch(/mapName must be a non-empty string naming the map the overlay is placed on/);
        expect(spellOverlayData.has('test-campaign')).toBe(false);
        expect(markDirtySpy).not.toHaveBeenCalled();
        expect(publishSpy).not.toHaveBeenCalled();
    });

    // Row-identity law (backlog 2026-12-06 BJ run): every row carries a
    // non-empty string id — the add lane dedups BY id and the remove lane
    // needs an overlayId, so an id-less crafted row used to land a silent
    // {ok:true} no-op (the first ghost filled existingIds with `undefined`,
    // every later id-less add was discarded) or an individually-unremovable
    // store resident. Id-less add/update rows now ride the same named-400
    // family, persisting nothing.
    it.each([
        ['absent id', {}],
        ['empty id', { id: '' }],
        ['blank id', { id: '   ' }],
        ['non-string id', { id: 42 }],
        ['null id', { id: null }],
    ])('400s an add with %s, naming the id field — nothing stored or published', async (_label, extra) => {
        // undefined drops the key entirely through JSON serialization.
        const res = await post({ action: 'add', overlays: [validSphere({ id: undefined, ...extra })] });

        expect(res.status).toBe(400);
        expect(res.body.error).toMatch(/^Spell overlay rejected: every overlay needs an id, a known shape/);
        expect(res.body.error).toMatch(/id must be a non-empty string uniquely identifying the overlay/);
        expect(res.body).not.toEqual({ ok: true });
        expect(spellOverlayData.has('test-campaign')).toBe(false);
        expect(markDirtySpy).not.toHaveBeenCalled();
        expect(publishSpy).not.toHaveBeenCalled();
    });

    it('refuses the witnessed BJ battery: three id-less adds all 400 — never a silent {ok:true}, never a ghost resident', async () => {
        for (let leg = 0; leg < 3; leg++) {
            const res = await post({ action: 'add', overlays: [validSphere({ id: undefined, startGridX: leg })] });
            expect(res.status).toBe(400);
            expect(res.body.error).toMatch(/id must be a non-empty string/);
        }
        expect(spellOverlayData.has('test-campaign')).toBe(false);
        expect(markDirtySpy).not.toHaveBeenCalled();
        expect(publishSpy).not.toHaveBeenCalled();
    });

    it('400s an id-less update row and leaves the stored row byte-unchanged', async () => {
        const original = validSphere({ id: 'sph-1' });
        spellOverlayData.set('test-campaign', [original]);

        const res = await post({
            action: 'update',
            overlays: [validSphere({ id: undefined, startGridX: 9, startGridY: 9 })],
        });

        expect(res.status).toBe(400);
        expect(res.body.error).toMatch(/id must be a non-empty string/);
        expect(spellOverlayData.get('test-campaign')).toEqual([original]);
        expect(markDirtySpy).not.toHaveBeenCalled();
        expect(publishSpy).not.toHaveBeenCalled();
    });

    it('valid-shape writes are byte-identical in behavior: add appends verbatim, update replaces, remove/clear stay open', async () => {
        const sphere = validSphere();
        const addRes = await post({ action: 'add', overlays: [sphere] });
        expect(addRes.status).toBe(200);
        expect(addRes.body).toEqual({ ok: true });
        expect(spellOverlayData.get('test-campaign')).toEqual([sphere]);
        expect(publishSpy).toHaveBeenCalledWith(
            'spell-overlay-test-campaign',
            { action: 'add', overlays: [sphere], overlayId: undefined },
            'test-campaign'
        );

        const moved = validSphere({ startGridX: 9, startGridY: 9 });
        const updateRes = await post({ action: 'update', overlays: [moved] });
        expect(updateRes.status).toBe(200);
        expect(spellOverlayData.get('test-campaign')).toEqual([moved]);

        const removeRes = await post({ action: 'remove', overlayId: 'sph-1' });
        expect(removeRes.status).toBe(200);
        expect(spellOverlayData.get('test-campaign')).toEqual([]);

        const clearRes = await post({ action: 'clear', mapName: 'test-map' });
        expect(clearRes.status).toBe(200);
    });

    it('remove never shape-validates — a legacy corrupt row on the board is still liftable', async () => {
        const legacyJunk = { id: 'legacy-1', name: 'Fireball', level: 3 };
        spellOverlayData.set('test-campaign', [legacyJunk]);

        const removeRes = await post({ action: 'remove', overlayId: 'legacy-1' });
        expect(removeRes.status).toBe(200);
        expect(spellOverlayData.get('test-campaign')).toEqual([]);
    });

    // Board-scoped clear (owner ruling 2026-12-06): a map-scoped clear drops
    // ONLY the named map's rows — other maps' rows AND rows naming no map (a
    // corrupt shape that survives only because the GET/boot screens already
    // hide it) stay byte-unchanged.
    it('clear drops only the named map\'s rows — foreign-map and mapless rows survive', async () => {
        const onA = validSphere({ id: 'a-1', mapName: 'map-a' });
        const onB = validSphere({ id: 'b-1', mapName: 'map-b' });
        const mapless = { id: 'junk-1', name: 'Fireball', level: 3 };
        spellOverlayData.set('test-campaign', [onA, onB, mapless]);

        const res = await post({ action: 'clear', mapName: 'map-a' });
        expect(res.status).toBe(200);
        expect(spellOverlayData.get('test-campaign')).toEqual([onB, mapless]);
    });

    it('400s absent/null/empty overlays payloads, naming the overlays field (2026-12-05 BD)', async () => {
        for (const body of [
            { action: 'add' },
            { action: 'add', overlays: null },
            { action: 'add', overlays: [] },
            { action: 'update' },
            { action: 'update', overlays: [] },
        ]) {
            const res = await post(body);
            expect(res.status, JSON.stringify(body)).toBe(400);
            expect(res.body.error, JSON.stringify(body)).toMatch(/overlays/);
        }
        expect(markDirtySpy).not.toHaveBeenCalled();
        expect(publishSpy).not.toHaveBeenCalled();
        expect(spellOverlayData.has('test-campaign')).toBe(false);
    });
});
