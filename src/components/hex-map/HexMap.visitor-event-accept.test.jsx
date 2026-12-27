// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Visitor-origin combat-accept gate (bug-visitor-travel-event-accept-half-
// applies): a LAN visitor's Accept of a combat event used to half-apply —
// the shared writes (travel-pendingEvent consume, combatSummary board
// replace, sessionState phase) landed while the GM-only lanes (battle-map
// spawn PUT, activeCreatureName POST) refused, leaving a ghost turn pointer
// and ZERO visible feedback. Shipped posture: visitor tabs keep SEEING the
// shared event and keep shared Skip/Reroll adjudication, but a combat Accept
// refuses fail-fast at the TOP of handleEventAccept — before acceptEvent()
// consumes anything — with a visible named refusal toast and exactly one
// event_accept_refused audit row. GM-origin Accept is byte-unchanged.
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';

// JSDOM PointerEvent polyfill (needed for React 19 onPointerLeave)
if (!globalThis.PointerEvent) {
    globalThis.PointerEvent = class PointerEvent extends MouseEvent {
        constructor(type, init = {}) {
            super(type, init);
            this.pointerId = init.pointerId || 0;
            this.pointerType = init.pointerType || 'mouse';
        }
    };
}

vi.mock('./TerrainLayer.jsx', () => ({ default: () => <g data-testid="terrain-layer" /> }));
vi.mock('./HexGridLayer.jsx', () => ({ default: () => <g data-testid="hex-grid-layer" /> }));
vi.mock('./HexMapToolbar.jsx', () => ({
    default: ({ setTool }) => <button data-testid="tool-travel" onClick={() => setTool('travel')}>Travel</button>,
}));
vi.mock('./POILayer.jsx', () => ({ default: () => <g data-testid="poi-layer" /> }));
vi.mock('./POIPanel.jsx', () => ({ default: () => <div data-testid="poi-panel" /> }));
vi.mock('./POIContextMenu.jsx', () => ({ default: () => <g data-testid="poi-context-menu" /> }));
vi.mock('./MarchingOrderPanel.jsx', () => ({ default: () => <div data-testid="marching-panel" /> }));
vi.mock('./PartyMarkerLayer.jsx', () => ({ default: () => <g data-testid="party-marker" /> }));
vi.mock('./RiverLayer.jsx', () => ({ default: () => <g data-testid="river-layer" /> }));
vi.mock('./RoadLayer.jsx', () => ({ default: () => <g data-testid="road-layer" /> }));
vi.mock('./WeatherOverlay.jsx', () => ({ default: () => <div data-testid="weather-overlay" /> }));
// Buttons mirror the real dialog's accept/skip/reroll dispatch targets.
vi.mock('./EventDialog.jsx', () => ({
    default: ({ event, onAccept, onSkip, onReroll }) => event && (
        <div data-testid="event-dialog">
            <button data-testid="event-accept" onClick={onAccept}>Accept</button>
            <button data-testid="event-skip" onClick={onSkip}>Skip</button>
            <button data-testid="event-reroll" onClick={onReroll}>Reroll</button>
        </div>
    ),
}));
vi.mock('./TravelPanel.jsx', () => ({
    default: ({ isTravelActive, onAdvance }) => (
        <div data-testid="travel-panel">
            {isTravelActive && <button data-testid="btn-advance" onClick={onAdvance}>Advance</button>}
        </div>
    ),
}));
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
    loadMapData: vi.fn(() => Promise.resolve({})),
    saveMapData: vi.fn(() => Promise.resolve({})),
    createMap: vi.fn(() => Promise.resolve({})),
    formatMapName: vi.fn((name) => name || ''),
    toKebabCase: vi.fn((name) => name || ''),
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
import * as mapsService from '../../services/maps/mapsService.js';
import { autoStartEncounterFromEvent } from '../../services/encounters/autoEncounterService.js';
import HexMap from './HexMap.jsx';
import { VISITOR_COMBAT_ACCEPT_REFUSAL } from '../../services/maps/travelSession.js';

const COMBAT_EVENT = {
    type: 'combat',
    title: 'Pack of Gnolls',
    description: 'Gnolls cut off the party\'s path.',
    terrain: 'plains',
    encounter: {
        monsters: [{ index: 'gnoll-pack-lord', name: 'Gnoll Pack Lord', qty: 4 }],
        difficultyLabel: 'Easy',
        totalXP: 176,
    },
};
const NPC_EVENT = { type: 'npc', title: 'Wandering Merchant', description: 'A merchant offers news.' };

function makeTravelMgmt(overrides = {}) {
    return {
        travelMode: 'paused', travelPace: 'normal',
        destination: { col: 4, row: 2 }, path: [{ col: 10, row: 5 }, { col: 4, row: 2 }], pathIndex: 0,
        accruedCost: 0, dailyBudget: 4, dayExhausted: false,
        lastMessage: '⚡ Pack of Gnolls', pendingEvent: null,
        eventFrequency: 'normal', rerollsRemaining: 3,
        currentPosition: { col: 10, row: 5 }, remainingSteps: [],
        paceInfo: { id: 'normal', name: 'Normal' },
        hexesRemaining: 1, horseback: false, forcedMarchHours: 0,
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

/**
 * Mounts HexMap as the given origin with a pending event. Returns the lane
 * spies the combat Accept chain would touch, so a refusal test can census
 * ZERO writes: acceptEvent (consumes travel-pendingEvent), the encounter
 * spawn hook (battle-map create/PUT lane), autoStartEncounterFromEvent
 * (combatSummary/sessionState/activeCreatureName chain) and addEntry (log).
 */
function renderHex({ isLocalhost, pendingEvent }) {
    const addEntry = vi.fn();
    const acceptEvent = vi.fn(() => pendingEvent);
    const skipEvent = vi.fn();
    const rerollEvent = vi.fn();
    const handleStartEncounter = vi.fn(async () => 'Travel Encounter Stage');
    const generateMonsterPlacements = vi.fn(() => [{ name: 'Gnoll Pack Lord' }]);
    const tm = makeTravelMgmt({ pendingEvent, acceptEvent, skipEvent, rerollEvent });
    useMapLoader.mockReturnValue({
        loading: false, setMapData: vi.fn(),
        gridSize: 30, setGridSize: vi.fn(),
        terrain: { '10,5': 'plains' }, setTerrain: vi.fn(),
        rivers: [], setRivers: vi.fn(),
        roads: [], setRoads: vi.fn(),
        pois: [], setPois: vi.fn(),
        marchingOrder: [], setMarchingOrder: vi.fn(),
        partyPosition: { col: 10, row: 5 }, setPartyPosition: vi.fn(),
        weather: { label: 'Clear', icon: 'sun' }, setWeather: vi.fn(),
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
    });
    useZoomPan.mockReturnValue({ svgWidth: 1039, svgHeight: 519, zoomIn: vi.fn(), zoomOut: vi.fn(), resetView: vi.fn(), clampPan: vi.fn((z, x, y) => ({ x, y })), centerView: vi.fn(() => ({ x: 0, y: 0 })), panning: false, handlePanStart: vi.fn(), handlePanMove: vi.fn(), handlePanEnd: vi.fn(), handleWheel: vi.fn() });
    useHexHover.mockReturnValue({ hoveredHex: null, setHoveredHex: vi.fn(), getHexFromEvent: vi.fn(), handleHexHover: vi.fn() });
    useTerrainPainting.mockReturnValue({ handleTerrainPointerDown: vi.fn(), handleTerrainPointerMove: vi.fn(), handleTerrainPointerUp: vi.fn() });
    usePoiManagement.mockReturnValue({ selectedPoiMenu: null, setSelectedPoiMenu: vi.fn(), showRename: null, setShowRename: vi.fn(), poiDragging: null, roadStartPoiId: null, setRoadStartPoiId: vi.fn(), handlePoiPointerDown: vi.fn(), handlePoiPointerMove: vi.fn(), handlePoiPointerUp: vi.fn(), handlePoiContextMenu: vi.fn(), handleTogglePoiVisibility: vi.fn(), handleDeletePoi: vi.fn(), handleRenamePoi: vi.fn(), handleLinkMap: vi.fn(), handleUnlinkMap: vi.fn(), handleRemoveRoads: vi.fn() });
    useEncounterGeneration.mockReturnValue({ generateMonsterPlacements, handleStartEncounter });
    useHexMapSSESync.mockReturnValue({ handleSSEEvent: vi.fn() });
    useMonstersData.mockReturnValue({ monsters: [], loading: false, error: null });
    useTravelManagement.mockReturnValue(tm);
    useLog.mockReturnValue({ logEntries: [], initialized: true, addEntry });
    render(<HexMap campaignName="test" mapName="test-map" isLocalhost={isLocalhost} />);
    fireEvent.click(screen.getByTestId('tool-travel'));
    return { tm, addEntry, acceptEvent, skipEvent, rerollEvent, handleStartEncounter, generateMonsterPlacements };
}

const rows = (addEntry) => addEntry.mock.calls.map(([e]) => e).filter((e) => e.type === 'travel');

describe('HexMap visitor combat-accept refusal', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('visitor Accept of a combat event performs ZERO writes and shows the named refusal', () => {
        const lanes = renderHex({ isLocalhost: false, pendingEvent: COMBAT_EVENT });
        fireEvent.click(screen.getByTestId('event-accept'));
        // The event is NOT consumed and nothing spawns/stages/starts:
        expect(lanes.acceptEvent).not.toHaveBeenCalled();
        expect(lanes.handleStartEncounter).not.toHaveBeenCalled();
        expect(lanes.generateMonsterPlacements).not.toHaveBeenCalled();
        expect(autoStartEncounterFromEvent).not.toHaveBeenCalled();
        expect(mapsService.createMap).not.toHaveBeenCalled();
        expect(mapsService.saveMapData).not.toHaveBeenCalled();
        // Visible named refusal on the shared travel-toast lane.
        expect(screen.getByText(VISITOR_COMBAT_ACCEPT_REFUSAL)).toBeInTheDocument();
        // Exactly ONE honest audit row — the refusal, never an event_accept.
        const travelRows = rows(lanes.addEntry);
        expect(travelRows).toHaveLength(1);
        expect(travelRows[0]).toMatchObject({
            type: 'travel',
            action: 'event_accept_refused',
            hex: { col: 10, row: 5 },
            terrain: 'plains',
            weather: 'Clear',
            eventType: 'combat',
            eventTitle: 'Pack of Gnolls',
            refusal: 'gm-only',
        });
        expect(travelRows[0].battleMap).toBeUndefined();
    });

    it('GM-origin Accept still runs the full combat chain unchanged', async () => {
        const lanes = renderHex({ isLocalhost: true, pendingEvent: COMBAT_EVENT });
        fireEvent.click(screen.getByTestId('event-accept'));
        expect(lanes.acceptEvent).toHaveBeenCalledTimes(1);
        expect(lanes.handleStartEncounter).toHaveBeenCalledWith(10, 5, [{ name: 'Gnoll Pack Lord' }], 'Pack of Gnolls');
        await vi.waitFor(() => expect(autoStartEncounterFromEvent).toHaveBeenCalledTimes(1));
        await vi.waitFor(() => {
            const row = rows(lanes.addEntry).find((r) => r.action === 'event_accept');
            expect(row).toBeTruthy();
            expect(row.battleMap).toBe('Travel Encounter Stage');
        });
        expect(rows(lanes.addEntry).some((r) => r.action === 'event_accept_refused')).toBe(false);
        expect(screen.queryByText(VISITOR_COMBAT_ACCEPT_REFUSAL)).not.toBeInTheDocument();
    });

    it('visitor Accept of a NON-combat event is unchanged (consumes + logs event_accept)', () => {
        const lanes = renderHex({ isLocalhost: false, pendingEvent: NPC_EVENT });
        fireEvent.click(screen.getByTestId('event-accept'));
        expect(lanes.acceptEvent).toHaveBeenCalledTimes(1);
        expect(lanes.handleStartEncounter).not.toHaveBeenCalled();
        const travelRows = rows(lanes.addEntry);
        expect(travelRows).toHaveLength(1);
        expect(travelRows[0]).toMatchObject({ action: 'event_accept', eventType: 'npc', eventTitle: 'Wandering Merchant' });
        expect(screen.queryByText(VISITOR_COMBAT_ACCEPT_REFUSAL)).not.toBeInTheDocument();
    });

    it('visitor Skip and Reroll stay shared adjudication', () => {
        const lanes = renderHex({ isLocalhost: false, pendingEvent: COMBAT_EVENT });
        fireEvent.click(screen.getByTestId('event-skip'));
        fireEvent.click(screen.getByTestId('event-reroll'));
        expect(lanes.skipEvent).toHaveBeenCalledTimes(1);
        expect(lanes.rerollEvent).toHaveBeenCalledTimes(1);
        expect(lanes.acceptEvent).not.toHaveBeenCalled();
        expect(rows(lanes.addEntry).map((r) => r.action)).toEqual(['event_skip', 'event_reroll']);
        expect(screen.queryByText(VISITOR_COMBAT_ACCEPT_REFUSAL)).not.toBeInTheDocument();
    });
});
