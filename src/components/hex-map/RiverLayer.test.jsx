// @maintained-by-ai 2026-11-28
import { render } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import RiverLayer from './RiverLayer.jsx';
import { HEX_SIZE } from '../../config/outdoorConfig.js';
import { hexToPixel, buildWindingPathDescriptor } from '../../services/maps/hexMapUtils.js';

// Oracle discipline: expected geometry is DERIVED from the real converter, never
// hand-computed. Converter internals are owned by hexMapUtils.test.js — this file
// owns only that RiverLayer wires the converted output through verbatim, with the
// exact args it authors (HEX_SIZE, '#3A82D2', 2.5, wind 12). Everything asserted
// here is RiverLayer's own behavior: exact styling bytes, chain/isolated split,
// grid-boundary clamping, key dedup, no-op on empty input, and fail-soft skipping
// of malformed rows (backlog 2026-11-02 BD — junk rows must skip themselves with
// one console.error each, never throw and hard-lock the editor).
const SOFT_FILL = 'rgba(60, 130, 210, 0.35)';
const ISOLATED_FILL = 'rgba(60, 130, 210, 0.45)';

const windingOracle = hexes =>
    buildWindingPathDescriptor(hexes, HEX_SIZE, '#3A82D2', 2.5, 12).path;

const softChainFills = chain => chain.map(({ col, row }) => ({ col, row, fill: SOFT_FILL }));

// Exact-scene assertion: every rendered path/circle must be accounted for and
// every expected node must exist with its exact bytes.
function expectScene(container, { paths = [], fills = [] }) {
    const actualPaths = [...container.querySelectorAll('g.river-layer path')];
    const actualFills = [...container.querySelectorAll('g.river-layer circle')];

    expect(actualPaths).toHaveLength(paths.length);
    for (const [i, hexes] of paths.entries()) {
        expect(actualPaths[i]).toHaveAttribute('d', windingOracle(hexes));
        expect(actualPaths[i]).toHaveAttribute('stroke', '#3A82D2');
        expect(actualPaths[i]).toHaveAttribute('stroke-width', '2.5');
        expect(actualPaths[i]).toHaveAttribute('fill', 'none');
        expect(actualPaths[i]).toHaveAttribute('stroke-linecap', 'round');
        expect(actualPaths[i]).toHaveAttribute('stroke-linejoin', 'round');
    }

    expect(actualFills).toHaveLength(fills.length);
    for (const { col, row, fill } of fills) {
        const { x, y } = hexToPixel(col, row, HEX_SIZE);
        const circle = actualFills.find(c =>
            c.getAttribute('cx') === String(x) && c.getAttribute('cy') === String(y));
        expect(circle, `soft-fill circle at hex ${col},${row}`).toBeTruthy();
        expect(circle).toHaveAttribute('r', '4');
        expect(circle).toHaveAttribute('fill', fill);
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
        { name: 'undefined', rivers: undefined },
    ])('renders no layer when rivers is $name', ({ rivers }) => {
        const { container } = renderLayer({ rivers });
        expect(container.querySelector('g.river-layer')).not.toBeInTheDocument();
    });

    // One table over the single render path: valid topology arms plus
    // legacy/corrupt-doc arms. `errors` is the expected number of
    // console.error skips; every arm's full node list is checked exactly.
    it.each([
        {
            label: 'connects adjacent hexes into one winding path with soft fills',
            props: {},
            scene: {
                paths: [[{ col: 0, row: 0 }, { col: 1, row: 0 }, { col: 2, row: 0 }]],
                fills: softChainFills([{ col: 0, row: 0 }, { col: 1, row: 0 }, { col: 2, row: 0 }]),
            },
        },
        {
            label: 'draws an isolated hex as a standalone circle with no path',
            props: { rivers: ['5,5'] },
            scene: { paths: [], fills: [{ col: 5, row: 5, fill: ISOLATED_FILL }] },
        },
        {
            label: 'renders disconnected chains as independent paths and fills',
            props: { rivers: ['0,0', '3,3', '4,3'] },
            scene: {
                paths: [[{ col: 3, row: 3 }, { col: 4, row: 3 }]],
                fills: [
                    { col: 0, row: 0, fill: ISOLATED_FILL },
                    ...softChainFills([{ col: 3, row: 3 }, { col: 4, row: 3 }]),
                ],
            },
        },
        {
            label: 'deduplicates repeated river keys',
            props: { rivers: ['0,0', '0,0', '1,0'] },
            scene: {
                paths: [[{ col: 0, row: 0 }, { col: 1, row: 0 }]],
                fills: softChainFills([{ col: 0, row: 0 }, { col: 1, row: 0 }]),
            },
        },
        {
            label: 'does not connect river hexes across the grid boundary',
            props: { rivers: ['0,0', '1,0'], hexCols: 1 },
            scene: {
                paths: [],
                fills: [{ col: 0, row: 0, fill: ISOLATED_FILL }, { col: 1, row: 0, fill: ISOLATED_FILL }],
            },
        },
        {
            label: 'skips an object row, rendering the valid rows unchanged',
            props: { rivers: ['0,0', { col: 1, row: 0 }, '1,0'] },
            errors: 1,
            scene: {
                paths: [[{ col: 0, row: 0 }, { col: 1, row: 0 }]],
                fills: softChainFills([{ col: 0, row: 0 }, { col: 1, row: 0 }]),
            },
        },
        {
            label: 'skips a null row, rendering the valid rows unchanged',
            props: { rivers: ['0,0', null, '1,0'] },
            errors: 1,
            scene: {
                paths: [[{ col: 0, row: 0 }, { col: 1, row: 0 }]],
                fills: softChainFills([{ col: 0, row: 0 }, { col: 1, row: 0 }]),
            },
        },
        {
            label: 'skips a comma-less string row, rendering the valid rows unchanged',
            props: { rivers: ['0,0', 'junk', '1,0'] },
            errors: 1,
            scene: {
                paths: [[{ col: 0, row: 0 }, { col: 1, row: 0 }]],
                fills: softChainFills([{ col: 0, row: 0 }, { col: 1, row: 0 }]),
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
            fills: softChainFills([
                { col: 3, row: 5 }, { col: 4, row: 5 }, { col: 5, row: 6 },
                { col: 5, row: 7 }, { col: 5, row: 8 }, { col: 5, row: 5 }, { col: 6, row: 5 },
            ]),
        });
    });
});
