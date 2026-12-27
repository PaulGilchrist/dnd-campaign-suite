// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 01:48:08
// ─── Lane: Map container composite event-handler ROUTING (dispatch bytes) ───
// OWNED here: Map.jsx's SVG + toolbar dispatchers. Click tool button →
// active-tool byte → EXACTLY ONE tool handler receives the pointerdown with
// the container's live state args once, the other tool handlers zero;
// unconditional spell/ruler fan-out; pointermove/up/leave fan-out
// with exact bytes (wheel is owned by the hook's non-passive window listener,
// see useZoomPan.test.js); native contextmenu/dragover preventDefault + drop
// wiring (#906 owns drop payload consumption); SSE combined-handler
// routing byte — exact-payload mapSSE + spellOverlaySSE dispatch once each
// (Map.test.jsx cites this lane as its owner for that byte);
// selection-preview visibility gate + rect geometry; last-known flag press
// riding the map DOCUMENT through setMapData.
//
// Tool STATE MACHINES cited to owners (internals never re-driven here):
//   ruler #911 · select/move #912 · spell #913 · walls #916 · zoomPan #917
//   drag #905/#910 · drops #906 · mutations #909
//   ruler↔spell↔tool MODE INTERLOCK (arm-during-arm disarms, rulerMode
//     back-stop, wand clears on ruler arm, no redundant ruler writes)
//     → Map.tool-interlock.test.jsx
//   item menu open/close #920 · player menu close #921
//   toolbar unit dispatch/tool-active classes → MapToolbar.test.jsx
//   null mapData, SVG defs, outdoor HexMap, 3D toggle, fog roles → Map.test.jsx
//   last-known ghost RENDERING + GM-never-ghosts through the real
//     composition → Map.ghost-flip.test.jsx / PlacedItems.last-known.test.jsx
//   ItemsPanel + SpellOverlayControls palette contents → their own tests
//     (this file owns only the container's open/close + variant selection)
//
// Old→new (this pass): 14 blocks / 19 cases → 13 blocks / 19 cases.
//   The two mid-stroke pointerleave flush tests (wall-painting leg +
//     token-drag leg — same OR-gate, same flush-once output) → ONE
//     parameterized law with two witness rows; the stale "idle leave does
//     not" tail of the drag title duplicated the idle-leave test above it.
//   Ruler-toggle-off: pinned ONE dispatch per press (count) alongside the
//     false byte — the disarm twin of the MapToolbar unit census idiom.
//   Selection-preview absence pin: toBeNull (was toFalsy — same verdict,
//     exact intent).
//
// 2026-12-14 defect fix (Map.jsx handleItemPointerLeave eventless call):
//   the leave lane's itemPointerLeave pins gained the event-argument byte
//   (LEAVE) — pre-fix the container dropped the event and the real hook
//   TypeErrored on e.pointerId mid-item-drag; the mid-stroke matrix also
//   gained the third witness leg (item drag), the OR-gate term no other
//   row exercised. 13 blocks / 20 cases.
//
// 2026-12-27 pass: 13 blocks / 21 cases.
//   Marker-armed intercept added as its own routing test — the TOOL_MARKER
//     lane (Map.jsx handleToolPanStart) is the one tool row that receives
//     NO handler: it drops a labeled landmark through setMapData and
//     disarms; the toolbar toggle's dispatch bytes stay MapToolbar's.
//     Previously uncovered on disk (no sibling test drives the intercept).
//   SSE row gained the ONE-EventSource-per-campaign pin alongside the
//     exact-payload dispatch (single-shared-connection law).
//   Dropped the spell matrix row's setRulerMode-not-called assertion —
//     arm-direction interlock bytes are Map.tool-interlock.test.jsx's and
//     the row's ruler-off state made it a trivial pin here.

import { render, fireEvent, act, screen, createEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import Map from './Map.jsx';

import { clearRuntimeState } from '../../hooks/runtime/useRuntimeState.js';
import { DEFAULTS } from '../../models/SpellOverlay.js';

const mockLoadMonsters = vi.fn(() => Promise.resolve([]));

// Stable identities: hoisted so dispatch assertions can pin WHICH collaborator
// the container wires (exact function bytes, not just "a function").
const handlers = {
    setMapData: vi.fn(),
    setPlacedItems: vi.fn(),
    setNpcImages: vi.fn(),
    flushSave: vi.fn(),
    gridPointerDown: vi.fn(),
    gridPointerMove: vi.fn(),
    gridPointerUp: vi.fn(),
    gridPointerLeave: vi.fn(),
    selectPointerDown: vi.fn(),
    selectPointerMove: vi.fn(),
    selectPointerUp: vi.fn(),
    panStart: vi.fn(),
    panMove: vi.fn(),
    panEnd: vi.fn(),
    wheel: vi.fn(),
    clientToSVG: vi.fn(),
    getGrid: vi.fn(() => ({ gridX: 5, gridY: 5 })),
    resetRuler: vi.fn(),
    setRulerMode: vi.fn(),
    rulerPointerDown: vi.fn(),
    rulerPointerMove: vi.fn(),
    rulerPointerUp: vi.fn(),
    spellPointerDown: vi.fn(),
    spellPointerMove: vi.fn(),
    spellPointerUp: vi.fn(),
    spellDragMove: vi.fn(),
    spellDragEnd: vi.fn(),
    addOverlay: vi.fn(),
    updateOverlay: vi.fn(),
    updateOverlayImmediate: vi.fn(),
    playerPointerMove: vi.fn(),
    playerPointerUp: vi.fn(),
    itemPointerMove: vi.fn(),
    itemPointerUp: vi.fn(),
    itemPointerLeave: vi.fn(),
    mapSSE: vi.fn(),
    spellOverlaySSE: vi.fn(),
    drop: vi.fn(),
};

const mockState = {
    mapData: null,
    placedItems: [],
    fog: new Set(),
    visible: new Set(),
    zoom: 1,
    panX: 0,
    panY: 0,
    panning: false,
    rulerMode: false,
    spellDraft: null,
    dragOverlay: null,
    rotateOverlay: null,
    overlays: [],
    selectedWalls: new Set(),
    selectedItems: new Set(),
    selectionRect: null,
    moveOffset: null,
    selectStart: { current: null },
    moveStartGrid: { current: null },
    painting: false,
    dragging: null,
    itemDragging: null,
    npcImages: {},
    rulerStart: null,
    rulerEnd: null,
    rulerPreview: null,
    spellDragActiveRef: { current: false },
};

class MockEventSource {
    static instances = [];
    constructor() {
        this.onmessage = null;
        this.onerror = null;
        // Named SSE listeners (the shared sseClient registers its 'client-id'
        // event via addEventListener). Handlers are stored so the fake matches
        // the real DOM contract; they stay inert unless a test fires them.
        this.namedListeners = {};
        MockEventSource.instances.push(this);
    }
    close() {}
    addEventListener(type, fn) {
        (this.namedListeners[type] = this.namedListeners[type] || []).push(fn);
    }
}
globalThis.EventSource = MockEventSource;

globalThis.fetch = vi.fn(() => Promise.resolve({ ok: true }));

vi.mock('../../services/ui/dataLoader.js', () => ({
    loadMonsters: () => mockLoadMonsters(),
}));

vi.mock('../../services/maps/mapsService.js', () => ({
    loadMapData: vi.fn(() => Promise.resolve(null)),
    saveMapData: vi.fn(() => Promise.resolve()),
    formatMapName: vi.fn((name) => name),
    loadMaps: vi.fn(() => Promise.resolve({ maps: [] })),
}));

vi.mock('../../hooks/runtime/useLog.js', () => ({
    default: vi.fn(() => ({ logEntries: [], initialized: true, addEntry: vi.fn() })),
}));

vi.mock('./hooks/useMapLoader.js', () => ({
    default: vi.fn(() => ({
        mapData: mockState.mapData,
        setMapData: handlers.setMapData,
        placedItems: mockState.placedItems,
        setPlacedItems: handlers.setPlacedItems,
        flushSave: handlers.flushSave,
    })),
}));

vi.mock('./hooks/useZoomPan.js', () => ({
    default: vi.fn(() => ({
        zoom: mockState.zoom,
        panX: mockState.panX,
        panY: mockState.panY,
        zoomIn: vi.fn(),
        zoomOut: vi.fn(),
        resetView: vi.fn(),
        gridCenterX: (gx) => gx * 40 + 20,
        gridCenterY: (gy) => gy * 40 + 20,
        getGridFromEvent: handlers.getGrid,
        panning: mockState.panning,
        handlePanStart: handlers.panStart,
        handlePanMove: handlers.panMove,
        handlePanEnd: handlers.panEnd,
        handleWheel: handlers.wheel,
        clientToSVG: handlers.clientToSVG,
    })),
}));

vi.mock('./hooks/useWallDrawing.js', () => ({
    default: vi.fn(() => ({
        painting: mockState.painting,
        handleGridPointerDown: handlers.gridPointerDown,
        handleGridPointerMove: handlers.gridPointerMove,
        handleGridPointerUp: handlers.gridPointerUp,
        handleGridPointerLeave: handlers.gridPointerLeave,
    })),
}));

vi.mock('./hooks/useSelectMove.js', () => ({
    default: vi.fn(() => ({
        selectionRect: mockState.selectionRect,
        selectedWalls: mockState.selectedWalls,
        selectedItems: mockState.selectedItems,
        moveOffset: mockState.moveOffset,
        selectedWallsRef: { current: mockState.selectedWalls },
        selectedItemsRef: { current: mockState.selectedItems },
        selectStart: mockState.selectStart,
        moveStartGrid: mockState.moveStartGrid,
        placedItemsRef: { current: mockState.placedItems },
        mapDataRef: { current: mockState.mapData },
        handleSelectPointerDown: handlers.selectPointerDown,
        handleSelectPointerMove: handlers.selectPointerMove,
        handleSelectPointerUp: handlers.selectPointerUp,
    })),
}));

vi.mock('./hooks/useRuler.js', () => ({
    default: vi.fn(() => ({
        rulerMode: mockState.rulerMode,
        setRulerMode: handlers.setRulerMode,
        rulerStart: mockState.rulerStart,
        rulerEnd: mockState.rulerEnd,
        rulerPreview: mockState.rulerPreview,
        resetRuler: handlers.resetRuler,
        handleRulerPointerDown: handlers.rulerPointerDown,
        handleRulerPointerMove: handlers.rulerPointerMove,
        handleRulerPointerUp: handlers.rulerPointerUp,
    })),
}));

vi.mock('./hooks/useSpellOverlay.js', () => ({
    default: vi.fn(() => ({
        overlays: mockState.overlays,
        addOverlay: handlers.addOverlay,
        updateOverlay: handlers.updateOverlay,
        updateOverlayImmediate: handlers.updateOverlayImmediate,
        removeOverlay: vi.fn(),
        clearOverlays: vi.fn(),
        handleSSEEvent: handlers.spellOverlaySSE,
    })),
}));

vi.mock('./hooks/useSpellHandlers.js', () => ({
    default: vi.fn(() => ({
        spellDraft: mockState.spellDraft,
        dragOverlay: mockState.dragOverlay,
        rotateOverlay: mockState.rotateOverlay,
        spellDragActiveRef: mockState.spellDragActiveRef,
        handleSpellPointerDown: handlers.spellPointerDown,
        handleSpellPointerMove: handlers.spellPointerMove,
        handleSpellPointerUp: handlers.spellPointerUp,
        handleSpellDragMove: handlers.spellDragMove,
        handleSpellDragEnd: handlers.spellDragEnd,
    })),
}));

vi.mock('./hooks/usePlayerDragging.js', () => ({
    default: vi.fn(() => ({
        dragging: mockState.dragging,
        handlePointerDown: vi.fn(),
        handlePointerMove: handlers.playerPointerMove,
        handlePointerUp: handlers.playerPointerUp,
    })),
}));

vi.mock('./hooks/useItemDragging.js', () => ({
    default: vi.fn(() => ({
        itemDragging: mockState.itemDragging,
        handleItemPointerDown: vi.fn(),
        handleItemPointerMove: handlers.itemPointerMove,
        handleItemPointerUp: handlers.itemPointerUp,
        handleItemPointerLeave: handlers.itemPointerLeave,
    })),
}));

vi.mock('./hooks/useNpcImageCache.js', () => ({
    default: vi.fn(() => ({
        npcImages: mockState.npcImages,
        setNpcImages: handlers.setNpcImages,
    })),
}));

vi.mock('./hooks/useSSESync.js', () => ({
    default: vi.fn(() => ({ handleSSEEvent: handlers.mapSSE })),
}));

vi.mock('./hooks/useFogOfWar.js', () => ({
    default: vi.fn(() => ({ fog: mockState.fog, visible: mockState.visible })),
}));

vi.mock('./hooks/useMapDrops.js', () => ({
    default: vi.fn(() => ({ handleDrop: handlers.drop })),
}));

vi.mock('../hex-map/HexMap.jsx', () => ({ default: vi.fn(() => <div data-testid="hex-map" />) }));

const createMockMapData = (overrides = {}) => ({
    players: [],
    walls: new Set(),
    ...overrides,
});

const renderMap = (overrides = {}) => {
    const defaultProps = {
        campaignName: 'test-campaign',
        characters: [],
        isLocalhost: true,
        mapName: 'test-map.json',
        onBack: vi.fn(),
        onEncounterCreated: vi.fn(),
        onPoiEntered: vi.fn(),
        ...overrides,
    };
    return render(<Map {...defaultProps} />);
};

const pointer = (type) => expect.objectContaining({ type });
const DOWN = pointer('pointerdown');
const MOVE = pointer('pointermove');
const UP = pointer('pointerup');
const LEAVE = pointer('pointerleave');

// Shared reset (root-level: applies to every describe below). Mocked hooks
// read mockState live, so mutations + rerender drive new container state.
beforeEach(() => {
    vi.clearAllMocks();
    clearRuntimeState('test-campaign');
    clearRuntimeState('campaign'); // viewingMonster lives on the 'campaign' store
    MockEventSource.instances.length = 0;
    Object.assign(mockState, {
        mapData: createMockMapData(),
        placedItems: [],
        fog: new Set(),
        visible: new Set(),
        zoom: 1,
        panX: 0,
        panY: 0,
        panning: false,
        rulerMode: false,
        spellDraft: null,
        dragOverlay: null,
        rotateOverlay: null,
        overlays: [],
        selectedWalls: new Set(),
        selectedItems: new Set(),
        selectionRect: null,
        moveOffset: null,
        painting: false,
        dragging: null,
        itemDragging: null,
        npcImages: {},
        rulerStart: null,
        rulerEnd: null,
        rulerPreview: null,
        spellDragActiveRef: { current: false },
    });
    mockState.selectStart.current = null;
    mockState.moveStartGrid.current = null;
    mockLoadMonsters.mockReset();
    mockLoadMonsters.mockImplementation(() => Promise.resolve([]));
});

describe('Map container - tool routing on pointerdown', () => {
    // TOOL → pointerdown matrix: clicking a palette/tool button sets the
    // active-tool byte; ONE tool handler gets the event with the container's
    // live args, the other tool handlers stay honest-zero. Spell and ruler
    // lanes fan out unconditionally before the tool selector. Rows also pin
    // the armed spell-mode byte ('sphere') and the live rulerMode byte that
    // rides in the ruler payload. Args resolve against live mockState at
    // test time (the root beforeEach recreates placedItems/mapData).
    it.each([
        { scenario: 'no tool armed', tool: null, routed: 'panStart', zero: ['gridPointerDown', 'selectPointerDown'] },
        { scenario: 'paint armed', tool: /paint/i, routed: 'gridPointerDown', zero: ['panStart', 'selectPointerDown'] },
        { scenario: 'erase armed', tool: /erase/i, routed: 'gridPointerDown', zero: ['panStart', 'selectPointerDown'] },
        { scenario: 'select armed', tool: /select/i, routed: 'selectPointerDown', zero: ['panStart', 'gridPointerDown'] },
        { scenario: 'spell armed (sphere byte, pan lane stays live)', tool: null, spell: true, spellMode: 'sphere', routed: 'panStart', zero: ['gridPointerDown', 'selectPointerDown'] },
        { scenario: 'ruler mode armed (live rulerMode byte rides the ruler payload)', tool: null, rulerModeOn: true, routed: 'panStart', zero: ['gridPointerDown', 'selectPointerDown'] },
    ])('$scenario routes pointerdown to $routed once, other tool handlers zero', async ({ tool, spell, spellMode, rulerModeOn, routed, zero }) => {
        if (rulerModeOn) mockState.rulerMode = true;
        const { container } = await act(async () => renderMap());
        if (tool) {
            fireEvent.click(screen.getByRole('button', { name: tool }));
        }
        if (spell) {
            fireEvent.click(screen.getByRole('button', { name: 'Spell' }));
        }
        const svg = container.querySelector('svg');
        fireEvent.pointerDown(svg, { button: 0 });

        const args = {
            panStart: [DOWN, 0, 0],
            gridPointerDown: [DOWN, handlers.setMapData],
            selectPointerDown: [DOWN, mockState.placedItems, mockState.mapData],
        }[routed];
        expect(handlers[routed]).toHaveBeenCalledTimes(1);
        expect(handlers[routed]).toHaveBeenCalledWith(...args);
        for (const z of zero) {
            expect(handlers[z]).not.toHaveBeenCalled();
        }
        // Unconditional lanes: spell and ruler always receive the event,
        // carrying the container's LIVE mode bytes.
        expect(handlers.spellPointerDown).toHaveBeenCalledTimes(1);
        expect(handlers.spellPointerDown).toHaveBeenCalledWith(DOWN, spellMode ?? null, mockState.overlays);
        expect(handlers.rulerPointerDown).toHaveBeenCalledTimes(1);
        expect(handlers.rulerPointerDown).toHaveBeenCalledWith(DOWN, expect.objectContaining({
            rulerMode: !!rulerModeOn, rulerStart: null, rulerEnd: null,
            getGridFromEvent: handlers.getGrid,
        }));
    });

    // Manual-marker intercept (dungeons-lane plan Phase 3): the TOOL_MARKER
    // tool is the ONE tool lane that receives NO handler — the click is
    // intercepted inside handleToolPanStart BEFORE the pan/tool lanes and
    // drops a labeled landmark through the setMapData chokepoint, then
    // disarms. The toolbar toggle's own dispatch bytes are MapToolbar's.
    it('marker-armed click drops a landmark at the clicked cell via setMapData, never pans or paints, then disarms', async () => {
        const { container } = await act(async () => renderMap());
        fireEvent.click(screen.getByRole('button', { name: /add marker/i }));
        const svg = container.querySelector('svg');
        fireEvent.pointerDown(svg, { button: 0 });

        // Intercepted before every tool lane — no handler sees the event.
        expect(handlers.panStart).not.toHaveBeenCalled();
        expect(handlers.gridPointerDown).not.toHaveBeenCalled();
        expect(handlers.selectPointerDown).not.toHaveBeenCalled();
        // The landmark rides the ONE setMapData chokepoint at the clicked
        // cell (the mocked getGrid reports gridX/gridY 5).
        expect(handlers.setMapData).toHaveBeenCalledTimes(1);
        const next = handlers.setMapData.mock.calls[0][0](createMockMapData());
        expect(next.pois).toHaveLength(1);
        expect(next.pois[0]).toEqual(expect.objectContaining({
            type: 'landmark', label: 'Marker', visible: true, gridX: 5, gridY: 5,
        }));

        // Placement disarms immediately: the next canvas click is a plain pan.
        fireEvent.pointerDown(svg, { button: 0 });
        expect(handlers.panStart).toHaveBeenCalledTimes(1);
        expect(handlers.setMapData).toHaveBeenCalledTimes(1);
    });

    it('active spell drag suppresses ALL tool routing while spell/ruler lanes pass through', async () => {
        mockState.spellDragActiveRef.current = true;
        const { container } = await act(async () => renderMap());
        fireEvent.click(screen.getByRole('button', { name: /select/i }));
        fireEvent.pointerDown(container.querySelector('svg'), { button: 0 });

        expect(handlers.panStart).not.toHaveBeenCalled();
        expect(handlers.gridPointerDown).not.toHaveBeenCalled();
        expect(handlers.selectPointerDown).not.toHaveBeenCalled();
        expect(handlers.spellPointerDown).toHaveBeenCalledTimes(1);
        expect(handlers.rulerPointerDown).toHaveBeenCalledTimes(1);
    });

    it('pointermove fans out to every tool handler with live container args; the svg no longer owns a React wheel prop', async () => {
        const { container } = await act(async () => renderMap());
        const svg = container.querySelector('svg');
        fireEvent.pointerMove(svg, { button: 0 });

        expect(handlers.playerPointerMove).toHaveBeenCalledWith(MOVE);
        expect(handlers.itemPointerMove).toHaveBeenCalledWith(MOVE);
        expect(handlers.gridPointerMove).toHaveBeenCalledWith(MOVE, handlers.setMapData, false, 'none');
        expect(handlers.selectPointerMove).toHaveBeenCalledWith(MOVE);
        expect(handlers.panMove).toHaveBeenCalledWith(MOVE);
        expect(handlers.spellPointerMove).toHaveBeenCalledWith(MOVE, null);
        expect(handlers.spellDragMove).toHaveBeenCalledWith(
            MOVE, null, null, mockState.overlays, handlers.getGrid, handlers.clientToSVG, handlers.updateOverlay);
        expect(handlers.rulerPointerMove).toHaveBeenCalledWith(MOVE, false, null, null, handlers.getGrid);

        // Wheel lane migrated to the hook's own non-passive WINDOW listener
        // (bug-indoor-map-meta-wheel-passive-preventdefault): the React
        // onWheel prop path is gone — a wheel over the svg must NOT reach the
        // hook through Map.jsx wiring (the mocked hook registers no listener,
        // so a call here would mean the prop path came back).
        fireEvent.wheel(svg, { deltaY: -100 });
        expect(handlers.wheel).not.toHaveBeenCalled();
    });

    it('pointerup flushes the save and ends every tool lane with live args', async () => {
        const { container } = await act(async () => renderMap());
        fireEvent.pointerUp(container.querySelector('svg'), { button: 0 });

        expect(handlers.flushSave).toHaveBeenCalledTimes(1);
        expect(handlers.playerPointerUp).toHaveBeenCalledWith(UP);
        expect(handlers.itemPointerUp).toHaveBeenCalledWith(UP);
        expect(handlers.gridPointerUp).toHaveBeenCalledWith(UP);
        expect(handlers.selectPointerUp).toHaveBeenCalledWith(UP, mockState.placedItems, mockState.mapData, handlers.setMapData, handlers.setPlacedItems);
        expect(handlers.panEnd).toHaveBeenCalledWith(UP);
        expect(handlers.spellPointerUp).toHaveBeenCalledWith(UP, null, null, handlers.addOverlay, DEFAULTS.sphere);
        expect(handlers.spellDragEnd).toHaveBeenCalledWith(
            UP, null, null, mockState.overlays, handlers.getGrid, handlers.clientToSVG, handlers.updateOverlayImmediate, expect.any(Object));
        expect(handlers.rulerPointerUp).toHaveBeenCalledWith(UP, false, expect.any(Object));
    });

    it('token-drag pointer-up skips the pre-commit flush but still runs the drop commit', async () => {
        // Item 6 #1 stale-echo pin (live-witnessed 2026-11-25): the player-drag
        // lane is the only stroke lane that rewrites the document AT RELEASE
        // (occupied-cell/wall snaps). Flushing before handlePointerUp PUT the
        // stale pre-snap ghost document, and that PUT's own map-data SSE echo
        // overwrote the snapped commit — the redirected token teleported back
        // onto the occupier. While dragging is active the up-flush is skipped;
        // the committed doc persists through the 1s autosave/pagehide lanes.
        // Every non-drag pointer-up keeps the up-time flush (row above).
        mockState.dragging = { playerId: 'p1', pointerId: 1 };
        const { container } = await act(async () => renderMap());
        fireEvent.pointerUp(container.querySelector('svg'), { button: 0 });

        expect(handlers.flushSave).not.toHaveBeenCalled();
        expect(handlers.playerPointerUp).toHaveBeenCalledWith(UP);
    });

    it('idle pointerleave ends select/wall painting and never flushes - the up-time commit is the stroke flush', async () => {
        // Run BF twin law: a leave after a COMPLETED stroke must never fire a
        // second whole-doc flush — on a failing lane the up-leg's rejected
        // document is back in the queue and the retry ladder owns it; a stray
        // leave flush replayed those bytes ~30 ms later and ate ladder rung 1.
        const { container } = await act(async () => renderMap());
        fireEvent.pointerLeave(container.querySelector('svg'));

        expect(handlers.flushSave).not.toHaveBeenCalled();
        // The item-drag leave leg dereferences e.pointerId to release capture
        // (useItemDragging.js) — the event MUST ride the call; the eventless
        // invocation that shipped here TypeErrors mid-item-drag (Map.jsx
        // handleToolPointerLeave, defect fixed 2026-12-14).
        expect(handlers.itemPointerLeave).toHaveBeenCalledTimes(1);
        expect(handlers.itemPointerLeave).toHaveBeenCalledWith(LEAVE);
        expect(handlers.gridPointerLeave).toHaveBeenCalledTimes(1);
        // Leaving the canvas is a select-cancel with the same live args as pointerup
        expect(handlers.selectPointerUp).toHaveBeenCalledWith(expect.any(Object), mockState.placedItems, mockState.mapData, handlers.setMapData, handlers.setPlacedItems);
        expect(handlers.playerPointerUp).not.toHaveBeenCalled();
        expect(handlers.itemPointerUp).not.toHaveBeenCalled();
        expect(handlers.panEnd).not.toHaveBeenCalled();
        expect(handlers.rulerPointerUp).not.toHaveBeenCalled();
    });

    // The leave lane stays the commit seam for a gesture that is STILL live
    // when the pointer leaves the canvas — flush once, then hand the gesture
    // hooks their leave/up calls. Three witness legs of the same OR-gate: the
    // wall-painting stroke, the token drag (the drag leg is the Item-6
    // commit seam — its up-leg skips the flush, see the token-drag row above,
    // so the leave flush is the only seam that can commit a drag-ended-
    // outside-canvas stroke at gesture time) and the item drag (the defect
    // lane: its hook leave leg releases capture via e.pointerId, so every
    // leg here also pins the event riding the itemPointerLeave call).
    it.each([
        { label: 'wall-painting stroke', stroke: { painting: { gridX: 1, gridY: 2 } } },
        { label: 'token drag', stroke: { dragging: { playerId: 'p1', pointerId: 1 } } },
        { label: 'item drag', stroke: { itemDragging: { itemId: 'i1', pointerId: 1 } } },
    ])('mid-stroke pointerleave with a live $label flushes exactly once', async ({ stroke }) => {
        Object.assign(mockState, stroke);
        const { container } = await act(async () => renderMap());
        fireEvent.pointerLeave(container.querySelector('svg'));

        expect(handlers.flushSave).toHaveBeenCalledTimes(1);
        expect(handlers.gridPointerLeave).toHaveBeenCalledTimes(1);
        expect(handlers.itemPointerLeave).toHaveBeenCalledWith(LEAVE);
    });

    it('suppresses native context menu and drag-over defaults and routes drop to useMapDrops', async () => {
        const { container } = await act(async () => renderMap());
        const svg = container.querySelector('svg');

        const contextMenuEvent = createEvent.contextMenu(svg);
        fireEvent(svg, contextMenuEvent);
        expect(contextMenuEvent.defaultPrevented).toBe(true);

        const dragOverEvent = createEvent.dragOver(svg);
        fireEvent(svg, dragOverEvent);
        expect(dragOverEvent.defaultPrevented).toBe(true);

        fireEvent.drop(svg);
        expect(handlers.drop).toHaveBeenCalledTimes(1);
        expect(handlers.drop).toHaveBeenCalledWith(expect.objectContaining({ type: 'drop' }));
    });

    it('combined SSE handler dispatches the exact payload to map and spell-overlay handlers once each', async () => {
        await act(async () => renderMap());
        // ONE shared connection per campaign (pool-exhaustion law): the
        // container mounts exactly one Subscriber/EventSource.
        expect(MockEventSource.instances).toHaveLength(1);
        const eventSource = MockEventSource.instances[0];
        expect(eventSource).toBeTruthy();
        const payload = { type: 'map-data', value: { players: [] } };
        await act(async () => {
            eventSource.onmessage({ data: JSON.stringify(payload) });
        });
        expect(handlers.mapSSE).toHaveBeenCalledTimes(1);
        expect(handlers.mapSSE).toHaveBeenCalledWith(payload);
        expect(handlers.spellOverlaySSE).toHaveBeenCalledTimes(1);
        expect(handlers.spellOverlaySSE).toHaveBeenCalledWith(payload);
    });
});

describe('Map container - toolbar routing', () => {
    // Owner split: ruler-ARM direction (setRulerMode(true) + resetRuler once
    // + wand/tool clears) is pinned verbatim by Map.tool-interlock.test.jsx
    // faces (a)/(b); spell arm/disarm dispatch by MapToolbar unit census.
    // Only the DISARM direction of handleSetRulerMode (Map.jsx) is unique:
    // toggling off must pass false through WITHOUT the arm-only reset.
    it('Ruler toggle off dispatches setRulerMode(false) without re-resetting the ruler', async () => {
        mockState.rulerMode = true;
        await act(async () => renderMap());

        fireEvent.click(screen.getByRole('button', { name: /ruler/i }));
        expect(handlers.setRulerMode).toHaveBeenCalledTimes(1);
        expect(handlers.setRulerMode).toHaveBeenCalledWith(false);
        expect(handlers.resetRuler).not.toHaveBeenCalled();
    });

    // The palette CONTENT census (ordered indoor/outdoor tiles) is owned by
    // ItemsPanel.test.jsx; this proves only the container's wiring: toolbar
    // click mounts/unmounts the panel and mapData.parentHex selects the
    // variant the container hands down (Map.jsx mapVariant prop).
    it('Items button mounts panel with indoor palette; close unmounts; parentHex map opens outdoor palette', async () => {
        const { container, rerender } = await act(async () => renderMap());

        fireEvent.click(screen.getByRole('button', { name: /items/i }));
        let panel = container.querySelector('.items-panel');
        expect(panel).toBeInTheDocument();
        expect(panel).toHaveTextContent('Treasure Chest'); // indoor byte
        fireEvent.click(panel.querySelector('.items-panel-close'));
        expect(container.querySelector('.items-panel')).not.toBeInTheDocument();

        mockState.mapData = createMockMapData({ parentHex: true });
        rerender(<Map campaignName="test-campaign" characters={[]} isLocalhost
            mapName="test-map.json" onBack={vi.fn()} onEncounterCreated={vi.fn()}
            onPoiEntered={vi.fn()} />);
        fireEvent.click(screen.getByRole('button', { name: /items/i }));
        panel = container.querySelector('.items-panel');
        expect(panel).toBeInTheDocument();
        expect(panel).toHaveTextContent('Tree'); // outdoor byte
        expect(panel).not.toHaveTextContent('Treasure Chest');
    });
});

describe('Map container - selection preview bytes', () => {
    it('selection preview hidden until selectStart is live, then exact rect bytes (CELL_SIZE math)', async () => {
        // Honest zero: rect data present but the selectStart flag is off
        mockState.selectionRect = { minX: 2, maxX: 4, minY: 3, maxY: 5 };
        const { container, rerender } = await act(async () => renderMap());
        expect(container.querySelector('rect.selection-preview')).toBeNull();

        mockState.selectStart.current = { gridX: 2, gridY: 3 };
        rerender(<Map campaignName="test-campaign" characters={[]} isLocalhost
            mapName="test-map.json" onBack={vi.fn()} onEncounterCreated={vi.fn()}
            onPoiEntered={vi.fn()} />);
        const preview = container.querySelector('rect.selection-preview');
        expect(preview).toBeTruthy();
        expect(preview.getAttribute('x')).toBe('80');   // minX 2 * 40
        expect(preview.getAttribute('y')).toBe('120');  // minY 3 * 40
        expect(preview.getAttribute('width')).toBe('120');  // (4-2+1) * 40
        expect(preview.getAttribute('height')).toBe('120'); // (5-3+1) * 40
    });
});

// ─── Last-known-position mode wiring (roadmap Item 7) ───
// OWNED here: ONLY the container seam the ghost-flip lane cannot prove —
// the GM toolbar press flips the flag THROUGH the map document (setMapData
// updater → autosave PUT lane, never a new store key/route). Everything
// downstream of the flag (mapData.lastKnownMode → hoisted
// useLastKnownPositions → ghost tokens at the last-seen cell, GM lane
// never ghosting) is pinned through the REAL loader/fog/hook composition in
// Map.ghost-flip.test.jsx and by PlacedItems.last-known.test.jsx,
// useLastKnownPositions.test.js, and useSSESync.test.js.
describe('Map container - last-known-position flag press', () => {
    it('GM press flips the flag on the map document via setMapData (both directions), nothing else writes', async () => {
        const { container } = await act(async () => renderMap());
        const toggle = container.querySelector('[aria-label="Last Seen Ghosts"]');
        expect(toggle).toBeInTheDocument();
        expect(toggle).toHaveAttribute('aria-pressed', 'false');

        fireEvent.click(toggle);
        expect(handlers.setMapData).toHaveBeenCalledTimes(1);
        const updater = handlers.setMapData.mock.calls[0][0];
        expect(updater(createMockMapData()).lastKnownMode).toBe(true);
        expect(updater(createMockMapData({ lastKnownMode: true })).lastKnownMode).toBe(false);
        // Persistence rides the existing document autosave seam unchanged.
        expect(handlers.setPlacedItems).not.toHaveBeenCalled();
    });
});
