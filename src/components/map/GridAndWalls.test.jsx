// @maintained-by-ai 2026-11-28
import { render } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import GridAndWalls from './GridAndWalls.jsx';
import { FLOOR_STYLES } from '../../config/floorStyles.js';

// GridAndWalls unit lane: square-map grid + wall cells rendered from map-data
// props, exact bytes. Pinned bytes assume CELL_SIZE === 40 (src/config/mapConfig.js).
// Distinct from hex-map GridLayer lanes (different component family — hex grid).
// Not owned (owner cited):
//   - mounted SVG, zoom/pan, wall click-editing .... Map.test.jsx / Map-tool-handlers.test.jsx
//   - fog shape rectangles ........................... FogOverlay.test.jsx
//   - placed items hidden under fog .................. PlacedItems-fog.test.jsx
//   - isWallRow unit branches ......................... services/maps/effectiveWalls.test.js
// Coverage map: theme bgFill rule -> test 1; size/line-count scaling -> test 2;
// verbatim geometry at gridSize=2 -> test 3; wall verbatim + non-string survival
// -> tests 4-5; fog filter -> test 6; data-cell affordances (bg cells incl.
// 20x20 scaling and empty-walls negative, wall ids) -> tests 7-8. The component
// is a pure props->DOM function with no state or memo, so re-render freshness is
// implied by the verbatim oracles and no longer pinned separately.

const gridElement = (props) => (
    <svg>
        <GridAndWalls walls={new Set()} {...props} />
    </svg>
);

const renderComponent = (props) => render(gridElement(props));

const bgFact = (container) => {
    const rect = container.querySelector('rect.grid-bg');
    return {
        x: rect.getAttribute('x'),
        y: rect.getAttribute('y'),
        width: rect.getAttribute('width'),
        height: rect.getAttribute('height'),
    };
};

const lineFacts = (container) => Array.from(container.querySelectorAll('line.grid-line')).map((line) => ({
    x1: Number(line.getAttribute('x1')),
    y1: Number(line.getAttribute('y1')),
    x2: Number(line.getAttribute('x2')),
    y2: Number(line.getAttribute('y2')),
}));

const wallFacts = (container) => Array.from(container.querySelectorAll('rect.wall-cell')).map((rect) => ({
    x: Number(rect.getAttribute('x')),
    y: Number(rect.getAttribute('y')),
    width: Number(rect.getAttribute('width')),
    height: Number(rect.getAttribute('height')),
}));

describe('GridAndWalls', () => {
    // Item 7 F4 theme law, both sides of one rule: an authored bgFill is content
    // and always paints; WITHOUT one the rect carries no inline fill, so the
    // theme-owned CSS faces in Map.css (.grid-bg: dark board / light parchment)
    // take over. The old `bgFill || '#1a1a1a'` inline hardcode is what made the
    // indoor board ignore the light theme.
    it('paints an authored bgFill verbatim and leaves the face theme-owned when there is none', () => {
        const { container } = renderComponent({ gridSize: 2, bgFill: '#ff0000' });
        expect(container.querySelector('rect.grid-bg')).toHaveStyle({ fill: '#ff0000' });

        for (const bgFill of [undefined, '']) {
            const bare = renderComponent({ gridSize: 2, bgFill });
            const bg = bare.container.querySelector('rect.grid-bg');
            expect(bg).toHaveClass('grid-bg');
            expect(bg.getAttribute('style') || '').not.toContain('fill');
        }
    });

    // Flagstone floor (map-visual-polish Phase 2 item 13): the pattern defs
    // ride every mount (CSS decides pattern vs parchment; an authored bgFill
    // inlines over both). Cell-aligned stones: 2px mortar seam per side on a
    // 2-cell tile.
    it('carries the flagstone floor pattern defs with cell-aligned stones', () => {
        const { container } = renderComponent({ gridSize: 4 });
        const pattern = container.querySelector('pattern#map-floor-stone');
        expect(pattern).not.toBeNull();
        expect(pattern.getAttribute('width')).toBe('80');
        expect(pattern.getAttribute('height')).toBe('80');
        expect(pattern.getAttribute('patternUnits')).toBe('userSpaceOnUse');
        const rects = Array.from(pattern.querySelectorAll('rect'));
        expect(rects).toHaveLength(5); // mortar bed + four stones
        const stones = rects.slice(1).map((r) => ({
            x: Number(r.getAttribute('x')),
            y: Number(r.getAttribute('y')),
            w: Number(r.getAttribute('width')),
        }));
        expect(stones).toEqual([
            { x: 2, y: 2, w: 36 },
            { x: 42, y: 2, w: 36 },
            { x: 2, y: 42, w: 36 },
            { x: 42, y: 42, w: 36 },
        ]);
    });

    // Floor material lane (audit item 15): all four authored patterns ride
    // every mount; a KNOWN floorStyle inlines over the theme face and an
    // authored bgFill still outranks it; junk falls to the theme face.
    it('carries all four floor-style patterns', () => {
        const { container } = renderComponent({ gridSize: 2 });
        for (const style of FLOOR_STYLES) {
            expect(container.querySelector(`pattern#map-floor-${style}`)).not.toBeNull();
        }
    });

    it('inlines an authored known floorStyle; bgFill outranks it; junk falls through', () => {
        const styled = renderComponent({ gridSize: 2, floorStyle: 'wood' });
        expect(styled.container.querySelector('rect.grid-bg')).toHaveStyle({ fill: 'url(#map-floor-wood)' });

        const both = renderComponent({ gridSize: 2, floorStyle: 'wood', bgFill: '#ff0000' });
        expect(both.container.querySelector('rect.grid-bg')).toHaveStyle({ fill: '#ff0000' });

        const junk = renderComponent({ gridSize: 2, floorStyle: 'marble' });
        expect(junk.container.querySelector('rect.grid-bg').getAttribute('style') || '').not.toContain('fill');
    });

    it.each([
        { gridSize: 1, size: 40, lines: 4 },
        { gridSize: 20, size: 800, lines: 42 },
    ])('renders a $size px background and exactly $lines grid lines at gridSize=$gridSize', ({ gridSize, size, lines }) => {
        const { container } = renderComponent({ gridSize });
        const bg = container.querySelector('rect.grid-bg');
        expect(bg).toHaveAttribute('width', String(size));
        expect(bg).toHaveAttribute('height', String(size));
        expect(container.querySelectorAll('line.grid-line')).toHaveLength(lines);
    });

    it('renders grid geometry verbatim at gridSize=2', () => {
        const { container } = renderComponent({ gridSize: 2 });

        expect(bgFact(container)).toEqual({ x: '0', y: '0', width: '80', height: '80' });
        expect(lineFacts(container)).toEqual([
            { x1: 0, y1: 0, x2: 0, y2: 80 },
            { x1: 40, y1: 0, x2: 40, y2: 80 },
            { x1: 80, y1: 0, x2: 80, y2: 80 },
            { x1: 0, y1: 0, x2: 80, y2: 0 },
            { x1: 0, y1: 40, x2: 80, y2: 40 },
            { x1: 0, y1: 80, x2: 80, y2: 80 },
        ]);
    });

    it('renders wall cells verbatim from "gx,gy" keys', () => {
        const walls = new Set(['0,0', '2,1', '0,3']);
        const { container } = renderComponent({ gridSize: 4, walls });

        expect(wallFacts(container)).toEqual([
            { x: 0, y: 0, width: 40, height: 40 },
            { x: 80, y: 40, width: 40, height: 40 },
            { x: 0, y: 120, width: 40, height: 40 },
        ]);
    });

    // bug-map-walls-unvalidated-nonstring-row-bricks-map-view: a document
    // poisoned before the server walls guard can carry foreign rows (the
    // repro persisted a numeric 5; the split below threw
    // `key.split is not a function` and the ErrorBoundary bricked the view on
    // EVERY mount). The render seam skips non-strings — survival, not
    // validation (authoring shape is enforced server-side). This is also the
    // ONLY isWallRow coverage: effectiveWalls.test.js does not unit it.
    it('skips foreign non-string wall rows and renders the rest', () => {
        const walls = new Set(['1,1', 5, null, { a: 1 }]);
        const { container } = renderComponent({ gridSize: 4, walls });

        expect(wallFacts(container)).toEqual([{ x: 40, y: 40, width: 40, height: 40 }]);
        expect(container.querySelectorAll('line.grid-line')).toHaveLength(10);
    });

    it.each([
        { isLocalhost: true, fog: ['0,0'], expected: ['0,0', '80,0'] },
        { isLocalhost: false, fog: ['0,0'], expected: ['80,0'] },
        { isLocalhost: false, fog: undefined, expected: ['0,0', '80,0'] },
    ])('applies fog filter for isLocalhost=$isLocalhost', ({ isLocalhost, fog, expected }) => {
        const { container } = renderComponent({
            gridSize: 3,
            walls: new Set(['0,0', '2,0']),
            isLocalhost,
            fog: fog ? new Set(fog) : fog,
        });

        expect(wallFacts(container).map((r) => `${r.x},${r.y}`)).toEqual(expected);
    });

    describe('data-cell identifiers (automation affordance)', () => {
        it('stamps data-cell="gx,gy" on every background cell, scaling to 400 at 20x20', () => {
            const { container } = renderComponent({ gridSize: 3 });
            const cells = Array.from(container.querySelectorAll('rect.grid-cell[data-cell]'));

            expect(cells).toHaveLength(9);
            // Row-major sweep, ids match geometry exactly.
            expect(cells.map((r) => r.getAttribute('data-cell'))).toEqual([
                '0,0', '1,0', '2,0',
                '0,1', '1,1', '2,1',
                '0,2', '1,2', '2,2',
            ]);
            const cell = container.querySelector('rect.grid-cell[data-cell="2,1"]');
            expect(cell).toHaveAttribute('x', '80');
            expect(cell).toHaveAttribute('y', '40');
            expect(cell).toHaveAttribute('width', '40');
            expect(cell).toHaveAttribute('height', '40');
            // An empty walls set (the helper default) paints no wall rects.
            expect(container.querySelectorAll('rect.wall-cell')).toHaveLength(0);

            const wide = renderComponent({ gridSize: 20 });
            expect(wide.container.querySelectorAll('rect.grid-cell[data-cell]')).toHaveLength(400);
            expect(wide.container.querySelector('rect.grid-cell[data-cell="19,19"]')).toHaveAttribute('x', '760');
        });

        it('stamps data-cell on wall rects so rect.wall-cell[data-cell="x,y"] locates them', () => {
            const { container } = renderComponent({ gridSize: 8, walls: new Set(['2,3', '7,0']) });

            const wall = container.querySelector('rect.wall-cell[data-cell="2,3"]');
            expect(wall).toBeInTheDocument();
            expect(wall).toHaveAttribute('x', '80');
            expect(wall).toHaveAttribute('y', '120');
            expect(container.querySelector('rect.wall-cell[data-cell="7,0"]')).toBeInTheDocument();
            expect(container.querySelector('rect.wall-cell[data-cell="0,7"]')).toBeNull();
            // Walls carry ids in addition to (not instead of) the background cells.
            expect(container.querySelectorAll('rect[data-cell="2,3"]')).toHaveLength(2);
        });
    });
});
