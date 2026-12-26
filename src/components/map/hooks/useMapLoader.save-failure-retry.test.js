// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-05
/**
 * Regression lock for bug-map-autosave-silent-write-loss: the indoor board's
 * debounced whole-document PUT used to pop the pending doc off the queue and
 * advance the last-saved baseline BEFORE the network settled, so a rejected
 * save (dropped network, server restart, lock/403) was never re-attempted —
 * the board kept rendering the optimistic edit while the disk held the old
 * document, with zero visible feedback and TWO red console lines per failure.
 *
 * Locked here (the exact face that was broken):
 *  1. a rejected document stays queued and is re-attempted on a bounded
 *     backoff ladder (2s, 4s, … capped) until a flush succeeds;
 *  2. the lane surfaces a visible failure state (saveFailed → the board's
 *     MapSaveStatus strip) that clears on the next successful flush;
 *  3. the baseline moves ONLY on success — reverting a rejected edit back to
 *     the bytes the server actually holds writes nothing (the old pre-resolution
 *     claim made the reverted doc look dirty);
 *  4. the loader logs NOTHING on a failed leg: mapsService owns the single
 *     service line (planner dedupe law 7e7e872ac / 0ed1f5bb8);
 *  5. the ladder is bounded — past the cap no timer fires, and retrySave()
 *     (the strip's Retry control) forces one more attempt through the same
 *     chokepoint.
 *
 * Sibling lanes (NOT re-pinned here): debounce/zero-delta census →
 * useMapLoader.test.js; rejected-load + create payload →
 * useMapLoader.rejected-load.test.js; isLocalhost gate →
 * useMapLoader.read-only.test.js; keepalive unload →
 * useMapLoader.pagehide-flush.test.js.
 *
 * Harness mirrors useMapLoader.test.js (fake timers — authored debounce timers
 * are the permitted save-debounce category, real gridSize state, spies on
 * mapsService so only write traffic is visible).
 */
import { useState } from 'react';
import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import useMapLoader from './useMapLoader.js';
import * as mapsService from '../../../services/maps/mapsService.js';
import { DEFAULT_GRID_SIZE } from '../../../config/mapConfig.js';

const CAMPAIGN = 'test-campaign';
const MAP = 'qaz-save-sandbox';
const SAVED_WALLS = ['1,1'];

describe('useMapLoader — rejected autosave retries, stays visible, single log line', () => {
  let saveMapDataSpy;
  let consoleErrorSpy;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(mapsService, 'loadMapData').mockResolvedValue({
      players: [{ name: 'Thorin' }],
      walls: SAVED_WALLS,
      placedItems: [],
      gridSize: 40,
      revealed: [],
    });
    saveMapDataSpy = vi.spyOn(mapsService, 'saveMapData').mockResolvedValue({});
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const renderLoader = () =>
    renderHook((props) => {
      const [gridSize, setGridSize] = useState(DEFAULT_GRID_SIZE);
      return { ...useMapLoader({ ...props, gridSize, setGridSize }), gridSize };
    }, { initialProps: { campaignName: CAMPAIGN, characters: [], mapName: MAP, isLocalhost: true } });

  // Quiet open: the loaded document seeds the baseline, so nothing is queued.
  const loadQuiet = async () => {
    await act(async () => { vi.advanceTimersByTime(1500); });
    expect(saveMapDataSpy).not.toHaveBeenCalled();
  };

  const paint = (result, cell) =>
    act(() => result.current.setMapData(prev => ({ ...prev, walls: new Set([...prev.walls, cell]) })));

  const failNextSaves = () =>
    saveMapDataSpy.mockRejectedValue(new TypeError('Failed to fetch'));

  // Fake timers only run what the CLOCK actually crosses: the retry timer is
  // armed inside a promise callback, i.e. in the microtask gap between ticks.
  // A single big advanceTimersByTime would settle the rejection after the clock
  // had already jumped past every rung, so long legs walk the clock in steps.
  const walkTimers = async (total, step = 1000) => {
    for (let elapsed = 0; elapsed < total; elapsed += step) {
      await act(async () => { vi.advanceTimersByTime(step); });
    }
  };

  it('keeps a rejected document queued and retries it on the backoff ladder until a flush lands', async () => {
    const { result } = renderLoader();
    await loadQuiet();
    failNextSaves();

    paint(result, '9,9');
    await act(async () => { vi.advanceTimersByTime(1000); });
    expect(saveMapDataSpy).toHaveBeenCalledTimes(1);
    // The board's honest flag: the disk does NOT hold what it renders.
    expect(result.current.saveFailed).toBe(true);

    // Retry rung 1 = 2s (not the 1s autosave debounce), rung 2 = 4s, each
    // carrying the same unsaved document.
    await act(async () => { vi.advanceTimersByTime(1999); });
    expect(saveMapDataSpy).toHaveBeenCalledTimes(1);
    await act(async () => { vi.advanceTimersByTime(1); });
    expect(saveMapDataSpy).toHaveBeenCalledTimes(2);
    expect(saveMapDataSpy.mock.calls[1][2].walls).toEqual([...SAVED_WALLS, '9,9']);
    await act(async () => { vi.advanceTimersByTime(3999); });
    expect(saveMapDataSpy).toHaveBeenCalledTimes(2);
    await act(async () => { vi.advanceTimersByTime(1); });
    expect(saveMapDataSpy).toHaveBeenCalledTimes(3);
    // Rungs 1–2 burned, five left: still the generic mid-ladder face.
    expect(result.current.saveRetryExhausted).toBe(false);

    // Server comes back: the retry lands and the failure state clears itself.
    saveMapDataSpy.mockResolvedValue({});
    await act(async () => { vi.advanceTimersByTime(8000); });
    expect(saveMapDataSpy.mock.calls.length).toBeGreaterThan(3);
    expect(result.current.saveFailed).toBe(false);
    expect(result.current.saveRetryExhausted).toBe(false);

    // Settled: the saved document replays nothing.
    const settled = saveMapDataSpy.mock.calls.length;
    await act(async () => { vi.advanceTimersByTime(30000); });
    expect(saveMapDataSpy).toHaveBeenCalledTimes(settled);
  });

  it('moves the baseline only on success — reverting a rejected edit back to the saved bytes writes nothing', async () => {
    const { result } = renderLoader();
    await loadQuiet();
    failNextSaves();

    paint(result, '9,9');
    await act(async () => { vi.advanceTimersByTime(1000); });
    expect(saveMapDataSpy).toHaveBeenCalledTimes(1);

    // Undo the stroke: the doc now matches what the SERVER holds. Because the
    // failed flush never claimed the unsaved bytes as saved, the queue drops
    // and the retry ladder dies with the reverted edit.
    await act(() => result.current.setMapData(prev => ({
      ...prev,
      walls: new Set(Array.from(prev.walls).filter(w => w !== '9,9')),
    })));
    await walkTimers(60000);
    expect(saveMapDataSpy).toHaveBeenCalledTimes(1);
    expect(result.current.saveFailed).toBe(true);
  });

  it('logs nothing from the loader on a failed leg — mapsService owns the one console line', async () => {
    const { result } = renderLoader();
    await loadQuiet();
    failNextSaves();

    paint(result, '8,8');
    await walkTimers(30000);

    expect(saveMapDataSpy.mock.calls.length).toBeGreaterThan(1);
    const loaderLines = consoleErrorSpy.mock.calls
      .map(args => args.join(' '))
      .filter(line => /Failed to save (initial )?map data/i.test(line));
    expect(loaderLines).toEqual([]);
  });

  it('caps the ladder and lets the strip’s Retry force one more attempt through the same chokepoint', async () => {
    const { result } = renderLoader();
    await loadQuiet();
    failNextSaves();

    paint(result, '7,7');
    await act(async () => { vi.advanceTimersByTime(1000); });
    // Mid-ladder (rung 1 of 6): the strip keeps the generic "still trying"
    // face — saveRetryExhausted only flips when the final rung fails
    // (backlog 2026-12-05 run BE).
    expect(result.current.saveRetryExhausted).toBe(false);
    await walkTimers(120000);
    const attempts = saveMapDataSpy.mock.calls.length;
    // 1 debounce + 6 backoff rungs, then silence: no timer floods a hard-offline
    // tab forever (the document stays queued behind the visible strip).
    expect(attempts).toBe(7);
    // Exhausted: real state (not ref-only) the shared strip branches its
    // stopped-retries copy on — no further automatic attempt will ever fire.
    expect(result.current.saveRetryExhausted).toBe(true);
    await walkTimers(120000);
    expect(saveMapDataSpy).toHaveBeenCalledTimes(attempts);
    expect(result.current.saveRetryExhausted).toBe(true);

    await act(async () => { result.current.retrySave(); });
    expect(saveMapDataSpy).toHaveBeenCalledTimes(attempts + 1);
    expect(result.current.saveFailed).toBe(true);
    // The click clears the cap — the strip drops back to the generic face the
    // instant the fresh ladder starts running.
    expect(result.current.saveRetryExhausted).toBe(false);

    // The ladder restarted, so a fresh edit's document goes out on the normal
    // debounce and the strip clears when that write lands.
    saveMapDataSpy.mockResolvedValue({});
    paint(result, '7,8');
    // The retry's rejection settles one microtask AFTER the fresh stroke
    // queued its own document, so the next ladder rung carries the NEWER whole
    // doc (superseded bytes are never re-sent) and the strip clears with it.
    await walkTimers(6000);
    expect(saveMapDataSpy.mock.calls.at(-1)[2].walls).toEqual([...SAVED_WALLS, '7,7', '7,8']);
    expect(result.current.saveFailed).toBe(false);
    expect(result.current.saveRetryExhausted).toBe(false);
  });

  // ─── 4xx fail-fast (backlog 2026-12-05 run BA) ────────────────────────────
  // The ladder above exists for TRANSIENT legs. A deterministic 4xx validator
  // refusal (400 shape/whitelist, 403 GM-guard) can never pass on the same
  // bytes, so every rung was a wasted red "Error saving map data:" line
  // (witnessed climbing past 14). The shared decision lives in
  // services/maps/mapSaveFailure.js; these pins lock the loader face.
  const REJECTION_400 = 'Map save rejected: unknown map field(s): bogusField — a map document may only carry known fields.';

  const rejectSavesWith4xx = () =>
    saveMapDataSpy.mockRejectedValue(Object.assign(new Error(REJECTION_400), { status: 400 }));

  it('fail-fasts a deterministic 4xx refusal: zero ladder re-knocks, strip names the server refusal', async () => {
    const { result } = renderLoader();
    await loadQuiet();
    rejectSavesWith4xx();

    paint(result, '9,9');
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
    const { result } = renderLoader();
    await loadQuiet();
    rejectSavesWith4xx();

    paint(result, '9,9');
    await act(async () => { vi.advanceTimersByTime(1000); });
    expect(saveMapDataSpy).toHaveBeenCalledTimes(1);

    result.current.retrySave();
    expect(saveMapDataSpy).toHaveBeenCalledTimes(2);
    // Still refused (same mapSaveFailureCopy face), and the refusal did NOT
    // restart the ladder — walking past every rung window adds nothing.
    expect(result.current.saveFailed).toBe(true);
    expect(result.current.saveFailureCopy).toBe(REJECTION_400);
    await walkTimers(120000);
    expect(saveMapDataSpy).toHaveBeenCalledTimes(2);
  });

  it('a 4xx fail-fast never wedges the lane — the next real edit flushes the latest bytes and clears the strip', async () => {
    const { result } = renderLoader();
    await loadQuiet();
    rejectSavesWith4xx();

    paint(result, '9,9');
    await act(async () => { vi.advanceTimersByTime(1000); });
    expect(saveMapDataSpy).toHaveBeenCalledTimes(1);

    // Server-side refusal stands, but the AUTHOR's next stroke supersedes the
    // poisoned queue: one debounced PUT carrying the NEW bytes lands, and the
    // failure state (flag + copy) clears with it.
    saveMapDataSpy.mockResolvedValue({});
    paint(result, '6,6');
    await act(async () => { vi.advanceTimersByTime(1000); });
    expect(saveMapDataSpy).toHaveBeenCalledTimes(2);
    expect(saveMapDataSpy.mock.calls[1][2].walls).toEqual([...SAVED_WALLS, '9,9', '6,6']);
    expect(result.current.saveFailed).toBe(false);
    expect(result.current.saveFailureCopy).toBeNull();
    await walkTimers(30000);
    expect(saveMapDataSpy).toHaveBeenCalledTimes(2);
  });
});
