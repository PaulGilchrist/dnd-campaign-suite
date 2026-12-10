// @maintained-by-ai 2026-12-06
// Generated wander-prose reaches the audit rows (owner ruling 2026-12-06,
// bug-travel-wander-event-roster-ignores-description): the hook now stores
// the roster-derived title on the event object, and HexMap's logTravel
// stamps `eventTitle` from `evt.title` — these pins flow a REAL
// buildCombatEventProse output (roster 4× Cockatrice under the seeded
// "Hill Giant" caption) through advance / accept / reroll / skip and pin
// that every travel row carries the GENERATED title, never the seed.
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
import HexMap from './HexMap.jsx';
// REAL prose builder — the expected row bytes are the same function the
// hook runs, so these pins close the producer→audit chain end to end.
import { buildCombatEventProse } from '../../services/campaign/travelEventProse.js';

const ROSTER = [{ name: 'Cockatrice', qty: 4, type: 'Monstrosity' }];
const PROSE = buildCombatEventProse('hills', ROSTER);
// The enhanced event exactly as useTravelManagement now stores it: seeded
// table prose REPLACED by the roster-derived prose, roster carried along.
const ENHANCED_EVENT = {
    type: 'combat',
    title: PROSE.title,
    description: PROSE.description,
    terrain: 'hills',
    encounter: {
        monsters: [{ index: 'cockatrice', name: 'Cockatrice', qty: 4 }],
        difficultyLabel: 'Easy',
        totalXP: 176,
    },
};

function makeTravelMgmt(overrides = {}) {
    return {
        travelMode: 'planning', travelPace: 'normal',
        destination: null, path: [{ col: 10, row: 5 }, { col: 11, row: 5 }], pathIndex: 0,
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

function renderHex({ tm, addEntry }) {
    useMapLoader.mockReturnValue({
        loading: false, setMapData: vi.fn(),
        gridSize: 30, setGridSize: vi.fn(),
        terrain: { '11,5': 'hills', '10,5': 'hills' }, setTerrain: vi.fn(),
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
    usePoiManagement.mockReturnValue({ selectedPoiMenu: null, setSelectedPoiMenu: vi.fn(), showRename: null, setShowRename: vi.fn(), poiDragging: null, roadStartPoiId: null, setRoadStartPoiId: vi.fn(), handlePoiPointerDown: vi.fn(), handlePoiPointerMove: vi.fn(), handlePoiPointerUp: vi.fn(), handlePoiContextMenu: vi.fn(), handleTogglePoiVisibility: vi.fn(), handleDeletePoi: vi.fn(), handleRenamePoi: vi.fn(), handleLinkMap: vi.fn(), handleUnlinkMap: vi.fn(), handleRemoveRoads: vi.fn(), handlePOIDrop: vi.fn() });
    useEncounterGeneration.mockReturnValue({
        generateMonsterPlacements: vi.fn(() => [{ name: 'Cockatrice' }]),
        handleStartEncounter: vi.fn(async () => 'Travel Encounter Stage'),
    });
    useHexMapSSESync.mockReturnValue({ handleSSEEvent: vi.fn() });
    useMonstersData.mockReturnValue({ monsters: [], loading: false, error: null });
    useTravelManagement.mockReturnValue(tm);
    useLog.mockReturnValue({ logEntries: [], initialized: true, addEntry });
    // GM origin: the combat-accept chain is now gated to localhost (visitor
    // refusal pinned in HexMap.visitor-event-accept.test.jsx).
    render(<HexMap campaignName="test" mapName="test-map" isLocalhost />);
    fireEvent.click(screen.getByTestId('tool-travel'));
}

const rows = (addEntry) => addEntry.mock.calls.map(([e]) => e).filter((e) => e.type === 'travel');

describe('HexMap travel rows carry the generated roster prose', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('advance_with_event rows the generated title, not the seeded hill-giant caption', () => {
        const addEntry = vi.fn();
        renderHex({
            addEntry,
            tm: makeTravelMgmt({
                advanceOneHex: vi.fn(() => ({ moved: true, event: ENHANCED_EVENT })),
            }),
        });
        fireEvent.click(screen.getByTestId('btn-advance'));
        const [row] = rows(addEntry);
        expect(row.action).toBe('advance_with_event');
        expect(row.eventTitle).toBe('Pack of Cockatrices');
        expect(row.eventType).toBe('combat');
        expect(row.terrain).toBe('hills');
        expect(row.eventTitle).not.toMatch(/hill giant/i);
    });

    it('event_accept rows the generated title on the combat spawn chain', async () => {
        const addEntry = vi.fn();
        renderHex({
            addEntry,
            tm: makeTravelMgmt({
                pendingEvent: ENHANCED_EVENT,
                acceptEvent: vi.fn(() => ENHANCED_EVENT),
            }),
        });
        fireEvent.click(screen.getByTestId('event-accept'));
        await vi.waitFor(() => expect(rows(addEntry).some((r) => r.action === 'event_accept')).toBe(true));
        const row = rows(addEntry).find((r) => r.action === 'event_accept');
        expect(row.eventTitle).toBe('Pack of Cockatrices');
        expect(row.battleMap).toBe('Travel Encounter Stage');
        expect(row.eventTitle).not.toMatch(/hill giant/i);
    });

    it('event_reroll and event_skip rows the title of the generated event they retire', () => {
        const addEntry = vi.fn();
        renderHex({
            addEntry,
            tm: makeTravelMgmt({ pendingEvent: ENHANCED_EVENT }),
        });
        fireEvent.click(screen.getByTestId('event-reroll'));
        fireEvent.click(screen.getByTestId('event-skip'));
        const [reroll, skip] = rows(addEntry);
        expect(reroll.action).toBe('event_reroll');
        expect(reroll.eventTitle).toBe('Pack of Cockatrices');
        expect(skip.action).toBe('event_skip');
        expect(skip.eventTitle).toBe('Pack of Cockatrices');
    });
});
