// @maintained-by-ai 2026-12-05
/**
 * Regression lock for the HEX twin of bug-map-autosave-silent-write-loss
 * (filed as bug-hex-map-unload-drops-pending-autosave's sibling face): the
 * outdoor board's debounced whole-document PUT used to pop the pending doc off
 * the queue and advance the last-saved baseline BEFORE the network settled, so
 * a rejected save (dropped network, server restart, lock/403) was never
 * re-attempted — the board kept rendering the optimistic edit while the disk
 * held the old document, with zero visible feedback and TWO red console lines
 * per failure. The pagehide keepalive law's twin file is
 * useMapLoader.pagehide-flush.test.js; THIS file locks the failure face:
 *
 *  1. a rejected document stays queued and is re-attempted on a bounded
 *     backoff ladder (2s, 4s, … capped) until a flush succeeds;
 *  2. the lane surfaces a visible failure state (saveFailed → the board's
 *     shared MapSaveStatus strip) that clears on the next successful flush;
 *  3. the baseline moves ONLY on success — reverting a rejected edit back to
 *     the bytes the server actually holds writes nothing (the old pre-resolution
 *     claim made the unsaved doc look saved);
 *  4. the loader logs NOTHING on a failed leg: mapsService owns the single
 *     service line (planner dedupe law 7e7e872ac / 0ed1f5bb8 — the old second
 *     line "Failed to save hex map data:" is dead);
 *  5. the ladder is bounded — past the cap no timer fires, and retrySave()
 *     (the strip's Retry control) forces one more attempt through the same
 *     chokepoint.
 *
 * Harness mirrors the sibling hex loader tests (fake timers — authored
 * debounce timers are the permitted save-debounce category; settled-doc
 * fixture ⇒ quiet open; spies on mapsService so only write traffic is
 * visible). Fake-timer ladder law: walk the clock in 1 s act steps, never one
 * big advance (the retry timer is armed inside a promise callback, i.e. in
 * the microtask gap between ticks).
 */
import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import useMapLoader from './useMapLoader.js';
import * as mapsService from '../../../services/maps/mapsService.js';
import { hexGridPixelBounds, clampHexPan } from '../../../services/maps/hexViewMath.js';

const CAMPAIGN = 'test-campaign';
const MAP = 'qa-hex-retry';
const CHARACTERS = [{ name: 'Thorin' }];
const SAVED_ORDER = ['Thorin'];

// Fully-settled outdoor document (zero PUTs on a quiet open).
const SETTLED_PAN = clampHexPan(hexGridPixelBounds(26, 30), 2, -100, -50);
const OUTDOOR_DOC = {
    type: 'outdoor',
    displayName: 'QA Hex Retry',
    gridSize: 30,
    hexCols: 26,
    terrain: { '30,15': 'plains' },
    rivers: [],
    roads: [],
    pois: [],
    zoom: 2,
    panX: SETTLED_PAN.x,
    panY: SETTLED_PAN.y,
    marchingOrder: SAVED_ORDER,
    partyPosition: { col: 30, row: 15 },
    weather: null,
    travelState: null,
};

describe('hex useMapLoader — rejected autosave retries, stays visible, single log line', () => {
    let saveMapDataSpy;
    let consoleErrorSpy;

    beforeEach(() => {
        vi.useFakeTimers();
        vi.spyOn(mapsService, 'loadMapData').mockResolvedValue(OUTDOOR_DOC);
        saveMapDataSpy = vi.spyOn(mapsService, 'saveMapData').mockResolvedValue({});
        consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    const renderHexLoader = () =>
        renderHook(() => useMapLoader(CAMPAIGN, MAP, CHARACTERS));

    // Quiet open: the loaded document seeds the baseline, so nothing is queued.
    const loadQuiet = async () => {
        await act(async () => { vi.advanceTimersByTime(1500); });
        expect(saveMapDataSpy).not.toHaveBeenCalled();
    };

    // Mirrors the marching-order editor's flip-commit: one whole-doc state edit.
    const reorder = (result, order) => act(() => result.current.setMarchingOrder(order));

    const failNextSaves = () =>
        saveMapDataSpy.mockRejectedValue(new TypeError('Failed to fetch'));

    const walkTimers = async (total, step = 1000) => {
        for (let elapsed = 0; elapsed < total; elapsed += step) {
            await act(async () => { vi.advanceTimersByTime(step); });
        }
    };

    it('keeps a rejected document queued and retries it on the backoff ladder until a flush lands', async () => {
        const { result } = renderHexLoader();
        await loadQuiet();
        failNextSaves();

        reorder(result, ['Gandalf', 'Thorin']);
        await act(async () => { vi.advanceTimersByTime(1000); });
        expect(saveMapDataSpy).toHaveBeenCalledTimes(1);
        // The board's honest flag: the disk does NOT hold what it renders.
        expect(result.current.saveFailed).toBe(true);
        // Mid-ladder (rung 1 of 6): still the generic "still trying" face
        // (backlog 2026-12-05 run BE, indoor twin).
        expect(result.current.saveRetryExhausted).toBe(false);

        // Retry rung 1 = 2s (not the 1s autosave debounce), rung 2 = 4s, each
        // carrying the same unsaved document.
        await act(async () => { vi.advanceTimersByTime(1999); });
        expect(saveMapDataSpy).toHaveBeenCalledTimes(1);
        await act(async () => { vi.advanceTimersByTime(1); });
        expect(saveMapDataSpy).toHaveBeenCalledTimes(2);
        expect(saveMapDataSpy.mock.calls[1][2].marchingOrder).toEqual(['Gandalf', 'Thorin']);
        await act(async () => { vi.advanceTimersByTime(3999); });
        expect(saveMapDataSpy).toHaveBeenCalledTimes(2);
        await act(async () => { vi.advanceTimersByTime(1); });
        expect(saveMapDataSpy).toHaveBeenCalledTimes(3);

        // Server comes back: the retry lands and the failure state clears itself.
        saveMapDataSpy.mockResolvedValue({});
        await walkTimers(8000);
        expect(saveMapDataSpy.mock.calls.length).toBeGreaterThan(3);
        expect(result.current.saveFailed).toBe(false);
        expect(result.current.saveRetryExhausted).toBe(false);

        // Settled: the saved document replays nothing.
        const settled = saveMapDataSpy.mock.calls.length;
        await walkTimers(30000);
        expect(saveMapDataSpy).toHaveBeenCalledTimes(settled);
    });

    it('moves the baseline only on success — reverting a rejected edit back to the saved bytes writes nothing', async () => {
        const { result } = renderHexLoader();
        await loadQuiet();
        failNextSaves();

        reorder(result, ['Gandalf', 'Thorin']);
        await act(async () => { vi.advanceTimersByTime(1000); });
        expect(saveMapDataSpy).toHaveBeenCalledTimes(1);

        // Undo the edit: the doc now matches what the SERVER holds. Because the
        // failed flush never claimed the unsaved bytes as saved, the queue
        // drops and the retry ladder dies with the reverted edit.
        reorder(result, SAVED_ORDER);
        await walkTimers(60000);
        expect(saveMapDataSpy).toHaveBeenCalledTimes(1);
        // The strip stays until a flush succeeds — a revert is not an ack.
        expect(result.current.saveFailed).toBe(true);
    });

    it('logs nothing from the loader on a failed leg — mapsService owns the one console line', async () => {
        const { result } = renderHexLoader();
        await loadQuiet();
        failNextSaves();

        reorder(result, ['Gandalf', 'Thorin']);
        await walkTimers(30000);

        expect(saveMapDataSpy.mock.calls.length).toBeGreaterThan(1);
        const loaderLines = consoleErrorSpy.mock.calls
            .map(args => args.join(' '))
            .filter(line => /Failed to save (initial )?(hex )?map data/i.test(line));
        expect(loaderLines).toEqual([]);
        expect(result.current.saveFailed).toBe(true);
    });

    it('caps the ladder and lets the strip’s Retry force one more attempt through the same chokepoint', async () => {
        const { result } = renderHexLoader();
        await loadQuiet();
        failNextSaves();

        reorder(result, ['Gandalf', 'Thorin']);
        await walkTimers(120000);
        const attempts = saveMapDataSpy.mock.calls.length;
        // 1 debounce + 6 backoff rungs, then silence: no timer floods a
        // hard-offline tab forever (the document stays queued behind the
        // visible strip).
        expect(attempts).toBe(7);
        // Exhausted: real state the shared strip branches its stopped-retries
        // copy on — no further automatic attempt will ever fire.
        expect(result.current.saveRetryExhausted).toBe(true);
        await walkTimers(120000);
        expect(saveMapDataSpy).toHaveBeenCalledTimes(attempts);
        expect(result.current.saveRetryExhausted).toBe(true);

        await act(async () => { result.current.retrySave(); });
        expect(saveMapDataSpy).toHaveBeenCalledTimes(attempts + 1);
        expect(result.current.saveFailed).toBe(true);
        // The click clears the cap, so the strip drops back to the generic
        // mid-ladder face the instant the fresh ladder starts running.
        expect(result.current.saveRetryExhausted).toBe(false);

        // The ladder restarted, so a fresh edit's document goes out on the
        // normal debounce and the strip clears when that write lands.
        saveMapDataSpy.mockResolvedValue({});
        reorder(result, ['Gandalf', 'Vax']);
        // The retry's rejection settles one microtask AFTER the fresh edit
        // queued its own document, so the next ladder rung carries the NEWER
        // whole doc (superseded bytes are never re-sent) and the strip clears
        // with it.
        await walkTimers(6000);
        expect(saveMapDataSpy.mock.calls.at(-1)[2].marchingOrder).toEqual(['Gandalf', 'Vax']);
        expect(result.current.saveFailed).toBe(false);
        expect(result.current.saveRetryExhausted).toBe(false);
    });

    // ─── 4xx fail-fast (backlog 2026-12-05 run BA, indoor twin) ─────────────
    // The ladder above exists for TRANSIENT legs. A deterministic 4xx
    // validator refusal (400 shape/whitelist, 403 GM-guard) can never pass on
    // the same bytes, so every rung was a wasted red "Error saving map data:"
    // line (witnessed climbing past 14). Shared decision:
    // services/maps/mapSaveFailure.js.
    const REJECTION_400 = 'Map save rejected: unknown map field(s): bogusField — a map document may only carry known fields.';

    const rejectSavesWith4xx = () =>
        saveMapDataSpy.mockRejectedValue(Object.assign(new Error(REJECTION_400), { status: 400 }));

    it('fail-fasts a deterministic 4xx refusal: zero ladder re-knocks, strip names the server refusal', async () => {
        const { result } = renderHexLoader();
        await loadQuiet();
        rejectSavesWith4xx();

        reorder(result, ['Gandalf', 'Thorin']);
        await act(async () => { vi.advanceTimersByTime(1000); });
        expect(saveMapDataSpy).toHaveBeenCalledTimes(1);
        // The strip stays visible and says WHY: the server copy naming the
        // rejected field, not the generic transient-failure string.
        expect(result.current.saveFailed).toBe(true);
        expect(result.current.saveFailureCopy).toBe(REJECTION_400);

        // No ladder: walk far past all six backoff windows — the queued doc is
        // never re-PUT on its own.
        await walkTimers(120000);
        expect(saveMapDataSpy).toHaveBeenCalledTimes(1);
    });

    it('the 4xx strip’s Retry re-PUTs exactly once and keeps the fail-fast face', async () => {
        const { result } = renderHexLoader();
        await loadQuiet();
        rejectSavesWith4xx();

        reorder(result, ['Gandalf', 'Thorin']);
        await act(async () => { vi.advanceTimersByTime(1000); });
        expect(saveMapDataSpy).toHaveBeenCalledTimes(1);

        result.current.retrySave();
        expect(saveMapDataSpy).toHaveBeenCalledTimes(2);
        // Still refused (same mapSaveFailureCopy face), and the refusal did
        // NOT restart the ladder — walking past every rung window adds nothing.
        expect(result.current.saveFailed).toBe(true);
        expect(result.current.saveFailureCopy).toBe(REJECTION_400);
        await walkTimers(120000);
        expect(saveMapDataSpy).toHaveBeenCalledTimes(2);
    });

    it('a 4xx fail-fast never wedges the lane — the next real edit flushes the latest bytes and clears the strip', async () => {
        const { result } = renderHexLoader();
        await loadQuiet();
        rejectSavesWith4xx();

        reorder(result, ['Gandalf', 'Thorin']);
        await act(async () => { vi.advanceTimersByTime(1000); });
        expect(saveMapDataSpy).toHaveBeenCalledTimes(1);

        // The refusal stands, but the author's next mutation supersedes the
        // poisoned queue: one debounced PUT carrying the NEW bytes lands, and
        // the failure state (flag + copy) clears with it.
        saveMapDataSpy.mockResolvedValue({});
        reorder(result, ['Gandalf', 'Vax']);
        await act(async () => { vi.advanceTimersByTime(1000); });
        expect(saveMapDataSpy).toHaveBeenCalledTimes(2);
        expect(saveMapDataSpy.mock.calls[1][2].marchingOrder).toEqual(['Gandalf', 'Vax']);
        expect(result.current.saveFailed).toBe(false);
        expect(result.current.saveFailureCopy).toBeNull();
        await walkTimers(30000);
        expect(saveMapDataSpy).toHaveBeenCalledTimes(2);
    });
});
