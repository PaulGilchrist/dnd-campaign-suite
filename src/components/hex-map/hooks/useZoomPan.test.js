// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
import { describe, it, expect, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useState } from 'react';
import useZoomPan from './useZoomPan.js';
import { HEX_SIZE, MIN_ZOOM, MAX_ZOOM } from '../../../config/outdoorConfig.js';
import { VIEW_RESET_ZOOM } from '../../../services/maps/hexViewMath.js';

// Zoom contract (product constants, pinned here deliberately — they are the
// behavior under test, not implementation details): toolbar buttons step the
// zoom by x1.25 / x0.8, anchoring the CURRENT viewport centre (owner bug
// report 2026-12-07: they used to re-center on the grid, yanking the view
// away from wherever the user was looking); the plain mouse wheel/trackpad
// scroll zooms exponentially — log-zoom = -deltaY × WHEEL_ZOOM_RATE, no
// modifier required. MIN/MAX come from the real config, never fixtures.
const ZOOM_IN_STEP = 1.25;
const ZOOM_OUT_STEP = 0.8;
const WHEEL_ZOOM_RATE = 0.002;
const WHEEL_LINE_PX = 33;

// Golden values use toBeCloseTo(..., 3) tolerance to absorb float noise;
// everything else is derived from HEX_SIZE / MIN_ZOOM / MAX_ZOOM or from the
// hook's own exposed bounds/centerView/clampPan (cross-checks, not re-clamps).
// Zoom/reset BUTTON routing is owned by the container test (HexMap.test.jsx
// 'routes zoom and reset clicks'); the wheel reaches the hook through its own
// non-passive window listener (useEffect in useZoomPan.js). This file owns
// the math/state.

const createSvgRef = (overrides = {}) => ({
    current: {
        getBoundingClientRect: () => ({ left: 0, top: 0, width: 600, height: 300 }),
        viewBox: { baseVal: { x: 0, y: 0, width: 600, height: 300 } },
        ...overrides,
    },
});

// Renders the hook with real React state so multi-step sequences (wheel
// gestures, zoom in/out) behave exactly as they do in production, including
// the ref-sync effects. `hostRef` exposes the committed zoom/pan state after
// each act().
const setup = (overrides = {}) => {
    const svgRef = overrides.svgRef ?? createSvgRef();
    const hexCols = overrides.hexCols ?? 10;
    const hexRows = overrides.hexRows ?? 10;
    const initialZoom = overrides.initialZoom ?? 2;
    const initialPanX = overrides.initialPanX ?? 0;
    const initialPanY = overrides.initialPanY ?? 0;
    const hostRef = { zoom: initialZoom, panX: initialPanX, panY: initialPanY };

    const utils = renderHook(() => {
        const [zoom, setZoom] = useState(initialZoom);
        const [panX, setPanX] = useState(initialPanX);
        const [panY, setPanY] = useState(initialPanY);
        hostRef.zoom = zoom;
        hostRef.panX = panX;
        hostRef.panY = panY;
        return useZoomPan({ svgRef, hexCols, hexRows, zoom, setZoom, panX, setPanX, panY, setPanY, storedViewRef: overrides.storedViewRef });
    });

    return { ...utils, svgRef, hostRef };
};

const renderGrid = (cols, rows) =>
    renderHook(({ cols, rows }) => {
        const [zoom, setZoom] = useState(2);
        const [panX, setPanX] = useState(0);
        const [panY, setPanY] = useState(0);
        return useZoomPan({ svgRef: createSvgRef(), hexCols: cols, hexRows: rows, zoom, setZoom, panX, setPanX, panY, setPanY });
    }, { initialProps: { cols, rows } });

const wheelEvent = (deltaY, overrides = {}) => ({
    deltaY,
    clientX: 100,
    clientY: 100,
    preventDefault: vi.fn(),
    ...overrides,
});

describe('useZoomPan', () => {
    it('grid bounds rebind to the live hexCols/hexRows props: columns add a hex width, rows add a row pitch', () => {
        // The absolute box geometry (rectangle law, offsets) is owned by
        // hexViewMath.test.js 'hexGridPixelBounds'; here the hook-level law:
        // the bounds memo and the svgWidth/svgHeight mirrors track prop
        // changes and grow by exactly one pitch (cols/rows argument order
        // included).
        const hexW = Math.sqrt(3) * HEX_SIZE;
        const { result, rerender } = renderGrid(10, 10);
        const b = result.current.gridPixelBounds;
        expect(result.current.svgWidth).toBe(b.width);
        expect(result.current.svgHeight).toBe(b.height);

        // One more column adds exactly one hex width, no height change.
        rerender({ cols: 11, rows: 10 });
        const colStep = result.current.gridPixelBounds;
        expect(colStep.width).toBeCloseTo(b.width + hexW, 6);
        expect(colStep.height).toBeCloseTo(b.height, 6);

        // One more row adds one row pitch of height and NOTHING to the width
        // (the rectangle law: rows never widen the box).
        rerender({ cols: 11, rows: 11 });
        expect(result.current.gridPixelBounds.height).toBeCloseTo(colStep.height + 1.5 * HEX_SIZE, 6);
        expect(result.current.gridPixelBounds.width).toBeCloseTo(colStep.width, 6);
    });

    it('clampPan passes/mid and saturates at the grid edges; centerView centers the grid', () => {
        // Exact edge geometry is owned by services/maps/hexViewMath.test.js;
        // this tier pins that the hook binds clamp/center to ITS live grid.
        const { result } = setup({ initialZoom: 8 });
        const min = result.current.clampPan(8, -1e6, -1e6);
        const max = result.current.clampPan(8, 1e6, 1e6);
        expect(min.x).toBeLessThan(max.x);
        expect(min.y).toBeLessThan(max.y);
        // Golden: at zoom 8 of a 10x10 grid the brackets run the FULL board —
        // viewport-left aligned to the grid's left edge, viewport-right to its
        // right edge (the old margin-inset brackets hid ~30% of the width and
        // the entire top/bottom rims; the 2026-12-07 clamp fix ends at the
        // edges themselves).
        expect(max.x).toBeCloseTo(451.4157, 3);
        expect(min.x).toBeCloseTo(-25.9808, 3);
        // Saturating: pushing further out never moves further — edges are stable.
        expect(result.current.clampPan(8, 1e6 + 1, 1e6 + 1)).toEqual(max);
        expect(result.current.clampPan(8, -1e6 - 1, -1e6 - 1)).toEqual(min);
        // Idempotent at the edges, exact passthrough between them.
        expect(result.current.clampPan(8, max.x, max.y)).toEqual(max);
        const mid = { x: (min.x + max.x) / 2, y: (min.y + max.y) / 2 };
        expect(result.current.clampPan(8, mid.x, mid.y)).toEqual(mid);

        const b = result.current.gridPixelBounds;
        const c = result.current.centerView(4);
        expect(c.x + b.width / 4 / 2).toBeCloseTo(b.centerX, 6);
        expect(c.y + b.height / 4 / 2).toBeCloseTo(b.centerY, 6);
    });

    it('steps zoom, pins the viewport centre, clamps at MAX/MIN, and resetView falls back to legacy geometry with no stored view', () => {
        const { result, hostRef } = setup({ initialZoom: 4, initialPanX: 300, initialPanY: 150 });
        const w = result.current.svgWidth;
        const h = result.current.svgHeight;
        // The button law (2026-12-07): the world point at screen centre stays
        // at screen centre across a step — the buttons used to re-center on
        // the grid, yanking the view away from wherever the user was looking.
        // Zoom + pinned centre determine the pan exactly, and every committed
        // pan must be a legal clampPan output (persistable-view law).
        const centreWorld = () => ({
            x: hostRef.panX + w / hostRef.zoom / 2,
            y: hostRef.panY + h / hostRef.zoom / 2,
        });
        const startCentre = { x: 300 + w / 4 / 2, y: 150 + h / 4 / 2 };
        const assertLegalPan = () => {
            expect(result.current.clampPan(hostRef.zoom, hostRef.panX, hostRef.panY))
                .toEqual({ x: hostRef.panX, y: hostRef.panY });
        };

        act(() => { result.current.zoomIn(); });
        expect(hostRef.zoom).toBeCloseTo(4 * ZOOM_IN_STEP, 10);
        expect(centreWorld().x).toBeCloseTo(startCentre.x, 6);
        expect(centreWorld().y).toBeCloseTo(startCentre.y, 6);
        assertLegalPan();
        // NOT the retired grid-recenter law: centerView would have yanked the pan.
        expect(hostRef.panX).not.toBeCloseTo(result.current.centerView(hostRef.zoom).x, 6);

        act(() => { result.current.zoomOut(); });
        expect(hostRef.zoom).toBeCloseTo(4 * ZOOM_IN_STEP * ZOOM_OUT_STEP, 10);
        expect(centreWorld().x).toBeCloseTo(startCentre.x, 6);
        expect(centreWorld().y).toBeCloseTo(startCentre.y, 6);
        assertLegalPan();

        // Held at MAX_ZOOM (config): the exact cap, the centre still pinned
        // while held, and the committed pan inside its own bracket. The
        // same-tick loop also pins the synchronous mirror restatement: without
        // it every step would compound from the stale zoom and never reach
        // the cap.
        act(() => { for (let i = 0; i < 10; i++) result.current.zoomIn(); });
        expect(hostRef.zoom).toBe(MAX_ZOOM);
        expect(centreWorld().x).toBeCloseTo(startCentre.x, 6);
        expect(centreWorld().y).toBeCloseTo(startCentre.y, 6);
        assertLegalPan();

        // Steps down from the cap and saturates at MIN_ZOOM (config).
        act(() => { result.current.zoomOut(); });
        expect(hostRef.zoom).toBeCloseTo(MAX_ZOOM * ZOOM_OUT_STEP, 10);
        expect(centreWorld().x).toBeCloseTo(startCentre.x, 6);
        expect(centreWorld().y).toBeCloseTo(startCentre.y, 6);
        act(() => { for (let i = 0; i < 25; i++) result.current.zoomOut(); });
        expect(hostRef.zoom).toBe(MIN_ZOOM);

        // No stored view (fresh-doc lane): resetView commits the centered
        // VIEW_RESET_ZOOM fallback. At this zoom the centered candidate lands
        // inside the brackets unclamped, so the hook's own centerView IS the
        // exact expected answer; the pure derivation (resolveHexResetView's
        // bytes) is pinned in hexViewMath.test.js.
        act(() => { result.current.resetView(); });
        expect(hostRef.zoom).toBe(VIEW_RESET_ZOOM);
        const centered = result.current.centerView(VIEW_RESET_ZOOM);
        expect(hostRef.panX).toBeCloseTo(centered.x, 6);
        expect(hostRef.panY).toBeCloseTo(centered.y, 6);
    });

    // Unified hex R law (owner 2026-11-26): a loaded doc's stored/mount-adopted
    // view (the loader's storedViewRef) is the reset target — byte-verbatim.
    // resetView is ONE function for both entry points (toolbar button and the
    // keyboard R — HexMap.test.jsx pins the button routing), so the stored-win
    // wiring is pinned once, in the keyboard lane below; the stored-bytes-win /
    // fallback derivation itself is pinned purely in hexViewMath.test.js, and
    // the fresh-doc fallback branch right here in the steps-zoom test above.

    it('pans on left-drag with viewBox-scaled deltas, clamps, ends, and detaches safely', () => {
        // viewBox differs from the client rect (x2 scale) so the
        // client->SVG coordinate conversion is genuinely exercised.
        const svgRef = createSvgRef({ viewBox: { baseVal: { x: 0, y: 0, width: 1200, height: 600 } } });
        const { result, hostRef } = setup({ svgRef, initialZoom: 8, initialPanX: 300, initialPanY: 150 });

        // Non-left, non-right buttons are ignored, event not swallowed.
        const middleClick = { button: 1, clientX: 200, clientY: 100, preventDefault: vi.fn() };
        act(() => { result.current.handlePanStart(middleClick); });
        expect(result.current.panning).toBeNull();
        expect(middleClick.preventDefault).not.toHaveBeenCalled();

        // RIGHT-press pans too (2026-12-07 right-drag lane): same capture as
        // left — the exact capture bytes are pinned once by the left-press +
        // drag math below, so only the arm/release behavior is asserted here.
        const rightClick = { button: 2, clientX: 200, clientY: 100, preventDefault: vi.fn() };
        act(() => { result.current.handlePanStart(rightClick); });
        expect(rightClick.preventDefault).toHaveBeenCalled();
        expect(result.current.panning).not.toBeNull();
        act(() => { result.current.handlePanEnd(); });
        expect(result.current.panning).toBeNull();

        // Left-press captures the click in SVG coords plus the current pan.
        const start = { button: 0, clientX: 200, clientY: 100, preventDefault: vi.fn() };
        act(() => { result.current.handlePanStart(start); });
        expect(start.preventDefault).toHaveBeenCalled();
        expect(result.current.panning).toEqual({ startX: 400, startY: 200, startPanX: 300, startPanY: 150 });

        // Drag moves the map opposite the pointer by the SVG-scaled delta.
        act(() => { result.current.handlePanMove({ clientX: 160, clientY: 80, preventDefault: vi.fn() }); });
        expect(hostRef.panX).toBe(380);
        expect(hostRef.panY).toBe(190);

        // A massive drag saturates exactly where clampPan says it must.
        const edge = result.current.clampPan(8, -1e6, -1e6);
        act(() => { result.current.handlePanMove({ clientX: 2000, clientY: 2000, preventDefault: vi.fn() }); });
        expect(hostRef.panX).toBeCloseTo(edge.x, 6);
        expect(hostRef.panY).toBeCloseTo(edge.y, 6);
        const pinned = { x: hostRef.panX, y: hostRef.panY };

        // Release stops panning; a subsequent move is inert.
        act(() => { result.current.handlePanEnd(); });
        expect(result.current.panning).toBeNull();
        act(() => { result.current.handlePanMove({ clientX: 10, clientY: 10, preventDefault: vi.fn() }); });
        expect(hostRef.panX).toBe(pinned.x);
        expect(hostRef.panY).toBe(pinned.y);

        // With the svg detached, a fresh press cannot start a pan.
        svgRef.current = null;
        act(() => { result.current.handlePanStart({ button: 0, clientX: 10, clientY: 10, preventDefault: vi.fn() }); });
        expect(result.current.panning).toBeNull();
    });

    describe('wheel zoom', () => {
        it('zooms exponentially on a plain (unmodified) wheel, honors modifier and line-mode gestures, clamps at MIN_ZOOM', () => {
            const { result, hostRef } = setup({ initialZoom: 3 });

            // A mouse-wheel notch down (positive deltaY, NO modifier) zooms
            // out exponentially and cancels the browser's default (2026-12-07:
            // the plain wheel used to be inert behind a metaKey gate).
            const down = wheelEvent(100);
            act(() => { result.current.handleWheel(down); });
            expect(down.preventDefault).toHaveBeenCalled();
            const outFactor = Math.exp(-100 * WHEEL_ZOOM_RATE);
            expect(hostRef.zoom).toBeCloseTo(3 * outFactor, 10);

            // A notch up compounding on it returns to the start zoom.
            act(() => { result.current.handleWheel(wheelEvent(-100)); });
            expect(hostRef.zoom).toBeCloseTo(3 * outFactor * Math.exp(100 * WHEEL_ZOOM_RATE), 10);

            // Modifier wheels (trackpad pinch / cmd+scroll) behave identically.
            act(() => { result.current.handleWheel(wheelEvent(-50, { metaKey: true })); });
            expect(hostRef.zoom).toBeCloseTo(3 * Math.exp(50 * WHEEL_ZOOM_RATE), 10);

            // Line-mode deltas (Firefox wheels report ~3 lines per notch) are
            // normalized to pixels before the rate.
            act(() => { result.current.handleWheel(wheelEvent(-3, { deltaMode: 1 })); });
            expect(hostRef.zoom).toBeCloseTo(3 * Math.exp(50 * WHEEL_ZOOM_RATE) * Math.exp(3 * WHEEL_LINE_PX * WHEEL_ZOOM_RATE), 10);

            // Percent mode (deltaMode 2) is spec-legal but NO shipping browser
            // emits it, so it rides raw px un-normalized — the handler's else
            // branch makes it bit-identical to a pixel delta of the same size.
            act(() => { result.current.handleWheel(wheelEvent(-100, { deltaMode: 2 })); });
            expect(hostRef.zoom).toBeCloseTo(
                3 * Math.exp(50 * WHEEL_ZOOM_RATE) * Math.exp(3 * WHEEL_LINE_PX * WHEEL_ZOOM_RATE) * Math.exp(100 * WHEEL_ZOOM_RATE),
                10,
            );

            // Repeated large out-gestures saturate at MIN_ZOOM (real config
            // value, reached from 3 in a handful of ×500-px gestures).
            for (let i = 0; i < 20; i++) {
                act(() => { result.current.handleWheel(wheelEvent(500)); });
            }
            expect(hostRef.zoom).toBe(MIN_ZOOM);
        });

        it('anchors the point under the cursor across gestures and clamps at MAX_ZOOM', () => {
            // Self-consistent svg: viewBox span = boardSpan / zoom with the
            // pan as origin — the production binding (HexMap.jsx's viewBox
            // string). Rect 600×300 at the origin, so the cursor at client
            // (100, 100) sits at the fixed fraction (1/6, 1/3) of the VISIBLE
            // span; the camera law pins the world point at that fraction.
            const svgRef = {
                current: {
                    getBoundingClientRect: () => ({ left: 0, top: 0, width: 600, height: 300 }),
                    get viewBox() {
                        return { baseVal: {
                            x: hostRef.panX, y: hostRef.panY,
                            width: hostRef.w / hostRef.zoom, height: hostRef.h / hostRef.zoom,
                        } };
                    },
                },
            };
            const utils = setup({ svgRef, initialZoom: 4, initialPanX: 300, initialPanY: 150 });
            const { result, hostRef } = utils;
            hostRef.w = result.current.svgWidth;
            hostRef.h = result.current.svgHeight;
            const worldUnderCursor = () => ({
                x: hostRef.panX + (100 / 600) * hostRef.w / hostRef.zoom,
                y: hostRef.panY + (100 / 300) * hostRef.h / hostRef.zoom,
            });

            // Gesture 1: the world point under the cursor is unchanged.
            const anchor = worldUnderCursor();
            act(() => { result.current.handleWheel(wheelEvent(-21)); });
            expect(hostRef.zoom).toBeCloseTo(4 * Math.exp(21 * WHEEL_ZOOM_RATE), 10);
            expect(worldUnderCursor().x).toBeCloseTo(anchor.x, 6);
            expect(worldUnderCursor().y).toBeCloseTo(anchor.y, 6);

            // Gesture 2 compounds against the LATEST committed view (the
            // handler re-anchors every gesture from live state, and the
            // synchronous ref restatement keeps same-tick gestures compounding).
            act(() => { result.current.handleWheel(wheelEvent(-21)); });
            expect(hostRef.zoom).toBeCloseTo(4 * Math.exp(21 * WHEEL_ZOOM_RATE) ** 2, 10);
            expect(worldUnderCursor().x).toBeCloseTo(anchor.x, 6);
            expect(worldUnderCursor().y).toBeCloseTo(anchor.y, 6);

            // Repeated large in-gestures saturate at MAX_ZOOM (real config value).
            for (let i = 0; i < 20; i++) {
                act(() => { result.current.handleWheel(wheelEvent(-500)); });
            }
            expect(hostRef.zoom).toBe(MAX_ZOOM);
        });

        it('window listener: silently ignores non-Node targets and forwards Node-target gestures to the wheel handler', () => {
            // The hook mounts a real non-passive WINDOW wheel listener. A
            // synthetic harness can dispatch a WheelEvent whose target is
            // `window` itself — a real gesture never does (wheel targets are
            // always Nodes). The guard must drop those events as silent
            // no-ops: `svg.contains(window)` used to throw
            // "TypeError: Failed to execute 'contains' on 'Node'" per event.
            const nodeTarget = document.createElement('div');
            document.body.appendChild(nodeTarget);
            const svgRef = {
                current: {
                    getBoundingClientRect: () => ({ left: 0, top: 0, width: 600, height: 300 }),
                    viewBox: { baseVal: { x: 0, y: 0, width: 600, height: 300 } },
                    // Faithful to the real DOM signature: Node targets only.
                    contains: (t) => {
                        if (!(t instanceof Node)) {
                            throw new TypeError("Failed to execute 'contains' on 'Node': parameter 1 is not of type 'Node'.");
                        }
                        return t === nodeTarget;
                    },
                },
            };
            const { hostRef } = setup({ svgRef, initialZoom: 2 });
            const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
            const uncaught = [];
            const onError = (e) => uncaught.push(e.message);
            window.addEventListener('error', onError);

            // Battery of window-target dispatches across every deltaMode:
            // zero TypeErrors reported, and the view is untouched.
            for (const deltaMode of [0, 1, 2, 0, 1]) {
                act(() => {
                    window.dispatchEvent(new WheelEvent('wheel', { deltaY: -100, deltaMode, cancelable: true }));
                });
            }
            expect(hostRef.zoom).toBe(2);
            expect(uncaught).toEqual([]);
            expect(consoleError).not.toHaveBeenCalled();

            // A Node-target gesture inside the svg reaches the handler
            // end-to-end (dispatch → contains check → committed zoom). The
            // deltaMode 1/2 laws ride the untransformed event through the
            // same handler, so they are pinned once in the direct-handleWheel
            // test above, not re-asserted through the listener.
            act(() => {
                nodeTarget.dispatchEvent(new WheelEvent('wheel', {
                    deltaY: -100, clientX: 100, clientY: 100, bubbles: true, cancelable: true,
                }));
            });
            expect(hostRef.zoom).toBeCloseTo(2 * Math.exp(100 * WHEEL_ZOOM_RATE), 10);

            window.removeEventListener('error', onError);
            consoleError.mockRestore();
            nodeTarget.remove();
        });
    });
});

// ── Keyboard camera lane (owner 2026-11-25, trackpad game-day) ──
// Key→frame contract is owned by useHeldKeys.test.js; here we pin only the
// frame→view interpretation THROUGH the real clampPan (expectations are
// cross-checked against the hook's own clamp, house style — never re-derived
// from hexViewMath internals) plus the keyboardEnabled arm flag.
const keyLane = vi.hoisted(() => ({ opts: null }));
vi.mock('../../../hooks/ui/useHeldKeys.js', () => ({
    default: (opts) => { keyLane.opts = opts; },
}));

const armedSetup = (overrides = {}) => {
    const svgRef = overrides.svgRef ?? createSvgRef();
    const hostRef = { zoom: 2, panX: 0, panY: 0 };
    const utils = renderHook(() => {
        const [zoom, setZoom] = useState(2);
        const [panX, setPanX] = useState(0);
        const [panY, setPanY] = useState(0);
        hostRef.zoom = zoom;
        hostRef.panX = panX;
        hostRef.panY = panY;
        return useZoomPan({ svgRef, hexCols: 10, hexRows: 10, zoom, setZoom, panX, setPanX, panY, setPanY, keyboardEnabled: true, storedViewRef: overrides.storedViewRef });
    });
    return { ...utils, svgRef, hostRef };
};
const keyFrame = (input) => act(() => { keyLane.opts.onFrame(input); });

describe('useZoomPan keyboard lane (hex)', () => {
    it('stays un-armed without keyboardEnabled; arms with it', () => {
        const quiet = renderHook(() => useZoomPan({
            svgRef: createSvgRef(), hexCols: 10, hexRows: 10,
            zoom: 2, setZoom: vi.fn(), panX: 0, setPanX: vi.fn(), panY: 0, setPanY: vi.fn(),
        }));
        expect(keyLane.opts.enabled).toBe(false);
        expect(keyLane.opts.onAction).toBeUndefined();
        quiet.unmount();
        armedSetup();
        expect(keyLane.opts.enabled).toBe(true);
        expect(keyLane.opts.onAction).toBeTypeOf('function');
    });

    it('every pan lands inside the board: committed bytes === clampPan(input of the SVG-scaled step)', () => {
        // viewBox 1200×600 against the 600×300 rect → the frame's SVG-scale
        // conversion (viewW/rect.width = 2) is genuinely exercised; a dropped
        // or inverted scale would land different committed bytes.
        const svgRef = createSvgRef({ viewBox: { baseVal: { x: 0, y: 0, width: 1200, height: 600 } } });
        const { result, hostRef } = armedSetup({ svgRef });
        // dt 0.1 → 900·0.1·scale 2 = 180 svg-unit step.
        keyFrame({ forward: 1, strafe: 1, zoom: 0, shift: false, dt: 0.1 });
        const expected = result.current.clampPan(2, 180, -180);
        expect(hostRef.panX).toBeCloseTo(expected.x, 9);
        expect(hostRef.panY).toBeCloseTo(expected.y, 9);
        // Shift doubles the raw step before the scale (900·2·0.1·2 = 360).
        keyFrame({ forward: -1, strafe: 0, zoom: 0, shift: true, dt: 0.1 });
        const expected2 = result.current.clampPan(2, expected.x, expected.y + 360);
        expect(hostRef.panX).toBeCloseTo(expected2.x, 9);
        expect(hostRef.panY).toBeCloseTo(expected2.y, 9);
    });

    it('zoom pins the viewport centre, rides the clamp, and holds MIN/MAX exactly', () => {
        const { result, hostRef } = armedSetup();
        keyFrame({ forward: 0, strafe: 0, zoom: 1, shift: false, dt: 0.05 });
        const next = 2 * Math.exp(0.05 * 0.9);
        expect(hostRef.zoom).toBeCloseTo(next, 9);
        // Viewbox 600×300 at pan 0 → centre (300, 150); new pan = c − viewSpan/2.
        const clamped = result.current.clampPan(
            next,
            300 - (600 * 2 / next) / 2,
            150 - (300 * 2 / next) / 2,
        );
        expect(hostRef.panX).toBeCloseTo(clamped.x, 9);
        expect(hostRef.panY).toBeCloseTo(clamped.y, 9);
        // 150 frames overshoot both caps: from ~2 the in-path needs
        // ln(20/2)/0.045 ≈ 51 frames, the out-path ln(20/0.25)/0.045 ≈ 98
        // (rate 0.9/s × dt 0.05); the clamps hold the exact config values.
        for (let i = 0; i < 150; i++) keyFrame({ forward: 0, strafe: 0, zoom: 1, shift: false, dt: 0.05 });
        expect(hostRef.zoom).toBe(MAX_ZOOM);
        for (let i = 0; i < 150; i++) keyFrame({ forward: 0, strafe: 0, zoom: -1, shift: false, dt: 0.05 });
        expect(hostRef.zoom).toBe(MIN_ZOOM);
    });

    // The only reset test here: proves the onAction → resetView wiring AND the
    // storedViewRef binding in one shot (stored bytes win, verbatim — the
    // fresh-doc fallback branch is pinned by the steps-zoom test above and
    // the derivation itself in hexViewMath.test.js).
    it('R commits resetView: stored/mount-adopted view bytes win verbatim', () => {
        const stored = { zoom: 1.37, panX: 250.5, panY: 77.25 };
        const { hostRef } = armedSetup({ storedViewRef: { current: stored } });
        keyFrame({ forward: 1, strafe: 1, zoom: 1, shift: false, dt: 0.1 });
        act(() => { keyLane.opts.onAction('reset'); });
        expect(hostRef.zoom).toBe(stored.zoom);
        expect(hostRef.panX).toBe(stored.panX);
        expect(hostRef.panY).toBe(stored.panY);
        // NOT the retired VIEW_RESET_ZOOM-center law.
        expect(hostRef.zoom).not.toBe(VIEW_RESET_ZOOM);
    });
});
