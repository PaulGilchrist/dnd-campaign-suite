// @maintained-by-ai
// ─── Lane: POST /spell-overlay missing-payload 400s (backlog 2026-12-05 BD run) ──
// The write route used to answer {ok:true} 200 to `{action:'add'}` with no
// `overlays`, `{action:'update', overlays:[]}`, and `{action:'remove'}` with
// no `overlayId` — silent no-ops that let a client whose payload was dropped
// by a typo believe it wrote the shared board. Every one of those now answers
// a plain-English 400 naming the missing field, mirroring the lane's existing
// malformed-row 400 copy ("refuse malformed rows with the canonical shape
// instead of shrugging"). A refused request must mutate nothing (memory,
// disk-debounce, SSE), the lock 403 still runs BEFORE these checks (pinned in
// spell-overlay-campaign-lock.test.js), and valid add/update/remove/clear
// payloads keep answering 200 exactly as before.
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

const get = () =>
    request(createTestApp()).get('/spell-overlay?campaign=test-campaign');

const validSphere = (overrides = {}) => ({
    id: 'sph-1',
    shape: 'sphere',
    startGridX: 3,
    startGridY: 4,
    radiusFt: 20,
    heightFt: 0,
    color: 'rgba(255,80,60,0.07)',
    mapName: 'test-map',
    ...overrides,
});

describe('spell-overlay - missing-payload 400s', () => {
    it('400s {action:"add"} with no overlays field, naming overlays', async () => {
        const res = await post({ action: 'add' });

        expect(res.status).toBe(400);
        expect(res.body.error).toContain('overlays');
        expect(res.body.error).toMatch(/^Spell overlay rejected: the add action requires a non-empty overlays array/);
    });

    it('400s {action:"update", overlays:[]} (empty array), naming overlays', async () => {
        const res = await post({ action: 'update', overlays: [] });

        expect(res.status).toBe(400);
        expect(res.body.error).toContain('overlays');
        expect(res.body.error).toMatch(/^Spell overlay rejected: the update action requires a non-empty overlays array/);
    });

    it('400s {action:"remove"} with no overlayId, naming overlayId', async () => {
        const res = await post({ action: 'remove' });

        expect(res.status).toBe(400);
        expect(res.body.error).toContain('overlayId');
        expect(res.body.error).toMatch(/^Spell overlay rejected: the remove action requires an overlayId/);
    });

    it.each([
        ['add without overlays', { action: 'add' }],
        ['add with null overlays', { action: 'add', overlays: null }],
        ['add with empty overlays', { action: 'add', overlays: [] }],
        ['update without overlays', { action: 'update' }],
        ['update with empty overlays', { action: 'update', overlays: [] }],
        ['remove without overlayId', { action: 'remove' }],
        ['remove with null overlayId', { action: 'remove', overlayId: null }],
        ['remove with empty-string overlayId', { action: 'remove', overlayId: '' }],
        ['clear without mapName (board-scope law, 2026-12-06)', { action: 'clear' }],
        ['clear with empty mapName', { action: 'clear', mapName: '' }],
    ])('a refused %s request mutates nothing — no store entry, no markDirty, no publish', async (_label, body) => {
        const res = await post(body);

        expect(res.status).toBe(400);
        expect(spellOverlayData.has('test-campaign')).toBe(false);
        expect(markDirtySpy).not.toHaveBeenCalled();
        expect(publishSpy).not.toHaveBeenCalled();
        const snapshot = await get();
        expect(snapshot.body).toEqual({ overlays: [] });
    });

    it('a refusal leaves an existing board byte-identical (GET shape, memory verbatim)', async () => {
        const board = [validSphere({ id: 'keep-1' }), validSphere({ id: 'keep-2', startGridX: 8 })];
        spellOverlayData.set('test-campaign', board);
        const before = await get();

        for (const body of [
            { action: 'add' },
            { action: 'update', overlays: [] },
            { action: 'remove' },
        ]) {
            const res = await post(body);
            expect(res.status, JSON.stringify(body)).toBe(400);
        }

        expect(spellOverlayData.get('test-campaign')).toEqual(board);
        const after = await get();
        expect(after.body).toEqual(before.body);
        expect(markDirtySpy).not.toHaveBeenCalled();
        expect(publishSpy).not.toHaveBeenCalled();
    });

    it('keeps the unknown-action 400 unchanged and still first in line', async () => {
        const res = await post({ action: 'frobnicate' });

        expect(res.status).toBe(400);
        expect(res.body).toEqual({ error: 'Unknown spell-overlay action: "frobnicate"' });
    });

    it('happy paths are untouched: valid add/update/remove answer 200; clear needs its mapName', async () => {
        const sphere = validSphere();
        const addRes = await post({ action: 'add', overlays: [sphere] });
        expect(addRes.status).toBe(200);
        expect(addRes.body).toEqual({ ok: true });
        expect(spellOverlayData.get('test-campaign')).toEqual([sphere]);

        const moved = validSphere({ startGridX: 9, startGridY: 9 });
        const updateRes = await post({ action: 'update', overlays: [moved] });
        expect(updateRes.status).toBe(200);
        expect(spellOverlayData.get('test-campaign')).toEqual([moved]);

        const removeRes = await post({ action: 'remove', overlayId: 'sph-1' });
        expect(removeRes.status).toBe(200);
        expect(spellOverlayData.get('test-campaign')).toEqual([]);

        const clearRes = await post({ action: 'clear', mapName: 'test-map' });
        expect(clearRes.status).toBe(200);
        expect(clearRes.body).toEqual({ ok: true });
        expect(publishSpy).toHaveBeenCalledTimes(4);
        expect(markDirtySpy).toHaveBeenCalledTimes(4);
    });
});
