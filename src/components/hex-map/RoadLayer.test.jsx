// @maintained-by-ai 2026-11-28
import { render } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import RoadLayer from './RoadLayer.jsx';
import { HEX_SIZE } from '../../config/outdoorConfig.js';
import { buildWindingPathDescriptor } from '../../services/maps/hexMapUtils.js';

// Oracle discipline: expected geometry is DERIVED from the real converter, never
// hand-computed and never mocked. Converter internals are owned by
// hexMapUtils.test.js and the A*/repath state that produces roads is owned by the
// map state hook (#804) — this file owns only that RoadLayer wires converted
// output through verbatim with the exact args it authors (HEX_SIZE, '#A08060',
// 2, wind 10), plus its exact styling bytes, row-skipping, and fail-soft logging
// (backlog 2026-11-02 BD: junk rows skip themselves, never throw and hard-lock
// the editor). Oracle inputs are hand-typed { q, r } literals: if parseHexKey
// ever drifts on the 'q,r' fixture strings, rendered bytes diverge from oracle
// bytes and we catch it.
const windingOracle = points =>
    buildWindingPathDescriptor(points, HEX_SIZE, '#A08060', 2, 10).path;

const SKIP_LOG_PREFIX = 'parseHexKey: skipping malformed hex key';

// Exact-scene assertion: every rendered group/path must be accounted for and
// every expected node must exist with its exact bytes, in paint order.
function expectScene(container, roadPointLists) {
    expect(container.querySelector('g.road-layer')).toBeInTheDocument();
    const groups = [...container.querySelectorAll('g.road-layer > g')];
    expect(groups).toHaveLength(roadPointLists.length);
    expect(container.querySelectorAll('g.road-layer path')).toHaveLength(roadPointLists.length * 3);

    roadPointLists.forEach((points, i) => {
        const d = windingOracle(points);
        const paths = [...groups[i].querySelectorAll('path')];
        expect(paths).toHaveLength(3);
        const [shadow, main, centerline] = paths;

        for (const path of paths) {
            expect(path).toHaveAttribute('d', d);
            expect(path).toHaveAttribute('fill', 'none');
            expect(path).toHaveAttribute('stroke-linecap', 'round');
            expect(path).toHaveAttribute('stroke-linejoin', 'round');
        }

        expect(shadow).toHaveAttribute('stroke', 'rgba(0,0,0,0.2)');
        expect(shadow).toHaveAttribute('stroke-width', '4');
        expect(shadow).toHaveAttribute('transform', 'translate(0, 1)');

        expect(main).toHaveAttribute('stroke', '#A08060');
        expect(main).toHaveAttribute('stroke-width', '2');
        expect(main).toHaveAttribute('stroke-dasharray', 'none');
        expect(main.hasAttribute('transform')).toBe(false);

        expect(centerline).toHaveAttribute('stroke', '#C4A882');
        expect(centerline).toHaveAttribute('stroke-width', '0.6');
        expect(centerline).toHaveAttribute('stroke-dasharray', '3 4');
        expect(centerline).toHaveAttribute('opacity', '0.5');
        expect(centerline.hasAttribute('transform')).toBe(false);
    });
}

describe('RoadLayer', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    const roadA = { id: 'road-a', hexes: ['0,0', '1,0', '2,0'] };
    const roadAPoints = [{ col: 0, row: 0 }, { col: 1, row: 0 }, { col: 2, row: 0 }];
    const roadB = { id: 'road-b', hexes: ['3,0', '4,0', '5,0'] };
    const roadBPoints = [{ col: 3, row: 0 }, { col: 4, row: 0 }, { col: 5, row: 0 }];
    const baseProps = { roads: [roadA, roadB] };
    const baseScene = [roadAPoints, roadBPoints];

    // Host the layer inside a real <svg> (like the app does): bare <g>/<path> in
    // a div makes React log "unrecognized tag" errors that would contaminate the
    // console.error skip counts asserted below.
    const renderLayer = layerProps =>
        render(
            <svg>
                <RoadLayer {...baseProps} {...layerProps} />
            </svg>
        );

    it.each([
        { name: 'an empty array', roads: [] },
        { name: 'null', roads: null },
        { name: 'undefined', roads: undefined },
    ])('renders no layer when roads is $name', ({ roads }) => {
        const { container } = renderLayer({ roads });
        expect(container.querySelector('g.road-layer')).not.toBeInTheDocument();
    });

    // One table over the single render path: valid topology arms plus
    // legacy/corrupt-doc arms. `errors` is the expected number of
    // console.error skips; every arm's full node list is checked exactly.
    // Row-level junk (non-objects, missing/short hexes arrays) is skipped
    // SILENTLY by RoadLayer; only junk hex ENTRIES inside an otherwise-valid
    // row log — parseHexKey owns that message (pinned verbatim, never a
    // re-implemented validator regex).
    it.each([
        {
            label: 'renders one group of shadow/main/centerline paths per road',
            props: {},
            scene: baseScene,
        },
        {
            label: 'renders the shortest legal road of two hexes',
            props: { roads: [{ id: 'two-hex', hexes: ['0,0', '1,0'] }] },
            scene: [[{ col: 0, row: 0 }, { col: 1, row: 0 }]],
        },
        {
            label: 'silently skips short and malformed rows, rendering valid roads unchanged',
            props: {
                roads: [
                    { id: 'one-hex', hexes: ['0,0'] },
                    { id: 'empty', hexes: [] },
                    { id: 'no-hexes' },
                    { id: 'null-hexes', hexes: null },
                    { id: 'undef-hexes', hexes: undefined },
                    'not-a-road',
                    null,
                    42,
                    ...baseProps.roads,
                ],
            },
            scene: baseScene,
        },
        {
            label: 'skips malformed hex entries with one log each, keeping the surviving chain',
            props: {
                roads: [
                    { id: 'junk-hexes', hexes: [{ col: 0, row: 0 }, 'junk', 42] },
                    { id: 'partial', hexes: ['0,0', { col: 1, row: 0 }, '1,0'] },
                    ...baseProps.roads,
                ],
            },
            errors: 4,
            scene: [[{ col: 0, row: 0 }, { col: 1, row: 0 }], ...baseScene],
        },
        {
            label: 'leaves an empty layer when no road has a usable chain',
            props: {
                roads: [null, 'not-a-road', { id: 'one-hex', hexes: ['0,0'] }, { id: 'bad-hexes', hexes: ['bad', 'worse'] }],
            },
            errors: 2,
            scene: [],
        },
    ])('$label', ({ props, scene, errors = 0 }) => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const { container } = renderLayer(props);

        expect(errSpy).toHaveBeenCalledTimes(errors);
        for (const [i, args] of errSpy.mock.calls.entries()) {
            expect(args[0], `skip log ${i}`).toContain(SKIP_LOG_PREFIX);
        }

        expectScene(container, scene);
    });
});
