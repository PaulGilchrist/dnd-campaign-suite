import { request } from '../test-utils/localhostSupertest.js';
import express from 'express';
import * as changeDataModule from '../utils/changeData.js';
import { spellOverlayData } from '../utils/changeData.js';

// Import the route module after the store is available
import spellOverlay from './spell-overlay.js';

// POST now marks the campaign dirty for the shared debounced disk persist;
// stub it (and publish) so these route tests stay timer-free and disk-inert
// (the persistence lane itself is covered in server/utils/changeData.test.js)
// and every test can assert publish/markDirty call counts.
let markDirtySpy;
let publishSpy;
beforeEach(() => {
    markDirtySpy = vi.spyOn(changeDataModule, 'markDirty').mockImplementation(() => {});
    publishSpy = vi.spyOn(changeDataModule, 'publish').mockImplementation(() => {});
});
afterEach(() => {
    markDirtySpy.mockRestore();
    publishSpy.mockRestore();
});

// Create a test app with the routes
function createTestApp() {
    const app = express();
    app.use(express.json());
    app.use(spellOverlay);
    return app;
}

// The route now 400s add/update items that are not renderable overlays
// (improvement 2026-11-02 BD — junk coord keys used to poison every board),
// and every row must name its map (per-active-map scope law, owner ruling
// 2026-12-06). POSTed fixtures ride a real createOverlay-style sphere under
// their probe fields. In-memory spellOverlayData.set seeding ALSO uses
// renderable rows: since improvement 2026-11-02 BF, GET screens its snapshot
// through the same shape guard (read-path filter), so bare name/level rows
// would be dropped from the response (the drop itself is pinned in
// spell-overlay-get-filter.test.js).
const overlay = (item) => ({
    shape: 'sphere',
    startGridX: 0,
    startGridY: 0,
    radiusFt: 20,
    heightFt: 0,
    color: 'rgba(255,80,60,0.07)',
    mapName: 'test-map',
    ...item,
});

// Clean up the in-memory store between tests
function clearOverlayStore() {
    spellOverlayData.clear();
}

describe('spell-overlay - GET /spell-overlay', () => {
    afterEach(() => {
        clearOverlayStore();
    });

    it('should return 400 when campaign query param is missing', async () => {
        const app = createTestApp();
        const res = await request(app).get('/spell-overlay');

        expect(res.status).toBe(400);
        expect(res.body).toHaveProperty('error');
        expect(res.body.error).toBe('campaign query param required');
    });

    it('should return empty overlays array when campaign has no overlays', async () => {
        const app = createTestApp();
        const res = await request(app).get('/spell-overlay?campaign=test-campaign');

        expect(res.status).toBe(200);
        expect(res.body).toHaveProperty('overlays');
        expect(Array.isArray(res.body.overlays)).toBe(true);
        expect(res.body.overlays).toEqual([]);
    });

    it('should return stored overlays for a campaign', async () => {
        spellOverlayData.set('test-campaign', [
            overlay({ id: 'overlay-1', name: 'Fireball', level: 3 }),
            overlay({ id: 'overlay-2', name: 'Shield', level: 1 }),
        ]);

        const app = createTestApp();
        const res = await request(app).get('/spell-overlay?campaign=test-campaign');

        expect(res.status).toBe(200);
        expect(res.body.overlays).toHaveLength(2);
        expect(res.body.overlays[0].id).toBe('overlay-1');
        expect(res.body.overlays[1].id).toBe('overlay-2');
    });

    it('should return empty array for campaign that was never set', async () => {
        const app = createTestApp();
        const res = await request(app).get('/spell-overlay?campaign=unknown-campaign');

        expect(res.status).toBe(200);
        expect(res.body.overlays).toEqual([]);
    });

    it('should handle overlays with complex data', async () => {
        const complexOverlay = overlay({
            id: 'overlay-complex',
            name: 'Concentration Spell',
            level: 4,
            source: 'Class Feature',
            duration: 'Concentration, up to 1 minute',
            affectedCreatures: ['creature-1', 'creature-2'],
            modifiers: { acBonus: 2, saveDC: 15 },
        });
        spellOverlayData.set('complex-campaign', [complexOverlay]);

        const app = createTestApp();
        const res = await request(app).get('/spell-overlay?campaign=complex-campaign');

        expect(res.status).toBe(200);
        expect(res.body.overlays).toHaveLength(1);
        expect(res.body.overlays[0]).toEqual(complexOverlay);
    });
});

describe('spell-overlay - POST /spell-overlay', () => {
    afterEach(() => {
        clearOverlayStore();
    });

    it('should return 400 when campaign query param is missing', async () => {
        const app = createTestApp();
        const res = await request(app)
            .post('/spell-overlay')
            .send({ action: 'add' });

        expect(res.status).toBe(400);
        expect(res.body).toHaveProperty('error');
        expect(res.body.error).toBe('campaign query param required');
    });

    it('should return 400 when campaign query param is empty', async () => {
        const app = createTestApp();
        const res = await request(app)
            .post('/spell-overlay?campaign=')
            .send({ action: 'add' });

        expect(res.status).toBe(400);
        expect(res.body).toHaveProperty('error');
        expect(res.body.error).toBe('campaign query param required');
    });

    it('should return 400 for an unknown action, without publishing or mutating', async () => {
        const app = createTestApp();
        const res = await request(app)
            .post('/spell-overlay?campaign=test-campaign')
            .send({ action: 'unknown-action' });

        expect(res.status).toBe(400);
        expect(res.body).toHaveProperty('error');
        expect(res.body.error).toContain('unknown-action');
        expect(publishSpy).not.toHaveBeenCalled();
        expect(markDirtySpy).not.toHaveBeenCalled();
        expect(spellOverlayData.has('test-campaign')).toBe(false);
    });

    it('should return 400 for a missing action field', async () => {
        const app = createTestApp();
        const res = await request(app)
            .post('/spell-overlay?campaign=test-campaign')
            .send({ overlays: [] });

        expect(res.status).toBe(400);
        expect(res.body.error).toContain('Unknown spell-overlay action');
        expect(publishSpy).not.toHaveBeenCalled();
        expect(markDirtySpy).not.toHaveBeenCalled();
    });

    it('should return 400 for a non-string action', async () => {
        const app = createTestApp();
        const res = await request(app)
            .post('/spell-overlay?campaign=test-campaign')
            .send({ action: 42 });

        expect(res.status).toBe(400);
        expect(res.body.error).toContain('42');
        expect(publishSpy).not.toHaveBeenCalled();
    });

    describe('add action', () => {
        it('should add a single overlay to an empty campaign', async () => {
            const app = createTestApp();
            const res = await request(app)
                .post('/spell-overlay?campaign=test-campaign')
                .send({
                    action: 'add',
                    overlays: [overlay({ id: 'overlay-1', name: 'Fireball', level: 3 })],
                });

            expect(res.status).toBe(200);
            expect(res.body).toHaveProperty('ok', true);

            const stored = spellOverlayData.get('test-campaign');
            expect(stored).toHaveLength(1);
            expect(stored[0].id).toBe('overlay-1');
            expect(stored[0].name).toBe('Fireball');
        });

        it('should add multiple overlays at once', async () => {
            const app = createTestApp();
            const res = await request(app)
                .post('/spell-overlay?campaign=test-campaign')
                .send({
                    action: 'add',
                    overlays: [
                        overlay({ id: 'overlay-1', name: 'Fireball', level: 3 }),
                        overlay({ id: 'overlay-2', name: 'Shield', level: 1 }),
                        overlay({ id: 'overlay-3', name: 'Mage Armor', level: 1 }),
                    ],
                });

            expect(res.status).toBe(200);

            const stored = spellOverlayData.get('test-campaign');
            expect(stored).toHaveLength(3);
        });

        it('should add overlays to an existing campaign that already has overlays', async () => {
            spellOverlayData.set('test-campaign', [
                { id: 'overlay-1', name: 'Fireball', level: 3 },
            ]);

            const app = createTestApp();
            const res = await request(app)
                .post('/spell-overlay?campaign=test-campaign')
                .send({
                    action: 'add',
                    overlays: [
                        overlay({ id: 'overlay-2', name: 'Shield', level: 1 }),
                    ],
                });

            expect(res.status).toBe(200);

            const stored = spellOverlayData.get('test-campaign');
            expect(stored).toHaveLength(2);
            expect(stored.map(o => o.id)).toEqual(['overlay-1', 'overlay-2']);
        });

        it('should skip adding overlays with duplicate ids', async () => {
            spellOverlayData.set('test-campaign', [
                { id: 'overlay-1', name: 'Fireball', level: 3 },
            ]);

            const app = createTestApp();
            const res = await request(app)
                .post('/spell-overlay?campaign=test-campaign')
                .send({
                    action: 'add',
                    overlays: [
                        overlay({ id: 'overlay-1', name: 'Fireball Updated', level: 4 }),
                        overlay({ id: 'overlay-2', name: 'Shield', level: 1 }),
                    ],
                });

            expect(res.status).toBe(200);

            const stored = spellOverlayData.get('test-campaign');
            expect(stored).toHaveLength(2);
            expect(stored.map(o => o.id)).toEqual(['overlay-1', 'overlay-2']);
            // Original overlay data should be preserved (not replaced)
            expect(stored[0].name).toBe('Fireball');
            expect(stored[0].level).toBe(3);
        });

        it('should skip adding all overlays when all are duplicates', async () => {
            spellOverlayData.set('test-campaign', [
                { id: 'overlay-1', name: 'Fireball', level: 3 },
                { id: 'overlay-2', name: 'Shield', level: 1 },
            ]);

            const app = createTestApp();
            const res = await request(app)
                .post('/spell-overlay?campaign=test-campaign')
                .send({
                    action: 'add',
                    overlays: [
                        overlay({ id: 'overlay-1', name: 'Fireball Updated', level: 4 }),
                        overlay({ id: 'overlay-2', name: 'Shield Updated', level: 2 }),
                    ],
                });

            expect(res.status).toBe(200);

            const stored = spellOverlayData.get('test-campaign');
            expect(stored).toHaveLength(2);
            expect(stored[0].name).toBe('Fireball');
            expect(stored[1].name).toBe('Shield');
        });

        it('should 400 when overlays array is empty, mutating nothing', async () => {
            spellOverlayData.set('test-campaign', [
                { id: 'overlay-1', name: 'Fireball', level: 3 },
            ]);

            const app = createTestApp();
            const res = await request(app)
                .post('/spell-overlay?campaign=test-campaign')
                .send({
                    action: 'add',
                    overlays: [],
                });

            // Improvement 2026-12-05 BD: silent 200 no-ops hid client
            // authoring bugs; the 400 now names the missing field.
            expect(res.status).toBe(400);
            expect(res.body.error).toMatch(/overlays/);
            expect(publishSpy).not.toHaveBeenCalled();
            expect(markDirtySpy).not.toHaveBeenCalled();

            const stored = spellOverlayData.get('test-campaign');
            expect(stored).toHaveLength(1);
            expect(stored[0].id).toBe('overlay-1');
        });

        it('should 400 when overlays is undefined, mutating nothing', async () => {
            spellOverlayData.set('test-campaign', [
                { id: 'overlay-1', name: 'Fireball', level: 3 },
            ]);

            const app = createTestApp();
            const res = await request(app)
                .post('/spell-overlay?campaign=test-campaign')
                .send({
                    action: 'add',
                });

            expect(res.status).toBe(400);
            expect(res.body.error).toMatch(/overlays/);
            expect(publishSpy).not.toHaveBeenCalled();
            expect(markDirtySpy).not.toHaveBeenCalled();

            const stored = spellOverlayData.get('test-campaign');
            expect(stored).toHaveLength(1);
        });

        it('should 400 when overlays is null, mutating nothing', async () => {
            spellOverlayData.set('test-campaign', [
                { id: 'overlay-1', name: 'Fireball', level: 3 },
            ]);

            const app = createTestApp();
            const res = await request(app)
                .post('/spell-overlay?campaign=test-campaign')
                .send({
                    action: 'add',
                    overlays: null,
                });

            expect(res.status).toBe(400);
            expect(res.body.error).toMatch(/overlays/);
            expect(publishSpy).not.toHaveBeenCalled();
            expect(markDirtySpy).not.toHaveBeenCalled();

            const stored = spellOverlayData.get('test-campaign');
            expect(stored).toHaveLength(1);
        });

        it('should create the campaign entry if it does not exist yet', async () => {
            expect(spellOverlayData.has('test-campaign')).toBe(false);

            const app = createTestApp();
            const res = await request(app)
                .post('/spell-overlay?campaign=test-campaign')
                .send({
                    action: 'add',
                    overlays: [overlay({ id: 'overlay-1', name: 'First Overlay' })],
                });

            expect(res.status).toBe(200);
            expect(spellOverlayData.has('test-campaign')).toBe(true);
            expect(spellOverlayData.get('test-campaign')).toHaveLength(1);
        });
    });

    describe('update action', () => {
        it('should update existing overlays by id', async () => {
            spellOverlayData.set('test-campaign', [
                { id: 'overlay-1', name: 'Fireball', level: 3 },
                { id: 'overlay-2', name: 'Shield', level: 1 },
            ]);

            const app = createTestApp();
            const res = await request(app)
                .post('/spell-overlay?campaign=test-campaign')
                .send({
                    action: 'update',
                    overlays: [
                        overlay({ id: 'overlay-1', name: 'Fireball Updated', level: 4 }),
                    ],
                });

            expect(res.status).toBe(200);

            const stored = spellOverlayData.get('test-campaign');
            expect(stored).toHaveLength(2);
            expect(stored[0].name).toBe('Fireball Updated');
            expect(stored[0].level).toBe(4);
            // Unupdated overlay should remain unchanged
            expect(stored[1].name).toBe('Shield');
            expect(stored[1].level).toBe(1);
        });

        it('should replace all overlays when all ids match', async () => {
            spellOverlayData.set('test-campaign', [
                { id: 'overlay-1', name: 'Fireball', level: 3 },
                { id: 'overlay-2', name: 'Shield', level: 1 },
            ]);

            const app = createTestApp();
            const res = await request(app)
                .post('/spell-overlay?campaign=test-campaign')
                .send({
                    action: 'update',
                    overlays: [
                        overlay({ id: 'overlay-1', name: 'Fireball V2', level: 5 }),
                        overlay({ id: 'overlay-2', name: 'Shield V2', level: 2 }),
                    ],
                });

            expect(res.status).toBe(200);

            const stored = spellOverlayData.get('test-campaign');
            expect(stored).toHaveLength(2);
            expect(stored[0].name).toBe('Fireball V2');
            expect(stored[1].name).toBe('Shield V2');
        });

        it('should update existing overlays while keeping overlays not in the payload', async () => {
            spellOverlayData.set('test-campaign', [
                { id: 'overlay-1', name: 'Fireball', level: 3 },
                { id: 'overlay-2', name: 'Shield', level: 1 },
            ]);

            const app = createTestApp();
            const res = await request(app)
                .post('/spell-overlay?campaign=test-campaign')
                .send({
                    action: 'update',
                    overlays: [
                        overlay({ id: 'overlay-1', name: 'Fireball Updated', level: 4 }),
                    ],
                });

            expect(res.status).toBe(200);

            const stored = spellOverlayData.get('test-campaign');
            expect(stored).toHaveLength(2);
            expect(stored[0].name).toBe('Fireball Updated');
            expect(stored[0].level).toBe(4);
            // overlay-2 was not in the payload but should be kept
            expect(stored[1].name).toBe('Shield');
            expect(stored[1].level).toBe(1);
        });

        it('should not add new overlays that are not in existing list', async () => {
            spellOverlayData.set('test-campaign', [
                { id: 'overlay-1', name: 'Fireball', level: 3 },
            ]);

            const app = createTestApp();
            const res = await request(app)
                .post('/spell-overlay?campaign=test-campaign')
                .send({
                    action: 'update',
                    overlays: [
                        overlay({ id: 'overlay-1', name: 'Fireball Updated', level: 4 }),
                        overlay({ id: 'overlay-3', name: 'New Overlay', level: 5 }),
                    ],
                });

            expect(res.status).toBe(200);

            const stored = spellOverlayData.get('test-campaign');
            // overlay-3 is new, not in existing, so it should NOT be added
            expect(stored).toHaveLength(1);
            expect(stored[0].id).toBe('overlay-1');
            expect(stored[0].name).toBe('Fireball Updated');
        });

        it('should 400 when overlays array is empty, mutating nothing', async () => {
            spellOverlayData.set('test-campaign', [
                { id: 'overlay-1', name: 'Fireball', level: 3 },
            ]);

            const app = createTestApp();
            const res = await request(app)
                .post('/spell-overlay?campaign=test-campaign')
                .send({
                    action: 'update',
                    overlays: [],
                });

            // Improvement 2026-12-05 BD: an update payload that names no
            // overlay to update is a client bug, not a silent no-op.
            expect(res.status).toBe(400);
            expect(res.body.error).toMatch(/overlays/);
            expect(publishSpy).not.toHaveBeenCalled();
            expect(markDirtySpy).not.toHaveBeenCalled();

            const stored = spellOverlayData.get('test-campaign');
            expect(stored).toHaveLength(1);
        });

        it('should 400 when overlays is undefined, mutating nothing', async () => {
            spellOverlayData.set('test-campaign', [
                { id: 'overlay-1', name: 'Fireball', level: 3 },
            ]);

            const app = createTestApp();
            const res = await request(app)
                .post('/spell-overlay?campaign=test-campaign')
                .send({
                    action: 'update',
                });

            expect(res.status).toBe(400);
            expect(res.body.error).toMatch(/overlays/);
            expect(publishSpy).not.toHaveBeenCalled();
            expect(markDirtySpy).not.toHaveBeenCalled();

            const stored = spellOverlayData.get('test-campaign');
            expect(stored).toHaveLength(1);
        });
    });

    describe('remove action', () => {
        it('should remove a single overlay by id', async () => {
            spellOverlayData.set('test-campaign', [
                { id: 'overlay-1', name: 'Fireball', level: 3 },
                { id: 'overlay-2', name: 'Shield', level: 1 },
                { id: 'overlay-3', name: 'Mage Armor', level: 1 },
            ]);

            const app = createTestApp();
            const res = await request(app)
                .post('/spell-overlay?campaign=test-campaign')
                .send({
                    action: 'remove',
                    overlayId: 'overlay-2',
                });

            expect(res.status).toBe(200);

            const stored = spellOverlayData.get('test-campaign');
            expect(stored).toHaveLength(2);
            expect(stored.map(o => o.id)).toEqual(['overlay-1', 'overlay-3']);
        });

        it('should return 400 when overlayId does not match any overlay, without publishing', async () => {
            spellOverlayData.set('test-campaign', [
                { id: 'overlay-1', name: 'Fireball', level: 3 },
                { id: 'overlay-2', name: 'Shield', level: 1 },
            ]);

            const app = createTestApp();
            const res = await request(app)
                .post('/spell-overlay?campaign=test-campaign')
                .send({
                    action: 'remove',
                    overlayId: 'nonexistent',
                });

            expect(res.status).toBe(400);
            expect(res.body).toEqual({ error: 'No overlay with id nonexistent' });
            expect(publishSpy).not.toHaveBeenCalled();
            expect(markDirtySpy).not.toHaveBeenCalled();

            const stored = spellOverlayData.get('test-campaign');
            expect(stored).toHaveLength(2);
        });

        it('should 400 naming overlayId when the overlayId field is missing', async () => {
            spellOverlayData.set('test-campaign', [
                { id: 'overlay-1', name: 'Fireball', level: 3 },
            ]);

            const app = createTestApp();
            const res = await request(app)
                .post('/spell-overlay?campaign=test-campaign')
                .send({
                    action: 'remove',
                });

            // Improvement 2026-12-05 BD: a remove that names no overlay used
            // to answer a silent 200 no-op; the 400 names the missing field.
            expect(res.status).toBe(400);
            expect(res.body.error).toMatch(/overlayId/);
            expect(publishSpy).not.toHaveBeenCalled();
            expect(markDirtySpy).not.toHaveBeenCalled();

            const stored = spellOverlayData.get('test-campaign');
            expect(stored).toHaveLength(1);
        });

        it('should handle removing the last overlay', async () => {
            spellOverlayData.set('test-campaign', [
                { id: 'overlay-1', name: 'Fireball', level: 3 },
            ]);

            const app = createTestApp();
            const res = await request(app)
                .post('/spell-overlay?campaign=test-campaign')
                .send({
                    action: 'remove',
                    overlayId: 'overlay-1',
                });

            expect(res.status).toBe(200);

            const stored = spellOverlayData.get('test-campaign');
            expect(stored).toHaveLength(0);
            expect(stored).toEqual([]);
        });

        it('should return 400 when removing an id from an empty overlay list', async () => {
            spellOverlayData.set('test-campaign', []);

            const app = createTestApp();
            const res = await request(app)
                .post('/spell-overlay?campaign=test-campaign')
                .send({
                    action: 'remove',
                    overlayId: 'overlay-1',
                });

            expect(res.status).toBe(400);
            expect(res.body).toEqual({ error: 'No overlay with id overlay-1' });
            expect(publishSpy).not.toHaveBeenCalled();
            expect(markDirtySpy).not.toHaveBeenCalled();

            const stored = spellOverlayData.get('test-campaign');
            expect(stored).toEqual([]);
        });

        it('should return 400 without creating a store entry when campaign has no overlays', async () => {
            expect(spellOverlayData.has('test-campaign')).toBe(false);

            const app = createTestApp();
            const res = await request(app)
                .post('/spell-overlay?campaign=test-campaign')
                .send({
                    action: 'remove',
                    overlayId: 'overlay-1',
                });

            expect(res.status).toBe(400);
            expect(publishSpy).not.toHaveBeenCalled();
            expect(markDirtySpy).not.toHaveBeenCalled();

            // Refused request never reaches the campaign-entry init
            expect(spellOverlayData.has('test-campaign')).toBe(false);
        });
    });

    describe('clear action (board-scoped — owner ruling 2026-12-06)', () => {
        it('should clear every overlay placed on the named map', async () => {
            spellOverlayData.set('test-campaign', [
                overlay({ id: 'overlay-1', name: 'Fireball', level: 3 }),
                overlay({ id: 'overlay-2', name: 'Shield', level: 1 }),
                overlay({ id: 'overlay-3', name: 'Mage Armor', level: 1 }),
            ]);

            const app = createTestApp();
            const res = await request(app)
                .post('/spell-overlay?campaign=test-campaign')
                .send({
                    action: 'clear',
                    mapName: 'test-map',
                });

            expect(res.status).toBe(200);

            const stored = spellOverlayData.get('test-campaign');
            expect(stored).toEqual([]);
        });

        it('should clear even if campaign has no overlays yet', async () => {
            expect(spellOverlayData.has('test-campaign')).toBe(false);

            const app = createTestApp();
            const res = await request(app)
                .post('/spell-overlay?campaign=test-campaign')
                .send({
                    action: 'clear',
                    mapName: 'test-map',
                });

            expect(res.status).toBe(200);

            expect(spellOverlayData.has('test-campaign')).toBe(true);
            expect(spellOverlayData.get('test-campaign')).toEqual([]);
        });

        it('should clear leaving the campaign key in the store', async () => {
            spellOverlayData.set('test-campaign', [
                overlay({ id: 'overlay-1', name: 'Fireball', level: 3 }),
            ]);

            const app = createTestApp();
            const res = await request(app)
                .post('/spell-overlay?campaign=test-campaign')
                .send({
                    action: 'clear',
                    mapName: 'test-map',
                });

            expect(res.status).toBe(200);

            // The campaign key should still exist in the Map (with empty array)
            expect(spellOverlayData.has('test-campaign')).toBe(true);
            expect(spellOverlayData.get('test-campaign')).toEqual([]);
        });

        it('400s a clear without a mapName, naming the missing field', async () => {
            spellOverlayData.set('test-campaign', [
                overlay({ id: 'overlay-1', name: 'Fireball', level: 3 }),
            ]);

            const app = createTestApp();
            const res = await request(app)
                .post('/spell-overlay?campaign=test-campaign')
                .send({ action: 'clear' });

            expect(res.status).toBe(400);
            expect(res.body.error).toMatch(/^Spell overlay rejected: the clear action requires a mapName/);
            expect(publishSpy).not.toHaveBeenCalled();
            expect(markDirtySpy).not.toHaveBeenCalled();
            expect(spellOverlayData.get('test-campaign')).toHaveLength(1);
        });
    });

    describe('publish (SSE) on post', () => {
        it('should call publish with the correct event key and data for add action', async () => {
            const app = createTestApp();
            await request(app)
                .post('/spell-overlay?campaign=test-campaign')
                .send({
                    action: 'add',
                    overlays: [overlay({ id: 'overlay-1', name: 'Fireball' })],
                });

            expect(publishSpy).toHaveBeenCalledWith(
                'spell-overlay-test-campaign',
                { action: 'add', overlays: [overlay({ id: 'overlay-1', name: 'Fireball' })], overlayId: undefined },
                'test-campaign'
            );
            expect(markDirtySpy).toHaveBeenCalledWith('test-campaign');
        });

        it('should publish remove action with overlayId', async () => {
            spellOverlayData.set('test-campaign', [{ id: 'overlay-42', name: 'Fireball' }]);

            const app = createTestApp();
            await request(app)
                .post('/spell-overlay?campaign=test-campaign')
                .send({
                    action: 'remove',
                    overlayId: 'overlay-42',
                });

            expect(publishSpy).toHaveBeenCalledWith(
                'spell-overlay-test-campaign',
                { action: 'remove', overlays: undefined, overlayId: 'overlay-42' },
                'test-campaign'
            );
            expect(markDirtySpy).toHaveBeenCalledWith('test-campaign');
        });

        it('should publish clear action with its mapName and no overlays or overlayId', async () => {
            const app = createTestApp();
            await request(app)
                .post('/spell-overlay?campaign=test-campaign')
                .send({
                    action: 'clear',
                    mapName: 'test-map',
                });

            expect(publishSpy).toHaveBeenCalledWith(
                'spell-overlay-test-campaign',
                { action: 'clear', overlays: undefined, overlayId: undefined, mapName: 'test-map' },
                'test-campaign'
            );
            expect(markDirtySpy).toHaveBeenCalledWith('test-campaign');
        });

        it('should publish update action with overlays', async () => {
            spellOverlayData.set('test-campaign', [{ id: 'overlay-1', name: 'Old' }]);

            const app = createTestApp();
            await request(app)
                .post('/spell-overlay?campaign=test-campaign')
                .send({
                    action: 'update',
                    overlays: [overlay({ id: 'overlay-1', name: 'Updated' })],
                });

            expect(publishSpy).toHaveBeenCalledWith(
                'spell-overlay-test-campaign',
                { action: 'update', overlays: [overlay({ id: 'overlay-1', name: 'Updated' })], overlayId: undefined },
                'test-campaign'
            );
            expect(markDirtySpy).toHaveBeenCalledWith('test-campaign');
        });
    });

    describe('campaign isolation', () => {
        afterEach(() => {
            clearOverlayStore();
        });

        it('should keep overlays separate between campaigns', async () => {
            spellOverlayData.set('campaign-a', [
                overlay({ id: 'a-1', name: 'Fireball', level: 3 }),
            ]);
            spellOverlayData.set('campaign-b', [
                overlay({ id: 'b-1', name: 'Shield', level: 1 }),
            ]);

            const app = createTestApp();

            const resA = await request(app).get('/spell-overlay?campaign=campaign-a');
            expect(resA.body.overlays).toHaveLength(1);
            expect(resA.body.overlays[0].name).toBe('Fireball');

            const resB = await request(app).get('/spell-overlay?campaign=campaign-b');
            expect(resB.body.overlays).toHaveLength(1);
            expect(resB.body.overlays[0].name).toBe('Shield');
        });

        it('should not affect other campaigns when adding to one', async () => {
            spellOverlayData.set('campaign-a', [
                { id: 'a-1', name: 'Fireball', level: 3 },
            ]);
            spellOverlayData.set('campaign-b', [
                { id: 'b-1', name: 'Shield', level: 1 },
            ]);

            const app = createTestApp();
            await request(app)
                .post('/spell-overlay?campaign=campaign-a')
                .send({
                    action: 'add',
                    overlays: [overlay({ id: 'a-2', name: 'Mage Armor' })],
                });

            const storedA = spellOverlayData.get('campaign-a');
            expect(storedA).toHaveLength(2);

            const storedB = spellOverlayData.get('campaign-b');
            expect(storedB).toHaveLength(1);
            expect(storedB[0].id).toBe('b-1');
        });

        it('should not affect other campaigns when removing from one', async () => {
            spellOverlayData.set('campaign-a', [
                { id: 'a-1', name: 'Fireball', level: 3 },
                { id: 'a-2', name: 'Shield', level: 1 },
            ]);
            spellOverlayData.set('campaign-b', [
                { id: 'b-1', name: 'Mage Armor', level: 1 },
            ]);

            const app = createTestApp();
            await request(app)
                .post('/spell-overlay?campaign=campaign-a')
                .send({
                    action: 'remove',
                    overlayId: 'a-1',
                });

            const storedA = spellOverlayData.get('campaign-a');
            expect(storedA).toHaveLength(1);
            expect(storedA[0].id).toBe('a-2');

            const storedB = spellOverlayData.get('campaign-b');
            expect(storedB).toHaveLength(1);
            expect(storedB[0].id).toBe('b-1');
        });

        it('should not affect other campaigns when clearing one', async () => {
            spellOverlayData.set('campaign-a', [
                overlay({ id: 'a-1', name: 'Fireball', level: 3 }),
            ]);
            spellOverlayData.set('campaign-b', [
                { id: 'b-1', name: 'Shield', level: 1 },
            ]);

            const app = createTestApp();
            await request(app)
                .post('/spell-overlay?campaign=campaign-a')
                .send({
                    action: 'clear',
                    mapName: 'test-map',
                });

            const storedA = spellOverlayData.get('campaign-a');
            expect(storedA).toEqual([]);

            const storedB = spellOverlayData.get('campaign-b');
            expect(storedB).toHaveLength(1);
            expect(storedB[0].name).toBe('Shield');
        });
    });

    describe('response content-type', () => {
        afterEach(() => {
            clearOverlayStore();
        });

        it('should return application/json content-type for GET', async () => {
            const app = createTestApp();
            const res = await request(app).get('/spell-overlay?campaign=test-campaign');

            expect(res.headers['content-type']).toMatch(/application\/json/);
        });

        it('should return application/json content-type for POST', async () => {
            const app = createTestApp();
            const res = await request(app)
                .post('/spell-overlay?campaign=test-campaign')
                .send({ action: 'clear', mapName: 'test-map' });

            expect(res.headers['content-type']).toMatch(/application\/json/);
        });

        it('should return application/json content-type for 400 error', async () => {
            const app = createTestApp();
            const res = await request(app).get('/spell-overlay');

            expect(res.headers['content-type']).toMatch(/application\/json/);
        });
    });

    describe('GET /spell-overlay with empty campaign', () => {
        afterEach(() => {
            clearOverlayStore();
        });

        it('should return 400 when campaign query param is empty string', async () => {
            const app = createTestApp();
            const res = await request(app).get('/spell-overlay?campaign=');

            expect(res.status).toBe(400);
            expect(res.body).toHaveProperty('error');
            expect(res.body.error).toBe('campaign query param required');
        });
    });

    describe('POST /spell-overlay with no body', () => {
        afterEach(() => {
            clearOverlayStore();
        });

        it('should return 400 when body is completely missing (no action to validate)', async () => {
            const app = createTestApp();
            const res = await request(app)
                .post('/spell-overlay?campaign=test-campaign');

            // FIXED: was a 500 from destructuring undefined req.body; the
            // missing action is now a validated 400 that names the value.
            expect(res.status).toBe(400);
            expect(res.body.error).toContain('Unknown spell-overlay action');
            expect(publishSpy).not.toHaveBeenCalled();
            expect(markDirtySpy).not.toHaveBeenCalled();
            expect(spellOverlayData.has('test-campaign')).toBe(false);
        });

        it('should return 400 when body has no action field', async () => {
            const app = createTestApp();
            const res = await request(app)
                .post('/spell-overlay?campaign=test-campaign')
                .send({});

            expect(res.status).toBe(400);
            expect(res.body).toHaveProperty('error');
            expect(res.body.error).toContain('Unknown spell-overlay action');
            expect(publishSpy).not.toHaveBeenCalled();
        });
    });

    describe('add action - within-payload dedup', () => {
        afterEach(() => {
            clearOverlayStore();
        });

        it('should add overlays with duplicate IDs within the same payload (bug: no within-payload dedup)', async () => {
            const app = createTestApp();
            const res = await request(app)
                .post('/spell-overlay?campaign=test-campaign')
                .send({
                    action: 'add',
                    overlays: [
                        overlay({ id: 'overlay-1', name: 'Fireball', level: 3 }),
                        overlay({ id: 'overlay-1', name: 'Fireball Duplicate', level: 5 }),
                        overlay({ id: 'overlay-2', name: 'Shield', level: 1 }),
                    ],
                });

            expect(res.status).toBe(200);

            // BUG: production code only deduplicates against existing overlays,
            // not within the payload. So both overlay-1 entries are added.
            const stored = spellOverlayData.get('test-campaign');
            expect(stored).toHaveLength(3);
        });

        it('should add all overlays when all IDs in payload are unique', async () => {
            const app = createTestApp();
            const res = await request(app)
                .post('/spell-overlay?campaign=test-campaign')
                .send({
                    action: 'add',
                    overlays: [
                        overlay({ id: 'overlay-1', name: 'Fireball', level: 3 }),
                        overlay({ id: 'overlay-2', name: 'Shield', level: 1 }),
                        overlay({ id: 'overlay-3', name: 'Mage Armor', level: 1 }),
                    ],
                });

            expect(res.status).toBe(200);

            const stored = spellOverlayData.get('test-campaign');
            expect(stored).toHaveLength(3);
        });
    });

    describe('update action - within-payload duplicates', () => {
        afterEach(() => {
            clearOverlayStore();
        });

        it('should handle duplicate IDs within the update payload (last wins due to find)', async () => {
            spellOverlayData.set('test-campaign', [
                { id: 'overlay-1', name: 'Fireball', level: 3 },
                { id: 'overlay-2', name: 'Shield', level: 1 },
            ]);

            const app = createTestApp();
            const res = await request(app)
                .post('/spell-overlay?campaign=test-campaign')
                .send({
                    action: 'update',
                    overlays: [
                        overlay({ id: 'overlay-1', name: 'Fireball Updated', level: 4 }),
                        overlay({ id: 'overlay-1', name: 'Fireball V3', level: 6 }),
                    ],
                });

            expect(res.status).toBe(200);

            const stored = spellOverlayData.get('test-campaign');
            expect(stored).toHaveLength(2);
            // find() returns first match, so first overlay in payload wins
            expect(stored.find(o => o.id === 'overlay-1').name).toBe('Fireball Updated');
        });
    });

    describe('update action - campaign key persistence', () => {
        afterEach(() => {
            clearOverlayStore();
        });

        it('should keep the campaign key in the store after update', async () => {
            spellOverlayData.set('test-campaign', [
                { id: 'overlay-1', name: 'Fireball', level: 3 },
            ]);

            const app = createTestApp();
            const res = await request(app)
                .post('/spell-overlay?campaign=test-campaign')
                .send({
                    action: 'update',
                    overlays: [
                        overlay({ id: 'overlay-1', name: 'Fireball Updated', level: 4 }),
                    ],
                });

            expect(res.status).toBe(200);
            expect(spellOverlayData.has('test-campaign')).toBe(true);
        });

        it('should keep the campaign key in the store after update even when overlay does not exist', async () => {
            spellOverlayData.set('test-campaign', [
                { id: 'overlay-1', name: 'Fireball', level: 3 },
            ]);

            const app = createTestApp();
            const res = await request(app)
                .post('/spell-overlay?campaign=test-campaign')
                .send({
                    action: 'update',
                    overlays: [
                        overlay({ id: 'nonexistent', name: 'Ghost', level: 9 }),
                    ],
                });

            expect(res.status).toBe(200);
            expect(spellOverlayData.has('test-campaign')).toBe(true);
            // Original overlay should remain unchanged
            const stored = spellOverlayData.get('test-campaign');
            expect(stored).toHaveLength(1);
            expect(stored[0].name).toBe('Fireball');
        });
    });

    describe('remove action - edge cases', () => {
        afterEach(() => {
            clearOverlayStore();
        });

        it('should 400 naming overlayId when overlayId is an empty string', async () => {
            spellOverlayData.set('test-campaign', [
                { id: 'overlay-1', name: 'Fireball', level: 3 },
            ]);

            const app = createTestApp();
            const res = await request(app)
                .post('/spell-overlay?campaign=test-campaign')
                .send({
                    action: 'remove',
                    overlayId: '',
                });

            // Improvement 2026-12-05 BD: '' names no overlay any better than
            // an absent field — same honest 400, nothing removed.
            expect(res.status).toBe(400);
            expect(res.body.error).toMatch(/overlayId/);
            expect(publishSpy).not.toHaveBeenCalled();
            expect(markDirtySpy).not.toHaveBeenCalled();

            const stored = spellOverlayData.get('test-campaign');
            expect(stored).toHaveLength(1);
        });

        it('should handle removing with numeric overlayId', async () => {
            spellOverlayData.set('test-campaign', [
                { id: 123, name: 'Fireball', level: 3 },
                { id: 'overlay-2', name: 'Shield', level: 1 },
            ]);

            const app = createTestApp();
            const res = await request(app)
                .post('/spell-overlay?campaign=test-campaign')
                .send({
                    action: 'remove',
                    overlayId: 123,
                });

            expect(res.status).toBe(200);

            const stored = spellOverlayData.get('test-campaign');
            expect(stored).toHaveLength(1);
            expect(stored[0].id).toBe('overlay-2');
        });
    });

    describe('multiple operations in sequence', () => {
        afterEach(() => {
            clearOverlayStore();
        });

        it('should handle add -> update -> remove -> clear sequence', async () => {
            const app = createTestApp();

            // Add
            await request(app)
                .post('/spell-overlay?campaign=test-campaign')
                .send({
                    action: 'add',
                    overlays: [
                        overlay({ id: 'overlay-1', name: 'Fireball', level: 3 }),
                        overlay({ id: 'overlay-2', name: 'Shield', level: 1 }),
                        overlay({ id: 'overlay-3', name: 'Mage Armor', level: 1 }),
                    ],
                });

            let stored = spellOverlayData.get('test-campaign');
            expect(stored).toHaveLength(3);

            // Update
            await request(app)
                .post('/spell-overlay?campaign=test-campaign')
                .send({
                    action: 'update',
                    overlays: [
                        overlay({ id: 'overlay-2', name: 'Shield Updated', level: 2 }),
                    ],
                });

            stored = spellOverlayData.get('test-campaign');
            expect(stored).toHaveLength(3);
            expect(stored.find(o => o.id === 'overlay-2').name).toBe('Shield Updated');

            // Remove
            await request(app)
                .post('/spell-overlay?campaign=test-campaign')
                .send({
                    action: 'remove',
                    overlayId: 'overlay-1',
                });

            stored = spellOverlayData.get('test-campaign');
            expect(stored).toHaveLength(2);
            expect(stored.find(o => o.id === 'overlay-1')).toBeUndefined();

            // Clear
            await request(app)
                .post('/spell-overlay?campaign=test-campaign')
                .send({
                    action: 'clear',
                    mapName: 'test-map',
                });

            stored = spellOverlayData.get('test-campaign');
            expect(stored).toEqual([]);
        });

        it('should handle rapid add of same overlay from multiple requests', async () => {
            const app = createTestApp();

            await request(app)
                .post('/spell-overlay?campaign=test-campaign')
                .send({
                    action: 'add',
                    overlays: [overlay({ id: 'overlay-1', name: 'Fireball', level: 3 })],
                });

            await request(app)
                .post('/spell-overlay?campaign=test-campaign')
                .send({
                    action: 'add',
                    overlays: [overlay({ id: 'overlay-1', name: 'Fireball Duplicate', level: 5 })],
                });

            await request(app)
                .post('/spell-overlay?campaign=test-campaign')
                .send({
                    action: 'add',
                    overlays: [overlay({ id: 'overlay-1', name: 'Fireball Another Duplicate', level: 7 })],
                });

            const stored = spellOverlayData.get('test-campaign');
            expect(stored).toHaveLength(1);
            expect(stored[0].name).toBe('Fireball');
            expect(stored[0].level).toBe(3);
        });
    });
});
