// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-10
// WaterLayer (owner law 2026-12-10, river-water occlusion): the water half of
// the terrain board, rendered ABOVE RiverLayer so a river entering a lake is
// occluded by the water fill at the shoreline instead of overlapping it. Oracle
// discipline: ZERO module mocks — expected bytes are DERIVED verbatim from the
// shared hexColors helpers and the water swatch on disk in outdoorConfig (the
// ONE palette source), with the shore rule mirrored from WaterLayer exactly as
// TerrainLayer.test.jsx mirrors the land tint. Hosted in a real <svg> like the
// app (bare <g> in a div logs React noise).

import { render } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import WaterLayer from './WaterLayer.jsx';
import { getAllHexes, hexToPixel, hexToSVGPath, offsetNeighbors } from '../../services/maps/hexMapUtils.js';
import { tintedTerrainFill, shoreTerrainFill } from '../../services/maps/hexColors.js';
import { HEX_SIZE, TERRAIN_TYPES } from '../../config/outdoorConfig.js';

const WATER_FILL = TERRAIN_TYPES.find(t => t.id === 'water').fill;

const dAt = (col, row) => {
    const { x, y } = hexToPixel(col, row, HEX_SIZE);
    return hexToSVGPath(x, y, HEX_SIZE);
};

const host = props => (
    <svg>
        <WaterLayer {...props} />
    </svg>
);

// Shore rule mirrored from WaterLayer: a water hex whose in-board neighbours
// include any non-water cell paints the lifted shore tint; water hemmed only by
// board edges (or by water) stays open-water fill.
const shoreTouchesLand = (terrain, col, row, cols, rows) => {
    for (const n of offsetNeighbors(col, row)) {
        if (n.col < 0 || n.col >= cols || n.row < 0 || n.row >= rows) continue;
        if (terrain[`${n.col},${n.row}`] !== 'water') return true;
    }
    return false;
};

// Exact complete scene: water hexes only, r-major order, shore-rule fill per
// hex — both-direction count closure plus a no-land-leak assertion.
function expectScene(container, { cols, rows, terrain }) {
    const expected = getAllHexes(cols, rows)
        .filter(({ col, row }) => terrain[`${col},${row}`] === 'water')
        .map(({ col, row }) => ({
            col,
            row,
            fill: shoreTouchesLand(terrain, col, row, cols, rows)
                ? shoreTerrainFill(WATER_FILL, col, row)
                : tintedTerrainFill(WATER_FILL, col, row),
        }));
    const paths = [...container.querySelectorAll('g.water-layer path')];
    expect(paths).toHaveLength(expected.length);
    expected.forEach((cell, i) => {
        expect(paths[i]).toHaveAttribute('d', dAt(cell.col, cell.row));
        expect(paths[i]).toHaveAttribute('fill', cell.fill);
    });
    // No land hex may paint here (the land half is TerrainLayer's job).
    const landD = new Set(getAllHexes(cols, rows)
        .filter(({ col, row }) => terrain[`${col},${row}`] !== 'water')
        .map(({ col, row }) => dAt(col, row)));
    paths.forEach(p => {
        expect(landD.has(p.getAttribute('d')), 'water layer must not paint land hexes').toBe(false);
    });
}

describe('WaterLayer', () => {
    it('renders null when the board carries no water hexes', () => {
        const { container } = render(host({ hexCols: 3, hexRows: 2, terrain: { '0,0': 'plains' } }));
        expect(container.querySelector('g.water-layer')).toBeNull();
    });

    it('paints only water hexes with the shore rule: corner pocket stays open water, land-touching water lifts', () => {
        // 2×2 water pocket in the corner (hemmed by water + board edges → open
        // water) plus lone water hexes that each touch land → shore tint.
        const terrain = {
            '0,0': 'water', '1,0': 'water', '0,1': 'water', '1,1': 'water',
            '3,0': 'water', '2,2': 'water',
        };
        const { container } = render(host({ hexCols: 4, hexRows: 3, terrain }));
        expectScene(container, { cols: 4, rows: 3, terrain });

        // Spot-pin the two rule arms explicitly so a refactor of the mirror
        // above cannot silently pass: open pocket vs lifted shore hex.
        const fills = [...container.querySelectorAll('g.water-layer path')].map(p => p.getAttribute('fill'));
        const byD = Object.fromEntries([...container.querySelectorAll('g.water-layer path')]
            .map(p => [p.getAttribute('d'), p.getAttribute('fill')]));
        expect(byD[dAt(0, 0)]).toBe(tintedTerrainFill(WATER_FILL, 0, 0));
        expect(byD[dAt(3, 0)]).toBe(shoreTerrainFill(WATER_FILL, 3, 0));
        expect(fills).toHaveLength(6);
    });

    it('draws water tiles at EXACT nominal HEX_SIZE with zero overlap (owner law 2026-12-08)', () => {
        const { container } = render(host({ hexCols: 3, hexRows: 1, terrain: { '0,0': 'water', '1,0': 'water' } }));
        const paths = [...container.querySelectorAll('g.water-layer path')];
        expect(paths).toHaveLength(2);
        const cornersOf = p => p.getAttribute('d')
            .match(/-?[\d.]+(?:[eE]-?\d+)?,-?[\d.]+(?:[eE]-?\d+)?/g)
            .map(s => s.split(',').map(Number));
        const { x: cx, y: cy } = hexToPixel(0, 0, HEX_SIZE);
        for (const [x, y] of cornersOf(paths[0])) {
            expect(Math.hypot(x - cx, y - cy)).toBeCloseTo(HEX_SIZE, 6);
        }
        const max00 = Math.max(...cornersOf(paths[0]).map(([x]) => x));
        const min10 = Math.min(...cornersOf(paths[1]).map(([x]) => x));
        expect(max00).toBeCloseTo(min10, 12);
        expect(max00).toBeLessThanOrEqual(min10 + 1e-9); // ZERO overshoot
    });

    it('is byte-deterministic across re-renders with the same props reference', () => {
        const terrain = { '1,1': 'water', '2,0': 'water' };
        const props = { hexCols: 4, hexRows: 3, terrain };
        const { container, rerender } = render(host(props));
        const before = [...container.querySelectorAll('g.water-layer path')].map(p => p.outerHTML);
        expect(before.length).toBeGreaterThan(0);
        rerender(host(props));
        expect([...container.querySelectorAll('g.water-layer path')].map(p => p.outerHTML)).toEqual(before);
    });

    it('exports only the component at the module surface', async () => {
        expect(Object.keys(await import('./WaterLayer.jsx'))).toEqual(['default']);
    });
});
