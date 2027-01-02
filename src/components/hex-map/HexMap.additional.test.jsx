// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 08:32:21
// Audit pass 2026-12-28: re-verified every assertion against HexMap.jsx (handleForceCamp incl. its
// ration-note arm, handleEventAccept/Skip/Reroll row bytes, handleReRollWeather, handlePoiEnter
// gates) and re-mapped the sibling fleet. ADDITIONS, each a gap verified unpinned elsewhere: the
// camp row's ration note (R8 Phase 4 — TravelPanel.test.jsx pins the panel banner, never the LOG
// row) and the fired event's description prose on event_accept/event_skip/event_reroll rows (owner
// 2026-12-27 Chronicle-as-story ruling — HexMap.travel.test.jsx pins only advance_with_event); the
// bare-encounter row now pins the currentPosition||partyPosition preference with a divergent map
// hex (the accept twins previously shared one hex, proving neither side). NOTHING removed: the
// 5-row camp/forced-march matrix stays (per-handler position-branch proof, see below), the weather
// reroll keeps its terrain-keyed ('desert') + no-log arm vs HexMap.weather-mount's plains arm, and
// the reroll→challenge_opened test is the only pin of that seam (HexMap.travel-challenge.test.jsx
// covers the step and provoke seams).
// Audit pass 2026-12-25: every assertion re-verified against HexMap.jsx (logTravel/hexTerrainAt/
// handleEventAccept/handleForceCamp/handleForcedMarch/handleReRollWeather/handlePoiEnter). The
// 5-row camp/forced-march matrix is NOT redundant — each row pins a distinct handler × position-
// branch cell (`currentPosition || partyPosition` is duplicated per handler, so one handler's
// fallback proof does not cover another's), and the null-honest row is the only pin of the
// hex+terrain-null contract. Fixed this pass: loadMaps implementation leak across tests (POI
// test's mockResolvedValue survived clearAllMocks into later tests — setupDefaultMocks now
// re-establishes it) and removed dead saveMapData/createMap mock entries (useMapLoader's save
// lane is mocked away; nothing in this file's graph calls them).
// HexMap container wiring — event/command overflow file. Three-way split of the HexMap container tests:
//   HexMap.test.jsx        — rendering/loading, toolbar, panel open/close, SVG wheel/context/click cleanup,
//                            POI layer partyPosition prop, drop-to-add-POI.
//   HexMap.travel.test.jsx — travel-tool destination selection and advanceOneHex logging.
//   this file              — EventDialog accept/skip/reroll dispatch + logging (including the
//                            re-roll→challenge_opened row), force camp / forced march / weather
//                            reroll dispatch + no-log, POI linked-map probe de-dup & enter gating,
//                            TravelPanel display-state forwarding.
// EventDialog's own rendering is owned by EventDialog.test.jsx — every accept/skip/reroll click below
// also proves the dialog is mounted with the wired callbacks, so no separate "dialog appears" tests here.
// Shed to owners (verified 2026-11-28, no assertions duplicated here):
//   • weather→WeatherOverlay pass-through + roll/pace/setWeather depth of the panel reroll ⇒
//     HexMap.weather-mount.test.jsx ('manual re-roll affordance still rolls…' pins generateWeather
//     from party terrain, setWeather(fresh), changePace(pace, fresh)); this file keeps only the
//     dispatch-from-noop-sync-harness and the no-campaign-log-row arm.
//   • stale-link enter refusal / SSE chip retirement / slug-match enter ⇒
//     HexMap.poi-enter-stale-link.test.jsx; this file keeps the mount-probe de-dup + never-validated
//     and no-link early returns. The empty validLinkedMaps prop on link-free POIs is pinned by
//     HexMap.test.jsx's POILayer props (validLinkedMaps: new Set()), and the de-dup test's
//     mapExists exactly-twice count already proves link-free POIs probe nothing.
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

// Capture POI layer props so tests can inspect values HexMap passes to it
// (validLinkedMaps is async state HexMap computes, onPoiEnter is the container's own handler).
const { poiLayerProps } = vi.hoisted(() => ({ poiLayerProps: { current: null } }));

// ── Mock child components ──
// Static layers and the toolbar are inert here (their wiring is owned by HexMap.test.jsx);
// panels stay mocked because their modules import services we keep off the network.
vi.mock('./TerrainLayer.jsx', () => ({ default: () => <g data-testid="terrain-layer" /> }));
vi.mock('./HexGridLayer.jsx', () => ({ default: () => <g data-testid="hex-grid-layer" /> }));
vi.mock('./HexMapToolbar.jsx', () => ({ default: () => <div data-testid="toolbar" /> }));
vi.mock('./POILayer.jsx', () => ({
    default: (props) => {
        poiLayerProps.current = props;
        return <g data-testid="poi-layer" />;
    },
}));
vi.mock('./POIPanel.jsx', () => ({ default: () => <div data-testid="poi-panel" /> }));
vi.mock('./POIContextMenu.jsx', () => ({ default: ({ selectedPoi }) => selectedPoi ? <g data-testid="poi-context-menu" /> : null }));
vi.mock('./MarchingOrderPanel.jsx', () => ({ default: () => <div data-testid="marching-panel" /> }));
vi.mock('./PartyMarkerLayer.jsx', () => ({ default: ({ position }) => position ? <g data-testid="party-marker" /> : null }));
vi.mock('./RiverLayer.jsx', () => ({ default: () => <g data-testid="river-layer" /> }));
vi.mock('./RoadLayer.jsx', () => ({ default: () => <g data-testid="road-layer" /> }));
vi.mock('./TravelPathLayer.jsx', () => ({ default: () => <g data-testid="travel-path-layer" /> }));
vi.mock('./WeatherOverlay.jsx', () => ({ default: ({ weather }) => weather ? <div data-testid="weather-overlay" /> : null }));

// EventDialog only renders when `event` is truthy — matches HexMap.jsx behavior.
vi.mock('./EventDialog.jsx', () => ({
    default: ({ event, onAccept, onSkip, onReroll }) =>
        event ? <div data-testid="event-dialog">
            <button data-testid="event-accept" onClick={onAccept}>Accept</button>
            <button data-testid="event-skip" onClick={onSkip}>Skip</button>
            <button data-testid="event-reroll" onClick={onReroll}>Reroll</button>
        </div> : null,
}));
// TravelPanel mock exposes forwarded travel state as readable spans and buttons only for the
// commands exercised in this file (advance click is owned by HexMap.travel.test.jsx).
vi.mock('./TravelPanel.jsx', () => ({
    default: ({ isTravelActive, onAdvance, onForceCamp, onForcedMarch, onReRollWeather, eventFrequency, horseback, forcedMarchHours, dailyBudget, partyHasMaxExhaustion }) =>
        <div data-testid="travel-panel">
            {isTravelActive && <>
                <button data-testid="btn-advance" onClick={onAdvance}>Advance</button>
                <button data-testid="btn-camp" onClick={onForceCamp}>Camp</button>
                <button data-testid="btn-forced-march" onClick={onForcedMarch}>Forced March</button>
                <button data-testid="btn-reroll-weather" onClick={onReRollWeather}>Reroll Weather</button>
                <span data-testid="event-frequency">{eventFrequency}</span>
                <span data-testid="horseback">{horseback ? 'true' : 'false'}</span>
                <span data-testid="forced-march-hours">{forcedMarchHours}</span>
                <span data-testid="travel-daily-budget">{dailyBudget}</span>
                <span data-testid="party-max-exhaustion">{partyHasMaxExhaustion ? 'true' : 'false'}</span>
            </>}
        </div>,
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
    // Only the surface this file's render graph actually calls: loadMaps (the
    // mount-time list effect + the click-seam re-check) and mapExists (the
    // linked-map probe). saveMapData/createMap belong to useMapLoader's save
    // lane, which is mocked away here — pinning them would be dead API surface.
    loadMaps: vi.fn(() => Promise.resolve({ maps: [] })),
    mapExists: vi.fn(() => Promise.resolve(true)),
    formatMapName: vi.fn((name) => name || ''),
    // Real kebab rules (mirrors the service) — the click-seam existence check
    // resolves displayName → slug.
    toKebabCase: vi.fn((name) => (name || '').toLowerCase().replace(/\.json$/i, '').replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '')),
}));
vi.mock('../../services/campaign/weatherService.js', () => ({
    generateWeather: vi.fn(() => ({ condition: 'clear', label: 'Clear', icon: 'sun', moveCostMod: 1, budgetMod: 1, encounterMod: 0, description: 'Clear skies' })),
}));
// Auto-encounter audit seam — captured so the accept-wiring tests can pin the
// battleMapName threaded from the spawn result (backlog 2026-10-25 pm).
const { autoEncounterCalls } = vi.hoisted(() => ({ autoEncounterCalls: [] }));
vi.mock('../../services/encounters/autoEncounterService.js', () => ({
    autoStartEncounterFromEvent: vi.fn(async (args) => { autoEncounterCalls.push(args); return { started: false }; }),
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
import { getStore } from '../../hooks/runtime/useRuntimeState.js';
import { useMonstersData } from '../../hooks/ui/useMonstersData.js';
import * as mapsService from '../../services/maps/mapsService.js';
import { generateWeather } from '../../services/campaign/weatherService.js';
import HexMap from './HexMap.jsx';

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

function makeZoomPan(overrides = {}) {
    return {
        svgWidth: 1039, svgHeight: 519,
        zoomIn: vi.fn(), zoomOut: vi.fn(), resetView: vi.fn(),
        clampPan: vi.fn((z, x, y) => ({ x, y })),
        centerView: vi.fn(() => ({ x: 0, y: 0 })),
        panning: false,
        handlePanStart: vi.fn(), handlePanMove: vi.fn(), handlePanEnd: vi.fn(),
        handleWheel: vi.fn(),
        ...overrides,
    };
}

function makeHexHover(overrides = {}) {
    return {
        hoveredHex: null, setHoveredHex: vi.fn(),
        getHexFromEvent: vi.fn(), handleHexHover: vi.fn(),
        ...overrides,
    };
}

function makePoiManagement(overrides = {}) {
    return {
        selectedPoiMenu: null, setSelectedPoiMenu: vi.fn(),
        showRename: null, setShowRename: vi.fn(),
        poiDragging: null, roadStartPoiId: null, setRoadStartPoiId: vi.fn(),
        handlePoiPointerDown: vi.fn(), handlePoiPointerMove: vi.fn(),
        handlePoiPointerUp: vi.fn(),
        handlePoiContextMenu: vi.fn(), handleTogglePoiVisibility: vi.fn(),
        handleDeletePoi: vi.fn(), handleRenamePoi: vi.fn(),
        handleLinkMap: vi.fn(), handleUnlinkMap: vi.fn(), handleRemoveRoads: vi.fn(),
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
        setDestinationAndPath: vi.fn(), setHorseback: vi.fn(), stepCostEntries: () => [],
        changePace: vi.fn(), advanceOneHex: vi.fn(() => ({ moved: false })),
        forceCamp: vi.fn(), forcedMarch: vi.fn(),
        acceptEvent: vi.fn(), skipEvent: vi.fn(), rerollEvent: vi.fn(),
        setEventFrequency: vi.fn(), setLastMessage: vi.fn(),
        ...overrides,
    };
}

function setupDefaultMocks() {
    useMapLoader.mockReturnValue(makeMapLoader());
    useZoomPan.mockReturnValue(makeZoomPan());
    useHexHover.mockReturnValue(makeHexHover());
    useTerrainPainting.mockReturnValue({ handleTerrainPointerDown: vi.fn(), handleTerrainPointerMove: vi.fn(), handleTerrainPointerUp: vi.fn() });
    usePoiManagement.mockReturnValue(makePoiManagement());
    useEncounterGeneration.mockReturnValue({ generateMonsterPlacements: vi.fn(), handleStartEncounter: vi.fn() });
    useHexMapSSESync.mockReturnValue({ handleSSEEvent: vi.fn() });
    useMonstersData.mockReturnValue({ monsters: [], loading: false, error: null });
    useTravelManagement.mockReturnValue(makeTravelMgmt());
    useLog.mockReturnValue({ logEntries: [], initialized: true, addEntry: vi.fn() });
    mapsService.formatMapName.mockImplementation((name) => name || '');
    // Linked maps are "valid" by default; tests opt into the failure path with
    // mockImplementation so the Promise.allSettled filter is exercised honestly.
    mapsService.mapExists.mockImplementation(() => Promise.resolve(true));
    // Re-establish the empty-list default EVERY test: clearAllMocks() keeps
    // implementations, so the POI test's mockResolvedValue(dungeon-1) would
    // otherwise leak into every later test in the file (order-dependent state).
    mapsService.loadMaps.mockImplementation(() => Promise.resolve({ maps: [] }));
}

/**
 * Renders HexMap at party/travel hex {col:10,row:5} with a pending event and an active
 * travel session, then the caller clicks `event-accept`. `acceptEvent` returns the
 * same pendingEvent (the real hook's contract). Returns `{ tm, addEntry }`.
 */
function renderEventAccept({ pendingEvent, travelOverrides = {}, mapOverrides = {}, encounter }) {
    const addEntry = vi.fn();
    const tm = makeTravelMgmt({
        isTravelActive: true,
        pendingEvent,
        acceptEvent: vi.fn(() => pendingEvent),
        currentPosition: { col: 10, row: 5 },
        ...travelOverrides,
    });
    useTravelManagement.mockReturnValue(tm);
    useLog.mockReturnValue({ logEntries: [], initialized: true, addEntry });
    useMapLoader.mockReturnValue(makeMapLoader({ partyPosition: { col: 10, row: 5 }, ...mapOverrides }));
    useEncounterGeneration.mockReturnValue(encounter);
    // GM origin: the combat-accept chain is gated to localhost (visitor
    // refusal pinned in HexMap.visitor-event-accept.test.jsx).
    render(<HexMap campaignName="test" mapName="test-map" isLocalhost />);
    return { tm, addEntry };
}

describe('HexMap event & command wiring', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        poiLayerProps.current = null;
        autoEncounterCalls.length = 0;
        // The ration-note rows seed the REAL synchronous runtime store (the
        // getStore pattern from useTravelManagement.test.js) — clear the key
        // before EVERY test so a mid-test failure can never leak it forward.
        getStore('campaign').delete('travel-partyRations');
        // Same for the enforced-forage opened-row probe key (the camp seam's
        // synchronous store read).
        getStore('campaign').delete('travel-activeChallenge');
        setupDefaultMocks();
    });

    describe('Force camp and forced march commands', () => {
        // handlerReturn mirrors the real hook contract the gated log reads:
        // forcedMarch() returns true on a successful march (its false-refusal
        // side — zero log rows — is owned by HexMap.forced-march-refusal.test
        // .jsx); forceCamp returns the FIRED night encounter or null (owner ask
        // 2027-01-02 — the camp night watch) and handleForceCamp mints the
        // camp_encounter ambush row from it (pinned below). The matrix rows
        // below mock forceCamp to undefined (the declined watch) — the camp
        // row stands alone, exactly as before the night watch shipped.
        // Banner-row terrain parity (owner ruling 2026-12-08): both rows stamp
        // the current hex's REAL terrain via the hexTerrainAt seam (unknown
        // in-bounds hex plays 'plains', mirroring the engine); a genuinely
        // position-less day stays null-honest on hex AND terrain.
        it.each([
            { label: 'camps at the travel position', handler: 'forceCamp', action: 'camp', btnTestId: 'btn-camp', currentPosition: { col: 15, row: 8 }, fallbackPos: { col: 10, row: 5 }, terrain: { '15,8': 'desert', '10,5': 'forest' }, expectedTerrain: 'desert', weather: 'Clear', regeneratesWeather: true },
            { label: 'forced-marches at the travel position', handler: 'forcedMarch', action: 'forced_march', btnTestId: 'btn-forced-march', currentPosition: { col: 15, row: 8 }, fallbackPos: { col: 10, row: 5 }, terrain: { '15,8': 'swamp', '10,5': 'forest' }, expectedTerrain: 'swamp', weather: 'Storm', regeneratesWeather: false, handlerReturn: true },
            { label: 'camps at the party hex when travel has no position', handler: 'forceCamp', action: 'camp', btnTestId: 'btn-camp', currentPosition: null, fallbackPos: { col: 20, row: 12 }, terrain: { '20,12': 'mountains' }, expectedTerrain: 'mountains', weather: 'Storm', regeneratesWeather: true },
            { label: 'forced-marches at the party hex when travel has no position', handler: 'forcedMarch', action: 'forced_march', btnTestId: 'btn-forced-march', currentPosition: null, fallbackPos: { col: 20, row: 12 }, terrain: {}, expectedTerrain: 'plains', weather: 'Rain', regeneratesWeather: false, handlerReturn: true },
            { label: 'camps null-honest on hex and terrain with no position at all', handler: 'forceCamp', action: 'camp', btnTestId: 'btn-camp', currentPosition: null, fallbackPos: null, terrain: { '10,5': 'forest' }, expectedTerrain: null, weather: 'Clear', regeneratesWeather: true },
        ])('$label: dispatches the handler and logs once', ({ handler, action, btnTestId, currentPosition, fallbackPos, terrain, expectedTerrain, weather, regeneratesWeather, handlerReturn }) => {
            const addEntry = vi.fn();
            const tm = makeTravelMgmt({ isTravelActive: true, [handler]: vi.fn(() => handlerReturn), currentPosition });
            useTravelManagement.mockReturnValue(tm);
            useLog.mockReturnValue({ logEntries: [], initialized: true, addEntry });
            useMapLoader.mockReturnValue(makeMapLoader({ partyPosition: fallbackPos, terrain, weather: { label: weather } }));
            render(<HexMap campaignName="test" mapName="test-map" />);
            fireEvent.click(screen.getByTestId(btnTestId));
            expect(tm[handler]).toHaveBeenCalledTimes(1);
            if (regeneratesWeather) {
                // The fresh roll must be handed to forceCamp explicitly — the
                // hook's weather closure is the pre-roll one (stale-budget bug).
                expect(tm[handler]).toHaveBeenCalledWith(
                    expect.objectContaining({ condition: 'clear', label: 'Clear', budgetMod: 1 }));
            } else {
                expect(tm[handler]).toHaveBeenCalledWith();
            }
            expect(addEntry).toHaveBeenCalledWith({
                type: 'travel', action, hex: currentPosition || fallbackPos,
                terrain: expectedTerrain, weather, weatherIcon: null, eventType: null, eventTitle: null,
            });
            if (regeneratesWeather) {
                expect(generateWeather).toHaveBeenCalledTimes(1);
            } else {
                expect(generateWeather).not.toHaveBeenCalled();
            }
        });

        // R8 Phase 4 ration note (automation-must-log): the camp row names the
        // pool state through the row's message face. The panel BANNER copy is
        // owned by TravelPanel.test.jsx; the LOG row's note is pinned here — the
        // full decision table (out / very-low / healthy-silent; the matrix rows
        // above already pin the no-partySize guard cell). The silent row is the
        // threshold fall-through (>3 days), distinct from the guard short-circuit.
        it.each([
            { label: 'names an out-of-rations pool on the camp row', rations: 0, partySize: 4, message: 'Out of rations — the next camp enforces a forage challenge.' },
            { label: 'names a very-low pool on the camp row', rations: 6, partySize: 2, message: 'Very low rations — 3 days left.' },
            { label: 'stays silent on a healthy pool', rations: 40, partySize: 4, message: null },
        ])('$label', ({ rations, partySize, message }) => {
            getStore('campaign').set('travel-partyRations', rations);
            const addEntry = vi.fn();
            const tm = makeTravelMgmt({ isTravelActive: true, currentPosition: { col: 10, row: 5 }, partySize });
            useTravelManagement.mockReturnValue(tm);
            useLog.mockReturnValue({ logEntries: [], initialized: true, addEntry });
            useMapLoader.mockReturnValue(makeMapLoader({
                partyPosition: { col: 10, row: 5 },
                terrain: { '10,5': 'forest' },
                weather: { label: 'Clear' },
            }));
            render(<HexMap campaignName="test" mapName="test-map" />);
            fireEvent.click(screen.getByTestId('btn-camp'));
            expect(addEntry).toHaveBeenCalledWith({
                type: 'travel', action: 'camp', hex: { col: 10, row: 5 }, terrain: 'forest',
                weather: 'Clear', weatherIcon: null, eventType: null, eventTitle: null,
                ...(message ? { message } : {}),
            });
        });

        // The camp night watch (owner ask 2027-01-02): the hook RETURNS the
        // fired night encounter — handleForceCamp mints the camp_encounter
        // ambush row (placed_fired precedent: the camp row is the day refresh,
        // this row is the night's arrival) with the event's own type/title/
        // description prose riding it (Chronicle-as-story law).
        it('a fired night encounter mints the camp_encounter ambush row beside the camp row', () => {
            const nightEvent = {
                type: 'combat', id: 'plains-combat-wolves',
                title: 'Wolves at Camp', description: 'Eyes in the dark.',
            };
            const addEntry = vi.fn();
            const tm = makeTravelMgmt({
                isTravelActive: true,
                currentPosition: { col: 10, row: 5 },
                forceCamp: vi.fn(() => nightEvent),
            });
            useTravelManagement.mockReturnValue(tm);
            useLog.mockReturnValue({ logEntries: [], initialized: true, addEntry });
            useMapLoader.mockReturnValue(makeMapLoader({
                partyPosition: { col: 10, row: 5 },
                terrain: { '10,5': 'forest' },
                weather: { label: 'Clear' },
            }));
            render(<HexMap campaignName="test" mapName="test-map" />);
            fireEvent.click(screen.getByTestId('btn-camp'));
            expect(tm.forceCamp).toHaveBeenCalledTimes(1);
            // Exactly two rows: the camp (day refresh) + the night's arrival.
            expect(addEntry).toHaveBeenCalledTimes(2);
            expect(addEntry).toHaveBeenCalledWith({
                type: 'travel', action: 'camp_encounter', hex: { col: 10, row: 5 }, terrain: 'forest',
                weather: 'Clear', weatherIcon: null,
                eventType: 'combat', eventTitle: 'Wolves at Camp',
                eventDescription: 'Eyes in the dark.',
            });
        });

        it('a declined night watch (null return) mints the camp row alone', () => {
            const addEntry = vi.fn();
            const tm = makeTravelMgmt({
                isTravelActive: true,
                currentPosition: { col: 10, row: 5 },
                forceCamp: vi.fn(() => null),
            });
            useTravelManagement.mockReturnValue(tm);
            useLog.mockReturnValue({ logEntries: [], initialized: true, addEntry });
            useMapLoader.mockReturnValue(makeMapLoader({
                partyPosition: { col: 10, row: 5 },
                terrain: { '10,5': 'forest' },
                weather: { label: 'Clear' },
            }));
            render(<HexMap campaignName="test" mapName="test-map" />);
            fireEvent.click(screen.getByTestId('btn-camp'));
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry.mock.calls[0][0].action).toBe('camp');
        });

        // Log honesty (the enforced forage challenge's opened row): EVERY other
        // challenge seam mints challenge_opened — the camp enforcement is a
        // challenge opening too. The store read is synchronous (the camp opened
        // it this tick); only a source:'camp' instance counts.
        it('the enforced forage challenge opening mints its challenge_opened row', () => {
            getStore('campaign').set('travel-activeChallenge', {
                id: 'wilderness-forage', source: 'camp', title: 'Forage for the Party', kind: 'hazard',
            });
            const addEntry = vi.fn();
            const tm = makeTravelMgmt({ isTravelActive: true, currentPosition: { col: 10, row: 5 } });
            useTravelManagement.mockReturnValue(tm);
            useLog.mockReturnValue({ logEntries: [], initialized: true, addEntry });
            useMapLoader.mockReturnValue(makeMapLoader({
                partyPosition: { col: 10, row: 5 },
                terrain: { '10,5': 'forest' },
                weather: { label: 'Clear' },
            }));
            render(<HexMap campaignName="test" mapName="test-map" />);
            fireEvent.click(screen.getByTestId('btn-camp'));
            const opened = addEntry.mock.calls.map(([e]) => e).filter((e) => e.action === 'challenge_opened');
            expect(opened).toHaveLength(1);
            expect(opened[0]).toMatchObject({
                challengeId: 'wilderness-forage', title: 'Forage for the Party', terrain: 'forest',
            });
        });

        it('a wander/journey challenge left open from an earlier tick mints NO opened row', () => {
            getStore('campaign').set('travel-activeChallenge', {
                id: 'plains-puzzle-wagon', source: 'wander', title: 'The Broken Wagon', kind: 'puzzle',
            });
            const addEntry = vi.fn();
            const tm = makeTravelMgmt({ isTravelActive: true, currentPosition: { col: 10, row: 5 } });
            useTravelManagement.mockReturnValue(tm);
            useLog.mockReturnValue({ logEntries: [], initialized: true, addEntry });
            useMapLoader.mockReturnValue(makeMapLoader({
                partyPosition: { col: 10, row: 5 },
                terrain: { '10,5': 'forest' },
                weather: { label: 'Clear' },
            }));
            render(<HexMap campaignName="test" mapName="test-map" />);
            fireEvent.click(screen.getByTestId('btn-camp'));
            const opened = addEntry.mock.calls.map(([e]) => e).filter((e) => e.action === 'challenge_opened');
            expect(opened).toHaveLength(0);
            expect(addEntry).toHaveBeenCalledTimes(1); // the camp row alone
        });
    });

    describe('Weather reroll command', () => {
        it('panel weather reroll rolls from the party terrain and writes no travel log row', () => {
            const addEntry = vi.fn();
            useTravelManagement.mockReturnValue(makeTravelMgmt({ isTravelActive: true }));
            useLog.mockReturnValue({ logEntries: [], initialized: true, addEntry });
            useMapLoader.mockReturnValue(makeMapLoader({
                partyPosition: { col: 10, row: 5 },
                terrain: { '10,5': 'desert' },
            }));
            render(<HexMap campaignName="test" mapName="test-map" />);
            fireEvent.click(screen.getByTestId('btn-reroll-weather'));
            // Dispatch basics (this file, per HexMap.extreme-weather.test.jsx's lane map): the
            // button routes to the container handler, which rolls keyed on the party's terrain.
            expect(generateWeather).toHaveBeenCalledWith('desert');
            // The reroll button is a manual GM weather action — it must not log travel entries.
            // The fresh-roll pace/budget re-derivation (camp-reroll-stale-weather-budget bug) is
            // pinned end-to-end by HexMap.weather-mount.test.jsx — not restated here.
            expect(addEntry).not.toHaveBeenCalled();
        });
    });

    describe('POI linked-map validation and entry gating', () => {
        it('validates each unique linked map once and fires onPoiEntered only for validated links', async () => {
            mapsService.mapExists.mockImplementation((campaign, name) =>
                Promise.resolve(name !== 'missing'));
            // Click-seam re-check (fresh maps list) still shows dungeon-1 alive.
            mapsService.loadMaps.mockResolvedValue({ maps: [{ name: 'dungeon-1', slug: 'dungeon-1', type: 'indoor' }] });
            const onPoiEntered = vi.fn();
            const handleUnlinkMap = vi.fn();
            usePoiManagement.mockReturnValue(makePoiManagement({ handleUnlinkMap }));
            const pois = [
                { id: 'poi-1', col: 10, row: 5, type: 'city', linkedMap: 'dungeon-1', visible: true },
                { id: 'poi-2', col: 20, row: 10, type: 'dungeon', linkedMap: 'dungeon-1', visible: true },
                { id: 'poi-3', col: 12, row: 6, type: 'tower', linkedMap: 'missing', visible: true },
                { id: 'poi-4', col: 3, row: 3, type: 'camp', visible: true },
            ];
            useMapLoader.mockReturnValue(makeMapLoader({ pois }));
            render(<HexMap campaignName="test" mapName="test-map" onPoiEntered={onPoiEntered} />);
            await vi.waitFor(() => {
                expect([...poiLayerProps.current.validLinkedMaps]).toEqual(['dungeon-1']);
            });
            expect(mapsService.mapExists).toHaveBeenCalledTimes(2);
            expect(mapsService.mapExists).toHaveBeenCalledWith('test', 'dungeon-1');
            expect(mapsService.mapExists).toHaveBeenCalledWith('test', 'missing');
            poiLayerProps.current.onPoiEnter(pois[0]);
            await vi.waitFor(() => expect(onPoiEntered).toHaveBeenCalledWith('dungeon-1'));
            // The enter gates in handlePoiEnter are SYNCHRONOUS (linkedMap
            // presence + the validated-set ref), so a POI slipping through must
            // not even issue the list re-check fetch. Count loadMaps calls once
            // the validated enter has settled (its promise chain has fully
            // drained by the waitFor poll) — then the gated POIs must mint none.
            const rechecksAfterEnter = mapsService.loadMaps.mock.calls.length;
            poiLayerProps.current.onPoiEnter(pois[2]); // link failed validation → early return
            poiLayerProps.current.onPoiEnter(pois[3]); // no linked map → early return
            expect(mapsService.loadMaps).toHaveBeenCalledTimes(rechecksAfterEnter);
            expect(onPoiEntered).toHaveBeenCalledTimes(1);
            expect(handleUnlinkMap).not.toHaveBeenCalled();
        });
        // Link-free POIs: the empty-Set prop is pinned by HexMap.test.jsx's POILayer props and the
        // exactly-two mapExists calls above already prove poi-4's missing link triggers no probe —
        // a dedicated "no links, no loads" render restated both and was dropped 2026-11-28.
    });

    describe('Event accept', () => {
        it('accepting a combat event with monsters generates placements and starts the encounter at the travel hex', async () => {
            const placements = [{ id: 'mon-1', name: 'goblin' }];
            const encounter = {
                generateMonsterPlacements: vi.fn(() => placements),
                handleStartEncounter: vi.fn(async () => 'Test Map - Goblin Raid at (15,8)'),
            };
            const { tm, addEntry } = renderEventAccept({
                pendingEvent: { type: 'combat', title: 'Goblin Raid', encounter: { monsters: [{ name: 'goblin', qty: 2 }] } },
                travelOverrides: { currentPosition: { col: 15, row: 8 } },
                mapOverrides: { partyPosition: { col: 15, row: 8 }, terrain: { '15,8': 'plains' } },
                encounter,
            });
            fireEvent.click(screen.getByTestId('event-accept'));
            expect(tm.acceptEvent).toHaveBeenCalledTimes(1);
            expect(encounter.generateMonsterPlacements).toHaveBeenCalledWith([{ name: 'goblin', qty: 2 }], 30);
            expect(encounter.handleStartEncounter).toHaveBeenCalledWith(15, 8, placements, 'Goblin Raid');
            // The spawned arena's readable label rides into the auto-encounter
            // audit so the log names the map the Maps list shows.
            await vi.waitFor(() => expect(autoEncounterCalls).toHaveLength(1));
            expect(autoEncounterCalls[0]).toEqual(expect.objectContaining({
                campaignName: 'test',
                battleMapName: 'Test Map - Goblin Raid at (15,8)',
            }));
            expect(autoEncounterCalls[0].event).toEqual(expect.objectContaining({ title: 'Goblin Raid' }));
            // travel/event_accept row (backlog 2026-10-27 run F): exactly one
            // row, existing fields byte-identical, PLUS battleMap carrying the
            // RESOLVED spawn label (not a hard-coded string). This event carries
            // no description — the strict toEqual also pins the Chronicle-as-
            // story spread's negative arm (no eventDescription key when the
            // fired event has none; the described arms are pinned by the
            // non-combat accept matrix and the skip/reroll matrix below).
            const acceptRows = addEntry.mock.calls.map(([e]) => e).filter((e) => e.action === 'event_accept');
            expect(acceptRows).toHaveLength(1);
            expect(acceptRows[0]).toEqual({
                type: 'travel', action: 'event_accept', hex: { col: 15, row: 8 }, terrain: 'plains',
                weather: null, weatherIcon: null, eventType: 'combat', eventTitle: 'Goblin Raid',
                battleMap: 'Test Map - Goblin Raid at (15,8)',
            });
        });

        it('logs exactly one label-free event_accept row when the spawn promise rejects', async () => {
            const encounter = {
                generateMonsterPlacements: vi.fn(),
                handleStartEncounter: vi.fn(async () => { throw new Error('staging exploded'); }),
            };
            const { addEntry } = renderEventAccept({
                pendingEvent: { type: 'combat', title: 'Goblin Raid', encounter: { monsters: [{ name: 'goblin', qty: 1 }] } },
                travelOverrides: { currentPosition: { col: 15, row: 8 } },
                mapOverrides: { partyPosition: { col: 15, row: 8 }, terrain: { '15,8': 'plains' } },
                encounter,
            });
            fireEvent.click(screen.getByTestId('event-accept'));
            // automation-must-log: even a rejecting spawn lane records the accept —
            // once, with no battleMap field (never a stale/wrong name).
            await vi.waitFor(() => expect(addEntry).toHaveBeenCalledTimes(1));
            expect(addEntry).toHaveBeenCalledWith({
                type: 'travel', action: 'event_accept', hex: { col: 15, row: 8 }, terrain: 'plains',
                weather: null, weatherIcon: null, eventType: 'combat', eventTitle: 'Goblin Raid',
            });
        });

        // Row 1's map party hex DIVERGES from the travel position: the bare
        // encounter AND its event_accept row must resolve the TRAVEL hex — the
        // currentPosition || partyPosition preference the camp/skip/reroll
        // handlers pin with their own fixtures (previously both sides shared
        // one hex here, proving neither).
        it.each([
            { scenario: 'starts a bare encounter at the travel position when the event has no monsters', pos: { col: 15, row: 8 }, partyPos: { col: 20, row: 12 }, expectStart: true },
            { scenario: 'starts no encounter when there is no position', pos: null, partyPos: null, expectStart: false },
        ])('$scenario', async ({ pos, partyPos, expectStart }) => {
            const encounter = { generateMonsterPlacements: vi.fn(), handleStartEncounter: vi.fn() };
            const { tm, addEntry } = renderEventAccept({
                pendingEvent: { type: 'combat' },
                travelOverrides: { currentPosition: pos },
                mapOverrides: { partyPosition: partyPos },
                encounter,
            });
            fireEvent.click(screen.getByTestId('event-accept'));
            expect(tm.acceptEvent).toHaveBeenCalledTimes(1);
            expect(encounter.generateMonsterPlacements).not.toHaveBeenCalled();
            if (expectStart) {
                expect(encounter.handleStartEncounter).toHaveBeenCalledWith(15, 8, [], undefined);
                await vi.waitFor(() => expect(autoEncounterCalls).toHaveLength(1));
                // Spawn mock resolved with no label ⇒ audit degrades to naming-free copy.
                expect(autoEncounterCalls[0].battleMapName).toBeNull();
            } else {
                expect(encounter.handleStartEncounter).not.toHaveBeenCalled();
                await vi.waitFor(() => expect(autoEncounterCalls).toHaveLength(1));
                expect(autoEncounterCalls[0].battleMapName).toBeNull();
            }
            // No spawn label resolved ⇒ event_accept row keeps its exact
            // pre-run-F shape: battleMap absent, not null, never a stale name.
            // The hex is the travel position when one exists, null-honest when
            // the day is genuinely position-less.
            const acceptRows = addEntry.mock.calls.map(([e]) => e).filter((e) => e.action === 'event_accept');
            expect(acceptRows).toHaveLength(1);
            expect(acceptRows[0].hex).toEqual(pos);
            expect(acceptRows[0]).not.toHaveProperty('battleMap');
        });

        it.each([
            { eventType: 'weatherChange', isTravelActive: true, expectWeatherRegen: true, expectPaceResume: true },
            { eventType: 'weatherChange', isTravelActive: false, expectWeatherRegen: true, expectPaceResume: false },
            { eventType: 'skirmish', isTravelActive: true, expectWeatherRegen: false, expectPaceResume: false },
        ])('accepting $eventType (travel active=$isTravelActive) applies side effects and logs the exact entry', async ({ eventType, isTravelActive, expectWeatherRegen, expectPaceResume }) => {
            const encounter = { generateMonsterPlacements: vi.fn(), handleStartEncounter: vi.fn() };
            const { tm, addEntry } = renderEventAccept({
                pendingEvent: { type: eventType, title: 'Storm Front', description: 'The sky darkens to the horizon.' },
                travelOverrides: { isTravelActive, travelPace: 'fast' },
                mapOverrides: { terrain: { '10,5': 'desert' } },
                encounter,
            });
            fireEvent.click(screen.getByTestId('event-accept'));
            expect(tm.acceptEvent).toHaveBeenCalledTimes(1);
            if (expectWeatherRegen) {
                expect(generateWeather).toHaveBeenCalledWith('desert');
            } else {
                expect(generateWeather).not.toHaveBeenCalled();
            }
            if (expectPaceResume) {
                expect(tm.changePace).toHaveBeenCalledWith('fast',
                    expect.objectContaining({ condition: 'clear', label: 'Clear' }));
            } else {
                expect(tm.changePace).not.toHaveBeenCalled();
            }
            expect(encounter.handleStartEncounter).not.toHaveBeenCalled();
            // Non-combat advisory accept spawns no battle map: exactly one row,
            // shape byte-identical to pre-run-F (strict toEqual has no room for
            // a battleMap key — criterion: field absent when nothing spawns).
            // Chronicle-as-story (owner 2026-12-27): the fired event's
            // description prose rides every row that carries the event — the
            // combat twin's description-free event pins the opt-in negative
            // (no key when the event has no description).
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith({
                type: 'travel', action: 'event_accept', hex: { col: 10, row: 5 }, terrain: 'desert',
                weather: null, weatherIcon: null, eventType, eventTitle: 'Storm Front',
                eventDescription: 'The sky darkens to the horizon.',
            });
        });
    });

    describe('Event skip and reroll', () => {
        it.each([
            { handler: 'skipEvent', action: 'event_skip', btnTestId: 'event-skip', eventType: 'skirmish', eventTitle: 'Goblin Ambush', weather: 'Cloudy', description: 'Shapes move among the rocks a hundred yards ahead.', fired: undefined },
            { handler: 'rerollEvent', action: 'event_reroll', btnTestId: 'event-reroll', eventType: 'wild-magic', eventTitle: 'Wild Surge', weather: 'Fog', description: 'Magic crackles out of pattern around the camp.', fired: { event: { type: 'wild-magic', title: 'Wild Surge' } } },
        ])('handles $handler and logs the exact travel entry', ({ handler, action, btnTestId, eventType, eventTitle, weather, description, fired }) => {
            const addEntry = vi.fn();
            const tm = makeTravelMgmt({
                isTravelActive: true,
                pendingEvent: { type: eventType, title: eventTitle, description },
                // skipEvent always logs (no fired gate); rerollEvent mints the
                // event_reroll row ONLY on a fired descriptor (the refusal gate —
                // a null/undefined return changed no state and logs nothing), so
                // the fired side supplies a non-challenge descriptor here.
                [handler]: vi.fn(() => fired),
                currentPosition: { col: 12, row: 6 },
            });
            useTravelManagement.mockReturnValue(tm);
            useLog.mockReturnValue({ logEntries: [], initialized: true, addEntry });
            // The event hex carries authored terrain: skip/reroll rows must
            // name it exactly like the sibling accept/advance rows do
            // (bug-travel-event-skip-reroll-rows-null-terrain), and the fired
            // event's description prose rides the row (Chronicle-as-story,
            // owner 2026-12-27).
            useMapLoader.mockReturnValue(makeMapLoader({
                partyPosition: { col: 10, row: 5 },
                terrain: { '12,6': 'forest' },
                weather: { label: weather },
            }));
            render(<HexMap campaignName="test" mapName="test-map" />);
            fireEvent.click(screen.getByTestId(btnTestId));
            expect(tm[handler]).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith({
                type: 'travel', action, hex: { col: 12, row: 6 }, terrain: 'forest',
                weather, weatherIcon: null, eventType, eventTitle,
                eventDescription: description,
            });
        });

        it('a re-roll that lands on a challenge mints challenge_opened beside the event_reroll row', () => {
            const addEntry = vi.fn();
            const tm = makeTravelMgmt({
                isTravelActive: true,
                pendingEvent: { type: 'skirmish', title: 'Goblin Ambush' },
                // The hook contract: rerollEvent() returns the fired descriptor
                // (useTravelManagement — `{ challenge }` when the roll landed on
                // a skill challenge, null when the pool came up empty).
                rerollEvent: vi.fn(() => ({
                    challenge: { id: 'broken-wagon', kind: 'puzzle', title: 'The Broken Wagon', source: 'wander' },
                })),
                currentPosition: { col: 12, row: 6 },
            });
            useTravelManagement.mockReturnValue(tm);
            useLog.mockReturnValue({ logEntries: [], initialized: true, addEntry });
            useMapLoader.mockReturnValue(makeMapLoader({
                partyPosition: { col: 10, row: 5 },
                terrain: { '12,6': 'forest' },
                weather: { label: 'Cloudy' },
            }));
            render(<HexMap campaignName="test" mapName="test-map" />);
            fireEvent.click(screen.getByTestId('event-reroll'));
            // Both rows are synchronous and ordered: event_reroll retires the
            // old event, then challenge_opened speaks the new interrupt (the
            // row shape is owned by useTravelChallengeControls, real here).
            expect(addEntry.mock.calls.map(([e]) => e.action)).toEqual(['event_reroll', 'challenge_opened']);
            expect(addEntry).toHaveBeenNthCalledWith(2, {
                type: 'travel', action: 'challenge_opened',
                hex: { col: 12, row: 6 }, terrain: 'forest',
                weather: 'Cloudy', weatherIcon: null,
                challengeId: 'broken-wagon', challengeKind: 'puzzle',
                title: 'The Broken Wagon', source: 'wander',
                message: 'Challenge opened — "The Broken Wagon".',
            });
        });
    });

    describe('TravelPanel display-state forwarding', () => {
        // The panel's own inactive rendering is owned by TravelPanel.test.jsx and the
        // committed-face mount gate by HexMap.travel-toggle-adoption.test.jsx (real
        // useTravelToolSync); the command buttons' wiring is proven by this file's click
        // tests (camp / forced march / weather reroll) and HexMap.travel.test.jsx
        // (advance). What only lands here: the container forwards the session's
        // display state to the panel.
        it('forwards the travel session display state to TravelPanel', () => {
            useTravelManagement.mockReturnValue(makeTravelMgmt({
                isTravelActive: true,
                horseback: true,
                forcedMarchHours: 6,
                dailyBudget: 50,
                partyHasMaxExhaustion: true,
                eventFrequency: 'frequent',
            }));
            render(<HexMap campaignName="test" mapName="test-map" />);
            expect(screen.getByTestId('event-frequency')).toHaveTextContent('frequent');
            expect(screen.getByTestId('horseback')).toHaveTextContent('true');
            expect(screen.getByTestId('forced-march-hours')).toHaveTextContent('6');
            expect(screen.getByTestId('travel-daily-budget')).toHaveTextContent('50');
            expect(screen.getByTestId('party-max-exhaustion')).toHaveTextContent('true');
        });
    });

    // WeatherOverlay visibility describe dropped 2026-11-28: the weather→overlay pass-through is
    // pinned with real label content by HexMap.weather-mount.test.jsx ('…leaves the weather
    // untouched' / '…shows the persisted weather in the panel'), so both arms here only restated
    // the mock's own ternary. The mock stays to keep the real overlay off this harness.
});
