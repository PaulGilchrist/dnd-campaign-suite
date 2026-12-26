// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
import { render } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import RiverLayer from './RiverLayer.jsx';
import { HEX_SIZE } from '../../config/outdoorConfig.js';
import { hexToPixel, buildWindingPathDescriptor } from '../../services/maps/hexMapUtils.js';

// Oracle discipline: expected geometry is DERIVED from the real converter, never
// hand-computed. Converter/validator internals are owned by hexMapUtils.test.js —
// isValidHexKey's full rejection matrix, decomposeHexChain, and the winding
// goldens all live there — so this file needs only ONE representative malformed
// row to prove the layer-level fail-soft (backlog 2026-11-02 BD: junk rows must
// skip themselves with one console.error each, never throw and hard-lock the
// editor). What this file owns is RiverLayer's own behavior: exact styling bytes,
// the bank stroke UNDER each water stroke (river look law, Phase 1 2026-12-09),
// chain/isolated split, disconnected-chain grouping, grid-boundary clamping, key
// dedup, and the no-op on empty input. Every HexMap.* test stubs this component,
// so this file is the only place its rendered output is proved.
const RIVER_WATER = '#3A82D2';
const RIVER_BANK = '#2E5E8C';
const RIVER_WATER_WIDTH = '3';
const RIVER_BANK_WIDTH = '4.6';
const POND_FILL = 'rgba(74, 142, 214, 0.5)';
const POND_STROKE = 'rgba(46, 94, 140, 0.5)';

const windingOracle = hexes =>
    buildWindingPathDescriptor(hexes, HEX_SIZE, RIVER_WATER, 3, 12).path;

// Exact-scene assertion: every rendered path/pond must be accounted for and
// every expected node must exist with its exact bytes. Each expected segment
// renders as a bank stroke THEN a water stroke over the same geometry (DOM order
// = paint order, banking the water stroke underneath).
function expectScene(container, { paths = [], ponds = [] }) {
    const actualPaths = [...container.querySelectorAll('g.river-layer path')];
    const actualPonds = [...container.querySelectorAll('g.river-layer circle')];

    expect(actualPaths).toHaveLength(paths.length * 2);
    paths.forEach((hexes, i) => {
        const d = windingOracle(hexes);
        const bank = actualPaths[i * 2];
        const water = actualPaths[i * 2 + 1];
        expect(bank).toHaveAttribute('d', d);
        expect(bank).toHaveAttribute('stroke', RIVER_BANK);
        expect(bank).toHaveAttribute('stroke-width', RIVER_BANK_WIDTH);
        expect(bank).toHaveAttribute('fill', 'none');
        expect(bank).toHaveAttribute('stroke-linecap', 'round');
        expect(bank).toHaveAttribute('stroke-linejoin', 'round');
        expect(bank).toHaveAttribute('opacity', '0.75');
        expect(water).toHaveAttribute('d', d);
        expect(water).toHaveAttribute('stroke', RIVER_WATER);
        expect(water).toHaveAttribute('stroke-width', RIVER_WATER_WIDTH);
        expect(water).toHaveAttribute('fill', 'none');
        expect(water).toHaveAttribute('stroke-linecap', 'round');
        expect(water).toHaveAttribute('stroke-linejoin', 'round');
    });

    expect(actualPonds).toHaveLength(ponds.length);
    for (const { col, row } of ponds) {
        const { x, y } = hexToPixel(col, row, HEX_SIZE);
        const pond = actualPonds.find(c =>
            c.getAttribute('cx') === String(x) && c.getAttribute('cy') === String(y));
        expect(pond, `pond circle at hex ${col},${row}`).toBeTruthy();
        expect(pond).toHaveAttribute('r', '5.5');
        expect(pond).toHaveAttribute('fill', POND_FILL);
        expect(pond).toHaveAttribute('stroke', POND_STROKE);
        expect(pond).toHaveAttribute('stroke-width', '1');
    }
}

describe('RiverLayer', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    const baseProps = { rivers: ['0,0', '1,0', '2,0'], hexCols: 10, hexRows: 10 };
    // Host the layer inside a real <svg> (like the app does): bare <g>/<path>/
    // <circle> in a div makes React log "unrecognized tag" errors that would
    // contaminate the console.error skip counts asserted below.
    const renderLayer = layerProps =>
        render(
            <svg>
                <RiverLayer {...baseProps} {...layerProps} />
            </svg>
        );

    it.each([
        { name: 'an empty array', rivers: [] },
        { name: 'null', rivers: null },
    ])('renders no layer when rivers is $name', ({ rivers }) => {
        const { container } = renderLayer({ rivers });
        expect(container.querySelector('g.river-layer')).not.toBeInTheDocument();
    });

    // One table over the single render path: valid topology arms plus
    // legacy/corrupt-doc arms. `errors` is the expected number of
    // console.error skips; every arm's full node list is checked exactly.
    it.each([
        {
            label: 'connects adjacent hexes into one winding path with bank+water strokes and no stain dots',
            props: {},
            scene: {
                paths: [[{ col: 0, row: 0 }, { col: 1, row: 0 }, { col: 2, row: 0 }]],
                ponds: [],
            },
        },
        {
            label: 'draws an isolated hex as a pond circle with no path',
            props: { rivers: ['5,5'] },
            scene: { paths: [], ponds: [{ col: 5, row: 5 }] },
        },
        {
            label: 'keeps two disconnected multi-hex chains independent and ponds the isolated hex',
            props: { rivers: ['0,0', '1,0', '4,4', '5,4', '2,8'] },
            scene: {
                paths: [
                    [{ col: 0, row: 0 }, { col: 1, row: 0 }],
                    [{ col: 4, row: 4 }, { col: 5, row: 4 }],
                ],
                ponds: [{ col: 2, row: 8 }],
            },
        },
        {
            label: 'deduplicates repeated river keys',
            props: { rivers: ['0,0', '0,0', '1,0'] },
            scene: {
                paths: [[{ col: 0, row: 0 }, { col: 1, row: 0 }]],
                ponds: [],
            },
        },
        {
            label: 'does not connect river hexes across the grid boundary',
            props: { rivers: ['0,0', '1,0'], hexCols: 1 },
            scene: {
                paths: [],
                ponds: [{ col: 0, row: 0 }, { col: 1, row: 0 }],
            },
        },
        {
            // One representative junk shape: WHICH shapes are malformed is
            // hexMapUtils.test.js's isValidHexKey matrix; RiverLayer owns the
            // skip-and-continue + one console.error per bad row. Object rows are
            // the real legacy corruption (backlog 2026-11-02 BD).
            label: 'skips a malformed row with one console.error, rendering the valid rows unchanged',
            props: { rivers: ['0,0', { col: 1, row: 0 }, '1,0'] },
            errors: 1,
            scene: {
                paths: [[{ col: 0, row: 0 }, { col: 1, row: 0 }]],
                ponds: [],
            },
        },
        {
            label: 'skips every row when all are malformed, leaving no layer',
            props: { rivers: [{ col: 0, row: 0 }, 42] },
            errors: 2,
            scene: null,
        },
    ])('$label', ({ props, scene, errors = 0 }) => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const { container } = renderLayer(props);

        expect(errSpy).toHaveBeenCalledTimes(errors);
        for (const [i, args] of errSpy.mock.calls.entries()) {
            expect(args[0], `skip log ${i}`).toContain('RiverLayer: skipping malformed river entry');
        }

        if (scene) {
            expectScene(container, scene);
        } else {
            expect(container.querySelector('g.river-layer')).not.toBeInTheDocument();
        }
    });

    // bug-river-branches-dropped-by-orderHexPath: a BRANCHING chain keeps
    // every hex on a stroke. The stem (3,5)-(6,5) with the tributary
    // (5,6)-(5,8) hanging off it forks at (4,5) and (5,6) (the hex-lattice
    // diagonal makes both stem-adjacent hexes degree-3), so the chain
    // decomposes into six corridor strokes; the old single-spine orderHexPath
    // emitted ONE path and left the tributary fills disconnected.
    it('draws one stroke per corridor for a branching chain', () => {
        const { container } = renderLayer({ rivers: ['3,5', '4,5', '5,5', '6,5', '5,6', '5,7', '5,8'] });
        expectScene(container, {
            paths: [
                [{ col: 3, row: 5 }, { col: 4, row: 5 }],
                [{ col: 4, row: 5 }, { col: 5, row: 5 }],
                [{ col: 4, row: 5 }, { col: 5, row: 6 }],
                [{ col: 5, row: 6 }, { col: 5, row: 7 }, { col: 5, row: 8 }],
                [{ col: 5, row: 6 }, { col: 5, row: 5 }],
                [{ col: 5, row: 5 }, { col: 6, row: 5 }],
            ],
            ponds: [],
        });
    });
});