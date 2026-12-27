// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// ─── Lane: keyboard-camera hint chip copy (run-BO hint clarity, 2026-12-07) ─
// The chip's `Shift 2×` clause used to sit bare between the pan and reset
// clauses and read as a ZOOM modifier — but on the hex board Shift only
// doubles the keyboard-PAN step (useZoomPan keyPanStep); wheel and toolbar
// zoom honestly ignore it. This test pins the clarified copy at the full-mount
// seam (same self-contained mock harness as HexMap.mount-fit.test.jsx), in the
// spirit of the Map3D/HexMap3D hint toBe pins. The chip's SECOND behavioral
// lane lives here too: the pan clause's pinned-dim class, wired from live zoom
// (pure predicate pinned in hexViewMath.test.js; this file owns the wiring).
// Copy-only law applies to the chip copy: no pan/zoom behavior here — those
// lanes are pinned in hooks/useZoomPan tests.
import { render } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// ── Mock child components (layers/panels/toolbar inert — this file owns only
// the hint chip's rendered copy) ──
vi.mock('./TerrainLayer.jsx', () => ({ default: () => <g data-testid="terrain-layer" /> }));
vi.mock('./HexGridLayer.jsx', () => ({ default: () => <g data-testid="hex-grid-layer" /> }));
vi.mock('./RiverLayer.jsx', () => ({ default: () => <g data-testid="river-layer" /> }));
vi.mock('./RoadLayer.jsx', () => ({ default: () => <g data-testid="road-layer" /> }));
vi.mock('./PartyMarkerLayer.jsx', () => ({ default: () => <g data-testid="party-marker" /> }));
vi.mock('./TravelPathLayer.jsx', () => ({ default: () => <g data-testid="travel-path-layer" /> }));
vi.mock('./POILayer.jsx', () => ({ default: () => <g data-testid="poi-layer" /> }));
vi.mock('./WeatherOverlay.jsx', () => ({ default: () => null }));
vi.mock('./EventDialog.jsx', () => ({ default: () => null }));
vi.mock('./TravelPanel.jsx', () => ({ default: () => null }));
vi.mock('./POIContextMenu.jsx', () => ({ default: () => null }));
vi.mock('./POIPanel.jsx', () => ({ default: () => null }));
vi.mock('./MarchingOrderPanel.jsx', () => ({ default: () => null }));
vi.mock('./HexMapToolbar.jsx', () => ({ default: () => <div /> }));
vi.mock('./svg/CampSVG.jsx', () => ({ default: (props) => <g {...props} /> }));
vi.mock('./svg/CitySVG.jsx', () => ({ default: (props) => <g {...props} /> }));
vi.mock('./svg/DungeonSVG.jsx', () => ({ default: (props) => <g {...props} /> }));
vi.mock('./svg/HazardSVG.jsx', () => ({ default: (props) => <g {...props} /> }));
vi.mock('./svg/LandmarkSVG.jsx', () => ({ default: (props) => <g {...props} /> }));
vi.mock('./svg/LoreSiteSVG.jsx', () => ({ default: (props) => <g {...props} /> }));
vi.mock('./svg/NaturalWonderSVG.jsx', () => ({ default: (props) => <g {...props} /> }));
vi.mock('./svg/SettlementSVG.jsx', () => ({ default: (props) => <g {...props} /> }));
vi.mock('./svg/TowerSVG.jsx', () => ({ default: (props) => <g {...props} /> }));
vi.mock('../common/Subscriber.jsx', () => ({ default: () => <div data-testid="subscriber" /> }));

// ── Mock hooks and services ──
vi.mock('./hooks/useMapLoader.js', () => ({ default: vi.fn() }));
vi.mock('./hooks/useZoomPan.js', () => ({ default: vi.fn() }));
vi.mock('./hooks/useHexHover.js', () => ({ default: vi.fn() }));
vi.mock('./hooks/useTerrainPainting.js', () => ({ default: vi.fn() }));
vi.mock('./hooks/usePoiManagement.js', () => ({ default: vi.fn() }));
vi.mock('./hooks/useTravelToolSync.js', () => ({ default: vi.fn(() => false) }));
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
    generateWeather: vi.fn(() => null),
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
import HexMap from './HexMap.jsx';

const RECT = { width: 1039, height: 519 };
const GRID_SIZE = 8;

function setupMocks(overrides = {}) {
    useMapLoader.mockReturnValue({
        loading: false, setMapData: vi.fn(),
        gridSize: GRID_SIZE, setGridSize: vi.fn(),
        // Real column count so the hint chip's pan-clause dim predicate
        // (hintPanClauseClass → isHexPanClampPinned) gets honest geometry.
        hexCols: 20,
        terrain: {}, setTerrain: vi.fn(),
        rivers: [], setRivers: vi.fn(),
        roads: [], setRoads: vi.fn(),
        pois: [], setPois: vi.fn(),
        marchingOrder: [], setMarchingOrder: vi.fn(),
        partyPosition: null, setPartyPosition: vi.fn(),
        weather: null, setWeather: vi.fn(),
        travelInit: null, setTravelInit: vi.fn(),
        setTravelStateRef: vi.fn(),
        // Journey-trail contract fields (map-campaign-weave §4): the advance seam
        // appends through appendJourneyTrail — the fixture must model the loader's
        // real return shape or handleAdvance throws on a mocked hook.
        journeyTrail: { visitedHexes: [], visitedPois: [] },
        appendJourneyTrail: vi.fn(),
        resetJourneyTrail: vi.fn(),
        adoptJourneyTrailFromDoc: vi.fn(),
        mapData: { type: 'outdoor' },
        zoom: 3, panX: 40, panY: 60,
        setZoom: vi.fn(), setPanX: vi.fn(), setPanY: vi.fn(),
        heldFitVersion: 1, claimMountFitStamp: vi.fn(),
        needsResetViewRef: { current: false },
        storedViewRef: { current: null },
        hexMapNameRef: { current: 'hint-map' },
        hexMapDisplayNameRef: { current: 'Hint Map' },
        ...overrides,
    });
    useZoomPan.mockReturnValue({
        svgWidth: RECT.width, svgHeight: RECT.height,
        zoomIn: vi.fn(), zoomOut: vi.fn(), resetView: vi.fn(),
        clampPan: vi.fn((z, x, y) => ({ x, y })),
        centerView: vi.fn(() => ({ x: 0, y: 0 })),
        panning: false,
        handlePanStart: vi.fn(), handlePanMove: vi.fn(), handlePanEnd: vi.fn(),
        handleWheel: vi.fn(),
    });
    useHexHover.mockReturnValue({ hoveredHex: null, setHoveredHex: vi.fn(), getHexFromEvent: vi.fn(), handleHexHover: vi.fn() });
    useTerrainPainting.mockReturnValue({ handleTerrainPointerDown: vi.fn(), handleTerrainPointerMove: vi.fn(), handleTerrainPointerUp: vi.fn() });
    usePoiManagement.mockReturnValue({ selectedPoiMenu: null, setSelectedPoiMenu: vi.fn(), showRename: null, setShowRename: vi.fn(), poiDragging: null, roadStartPoiId: null, setRoadStartPoiId: vi.fn(), handlePoiPointerDown: vi.fn(), handlePoiPointerMove: vi.fn(), handlePoiPointerUp: vi.fn(), handlePoiContextMenu: vi.fn(), handleTogglePoiVisibility: vi.fn(), handleDeletePoi: vi.fn(), handleRenamePoi: vi.fn(), handleLinkMap: vi.fn(), handleUnlinkMap: vi.fn(), handleRemoveRoads: vi.fn() });
    useEncounterGeneration.mockReturnValue({ generateMonsterPlacements: vi.fn(), handleStartEncounter: vi.fn() });
    useHexMapSSESync.mockReturnValue({ handleSSEEvent: vi.fn() });
    useMonstersData.mockReturnValue({ monsters: [], loading: false, error: null });
    useTravelManagement.mockReturnValue({
        travelMode: 'inactive', travelPace: 'normal', destination: null, path: [],
        pathIndex: 0, accruedCost: 0, dailyBudget: 4, dayExhausted: false,
        lastMessage: null, pendingEvent: null, eventFrequency: 'normal',
        rerollsRemaining: 3, currentPosition: null, remainingSteps: [],
        paceInfo: { id: 'normal', name: 'Normal' }, hexesRemaining: 0, horseback: false,
        forcedMarchHours: 0, partyHasMaxExhaustion: false,
        isTravelActive: false, startPlanning: vi.fn(), cancelTravel: vi.fn(),
        setDestinationAndPath: vi.fn(), setHorseback: vi.fn(), stepCostEntries: () => [], changePace: vi.fn(),
        advanceOneHex: vi.fn(() => ({ moved: false })), forceCamp: vi.fn(), forcedMarch: vi.fn(),
        acceptEvent: vi.fn(), skipEvent: vi.fn(), rerollEvent: vi.fn(),
        setEventFrequency: vi.fn(), setLastMessage: vi.fn(),
    });
    useLog.mockReturnValue({ logEntries: [], initialized: true, addEntry: vi.fn() });
}

describe('HexMap keyboard-hint chip copy', () => {
    let rectSpy;

    beforeEach(() => {
        vi.clearAllMocks();
        setupMocks();
        rectSpy = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
            ...RECT, x: 0, y: 0, top: 0, left: 0, right: RECT.width, bottom: RECT.height, toJSON: () => ({}),
        });
    });

    afterEach(() => {
        rectSpy.mockRestore();
    });

    it('ties the Shift 2× affordance to panning — the whole chip reads pan-clause · zoom/right-drag/Shift-pan · reset', () => {
        const { container } = render(<HexMap campaignName="test" mapName="hint-map" />);
        const hint = container.querySelector('.hex-map-keyboard-hint');
        expect(hint).not.toBeNull();
        // Full-string pin (Map3D.test.jsx hint precedent): the Shift clause is
        // `Shift 2× pan`, never a bare `Shift 2×` that reads as a zoom modifier,
        // and the law-accurate wheel/right-drag/reset clauses stay intact.
        expect(hint.textContent).toBe(
            'WASD/arrows to pan· Scroll or +/- to zoom · Right-drag to pan · Shift 2× pan · R to reset view',
        );
    });

    it('dims the pan clause while the whole board fits the viewport (fit-regime zoom) and un-dims when zooming in', () => {
        // 20×8 board (≈1065×375 SVG units) at zoom 0.5: the viewport is wider
        // than the board on BOTH axes, both clamp brackets invert, WASD/arrows
        // move nothing → clause dims. Pure predicate pinned in
        // hexViewMath.test.js; this is the WIRING: the chip's pan-clause span
        // carries the pinned class from live zoom.
        setupMocks({ zoom: 0.5 });
        const { container } = render(<HexMap campaignName="test" mapName="hint-map" />);
        expect(container.querySelector('.hex-map-hint-pan').className).toContain('hex-map-hint-pan-pinned');

        // Zoomed in past fit (default fixture zoom 3): the pan axes free up
        // and the clause un-dims.
        setupMocks();
        const { container: zoomedContainer } = render(<HexMap campaignName="test" mapName="hint-map" />);
        expect(zoomedContainer.querySelector('.hex-map-hint-pan').className).toBe('hex-map-hint-pan');
    });
});
