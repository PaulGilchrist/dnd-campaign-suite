// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-11-28
// Lane: useItemDragging — placedItems token drag contract (Map.jsx / PlacedItems.jsx).
//   down  → guard-then-capture (guards fully validate first; capture only when the
//           drag actually starts — #883 observable consequence: failed arms
//           capture NOTHING and the terminals stay silent) + drag-ghost state bytes
//   move  → snapped clamped cell bytes via setPlacedItems + steadyAim runtime write
//   up    → release capture, clear state, onTokenMoveLanded commit exact args
//   leave → cancel: release + clear, ZERO commit writes
// Drag/drop split (do not duplicate here):
//   usePlayerDragging.test.js — mapData.players lane; useMapDrops.test.js — external drop-target lane;
//   usePlacedItems.test.js — placedItems CRUD consumer; opportunityTrigger.test.js — defender-detection
//   internals (we pin invocation args only; math owner for pixel→cell snap is THIS hook, so we feed
//   pointer coords and pin exact cell bytes, #807-style).
import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import useItemDragging from './useItemDragging.js';
import { CELL_SIZE, TOOL_PAINT, TOOL_ERASE, TOOL_SELECT } from '../../../config/mapConfig.js';
import * as runtimeState from '../../../hooks/runtime/useRuntimeState.js';

const mocks = vi.hoisted(() => ({
  onTokenMoveLanded: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../services/combat/opportunityTrigger.js', () => mocks);

describe('useItemDragging', () => {
  // Shared mutable containers so useCallback closures see current values without
  // over-mocking: svgRef/itemsHolder are objects; closures read .current at call time.
  let svgRef;
  let itemsHolder;
  let setPlacedItems;
  let setRuntimeValueSpy;

  const gridSize = 30; // max clamped cell is 29
  const campaignName = 'test-campaign';
  const mapData = { name: 'test-map' };
  // §8.4 advisory sink (Map.jsx's .map-toast channel) — the lane must thread
  // it verbatim into the onTokenMoveLanded ctx (dead-sink BH 2026-11-03).
  const advisorySink = vi.fn();

  // Fixed transforms keep every geometry assertion deterministic.
  const svgMock = (overrides = {}) => ({
    setPointerCapture: vi.fn(),
    releasePointerCapture: vi.fn(),
    createSVGPoint: () => ({
      x: 0,
      y: 0,
      matrixTransform: () => ({ x: 100, y: 100 }),
    }),
    getScreenCTM: () => ({ inverse: () => ({}) }),
    ...overrides,
  });

  const mockEvent = (overrides = {}) => ({
    stopPropagation: vi.fn(),
    preventDefault: vi.fn(),
    button: 0,
    clientX: 100,
    clientY: 100,
    pointerId: 1,
    ...overrides,
  });

  const getHook = ({ rulerMode = false, spellMode = false, tool = undefined, campaign = campaignName } = {}) =>
    renderHook(() =>
      useItemDragging({
        svgRef,
        placedItems: itemsHolder.current,
        setPlacedItems,
        gridSize,
        gridCenterX: (x) => x * CELL_SIZE + CELL_SIZE / 2,
        gridCenterY: (y) => y * CELL_SIZE + CELL_SIZE / 2,
        rulerMode,
        spellMode,
        tool,
        campaignName: campaign,
        mapData,
        setPopupHtml: advisorySink,
      })
    );

  // Begin a drag of `itemId` with the default svg (SVG point 100,100).
  const setupDrag = (itemId, hookOverrides = {}) => {
    svgRef.current = svgMock();
    const helpers = getHook(hookOverrides);
    const event = mockEvent();
    act(() => {
      helpers.result.current.handleItemPointerDown(event, itemId);
    });
    return { ...helpers, event };
  };

  // Retarget the SAME svg element (one element per real drag) so capture/release
  // spies taken at down survive into the move/up assertions.
  const moveTokenTo = (result, x, y) => {
    svgRef.current.createSVGPoint = () => ({
      x: 0,
      y: 0,
      matrixTransform: () => ({ x, y }),
    });
    act(() => {
      result.current.handleItemPointerMove(mockEvent({ clientX: x, clientY: y }));
    });
  };

  // placedItems flows through props — rerender so the up handler sees the moved token.
  const moveAndRefresh = ({ result, rerender }, x, y) => {
    moveTokenTo(result, x, y);
    act(() => rerender());
  };

  beforeEach(() => {
    svgRef = { current: null };
    itemsHolder = {
      current: [
        { id: 'item1', name: 'PlayerToken', type: 'player', gridX: 1, gridY: 1 },
        { id: 'item2', name: 'MonsterToken', type: 'monster', gridX: 2, gridY: 2 },
      ],
    };
    // Acts like React setState: applies the updater and stores the new array
    // so rerender()/later calls observe fresh data.
    setPlacedItems = vi.fn((fn) => {
      const next = typeof fn === 'function' ? fn(itemsHolder.current) : fn;
      itemsHolder.current = next;
      return next;
    });
    setRuntimeValueSpy = vi.spyOn(runtimeState, 'setRuntimeValue').mockReturnValue(undefined);
    setRuntimeValueSpy.mockClear();
    mocks.onTokenMoveLanded.mockClear();
  });

  // Pass-through vs claim matrix (paint-swallows-token-cell fix 2026-11-24):
  // ruler/wand/paint-family return BEFORE stopPropagation so the press bubbles
  // to the svg root where Map's handleToolPanStart routes it to the paint lane;
  // every other tool state keeps the token grab exactly as before.
  it.each([
    ['rulerMode is enabled', { rulerMode: true }, false],
    ['spellMode is enabled', { spellMode: true }, false],
    ['the Paint tool is armed', { tool: TOOL_PAINT }, false],
    ['the Erase tool is armed', { tool: TOOL_ERASE }, false],
    ['the Select tool is armed', { tool: TOOL_SELECT }, true],
    ['no tool is armed', {}, true],
  ])('a token press passes through when %s', (_, overrides, claims) => {
    svgRef.current = svgMock();
    const event = mockEvent();
    const { result } = getHook(overrides);
    act(() => {
      result.current.handleItemPointerDown(event, 'item1');
    });
    if (claims) {
      expect(result.current.itemDragging).not.toBeNull();
      expect(event.stopPropagation).toHaveBeenCalledTimes(1);
      expect(event.preventDefault).toHaveBeenCalledTimes(1);
    } else {
      expect(result.current.itemDragging).toBeNull();
      expect(event.stopPropagation).not.toHaveBeenCalled();
      expect(event.preventDefault).not.toHaveBeenCalled();
      expect(svgRef.current.setPointerCapture).not.toHaveBeenCalled();
    }
  });

  it('claims the pointer and opens drag state with exact offset and mover bytes', () => {
    const { result, event } = setupDrag('item1');
    expect(event.stopPropagation).toHaveBeenCalled();
    expect(event.preventDefault).toHaveBeenCalled();
    expect(svgRef.current.setPointerCapture).toHaveBeenCalledWith(1);
    // SVG point (100,100) minus center of cell (1,1) = (60,60) with CELL_SIZE 40.
    expect(result.current.itemDragging).toEqual({
      itemId: 'item1',
      pointerId: 1,
      offsetX: 40,
      offsetY: 40,
      startGridX: 1,
      startGridY: 1,
      moverName: 'PlayerToken',
      moverIsPlayer: true,
    });
  });

  // #883 capture discipline, pinned by observable consequence (no invocation-order
  // ledger): every failed down captures NOTHING (so the implicit capture never
  // strands the pointer), writes nothing, and the up/leave terminals — which bail
  // on null state — stay silent, exactly as they must on a never-pressed hook.
  it.each([
    ['a non-left button press', svgMock(), 'item1', { button: 2 }, true, false],
    ['svgRef is null', null, 'item1', {}, true, true],
    ['getScreenCTM returns null', svgMock({ getScreenCTM: () => null }), 'item1', {}, true, true],
    ['the item id is unknown', svgMock(), 'nonexistent', {}, true, true],
  ])('a failed down (%s) captures nothing, writes nothing, and stays silent',
    (_, svg, itemId, eventOverrides, expectStop, expectPrevent) => {
      svgRef.current = svg;
      const event = mockEvent(eventOverrides);
      const { result } = getHook();
      act(() => {
        result.current.handleItemPointerDown(event, itemId);
      });
      expect(result.current.itemDragging).toBeNull();
      expect(event.stopPropagation).toHaveBeenCalledTimes(expectStop ? 1 : 0);
      expect(event.preventDefault).toHaveBeenCalledTimes(expectPrevent ? 1 : 0);
      expect(setPlacedItems).not.toHaveBeenCalled();
      expect(setRuntimeValueSpy).not.toHaveBeenCalled();
      if (svgRef.current) {
        expect(svgRef.current.setPointerCapture).not.toHaveBeenCalled();
        // Up THEN late leave — safe only because the failed down never captured.
        act(() => {
          result.current.handleItemPointerUp(mockEvent());
        });
        act(() => {
          result.current.handleItemPointerLeave({ pointerId: 1 });
        });
        expect(svgRef.current.releasePointerCapture).not.toHaveBeenCalled();
      }
      expect(mocks.onTokenMoveLanded).not.toHaveBeenCalled();
    });

  it('snaps token to exact cell bytes and flags steady-aim for a moving player', () => {
    const { result } = setupDrag('item1');
    moveTokenTo(result, 150, 150);
    // 150 - offsetX(40) = 110 → floor(110 / 40) = 2
    expect(setPlacedItems).toHaveBeenCalledTimes(1);
    expect(itemsHolder.current).toEqual([
      { id: 'item1', name: 'PlayerToken', type: 'player', gridX: 2, gridY: 2 },
      { id: 'item2', name: 'MonsterToken', type: 'monster', gridX: 2, gridY: 2 },
    ]);
    expect(setRuntimeValueSpy).toHaveBeenCalledWith(
      'PlayerToken',
      'steadyAimMovedThisTurn',
      true,
      campaignName
    );
  });

  it.each([
    ['far off the top-left', -100, -100, 0, 0],
    ['far past the bottom-right', 99999, 99999, 29, 29],
  ])('clamps the snapped cell to exact bytes when dragged %s', (_, x, y, cellX, cellY) => {
    const { result } = setupDrag('item1');
    moveTokenTo(result, x, y);
    const moved = itemsHolder.current.find((i) => i.id === 'item1');
    expect({ gridX: moved.gridX, gridY: moved.gridY }).toEqual({ gridX: cellX, gridY: cellY });
  });

  it.each([
    ['no drag is active', false, () => {}],
    ['svgRef becomes null mid-drag', true, () => { svgRef.current = null; }],
    ['getScreenCTM returns null mid-drag', true, () => { svgRef.current = svgMock({ getScreenCTM: () => null }); }],
  ])('writes nothing during move when %s', (_, startDrag, mutate) => {
    const { result } = startDrag ? setupDrag('item1') : getHook();
    mutate();
    act(() => {
      result.current.handleItemPointerMove(mockEvent());
    });
    expect(setPlacedItems).not.toHaveBeenCalled();
    expect(setRuntimeValueSpy).not.toHaveBeenCalled();
  });

  it.each([
    ['player stays in the same cell', 'item1', campaignName, 100, 100],
    ['non-player token moves', 'item2', campaignName, 150, 150],
    ['campaign name is missing', 'item1', null, 150, 150],
  ])('does NOT flag steady-aim when %s', (_, itemId, campaign, x, y) => {
    const { result } = setupDrag(itemId, { campaign });
    moveTokenTo(result, x, y);
    expect(setRuntimeValueSpy).not.toHaveBeenCalled();
  });

  it('falls back to item.id for the steady-aim key when name is missing', () => {
    itemsHolder.current = [{ id: 'orphan-token', type: 'player', gridX: 1, gridY: 1 }];
    const { result } = setupDrag('orphan-token');
    moveTokenTo(result, 150, 150);
    expect(setRuntimeValueSpy).toHaveBeenCalledWith(
      'orphan-token',
      'steadyAimMovedThisTurn',
      true,
      campaignName
    );
  });

  // Commit/release matrix — the flow that commits also owns the capture/release
  // pairing: down captures once, the terminal releases exactly once and clears
  // state, and the late second terminal must not re-release or double-commit.
  // Design law: the opportunity lane runs for EVERY mover, player or not
  // (non-player drops are never budget-charged but still provoke reactions).
  it.each([
    ['commits exact payload when a player token lands on a new cell',
      () => setupDrag('item1'), 150, 150, 'up',
      {
        campaignName,
        moverName: 'PlayerToken',
        moverIsPlayer: true,
        fromCell: { gridX: 1, gridY: 1 },
        toCell: { gridX: 2, gridY: 2 },
        mapData,
        setPopupHtml: advisorySink,
      }],
    ['commits for a non-player mover with moverIsPlayer false',
      () => setupDrag('item2'), 150, 150, 'up',
      {
        campaignName,
        moverName: 'MonsterToken',
        moverIsPlayer: false,
        fromCell: { gridX: 2, gridY: 2 },
        // item2 center is (100,100) ⇒ offset (0,0), so point 150 → floor(150/40) = 3
        toCell: { gridX: 3, gridY: 3 },
        mapData,
        setPopupHtml: advisorySink,
      }],
    ['stays silent when dropped on the same cell',
      () => setupDrag('item1'), null, null, 'up', null],
    ['stays silent when the drag is cancelled via pointer leave',
      () => setupDrag('item1'), 150, 150, 'leave', null],
    ['stays silent when campaignName is missing',
      () => setupDrag('item1', { campaign: null }), 150, 150, 'up', null],
  ])('on up/leave the lane %s', (_, begin, x, y, terminal, expected) => {
    const helpers = begin();
    if (x !== null) {
      moveAndRefresh(helpers, x, y);
    }
    const { result } = helpers;
    act(() => {
      if (terminal === 'up') {
        result.current.handleItemPointerUp(mockEvent());
      } else {
        result.current.handleItemPointerLeave({ pointerId: 1 });
      }
    });
    if (expected) {
      expect(mocks.onTokenMoveLanded).toHaveBeenCalledTimes(1);
      expect(mocks.onTokenMoveLanded).toHaveBeenCalledWith(expected);
    } else {
      expect(mocks.onTokenMoveLanded).not.toHaveBeenCalled();
    }
    // Capture/release pairing, uniform across every row.
    expect(svgRef.current.setPointerCapture).toHaveBeenCalledTimes(1);
    expect(svgRef.current.releasePointerCapture).toHaveBeenCalledTimes(1);
    expect(svgRef.current.releasePointerCapture).toHaveBeenCalledWith(1);
    expect(result.current.itemDragging).toBeNull();
    // Late second terminal must neither re-release nor re-commit.
    act(() => {
      if (terminal === 'up') {
        result.current.handleItemPointerLeave({ pointerId: 1 });
      } else {
        result.current.handleItemPointerUp(mockEvent());
      }
    });
    expect(svgRef.current.releasePointerCapture).toHaveBeenCalledTimes(1);
    expect(mocks.onTokenMoveLanded).toHaveBeenCalledTimes(expected ? 1 : 0);
    expect(result.current.itemDragging).toBeNull();
  });

  // Synthetic/assistive pointerdown (evaluate-dispatched PointerEvents, some AT
  // input) has no active pointer, so setPointerCapture throws NotFoundError.
  // The whole lane must run to completion anyway: capture loss only degrades
  // event routing (#883 companion) — it must not abort drag-start mid-tick or
  // lose the commit.
  describe('throwing setPointerCapture (synthetic pointer guard)', () => {
    it('runs down, move and commit without throwing when capture fails', () => {
      const notFound = () => {
        const err = new Error('No active pointer with the given id is found.');
        err.name = 'NotFoundError';
        return err;
      };
      const svg = svgMock();
      svg.setPointerCapture = vi.fn(() => {
        throw notFound();
      });
      svgRef.current = svg;
      const { result, rerender } = getHook();
      expect(() => {
        act(() => {
          result.current.handleItemPointerDown(mockEvent(), 'item1');
        });
      }).not.toThrow();
      expect(svg.setPointerCapture).toHaveBeenCalledWith(1);
      // Drag-start logic ran to completion: full ghost bytes, not a partial state.
      expect(result.current.itemDragging).toEqual({
        itemId: 'item1',
        pointerId: 1,
        offsetX: 40,
        offsetY: 40,
        startGridX: 1,
        startGridY: 1,
        moverName: 'PlayerToken',
        moverIsPlayer: true,
      });
      moveAndRefresh({ result, rerender }, 150, 150);
      expect(itemsHolder.current[0]).toMatchObject({ gridX: 2, gridY: 2 });
      expect(() => {
        act(() => {
          result.current.handleItemPointerUp(mockEvent());
        });
      }).not.toThrow();
      expect(result.current.itemDragging).toBeNull();
      expect(mocks.onTokenMoveLanded).toHaveBeenCalledTimes(1);
    });
  });
});
