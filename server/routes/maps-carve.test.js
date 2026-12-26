// @maintained-by-ai
// ─── Lane: world-atlas carve (plan .opencode/plans/faerun-world-map.md) ──────
// POST /maps/carve slices a named preset or custom {col, row, rows} window out of
// the server-side Faerûn atlas into a NORMAL campaign outdoor map document.
// These cases pin the slice math (0-based re-keying, road stubs dropped), the
// window guards (rows range, atlas bounds, preset table), the GM-only gate and
// the list publish — a carved section must be indistinguishable from a
// hand-made outdoor map to every downstream lane.
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';
import { request } from '../test-utils/localhostSupertest.js';
import maps, { carveAtlasWindow } from './maps.js';

const mockFsState = { exists: new Set(), files: new Map() };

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
        copyFileSync: vi.fn(),
    };
    return { default: impl, ...impl };
});

vi.mock('../utils/campaignPaths.js', () => ({
    campaignMapsDir: (name) => `/mock/campaigns/${name}/maps`,
    normalizeMapFile: (name) => (name.endsWith('.json') ? name : `${name}.json`),
}));

vi.mock('../utils/changeData.js', () => ({
    warnIfNewTopLevelKey: vi.fn(),
    publish: vi.fn(),
    activeMaps: new Map(),
    characterChangeData: new Map(),
    markDirty: vi.fn(),
}));

// Same resolve maps.js uses for its atlas dir (test file sits beside it —
// resolve from the DIRECTORY, not the file URL, or the filename eats a `..`).
const WORLD_MAPS_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public/data/world-maps');
const SECTIONS_FILE = path.join(WORLD_MAPS_DIR, 'faerun-sections.json');
const ATLAS_FILE = path.join(WORLD_MAPS_DIR, 'faerun-world.json');
const MAPS_DIR = '/mock/campaigns/test-campaign/maps';
const FOREIGN_HOST = '100.92.171.80';

// 20×20 atlas; the 'mini' preset window is col 2..5, row 3..7 (rows 5 → the
// square law gives cols 4).
const ATLAS = {
    type: 'worldAtlas',
    id: 'faerun',
    hexCols: 20,
    hexRows: 20,
    terrain: {
        '2,3': 'plains', '3,3': 'forest', '5,7': 'water', '12,3': 'mountains', '2,8': 'desert',
    },
    pois: [
        { id: 'waterdeep', type: 'city', label: 'Waterdeep', col: 2, row: 3, visible: true },
        { id: 'outside', type: 'city', label: 'Outside', col: 12, row: 3, visible: true },
        { id: 'below', type: 'town', label: 'Below', col: 2, row: 8, visible: true },
    ],
    roads: [
        { id: 'trade-way', hexes: ['2,3', '3,3', '4,3'] },
        { id: 'stub', hexes: ['12,3'] },
        { id: 'half-in', hexes: ['5,7', '12,7'] },
        { id: 'east', hexes: ['11,7', '12,7'] },
    ],
    rivers: ['2,3', '3,3', '12,3'],
};

const SECTIONS = {
    atlas: 'faerun-world',
    displayName: 'Faerûn',
    miPerHex: 6,
    hexCols: 20,
    hexRows: 20,
    sections: [
        { id: 'mini', name: 'Mini', displayName: 'Faerûn — Mini Section', col: 2, row: 3, rows: 5 },
    ],
};

function createTestApp() {
    const app = express();
    app.use(express.json());
    app.use(maps);
    return app;
}

function readMockFile(p) {
    const c = mockFsState.files.get(p);
    return JSON.parse(typeof c === 'string' ? c : JSON.stringify(c));
}

beforeEach(() => {
    mockFsState.exists.clear();
    mockFsState.files.clear();
    mockFsState.exists.add(MAPS_DIR);
    mockFsState.files.set(SECTIONS_FILE, JSON.stringify(SECTIONS));
    mockFsState.files.set(ATLAS_FILE, JSON.stringify(ATLAS));
    vi.clearAllMocks();
});

describe('maps POST /api/campaigns/:campaign/maps/carve', () => {
    it('carves a preset into a normal outdoor doc with 0-based re-keyed content', async () => {
        const res = await request(createTestApp())
            .post('/api/campaigns/test-campaign/maps/carve')
            .send({ preset: 'mini', name: 'Mini Section' });
        expect(res.status).toBe(201);
        expect(res.body.message).toBe('Map carved successfully');

        const doc = readMockFile(`${MAPS_DIR}/mini-section.json`);
        expect(doc.type).toBe('outdoor');
        // Atlas-derivation stamp (plan map-resize.md): a carved section sits
        // edge-to-edge on the shared atlas, so the resize lane refuses it.
        expect(doc.worldAtlas).toBe('faerun-world');
        expect(doc.gridSize).toBe(5);
        expect(doc.displayName).toBe('Faerûn — Mini Section');
        // The carved section keeps the atlas's published scale (the sections
        // doc's top-level miPerHex — 6 in this fixture and in the real one).
        expect(doc.miPerHex).toBe(6);
        // Window col 2..5 × row 3..7 (square law: rows 5 → cols 4) → local
        // 0..3 × 0..4, and the doc stores its column count.
        expect(doc.gridSize).toBe(5);
        expect(doc.hexCols).toBe(4);
        expect(doc.terrain).toEqual({ '0,0': 'plains', '1,0': 'forest', '3,4': 'water' });
        expect(doc.pois).toEqual([
            { id: 'waterdeep', type: 'city', label: 'Waterdeep', col: 0, row: 0, visible: true },
        ]);
        // The in-window road keeps its hexes re-keyed; the one-hex stub and the
        // roads leaving the window after one hex are both dropped.
        expect(doc.roads).toEqual([{ id: 'trade-way', hexes: ['0,0', '1,0', '2,0'] }]);
        expect(doc.rivers).toEqual(['0,0', '1,0']);
        expect(doc.partyPosition).toEqual({ col: 2, row: 2 });
        expect(fs.writeFileSync).toHaveBeenCalledTimes(1);
    });

    it('publishes the maps-list created event with the slug', async () => {
        const { publish } = await import('../utils/changeData.js');
        await request(createTestApp())
            .post('/api/campaigns/test-campaign/maps/carve')
            .send({ preset: 'mini', name: 'Mini Section' });
        expect(publish).toHaveBeenCalledWith(
            'maps-list-test-campaign',
            { action: 'created', map: { name: 'Mini Section', fileName: 'mini-section.json', slug: 'mini-section' } },
            'test-campaign',
        );
    });

    it('refuses an unknown preset with the available list', async () => {
        const res = await request(createTestApp())
            .post('/api/campaigns/test-campaign/maps/carve')
            .send({ preset: 'nope', name: 'X' });
        expect(res.status).toBe(400);
        expect(res.body.error).toContain('mini');
        expect(fs.writeFileSync).not.toHaveBeenCalled();
    });

    it('refuses a custom window outside the atlas bounds', async () => {
        const res = await request(createTestApp())
            .post('/api/campaigns/test-campaign/maps/carve')
            .send({ col: 18, row: 0, rows: 5, name: 'Out There' });
        expect(res.status).toBe(400);
        expect(res.body.error).toContain('falls outside the atlas');
    });

    it.each([[4], [151]])('refuses rows %i outside 5-150', async (rows) => {
        const res = await request(createTestApp())
            .post('/api/campaigns/test-campaign/maps/carve')
            .send({ col: 0, row: 0, rows, name: 'Bad Rows' });
        expect(res.status).toBe(400);
        expect(res.body.error).toContain('5-150');
    });

    it('refuses an ODD custom row — the 2-row lattice period shear law', async () => {
        const res = await request(createTestApp())
            .post('/api/campaigns/test-campaign/maps/carve')
            .send({ col: 0, row: 13, rows: 50, name: 'Odd Row' });
        expect(res.status).toBe(400);
        expect(res.body.error).toContain('EVEN row');
        expect(res.body.error).toContain('2-row period');
        expect(fs.writeFileSync).not.toHaveBeenCalled();
    });

    it('refuses a non-integer custom window', async () => {
        const res = await request(createTestApp())
            .post('/api/campaigns/test-campaign/maps/carve')
            .send({ col: 0, row: 0, rows: 5.5, name: 'Fractional' });
        expect(res.status).toBe(400);
        expect(res.body.error).toContain('integer');
    });

    it('refuses a duplicate name without writing', async () => {
        mockFsState.exists.add(`${MAPS_DIR}/mini-section.json`);
        const res = await request(createTestApp())
            .post('/api/campaigns/test-campaign/maps/carve')
            .send({ preset: 'mini', name: 'Mini Section' });
        expect(res.status).toBe(400);
        expect(res.body.error).toBe('A map with that name already exists');
    });

    it('rejects a network client with 403 and writes nothing', async () => {
        const res = await request(createTestApp())
            .post('/api/campaigns/test-campaign/maps/carve')
            .set('Host', FOREIGN_HOST)
            .send({ preset: 'mini', name: 'Mini Section' });
        expect(res.status).toBe(403);
        expect(fs.writeFileSync).not.toHaveBeenCalled();
    });
});

describe('GET /api/world-maps', () => {
    it('lists the published atlas metadata and presets', async () => {
        const res = await request(createTestApp()).get('/api/world-maps');
        expect(res.status).toBe(200);
        expect(res.body.atlases).toHaveLength(1);
        expect(res.body.atlases[0].atlas).toBe('faerun-world');
        expect(res.body.atlases[0].sections[0].id).toBe('mini');
    });
});

// ─── The overview refresh lane ───────────────────────────────────────────────
// Sections are re-carved from the atlas; the whole-world overview is a COPY that
// goes stale when the atlas is re-generated, so it has its own lane. The law it
// pins: the atlas's geography always wins, the campaign's own state always
// survives.
describe('maps POST /api/campaigns/:campaign/maps/world-map', () => {
    const OVERVIEW_FILE = path.join(WORLD_MAPS_DIR, 'faerun-overview.json');
    const CAMPAIGN_OVERVIEW = `${MAPS_DIR}/faerun-overview.json`;

    const CANONICAL = {
        displayName: 'Faerûn — World Map',
        name: 'faerun-overview',
        type: 'outdoor',
        miPerHex: 24,
        gridSize: 3,
        terrain: { '0,0': 'forest', '1,1': 'water' },
        hexCols: 5,
        pois: [{ id: 'waterdeep', type: 'city', label: 'Waterdeep', col: 1, row: 1, visible: true }],
        rivers: ['0,0', '1,0'],
        roads: [{ id: 'trade-way', hexes: ['0,0', '1,0'] }],
        zoom: 1,
        panX: 0,
        panY: 0,
        partyPosition: { col: 1, row: 1 },
    };

    beforeEach(() => {
        mockFsState.files.set(OVERVIEW_FILE, JSON.stringify(CANONICAL));
    });

    it('seeds a campaign that has no world map yet (verbatim + the resize-lock stamp), and publishes created', async () => {
        const { publish } = await import('../utils/changeData.js');
        const res = await request(createTestApp())
            .post('/api/campaigns/test-campaign/maps/world-map');
        expect(res.status).toBe(201);
        expect(res.body.message).toBe('World map added from the atlas');
        // The copy carries the canonical document PLUS the atlas-derivation
        // stamp (plan map-resize.md): the overview's grid edges sit on atlas
        // sections, so the resize lane refuses it.
        expect(readMockFile(CAMPAIGN_OVERVIEW)).toEqual({ ...CANONICAL, worldAtlas: 'faerun-world' });
        expect(publish).toHaveBeenCalledWith(
            'maps-list-test-campaign',
            { action: 'created', map: { name: 'Faerûn — World Map', fileName: 'faerun-overview.json', slug: 'faerun-overview' } },
            'test-campaign',
        );
    });

    it('replaces atlas-owned geography and keeps every campaign-authored key', async () => {
        mockFsState.files.set(CAMPAIGN_OVERVIEW, JSON.stringify({
            ...CANONICAL,
            displayName: 'My World Map',
            description: 'Where the party starts',
            gridSize: 9,
            // A stale scale the atlas owns: the refresh must re-state the
            // published 24 like it re-states the terrain (miPerHex rides
            // WORLD_OVERVIEW_GEOGRAPHY_KEYS, 2026-12-08 canonical-shape change).
            miPerHex: 6,
            terrain: { '0,0': 'desert' },
            pois: [],
            rivers: [],
            roads: [],
            zoom: 2.5,
            panX: 130,
            panY: -40,
            fitVersion: 1,
            partyPosition: { col: 7, row: 4 },
            weather: 'rain',
            travelState: { pace: 'Fast' },
            marchingOrder: ['AasimarTest', 'HexWarlock'],
        }));

        const res = await request(createTestApp())
            .post('/api/campaigns/test-campaign/maps/world-map');
        expect(res.status).toBe(200);
        expect(res.body.message).toBe('World map refreshed from the atlas');

        const doc = readMockFile(CAMPAIGN_OVERVIEW);
        // Geography: the stale copy's desert/empty layers are gone, the
        // published atlas content is in.
        expect(doc.gridSize).toBe(3);
        expect(doc.miPerHex).toBe(24);
        expect(doc.terrain).toEqual(CANONICAL.terrain);
        expect(doc.pois).toEqual(CANONICAL.pois);
        expect(doc.rivers).toEqual(CANONICAL.rivers);
        expect(doc.roads).toEqual(CANONICAL.roads);
        // Campaign state: all of it survives the refresh.
        expect(doc.displayName).toBe('My World Map');
        expect(doc.description).toBe('Where the party starts');
        expect(doc.zoom).toBe(2.5);
        expect(doc.panX).toBe(130);
        expect(doc.panY).toBe(-40);
        expect(doc.fitVersion).toBe(1);
        expect(doc.partyPosition).toEqual({ col: 7, row: 4 });
        expect(doc.weather).toBe('rain');
        expect(doc.travelState).toEqual({ pace: 'Fast' });
        expect(doc.marchingOrder).toEqual(['AasimarTest', 'HexWarlock']);
        // The resize-lock stamp self-heals onto a legacy unstamped copy (plan
        // map-resize.md): the refresh re-states it like it re-states the terrain.
        expect(doc.worldAtlas).toBe('faerun-world');
    });

    it('broadcasts the new document to a board already open on the world map', async () => {
        const { publish } = await import('../utils/changeData.js');
        await request(createTestApp()).post('/api/campaigns/test-campaign/maps/world-map');
        expect(publish).toHaveBeenCalledWith(
            'map-data-test-campaign-faerun-overview',
            expect.objectContaining({ terrain: CANONICAL.terrain }),
            'test-campaign',
        );
    });

    it('refuses plainly when no overview is published', async () => {
        mockFsState.files.delete(OVERVIEW_FILE);
        const res = await request(createTestApp())
            .post('/api/campaigns/test-campaign/maps/world-map');
        expect(res.status).toBe(404);
        expect(res.body.error).toContain('generate-faerun-world-map.mjs');
        expect(fs.writeFileSync).not.toHaveBeenCalled();
    });

    it('rejects a network client with 403 and writes nothing', async () => {
        const res = await request(createTestApp())
            .post('/api/campaigns/test-campaign/maps/world-map')
            .set('Host', FOREIGN_HOST);
        expect(res.status).toBe(403);
        expect(fs.writeFileSync).not.toHaveBeenCalled();
    });
});

describe('carveAtlasWindow (pure slice)', () => {
  // The 2-row-period shear law (owner bug report 2026-12-08): translating the
  // stored keys by an EVEN row shift is an exact lattice translation — stored
  // river/road chains stay contiguous; an ODD shift shears the local frame and
  // fragments them (the Icewind Dale carve at odd row 13 rendered one river as
  // 59 disconnected stubs). Pinned against the real published atlas so the law
  // can never regress silently.
  it('even-row slicing preserves chain continuity; odd-row slicing fragments (why the route refuses odd rows)', async () => {
    const fsReal = await vi.importActual('fs');
    // vitest cwd = repo root; the published atlas is a repo fixture.
    const atlas = JSON.parse(fsReal.readFileSync('public/data/world-maps/faerun-world.json', 'utf-8'));
    const { offsetNeighbors } = await import('../../src/services/maps/hexMapUtils.js');
    const chainCount = (rivers, hexCols, hexRows) => {
      const set = new Set(rivers);
      const visited = new Set();
      let chains = 0;
      for (const key of rivers) {
        if (visited.has(key)) continue;
        chains += 1;
        const stack = [key];
        visited.add(key);
        while (stack.length) {
          const cur = stack.pop();
          const [col, row] = cur.split(',').map(Number);
          for (const n of offsetNeighbors(col, row)) {
            if (n.col < 0 || n.col >= hexCols || n.row < 0 || n.row >= hexRows) continue;
            const nk = `${n.col},${n.row}`;
            if (set.has(nk) && !visited.has(nk)) { visited.add(nk); stack.push(nk); }
          }
        }
      }
      return chains;
    };
    const win = (row0) => carveAtlasWindow(atlas, { col: 101, row: row0, cols: 130, rows: 150 });
    const even = win(12);
    const odd = win(13);
    const evenChains = chainCount(even.rivers, 130, 150);
    const oddChains = chainCount(odd.rivers, 130, 150);
    // The source frame holds 4 chains in this window; even slicing keeps exactly
    // those 4, odd slicing shatters them.
    expect(evenChains).toBe(4);
    expect(oddChains).toBeGreaterThan(evenChains);
  });

    it('re-keys terrain, pois and rivers into the window and drops road stubs', () => {
        const sliced = carveAtlasWindow(ATLAS, { col: 2, row: 3, cols: 10, rows: 5 });
        expect(sliced.terrain).toEqual({ '0,0': 'plains', '1,0': 'forest', '3,4': 'water' });
        expect(sliced.rivers).toEqual(['0,0', '1,0']);
        expect(sliced.roads.map((r) => r.id)).toEqual(['trade-way']);
    });

    it('keeps a road that touches the window with ≥2 hexes, re-keyed', () => {
        const sliced = carveAtlasWindow(ATLAS, { col: 10, row: 5, cols: 10, rows: 5 });
        // 'east' runs (11,7)→(12,7): the window col 10..19 × row 5..9 keeps both.
        expect(sliced.roads).toEqual([{ id: 'east', hexes: ['1,2', '2,2'] }]);
    });
});

// ─── Published scale content (2026-12-08 miPerHex canonical-shape change) ────
// The seed hook (seedWorldOverviewMap) copies the master overview doc
// BYTE-IDENTICAL into every new campaign, and the refresh lane re-states its
// geography keys from the same file — so the master's stored miPerHex IS the
// seed/refresh scale stamp. The sections doc's top-level miPerHex is what the
// carve lane stamps onto carved sections. Both are published repo content;
// pinned here so a regeneration that drops the field fails the suite instead
// of shipping docs the legend cannot render.
describe('published world-map scale content (real files)', () => {
    it('the master overview doc carries the strategic 24 mi/hex scale', async () => {
        const fsReal = await vi.importActual('fs');
        const master = JSON.parse(fsReal.readFileSync('public/data/world-maps/faerun-overview.json', 'utf-8'));
        expect(master.name).toBe('faerun-overview');
        expect(master.miPerHex).toBe(24);
    });

    it('the sections doc publishes the atlas scale (6) and the overview entry (24)', async () => {
        const fsReal = await vi.importActual('fs');
        const sections = JSON.parse(fsReal.readFileSync('public/data/world-maps/faerun-sections.json', 'utf-8'));
        expect(sections.miPerHex).toBe(6);
        expect(sections.overview.name).toBe('faerun-overview');
        expect(sections.overview.miPerHex).toBe(24);
    });
});
