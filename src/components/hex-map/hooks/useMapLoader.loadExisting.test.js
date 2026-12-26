// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
/*
 * useMapLoader — existing-map load lane (applyExistingMap path).
 *
 * Owns here: when loadMapData resolves with a map, the hook requests it once
 * with campaign + map name, and the FULL post-load state equals the loaded
 * payload (one exact full toEqual, #786) with the VIEW pre-settled: the loader
 * now applies the old-default centering / clamp normalization itself (shared
 * hexViewMath, backlog 2026-11-12 VX) so HexMap's post-flip layout pass can no
 * longer re-dirty the baseline. The doc's OWN hexCols rides the same
 * assertion (a non-derived count proves adoption, §5=C), and the session seeds
 * storedViewRef with the settled bytes (the R-reset target). gridSize is a
 * canonical read — the doc's OWN field with NO fabricated default (fixpass#50
 * removal; config stays un-mocked). A doc carrying gridSize but no stored
 * hexCols derives the square-law count from its OWN grid (§5=C computed
 * default), and miPerHex stays deliberately un-invented; zoom clamps up to
 * MIN_ZOOM; the needsResetViewRef old-default quirk and blank-displayName
 * fallback behave as documented; the loaded flag flips as part of the
 * applied-state assertion.
 *
 * Lane map (do NOT duplicate across these files):
 * - post-load setters + envelope persistence        -> useMapLoader.api.test.js
 * - pre-load defaults + :189 pending-save guard     -> useMapLoader.init.test.js
 * - create-new-map bytes (miss / load reject :178)  -> useMapLoader.createNew.test.js
 * - travelInit derivation from loaded travelState     -> useMapLoader.travelState.test.js
 *
 * Honest scoping notes: fixtures use a constant mapName, so the #801
 * re-arm/re-claim seams are exercised by the in-place switch arms of
 * useMapLoader.api.test.js, not here. The characters-identity re-arm
 * (the load effect's OTHER dep) IS pinned by the first test below: a
 * fresh characters array re-fires the effect and the held-name guard
 * must swallow it — one GET per mount. The former mount-save race is FIXED in
 * the source (#800): the persistence guard is the `loading` state, whose flip
 * commit deterministically flushes this lane's loaded snapshot exactly once.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { cloneDeep } from 'lodash';
import useMapLoader from './useMapLoader.js';
import { DEFAULT_GRID_SIZE, hexColsForSquare, MIN_ZOOM } from '../../../config/outdoorConfig.js';
import { hexGridPixelBounds, clampHexPan, centerHexView, VIEW_RESET_ZOOM } from '../../../services/maps/hexViewMath.js';

// Fake only the transport seam (#791). Config, hexKey, and travelService run
// real; travelService's getDailyHexBudget executes for inactive fixtures but
// its result never surfaces here (travelInit derivation is the travelState
// lane's contract), so no numeric fixture drift is possible.
vi.mock('../../../services/maps/mapsService.js', () => ({
    loadMapData: vi.fn(),
    saveMapData: vi.fn(() => Promise.resolve()),
}));

import * as mapsService from '../../../services/maps/mapsService.js';

const CAMPAIGN = 'test-campaign';
const MAP = 'test-map';

const characters = [
    { name: 'Thorin' },
    { name: 'Gandalf' },
];

// Real-config square-law column count for DEFAULT_GRID_SIZE (30 → 26): the
// derivation a doc carrying gridSize but no stored hexCols lands on — driven
// by the doc's OWN grid, never a fabricated size (§5=C computed default).
const DEFAULT_HEX_COLS = hexColsForSquare(DEFAULT_GRID_SIZE);

// Real-config grid center for maps with no saved partyPosition (OFFSET
// {col,row} — the square-law board's centre).
const CENTER_POS = {
    col: Math.floor(DEFAULT_HEX_COLS / 2),
    row: Math.floor(DEFAULT_GRID_SIZE / 2),
};

// View bytes the loader pre-applies at mount (backlog 2026-11-12 VX): the
// old-default (0,0) pan settles to the shared centerHexView reset, everything
// else to the clamp — bit-identical to what HexMap's post-flip layout pass
// computes, so the view leg no longer re-dirties the baseline one commit late.
// hexCols is an EXPLICIT argument because the loader settles the view against
// the doc's own column count, never a gridSize derivation.
const settledView = (gridSize, hexCols, zoom, panX, panY) => {
    const z = Math.max(MIN_ZOOM, zoom);
    const p = clampHexPan(hexGridPixelBounds(hexCols, gridSize), z, panX, panY);
    return { zoom: z, panX: p.x, panY: p.y };
};
const centeredView = (gridSize, hexCols) => {
    const p = centerHexView(hexCols, gridSize, VIEW_RESET_ZOOM);
    return { zoom: VIEW_RESET_ZOOM, panX: p.x, panY: p.y };
};

// Renders the hook against a map whose load resolves and waits for the load
// to finish with waitFor (no fixed timers, #783) so post-load state is
// observed deterministically. The expectation is deep-cloned BEFORE render so
// assertions cannot be satisfied by the hook mutating the very object it
// stores in state (#710).
const renderLoadedMap = async (loaded, chars = characters) => {
    const expected = cloneDeep(loaded);
    mapsService.loadMapData.mockResolvedValue(loaded);
    const utils = renderHook(() => useMapLoader(CAMPAIGN, MAP, chars));
    await waitFor(() => expect(utils.result.current.loading).toBe(false));
    return { ...utils, expected };
};

// The full public state surface the load owns, captured as one object for a
// single exact full toEqual of the applied state.
const appliedState = (result) => ({
    loading: result.loading,
    mapData: result.mapData,
    gridSize: result.gridSize,
    hexCols: result.hexCols,
    miPerHex: result.miPerHex,
    terrain: result.terrain,
    rivers: result.rivers,
    roads: result.roads,
    pois: result.pois,
    zoom: result.zoom,
    panX: result.panX,
    panY: result.panY,
    marchingOrder: result.marchingOrder,
    partyPosition: result.partyPosition,
    weather: result.weather,
});

describe('useMapLoader - load existing map data', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    // characters rides the load effect's deps, so a fresh array identity
    // re-fires the effect — the held-name guard must swallow the re-fire
    // (one GET per mount; a re-request loop would thrash the transport).
    // A prop-less rerender() would prove nothing: identical deps never
    // re-run the effect, so the guard would stay unexercised.
    it('requests the existing map once with campaign and map name; a characters-identity re-render never re-arms the load', async () => {
        mapsService.loadMapData.mockResolvedValue({ gridSize: DEFAULT_GRID_SIZE });
        const { result, rerender } = renderHook(
            ({ chars }) => useMapLoader(CAMPAIGN, MAP, chars),
            { initialProps: { chars: characters } },
        );
        await waitFor(() => expect(result.current.loading).toBe(false));

        rerender({ chars: [...characters] });

        expect(mapsService.loadMapData).toHaveBeenCalledTimes(1);
        expect(mapsService.loadMapData).toHaveBeenCalledWith(CAMPAIGN, MAP);
    });

    it('applies the loaded bytes verbatim — full post-load state equals the loaded payload', async () => {
        const { result, expected } = await renderLoadedMap({
            type: 'cave',
            displayName: 'Frostpeak Wilderness',
            terrain: { '1,1': 'hills', '2,3': 'forest' },
            rivers: [{ hexes: ['2,2'] }],
            roads: [{ hexes: ['3,3'] }],
            pois: [{ name: 'Watchtower' }],
            gridSize: 12,
            // The doc's OWN column count — deliberately NOT hexColsForSquare(12)
            // (=10): proves the loader adopts the stored hexCols instead of
            // deriving it from gridSize (§5=C; the overview keeps its aspect).
            hexCols: 14,
            miPerHex: 6,
            zoom: 5,
            panX: 100,
            panY: 200,
            marchingOrder: ['Alaric', 'Serena'],
            partyPosition: { col: 7, row: 4 },
            weather: 'stormy',
            travelState: {},
        });

        expect(appliedState(result.current)).toEqual({
            loading: false,
            mapData: expected,
            gridSize: 12,
            hexCols: 14,
            miPerHex: 6,
            terrain: { '1,1': 'hills', '2,3': 'forest' },
            rivers: [{ hexes: ['2,2'] }],
            roads: [{ hexes: ['3,3'] }],
            pois: [{ name: 'Watchtower' }],
            // Every field lands verbatim EXCEPT the view, which the loader
            // pre-settles (clamp pass) to what HexMap's layout pass would
            // have normalized to one commit later — against the doc's OWN
            // hexCols (14), not a gridSize derivation.
            ...settledView(12, 14, 5, 100, 200),
            marchingOrder: ['Alaric', 'Serena'],
            partyPosition: { col: 7, row: 4 },
            weather: 'stormy',
        });
        expect(result.current.hexMapDisplayNameRef.current).toBe('Frostpeak Wilderness');
        // A saved non-(0, 0) pan is restored, so no view reset is requested.
        expect(result.current.needsResetViewRef.current).toBe(false);
        // R-reset target: the session seeds the settled view bytes the board
        // mounted on (the consumer contract is useZoomPan's resetView).
        expect(result.current.storedViewRef.current).toEqual(settledView(12, 14, 5, 100, 200));
    });

    // View-settling branches in one table. The gridSize-carrying
    // optional-fields-missing fixture is NOT a row here — the test below pins
    // its settled view and reset flag inside its one exact applied-state
    // toEqual.
    describe.each([
        {
            label: 'old default pan (0, 0): centers and keeps the reset pass armed',
            loaded: { gridSize: DEFAULT_GRID_SIZE, hexCols: DEFAULT_HEX_COLS, panX: 0, panY: 0 },
            expectedView: centeredView(DEFAULT_GRID_SIZE, DEFAULT_HEX_COLS),
            expectedReset: true,
        },
        {
            // Only an EXPLICIT (0, 0) is the old default: a single-axis zero
            // pan is a saved view, restored then clamped into coverage.
            label: 'saved single-axis pan: clamped, no reset',
            loaded: { gridSize: DEFAULT_GRID_SIZE, hexCols: DEFAULT_HEX_COLS, panX: 0, panY: 75 },
            expectedView: settledView(DEFAULT_GRID_SIZE, DEFAULT_HEX_COLS, MIN_ZOOM, 0, 75),
            expectedReset: false,
        },
        {
            label: 'saved zoom below MIN_ZOOM: clamped up, no reset',
            loaded: { gridSize: DEFAULT_GRID_SIZE, hexCols: DEFAULT_HEX_COLS, zoom: MIN_ZOOM - 1, panX: 40, panY: 60 },
            expectedView: settledView(DEFAULT_GRID_SIZE, DEFAULT_HEX_COLS, MIN_ZOOM - 1, 40, 60),
            expectedReset: false,
        },
        {
            // Blank-string displayName hits the same `|| mapName` fallback as
            // a missing one (pinned by the optional-fields-missing test below).
            label: 'blank displayName: falls back to the map name',
            loaded: { gridSize: DEFAULT_GRID_SIZE, hexCols: DEFAULT_HEX_COLS, displayName: '' },
            expectedView: settledView(DEFAULT_GRID_SIZE, DEFAULT_HEX_COLS, MIN_ZOOM, 0, 0),
            expectedReset: false,
        },
    ])('$label', ({ loaded, expectedView, expectedReset }) => {
        it('settles the view and claims the display name as documented', async () => {
            const { result } = await renderLoadedMap(loaded);

            expect({ zoom: result.current.zoom, panX: result.current.panX, panY: result.current.panY })
                .toEqual(expectedView);
            expect(result.current.needsResetViewRef.current).toBe(expectedReset);
            expect(result.current.hexMapDisplayNameRef.current).toBe(loaded.displayName || MAP);
        });
    });

    describe('map carrying its gridSize with every other optional field missing', () => {
        it('applies the geometry the doc carries, real-config defaults for the rest, and rebuilds the party from characters', async () => {
            const { result } = await renderLoadedMap({ gridSize: DEFAULT_GRID_SIZE });

            expect(appliedState(result.current)).toEqual({
                loading: false,
                // The loader stamps `type` onto the doc it holds — the fixture
                // carries its OWN gridSize (canonical read, no fabricated
                // default), so the stored bytes ride mapData as-is.
                mapData: { type: 'outdoor', gridSize: DEFAULT_GRID_SIZE },
                gridSize: DEFAULT_GRID_SIZE,
                // No stored hexCols → the square-law derivation from the doc's
                // OWN gridSize (§5=C computed default — never a default size).
                hexCols: DEFAULT_HEX_COLS,
                // miPerHex deliberately stays undefined: every stored doc
                // carries its scale and the loader invents none (no-legacy
                // law, 2026-12-08) — pinned explicitly, not by toEqual's
                // undefined-≡-missing leniency.
                miPerHex: undefined,
                terrain: {},
                rivers: [],
                roads: [],
                pois: [],
                ...settledView(DEFAULT_GRID_SIZE, DEFAULT_HEX_COLS, MIN_ZOOM, 0, 0),
                marchingOrder: ['Thorin', 'Gandalf'],
                partyPosition: CENTER_POS,
                weather: null,
            });
            expect(result.current.hexMapDisplayNameRef.current).toBe(MAP);
            // Missing pan bytes are not explicit (0, 0) — documented current
            // behavior: no view reset is requested.
            expect(result.current.needsResetViewRef.current).toBe(false);
        });

        it('leaves marchingOrder empty without characters, still centering partyPosition', async () => {
            const { result } = await renderLoadedMap({ gridSize: DEFAULT_GRID_SIZE }, []);

            expect(result.current.marchingOrder).toEqual([]);
            // Existing-map path centers partyPosition from the grid even with
            // no party (the create path's null is owned by the createNew lane).
            expect(result.current.partyPosition).toEqual(CENTER_POS);
        });
    });
});
