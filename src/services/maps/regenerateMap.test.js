// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Regenerate-from-stamped-opts service (VG backlog 2026-11-12): the stamped
// generationOpts must reach the correct CLIENT generator VERBATIM (Room Adjacent →
// generateAdjacentDungeon, BSP → generateDungeon, Terrain → generateHexTerrain), and
// NO sibling generator may run. The PUT must land on the SAME doc preserving every
// identity field (name, displayName, createdAt, description, players, generationOpts,
// seed) plus view state, while replacing only the mode's generated layout fields —
// `placedItems` merged BY ID (generator-authored entries replaced, foreign GM tokens
// preserved — the "tokens stay" confirm-copy law, bug-map-regenerate-wrecks-placed-
// tokens 2026-11-23), the stored doc never mutated, and exactly ONE campaign-log
// audit row names the map on success (none on a failed GET/PUT). The generators are
// mocked here — seeded byte-determinism of the real trio is engine law (rng.js),
// proven live. The UI faces (row button, tooltip, confirm dialog) are pinned in
// src/components/maps-manager/MapsManager.regenerate.test.jsx.

import { describe, it, expect, vi, beforeEach } from 'vitest';

// vi.hoisted: the vi.mock factories below run during the import phase (before
// module-body consts), so the shared generator-output builder lives here.
const { dungeonOutput } = vi.hoisted(() => {
    const dungeonOutput = (mode) => ({
        name: 'Squelching Cave',
        description: 'A dank generated den.',
        gridSize: 20,
        seed: 42,
        walls: ['0,0', '1,0'],
        placedItems: [{ id: 'door-1', gridX: 3, gridY: 4, type: 'door' }],
        players: [],
        zoom: 1,
        panX: 0,
        panY: 0,
        ...(mode === 'adjacent' ? { generationMode: 'adjacent' } : {}),
    });
    return { dungeonOutput };
});

vi.mock('./dungeonGenerator.js', () => ({
    generateDungeon: vi.fn(() => dungeonOutput('bsp')),
    generateAdjacentDungeon: vi.fn(() => dungeonOutput('adjacent')),
}));

vi.mock('./hexTerrainGenerator.js', () => ({
    generateHexTerrain: vi.fn(() => ({
        terrain: { '0,0': 'grass', '1,1': 'water' },
        rivers: ['1,1', '2,1'],
        seed: 7,
    })),
}));

// The settlement generator's sync core + cache seams (settlement-maps Phase
// 6): the dispatch reads the PRIMED cache, and regenerateMapDocument primes
// it — both mocked here so the lane's replace/keep law is pinned without the
// real walk or a fetch.
const { settlementOutput, settlementShopNames } = vi.hoisted(() => {
    const settlementOutput = {
        roads: [{ id: 'r-new', cells: ['1,1', '2,1'], width: 2, surface: 'cobble' }],
        buildings: [{
            id: 'b-new', type: 'inn', name: 'The New Tankard', x: 5, y: 5, w: 4, h: 3,
            rotation: 0, autoFacing: true, visible: true, linkedMap: null,
        }],
        seed: 99,
        generationOpts: { mode: 'settlement', seed: 99, sizeClass: 'village', gridSize: 40 },
    };
    return { settlementOutput, settlementShopNames: { inn: ['The New Tankard'] } };
});

vi.mock('./settlementMapGenerator.js', () => ({
    generateSettlementMapSync: vi.fn(() => settlementOutput),
    primeSettlementShopNames: vi.fn(() => Promise.resolve(settlementShopNames)),
    getCachedSettlementShopNames: vi.fn(() => settlementShopNames),
}));

vi.mock('./mapsService.js', () => ({
    loadMapData: vi.fn(),
    saveMapData: vi.fn(),
}));

vi.mock('../ui/logService.js', () => ({
    addEntry: vi.fn(),
}));

import * as mapsService from './mapsService.js';
import { addEntry } from '../ui/logService.js';
import { generateDungeon, generateAdjacentDungeon } from './dungeonGenerator.js';
import { generateHexTerrain } from './hexTerrainGenerator.js';
import { primeSettlementShopNames } from './settlementMapGenerator.js';
import { describeGenerationOpts, regenerateMapDocument } from './regenerateMap.js';

const CAMPAIGN = 'test-campaign';
const ADJACENT_OPTS = {
    mode: 'adjacent',
    roomSize: 'standard',
    gridSize: 20,
    seed: 42,
    roomCount: 8,
    corridorLength: 'compact',
    layoutStyle: 'balanced',
    minRoom: 4,
    maxRoom: 9,
};
const BSP_OPTS = { mode: 'bsp', gridSize: 30, density: 0.5, seed: 42 };
const TERRAIN_OPTS = { mode: 'terrain', gridSize: 30, seed: 7 };

// Mode → the mocked generator it must dispatch to (mirrors GENERATORS in the source).
const GENERATOR_MOCKS = {
    adjacent: generateAdjacentDungeon,
    bsp: generateDungeon,
    terrain: generateHexTerrain,
};

const storedDoc = (overrides) => ({
    displayName: 'Gen Cave',
    name: 'gen-cave',
    type: 'indoor',
    gridSize: 20,
    walls: ['9,9'],
    placedItems: [],
    paintCells: [],
    items: [],
    players: [{ id: 'elderpaladin', name: 'ElderPaladin', gridX: 2, gridY: 2 }],
    fog: [],
    generationMode: 'adjacent',
    description: 'Authored blurb',
    seed: 42,
    generationOpts: ADJACENT_OPTS,
    createdAt: '2026-11-12T00:00:00.000Z',
    zoom: 1.5,
    panX: 10,
    panY: 20,
    ...overrides,
});

const storedOutdoorDoc = () => ({
    displayName: 'Gen Field',
    name: 'gen-field',
    type: 'outdoor',
    gridSize: 30,
    terrain: { '0,0': 'forest' },
    rivers: ['old'],
    pois: [{ id: 'poi-1', label: 'Ruins' }],
    seed: 7,
    generationOpts: TERRAIN_OPTS,
    partyPosition: { q: 30, r: 15 },
    zoom: 1,
    panX: 0,
    panY: 0,
    createdAt: '2026-11-12T00:00:00.000Z',
});

beforeEach(() => {
    vi.resetAllMocks();
    mapsService.saveMapData.mockResolvedValue({ message: 'Map saved successfully' });
    addEntry.mockResolvedValue({});
});

describe('regenerateMapDocument — generator dispatch with stamped opts verbatim', () => {
    it.each([
        ['adjacent', ADJACENT_OPTS, () => storedDoc()],
        ['bsp', BSP_OPTS, () => storedDoc({ generationOpts: BSP_OPTS })],
        ['terrain', TERRAIN_OPTS, storedOutdoorDoc],
    ])('%s stamp re-runs its generator with the whole stamped object, verbatim', async (mode, opts, makeDoc) => {
        mapsService.loadMapData.mockResolvedValue(makeDoc());
        await regenerateMapDocument(CAMPAIGN, 'gen-map.json', opts);

        expect(GENERATOR_MOCKS[mode]).toHaveBeenCalledTimes(1);
        expect(GENERATOR_MOCKS[mode]).toHaveBeenCalledWith(opts);
        // No sibling generator may run for a stamped mode.
        for (const [otherMode, fn] of Object.entries(GENERATOR_MOCKS)) {
            if (otherMode !== mode) expect(fn).not.toHaveBeenCalled();
        }
    });

    it('unknown mode fails loudly with zero writes and zero log rows', async () => {
        mapsService.loadMapData.mockResolvedValue(storedDoc());
        await expect(
            regenerateMapDocument(CAMPAIGN, 'gen-cave.json', { mode: 'vortex', gridSize: 20, seed: 1 }),
        ).rejects.toThrow('unknown generation mode');
        expect(mapsService.saveMapData).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
    });
});

describe('regenerateMapDocument — settlement mode (settlement-maps Phase 6)', () => {
    const SETTLEMENT_OPTS = { mode: 'settlement', gridSize: 40, seed: 42, sizeClass: 'village' };

    const storedTown = () => ({
        displayName: 'Ironhaven Town',
        name: 'ironhaven-town',
        type: 'settlement',
        gridSize: 40,
        feetPerCell: 10,
        settlementId: 'Ironhaven',
        roads: [{ id: 'r-old', cells: ['9,9', '10,9'], width: 1, surface: 'dirt' }],
        buildings: [{
            id: 'b-old', type: 'bakery', name: 'Old Bakery', x: 12, y: 12, w: 2, h: 2,
            rotation: 0, autoFacing: true, visible: true, linkedMap: null,
        }],
        players: [{ id: 'p1', name: 'AasimarTest', gridX: 3, gridY: 3 }],
        placedItems: [{ id: 'gm-token', type: 'npc', name: 'Gatekeeper', gridX: 4, gridY: 4, visible: true }],
        description: 'Authored blurb',
        seed: 42,
        generationOpts: SETTLEMENT_OPTS,
    });

    it('primes the shop-names cache, replaces roads/buildings, keeps tokens + identity', async () => {
        const doc = storedTown();
        mapsService.loadMapData.mockResolvedValue(doc);
        await regenerateMapDocument(CAMPAIGN, 'ironhaven-town.json', SETTLEMENT_OPTS);

        expect(primeSettlementShopNames).toHaveBeenCalledTimes(1);
        expect(mapsService.saveMapData).toHaveBeenCalledTimes(1);
        const [, , body] = mapsService.saveMapData.mock.calls[0];
        // The layout fields the stamp owns are replaced…
        expect(body.roads).toEqual(settlementOutput.roads);
        expect(body.buildings).toEqual(settlementOutput.buildings);
        // …and everything else is identity or the GM's tokens: players[] and
        // placedItems[] ride the town untouched, the 1:1 link + scale + blurb
        // survive, and the stamp itself never re-writes.
        expect(body.players).toEqual(doc.players);
        expect(body.placedItems).toEqual(doc.placedItems);
        expect(body.settlementId).toBe('Ironhaven');
        expect(body.feetPerCell).toBe(10);
        expect(body.description).toBe('Authored blurb');
        expect(body.generationOpts).toEqual(SETTLEMENT_OPTS);
        expect(addEntry).toHaveBeenCalledTimes(1);
    });

});

describe('regenerateMapDocument — PUT preserves identity, replaces layout', () => {
    it('PUTs onto the SAME doc keeping every identity field', async () => {
        const doc = storedDoc();
        mapsService.loadMapData.mockResolvedValue(doc);
        await regenerateMapDocument(CAMPAIGN, 'gen-cave.json', ADJACENT_OPTS);

        expect(mapsService.saveMapData).toHaveBeenCalledTimes(1);
        const [campaign, fileName, body] = mapsService.saveMapData.mock.calls[0];
        expect(campaign).toBe(CAMPAIGN);
        expect(fileName).toBe('gen-cave.json');
        // Identity fields survive verbatim…
        expect(body.name).toBe('gen-cave');
        expect(body.displayName).toBe('Gen Cave');
        expect(body.createdAt).toBe(doc.createdAt);
        expect(body.description).toBe('Authored blurb');
        expect(body.players).toEqual(doc.players);
        expect(body.generationOpts).toEqual(ADJACENT_OPTS);
        expect(body.seed).toBe(42);
        // …view state too (the generator's reset-to-defaults values must NOT leak).
        expect(body.zoom).toBe(1.5);
        expect(body.panX).toBe(10);
        expect(body.panY).toBe(20);
        // Generated layout fields are replaced by fresh generator output.
        expect(body.walls).toEqual(['0,0', '1,0']);
        expect(body.placedItems).toEqual(dungeonOutput('adjacent').placedItems);
        expect(body.generationMode).toBe('adjacent');
        // The generator's flavor name/description never overwrite the authored ones.
        expect(body.name).not.toBe('Squelching Cave');
        expect(body.description).not.toBe('A dank generated den.');
    });

    it('honours the “tokens stay” promise: foreign placedItems tokens survive, generator-authored entries are replaced, stored doc never mutated', async () => {
        // bug-map-regenerate-wrecks-placed-tokens (2026-11-23): the confirm copy says
        // "Names, description and tokens stay" and placedItems is the GM token layer
        // (Quick-Spawn stamps quick-spawn-*, hand-drops take guid ids). Replace only
        // entries whose id the fresh roll authors; preserve every foreign entry.
        const doc = storedDoc({
            generationOpts: BSP_OPTS,
            placedItems: [
                { id: 'door-1', gridX: 9, gridY: 9, type: 'door' }, // hand-MOVED generator prop
                { id: 'chair-2-0', gridX: 1, gridY: 1, type: 'chair' }, // id the new roll never authors
                { id: 'quick-spawn-goblin-5-4', type: 'npc', name: 'Goblin', gridX: 5, gridY: 4, visible: true },
                { id: 'zzz-token-1', type: 'npc', name: 'ZZZ Carrier', gridX: 3, gridY: 3, visible: true },
            ],
        });
        mapsService.loadMapData.mockResolvedValue(doc);
        await regenerateMapDocument(CAMPAIGN, 'gen-cave.json', BSP_OPTS);

        const [, , body] = mapsService.saveMapData.mock.calls[0];
        // Fresh generator output leads the array…
        expect(body.placedItems[0]).toEqual(dungeonOutput('bsp').placedItems[0]);
        // …and the same-id current entry is REPLACED by the generated one (the
        // hand-moved door reverts to the generated cell — "hand-edits are replaced").
        const doorRows = body.placedItems.filter(i => i.id === 'door-1');
        expect(doorRows).toHaveLength(1);
        expect(doorRows[0].gridX).toBe(3);
        // Foreign GM tokens survive VERBATIM, in current order after the generated set.
        expect(body.placedItems).toContainEqual({ id: 'chair-2-0', gridX: 1, gridY: 1, type: 'chair' });
        expect(body.placedItems).toContainEqual({ id: 'quick-spawn-goblin-5-4', type: 'npc', name: 'Goblin', gridX: 5, gridY: 4, visible: true });
        expect(body.placedItems).toContainEqual({ id: 'zzz-token-1', type: 'npc', name: 'ZZZ Carrier', gridX: 3, gridY: 3, visible: true });
        expect(body.placedItems).toHaveLength(4);
        // The players[] party token still survives (unchanged law, pinned alongside).
        expect(body.players).toEqual(doc.players);
        // The merge builds a fresh object/array — the stored doc is NEVER mutated
        // (a hand-moved door and the old walls must read back untouched).
        expect(doc.walls).toEqual(['9,9']);
        expect(doc.placedItems[0]).toEqual({ id: 'door-1', gridX: 9, gridY: 9, type: 'door' });
    });

    it('terrain PUT replaces terrain/rivers and keeps pois/partyPosition', async () => {
        mapsService.loadMapData.mockResolvedValue(storedOutdoorDoc());
        await regenerateMapDocument(CAMPAIGN, 'gen-field.json', TERRAIN_OPTS);

        const [, , body] = mapsService.saveMapData.mock.calls[0];
        expect(body.terrain).toEqual({ '0,0': 'grass', '1,1': 'water' });
        expect(body.rivers).toEqual(['1,1', '2,1']);
        expect(body.pois).toEqual([{ id: 'poi-1', label: 'Ruins' }]);
        expect(body.partyPosition).toEqual({ q: 30, r: 15 });
        expect(body.generationOpts).toEqual(TERRAIN_OPTS);
        expect(body.seed).toBe(7);
        expect('walls' in body).toBe(false);
    });

    it('a successful regenerate writes exactly ONE audit row naming the map', async () => {
        mapsService.loadMapData.mockResolvedValue(storedDoc());
        await regenerateMapDocument(CAMPAIGN, 'gen-cave.json', ADJACENT_OPTS);

        expect(addEntry).toHaveBeenCalledTimes(1);
        const [campaign, entry] = addEntry.mock.calls[0];
        expect(campaign).toBe(CAMPAIGN);
        expect(entry.type).toBe('map_regenerated');
        expect(entry.map).toBe('Gen Cave');
        expect(entry.mode).toBe('adjacent');
        expect(entry.seed).toBe(42);
        expect(entry.description).toContain('Gen Cave');
        expect(entry.description).toContain('Room Adjacent');
    });

    it('a failed doc read writes nothing (no PUT, no log row)', async () => {
        mapsService.loadMapData.mockRejectedValue(new Error('Failed to load map data'));
        await expect(
            regenerateMapDocument(CAMPAIGN, 'gen-cave.json', ADJACENT_OPTS),
        ).rejects.toThrow('Failed to load map data');
        expect(mapsService.saveMapData).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
    });

    it('a failed PUT writes no log row', async () => {
        mapsService.loadMapData.mockResolvedValue(storedDoc());
        mapsService.saveMapData.mockRejectedValue(new Error('Failed to save map data'));
        await expect(
            regenerateMapDocument(CAMPAIGN, 'gen-cave.json', ADJACENT_OPTS),
        ).rejects.toThrow('Failed to save map data');
        expect(addEntry).not.toHaveBeenCalled();
    });
});

describe('describeGenerationOpts — read-only tooltip copy', () => {
    // Each case pins the EXACT per-mode copy AND the 2026-11-24 QD ghost-knob law:
    // a stamp may still carry another mode's default (stamps written before the
    // assembly fix did); the copy must name ONLY knobs the stamped mode HAS, so
    // foreign keys are injected and must not change a single character.
    it.each([
        [
            'adjacent',
            ADJACENT_OPTS,
            { density: 0.5 },
            'Generated with: Mode: Room Adjacent · Seed: 42 · Grid size: 20 · '
            + 'Room size: Standard · Rooms: 8 · Room bounds: 4-9 · '
            + 'Corridors: Compact · Layout: Balanced',
        ],
        [
            'bsp',
            BSP_OPTS,
            { roomCount: 8, corridorLength: 'compact' },
            'Generated with: Mode: BSP Dungeon · Seed: 42 · Grid size: 30 · Density: 50%',
        ],
        [
            'terrain',
            TERRAIN_OPTS,
            { density: 0.5, roomSize: 'standard', roomCount: 8, minRoom: 4, maxRoom: 9, corridorLength: 'compact', layoutStyle: 'balanced' },
            'Generated with: Mode: Terrain · Seed: 7 · Grid size: 30',
        ],
        [
            'settlement',
            { mode: 'settlement', seed: 42, gridSize: 40, sizeClass: 'village' },
            { density: 0.5, roomSize: 'standard', roomCount: 8, corridorLength: 'compact' },
            'Generated with: Mode: Settlement · Seed: 42 · Grid size: 40 · Size: Village',
        ],
    ])('%s copy names only the stamped mode\'s knobs — foreign keys never leak', (_mode, plain, foreign, expected) => {
        expect(describeGenerationOpts(plain)).toBe(expected);
        expect(describeGenerationOpts({ ...plain, ...foreign })).toBe(expected);
    });

    it('absent stamp yields null (no stamp, no "Generated with:" line to render)', () => {
        expect(describeGenerationOpts(null)).toBeNull();
        expect(describeGenerationOpts(undefined)).toBeNull();
    });
});
