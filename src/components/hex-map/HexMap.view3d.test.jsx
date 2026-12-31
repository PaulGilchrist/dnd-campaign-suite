// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 15:03:44
// HexMap 2D ↔ 3D view-swap lane (indoor twin pinned in Map.test.jsx #924).
// Owns ONLY the swap: the toolbar's onEnter3D handler mounts the read-only
// HexMap3D with the exact structural props HexMap computes, unmounts the SVG
// console (toolbar/layers/panels included), and the exit returns it. Child
// prop forwarding, pointer routing, and travel lanes belong to
// HexMap.test.jsx / HexMap.travel.test.jsx — HexMap3D itself is stubbed
// here; its contract is HexMap3D/HexMap3D.test.jsx.
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';

if (!globalThis.PointerEvent) {
    globalThis.PointerEvent = class PointerEvent extends MouseEvent {
        constructor(type, init = {}) {
            super(type, init);
            this.pointerId = init.pointerId || 0;
            this.pointerType = init.pointerType || 'mouse';
        }
    };
}

const { childProps } = vi.hoisted(() => ({
    childProps: { toolbar: null, hex3d: null },
}));

vi.mock('./HexMapToolbar.jsx', () => ({
    default: (props) => {
        childProps.toolbar = props;
        return (
            <div data-testid="toolbar">
                {props.onEnter3D && (
                    <button data-testid="enter-3d" onClick={props.onEnter3D}>3D</button>
                )}
            </div>
        );
    },
}));

vi.mock('./HexMap3D/HexMap3D.jsx', () => ({
    default: (props) => {
        childProps.hex3d = props;
        return (
            <div data-testid="hex3d">
                <button data-testid="hex3d-exit" onClick={props.onExit}>2D</button>
            </div>
        );
    },
}));

// Inert SVG chrome — the swap lane never asserts on them.
vi.mock('./TerrainLayer.jsx', () => ({ default: () => <g /> }));
vi.mock('./HexGridLayer.jsx', () => ({ default: () => <g /> }));
vi.mock('./RiverLayer.jsx', () => ({ default: () => <g /> }));
vi.mock('./RoadLayer.jsx', () => ({ default: () => <g /> }));
vi.mock('./PartyMarkerLayer.jsx', () => ({ default: () => <g /> }));
// Capture the POI layer's props so the swap-lane tests can open the story
// popover through the 2D click seam (the Phase-4 enter/exit retire law).
const { poiLayerProps } = vi.hoisted(() => ({ poiLayerProps: { current: null } }));
vi.mock('./POILayer.jsx', () => ({
    default: (props) => {
        poiLayerProps.current = props;
        return <g />;
    },
}));
vi.mock('./POIContextMenu.jsx', () => ({ default: () => null }));
vi.mock('./POIPanel.jsx', () => ({ default: () => null }));
vi.mock('./MarchingOrderPanel.jsx', () => ({ default: () => null }));
vi.mock('./WeatherOverlay.jsx', () => ({ default: () => null }));
vi.mock('./EventDialog.jsx', () => ({ default: ({ event }) => (event ? <div data-testid="event-dialog" /> : null) }));
vi.mock('./TravelPanel.jsx', () => ({ default: ({ isTravelActive }) => (isTravelActive ? <div data-testid="travel-panel" /> : null) }));
vi.mock('./TravelToast.jsx', () => ({ default: ({ message }) => (message ? <div data-testid="travel-toast">{message}</div> : null) }));
// vi.mock factories are hoisted — a loop variable is out of scope there, so
// the nine inert POI icons are spelled out (HexMap.test.jsx pattern).
vi.mock('./svg/CampSVG.jsx', () => ({ default: () => <g /> }));
vi.mock('./svg/CitySVG.jsx', () => ({ default: () => <g /> }));
vi.mock('./svg/DungeonSVG.jsx', () => ({ default: () => <g /> }));
vi.mock('./svg/HazardSVG.jsx', () => ({ default: () => <g /> }));
vi.mock('./svg/LandmarkSVG.jsx', () => ({ default: () => <g /> }));
vi.mock('./svg/LoreSiteSVG.jsx', () => ({ default: () => <g /> }));
vi.mock('./svg/NaturalWonderSVG.jsx', () => ({ default: () => <g /> }));
vi.mock('./svg/SettlementSVG.jsx', () => ({ default: () => <g /> }));
vi.mock('./svg/TowerSVG.jsx', () => ({ default: () => <g /> }));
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
    loadMapData: vi.fn(() => Promise.resolve(null)),
    formatMapName: vi.fn((name) => name || ''),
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
import useTravelToolSync from './hooks/useTravelToolSync.js';
import useEncounterGeneration from './hooks/useEncounterGeneration.js';
import useHexMapSSESync from './hooks/useHexMapSSESync.js';
import useLog from '../../hooks/runtime/useLog.js';
import { useMonstersData } from '../../hooks/ui/useMonstersData.js';
import { hexColsForSquare } from '../../config/outdoorConfig.js';
import HexMap from './HexMap.jsx';

const terrain = { '0,0': 'forest' };
const rivers = ['2,2'];
const roads = [{ id: 'r1', hexes: ['0,0', '1,0'] }];
const pois = [{ id: 'p1', type: 'tower', col: 1, row: 1, visible: true, label: 'Watchtower' }];
const partyPosition = { col: 1, row: 1 };
const weather = { label: 'Rain', icon: 'cloud-rain' };

function makeMapLoader(overrides = {}) {
    const merged = {
        loading: false, mapData: { displayName: 'North Reach' }, setMapData: vi.fn(),
        gridSize: 30, setGridSize: vi.fn(),
        terrain, setTerrain: vi.fn(),
        rivers, setRivers: vi.fn(),
        roads, setRoads: vi.fn(),
        pois, setPois: vi.fn(),
        marchingOrder: [], setMarchingOrder: vi.fn(),
        partyPosition, setPartyPosition: vi.fn(),
        weather, setWeather: vi.fn(),
        travelInit: null, setTravelInit: vi.fn(),
        setTravelStateRef: vi.fn(),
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
    return { ...merged, hexCols: hexColsForSquare(merged.gridSize), setHexCols: vi.fn() };
}

// The travel fixture as a factory: the swap-lane tests override faces
// (pendingEvent, isTravelActive) without restating the whole contract.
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
        // The R12 decision face's read seam (HexMap's stepCostBadgeEntries) —
        // a sentinel the forwarding pins assert verbatim.
        stepCostEntries: () => STEP_COST_ENTRIES,
        ...overrides,
    };
}

const STEP_COST_ENTRIES = [{ hex: { col: 11, row: 10 }, cost: 1.5, exceeds: false }];

function setupDefaultMocks() {
    // clearAllMocks does NOT reset return values — a previous test's
    // mockReturnValue would leak into the next one. The committed face falls
    // back to travelMgmt.isTravelActive when the sync hook answers nothing.
    useTravelToolSync.mockReset();
    useMapLoader.mockReturnValue(makeMapLoader());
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
        handlePoiPointerUp: vi.fn(),
        handlePoiContextMenu: vi.fn(), handleTogglePoiVisibility: vi.fn(),
        handleDeletePoi: vi.fn(), handleRenamePoi: vi.fn(),
        handleLinkMap: vi.fn(), handleUnlinkMap: vi.fn(), handleRemoveRoads: vi.fn(),
        pendingDelete: null, cancelDelete: vi.fn(), confirmDelete: vi.fn(),
    });
    useTravelManagement.mockReturnValue(makeTravelMgmt());
    useEncounterGeneration.mockReturnValue({
        generateMonsterPlacements: vi.fn(),
        handleStartEncounter: vi.fn(),
    });
    useHexMapSSESync.mockReturnValue({ handleSSEEvent: vi.fn() });
    useMonstersData.mockReturnValue({ monsters: [], loading: false, error: null });
    useLog.mockReturnValue({ logEntries: [], initialized: true, addEntry: vi.fn() });
}

const mapSvg = () => document.querySelector('.hex-svg');

describe('HexMap 2D ↔ 3D swap', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        childProps.toolbar = null;
        childProps.hex3d = null;
        poiLayerProps.current = null;
        setupDefaultMocks();
    });

    it('the 2D↔3D round-trip: entering mounts HexMap3D with the exact structural props and unmounts the SVG console; exiting returns it', () => {
        render(<HexMap campaignName="test" mapName="north-reach" isLocalhost />);

        // Starts in 2D: the SVG console is up and the diorama has never appeared.
        expect(mapSvg()).toBeInTheDocument();
        expect(screen.queryByTestId('hex3d')).not.toBeInTheDocument();

        fireEvent.click(screen.getByTestId('enter-3d'));

        expect(screen.getByTestId('hex3d')).toBeInTheDocument();
        expect(mapSvg()).not.toBeInTheDocument();
        expect(screen.queryByTestId('toolbar')).not.toBeInTheDocument();
        expect(childProps.hex3d).toMatchObject({
            displayName: 'North Reach',
            hexCols: hexColsForSquare(30),
            hexRows: 30,
            terrain,
            rivers,
            roads,
            pois,
            partyPosition,
            weather,
            isLocalhost: true,
        });
        // The travelPath/travelPathIndex props are GONE with the manual-step
        // model (owner ruling 2026-12-27) — the diorama receives no travel-
        // path lane anymore. toMatchObject tolerates extra keys, so the
        // absence is asserted explicitly rather than left to a comment.
        expect(childProps.hex3d.travelPath).toBeUndefined();
        expect(childProps.hex3d.travelPathIndex).toBeUndefined();
        expect(childProps.hex3d.onExit).toBeTypeOf('function');

        fireEvent.click(screen.getByTestId('hex3d-exit'));

        expect(mapSvg()).toBeInTheDocument();
        expect(screen.getByTestId('toolbar')).toBeInTheDocument();
        expect(screen.queryByTestId('hex3d')).not.toBeInTheDocument();
    });

    it('a toast armed in 2D is still displayed while the diorama is up (toast lane lives outside the swap)', () => {
        render(<HexMap campaignName="test" mapName="north-reach" isLocalhost />);
        // Arm the toast through the loader's rejection seam (capture pattern
        // pinned in HexMap.load-rejected-toast.test.jsx: the notice callback
        // is useMapLoader's 4th arg, HexMap.jsx wires it to showMapToast).
        const loaderCall = vi.mocked(useMapLoader).mock.calls.at(-1);
        act(() => { loaderCall[3]('map load refused'); });
        expect(screen.getByTestId('travel-toast')).toHaveTextContent('map load refused');

        fireEvent.click(screen.getByTestId('enter-3d'));

        // The diorama is up, yet the arrival lane — mounted OUTSIDE HexMapStage
        // — still shows the message: a trip completing while the GM watches
        // the diorama still lands.
        expect(screen.getByTestId('hex3d')).toBeInTheDocument();
        expect(screen.getByTestId('travel-toast')).toHaveTextContent('map load refused');
        expect(screen.getByTestId('subscriber')).toBeInTheDocument();
    });

    // ── Phase-4 play-time lane (plan 3d-gameplay.md): the travel console +
    // interrupt dialogs mount OUTSIDE the swap — a trip in flight keeps its
    // full face while the diorama dwells. The pick ROUTING matrix is pinned
    // in HexMap.play3d.test.jsx; the 3D toolbar's own faces in
    // HexMap3D/HexMap3D.test.jsx.
    it('the travel console survives the swap: an active trip keeps its panel face in 3D, and the committed face drives the 3D toggle', () => {
        useTravelToolSync.mockReturnValue({ travelPanelOpen: true });
        render(<HexMap campaignName="test" mapName="north-reach" isLocalhost />);

        expect(screen.getByTestId('travel-panel')).toBeInTheDocument();

        fireEvent.click(screen.getByTestId('enter-3d'));

        expect(screen.getByTestId('hex3d')).toBeInTheDocument();
        expect(screen.getByTestId('travel-panel')).toBeInTheDocument();
        // The ONE committed boolean also feeds the 3D toolbar toggle's
        // pressed face (travelActive prop).
        expect(childProps.hex3d.travelActive).toBe(true);
        expect(childProps.hex3d.onToggleTravel).toBeTypeOf('function');
        // The R12 decision face rides the same committed gate: while the
        // trip is live the 3D stage receives the hook's entries verbatim.
        expect(childProps.hex3d.stepCostEntries).toEqual(STEP_COST_ENTRIES);
    });

    it('a fired travel event keeps its dialog face in 3D (event-pause without leaving the diorama)', () => {
        useTravelToolSync.mockReturnValue({ travelPanelOpen: true });
        useTravelManagement.mockReturnValue(makeTravelMgmt({
            isTravelActive: true,
            pendingEvent: { type: 'weatherChange', title: 'Squall', description: 'The sky turns.' },
        }));
        render(<HexMap campaignName="test" mapName="north-reach" isLocalhost />);

        expect(screen.getByTestId('event-dialog')).toBeInTheDocument();

        fireEvent.click(screen.getByTestId('enter-3d'));

        // The interrupt is not stranded behind the swap: the GM resolves it
        // over the diorama (Accept/Skip/Re-roll ride the same handlers).
        expect(screen.getByTestId('hex3d')).toBeInTheDocument();
        expect(screen.getByTestId('event-dialog')).toBeInTheDocument();
    });

    it('the 3D stage receives the Phase-4 pick handlers (routing lives in HexMap.play3d.test.jsx)', () => {
        render(<HexMap campaignName="test" mapName="north-reach" isLocalhost />);
        fireEvent.click(screen.getByTestId('enter-3d'));
        expect(childProps.hex3d.travelActive).toBe(false);
        expect(childProps.hex3d.onToggleTravel).toBeTypeOf('function');
        expect(childProps.hex3d.onPoiPick).toBeTypeOf('function');
        expect(childProps.hex3d.onBoardPick).toBeTypeOf('function');
        // Travel idle → the R12 face is empty (the committed gate).
        expect(childProps.hex3d.stepCostEntries).toEqual([]);
    });

    it('entering 3D retires a popover opened in 2D, and leaving 3D retires one opened there (the anchor belongs to the surface it opened on)', () => {
        const boundPoi = { id: 'pb', type: 'tower', col: 1, row: 1, visible: true, label: 'Bound Tower', npcIds: ['marta'] };
        useMapLoader.mockReturnValue(makeMapLoader({ pois: [boundPoi] }));
        render(<HexMap campaignName="test" mapName="north-reach" isLocalhost />);

        // 2D open → enter 3D: the swap retires it.
        act(() => poiLayerProps.current.onPoiActivate(boundPoi));
        expect(screen.getByTestId('poi-popover')).toBeInTheDocument();
        fireEvent.click(screen.getByTestId('enter-3d'));
        expect(screen.queryByTestId('poi-popover')).not.toBeInTheDocument();

        // 3D open → exit: the swap retires it again.
        act(() => childProps.hex3d.onPoiPick({ poiId: 'pb', clientX: 100, clientY: 100 }));
        expect(screen.getByTestId('poi-popover')).toBeInTheDocument();
        fireEvent.click(screen.getByTestId('hex3d-exit'));
        expect(mapSvg()).toBeInTheDocument();
        expect(screen.queryByTestId('poi-popover')).not.toBeInTheDocument();
    });
});
