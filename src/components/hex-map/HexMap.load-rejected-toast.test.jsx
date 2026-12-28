// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 08:32:29
/**
 * Rejected-load notice wiring (backlog map-fresh-fallback-silent, hex view):
 * HexMap hands the loader a 4th-argument callback that rides the existing
 * display-only .travel-toast slot (POI-enter refusal + rejected-load share
 * the lane). Loader REJECT-vs-CREATE lane selection is owned by
 * hooks/useMapLoader.rejected-load.test.js and the notice copy bytes by
 * services/maps/mapLoadNotice.test.js — this file pins ONLY the HexMap seam:
 * the callback and the resolved notice name (manager row's display name
 * wins; the document's own display name is the POI-entered fallback) are
 * passed, invoking the callback renders the notice in the shared slot on the
 * longer 4s read window, the auto-hide is display-only (zero log writes),
 * and the rendered slot carries TravelToast's role=status contract — the
 * real TravelToast renders here (unmocked), so the attribute is pinned on
 * the live node (the former arrival-toast sibling that shared this pin was
 * retired with the arrival seam). The toast lane surviving the 3D stage
 * swap is pinned in HexMap.view3d.test.jsx on the same capture pattern.
 */
import { render, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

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

// ── Mock child components — trimmed to this lane: the toast slot is HexMap-owned ──
vi.mock('./TerrainLayer.jsx', () => ({ default: () => <g data-testid="terrain-layer" /> }));
vi.mock('./HexGridLayer.jsx', () => ({ default: () => <g data-testid="hex-grid-layer" /> }));
vi.mock('./HexMapToolbar.jsx', () => ({ default: () => <div data-testid="toolbar" /> }));
vi.mock('./POILayer.jsx', () => ({ default: () => <g data-testid="poi-layer" /> }));
vi.mock('./POIPanel.jsx', () => ({ default: () => <div data-testid="poi-panel" /> }));
vi.mock('./POIContextMenu.jsx', () => ({ default: () => <g data-testid="poi-context-menu" /> }));
vi.mock('./MarchingOrderPanel.jsx', () => ({ default: () => <div data-testid="marching-panel" /> }));
vi.mock('./PartyMarkerLayer.jsx', () => ({ default: () => <g data-testid="party-marker" /> }));
vi.mock('./RiverLayer.jsx', () => ({ default: () => <g data-testid="river-layer" /> }));
vi.mock('./RoadLayer.jsx', () => ({ default: () => <g data-testid="road-layer" /> }));
vi.mock('./WeatherOverlay.jsx', () => ({ default: () => <div data-testid="weather-overlay" /> }));
vi.mock('./EventDialog.jsx', () => ({ default: () => null }));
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
vi.mock('./TravelPanel.jsx', () => ({ default: () => <div data-testid="travel-panel" /> }));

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
import HexMap from './HexMap.jsx';
import { buildMapLoadRejectedNotice } from '../../services/maps/mapLoadNotice.js';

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
        // Journey-trail contract fields (map-campaign-weave §4): the advance seam
        // appends through appendJourneyTrail — the fixture must model the loader's
        // real return shape or handleAdvance throws on a mocked hook.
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

function makeTravelMgmt() {
    return {
        travelMode: 'inactive', travelPace: 'normal',
        destination: null, path: [], pathIndex: 0,
        accruedCost: 0, dailyBudget: 4, dayExhausted: false,
        lastMessage: null, pendingEvent: null,
        eventFrequency: 'normal', rerollsRemaining: 3,
        currentPosition: null, remainingSteps: [],
        paceInfo: { id: 'normal', name: 'Normal' },
        hexesRemaining: 0, horseback: false, forcedMarchHours: 0,
        partyHasMaxExhaustion: false,
        isTravelActive: false,
        startPlanning: vi.fn(), cancelTravel: vi.fn(),
        setDestinationAndPath: vi.fn(), setHorseback: vi.fn(), stepCostEntries: () => [],
        changePace: vi.fn(), advanceOneHex: vi.fn(() => ({ moved: false })),
        forceCamp: vi.fn(), forcedMarch: vi.fn(),
        acceptEvent: vi.fn(), skipEvent: vi.fn(), rerollEvent: vi.fn(),
        setEventFrequency: vi.fn(), setLastMessage: vi.fn(),
    };
}

const toastNode = () => document.querySelector('.travel-toast');

describe('HexMap rejected-load notice wiring', () => {
    let addEntry;

    beforeEach(() => {
        vi.clearAllMocks();
        vi.useFakeTimers();
        useMapLoader.mockReturnValue(makeMapLoader());
        useZoomPan.mockReturnValue({ svgWidth: 1039, svgHeight: 519, zoomIn: vi.fn(), zoomOut: vi.fn(), resetView: vi.fn(), clampPan: vi.fn((z, x, y) => ({ x, y })), centerView: vi.fn(() => ({ x: 0, y: 0 })), panning: false, handlePanStart: vi.fn(), handlePanMove: vi.fn(), handlePanEnd: vi.fn(), handleWheel: vi.fn() });
        useHexHover.mockReturnValue({ hoveredHex: null, setHoveredHex: vi.fn(), getHexFromEvent: vi.fn(), handleHexHover: vi.fn() });
        useTerrainPainting.mockReturnValue({ handleTerrainPointerDown: vi.fn(), handleTerrainPointerMove: vi.fn(), handleTerrainPointerUp: vi.fn() });
        usePoiManagement.mockReturnValue({ selectedPoiMenu: null, setSelectedPoiMenu: vi.fn(), showRename: null, setShowRename: vi.fn(), poiDragging: null, roadStartPoiId: null, setRoadStartPoiId: vi.fn(), handlePoiPointerDown: vi.fn(), handlePoiPointerMove: vi.fn(), handlePoiPointerUp: vi.fn(), handlePoiContextMenu: vi.fn(), handleTogglePoiVisibility: vi.fn(), handleDeletePoi: vi.fn(), handleRenamePoi: vi.fn(), handleLinkMap: vi.fn(), handleUnlinkMap: vi.fn(), handleRemoveRoads: vi.fn() });
        useEncounterGeneration.mockReturnValue({ generateMonsterPlacements: vi.fn(), handleStartEncounter: vi.fn() });
        useHexMapSSESync.mockReturnValue({ handleSSEEvent: vi.fn() });
        useTravelManagement.mockReturnValue(makeTravelMgmt());
        useMonstersData.mockReturnValue({ monsters: [], loading: false, error: null });
        addEntry = vi.fn();
        useLog.mockReturnValue({ logEntries: [], initialized: true, addEntry });
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('passes the loader the resolved notice name — the manager row display name wins; the document display name is the POI-entered fallback', () => {
        const { rerender } = render(<HexMap campaignName="test-campaign" mapName="qa-hex-dead" mapDisplayName="QA Hex Live" parentDisplayName="QA Hex Doc" />);

        // The notice's name rides useMapLoader's 5th arg (backlog
        // map-load-notice-slug-naming): the manager row's display name wins.
        expect(vi.mocked(useMapLoader).mock.calls.at(-1)[4]).toBe('QA Hex Live');

        // Fallback: a POI-entered hex carries no manager row, so the
        // document's own display name is the notice's name (the slug
        // fallback lives in the loader — pinned in useMapLoader.rejected-load.test.js).
        rerender(<HexMap campaignName="test-campaign" mapName="qa-hex-dead" parentDisplayName="QA Hex Doc" />);
        expect(vi.mocked(useMapLoader).mock.calls.at(-1)[4]).toBe('QA Hex Doc');
    });

    it('invoking the notice callback renders the rejection in the shared toast slot on a 4s display-only window with zero log writes', () => {
        render(<HexMap campaignName="test-campaign" mapName="qa-hex-dead" mapDisplayName="QA Hex Live" parentDisplayName="QA Hex Doc" />);

        // Seam: the hex loader receives the notice callback as its 4th arg
        // (the capture pattern HexMap.view3d.test.jsx reuses for its 3D swap pin).
        const loaderCall = vi.mocked(useMapLoader).mock.calls.at(-1);
        expect(typeof loaderCall[3]).toBe('function');

        // Nothing shows before a rejection lands; then the notice rides the
        // shared .travel-toast slot with its copy unmodified by HexMap (the
        // bytes themselves are pinned loader-side + mapLoadNotice.test.js),
        // and the slot keeps TravelToast's role=status contract.
        expect(toastNode()).toBeNull();
        const notice = buildMapLoadRejectedNotice('qa-hex-dead');
        act(() => { loaderCall[3](notice); });
        const toast = toastNode();
        expect(toast).toBeTruthy();
        expect(toast).toHaveAttribute('role', 'status');
        expect(toast).toHaveTextContent(notice);

        // 4s read window (still up at 2.6s), then a display-only auto-hide
        // that logs NOTHING across the whole lane — the contrast with the
        // stale-link refusal lane (HexMap.poi-enter-stale-link.test.jsx),
        // which logs an audit row.
        act(() => { vi.advanceTimersByTime(2600); });
        expect(toastNode()).toBeTruthy();
        act(() => { vi.advanceTimersByTime(1500); });
        expect(toastNode()).toBeNull();
        expect(addEntry).not.toHaveBeenCalled();
    });
});