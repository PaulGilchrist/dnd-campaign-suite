// Regression (bug-travel-reroll-refusal-mints-event-reroll-row): handleEventReroll
// must gate the event_reroll travel-log row on rerollEvent()'s fired descriptor.
// The hook returns null on EVERY refusal path (no charge left, no position, or
// the pool declined) and changes NO game state on any of them (the charge is
// honestly kept) — so a refused press must mint ZERO log rows: the Log view and
// Chronicle read an event_reroll row as "the party re-rolled", and the refusal
// row was byte-identical to a real re-roll (same eventTitle, same everything but
// id/timestamp). This file owns BOTH faces of the gate: refusal → silence, and
// fired → exactly one event_reroll row (the control that proves the gate is not
// simply never logging). Harness mirrors HexMap.forced-march-refusal.test.jsx —
// the refusal-gate precedent — with the EventDialog mock exposing the Re-roll
// button (the lane under test) instead of the Forced March panel button.
import { render, screen, fireEvent } from '@testing-library/react';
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

// ── Mock child components (same inert set as HexMap.forced-march-refusal.test.jsx) ──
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
vi.mock('./TravelPathLayer.jsx', () => ({ default: () => <g data-testid="travel-path-layer" /> }));
vi.mock('./WeatherOverlay.jsx', () => ({ default: () => <div data-testid="weather-overlay" /> }));
// The EventDialog mock exposes the Re-roll command button — the lane under test.
// It renders only while a pendingEvent exists (the dialog's own mount law).
vi.mock('./EventDialog.jsx', () => ({
    default: ({ event, onReroll }) => event && (
        <div data-testid="event-dialog">
            <button data-testid="event-reroll" onClick={onReroll}>Re-roll</button>
        </div>
    ),
}));
vi.mock('./TravelPanel.jsx', () => ({ default: () => <div data-testid="travel-panel" /> }));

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
vi.mock('./hooks/useTravelToolSync.js', () => ({ default: vi.fn() }));
vi.mock('./hooks/useEncounterGeneration.js', () => ({ default: vi.fn() }));
vi.mock('./hooks/useHexMapSSESync.js', () => ({ default: vi.fn() }));
vi.mock('../../hooks/management/useTravelManagement.js', () => ({ default: vi.fn() }));
vi.mock('../../hooks/ui/useMonstersData.js', () => ({ useMonstersData: vi.fn() }));
vi.mock('../../hooks/runtime/useLog.js', () => ({ default: vi.fn() }));
vi.mock('../../hooks/runtime/useSSEEqualityGuard.js', () => ({ default: vi.fn((setter) => setter) }));
vi.mock('../../services/maps/mapsService.js', () => ({
    loadMaps: vi.fn(() => Promise.resolve({ maps: [] })),
    loadMapData: vi.fn(() => Promise.resolve({})),
    saveMapData: vi.fn(() => Promise.resolve({})),
    createMap: vi.fn(() => Promise.resolve({ name: 'test', alreadyExists: false })),
    formatMapName: vi.fn((name) => name || ''),
    toKebabCase: vi.fn((name) => (name || '').toLowerCase().replace(/\.json$/i, '').replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '')),
}));
vi.mock('../../services/campaign/weatherService.js', () => ({
    generateWeather: vi.fn(() => ({ condition: 'clear', label: 'Clear', icon: 'sun', moveCostMod: 1, budgetMod: 1, encounterMod: 0, description: 'Clear skies' })),
}));
vi.mock('../../services/encounters/autoEncounterService.js', () => ({
    autoStartEncounterFromEvent: vi.fn(async () => ({ started: false })),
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

const PENDING_EVENT = { type: 'npc', title: 'The Deserted', description: 'A sahuagin offers secrets.' };

function makeMapLoader(overrides = {}) {
    return {
        loading: false, setMapData: vi.fn(),
        gridSize: 30, setGridSize: vi.fn(),
        terrain: { '15,8': 'forest' }, setTerrain: vi.fn(),
        rivers: [], setRivers: vi.fn(),
        roads: [], setRoads: vi.fn(),
        pois: [], setPois: vi.fn(),
        marchingOrder: [], setMarchingOrder: vi.fn(),
        partyPosition: { col: 15, row: 8 }, setPartyPosition: vi.fn(),
        weather: { label: 'Storm' }, setWeather: vi.fn(),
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
}

function makeTravelMgmt(overrides = {}) {
    return {
        travelMode: 'paused', travelPace: 'normal',
        destination: null, path: [], pathIndex: 0,
        accruedCost: 0, dailyBudget: 4, dayExhausted: false,
        lastMessage: null, pendingEvent: PENDING_EVENT,
        eventFrequency: 'normal', rerollsRemaining: 3,
        currentPosition: { col: 15, row: 8 }, remainingSteps: [],
        paceInfo: { id: 'normal', name: 'Normal' },
        hexesRemaining: 0, horseback: false, forcedMarchHours: 0,
        partyHasMaxExhaustion: false,
        isTravelActive: true,
        startPlanning: vi.fn(), cancelTravel: vi.fn(),
        setDestinationAndPath: vi.fn(), setHorseback: vi.fn(), stepCostEntries: () => [],
        changePace: vi.fn(), advanceOneHex: vi.fn(() => ({ moved: false })),
        forceCamp: vi.fn(), forcedMarch: vi.fn(),
        acceptEvent: vi.fn(), skipEvent: vi.fn(), rerollEvent: vi.fn(),
        setEventFrequency: vi.fn(), setLastMessage: vi.fn(),
        ...overrides,
    };
}

/** Renders HexMap with a live event dialog whose Re-roll press is driven by the
 * supplied rerollEvent implementation. Returns the travel-mgmt mock + log spy. */
function renderReroll(rerollEvent) {
    useMapLoader.mockReturnValue(makeMapLoader());
    useZoomPan.mockReturnValue({ svgWidth: 1039, svgHeight: 519, zoomIn: vi.fn(), zoomOut: vi.fn(), resetView: vi.fn(), clampPan: vi.fn((z, x, y) => ({ x, y })), centerView: vi.fn(() => ({ x: 0, y: 0 })), panning: false, handlePanStart: vi.fn(), handlePanMove: vi.fn(), handlePanEnd: vi.fn(), handleWheel: vi.fn() });
    useHexHover.mockReturnValue({ hoveredHex: null, setHoveredHex: vi.fn(), getHexFromEvent: vi.fn(), handleHexHover: vi.fn() });
    useTerrainPainting.mockReturnValue({ handleTerrainPointerDown: vi.fn(), handleTerrainPointerMove: vi.fn(), handleTerrainPointerUp: vi.fn() });
    usePoiManagement.mockReturnValue({ selectedPoiMenu: null, setSelectedPoiMenu: vi.fn(), showRename: null, setShowRename: vi.fn(), poiDragging: null, roadStartPoiId: null, setRoadStartPoiId: vi.fn(), handlePoiPointerDown: vi.fn(), handlePoiPointerMove: vi.fn(), handlePoiPointerUp: vi.fn(), handlePoiContextMenu: vi.fn(), handleTogglePoiVisibility: vi.fn(), handleDeletePoi: vi.fn(), handleRenamePoi: vi.fn(), handleLinkMap: vi.fn(), handleUnlinkMap: vi.fn(), handleRemoveRoads: vi.fn() });
    useEncounterGeneration.mockReturnValue({ generateMonsterPlacements: vi.fn(), handleStartEncounter: vi.fn() });
    useHexMapSSESync.mockReturnValue({ handleSSEEvent: vi.fn() });
    useMonstersData.mockReturnValue({ monsters: [], loading: false, error: null });
    const tm = makeTravelMgmt({ rerollEvent });
    useTravelManagement.mockReturnValue(tm);
    const addEntry = vi.fn();
    useLog.mockReturnValue({ logEntries: [], initialized: true, addEntry });
    render(<HexMap campaignName="test" mapName="test-map" />);
    return { tm, addEntry };
}

describe('HexMap event-reroll refusal gate', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('refused re-roll (rerollEvent() returns null) writes no travel log row', () => {
        // Every refusal path (no charge, no position, pool declined) returns the
        // SAME null — the gate below is reason-blind by design. The refused press
        // changed no game state, so nothing may be logged.
        const { tm, addEntry } = renderReroll(vi.fn(() => null));
        fireEvent.click(screen.getByTestId('event-reroll'));
        // The press still reaches the hook — it owns the charge-keeping refusal.
        // This anchor is load-bearing: without it the zero-row assertion below
        // would pass vacuously if the button wiring were ever broken.
        expect(tm.rerollEvent).toHaveBeenCalledTimes(1);
        // ...but nothing may be logged: no event_reroll row (the bug), and no row
        // of ANY action — a refusal changes no state to record.
        expect(addEntry).not.toHaveBeenCalled();
    });

    it('fired re-roll (rerollEvent() returns a descriptor) mints exactly one event_reroll row', () => {
        // The control face: a press that FIRED must still log — the gate is not
        // simply never logging. The row carries the REPLACED (pending) event's
        // identity, the hex terrain, and the weather stamp, byte-for-byte the
        // shape the fired side always produced.
        const fired = { event: { type: 'npc', title: 'The Deserted', description: PENDING_EVENT.description } };
        const { tm, addEntry } = renderReroll(vi.fn(() => fired));
        fireEvent.click(screen.getByTestId('event-reroll'));
        expect(tm.rerollEvent).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith({
            type: 'travel', action: 'event_reroll',
            hex: { col: 15, row: 8 }, terrain: 'forest',
            weather: 'Storm', weatherIcon: null,
            eventType: 'npc', eventTitle: 'The Deserted',
            eventDescription: 'A sahuagin offers secrets.',
        });
    });

    it('a re-roll that lands on a challenge mints the row AND the challenge_opened row', () => {
        // The fired-challenge face: the event_reroll row still lands, and the
        // opened challenge speaks its own row beside it (the two-row order the
        // challenge seam has always produced).
        const fired = { challenge: { id: 'broken-wagon', kind: 'puzzle', title: 'The Broken Wagon', source: 'wander' } };
        const { addEntry } = renderReroll(vi.fn(() => fired));
        fireEvent.click(screen.getByTestId('event-reroll'));
        expect(addEntry.mock.calls.map(([e]) => e.action)).toEqual(['event_reroll', 'challenge_opened']);
    });
});
