// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 08:28:40
/*
 * HexMap — extreme-weather audit row + stale-prompt clear (bug 2026-10-27-G).
 *
 * Live defects:
 * 1. the travel/extreme_weather log row carried hex:null/terrain:null even
 *    though the party stands on a hex — the row that SPECIFICALLY logs the
 *    blocked state lost its location context;
 * 2. after a manual .travel-weather-reroll unblocked travel (budget re-
 *    derived, steps live) the panel header STILL read "Extreme … makes
 *    travel impossible. Camp and wait it out." — nothing cleared the prompt
 *    until some other message write happened.
 *
 * Pinned contract (this lane only):
 * - a blocked step under blocking weather (moveCostMod === null) logs an
 *   extreme_weather row carrying the party's hex + terrain and the weather
 *   label/icon — the row is REASON-GATED (owner ruling 2026-12-27): it mints
 *   ONLY when stepToHex's result carries reason 'extreme_weather';
 * - a manual re-roll whose PREVIOUS weather blocked travel and whose NEW roll
 *   travels again clears lastMessage; re-rolls that do not lift a block
 *   (still extreme, or no block existed) leave lastMessage untouched;
 * - re-rolls while travel is inactive write nothing.
 *
 * Lane map: the pos/terrain derivation twins (plains fallback, currentPosition
 * priority, null honesty) and the blocked-step silence branch are pinned for
 * the day_exhausted twin by HexMap.travel.test.jsx's parameterized step
 * table (shared hexTerrainAt seam, HexMap.jsx); reroll dispatch + terrain-keyed
 * roll by HexMap.additional.test.jsx; changePace/budget re-derivation on the
 * fresh roll by HexMap.weather-mount.test.jsx; prompt copy by
 * useTravelManagement.extreme-weather-copy.test.js; panel affordance by
 * TravelPanel.extreme-weather-camp.test.jsx.
 */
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

// ── Mock child components (travel-test rig); the panel mock exposes ONLY the
// weather re-roll affordance this lane clicks.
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
vi.mock('./EventDialog.jsx', () => ({ default: () => <div data-testid="event-dialog" /> }));
vi.mock('./TravelPanel.jsx', () => ({
    default: ({ onReRollWeather }) =>
        <div data-testid="travel-panel">
            {/* Re-roll ungated in the mock: HexMap's own isTravelActive guard
                inside handleReRollWeather is what the inactive test pins. */}
            <button data-testid="btn-reroll" onClick={onReRollWeather}>Re-roll</button>
        </div>,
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
// Default NEW roll travels (CLEAR); beforeEach re-arms it per test and the
// not-lifted cases retarget it to prove the prompt is left alone. (The
// factory's arrow closes over CLEAR and only dereferences it at call time —
// the same idiom as HexMap.weather-mount.test.jsx.)
vi.mock('../../services/campaign/weatherService.js', () => ({
    generateWeather: vi.fn(() => CLEAR),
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
import { generateWeather } from '../../services/campaign/weatherService.js';
import HexMap from './HexMap.jsx';

const PARTY = { col: 15, row: 8 };

// weatherService.js production "extreme" row (label/icon verbatim).
const EXTREME = { condition: 'extreme', label: 'Extreme', icon: 'triangle-exclamation', moveCostMod: null, budgetMod: 0, encounterMod: 30 };
// A non-blocking wet roll — previous weather that never blocked.
const RAIN = { condition: 'rain', label: 'Rain', icon: 'cloud-rain', moveCostMod: 1.25, budgetMod: 1 };
// A travel-able roll (moveCostMod 1) — the NEW roll that LIFTS a block. Also
// the per-test default: beforeEach re-arms it so no test ever inherits a
// previous case's retargeted roll (clearAllMocks keeps mockReturnValue).
const CLEAR = { condition: 'clear', label: 'Clear', icon: 'sun', moveCostMod: 1, budgetMod: 1, encounterMod: 0, description: 'Clear skies' };

function makeMapLoader(overrides = {}) {
    return {
        loading: false, setMapData: vi.fn(),
        gridSize: 30, setGridSize: vi.fn(),
        terrain: {}, setTerrain: vi.fn(),
        rivers: [], setRivers: vi.fn(),
        roads: [], setRoads: vi.fn(),
        pois: [], setPois: vi.fn(),
        marchingOrder: [], setMarchingOrder: vi.fn(),
        partyPosition: null, setPartyPosition: vi.fn(),
        weather: null, setWeather: vi.fn(),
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
}

function makeTravelMgmt(overrides = {}) {
    return {
        travelMode: 'planning', travelPace: 'normal',
        destination: null,
        accruedCost: 0, dailyBudget: 0, dayExhausted: false,
        lastMessage: null, pendingEvent: null,
        eventFrequency: 'normal', rerollsRemaining: 3,
        currentPosition: null,
        paceInfo: { id: 'normal', name: 'Normal' },
        horseback: false, boat: false, forcedMarchHours: 0,
        partyHasMaxExhaustion: false,
        isTravelActive: true,
        startPlanning: vi.fn(), cancelTravel: vi.fn(),
        setDestination: vi.fn(), setHorseback: vi.fn(), setBoat: vi.fn(), stepCostEntries: () => [],
        changePace: vi.fn(), stepToHex: vi.fn(() => ({ moved: false })),
        forceCamp: vi.fn(), forcedMarch: vi.fn(),
        acceptEvent: vi.fn(), skipEvent: vi.fn(), rerollEvent: vi.fn(),
        setEventFrequency: vi.fn(), setLastMessage: vi.fn(),
        ...overrides,
    };
}

function setupDefaultMocks() {
    useZoomPan.mockReturnValue({ svgWidth: 1039, svgHeight: 519, zoomIn: vi.fn(), zoomOut: vi.fn(), resetView: vi.fn(), clampPan: vi.fn((z, x, y) => ({ x, y })), centerView: vi.fn(() => ({ x: 0, y: 0 })), panning: false, handlePanStart: vi.fn(), handlePanMove: vi.fn(), handlePanEnd: vi.fn(), handleWheel: vi.fn() });
    useHexHover.mockReturnValue({ hoveredHex: null, setHoveredHex: vi.fn(), getHexFromEvent: vi.fn(), handleHexHover: vi.fn() });
    useTerrainPainting.mockReturnValue({ handleTerrainPointerDown: vi.fn(), handleTerrainPointerMove: vi.fn(), handleTerrainPointerUp: vi.fn() });
    usePoiManagement.mockReturnValue({ selectedPoiMenu: null, setSelectedPoiMenu: vi.fn(), showRename: null, setShowRename: vi.fn(), poiDragging: null, roadStartPoiId: null, setRoadStartPoiId: vi.fn(), handlePoiPointerDown: vi.fn(), handlePoiPointerMove: vi.fn(), handlePoiPointerUp: vi.fn(), handlePoiContextMenu: vi.fn(), handleTogglePoiVisibility: vi.fn(), handleDeletePoi: vi.fn(), handleRenamePoi: vi.fn(), handleLinkMap: vi.fn(), handleUnlinkMap: vi.fn(), handleRemoveRoads: vi.fn() });
    useEncounterGeneration.mockReturnValue({ generateMonsterPlacements: vi.fn(), handleStartEncounter: vi.fn() });
    useHexMapSSESync.mockReturnValue({ handleSSEEvent: vi.fn() });
    useMonstersData.mockReturnValue({ monsters: [], loading: false, error: null });
}

/**
 * Renders with an active travel session, the travel tool armed and the step
 * click resolving to an EAST neighbour of PARTY ({col:16,row:8} — adjacent to
 * {col:15,row:8}). Returns `{ tm, addEntry }`.
 */
function renderActive({ tmOverrides = {}, mapOverrides = {} } = {}) {
    const tm = makeTravelMgmt(tmOverrides);
    useTravelManagement.mockReturnValue(tm);
    useMapLoader.mockReturnValue(makeMapLoader(mapOverrides));
    useHexHover.mockReturnValue({ hoveredHex: null, setHoveredHex: vi.fn(), getHexFromEvent: vi.fn(() => ({ col: 16, row: 8 })), handleHexHover: vi.fn() });
    const addEntry = vi.fn();
    useLog.mockReturnValue({ logEntries: [], initialized: true, addEntry });
    render(<HexMap campaignName="test" mapName="test-map" />);
    fireEvent.click(screen.getByTestId('tool-travel'));
    return { tm, addEntry };
}

describe('HexMap — extreme-weather audit row + stale-prompt clear', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        setupDefaultMocks();
        // clearAllMocks does NOT drop a prior case's mockReturnValue, so the
        // travel-able default is re-armed here — every test starts from the
        // same roll regardless of declaration order.
        generateWeather.mockReturnValue(CLEAR);
    });

    describe('extreme_weather log row', () => {
        // The pos/terrain derivation branches this row shares with its
        // day_exhausted twin (plains fallback, currentPosition priority, null
        // honesty) are pinned in HexMap.travel.test.jsx's step table — the
        // unique bytes here are the extreme_weather reason gate + label/icon.
        it('logs the blocked step as an extreme_weather row with the party hex and terrain', () => {
            const { addEntry } = renderActive({
                tmOverrides: { stepToHex: vi.fn(() => ({ moved: false, reason: 'extreme_weather' })) },
                mapOverrides: { partyPosition: PARTY, terrain: { '15,8': 'mountains' }, weather: EXTREME },
            });
            fireEvent.click(screen.getByTestId('hex-svg'));
            expect(addEntry).toHaveBeenCalledWith({
                type: 'travel', action: 'extreme_weather',
                hex: { col: 15, row: 8 }, terrain: 'mountains',
                weather: 'Extreme', weatherIcon: 'triangle-exclamation',
                eventType: null, eventTitle: null,
            });
        });
    });

    describe('manual weather re-roll clears the stale prompt', () => {
        // changePace/budget re-derivation on the fresh roll is pinned
        // end-to-end by HexMap.weather-mount.test.jsx; only the prompt-clear
        // decision (HexMap.jsx handleReRollWeather) is asserted here.
        it('clears lastMessage when a blocking roll re-rolls into travel-able weather', () => {
            const { tm } = renderActive({
                mapOverrides: { partyPosition: PARTY, weather: EXTREME },
            });
            fireEvent.click(screen.getByTestId('btn-reroll'));
            expect(tm.setLastMessage).toHaveBeenCalledTimes(1);
            expect(tm.setLastMessage).toHaveBeenCalledWith(null);
        });

        it.each([
            { label: 'the re-roll is STILL blocking', previousWeather: EXTREME, roll: EXTREME },
            { label: 'no block existed before the re-roll', previousWeather: RAIN, roll: CLEAR },
        ])('leaves the prompt alone when $label', ({ previousWeather, roll }) => {
            generateWeather.mockReturnValue(roll);
            const { tm } = renderActive({
                mapOverrides: { partyPosition: PARTY, weather: previousWeather },
            });
            fireEvent.click(screen.getByTestId('btn-reroll'));
            // The re-roll itself ran (pace re-derived from the new roll, which
            // handleGenerateWeather hands through untransformed) — only the
            // prompt write is withheld.
            expect(tm.changePace).toHaveBeenCalledWith('normal', roll);
            expect(tm.setLastMessage).not.toHaveBeenCalled();
        });

        // The weather roll itself still runs (setWeather) even inactive — the
        // real panel is unmounted when inactive, so this guard is defense in
        // depth for the TRAVEL-MANAGEMENT writes only.
        it('leaves travel management untouched while travel is inactive even off a blocking roll', () => {
            const { tm } = renderActive({
                tmOverrides: { isTravelActive: false },
                mapOverrides: { partyPosition: PARTY, weather: EXTREME },
            });
            fireEvent.click(screen.getByTestId('btn-reroll'));
            expect(tm.changePace).not.toHaveBeenCalled();
            expect(tm.setLastMessage).not.toHaveBeenCalled();
        });
    });
});