// HexMap × the camp night watch's GM provocation door (owner ask 2027-01-02):
// the party marker's travel menu carries the GM-only "Provoke Camp Encounter"
// item — the press dispatches through useTravelChallengeControls to the lanes
// hook's provokeCampEncounter (frequency bypassed) and mints the canonical
// event_provoke audit row; the lane's refusal/decline faces toast honestly and
// mint NO row. The component-level GM gate (visitor face = 2 items) is pinned
// by PartyMarkerLayer.test.jsx; the camp_encounter ambush row from the hook's
// forceCamp return is pinned by HexMap.additional.test.jsx. Mount/mock style
// mirrors HexMap.travel-challenge.test.jsx — the CONTROLS hook runs REAL
// against a mocked travelMgmt + addEntry.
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
vi.mock('./EventDialog.jsx', () => ({ default: () => null }));
// The travel panel mock exposes the plain Camp door; the camp night watch's GM
// force door rides the CHALLENGE modal (owner clarification 2027-01-02: "the
// modal that appears AFTER they click camp" — the camp modal), which is the
// REAL TravelChallengeModal in this file (not mocked).
vi.mock('./TravelPanel.jsx', () => ({
    default: ({ isTravelActive, onProvokeEvent, onForceCamp }) => (
        <div data-testid="travel-panel">
            {isTravelActive && typeof onProvokeEvent === 'function' && (
                <button data-testid="btn-provoke" onClick={onProvokeEvent}>Provoke</button>
            )}
            {isTravelActive && typeof onForceCamp === 'function' && (
                <button data-testid="btn-camp" onClick={onForceCamp}>Camp</button>
            )}
        </div>
    ),
}));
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
vi.mock('../../services/dice/diceRoller.js', () => ({ rollD20: vi.fn(() => 15) }));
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
import HexMap from './HexMap.jsx';

const NIGHT_EVENT = {
    type: 'combat', id: 'plains-combat-wolves',
    title: 'Wolves at Camp', description: 'Eyes in the dark.',
};

function makeTravelMgmt(overrides = {}) {
    return {
        travelMode: 'traveling', travelPace: 'normal',
        destination: null,
        accruedCost: 0, dailyBudget: 4, dayExhausted: false,
        lastMessage: null, pendingEvent: null,
        eventFrequency: 'normal', rerollsRemaining: 3,
        currentPosition: { col: 10, row: 5 },
        paceInfo: { id: 'normal', name: 'Normal' },
        horseback: false, boat: false, forcedMarchHours: 0,
        partyHasMaxExhaustion: false,
        isTravelActive: true,
        travelRoute: null,
        activeChallenge: null,
        eventsUsed: [],
        eventModShift: null,
        rollChallengeApproach: vi.fn(() => ({ refused: 'no' })),
        resolveChallenge: vi.fn(() => null),
        forceCampNightWatch: vi.fn(() => true),
        provokeEvent: vi.fn(() => null),
        startPlanning: vi.fn(), cancelTravel: vi.fn(),
        setDestination: vi.fn(), setHorseback: vi.fn(), setBoat: vi.fn(), stepCostEntries: () => [],
        changePace: vi.fn(), stepToHex: vi.fn(() => ({ moved: false })),
        commitRoute: vi.fn(() => true),
        rollRouteKnowledge: vi.fn(() => null),
        forceCamp: vi.fn(), forcedMarch: vi.fn(),
        acceptEvent: vi.fn(), skipEvent: vi.fn(), rerollEvent: vi.fn(),
        setEventFrequency: vi.fn(), setLastMessage: vi.fn(),
        ...overrides,
    };
}

function renderHex({ tm, isLocalhost = true }) {
    const addEntry = vi.fn();
    useMapLoader.mockReturnValue({
        loading: false, setMapData: vi.fn(),
        gridSize: 30, setGridSize: vi.fn(),
        hexCols: 26, setHexCols: vi.fn(),
        terrain: { '10,5': 'plains' }, setTerrain: vi.fn(),
        rivers: [], setRivers: vi.fn(),
        roads: [], setRoads: vi.fn(),
        pois: [], setPois: vi.fn(),
        marchingOrder: [], setMarchingOrder: vi.fn(),
        partyPosition: { col: 10, row: 5 }, setPartyPosition: vi.fn(),
        weather: { label: 'Clear', icon: 'sun' }, setWeather: vi.fn(),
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
    });
    useZoomPan.mockReturnValue({ svgWidth: 1039, svgHeight: 519, zoomIn: vi.fn(), zoomOut: vi.fn(), resetView: vi.fn(), clampPan: vi.fn((z, x, y) => ({ x, y })), centerView: vi.fn(() => ({ x: 0, y: 0 })), panning: false, handlePanStart: vi.fn(), handlePanMove: vi.fn(), handlePanEnd: vi.fn(), handleWheel: vi.fn() });
    useHexHover.mockReturnValue({ hoveredHex: null, setHoveredHex: vi.fn(), getHexFromEvent: vi.fn(), handleHexHover: vi.fn() });
    useTerrainPainting.mockReturnValue({ handleTerrainPointerDown: vi.fn(), handleTerrainPointerMove: vi.fn(), handleTerrainPointerUp: vi.fn() });
    usePoiManagement.mockReturnValue({ selectedPoiMenu: null, setSelectedPoiMenu: vi.fn(), showRename: null, setShowRename: vi.fn(), poiDragging: null, roadStartPoiId: null, setRoadStartPoiId: vi.fn(), handlePoiPointerDown: vi.fn(), handlePoiPointerMove: vi.fn(), handlePoiPointerUp: vi.fn(), handlePoiContextMenu: vi.fn(), handleTogglePoiVisibility: vi.fn(), handleDeletePoi: vi.fn(), handleRenamePoi: vi.fn(), handleLinkMap: vi.fn(), handleUnlinkMap: vi.fn(), handleRemoveRoads: vi.fn() });
    useEncounterGeneration.mockReturnValue({ generateMonsterPlacements: vi.fn(() => []), handleStartEncounter: vi.fn(async () => null) });
    useHexMapSSESync.mockReturnValue({ handleSSEEvent: vi.fn() });
    useMonstersData.mockReturnValue({ monsters: [], loading: false, error: null });
    useTravelManagement.mockReturnValue(tm);
    useLog.mockReturnValue({ logEntries: [], initialized: true, addEntry });
    render(<HexMap campaignName="test" mapName="test-map" isLocalhost={isLocalhost} characters={[{ name: 'Thorn' }]} localCharacterName="Thorn" />);
    return { tm, addEntry };
}

const travelRows = (addEntry) => addEntry.mock.calls.map(([e]) => e).filter((e) => e.type === 'travel');

const CAMP_CHALLENGE = {
    type: 'challenge', id: 'wilderness-forage', title: 'Forage for the Party',
    description: 'The packs are empty.', kind: 'hazard', terrain: 'plains', source: 'camp',
    nightWatch: true, nightForce: false,
    approaches: [], successesNeeded: 1, failuresAllowed: 1, successes: 0, failures: 0,
    attempts: [], outcome: null, grantedSuccess: false,
    onSuccess: { effects: [] }, onPartial: { effects: [] }, onFail: { effects: [] },
};

describe('HexMap × the camp night watch wiring', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('the plain camp press mints the camp row alone when the watch declines', () => {
        const forceCamp = vi.fn(() => null);
        const tm = makeTravelMgmt({ forceCamp });
        const { addEntry } = renderHex({ tm });

        fireEvent.click(screen.getByTestId('btn-camp'));
        expect(forceCamp).toHaveBeenCalledTimes(1);
        expect(travelRows(addEntry).map((r) => r.action)).toEqual(['camp']);
    });

    it('an immediate night-watch fire rides the camp row\'s ambush twin', () => {
        const forceCamp = vi.fn(() => NIGHT_EVENT);
        const tm = makeTravelMgmt({ forceCamp });
        const { addEntry } = renderHex({ tm });

        fireEvent.click(screen.getByTestId('btn-camp'));
        const rows = travelRows(addEntry);
        expect(rows.map((r) => r.action)).toEqual(['camp', 'camp_encounter']);
        expect(rows[1]).toMatchObject({ eventType: 'combat', eventTitle: 'Wolves at Camp' });
        expect(rows[1].eventDescription).toBe('Eyes in the dark.');
    });

    // The GM's force door rides the CAMP modal (owner clarification 2027-01-02:
    // "the modal that appears AFTER they click camp") — the camp's owed
    // instance shows the row; the press arms the beat on the shared key; the
    // encounter fires, forced, when the foraging adjudication lands.
    it('the camp modal carries the GM force row on the owed camp instance; the press arms the beat', () => {
        const forceCampNightWatch = vi.fn(() => true);
        const tm = makeTravelMgmt({ activeChallenge: CAMP_CHALLENGE, forceCampNightWatch });
        renderHex({ tm });

        fireEvent.click(screen.getByTestId('travel-challenge-force-night'));
        expect(forceCampNightWatch).toHaveBeenCalledTimes(1);
    });

    it('the armed face is a statement, not a button', () => {
        const armed = { ...CAMP_CHALLENGE, nightForce: true };
        renderHex({ tm: makeTravelMgmt({ activeChallenge: armed }) });
        expect(screen.getByTestId('travel-challenge-nightwatch-forced')).toBeInTheDocument();
        expect(screen.queryByTestId('travel-challenge-force-night')).not.toBeInTheDocument();
    });

    it('the row never rides a non-camp instance', () => {
        // A wander challenge (the shared modal's usual face) carries no row.
        renderHex({ tm: makeTravelMgmt({ activeChallenge: { ...CAMP_CHALLENGE, source: 'wander', nightWatch: false } }) });
        expect(screen.queryByTestId('travel-challenge-nightwatch')).not.toBeInTheDocument();
        expect(screen.queryByTestId('travel-challenge-force-night')).not.toBeInTheDocument();
    });

    it('a visitor face never renders the force row', () => {
        renderHex({ tm: makeTravelMgmt({ activeChallenge: CAMP_CHALLENGE }), isLocalhost: false });
        expect(screen.queryByTestId('travel-challenge-force-night')).not.toBeInTheDocument();
        expect(screen.queryByTestId('travel-challenge-nightwatch')).not.toBeInTheDocument();
    });

    it('a force press the lane refuses toasts honestly and mints no row', () => {
        const forceCampNightWatch = vi.fn(() => false);
        const tm = makeTravelMgmt({ activeChallenge: CAMP_CHALLENGE, forceCampNightWatch });
        const { addEntry } = renderHex({ tm });

        fireEvent.click(screen.getByTestId('travel-challenge-force-night'));
        expect(screen.getByText('The camp night watch has no owed beat to force.')).toBeInTheDocument();
        expect(travelRows(addEntry)).toHaveLength(0);
    });

    // The owed beat behind the enforced foraging (owner clarification
    // 2027-01-02): the encounter is a camp-night beat that fires AFTER the
    // foraging — the resolve lane's nightEncounter leg mints the ambush row
    // here (the camp row is the day refresh + the foraging beat).
    it('the owed beat fires at the foraging adjudication and mints its ambush row', () => {
        const resolveChallenge = vi.fn(() => ({
            instance: CAMP_CHALLENGE, outcome: 'success', effects: [],
            effectsSummary: 'no cost', nightEncounter: NIGHT_EVENT,
        }));
        const tm = makeTravelMgmt({ activeChallenge: CAMP_CHALLENGE, resolveChallenge });
        const { addEntry } = renderHex({ tm });

        fireEvent.click(screen.getByTestId('travel-challenge-resolve-success'));
        const rows = travelRows(addEntry);
        expect(rows.map((r) => r.action)).toEqual(['challenge_resolved', 'camp_encounter']);
        expect(rows[1]).toMatchObject({ eventType: 'combat', eventTitle: 'Wolves at Camp' });
    });

    it('a resolve WITHOUT the owed beat mints no camp_encounter row', () => {
        const resolveChallenge = vi.fn(() => ({
            instance: CAMP_CHALLENGE, outcome: 'success', effects: [],
            effectsSummary: 'no cost', nightEncounter: null,
        }));
        const tm = makeTravelMgmt({ activeChallenge: CAMP_CHALLENGE, resolveChallenge });
        const { addEntry } = renderHex({ tm });

        fireEvent.click(screen.getByTestId('travel-challenge-resolve-success'));
        expect(travelRows(addEntry).map((r) => r.action)).toEqual(['challenge_resolved']);
    });
});
