// @maintained-by-ai
// ─── Lane: whole-doc PUT unknown-top-level-field guard (owner ruling 2026-11-30) ─
// Hex map docs silently tolerated a nested `view:{zoom,panX,panY}` object the
// loader ignores (the real view law is FLAT top-level zoom/panX/panY — see
// src/services/maps/hexViewMath.js): a whole-doc PUT carrying only the nested
// shape 200-ed and persisted nothing useful. The PUT now 400s and NAMES every
// key outside MAP_DOC_TOP_LEVEL_KEYS, zero bytes written — no tolerated second
// input form (no-legacy doctrine). Mirrors maps.outdoor-put-editor-guard.test.js
// (mock-fs + localhostSupertest harness).
import express from 'express';
import fs from 'fs';
import { request } from '../test-utils/localhostSupertest.js';
import maps from './maps.js';

const mockFsState = { exists: new Set(), files: new Map() };
let publishedEvents = [];

vi.mock('fs', () => {
    const impl = {
        existsSync: vi.fn((p) => mockFsState.exists.has(p) || mockFsState.files.has(p)),
        mkdirSync: vi.fn((p) => { mockFsState.exists.add(p); }),
        writeFileSync: vi.fn((p, data) => { mockFsState.files.set(p, data); }),
        readFileSync: vi.fn((p) => {
            if (mockFsState.files.has(p)) return mockFsState.files.get(p);
            throw new Error('ENOENT');
        }),
        unlinkSync: vi.fn((p) => { mockFsState.files.delete(p); }),
    };
    return { default: impl, ...impl };
});

vi.mock('../utils/campaignPaths.js', () => ({
    campaignMapsDir: (name) => `/mock/campaigns/${name}/maps`,
    normalizeMapFile: (name) => (name.endsWith('.json') ? name : `${name}.json`),
}));

vi.mock('../utils/changeData.js', () => ({
    warnIfNewTopLevelKey: vi.fn(),
    publish: vi.fn((key, data, campaign) => { publishedEvents.push({ key, data, campaign }); }),
    activeMaps: new Map(),
    characterChangeData: new Map(),
    markDirty: vi.fn(),
}));

const FOREIGN_HOST = '192.168.0.224';
const MAPS_DIR = '/mock/campaigns/test-campaign/maps';
const HEX_FILE = `${MAPS_DIR}/north-reach.json`;
const INDOOR_FILE = `${MAPS_DIR}/test-map.json`;

// Stored outdoor document with the full legitimate key surface the hex lanes
// echo (fitVersion stamp + travel lane included) — a GET→PUT round-trip of
// these bytes must NEVER 400.
const STORED_HEX = {
    displayName: 'North Reach',
    name: 'north-reach',
    type: 'outdoor',
    gridSize: 8,
    miPerHex: 6,
    terrain: { '0,0': 'plains', '1,0': 'forest' },
    rivers: [],
    roads: [],
    pois: [{ id: 'poi-1', type: 'city', label: 'Village', col: 2, row: 2, visible: true }],
    zoom: 1.4,
    panX: -120.5,
    panY: 30,
    marchingOrder: ['AasimarTest'],
    partyPosition: { col: 8, row: 4 },
    // A canonical weather ROW (the whole-doc PUT's weather row-shape guard
    // refuses any non-row shape — the picker/roll write exactly this shape).
    weather: {
        condition: 'clear',
        label: 'Clear',
        icon: 'sun',
        moveCostMod: 1,
        budgetMod: 1,
        encounterMod: 0,
        description: 'Clear skies — no effect on travel',
    },
    travelState: null,
    fitVersion: 1,
    seed: 1234,
    generationOpts: { gridSize: 8 },
};

// Stored indoor document exercising the wide echo surface: the indoor editor
// PUTs the WHOLE GET doc back, so legacy-carried keys (rooms/items/paintCells/
// fog/parentHex) must ride the allowlist.
const STORED_INDOOR = {
    displayName: 'Test Map',
    name: 'test-map',
    type: 'indoor',
    gridSize: 20,
    walls: ['1,1', '2,2'],
    placedItems: [],
    paintCells: [],
    items: [],
    players: [{ id: 'herow', name: 'HeroW', gridX: 3, gridY: 4 }],
    fog: [],
    revealed: ['5,5', '5,6'],
    rooms: [{ name: 'Entry', x: 0, y: 0, w: 5, h: 5 }],
    parentHex: { col: 2, row: 3 },
    parentTerrain: 'forest',
    bgFill: '#222',
    description: 'A test dungeon.',
    seed: 77,
    generationMode: 'adjacent',
    zoom: 1,
    panX: 0,
    panY: 0,
};

function createTestApp() {
    const app = express();
    app.use(express.json());
    app.use(maps);
    return app;
}

const putHex = (body, host = 'localhost') =>
    request(createTestApp())
        .put('/api/campaigns/test-campaign/maps/north-reach')
        .set('Host', host)
        .send(body);

const putIndoor = (body, host = 'localhost') =>
    request(createTestApp())
        .put('/api/campaigns/test-campaign/maps/test-map')
        .set('Host', host)
        .send(body);

beforeEach(() => {
    mockFsState.exists.clear();
    mockFsState.files.clear();
    publishedEvents = [];
    vi.clearAllMocks();
    mockFsState.exists.add(MAPS_DIR);
    mockFsState.files.set(HEX_FILE, JSON.stringify(STORED_HEX));
    mockFsState.files.set(INDOOR_FILE, JSON.stringify(STORED_INDOOR));
});

describe('maps whole-doc PUT — unknown top-level field guard', () => {
    describe('nested-view foot-gun (the filed case)', () => {
        it('400s a full-doc body carrying nested view alongside the flat fields, naming "view", zero bytes written', async () => {
            const res = await putHex({ ...STORED_HEX, view: { zoom: 2, panX: 10, panY: 20 } });

            expect(res.status).toBe(400);
            expect(res.body.error).toContain('"view"');
            expect(fs.writeFileSync).not.toHaveBeenCalled();
            expect(publishedEvents).toHaveLength(0);
            expect(JSON.parse(mockFsState.files.get(HEX_FILE))).toEqual(STORED_HEX);
        });

        it('400s a body carrying ONLY the nested view shape, naming "view"', async () => {
            const res = await putHex({ view: { zoom: 2, panX: 10, panY: 20 } });

            expect(res.status).toBe(400);
            expect(res.body.error).toContain('"view"');
            expect(res.body.error).toContain('unknown map field(s)');
            expect(fs.writeFileSync).not.toHaveBeenCalled();
            expect(JSON.parse(mockFsState.files.get(HEX_FILE))).toEqual(STORED_HEX);
        });

        it('400 message explains the FLAT view law in plain English', async () => {
            const res = await putHex({ ...STORED_HEX, view: { zoom: 2 } });
            expect(res.body.error).toContain('never a nested "view" object');
            expect(res.body.error).toContain('"zoom"/"panX"/"panY"');
        });
    });

    describe('any other unknown top-level key', () => {
        it('400s naming EVERY offender in one refusal', async () => {
            const res = await putHex({ ...STORED_HEX, foo: 1, bar: 2 });

            expect(res.status).toBe(400);
            expect(res.body.error).toContain('"foo"');
            expect(res.body.error).toContain('"bar"');
            expect(fs.writeFileSync).not.toHaveBeenCalled();
            expect(JSON.parse(mockFsState.files.get(HEX_FILE))).toEqual(STORED_HEX);
        });

        it('runs on the visitor narrow lane too (GM and visitor alike)', async () => {
            const res = await putHex(
                { ...STORED_HEX, panX: -80, viewport: { x: 1 } },
                FOREIGN_HOST
            );

            expect(res.status).toBe(400);
            expect(res.body.error).toContain('"viewport"');
            expect(fs.writeFileSync).not.toHaveBeenCalled();
        });

        it('refuses on the indoor lane too', async () => {
            const res = await putIndoor({ ...STORED_INDOOR, camera: { z: 3 } });

            expect(res.status).toBe(400);
            expect(res.body.error).toContain('"camera"');
            expect(fs.writeFileSync).not.toHaveBeenCalled();
        });

        it('still 403s the editor-delta visitor BEFORE the shape 400 (authority gate byte-identical)', async () => {
            const res = await putHex(
                { ...STORED_HEX, terrain: { '0,0': 'swamp' }, bogus: true },
                FOREIGN_HOST
            );
            expect(res.status).toBe(403);
            expect(res.body.error).toBe('Access denied: GM-only feature');
            expect(fs.writeFileSync).not.toHaveBeenCalled();
        });
    });

    describe('zero regression — legitimate full-doc round-trips', () => {
        it('GET→PUT echo of the stored hex doc (every disk-carried key) 200s and persists', async () => {
            const res = await putHex({ ...STORED_HEX, panX: -200 });

            expect(res.status).toBe(200);
            const saved = JSON.parse(mockFsState.files.get(HEX_FILE));
            expect(saved.panX).toBe(-200);
            expect(saved.fitVersion).toBe(1);
            expect(saved.travelState).toBeNull();
        });

        it('GET→PUT echo of the stored indoor doc (rooms/items/fog/parentHex/revealed) 200s and persists', async () => {
            const res = await putIndoor({ ...STORED_INDOOR, gridSize: 24 });

            expect(res.status).toBe(200);
            const saved = JSON.parse(mockFsState.files.get(INDOOR_FILE));
            expect(saved.gridSize).toBe(24);
            expect(saved.rooms).toEqual(STORED_INDOOR.rooms);
        });

        it('the hex buildHexEnvelope shape (no name key, undefined-dropped) 200s', async () => {
            const res = await putHex({
                type: 'outdoor',
                displayName: 'North Reach',
                gridSize: 8,
                miPerHex: 6,
                terrain: STORED_HEX.terrain,
                rivers: [],
                roads: [],
                pois: STORED_HEX.pois,
                zoom: 1.4,
                panX: -120.5,
                panY: 30,
                marchingOrder: STORED_HEX.marchingOrder,
                partyPosition: { col: 9, row: 4 },
                weather: STORED_HEX.weather,
                travelState: null,
                seed: 1234,
                generationOpts: STORED_HEX.generationOpts,
                fitVersion: 1,
            });
            expect(res.status).toBe(200);
            expect(JSON.parse(mockFsState.files.get(HEX_FILE)).partyPosition).toEqual({ col: 9, row: 4 });
        });

        it('the visitor party-travel lane (partyPosition/travelState/marchingOrder/zoom/pan/weather) stays 200', async () => {
            const res = await putHex(
                {
                    ...STORED_HEX,
                    panX: -40,
                    partyPosition: { col: 9, row: 4 },
                    marchingOrder: [],
                    travelState: { travelMode: 'planning', path: ['9,4'] },
                    weather: {
                        condition: 'rain',
                        label: 'Rain',
                        icon: 'cloud-rain',
                        moveCostMod: 1.25,
                        budgetMod: 1,
                        encounterMod: 10,
                        description: 'Heavy rain — terrain costs +25%',
                    },
                },
                FOREIGN_HOST
            );
            expect(res.status).toBe(200);
            expect(JSON.parse(mockFsState.files.get(HEX_FILE)).panX).toBe(-40);
        });
    });

    // bug-veil-toggles-poison-map-doc-save-lane: the indoor toolbar's Torchlight
    // and Last Seen presses spread `lighting`/`lastKnownMode` into mapData by
    // design (Map.jsx — "the GM press rides the ~1s autosave"), but the two
    // document flags never joined MAP_DOC_TOP_LEVEL_KEYS, so every save from a
    // mounted board 400-ed until reload. The flags are legitimate top-level
    // document fields: the PUT must accept, persist and echo them.
    describe('veil-toggle document flags (lighting / lastKnownMode)', () => {
        it('PUT carrying both flags 200s, persists them, and echoes them on the map-data frame', async () => {
            const res = await putIndoor({ ...STORED_INDOOR, lighting: true, lastKnownMode: true });

            expect(res.status).toBe(200);
            const saved = JSON.parse(mockFsState.files.get(INDOOR_FILE));
            expect(saved.lighting).toBe(true);
            expect(saved.lastKnownMode).toBe(true);
            expect(publishedEvents).toHaveLength(1);
            expect(publishedEvents[0].key).toBe('map-data-test-campaign-test-map');
            expect(publishedEvents[0].data.lighting).toBe(true);
            expect(publishedEvents[0].data.lastKnownMode).toBe(true);
        });

        it('GET→PUT echo of a stored doc carrying the flags (toggle OFF writes false, key survives)', async () => {
            mockFsState.files.set(INDOOR_FILE, JSON.stringify({ ...STORED_INDOOR, lighting: true, lastKnownMode: true }));
            const res = await putIndoor({ ...STORED_INDOOR, lighting: false, lastKnownMode: false });

            expect(res.status).toBe(200);
            const saved = JSON.parse(mockFsState.files.get(INDOOR_FILE));
            expect(saved.lighting).toBe(false);
            expect(saved.lastKnownMode).toBe(false);
        });

        it('a plain token-drag save on a doc already carrying the flags 200s (no poisoned lane)', async () => {
            mockFsState.files.set(INDOOR_FILE, JSON.stringify({ ...STORED_INDOOR, lighting: true }));
            const res = await putIndoor({
                ...STORED_INDOOR,
                lighting: true,
                players: [{ id: 'herow', name: 'HeroW', gridX: 9, gridY: 9 }],
            });

            expect(res.status).toBe(200);
            const saved = JSON.parse(mockFsState.files.get(INDOOR_FILE));
            expect(saved.players[0]).toMatchObject({ gridX: 9, gridY: 9 });
        });
    });

    // Wall-style toggle (owner decision 2026-12-26): the toolbar's Built/Cavern
    // picker spreads `wallStyle` into mapData (Map.jsx — same autosave lane as
    // floorStyle), so the PUT must accept, persist and echo it. The VALUE set
    // is guarded client-side (config/wallStyles.js — same division as
    // floorStyle); the server lane only whitelists the key.
    describe('wall-style document field (wallStyle)', () => {
        it('PUT carrying wallStyle 200s, persists it, and echoes it on the map-data frame', async () => {
            const res = await putIndoor({ ...STORED_INDOOR, wallStyle: 'cavern' });

            expect(res.status).toBe(200);
            const saved = JSON.parse(mockFsState.files.get(INDOOR_FILE));
            expect(saved.wallStyle).toBe('cavern');
            expect(publishedEvents).toHaveLength(1);
            expect(publishedEvents[0].key).toBe('map-data-test-campaign-test-map');
            expect(publishedEvents[0].data.wallStyle).toBe('cavern');
        });

        it('GET→PUT echo of a stored doc carrying wallStyle (switch back to built writes "built", key survives)', async () => {
            mockFsState.files.set(INDOOR_FILE, JSON.stringify({ ...STORED_INDOOR, wallStyle: 'cavern' }));
            const res = await putIndoor({ ...STORED_INDOOR, wallStyle: 'built' });

            expect(res.status).toBe(200);
            const saved = JSON.parse(mockFsState.files.get(INDOOR_FILE));
            expect(saved.wallStyle).toBe('built');
        });

        it('a doc without the key is untouched by a plain save (absence stays the canonical default)', async () => {
            const res = await putIndoor({ ...STORED_INDOOR });

            expect(res.status).toBe(200);
            const saved = JSON.parse(mockFsState.files.get(INDOOR_FILE));
            expect(saved.wallStyle).toBeUndefined();
        });
    });
});
