// @maintained-by-ai 2026-11-28
import { render } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import TerrainLayer from './TerrainLayer.jsx';
import { getAllHexes, hexToPixel, hexToSVGPath, offsetNeighbors } from '../../services/maps/hexMapUtils.js';
import { tintedTerrainFill, shoreTerrainFill } from '../../services/maps/hexColors.js';
import { HEX_SIZE, TERRAIN_TYPES, DEFAULT_TERRAIN } from '../../config/outdoorConfig.js';

// Oracle discipline: ZERO module mocks. Expected bytes are DERIVED verbatim from the
// real helpers this layer authors against: hexToPixel + hexToSVGPath at HEX_SIZE for
// geometry, and the shared hexColors tint applied to the TERRAIN_TYPES swatch the
// layer must show. The id→swatch table is built programmatically from the config on
// disk, so parity with the data source is automatic (swatch SELECT is owned by
// HexMapToolbar #2222; render parity lives here). Internals owned elsewhere:
// converter internals → hexMapUtils.test.js, grid geometry → HexGridLayer #791,
// terrain paint STATE → the terrain hook, prop forwarding → HexMap.test.jsx (which
// stubs this component, as do all HexMap.* siblings — this file is the only place
// TerrainLayer's rendered output is proved). Unlike the river/road siblings this
// layer has no console-error lane: unknown ids fail soft to default fill + a ⚠
// badge, so there are no spies to restore.
//
// Hosted in a real <svg> (as the app does): bare <g>/<path>/<text> in a div makes
// React log "unrecognized tag" noise.

const TERRAIN_FILLS = Object.fromEntries(TERRAIN_TYPES.map(t => [t.id, t.fill]));

const dAt = (col, row) => {
    const { x, y } = hexToPixel(col, row, HEX_SIZE);
    return hexToSVGPath(x, y, HEX_SIZE);
};

// `id` is the id SHOWN: a stored unknown id is represented by the DEFAULT_TERRAIN
// base in the cell list plus a `warns` entry in the arm below.
const fillAt = (id, col, row) => tintedTerrainFill(TERRAIN_FILLS[id], col, row);

const cellsWith = (cols, rows, shownIds) => {
    const hexes = getAllHexes(cols, rows); // getAllHexes order is r-major, q-minor
    expect(shownIds, 'arm must list one shown id per grid hex').toHaveLength(hexes.length);
    return hexes.map(({ col, row }, i) => ({ col, row, id: shownIds[i] }));
};

// Exact complete scene: every rendered path and marker must match an expected
// node, and every expected node must exist — both-direction count closure.
// Shore rule mirrored from TerrainLayer (map-visual-polish Phase 1): a water
// cell whose in-board neighbours include any non-water cell paints the lifted
// shore tint; water hemmed only by board edges stays open-water fill.
function expectScene(container, { cells, warns }) {
    const cellMap = Object.fromEntries(cells.map(({ col, row, id }) => [`${col},${row}`, id]));
    const expectedFill = ({ col, row, id }) => {
        if (id === 'water') {
            for (const n of offsetNeighbors(col, row)) {
                const nk = `${n.col},${n.row}`;
                if (!(nk in cellMap)) continue; // outside the board: open water
                if (cellMap[nk] !== 'water') return shoreTerrainFill(TERRAIN_FILLS.water, col, row);
            }
        }
        return fillAt(id, col, row);
    };
    const paths = [...container.querySelectorAll('g.terrain-layer path')];
    expect(paths).toHaveLength(cells.length);
    cells.forEach((cell, i) => {
        expect(paths[i]).toHaveAttribute('d', dAt(cell.col, cell.row));
        expect(paths[i]).toHaveAttribute('fill', expectedFill(cell));
    });

    const markers = [...container.querySelectorAll('g.terrain-layer text.terrain-unknown-warning')];
    expect(markers).toHaveLength(warns.length);
    warns.forEach(([col, row]) => {
        const { x, y } = hexToPixel(col, row, HEX_SIZE);
        const marker = markers.find(m =>
            m.getAttribute('x') === String(x) && m.getAttribute('y') === String(y));
        expect(marker, `warning marker for hex ${col},${row}`).toBeTruthy();
        expect(marker.textContent.trim()).toBe('⚠');
        expect(marker).toHaveAttribute('text-anchor', 'middle');
        expect(marker).toHaveAttribute('dominant-baseline', 'middle');
    });
}

const fillsOf = container =>
    [...container.querySelectorAll('g.terrain-layer path')].map(p => p.getAttribute('fill'));

const host = props => (
    <svg>
        <TerrainLayer {...props} />
    </svg>
);

// Sweep arm data: every real terrain id at `${i},0`, one missing cell, one
// unknown-id cell — driven entirely from the disk table (parity by construction).
const SWEEP_COLS = TERRAIN_TYPES.length + 2;
const sweepTerrain = Object.fromEntries(TERRAIN_TYPES.map((t, i) => [`${i},0`, t.id]));
sweepTerrain[`${SWEEP_COLS - 1},0`] = 'lava'; // stored id outside TERRAIN_TYPES
const sweepShown = [...TERRAIN_TYPES.map(t => t.id), DEFAULT_TERRAIN, DEFAULT_TERRAIN];

describe('TerrainLayer', () => {
    it('keeps the shared tint helper byte-stable at the origin (oracle tripwire)', () => {
        // hexColors has no test file of its own yet; if this literal drifts, every
        // derived fill below moves with it — pin it once to catch silent changes.
        // Re-pinned 2026-12-09 (map-visual-polish Phase 1): plains swatch #CFD98E
        // under the raised ±0.08 jitter at (0,0).
        expect(fillAt(DEFAULT_TERRAIN, 0, 0)).toBe('rgb(190,200,131)');
    });

    it('draws tiles at EXACT nominal HEX_SIZE with zero overlap — one colour per bordered hex (owner law 2026-12-08)', async () => {
        const { container } = render(host({ hexCols: 3, hexRows: 2, terrain: {} }));
        const paths = [...container.querySelectorAll('g.terrain-layer path')];
        const cornersOf = p => p.getAttribute('d')
            .match(/-?[\d.]+(?:[eE]-?\d+)?,-?[\d.]+(?:[eE]-?\d+)?/g)
            .map(s => s.split(',').map(Number));

        // Every corner sits at the NOMINAL circumradius about the centre: the
        // painted area coincides exactly with the bordered hex HexGridLayer
        // strokes (same helpers, same size) — nothing of a neighbour's colour
        // may appear inside a hex's border, and nothing bleeds past the board.
        const { x: cx, y: cy } = hexToPixel(0, 0, HEX_SIZE);
        for (const [x, y] of cornersOf(paths[0])) {
            expect(Math.hypot(x - cx, y - cy)).toBeCloseTo(HEX_SIZE, 6);
        }

        // Adjacent same-row tiles share EXACTLY ONE edge: the shared-edge x
        // coincides (float noise aside) and tile 0 never extends PAST it into
        // tile 1's bordered area (the banned 04fa9fdde overlap was max > min
        // by 15% of the circumradius).
        const max00 = Math.max(...cornersOf(paths[0]).map(([x]) => x));
        const min10 = Math.min(...cornersOf(paths[1]).map(([x]) => x));
        expect(max00).toBeCloseTo(min10, 12);
        expect(max00).toBeLessThanOrEqual(min10 + 1e-9); // ZERO overshoot

        // Same law for every horizontally adjacent pair on the row: any
        // positive-width intrusion would paint one hex's neighbour's colour
        // inside its border. (3 cols → indices 2→3 wrap rows; skip those.)
        const COLS = 3;
        for (let i = 0; i < paths.length - 1; i++) {
            if ((i + 1) % COLS === 0) continue;
            const right = Math.max(...cornersOf(paths[i]).map(([x]) => x));
            const nextLeft = Math.min(...cornersOf(paths[i + 1]).map(([x]) => x));
            expect(right, `tile ${i} must not intrude into tile ${i + 1}`).toBeLessThanOrEqual(nextLeft + 1e-9);
        }

        // The banned mechanism must stay dead at the module surface too: no
        // overlap constant is exported any more.
        expect(Object.keys(await import('./TerrainLayer.jsx'))).toEqual(['default']);
    });

    it.each([
        {
            name: 'renders an empty non-null group on a zero-hex grid even with terrain painted',
            cols: 0,
            rows: 0,
            terrain: { '0,0': 'forest' },
            shown: [],
            warns: [],
        },
        {
            name: 'paints every TERRAIN_TYPES swatch exactly; missing and unknown ids fall back to default fill',
            cols: SWEEP_COLS,
            rows: 1,
            terrain: sweepTerrain,
            shown: sweepShown,
            warns: [[SWEEP_COLS - 1, 0]], // only the unknown id badges; the missing cell stays clean
        },
        {
            name: 'badges each unknown id once at its hex centre while valid ids stay clean',
            cols: 6,
            rows: 2,
            terrain: {
                '0,0': 'plains',    // valid → no marker
                '1,0': 'mountain',  // unknown near-miss for 'mountains'
                '4,0': 'coast',     // unknown ('beach' is the real id)
                '2,1': 'city',      // a POI id, not a terrain id
                '5,1': 'water',     // valid → no marker
            },
            shown: [
                'plains', 'plains', 'plains', 'plains', 'plains', 'plains',
                'plains', 'plains', 'plains', 'plains', 'plains', 'water',
            ],
            warns: [[1, 0], [4, 0], [2, 1]],
        },
    ])('$name', ({ cols, rows, terrain, shown, warns }) => {
        const { container } = render(host({ hexCols: cols, hexRows: rows, terrain }));
        expect(container.querySelector('g.terrain-layer')).toBeInTheDocument();
        expectScene(container, { cells: cellsWith(cols, rows, shown), warns });
    });

    it('recomputes only when the terrain reference changes, dropping badges once ids become known', () => {
        const stale = { '1,0': 'mountain' }; // unknown singular near-miss for 'mountains'
        const { container, rerender } = render(host({ hexCols: 3, hexRows: 1, terrain: stale }));
        expectScene(container, { cells: cellsWith(3, 1, ['plains', 'plains', 'plains']), warns: [[1, 0]] });

        const before = fillsOf(container);
        // Per-position tint: the same default base varies between two unpainted hexes.
        expect(before[0]).not.toBe(before[2]);

        rerender(host({ hexCols: 3, hexRows: 1, terrain: stale })); // same reference
        expect(fillsOf(container)).toEqual(before); // same props → byte-identical output

        rerender(host({ hexCols: 3, hexRows: 1, terrain: { '1,0': 'mountains' } }));
        expectScene(container, { cells: cellsWith(3, 1, ['plains', 'mountains', 'plains']), warns: [] });
        const painted = fillsOf(container);
        expect(painted[0]).toBe(before[0]); // untouched cells keep their bytes
        expect(painted[2]).toBe(before[2]);
        expect(painted[1]).not.toBe(before[1]);

        rerender(host({ hexCols: 3, hexRows: 1, terrain: {} })); // clearing repaints to default, no badges
        expectScene(container, { cells: cellsWith(3, 1, ['plains', 'plains', 'plains']), warns: [] });
    });
});
