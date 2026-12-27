// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 01:04:42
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
//   - floorStyles known/junk config logic ............ config/floorStyles.test.js
//   - wallStyles known/junk config logic ............. config/wallStyles.test.js
//   - cavern contour MATH (union silhouette, room holes,
//     topology survival, determinism) ............... services/maps/cavernContours.test.js
// Coverage map: fill priority (bgFill > known floorStyle > theme face) -> test 1;
// pattern defs -> test 2; verbatim geometry + data-cell hitbox ids -> test 3;
// linear scaling -> test 4; wall verbatim + wall data-cell ids -> test 5;
// non-string row survival (the ONLY isWallRow coverage — effectiveWalls.test.js
// does not unit it) -> test 6; fog filter -> test 7 (it.each). The component is
// a pure props->DOM function with no state or memo, so re-render freshness is
// implied by the verbatim oracles. Decorative pattern internals (stone/grain
// rect coordinates) are NOT pinned — the behavioral contract is def existence +
// cell-aligned tile size.
// Cavern wall style (owner 2026-12-26): the built face is byte-identical
// (rect.wall-cell oracles above stay the contract); the cavern lane pins the
// RENDER face (one silhouette fill + rim path, fog over the traced set, junk
// fallback) -> cavern tests below.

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
    cell: rect.getAttribute('data-cell'),
    x: Number(rect.getAttribute('x')),
    y: Number(rect.getAttribute('y')),
    width: Number(rect.getAttribute('width')),
    height: Number(rect.getAttribute('height')),
}));

// Closed subpaths in a contour path — the `d` carries one `Z` per loop.
const subpathCount = (d) => d.split('Z').length - 1;

describe('GridAndWalls', () => {
    // Fill priority law (Item 7 F4 theme + owner ruling 2026-12-09 floor
    // materials): an AUTHORED bgFill is map content and outranks everything;
    // a KNOWN floorStyle inlines its pattern over the theme faces; with
    // neither (or a junk floorStyle) the rect carries NO inline fill, so the
    // theme-owned CSS faces in Map.css (.grid-bg: dark board / light
    // parchment) take over. The old `bgFill || '#1a1a1a'` inline hardcode is
    // what made the indoor board ignore the light theme.
    it('applies the fill priority: bgFill > known floorStyle > theme-owned face', () => {
        const painted = renderComponent({ gridSize: 2, bgFill: '#ff0000' });
        expect(painted.container.querySelector('rect.grid-bg')).toHaveStyle({ fill: '#ff0000' });

        const styled = renderComponent({ gridSize: 2, floorStyle: 'wood' });
        expect(styled.container.querySelector('rect.grid-bg')).toHaveStyle({ fill: 'url(#map-floor-wood)' });

        const both = renderComponent({ gridSize: 2, floorStyle: 'wood', bgFill: '#ff0000' });
        expect(both.container.querySelector('rect.grid-bg')).toHaveStyle({ fill: '#ff0000' });

        for (const bgFill of [undefined, '']) {
            const bare = renderComponent({ gridSize: 2, bgFill });
            const bg = bare.container.querySelector('rect.grid-bg');
            expect(bg).toHaveClass('grid-bg');
            expect(bg.getAttribute('style') || '').not.toContain('fill');
        }

        const junk = renderComponent({ gridSize: 2, floorStyle: 'marble' });
        expect(junk.container.querySelector('rect.grid-bg').getAttribute('style') || '').not.toContain('fill');
    });

    // Floor material lane (map-visual-polish Phase 2 item 13 + Phase 3 item
    // 15): every authored pattern def rides every mount — CSS decides which
    // face paints. The def must exist at the 2-cell tile size
    // (CELL_SIZE * 2 = 80, userSpaceOnUse) so the material stays cell-aligned;
    // the decorative stone/grain geometry inside is not pinned.
    it('carries a cell-aligned tile pattern def for every floor style', () => {
        const { container } = renderComponent({ gridSize: 2 });
        for (const style of FLOOR_STYLES) {
            const pattern = container.querySelector(`pattern#map-floor-${style}`);
            expect(pattern, `missing pattern def for floor style "${style}"`).not.toBeNull();
            expect(pattern.getAttribute('width')).toBe('80');
            expect(pattern.getAttribute('height')).toBe('80');
            expect(pattern.getAttribute('patternUnits')).toBe('userSpaceOnUse');
        }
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
        // data-cell="gx,gy" is the machine-readable cell contract automation
        // uses to locate cells by id instead of measuring grid-bg viewBox
        // math: row-major ids (a transposed sweep reads differently), each
        // matching its geometry exactly.
        const cells = Array.from(container.querySelectorAll('rect.grid-cell[data-cell]'));
        expect(cells.map((r) => r.getAttribute('data-cell'))).toEqual(['0,0', '1,0', '0,1', '1,1']);
        const cell = container.querySelector('rect.grid-cell[data-cell="1,1"]');
        expect(cell).toHaveAttribute('x', '40');
        expect(cell).toHaveAttribute('y', '40');
        expect(cell).toHaveAttribute('width', '40');
        expect(cell).toHaveAttribute('height', '40');
        // The empty walls set (helper default) paints no wall rects.
        expect(container.querySelectorAll('rect.wall-cell')).toHaveLength(0);
    });

    // Scaling law: a second data point pins linearity at the board extreme —
    // size = gridSize * CELL_SIZE, (gridSize + 1) lines per axis,
    // gridSize^2 cell hitboxes.
    it('scales the board linearly at gridSize=20', () => {
        const { container } = renderComponent({ gridSize: 20 });

        expect(bgFact(container)).toEqual({ x: '0', y: '0', width: '800', height: '800' });
        expect(container.querySelectorAll('line.grid-line')).toHaveLength(42);
        expect(container.querySelectorAll('rect.grid-cell[data-cell]')).toHaveLength(400);
    });

    it('renders wall cells verbatim from "gx,gy" keys, with data-cell ids', () => {
        const walls = new Set(['0,0', '2,1', '0,3']);
        const { container } = renderComponent({ gridSize: 4, walls });

        expect(wallFacts(container)).toEqual([
            { cell: '0,0', x: 0, y: 0, width: 40, height: 40 },
            { cell: '2,1', x: 80, y: 40, width: 40, height: 40 },
            { cell: '0,3', x: 0, y: 120, width: 40, height: 40 },
        ]);
        // A walled cell carries its id in ADDITION to (not instead of) the
        // background hitbox beneath it — both rects share data-cell="0,0".
        expect(container.querySelectorAll('rect[data-cell="0,0"]')).toHaveLength(2);
    });

    // bug-map-walls-unvalidated-nonstring-row-bricks-map-view: a document
    // poisoned before the server walls guard can carry foreign rows (the
    // repro persisted a numeric 5; the split below threw
    // `key.split is not a function` and the ErrorBoundary bricked the view on
    // EVERY mount). The render seam skips non-strings — survival, not
    // validation (authoring shape is enforced server-side). This is also the
    // ONLY isWallRow coverage: effectiveWalls.test.js does not unit it, and
    // useMapLoader.test.js cites this file for the render-seam seam.
    it('skips foreign non-string wall rows and renders the rest', () => {
        const walls = new Set(['1,1', 5, null, { a: 1 }]);
        const { container } = renderComponent({ gridSize: 4, walls });

        expect(wallFacts(container)).toEqual([{ cell: '1,1', x: 40, y: 40, width: 40, height: 40 }]);
        expect(container.querySelectorAll('line.grid-line')).toHaveLength(10);
    });

    // Wall visibility law: the GM (localhost) sees every wall; a player's view
    // hides walls inside fog; a map with no fog data renders everything (the
    // `fog?.has` optional chain is the only path the undefined-fog case walks).
    it.each([
        { isLocalhost: true, fog: ['0,0'], expected: ['0,0', '2,0'] },
        { isLocalhost: false, fog: ['0,0'], expected: ['2,0'] },
        { isLocalhost: false, fog: undefined, expected: ['0,0', '2,0'] },
    ])('applies fog filter for isLocalhost=$isLocalhost', ({ isLocalhost, fog, expected }) => {
        const { container } = renderComponent({
            gridSize: 3,
            walls: new Set(['0,0', '2,0']),
            isLocalhost,
            fog: fog ? new Set(fog) : fog,
        });

        expect(wallFacts(container).map((r) => r.cell)).toEqual(expected);
    });
});

// Cavern wall style lane (owner decision 2026-12-26): rendering-only twin of
// the floor-material lane. The contour MATH (union silhouette, holes,
// determinism) is owned by services/maps/cavernContours.test.js; this lane
// pins the RENDER face — one filled + one rim path per board, the fog law,
// and the built/junk fallbacks.
describe('GridAndWalls — cavern wall style', () => {
    it('traces the wall union as one filled silhouette + one rim path sharing the same d', () => {
        const { container } = renderComponent({
            gridSize: 6,
            walls: new Set(['1,1', '2,1', '3,1', '1,2', '3,2', '1,3', '2,3', '3,3']),
            wallStyle: 'cavern',
        });
        const fills = container.querySelectorAll('path.wall-cell-cavern');
        const rims = container.querySelectorAll('path.wall-cavern-rim');
        expect(fills).toHaveLength(1);
        expect(rims).toHaveLength(1);
        expect(fills[0]).toHaveAttribute('fill', 'url(#map-wall-cavern)');
        const d = fills[0].getAttribute('d');
        expect(d).not.toBeNull();
        // The room inside the ring is a hole loop — the silhouette carries
        // more than one closed subpath (outer + hole).
        expect(subpathCount(d)).toBeGreaterThanOrEqual(2);
        expect(rims[0]).toHaveAttribute('d', d);
        // The built rect face is absent in cavern mode.
        expect(container.querySelectorAll('rect.wall-cell')).toHaveLength(0);
    });

    it('paints nothing when the visible wall set is empty (player fog over every wall)', () => {
        const { container } = renderComponent({
            gridSize: 4,
            walls: new Set(['0,0', '2,0']),
            isLocalhost: false,
            fog: new Set(['0,0', '2,0']),
            wallStyle: 'cavern',
        });
        expect(container.querySelectorAll('path.wall-cell-cavern')).toHaveLength(0);
        expect(container.querySelectorAll('path.wall-cavern-rim')).toHaveLength(0);
    });

    it('traces only the visible set for a player (fogged walls leave the silhouette)', () => {
        const walls = new Set(['0,0', '1,0', '4,4']);
        const gm = renderComponent({ gridSize: 6, walls, wallStyle: 'cavern' });
        const player = renderComponent({ gridSize: 6, walls, isLocalhost: false, fog: new Set(['4,4']), wallStyle: 'cavern' });
        const gmD = gm.container.querySelector('path.wall-cell-cavern').getAttribute('d');
        const playerD = player.container.querySelector('path.wall-cell-cavern').getAttribute('d');
        // The fogged boulder (4,4) is gone from the player's silhouette —
        // one fewer closed subpath (GM: run + boulder = 2; player: run = 1),
        // and the strings differ.
        expect(playerD).not.toBe(gmD);
        expect(subpathCount(playerD)).toBe(subpathCount(gmD) - 1);
    });

    it('carries the rock pattern def only in cavern mode', () => {
        const cavern = renderComponent({ gridSize: 2, wallStyle: 'cavern' });
        const pattern = cavern.container.querySelector('pattern#map-wall-cavern');
        expect(pattern).not.toBeNull();
        expect(pattern.getAttribute('width')).toBe('80');
        expect(pattern.getAttribute('patternUnits')).toBe('userSpaceOnUse');

        const built = renderComponent({ gridSize: 2 });
        expect(built.container.querySelector('pattern#map-wall-cavern')).toBeNull();
    });

    it('absent or junk wallStyle renders the built rects (content-wins guard)', () => {
        for (const wallStyle of [undefined, 'marble', 42]) {
            const { container } = renderComponent({
                gridSize: 4,
                walls: new Set(['0,0', '1,1']),
                wallStyle,
            });
            expect(container.querySelectorAll('rect.wall-cell')).toHaveLength(2);
            expect(container.querySelectorAll('path.wall-cell-cavern')).toHaveLength(0);
        }
    });
});