// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 00:27:14
// WaterLayer (owner law 2026-12-10, river-water occlusion): the water half of
// the terrain board, rendered ABOVE RiverLayer so a river entering a lake is
// occluded by the water fill at the shoreline instead of overlapping it. Oracle
// discipline: ZERO module mocks — expected bytes are DERIVED verbatim from the
// shared hexColors helpers and the water swatch on disk in outdoorConfig (the
// ONE palette source), with the tier rule mirrored from WaterLayer exactly as
// TerrainLayer.test.jsx mirrors the land tint. Tile geometry (nominal HEX_SIZE,
// zero overlap) is owned by hexMapUtils.test.js's converter goldens — this file
// pins WaterLayer's OWN behaviour: the three-tier coast rule (P2-03: shore at
// 1 step from land, mid at 2, open beyond), water-only painting, the no-water
// null, and the no-transform overlap sentinel (owner law 2026-12-08).
// Hosted in a real <svg> like the app (bare <g> in a div logs React noise).

import { render } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import WaterLayer from './WaterLayer.jsx';
import { getAllHexes, hexToPixel, hexToSVGPath, offsetNeighbors } from '../../services/maps/hexMapUtils.js';
import { tintedTerrainFill, shoreTerrainFill, midShoreTerrainFill } from '../../services/maps/hexColors.js';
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

// Tier rule mirrored from WaterLayer (independent BFS, no shared helper):
// shore = a non-water in-board neighbour (1 step); mid = land within 2 steps;
// open = water hemmed only by board edges and/or water beyond 2 steps.
const touchesLandWithin = (terrain, col, row, cols, rows, maxSteps) => {
    let frontier = [[col, row]];
    const seen = new Set([`${col},${row}`]);
    for (let step = 1; step <= maxSteps; step += 1) {
        const next = [];
        for (const [c, r] of frontier) {
            for (const n of offsetNeighbors(c, r)) {
                if (n.col < 0 || n.col >= cols || n.row < 0 || n.row >= rows) continue;
                const k = `${n.col},${n.row}`;
                if (seen.has(k)) continue;
                seen.add(k);
                if (terrain[k] !== 'water') return true;
                next.push([n.col, n.row]);
            }
        }
        frontier = next;
    }
    return false;
};

const tierFill = (terrain, col, row, cols, rows) => {
    if (touchesLandWithin(terrain, col, row, cols, rows, 1)) return shoreTerrainFill(WATER_FILL, col, row);
    if (touchesLandWithin(terrain, col, row, cols, rows, 2)) return midShoreTerrainFill(WATER_FILL, col, row);
    return tintedTerrainFill(WATER_FILL, col, row);
};

// Exact complete scene: water hexes only, r-major order, tier fill per hex —
// both-direction count closure plus a no-land-leak assertion.
function expectScene(container, { cols, rows, terrain }) {
    const expected = getAllHexes(cols, rows)
        .filter(({ col, row }) => terrain[`${col},${row}`] === 'water')
        .map(({ col, row }) => ({
            col,
            row,
            fill: tierFill(terrain, col, row, cols, rows),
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

// The gradient fixture: a 6×4 sea with land only at the east edge — one hex
// per tier distance from shore along row 1, so all three arms are reachable.
const GRADIENT = (() => {
    const terrain = {};
    for (let row = 0; row < 4; row += 1) {
        for (let col = 0; col < 6; col += 1) terrain[`${col},${row}`] = 'water';
    }
    terrain['5,1'] = 'plains';
    terrain['5,2'] = 'plains';
    return terrain;
})();

describe('WaterLayer', () => {
    it('renders null when the board carries no water hexes', () => {
        const { container } = render(host({ hexCols: 3, hexRows: 2, terrain: { '0,0': 'plains' } }));
        expect(container.querySelector('g.water-layer')).toBeNull();
    });

    it('paints only water hexes with the three-tier coast rule: shore (1 step), mid (2 steps), open beyond', () => {
        const { container } = render(host({ hexCols: 6, hexRows: 4, terrain: GRADIENT }));
        expectScene(container, { cols: 6, rows: 4, terrain: GRADIENT });

        // Spot-pin all three arms with the raw helpers so a drift in the mirror
        // above cannot silently pass: (5,0) shore, (3,1) mid, (2,1) open.
        const byD = Object.fromEntries([...container.querySelectorAll('g.water-layer path')]
            .map(p => [p.getAttribute('d'), p.getAttribute('fill')]));
        expect(byD[dAt(5, 0)]).toBe(shoreTerrainFill(WATER_FILL, 5, 0));
        expect(byD[dAt(3, 1)]).toBe(midShoreTerrainFill(WATER_FILL, 3, 1));
        expect(byD[dAt(2, 1)]).toBe(tintedTerrainFill(WATER_FILL, 2, 1));

        // The gradient ORDER: open water < mid shore < shore tint on every
        // channel (the tint algebra keeps the bands strictly ordered even with
        // per-hex variation applied). The fills are rgb() STRINGS (hexToRgb is
        // the hex-string parser), so this pin carries its own parser.
        const parseRgb = (s) => s.match(/[\d.]+/g).map(Number);
        const open = parseRgb(tintedTerrainFill(WATER_FILL, 2, 1));
        const mid = parseRgb(midShoreTerrainFill(WATER_FILL, 3, 1));
        const shore = parseRgb(shoreTerrainFill(WATER_FILL, 5, 0));
        for (let ch = 0; ch < 3; ch += 1) {
            expect(open[ch], `channel ${ch}: open < mid`).toBeLessThan(mid[ch]);
            expect(mid[ch], `channel ${ch}: mid < shore`).toBeLessThan(shore[ch]);
        }
    });
});
