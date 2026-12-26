// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-05
/**
 * Regression lock for bug-two-gm-tabs-map-doc-edit-silently-reverted: two GM
 * tabs dwelling the SAME indoor map, both dragging DIFFERENT tokens inside the
 * 1s autosave-debounce window. The tab whose debounced PUT had not yet flushed
 * used to have its just-committed drag stomped: the foreign `map-data-*`
 * snapshot wholesale-replaced `players`, the board snapped the token back to
 * its pre-drag cell, and the victim's own flush replayed the winner's bytes —
 * the edit was permanently lost with zero feedback.
 *
 * Locked here (the fix law, wired exactly like Map.jsx: real useMapLoader →
 * mergeUnflushedPlayers → real useSSESync):
 *  1. ADOPTION re-applies the unflushed local delta by token id — a locally
 *     moved/added token wins over the snapshot's row, untouched tokens adopt
 *     the snapshot version, locally-deleted tokens are never resurrected;
 *  2. the next debounced flush therefore carries BOTH tabs' moves (the exact
 *     wire face that was broken — it replayed the winner's bytes);
 *  3. a clean board (no unflushed token edits) keeps the old wholesale-replace
 *     bytes, so echo suppression and foreign adoption are unchanged;
 *  4. before the document has loaded (no baseline) the snapshot lands verbatim.
 *
 * Sibling lanes (NOT re-pinned here): the present-lands merge law, key filter,
 * items/pois/veil-flag conditionals and echo suppression → useSSESync.test.js;
 * debounce/zero-delta census → useMapLoader.test.js; retry ladder →
 * useMapLoader.save-failure-retry.test.js.
 *
 * Harness mirrors useMapLoader.save-failure-retry.test.js (fake timers — the
 * authored debounce timer is the permitted save-debounce category; spies on
 * mapsService so only write traffic is visible).
 */
import { useState } from 'react';
import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import useMapLoader from './useMapLoader.js';
import useSSESync from './useSSESync.js';
import * as mapsService from '../../../services/maps/mapsService.js';

const CAMPAIGN = 'test-campaign';
const MAP = 'bb-indoor-sandbox';

// Disk baseline both tabs share at mount: FeyRanger (2,2), FixtureFighter5e (5,2).
const DOC = {
  players: [
    { id: 'feyranger', name: 'FeyRanger', gridX: 2, gridY: 2 },
    { id: 'fixturefighter5e', name: 'FixtureFighter5e', gridX: 5, gridY: 2 },
  ],
  walls: [],
  revealed: [],
  placedItems: [],
  gridSize: 20,
};

// A full-document snapshot, exactly the shape the server publishes verbatim
// after the OTHER tab's PUT lands (server/routes/maps.js).
const snapshotEvent = (data) => ({ key: `map-data-${CAMPAIGN}-${MAP}`, data });

// The winner's move: FeyRanger (2,2) → (5,3), FixtureFighter5e untouched.
const WINNER_PLAYERS = [
  { id: 'feyranger', name: 'FeyRanger', gridX: 5, gridY: 3 },
  { id: 'fixturefighter5e', name: 'FixtureFighter5e', gridX: 5, gridY: 2 },
];

const posOf = (players) => players.map(p => [p.id, p.gridX, p.gridY]);

describe('useSSESync + useMapLoader — unflushed token edits survive snapshot adoption', () => {
  let saveMapDataSpy;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(mapsService, 'loadMapData').mockResolvedValue(DOC);
    saveMapDataSpy = vi.spyOn(mapsService, 'saveMapData').mockResolvedValue({});
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  // Map.jsx wiring: the loader owns the last-saved baseline; the SSE seam
  // routes present-`players` snapshots through loader.mergeUnflushedPlayers.
  const renderPair = () =>
    renderHook(() => {
      const [gridSize, setGridSize] = useState(20);
      const loader = useMapLoader({
        campaignName: CAMPAIGN, characters: [], mapName: MAP,
        gridSize, setGridSize, isLocalhost: true,
      });
      const { handleSSEEvent } = useSSESync({
        campaignName: CAMPAIGN, mapName: MAP,
        setGridSize, setMapData: loader.setMapData, setPlacedItems: loader.setPlacedItems,
        mergeUnflushedPlayers: loader.mergeUnflushedPlayers,
      });
      return { ...loader, handleSSEEvent };
    });

  // Quiet open: the loaded document seeds the baseline; nothing queued, no writes.
  const loadQuiet = async (result) => {
    await act(async () => { vi.advanceTimersByTime(1500); });
    expect(saveMapDataSpy).not.toHaveBeenCalled();
    expect(result.current.mapData).toBeTruthy();
  };

  // The victim's committed drag: an optimistic local move, still unflushed.
  const dragLocalToken = (result, id, gridX, gridY) =>
    act(() => result.current.setMapData(prev => ({
      ...prev,
      players: prev.players.map(p => (p.id === id ? { ...p, gridX, gridY } : p)),
    })));

  it('keeps the unflushed local token move AND adopts the foreign move, then flushes BOTH to disk', async () => {
    const { result } = renderPair();
    await loadQuiet(result);

    // Tab B drags FixtureFighter5e (5,2) → (6,5): optimistic commit, debounce pending.
    dragLocalToken(result, 'fixturefighter5e', 6, 5);

    // Tab A's PUT lands first; its full-doc snapshot (B's token still at seed)
    // echoes on the map-data lane ~mid B's debounce window.
    act(() => { result.current.handleSSEEvent(snapshotEvent({ players: WINNER_PLAYERS })); });

    // The face that was broken: the board NO LONGER snaps the dragged token
    // back — the merge keeps B's (6,5) and lands A's feyranger (5,3).
    expect(posOf(result.current.mapData.players))
      .toEqual([['feyranger', 5, 3], ['fixturefighter5e', 6, 5]]);

    // The wire face that was broken: the next flush carries BOTH moves, not
    // the winner's bytes.
    await act(async () => { vi.advanceTimersByTime(1000); });
    expect(saveMapDataSpy).toHaveBeenCalledTimes(1);
    expect(posOf(saveMapDataSpy.mock.calls[0][2].players))
      .toEqual([['feyranger', 5, 3], ['fixturefighter5e', 6, 5]]);
  });

  it('a clean board keeps the wholesale snapshot replace, and the adopt-replay converges (echo-storm-free)', async () => {
    const { result } = renderPair();
    await loadQuiet(result);

    act(() => { result.current.handleSSEEvent(snapshotEvent({ players: WINNER_PLAYERS })); });
    expect(posOf(result.current.mapData.players)).toEqual(posOf(WINNER_PLAYERS));

    // Pre-existing lane behavior: the adopted doc differs from THIS tab's
    // baseline, so it re-PUTs once (bytes identical to the winner's save — a
    // disk no-op). The fix must not change these bytes, and after the ack
    // advances the baseline the replay stops (no echo storm).
    await act(async () => { vi.advanceTimersByTime(1000); });
    expect(saveMapDataSpy).toHaveBeenCalledTimes(1);
    expect(posOf(saveMapDataSpy.mock.calls[0][2].players)).toEqual(posOf(WINNER_PLAYERS));
    await act(async () => { vi.advanceTimersByTime(3000); });
    expect(saveMapDataSpy).toHaveBeenCalledTimes(1);
  });

  describe('mergeUnflushedPlayers law (direct, no SSE)', () => {
    const renderLoaderOnly = async () => {
      const { result } = renderPair();
      await loadQuiet(result);
      return result;
    };

    it('locally-modified tokens win, untouched tokens adopt the snapshot, additions land, deletions never resurrect', async () => {
      const result = await renderLoaderOnly();
      const baseline = result.current.mapData.players;

      // Local edits vs baseline: feyranger MOVED, fixturefighter5e DELETED,
      // a NEW token added; an unrelated foreign snapshot row must survive.
      const local = [
        { ...baseline[0], gridX: 9, gridY: 9 },
        { id: 'dropped-token', name: 'DroppedToken', gridX: 0, gridY: 0 },
      ];
      const snapshot = [
        { ...baseline[0], gridX: 5, gridY: 3 },   // foreign move of the SAME token — local wins
        { ...baseline[1] },                        // token the local tab deleted — must not resurrect
        { id: 'aasimar', name: 'AasimarTest', gridX: 1, gridY: 1 }, // foreign add — lands
      ];
      const merged = result.current.mergeUnflushedPlayers(snapshot, local);
      expect(posOf(merged)).toEqual([
        ['feyranger', 9, 9],       // local move beats the snapshot row
        ['aasimar', 1, 1],         // foreign add lands
        ['dropped-token', 0, 0],   // local addition appended
      ]);
    });

    it('returns the snapshot verbatim with no unflushed delta or no baseline', async () => {
      const result = await renderLoaderOnly();
      // Clean board: local deep-equals the last-saved baseline.
      expect(result.current.mergeUnflushedPlayers(WINNER_PLAYERS, baselineOf(result)))
        .toBe(WINNER_PLAYERS);
      // Malformed inputs keep the pre-fix replace (null snapshot etc.).
      expect(result.current.mergeUnflushedPlayers(null, baselineOf(result))).toBe(null);
    });
  });
});

// A structural clone of the loaded baseline (deep-equal, fresh identity) — the
// clean-board merge leg must compare CONTENT, not references.
function baselineOf(result) {
  return JSON.parse(JSON.stringify(result.current.mapData.players));
}
