// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 14:05:24
/*
 * useMapLoader — journey trail lane (map-campaign-weave §4).
 *
 * Owns here: the PERSISTENT trail's loader contract — file seeding (trip-less
 * trail-only docs AND trip-carrying docs), the advance-seam append (state +
 * save-ref stamp + one debounced PUT), the deliberate GM reset (state + key
 * strip), the publisher-stamp legs (trip snapshot carries the trail; a null
 * exit over a non-empty trail publishes the trail-only object), SSE adoption
 * (render state converges and the save lane stays untouched — the quiet-board
 * zero-PUT contract — until the next local write stamps the adopted trail),
 * and the quiet-open census (a settled trail-only doc PUTs nothing).
 *
 * Lane map (do NOT duplicate across these files):
 * - travelInit derivation from loaded travelState -> useMapLoader.travelState.test.js
 * - setTravelStateRef/persistence general contract -> useMapLoader.api.test.js
 * - trip reconcile/quiet-adopt                    -> useMapLoader.quiet-adopt-reconcile.test.js
 * - the pure trail math (normalize-on-read, caps, dedupe, sync)
 *                                                  -> services/maps/journeyTrail.test.js
 *
 * Harness mirrors useMapLoader.api.test.js (transport + config mocked; the
 * hook's own state/reducer logic runs for real).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import useMapLoader from './useMapLoader.js';

vi.mock('../../../config/outdoorConfig.js', () => ({
    DEFAULT_GRID_SIZE: 10,
    DEFAULT_MI_PER_HEX: 6,
    hexColsForSquare: (rows) => Math.max(1, Math.round(rows * Math.sqrt(3) / 2)),
    MIN_ZOOM: 2,
    DEFAULT_TERRAIN: 'plains',
    HEX_SIZE: 30,
}));

vi.mock('../../../services/maps/mapsService.js', () => ({
    loadMapData: vi.fn(),
    saveMapData: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../services/campaign/travelService.js', () => ({
    getDailyHexBudget: vi.fn(() => 4),
}));

import * as mapsService from '../../../services/maps/mapsService.js';
import { hexGridPixelBounds, clampHexPan, HEX_FIT_VERSION } from '../../../services/maps/hexViewMath.js';
import { hexColsForSquare } from '../../../config/outdoorConfig.js';

const CAMPAIGN = 'test-campaign';
const MAP = 'test-map';

const settleAutosave = async () => {
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 1300)); });
};

const characters = [{ name: 'Thorin' }];

const PAN_12 = clampHexPan(hexGridPixelBounds(hexColsForSquare(12), 12), 3, 40, 60);

// SETTLED, FITTED trip-less document (the api.test.js fixture) — the
// travelState slot is the only variable each test sets.
const loadedMap = (travelState) => ({
    type: 'outdoor',
    displayName: 'Frostpeak Wilderness',
    terrain: { '1,1': 'hills' },
    rivers: [],
    roads: [],
    pois: [],
    placedEncounters: [],
    gridSize: 12,
    hexCols: hexColsForSquare(12),
    miPerHex: 6,
    zoom: 3,
    panX: PAN_12.x,
    panY: PAN_12.y,
    marchingOrder: [],
    partyPosition: { col: 7, row: 3 },
    weather: null,
    travelState,
    fitVersion: HEX_FIT_VERSION,
});

const renderLoaded = async (travelState) => {
    mapsService.loadMapData.mockResolvedValue(loadedMap(travelState));
    const { result } = renderHook(() => useMapLoader(CAMPAIGN, MAP, characters));
    await waitFor(() => expect(result.current.loading).toBe(false));
    return result;
};

const TRAIL = {
    visitedHexes: [{ col: 7, row: 3 }, { col: 8, row: 3 }],
    visitedPois: ['poi-1'],
};

describe('useMapLoader — journey trail seeding', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('a trip-less trail-only doc seeds the render state and CARRIES the trail bytes (quiet open PUTs nothing)', async () => {
        const result = await renderLoaded(TRAIL);

        expect(result.current.journeyTrail).toEqual(TRAIL);
        // The save ref holds the trail-only object — the first unrelated save
        // re-emits exactly the stored bytes (no clobber, no settling PUT).
        expect(result.current.travelStateRef.current).toEqual(TRAIL);
        await settleAutosave();
        expect(mapsService.saveMapData).not.toHaveBeenCalled();
    });

    it('a trip-carrying doc seeds the trail AND stamps it onto the adopted trip bytes', async () => {
        // The reduced publish-snapshot shape (owner ruling 2026-12-27): the
        // adopted trip bytes carry no path/pathIndex — the manual-step model
        // retired the path lane. The R5 believed position coerces to null when
        // the file carries none (Phase 2).
        const trip = { travelMode: 'traveling', travelPace: 'normal', destination: { col: 9, row: 3 }, accruedCost: 1, dailyBudget: 4, dayExhausted: false, forcedMarchHours: 0, believedPosition: null };
        const result = await renderLoaded({ ...trip, ...TRAIL });

        expect(result.current.journeyTrail).toEqual(TRAIL);
        expect(result.current.travelStateRef.current).toEqual({ ...trip, ...TRAIL });
        await settleAutosave();
        expect(mapsService.saveMapData).not.toHaveBeenCalled();
    });

    it('a pristine trip-less doc (null travelState) seeds the empty trail — byte-identical to before the weave', async () => {
        const result = await renderLoaded(null);

        expect(result.current.journeyTrail).toEqual({ visitedHexes: [], visitedPois: [] });
        expect(result.current.travelStateRef.current).toBeNull();
        await settleAutosave();
        expect(mapsService.saveMapData).not.toHaveBeenCalled();
    });
});

describe('useMapLoader — journey trail write lanes', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('appendJourneyTrail updates state + ref and persists the new trail in ONE debounced PUT', async () => {
        const result = await renderLoaded(null);
        mapsService.saveMapData.mockClear();

        act(() => {
            result.current.appendJourneyTrail({ hex: { col: 7, row: 3 }, poiIds: ['poi-1'] });
        });

        expect(result.current.journeyTrail).toEqual({
            visitedHexes: [{ col: 7, row: 3 }],
            visitedPois: ['poi-1'],
        });
        // No trip in flight: the ref carries the trail-only object.
        expect(result.current.travelStateRef.current).toEqual({
            visitedHexes: [{ col: 7, row: 3 }],
            visitedPois: ['poi-1'],
        });

        await settleAutosave();
        expect(mapsService.saveMapData).toHaveBeenCalledTimes(1);
        const [, , body] = mapsService.saveMapData.mock.calls[0];
        expect(body.travelState).toEqual({
            visitedHexes: [{ col: 7, row: 3 }],
            visitedPois: ['poi-1'],
        });
    });

    it('an append mid-trip stamps the trail onto the trip snapshot (the publisher never learns the trail exists)', async () => {
        const trip = { travelMode: 'traveling' };
        const result = await renderLoaded(null);
        mapsService.saveMapData.mockClear();

        act(() => {
            result.current.setTravelStateRef(trip);
            result.current.appendJourneyTrail({ hex: { col: 1, row: 0 } });
        });

        expect(result.current.travelStateRef.current).toEqual({ ...trip, visitedHexes: [{ col: 1, row: 0 }], visitedPois: [] });

        await settleAutosave();
        // The two version bumps (trip publish + append) coalesce into ONE PUT.
        expect(mapsService.saveMapData).toHaveBeenCalledTimes(1);
        const [, , body] = mapsService.saveMapData.mock.calls[0];
        expect(body.travelState).toEqual({ ...trip, visitedHexes: [{ col: 1, row: 0 }], visitedPois: [] });
    });

    it('the publisher null-exit over a non-empty trail publishes the trail-only object (arrival sheds the trip, keeps the trail)', async () => {
        const result = await renderLoaded(null);
        act(() => {
            result.current.appendJourneyTrail({ hex: { col: 2, row: 2 } });
        });

        // The trip exits: the publisher emits null (its no-trip contract)…
        act(() => { result.current.setTravelStateRef(null); });

        // …and the loader's stamp turns it into the trail-only object.
        expect(result.current.travelStateRef.current).toEqual({
            visitedHexes: [{ col: 2, row: 2 }],
            visitedPois: [],
        });
        expect(result.current.journeyTrail).toEqual({
            visitedHexes: [{ col: 2, row: 2 }],
            visitedPois: [],
        });

        // The stamped bytes PERSIST: the save lane emits the trail-only
        // object, not null (arrival sheds the trip but keeps the trail).
        await settleAutosave();
        expect(mapsService.saveMapData).toHaveBeenCalledTimes(1);
        const [, , body] = mapsService.saveMapData.mock.calls[0];
        expect(body.travelState).toEqual({
            visitedHexes: [{ col: 2, row: 2 }],
            visitedPois: [],
        });
    });

    it('resetJourneyTrail clears the state and strips the keys — a trip-less doc returns to the pristine null', async () => {
        const result = await renderLoaded(TRAIL);
        mapsService.saveMapData.mockClear();

        act(() => { result.current.resetJourneyTrail(); });

        expect(result.current.journeyTrail).toEqual({ visitedHexes: [], visitedPois: [] });
        expect(result.current.travelStateRef.current).toBeNull();

        await settleAutosave();
        expect(mapsService.saveMapData).toHaveBeenCalledTimes(1);
        const [, , body] = mapsService.saveMapData.mock.calls[0];
        expect(body.travelState).toBeNull();
    });

    it('resetJourneyTrail mid-trip keeps the trip fields minus the trail keys', async () => {
        const trip = { travelMode: 'traveling' };
        const result = await renderLoaded(null);
        act(() => {
            result.current.setTravelStateRef(trip);
            result.current.appendJourneyTrail({ hex: { col: 3, row: 3 } });
        });

        act(() => { result.current.resetJourneyTrail(); });

        expect(result.current.travelStateRef.current).toEqual(trip);
        expect(result.current.journeyTrail).toEqual({ visitedHexes: [], visitedPois: [] });

        // The persisted bytes keep the trip fields with the trail keys gone.
        await settleAutosave();
        expect(mapsService.saveMapData).toHaveBeenCalledTimes(1);
        const [, , body] = mapsService.saveMapData.mock.calls[0];
        expect(body.travelState).toEqual(trip);
    });
});

describe('useMapLoader — journey trail SSE adoption', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('a foreign append converges the render state and writes NOTHING — the NEXT local write stamps the adopted trail (quiet-board contract)', async () => {
        const result = await renderLoaded(null);
        mapsService.saveMapData.mockClear();

        act(() => {
            result.current.adoptJourneyTrailFromDoc({
                visitedHexes: [{ col: 5, row: 5 }],
                visitedPois: [],
            });
        });

        // Render state converges; the save lane is untouched — an adoption
        // alone never flushes (the quiet-board zero-PUT contract).
        expect(result.current.journeyTrail).toEqual({ visitedHexes: [{ col: 5, row: 5 }], visitedPois: [] });
        expect(result.current.travelStateRef.current).toBeNull();
        await settleAutosave();
        expect(mapsService.saveMapData).not.toHaveBeenCalled();

        // The adoption lives in the trail ref: the NEXT local write stamps it
        // through (adoption is not lost).
        act(() => {
            result.current.appendJourneyTrail({ hex: { col: 6, row: 5 } });
        });
        expect(result.current.journeyTrail.visitedHexes).toEqual([{ col: 5, row: 5 }, { col: 6, row: 5 }]);
        await settleAutosave();
        expect(mapsService.saveMapData).toHaveBeenCalledTimes(1);
        const [, , body] = mapsService.saveMapData.mock.calls[0];
        expect(body.travelState.visitedHexes).toEqual([{ col: 5, row: 5 }, { col: 6, row: 5 }]);
    });

    it('a null-travelState frame erases the render state (another tab\'s GM reset is honest)', async () => {
        const result = await renderLoaded(TRAIL);

        act(() => { result.current.adoptJourneyTrailFromDoc(null); });

        expect(result.current.journeyTrail).toEqual({ visitedHexes: [], visitedPois: [] });
    });

    it('an identical frame is a no-op (the equality guard keeps echo churn silent)', async () => {
        const result = await renderLoaded(TRAIL);
        const before = result.current.journeyTrail;

        act(() => { result.current.adoptJourneyTrailFromDoc(TRAIL); });

        expect(result.current.journeyTrail).toBe(before);
    });
});