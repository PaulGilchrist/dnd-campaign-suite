// GM weather picker — HexMap container wiring (owner decision 2027-01-01).
// The sibling HexMap.travel-toggle-adoption.test.jsx owns the REAL toolbar +
// REAL useTravelToolSync at the CONTAINER seam for the travel face (visitor
// arm); this file owns the same real-toolbar seam for the WEATHER face (GM
// arm — isLocalhost, where the picker mounts). What ONLY this file pins:
//   • a picker selection writes through the EXISTING setWeather lane with the
//     ROLL-PARITY object — {condition, ...WEATHER_EFFECTS[condition]}, the
//     exact shape generateWeather produces (weatherService is deliberately
//     NOT mocked here: the real table IS the assertion);
//   • the pick is ADDITIVE to travel economics — it never rides the re-roll
//     die's changePace re-bake leg (the picker is a pure doc-field write;
//     the travel laws are untouched);
//   • the travel panel's GM re-roll die (R13) keeps working unchanged beside
//     the picker — same setWeather lane, same fresh-roll dispatch.
// Harness pattern: HexMap.travel-toggle-adoption.test.jsx (real toolbar, real
// useTravelToolSync, mocked loader/hooks) + the useDressMount mock (the dress
// lane is out of scope; its GM arm is not this file's contract).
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

// ── Mock child components ── (layers/panels inert EXCEPT the REAL
// HexMapToolbar — the picker mount IS the assertion; TravelPanel mirrors the
// real panel's self-gating + the R13 reroll die).
vi.mock('./TerrainLayer.jsx', () => ({ default: () => <g data-testid="terrain-layer" /> }));
vi.mock('./HexGridLayer.jsx', () => ({ default: () => <g data-testid="hex-grid-layer" /> }));
vi.mock('./POILayer.jsx', () => ({ default: () => <g data-testid="poi-layer" /> }));
vi.mock('./POIPanel.jsx', () => ({ default: () => <div data-testid="poi-panel" /> }));
vi.mock('./POIContextMenu.jsx', () => ({ default: () => <g data-testid="poi-context-menu" /> }));
vi.mock('./MarchingOrderPanel.jsx', () => ({ default: () => <div data-testid="marching-panel" /> }));
vi.mock('./PartyMarkerLayer.jsx', () => ({ default: () => <g data-testid="party-marker" /> }));
vi.mock('./RiverLayer.jsx', () => ({ default: () => <g data-testid="river-layer" /> }));
vi.mock('./RoadLayer.jsx', () => ({ default: () => <g data-testid="road-layer" /> }));
vi.mock('./TravelPathLayer.jsx', () => ({ default: () => <g data-testid="travel-path-layer" /> }));
vi.mock('./WeatherOverlay.jsx', () => ({ default: ({ weather }) =>
    weather ? <div data-testid="weather-overlay">{weather.condition}</div> : null }));
vi.mock('./EventDialog.jsx', () => ({ default: () => <div data-testid="event-dialog" /> }));
vi.mock('./TravelPanel.jsx', () => ({
    default: ({ isTravelActive, weather, onReRollWeather }) =>
        isTravelActive ? <div data-testid="travel-panel">
            {weather ? <>
                <span data-testid="panel-weather">{weather.label}</span>
                <button data-testid="btn-reroll-weather" onClick={onReRollWeather}>Reroll Weather</button>
            </> : null}
        </div> : null,
}));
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
// useTravelToolSync is deliberately NOT mocked (the sibling file's law).
// weatherService is deliberately NOT mocked — the REAL WEATHER_EFFECTS table
// is the roll-parity assertion.
vi.mock('./hooks/useMapLoader.js', () => ({ default: vi.fn() }));
vi.mock('./hooks/useZoomPan.js', () => ({ default: vi.fn() }));
vi.mock('./hooks/useHexHover.js', () => ({ default: vi.fn() }));
vi.mock('./hooks/useTerrainPainting.js', () => ({ default: vi.fn() }));
vi.mock('./hooks/usePoiManagement.js', () => ({ default: vi.fn() }));
vi.mock('./hooks/useEncounterGeneration.js', () => ({ default: vi.fn() }));
vi.mock('./hooks/useHexMapSSESync.js', () => ({ default: vi.fn() }));
vi.mock('../../hooks/management/useTravelManagement.js', () => ({ default: vi.fn() }));
vi.mock('../../hooks/ui/useMonstersData.js', () => ({ useMonstersData: vi.fn() }));
vi.mock('../../hooks/runtime/useLog.js', () => ({ default: vi.fn() }));
vi.mock('../../hooks/ui/useDressMount.js', () => ({
    useDressMount: () => ({ button: null, overlay: null }),
}));
vi.mock('../../services/maps/mapsService.js', () => ({
    loadMaps: vi.fn(() => Promise.resolve({ maps: [] })),
    loadMapData: vi.fn(() => Promise.resolve(null)),
    formatMapName: vi.fn((name) => name || ''),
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
import { WEATHER_EFFECTS } from '../../services/campaign/weatherService.js';
import HexMap from './HexMap.jsx';

const PARTY = { col: 10, row: 5 };
// Seeded GM weather (the panel-mounted fixtures) — a non-null weather keeps
// every lane clear of the first-travel auto-roll (hasPersistedWeather), so
// zero generateWeather noise before the leg under test.
const SEEDED = { condition: 'storm', label: 'Storm', icon: 'bolt', moveCostMod: 1.5, budgetMod: 0.75, encounterMod: 20, description: 'Thunderstorm — terrain costs +50%, daily budget -25%' };

function makeMapLoader(overrides = {}) {
    return {
        loading: false, setMapData: vi.fn(), mapData: null,
        gridSize: 30, setGridSize: vi.fn(),
        hexCols: 35, setHexCols: vi.fn(),
        terrain: {}, setTerrain: vi.fn(),
        rivers: [], setRivers: vi.fn(),
        roads: [], setRoads: vi.fn(),
        pois: [], setPois: vi.fn(),
        placedEncounters: [], setPlacedEncounters: vi.fn(),
        marchingOrder: [], setMarchingOrder: vi.fn(),
        partyPosition: PARTY, setPartyPosition: vi.fn(),
        weather: null, setWeather: vi.fn(),
        travelInit: null, setTravelInit: vi.fn(),
        setTravelStateRef: vi.fn(),
        journeyTrail: { visitedHexes: [], visitedPois: [] },
        appendJourneyTrail: vi.fn(),
        resetJourneyTrail: vi.fn(),
        adoptJourneyTrailFromDoc: vi.fn(),
        resumedTripRef: { current: false },
        zoom: 2, setZoom: vi.fn(),
        panX: 0, setPanX: vi.fn(),
        panY: 0, setPanY: vi.fn(),
        needsResetViewRef: { current: false },
        ...overrides,
    };
}

function makeTravelMgmt(overrides = {}) {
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
        setDestinationAndPath: vi.fn(), stepCostEntries: () => [],
        changePace: vi.fn(), advanceOneHex: vi.fn(() => ({ moved: false })),
        forceCamp: vi.fn(), forcedMarch: vi.fn(),
        acceptEvent: vi.fn(), skipEvent: vi.fn(), rerollEvent: vi.fn(),
        setEventFrequency: vi.fn(), setLastMessage: vi.fn(),
        ...overrides,
    };
}

/** Fresh every-prop-churn stubs (mirrors the sibling adoption harness). */
function setup(loaderOverrides = {}, tmOverrides = {}) {
    const loader = makeMapLoader(loaderOverrides);
    const tm = makeTravelMgmt(tmOverrides);
    useMapLoader.mockReturnValue(loader);
    useZoomPan.mockReturnValue({ svgWidth: 1039, svgHeight: 519, zoomIn: vi.fn(), zoomOut: vi.fn(), resetView: vi.fn(), clampPan: vi.fn((z, x, y) => ({ x, y })), centerView: vi.fn(() => ({ x: 0, y: 0 })), panning: false, handlePanStart: vi.fn(), handlePanMove: vi.fn(), handlePanEnd: vi.fn(), handleWheel: vi.fn() });
    useHexHover.mockReturnValue({ hoveredHex: null, setHoveredHex: vi.fn(), getHexFromEvent: vi.fn(), handleHexHover: vi.fn() });
    useTerrainPainting.mockReturnValue({ handleTerrainPointerDown: vi.fn(), handleTerrainPointerMove: vi.fn(), handleTerrainPointerUp: vi.fn() });
    usePoiManagement.mockReturnValue({ selectedPoiMenu: null, setSelectedPoiMenu: vi.fn(), showRename: null, setShowRename: null, setRename: vi.fn(), poiDragging: null, setPoiDragging: vi.fn(), roadStartPoiId: null, setRoadStartPoiId: vi.fn(), handlePoiPointerDown: vi.fn(), handlePoiPointerMove: vi.fn(), handlePoiPointerUp: vi.fn(), handlePoiContextMenu: vi.fn(), handleTogglePoiVisibility: vi.fn(), handleDeletePoi: vi.fn(), handleRenamePoi: vi.fn(), handleLinkMap: vi.fn(), handleUnlinkMap: vi.fn(), handleRemoveRoads: vi.fn() });
    useEncounterGeneration.mockReturnValue({ generateMonsterPlacements: vi.fn(), handleStartEncounter: vi.fn() });
    useHexMapSSESync.mockReturnValue({ handleSSEEvent: vi.fn() });
    useMonstersData.mockReturnValue({ monsters: [], loading: false, error: null });
    useTravelManagement.mockReturnValue(tm);
    useLog.mockReturnValue({ logEntries: [], initialized: true, addEntry: vi.fn() });
    return { loader, tm };
}

const pick = (condition) =>
    fireEvent.change(screen.getByTestId('hex-weather-picker'), { target: { value: condition } });

describe('HexMap weather picker wiring', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('a selection writes the ROLL-PARITY object through the existing setWeather lane', () => {
        const { loader } = setup();
        render(<HexMap campaignName="test" mapName="test-map" isLocalhost />);
        // Nothing rolls before the pick (travel inactive, no weather yet).
        expect(loader.setWeather).not.toHaveBeenCalled();

        pick('cloudy');
        // The write IS the roll's shape: condition + its authoritative row.
        expect(loader.setWeather).toHaveBeenCalledTimes(1);
        expect(loader.setWeather).toHaveBeenCalledWith({ condition: 'cloudy', ...WEATHER_EFFECTS.cloudy });
    });

    it('the pick is ADDITIVE to travel economics — never rides the re-roll die\'s changePace leg', () => {
        // Travel live (panel mounted, reroll die available) with persisted
        // weather — the picker must still be a PURE doc-field write.
        const { loader, tm } = setup(
            { weather: SEEDED, resumedTripRef: { current: true }, travelInit: { travelMode: 'traveling' } },
            { travelMode: 'traveling', isTravelActive: true },
        );
        render(<HexMap campaignName="test" mapName="test-map" isLocalhost />);
        expect(screen.getByTestId('travel-panel')).toBeInTheDocument();

        loader.setWeather.mockClear();
        tm.changePace.mockClear();
        pick('fog');
        expect(loader.setWeather).toHaveBeenCalledTimes(1);
        expect(loader.setWeather).toHaveBeenCalledWith({ condition: 'fog', ...WEATHER_EFFECTS.fog });
        // The die re-bakes the budget through changePace; the picker does NOT
        // (the travel laws are untouched — AC 5's face, pinned).
        expect(tm.changePace).not.toHaveBeenCalled();
    });

    it('the travel panel\'s GM re-roll die keeps working unchanged beside the picker', () => {
        const { loader, tm } = setup(
            { weather: SEEDED, resumedTripRef: { current: true }, travelInit: { travelMode: 'traveling' } },
            { travelMode: 'traveling', isTravelActive: true },
        );
        render(<HexMap campaignName="test" mapName="test-map" isLocalhost />);

        loader.setWeather.mockClear();
        tm.changePace.mockClear();
        fireEvent.click(screen.getByTestId('btn-reroll-weather'));
        // The die still rolls through generateWeather → setWeather (a REAL
        // random roll — the shape law holds: every row field, valid condition)
        // and still re-bakes the budget through changePace with the SAME row.
        expect(loader.setWeather).toHaveBeenCalledTimes(1);
        const rolled = loader.setWeather.mock.calls[0][0];
        expect(Object.keys(rolled).sort()).toEqual(
            ['budgetMod', 'condition', 'description', 'encounterMod', 'icon', 'label', 'moveCostMod'].sort(),
        );
        expect(Object.keys(WEATHER_EFFECTS)).toContain(rolled.condition);
        expect(rolled.label).toBe(WEATHER_EFFECTS[rolled.condition].label);
        expect(tm.changePace).toHaveBeenCalledWith('normal', rolled);
    });
});