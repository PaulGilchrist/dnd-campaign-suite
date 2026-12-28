// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 08:40:29
// HexMap × the travel challenge wiring (travel-events-expansion plan): the
// shared modal mounts from travel-activeChallenge on every origin; its Roll /
// Resolve presses dispatch through useTravelChallengeControls to the lanes
// hook and mint the canonical challenge_roll / challenge_resolved audit rows;
// the STEP seam that fires a challenge mints challenge_opened beside the
// plain advance row; the GM's Provoke Event mints event_provoke (+
// challenge_opened for a challenge). Mount/mock style mirrors
// HexMap.visitor-event-accept.test.jsx — the CONTROLS hook
// (useTravelChallengeControls, the audit-row author) runs REAL against a
// mocked travelMgmt (lane stubs are vi.fn returns) + addEntry.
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
// The REAL challenge modal (this suite pins HexMap's wiring to it); the panel
// is a minimal face exposing the Provoke press (the real panel has NO advance
// button anymore — the GM steps by clicking adjacent hexes on the board).
vi.mock('./TravelPanel.jsx', () => ({
    default: ({ isTravelActive, onProvokeEvent }) => (
        <div data-testid="travel-panel">
            {isTravelActive && typeof onProvokeEvent === 'function' && (
                <button data-testid="btn-provoke" onClick={onProvokeEvent}>Provoke</button>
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

const CHALLENGE = {
    type: 'challenge',
    id: 'plains-puzzle-wagon',
    title: 'The Broken Wagon',
    description: 'A wagon blocks the trail.',
    kind: 'puzzle',
    terrain: 'plains',
    source: 'wander',
    approaches: [
        { label: 'Lever it', ability: 'Strength', dc: 13, successText: 'Free.', failureText: 'Stuck.' },
        { label: 'Read it', ability: 'Intelligence', dc: 12, successText: 'Seen.', failureText: 'Missed.' },
    ],
    successesNeeded: 2, failuresAllowed: 2,
    successes: 0, failures: 0, attempts: [], outcome: null, grantedSuccess: false,
    onSuccess: { effects: [] },
    onPartial: { effects: [] },
    onFail: { effects: [] },
};

const ROLLER = { name: 'Thorn', computedStats: { abilities: [{ name: 'Strength', bonus: 3, skills: [] }] } };

function makeTravelMgmt(overrides = {}) {
    return {
        travelMode: 'paused', travelPace: 'normal',
        destination: { col: 4, row: 2 },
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

function renderHex({ isLocalhost = true, tm, hoverOverrides = {} }) {
    const addEntry = vi.fn();
    useMapLoader.mockReturnValue({
        loading: false, setMapData: vi.fn(),
        gridSize: 30, setGridSize: vi.fn(),
        // The loader's real return shape carries the document's column count
        // (square-law default for a hand-built fixture: 26 at gridSize 30).
        hexCols: 26, setHexCols: vi.fn(),
        terrain: { '10,5': 'plains', '4,2': 'plains' }, setTerrain: vi.fn(),
        rivers: [], setRivers: vi.fn(),
        roads: [], setRoads: vi.fn(),
        pois: [], setPois: vi.fn(),
        marchingOrder: [], setMarchingOrder: vi.fn(),
        partyPosition: { col: 10, row: 5 }, setPartyPosition: vi.fn(),
        weather: { label: 'Clear', icon: 'sun' }, setWeather: vi.fn(),
        travelInit: null, setTravelInit: vi.fn(),
        setTravelStateRef: vi.fn(),
        // Journey-trail contract fields (map-campaign-weave §4): the step
        // seam appends through appendJourneyTrail — the fixture must model the
        // loader's real return shape or handleStep throws on a mocked hook.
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
    useHexHover.mockReturnValue({ hoveredHex: null, setHoveredHex: vi.fn(), getHexFromEvent: vi.fn(), handleHexHover: vi.fn(), ...hoverOverrides });
    useTerrainPainting.mockReturnValue({ handleTerrainPointerDown: vi.fn(), handleTerrainPointerMove: vi.fn(), handleTerrainPointerUp: vi.fn() });
    usePoiManagement.mockReturnValue({ selectedPoiMenu: null, setSelectedPoiMenu: vi.fn(), showRename: null, setShowRename: vi.fn(), poiDragging: null, roadStartPoiId: null, setRoadStartPoiId: vi.fn(), handlePoiPointerDown: vi.fn(), handlePoiPointerMove: vi.fn(), handlePoiPointerUp: vi.fn(), handlePoiContextMenu: vi.fn(), handleTogglePoiVisibility: vi.fn(), handleDeletePoi: vi.fn(), handleRenamePoi: vi.fn(), handleLinkMap: vi.fn(), handleUnlinkMap: vi.fn(), handleRemoveRoads: vi.fn() });
    useEncounterGeneration.mockReturnValue({ generateMonsterPlacements: vi.fn(() => []), handleStartEncounter: vi.fn(async () => null) });
    useHexMapSSESync.mockReturnValue({ handleSSEEvent: vi.fn() });
    useMonstersData.mockReturnValue({ monsters: [], loading: false, error: null });
    useTravelManagement.mockReturnValue(tm);
    useLog.mockReturnValue({ logEntries: [], initialized: true, addEntry });
    render(<HexMap campaignName="test" mapName="test-map" isLocalhost={isLocalhost} characters={[ROLLER]} localCharacterName="Thorn" />);
    fireEvent.click(screen.getByTestId('tool-travel'));
    return { tm, addEntry };
}

const travelRows = (addEntry) => addEntry.mock.calls.map(([e]) => e).filter((e) => e.type === 'travel');

describe('HexMap × travel challenge wiring', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('mounts the shared modal from travel-activeChallenge and rolls through the lane + audit row', () => {
        const rollChallengeApproach = vi.fn(() => ({
            attempt: { character: 'Thorn', approachIndex: 0, roll: 15, modifier: 3, total: 18, success: true, ability: 'Strength', dc: 13 },
            instance: CHALLENGE,
            outcome: null,
        }));
        const tm = makeTravelMgmt({ activeChallenge: CHALLENGE, rollChallengeApproach });
        const { addEntry } = renderHex({ tm });

        // The modal is up (every origin — server-first key).
        expect(screen.getByTestId('travel-challenge-modal')).toBeInTheDocument();
        fireEvent.click(screen.getByTestId('travel-challenge-roll-0'));

        // The press rolled this device's d20 and dispatched to the lane with the
        // device's roller identity.
        expect(rollChallengeApproach).toHaveBeenCalledWith(0, 'Thorn', 15);
        // One canonical challenge_roll audit row.
        const rows = travelRows(addEntry).filter((r) => r.action === 'challenge_roll');
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({
            challengeId: 'plains-puzzle-wagon',
            challengeKind: 'puzzle',
            title: 'The Broken Wagon',
            character: 'Thorn',
            ability: 'Strength',
            dc: 13,
            roll: 15,
            modifier: 3,
            total: 18,
            success: true,
        });
        expect(rows[0].message).toContain('rolled 15 + 3 = 18, success');
    });

    it('a refused roll toasts the reason and mints NO row', () => {
        const rollChallengeApproach = vi.fn(() => ({ refused: 'Thorn has already tried this approach.' }));
        const tm = makeTravelMgmt({ activeChallenge: CHALLENGE, rollChallengeApproach });
        const { addEntry } = renderHex({ tm });

        fireEvent.click(screen.getByTestId('travel-challenge-roll-0'));
        expect(screen.getByText('Thorn has already tried this approach.')).toBeInTheDocument();
        // A refused roll mints NO row of any kind (not merely no roll row).
        expect(travelRows(addEntry)).toHaveLength(0);
    });

    it('the GM resolve press applies the outcome + mints the challenge_resolved row', () => {
        const resolveChallenge = vi.fn(() => ({
            instance: CHALLENGE, outcome: 'success', effects: [], effectsSummary: 'no cost',
        }));
        const tm = makeTravelMgmt({ activeChallenge: CHALLENGE, resolveChallenge });
        const { addEntry } = renderHex({ isLocalhost: true, tm });

        fireEvent.click(screen.getByTestId('travel-challenge-resolve-success'));
        expect(resolveChallenge).toHaveBeenCalledWith('success');
        const rows = travelRows(addEntry).filter((r) => r.action === 'challenge_resolved');
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({
            challengeId: 'plains-puzzle-wagon', challengeKind: 'puzzle',
            title: 'The Broken Wagon', outcome: 'success',
        });
        expect(rows[0].message).toContain('The Broken Wagon');
    });

    it('a resolve the lane no-ops (nothing to resolve) mints NO row', () => {
        // The default lane stub returns null (the challenge was already cleared
        // on another device, or an unknown outcome) — the GM's press must not
        // fabricate an audit row from nothing (no-fallback law).
        const tm = makeTravelMgmt({ activeChallenge: CHALLENGE });
        const { addEntry } = renderHex({ tm });

        fireEvent.click(screen.getByTestId('travel-challenge-resolve-success'));
        expect(travelRows(addEntry)).toHaveLength(0);
    });

    it('a visitor sees NO adjudicate row (rolls only)', () => {
        const tm = makeTravelMgmt({ activeChallenge: CHALLENGE });
        renderHex({ isLocalhost: false, tm });
        expect(screen.getByTestId('travel-challenge-modal')).toBeInTheDocument();
        expect(screen.queryByTestId('travel-challenge-resolve-success')).not.toBeInTheDocument();
        // The visitor CAN still roll their own approach.
        expect(screen.getByTestId('travel-challenge-roll-0')).toBeEnabled();
    });

    it('a step that fires a challenge mints challenge_opened beside the plain advance row', () => {
        const stepToHex = vi.fn(() => ({ moved: true, challenge: CHALLENGE }));
        const tm = makeTravelMgmt({ stepToHex });
        // The step click resolves to an EAST neighbour of the party hex
        // ({col:11,row:5} is adjacent to {col:10,row:5}).
        const { addEntry } = renderHex({
            tm,
            hoverOverrides: { getHexFromEvent: vi.fn(() => ({ col: 11, row: 5 })) },
        });

        fireEvent.click(screen.getByTestId('hex-svg'));
        const rows = travelRows(addEntry);
        // The plain advance row (the party moved) — NOT advance_with_event.
        expect(rows.some((r) => r.action === 'advance')).toBe(true);
        expect(rows.some((r) => r.action === 'advance_with_event')).toBe(false);
        // …plus the challenge_opened row speaking the challenge.
        const opened = rows.filter((r) => r.action === 'challenge_opened');
        expect(opened).toHaveLength(1);
        expect(opened[0]).toMatchObject({ challengeId: 'plains-puzzle-wagon', title: 'The Broken Wagon', source: 'wander' });
        expect(opened[0].message).toContain('The Broken Wagon');
    });

    it('the GM Provoke press mints event_provoke (+ challenge_opened for a challenge)', () => {
        const provokeEvent = vi.fn(() => ({ challenge: CHALLENGE }));
        const tm = makeTravelMgmt({ provokeEvent });
        const { addEntry } = renderHex({ tm });

        fireEvent.click(screen.getByTestId('btn-provoke'));
        // The provoke dispatched on the party's current-hex terrain.
        expect(provokeEvent).toHaveBeenCalledWith('plains');
        const rows = travelRows(addEntry);
        const provoked = rows.filter((r) => r.action === 'event_provoke');
        expect(provoked).toHaveLength(1);
        expect(provoked[0]).toMatchObject({ eventType: 'challenge', eventTitle: 'The Broken Wagon' });
        expect(rows.filter((r) => r.action === 'challenge_opened')).toHaveLength(1);
    });

    it('a provoke that fires nothing toasts honestly and mints no row', () => {
        const provokeEvent = vi.fn(() => null);
        const tm = makeTravelMgmt({ provokeEvent });
        const { addEntry } = renderHex({ tm });

        fireEvent.click(screen.getByTestId('btn-provoke'));
        expect(screen.getByText(/No event available for this terrain/)).toBeInTheDocument();
        expect(travelRows(addEntry)).toHaveLength(0);
    });
});
