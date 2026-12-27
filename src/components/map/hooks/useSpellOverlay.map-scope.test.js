// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 23:13:16
// LANE: useSpellOverlay per-active-map scope (owner ruling 2026-12-06, run BH:
// overlay zones are scoped PER ACTIVE MAP). The /spell-overlay transport is
// campaign-wide by design — rows carry the map SLUG they were placed on and
// every board renders only its own rows. Owned here:
//   · the hook's `overlays` view is the active map's rows (panel "Active (N)",
//     chips, the 2D zone layer and the 3D tier all derive from it), and a
//     board switch re-derives it from the SAME campaign-wide store with zero
//     re-GET/POST (hydration back is instant — no ghosts, no duplicate chips);
//   · Clear All arms from the board-scoped count, POSTs { mapName }, and drops
//     only this map's rows — other maps' rows survive in the store and render
//     on their own board;
//   · SSE clear frames are map-scoped: a foreign clear leaves this board
//     untouched AND really removes the named map's rows (no ghosts there).
// Not owned here (pinned at the stronger home): the slug STAMP on placed rows
// (useSpellOverlay.test.js — state stamp on mount adoption + wire stamp via
// the update lanes; the add POST body carries the same row object the stamp
// produced); SSE add/update/remove lane mechanics and echo survival
// (useSpellOverlay.test.js — foreign-row invisibility is the view filter
// above composed with those lanes, not a separate mechanism); null-row
// fail-soft in .null-row.test.js; refusal rollback in .refusal-rollback.test.js;
// server row-shape + clear 400s in server/routes/spell-overlay-shape-guard.test.js.
import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import useSpellOverlay from './useSpellOverlay.js';
import { fetchSpellOverlays } from '../../../services/maps/spellOverlayService.js';

// Boundary mock: GET transport is proven at the service owner.
vi.mock('../../../services/maps/spellOverlayService.js', () => ({
  fetchSpellOverlays: vi.fn(),
}));

describe('useSpellOverlay per-active-map scope', () => {
  const campaignName = 'test-campaign';
  const sphereOn = (id, mapName) => ({
    id, shape: 'sphere', startGridX: 2, startGridY: 3, angle: 0,
    radiusFt: 20, coneAngle: 0, widthFt: 0, distanceFt: 0, sizeFt: 0,
    color: 'rgba(255,80,60,0.07)', mapName,
  });
  const sse = (data) => ({ key: `spell-overlay-${campaignName}`, data });
  const lastPost = () => JSON.parse(fetchSpy.mock.calls.at(-1)[1].body);

  let fetchSpy;

  beforeEach(() => {
    fetchSpellOverlays.mockResolvedValue([]);
    fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: true });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders only the active map\'s rows; a board switch hides foreign rows and switching back re-hydrates from the SAME store with zero new GET/POST', async () => {
    fetchSpellOverlays.mockResolvedValue([sphereOn('a1', 'map-a'), sphereOn('a2', 'map-a'), sphereOn('b1', 'map-b')]);
    fetchSpellOverlays.mockClear();
    const { result, rerender } = renderHook(
      ({ map }) => useSpellOverlay(campaignName, map),
      { initialProps: { map: 'map-a' } },
    );
    await act(async () => {});
    expect(result.current.overlays.map(o => o.id)).toEqual(['a1', 'a2']);

    fetchSpy.mockClear();
    rerender({ map: 'map-b' });
    // Foreign rows vanish from the view (chips/panel/3D all derive from it)…
    expect(result.current.overlays.map(o => o.id)).toEqual(['b1']);
    // …switching back hydrates from the SAME campaign-wide store, instantly,
    // with no re-GET and no POST (no stale ghosts, no duplicate chips).
    rerender({ map: 'map-a' });
    expect(result.current.overlays.map(o => o.id)).toEqual(['a1', 'a2']);
    expect(fetchSpellOverlays).toHaveBeenCalledTimes(1); // the mount load only
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('Clear All arms with the board-scoped count, POSTs the active mapName, and drops only this map\'s rows', () => {
    const { result, rerender } = renderHook(
      ({ map }) => useSpellOverlay(campaignName, map),
      { initialProps: { map: 'map-a' } },
    );
    act(() => {
      result.current.handleSSEEvent(sse({ action: 'add', overlays: [sphereOn('a1', 'map-a'), sphereOn('b1', 'map-b')] }));
    });
    act(() => { result.current.clearOverlays(); });
    // The confirm names only what this board shows (the store holds 2 rows).
    expect(result.current.pendingOverlayAction).toEqual({
      kind: 'clear',
      count: 1,
      confirm: expect.any(Function),
    });
    act(() => { result.current.confirmOverlayAction(); });
    expect(lastPost()).toEqual({ action: 'clear', mapName: 'map-a' });
    expect(result.current.overlays).toEqual([]);
    // map-b's row survived the board-scoped clear — visible on ITS board.
    rerender({ map: 'map-b' });
    expect(result.current.overlays).toEqual([sphereOn('b1', 'map-b')]);
  });

  it('SSE clear frames are map-scoped — a foreign clear leaves this board untouched and drops only the named map\'s rows', () => {
    const { result, rerender } = renderHook(
      ({ map }) => useSpellOverlay(campaignName, map),
      { initialProps: { map: 'map-a' } },
    );
    act(() => {
      result.current.handleSSEEvent(sse({ action: 'add', overlays: [sphereOn('a1', 'map-a'), sphereOn('b1', 'map-b')] }));
    });
    // A clear naming ANOTHER map leaves this board's rows untouched…
    act(() => {
      result.current.handleSSEEvent(sse({ action: 'clear', mapName: 'map-b' }));
    });
    expect(result.current.overlays).toEqual([sphereOn('a1', 'map-a')]);
    // …and really removed the named map's rows from the campaign-wide store —
    // they are gone on THAT board too (no ghosts left behind).
    rerender({ map: 'map-b' });
    expect(result.current.overlays).toEqual([]);
    // A clear naming THIS map empties it (a1 is back on view — the round trip
    // lost nothing — so the clear, not the switch, is what empties the board).
    rerender({ map: 'map-a' });
    expect(result.current.overlays).toEqual([sphereOn('a1', 'map-a')]);
    act(() => {
      result.current.handleSSEEvent(sse({ action: 'clear', mapName: 'map-a' }));
    });
    expect(result.current.overlays).toEqual([]);
  });
});
