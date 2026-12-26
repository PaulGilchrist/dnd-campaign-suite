// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
/**
 * Lane: map loader — owns (campaign, map) exact-once mount load + loadInProgressRef
 * gating, loaded-document adoption/defaults, the dirty-gate write census (zero-delta
 * churn, reverted strokes, and own-write SSE echoes write NOTHING; real mutations
 * PUT through the 1s debounce with flushSave consumption — authored debounce timers
 * = permitted save-debounce category; vi.useFakeTimers flushed deterministically),
 * the #799 mapName-only reload guard pin, and map-switch/unmount flushes.
 *
 * Sibling lanes (NOT re-pinned here):
 *   useMapLoader.rejected-load.test.js  — rejected load (blank fallthrough, notice,
 *     console.error honesty #819, zero writes) and the falsy-resolve create lane's
 *     exact empty payload;
 *   useMapLoader.token-eviction.test.js — players-reconcile eviction, toast,
 *     reconciled-array autosave, empty-characters skip;
 *   useMapLoader.read-only.test.js      — isLocalhost write gate;
 *   useMapLoader.save-failure-retry.test.js — rejected-save retry ladder, 4xx
 *     fail-fast, baseline-moves-only-on-success;
 *   useMapLoader.pagehide-flush.test.js — pagehide keepalive lane.
 *
 * Open source-bug pin (reported only, never fixed here):
 *   useMapLoader.js:293 loadedMapNameRef guard keyed on mapName only —
 *   campaignName/characters changes never reload → stale map (#799) ... pinned below.
 *
 * FIXED here (backlog 2026-10-26): the #800 mount re-save — a zero-edit open
 * now dirties nothing (loaded document seeds the last-saved baseline; the
 * autosave effect deep-compares each candidate payload and skips clean ones,
 * also absorbing the own-write SSE echo re-post), so open+back ⇒ zero PUTs.
 *
 * Old→new (2026-11-28 trim, 16→10): mount-load+create(1)→1; adopt(2)+defaults(8)→2;
 * wall-filter(3)→3; echo-churn(4)+revert-cancel(5)→4; own-write-echo(6)→5;
 * real-mutation(7)→6; no-reconcile(10)part2+guard-pin(12)→7; switch(13)→8;
 * manual-flush(14)+debounce-coalesce(15)→9; unmount(16)→10. Removed as
 * cross-file duplicates: reconcile-survivors(9)→token-eviction test 1;
 * rejected-load(11)→rejected-load test 1; no-reconcile empty/absent
 * characters(10)part1→token-eviction test 5.
 *
 * 2026-12-25 trim (10→10, one cross-file duplicate assertion dropped): test 1's
 * create-save payload census removed — the falsy-resolve create lane's exact
 * empty payload + exactly-once save is pinned more strongly by
 * useMapLoader.rejected-load.test.js test 3, so re-asserting it here was a
 * cross-file duplicate. Test 1 keeps its unique loadInProgressRef lifecycle +
 * exact-once mount-load coverage. No other test removed: each of the remaining
 * nine pins a distinct behavioral seam not covered by any sibling.
 */
import { useState } from 'react';
import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import useMapLoader from './useMapLoader.js';
import * as mapsService from '../../../services/maps/mapsService.js';
import { DEFAULT_GRID_SIZE } from '../../../config/mapConfig.js';

const CAMPAIGN = 'test-campaign';
const MAP = 'dungeon-floor-1';
const CHARACTERS = [
  { name: 'Thorin', class: 'Fighter' },
  { name: 'Elaria', class: 'Wizard' },
];

describe('useMapLoader', () => {
  let loadMapDataSpy;
  let saveMapDataSpy;

  beforeEach(() => {
    vi.useFakeTimers();
    loadMapDataSpy = vi.spyOn(mapsService, 'loadMapData').mockResolvedValue(null);
    saveMapDataSpy = vi.spyOn(mapsService, 'saveMapData').mockResolvedValue({});
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  // Stateful harness: gridSize is real state so the payload reflects what the
  // hook actually told its owner, not a mock capture.
  const renderLoader = ({
    campaignName = CAMPAIGN,
    characters = CHARACTERS,
    mapName = MAP,
  } = {}) =>
    renderHook(
      (props) => {
        const [gridSize, setGridSize] = useState(DEFAULT_GRID_SIZE);
        return {
          ...useMapLoader({ ...props, gridSize, setGridSize }),
          gridSize,
        };
      },
      { initialProps: { campaignName, characters, mapName } },
    );

  // Settle the mount load; the flushSave call is a defensive no-op now (the
  // dirty gate leaves no pending save after a clean load), then clear so later
  // assertions see only stroke-driven traffic.
  const loadAndClearSaves = async ({ result }) => {
    await act(async () => { vi.advanceTimersByTime(1500); });
    act(() => result.current.flushSave());
    saveMapDataSpy.mockClear();
  };

  const withWalls = (result, transform) =>
    act(() => result.current.setMapData((prev) => {
      const walls = new Set(prev.walls);
      transform(walls);
      return { ...prev, walls };
    }));

  it('loads (campaign, map) exactly once on mount with loadInProgressRef gating, seeding an empty document when none exists', async () => {
    let resolveLoad;
    loadMapDataSpy.mockImplementation(() => new Promise((r) => { resolveLoad = r; }));

    const { result } = renderLoader();

    expect(result.current.loadInProgressRef.current).toBe(true);
    expect(result.current.mapData).toBeNull();
    expect(loadMapDataSpy).toHaveBeenCalledWith(CAMPAIGN, MAP);

    await act(async () => { resolveLoad(null); });

    expect(loadMapDataSpy).toHaveBeenCalledTimes(1);
    expect(result.current.loadInProgressRef.current).toBe(false);
    expect(result.current.mapData).toEqual({ players: [], walls: new Set() });
  });

  it('adopts an existing map exactly (walls→Set, placedItems, gridSize, revealed) and defaults a sparse document — writing NOTHING on a zero-edit open', async () => {
    const existing = {
      players: [{ name: 'Thorin' }],
      walls: ['1,1', '2,2'],
      placedItems: [{ id: 'a', gridX: 1, gridY: 2 }],
      gridSize: 50,
      revealed: ['3,3'],
    };
    loadMapDataSpy.mockResolvedValue(existing);

    const { result } = renderLoader();
    await act(async () => {});

    expect(result.current.mapData.walls).toBeInstanceOf(Set);
    expect(Array.from(result.current.mapData.walls)).toEqual(['1,1', '2,2']);
    expect(result.current.placedItems).toEqual(existing.placedItems);
    expect(result.current.gridSize).toBe(50);
    expect(result.current.mapData.revealed).toEqual(['3,3']);

    // A fresh load with ZERO edits dirties nothing: the loaded document seeds
    // the last-saved baseline, so the debounced autosave skips the PUT (#800).
    await act(async () => { vi.advanceTimersByTime(3000); });
    expect(saveMapDataSpy).not.toHaveBeenCalled();

    // Missing fields default: empty walls Set, revealed [], placedItems [].
    // gridSize is NOT defaulted anymore (no-legacy law: every creation path
    // stamps it, the PUT erasure guard refuses its omission) — the probe
    // carries one and the loader must adopt it verbatim. players rides the
    // same law (fixpass#49 players sweep): the canonical array is adopted
    // verbatim, never defaulted.
    loadMapDataSpy.mockResolvedValue({ gridSize: 40, players: [] });
    const sparse = renderLoader();
    await act(async () => {});

    expect(sparse.result.current.mapData.walls).toEqual(new Set());
    expect(sparse.result.current.mapData.revealed).toEqual([]);
    expect(sparse.result.current.mapData.players).toEqual([]);
    expect(sparse.result.current.placedItems).toEqual([]);
    expect(sparse.result.current.gridSize).toBe(40);
  });

  // bug-map-walls-unvalidated-nonstring-row-bricks-map-view: docs poisoned
  // before the server walls guard can still carry foreign rows on disk (a
  // numeric 5 crashed GridAndWalls' key.split on EVERY mount — persisted
  // ErrorBoundary). The LOAD seam drops non-string rows so client state is
  // clean for every consumer (2D/3D/fog/save payload) and the baseline seeds
  // from the FILTERED document — a zero-edit open still writes nothing, and
  // the next real edit's save PUT removes the poison from disk.
  // (Render-seam filtering: GridAndWalls.test.jsx; SSE-snapshot seam:
  // useSSESync.test.js.)
  it('drops foreign non-string wall rows at load without dirtying the document', async () => {
    loadMapDataSpy.mockResolvedValue({
      players: [{ name: 'Thorin' }],
      walls: ['1,1', 5, null, '2,2', { a: 1 }],
      placedItems: [],
      gridSize: 40,
      revealed: [],
    });

    const { result } = renderLoader();
    await act(async () => {});

    expect(Array.from(result.current.mapData.walls)).toEqual(['1,1', '2,2']);
    await act(async () => { vi.advanceTimersByTime(3000); });
    expect(saveMapDataSpy).not.toHaveBeenCalled();
  });

  it('writes nothing for zero-delta state: byte-identical churn (SSE echo shape) and a stroke reverted before the debounce fires', async () => {
    loadMapDataSpy.mockResolvedValue({
      players: [{ name: 'Thorin' }],
      walls: ['1,1'],
      placedItems: [{ id: 'a', gridX: 1, gridY: 2 }],
      gridSize: 40,
      revealed: ['3,3'],
    });

    const { result } = renderLoader();
    await act(async () => {});

    // Mirrors useSSESync's own-echo merge: fresh object graph, same values.
    act(() => result.current.setMapData((prev) => ({
      ...prev,
      players: prev.players.map(({ ...rest }) => rest),
      walls: new Set(Array.from(prev.walls)),
      revealed: [...prev.revealed],
    })));
    act(() => result.current.setPlacedItems(prev => prev.map(({ ...rest }) => rest)));
    await act(async () => { vi.advanceTimersByTime(3000); });
    expect(saveMapDataSpy).not.toHaveBeenCalled();

    // An edit queued mid-debounce, then reverted to the baseline, is dropped:
    // the undo (or an equal-bytes round trip) writes nothing at all.
    withWalls(result, (walls) => walls.add('9,9'));
    await act(async () => { vi.advanceTimersByTime(300); });
    withWalls(result, (walls) => walls.delete('9,9'));
    await act(async () => { vi.advanceTimersByTime(3000); });
    act(() => result.current.flushSave());
    expect(saveMapDataSpy).not.toHaveBeenCalled();
  });

  it('absorbs the own-write SSE echo after a real edit — no byte-identical replay PUT', async () => {
    loadMapDataSpy.mockResolvedValue({ players: [], walls: [], placedItems: [], gridSize: 40, revealed: [] });

    const { result } = renderLoader();
    await act(async () => {});

    // Real edit: drop a barrel exactly as useMapDrops authors it — the
    // rotation key is PRESENT but undefined for non-rotatable types.
    act(() => result.current.setPlacedItems([
      { id: 'b1', type: 'barrel', gridX: 16, gridY: 4, visible: true, rotation: undefined },
    ]));
    await act(async () => { vi.advanceTimersByTime(1000); });
    expect(saveMapDataSpy).toHaveBeenCalledTimes(1);
    // Payload byte-shape matches what the server stores: undefined keys gone.
    expect(Object.keys(saveMapDataSpy.mock.calls[0][2].placedItems[0])).not.toContain('rotation');

    // The echo lands with the stored (undefined-stripped) bytes — the dirty
    // gate must see zero dirt and replay nothing.
    act(() => result.current.setPlacedItems([
      { id: 'b1', type: 'barrel', gridX: 16, gridY: 4, visible: true },
    ]));
    await act(async () => { vi.advanceTimersByTime(3000); });
    expect(saveMapDataSpy).toHaveBeenCalledTimes(1);
  });

  it('PUTs the moment a field genuinely mutates after a quiet open, and again after the flush baseline moves', async () => {
    loadMapDataSpy.mockResolvedValue({ players: [], walls: ['1,1'], placedItems: [], gridSize: 40, revealed: [] });

    const { result } = renderLoader();
    await act(async () => { vi.advanceTimersByTime(3000); });
    expect(saveMapDataSpy).not.toHaveBeenCalled();

    withWalls(result, (walls) => walls.add('7,7'));
    await act(async () => { vi.advanceTimersByTime(1000); });
    expect(saveMapDataSpy).toHaveBeenCalledTimes(1);
    expect(saveMapDataSpy.mock.calls[0][2].walls).toEqual(['1,1', '7,7']);

    // The flush moved the baseline — quiet time again writes nothing…
    await act(async () => { vi.advanceTimersByTime(3000); });
    expect(saveMapDataSpy).toHaveBeenCalledTimes(1);

    // …and the reversal of the edit is itself a real mutation: it must persist.
    withWalls(result, (walls) => walls.delete('7,7'));
    await act(async () => { vi.advanceTimersByTime(1000); });
    expect(saveMapDataSpy).toHaveBeenCalledTimes(2);
    expect(saveMapDataSpy.mock.calls[1][2].walls).toEqual(['1,1']);
  });

  it('ignores campaignName and characters changes while mapName is unchanged — FIXME(#799, useMapLoader.js:293): guard never resets, map stays stale', async () => {
    loadMapDataSpy.mockResolvedValue({ players: [{ name: 'Thorin' }], walls: ['1,1'], placedItems: [], gridSize: 40 });

    const { result, rerender } = renderLoader();
    await act(async () => {});
    loadMapDataSpy.mockClear();

    rerender({ campaignName: 'other-campaign', characters: [{ name: 'Newbie' }], mapName: MAP });
    await act(async () => { vi.advanceTimersByTime(3000); });

    expect(loadMapDataSpy).not.toHaveBeenCalled();
    expect(result.current.mapData.walls).toEqual(new Set(['1,1']));
    // The stale document must not leak writes under the NEW campaign target.
    expect(saveMapDataSpy).not.toHaveBeenCalled();
  });

  it('flushes pending edits under the previous map name and loads the new map exactly once when mapName switches', async () => {
    const { result, rerender } = renderLoader();
    await loadAndClearSaves({ result });

    act(() => result.current.setMapData((prev) => ({ ...prev, walls: new Set(['9,9']) })));
    expect(saveMapDataSpy).not.toHaveBeenCalled();

    loadMapDataSpy.mockResolvedValue({ players: [], walls: ['2,2'], placedItems: [], gridSize: 40 });
    rerender({ campaignName: CAMPAIGN, characters: CHARACTERS, mapName: 'other-map' });
    await act(async () => {});

    expect(saveMapDataSpy).toHaveBeenCalledWith(CAMPAIGN, MAP, expect.objectContaining({ walls: ['9,9'] }));
    expect(loadMapDataSpy).toHaveBeenCalledWith(CAMPAIGN, 'other-map');
    expect(result.current.mapData.walls).toEqual(new Set(['2,2']));
  });

  it('coalesces every edit since the last flush into exactly one save — at the 1s debounce seam and on manual flush (which consumes the pending write)', async () => {
    loadMapDataSpy.mockResolvedValue({ players: [], walls: ['5,0', '5,1', '5,2'], placedItems: [], gridSize: 40, revealed: [] });

    const { result } = renderLoader();
    await loadAndClearSaves({ result });

    // Two strokes inside one debounce window: nothing early, then a single
    // coalesced PUT the moment the 1s timer elapses (999 → silent, +1 → fires).
    withWalls(result, (walls) => walls.add('5,3'));
    await act(async () => { vi.advanceTimersByTime(500); });
    withWalls(result, (walls) => walls.add('5,4'));
    expect(saveMapDataSpy).not.toHaveBeenCalled();
    await act(async () => { vi.advanceTimersByTime(999); });
    expect(saveMapDataSpy).not.toHaveBeenCalled();
    await act(async () => { vi.advanceTimersByTime(1); });
    expect(saveMapDataSpy).toHaveBeenCalledTimes(1);
    expect(saveMapDataSpy.mock.calls[0][2].walls).toEqual(['5,0', '5,1', '5,2', '5,3', '5,4']);

    // A painted-and-erased stroke coalesced through the manual (pointer-up)
    // flush: one exact save, and the flush consumes the pending write so the
    // elapsed debounce window replays nothing.
    withWalls(result, (walls) => walls.delete('5,1'));
    expect(saveMapDataSpy).toHaveBeenCalledTimes(1);
    act(() => result.current.flushSave());
    expect(saveMapDataSpy).toHaveBeenCalledTimes(2);
    expect(saveMapDataSpy.mock.calls[1][2].walls).toEqual(['5,0', '5,2', '5,3', '5,4']);
    await act(async () => { vi.advanceTimersByTime(1500); });
    expect(saveMapDataSpy).toHaveBeenCalledTimes(2);
  });

  it('flushes pending edits on unmount so no stroke data is lost', async () => {
    const { result, unmount } = renderLoader();
    await loadAndClearSaves({ result });

    withWalls(result, (walls) => walls.add('7,3'));
    expect(saveMapDataSpy).not.toHaveBeenCalled();

    unmount();
    expect(saveMapDataSpy).toHaveBeenCalledTimes(1);
    expect(saveMapDataSpy.mock.calls[0][2].walls).toEqual(['7,3']);
  });
});
