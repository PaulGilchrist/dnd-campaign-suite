// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// ─── Lane: Map CONTAINER — availability + composition seam ──────────────────
// OWNED here (only the container can prove):
//   • null-mapData honest empty container (loading/unresolved map)
//   • SVG defs palette availability — CITED OWNER app-wide as "Map
//     availability" by every decor lane (#890-#902: "availability →
//     Map.test.jsx"). Preserved verbatim; exact ordered equality.
//   • mount census: which layers mount per state + clean unmount
//   • outdoor dispatch: HexMap with campaign/map + display-name props down,
//     indoor stack absent, onBack routed (remount key → Map.outdoor-switch)
//   • 2D/3D view-mode switch carrying live overlays down + the single-
//     keyboard-camera law (keyboardEnabled off while 3D owns the view;
//     WASD/arrow semantics → useZoomPan; hint chrome → Map3D.test.jsx for
//     the 3D chip, T10 pins the indoor 2D .map-keyboard-hint copy)
//   • fog role wiring through the mounted SVG — mount-smoke only; exact
//     cell bytes owned by FogOverlay.test.jsx (#901)
//   • live-prop threading seam: loader options (mapName reload trigger +
//     row display name) and the characters list into BOTH budget-bearing
//     move hooks (fetch/#907 useMapLoader; speed math → usePlayerDragging)
//   • exploration-memory persistence: Map's own mergeNewlyRevealed effect
//     writes revealed once, is idempotent, and NEVER fires for a network
//     client (fog math → useFogOfWar #904)
//   • snapToast hook → board chrome seam (hook production → usePlayerDragging)
//
// Cited to owners (never re-driven here):
//   tool routing + combined-SSE fan-out bytes .... Map-tool-handlers #922
//   toolbar unit dispatch / 3D button ............. MapToolbar.test.jsx
//   context menus, rename, view stats ............. Map-context-menus #920/921
//   SSE connection primitive / close lifecycle .... subscriber #915 · sseClient
//   items panel palettes ............................ ItemsPanel #919
//   hook behavior (zoom/walls/select/ruler/spell/drag/drops) #903-#917
//   ghost cache across flips ...................... Map.ghost-flip.test.jsx
//   map-notice (rejected load / eviction) toast .. useMapLoader #907 +
//     MapNoticeToast.test.jsx · unknown-type ghost row → Map.unknown-item
//
// Old→new (this pass): 10 tests → 10 — count unchanged; T5's manage-lane
//   pin STRENGTHENED from a typeof check (which passed on any invented
//   function) to handler-INSTANCE identity: the useSpellOverlay mocks tag
//   their remove/clear handlers and the Map3D mock echoes the tags, so a
//   3D-side copy machine can no longer pass the pin.

import { render, act, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import Map from './Map.jsx';
import useMapLoader from './hooks/useMapLoader.js';
import useFogOfWar from './hooks/useFogOfWar.js';
import usePlayerDragging from './hooks/usePlayerDragging.js';
import useSelectMove from './hooks/useSelectMove.js';
import useZoomPan from './hooks/useZoomPan.js';
import { clearRuntimeState } from '../../hooks/runtime/useRuntimeState.js';

const mockLoadMonsters = vi.fn(() => Promise.resolve([]));

const mockState = {
    mapData: null,
    placedItems: [],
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
    snapToast: null,
    itemDragging: null,
    npcImages: {},
    rulerStart: null,
    rulerEnd: null,
    rulerPreview: null,
    viewingMonster: null,
    itemsPanelOpen: false,
    renamePopover: null,
    spellMode: null,
    shapeParams: null,
    spellDragActiveRef: { current: false },
};

const createMockSetMapData = vi.fn();
const createMockSetPlacedItems = vi.fn();

vi.mock('../../services/ui/dataLoader.js', () => ({
    loadMonsters: () => mockLoadMonsters(),
}));

vi.mock('../../services/maps/mapsService.js', () => ({
    loadMapData: vi.fn(() => Promise.resolve(null)),
    saveMapData: vi.fn(() => Promise.resolve()),
    formatMapName: vi.fn((name) => name),
    loadMaps: vi.fn(() => Promise.resolve({ maps: [] })),
}));

vi.mock('../../services/ui/logService.js', () => ({
    getLog: vi.fn(() => Promise.resolve([])),
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../hooks/runtime/useLog.js', () => ({
    default: vi.fn(() => ({ logEntries: [], initialized: true, addEntry: vi.fn() })),
}));

vi.mock('./hooks/useMapLoader.js', () => ({
    default: vi.fn(() => ({
        mapData: mockState.mapData,
        setMapData: createMockSetMapData,
        placedItems: mockState.placedItems,
        setPlacedItems: createMockSetPlacedItems,
        flushSave: vi.fn(),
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
        getGridFromEvent: vi.fn(() => ({ gridX: 5, gridY: 5 })),
        panning: mockState.panning,
        handlePanStart: vi.fn(),
        handlePanMove: vi.fn(),
        handlePanEnd: vi.fn(),
        handleWheel: vi.fn(),
        clientToSVG: vi.fn(),
    })),
}));

vi.mock('./hooks/useWallDrawing.js', () => ({
    default: vi.fn(() => ({
        painting: mockState.painting,
        handleGridPointerDown: vi.fn(),
        handleGridPointerMove: vi.fn(),
        handleGridPointerUp: vi.fn(),
        handleGridPointerLeave: vi.fn(),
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
        moveOffsetRef: { current: null },
        selectionRectRef: { current: null },
        selectionBoundsRef: { current: null },
        placedItemsRef: { current: mockState.placedItems },
        mapDataRef: { current: mockState.mapData },
        handleSelectPointerDown: vi.fn(),
        handleSelectPointerMove: vi.fn(),
        handleSelectPointerUp: vi.fn(),
    })),
}));

vi.mock('./hooks/useRuler.js', () => ({
    default: vi.fn(() => ({
        rulerMode: mockState.rulerMode,
        setRulerMode: vi.fn(),
        rulerStart: mockState.rulerStart,
        rulerEnd: mockState.rulerEnd,
        rulerPreview: mockState.rulerPreview,
        resetRuler: vi.fn(),
        handleRulerPointerDown: vi.fn(),
        handleRulerPointerMove: vi.fn(),
        handleRulerPointerUp: vi.fn(),
    })),
}));

vi.mock('./hooks/useSpellOverlay.js', () => ({
    default: vi.fn(() => {
        // Identity lane-tags: the manage-lane pin (T5) proves Map hands the
        // EXACT hook handler instances down to Map3D, so each mock handler
        // carries a tag the Map3D mock echoes back as text.
        const removeOverlay = vi.fn();
        const clearOverlays = vi.fn();
        removeOverlay.laneTag = 'remove';
        clearOverlays.laneTag = 'clear';
        return {
            overlays: mockState.overlays,
            addOverlay: vi.fn(),
            updateOverlay: vi.fn(),
            updateOverlayImmediate: vi.fn(),
            removeOverlay,
            clearOverlays,
            handleSSEEvent: vi.fn(),
        };
    }),
}));

vi.mock('./hooks/useSpellHandlers.js', () => ({
    default: vi.fn(() => ({
        spellDraft: mockState.spellDraft,
        dragOverlay: mockState.dragOverlay,
        rotateOverlay: mockState.rotateOverlay,
        spellDragActiveRef: mockState.spellDragActiveRef,
        handleSpellPointerDown: vi.fn(),
        handleSpellPointerMove: vi.fn(),
        handleSpellPointerUp: vi.fn(),
        handleSpellDragMove: vi.fn(),
        handleSpellDragEnd: vi.fn(),
    })),
}));

vi.mock('./hooks/usePlayerDragging.js', () => ({
    default: vi.fn(() => ({
        dragging: mockState.dragging,
        snapToast: mockState.snapToast,
        handlePointerDown: vi.fn(),
        handlePointerMove: vi.fn(),
        handlePointerUp: vi.fn(),
    })),
}));

vi.mock('./hooks/useItemDragging.js', () => ({
    default: vi.fn(() => ({
        itemDragging: mockState.itemDragging,
        handleItemPointerDown: vi.fn(),
        handleItemPointerMove: vi.fn(),
        handleItemPointerUp: vi.fn(),
        handleItemPointerLeave: vi.fn(),
    })),
}));

vi.mock('./hooks/useNpcImageCache.js', () => ({
    default: vi.fn(() => ({
        npcImages: mockState.npcImages,
        setNpcImages: vi.fn(),
    })),
}));

vi.mock('./hooks/useSSESync.js', () => ({
    default: vi.fn(() => ({
        handleSSEEvent: vi.fn(),
    })),
}));

vi.mock('./hooks/useFogOfWar.js', () => ({
    default: vi.fn(() => ({ fog: new Set(), visible: new Set() })),
}));

vi.mock('./hooks/useMapDrops.js', () => ({
    default: vi.fn(() => ({
        handleDrop: vi.fn(),
    })),
}));

vi.mock('../hex-map/HexMap.jsx', () => ({
    default: ({ campaignName, mapName, onBack, mapDisplayName, parentDisplayName }) => (
        <div data-testid="hex-map">{`${campaignName}|${mapName}|${mapDisplayName ?? ''}|${parentDisplayName ?? ''}`}
            <button onClick={onBack}>hex-back</button>
        </div>
    ),
}));

vi.mock('./Map3D/Map3D.jsx', () => ({
    default: ({ onExit, overlays, onRemoveOverlay, onClearOverlays }) => (
        <div data-testid="map3d">
            <span data-testid="map3d-overlays">{overlays ? overlays.length : 0}</span>
            <span data-testid="map3d-manage-lane">{`${onRemoveOverlay?.laneTag}|${onClearOverlays?.laneTag}`}</span>
            <button data-testid="map3d-exit" onClick={onExit}>2D</button>
        </div>
    ),
}));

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

const resetState = () => {
    Object.assign(mockState, {
        mapData: createMockMapData(),
        placedItems: [],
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
        snapToast: null,
        itemDragging: null,
        npcImages: {},
        rulerStart: null,
        rulerEnd: null,
        rulerPreview: null,
        viewingMonster: null,
        itemsPanelOpen: false,
        renamePopover: null,
        spellMode: null,
        shapeParams: null,
        spellDragActiveRef: { current: false },
    });
    mockState.selectStart.current = null;
    mockState.moveStartGrid.current = null;
    vi.mocked(useFogOfWar).mockReturnValue({ fog: new Set(), visible: new Set() });
    clearRuntimeState('test-campaign');
};

beforeEach(() => {
    vi.clearAllMocks();
    resetState();
});

describe('Map container — availability & composition', () => {
    it('T1: renders nothing while mapData is null', async () => {
        mockState.mapData = null;
        const { container } = await act(async () => renderMap());
        expect(container.firstChild).toBeNull();
    });

    it('T2: mounts the full GM 2D stack (toolbar, grid, token, items, no fog cells) and unmounts cleanly', async () => {
        mockState.mapData = createMockMapData({
            players: [{ id: 'p1', name: 'Thorin', gridX: 2, gridY: 3 }],
        });
        mockState.placedItems = [{ id: 'i1', type: 'barrel', gridX: 1, gridY: 1, visible: true }];
        const { container, unmount } = await act(async () => renderMap());

        expect(container.querySelector('svg.grid-svg')).toBeTruthy();
        expect(screen.getByTitle('View map in 3D')).toBeInTheDocument();
        expect(container.querySelector('.creature-group')).toBeTruthy();
        expect(container.querySelector('image[href="/images/items/barrel.png"]')).toBeTruthy();
        expect(container.querySelector('.fog-cell')).toBeNull();
        expect(container.querySelector('.items-panel')).toBeNull();

        unmount(); // clean teardown; SSE close lifecycle → subscriber #915 / sseClient
    });

    it('T3: makes every decor palette def available to <use> references (cited owner: availability, decor lanes #890-#902)', async () => {
        const { container } = await act(async () => renderMap());
        const defs = container.querySelector('svg defs');
        expect(defs).toBeTruthy();
        const groupIds = Array.from(defs.children).map(g => g.id);
        expect(groupIds).toEqual([
            'barrel', 'table', 'bed', 'firepit', 'door', 'secretDoor', 'trap',
            'pillar', 'stairs', 'altar', 'arrowSlitWall', 'bookshelf', 'chair',
            'chest', 'crate', 'fountain', 'skeleton', 'statue', 'torch', 'web',
            'tree', 'boulder', 'bush',
            // Ghost-type placeholder (bug-unregistered-placeditem-type-
            // invisible-ghost): #generic-prop must be mounted so unknown
            // placed-item types resolve their <use> fallback.
            'generic-prop', 'poi-landmark',
        ]);
    });

    it('T4: dispatches outdoor maps to HexMap with campaign/map + display-name props down; indoor stack absent', async () => {
        mockState.mapData = createMockMapData({ type: 'outdoor', displayName: 'Test Map Doc' });
        const onBack = vi.fn();
        const { container } = await act(async () => renderMap({ onBack, mapDisplayName: 'Test Map' }));

        // The row name rides into HexMap (loader 5th arg there) so the
        // rejected-load notice can name it (backlog map-load-notice-slug-
        // naming), while parentDisplayName keeps carrying the document's own
        // authored name for arena-spawn naming. Remount-key law → outdoor-switch.
        const hex = container.querySelector('[data-testid="hex-map"]');
        expect(hex).toHaveTextContent('test-campaign|test-map.json|Test Map|Test Map Doc');
        expect(container.querySelector('.map')).toBeNull();
        expect(container.querySelector('.grid-svg')).toBeNull();
        expect(screen.queryByTitle('View map in 3D')).not.toBeInTheDocument();

        fireEvent.click(hex.querySelector('button'));
        expect(onBack).toHaveBeenCalledTimes(1);
    });

    it('T5: 2D/3D switch carries live overlays down and hands the keyboard camera to exactly one view', async () => {
        mockState.overlays = [{
            id: 'o1', shape: 'sphere', startGridX: 1, startGridY: 1, angle: 0,
            radiusFt: 20, coneAngle: 0, widthFt: 0, distanceFt: 0, sizeFt: 0,
            color: 'rgba(255,80,60,0.35)',
        }];
        await act(async () => renderMap());
        expect(vi.mocked(useZoomPan).mock.calls.at(-1)[1])
            .toMatchObject({ keyboardEnabled: true });

        fireEvent.click(screen.getByTitle('View map in 3D'));
        expect(screen.getByTestId('map3d')).toBeInTheDocument();
        expect(screen.getByTestId('map3d-overlays')).toHaveTextContent('1');
        // Manage-lane handoff (backlog 2026-12-06 BI): Map hands the SAME hook
        // handler INSTANCES the 2D panel arms down to the 3D tier. The echoed
        // lane tags prove identity — a typeof check passed on any invented
        // 3D-side copy machine, this pin cannot.
        expect(screen.getByTestId('map3d-manage-lane')).toHaveTextContent('remove|clear');
        expect(screen.queryByTitle('View map in 3D')).not.toBeInTheDocument();
        // Single-keyboard-camera law (WSAD seam): while 3D owns the view the
        // 2D svg lane is armed quiet — both views listening would double-pan.
        expect(vi.mocked(useZoomPan).mock.calls.at(-1)[1])
            .toMatchObject({ keyboardEnabled: false });

        fireEvent.click(screen.getByTestId('map3d-exit'));
        expect(screen.queryByTestId('map3d')).not.toBeInTheDocument();
        expect(screen.getByTitle('View map in 3D')).toBeInTheDocument();
        expect(vi.mocked(useZoomPan).mock.calls.at(-1)[1])
            .toMatchObject({ keyboardEnabled: true });
    });

    it('T6: wires fog role through the mounted SVG — GM sees translucent cells, network client opaque (cell bytes → FogOverlay #901)', async () => {
        vi.mocked(useFogOfWar).mockReturnValue({ fog: new Set(['0,0']), visible: new Set() });

        const gm = await act(async () => renderMap());
        expect(gm.container.querySelector('.fog-cell')).toBeTruthy();
        expect(gm.container.querySelector('.fog-cell-player')).toBeNull();
        gm.unmount();

        const player = await act(async () => renderMap({ isLocalhost: false }));
        expect(player.container.querySelector('.fog-cell-player')).toBeTruthy();
        expect(player.container.querySelector('.fog-cell')).toBeNull();
    });

    it('T7: threads live props into the loader and BOTH budget-bearing move hooks', async () => {
        const chars = [{ name: 'EvasiveFighter', computedStats: { speed: 40 } }];
        const { rerender } = await act(async () => renderMap());
        rerender(<Map campaignName="test-campaign" characters={chars} isLocalhost
            mapName="other-map.json" mapDisplayName="Other Map" onBack={vi.fn()}
            onEncounterCreated={vi.fn()} onPoiEntered={vi.fn()} />);

        // A new mapName re-invokes the loader with that name (fetch law →
        // useMapLoader #907), and the row display name rides along so the
        // rejected-load notice can name the row (map-load-notice-slug-naming).
        expect(vi.mocked(useMapLoader).mock.calls.at(-1)[0]).toMatchObject({
            mapName: 'other-map.json',
            mapDisplayName: 'Other Map',
        });
        // The drag lane and the rigid-select lane resolve the movement-budget
        // ceiling through this list; without it every mover caps at 30 ft
        // (bug-movement-budget-caps-all-movers-at-30).
        expect(vi.mocked(usePlayerDragging).mock.calls.at(-1)[0]).toMatchObject({ characters: chars });
        expect(vi.mocked(useSelectMove).mock.calls.at(-1)[0]).toMatchObject({ characters: chars });
    });

    it('T8: newly visible cells persist once into mapData.revealed; already-revealed and network clients write nothing', async () => {
        vi.mocked(useFogOfWar).mockReturnValue({
            fog: new Set(), visible: new Set(['0,0', '1,1']),
        });
        const first = await act(async () => renderMap());
        expect(createMockSetMapData).toHaveBeenCalledTimes(1);
        expect(createMockSetMapData.mock.calls[0][0]({ players: [] }))
            .toEqual({ players: [], revealed: ['0,0', '1,1'] });
        first.unmount();

        mockState.mapData = createMockMapData({ revealed: ['0,0', '1,1'] });
        createMockSetMapData.mockClear();
        await act(async () => renderMap());
        expect(createMockSetMapData).not.toHaveBeenCalled();

        // GM-only authorship (bug-player-clients-clobber-fog-reset): a LAN
        // tab with fresh line-of-sight on an un-revealed doc must write
        // NOTHING — live 2026-10-24 a player tab PUT revealed=400 seconds
        // after a GM fog reset, resurrecting the just-fogged cells.
        mockState.mapData = createMockMapData();
        createMockSetMapData.mockClear();
        const visitor = await act(async () => renderMap({ isLocalhost: false }));
        expect(createMockSetMapData).not.toHaveBeenCalled();
        visitor.unmount();
    });

    it('T9: surfaces the enforcement snap-back toast from the drag hook, and nothing while idle', async () => {
        // Idle: no toast chrome in the DOM at all.
        const { container, rerender } = await act(async () => renderMap());
        expect(container.querySelector('.map-toast')).toBeNull();

        // The hook fires a snap (over-budget drop) → plain-English toast naming
        // the creature + snapped distance renders on the board (role=status so
        // it is announced but never blocks pointer input — CSS pins
        // pointer-events:none).
        await act(async () => {
            mockState.snapToast = { id: 1, message: 'EvasiveFighter moved only 10 ft of 20 requested.' };
            rerender(<Map campaignName="test-campaign" characters={[]} isLocalhost
                mapName="test-map.json" onBack={vi.fn()} onEncounterCreated={vi.fn()}
                onPoiEntered={vi.fn()} />);
        });
        const toast = container.querySelector('.map-toast');
        expect(toast).toBeTruthy();
        expect(toast).toHaveAttribute('role', 'status');
        expect(toast).toHaveTextContent('EvasiveFighter moved only 10 ft of 20 requested.');
    });

    it('T10: keyboard-hint chip ties Shift 2× to panning — exact copy pin (HexMap.keyboard-hint sibling)', async () => {
        // `Shift 2×` used to sit bare between zoom and reset and read as a
        // zoom modifier — the indoor lane measures exactly 2.000× PAN-only
        // (wheel/zoom ignore Shift here), same clarification 009b26729 made
        // on the hex twin. Full-string pin in the Map3D.test.jsx hint idiom.
        const { container } = await act(async () => renderMap());
        const hint = container.querySelector('.map-keyboard-hint');
        expect(hint).not.toBeNull();
        expect(hint.textContent).toBe(
            'WASD/arrows to pan · Scroll or +/- to zoom · Shift 2× pan · R to reset view',
        );
    });
});
