// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Arrival toast lane (backlog 2026-10-25 pm: "travel panel closes silently on
// arrival"). ARRIVAL flips travel-mode inactive and TravelPanel unmounts, so the
// completion must surface via the display-only .travel-toast rendered by HexMap.jsx
// above the panel slot. This file pins the INTEGRATION wiring only:
//   • presser: the completing Advance click surfaces the arrival toast, and a
//     mid-route move (the arrived=false guard) stays silent;
//   • watcher: a remote arrival reaching this tab as echo-adoption of the synced
//     travel-mode + travel-lastMessage values (useArrivalEchoNotice) surfaces the
//     same toast with zero writes.
// Deliberately NOT re-pinned here (owned elsewhere):
//   • arrival/advance log bytes + precedence — HexMap.travel.test.jsx;
//   • the shared toast timer mechanism (auto-hide + zero writes on the same
//     .travel-toast lane) — HexMap.chrome-toast.test.jsx;
//   • echo-hook one-shot/stale-mount/cancel/churn logic —
//     hooks/useArrivalEchoNotice.test.js (stronger at unit level).
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import HexMap from './HexMap.jsx';

// JSDOM PointerEvent polyfill (needed for React 19 onPointerLeave in HexMap.jsx)
if (!globalThis.PointerEvent) {
    globalThis.PointerEvent = class PointerEvent extends MouseEvent {
        constructor(type, init = {}) {
            super(type, init);
            this.pointerId = init.pointerId || 0;
            this.pointerType = init.pointerType || 'mouse';
        }
    };
}

// ── Mock child components — trimmed to this lane: only the advance button matters ──
vi.mock('./TerrainLayer.jsx', () => ({ default: () => <g data-testid="terrain-layer" /> }));
vi.mock('./HexGridLayer.jsx', () => ({ default: () => <g data-testid="hex-grid-layer" /> }));
vi.mock('./HexMapToolbar.jsx', () => ({
    default: () => <div data-testid="toolbar" />,
}));
vi.mock('./POILayer.jsx', () => ({ default: () => <g data-testid="poi-layer" /> }));
vi.mock('./POIPanel.jsx', () => ({ default: () => <div data-testid="poi-panel" /> }));
vi.mock('./POIContextMenu.jsx', () => ({ default: () => <g data-testid="poi-context-menu" /> }));
vi.mock('./MarchingOrderPanel.jsx', () => ({ default: () => <div data-testid="marching-panel" /> }));
vi.mock('./PartyMarkerLayer.jsx', () => ({ default: () => <g data-testid="party-marker" /> }));
vi.mock('./RiverLayer.jsx', () => ({ default: () => <g data-testid="river-layer" /> }));
vi.mock('./RoadLayer.jsx', () => ({ default: () => <g data-testid="road-layer" /> }));
vi.mock('./WeatherOverlay.jsx', () => ({ default: () => <div data-testid="weather-overlay" /> }));
vi.mock('./EventDialog.jsx', () => ({ default: () => null }));
vi.mock('./TravelPathLayer.jsx', () => ({ default: () => <g data-testid="travel-path-layer" /> }));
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
// The panel unmounts on arrival (isTravelActive → false upstream) — the mock keeps
// the advance button click-through; unmount independence is structural (HexMap renders
// the toast, not the panel).
vi.mock('./TravelPanel.jsx', () => ({
    default: ({ isTravelActive, onAdvance }) =>
        <div data-testid="travel-panel">
            {isTravelActive && <button data-testid="btn-advance" onClick={onAdvance}>Advance</button>}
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
import useEncounterGeneration from './hooks/useEncounterGeneration.js';
import useHexMapSSESync from './hooks/useHexMapSSESync.js';
import useTravelManagement from '../../hooks/management/useTravelManagement.js';
import useLog from '../../hooks/runtime/useLog.js';
import { useMonstersData } from '../../hooks/ui/useMonstersData.js';
// TRIP_ARRIVAL_MESSAGE is the STORED discriminator byte (lastMessage on arrival);
// TRIP_ARRIVAL_TOAST_MESSAGE is the display copy HexMap must surface.
import { TRIP_ARRIVAL_MESSAGE, TRIP_ARRIVAL_TOAST_MESSAGE } from '../../services/maps/travelSession.js';

function makeMapLoader(overrides = {}) {
    return {
        loading: false, setMapData: vi.fn(),
        gridSize: 30, setGridSize: vi.fn(),
        terrain: {}, setTerrain: vi.fn(),
        rivers: [], setRivers: vi.fn(),
        roads: [], setRoads: vi.fn(),
        pois: [], setPois: vi.fn(),
        marchingOrder: [], setMarchingOrder: vi.fn(),
        partyPosition: { col: 10, row: 5 }, setPartyPosition: vi.fn(),
        weather: null, setWeather: vi.fn(),
        travelInit: null, setTravelInit: vi.fn(),
        setTravelStateRef: vi.fn(),
        // Journey-trail contract fields (map-campaign-weave §4): the advance
        // seam appends through appendJourneyTrail — the fixture must model the
        // loader's real return shape or handleAdvance throws on a mocked hook.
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
}

function makeTravelMgmt(overrides = {}) {
    return {
        travelMode: 'traveling', travelPace: 'normal',
        destination: { col: 11, row: 5 }, path: [{ col: 10, row: 5 }, { col: 11, row: 5 }], pathIndex: 0,
        accruedCost: 0, dailyBudget: 4, dayExhausted: false,
        lastMessage: null, pendingEvent: null,
        eventFrequency: 'normal', rerollsRemaining: 3,
        currentPosition: null, remainingSteps: [],
        paceInfo: { id: 'normal', name: 'Normal' },
        hexesRemaining: 1, horseback: false, forcedMarchHours: 0,
        partyHasMaxExhaustion: false,
        isTravelActive: true,
        startPlanning: vi.fn(), cancelTravel: vi.fn(),
        setDestinationAndPath: vi.fn(), toggleHorseback: vi.fn(),
        changePace: vi.fn(), advanceOneHex: vi.fn(() => ({ moved: false })),
        forceCamp: vi.fn(), forcedMarch: vi.fn(),
        acceptEvent: vi.fn(), skipEvent: vi.fn(), rerollEvent: vi.fn(),
        setEventFrequency: vi.fn(), setLastMessage: vi.fn(),
        ...overrides,
    };
}

/** Renders HexMap with an active travel session whose advanceOneHex returns `result`. */
function renderWithAdvance(result, mgmtOverrides = {}) {
    const tm = makeTravelMgmt({ advanceOneHex: vi.fn(() => result), ...mgmtOverrides });
    useTravelManagement.mockReturnValue(tm);
    useMapLoader.mockReturnValue(makeMapLoader());
    useZoomPan.mockReturnValue({ svgWidth: 1039, svgHeight: 519, zoomIn: vi.fn(), zoomOut: vi.fn(), resetView: vi.fn(), clampPan: vi.fn((z, x, y) => ({ x, y })), centerView: vi.fn(() => ({ x: 0, y: 0 })), panning: false, handlePanStart: vi.fn(), handlePanMove: vi.fn(), handlePanEnd: vi.fn(), handleWheel: vi.fn() });
    useHexHover.mockReturnValue({ hoveredHex: null, setHoveredHex: vi.fn(), getHexFromEvent: vi.fn(), handleHexHover: vi.fn() });
    useTerrainPainting.mockReturnValue({ handleTerrainPointerDown: vi.fn(), handleTerrainPointerMove: vi.fn(), handleTerrainPointerUp: vi.fn() });
    usePoiManagement.mockReturnValue({ selectedPoiMenu: null, setSelectedPoiMenu: vi.fn(), showRename: null, setShowRename: vi.fn(), poiDragging: null, roadStartPoiId: null, setRoadStartPoiId: vi.fn(), handlePoiPointerDown: vi.fn(), handlePoiPointerMove: vi.fn(), handlePoiPointerUp: vi.fn(), handlePoiContextMenu: vi.fn(), handleTogglePoiVisibility: vi.fn(), handleDeletePoi: vi.fn(), handleRenamePoi: vi.fn(), handleLinkMap: vi.fn(), handleUnlinkMap: vi.fn(), handleRemoveRoads: vi.fn() });
    useEncounterGeneration.mockReturnValue({ generateMonsterPlacements: vi.fn(), handleStartEncounter: vi.fn() });
    useHexMapSSESync.mockReturnValue({ handleSSEEvent: vi.fn() });
    useMonstersData.mockReturnValue({ monsters: [], loading: false, error: null });
    const addEntry = vi.fn();
    useLog.mockReturnValue({ logEntries: [], initialized: true, addEntry });
    const utils = render(<HexMap campaignName="test" mapName="test-map" />);
    return { tm, addEntry, ...utils };
}

const toastNode = () => document.querySelector('.travel-toast');

describe('HexMap arrival toast', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('surfaces the arrival toast on the completing Advance click', () => {
        renderWithAdvance({ moved: true, arrived: true, event: null });
        expect(toastNode()).toBeNull(); // nothing before the completing click
        fireEvent.click(screen.getByTestId('btn-advance'));
        expect(toastNode()).toBeTruthy();
        expect(toastNode()).toHaveAttribute('role', 'status');
        expect(toastNode()).toHaveTextContent(TRIP_ARRIVAL_TOAST_MESSAGE);
        // The auto-hide timer + display-only zero-write leg of this same
        // .travel-toast lane is pinned once in HexMap.chrome-toast.test.jsx
        // (the arrival toast rides the identical showMapToast call).
    });

    it('stays silent on a mid-route move — the toast is arrival-only', () => {
        // Guards the `result.arrived` condition in handleAdvance: a full move
        // that does NOT end the trip must not surface the arrival toast.
        renderWithAdvance({ moved: true, arrived: false, event: null });
        fireEvent.click(screen.getByTestId('btn-advance'));
        expect(toastNode()).toBeNull();
    });

    // ── Shared-adoption arrival notice (backlog JT 2026-11-11) ──
    // The observer lane: a WATCHING tab never presses Advance — the other
    // client's arrival reaches it only as echo-adoption of the synced
    // travel-mode + travel-lastMessage values. The hook's one-shot/stale-mount/
    // cancel/churn logic is unit-pinned in hooks/useArrivalEchoNotice.test.js;
    // this test pins HexMap's WIRING: the synced values feed the hook and the
    // notice renders on the same .travel-toast lane with zero writes.
    it('notices a WATCHING tab when the shared trip arrives via echo (no local press)', () => {
        const { addEntry, rerender } = renderWithAdvance({ moved: false });
        expect(toastNode()).toBeNull(); // nothing while the trip is still live

        // The other tab's completing advance echoes in: mode flips inactive,
        // arrival sentence lands in lastMessage (order-independent — HexMap
        // adopts both synced values before this commit settles).
        useTravelManagement.mockReturnValue(makeTravelMgmt({
            travelMode: 'inactive', isTravelActive: false,
            destination: null, path: [], pathIndex: 0,
            lastMessage: TRIP_ARRIVAL_MESSAGE,
            advanceOneHex: vi.fn(() => ({ moved: false })),
        }));
        rerender(<HexMap campaignName="test" mapName="test-map" />);

        expect(toastNode()).toBeTruthy();
        expect(toastNode()).toHaveAttribute('role', 'status');
        expect(toastNode()).toHaveTextContent(TRIP_ARRIVAL_TOAST_MESSAGE);
        // The watcher writes NOTHING: no log row, no game state, no re-POST.
        expect(addEntry).not.toHaveBeenCalled();
    });
});