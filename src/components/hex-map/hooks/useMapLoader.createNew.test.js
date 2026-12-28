// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 16:15:05
/*
 * useMapLoader — create-new-map lane (createAndSaveNewMap path).
 *
 * Owns here (three contracts):
 *  1. the fresh create renders from the REAL config defaults (DEFAULT_GRID_SIZE,
 *     hexColsForSquare, MIN_ZOOM, DEFAULT_TERRAIN — not fixture-pinned numbers),
 *     saves the exact create payload ONCE, and exposes state that matches that
 *     payload — proven with a DEFERRED create-save so the timing seams hold:
 *     setters commit while the save is pending (persistence lane writes
 *     nothing mid-flight), the loading flip only happens after it settles, its
 *     dirty-gate pass finds the seeded baseline equal to its envelope (zero
 *     second PUT), and an unmount of the clean fresh document writes nothing;
 *  2. the no-characters branch: the saved document carries an empty
 *     marchingOrder and a null partyPosition;
 *  3. a rejected initial save stays SILENT in the loader (mapsService owns the
 *     one console line), raises the failure strip, flips loading off, and
 *     requeues the FULL normalized envelope (not the raw create payload) onto
 *     the retry ladder — the ladder's own timing law (2 s first rung, caps,
 *     post-success quiescence) is owned by useMapLoader.save-failure-retry.test.js.
 * A load that THROWS (404/abort/corrupt) no longer creates-and-saves — that
 * render-only fallback lane is owned by useMapLoader.rejected-load.test.js.
 *
 * Lane map (do NOT duplicate across these files):
 * - post-load setters + envelope persistence        -> useMapLoader.api.test.js
 * - mount/load args + loaded-field application      -> useMapLoader.loadExisting.test.js
 * - pre-load defaults and ref seeding               -> useMapLoader.init.test.js
 * - travelInit derivation from loaded travelState   -> useMapLoader.travelState.test.js
 * - autosave retry ladder law (rungs, caps, quiescence) -> useMapLoader.save-failure-retry.test.js
 *
 * Honest scoping notes (known source bugs, not masked here): all fixtures
 * use a constant mapName, so the #801 seams (hexMapNameRef was never
 * updated after `useRef(mapName)`, dead-closing saves on an in-place
 * change) are exercised by the in-place switch arms of
 * useMapLoader.api.test.js, not here.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import useMapLoader from './useMapLoader.js';
import { DEFAULT_GRID_SIZE, DEFAULT_MI_PER_HEX, hexColsForSquare, MIN_ZOOM, DEFAULT_TERRAIN } from '../../../config/outdoorConfig.js';
import { hexKey } from '../../../services/maps/hexMapUtils.js';

// Fake only the transport seam — config, hexKey, and travelService run real
// (travelService is never invoked on the create path).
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

const COLS = hexColsForSquare(DEFAULT_GRID_SIZE);
const ROWS = DEFAULT_GRID_SIZE;
const CENTER_POS = { col: Math.floor(COLS / 2), row: Math.floor(ROWS / 2) };

const fullPlainsTerrain = () => {
    const terrain = {};
    for (let r = 0; r < ROWS; r++) {
        for (let q = 0; q < COLS; q++) {
            terrain[hexKey(q, r)] = DEFAULT_TERRAIN;
        }
    }
    return terrain;
};

// The exact payload createAndSaveNewMap hands to saveMapData (and stores as
// mapData): full grid of plains, defaults derived from real config.
const freshPayload = (chars = characters) => ({
    type: 'outdoor',
    gridSize: DEFAULT_GRID_SIZE,
    hexCols: COLS,
    miPerHex: DEFAULT_MI_PER_HEX,
    terrain: fullPlainsTerrain(),
    pois: [],
    roads: [],
    placedEncounters: [],
    zoom: MIN_ZOOM,
    marchingOrder: chars.map(c => c.name),
    partyPosition: chars.length > 0 ? CENTER_POS : null,
});

const renderNewMap = (chars = characters) =>
    renderHook(() => useMapLoader(CAMPAIGN, MAP, chars));

// The ONLY save a successful fresh create makes: the exact direct create-save
// fired inside createAndSaveNewMap. #800's second "mount envelope" write is
// gone — the post-create success seeds the persistence baseline with that
// envelope shape, so the loading-flip commit sees zero dirt and skips (dirty
// gate, backlog 2026-10-26 — also what keeps repeated mounts and a clean
// unmount at one write). The envelope's extra normalized slots
// (displayName/rivers/pan/weather/travelState) ride along with the next edit.
const expectFreshCreateSave = (chars = characters) => {
    const calls = mapsService.saveMapData.mock.calls;
    expect(calls).toHaveLength(1);
    expect(calls[0]).toEqual([CAMPAIGN, MAP, freshPayload(chars)]);
};

// Fresh envelope as the persistence effect writes it (mount snapshot of the
// fresh state), for the failed-create retry leg.
const freshEnvelope = (chars = characters) => ({
    ...freshPayload(chars),
    displayName: MAP,
    rivers: [],
    panX: 0,
    panY: 0,
    weather: null,
    travelState: null,
});

const waitForLoad = async (result) => {
    await waitFor(() => expect(result.current.loading).toBe(false));
};

describe('useMapLoader - creating new map', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mapsService.loadMapData.mockResolvedValue(null);
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    it('builds the exact fresh outdoor map and saves it exactly once, even when the create-save settles after the setter flush', async () => {
        // Hold the create-save open past the setter flush: the fresh-state
        // setters must commit while it is pending, and the loading flip (and
        // its persistence pass) may only happen after it settles. Once-only
        // mock so the factory default serves every other test.
        let resolveSave;
        mapsService.saveMapData.mockReturnValueOnce(
            new Promise(resolve => { resolveSave = resolve; }),
        );

        const { result, unmount } = renderNewMap();
        await act(async () => {}); // setters commit; create-save still on the wire

        // Exactly ONE write so far: the direct create-save. The persistence
        // lane is gated on `loading` and writes nothing mid-flight.
        const calls = mapsService.saveMapData.mock.calls;
        expect(calls).toHaveLength(1);
        expect(calls[0]).toEqual([CAMPAIGN, MAP, freshPayload()]);

        await act(async () => { resolveSave(); });
        await waitForLoad(result);
        await act(async () => {}); // give the loading-flip's persistence pass its run

        // The success seeded the dirty baseline with the envelope shape ⇒ the
        // flip commit sees zero dirt and skips: still exactly ONE save.
        expect(calls).toHaveLength(1);

        // Exposed state equals the payload: full plains grid, character
        // marching order, center party position, view-reset armed. (Slots
        // that merely restate initial state — zoom/pan/gridSize/rivers/
        // weather — are the init lane's contract, not re-pinned here.)
        expect(result.current.mapData).toEqual(freshPayload());
        expect(result.current.terrain).toEqual(fullPlainsTerrain());
        expect(result.current.marchingOrder).toEqual(['Thorin', 'Gandalf']);
        expect(result.current.partyPosition).toEqual(CENTER_POS);
        expect(result.current.needsResetViewRef.current).toBe(true);

        // Unmounting the clean fresh document (baseline seeded = envelope, no
        // pending queue) flushes NOTHING — the create-save stays the only
        // write across the whole mount/edit-free/unmount census.
        unmount();
        expect(mapsService.saveMapData).toHaveBeenCalledTimes(1);
    });

    it('saves a fresh map with an empty marching order and null party position when there are no characters', async () => {
        const { result } = renderNewMap([]);
        await waitForLoad(result);

        // The no-characters branch flows into the saved document itself…
        expectFreshCreateSave([]);
        // …and into the exposed state the board renders from (the wire payload
        // alone would miss a setter wired to the wrong source).
        expect(result.current.marchingOrder).toEqual([]);
        expect(result.current.partyPosition).toBeNull();
    });

    it('requeues the full envelope onto the retry ladder when the initial save rejects — loader silent, strip up, retry clears it', async () => {
        vi.useFakeTimers();
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        // First (create) save rejects; the retry uses the factory default
        // (resolves) — clearAllMocks never undoes Once-chains.
        mapsService.saveMapData.mockRejectedValueOnce(new Error('Save failed'));

        const { result } = renderNewMap();
        await act(async () => {}); // load miss + rejected create-save settle, loading flips

        // A failed create still flips loading off — the board must not spin forever.
        expect(result.current.loading).toBe(false);
        // Single-service-line dedupe law (bug-map-autosave-silent-write-loss
        // twin): mapsService owns the one console line per failed leg; the
        // loader logs NOTHING (the old "Failed to save initial hex map data:"
        // line is dead) and the board shows the failure strip.
        expect(errorSpy).not.toHaveBeenCalled();
        expect(result.current.saveFailed).toBe(true);
        // Failed create queues the document — nothing hits disk before the
        // first backoff rung.
        const calls = mapsService.saveMapData.mock.calls;
        expect(calls).toHaveLength(1);
        expect(calls[0]).toEqual([CAMPAIGN, MAP, freshPayload()]);

        // Walk 1 s act steps to the 2 s rung (the rung timing itself —
        // 2 s not the 1 s debounce, caps, quiescence — is pinned by
        // useMapLoader.save-failure-retry.test.js). The retry PUTs the FULL
        // normalized envelope — no silent data loss — and the success branch
        // clears the strip.
        await act(async () => { vi.advanceTimersByTime(1000); });
        expect(calls).toHaveLength(1);
        await act(async () => { vi.advanceTimersByTime(1000); });
        expect(calls).toHaveLength(2);
        expect(calls[1]).toEqual([CAMPAIGN, MAP, freshEnvelope()]);
        expect(result.current.saveFailed).toBe(false);
    });
});