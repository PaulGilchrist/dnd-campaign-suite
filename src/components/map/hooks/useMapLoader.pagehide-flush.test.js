// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 10:26:57
/**
 * Lane: map loader — pagehide keepalive flush (backlog 2026-11-24 QE).
 * Hard reload/tab-close mid-stroke (pointer DOWN, moves already in state) or
 * inside the 1s autosave debounce window used to silently drop the pending
 * document (witnessed: DOM 15 walls → reload → disk 12). The `pagehide`
 * listener must push the pending dirty doc through the unload-twin keepalive
 * PUT lane (saveMapDataKeepalive, mirrors soundOwner.js
 * releaseTvPresenceKeepalive), stay SILENT when nothing is dirty (zero extra
 * traffic on an idle mount + reload), and stay idempotent with the existing
 * pointer-up/debounce flushes (a doc already flushed must never double-PUT on
 * pagehide).
 *
 * Authored debounce timers = permitted save-debounce category (No-Game-Timers
 * allowlist); vi.useFakeTimers flushed deterministically like the sibling
 * useMapLoader.test.js. jsdom has no PageTransitionEvent, so the harness
 * dispatches a plain Event('pagehide') — the listener only cares about type.
 *
 * Deliberately NOT here (sibling lanes own them): the normal-lane PUT side of
 * the pointer-up/debounce/unmount flushes (useMapLoader.test.js) and the
 * read-only gate itself (useMapLoader.read-only.test.js) — only its pagehide
 * seam lives in this file. Listener-removal-on-unmount is unobservable through
 * the public surface: the unmount flush always consumes the pending doc first,
 * so even a leaked listener would PUT nothing — asserted nowhere, by design.
 */
import { useState } from 'react';
import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import useMapLoader from './useMapLoader.js';
import * as mapsService from '../../../services/maps/mapsService.js';
import { DEFAULT_GRID_SIZE } from '../../../config/mapConfig.js';

const CAMPAIGN = 'test-campaign';
const MAP = 'qa-flush-map';

const dispatchPageHide = () => {
  act(() => {
    window.dispatchEvent(new Event('pagehide'));
  });
};

describe('useMapLoader pagehide keepalive flush', () => {
  let saveMapDataSpy;
  let keepaliveSpy;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(mapsService, 'loadMapData').mockResolvedValue({
      players: [],
      walls: ['1,1', '1,2', '1,3'],
      placedItems: [],
      gridSize: 40,
      revealed: [],
    });
    saveMapDataSpy = vi.spyOn(mapsService, 'saveMapData').mockResolvedValue({});
    keepaliveSpy = vi.spyOn(mapsService, 'saveMapDataKeepalive').mockResolvedValue({});
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const renderLoader = (props = {}) =>
    renderHook(
      () => {
        const [gridSize, setGridSize] = useState(DEFAULT_GRID_SIZE);
        return {
          ...useMapLoader({
            campaignName: CAMPAIGN,
            characters: [],
            mapName: MAP,
            gridSize,
            setGridSize,
            isLocalhost: true,
            ...props,
          }),
          gridSize,
        };
      },
    );

  // Settle the mount load (dirty gate ⇒ zero writes on a clean open) without
  // leaving anything queued, so later assertions see only flush-driven calls.
  const loadQuiet = async () => {
    await act(async () => { vi.advanceTimersByTime(1500); });
    expect(saveMapDataSpy).not.toHaveBeenCalled();
    expect(keepaliveSpy).not.toHaveBeenCalled();
  };

  const paintStrokeCells = (result, cells) => {
    // Mirrors useWallDrawing mid-stroke commits: every pointermove appends a
    // wall cell to state; the autosave effect queues the dirty doc but the
    // 1s debounce has NOT fired yet.
    for (const cell of cells) {
      act(() => result.current.setMapData(prev => ({
        ...prev,
        walls: new Set([...prev.walls, cell]),
      })));
      act(() => { vi.advanceTimersByTime(120); });
    }
  };

  it('flushes the pending dirty doc through the keepalive lane when pagehide fires inside the debounce window (mid-stroke reload)', async () => {
    const { result } = renderLoader();
    await loadQuiet();

    paintStrokeCells(result, ['15,8', '15,9', '15,10']);
    // Still inside the debounce window: nothing has hit the normal PUT lane.
    expect(saveMapDataSpy).not.toHaveBeenCalled();

    dispatchPageHide();

    expect(keepaliveSpy).toHaveBeenCalledTimes(1);
    expect(keepaliveSpy).toHaveBeenCalledWith(CAMPAIGN, MAP, expect.objectContaining({
      walls: ['1,1', '1,2', '1,3', '15,8', '15,9', '15,10'],
      gridSize: 40,
    }));
    expect(saveMapDataSpy).not.toHaveBeenCalled();
  });

  it('is idempotent: consume + baseline move means a second pagehide (and the elapsed debounce) write nothing', async () => {
    const { result } = renderLoader();
    await loadQuiet();

    paintStrokeCells(result, ['4,4']);
    dispatchPageHide();
    expect(keepaliveSpy).toHaveBeenCalledTimes(1);

    // Same-event repeats (e.g. pagehide then a second unload signal) and the
    // debounce timer the flush cancelled must all stay silent.
    dispatchPageHide();
    await act(async () => { vi.advanceTimersByTime(3000); });
    expect(keepaliveSpy).toHaveBeenCalledTimes(1);
    expect(saveMapDataSpy).not.toHaveBeenCalled();
  });

  it('issues ZERO pagehide traffic when nothing is dirty (idle mount + reload network census)', async () => {
    renderLoader();
    await loadQuiet();

    dispatchPageHide();

    expect(keepaliveSpy).not.toHaveBeenCalled();
    expect(saveMapDataSpy).not.toHaveBeenCalled();
  });

  it('stays silent once ANY seam already flushed the pending doc (pointer-up flush AND debounce)', async () => {
    const { result } = renderLoader();
    await loadQuiet();

    // Seam 1 — pointer-up flush (Map.jsx handleToolPointerUp → flushSave()):
    // the normal lane PUT consumes the doc; the later reload must not
    // double-PUT it through the keepalive lane.
    paintStrokeCells(result, ['7,0', '7,1']);
    // Await so the PUT's settle handlers drain (baseline moves, in-flight
    // entry clears) before the next seam queues — otherwise the debounce
    // below would trip the in-flight guard and re-arm instead of firing.
    await act(async () => { result.current.flushSave(); });
    expect(saveMapDataSpy).toHaveBeenCalledTimes(1);
    dispatchPageHide();
    expect(keepaliveSpy).not.toHaveBeenCalled();

    // Seam 2 — the 1s debounce fires on its own before the reload: same story.
    paintStrokeCells(result, ['9,9']);
    await act(async () => { vi.advanceTimersByTime(1000); });
    expect(saveMapDataSpy).toHaveBeenCalledTimes(2);
    dispatchPageHide();
    expect(keepaliveSpy).not.toHaveBeenCalled();
  });

  it('writes nothing on pagehide for read-only (non-localhost) clients', async () => {
    const { result } = renderLoader({ isLocalhost: false });
    await loadQuiet();

    // The autosave effect queues a pending doc even for visitors (flushSave
    // drops it); the pagehide lane must drop it too, never PUT.
    paintStrokeCells(result, ['2,2']);
    dispatchPageHide();

    expect(keepaliveSpy).not.toHaveBeenCalled();
    expect(saveMapDataSpy).not.toHaveBeenCalled();
  });
});