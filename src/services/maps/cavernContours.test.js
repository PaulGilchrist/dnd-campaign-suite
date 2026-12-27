// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 19:42:08
// Lane: the 2D cavern contour math (owner decision 2026-12-26 + same-day
// rework "rooms need to look like caverns — not just squiggly walls that
// still make rough rectangles"). The contract:
//   • CONTIGUITY — one union silhouette per mass: an adjacent-cell run is a
//     SINGLE closed loop, never per-cell shapes that could gap;
//   • HOLES — a room inside a wall ring is an inner loop (the nonzero fill
//     rule cuts it), contained by the outer loop;
//   • TOPOLOGY SURVIVAL — board-edge runs close (zero-padded lattice),
//     diagonal pinches split into two boulders, never a bridge or a throw;
//   • DETERMINISM — same walls + gridSize → byte-identical path on every
//     tab and every render (fixed noise seed, no render-time randomness).
// The RENDER face (one fill + one rim path, fog, junk fallback) is owned by
// components/map/GridAndWalls.test.jsx.
import { describe, it, expect } from 'vitest';
import { buildCavernContourD, buildCavernLoops } from './cavernContours.js';

const bbox = (loop) => {
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const [x, y] of loop) {
        x0 = Math.min(x0, x);
        y0 = Math.min(y0, y);
        x1 = Math.max(x1, x);
        y1 = Math.max(y1, y);
    }
    return { x0, y0, x1, y1 };
};

describe('cavernContours', () => {
    it('an empty wall set traces nothing', () => {
        expect(buildCavernContourD(new Set(), 8)).toBe('');
        expect(buildCavernLoops(new Set(), 8)).toEqual([]);
    });

    it('is deterministic: same walls + gridSize → byte-identical path', () => {
        const walls = new Set(['1,1', '2,1', '2,2']);
        expect(buildCavernContourD(walls, 10)).toBe(buildCavernContourD(walls, 10));
    });

    it('merges an adjacent-cell run into ONE contiguous loop (the contiguity law)', () => {
        const loops = buildCavernLoops(new Set(['0,0', '1,0', '2,0']), 8);
        expect(loops).toHaveLength(1);
        const box = bbox(loops[0]);
        // The 3-cell run spans x [0,120], y [0,40]; smoothing + noise stay
        // near the footprint (never gap, never balloon).
        expect(box.x0).toBeGreaterThan(-20);
        expect(box.x1).toBeLessThan(140);
        expect(box.y0).toBeGreaterThan(-20);
        expect(box.y1).toBeLessThan(60);
    });

    it('cuts an enclosed room as a hole loop contained by the outer silhouette', () => {
        // 4x4 ring around the open 2x2 core at (2,2)-(3,3) on an 8x8 board.
        const ring = ['2,2', '3,2', '4,2', '5,2', '2,3', '5,3', '2,4', '5,4', '2,5', '3,5', '4,5', '5,5'];
        const loops = buildCavernLoops(new Set(ring), 8);
        expect(loops).toHaveLength(2);
        const [outer, hole] = loops
            .map((loop) => ({ loop, box: bbox(loop) }))
            .sort((a, b) => a.box.x0 - b.box.x0);
        // The hole sits strictly inside the outer silhouette.
        expect(hole.box.x0).toBeGreaterThan(outer.box.x0);
        expect(hole.box.y0).toBeGreaterThan(outer.box.y0);
        expect(hole.box.x1).toBeLessThan(outer.box.x1);
        expect(hole.box.y1).toBeLessThan(outer.box.y1);
        // The hole is the open 2x2 core (cells (3,3)-(4,4) → world 120-200).
        expect(hole.box.x0).toBeGreaterThan(100);
        expect(hole.box.x1).toBeLessThan(220);
        // Smoothed, not raw: the 2x2 core's staircase is 8 points; chaikin
        // must leave the hole densely sampled (a raw rectangle would be 8).
        expect(hole.loop.length).toBeGreaterThan(16);
    });

    it('a lone cell is one rounded boulder near its footprint', () => {
        const loops = buildCavernLoops(new Set(['3,3']), 8);
        expect(loops).toHaveLength(1);
        const box = bbox(loops[0]);
        // Cell (3,3) spans world [120,160]²; Chaikin rounds in, noise wanders.
        expect(box.x0).toBeGreaterThan(100);
        expect(box.x1).toBeLessThan(180);
        expect(box.y0).toBeGreaterThan(100);
        expect(box.y1).toBeLessThan(180);
    });

    it('diagonally-touching cells split into two boulders (no bridge, no throw)', () => {
        const loops = buildCavernLoops(new Set(['0,0', '1,1']), 8);
        expect(loops).toHaveLength(2);
        const [a, b] = loops.map(bbox).sort((p, q) => p.x0 - q.x0);
        // The two rocks stay on their own sides of the diagonal.
        expect(a.x1).toBeLessThan(b.x0 + 40);
        expect(b.x1).toBeLessThan(a.x0 + 80);
    });

    it('board-edge wall runs close their contour (zero-padded lattice)', () => {
        const loops = buildCavernLoops(new Set(['0,0', '0,1', '0,2']), 8);
        expect(loops).toHaveLength(1);
        const box = bbox(loops[0]);
        expect(box.x0).toBeGreaterThan(-20);
        expect(box.y1).toBeLessThan(140);
    });
});
