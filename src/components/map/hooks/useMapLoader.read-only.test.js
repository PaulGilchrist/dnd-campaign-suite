// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 22:37:04
/**
 * Regression lock for bug-player-clients-clobber-fog-reset: a read-only
 * (network) client that mounts <Map> must issue ZERO map-document writes.
 * Live 2026-10-24 a LAN player tab PUT /maps/test-map seconds after a GM fog
 * reset, re-persisting its own stale fully-revealed copy and silently undoing
 * the GM edit. Every save seam (autosave debounce, manual flush, unmount)
 * routes through the flushSave chokepoint, which is gated on `isLocalhost`;
 * only the GM (localhost) authors the map document. Players still RECEIVE
 * every change via SSE (useSSESync) — untouched here.
 *
 * Lane map (do NOT duplicate):
 *   - GM-side save behavior (real-mutation PUT, unmount flush) →
 *     useMapLoader.test.js (default isLocalhost=true);
 *   - read-only pagehide keepalive seam →
 *     useMapLoader.pagehide-flush.test.js;
 *   - falsy-resolve/rejected-load create-lane contrast (localhost) →
 *     useMapLoader.rejected-load.test.js (it delegates the read-only
 *     create gate here — test 2 below).
 *
 * Mirror of useMapLoader.test.js harness (fake timers, real gridSize state,
 * spy on mapsService) so the assertions see only write traffic.
 *
 * 2026-12-28 trim (6→3): the mount/debounce/flush, post-edit, and unmount
 * no-save tests CONSOLIDATED into one dirty-document census (the clean-open
 * leg alone would pass even with the gate removed — the dirty edit is the
 * real lock); the GM "gate is role-scoped" contrast REMOVED as a cross-file
 * duplicate of useMapLoader.test.js tests 6 & 10.
 */
import { useState } from 'react';
import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import useMapLoader from './useMapLoader.js';
import * as mapsService from '../../../services/maps/mapsService.js';
import { DEFAULT_GRID_SIZE } from '../../../config/mapConfig.js';

const CAMPAIGN = 'test-campaign';
const MAP = 'test-map';
const CHARACTERS = [{ name: 'Thorin', class: 'Fighter' }];

describe('useMapLoader — read-only client (non-localhost)', () => {
  let loadMapDataSpy;
  let saveMapDataSpy;

  beforeEach(() => {
    vi.useFakeTimers();
    loadMapDataSpy = vi.spyOn(mapsService, 'loadMapData').mockResolvedValue({
      players: [{ name: 'Thorin' }],
      walls: ['10,5'],
      placedItems: [],
      gridSize: 20,
      revealed: [],
    });
    saveMapDataSpy = vi.spyOn(mapsService, 'saveMapData').mockResolvedValue({});
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const renderReadOnlyLoader = () =>
    renderHook((props) => {
      const [gridSize, setGridSize] = useState(DEFAULT_GRID_SIZE);
      return {
        ...useMapLoader({ ...props, gridSize, setGridSize }),
        gridSize,
      };
    }, { initialProps: { campaignName: CAMPAIGN, characters: CHARACTERS, mapName: MAP, isLocalhost: false } });

  it('still READS the map for a read-only client — the gate is write-only', async () => {
    const { result } = renderReadOnlyLoader();
    await act(async () => {});

    expect(loadMapDataSpy).toHaveBeenCalledWith(CAMPAIGN, MAP);
    expect(result.current.mapData.walls).toEqual(new Set(['10,5']));
    expect(result.current.mapData.revealed).toEqual([]);
  });

  it('NEVER authors the document: clean open, dirty edits, debounce, manual flush, and unmount all write NOTHING', async () => {
    const { result, unmount } = renderReadOnlyLoader();
    await act(async () => {});

    // Clean open: past the debounce window, a zero-edit mount queues no save.
    await act(async () => { vi.advanceTimersByTime(5000); });
    expect(saveMapDataSpy).not.toHaveBeenCalled();

    // The exact clobber vector: player-side edits (exploration-memory merge,
    // walls, token-drag shapes) queue a pending document that the role gate
    // must drop — unlike a GM, this client's dirty board never reaches the wire.
    act(() => result.current.setMapData((prev) => ({ ...prev, revealed: ['0,0', '1,1', '2,2'] })));
    act(() => result.current.setMapData((prev) => ({ ...prev, walls: new Set([...prev.walls, '5,5']) })));

    // All three save seams: the debounce, the manual flush, and unmount.
    await act(async () => { vi.advanceTimersByTime(5000); });
    expect(saveMapDataSpy).not.toHaveBeenCalled();
    act(() => result.current.flushSave());
    expect(saveMapDataSpy).not.toHaveBeenCalled();
    unmount();
    expect(saveMapDataSpy).not.toHaveBeenCalled();
  });

  it('does NOT create the document when the map is missing (falsy-resolve create lane is GM-only)', async () => {
    loadMapDataSpy.mockResolvedValue(null);

    const { result } = renderReadOnlyLoader();
    await act(async () => {});
    await act(async () => { vi.advanceTimersByTime(5000); });
    act(() => result.current.flushSave());

    // Blank grid is rendered locally, but the player never creates the document.
    expect(result.current.mapData.walls).toEqual(new Set());
    expect(saveMapDataSpy).not.toHaveBeenCalled();
  });
});