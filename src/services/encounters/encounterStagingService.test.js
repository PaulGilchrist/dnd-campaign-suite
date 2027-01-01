// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// Staging-map lane (backlog 2026-10-26 run E): accepted travel events reuse
// ONE map per campaign instead of spawning a per-event arena. This file owns
// create-once / reuse-wipe-and-reseed / cover-tier semantics. Routing
// (eventTitle ⇒ staging, manual ⇒ arena) is pinned in
// components/hex-map/hooks/useEncounterGeneration.test.js; the auto-encounter
// audit copy stays in autoEncounterService.test.js.
//
// Cover truth = rules/combat/coverService.js computeCover (REAL, not mocked):
// 1/2 = single-cell barrel/…/statue, 3/4 = two-cell altar/bed/bookshelf/table,
// FULL = closed door item on the ray interior. Randomization is rng-injected —
// no timers (npm run guard:no-timers).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as mapsService from '../maps/mapsService.js';
import { computeCover, COVER } from '../rules/combat/coverService.js';
import {
    STAGING_MAP_NAME,
    STAGING_MAP_SLUG,
    HALF_COVER_ITEM_TYPES,
    THREE_QUARTER_COVER_ITEM_TYPES,
    generateCoverLayout,
    stageEventEncounterMap,
} from './encounterStagingService.js';

vi.mock('../maps/mapsService.js', async () => {
    const actual = await vi.importActual('../maps/mapsService.js');
    return {
        ...actual,
        loadMaps: vi.fn(),
        createMap: vi.fn(),
        saveMapData: vi.fn(),
        activateMap: vi.fn(),
    };
});

const CN = 'test-campaign';
const BASELINE_MAPS = [
    { name: 'Battle Arena', fileName: 'battle-arena.json', type: 'indoor' },
    { name: 'Test Map', fileName: 'test-map.json', type: 'indoor' },
];
const STAGING_ROW = { name: STAGING_MAP_NAME, fileName: `${STAGING_MAP_SLUG}.json`, type: 'indoor' };

const TWO_CELL_TYPES = new Set(THREE_QUARTER_COVER_ITEM_TYPES);

function seededRandom(seed) {
    let state = seed >>> 0;
    return () => {
        state = (state * 1664525 + 1013904223) >>> 0;
        return state / 4294967296;
    };
}

const cellOf = (item) => `${item.gridX},${item.gridY}`;
const occupiedOf = (item) => {
    if (!TWO_CELL_TYPES.has(item.type)) return [cellOf(item)];
    const vertical = (item.rotation || 0) % 180 === 90;
    return [
        cellOf(item),
        vertical ? `${item.gridX},${item.gridY + 1}` : `${item.gridX + 1},${item.gridY}`,
    ];
};
const coverCells = (items) =>
    new Set(items.filter((i) => String(i.id).startsWith('stage-cover-')).flatMap(occupiedOf));

const eventArgs = (overrides = {}) => ({
    campaignName: CN,
    terrainType: 'forest',
    col: 11,
    row: 10,
    gridSize: 30,
    decorItems: [{ id: 'tree-0', type: 'tree', gridX: 4, gridY: 22, visible: true }],
    monsterItems: [{ id: 'enc-monster-0', type: 'npc', name: 'Wolf', gridX: 9, gridY: 15, visible: true }],
    players: [{ id: 'alice', name: 'Alice', gridX: 14, gridY: 14 }],
    bgFill: '#2D5E37',
    ...overrides,
});

beforeEach(() => {
    vi.clearAllMocks();
    mapsService.loadMaps.mockResolvedValue({ maps: BASELINE_MAPS });
    mapsService.createMap.mockResolvedValue({ message: 'Map created successfully' });
    mapsService.saveMapData.mockResolvedValue({ message: 'Map saved successfully' });
    mapsService.activateMap.mockResolvedValue({ message: 'Map activated successfully', activeMap: STAGING_MAP_SLUG });
});

describe('staging map identity', () => {
    it('resolves by a stable, re-findable name/slug', () => {
        expect(STAGING_MAP_NAME).toBe('Travel Encounter Stage');
        expect(STAGING_MAP_SLUG).toBe('travel-encounter-stage');
        expect(mapsService.toKebabCase(STAGING_MAP_NAME)).toBe(STAGING_MAP_SLUG);
    });
});

describe('generateCoverLayout', () => {
    // Staging furniture never carries a `name`, so computeCover's sourceLabel
    // is its capitalized type key (rules/combat/coverService.js coverSourceLabel).
    const capType = (type) => type.charAt(0).toUpperCase() + type.slice(1);

    it('seeds all three cover tiers every reuse (AC3 producers present)', () => {
        for (const seed of [1, 2, 3, 4, 5]) {
            const items = generateCoverLayout({ gridSize: 30, rng: seededRandom(seed) });
            expect(items.some((i) => HALF_COVER_ITEM_TYPES.includes(i.type))).toBe(true);
            expect(items.some((i) => THREE_QUARTER_COVER_ITEM_TYPES.includes(i.type))).toBe(true);
            const full = items.find((i) => i.type === 'door');
            expect(full).toBeTruthy();
            expect(full.open).toBe(false); // closed ⇒ computeCover FULL
            expect(new Set(items.map((i) => i.id)).size).toBe(items.length);
            expect(items.every((i) => i.visible === true)).toBe(true);
        }
    });

    it('each tier classifies through the REAL coverService ladder: half +2, 3/4 +5, full auto-block', () => {
        const items = generateCoverLayout({ gridSize: 30, rng: seededRandom(7) });
        const tierItem = (predicate) => items.find(predicate);

        const half = tierItem((i) => HALF_COVER_ITEM_TYPES.includes(i.type));
        expect(computeCover({ gridX: half.gridX - 2, gridY: half.gridY }, { gridX: half.gridX + 2, gridY: half.gridY }, [], [half]))
            .toEqual({ level: COVER.HALF, acBonus: 2, sourceLabel: capType(half.type) });

        const three = tierItem((i) => TWO_CELL_TYPES.has(i.type));
        expect(computeCover({ gridX: three.gridX - 2, gridY: three.gridY }, { gridX: three.gridX + 2, gridY: three.gridY }, [], [three]))
            .toEqual({ level: COVER.THREE_QUARTER, acBonus: 5, sourceLabel: capType(three.type) });

        const door = tierItem((i) => i.type === 'door');
        expect(computeCover({ gridX: door.gridX - 2, gridY: door.gridY }, { gridX: door.gridX + 2, gridY: door.gridY }, [], [door]))
            .toEqual({ level: COVER.FULL, acBonus: null });

        // Sanity: the same ray with the door removed is NOT covered.
        expect(computeCover({ gridX: door.gridX - 2, gridY: door.gridY }, { gridX: door.gridX + 2, gridY: door.gridY }, [], []))
            .toEqual({ level: COVER.NONE, acBonus: 0 });
    });

    it('never places cover on a reserved cell, even when every cell is reserved', () => {
        // Deterministic extreme: with every cell reserved NOTHING can be
        // placed — a layout that ignored blockedCells fails here for ANY rng.
        const all = [];
        for (let x = 0; x < 30; x++) for (let y = 0; y < 30; y++) all.push(`${x},${y}`);
        expect(generateCoverLayout({ gridSize: 30, blockedCells: all, rng: seededRandom(1) })).toEqual([]);

        // Normal case: no item's occupied cell (including a two-cell item's
        // second cell) ever lands on a reserved token cell.
        const blocked = ['14,13', '15,13', '16,13', '14,14', '9,15'];
        const items = generateCoverLayout({ gridSize: 30, blockedCells: blocked, rng: seededRandom(99) });
        expect(items.length).toBeGreaterThan(0);
        for (const item of items) {
            for (const cell of occupiedOf(item)) {
                expect(blocked).not.toContain(cell);
            }
        }
    });

    it('scatters around the spawn zone and keeps every occupied cell in bounds', () => {
        const items = generateCoverLayout({ gridSize: 30, rng: seededRandom(31) });
        const wide = items.filter((i) => TWO_CELL_TYPES.has(i.type));
        expect(wide.length).toBeGreaterThanOrEqual(2);
        for (const item of items) {
            const dist = Math.hypot(item.gridX - 15, item.gridY - 15);
            expect(dist).toBeGreaterThanOrEqual(2);
            expect(dist).toBeLessThanOrEqual(13);
            for (const cell of occupiedOf(item)) {
                const [x, y] = cell.split(',').map(Number);
                expect(x).toBeGreaterThanOrEqual(0);
                expect(x).toBeLessThan(30);
                expect(y).toBeGreaterThanOrEqual(0);
                expect(y).toBeLessThan(30);
            }
        }
    });

    it('is deterministic under a mocked rng and differs across seeds', () => {
        const a = generateCoverLayout({ gridSize: 30, rng: seededRandom(5) });
        const b = generateCoverLayout({ gridSize: 30, rng: seededRandom(5) });
        const c = generateCoverLayout({ gridSize: 30, rng: seededRandom(6) });
        expect(a).toEqual(b);
        expect(coverCells(c)).not.toEqual(coverCells(a));
    });
});

describe('stageEventEncounterMap — create once, reuse forever', () => {
    it('AC1: first accept creates exactly ONE staging map (POST + authoritative PUT) with combatants placed', async () => {
        const r = await stageEventEncounterMap(eventArgs({ rng: seededRandom(11) }));

        expect(r).toEqual({ label: 'Travel Encounter Stage', reused: false });
        expect(mapsService.createMap).toHaveBeenCalledTimes(1);
        expect(mapsService.createMap).toHaveBeenCalledWith(CN, STAGING_MAP_NAME, expect.objectContaining({
            type: 'indoor',
            gridSize: 30,
            players: [{ id: 'alice', name: 'Alice', gridX: 14, gridY: 14 }],
            fog: [],
            walls: [],
            parentTerrain: 'forest',
            parentHex: { col: 11, row: 10 },
            bgFill: '#2D5E37',
        }));
        expect(mapsService.saveMapData).toHaveBeenCalledTimes(1);
        const doc = mapsService.saveMapData.mock.calls[0][2];
        expect(mapsService.saveMapData.mock.calls[0][1]).toBe(STAGING_MAP_NAME);
        expect(doc.displayName).toBe(STAGING_MAP_NAME);
        expect(doc.name).toBe(STAGING_MAP_SLUG);
        // Party token, the event's monster token, and fresh cover all placed.
        expect(doc.players).toHaveLength(1);
        expect(doc.placedItems.some((i) => i.type === 'npc' && i.name === 'Wolf')).toBe(true);
        expect(coverCells(doc.placedItems).size).toBeGreaterThan(0);
        // No cover ever lands under a party/monster/decor token.
        const reserved = ['14,14', '9,15', '4,22'];
        for (const cell of coverCells(doc.placedItems)) {
            expect(reserved).not.toContain(cell);
        }
    });

    it('AC2: a second accept does NOT create a map — one reuse PUT re-targets the SAME document', async () => {
        await stageEventEncounterMap(eventArgs({ rng: seededRandom(11) }));
        mapsService.loadMaps.mockResolvedValue({ maps: [...BASELINE_MAPS, STAGING_ROW] });

        const r = await stageEventEncounterMap(eventArgs({
            rng: seededRandom(12),
            col: 8,
            row: 3,
            monsterItems: [{ id: 'enc-monster-0', type: 'npc', name: 'Orc', gridX: 20, gridY: 20, visible: true }],
        }));

        expect(r).toEqual({ label: 'Travel Encounter Stage', reused: true });
        // Map-list count is unchanged: the only POST was the first accept's
        // legitimate create — the reuse leg wrote a single PUT, still targeting
        // the SAME canonical staging document by name.
        expect(mapsService.createMap).toHaveBeenCalledTimes(1);
        expect(mapsService.saveMapData).toHaveBeenCalledTimes(2);
        expect(mapsService.saveMapData.mock.calls[1][1]).toBe(STAGING_MAP_NAME);
    });

    it('AC3: reuse WIPES the previous placed items and reseeds a different cover layout', async () => {
        await stageEventEncounterMap(eventArgs({ rng: seededRandom(21) }));
        const firstPut = mapsService.saveMapData.mock.calls[0][2];
        mapsService.loadMaps.mockResolvedValue({ maps: [...BASELINE_MAPS, STAGING_ROW] });

        await stageEventEncounterMap(eventArgs({
            rng: seededRandom(22),
            monsterItems: [{ id: 'enc-monster-0', type: 'npc', name: 'Orc', gridX: 20, gridY: 20, visible: true }],
        }));
        const secondPut = mapsService.saveMapData.mock.calls[1][2];

        const firstCover = coverCells(firstPut.placedItems);
        const secondCover = coverCells(secondPut.placedItems);
        // Both layouts are non-empty, so the empty intersection below is a
        // real wipe proof: nothing from event 1 survives the reseed (previous
        // cover cells AND the previous monster token are gone from the doc).
        expect(firstCover.size).toBeGreaterThan(0);
        expect(secondCover.size).toBeGreaterThan(0);
        const survivors = [...secondCover].filter((cell) => firstCover.has(cell));
        expect(survivors).toEqual([]);
        expect(secondPut.placedItems.some((i) => i.type === 'npc' && i.name === 'Wolf')).toBe(false);
        expect(secondPut.placedItems.some((i) => i.type === 'npc' && i.name === 'Orc')).toBe(true);
        // The reseed still carries every tier (this is the AC3 diff the live
        // GET comparison replays on the map document).
        const types = secondPut.placedItems.filter((i) => String(i.id).startsWith('stage-cover-')).map((i) => i.type);
        expect(types.some((t) => HALF_COVER_ITEM_TYPES.includes(t))).toBe(true);
        expect(types.some((t) => THREE_QUARTER_COVER_ITEM_TYPES.includes(t))).toBe(true);
        expect(types).toContain('door');
    });

    it('propagates transport failures untouched (hook owns the audit log)', async () => {
        mapsService.loadMaps.mockRejectedValue(new Error('list down'));
        await expect(stageEventEncounterMap(eventArgs())).rejects.toThrow('list down');
        expect(mapsService.createMap).not.toHaveBeenCalled();
        expect(mapsService.saveMapData).not.toHaveBeenCalled();
    });
});

// Underwater-encounters Phase 3 — the ship-deck staging args: the sceneArt
// hull rides the document (the sprite lane reads it off the map doc), and
// coverLayout=false skips the random furniture (the ship's fittings are sprite
// art; barrels/doors would double-render on the deck or float on the water).
describe('stageEventEncounterMap — ship-deck args (Phase 3)', () => {
    const SHIP_ART = { image: '/images/maps/ship-sloop.png', gridX: 1, gridY: 17, cellsW: 47, cellsH: 15 };
    const shipArgs = (overrides = {}) => eventArgs({
        terrainType: 'water',
        sceneKind: 'shipDeck',
        gridSize: 50,
        bgFill: '#356090',
        sceneArt: SHIP_ART,
        coverLayout: false,
        ...overrides,
    });

    it('carries the sceneArt hull on BOTH the create body and the PUT document', async () => {
        await stageEventEncounterMap(shipArgs());
        expect(mapsService.createMap).toHaveBeenCalledTimes(1);
        expect(mapsService.createMap.mock.calls[0][2].sceneArt).toEqual(SHIP_ART);
        expect(mapsService.saveMapData.mock.calls[0][2].sceneArt).toEqual(SHIP_ART);
    });

    it('coverLayout=false places ZERO cover furniture — decor + monsters only', async () => {
        await stageEventEncounterMap(shipArgs());
        const doc = mapsService.saveMapData.mock.calls[0][2];
        expect(doc.placedItems.filter((i) => String(i.id).startsWith('stage-cover-'))).toEqual([]);
        expect(doc.placedItems.map((i) => i.id)).toEqual(['tree-0', 'enc-monster-0']);
    });

    it('a reuse with coverLayout=false still wipes the previous layout by construction', async () => {
        await stageEventEncounterMap(shipArgs());
        mapsService.loadMaps.mockResolvedValue({ maps: [...BASELINE_MAPS, STAGING_ROW] });
        await stageEventEncounterMap(shipArgs({
            monsterItems: [{ id: 'enc-monster-9', type: 'npc', name: 'Kraken', gridX: 44, gridY: 25, visible: true }],
        }));
        const doc = mapsService.saveMapData.mock.calls[1][2];
        expect(doc.placedItems.map((i) => i.id)).toEqual(['tree-0', 'enc-monster-9']);
        expect(mapsService.createMap).toHaveBeenCalledTimes(1); // reuse — no second create
    });

    it('defaults leave the biome document byte-identical (no sceneArt key, cover on)', async () => {
        await stageEventEncounterMap(eventArgs({ rng: seededRandom(3) }));
        const doc = mapsService.saveMapData.mock.calls[0][2];
        expect('sceneArt' in doc).toBe(false);
        expect(doc.placedItems.some((i) => String(i.id).startsWith('stage-cover-'))).toBe(true);
    });
});
