// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-08
// useZoomPan — square-map transform lane. Distinct from hex-map zoom lane (#807):
// this hook mirrors zoomValueRef/panValueRefs via effects AND restates them
// synchronously inside handleWheel, so rapid wheel events compound — feed
// inputs, pin output bytes.
// Sole owner: Map*.test.jsx consumers mock this hook wholesale; sibling hooks only
// borrow the makeSvg capture-ledger canon, they never exercise this hook.
// 2026-11-28 pass (21 -> 15): the four pan-gesture tests (button gate, move bytes,
// #917 capture ledger, #917 failed starts) consolidated into one full-gesture test
// (start commit + capture + move bytes + release + inert-after-end + re-pair) and
// one zero-capture failed-start table. clientToSVG + getGridFromEvent merged.
// #917 release-pairing regression pins retained verbatim: release throws NotFoundError
// unless that pointerId is captured (faithful capture-tracking element).
// 2026-12-08 run BW (gesture parity): the wheel lane unified onto the hex twin's
// model — plain wheel, continuous exponential of deltaY (WHEEL_ZOOM_RATE),
// deltaMode-1 ×33 line normalization. The metaKey-inert and ±20 px accumulator-
// threshold pins are retired with the gate and accumulator they pinned.
import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import useZoomPan, { resolveIndoorStoredView } from './useZoomPan.js';

// Pinned literals — the exact contract of useZoomPan. Do not import from config.
const MIN_ZOOM = 0.25;
const MAX_ZOOM = 4;
// Wheel law mirrors the hex twin (hex-map/hooks/useZoomPan.js), owner 2026-12-08.
const WHEEL_ZOOM_RATE = 0.002;
const WHEEL_LINE_PX = 33;

// Honest SVG fake: a mutable point whose matrixTransform applies the real affine
// formula, driven by whatever coordinates the hook assigns. Not order-dependent,
// no canned return values. Default screen-CTM inverse is scale(2).
// Faithful pointer-capture ledger (real Element.prototype semantics): capture arms a
// pointerId; release of an un-captured (or mismatched) pointerId throws NotFoundError.
const SCALE_2 = { a: 2, b: 0, c: 0, d: 2, e: 0, f: 0 };
const makeSvg = ({ ctm = { inverse: () => SCALE_2 } } = {}) => {
  const captured = new Set();
  return {
    createSVGPoint: vi.fn(() => {
      const pt = { x: 0, y: 0 };
      pt.matrixTransform = (m) => ({
        x: m.a * pt.x + m.c * pt.y + m.e,
        y: m.b * pt.x + m.d * pt.y + m.f,
      });
      return pt;
    }),
    getScreenCTM: vi.fn(() => ctm),
    // Assertion surface: captured.has(id) mirrors live capture state of this element.
    captured,
    hasPointerCapture: vi.fn((id) => captured.has(id)),
    setPointerCapture: vi.fn((id) => { captured.add(id); }),
    releasePointerCapture: vi.fn((id) => {
      if (!captured.has(id)) {
        // jsdom exposes DOMException via globalThis; explicit access keeps eslint's
        // no-undef globals block untouched (test-scope edit constraint).
        throw new globalThis.DOMException(
          `Failed to execute 'releasePointerCapture': no active capture for pointerId ${id}`,
          'NotFoundError'
        );
      }
      captured.delete(id);
    }),
  };
};

const wheelEvent = (deltaY, overrides = {}) => ({
  preventDefault: vi.fn(),
  clientX: 100,
  clientY: 100,
  deltaY,
  deltaMode: 0,
  ...overrides,
});

describe('useZoomPan', () => {
  it('starts at zoom 1, pan 0,0, no active pan', () => {
    const { result } = renderHook(() => useZoomPan({ current: null }));
    expect(result.current.zoom).toBe(1);
    expect(result.current.panX).toBe(0);
    expect(result.current.panY).toBe(0);
    expect(result.current.panning).toBeNull();
  });

  it('toolbar zoom buttons step and clamp at both ends', () => {
    const { result } = renderHook(() => useZoomPan({ current: null }));
    act(() => { result.current.zoomIn(); });
    expect(result.current.zoom).toBe(1.25);
    act(() => {
      for (let i = 0; i < 10; i++) result.current.zoomIn(); // ~7 needed to saturate
    });
    expect(result.current.zoom).toBe(MAX_ZOOM);
    act(() => { result.current.zoomIn(); });
    expect(result.current.zoom).toBe(MAX_ZOOM);

    act(() => { result.current.resetView(); });
    act(() => { result.current.zoomOut(); });
    expect(result.current.zoom).toBe(0.8);
    act(() => {
      for (let i = 0; i < 10; i++) result.current.zoomOut(); // ~7 needed to saturate
    });
    expect(result.current.zoom).toBe(MIN_ZOOM);
    act(() => { result.current.zoomOut(); });
    expect(result.current.zoom).toBe(MIN_ZOOM);
  });

  it('resetView restores zoom 1 and pan 0,0 after zooming and panning', () => {
    const svgRef = { current: makeSvg() };
    const { result } = renderHook(() => useZoomPan(svgRef));
    act(() => {
      result.current.handlePanStart({ button: 0, pointerId: 1, clientX: 100, clientY: 100, preventDefault: vi.fn() }, 0, 0);
    });
    act(() => {
      result.current.handlePanMove({ clientX: 120, clientY: 140, preventDefault: vi.fn() });
    });
    act(() => { result.current.zoomIn(); });
    expect(result.current.panX).toBe(-40);
    expect(result.current.panY).toBe(-80);
    act(() => { result.current.resetView(); });
    expect(result.current.zoom).toBe(1);
    expect(result.current.panX).toBe(0);
    expect(result.current.panY).toBe(0);
  });

  it('gridCenter maps grid indices to cell centers (cell size 40) exactly, including negatives', () => {
    const { result } = renderHook(() => useZoomPan({ current: null }));
    expect(result.current.gridCenterX(0)).toBe(20);
    expect(result.current.gridCenterX(1)).toBe(60);
    expect(result.current.gridCenterX(-1)).toBe(-20);
    expect(result.current.gridCenterX(5)).toBe(220);
    expect(result.current.gridCenterY(0)).toBe(20);
    expect(result.current.gridCenterY(1)).toBe(60);
    expect(result.current.gridCenterY(-1)).toBe(-20);
    expect(result.current.gridCenterY(5)).toBe(220);
  });

  it('clientToSVG inverts the screen CTM and getGridFromEvent divides by cell size without flooring; both null-guard on missing point/CTM', () => {
    const svgRef = { current: makeSvg() };
    const { result } = renderHook(() => useZoomPan(svgRef));
    expect(result.current.clientToSVG(100, 200)).toEqual({ x: 200, y: 400 });
    // client(55, 70) -> scale(2) -> SVG(110, 140) -> grid(2.75, 3.5): fractional stays fractional
    expect(result.current.getGridFromEvent({ clientX: 55, clientY: 70 })).toEqual({ gridX: 2.75, gridY: 3.5 });

    const nullRef = renderHook(() => useZoomPan({ current: null }));
    expect(nullRef.result.current.clientToSVG(100, 200)).toBeNull();
    expect(nullRef.result.current.getGridFromEvent({ clientX: 55, clientY: 70 })).toBeNull();

    const noCtm = renderHook(() => useZoomPan({ current: makeSvg({ ctm: null }) }));
    expect(noCtm.result.current.clientToSVG(100, 200)).toBeNull();
  });

  // Full pan gesture: commit + #917 capture pairing + move bytes + release + inert-after-end.
  // #917(a) regression (house canon: useRuler.js validates then captures; useItemDragging
  // fix#53 / usePlayerDragging fix#54 same invariant): pre-fix, handlePanEnd released a
  // capture handlePanStart never acquired — real browsers (and this faithful mock) throw
  // NotFoundError. panning !== null strictly implies captured.
  it('full pan gesture: start commits session and arms capture, move offsets pan exactly, end releases the same capture; later moves inert; gesture re-pairs', () => {
    const svg = makeSvg();
    const { result } = renderHook(() => useZoomPan({ current: svg }));
    const down = { button: 0, pointerId: 7, clientX: 100, clientY: 100, preventDefault: vi.fn() };
    expect(() => { act(() => { result.current.handlePanStart(down, 5, 7); }); }).not.toThrow();
    expect(down.preventDefault).toHaveBeenCalledTimes(1);
    expect(result.current.panning).toEqual({ startX: 200, startY: 200, startPanX: 5, startPanY: 7 });
    expect(svg.setPointerCapture).toHaveBeenCalledTimes(1);
    expect(svg.setPointerCapture).toHaveBeenCalledWith(7);
    expect(svg.hasPointerCapture(7)).toBe(true); // panning armed => captured armed

    const move = { clientX: 110, clientY: 110, preventDefault: vi.fn() };
    act(() => { result.current.handlePanMove(move); });
    // client(110,110) -> scale(2) -> SVG(220,220); start SVG(200,200) => d=(20,20)
    expect(result.current.panX).toBe(-15);
    expect(result.current.panY).toBe(-13);
    expect(move.preventDefault).toHaveBeenCalledTimes(1);
    expect(svg.hasPointerCapture(7)).toBe(true); // held across the whole drag, incl. out-of-svg

    expect(() => { act(() => { result.current.handlePanEnd({ pointerId: 7 }); }); }).not.toThrow();
    expect(svg.releasePointerCapture).toHaveBeenCalledTimes(1);
    expect(svg.releasePointerCapture).toHaveBeenCalledWith(7);
    expect(svg.hasPointerCapture(7)).toBe(false);
    expect(result.current.panning).toBeNull();

    const afterEnd = { clientX: 999, clientY: 999, preventDefault: vi.fn() };
    act(() => { result.current.handlePanMove(afterEnd); });
    expect(afterEnd.preventDefault).not.toHaveBeenCalled();
    expect(result.current.panX).toBe(-15);
    expect(result.current.panY).toBe(-13);

    // Second gesture after a clean release: paired again, no orphan, no throw.
    expect(() => { act(() => { result.current.handlePanStart(down, 0, 0); }); }).not.toThrow();
    expect(svg.hasPointerCapture(7)).toBe(true);
    expect(() => { act(() => { result.current.handlePanEnd({ pointerId: 7 }); }); }).not.toThrow();
    expect(svg.hasPointerCapture(7)).toBe(false);
    expect(svg.releasePointerCapture).toHaveBeenCalledTimes(2);
  });

  // #917(a) failed-start table (mirrors fix#53's zero-capture pins): every bail in
  // handlePanStart happens before the capture, so a failed down arms nothing and the
  // matching up must not touch releasePointerCapture (pre-fix: orphan NotFoundError).
  it('#917 failed pan starts (right button, no CTM, null svg) arm zero capture; matching pan ends release nothing', () => {
    // Right button: gated before preventDefault and capture.
    const svg = makeSvg();
    const { result } = renderHook(() => useZoomPan({ current: svg }));
    const right = { button: 2, pointerId: 3, clientX: 100, clientY: 100, preventDefault: vi.fn() };
    expect(() => { act(() => { result.current.handlePanStart(right, 0, 0); }); }).not.toThrow();
    expect(right.preventDefault).not.toHaveBeenCalled();
    expect(svg.setPointerCapture).not.toHaveBeenCalled();
    expect(result.current.panning).toBeNull();
    expect(() => { act(() => { result.current.handlePanEnd({ pointerId: 3 }); }); }).not.toThrow();
    expect(svg.releasePointerCapture).not.toHaveBeenCalled();

    // No-CTM start: clientToSVG bails before the commit, so nothing is captured.
    const noCtmSvg = makeSvg({ ctm: null });
    const noCtm = renderHook(() => useZoomPan({ current: noCtmSvg }));
    const down = { button: 0, pointerId: 4, clientX: 100, clientY: 100, preventDefault: vi.fn() };
    expect(() => { act(() => { noCtm.result.current.handlePanStart(down, 0, 0); }); }).not.toThrow();
    expect(noCtmSvg.setPointerCapture).not.toHaveBeenCalled();
    expect(noCtm.result.current.panning).toBeNull();
    expect(() => { act(() => { noCtm.result.current.handlePanEnd({ pointerId: 4 }); }); }).not.toThrow();
    expect(noCtmSvg.releasePointerCapture).not.toHaveBeenCalled();

    // Null SVG: button gate passes before the SVG guard, so default is still
    // prevented, but no pan session begins without an SVG to measure against.
    const nullRef = renderHook(() => useZoomPan({ current: null }));
    const onNullSvg = { button: 0, pointerId: 5, clientX: 100, clientY: 100, preventDefault: vi.fn() };
    expect(() => { act(() => { nullRef.result.current.handlePanStart(onNullSvg, 0, 0); }); }).not.toThrow();
    expect(onNullSvg.preventDefault).toHaveBeenCalledTimes(1);
    expect(nullRef.result.current.panning).toBeNull();
    expect(() => { act(() => { nullRef.result.current.handlePanEnd({ pointerId: 5 }); }); }).not.toThrow();

    // End with no preceding start at all: bails on null panning, zero release calls.
    const freshSvg = makeSvg();
    const fresh = renderHook(() => useZoomPan({ current: freshSvg }));
    expect(() => { act(() => { fresh.result.current.handlePanEnd({ pointerId: 9 }); }); }).not.toThrow();
    expect(freshSvg.releasePointerCapture).not.toHaveBeenCalled();
    expect(fresh.result.current.panning).toBeNull();
  });

  it('plain (unmodified) wheel zooms and prevents default; a direct call with no SVG prevents default but does not zoom', () => {
    const svgRef = { current: makeSvg() };
    const { result } = renderHook(() => useZoomPan(svgRef));
    // Run BW (owner ruling 2026-12-08): the metaKey gate is gone — the gesture
    // parity leg of the hex twin's law. preventDefault runs before the SVG
    // projection bail, so every wheel reaching the zoom lane is suppressed.
    const plain = wheelEvent(-30);
    act(() => { result.current.handleWheel(plain); });
    expect(plain.preventDefault).toHaveBeenCalledTimes(1);
    expect(result.current.zoom).toBeCloseTo(Math.exp(30 * WHEEL_ZOOM_RATE), 10);

    const nullRef = renderHook(() => useZoomPan({ current: null }));
    const noSvg = wheelEvent(-30);
    act(() => { nullRef.result.current.handleWheel(noSvg); });
    expect(noSvg.preventDefault).toHaveBeenCalledTimes(1);
    expect(nullRef.result.current.zoom).toBe(1);
  });

  // Run BW: the ±20 px accumulator + fixed ×1.05/0.95 step model is REPLACED
  // by the hex twin's continuous exponential — no threshold, no restart leg.
  // This test owns the deltaMode normalization laws and the synchronous mirror
  // restatement (rapid events inside one commit window compound, not restart).
  it('wheel is threshold-free: tiny deltas zoom exponentially, deltaMode 1 normalizes ×33, deltaMode 2 rides raw px, same-window events compound', () => {
    const { result } = renderHook(() => useZoomPan({ current: makeSvg() }));
    // A -15 tick (sub-threshold dead under the old accumulator) now zooms live.
    const tick = wheelEvent(-15);
    act(() => { result.current.handleWheel(tick); });
    expect(tick.preventDefault).toHaveBeenCalledTimes(1);
    expect(result.current.zoom).toBeCloseTo(Math.exp(15 * WHEEL_ZOOM_RATE), 10);

    // Firefox line-mode (~3 lines/notch) normalizes to px before the log.
    act(() => { result.current.handleWheel(wheelEvent(-3, { deltaMode: 1 })); });
    expect(result.current.zoom).toBeCloseTo(
      Math.exp((15 + 3 * WHEEL_LINE_PX) * WHEEL_ZOOM_RATE), 10);

    // Percent mode is spec-legal but no shipping browser emits DOM_DELTA_PERCENT
    // — it rides raw px, the same documented law as the hex twin.
    act(() => { result.current.handleWheel(wheelEvent(-100, { deltaMode: 2 })); });
    expect(result.current.zoom).toBeCloseTo(
      Math.exp((15 + 3 * WHEEL_LINE_PX + 100) * WHEEL_ZOOM_RATE), 10);

    // Synchronous mirror restatement: two events inside ONE act() (a commit
    // window) compound against the live mirrors — without the restatement both
    // would restart from the last committed zoom and land on e^0.2, not e^0.4.
    const twin = renderHook(() => useZoomPan({ current: makeSvg() }));
    act(() => {
      twin.result.current.handleWheel(wheelEvent(-100));
      twin.result.current.handleWheel(wheelEvent(-100));
    });
    expect(twin.result.current.zoom).toBeCloseTo(Math.exp(2 * 100 * WHEEL_ZOOM_RATE), 10);
  });

  // Criterion 5: gesture-to-button parity on both surfaces — one ≈100 px notch
  // must land within 5% of the toolbar zoomIn/zoomOut factors (1.25 / 0.8).
  it('gesture-to-button parity: a ~100 px notch is within 5% of each toolbar step factor', () => {
    expect(Math.abs(Math.exp(100 * WHEEL_ZOOM_RATE) / 1.25 - 1)).toBeLessThan(0.05);
    expect(Math.abs(Math.exp(-100 * WHEEL_ZOOM_RATE) / 0.8 - 1)).toBeLessThan(0.05);
  });

  it('wheel zoom anchors the cursor with exact zoom and pan bytes in each direction', () => {
    const inCase = renderHook(() => useZoomPan({ current: makeSvg() }));
    // client(100,100) -> scale(2) -> anchor world(200,200)
    const inEvent = wheelEvent(-30);
    act(() => { inCase.result.current.handleWheel(inEvent); });
    expect(inEvent.preventDefault).toHaveBeenCalledTimes(1);
    const zoomedIn = Math.exp(30 * WHEEL_ZOOM_RATE);
    expect(inCase.result.current.zoom).toBeCloseTo(zoomedIn, 10);
    // anchor law: pan = world − world × (1/newZoom)
    expect(inCase.result.current.panX).toBeCloseTo(200 - 200 / zoomedIn, 6);
    expect(inCase.result.current.panY).toBeCloseTo(200 - 200 / zoomedIn, 6);

    const outCase = renderHook(() => useZoomPan({ current: makeSvg() }));
    const outEvent = wheelEvent(30);
    act(() => { outCase.result.current.handleWheel(outEvent); });
    expect(outEvent.preventDefault).toHaveBeenCalledTimes(1);
    const zoomedOut = Math.exp(-30 * WHEEL_ZOOM_RATE);
    expect(outCase.result.current.zoom).toBeCloseTo(zoomedOut, 10);
    expect(outCase.result.current.panX).toBeCloseTo(200 - 200 / zoomedOut, 6);
    expect(outCase.result.current.panY).toBeCloseTo(200 - 200 / zoomedOut, 6);
  });

  it('consecutive wheel gestures compound multiplicatively and clamp at MIN/MAX_ZOOM', () => {
    const { result } = renderHook(() => useZoomPan({ current: makeSvg() }));
    act(() => { result.current.handleWheel(wheelEvent(-30)); });
    act(() => { result.current.handleWheel(wheelEvent(-30)); });
    expect(result.current.zoom).toBeCloseTo(Math.exp(60 * WHEEL_ZOOM_RATE), 10);

    // Wheel up at the ceiling: extra wheel events hold the exact max.
    act(() => { result.current.resetView(); });
    act(() => {
      for (let i = 0; i < 7; i++) result.current.zoomIn();
    });
    expect(result.current.zoom).toBe(MAX_ZOOM);
    act(() => { result.current.handleWheel(wheelEvent(-300)); });
    expect(result.current.zoom).toBe(MAX_ZOOM);

    // Wheel down at the floor: hold the exact min.
    act(() => { result.current.resetView(); });
    act(() => {
      for (let i = 0; i < 7; i++) result.current.zoomOut();
    });
    expect(result.current.zoom).toBe(MIN_ZOOM);
    act(() => { result.current.handleWheel(wheelEvent(300)); });
    expect(result.current.zoom).toBe(MIN_ZOOM);
  });
});

// ── Keyboard camera lane (owner 2026-11-25, trackpad game-day) ──
// useHeldKeys is mocked wholesale: the KEY→frame contract is owned by
// useHeldKeys.test.js — here we pin only the frame→view interpretation
// (constant-screen-speed pan through the live viewBox, center-pinned
// exponential zoom, R → resetView) and the keyboardEnabled arm/quiet flag.
const keyLane = vi.hoisted(() => ({ opts: null }));
vi.mock('../../../hooks/ui/useHeldKeys', () => ({
  default: (opts) => { keyLane.opts = opts; },
}));

const keyboardSvg = () => ({
  current: {
    getBoundingClientRect: () => ({ width: 600, height: 300 }),
    viewBox: { baseVal: { width: 1200, height: 1200 } },
  },
});
const frame = (input) => act(() => { keyLane.opts.onFrame(input); });

describe('useZoomPan keyboard lane', () => {
  it('reports the arm state down to useHeldKeys (silent hook by default); frames without a live svg are inert', () => {
    const { rerender, result } = renderHook(
      ({ enabled }) => useZoomPan({ current: null }, { keyboardEnabled: enabled }),
      { initialProps: { enabled: false } },
    );
    expect(keyLane.opts.enabled).toBe(false);
    expect(keyLane.opts.onAction).toBeUndefined();
    rerender({ enabled: true });
    expect(keyLane.opts.enabled).toBe(true);
    expect(keyLane.opts.onAction).toBeTypeOf('function');
    // Armed but no svg on the ref: the frame guard bails before any write.
    expect(() => frame({ forward: 1, strafe: 1, zoom: 1, shift: false, dt: 0.05 })).not.toThrow();
    expect(result.current.zoom).toBe(1);
    expect(result.current.panX).toBe(0);
  });

  it('pan keeps constant SCREEN speed: 900 css px/s → viewBox-side through the live rect (W = panY -90/tick)', () => {
    const { result } = renderHook(() => useZoomPan(keyboardSvg(), { keyboardEnabled: true }));
    frame({ forward: 1, strafe: 0, zoom: 0, shift: false, dt: 0.1 });
    // scale = viewW/rectW = 1200/600 = 2 svg units per css px.
    expect(result.current.panY).toBeCloseTo(-180, 6);
    frame({ forward: 0, strafe: 1, zoom: 0, shift: false, dt: 0.1 });
    expect(result.current.panX).toBeCloseTo(180, 6);
    // Shift doubles.
    frame({ forward: -1, strafe: 0, zoom: 0, shift: true, dt: 0.1 });
    expect(result.current.panY).toBeCloseTo(-180 + 360, 6);
  });

  it('zoom pins the viewport centre and clamps at MIN/MAX', () => {
    const { result } = renderHook(() => useZoomPan(keyboardSvg(), { keyboardEnabled: true }));
    frame({ forward: 0, strafe: 0, zoom: 1, shift: false, dt: 0.05 });
    expect(result.current.zoom).toBeCloseTo(Math.exp(0.05 * 0.9), 6);
    // Centre was (600, 600); after narrowing, pan = 600 - viewW'/2 each side.
    expect(result.current.panX).toBeCloseTo(600 - 600 / result.current.zoom, 6);
    expect(result.current.panY).toBeCloseTo(600 - 600 / result.current.zoom, 6);
    // ~31 frames saturate each direction (ln4 / (0.9*0.05)); 100 is ~3x need.
    for (let i = 0; i < 100; i++) frame({ forward: 0, strafe: 0, zoom: 1, shift: false, dt: 0.05 });
    expect(result.current.zoom).toBe(MAX_ZOOM);
    for (let i = 0; i < 100; i++) frame({ forward: 0, strafe: 0, zoom: -1, shift: false, dt: 0.05 });
    expect(result.current.zoom).toBe(MIN_ZOOM);
  });

  it('R resets to the toolbar-identical home view', () => {
    const { result } = renderHook(() => useZoomPan(keyboardSvg(), { keyboardEnabled: true }));
    frame({ forward: 1, strafe: 1, zoom: 1, shift: false, dt: 0.1 });
    expect(result.current.zoom).not.toBe(1);
    act(() => { keyLane.opts.onAction('reset'); });
    expect(result.current.zoom).toBe(1);
    expect(result.current.panX).toBe(0);
    expect(result.current.panY).toBe(0);
  });
});

// ── Stored-view lane (owner ruling 2026-12-07, backlog run BS) ──
// Adopt-on-mount + persist-on-gesture parity with the outdoor hex lane: the
// doc's FLAT top-level trio (maps.js:450 flat-view law) initializes the
// camera once per map; committed gestures flow out through onViewCommit (the
// caller wires it to setMapData → the existing debounced whole-doc PUT).
// Mount-without-gesture never commits (authored-key law). resolveIndoorStoredView
// is pinned both directly and through the hook for the four acceptance legs:
// adopt, fit-fallback, clamp, persist-on-gesture.
describe('useZoomPan stored-view lane', () => {
  it('resolveIndoorStoredView: verbatim adoption, fit fallback for absent/invalid, MIN/MAX clamp', () => {
    // Battle-arena baseline trio rides through byte-verbatim.
    expect(resolveIndoorStoredView({ zoom: 2, panX: 0, panY: 0 }))
      .toEqual({ zoom: 2, panX: 0, panY: 0 });
    expect(resolveIndoorStoredView({ zoom: 0.5, panX: -120.25, panY: 37.5 }))
      .toEqual({ zoom: 0.5, panX: -120.25, panY: 37.5 });
    // Absent trio / absent keys / invalid values → the exact default fit view.
    expect(resolveIndoorStoredView(null)).toEqual({ zoom: 1, panX: 0, panY: 0 });
    expect(resolveIndoorStoredView({})).toEqual({ zoom: 1, panX: 0, panY: 0 });
    expect(resolveIndoorStoredView({ zoom: '2', panX: NaN, panY: null }))
      .toEqual({ zoom: 1, panX: 0, panY: 0 });
    expect(resolveIndoorStoredView({ zoom: Infinity, panX: undefined, panY: '5' }))
      .toEqual({ zoom: 1, panX: 0, panY: 0 });
    // Criterion 6: adopted zoom is clamped into the config bounds — a doc
    // with zoom 99 must land on the SAME ceiling the = lane saturates at.
    expect(resolveIndoorStoredView({ zoom: 99 }).zoom).toBe(MAX_ZOOM);
    expect(resolveIndoorStoredView({ zoom: 0.01 }).zoom).toBe(MIN_ZOOM);
    expect(resolveIndoorStoredView({ zoom: -3 }).zoom).toBe(MIN_ZOOM);
  });

  it('adopts the doc trio on mount (battle-arena bytes) and re-adopts only on a map switch', () => {
    const { result, rerender } = renderHook(
      ({ storedView, viewKey }) => useZoomPan({ current: null }, { storedView, viewKey }),
      { initialProps: { storedView: null, viewKey: 'battle-arena' } },
    );
    // Loading: no doc yet — the default view stands until the bytes land.
    expect(result.current.zoom).toBe(1);
    // Doc load: trio adopted verbatim (SVG_SIZE 800 / zoom 2 → viewBox 400).
    rerender({ storedView: { zoom: 2, panX: 0, panY: 0 }, viewKey: 'battle-arena' });
    expect(result.current.zoom).toBe(2);
    // Mid-session doc churn (own-write echo / foreign PUT): mount-only law —
    // the camera never follows the trio after this map adopted.
    rerender({ storedView: { zoom: 3, panX: 50, panY: 60 }, viewKey: 'battle-arena' });
    expect(result.current.zoom).toBe(2);
    expect(result.current.panX).toBe(0);
    // Map switch: the new doc's trio is adopted.
    rerender({ storedView: { zoom: 1.5, panX: -20, panY: -30 }, viewKey: 'other-map' });
    expect(result.current.zoom).toBe(1.5);
    expect(result.current.panX).toBe(-20);
    expect(result.current.panY).toBe(-30);
  });

  it('fit fallback: a doc without the trio mounts at exactly the old default view', () => {
    const { result } = renderHook(() => useZoomPan({ current: null },
      { storedView: {}, viewKey: 'fresh-doc' }));
    expect(result.current.zoom).toBe(1);
    expect(result.current.panX).toBe(0);
    expect(result.current.panY).toBe(0);
  });

  it('mount never commits: adoption and doc churn drive zero onViewCommit calls', () => {
    const onViewCommit = vi.fn();
    const { rerender } = renderHook(
      ({ storedView }) => useZoomPan({ current: null },
        { storedView, viewKey: 'battle-arena', onViewCommit }),
      { initialProps: { storedView: { zoom: 2, panX: 0, panY: 0 } } },
    );
    rerender({ storedView: { zoom: 2, panX: 0, panY: 0 } });
    rerender({ storedView: { zoom: 4, panX: 10, panY: 10 } });
    expect(onViewCommit).not.toHaveBeenCalled();
  });

  it('every gesture lane commits the settled bytes through onViewCommit', () => {
    const onViewCommit = vi.fn();
    const svgRef = { current: makeSvg() };
    const { result } = renderHook(() => useZoomPan(svgRef,
      { storedView: { zoom: 2, panX: 0, panY: 0 }, viewKey: 'm', onViewCommit }));
    // Adoption alone stays quiet (the mount-never-writes precondition).
    expect(onViewCommit).not.toHaveBeenCalled();

    // Wheel zoom (plain-wheel lane, run BW parity with hex): committed bytes
    // are the live view.
    act(() => { result.current.handleWheel(wheelEvent(-30)); });
    expect(onViewCommit).toHaveBeenCalledTimes(1);
    expect(onViewCommit).toHaveBeenLastCalledWith(result.current.zoom, result.current.panX, result.current.panY);
    expect(result.current.zoom).toBeCloseTo(2 * Math.exp(30 * 0.002), 10);

    // Toolbar button step.
    act(() => { result.current.zoomIn(); });
    expect(onViewCommit).toHaveBeenCalledTimes(2);
    expect(onViewCommit).toHaveBeenLastCalledWith(result.current.zoom, result.current.panX, result.current.panY);
    expect(result.current.zoom).toBeCloseTo(2 * Math.exp(30 * 0.002) * 1.25, 10);

    // Drag pan.
    act(() => { result.current.handlePanStart({ button: 0, pointerId: 1, clientX: 100, clientY: 100, preventDefault: vi.fn() }, result.current.panX, result.current.panY); });
    act(() => { result.current.handlePanMove({ clientX: 110, clientY: 110, preventDefault: vi.fn() }); });
    const panCommitted = onViewCommit.mock.calls.length;
    expect(panCommitted).toBeGreaterThan(2);
    expect(result.current.panX).toBeLessThan(0); // the drag actually moved the view
    expect(onViewCommit).toHaveBeenLastCalledWith(result.current.zoom, result.current.panX, result.current.panY);
    act(() => { result.current.handlePanEnd({ pointerId: 1 }); });
    expect(onViewCommit).toHaveBeenCalledTimes(panCommitted); // end alone is inert

    // R / resetView persists the home view (superseding the stored trio).
    act(() => { result.current.resetView(); });
    expect(onViewCommit).toHaveBeenLastCalledWith(1, 0, 0);
  });

  it('held-key frames commit through the same seam', () => {
    const onViewCommit = vi.fn();
    const { result } = renderHook(() => useZoomPan(keyboardSvg(), {
      keyboardEnabled: true,
      storedView: { zoom: 1, panX: 0, panY: 0 },
      viewKey: 'm',
      onViewCommit,
    }));
    frame({ forward: 1, strafe: 0, zoom: 0, shift: false, dt: 0.1 });
    expect(onViewCommit).toHaveBeenCalledTimes(1);
    expect(onViewCommit).toHaveBeenLastCalledWith(1, 0, result.current.panY);
    // R through the keyboard lane persists the home view too.
    act(() => { keyLane.opts.onAction('reset'); });
    expect(onViewCommit).toHaveBeenLastCalledWith(1, 0, 0);
  });

  it('a map switch mid-session re-arms gesture tracking against the NEW doc', () => {
    const onViewCommit = vi.fn();
    const { result, rerender } = renderHook(
      ({ storedView, viewKey }) => useZoomPan({ current: null }, { storedView, viewKey, onViewCommit }),
      { initialProps: { storedView: { zoom: 2, panX: 0, panY: 0 }, viewKey: 'map-a' } },
    );
    act(() => { result.current.zoomIn(); }); // gesture on map A
    expect(onViewCommit).toHaveBeenCalledTimes(1);
    // Switch to map B: adoption settles B's bytes WITHOUT committing them
    // back (the gesture flag cleared — mount-never-writes per map).
    onViewCommit.mockClear();
    rerender({ storedView: { zoom: 3, panX: 0, panY: 0 }, viewKey: 'map-b' });
    expect(result.current.zoom).toBe(3);
    expect(onViewCommit).not.toHaveBeenCalled();
    // A gesture on map B commits map B's bytes.
    act(() => { result.current.zoomOut(); });
    expect(onViewCommit).toHaveBeenCalledTimes(1);
    expect(onViewCommit).toHaveBeenLastCalledWith(3 * 0.8, 0, 0);
  });
});

// ── Non-passive window wheel listener (bug-indoor-map-meta-wheel-passive-preventdefault
//    + run BW gesture unification 2026-12-08) ──
// The old React `onWheel={handleWheel}` wiring (Map.jsx) ran inside React's
// PASSIVE root wheel delegation: every wheel tick logged "Unable to preventDefault
// inside passive event listener invocation." and the browser's own Cmd+wheel page
// zoom was never suppressed. The hex twin (hex-map/hooks/useZoomPan.js) proved the
// fix — a native window listener registered { passive: false } behind an
// svg.contains Node-guard. Since run BW the SAME listener feeds an UNGATED
// exponential zoom: every wheel over the board (plain or modifier) is prevented
// and zooms. These pins own: the registration options + cleanup, preventDefault
// holding through the REAL listener for plain AND metaKey wheels, and the silent
// non-Node-target guard (mirrors the hex `window listener:` test).
describe('useZoomPan non-passive wheel listener', () => {
  it('registers wheel on window with { passive: false } and removes the same handler on unmount', () => {
    const add = vi.spyOn(window, 'addEventListener');
    const remove = vi.spyOn(window, 'removeEventListener');
    const { unmount } = renderHook(() => useZoomPan({ current: null }));
    const reg = add.mock.calls.find(([type]) => type === 'wheel');
    expect(reg).toBeTruthy();
    expect(reg[2]).toEqual({ passive: false });
    unmount();
    const off = remove.mock.calls.find(([type]) => type === 'wheel');
    expect(off).toBeTruthy();
    expect(off[1]).toBe(reg[1]); // exact handler identity released — no leak
    add.mockRestore();
    remove.mockRestore();
  });

  it('every wheel over the svg is prevented AND zooms (plain and metaKey — page zoom suppressed); window-target dispatch is a silent no-op', () => {
    const nodeTarget = document.createElement('div');
    document.body.appendChild(nodeTarget);
    const svg = makeSvg();
    // Faithful to the real DOM signature: Node targets only.
    svg.contains = (t) => {
      if (!(t instanceof Node)) {
        throw new TypeError("Failed to execute 'contains' on 'Node': parameter 1 is not of type 'Node'.");
      }
      return t === nodeTarget;
    };
    const { result } = renderHook(() => useZoomPan({ current: svg }));
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const uncaught = [];
    const onError = (e) => uncaught.push(e.message);
    window.addEventListener('error', onError);

    // Window-target dispatch (a synthetic-harness-only shape — real wheel
    // targets are always Nodes): the guard drops it BEFORE contains, so zero
    // TypeErrors, nothing prevented, nothing zoomed.
    const ghost = new WheelEvent('wheel', { deltaY: -30, cancelable: true });
    act(() => { window.dispatchEvent(ghost); });
    expect(ghost.defaultPrevented).toBe(false);
    expect(result.current.zoom).toBe(1);
    expect(uncaught).toEqual([]);

    // PLAIN wheel on a Node inside the svg (run BW: the metaKey gate is gone):
    // preventDefault HOLDS (the d383ea67d passive fix) and the exponential
    // zoom fires — deltaY −30 → ×e^0.06.
    const plain = new WheelEvent('wheel', {
      deltaY: -30, clientX: 100, clientY: 100, bubbles: true, cancelable: true,
    });
    act(() => { nodeTarget.dispatchEvent(plain); });
    expect(plain.defaultPrevented).toBe(true);
    expect(result.current.zoom).toBeCloseTo(Math.exp(30 * 0.002), 10);

    // Cmd+wheel over the board is prevented too — the browser's own page zoom
    // stays suppressed — and rides the same zoom law, compounding: ×e^0.12.
    const metaWheel = new WheelEvent('wheel', {
      deltaY: -30, metaKey: true, clientX: 100, clientY: 100, bubbles: true, cancelable: true,
    });
    act(() => { nodeTarget.dispatchEvent(metaWheel); });
    expect(metaWheel.defaultPrevented).toBe(true);
    expect(result.current.zoom).toBeCloseTo(Math.exp(60 * 0.002), 10);

    window.removeEventListener('error', onError);
    consoleError.mockRestore();
    nodeTarget.remove();
  });
});
