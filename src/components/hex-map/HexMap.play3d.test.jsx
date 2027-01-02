// Phase-4 3D play lanes at the HexMap HOST (plan 3d-gameplay.md): the POI
// pick routing matrix (unbound enterable → the freshness-gated enter lane;
// bound → the story popover; anything else inert — the 2D dead drag has no
// 3D counterpart) + the board pick's travel step routing (armed tool → the
// SAME handleTravelHexClick lane the 2D svg click uses; idle → popover
// retirement only). The swap lane itself (what survives 2D↔3D) is pinned in
// HexMap.view3d.test.jsx; HexMap3D's own contract in HexMap3D/HexMap3D.test.jsx.
// Container harness — the stale-link file's mock surface + toKebabCase.
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';

// JSDOM PointerEvent polyfill (needed for React 19 onPointerLeave handlers)
if (!globalThis.PointerEvent) {
    globalThis.PointerEvent = class PointerEvent extends MouseEvent {
        constructor(type, init = {}) {
            super(type, init);
            this.pointerId = init.pointerId || 0;
            this.pointerType = init.pointerType || 'mouse';
        }
    };
}

// Capture the HexMap3D stub's props (the pick handlers under test) + the
// POILayer props (the mount-time validLinkedMaps probe readout).
const { hex3dProps, poiLayerProps } = vi.hoisted(() => ({
    hex3dProps: { current: null },
    poiLayerProps: { current: null },
}));

vi.mock('./HexMap3D/HexMap3D.jsx', () => ({
    default: (props) => {
        hex3dProps.current = props;
        return <div data-testid="hex3d" />;
    },
}));
vi.mock('./HexMapToolbar.jsx', () => ({
    default: (props) => (
        <div data-testid="toolbar">
            {props.onEnter3D && <button data-testid="enter-3d" onClick={props.onEnter3D}>3D</button>}
        </div>
    ),
}));
vi.mock('./TerrainLayer.jsx', () => ({ default: () => <g /> }));
vi.mock('./HexGridLayer.jsx', () => ({ default: () => <g /> }));
vi.mock('./RiverLayer.jsx', () => ({ default: () => <g /> }));
vi.mock('./RoadLayer.jsx', () => ({ default: () => <g /> }));
vi.mock('./PartyMarkerLayer.jsx', () => ({ default: () => <g /> }));
vi.mock('./POILayer.jsx', () => ({
    default: (props) => {
        poiLayerProps.current = props;
        return <g data-testid="poi-layer" />;
    },
}));
vi.mock('./POIContextMenu.jsx', () => ({ default: () => null }));
vi.mock('./POIPanel.jsx', () => ({ default: () => null }));
vi.mock('./MarchingOrderPanel.jsx', () => ({ default: () => null }));
vi.mock('./WeatherOverlay.jsx', () => ({ default: () => null }));
vi.mock('./EventDialog.jsx', () => ({ default: () => null }));
vi.mock('./TravelPanel.jsx', () => ({ default: ({ isTravelActive }) => (isTravelActive ? <div data-testid="travel-panel" /> : null) }));
vi.mock('./TravelToast.jsx', () => ({ default: () => null }));
// vi.mock factories are hoisted — the eighteen inert POI icons are spelled out
// (the HexMap.view3d.test.jsx pattern).
vi.mock('./svg/CampSVG.jsx', () => ({ default: () => <g /> }));
vi.mock('./svg/CitySVG.jsx', () => ({ default: () => <g /> }));
vi.mock('./svg/DungeonSVG.jsx', () => ({ default: () => <g /> }));
vi.mock('./svg/HazardSVG.jsx', () => ({ default: () => <g /> }));
vi.mock('./svg/LandmarkSVG.jsx', () => ({ default: () => <g /> }));
vi.mock('./svg/LoreSiteSVG.jsx', () => ({ default: () => <g /> }));
vi.mock('./svg/NaturalWonderSVG.jsx', () => ({ default: () => <g /> }));
vi.mock('./svg/SettlementSVG.jsx', () => ({ default: () => <g /> }));
vi.mock('./svg/TowerSVG.jsx', () => ({ default: () => <g /> }));
vi.mock('./svg/BridgeSVG.jsx', () => ({ default: () => <g /> }));
vi.mock('./svg/CavernSVG.jsx', () => ({ default: () => <g /> }));
vi.mock('./svg/FarmSVG.jsx', () => ({ default: () => <g /> }));
vi.mock('./svg/MonolithSVG.jsx', () => ({ default: () => <g /> }));
vi.mock('./svg/OutpostSVG.jsx', () => ({ default: () => <g /> }));
vi.mock('./svg/PortalSVG.jsx', () => ({ default: () => <g /> }));
vi.mock('./svg/RuinsSVG.jsx', () => ({ default: () => <g /> }));
vi.mock('./svg/ShipwreckSVG.jsx', () => ({ default: () => <g /> }));
vi.mock('./svg/HermitSVG.jsx', () => ({ default: () => <g /> }));
vi.mock('./svg/LairSVG.jsx', () => ({ default: () => <g /> }));
vi.mock('../common/Subscriber.jsx', () => ({ default: () => <div data-testid="subscriber" /> }));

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
vi.mock('../../services/maps/mapsService.js', () => ({
    loadMaps: vi.fn(() => Promise.resolve({ maps: [] })),
    mapExists: vi.fn(() => Promise.resolve(true)),
    formatMapName: vi.fn((name) => name || ''),
    // Real kebab rules (mirrors the service) — the click-seam existence check
    // resolves displayName → slug (the stale-link file's fixture).
    toKebabCase: vi.fn((name) => (name || '').toLowerCase().replace(/\.json$/i, '').replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '')),
}));
vi.mock('../../services/campaign/weatherService.js', () => ({
    generateWeather: vi.fn(() => ({ label: 'Clear', icon: 'sun' })),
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
import { hexColsForSquare } from '../../config/outdoorConfig.js';
import HexMap from './HexMap.jsx';

// Party at (10,10); every fixture's adjacency is derived from the SAME
// offset law the lanes use (odd-r: (11,10) east and (10,11) below are the
// two canonical neighbors pinned in poiEnterable.test.js).
const PARTY = { col: 10, row: 10 };
const ENTERABLE_POI = { id: 'p-enter', type: 'tower', col: 11, row: 10, visible: true, label: 'Gatehouse', linkedMap: 'QA Room' };
const FAR_POI = { id: 'p-far', type: 'tower', col: 15, row: 10, visible: true, label: 'Distant Spire' };
const HIDDEN_POI = { id: 'p-hidden', type: 'tower', col: 10, row: 11, visible: false, label: 'Hidden Gate', linkedMap: 'QA Room' };
const BOUND_POI = { id: 'p-bound', type: 'tower', col: 11, row: 10, visible: true, label: 'Bound Tower', npcIds: ['marta'] };
const LINKED_ROW = { name: 'QA Room', slug: 'qa-room', type: 'indoor' };

function makeMapLoader(overrides = {}) {
    const merged = {
        loading: false, mapData: { displayName: 'QA Reach' }, setMapData: vi.fn(),
        gridSize: 20, setGridSize: vi.fn(),
        terrain: {}, setTerrain: vi.fn(),
        rivers: [], setRivers: vi.fn(),
        roads: [], setRoads: vi.fn(),
        pois: [ENTERABLE_POI], setPois: vi.fn(),
        marchingOrder: [], setMarchingOrder: vi.fn(),
        partyPosition: PARTY, setPartyPosition: vi.fn(),
        weather: null, setWeather: vi.fn(),
        travelInit: null, setTravelInit: vi.fn(),
        setTravelStateRef: vi.fn(),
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
    return { ...merged, hexCols: hexColsForSquare(merged.gridSize), setHexCols: vi.fn() };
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
        setDestination: vi.fn(), setHorseback: vi.fn(), setBoat: vi.fn(),
        changePace: vi.fn(), stepToHex: vi.fn(() => ({ moved: false })),
        forceCamp: vi.fn(), forcedMarch: vi.fn(),
        acceptEvent: vi.fn(), skipEvent: vi.fn(), rerollEvent: vi.fn(),
        setEventFrequency: vi.fn(), setLastMessage: vi.fn(),
        // The R12 decision face's read seam (HexMap's stepCostBadgeEntries).
        stepCostEntries: () => [],
        ...overrides,
    };
}

const setupDefaultMocks = (loaderOverrides = {}) => {
    useMapLoader.mockReturnValue(makeMapLoader(loaderOverrides));
    useZoomPan.mockReturnValue({
        svgWidth: 1039, svgHeight: 519,
        zoomIn: vi.fn(), zoomOut: vi.fn(), resetView: vi.fn(),
        clampPan: vi.fn((z, x, y) => ({ x, y })),
        centerView: vi.fn(() => ({ x: 0, y: 0 })),
        panning: false,
        handlePanStart: vi.fn(), handlePanMove: vi.fn(), handlePanEnd: vi.fn(),
        handleWheel: vi.fn(),
    });
    useHexHover.mockReturnValue({
        hoveredHex: null, setHoveredHex: vi.fn(),
        getHexFromEvent: vi.fn(), handleHexHover: vi.fn(),
    });
    useTerrainPainting.mockReturnValue({
        handleTerrainPointerDown: vi.fn(),
        handleTerrainPointerMove: vi.fn(),
        handleTerrainPointerUp: vi.fn(),
    });
    usePoiManagement.mockReturnValue({
        selectedPoiMenu: null, setSelectedPoiMenu: vi.fn(),
        showRename: null, setShowRename: vi.fn(),
        poiDragging: null, roadStartPoiId: null, setRoadStartPoiId: vi.fn(),
        handlePoiPointerDown: vi.fn(), handlePoiPointerMove: vi.fn(),
        handlePoiPointerUp: vi.fn(), handlePoiContextMenu: vi.fn(),
        handleTogglePoiVisibility: vi.fn(), handleDeletePoi: vi.fn(),
        handleRenamePoi: vi.fn(), handleLinkMap: vi.fn(), handleUnlinkMap: vi.fn(),
        handleRemoveRoads: vi.fn(),
        pendingDelete: null, cancelDelete: vi.fn(), confirmDelete: vi.fn(),
    });
    const travelMgmt = makeTravelMgmt();
    useTravelManagement.mockReturnValue(travelMgmt);
    useEncounterGeneration.mockReturnValue({
        generateMonsterPlacements: vi.fn(), handleStartEncounter: vi.fn(),
    });
    useHexMapSSESync.mockReturnValue({ handleSSEEvent: vi.fn() });
    useMonstersData.mockReturnValue({ monsters: [], loading: false, error: null });
    useLog.mockReturnValue({ logEntries: [], initialized: true, addEntry: vi.fn() });
    // The caller captures the travelMgmt object to assert on its spies.
    return travelMgmt;
};

describe('HexMap Phase-4 3D POI pick routing', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        hex3dProps.current = null;
        poiLayerProps.current = null;
        mapsService.mapExists.mockResolvedValue(true);
        mapsService.loadMaps.mockResolvedValue({ maps: [LINKED_ROW] });
    });

    it('an unbound enterable pick enters the linked map through the freshness-gated lane', async () => {
        const onPoiEntered = vi.fn();
        setupDefaultMocks({ pois: [ENTERABLE_POI] });
        render(<HexMap campaignName="test" mapName="qa-hex" isLocalhost onPoiEntered={onPoiEntered} />);
        // The mount probe must mark the link valid before the pick can enter.
        await vi.waitFor(() => {
            expect([...(poiLayerProps.current.validLinkedMaps || [])]).toEqual(['QA Room']);
        });
        fireEvent.click(screen.getByTestId('enter-3d'));
        act(() => hex3dProps.current.onPoiPick({ poiId: 'p-enter', clientX: 100, clientY: 100 }));
        await vi.waitFor(() => expect(onPoiEntered).toHaveBeenCalledWith('QA Room'));
    });

    it('a far POI and a phantom id are inert (no enter, no popover, no crash)', async () => {
        const onPoiEntered = vi.fn();
        setupDefaultMocks({ pois: [FAR_POI] });
        render(<HexMap campaignName="test" mapName="qa-hex" isLocalhost onPoiEntered={onPoiEntered} />);
        await act(async () => {});
        fireEvent.click(screen.getByTestId('enter-3d'));
        act(() => hex3dProps.current.onPoiPick({ poiId: 'p-far', clientX: 1, clientY: 1 }));
        act(() => hex3dProps.current.onPoiPick({ poiId: 'ghost-id', clientX: 1, clientY: 1 }));
        expect(onPoiEntered).not.toHaveBeenCalled();
        expect(screen.queryByTestId('poi-popover')).not.toBeInTheDocument();
    });

    it('a hidden POI is inert even when otherwise enterable (the GM-dimmed row never enters)', async () => {
        const onPoiEntered = vi.fn();
        setupDefaultMocks({ pois: [HIDDEN_POI] });
        render(<HexMap campaignName="test" mapName="qa-hex" isLocalhost onPoiEntered={onPoiEntered} />);
        await vi.waitFor(() => {
            expect([...(poiLayerProps.current.validLinkedMaps || [])]).toEqual(['QA Room']);
        });
        fireEvent.click(screen.getByTestId('enter-3d'));
        act(() => hex3dProps.current.onPoiPick({ poiId: 'p-hidden', clientX: 1, clientY: 1 }));
        expect(onPoiEntered).not.toHaveBeenCalled();
    });

    it('a BOUND pick opens the read-only story popover (the 2D popover lane, anchored for 3D)', async () => {
        setupDefaultMocks({ pois: [BOUND_POI] });
        render(<HexMap campaignName="test" mapName="qa-hex" isLocalhost />);
        await act(async () => {});
        fireEvent.click(screen.getByTestId('enter-3d'));
        act(() => hex3dProps.current.onPoiPick({ poiId: 'p-bound', clientX: 100, clientY: 100 }));
        expect(screen.getByTestId('poi-popover')).toBeInTheDocument();
        expect(screen.getByText('Bound Tower')).toBeInTheDocument();
    });
});

describe('HexMap Phase-4 3D board pick — the travel step seam', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        hex3dProps.current = null;
        poiLayerProps.current = null;
        mapsService.mapExists.mockResolvedValue(true);
        mapsService.loadMaps.mockResolvedValue({ maps: [] });
    });

    it('an idle board pick steps nothing; the armed toggle routes the hex through the SAME step lane 2D uses', async () => {
        const travelMgmt = setupDefaultMocks();
        render(<HexMap campaignName="test" mapName="qa-hex" isLocalhost />);
        await act(async () => {});
        fireEvent.click(screen.getByTestId('enter-3d'));

        // Idle (tool NONE): the board pick retires the popover and steps nothing.
        act(() => hex3dProps.current.onBoardPick({ col: 11, row: 10 }));
        expect(travelMgmt.stepToHex).not.toHaveBeenCalled();

        // Arm via the 3D toggle (the same setTool press the 2D toolbar button
        // makes — useTravelToolSync owns the arm law on both surfaces).
        act(() => hex3dProps.current.onToggleTravel());
        act(() => hex3dProps.current.onBoardPick({ col: 11, row: 10 }));
        expect(travelMgmt.stepToHex).toHaveBeenCalledWith({ col: 11, row: 10 });
        // The idle tool also armed planning first (the 2D lane's law).
        expect(travelMgmt.startPlanning).toHaveBeenCalled();
    });

    it('a board pick retires an open story popover (the 2D svg-click parity)', async () => {
        setupDefaultMocks({ pois: [BOUND_POI] });
        render(<HexMap campaignName="test" mapName="qa-hex" isLocalhost />);
        await act(async () => {});
        fireEvent.click(screen.getByTestId('enter-3d'));
        act(() => hex3dProps.current.onPoiPick({ poiId: 'p-bound', clientX: 100, clientY: 100 }));
        expect(screen.getByTestId('poi-popover')).toBeInTheDocument();
        act(() => hex3dProps.current.onBoardPick({ col: 11, row: 10 }));
        expect(screen.queryByTestId('poi-popover')).not.toBeInTheDocument();
    });
});
