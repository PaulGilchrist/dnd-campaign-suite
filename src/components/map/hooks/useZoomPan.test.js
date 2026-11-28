// @maintained-by-ai 2026-11-28
// useZoomPan — square-map transform lane. Distinct from hex-map zoom lane (#807):
// this hook mirrors zoomValueRef/panValueRefs via effects, so sequential wheel events
// compound with no hex zoomRef staleness quirk — feed inputs, pin output bytes.
// Sole owner: Map*.test.jsx consumers mock this hook wholesale; sibling hooks only
// borrow the makeSvg capture-ledger canon, they never exercise this hook.
// 2026-11-28 pass (21 -> 15): the four pan-gesture tests (button gate, move bytes,
// #917 capture ledger, #917 failed starts) replayed one gesture from different angles —
// consolidated into one full-gesture test (start commit + capture + move bytes +
// release + inert-after-end + re-pair) and one zero-capture failed-start table.
// Sub-threshold and accumulate-then-reset wheel tests merged (both pin the same
// accumulator contract). clientToSVG + getGridFromEvent merged (same delegation, same
// fake). zoomIn/zoomOut mirrors merged. Keyboard arm-state and no-svg-inert merged.
// #917 release-pairing regression pins retained verbatim: release throws NotFoundError
// unless that pointerId is captured (faithful capture-tracking element).
import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import useZoomPan from './useZoomPan.js';

// Pinned literals — the exact contract of useZoomPan. Do not import from config.
const MIN_ZOOM = 0.25;
const MAX_ZOOM = 4;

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
  metaKey: true,
  preventDefault: vi.fn(),
  clientX: 100,
  clientY: 100,
  deltaY,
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

  it('wheel without metaKey is fully inert; wheel with metaKey but no SVG prevents default but does not zoom', () => {
    const svgRef = { current: makeSvg() };
    const { result } = renderHook(() => useZoomPan(svgRef));
    const plain = wheelEvent(-30, { metaKey: false });
    act(() => { result.current.handleWheel(plain); });
    expect(plain.preventDefault).not.toHaveBeenCalled();
    expect(result.current.zoom).toBe(1);
    expect(result.current.panX).toBe(0);
    expect(result.current.panY).toBe(0);

    const nullRef = renderHook(() => useZoomPan({ current: null }));
    const noSvg = wheelEvent(-30);
    act(() => { nullRef.result.current.handleWheel(noSvg); });
    expect(noSvg.preventDefault).toHaveBeenCalledTimes(1);
    expect(nullRef.result.current.zoom).toBe(1);
  });

  // #917(b) a sub-threshold wheel tick keeps factor === 1 — there is nothing to zoom.
  // Pre-fix RED: the fall-through wrote setZoom/setPanX/setPanY every tick, and the
  // lossy x-(x-pan) round trip churned the held pan bytes (-19.9 -> ...006) plus an
  // extra re-render even though the zoom factor was 1. Also owns the accumulator
  // contract: crossing fires once, then accumulation restarts from zero.
  it('#917 sub-threshold wheel ticks perform zero zoom/pan writes; crossing fires byte-exact once, then accumulation restarts', () => {
    let renders = 0;
    const svgRef = { current: makeSvg() };
    const { result } = renderHook(() => { renders += 1; return useZoomPan(svgRef); });

    // Arm a non-representable held pan via a real gesture: svg start(200,200),
    // move delta (20,20) => panX = panY = fl(0.1 - 20) = -19.9.
    act(() => { result.current.handlePanStart({ button: 0, pointerId: 1, clientX: 100, clientY: 100, preventDefault: vi.fn() }, 0.1, 0.1); });
    act(() => { result.current.handlePanMove({ clientX: 110, clientY: 110, preventDefault: vi.fn() }); });
    act(() => { result.current.handlePanEnd({ pointerId: 1 }); });
    expect(result.current.panX).toBe(-19.9);
    expect(result.current.panY).toBe(-19.9);

    // Below the 20-delta threshold: factor stays 1 => zero writes.
    const rendersBefore = renders;
    const hold = wheelEvent(-15);
    expect(() => { act(() => { result.current.handleWheel(hold); }); }).not.toThrow();
    expect(hold.preventDefault).toHaveBeenCalledTimes(1); // default handling intact
    expect(result.current.zoom).toBe(1);
    expect(result.current.panX).toBe(-19.9); // churn pre-fix: -19.900000000000006
    expect(result.current.panY).toBe(-19.9);
    expect(renders).toBe(rendersBefore); // zero writes => zero re-renders (SSE/POST churn)

    // Accumulation across the guard: -15 + -10 = -25 crosses, fires once, byte-exact.
    expect(() => { act(() => { result.current.handleWheel(wheelEvent(-10)); }); }).not.toThrow();
    expect(result.current.zoom).toBe(1.05);
    expect(result.current.panX).toBe(-9.428571428571416);
    expect(result.current.panY).toBe(-9.428571428571416);
    expect(renders).toBe(rendersBefore + 1); // the real zoom renders exactly once

    // Accumulator reset after firing: -15 alone must not fire again.
    act(() => { result.current.handleWheel(wheelEvent(-15)); });
    expect(result.current.zoom).toBe(1.05);
    expect(renders).toBe(rendersBefore + 1);
  });

  it('trackpad wheel zooms to the cursor with exact zoom and pan bytes in each direction', () => {
    const inRef = { current: makeSvg() };
    const zoomInCase = renderHook(() => useZoomPan(inRef));
    // client(100,100) -> scale(2) -> anchor SVG(200,200)
    const inEvent = wheelEvent(-30);
    act(() => { zoomInCase.result.current.handleWheel(inEvent); });
    expect(inEvent.preventDefault).toHaveBeenCalledTimes(1);
    expect(zoomInCase.result.current.zoom).toBe(1.05);
    expect(zoomInCase.result.current.panX).toBe(9.523809523809547);
    expect(zoomInCase.result.current.panY).toBe(9.523809523809547);

    const outCase = renderHook(() => useZoomPan({ current: makeSvg() }));
    const outEvent = wheelEvent(30);
    act(() => { outCase.result.current.handleWheel(outEvent); });
    expect(outEvent.preventDefault).toHaveBeenCalledTimes(1);
    expect(outCase.result.current.zoom).toBe(0.95);
    expect(outCase.result.current.panX).toBe(-10.52631578947367);
    expect(outCase.result.current.panY).toBe(-10.52631578947367);
  });

  it('consecutive wheel gestures compound multiplicatively and clamp at MIN/MAX_ZOOM', () => {
    const { result } = renderHook(() => useZoomPan({ current: makeSvg() }));
    act(() => { result.current.handleWheel(wheelEvent(-30)); });
    act(() => { result.current.handleWheel(wheelEvent(-30)); });
    expect(result.current.zoom).toBe(1.1025);

    // Pinch-in at the ceiling: extra wheel events hold the exact max.
    act(() => { result.current.resetView(); });
    act(() => {
      for (let i = 0; i < 7; i++) result.current.zoomIn();
    });
    expect(result.current.zoom).toBe(MAX_ZOOM);
    act(() => { result.current.handleWheel(wheelEvent(-300)); });
    expect(result.current.zoom).toBe(MAX_ZOOM);

    // Pinch-out at the floor: hold the exact min.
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
