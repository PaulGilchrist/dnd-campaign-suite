// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 11:39:30
import { describe, it, expect } from 'vitest';
import { buildCoordinateLabels } from './coordinateLabels.js';
import { CELL_SIZE } from '../../config/mapConfig';

// Lane: coordinate legend pure seam (backlog 2026-11-21). The board renders
// NO axis labels while the LoS-deny/cover/dress copy cites raw 0-based cells
// like "(5,10)" — this legend makes them resolvable. Pinned here: the label
// seam's 0-based top-left-origin geometry (the alignment contract between
// label "5"/"10" and the square the copy names (5,10)) and grid-unit
// placement (labels ride the svg viewBox transform, so zoom/pan can never
// desync them). The baseline nudge's RENDERED effect is pinned in
// CoordinateLegend.test.jsx; render gating there; toolbar wiring →
// MapToolbar.test.jsx.

describe('buildCoordinateLabels', () => {
    it('scales with gridSize: one label per column and per row, 0-based, top-left origin', () => {
        for (const gridSize of [4, 30]) {
            const labels = buildCoordinateLabels(gridSize);
            expect(labels).toHaveLength(gridSize * 2);
            const cols = labels.filter(l => l.axis === 'col');
            const rows = labels.filter(l => l.axis === 'row');
            const expected = Array.from({ length: gridSize }, (_, i) => i);
            expect(cols.map(l => l.value)).toEqual(expected);
            expect(rows.map(l => l.value)).toEqual(expected);
            // Origin legible at the top-left: the two 0 labels sit in the first
            // cell (near x=0 and y=0), never at the bottom/right.
            expect(cols[0].x).toBeLessThan(CELL_SIZE);
            expect(rows[0].y).toBeLessThan(CELL_SIZE);
        }
    });

    it('aligns each label with its column/row centre in grid units', () => {
        const labels = buildCoordinateLabels(30);
        const col5 = labels.find(l => l.axis === 'col' && l.value === 5);
        const row10 = labels.find(l => l.axis === 'row' && l.value === 10);
        // The copy-cited square (5,10) sits UNDER column label 5 (same x
        // centre as the cell) and BESIDE row label 10 (same y centre).
        expect(col5.x).toBe(5 * CELL_SIZE + CELL_SIZE / 2);
        expect(row10.y).toBe(10 * CELL_SIZE + CELL_SIZE / 2);
        // Column labels hug the TOP edge; row labels hug the LEFT edge — and
        // EVERY label of an axis shares its edge band (a per-label drift bug
        // would desync individual digits from the squares the copy names).
        const colYs = new Set(labels.filter(l => l.axis === 'col').map(l => l.y));
        const rowXs = new Set(labels.filter(l => l.axis === 'row').map(l => l.x));
        expect(colYs.size).toBe(1);
        expect(rowXs.size).toBe(1);
        expect([...colYs][0]).toBeLessThan(CELL_SIZE);
        expect([...rowXs][0]).toBeLessThan(CELL_SIZE);
    });
});