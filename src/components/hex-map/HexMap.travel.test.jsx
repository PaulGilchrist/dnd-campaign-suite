// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 08:41:14
// HexMap travel lane — the travel-tool hex click branching (ADJACENT → STEP
// the party, arm-first when travel is idle; FAR → the route advisor; the ring
// read is the BELIEVED position while a trip is live — R5 ring law, owner
// ruling 2026-12-27), the own-hex hint flag lifecycle (mount-side only), and
// the step seam: exact log bytes (advance / advance_with_event / the R10
// dismount-beach note / reason-gated day_exhausted / silence) plus the
// journey-trail append riding the same press (map-campaign-weave §4 — entered
// hex + any POI standing on it; no other file asserts the seam's append). The
// 'arrived' action is GONE with the arrival seam (owner ruling 2026-12-27:
// travel ends only by closing the panel — no arrival exists).
// Base container wiring lives in HexMap.test.jsx (#793); camp / forced-march / weather-reroll /
// event accept-skip-reroll live in HexMap.additional.test.jsx (#792); the extreme_weather row's
// hex/terrain content is owned by HexMap.extreme-weather.test.jsx — none re-tested here.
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

// ── Mock child components — trimmed to this lane's consumers: the travel
// toolbar button (tool arming) drives the click lane; the panel mock exposes
// the cancel button + the own-hex hint flag. The real panel has NO advance
// button anymore (owner ruling 2026-12-27: the GM steps by clicking adjacent
// hexes on the board).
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
    default: ({ isTravelActive, onCancel, showOwnHexHint }) =>
        <div data-testid="travel-panel">
            {isTravelActive && <button data-testid="btn-cancel" onClick={onCancel}>Cancel</button>}
            {/* Hint marker keys off the FLAG alone (real panel also self-gates on
                isTravelActive) so tests can observe HexMap's flag lifecycle directly. */}
            {showOwnHexHint ? <span data-testid="own-hex-hint">The party is already on this hex — click an adjacent hex to step</span> : null}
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
// OFF, pinning this suite's lane — "Off = a FAR click commits the plain
// advisor destination (setDestination; no pathfinding — the manual-step
// model)". The feature-ON branching (GM picker / single-corridor auto-commit
// / visitor refusal) is unit-owned by hooks/useTravelRoutePlanning.test.js.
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
        destination: null,
        accruedCost: 0, dailyBudget: 4, dayExhausted: false,
        lastMessage: null, pendingEvent: null,
        eventFrequency: 'normal', rerollsRemaining: 3,
        currentPosition: null,
        paceInfo: { id: 'normal', name: 'Normal' },
        horseback: false, boat: false, forcedMarchHours: 0,
        partyHasMaxExhaustion: false,
        isTravelActive: false,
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
// An EAST neighbour of PARTY (offsetNeighbors(15,8) includes 16,8) — the
// adjacent-hex click STEP lane; a FAR click routes to the route advisor.
const ADJACENT = { col: 16, row: 8 };
const FAR = { col: 20, row: 10 };

describe('HexMap travel', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        setupDefaultMocks();
    });

    describe('travel-tool hex click — step / advisor branching', () => {
        // One row per branch of HexMap.jsx's handleTravelHexClick (button guard,
        // partyPosition guard, hex-null/bounds/party-hex guards, arm-first
        // guard, adjacent→step vs far→advisor split) — #793 anchors the
        // container lane. A row may click several hexes in ONE render: the
        // bounds check is a single branch per axis pair, so one row pins both
        // axes. The far-click rows ride the REAL planning hook (journeyChoices
        // mocked OFF above) — its plain branch writes travelMgmt.setDestination.
        it.each([
            { label: 'starts planning and steps an adjacent hex while idle', isTravelActive: false, partyPosition: PARTY, hexes: [ADJACENT], button: 0, expectStartPlanning: true, expectStep: true, expectDestination: false },
            { label: 'steps an adjacent hex without restarting planning while travelling', isTravelActive: true, partyPosition: PARTY, hexes: [ADJACENT], button: 0, expectStartPlanning: false, expectStep: true, expectDestination: false },
            { label: 'routes a far hex to the route advisor while travelling', isTravelActive: true, partyPosition: PARTY, hexes: [FAR], button: 0, expectStartPlanning: false, expectStep: false, expectDestination: true },
            { label: 'arms planning and routes a far hex to the advisor while idle', isTravelActive: false, partyPosition: PARTY, hexes: [FAR], button: 0, expectStartPlanning: true, expectStep: false, expectDestination: true },
            { label: 'does nothing when there is no party position', isTravelActive: false, partyPosition: null, hexes: [ADJACENT], button: 0, expectStartPlanning: false, expectStep: false, expectDestination: false },
            { label: 'does nothing when the click resolves to no hex', isTravelActive: false, partyPosition: PARTY, hexes: [null], button: 0, expectStartPlanning: false, expectStep: false, expectDestination: false },
            // Backlog 2026-10-26-E (mid-trip navigation guard): the owner's exact
            // scenario — click-clicks whose coordinates resolve off-grid WHILE a
            // trip is live must be clean no-ops: no re-plan, no step, no advisor
            // write, nothing cancelled. The click handler lives on the SVG, so the
            // only way an off-map click reaches it is an in-SVG but off-GRID
            // coordinate. ONE row pins all FOUR boundary comparisons of the bounds
            // branch (gridSize 30 ⇒ hexCols 26, hexRows 30): negative q AND
            // negative r, plus one PAST the far edge per axis (col>=hexCols /
            // row>=hexRows) — the exact 2026-10-26-E mid-trip scenario.
            { label: 'does nothing for off-grid clicks mid-trip (negative or past-the-far-edge, per axis)', isTravelActive: true, partyPosition: PARTY, hexes: [{ col: -1, row: 5 }, { col: 10, row: -2 }, { col: 26, row: 5 }, { col: 10, row: 30 }], button: 0, expectStartPlanning: false, expectStep: false, expectDestination: false },
            { label: 'does nothing when the click resolves to the party hex', isTravelActive: false, partyPosition: PARTY, hexes: [PARTY], button: 0, expectStartPlanning: false, expectStep: false, expectDestination: false },
            { label: 'does nothing on a right-click', isTravelActive: false, partyPosition: PARTY, hexes: [ADJACENT], button: 2, expectStartPlanning: false, expectStep: false, expectDestination: false },
        ])('$label', ({ isTravelActive, partyPosition, hexes, button, expectStartPlanning, expectStep, expectDestination }) => {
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
            if (expectStep) {
                expect(tm.stepToHex).toHaveBeenCalledWith(hexes[0]);
                expect(tm.stepToHex).toHaveBeenCalledTimes(1);
            } else {
                expect(tm.stepToHex).not.toHaveBeenCalled();
            }
            if (expectDestination) {
                expect(tm.setDestination).toHaveBeenCalledWith(hexes[0]);
                expect(tm.setDestination).toHaveBeenCalledTimes(1);
            } else {
                expect(tm.setDestination).not.toHaveBeenCalled();
            }
            // Silent branches must never disturb a live trip either (navigation-
            // guard backlog: an off-grid click mid-trip may not cancel it).
            expect(tm.cancelTravel).not.toHaveBeenCalled();
            // Every silent branch (party-hex included) while the panel is CLOSED
            // shows no hint either — the flag only arms on a live dead-click.
            expect(screen.queryByTestId('own-hex-hint')).not.toBeInTheDocument();
        });

        // R5 ring law (owner ruling 2026-12-27): the CLICK lane's own-hex +
        // adjacency ring read the BELIEVED position while a trip is live — a
        // LOST party (believed ≠ actual) is stepped from what it thinks it
        // stands on. HexMap.test.jsx (#793) pins the MARKER's ring lane; this
        // row pins the click handler's read of the same law.
        it('rings the believed position while a trip is live — a lost party steps from the believed hex', () => {
            // Believed {10,5} / actual {10,6}: {11,5} is adjacent to the BELIEVED
            // hex but NOT to the actual one, and {10,5} IS the believed hex —
            // both outcomes discriminate the ring's source.
            const { tm } = renderWithTravelTool({
                tmOverrides: {
                    isTravelActive: true,
                    believedPosition: { col: 10, row: 5 },
                },
                hoverOverrides: {
                    getHexFromEvent: vi.fn()
                        .mockReturnValueOnce({ col: 10, row: 5 }) // believed hex — dead click + hint
                        .mockReturnValueOnce({ col: 11, row: 5 }), // believed-adjacent, actual-FAR — step
                },
                mapOverrides: { partyPosition: { col: 10, row: 6 } },
            });
            // Click 1 — the BELIEVED hex is the dead click (hint arms), NOT a
            // step off the actual hex it neighbours.
            fireEvent.click(mapSvg());
            expect(screen.getByTestId('own-hex-hint')).toBeInTheDocument();
            expect(tm.stepToHex).not.toHaveBeenCalled();
            expect(tm.startPlanning).not.toHaveBeenCalled();
            // Click 2 — adjacent to the BELIEVED hex: a step, never the advisor
            // (a ring read off the actual hex would route {11,5} as FAR).
            fireEvent.click(mapSvg());
            expect(tm.stepToHex).toHaveBeenCalledWith({ col: 11, row: 5 });
            expect(tm.setDestination).not.toHaveBeenCalled();
            // The valid click also clears the armed hint.
            expect(screen.queryByTestId('own-hex-hint')).not.toBeInTheDocument();
        });
    });

    describe('own-hex dead-click hint lifecycle', () => {
        // Backlog 2026-10-26: a click that lands on the party's own
        // hex used to be a pure silent no-op (panel stuck in planning). The
        // click must STILL write nothing, but the panel now shows an inline
        // hint — armed only by that dead-click, cleared by the next valid
        // click (step or destination alike — one pre-branch clear), by cancel
        // (travel → inactive), and by tool deactivation.
        const LIVE = { tmOverrides: { isTravelActive: true }, mapOverrides: { partyPosition: PARTY } };

        it('sets no step or destination on a live own-hex click, arming the hint instead', () => {
            const { tm } = renderWithTravelTool({
                ...LIVE,
                hoverOverrides: { getHexFromEvent: vi.fn(() => PARTY) },
            });
            expect(screen.queryByTestId('own-hex-hint')).not.toBeInTheDocument();
            fireEvent.click(mapSvg());
            // Machine lane stays a pure no-op (zero plan/step/destination/cancel
            // writes); the only effect is the local hint flag.
            expect(tm.startPlanning).not.toHaveBeenCalled();
            expect(tm.stepToHex).not.toHaveBeenCalled();
            expect(tm.setDestination).not.toHaveBeenCalled();
            expect(tm.cancelTravel).not.toHaveBeenCalled();
            expect(screen.getByTestId('own-hex-hint')).toBeInTheDocument();
        });

        it('clears when a valid adjacent step is subsequently made', () => {
            const { tm, hover } = renderWithTravelTool({
                ...LIVE,
                hoverOverrides: { getHexFromEvent: vi.fn(() => PARTY) },
            });
            fireEvent.click(mapSvg());
            expect(screen.getByTestId('own-hex-hint')).toBeInTheDocument();
            hover.getHexFromEvent.mockReturnValue(ADJACENT);
            fireEvent.click(mapSvg());
            // The clearing click must be a REAL commit (an actual adjacent
            // step), not a silent second dead-click — otherwise a broken clear
            // path could ride on a no-op click and still "pass".
            expect(tm.stepToHex).toHaveBeenCalledWith(ADJACENT);
            expect(screen.queryByTestId('own-hex-hint')).not.toBeInTheDocument();
        });

        it('clears when travel goes inactive (end-travel) even with the flag armed', () => {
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

    describe('step logging', () => {
        // One row per branch of HexMap.jsx handleStep + logTravel bytes:
        // moved → advance | advance_with_event; refusal → day_exhausted /
        // extreme_weather ONLY when the step result carries that reason
        // (owner ruling 2026-12-27: a blocked/anomaly refusal logs NOTHING —
        // the extreme_weather row itself is owned by
        // HexMap.extreme-weather.test.jsx). The 'arrived' action is GONE with
        // the arrival seam. Exact full payload per #786/#792.
        // The SAME press also appends the entered hex to the journey trail
        // (map-campaign-weave §4 recordTrailStep) — asserted beside the bytes
        // on every row: moved appends, everything else stays silent.
        it.each([
            {
                label: 'a clean step entry',
                stepResult: { moved: true, event: null, actual: { col: 11, row: 5 } },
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
                stepResult: { moved: true, event: { type: 'combat', title: 'Ambush', description: 'The woods go quiet ahead.' }, actual: { col: 11, row: 5 } },
                mapOverrides: { terrain: { '11,5': 'plains' }, weather: { label: 'Clear', icon: 'sun' } },
                expected: {
                    action: 'advance_with_event',
                    hex: { col: 11, row: 5 }, terrain: 'plains',
                    weather: 'Clear', weatherIcon: 'sun',
                    eventType: 'combat', eventTitle: 'Ambush',
                    eventDescription: 'The woods go quiet ahead.',
                },
            },
            {
                // R5 (Phase 2): a DRIFTED step — the log row still stamps the
                // hex the GM CLICKED (the march planned) but carries the lost
                // detail's structured fields, and the trail appends where the
                // party ACTUALLY landed (result.actual), never the intent.
                label: 'a drifted step logs the clicked hex + the lost detail; the trail rides the actual hex',
                stepResult: {
                    moved: true,
                    event: null,
                    actual: { col: 11, row: 6 },
                    lost: { who: 'Tracker', roll: 3, dc: 5, pass: false, direction: 'right', driftedTo: { col: 11, row: 6 } },
                },
                mapOverrides: { terrain: { '11,5': 'forest' }, weather: { label: 'Overcast', icon: 'cloud' } },
                expected: {
                    action: 'advance',
                    hex: { col: 11, row: 5 }, terrain: 'forest',
                    weather: 'Overcast', weatherIcon: 'cloud',
                    eventType: null, eventTitle: null,
                    lost: { who: 'Tracker', roll: 3, dc: 5, pass: false, direction: 'right', driftedTo: { col: 11, row: 6 } },
                },
            },
            {
                // R10 (owner ruling 2026-12-27): the step seam cleared an
                // out-of-context transport boolean — the row carries the
                // authored note through the log lane's message face. The
                // flags themselves are pinned by useTravelManagement.test.js;
                // these two rows pin the seam's flag→note→message conversion
                // (mutually exclusive by terrain: a hex is water or it is not).
                label: 'a dismounting step carries the dismount note',
                stepResult: { moved: true, event: null, actual: { col: 11, row: 5 }, dismounted: true },
                mapOverrides: { terrain: { '11,5': 'forest' }, weather: { label: 'Overcast', icon: 'cloud' } },
                expected: {
                    action: 'advance',
                    hex: { col: 11, row: 5 }, terrain: 'forest',
                    weather: 'Overcast', weatherIcon: 'cloud',
                    eventType: null, eventTitle: null,
                    message: 'Horses refuse the water — the party dismounts.',
                },
            },
            {
                label: 'a beaching step carries the beach note',
                stepResult: { moved: true, event: null, actual: { col: 11, row: 5 }, beached: true },
                mapOverrides: { terrain: { '11,5': 'plains' }, weather: { label: 'Clear', icon: 'sun' } },
                expected: {
                    action: 'advance',
                    hex: { col: 11, row: 5 }, terrain: 'plains',
                    weather: 'Clear', weatherIcon: 'sun',
                    eventType: null, eventTitle: null,
                    message: 'The party leaves the boat beached at the shore.',
                },
            },
            {
                // Banner-row terrain parity (owner ruling 2026-12-08): the
                // day_exhausted row stamps the party's current hex + that
                // hex's terrain like the camp/forced-march/event twins; it
                // stays null-honest only with a genuinely position-less day.
                // Reason-gated (owner ruling 2026-12-27): the row mints ONLY
                // when the step result carries reason 'day_exhausted'.
                label: 'day_exhausted when the step refuses on the spent day',
                stepResult: { moved: false, reason: 'day_exhausted' },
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
                stepResult: { moved: false, reason: 'day_exhausted' },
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
                label: 'day_exhausted over extreme_weather when both conditions apply',
                stepResult: { moved: false, reason: 'day_exhausted' },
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
                // The reason-gating law (owner ruling 2026-12-27): a refusal
                // carrying NO loggable reason — the blocked channel (cost-null
                // anomaly / no baked budget, useTravelManagement's honest
                // refusal) or a reason-less refusal alike — mints NO row the
                // log would read as a march or a spent day.
                label: 'nothing when the step refuses without a loggable reason (blocked anomaly)',
                stepResult: { moved: false, reason: 'blocked' },
                mapOverrides: { weather: { condition: 'clear', moveCostMod: 1 } },
                expected: null,
            },
        ])('logs $label', ({ stepResult, mapOverrides, expected, ...tmRest }) => {
            const { tm, addEntry, appendJourneyTrail } = renderWithActiveTravel({
                ...tmRest,
                stepToHex: vi.fn(() => stepResult),
                mapOverrides,
            });
            fireEvent.click(mapSvg());
            expect(tm.stepToHex).toHaveBeenCalledTimes(1);
            if (expected) {
                expect(addEntry).toHaveBeenCalledWith({ type: 'travel', ...expected });
            } else {
                expect(addEntry).not.toHaveBeenCalled();
            }
            // recordTrailStep's guard is moved && nextHex: a blocked press
            // appends nothing. R5 (Phase 2): the appended hex is where the
            // party ACTUALLY landed (result.actual — the seam always carries
            // it on a moved press; a drifted step lands beside the click).
            if (stepResult.moved && expected?.hex) {
                expect(appendJourneyTrail).toHaveBeenCalledWith({ hex: stepResult.actual, poiIds: [] });
            } else {
                expect(appendJourneyTrail).not.toHaveBeenCalled();
            }
        });

        it('appends the POIs standing on the entered hex to the trail step', () => {
            // poisOnHex (map-campaign-weave §4 "+ any POI standing on it"): only
            // the entered hex's POIs join the step, ids only — a POI elsewhere on
            // the board must not ride the append.
            const { appendJourneyTrail } = renderWithActiveTravel({
                stepToHex: vi.fn(() => ({ moved: true, event: null, actual: { col: 11, row: 5 } })),
                mapOverrides: {
                    pois: [
                        { id: 'poi-on-hex', col: 11, row: 5 },
                        { id: 'poi-elsewhere', col: 2, row: 2 },
                    ],
                },
            });
            fireEvent.click(mapSvg());
            expect(appendJourneyTrail).toHaveBeenCalledWith({ hex: { col: 11, row: 5 }, poiIds: ['poi-on-hex'] });
        });
    });
});

/**
 * Renders HexMap with the travel tool armed, an active travel session and the
 * party standing on {col:10,row:5}; the step click resolves to the adjacent
 * {col:11,row:5} (getHexFromEvent), so a move lands on 11,5. Returns
 * `{ tm, addEntry, appendJourneyTrail }`.
 */
function renderWithActiveTravel({ mapOverrides = {}, ...tmOverrides }) {
    const tm = makeTravelMgmt({
        isTravelActive: true,
        ...tmOverrides,
    });
    useTravelManagement.mockReturnValue(tm);
    const appendJourneyTrail = vi.fn();
    useMapLoader.mockReturnValue(makeMapLoader({
        partyPosition: { col: 10, row: 5 },
        ...mapOverrides,
        appendJourneyTrail,
    }));
    useHexHover.mockReturnValue(makeHexHover({ getHexFromEvent: vi.fn(() => ({ col: 11, row: 5 })) }));
    const addEntry = vi.fn();
    useLog.mockReturnValue({ logEntries: [], initialized: true, addEntry });
    render(<HexMap campaignName="test" mapName="test-map" />);
    fireEvent.click(screen.getByTestId('tool-travel'));
    return { tm, addEntry, appendJourneyTrail };
}
