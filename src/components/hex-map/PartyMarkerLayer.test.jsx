// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 04:24:19
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import PartyMarkerLayer from './PartyMarkerLayer.jsx';
import { hexToPixel, hexToSVGPath } from '../../services/maps/hexMapUtils.js';

// Unit-contract file for PartyMarkerLayer: render guard, hex-center wiring,
// prop-driven menu visibility/actions, and the drag lane. The right-click
// GESTURE (pointer capture seam, menu mounting through the svg root) is owned
// by PartyMarkerLayer.context-menu-real-mouse.test.jsx — not duplicated here.

// House convention (RiverLayer.test.jsx): the console.error spy in the
// rejection-lane pin below is restored here, not by hand.
afterEach(() => {
    vi.restoreAllMocks();
});

const HEX_SIZE = 30;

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

        it('Start Encounter invokes onEncounter with the marker position', () => {
            const { props, container } = renderMarker({ contextMenuOpen: true, travelMode: 'inactive', position: { col: 5, row: 3 } });
            fireEvent.click(container.querySelector('.party-menu-hit'));
            expect(props.onEncounter).toHaveBeenCalledWith(5, 3);
        });

        it('a rejecting onEncounter is caught: one loud console.error, the rejection handled, the menu stays usable', async () => {
            const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            const boom = new Error('generator exploded');
            // Handler-attachment tracker: shadow .then on the EXACT rejected
            // promise the mock returns, proving in-process that the COMPONENT
            // attached a rejection handler. Deliberately NOT a vi.fn: vitest 5's
            // mock wrapper attaches its own fulfillment/rejection tracking
            // handlers to every returned Promise (the settledResult lane in
            // vitest's spy chunk), which would mask the component's own
            // attachment. And window/process 'unhandledrejection' listeners
            // never fire from test code (separate realm — the same constraint
            // ElementalAttunementModal.error-handling.test.jsx documents for
            // its guard), so the tracker is the only in-test proof.
            const onEncounterCalls = [];
            let rejectionHandlerAttached = false;
            const nativeThen = Promise.prototype.then;
            const rejected = Promise.reject(boom);
            rejected.then = function (onFulfilled, onRejected) {
                if (typeof onRejected === 'function') rejectionHandlerAttached = true;
                return nativeThen.call(this, onFulfilled, onRejected);
            };
            const onEncounter = (...args) => {
                onEncounterCalls.push(args);
                return rejected;
            };
            const { container } = renderMarker({ contextMenuOpen: true, travelMode: 'inactive', position: { col: 5, row: 3 }, onEncounter });

            fireEvent.click(container.querySelector('.party-menu-hit'));

            // The call rides the marker position, and the rejection handler is
            // attached synchronously inside the click lane.
            expect(onEncounterCalls).toEqual([[5, 3]]);
            expect(rejectionHandlerAttached).toBe(true);
            // The catch lane logs loudly with the exact rejection reason.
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

        it('renders the actual hex as a dashed GM ghost at the ghost position', () => {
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
        });

        it('the ghost is display-only — no pointer handlers on the ghost group', () => {
            renderMarker({ position: { col: 0, row: 0 }, ghostPosition: { col: 1, row: 0 } });
            const ghost = document.querySelector('.party-marker-ghost');
            expect(ghost.getAttribute('pointer-events')).toBe('none');
        });
    });
});