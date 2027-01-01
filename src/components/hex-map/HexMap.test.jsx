// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 17:56:01
// HexMap container lane — rendering/loading transition + document-scale legend, toolbar wiring
// (name/back/panels/viewport buttons), tool-conditional SVG pointer·context routing,
// background-click cleanup, delete-dialog lifecycle, exact child prop forwarding + SSE funnel
// (map-data delegation + resize adoption) + layer paint order, the party-marker ring law,
// POI drag-and-drop, and the encounter-chip drop ROUTING (the canonical placement row shape,
// the hidden default and the empty-payload refusal live in hooks/usePlacedEncounterActions.test
// .js's drop-door suite — not restated here).
// Travel-tool hex-click step/advisor branching + step logging live in
// HexMap.travel.test.jsx and event-dialog dispatch, camp/weather commands, POI linked-map validation,
// TravelPanel flag forwarding, and weather-overlay visibility live in HexMap.additional.test.jsx (#792 split).
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';

// JSDOM doesn't support PointerEvent; React 19 needs it for onPointerLeave handlers
if (!globalThis.PointerEvent) {
    globalThis.PointerEvent = class PointerEvent extends MouseEvent {
        constructor(type, init = {}) {
            super(type, init);
            this.pointerId = init.pointerId || 0;
            this.pointerType = init.pointerType || 'mouse';
        }
    };
}

// Capture props forwarded to each child so one render can verify container→child wiring
// against the exact values HexMap.jsx computes from its hooks.
const { childProps } = vi.hoisted(() => ({
    childProps: { terrain: null, water: null, river: null, grid: null, road: null, poi: null, party: null, subscriber: null },
}));

// ── Mock child components ──
vi.mock('./TerrainLayer.jsx', () => ({ default: (props) => { childProps.terrain = props; return <g data-testid="terrain-layer" />; } }));
vi.mock('./WaterLayer.jsx', () => ({ default: (props) => { childProps.water = props; return <g data-testid="water-layer" />; } }));
vi.mock('./HexGridLayer.jsx', () => ({ default: (props) => { childProps.grid = props; return <g data-testid="hex-grid-layer" />; } }));
vi.mock('./RiverLayer.jsx', () => ({ default: (props) => { childProps.river = props; return <g data-testid="river-layer" />; } }));
vi.mock('./RoadLayer.jsx', () => ({ default: (props) => { childProps.road = props; return <g data-testid="road-layer" />; } }));
vi.mock('./PartyMarkerLayer.jsx', () => ({ default: (props) => { childProps.party = props; return props.position ? <g data-testid="party-marker" /> : null; } }));
vi.mock('./POILayer.jsx', () => ({ default: (props) => { childProps.poi = props; return <g data-testid="poi-layer" />; } }));
vi.mock('./WeatherOverlay.jsx', () => ({ default: ({ weather }) => weather ? <div data-testid="weather-overlay" /> : null }));
vi.mock('./EventDialog.jsx', () => ({ default: ({ event }) => event ? <div data-testid="event-dialog" /> : null }));
vi.mock('./TravelPanel.jsx', () => ({ default: ({ isTravelActive }) => isTravelActive ? <div data-testid="travel-panel" /> : null }));

// POIContextMenu only mounts when a POI menu is open; its Close byte drives the container's
// own dismiss handler tested in the click-cleanup lane below.
vi.mock('./POIContextMenu.jsx', () => ({ default: ({ selectedPoi, onClose }) => selectedPoi ? <g data-testid="poi-context-menu"><text onClick={onClose}>Close</text></g> : null }));
vi.mock('./POIPanel.jsx', () => ({ default: ({ onClose }) => <div data-testid="poi-panel"><button data-testid="poi-panel-close" onClick={onClose}>Close</button></div> }));
vi.mock('./MarchingOrderPanel.jsx', () => ({ default: ({ onClose }) => <div data-testid="marching-panel"><button data-testid="marching-panel-close" onClick={onClose}>Close</button></div> }));

// Catch-all SVG mocks: icons live inside <defs> and are inert at this level.
vi.mock('./svg/CampSVG.jsx', () => ({ default: () => <g data-testid="svg-camp" /> }));
vi.mock('./svg/CitySVG.jsx', () => ({ default: () => <g data-testid="svg-city" /> }));
vi.mock('./svg/DungeonSVG.jsx', () => ({ default: () => <g data-testid="svg-dungeon" /> }));
vi.mock('./svg/HazardSVG.jsx', () => ({ default: () => <g data-testid="svg-hazard" /> }));
vi.mock('./svg/LandmarkSVG.jsx', () => ({ default: () => <g data-testid="svg-landmark" /> }));
vi.mock('./svg/LoreSiteSVG.jsx', () => ({ default: () => <g data-testid="svg-lore" /> }));
vi.mock('./svg/NaturalWonderSVG.jsx', () => ({ default: () => <g data-testid="svg-wonder" /> }));
vi.mock('./svg/SettlementSVG.jsx', () => ({ default: () => <g data-testid="svg-settlement" /> }));
vi.mock('./svg/TowerSVG.jsx', () => ({ default: () => <g data-testid="svg-tower" /> }));

// Subscriber is the app's single shared SSE connection — capture props to prove the
// container wires its own handleSSEEvent into it (never a raw EventSource).
vi.mock('../common/Subscriber.jsx', () => ({ default: (props) => { childProps.subscriber = props; return <div data-testid="subscriber" />; } }));

// ── Toolbar mock: tool strings match outdoorConfig constants ──
vi.mock('./HexMapToolbar.jsx', () => ({
    default: ({ onBack, mapName, zoomIn, zoomOut, resetView, tool, setTool, setPoiPanelOpen, setMarchingOrderOpen }) =>
        <div data-testid="toolbar">
            <button data-testid="toolbar-back" onClick={onBack}>Back</button>
            <span data-testid="toolbar-name">{mapName}</span>
            <span data-testid="current-tool">{tool}</span>
            <button data-testid="toolbar-zoomin" onClick={zoomIn}>+</button>
            <button data-testid="toolbar-zoomout" onClick={zoomOut}>-</button>
            <button data-testid="toolbar-resetview" onClick={resetView}>Reset</button>
            <button data-testid="toolbar-paint" onClick={() => setTool('paint')}>Paint</button>
            <button data-testid="toolbar-road" onClick={() => setTool('road')}>Road</button>
            <button data-testid="toolbar-poi-panel" onClick={() => setPoiPanelOpen(true)}>POIs</button>
            <button data-testid="toolbar-marching" onClick={() => setMarchingOrderOpen(true)}>Marching</button>
        </div>,
}));

// ── Mock hooks and services ──
vi.mock('./hooks/useMapLoader.js', () => ({ default: vi.fn() }));
vi.mock('./hooks/useZoomPan.js', () => ({ default: vi.fn() }));
vi.mock('./hooks/useHexHover.js', () => ({ default: vi.fn() }));
vi.mock('./hooks/useTerrainPainting.js', () => ({ default: vi.fn() }));
vi.mock('./hooks/usePoiManagement.js', () => ({ default: vi.fn() }));
vi.mock('./hooks/useTravelToolSync.js', () => ({ default: vi.fn() }));
vi.mock('./hooks/useEncounterGeneration.js', () => ({ default: vi.fn() }));
vi.mock('./hooks/useHexMapSSESync.js', () => ({ default: vi.fn() }));
vi.mock('../../hooks/management/useTravelManagement.js', () => ({ default: vi.fn() }));
vi.mock('../../hooks/ui/useMonstersData.js', () => ({ useMonstersData: vi.fn() }));
vi.mock('../../hooks/runtime/useLog.js', () => ({ default: vi.fn() }));
// Only the three mapsService calls HexMap.jsx itself makes (indoor-map loads are
// owned by HexMap.additional.test.jsx; save/load of map data lives in useMapLoader).
vi.mock('../../services/maps/mapsService.js', () => ({
    loadMaps: vi.fn(() => Promise.resolve({ maps: [] })),
    loadMapData: vi.fn(() => Promise.resolve(null)),
    formatMapName: vi.fn((name) => name || ''),
}));
vi.mock('../../services/campaign/weatherService.js', () => ({
    generateWeather: vi.fn(() => ({ condition: 'clear', label: 'Clear', icon: 'sun', moveCostMod: 1, budgetMod: 1, encounterMod: 0, description: 'Clear skies' })),
}));

import useMapLoader from './hooks/useMapLoader.js';
import useZoomPan from './hooks/useZoomPan.js';
import useHexHover from './hooks/useHexHover.js';
import useTerrainPainting from './hooks/useTerrainPainting.js';
import usePoiManagement from './hooks/usePoiManagement.js';
import useTravelManagement from '../../hooks/management/useTravelManagement.js';
import useEncounterGeneration from './hooks/useEncounterGeneration.js';
import useHexMapSSESync from './hooks/useHexMapSSESync.js';
import useLog from '../../hooks/runtime/useLog.js';
import { useMonstersData } from '../../hooks/ui/useMonstersData.js';
import * as mapsService from '../../services/maps/mapsService.js';
import { hexColsForSquare, HEX_SIZE } from '../../config/outdoorConfig.js';
import HexMap from './HexMap.jsx';

// ── Mock factory helpers ──

function makeMapLoader(overrides = {}) {
    const merged = {
        loading: false, mapData: null, setMapData: vi.fn(),
        gridSize: 30, setGridSize: vi.fn(),
        // miPerHex is the DOCUMENT's stored scale (2026-12-08 canonical-shape
        // change) — the mock mirrors the loader contract (stored value; 6 is
        // the create-lane default, the overview fixture rides 24).
        miPerHex: 6,
        terrain: {}, setTerrain: vi.fn(),
        rivers: [], setRivers: vi.fn(),
        roads: [], setRoads: vi.fn(),
        pois: [], setPois: vi.fn(),
        // Placed-encounter rows (R7 field, encounter-map-bindings write door)
        // — the mock mirrors the loader contract like every other slot.
        placedEncounters: [], setPlacedEncounters: vi.fn(),
        marchingOrder: [], setMarchingOrder: vi.fn(),
        partyPosition: null, setPartyPosition: vi.fn(),
        weather: null, setWeather: vi.fn(),
        travelInit: null, setTravelInit: vi.fn(),
        setTravelStateRef: vi.fn(),
        // Resize-convergence seam (map-resize plan): the SSE funnel's separate
        // map-resized frame adopts the shifted travelState through this.
        adoptResizedTravelState: vi.fn(),
        // Journey-trail contract fields (map-campaign-weave §4): the step seam
        // appends through appendJourneyTrail — the fixture must model the
        // loader's real return shape or handleStep throws on a mocked hook.
        journeyTrail: { visitedHexes: [], visitedPois: [] },
        appendJourneyTrail: vi.fn(),
        resetJourneyTrail: vi.fn(),
        adoptJourneyTrailFromDoc: vi.fn(),
        zoom: 2, setZoom: vi.fn(),
        panX: 0, setPanX: vi.fn(),
        panY: 0, setPanY: vi.fn(),
        needsResetViewRef: { current: false },
        ...overrides,
    };
    // hexCols is the DOCUMENT's column count — the mock mirrors the loader
    // contract (stored value, square-law default for a hand-built fixture).
    return { ...merged, hexCols: hexColsForSquare(merged.gridSize), setHexCols: vi.fn() };
}

function makeZoomPan(overrides = {}) {
    return {
        svgWidth: 1039, svgHeight: 519,
        zoomIn: vi.fn(), zoomOut: vi.fn(), resetView: vi.fn(),
        clampPan: vi.fn((z, x, y) => ({ x, y })),
        centerView: vi.fn(() => ({ x: 0, y: 0 })),
        panning: false,
        handlePanStart: vi.fn(), handlePanMove: vi.fn(), handlePanEnd: vi.fn(),
        handleWheel: vi.fn(),
        ...overrides,
    };
}

function makeHexHover(overrides = {}) {
    return {
        hoveredHex: null, setHoveredHex: vi.fn(),
        getHexFromEvent: vi.fn(), handleHexHover: vi.fn(),
        ...overrides,
    };
}

function makeTerrainPainting(overrides = {}) {
    return {
        handleTerrainPointerDown: vi.fn(),
        handleTerrainPointerMove: vi.fn(),
        handleTerrainPointerUp: vi.fn(),
        ...overrides,
    };
}

function makePoiManagement(overrides = {}) {
    return {
        selectedPoiMenu: null, setSelectedPoiMenu: vi.fn(),
        showRename: null, setShowRename: vi.fn(),
        poiDragging: null, roadStartPoiId: null, setRoadStartPoiId: vi.fn(),
        handlePoiPointerDown: vi.fn(), handlePoiPointerMove: vi.fn(),
        handlePoiPointerUp: vi.fn(),
        handlePoiContextMenu: vi.fn(), handleTogglePoiVisibility: vi.fn(),
        handleDeletePoi: vi.fn(), handleRenamePoi: vi.fn(),
        handleLinkMap: vi.fn(), handleUnlinkMap: vi.fn(), handleRemoveRoads: vi.fn(),
        ...overrides,
    };
}

function makeEncounterGeneration(overrides = {}) {
    return {
        generateMonsterPlacements: vi.fn(),
        handleStartEncounter: vi.fn(),
        // The manual-door mint-confirm tier (unified confirm family) rides the
        // SAME hook's return: the party marker's Start Encounter door arms
        // these instead of firing the bare mint.
        pendingMint: null,
        requestMint: vi.fn(),
        cancelMint: vi.fn(),
        confirmMint: vi.fn(),
        ...overrides,
    };
}

function makeTravelMgmt(overrides = {}) {
    return {
        travelMode: 'inactive', travelPace: 'normal',
        destination: null,
        accruedCost: 0, dailyBudget: 4, dayExhausted: false,
        lastMessage: null, pendingEvent: null,
        eventFrequency: 'normal', rerollsRemaining: 3,
        currentPosition: null,
        paceInfo: { id: 'normal', name: 'Normal' },
        horseback: false, boat: false, forcedMarchHours: 0,
        partyHasMaxExhaustion: false,
        isTravelActive: false,
        startPlanning: vi.fn(), cancelTravel: vi.fn(),
        setDestination: vi.fn(), setHorseback: vi.fn(), setBoat: vi.fn(), stepCostEntries: () => [],
        setBelievedPosition: vi.fn(), believedPosition: null,
        changePace: vi.fn(), stepToHex: vi.fn(() => ({ moved: false })),
        forceCamp: vi.fn(), forcedMarch: vi.fn(),
        acceptEvent: vi.fn(), skipEvent: vi.fn(), rerollEvent: vi.fn(),
        setEventFrequency: vi.fn(), setLastMessage: vi.fn(),
        // The R7 one-shot consume marks (change-data lane) — the marker
        // layer reads them off the travel hook.
        consumedPlacements: [],
        ...overrides,
    };
}

/** Call in beforeEach to reset every mocked hook to its default value. */
function setupDefaultMocks() {
    useMapLoader.mockReturnValue(makeMapLoader());
    useZoomPan.mockReturnValue(makeZoomPan());
    useHexHover.mockReturnValue(makeHexHover());
    useTerrainPainting.mockReturnValue(makeTerrainPainting());
    usePoiManagement.mockReturnValue(makePoiManagement());
    useTravelManagement.mockReturnValue(makeTravelMgmt());
    useEncounterGeneration.mockReturnValue(makeEncounterGeneration());
    useHexMapSSESync.mockReturnValue({ handleSSEEvent: vi.fn() });
    useMonstersData.mockReturnValue({ monsters: [], loading: false, error: null });
    useLog.mockReturnValue({ logEntries: [], initialized: true, addEntry: vi.fn() });
    mapsService.formatMapName.mockImplementation((name) => name || '');
}

/** Renders the map in its default (loaded, idle) state. */
function renderMap(props = {}) {
    render(<HexMap campaignName="test" mapName="test-map" {...props} />);
}

const mapSvg = () => document.querySelector('.hex-svg');

describe('HexMap', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        Object.keys(childProps).forEach(k => { childProps[k] = null; });
        setupDefaultMocks();
    });

    it('shows a loading message until the map loads, then the full canvas with the document-scale legend', () => {
        useMapLoader.mockReturnValue(makeMapLoader({ loading: true }));
        const { rerender } = render(<HexMap campaignName="test" mapName="test-map" />);
        expect(screen.getByText('Loading map...')).toBeInTheDocument();
        // Toolbar stays mounted during load; the canvas itself does not exist yet.
        expect(mapSvg()).not.toBeInTheDocument();
        expect(screen.getByTestId('toolbar')).toBeInTheDocument();

        // miPerHex canonical-shape change (2026-12-08): the legend chip renders
        // the ACTIVE map's stored scale — the faerun-overview board (24 mi/hex)
        // must never keep the old hardcoded 6 copy.
        useMapLoader.mockReturnValue(makeMapLoader({ miPerHex: 24 }));
        rerender(<HexMap campaignName="test" mapName="test-map" />);
        expect(screen.queryByText('Loading map...')).not.toBeInTheDocument();
        expect(mapSvg()).toBeInTheDocument();
        expect(screen.getByText('1 hex = 24 miles')).toBeInTheDocument();
        expect(screen.queryByText('1 hex = 6 miles')).not.toBeInTheDocument();
    });

    // ── Read-only description panel (backlog 2026-10-26; indoor twin pinned
    // in Map.description-panel.test.jsx; the panel's own empty/missing/absent
    // null faces are pinned in ../common/MapDescriptionPanel.test.jsx — the
    // container lane here owns only the loader→panel wiring) ──
    it('renders the header description panel when the loaded document has a description', () => {
        useMapLoader.mockReturnValue(makeMapLoader({ mapData: { description: '**frozen** pass' } }));
        renderMap();

        // The panel's own markdown rendering is pinned in ../common/MapDescriptionPanel
        // .test.jsx — the container lane proves only that the LOADED document's
        // description reached the panel (no coupling to the panel's inner DOM).
        expect(screen.getByTestId('map-description-panel')).toHaveTextContent('frozen');
    });

    // ── POI delete dialog tier (backlog 2026-11-01 BA) ──
    // The menu no longer rides a native confirm: usePoiManagement stages a
    // pendingDelete descriptor and the container mounts the shared
    // DeleteFromMapModal (role=dialog tier, same as the indoor removal lanes).
    // Full lifecycle: nothing staged → no dialog; staged → dialog mounts, and
    // neither arm ever touches window.confirm.
    it('mounts the shared Delete-from-Map dialog only for a staged POI delete and routes its buttons to the hook', () => {
        const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
        const cancelDelete = vi.fn();
        const confirmDelete = vi.fn();
        const { rerender } = render(<HexMap campaignName="test" mapName="test-map" />);
        expect(screen.queryByRole('dialog')).toBeNull();

        usePoiManagement.mockReturnValue(makePoiManagement({
            pendingDelete: { label: 'City A', confirm: vi.fn() },
            cancelDelete,
            confirmDelete,
        }));
        rerender(<HexMap campaignName="test" mapName="test-map" />);
        expect(confirmSpy).not.toHaveBeenCalled();
        const dialog = screen.getByRole('dialog', { name: 'Delete from Map' });
        expect(dialog).toHaveAttribute('aria-modal', 'true');
        expect(dialog).toHaveTextContent('Delete "City A" from the map?');

        fireEvent.click(screen.getByRole('button', { name: 'Yes, Delete' }));
        expect(confirmDelete).toHaveBeenCalledTimes(1);
        expect(cancelDelete).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
        expect(cancelDelete).toHaveBeenCalledTimes(1);
        confirmSpy.mockRestore();
    });

    // The wheel no longer routes through the component: useZoomPan registers
    // its own non-passive window listener (React's root wheel listener is
    // passive, where preventDefault is ignored). This test owns the toolbar
    // button routing; the wheel math is pinned in the hook's own test file.
    it('wires the toolbar: formatted name, Back, and zoom/reset clicks to the container and zoom/pan hook', () => {
        mapsService.formatMapName.mockReturnValue('My Map');
        const zp = makeZoomPan();
        useZoomPan.mockReturnValue(zp);
        const onBack = vi.fn();
        renderMap({ onBack });
        expect(mapsService.formatMapName).toHaveBeenCalledWith('test-map');
        expect(screen.getByTestId('toolbar-name')).toHaveTextContent('My Map');
        fireEvent.click(screen.getByTestId('toolbar-back'));
        expect(onBack).toHaveBeenCalledTimes(1);
        fireEvent.click(screen.getByTestId('toolbar-zoomin'));
        expect(zp.zoomIn).toHaveBeenCalledTimes(1);
        fireEvent.click(screen.getByTestId('toolbar-zoomout'));
        expect(zp.zoomOut).toHaveBeenCalledTimes(1);
        fireEvent.click(screen.getByTestId('toolbar-resetview'));
        expect(zp.resetView).toHaveBeenCalledTimes(1);
    });

    it('opens and closes the POI and marching order panels from the toolbar', () => {
        renderMap();
        fireEvent.click(screen.getByTestId('toolbar-poi-panel'));
        expect(screen.getByTestId('poi-panel')).toBeInTheDocument();
        fireEvent.click(screen.getByTestId('poi-panel-close'));
        expect(screen.queryByTestId('poi-panel')).not.toBeInTheDocument();

        fireEvent.click(screen.getByTestId('toolbar-marching'));
        expect(screen.getByTestId('marching-panel')).toBeInTheDocument();
        fireEvent.click(screen.getByTestId('marching-panel-close'));
        expect(screen.queryByTestId('marching-panel')).not.toBeInTheDocument();
    });

    // Full pointer-event routing lane: default tool pans, the toolbar-selected
    // paint tool paints instead, leave clears hover, right-click is suppressed.
    it('routes map pointer events by active tool, clears hover on leave, and suppresses the native context menu', () => {
        const zp = makeZoomPan();
        const tp = makeTerrainPainting();
        const pm = makePoiManagement();
        const hh = makeHexHover();
        useZoomPan.mockReturnValue(zp);
        useTerrainPainting.mockReturnValue(tp);
        usePoiManagement.mockReturnValue(pm);
        useHexHover.mockReturnValue(hh);
        renderMap();

        // Default tool (none) → pointer-down starts a pan, not a paint stroke.
        fireEvent.pointerDown(mapSvg(), { button: 0, pointerId: 1 });
        expect(zp.handlePanStart).toHaveBeenCalledTimes(1);
        expect(tp.handleTerrainPointerDown).not.toHaveBeenCalled();

        fireEvent.pointerMove(mapSvg(), { pointerId: 1 });
        expect(zp.handlePanMove).toHaveBeenCalledTimes(1);
        expect(tp.handleTerrainPointerMove).toHaveBeenCalledTimes(1);
        expect(pm.handlePoiPointerMove).toHaveBeenCalledTimes(1);
        expect(hh.handleHexHover).toHaveBeenCalledTimes(1);

        fireEvent.pointerUp(mapSvg(), { pointerId: 1 });
        expect(zp.handlePanEnd).toHaveBeenCalledTimes(1);
        expect(tp.handleTerrainPointerUp).toHaveBeenCalledTimes(1);
        expect(pm.handlePoiPointerUp).toHaveBeenCalledTimes(1);

        fireEvent.pointerLeave(mapSvg(), { pointerId: 1 });
        expect(hh.setHoveredHex).toHaveBeenCalledWith(null);

        // The map owns right-click: preventDefault (fireEvent returns false only then).
        expect(fireEvent.contextMenu(mapSvg())).toBe(false);

        // Paint tool selected through the toolbar's setTool → pointer-down is a
        // paint stroke carrying the tool, never a pan.
        fireEvent.click(screen.getByTestId('toolbar-paint'));
        expect(screen.getByTestId('current-tool')).toHaveTextContent('paint');
        zp.handlePanStart.mockClear();
        fireEvent.pointerDown(mapSvg(), { button: 0, pointerId: 1 });
        expect(tp.handleTerrainPointerDown).toHaveBeenCalledTimes(1);
        expect(tp.handleTerrainPointerDown.mock.calls[0][1]).toBe('paint');
        expect(zp.handlePanStart).not.toHaveBeenCalled();

        // RIGHT button is the pan lane even with the paint tool armed
        // (2026-12-07): no paint stroke, pan start carries the right press.
        tp.handleTerrainPointerDown.mockClear();
        fireEvent.pointerDown(mapSvg(), { button: 2, pointerId: 2 });
        expect(tp.handleTerrainPointerDown).not.toHaveBeenCalled();
        expect(zp.handlePanStart).toHaveBeenCalledTimes(1);
        expect(zp.handlePanStart.mock.calls[0][0].button).toBe(2);
        expect(screen.getByTestId('current-tool')).toHaveTextContent('paint');
    });

    it('dismisses POI menu and rename state via background click or menu close, not right-click', () => {
        const pm = makePoiManagement({ selectedPoiMenu: { id: 'poi-1', col: 3, row: 4 } });
        usePoiManagement.mockReturnValue(pm);
        renderMap();
        expect(screen.getByTestId('poi-context-menu')).toBeInTheDocument();

        // The context menu's own close button routes through the container's onClose closure.
        fireEvent.click(screen.getByText('Close'));
        expect(pm.setSelectedPoiMenu).toHaveBeenCalledWith(null);
        expect(pm.setShowRename).toHaveBeenCalledWith(null);

        pm.setSelectedPoiMenu.mockClear();
        pm.setShowRename.mockClear();
        fireEvent.click(mapSvg());
        expect(pm.setSelectedPoiMenu).toHaveBeenCalledTimes(1);
        expect(pm.setSelectedPoiMenu).toHaveBeenCalledWith(null);
        expect(pm.setShowRename).toHaveBeenCalledWith(null);

        pm.setSelectedPoiMenu.mockClear();
        pm.setShowRename.mockClear();
        fireEvent.click(mapSvg(), { button: 2 });
        expect(pm.setSelectedPoiMenu).not.toHaveBeenCalled();
        expect(pm.setShowRename).not.toHaveBeenCalled();
    });

    it('clears the pending road start only when the road tool is active', () => {
        const pm = makePoiManagement();
        usePoiManagement.mockReturnValue(pm);
        renderMap();
        fireEvent.click(mapSvg());
        expect(pm.setRoadStartPoiId).not.toHaveBeenCalled();

        fireEvent.click(screen.getByTestId('toolbar-road'));
        expect(screen.getByTestId('current-tool')).toHaveTextContent('road');
        fireEvent.click(mapSvg());
        expect(pm.setRoadStartPoiId).toHaveBeenCalledTimes(1);
        expect(pm.setRoadStartPoiId).toHaveBeenCalledWith(null);
    });

    it('forwards exact container state to every child layer and stacks terrain→river→water→grid', () => {
        const ml = makeMapLoader({
            gridSize: 12,
            terrain: { '3,4': 'forest' },
            rivers: ['4,5'],
            roads: [{ id: 'road-1' }],
            pois: [{ id: 'poi-1', col: 3, row: 4, type: 'city', visible: true, label: 'City' }],
            partyPosition: { col: 10, row: 5 },
        });
        const pm = makePoiManagement();
        const tm = makeTravelMgmt();
        const eg = makeEncounterGeneration();
        const sse = { handleSSEEvent: vi.fn() };
        useMapLoader.mockReturnValue(ml);
        usePoiManagement.mockReturnValue(pm);
        useTravelManagement.mockReturnValue(tm);
        useEncounterGeneration.mockReturnValue(eg);
        useHexMapSSESync.mockReturnValue(sse);

        const { container } = render(<HexMap campaignName="test" mapName="test-map" isLocalhost />);

        // hexCols is derived from the config oracle, never hand-computed.
        const hexCols = hexColsForSquare(12);
        expect(childProps.terrain).toEqual({ hexCols, hexRows: 12, terrain: ml.terrain });
        expect(childProps.water).toEqual({ hexCols, hexRows: 12, terrain: ml.terrain });
        expect(childProps.river).toEqual({ rivers: ml.rivers, hexCols, hexRows: 12 });
        expect(childProps.grid).toEqual({ hexCols, hexRows: 12 });
        expect(childProps.road).toEqual({ roads: ml.roads });
        // The TravelPathLayer is GONE with the manual-step model (owner ruling
        // 2026-12-27) — no travel-path lane forwards to any child anymore.
        expect(childProps.poi).toEqual({
            pois: ml.pois,
            onPoiPointerDown: pm.handlePoiPointerDown,
            onPoiContextMenu: pm.handlePoiContextMenu,
            poiDragging: null,
            poiHover: null,
            isLocalhost: true,
            partyPosition: ml.partyPosition,
            onPoiEnter: expect.any(Function),
            validLinkedMaps: new Set(),
            roadStartPoiId: null,
            zoom: 2,
            // Label-law edge culling (Phase 1): the view window from the zoom/pan
            // mock (svgWidth 1039 × svgHeight 519 at zoom 2, pan 0,0).
            viewBounds: { x: 0, y: 0, w: 1039 / 2, h: 519 / 2 },
            // Story weave (map-campaign-weave): bound-POI click routing +
            // the big-picture label gate. No bindings on the fixture's POIs,
            // atlas mode off — the empty Set / false faces.
            boundPoiIds: new Set(),
            onPoiActivate: expect.any(Function),
            bigPicture: false,
            // Screen-aware label floor (2026-12-10): the board extent the
            // zoom/pan mock reports (svgWidth 1039 × svgHeight 519) — POILayer
            // measures the container scale off it (the floor itself is pinned
            // in POILayer.label-screen-floor.test.jsx).
            boardWidth: 1039,
            boardHeight: 519,
        });
        expect(childProps.party).toEqual({
            position: ml.partyPosition,
            HEX_SIZE,
            hexCols,
            hexRows: 12,
            // R5 (Phase 2): the marker ring reads the BELIEVED position (idle
            // trip: the actual one) and the GM-only ghost gate — the drag lane
            // now rides a re-orient wrapper (setPartyPosition + believed sync),
            // so the handler is pinned as a function; its drag behavior is
            // pinned by the drag-re-orient test beside the travel lane.
            onPositionChange: expect.any(Function),
            ghostPosition: null,
            svgRef: expect.any(Object),
            // The Start Encounter door ARMS the mint confirm (unified confirm
            // family — the bare fire-and-forget mint is gone); the wire's
            // arm+menu-close behavior is pinned just below.
            onEncounter: expect.any(Function),
            contextMenuOpen: false,
            onContextMenu: expect.any(Function),
            travelMode: 'inactive',
            // The TRAVEL context menu's Camp action (owner ruling 2026-12-27:
            // the marker's advance seam became the camp seam — travel ends
            // only by closing the panel).
            onCamp: expect.any(Function),
            onCancelTravel: tm.cancelTravel,
            // Viewport clamp (the POIContextMenu / PlacedEncounterContextMenu
            // family standard, wired to the party marker's edge menu): the
            // pan/zoom-derived visible world rect — clamp conditional on
            // presence. Same zoom/pan mock as the POI pin above (svgWidth
            // 1039 × svgHeight 519 at zoom 2, pan 0,0).
            viewPortBounds: { left: 0, top: 0, right: 1039 / 2, bottom: 519 / 2 },
        });
        // The party-marker Start Encounter door ARMS the mint confirm (unified
        // confirm family — the bare fire-and-forget mint is gone): the wire
        // stages the descriptor through the generation hook's mint-confirm tier
        // and closes the marker menu.
        childProps.party.onEncounter(5, 3);
        // The arm carries the hex's terrain so the confirm tier can show the
        // water transport row (owner 2026-12-31).
        expect(eg.requestMint).toHaveBeenCalledWith(5, 3, 'plains');
        // Single shared SSE connection: the container's sync handler must be
        // forwarded. The container now wraps it (maps-list events additionally
        // invalidate the linked-map probe), so pin identity via delegation.
        expect(childProps.subscriber.campaignName).toBe('test');
        expect(typeof childProps.subscriber.handleEvent).toBe('function');
        const sseEvent = { key: 'map-data-test-test-map', data: {} };
        childProps.subscriber.handleEvent(sseEvent);
        expect(sse.handleSSEEvent).toHaveBeenCalledWith(sseEvent);
        // Resize convergence (plan map-resize.md): the SEPARATE map-resized frame
        // routes the shifted travelState into the loader's adoption seam, so the
        // autosave settle converges instead of writing pre-resize trip bytes back.
        childProps.subscriber.handleEvent({ key: 'map-resized-test-test-map', data: { travelState: { mode: 'traveling' } } });
        expect(ml.adoptResizedTravelState).toHaveBeenCalledWith({ mode: 'traveling' });

        // Owner law 2026-12-10 (river-water occlusion): the water fill must paint
        // ABOVE the river layer so a river entering a lake is occluded at the
        // shoreline instead of overlapping it. DOM order IS the paint order in SVG.
        const ids = [...container.querySelectorAll('[data-testid]')].map(n => n.getAttribute('data-testid'));
        const at = (testId) => ids.indexOf(testId);
        expect(at('terrain-layer'), 'terrain layer present').toBeGreaterThan(-1);
        expect(at('river-layer'), 'river layer present').toBeGreaterThan(-1);
        expect(at('water-layer'), 'water layer present').toBeGreaterThan(-1);
        expect(at('terrain-layer')).toBeLessThan(at('river-layer'));
        expect(at('river-layer')).toBeLessThan(at('water-layer'));
        expect(at('water-layer')).toBeLessThan(at('hex-grid-layer'));
    });

    // R5 (Phase 2): a GM marker drag is a DELIBERATE reposition — the believed
    // position syncs ONLY while a trip is live (the key is a trip-lifetime
    // face: an idle drag must never mint one, and the exit retires it with the
    // trip — quiet-cancel's census owns that leg). Render-lane ring law
    // (owner ruling 2026-12-27): the marker RINGS the BELIEVED position while
    // a trip is live and the ACTUAL one when idle (travelRenderPos).
    it('the marker rings the believed position only while a trip is live and a drag re-orients it', () => {
        const ml = makeMapLoader({ partyPosition: { col: 1, row: 1 } });
        useMapLoader.mockReturnValue(ml);
        const idle = makeTravelMgmt();
        useTravelManagement.mockReturnValue(idle);
        renderMap();
        // Idle: no believed face — the ring is the actual position.
        expect(childProps.party.position).toEqual({ col: 1, row: 1 });
        childProps.party.onPositionChange({ col: 3, row: 3 });
        expect(ml.setPartyPosition).toHaveBeenCalledWith({ col: 3, row: 3 });
        expect(idle.setBelievedPosition).not.toHaveBeenCalled();

        const live = makeTravelMgmt({
            isTravelActive: true, travelMode: 'traveling',
            believedPosition: { col: 10, row: 5 },
        });
        useTravelManagement.mockReturnValue(live);
        renderMap();
        // Live: the ring is the BELIEVED face, not the actual one.
        expect(childProps.party.position).toEqual({ col: 10, row: 5 });
        childProps.party.onPositionChange({ col: 4, row: 4 });
        expect(ml.setPartyPosition).toHaveBeenCalledWith({ col: 4, row: 4 });
        expect(live.setBelievedPosition).toHaveBeenCalledWith({ col: 4, row: 4 });
    });

    describe('POI drag and drop', () => {
        function dropWith({ dragData, hex, mapOverrides = {} }) {
            const ml = makeMapLoader(mapOverrides);
            useMapLoader.mockReturnValue(ml);
            useHexHover.mockReturnValue(makeHexHover({ getHexFromEvent: vi.fn(() => hex) }));
            renderMap();
            const dt = { getData: vi.fn(() => dragData) };
            const allowed = fireEvent.drop(mapSvg(), { dataTransfer: dt });
            return { ml, dt, allowed };
        }

        it('adds a dropped POI with exact payload bytes, preserving existing POIs', () => {
            const { ml, dt, allowed } = dropWith({ dragData: 'city', hex: { col: 10, row: 5 } });
            expect(allowed).toBe(false); // handleDrop always calls preventDefault
            expect(dt.getData).toHaveBeenCalledTimes(1);
            expect(dt.getData).toHaveBeenCalledWith('text/plain');
            expect(ml.setPois).toHaveBeenCalledTimes(1);

            const existing = [{ id: 'poi-0', col: 0, row: 0, type: 'camp', visible: true, label: 'Camp' }];
            expect(ml.setPois.mock.calls[0][0](existing)).toEqual([
                existing[0],
                { id: expect.any(String), type: 'city', col: 10, row: 5, visible: true, label: 'City' },
            ]);
        });

        it('ignores drops with an unknown type, out-of-bounds hex, or an occupied hex', () => {
            const existing = [{ id: 'poi-0', col: 10, row: 5, type: 'camp', visible: true, label: 'Camp' }];
            const getHex = vi.fn(() => ({ col: 10, row: 5 }));
            const ml = makeMapLoader({ pois: existing });
            useMapLoader.mockReturnValue(ml);
            useHexHover.mockReturnValue(makeHexHover({ getHexFromEvent: getHex }));
            renderMap();

            const drop = (data) => fireEvent.drop(mapSvg(), { dataTransfer: { getData: vi.fn(() => data) } });
            expect(drop('not-a-poi-type')).toBe(false);  // unknown drag data
            expect(drop('city')).toBe(false);              // hex already occupied by existing POI
            getHex.mockReturnValue(null);                  // dropped outside any hex (margin/toolbar)
            expect(drop('city')).toBe(false);
            getHex.mockReturnValue({ col: 10, row: 999 });     // outside hexRows bound
            expect(drop('tower')).toBe(false);
            expect(ml.setPois).not.toHaveBeenCalled();
            expect(ml.setMarchingOrder).not.toHaveBeenCalled();
        });
    });

    // Encounter chip drops (encounter-map-bindings Phase 1): the container lane
    // pins only the ROUTING — the drop event reaches the placement hook with the
    // drop-point hex, the handled payload stops before the POI branch, and the
    // appended row is an INDEPENDENT one (no occupancy rule; the hook test only
    // pins append-on-empty, so the non-empty merge is proven here). The canonical
    // row shape + hidden default + empty-payload refusal live in
    // hooks/usePlacedEncounterActions.test.js's drop-door suite; the out-of-bounds
    // guard is the shared drop-lane bound check pinned in the POI negative test.
    it('routes an encounter chip drop to the placement hook, appending an independent row before the POI branch', () => {
        const existing = [{ id: 'p0', encounterId: 'wolf-trail', col: 4, row: 6, repeat: false, visible: false }];
        const ml = makeMapLoader({ placedEncounters: existing });
        useMapLoader.mockReturnValue(ml);
        useHexHover.mockReturnValue(makeHexHover({ getHexFromEvent: vi.fn(() => ({ col: 4, row: 6 })) }));
        renderMap();

        const allowed = fireEvent.drop(mapSvg(), { dataTransfer: { getData: vi.fn(() => 'encounter:goblin-ambush') } });

        expect(allowed).toBe(false); // handleDrop always calls preventDefault
        expect(ml.setPlacedEncounters).toHaveBeenCalledTimes(1);
        const merged = ml.setPlacedEncounters.mock.calls[0][0](existing);
        expect(merged).toHaveLength(2);
        expect(merged[0]).toEqual(existing[0]);
        expect(merged[1]).toMatchObject({ encounterId: 'goblin-ambush', col: 4, row: 6 });
        expect(ml.setPois).not.toHaveBeenCalled();
    });
});
