import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
    generateShipDeckMonsterPlacements, placeShipDeckMonsters,
} from './monsterTokenPlacement.js';
import { getMonsterData } from '../npcs/monsterUtils.js';
import { shipSceneArt, isShipDeckCellAt, shipFittingCells, shipWaterSpawnRing, SHIP_DECK_GRID } from './shipDeckLayout.js';

vi.mock('../npcs/monsterUtils.js', () => ({
    getMonsterData: vi.fn(),
}));

// Underwater-encounters Phase 3 — ship-deck ZONE placement: swimmers (bestiary
// speed.swim > 0) spawn in the water ring around the hull, non-swimmers BOARD
// the deck. The capability read is the swim SPEED (the same speedModeToFeet the
// underwater movement Rule A uses), NOT the `underwater` environment — the
// app's bestiary lists Pirate as underwater-dwelling (swim 0 → boards) while
// kraken/sharks carry no underwater environment (swim > 0 → water).
describe('monsterTokenPlacement — ship-deck zones', () => {
    const art = shipSceneArt(SHIP_DECK_GRID);

    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('generateShipDeckMonsterPlacements (pure)', () => {
        it('places every SWIMMER in the water SPAWN RING (the band hugging the hull)', () => {
            const ring = shipWaterSpawnRing(art, SHIP_DECK_GRID);
            const items = generateShipDeckMonsterPlacements(
                [{ name: 'Kraken', qty: 6, swimmer: true }],
                { sceneArt: art, gridSize: SHIP_DECK_GRID },
            );
            expect(items).toHaveLength(6);
            for (const item of items) {
                expect(isShipDeckCellAt(item.gridX, item.gridY, art)).toBe(false);
                // Alongside the ship, never in a far corner (the uniform-ring
                // defect the spawn band fixes — owner live-check 2026-12-31).
                expect(ring.has(`${item.gridX},${item.gridY}`)).toBe(true);
            }
        });

        it('places every BOARDER on a clear deck cell (hull curve, no fitting)', () => {
            const fittings = shipFittingCells();
            const items = generateShipDeckMonsterPlacements(
                [{ name: 'Ogre', qty: 8, swimmer: false }],
                { sceneArt: art, gridSize: SHIP_DECK_GRID },
            );
            expect(items).toHaveLength(8);
            for (const item of items) {
                expect(isShipDeckCellAt(item.gridX, item.gridY, art)).toBe(true);
                const lx = item.gridX - art.gridX + -3; // SHIP_ART_BOUNDS.minX
                const ly = item.gridY - art.gridY + -1; // SHIP_ART_BOUNDS.minY
                expect(fittings.has(`${lx},${ly}`)).toBe(false);
            }
        });

        it('mirrors the biome lane row shape (enc-monster-N ids, npc type, visible)', () => {
            const items = generateShipDeckMonsterPlacements(
                [{ name: 'Merrow', qty: 2, swimmer: true }],
                { sceneArt: art, gridSize: SHIP_DECK_GRID },
            );
            expect(items.map((i) => i.id)).toEqual(['enc-monster-0', 'enc-monster-1']);
            for (const item of items) {
                expect(item.type).toBe('npc');
                expect(item.visible).toBe(true);
                expect(item.name).toBe('Merrow');
            }
        });

        it('never spawns on an occupied cell (the player-seeded set)', () => {
            const occupied = new Set();
            const items = generateShipDeckMonsterPlacements(
                [{ name: 'Pirate', qty: 4, swimmer: false }],
                { sceneArt: art, gridSize: SHIP_DECK_GRID, occupied },
            );
            expect(items).toHaveLength(4);
            const keys = items.map((i) => `${i.gridX},${i.gridY}`);
            expect(new Set(keys).size).toBe(4); // no two share a cell
            // The occupied set grows with every placement (subsequent groups avoid them).
            expect(occupied.size).toBe(4);
        });

        it('keeps cells inside the board (1..gridSize-2, the biome lane clamp)', () => {
            const items = generateShipDeckMonsterPlacements(
                [{ name: 'Giant Shark', qty: 10, swimmer: true }],
                { sceneArt: art, gridSize: SHIP_DECK_GRID },
            );
            for (const item of items) {
                expect(item.gridX).toBeGreaterThanOrEqual(1);
                expect(item.gridX).toBeLessThanOrEqual(SHIP_DECK_GRID - 2);
                expect(item.gridY).toBeGreaterThanOrEqual(1);
                expect(item.gridY).toBeLessThanOrEqual(SHIP_DECK_GRID - 2);
            }
        });
    });

    describe('placeShipDeckMonsters (async orchestration)', () => {
        it('resolves swim capability from the bestiary: swimmers water, boarders deck', async () => {
            getMonsterData.mockImplementation(async (name) => {
                if (name === 'Kraken') return { name: 'Kraken', speed: { swim: '60 ft.' } };
                if (name === 'Ogre') return { name: 'Ogre', speed: { swim: '' } };
                return null;
            });
            const rows = [
                { id: 'a', type: 'npc', name: 'Kraken', gridX: 5, gridY: 5, visible: true },
                { id: 'b', type: 'npc', name: 'Kraken', gridX: 6, gridY: 5, visible: true },
                { id: 'c', type: 'npc', name: 'Ogre', gridX: 7, gridY: 5, visible: true },
            ];
            const items = await placeShipDeckMonsters(rows, SHIP_DECK_GRID);
            expect(items).toHaveLength(3);
            const krakens = items.filter((i) => i.name === 'Kraken');
            const ogres = items.filter((i) => i.name === 'Ogre');
            expect(krakens).toHaveLength(2);
            expect(ogres).toHaveLength(1);
            for (const k of krakens) {
                expect(isShipDeckCellAt(k.gridX, k.gridY, art)).toBe(false); // water ring
            }
            for (const o of ogres) {
                expect(isShipDeckCellAt(o.gridX, o.gridY, art)).toBe(true);  // deck
            }
        });

        it('groups duplicate rows by name into one qty group (one bestiary lookup per name)', async () => {
            getMonsterData.mockResolvedValue({ name: 'Ogre', speed: { swim: '' } });
            const rows = [1, 2, 3].map((n) => ({ id: `r${n}`, type: 'npc', name: 'Ogre', gridX: n, gridY: n, visible: true }));
            const items = await placeShipDeckMonsters(rows, SHIP_DECK_GRID);
            expect(items).toHaveLength(3);
            expect(getMonsterData).toHaveBeenCalledTimes(1); // unique names only
            expect(getMonsterData).toHaveBeenCalledWith('Ogre', null);
        });

        it('defaults a bestiary miss to the DECK with one loud console.error (no silent guess)', async () => {
            const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            getMonsterData.mockResolvedValue(null);
            const items = await placeShipDeckMonsters(
                [{ id: 'x', type: 'npc', name: 'Homebrew Corsair', gridX: 3, gridY: 3, visible: true }],
                SHIP_DECK_GRID,
            );
            expect(items).toHaveLength(1);
            expect(isShipDeckCellAt(items[0].gridX, items[0].gridY, art)).toBe(true); // boarder default
            expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('Homebrew Corsair'));
        });

        it('seeds the occupied set from the player rows (no boarder on the party cells)', async () => {
            getMonsterData.mockResolvedValue({ name: 'Pirate', speed: { swim: '' } });
            const players = [{ name: 'Alice', gridX: 22, gridY: 20 }];
            const items = await placeShipDeckMonsters(
                [{ id: 'p', type: 'npc', name: 'Pirate', gridX: 9, gridY: 9, visible: true }],
                SHIP_DECK_GRID,
                players,
            );
            expect(items).toHaveLength(1);
            expect(`${items[0].gridX},${items[0].gridY}`).not.toBe('22,20');
        });

        it('returns [] for an empty roster (the manual boat door has no monsters)', async () => {
            expect(await placeShipDeckMonsters([], SHIP_DECK_GRID)).toEqual([]);
        });
    });
});
