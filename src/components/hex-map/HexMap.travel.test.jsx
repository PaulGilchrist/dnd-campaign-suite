// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// HexMap travel lane — travel-tool destination selection (arm → click payload, every guard,
// right-click), the own-hex hint flag lifecycle (mount-side only), and the advance seam:
// exact log bytes (advance / advance_with_event / arrived / day_exhausted / silence, incl.
// precedence) plus the journey-trail append riding the same press (map-campaign-weave §4 —
// entered hex, the arrival hex included ("arrival IS a moved press") + any POI standing
// on it; no other file asserts the seam's append).
// Base container wiring lives in HexMap.test.jsx (#793); camp / forced-march / weather-reroll /
// event accept-skip-reroll live in HexMap.additional.test.jsx (#792); the extreme_weather row's
// hex/terrain content is owned by HexMap.extreme-weather.test.jsx; the arrival toast by
// HexMap.arrival-toast.test.jsx — none re-tested here.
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

// ── Mock child components — trimmed to this lane's consumers: only the travel
// toolbar button (tool arming) and the Advanced travel-panel button are interactive here.
vi.mock('./TerrainLayer.jsx', () => ({ default: () => <g data-testid="terrain-layer" /> }));
vi.mock('./HexGridLayer.jsx', () => ({ default: () => <g data-testid="hex-grid-layer" /> }));
// Second (non-travel) button exercises tool DEACTIVATION — a leg of the hint lifecycle.
vi.mock('./HexMapToolbar.jsx', () => ({
    default: ({ setTool }) => (
        <>
            <button data-testid="tool-travel" onClick={() => setTool('travel')}>Travel</button>
            <button data-testid="tool-pan" onClick={() => setTool('pan')}>Pan</button>
        </>
    ),
}));
vi.mock('./POILayer.jsx', () => ({ default: () => <g data-testid="poi-layer" /> }));
vi.mock('./POIPanel.jsx', () => ({ default: () => <div data-testid="poi-panel" /> }));
vi.mock('./POIContextMenu.jsx', () => ({ default: () => <g data-testid="poi-context-menu" /> }));
vi.mock('./MarchingOrderPanel.jsx', () => ({ default: () => <div data-testid="marching-panel" /> }));
vi.mock('./PartyMarkerLayer.jsx', () => ({ default: () => <g data-testid="party-marker" /> }));
vi.mock('./RiverLayer.jsx', () => ({ default: () => <g data-testid="river-layer" /> }));
vi.mock('./RoadLayer.jsx', () => ({ default: () => <g data-testid="road-layer" /> }));
vi.mock('./WeatherOverlay.jsx', () => ({ default: () => <div data-testid="weather-overlay" /> }));
// EventDialog / camp-command buttons inside TravelPanel are owned by HexMap.additional.test.jsx (#792).
vi.mock('./EventDialog.jsx', () => ({ default: () => <div data-testid="event-dialog" /> }));
vi.mock('./TravelPanel.jsx', () => ({
    default: ({ isTravelActive, onAdvance, onCancel, showOwnHexHint }) =>
        <div data-testid="travel-panel">
            {isTravelActive && <button data-testid="btn-advance" onClick={onAdvance}>Advance</button>}
            {isTravelActive && <button data-testid="btn-cancel" onClick={onCancel}>Cancel</button>}
            {/* Hint marker keys off the FLAG alone (real panel also self-gates on
                isTravelActive) so tests can observe HexMap's flag lifecycle directly. */}
            {showOwnHexHint ? <span data-testid="own-hex-hint">Select a hex away from the party to set your destination</span> : null}
        </div>,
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
// Shared SSE connection — mock keeps the container off the network; the wiring byte itself
// is pinned by the base lane (HexMap.test.jsx #793), not re-pinned here.
vi.mock('../common/Subscriber.jsx', () => ({ default: () => <div data-testid="subscriber" /> }));

// ── Mock hooks and services ──
vi.mock('./hooks/useMapLoader.js', () => ({ default: vi.fn() }));
vi.mock('./hooks/useZoomPan.js', () => ({ default: vi.fn() }));
vi.mock('./hooks/useHexHover.js', () => ({ default: vi.fn() }));
vi.mock('./hooks/useTerrainPainting.js', () => ({ default: vi.fn() }));
vi.mock('./hooks/usePoiManagement.js', () => ({ default: vi.fn() }));
// Real useTravelToolSync flips the tool via effects — no-op keeps tool arming deterministic.
vi.mock('./hooks/useTravelToolSync.js', () => ({ default: vi.fn() }));
vi.mock('./hooks/useEncounterGeneration.js', () => ({ default: vi.fn() }));
vi.mock('./hooks/useHexMapSSESync.js', () => ({ default: vi.fn() }));
vi.mock('../../hooks/management/useTravelManagement.js', () => ({ default: vi.fn() }));
// Journey route choices (travel-route-choices plan): the REAL
// useTravelRoutePlanning hook runs here with the campaign-meta gate mocked
// OFF, pinning this suite's lane — "Off = destination click commits the
// single A* path exactly as today" (the plan's own contract). The feature-ON
// branching (GM picker / single-corridor auto-commit / visitor refusal) is
// unit-owned by hooks/useTravelRoutePlanning.test.js.
vi.mock('../../hooks/management/useJourneyChoices.js', () => ({
    default: () => ({ journeyChoices: false, saveJourneyChoices: vi.fn() }),
}));
vi.mock('../../hooks/ui/useMonstersData.js', () => ({ useMonstersData: vi.fn() }));
vi.mock('../../hooks/runtime/useLog.js', () => ({ default: vi.fn() }));
// Only the mapsService calls HexMap.jsx makes at render time (formatMapName in the header);
// loadMaps/loadMapData keep the mount effects from hitting the network.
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
import { hexColsForSquare } from '../../config/outdoorConfig.js';

function makeMapLoader(overrides = {}) {
    const merged = {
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
    return { ...merged, hexCols: hexColsForSquare(merged.gridSize), setHexCols: vi.fn() };
}

function makeHexHover(overrides = {}) {
    return {
        hoveredHex: null, setHoveredHex: vi.fn(),
        getHexFromEvent: vi.fn(), handleHexHover: vi.fn(),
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
        setDestinationAndPath: vi.fn(), toggleHorseback: vi.fn(),
        changePace: vi.fn(), advanceOneHex: vi.fn(() => ({ moved: false })),
        forceCamp: vi.fn(), forcedMarch: vi.fn(),
        acceptEvent: vi.fn(), skipEvent: vi.fn(), rerollEvent: vi.fn(),
        setEventFrequency: vi.fn(), setLastMessage: vi.fn(),
        ...overrides,
    };
}

function setupDefaultMocks() {
    useMapLoader.mockReturnValue(makeMapLoader());
    useZoomPan.mockReturnValue({ svgWidth: 1039, svgHeight: 519, zoomIn: vi.fn(), zoomOut: vi.fn(), resetView: vi.fn(), clampPan: vi.fn((z, x, y) => ({ x, y })), centerView: vi.fn(() => ({ x: 0, y: 0 })), panning: false, handlePanStart: vi.fn(), handlePanMove: vi.fn(), handlePanEnd: vi.fn(), handleWheel: vi.fn() });
    useHexHover.mockReturnValue(makeHexHover());
    useTerrainPainting.mockReturnValue({ handleTerrainPointerDown: vi.fn(), handleTerrainPointerMove: vi.fn(), handleTerrainPointerUp: vi.fn() });
    usePoiManagement.mockReturnValue({ selectedPoiMenu: null, setSelectedPoiMenu: vi.fn(), showRename: null, setShowRename: vi.fn(), poiDragging: null, roadStartPoiId: null, setRoadStartPoiId: vi.fn(), handlePoiPointerDown: vi.fn(), handlePoiPointerMove: vi.fn(), handlePoiPointerUp: vi.fn(), handlePoiContextMenu: vi.fn(), handleTogglePoiVisibility: vi.fn(), handleDeletePoi: vi.fn(), handleRenamePoi: vi.fn(), handleLinkMap: vi.fn(), handleUnlinkMap: vi.fn(), handleRemoveRoads: vi.fn() });
    useEncounterGeneration.mockReturnValue({ generateMonsterPlacements: vi.fn(), handleStartEncounter: vi.fn() });
    useHexMapSSESync.mockReturnValue({ handleSSEEvent: vi.fn() });
    useMonstersData.mockReturnValue({ monsters: [], loading: false, error: null });
    useTravelManagement.mockReturnValue(makeTravelMgmt());
    useLog.mockReturnValue({ logEntries: [], initialized: true, addEntry: vi.fn() });
}

/** Returns the map SVG element for interaction tests. */
const mapSvg = () => screen.getByTestId('hex-svg');

/** Renders HexMap with the travel tool pre-armed. Returns the travel management mock. */
function renderWithTravelTool({ tmOverrides = {}, hoverOverrides = {}, mapOverrides = {} }) {
    const tm = makeTravelMgmt(tmOverrides);
    useTravelManagement.mockReturnValue(tm);
    const hover = makeHexHover(hoverOverrides);
    useHexHover.mockReturnValue(hover);
    useMapLoader.mockReturnValue(makeMapLoader(mapOverrides));
    const utils = render(<HexMap campaignName="test" mapName="test-map" />);
    fireEvent.click(screen.getByTestId('tool-travel'));
    return { tm, hover, rerender: utils.rerender };
}

const PARTY = { col: 15, row: 8 };
const DEST = { col: 20, row: 10 };

describe('HexMap travel', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        setupDefaultMocks();
    });

    describe('travel-tool destination selection', () => {
        // One row per branch of HexMap.jsx's travel onClick (button guard, partyPosition
        // guard, hex-null/bounds/party-hex guards, startPlanning guard) — #793 anchors :212.
        // A row may click several hexes in ONE render: the bounds check is a single branch
        // per axis pair, so one row pins both axes.
        it.each([
            { label: 'starts planning and sets the destination while idle', isTravelActive: false, partyPosition: PARTY, hexes: [DEST], button: 0, expectStartPlanning: true, expectDestination: true },
            { label: 'sets a new destination without restarting planning while travelling', isTravelActive: true, partyPosition: PARTY, hexes: [DEST], button: 0, expectStartPlanning: false, expectDestination: true },
            { label: 'does nothing when there is no party position', isTravelActive: false, partyPosition: null, hexes: [DEST], button: 0, expectStartPlanning: false, expectDestination: false },
            { label: 'does nothing when the click resolves to no hex', isTravelActive: false, partyPosition: PARTY, hexes: [null], button: 0, expectStartPlanning: false, expectDestination: false },
            { label: 'does nothing for off-grid hexes (negative q or r)', isTravelActive: false, partyPosition: PARTY, hexes: [{ col: -1, row: 5 }, { col: 10, row: -2 }], button: 0, expectStartPlanning: false, expectDestination: false },
            // Backlog 2026-10-26-E (mid-trip navigation guard): the owner's exact
            // scenario — plan-clicks whose coordinates resolve off-grid WHILE a
            // trip is live must be clean no-ops: no re-plan, no destination write,
            // nothing cancelled. The click handler lives on the SVG, so the only
            // way an off-map click reaches it is an in-SVG but off-GRID coordinate.
            // (gridSize 30 ⇒ hexCols 26, hexRows 30; one PAST the far edge per
            // axis — the exact col>=hexCols / row>=hexRows boundaries.)
            { label: 'does nothing for past-the-far-edge clicks mid-trip', isTravelActive: true, partyPosition: PARTY, hexes: [{ col: 26, row: 5 }, { col: 10, row: 30 }], button: 0, expectStartPlanning: false, expectDestination: false },
            { label: 'does nothing when the click resolves to the party hex', isTravelActive: false, partyPosition: PARTY, hexes: [PARTY], button: 0, expectStartPlanning: false, expectDestination: false },
            { label: 'does nothing on a right-click', isTravelActive: false, partyPosition: PARTY, hexes: [DEST], button: 2, expectStartPlanning: false, expectDestination: false },
        ])('$label', ({ isTravelActive, partyPosition, hexes, button, expectStartPlanning, expectDestination }) => {
            const getHexFromEvent = vi.fn();
            hexes.forEach(hex => getHexFromEvent.mockReturnValueOnce(hex));
            const { tm } = renderWithTravelTool({
                tmOverrides: { isTravelActive },
                hoverOverrides: { getHexFromEvent },
                mapOverrides: { partyPosition },
            });
            hexes.forEach(() => fireEvent.click(mapSvg(), { button }));
            if (expectStartPlanning) {
                expect(tm.startPlanning).toHaveBeenCalledTimes(1);
            } else {
                expect(tm.startPlanning).not.toHaveBeenCalled();
            }
            if (expectDestination) {
                expect(tm.setDestinationAndPath).toHaveBeenCalledWith(hexes[0]);
                expect(tm.setDestinationAndPath).toHaveBeenCalledTimes(1);
            } else {
                expect(tm.setDestinationAndPath).not.toHaveBeenCalled();
            }
            // Silent branches must never disturb a live trip either (navigation-
            // guard backlog: an off-grid click mid-trip may not cancel it).
            expect(tm.cancelTravel).not.toHaveBeenCalled();
            // Every silent branch (party-hex included) while the panel is CLOSED
            // shows no hint either — the flag only arms on a live dead-click.
            expect(screen.queryByTestId('own-hex-hint')).not.toBeInTheDocument();
        });
    });

    describe('own-hex dead-click hint lifecycle', () => {
        // Backlog 2026-10-26: a destination click that lands on the party's own
        // hex used to be a pure silent no-op (panel stuck in planning). The
        // click must STILL write nothing, but the panel now shows an inline
        // hint — armed only by that dead-click, cleared by the next valid
        // destination, by cancel (travel → inactive), and by tool deactivation.
        const LIVE = { tmOverrides: { isTravelActive: true }, mapOverrides: { partyPosition: PARTY } };

        it('sets no destination on a live own-hex click, arming the hint instead', () => {
            const { tm } = renderWithTravelTool({
                ...LIVE,
                hoverOverrides: { getHexFromEvent: vi.fn(() => PARTY) },
            });
            expect(screen.queryByTestId('own-hex-hint')).not.toBeInTheDocument();
            fireEvent.click(mapSvg());
            // Machine lane stays a pure no-op (zero plan/destination/cancel writes);
            // the only effect is the local hint flag.
            expect(tm.startPlanning).not.toHaveBeenCalled();
            expect(tm.setDestinationAndPath).not.toHaveBeenCalled();
            expect(tm.cancelTravel).not.toHaveBeenCalled();
            expect(screen.getByTestId('own-hex-hint')).toBeInTheDocument();
        });

        it('clears when a valid destination is subsequently set', () => {
            const { tm, hover } = renderWithTravelTool({
                ...LIVE,
                hoverOverrides: { getHexFromEvent: vi.fn(() => PARTY) },
            });
            fireEvent.click(mapSvg());
            expect(screen.getByTestId('own-hex-hint')).toBeInTheDocument();
            hover.getHexFromEvent.mockReturnValue(DEST);
            fireEvent.click(mapSvg());
            // The clearing click must be a REAL commit (a fresh destination),
            // not a silent second dead-click — otherwise a broken clear path
            // could ride on a no-op click and still "pass".
            expect(tm.setDestinationAndPath).toHaveBeenCalledWith(DEST);
            expect(screen.queryByTestId('own-hex-hint')).not.toBeInTheDocument();
        });

        it('clears when travel goes inactive (cancel/arrive) even with the flag armed', () => {
            const { rerender } = renderWithTravelTool({
                ...LIVE,
                hoverOverrides: { getHexFromEvent: vi.fn(() => PARTY) },
            });
            fireEvent.click(mapSvg());
            expect(screen.getByTestId('own-hex-hint')).toBeInTheDocument();
            // Cancel flips travel-mode inactive; the mock panel keeps rendering
            // the hint from the raw flag, so its removal proves HexMap's own
            // effect cleared it (not just the panel unmounting).
            useTravelManagement.mockReturnValue(makeTravelMgmt({ isTravelActive: false }));
            rerender(<HexMap campaignName="test" mapName="test-map" />);
            expect(screen.queryByTestId('own-hex-hint')).not.toBeInTheDocument();
        });

        it('clears when the travel tool is deactivated even with the flag armed', () => {
            renderWithTravelTool({
                ...LIVE,
                hoverOverrides: { getHexFromEvent: vi.fn(() => PARTY) },
            });
            fireEvent.click(mapSvg());
            expect(screen.getByTestId('own-hex-hint')).toBeInTheDocument();
            // Switching tools must clear the flag itself (an idle-panel own-hex
            // click arms nothing — see the closed-panel row of the guard table).
            fireEvent.click(screen.getByTestId('tool-pan'));
            expect(screen.queryByTestId('own-hex-hint')).not.toBeInTheDocument();
        });
    });

    describe('advance logging', () => {
        // One row per branch of HexMap.jsx handleAdvance + logTravel bytes (#793 anchors :259):
        // moved → advance | advance_with_event | arrived (precedence), blocked → day_exhausted
        // (wins over a co-present weather block; the extreme_weather row itself is owned by
        // HexMap.extreme-weather.test.jsx) | silence. Exact full payload per #786/#792.
        // The SAME press also appends the entered hex to the journey trail
        // (map-campaign-weave §4 recordTrailStep) — asserted beside the bytes on
        // every row: moved-with-next-hex appends, everything else stays silent.
        it.each([
            {
                label: 'a full advance entry',
                advanceResult: { moved: true, arrived: false, event: null },
                mapOverrides: { terrain: { '11,5': 'forest' }, weather: { label: 'Overcast', icon: 'cloud' } },
                expected: {
                    action: 'advance',
                    hex: { col: 11, row: 5 }, terrain: 'forest',
                    weather: 'Overcast', weatherIcon: 'cloud',
                    eventType: null, eventTitle: null,
                },
            },
            {
                label: 'advance_with_event with event details when an event triggers',
                advanceResult: { moved: true, arrived: false, event: { type: 'combat', title: 'Ambush' } },
                mapOverrides: { terrain: { '11,5': 'plains' }, weather: { label: 'Clear', icon: 'sun' } },
                expected: {
                    action: 'advance_with_event',
                    hex: { col: 11, row: 5 }, terrain: 'plains',
                    weather: 'Clear', weatherIcon: 'sun',
                    eventType: 'combat', eventTitle: 'Ambush',
                },
            },
            {
                label: 'arrived without a target hex when the path ends',
                advanceResult: { moved: true, arrived: true, event: null },
                pathIndex: 1,
                mapOverrides: { weather: { label: 'Clear', icon: 'sun' } },
                expected: {
                    action: 'arrived',
                    hex: null, terrain: null,
                    weather: 'Clear', weatherIcon: 'sun',
                    eventType: null, eventTitle: null,
                },
            },
            {
                // The REALISTIC completing press: the last step of a live path HAS
                // a next hex (the destination), so the arrived row stamps it — and
                // the trail covers the arrival hex too (map-campaign-weave §4:
                // "arrival IS a moved press"). The path-exhausted null-hex twin
                // is the row above; the arrival TOAST itself is owned by
                // HexMap.arrival-toast.test.jsx (toast only, not the row bytes).
                label: 'arrived at the final path hex stamps the destination and trails it',
                advanceResult: { moved: true, arrived: true, event: null },
                pathIndex: 0,
                mapOverrides: { terrain: { '11,5': 'forest' }, weather: { label: 'Clear', icon: 'sun' } },
                expected: {
                    action: 'arrived',
                    hex: { col: 11, row: 5 }, terrain: 'forest',
                    weather: 'Clear', weatherIcon: 'sun',
                    eventType: null, eventTitle: null,
                },
            },
            {
                label: 'advance_with_event over arrived when both apply',
                advanceResult: { moved: true, arrived: true, event: { type: 'combat', title: 'Ambush' } },
                pathIndex: 1,
                mapOverrides: { weather: { label: 'Clear', icon: 'sun' } },
                expected: {
                    action: 'advance_with_event',
                    hex: null, terrain: null,
                    weather: 'Clear', weatherIcon: 'sun',
                    eventType: 'combat', eventTitle: 'Ambush',
                },
            },
            {
                // Banner-row terrain parity (owner ruling 2026-12-08): the
                // day_exhausted row stamps the party's current hex + that
                // hex's terrain like the camp/forced-march/event twins; it
                // stays null-honest only with a genuinely position-less day.
                label: 'day_exhausted when the party cannot move and the day is spent',
                advanceResult: { moved: false },
                dayExhausted: true,
                mapOverrides: {
                    partyPosition: { col: 10, row: 5 },
                    terrain: { '10,5': 'desert' },
                    weather: { label: 'Clear', icon: 'sun' },
                },
                expected: {
                    action: 'day_exhausted',
                    hex: { col: 10, row: 5 }, terrain: 'desert',
                    weather: 'Clear', weatherIcon: 'sun',
                    eventType: null, eventTitle: null,
                },
            },
            {
                // The hook's in-trip currentPosition wins over the raw map
                // party position, and an API-created map's empty terrain dict
                // plays the hex as 'plains' (engine fallback).
                label: 'day_exhausted prefers currentPosition and falls back to plains',
                advanceResult: { moved: false },
                dayExhausted: true,
                currentPosition: { col: 13, row: 4 },
                mapOverrides: {
                    partyPosition: { col: 10, row: 5 },
                    terrain: {},
                    weather: { label: 'Clear', icon: 'sun' },
                },
                expected: {
                    action: 'day_exhausted',
                    hex: { col: 13, row: 4 }, terrain: 'plains',
                    weather: 'Clear', weatherIcon: 'sun',
                    eventType: null, eventTitle: null,
                },
            },
            {
                label: 'day_exhausted stays null-honest when there is genuinely no position',
                advanceResult: { moved: false },
                dayExhausted: true,
                mapOverrides: { weather: { label: 'Clear', icon: 'sun' } },
                expected: {
                    action: 'day_exhausted',
                    hex: null, terrain: null,
                    weather: 'Clear', weatherIcon: 'sun',
                    eventType: null, eventTitle: null,
                },
            },
            {
                label: 'day_exhausted over extreme_weather when both conditions apply',
                advanceResult: { moved: false },
                dayExhausted: true,
                // The Storm label/icon must ride the day_exhausted row even when
                // blocking weather is present (the extreme_weather branch never
                // runs; its row bytes are owned by HexMap.extreme-weather.test.jsx).
                mapOverrides: {
                    partyPosition: { col: 12, row: 6 },
                    terrain: { '12,6': 'forest' },
                    weather: { condition: 'storm', moveCostMod: null, label: 'Storm', icon: 'storm' },
                },
                expected: {
                    action: 'day_exhausted',
                    hex: { col: 12, row: 6 }, terrain: 'forest',
                    weather: 'Storm', weatherIcon: 'storm',
                    eventType: null, eventTitle: null,
                },
            },
            {
                label: 'nothing when the party cannot move for an unclassified reason',
                advanceResult: { moved: false },
                mapOverrides: { weather: { condition: 'clear', moveCostMod: 1 } },
                expected: null,
            },
        ])('logs $label', ({ advanceResult, mapOverrides, pathIndex = 0, expected, ...tmRest }) => {
            const { tm, addEntry, appendJourneyTrail } = renderWithActiveTravel({
                ...tmRest,
                pathIndex,
                advanceOneHex: vi.fn(() => advanceResult),
                mapOverrides,
            });
            fireEvent.click(screen.getByTestId('btn-advance'));
            expect(tm.advanceOneHex).toHaveBeenCalledTimes(1);
            if (expected) {
                expect(addEntry).toHaveBeenCalledWith({ type: 'travel', ...expected });
            } else {
                expect(addEntry).not.toHaveBeenCalled();
            }
            // recordTrailStep's guard is moved && nextHex: a blocked press, or a
            // path-exhausted arrival whose log hex is null (no next hex), appends
            // nothing. The logged hex IS the entered hex, so the trail assertion
            // reuses expected.hex rather than restating the path arithmetic.
            if (advanceResult.moved && expected?.hex) {
                expect(appendJourneyTrail).toHaveBeenCalledWith({ hex: expected.hex, poiIds: [] });
            } else {
                expect(appendJourneyTrail).not.toHaveBeenCalled();
            }
        });

        it('appends the POIs standing on the entered hex to the trail step', () => {
            // poisOnHex (map-campaign-weave §4 "+ any POI standing on it"): only
            // the entered hex's POIs join the step, ids only — a POI elsewhere on
            // the board must not ride the append.
            const { appendJourneyTrail } = renderWithActiveTravel({
                advanceOneHex: vi.fn(() => ({ moved: true, arrived: false, event: null })),
                mapOverrides: {
                    pois: [
                        { id: 'poi-on-hex', col: 11, row: 5 },
                        { id: 'poi-elsewhere', col: 2, row: 2 },
                    ],
                },
            });
            fireEvent.click(screen.getByTestId('btn-advance'));
            expect(appendJourneyTrail).toHaveBeenCalledWith({ hex: { col: 11, row: 5 }, poiIds: ['poi-on-hex'] });
        });
    });
});

/**
 * Renders HexMap with an active travel session and a two-hex path
 * ({col:10,row:5} → {col:11,row:5}), so a move lands on 11,5. Returns `{ tm, addEntry }`.
 */
function renderWithActiveTravel({ mapOverrides = {}, ...tmOverrides }) {
    const tm = makeTravelMgmt({
        isTravelActive: true,
        path: [{ col: 10, row: 5 }, { col: 11, row: 5 }],
        pathIndex: 0,
        ...tmOverrides,
    });
    useTravelManagement.mockReturnValue(tm);
    const appendJourneyTrail = vi.fn();
    useMapLoader.mockReturnValue(makeMapLoader({ ...mapOverrides, appendJourneyTrail }));
    const addEntry = vi.fn();
    useLog.mockReturnValue({ logEntries: [], initialized: true, addEntry });
    render(<HexMap campaignName="test" mapName="test-map" />);
    return { tm, addEntry, appendJourneyTrail };
}
