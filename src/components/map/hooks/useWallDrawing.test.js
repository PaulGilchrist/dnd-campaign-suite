// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-11-28
// Lane: useWallDrawing pointer contract (grid wall paint/erase).
// Owned here: cell-key writes via setMapData, painting stroke anchor, pointer
// capture acquire/release, guard order. Wall MATH (computeEffectiveWalls etc.)
// is owned by the wall services tests (#904); toolbar/tool routing matrix is
// owned by Map-tool-handlers.test.jsx (#911/#912), which mocks this hook.
//
// Structure (13 cases):
//   down-guard matrix (read-only / non-wall tool / off-grid / right-button):
//     exact full-zero bundle, then the up/leave terminals run through the failed
//     gesture and must release nothing — #883 discipline generalized to every
//     failed down (pre-fix they released captures the down never acquired,
//     throwing NotFoundError in real browsers; the faithful mock throws too).
//   drag matrices: full paint/erase drags write the exact cell Set sequence,
//     capture + release at the terminals.
//   move-guard matrix (read-only / no stroke / non-wall tool / off-grid).
//   mid-stroke leave: release, clear painting, keep painted walls (no rollback).
//   null-svg survival: gesture runs to commit and clean release with no element.
//   #1348 pairing: capture once, release exactly once, late terminal does not
//     double-release. No invocationCallOrder ledgers (drag-hook canon
//     #2189/#2193) — capture-after-grid-guard ordering is pinned observably by
//     the matrix's off-grid row (captured: false), not by call-order introspection.
// #883/fix#53 strand class: this lane's svg was once a bare vi.fn() capture pair
// that never threw, hiding the pre-fix defect (capture fired BEFORE the grid
// guard, and up/leave released captures the down never acquired). Upgraded to a
// faithful capture-tracking element (house faithful-mock canon, fix#55/
// useZoomPan.test.js makeSvg): release throws NotFoundError unless that
// pointerId is captured.
import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import useWallDrawing from './useWallDrawing.js';
import { TOOL_PAINT, TOOL_ERASE, TOOL_NONE } from '../../../config/mapConfig.js';

const GRID = 64; // fake pixel size of one grid cell (binary-exact divisions)

// Faithful pointer-capture ledger (real Element.prototype semantics): capture arms a
// pointerId; release of an un-captured (or mismatched) pointerId throws NotFoundError.
const makeCapturingSvg = () => {
  const captured = new Set();
  return {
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

// Stateful mapData harness (#906): update functions mutate a real Set store.
const createMapData = (initialWalls = []) => {
  let mapData = { walls: new Set(initialWalls) };
  const setMapData = vi.fn((update) => {
    mapData = update(mapData);
    return mapData;
  });
  return { setMapData, getWalls: () => mapData.walls };
};

const pointerAt = (type, x, y, id = 7, button = 0) =>
  new PointerEvent(type, { pointerId: id, clientX: x, clientY: y, button });

const watchPreventDefault = (event) => {
  const spy = vi.fn();
  event.preventDefault = spy;
  return spy;
};

describe('useWallDrawing', () => {
  let svgRef;
  let getGridFromEvent;

  beforeEach(() => {
    svgRef = { current: makeCapturingSvg() };
    // Pixel->grid fake fixed at GRID px/cell so coordinates drive the geometry.
    getGridFromEvent = vi.fn((e) => ({ gridX: e.clientX / GRID, gridY: e.clientY / GRID }));
  });

  const getHook = ({ isLocalhost = true, tool = TOOL_PAINT } = {}) => {
    const { result } = renderHook(() =>
      useWallDrawing({ isLocalhost, tool, getGridFromEvent, svgRef })
    );
    return result;
  };

  // Right-button rows carry the backlog 2026-11-16 XC law: a secondary press
  // must not arm a wall stroke or capture — capture retargets the trusted
  // `contextmenu` away from the placed-item hit-rect handler (see
  // useSelectMove.test.js twin).
  it.each([
    { name: 'a read-only client', isLocalhost: false, tool: TOOL_PAINT, button: 0, onGrid: true, prevented: false },
    { name: 'a non-wall tool', isLocalhost: true, tool: TOOL_NONE, button: 0, onGrid: true, prevented: false },
    // Outside the grid the source still preventDefaults but must NOT capture
    // before the grid guard fails — fix#53 house shape (useRuler.js:22-27
    // validate-capture-commit): a failed down that captured stranded the pointer.
    { name: 'a press outside the grid', isLocalhost: true, tool: TOOL_PAINT, button: 0, onGrid: false, prevented: true },
    { name: 'a right-button press', isLocalhost: true, tool: TOOL_PAINT, button: 2, onGrid: true, prevented: false },
  ])('pointer down refuses to write for $name and its terminals release nothing', ({ isLocalhost, tool, button, onGrid, prevented }) => {
    const result = getHook({ isLocalhost, tool });
    const { setMapData, getWalls } = createMapData();
    if (!onGrid) getGridFromEvent.mockReturnValue(null);

    const event = pointerAt('down', 96, 112, 7, button);
    const preventedSpy = watchPreventDefault(event);

    act(() => {
      result.current.handleGridPointerDown(event, setMapData);
    });

    expect(setMapData).not.toHaveBeenCalled();
    expect(getWalls()).toEqual(new Set());
    expect(result.current.painting).toBeNull();
    expect(preventedSpy).toHaveBeenCalledTimes(prevented ? 1 : 0);
    const svg = svgRef.current;
    expect(svg.setPointerCapture).not.toHaveBeenCalled();
    expect(svg.captured.size).toBe(0);

    // #883: a failed down never captured — both terminals must bail silently.
    // Pre-fix the up/leave here released captures that were never acquired
    // (or threw NotFoundError on this faithful mock).
    act(() => {
      result.current.handleGridPointerUp(pointerAt('up', 96, 112));
    });
    act(() => {
      result.current.handleGridPointerLeave(pointerAt('leave', 96, 112));
    });
    expect(svg.releasePointerCapture).not.toHaveBeenCalled();
    expect(svg.captured.size).toBe(0);
    expect(result.current.painting).toBeNull();
  });

  // Real captured gesture: down anchors the stroke, each move extends it,
  // up releases. Cells are binary-exact: (96,112)->1,1 (160,112)->2,1 (160,192)->2,3.
  it.each([
    {
      tool: TOOL_PAINT,
      initial: ['5,5'],
      trail: [
        new Set(['5,5', '1,1']),
        new Set(['5,5', '1,1', '2,1']),
        new Set(['5,5', '1,1', '2,1', '2,3']),
      ],
    },
    {
      tool: TOOL_ERASE,
      initial: ['5,5', '1,1', '2,1', '2,3'],
      trail: [
        new Set(['5,5', '2,1', '2,3']),
        new Set(['5,5', '2,3']),
        new Set(['5,5']),
      ],
    },
  ])('a full $tool drag writes the exact cell trail', ({ tool, initial, trail }) => {
    const result = getHook({ tool });
    const { setMapData, getWalls } = createMapData(initial);

    const steps = [
      { type: 'down', x: 96, y: 112 },
      { type: 'move', x: 160, y: 112 },
      { type: 'move', x: 160, y: 192 },
    ];
    steps.forEach(({ type, x, y }, i) => {
      const event = pointerAt(type, x, y);
      const preventedSpy = watchPreventDefault(event);
      act(() => {
        if (type === 'down') {
          result.current.handleGridPointerDown(event, setMapData);
        } else {
          // Feed the hook's own painting state, exactly as Map.jsx wires it.
          result.current.handleGridPointerMove(event, setMapData, result.current.painting, tool);
        }
      });
      expect(getWalls()).toEqual(trail[i]);
      expect(preventedSpy).toHaveBeenCalledTimes(1);
    });

    expect(result.current.painting).not.toBeNull();
    expect(svgRef.current.setPointerCapture).toHaveBeenCalledWith(7);

    act(() => {
      result.current.handleGridPointerUp(pointerAt('up', 160, 192));
    });

    expect(result.current.painting).toBeNull();
    expect(svgRef.current.releasePointerCapture).toHaveBeenCalledWith(7);
    expect(getWalls()).toEqual(trail[trail.length - 1]);
  });

  it.each([
    { name: 'a read-only client', isLocalhost: false, painting: { gridX: 1, gridY: 1 }, tool: TOOL_PAINT, onGrid: true },
    { name: 'no active stroke', isLocalhost: true, painting: null, tool: TOOL_PAINT, onGrid: true },
    { name: 'a non-wall tool', isLocalhost: true, painting: { gridX: 1, gridY: 1 }, tool: TOOL_NONE, onGrid: true },
    { name: 'a move outside the grid', isLocalhost: true, painting: { gridX: 1, gridY: 1 }, tool: TOOL_PAINT, onGrid: false },
  ])('pointer move refuses to paint while dragging with $name', ({ isLocalhost, painting, tool, onGrid }) => {
    const result = getHook({ isLocalhost, tool });
    const { setMapData, getWalls } = createMapData();
    if (!onGrid) getGridFromEvent.mockReturnValue(null);

    act(() => {
      result.current.handleGridPointerMove(pointerAt('move', 160, 112), setMapData, painting, tool);
    });

    expect(setMapData).not.toHaveBeenCalled();
    expect(getWalls()).toEqual(new Set());
  });

  it('pointer leave ends the stroke: releases capture, clears painting, keeps painted walls', () => {
    const result = getHook({ tool: TOOL_PAINT });
    const { setMapData, getWalls } = createMapData();

    act(() => {
      result.current.handleGridPointerDown(pointerAt('down', 96, 112), setMapData);
    });
    act(() => {
      result.current.handleGridPointerLeave(pointerAt('leave', 160, 112));
    });

    expect(result.current.painting).toBeNull();
    expect(svgRef.current.releasePointerCapture).toHaveBeenCalledWith(7);
    expect(svgRef.current.captured.size).toBe(0);
    // Leaving mid-stroke does not roll back the cell painted on pointer down.
    expect(getWalls()).toEqual(new Set(['1,1']));
  });

  it('survives a missing svg element across the whole gesture without capture', () => {
    svgRef.current = null;
    const result = getHook({ tool: TOOL_PAINT });
    const { setMapData, getWalls } = createMapData();

    act(() => {
      result.current.handleGridPointerDown(pointerAt('down', 96, 112), setMapData);
    });
    expect(getWalls()).toEqual(new Set(['1,1']));
    expect(result.current.painting).not.toBeNull();

    act(() => {
      result.current.handleGridPointerMove(pointerAt('move', 160, 112), setMapData, result.current.painting, TOOL_PAINT);
    });
    expect(getWalls()).toEqual(new Set(['1,1', '2,1']));

    act(() => {
      result.current.handleGridPointerUp(pointerAt('up', 160, 112));
    });
    expect(result.current.painting).toBeNull();
  });

  // #1348 pairing law (#883/fix#53 house shape): a successful down captures
  // exactly once; the first terminal releases exactly once; later terminals
  // must not double-release (the faithful mock would throw NotFoundError).
  it('a captured stroke releases exactly once and a late terminal does not double-release (#1348)', () => {
    const result = getHook();
    const { setMapData } = createMapData();

    act(() => {
      result.current.handleGridPointerDown(pointerAt('down', 96, 112), setMapData);
    });

    const svg = svgRef.current;
    expect(result.current.painting).not.toBeNull();
    expect(svg.setPointerCapture).toHaveBeenCalledTimes(1);
    expect(svg.setPointerCapture).toHaveBeenCalledWith(7);
    expect(svg.hasPointerCapture(7)).toBe(true);

    act(() => {
      result.current.handleGridPointerUp(pointerAt('up', 160, 112));
    });
    expect(svg.releasePointerCapture).toHaveBeenCalledTimes(1);
    expect(svg.releasePointerCapture).toHaveBeenCalledWith(7);
    expect(svg.captured.size).toBe(0);

    // Late leave after up must not double-release (painting already cleared).
    act(() => {
      result.current.handleGridPointerLeave(pointerAt('leave', 160, 112));
    });
    expect(svg.releasePointerCapture).toHaveBeenCalledTimes(1);
  });
});
