// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 02:33:58
// useSettlementBuildingEditing — the OVERLAP LAW's four choke points (owner
// ruling 2026-12-16, settlement-maps plan §9.14): occupied cells are disjoint
// across ALL building rows, so PLACE refuses, DRAG-COMMIT refuses (snap back),
// RESIZE sticks at the neighbor (notice once per blocked gesture) and
// geometry-changing TRANSFORMS refuse — while non-geometry transforms (rename)
// pass untouched. The server's settlementBuildingsOverlapError is the
// write-seam backstop; these pins are the client law.
import { describe, it, expect, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import useSettlementBuildingEditing from './useSettlementBuildingEditing.js';

const row = (over) => ({
    id: 'b1', type: 'inn', name: 'The Prancing Pony',
    x: 10, y: 26, w: 4, h: 3, rotation: 0, autoFacing: false, visible: true, linkedMap: null,
    ...over,
});

const DEFAULT_BUILDINGS = [
    row({}),
    row({ id: 'b2', type: 'market_square', name: 'Market Square', x: 20, y: 20, w: 6, h: 6 }),
    row({ id: 'b3', type: 'bakery', name: 'Bakery', x: 16, y: 26, w: 3, h: 3 }),
];

// The harness mirrors the board's wiring: the doc lives in a ref, setMapData
// runs the updater like React does, and `sync()` re-renders the hook with the
// post-write doc (the production board re-renders on its state; the harness
// re-renders on demand).
const renderEditing = (docOverrides = {}) => {
    const docRef = { current: { gridSize: 60, roads: [], players: [], buildings: DEFAULT_BUILDINGS, ...docOverrides } };
    const setMapData = vi.fn((updater) => {
        docRef.current = typeof updater === 'function' ? updater(docRef.current) : updater;
    });
    const onOverlapRefused = vi.fn();
    const onPureSelect = vi.fn();
    const grid = { x: 0, y: 0 };
    const getGridFromEvent = vi.fn(() => ({ gridX: grid.x, gridY: grid.y }));
    const svgRef = { current: { setPointerCapture: vi.fn(), releasePointerCapture: vi.fn() } };
    const props = {
        mapData: docRef.current,
        setMapData, isLocalhost: true, getGridFromEvent, svgRef,
        onPureSelect, onOverlapRefused,
    };
    const utils = renderHook(() => useSettlementBuildingEditing(props));
    const sync = () => { props.mapData = docRef.current; utils.rerender(); };
    const event = () => ({ pointerId: 1, stopPropagation: vi.fn() });
    return { ...utils, docRef, setMapData, onOverlapRefused, onPureSelect, grid, sync, event };
};

const building = (h, id) => h.docRef.current.buildings.find((b) => b.id === id);

describe('useSettlementBuildingEditing — the overlap law', () => {
    it('PLACE on an occupied footprint is refused: nothing lands, no selection, the notice names the neighbor', () => {
        const h = renderEditing();
        act(() => h.result.current.setArmedType('bakery'));
        // (22,22) centers the bakery's default footprint inside Market Square
        // (x20–25, y20–25) — the place lane would collide.
        act(() => h.result.current.placeArmedBuildingAt(22, 22));
        expect(h.setMapData).not.toHaveBeenCalled();
        expect(h.result.current.selection).toBeNull();
        expect(h.onOverlapRefused).toHaveBeenCalledTimes(1);
        expect(h.onOverlapRefused.mock.calls[0][0].id).toBe('b2');
    });

    it('PLACE on clear ground still commits (the law refuses overlaps, not placement)', () => {
        const h = renderEditing();
        act(() => h.result.current.setArmedType('bakery'));
        act(() => h.result.current.placeArmedBuildingAt(40, 40));
        expect(h.setMapData).toHaveBeenCalledTimes(1);
        expect(h.docRef.current.buildings).toHaveLength(DEFAULT_BUILDINGS.length + 1);
        expect(h.onOverlapRefused).not.toHaveBeenCalled();
        // The place law selects the NEW row so the GM can rename it immediately.
        expect(h.result.current.selection).toMatchObject({
            kind: 'building',
            id: h.docRef.current.buildings.at(-1).id,
        });
    });

    it('DRAG onto an occupied footprint is refused: the commit is dropped (snap back) and the notice fires', () => {
        const h = renderEditing();
        h.grid.x = 11.5;
        h.grid.y = 27.5; // a cell of b1
        act(() => h.result.current.handleBuildingPointerDown(h.event(), building(h, 'b1')));
        // Drag +11/-5 → anchor (21,21): the footprint lands inside Market Square.
        h.grid.x = 22.5;
        h.grid.y = 22.5;
        act(() => h.result.current.handleDragMove(h.event()));
        // The live preview carries the overlap flag (the layer tints it red).
        expect(h.result.current.dragPreview).toMatchObject({ id: 'b1', x: 21, y: 21, overlap: true });
        act(() => h.result.current.handleDragEnd(h.event()));
        expect(h.setMapData).not.toHaveBeenCalled(); // snap back — no write
        expect(building(h, 'b1').x).toBe(10); // the stored anchor stands
        expect(h.onOverlapRefused).toHaveBeenCalledTimes(1);
        expect(h.onOverlapRefused.mock.calls[0][0].id).toBe('b2');
        expect(h.result.current.dragPreview).toBeNull();
    });

    it('DRAG to clear ground commits the move (the anchor rides; no notice)', () => {
        const h = renderEditing();
        h.grid.x = 11.5;
        h.grid.y = 27.5;
        act(() => h.result.current.handleBuildingPointerDown(h.event(), building(h, 'b1')));
        h.grid.x = 12.5;
        h.grid.y = 27.5;
        act(() => h.result.current.handleDragMove(h.event()));
        expect(h.result.current.dragPreview.overlap).toBe(false);
        act(() => h.result.current.handleDragEnd(h.event()));
        expect(h.setMapData).toHaveBeenCalledTimes(1);
        expect(building(h, 'b1').x).toBe(11);
        expect(h.onOverlapRefused).not.toHaveBeenCalled();
    });

    it('RESIZE sticks at the neighbor: the blocked step writes nothing and the notice fires ONCE per gesture', () => {
        const h = renderEditing({ buildings: [
            row({}),
            row({ id: 'b3', type: 'bakery', name: 'Bakery', x: 16, y: 26, w: 3, h: 3 }),
        ] });
        act(() => h.result.current.handleResizePointerDown(h.event(), building(h, 'b1')));
        // Step 1 — clear: (14.5,29.5) grows b1 to 5×4 (cells x10–14), clear of the Bakery at x16.
        h.grid.x = 14.5;
        h.grid.y = 29.5;
        act(() => h.result.current.handleResizeMove(h.event()));
        h.sync();
        expect(building(h, 'b1')).toMatchObject({ w: 5, h: 4 });
        expect(h.onOverlapRefused).not.toHaveBeenCalled();
        // Step 2 — blocked: (18.4,29.5) would grow w to 8 (cells x10–17) into the Bakery.
        h.grid.x = 18.4;
        h.grid.y = 29.5;
        act(() => h.result.current.handleResizeMove(h.event()));
        h.sync();
        expect(building(h, 'b1').w).toBe(5); // the corner STUCK — no growth
        expect(h.onOverlapRefused).toHaveBeenCalledTimes(1);
        expect(h.onOverlapRefused.mock.calls[0][0].id).toBe('b3');
        // Step 3 — still blocked: the notice does NOT re-fire per pointermove.
        act(() => h.result.current.handleResizeMove(h.event()));
        expect(h.onOverlapRefused).toHaveBeenCalledTimes(1);
        act(() => h.result.current.handleResizeEnd(h.event()));
        // Step 4 — the block flag resets at gesture end: a NEW blocked gesture
        // fires the notice again (once per GESTURE, not once ever).
        act(() => h.result.current.handleResizePointerDown(h.event(), building(h, 'b1')));
        h.grid.x = 18.4;
        h.grid.y = 29.5;
        act(() => h.result.current.handleResizeMove(h.event()));
        expect(h.onOverlapRefused).toHaveBeenCalledTimes(2);
        act(() => h.result.current.handleResizeEnd(h.event()));
    });

    it('a geometry transform that would collide is REFUSED (rotate 90° swings the bar onto the neighbor)', () => {
        // r1 is a 6×2 bar at (10,27); r2 a 2×2 at (12,24) — clear of the bar's
        // stored cells (y27–28) but inside its 90° swept footprint (x12–13, y25–30).
        const h = renderEditing({ buildings: [
            row({ id: 'r1', name: 'Long Bar', x: 10, y: 27, w: 6, h: 2 }),
            row({ id: 'r2', type: 'bakery', name: 'North Bakery', x: 12, y: 24, w: 2, h: 2 }),
        ] });
        act(() => h.result.current.setSelection({ kind: 'building', id: 'r1' }));
        act(() => h.result.current.inspector.onRotate(90));
        expect(h.setMapData).not.toHaveBeenCalled();
        expect(building(h, 'r1').rotation).toBe(0);
        expect(h.onOverlapRefused).toHaveBeenCalledTimes(1);
        expect(h.onOverlapRefused.mock.calls[0][0].id).toBe('r2');
    });

    it('a non-geometry transform PASSES untouched (rename keeps the same occupied cells)', () => {
        const h = renderEditing();
        act(() => h.result.current.setSelection({ kind: 'building', id: 'b1' }));
        act(() => h.result.current.inspector.onRename('The Renamed Inn'));
        expect(h.setMapData).toHaveBeenCalledTimes(1);
        expect(building(h, 'b1').name).toBe('The Renamed Inn');
        expect(h.onOverlapRefused).not.toHaveBeenCalled();
    });

    it('a press without movement is still a pure select (the overlap law never touches the click lane)', () => {
        const h = renderEditing();
        h.grid.x = 11.5;
        h.grid.y = 27.5;
        act(() => h.result.current.handleBuildingPointerDown(h.event(), building(h, 'b1')));
        act(() => h.result.current.handleDragEnd(h.event()));
        expect(h.onPureSelect).toHaveBeenCalledWith('b1');
        expect(h.setMapData).not.toHaveBeenCalled();
        expect(h.onOverlapRefused).not.toHaveBeenCalled();
    });
});
