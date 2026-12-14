// @maintained-by-ai 2026-12-12
/**
 * Regression lock for backlog map-fresh-fallback-silent (hex producer lane):
 * a named outdoor map whose load THROWS (404 "Map not found", abort, corrupt
 * JSON) fell through to createAndSaveNewMap, which POSTed immediately —
 * resurrecting the corrupt/dead file on a ZERO-edit open, with only a
 * console.error as the trace.
 *
 * Locked here (mirrors the indoor useMapLoader.rejected-load.test.js):
 *   1. rejected load ⇒ fresh editor renders, the user-facing
 *      `Could not load "<map>"` notice fires, and NOTHING is written across
 *      the debounce window and unmount — including the needsResetViewRef
 *      zoom/pan centering drift, which is view-only normalization and gets
 *      ADOPTED into the dirty baseline instead of PUT;
 *   2. the first REAL edit (terrain) persists exactly once to the same map
 *      name — user intent re-creates the document on purpose;
 *   3. ONLY the rejected lane speaks: the falsy-resolve "no document yet"
 *      create lane and a successful load both stay silent (no notice, no
 *      console error);
 *   4. a threaded display name is the notice's name (the slug fallback is
 *      pinned by test 1), and a display-name or callback identity change
 *      never re-arms the whole-document load.
 *
 * Lane map (do NOT duplicate): exact fresh-create payload + create-save
 * census → useMapLoader.createNew.test.js; settled-doc zero-PUT census →
 * useMapLoader.api.test.js; loaded-field application →
 * useMapLoader.loadExisting.test.js; notice copy bytes →
 * services/maps/mapLoadNotice.test.js; HexMap's toast-slot seam →
 * HexMap.load-rejected-toast.test.jsx.
 *
 * Console loudness is kept pinned (no-silent-fallback law fix#337S #798).
 * Harness mirrors useMapLoader.createNew.test.js (fake timers, spies on the
 * mapsService transport seam).
 */
import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import useMapLoader from './useMapLoader.js';
import * as mapsService from '../../../services/maps/mapsService.js';
import { buildMapLoadRejectedNotice } from '../../../services/maps/mapLoadNotice.js';
import { hexKey } from '../../../services/maps/hexMapUtils.js';

// Fake only the transport seam — config, hexKey, travelService and the
// notice builder run real.
vi.mock('../../../services/maps/mapsService.js', () => ({
    loadMapData: vi.fn(),
    saveMapData: vi.fn(() => Promise.resolve()),
}));

const CAMPAIGN = 'test-campaign';
const MAP = 'qa-hex-dead';
const CHARACTERS = [{ name: 'Thorin' }];

describe('hex useMapLoader — rejected-load fallback (notice + zero-PUT gate)', () => {
    let noticeSpy;
    let consoleErrorSpy;

    beforeEach(() => {
        vi.clearAllMocks();
        vi.useFakeTimers();
        noticeSpy = vi.fn();
        consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        mapsService.saveMapData.mockResolvedValue({});
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    const renderLoader = (mapDisplayName) =>
        renderHook(() => useMapLoader(CAMPAIGN, MAP, CHARACTERS, noticeSpy, mapDisplayName));

    const settleLoad = async () => {
        await act(async () => {});
    };

    it('rejected load: renders the fresh editor, fires the slug notice, and writes NOTHING — view-normalize drift included — across debounce and unmount', async () => {
        mapsService.loadMapData.mockRejectedValue(new Error('Map not found'));

        const { result, unmount } = renderLoader();
        await settleLoad();

        // Fresh editor renders: outdoor-shaped blank document, view reset armed.
        expect(result.current.loading).toBe(false);
        expect(result.current.mapData.type).toBe('outdoor');
        expect(result.current.needsResetViewRef.current).toBe(true);

        // Loud console honesty is kept (fix#337S #798)…
        expect(consoleErrorSpy).toHaveBeenCalledWith(
            expect.stringContaining('Failed to load'),
            expect.any(Error),
        );
        // …and the user now sees it too (backlog map-fresh-fallback-silent).
        // No display name threaded ⇒ the slug is the notice's name (the
        // display-name variant is pinned below).
        expect(noticeSpy).toHaveBeenCalledTimes(1);
        expect(noticeSpy).toHaveBeenCalledWith(buildMapLoadRejectedNotice(MAP));

        // HexMap's needsResetViewRef layout effect rewrites zoom/pan one
        // commit after the loading flip. That drift is normalization, not
        // intent — the baseline adopts it and the document still writes
        // nothing (a PUT here would resurrect the corrupt file).
        act(() => {
            result.current.setZoom(2);
            result.current.setPanX(753.4);
            result.current.setPanY(-120.7);
        });

        // The createAndSaveNewMap POST that resurrected the dead file is GONE
        // — zero writes across the debounce window and unmount.
        await act(async () => { vi.advanceTimersByTime(5000); });
        expect(mapsService.saveMapData).not.toHaveBeenCalled();
        unmount(); // unmount flush must find nothing pending under the dead name
        expect(mapsService.saveMapData).not.toHaveBeenCalled();
    });

    it('the first REAL edit after the fallback persists exactly once to the same map name', async () => {
        mapsService.loadMapData.mockRejectedValue(new Error('Map not found'));

        const { result } = renderLoader();
        await settleLoad();
        await act(async () => { vi.advanceTimersByTime(2000); });
        expect(mapsService.saveMapData).not.toHaveBeenCalled();

        // A real terrain stroke (user intent) re-creates the document through
        // the normal debounced full-envelope lane.
        act(() => {
            result.current.setTerrain(prev => ({ ...prev, [hexKey(1, 1)]: 'forest' }));
        });
        expect(mapsService.saveMapData).not.toHaveBeenCalled(); // debounced, not immediate

        await act(async () => { vi.advanceTimersByTime(1500); });
        expect(mapsService.saveMapData).toHaveBeenCalledTimes(1);
        expect(mapsService.saveMapData).toHaveBeenCalledWith(CAMPAIGN, MAP, expect.objectContaining({
            type: 'outdoor',
            displayName: MAP,
            terrain: expect.objectContaining({ [hexKey(1, 1)]: 'forest' }),
        }));
    });

    // Backlog map-fresh-fallback-silent, contrast legs: the notice belongs to
    // the REJECTED lane ONLY. The falsy-resolve "no document yet" create lane
    // is legitimate and direct-saves once; a successful load applies quietly.
    // Save censuses/payloads live in useMapLoader.createNew.test.js and
    // useMapLoader.api.test.js — the counts here (null = not asserted: the
    // unsettled fixture's settling write is api.test.js territory) are only
    // lane-execution witnesses so a no-op hook cannot pass vacuously.
    it.each([
        ['falsy-resolve "no document yet" create lane', null, 1],
        // A real doc shape: the census'd canonical geometry (gridSize + the
        // doc's own hexCols) — the loader fabricates neither (fixpass#50).
        ['successful load', { type: 'outdoor', displayName: 'Good Map', terrain: {}, gridSize: 12, hexCols: 10 }, null],
    ])('%s stays silent: no notice, no console error', async (_label, resolved, expectedSaves) => {
        mapsService.loadMapData.mockResolvedValue(resolved);

        renderLoader();
        await settleLoad();
        await act(async () => { vi.advanceTimersByTime(2000); });

        // Lane-execution witness: the load ran under the live name.
        expect(mapsService.loadMapData).toHaveBeenCalledWith(CAMPAIGN, MAP);
        if (expectedSaves !== null) {
            expect(mapsService.saveMapData).toHaveBeenCalledTimes(expectedSaves);
        }
        expect(noticeSpy).not.toHaveBeenCalled();
        expect(consoleErrorSpy).not.toHaveBeenCalled();
    });

    // Backlog map-load-notice-slug-naming: the list row / document display
    // name threads in as the 5th arg so the hex notice reads
    // `Could not load "QA Hex Live"` — test 1, rendered WITHOUT a display
    // name, pins the slug fallback.
    it('rejected load with a threaded display name: notice quotes the DISPLAY name, and a name or callback identity change never re-arms the load', async () => {
        mapsService.loadMapData.mockRejectedValue(new Error('Map not found'));

        const { rerender } = renderHook(
            ({ mapDisplayName, onLoadRejected }) =>
                useMapLoader(CAMPAIGN, MAP, CHARACTERS, onLoadRejected, mapDisplayName),
            { initialProps: { mapDisplayName: 'QA Hex Live', onLoadRejected: noticeSpy } },
        );
        await settleLoad();

        expect(noticeSpy).toHaveBeenCalledTimes(1);
        expect(noticeSpy).toHaveBeenCalledWith(buildMapLoadRejectedNotice('QA Hex Live'));

        // The display name is notice-only data and the callback rides a ref:
        // a rename / fresh inline-arrow re-render must NOT re-fire the
        // whole-document reload nor double the notice.
        rerender({ mapDisplayName: 'Renamed Row', onLoadRejected: (msg) => noticeSpy(msg) });
        await settleLoad();
        expect(mapsService.loadMapData).toHaveBeenCalledTimes(1);
        expect(noticeSpy).toHaveBeenCalledTimes(1);
    });
});