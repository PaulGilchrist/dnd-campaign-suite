// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 21:58:54
/**
 * Regression lock for bug-hex-poi-enter-deleted-map-phantom-resurrect (indoor
 * producer lane): a REJECTED load (deleted map, 404 "Map not found") fell
 * through to a fresh document AND immediately PUT it back — resurrecting the
 * deleted file as a nameless/typeless ghost `{players,walls,gridSize,
 * placedItems}` listed under its raw slug, with zero user feedback.
 *
 * Locked here:
 *   1. rejected load ⇒ the blank editor mounts, the user-facing
 *      `Could not load "<map>"` notice fires (backlog
 *      map-fresh-fallback-silent), and writes NOTHING across the debounce
 *      window, a manual flush, and unmount;
 *   2. the first REAL edit (explicit user intent) persists exactly once through
 *      the normal debounced lane — "must not auto-persist unless the user
 *      explicitly edits";
 *   3. ONLY the rejected lane speaks: the falsy-resolve create lane direct-
 *      saves the exact empty payload EXACTLY once (no re-PUT twin), and a
 *      successful load writes nothing — both stay SILENT (no notice);
 *   4. a threaded display name is the notice's name (the slug fallback is
 *      pinned by test 1), and a display-name change never re-arms the load.
 *
 * Lane map (do NOT duplicate): exact-once mount load + blank-document shape →
 * useMapLoader.test.js test 1; loaded-document adoption + zero-PUT census →
 * useMapLoader.test.js test 2; notice copy bytes →
 * services/maps/mapLoadNotice.test.js; read-only (non-localhost) create gate →
 * useMapLoader.read-only.test.js.
 *
 * 2026-12-28 trim (5→4): the falsy-resolve create census and the successful-
 * load silence legs CONSOLIDATED into one it.each contrast (mirrors the hex
 * useMapLoader.rejected-load lane's contrast legs); redundant notice-copy
 * toContain assertions dropped (the exact builder bytes are asserted, and the
 * copy itself is pinned in mapLoadNotice.test.js); the console literal relaxed
 * to stringContaining — the law is loudness, not the dev-facing string (hex
 * lane precedent). No coverage weakened: the dropped blank-doc-shape witness
 * is pinned by useMapLoader.test.js test 1.
 *
 * Mirror of useMapLoader.test.js harness (fake timers, real gridSize state,
 * spies on mapsService).
 */
import { useState } from 'react';
import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import useMapLoader from './useMapLoader.js';
import * as mapsService from '../../../services/maps/mapsService.js';
import { buildMapLoadRejectedNotice } from '../../../services/maps/mapLoadNotice.js';
import { DEFAULT_GRID_SIZE } from '../../../config/mapConfig.js';

const CAMPAIGN = 'test-campaign';
const MAP = 'qa-room-runai';
const CHARACTERS = [{ name: 'Thorin', class: 'Fighter' }];

describe('useMapLoader — rejected-load phantom-resurrect guard', () => {
  let loadMapDataSpy;
  let saveMapDataSpy;
  let consoleErrorSpy;
  let noticeSpy;

  beforeEach(() => {
    vi.useFakeTimers();
    loadMapDataSpy = vi.spyOn(mapsService, 'loadMapData').mockRejectedValue(new Error('Map not found'));
    saveMapDataSpy = vi.spyOn(mapsService, 'saveMapData').mockResolvedValue({});
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    noticeSpy = vi.fn();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const renderLoader = (mapName = MAP) =>
    renderHook(
      (props) => {
        const [gridSize, setGridSize] = useState(DEFAULT_GRID_SIZE);
        return {
          ...useMapLoader({ ...props, gridSize, setGridSize }),
          gridSize,
        };
      },
      { initialProps: { campaignName: CAMPAIGN, characters: CHARACTERS, mapName, onLoadRejected: noticeSpy } },
    );

  it('mounts the blank fallthrough, NOTICES the user, and NEVER re-creates the deleted document — zero writes on open, debounce, flush, and unmount', async () => {
    const { result, unmount } = renderLoader();
    await act(async () => {});

    // Loud console honesty is kept (fix#337S #798 no-silent-fallback law)…
    expect(consoleErrorSpy).toHaveBeenCalledWith(
      expect.stringContaining('Failed to load'),
      expect.any(Error),
    );
    // …and the rejected-load lane is now VISIBLE too (backlog
    // map-fresh-fallback-silent): the notice names the map — rendered WITHOUT
    // a display name ⇒ slug fallback (the display-name variant is pinned
    // below); the exact bytes live in mapLoadNotice.test.js.
    expect(noticeSpy).toHaveBeenCalledTimes(1);
    expect(noticeSpy).toHaveBeenCalledWith(buildMapLoadRejectedNotice(MAP));
    // …but the open-time create-save that resurrected the file is GONE.
    await act(async () => { vi.advanceTimersByTime(5000); });
    act(() => result.current.flushSave());
    expect(saveMapDataSpy).not.toHaveBeenCalled();

    unmount(); // unmount flush must find nothing pending under the dead name
    expect(saveMapDataSpy).not.toHaveBeenCalled();
  });

  it('persists exactly once when the user EXPLICITLY edits after a rejected load', async () => {
    const { result } = renderLoader();
    await act(async () => {});
    await act(async () => { vi.advanceTimersByTime(2000); });
    expect(saveMapDataSpy).not.toHaveBeenCalled();

    // A real stroke dirtying the blank document re-creates the file on purpose,
    // through the normal debounced full-snapshot lane.
    act(() => result.current.setMapData((prev) => ({ ...prev, walls: new Set(['3,4']) })));
    expect(saveMapDataSpy).not.toHaveBeenCalled(); // debounced, not immediate

    await act(async () => { vi.advanceTimersByTime(1000); });
    expect(saveMapDataSpy).toHaveBeenCalledTimes(1);
    expect(saveMapDataSpy).toHaveBeenCalledWith(CAMPAIGN, MAP, expect.objectContaining({
      walls: ['3,4'],
      players: [],
    }));
  });

  // Backlog map-fresh-fallback-silent, contrast legs: the notice belongs to
  // the REJECTED lane ONLY (test 1). The falsy-resolve "no document yet"
  // create lane is legitimate — it direct-saves the exact empty payload
  // EXACTLY once (the sibling mount-load test's census was retired in favor
  // of this stronger pin), baseline-seeded with the SAME builder the
  // persistence effect uses (walls normalized to an array), so the
  // loading-flip pass compares clean instead of re-PUTting a normalization
  // twin. A successful load writes nothing. The loadMapData witness keeps a
  // no-op hook from passing vacuously.
  it.each([
    ['falsy-resolve "no document yet" create lane', null, 1,
      { players: [], walls: [], gridSize: DEFAULT_GRID_SIZE, placedItems: [] }],
    ['successful load', { players: [{ name: 'Thorin', x: 1, y: 1 }], walls: ['2,3'], gridSize: DEFAULT_GRID_SIZE, placedItems: [] }, 0, null],
  ])('%s: silent (no notice, no console error) and %i create-save(s)', async (_label, resolved, saveCount, expectedPayload) => {
    loadMapDataSpy.mockResolvedValue(resolved);

    const { result } = renderLoader();
    await act(async () => {});
    // Past the debounce window + a manual flush: the create lane must not
    // re-PUT a normalization twin either.
    await act(async () => { vi.advanceTimersByTime(5000); });
    act(() => result.current.flushSave());

    expect(loadMapDataSpy).toHaveBeenCalledWith(CAMPAIGN, MAP);
    expect(noticeSpy).not.toHaveBeenCalled();
    expect(consoleErrorSpy).not.toHaveBeenCalled();
    expect(saveMapDataSpy).toHaveBeenCalledTimes(saveCount);
    if (expectedPayload) {
      expect(saveMapDataSpy).toHaveBeenCalledWith(CAMPAIGN, MAP, expectedPayload);
    }
  });

  // Backlog map-load-notice-slug-naming: the manager row's DISPLAY name
  // threads through App/mapsView/Map into the loader so the notice reads
  // `Could not load "Test Map"`, matching what the user clicked (the tests
  // above, rendered WITHOUT a display name, pin the slug fallback for the
  // corrupt/null-content + POI-enter lanes).
  it('rejected load with a threaded display name: notice quotes the DISPLAY name, and a name change never re-arms the load', async () => {
    const { rerender } = renderHook(
      (props) => {
        const [gridSize, setGridSize] = useState(DEFAULT_GRID_SIZE);
        return {
          ...useMapLoader({ ...props, gridSize, setGridSize }),
          gridSize,
        };
      },
      {
        initialProps: {
          campaignName: CAMPAIGN, characters: CHARACTERS, mapName: MAP,
          mapDisplayName: 'Test Map', onLoadRejected: noticeSpy,
        },
      },
    );
    await act(async () => {});

    expect(noticeSpy).toHaveBeenCalledTimes(1);
    expect(noticeSpy).toHaveBeenCalledWith(buildMapLoadRejectedNotice('Test Map'));

    // The display name is notice-only data: a rename re-render must NOT
    // re-fire the whole-document reload nor double the notice.
    rerender({
      campaignName: CAMPAIGN, characters: CHARACTERS, mapName: MAP,
      mapDisplayName: 'Renamed Row', onLoadRejected: noticeSpy,
    });
    await act(async () => {});
    expect(loadMapDataSpy).toHaveBeenCalledTimes(1);
    expect(noticeSpy).toHaveBeenCalledTimes(1);
  });
});
