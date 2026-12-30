// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 15:45:09
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import PartyMarkerLayer from './PartyMarkerLayer.jsx';
import { hexToPixel, hexToSVGPath } from '../../services/maps/hexMapUtils.js';

// Unit-contract file for PartyMarkerLayer: render guard, hex-center wiring,
// prop-driven menu visibility/actions, the viewport clamp on both menu faces,
// and the drag lane. The right-click GESTURE (pointer capture seam, menu
// mounting through the svg root) is owned by
// PartyMarkerLayer.context-menu-real-mouse.test.jsx — not duplicated here.

// House convention (RiverLayer.test.jsx): the console.error spy in the
// rejection-lane pin below is restored here, not by hand.
afterEach(() => {
    vi.restoreAllMocks();
});

const HEX_SIZE = 30;
// 1200×941 visible world rect — the same jsdom analog the POIContextMenu
// viewport-clamp tier uses (its live 941-px viewport measurement).
const BOUNDS = { left: 0, top: 0, right: 1200, bottom: 941 };

function makeProps(overrides = {}) {
    return {
        position: { col: 0, row: 0 },
        HEX_SIZE,
        hexCols: 10,
        hexRows: 10,
        onPositionChange: vi.fn(),
        onEncounter: vi.fn(),
        onCamp: vi.fn(),
        onCancelTravel: vi.fn(),
        travelMode: 'inactive',
        svgRef: { current: null },
        contextMenuOpen: false,
        ...overrides,
    };
}

function renderMarker(overrides = {}) {
    const props = makeProps(overrides);
    const view = render(<PartyMarkerLayer {...props} />);
    return { props, ...view };
}

// Transport fake only: jsdom does not implement the SVG CTM DOM APIs
// (createSVGPoint / getScreenCTM). Contains no hex-math — the component's
// real pixelToHexSnapped conversion runs un-mocked on the returned point.
function createMockSvg(svgPoint) {
    return {
        current: {
            createSVGPoint: vi.fn(() => ({
                matrixTransform: vi.fn(() => svgPoint),
            })),
            getScreenCTM: vi.fn(() => ({
                inverse: vi.fn(() => null),
            })),
        },
    };
}

function simulateDrag({ travelMode = 'inactive', button = 0, svgPoint = { x: 60, y: 60 } } = {}) {
    const { props, ...view } = renderMarker({ travelMode, svgRef: createMockSvg(svgPoint) });
    const path = view.container.querySelector('g.party-marker-layer path');
    fireEvent.pointerDown(path, { button, clientX: 100, clientY: 100 });
    return {
        props,
        move: () => fireEvent.pointerMove(document, { clientX: 200, clientY: 200 }),
        release: () => fireEvent.pointerUp(document),
    };
}

// Viewport-clamp pin helpers (house shape, POIContextMenu.viewport-clamp.
// test.jsx): the panel rect is the FIRST rect inside .party-context-menu
// (the transparent hit rect follows); attrs are read as numbers.
const panelRect = (container) => container.querySelector('.party-context-menu rect');
const rectAttrs = (el) => ['x', 'y', 'width', 'height'].reduce(
    (acc, a) => ({ ...acc, [a]: Number(el.getAttribute(a)) }), {});

describe('PartyMarkerLayer', () => {
    describe('rendering', () => {
        it('renders nothing when position is null or undefined', () => {
            const { container: c1 } = renderMarker({ position: null });
            expect(c1.querySelector('g.party-marker-layer')).not.toBeInTheDocument();

            const { container: c2 } = renderMarker({ position: undefined });
            expect(c2.querySelector('g.party-marker-layer')).not.toBeInTheDocument();
        });

        it('renders the P marker at the hex center given by the real converter', () => {
            const { container } = renderMarker({ position: { col: 5, row: 3 } });
            const oracle = hexToPixel(5, 3, HEX_SIZE);

            const text = container.querySelector('g.party-marker-layer text');
            expect(text).toHaveTextContent('P');
            expect(text.getAttribute('x')).toBe(String(oracle.x));
            expect(text.getAttribute('text-anchor')).toBe('middle');
            expect(parseFloat(text.getAttribute('y'))).toBeGreaterThan(oracle.y);

            // Hex shape itself is owned by hexToSVGPath (hexMapUtils.test.js) —
            // verify the layer wires the converted center through, verbatim.
            const path = container.querySelector('g.party-marker-layer path');
            expect(path.getAttribute('d')).toBe(hexToSVGPath(oracle.x, oracle.y, HEX_SIZE));
        });
    });

    describe('context menu', () => {
        it.each([
            { travelMode: 'inactive', open: true, visible: ['Start Encounter'], hidden: ['Camp Here', 'End Travel'] },
            { travelMode: 'active', open: true, visible: ['Camp Here', 'End Travel'], hidden: ['Start Encounter'] },
            // Closed case per branch: pins the contextMenuOpen guard on BOTH
            // menu IIFEs (the inactive branch's guard is otherwise unexercised).
            { travelMode: 'inactive', open: false, visible: [], hidden: ['Start Encounter', 'Camp Here', 'End Travel'] },
            { travelMode: 'active', open: false, visible: [], hidden: ['Start Encounter', 'Camp Here', 'End Travel'] },
        ])('shows the $travelMode menu only when open ($open)', ({ travelMode, open, visible, hidden }) => {
            renderMarker({ contextMenuOpen: open, travelMode, position: { col: 5, row: 3 } });
            for (const item of visible) {
                expect(screen.getByText(item)).toBeInTheDocument();
            }
            for (const item of hidden) {
                expect(screen.queryByText(item)).not.toBeInTheDocument();
            }
        });

        it('Start Encounter fires the async onEncounter hook at the marker position and catches its rejection loudly; the menu stays usable', async () => {
            const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            const boom = new Error('generator exploded');
            // onEncounter is the ASYNC encounter-generator hook (HexMap passes
            // useEncounterGeneration's handleStartEncounter): a throw REJECTS the
            // returned promise. The component must catch it with a loud
            // console.error — regression pin for the dropped unhandled rejection
            // (test-maintain-backlog run2#3446).
            const onEncounterCalls = [];
            const onEncounter = (...args) => {
                onEncounterCalls.push(args);
                return Promise.reject(boom);
            };
            const { container } = renderMarker({ contextMenuOpen: true, travelMode: 'inactive', position: { col: 5, row: 3 }, onEncounter });

            fireEvent.click(container.querySelector('.party-menu-hit'));

            // The call rides the marker position; the fired console.error IS the
            // proof the rejection handler ran (a dropped rejection would leave
            // the spy silent and the rejection unhandled — both fail this test).
            expect(onEncounterCalls).toEqual([[5, 3]]);
            await vi.waitFor(() => expect(errSpy).toHaveBeenCalledTimes(1));
            expect(errSpy.mock.calls[0][0]).toContain('[PartyMarkerLayer]');
            expect(errSpy.mock.calls[0][1]).toBe(boom);

            // The component keeps functioning after the caught rejection: the
            // marker and menu survive, and a second hit is caught the same way.
            expect(container.querySelector('g.party-marker-layer')).toBeInTheDocument();
            expect(screen.getByText('Start Encounter')).toBeInTheDocument();
            fireEvent.click(container.querySelector('.party-menu-hit'));
            await vi.waitFor(() => expect(errSpy).toHaveBeenCalledTimes(2));
            expect(onEncounterCalls).toEqual([[5, 3], [5, 3]]);
        });

        // Viewport clamp — the POI menu's shipped law (POIContextMenu.jsx,
        // pinned by POIContextMenu.viewport-clamp.test.jsx): both party menu
        // faces anchor at cx + 15 with NO edge tolerance of their own, so a
        // marker near the right/bottom edge of the visible viewBox used to
        // render its menu clipped/off-screen (bug-list Batch #501,
        // PartyMarkerLayer.jsx:154/:180). The clamp pulls the ENTIRE box back
        // in by its own width/height; no viewPortBounds → raw anchor verbatim.
        describe('viewport clamp (the POI menu family standard)', () => {
            it('inactive menu: a marker at the RIGHT edge clamps the panel to right − width − 4', () => {
                // col=21 row=10 → cx = 30√3·21 ≈ 1091.2 → raw menuX ≈ 1106.2,
                // past the 1056 fold (1200 − 140 − 4). row=10 keeps cy = 450,
                // so the Y anchor (435) already fits and rides verbatim.
                const { container } = renderMarker({
                    position: { col: 21, row: 10 }, hexCols: 30, hexRows: 30,
                    contextMenuOpen: true, travelMode: 'inactive', viewPortBounds: BOUNDS,
                });
                const rect = rectAttrs(panelRect(container));
                expect(rect.x).toBe(1056);
                expect(rect.x + rect.width).toBeLessThanOrEqual(BOUNDS.right);
                expect(rect.y).toBe(435);
                expect(rect.y + rect.height).toBeLessThanOrEqual(BOUNDS.bottom);
            });

            it('travel menu: a marker below the BOTTOM edge clamps the panel to bottom − height − 4', () => {
                // col=19 row=22 → cy = 990 → raw menuY = 955, past the 867
                // fold (941 − 70 − 4). Row 22 is even: cx = 30√3·19 ≈ 987.3 →
                // raw menuX ≈ 1002.3 already fits (≤ 1036) and rides verbatim.
                const { container } = renderMarker({
                    position: { col: 19, row: 22 }, hexCols: 30, hexRows: 30,
                    contextMenuOpen: true, travelMode: 'active', viewPortBounds: BOUNDS,
                });
                const rect = rectAttrs(panelRect(container));
                expect(rect.y).toBe(867);
                expect(rect.y + rect.height).toBeLessThanOrEqual(BOUNDS.bottom);
                expect(rect.x + rect.width).toBeLessThanOrEqual(BOUNDS.right);
            });

            it('marker above-RIGHT of the viewport: top AND right clamps pull the panel back in', () => {
                // col=21 row=0 → raw anchor (≈1106.2, −15): past the right
                // fold AND above the top — both brackets fire on the 140×30.
                const { container } = renderMarker({
                    position: { col: 21, row: 0 }, hexCols: 30, hexRows: 30,
                    contextMenuOpen: true, travelMode: 'inactive', viewPortBounds: BOUNDS,
                });
                const rect = rectAttrs(panelRect(container));
                expect(rect.x).toBe(1056); // right − 140 − 4
                expect(rect.y).toBe(4);    // top + 4
                expect(rect.x + rect.width).toBeLessThanOrEqual(BOUNDS.right);
                expect(rect.y + rect.height).toBeLessThanOrEqual(BOUNDS.bottom);
            });

            it.each([
                { name: 'the raw anchor already fits', bounds: BOUNDS },
                { name: 'the host passes no viewPortBounds', bounds: null },
            ])('raw anchor is kept verbatim when %s', ({ bounds }) => {
                // col=5 row=3 → center (≈285.8, 135): the inactive anchor
                // (cx + 15, cy − 15) sits inside every bracket on both axes.
                const { container } = renderMarker({
                    position: { col: 5, row: 3 }, contextMenuOpen: true, viewPortBounds: bounds,
                });
                const c = hexToPixel(5, 3, HEX_SIZE);
                expect(rectAttrs(panelRect(container)))
                    .toEqual({ x: c.x + 15, y: c.y - 15, width: 140, height: 30 });
            });
        });
    });

    describe('dragging', () => {
        it('reports the snapped hex while dragging and stops after release', () => {
            const { props, move, release } = simulateDrag();
            move();
            expect(props.onPositionChange).toHaveBeenCalledWith({ col: 1, row: 1 });
            release();
            move();
            expect(props.onPositionChange).toHaveBeenCalledTimes(1);
        });

        it.each([
            { label: 'right-click', opts: { button: 2 } },
            { label: 'travel active', opts: { travelMode: 'active' } },
            { label: 'drop outside map bounds', opts: { svgPoint: { x: 3000, y: 3000 } } },
        ])('does not move the marker on $label', ({ opts }) => {
            const { props, move, release } = simulateDrag(opts);
            move();
            release();
            expect(props.onPositionChange).not.toHaveBeenCalled();
        });
    });

    // GM ghost (hex-crawl-travel-rework Phase 2, owner ruling R5): while the
    // party is LOST the believed hex is the shared marker face; the GM-only
    // ghost renders the ACTUAL hex. The prop is caller-gated (GM + lost only)
    // — null renders the old face byte-for-byte.
    describe('GM ghost (believed vs actual while lost)', () => {
        it('renders no ghost when ghostPosition is absent (the not-lost face)', () => {
            renderMarker();
            expect(document.querySelector('.party-marker-ghost')).toBeNull();
        });

        it('renders the actual hex as a dashed, display-only GM ghost at the ghost position', () => {
            renderMarker({ position: { col: 2, row: 3 }, ghostPosition: { col: 3, row: 3 } });
            const ghost = document.querySelector('.party-marker-ghost');
            expect(ghost).not.toBeNull();
            expect(ghost.textContent).toContain('GM');
            // The ghost hex sits at the ACTUAL hex's pixel center — one hex
            // east of the believed marker in this fixture.
            const ghostPath = ghost.querySelector('path');
            const actual = hexToPixel(3, 3, HEX_SIZE);
            const expected = hexToSVGPath(actual.x, actual.y, HEX_SIZE);
            expect(ghostPath.getAttribute('d')).toBe(expected);
            // The believed marker still renders its own face at ITS hex.
            const believed = hexToPixel(2, 3, HEX_SIZE);
            const mainPath = document.querySelector('.party-marker-layer > path');
            expect(mainPath.getAttribute('d')).toBe(hexToSVGPath(believed.x, believed.y, HEX_SIZE));
            // Display-only: the ghost must never intercept pointer events aimed
            // at the believed marker underneath.
            expect(ghost.getAttribute('pointer-events')).toBe('none');
        });
    });
});