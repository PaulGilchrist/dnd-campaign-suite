import { describe, it, expect } from 'vitest';
import {
    SHIP_DECK_GRID, SHIP_ART_BOUNDS, shipSceneArt, shipFittingCells,
    isShipDeckCellAt, shipSpawnCells, shipLocalToBoard,
    shipWaterSpawnRing, SHIP_WATER_RING_RADIUS,
} from './shipDeckLayout.js';

// Underwater-encounters Phase 3 — the ship-deck ZONE metadata: the hull-curve
// predicate that splits the board into deck (boarders) and water ring
// (swimmers), and the fitting cells no token may spawn on. The curve itself
// (shipHalfBeamAt / shipHullOutlinePoints) is pinned by the sprite/GLB lanes;
// these pins own the CELL-level read both zones derive from.
describe('shipDeckLayout — Phase 3 zone metadata', () => {
    const art = shipSceneArt(SHIP_DECK_GRID);

    describe('shipSceneArt', () => {
        it('centers the 47x15 art box on the 50x50 board', () => {
            expect(art).toEqual({
                image: '/images/maps/ship-sloop.png',
                gridX: 1,
                gridY: 17,
                cellsW: 47,
                cellsH: 15,
            });
        });
    });

    describe('shipFittingCells', () => {
        it('expands every fitting to its full cell set (multi-cell hatch = 12)', () => {
            const cells = shipFittingCells();
            // 2 masts + 12 hatch + helm + 4 stairs + 2 crates + 2 barrels
            // + capstan + anchor = 25.
            expect(cells.size).toBe(25);
            expect(cells.has('18,5')).toBe(true);  // hatch anchor cell
            expect(cells.has('21,7')).toBe(true);  // hatch far corner
            expect(cells.has('14,6')).toBe(true);  // forward mast
            expect(cells.has('29,6')).toBe(true);  // helm
        });

    });

    describe('isShipDeckCellAt', () => {
        it('calls the amidships centerline cell DECK', () => {
            expect(isShipDeckCellAt(24, 24, art)).toBe(true);
        });

        it('calls cells beyond the bow, past the stern, and far off the beam WATER', () => {
            expect(isShipDeckCellAt(2, 2, art)).toBe(false);   // off the bow
            expect(isShipDeckCellAt(46, 24, art)).toBe(false); // past the transom
            expect(isShipDeckCellAt(24, 10, art)).toBe(false); // far above the hull
            expect(isShipDeckCellAt(24, 40, art)).toBe(false); // far below the hull
        });

        it('tapers the deck with the hull curve: the prow-tip cell is water, the next station in is deck', () => {
            // localX 0.5 (boardX 4): half-beam 0.175 < the 0.5 cell-center
            // offset from the centerline → water; localX 1.5 (boardX 5):
            // half-beam 0.625 ≥ 0.5 → deck.
            expect(isShipDeckCellAt(4, 24, art)).toBe(false);
            expect(isShipDeckCellAt(5, 24, art)).toBe(true);
        });

        it('calls the party spawn cells deck (the spawn lane only seeds deck cells)', () => {
            for (const cell of shipSpawnCells(4)) {
                const at = shipLocalToBoard(cell.x, cell.y, art);
                expect(isShipDeckCellAt(at.gridX, at.gridY, art)).toBe(true);
            }
        });

        it('censuses the 50x50 board: 422 deck cells, 397 of them clear of fittings', () => {
            const fittings = shipFittingCells();
            let deck = 0;
            let clear = 0;
            for (let x = 1; x <= SHIP_DECK_GRID - 2; x += 1) {
                for (let y = 1; y <= SHIP_DECK_GRID - 2; y += 1) {
                    if (!isShipDeckCellAt(x, y, art)) continue;
                    deck += 1;
                    const lx = x - art.gridX + SHIP_ART_BOUNDS.minX;
                    const ly = y - art.gridY + SHIP_ART_BOUNDS.minY;
                    if (!fittings.has(`${lx},${ly}`)) clear += 1;
                }
            }
            // Regression census: the curve is final (Phase 2 owner-approved);
            // an accidental edit to the half-beam stations moves these counts.
            expect(deck).toBe(422);
            expect(clear).toBe(397);
        });
    });

    describe('shipWaterSpawnRing', () => {
        it('is a water-only band that hugs the hull (Chebyshev radius)', () => {
            const ring = shipWaterSpawnRing(art, SHIP_DECK_GRID);
            expect(ring.size).toBeGreaterThan(0);
            for (const key of ring) {
                const [x, y] = key.split(',').map(Number);
                // Never a deck cell…
                expect(isShipDeckCellAt(x, y, art)).toBe(false);
                // …and always within the radius of SOME deck cell: the band
                // hugs the hull, it is not the whole sea.
                let nearest = Infinity;
                for (let dx = -SHIP_WATER_RING_RADIUS; dx <= SHIP_WATER_RING_RADIUS; dx += 1) {
                    for (let dy = -SHIP_WATER_RING_RADIUS; dy <= SHIP_WATER_RING_RADIUS; dy += 1) {
                        if (isShipDeckCellAt(x + dx, y + dy, art)) {
                            nearest = Math.min(nearest, Math.max(Math.abs(dx), Math.abs(dy)));
                        }
                    }
                }
                expect(nearest).toBeLessThanOrEqual(SHIP_WATER_RING_RADIUS);
            }
        });

        it('includes the cells directly alongside the rails (the surfacing line)', () => {
            const ring = shipWaterSpawnRing(art, SHIP_DECK_GRID);
            // Amidships the hull edge sits at board y 18..29; the ring must
            // carry the water cells immediately outside them.
            expect(ring.has('24,17')).toBe(true);
            expect(ring.has('24,30')).toBe(true);
        });

        it('excludes the far corners (the uniform-ring defect the band fixes)', () => {
            const ring = shipWaterSpawnRing(art, SHIP_DECK_GRID);
            expect(ring.has('19,48')).toBe(false);
            expect(ring.has('6,44')).toBe(false);
        });
    });
});
