// @maintained-by-ai 2026-11-28
/*
 * useMapLoader — create-new-map lane (createAndSaveNewMap path).
 *
 * Owns here: when loadMapData MISSES (falsy resolve — the legitimate
 * "no document yet" lane), the hook builds a fresh outdoor map from the REAL
 * config defaults (DEFAULT_GRID_SIZE, hexColsForSquare, MIN_ZOOM,
 * DEFAULT_TERRAIN — not fixture-pinned numbers) and saves the exact create
 * payload; exposed state matches that payload byte-for-byte and an unmount
 * of the clean fresh document writes nothing; a rejected initial save stays
 * SILENT in the loader (mapsService owns the one line), raises the failure
 * strip, and requeues the full envelope onto the bounded retry ladder —
 * the first rung rides the 2 s backoff (not the 1000ms autosave debounce),
 * flushed deterministically under fake timers.
 * A load that THROWS (404/abort/corrupt) no longer creates-and-saves — that
 * render-only fallback lane is owned by useMapLoader.rejected-load.test.js.
 *
 * Lane map (do NOT duplicate across these files):
 * - post-load setters + envelope persistence        -> useMapLoader.api.test.js
 * - mount/load args + loaded-field application      -> useMapLoader.loadExisting.test.js
 * - pre-load defaults and ref seeding               -> useMapLoader.init.test.js
 * - travelInit derivation from loaded travelState   -> useMapLoader.travelState.test.js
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
// fresh state), for standalone exact pins.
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

    it('builds and saves the exact fresh outdoor map from config defaults when no data exists', async () => {
        const { result, unmount } = renderNewMap();
        await waitForLoad(result);

        // Exactly ONE write: the direct create-save. The loading-flip
        // envelope re-PUT is gated away (seeded baseline == envelope).
        expectFreshCreateSave();

        // Exposed state equals that payload exactly — full plains grid
        // (count, boundary keys, values), center party position, view reset.
        expect(result.current.mapData).toEqual(freshPayload());
        expect(result.current.terrain).toEqual(fullPlainsTerrain());
        expect(result.current.gridSize).toBe(DEFAULT_GRID_SIZE);
        expect(result.current.marchingOrder).toEqual(['Thorin', 'Gandalf']);
        expect(result.current.partyPosition).toEqual(CENTER_POS);
        expect(result.current.zoom).toBe(MIN_ZOOM);
        expect(result.current.panX).toBe(0);
        expect(result.current.panY).toBe(0);
        expect(result.current.needsResetViewRef.current).toBe(true);
        expect(result.current.rivers).toEqual([]);
        expect(result.current.weather).toBeNull();

        // Unmounting the clean fresh document (baseline seeded = envelope, no
        // pending queue) flushes NOTHING — the create-save stays the only
        // write across the whole mount/edit-free/unmount census.
        unmount();
        expect(mapsService.saveMapData).toHaveBeenCalledTimes(1);
    });

    it('leaves marchingOrder empty and partyPosition null when there are no characters', async () => {
        const { result } = renderNewMap([]);
        await waitForLoad(result);

        expectFreshCreateSave([]);
        expect(result.current.marchingOrder).toEqual([]);
        expect(result.current.partyPosition).toBeNull();
    });

    it('requeues onto the retry ladder when the initial save rejects — no loader console line, strip flag up, retry lands', async () => {
        vi.useFakeTimers();
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        // First (create) save rejects; the retry uses the factory default
        // (resolves) — clearAllMocks never undoes mockReturnValue chains.
        mapsService.saveMapData.mockRejectedValueOnce(new Error('Save failed'));

        const { result } = renderNewMap();
        await act(async () => {}); // load miss + rejected create-save settle, loading flips

        expect(result.current.loading).toBe(false);
        // Single-service-line dedupe law (indoor twin, bug-map-autosave-
        // silent-write-loss): mapsService owns the one console line per failed
        // leg; the loader logs NOTHING (the old "Failed to save initial hex
        // map data:" line is dead) and the board shows the failure strip.
        expect(errorSpy).not.toHaveBeenCalled();
        expect(result.current.saveFailed).toBe(true);
        // Failed create queues the full envelope onto the ladder — nothing
        // hits disk before the first backoff rung (2 s, not the 1 s debounce).
        const calls = mapsService.saveMapData.mock.calls;
        expect(calls).toHaveLength(1);
        expect(calls[0]).toEqual([CAMPAIGN, MAP, freshPayload()]);
        expect(result.current.mapData).toEqual(freshPayload());
        expect(result.current.marchingOrder).toEqual(['Thorin', 'Gandalf']);

        await act(async () => { vi.advanceTimersByTime(1999); });
        expect(calls).toHaveLength(1);
        await act(async () => { vi.advanceTimersByTime(1); });
        // At the rung the retry PUTs the full envelope — no silent data loss —
        // and the success branch clears the strip.
        expect(calls).toHaveLength(2);
        expect(calls[1]).toEqual([CAMPAIGN, MAP, freshEnvelope()]);
        expect(result.current.saveFailed).toBe(false);

        // The flush consumed the pending save: dwelling past the window adds
        // nothing.
        await act(async () => { vi.advanceTimersByTime(3000); });
        expect(calls).toHaveLength(2);
    });

    // #800 deferred arm, re-pinned for the dirty gate: hold the create-save
    // open past the setter flush, then resolve it — the loading flip only
    // happens after the save settles, and its persistence pass finds the
    // seeded baseline equal to its envelope ⇒ still exactly ONE save.
    it('stays at one save when the create-save resolves after the setter flush', async () => {
        let resolveSave;
        mapsService.saveMapData.mockReturnValue(new Promise(resolve => { resolveSave = resolve; }));

        const { result } = renderNewMap();
        // Let the fresh-state setters commit while the create-save is pending.
        await act(async () => {});
        expect(mapsService.saveMapData.mock.calls).toHaveLength(1);

        await act(async () => { resolveSave(); });
        await waitForLoad(result);
        // Give the loading-flush's passive effect its run.
        await act(async () => {});

        const calls = mapsService.saveMapData.mock.calls;
        expect(calls).toHaveLength(1);
        expect(calls[0]).toEqual([CAMPAIGN, MAP, freshPayload()]);
    });
});
