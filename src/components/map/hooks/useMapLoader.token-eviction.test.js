// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
/**
 * Lane: indoor map loader — the mount-time players-reconcile (backlog
 * 2026-11-13 CF): drop doc `players` whose names miss the campaign roster
 * (hand-seeded or renamed tokens vanished within ~2s via the reconciled-array
 * autosave), with USER-visible feedback. Feedback was ADDED; the filter
 * behavior is unchanged.
 *
 * Coverage map (4 tests):
 *   1. eviction fires (1 and 2 tokens, parameterized): toast copy with count
 *      + reason (the ONLY coverage of the "token"/"tokens" pluralization —
 *      buildTokenEvictionNotice is untested in mapLoadNotice.test.js),
 *      console.info listing the evicted names, reconciled-array state, and
 *      the reconciled array still riding the debounced whole-doc autosave
 *      lane; no console.error.
 *   2. clean open stays SILENT (all-in-roster / empty players,
 *      parameterized): no toast, no eviction console.info, NO write —
 *      reconcile returns null, the dirty baseline never moves.
 *   3. players-less outdoor doc: reconcile is scoped to docs that HAVE the
 *      lane — silent, no write, doc survives the open. Regression pin
 *      1ff0a8a57 (a bare `|| []` blanked every outdoor open post-hydration).
 *   4. empty roster: reconcile skipped entirely — silent, no eviction.
 *      (Sibling useMapLoader.test.js delegates this case here.)
 *
 * Old→new (2026-12-24 trim, 6→4): evict-1(1)+evict-2(2)→1 parameterized;
 * clean-open(3)+empty-players(4)→2 parameterized (empty-players gains the
 * missing no-write assertion); outdoor(5)→3; empty-characters(6)→4.
 *
 * Mirror of useMapLoader.rejected-load.test.js harness (fake timers, real
 * gridSize state, spies on mapsService).
 */
import { useState } from 'react';
import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import useMapLoader from './useMapLoader.js';
import * as mapsService from '../../../services/maps/mapsService.js';
import { DEFAULT_GRID_SIZE } from '../../../config/mapConfig.js';

const CAMPAIGN = 'test-campaign';
const MAP = 'qa-room-evict';
const CHARACTERS = [{ name: 'Thorin', class: 'Fighter' }, { name: 'Mira', class: 'Wizard' }];

describe('useMapLoader — token-eviction feedback (backlog 2026-11-13 CF)', () => {
  let loadMapDataSpy;
  let saveMapDataSpy;
  let consoleInfoSpy;
  let consoleErrorSpy;
  let evictToastSpy;

  beforeEach(() => {
    vi.useFakeTimers();
    loadMapDataSpy = vi.spyOn(mapsService, 'loadMapData');
    saveMapDataSpy = vi.spyOn(mapsService, 'saveMapData').mockResolvedValue({});
    consoleInfoSpy = vi.spyOn(console, 'info').mockImplementation(() => {});
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    evictToastSpy = vi.fn();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const renderLoader = (characters = CHARACTERS) =>
    renderHook(
      (props) => {
        const [gridSize, setGridSize] = useState(DEFAULT_GRID_SIZE);
        return {
          ...useMapLoader({ ...props, gridSize, setGridSize }),
          gridSize,
        };
      },
      {
        initialProps: {
          campaignName: CAMPAIGN, characters, mapName: MAP,
          onTokensEvicted: evictToastSpy,
        },
      },
    );

  const docWith = (players) => ({
    players,
    walls: [],
    gridSize: DEFAULT_GRID_SIZE,
    placedItems: [],
  });

  it.each([
    {
      evicted: ['ZZGhostToken'],
      message: 'Removed 1 token with no matching character',
    },
    {
      evicted: ['ZZGhostToken', 'RenamedGuy'],
      message: 'Removed 2 tokens with no matching character',
    },
  ])('evicts 1-2 roster-less tokens: toast names the count + reason, console.info lists the names, reconciled array still autosaves', async ({ evicted, message }) => {
    loadMapDataSpy.mockResolvedValue(docWith([
      { name: 'Thorin', x: 1, y: 1 },
      ...evicted.map((name, i) => ({ name, x: i + 2, y: i + 2 })),
    ]));

    const { result } = renderLoader();
    await act(async () => {});

    expect(evictToastSpy).toHaveBeenCalledTimes(1);
    expect(evictToastSpy).toHaveBeenCalledWith(message);
    expect(consoleInfoSpy).toHaveBeenCalledTimes(1);
    expect(consoleInfoSpy.mock.calls[0][0]).toContain('no matching character');
    expect(consoleInfoSpy.mock.calls[0][1]).toEqual(evicted);

    // Eviction behavior unchanged: state reconciled, and the delta dirtying
    // the document still rides the debounced whole-doc PUT lane.
    expect(result.current.mapData.players).toEqual([{ name: 'Thorin', x: 1, y: 1 }]);
    await act(async () => { vi.advanceTimersByTime(1000); });
    expect(saveMapDataSpy).toHaveBeenCalledTimes(1);
    expect(saveMapDataSpy).toHaveBeenCalledWith(CAMPAIGN, MAP, expect.objectContaining({
      players: [{ name: 'Thorin', x: 1, y: 1 }],
    }));
    expect(consoleErrorSpy).not.toHaveBeenCalled();
  });

  it.each([
    { label: 'all players in roster', players: [{ name: 'Mira', x: 4, y: 4 }] },
    // Canonical shape: every indoor creation path stamps `players` — the
    // players-less-doc variant was tolerated by the load lane's `|| []`,
    // removed with the no-legacy sweep (fixpass#49 method).
    { label: 'empty players', players: [] },
  ])('clean open ($label): NO toast, NO eviction console.info, NO write', async ({ players }) => {
    loadMapDataSpy.mockResolvedValue(docWith(players));

    renderLoader();
    await act(async () => {});
    await act(async () => { vi.advanceTimersByTime(5000); });

    expect(evictToastSpy).not.toHaveBeenCalled();
    expect(consoleInfoSpy).not.toHaveBeenCalled();
    expect(saveMapDataSpy).not.toHaveBeenCalled();
  });

  it('doc with NO players lane (outdoor): the reconcile skips — silent clean open, no write', async () => {
    // Regression pin (1ff0a8a57): the no-legacy sweep removed the bare
    // `|| []` on the premise that every loaded doc carries `players` — but
    // this loader stays mounted for the DELEGATED boards (Map.jsx's
    // DelegatedBoard pattern) and outdoor docs never carry the lane. The
    // reconcile scopes to docs that HAVE it; a players-less outdoor doc must
    // open clean (the un-guarded read blanked every outdoor open
    // post-hydration through the rejected-load fall-through).
    loadMapDataSpy.mockResolvedValue({
        walls: [], gridSize: 20, placedItems: [], type: 'outdoor',
    });

    const { result } = renderLoader();
    await act(async () => {});
    await act(async () => { vi.advanceTimersByTime(5000); });

    expect(evictToastSpy).not.toHaveBeenCalled();
    expect(consoleInfoSpy).not.toHaveBeenCalled();
    expect(saveMapDataSpy).not.toHaveBeenCalled();
    // The document itself survives the open (no blank fall-through).
    expect(result.current.mapData.type).toBe('outdoor');
  });

  it('empty characters list: reconcile skipped entirely — silent, no eviction, no write', async () => {
    loadMapDataSpy.mockResolvedValue(docWith([{ name: 'ZZGhostToken', x: 2, y: 2 }]));

    renderLoader([]);
    await act(async () => {});
    await act(async () => { vi.advanceTimersByTime(5000); });

    expect(evictToastSpy).not.toHaveBeenCalled();
    expect(consoleInfoSpy).not.toHaveBeenCalled();
    expect(saveMapDataSpy).not.toHaveBeenCalled();
  });
});
