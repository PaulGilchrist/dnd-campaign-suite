// campaigns-atlas.test.js — the Story Atlas map-bind fold (visual-enhancement
// plan P3-01). Pins: the GM gate (visitor 403 BEFORE any fs read — a visitor
// learns nothing about which maps carry binds), the bound-row projection
// (presence-strict: only binding keys actually present ride; POI `label` and
// building `name` both project), the maps-without-binds omission, the display
// name law (displayName || file stem), and the loud-skip of an unreadable
// document (one corrupt file never blanks the graph). Mock harness mirrors
// maps.dungeon-link.test.js.

import { request } from '../test-utils/localhostSupertest.js';
import express from 'express';
import fs from 'fs';
import campaignsAtlas from './campaigns-atlas.js';

// ─── Mocks ───────────────────────────────────────────────────────────────────

const MOCK_FS = new Map();

function clearMocks() {
    MOCK_FS.clear();
    vi.restoreAllMocks();
}

vi.mock('fs', () => ({
    default: {
        existsSync: vi.fn((p) => MOCK_FS.has(p)),
        readFileSync: vi.fn((p) => {
            const content = MOCK_FS.get(p);
            if (content === undefined) {
                throw new Error(`ENOENT: no such file or directory, open '${p}'`);
            }
            return typeof content === 'string' ? content : JSON.stringify(content);
        }),
        readdirSync: vi.fn((dirPath) => {
            const entries = MOCK_FS.get(dirPath);
            if (entries === undefined) {
                throw new Error('ENOENT: no such file or directory');
            }
            return (Array.isArray(entries) ? entries : [])
                .map(name => ({ name, isFile: () => String(name).endsWith('.json') }));
        }),
    },
}));

vi.mock('../utils/campaignPaths.js', () => ({
    campaignMapsDir: vi.fn((campaign) => `/mock/campaigns/${campaign}/maps`),
}));

function createTestApp() {
    const app = express();
    app.use(express.json());
    app.use(campaignsAtlas);
    return app;
}

const MAPS_DIR = '/mock/campaigns/test-campaign/maps';
const ROUTE = '/api/campaigns/test-campaign/map-bindings';

const get = (host) => request(createTestApp()).get(ROUTE).set('Host', host);

describe('campaigns-atlas — GET /api/campaigns/:campaign/map-bindings (P3-01)', () => {
    afterEach(clearMocks);

    it('refuses a non-localhost reader with the canonical GM-only 403 — before touching fs', async () => {
        MOCK_FS.set(MAPS_DIR, ['poi-showcase.json']);
        MOCK_FS.set(`${MAPS_DIR}/poi-showcase.json`, { pois: [{ id: 'p1', questIds: ['q1'] }] });
        const existsSpy = vi.spyOn(fs, 'existsSync');
        const res = await get('10.0.0.5');
        expect(res.status).toBe(403);
        expect(res.body.error).toBe('Access denied: GM-only feature');
        expect(existsSpy).not.toHaveBeenCalled();
    });

    it('projects only bound rows, presence-strict, for both POI and building containers', async () => {
        MOCK_FS.set(MAPS_DIR, ['hex-map.json', 'town.json']);
        MOCK_FS.set(`${MAPS_DIR}/hex-map.json`, {
            displayName: 'The Living Realm',
            pois: [
                // Bound: single-string binding + a list binding.
                { id: 'p1', label: 'Thornhold', type: 'city', col: 5, row: 1, settlementId: 'Ironhaven', questIds: ['q1', 'q2'] },
                // Unbound: identity fields only — the canonical unbound shape.
                { id: 'p2', label: 'Wanderer\'s Rest', type: 'camp', col: 0, row: 1 },
                // Unbound by the client truthy law: an EMPTY list is the
                // canonical unbound shape (poiStory.hasAnyBinding) — the fold
                // and buildPoiStory must agree on the bound-row set.
                { id: 'p3', label: 'Empty Binds', type: 'camp', questIds: [], npcIds: [] },
            ],
        });
        MOCK_FS.set(`${MAPS_DIR}/town.json`, {
            // No displayName — the file stem is the display name.
            buildings: [
                { id: 'b1', name: 'Smithy', type: 'workshop', x: 1, y: 1, w: 2, h: 2, dungeonId: 'Undermountain' },
                { id: 'b2', name: 'Granary', type: 'store', x: 4, y: 4, w: 1, h: 1 },
            ],
        });

        const res = await get('localhost');
        expect(res.status).toBe(200);
        expect(res.body.maps).toEqual([
            {
                name: 'The Living Realm',
                fileName: 'hex-map.json',
                rows: [
                    { id: 'p1', kind: 'poi', label: 'Thornhold', type: 'city', settlementId: 'Ironhaven', questIds: ['q1', 'q2'] },
                ],
            },
            {
                name: 'town',
                fileName: 'town.json',
                rows: [
                    { id: 'b1', kind: 'building', name: 'Smithy', type: 'workshop', dungeonId: 'Undermountain' },
                ],
            },
        ]);
    });

    it('omits maps with zero bound rows and a campaign with no maps directory reads { maps: [] }', async () => {
        MOCK_FS.set(MAPS_DIR, ['empty-map.json']);
        MOCK_FS.set(`${MAPS_DIR}/empty-map.json`, { displayName: 'Blank', pois: [], buildings: [] });
        const res = await get('localhost');
        expect(res.body.maps).toEqual([]);

        clearMocks();
        const res2 = await get('localhost');
        expect(res2.status).toBe(200);
        expect(res2.body.maps).toEqual([]);
    });

    it('logs loudly and skips an unreadable document — one corrupt file never blanks the graph', async () => {
        MOCK_FS.set(MAPS_DIR, ['good.json', 'corrupt.json']);
        MOCK_FS.set(`${MAPS_DIR}/good.json`, { pois: [{ id: 'p1', npcIds: ['Marta'] }] });
        MOCK_FS.set(`${MAPS_DIR}/corrupt.json`, '{not json');
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        const res = await get('localhost');
        expect(res.status).toBe(200);
        expect(res.body.maps).toHaveLength(1);
        expect(res.body.maps[0].name).toBe('good');
        expect(errorSpy).toHaveBeenCalled();
    });

    it('rides draft maps for the GM — the draft-invisibility law polices non-GM readers, and this gate is GM-only', async () => {
        MOCK_FS.set(MAPS_DIR, ['draft-map.json']);
        MOCK_FS.set(`${MAPS_DIR}/draft-map.json`, {
            draft: true,
            displayName: 'Draft Depths',
            pois: [{ id: 'p1', encounterId: 'Ambush 1' }],
        });
        const res = await get('localhost');
        expect(res.body.maps).toEqual([
            { name: 'Draft Depths', fileName: 'draft-map.json', rows: [{ id: 'p1', kind: 'poi', encounterId: 'Ambush 1' }] },
        ]);
    });
});
