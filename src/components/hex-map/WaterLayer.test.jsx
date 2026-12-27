// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 00:27:14
// WaterLayer (owner law 2026-12-10, river-water occlusion): the water half of
// the terrain board, rendered ABOVE RiverLayer so a river entering a lake is
// occluded by the water fill at the shoreline instead of overlapping it. Oracle
// discipline: ZERO module mocks — expected bytes are DERIVED verbatim from the
// shared hexColors helpers and the water swatch on disk in outdoorConfig (the
// ONE palette source), with the shore rule mirrored from WaterLayer exactly as
// TerrainLayer.test.jsx mirrors the land tint. Tile geometry (nominal HEX_SIZE,
// zero overlap) is owned by hexMapUtils.test.js's converter goldens — this file
// pins WaterLayer's OWN behaviour: the shore rule, water-only painting, the
// no-water null, and the no-transform overlap sentinel (owner law 2026-12-08).
// Hosted in a real <svg> like the app (bare <g> in a div logs React noise).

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
        // Owner law 2026-12-08 sentinel: the banned overlap mechanism (transform
        // scaling) must stay dead — the exact `d` bytes above already pin nominal
        // HEX_SIZE geometry (they ride the hexMapUtils.test.js T7/T8 goldens); a
        // transform is the one re-addable workaround the bytes alone cannot see.
        expect(paths[i], `water tile ${cell.col},${cell.row} must not carry a transform`).not.toHaveAttribute('transform');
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

    it('paints only water hexes with the shore rule: corner water stays open, land-touching water lifts', () => {
        // The corner hex (0,0) is hemmed by water neighbours and board edges →
        // open-water fill. Every other water hex here has an in-board non-water
        // neighbour → lifted shore tint. expectScene mirrors the rule for all six
        // hexes; the spot-pins below pin both arms independently of that mirror.
        const terrain = {
            '0,0': 'water', '1,0': 'water', '0,1': 'water', '1,1': 'water',
            '3,0': 'water', '2,2': 'water',
        };
        const { container } = render(host({ hexCols: 4, hexRows: 3, terrain }));
        expectScene(container, { cols: 4, rows: 3, terrain });

        // Spot-pin the two rule arms with the raw helpers so a drift in the mirror
        // above cannot silently pass: (0,0) open water vs (3,0) lifted shore.
        const byD = Object.fromEntries([...container.querySelectorAll('g.water-layer path')]
            .map(p => [p.getAttribute('d'), p.getAttribute('fill')]));
        expect(byD[dAt(0, 0)]).toBe(tintedTerrainFill(WATER_FILL, 0, 0));
        expect(byD[dAt(3, 0)]).toBe(shoreTerrainFill(WATER_FILL, 3, 0));
    });
});