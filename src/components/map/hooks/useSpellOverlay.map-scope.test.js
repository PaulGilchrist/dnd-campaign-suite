// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-06
// LANE: useSpellOverlay per-active-map scope (owner ruling 2026-12-06, run BH:
// overlay zones are scoped PER ACTIVE MAP). The /spell-overlay transport is
// campaign-wide by design — rows carry the map SLUG they were placed on and
// every board renders only its own rows. Owned here:
//   · placement stamps the active map's slug (client-side stamp lane — the
//     server's row-shape + clear 400s are pinned in server/routes/
//     spell-overlay-shape-guard.test.js and spell-overlay.map-scope.test.js);
//   · the hook's `overlays` view is filtered to the active map (so panel
//     "Active (N)", chips, the 2D zone layer and the 3D tier all inherit it);
//   · switching boards re-derives the view from the SAME campaign-wide store
//     with zero re-GET/POST (hydration back is instant, no ghosts/dupes);
//   · Clear All arms from the board-scoped count, POSTs { mapName }, and drops
//     only this map's rows;
//   · SSE add/update/remove/clear merges keep other maps' rows in the store
//     invisible on this board, and a foreign clear frame never wipes them.
// Sibling seams: POST URL bytes + debounce + verbatim adoption stay in
// useSpellOverlay.test.js; null-row fail-soft in .null-row.test.js; refusal
// rollback in .refusal-rollback.test.js.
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
    vi.useFakeTimers();
    fetchSpellOverlays.mockResolvedValue([]);
    fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: true });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('stamps the active map slug on a placed row locally and on the wire', () => {
    const { result } = renderHook(() => useSpellOverlay(campaignName, 'map-a'));
    const draft = sphereOn('z1', 'IGNORED');
    act(() => {
      // The draft arrives un-stamped from createOverlay; the hook owns the stamp.
      result.current.addOverlay({ ...draft, mapName: undefined });
    });
    const stamped = { ...draft, mapName: 'map-a' };
    expect(result.current.overlays).toEqual([stamped]);
    expect(lastPost()).toEqual({ action: 'add', overlays: [stamped] });
  });

  it('renders only the active map\'s rows; a board switch hides foreign rows and switching back re-hydrates with zero new writes', async () => {
    fetchSpellOverlays.mockResolvedValue([sphereOn('a1', 'map-a'), sphereOn('a2', 'map-a'), sphereOn('b1', 'map-b')]);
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
    // The confirm names only what this board shows.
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

  it('SSE clear frames drop only the named map\'s rows — a foreign clear leaves this board untouched', () => {
    const { result } = renderHook(() => useSpellOverlay(campaignName, 'map-a'));
    act(() => {
      result.current.handleSSEEvent(sse({ action: 'add', overlays: [sphereOn('a1', 'map-a'), sphereOn('b1', 'map-b')] }));
    });
    act(() => {
      result.current.handleSSEEvent(sse({ action: 'clear', mapName: 'map-b' }));
    });
    expect(result.current.overlays).toEqual([sphereOn('a1', 'map-a')]);
    act(() => {
      result.current.handleSSEEvent(sse({ action: 'clear', mapName: 'map-a' }));
    });
    expect(result.current.overlays).toEqual([]);
  });

  it('SSE add/update for a foreign map stays invisible on this board but adopts live when it names it', () => {
    const { result } = renderHook(() => useSpellOverlay(campaignName, 'map-a'));
    act(() => {
      result.current.handleSSEEvent(sse({ action: 'add', overlays: [sphereOn('b1', 'map-b')] }));
    });
    expect(result.current.overlays).toEqual([]);
    // A foreign-map UPDATE of one's own row is invisible too…
    act(() => {
      result.current.handleSSEEvent(sse({ action: 'update', overlays: [sphereOn('b1', 'map-b', 'map-b')] }));
    });
    expect(result.current.overlays).toEqual([]);
    // …and the same row ADD for THIS map renders live.
    act(() => {
      result.current.handleSSEEvent(sse({ action: 'add', overlays: [sphereOn('a9', 'map-a')] }));
    });
    expect(result.current.overlays.map(o => o.id)).toEqual(['a9']);
  });
});
