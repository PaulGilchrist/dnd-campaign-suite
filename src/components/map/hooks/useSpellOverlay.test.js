// @maintained-by-ai 2026-11-28
// LANE: useSpellOverlay hook (map) — ownership contract for the hook instance itself:
// mount-load adoption via spellOverlayService, local mutation immediacy, outbound
// POST transport exact URL+body, debounce window semantics, destructive-lane
// descriptor DERIVATION (what the hook arms — the arm/cancel/confirm MECHANICS
// are useDeleteRequest's), and the handleSSEEvent consumer seam (the hook does
// NOT construct EventSource — the app's ONE shared SSE connection wires parent
// dispatch into handleSSEEvent; registration is owned there, #841).
//
// Seams (who owns what):
//   spellOverlayService.test.js     — GET /spell-overlay transport, ok/json/error fallback
//   useDeleteRequest.test.js        — staging mechanics: cancel never runs the closure,
//                                     confirm fires it exactly once, re-arm last-wins.
//                                     Only descriptor CONTENT derivation is re-pinned here.
//   SpellOverlayConfirmModal.test.jsx — descriptor→copy seam (shape-named/everyone-scope/
//                                     count-noun wording)
//   SpellOverlayControls*.test.jsx  — panel internals (picker, params, chips, wiring)
//   sseHandlers-overlay.test.jsx #873 — initiative createOverlayHandler BODY (different module)
//   Map*.test.jsx / container #865    — wiring + DOM routing (mock this hook entirely)
//   useSpellOverlay.null-row.test.js  — null-row fail-soft in the merge lanes
//   useSpellHandlers.test.js #913     — explicitly defers overlay persistence/SSE to this file
//   THIS FILE                         — hook state adoption, POST bytes, debounce, guards,
//                                       descriptor derivation, error-keep, SSE consumer seam.
//                                       Transport bytes pinned HERE only: the lane is
//                                       visitor-writable shared-table authoring BY DESIGN
//                                       (owner ruling 2026-11-08) — no GM/localhost gate to
//                                       pin; the gate is CAMPAIGN_LOCK, server-side.
//
// Mock hygiene: spellOverlayService boundary-mocked (GET transport proven at owner);
// global fetch mocked in beforeEach (zero real network, deterministic, #906); fake timers
// only for the 150ms update debounce (permitted network-debounce category — deterministic
// flush via advanceTimersByTime, no sleeps); state asserted with exact literals, not
// memo identity (#796).
//
// Old→new map (13→10): local-mutations + per-item-remove-descriptor + clear-descriptor +
// count-1-vs-2 ×4 → T2 (one exact descriptor-derivation test; cancel-inert/accept-once
// mechanics dropped as useDeleteRequest-owned, count-noun copy dropped as modal-owned,
// count is just board length so one count-2 arm pins the derivation; accept POST bytes
// were already T3). Mount-adoption, POST-bytes, error-keep, debounce-window,
// unmount-cancel, immediate-flush, SSE-lifecycle, SSE-guards, pendingOverlay kept.
import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import useSpellOverlay from './useSpellOverlay.js';
import { fetchSpellOverlays } from '../../../services/maps/spellOverlayService.js';

// Boundary mock: GET transport and its error fallbacks are proven at the service owner.
vi.mock('../../../services/maps/spellOverlayService.js', () => ({
  fetchSpellOverlays: vi.fn(),
}));

describe('useSpellOverlay', () => {
  const campaignName = 'test-campaign';
  const URL = '/spell-overlay?campaign=test-campaign';
  // Per-map scope law (owner ruling 2026-12-06): the hook's `overlays` view
  // is the rows stamped with the active board's slug, so fixtures ride it.
  const o1 = { id: 'o1', name: 'Fireball', radius: 20, mapName: 'test-map' };
  const o2 = { id: 'o2', name: 'Cone', angle: 60, mapName: 'test-map' };

  let fetchSpy;
  let confirmSpy;

  beforeEach(() => {
    vi.useFakeTimers();
    fetchSpellOverlays.mockResolvedValue([]);
    fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: true });
    // Destructive lanes no longer ride a native confirm (backlog 2026-11-01
    // BA): the spy proves zero native tolls while the staged dialog tier
    // owns the decision.
    confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const getHook = (campaign = campaignName, map = 'test-map') =>
    renderHook(() => useSpellOverlay(campaign, map));

  it('adopts server overlays verbatim on mount, deduping by id against local adds', async () => {
    const srv1 = { id: 's1', name: 'Server', radius: 10, mapName: 'test-map' };
    const srv2 = { id: 's2', name: 'Server2', radius: 15, mapName: 'test-map' };
    fetchSpellOverlays.mockResolvedValue([srv1, srv2]);
    const { result } = getHook();
    expect(fetchSpellOverlays).toHaveBeenCalledTimes(1);
    expect(fetchSpellOverlays).toHaveBeenCalledWith(campaignName);
    act(() => {
      result.current.addOverlay({ id: 's1', name: 'Local', radius: 20 });
    });
    await act(async () => {});
    expect(result.current.overlays).toEqual([
      // addOverlay stamps the active map's slug on the optimistic row.
      { id: 's1', name: 'Local', radius: 20, mapName: 'test-map' },
      srv2,
    ]);

    // No campaign → no load attempt.
    fetchSpellOverlays.mockClear();
    renderHook(() => useSpellOverlay(undefined, undefined));
    expect(fetchSpellOverlays).not.toHaveBeenCalled();
  });

  // The modal renders its copy verbatim from this descriptor (copy proven at
  // SpellOverlayConfirmModal); the arm/cancel/confirm mechanics are pinned at
  // useDeleteRequest. Owned here: WHAT the hook stuffs into the descriptor —
  // shape-derived label with the honest generic fallback, and the count
  // frozen from the board at arm time — plus that arming writes nothing.
  it('applies local mutations immediately and derives exact destructive-lane descriptors without writing on arm', () => {
    const sphere = { id: 'sp1', shape: 'sphere', radiusFt: 20, mapName: 'test-map' };
    const cube = { id: 'cb1', shape: 'cube', sizeFt: 15, mapName: 'test-map' };
    const sphereV2 = { id: 'sp1', shape: 'sphere', radiusFt: 40, mapName: 'test-map' };
    const { result } = getHook();
    act(() => {
      result.current.addOverlay(sphere);
      result.current.addOverlay(cube);
    });
    expect(result.current.overlays).toEqual([sphere, cube]);

    // updateOverlay reflects locally at once (POST debounce is its own test);
    // unknown ids are silent no-ops.
    act(() => {
      result.current.updateOverlay(sphereV2);
      result.current.updateOverlay({ id: 'ghost', name: 'Phantom' });
    });
    expect(result.current.overlays).toEqual([sphereV2, cube]);
    fetchSpy.mockClear();

    act(() => { result.current.removeOverlay('sp1'); });
    expect(result.current.pendingOverlayAction).toEqual({
      kind: 'remove',
      label: 'Sphere',
      confirm: expect.any(Function),
    });
    act(() => { result.current.cancelOverlayAction(); });

    act(() => { result.current.clearOverlays(); });
    expect(result.current.pendingOverlayAction).toEqual({
      kind: 'clear',
      count: 2,
      confirm: expect.any(Function),
    });
    act(() => { result.current.cancelOverlayAction(); });
    // Arming and cancelling wrote nothing to the transport.
    expect(fetchSpy).not.toHaveBeenCalled();

    // Unknown id still arms honestly with the generic fallback (house
    // pattern: usePlacedItems' 'placed item' label for miss-named tokens) —
    // and its accept leg removes nothing.
    act(() => { result.current.removeOverlay('ghost'); });
    expect(result.current.pendingOverlayAction.label).toBe('spell');
    act(() => { result.current.confirmOverlayAction(); });
    expect(result.current.overlays).toEqual([sphereV2, cube]);
  });

  it('POSTs add/remove/clear to the exact spell-overlay URL with exact bodies, once each', () => {
    const { result } = getHook();
    act(() => {
      result.current.addOverlay(o1);
      result.current.removeOverlay('o1');
      result.current.confirmOverlayAction();
      result.current.clearOverlays();
      result.current.confirmOverlayAction();
    });
    expect(
      fetchSpy.mock.calls.map(([url, opts]) => [url, opts.method, JSON.parse(opts.body)])
    ).toEqual([
      [URL, 'POST', { action: 'add', overlays: [o1] }],
      [URL, 'POST', { action: 'remove', overlayId: 'o1' }],
      [URL, 'POST', { action: 'clear', mapName: 'test-map' }],
    ]);
    expect(result.current.overlays).toEqual([]);
    // Every leg stayed native-confirm-free.
    expect(confirmSpy).not.toHaveBeenCalled();
  });

  it('logs and keeps optimistic state when the transport fails', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    fetchSpy.mockRejectedValue(new Error('API fail'));
    const { result } = getHook();
    act(() => {
      result.current.addOverlay(o1);
    });
    await act(async () => {});
    expect(consoleSpy).toHaveBeenCalledWith('Spell overlay API error:', expect.any(Error));
    expect(result.current.overlays).toEqual([o1]);
  });

  it('debounces updateOverlay and coalesces rapid updates to the latest', () => {
    const { result } = getHook();
    act(() => {
      result.current.addOverlay(o1);
    });
    fetchSpy.mockClear();
    act(() => {
      result.current.updateOverlay({ id: 'o1', name: 'Fireball', radius: 30 });
      result.current.updateOverlay({ id: 'o1', name: 'Fireball', radius: 40 });
      result.current.updateOverlay({ id: 'o1', name: 'Fireball', radius: 50 });
    });
    act(() => {
      vi.advanceTimersByTime(149);
    });
    expect(fetchSpy).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy).toHaveBeenCalledWith(
      URL,
      expect.objectContaining({ body: JSON.stringify({ action: 'update', overlays: [{ id: 'o1', name: 'Fireball', radius: 50, mapName: 'test-map' }] }) }),
    );
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it('debounce timer is cleared on unmount — a pending update never POSTs post-unmount (fix#337S #914)', () => {
    const { result, unmount } = getHook();
    act(() => {
      result.current.addOverlay(o1);
    });
    fetchSpy.mockClear();
    act(() => {
      result.current.updateOverlay({ id: 'o1', name: 'Fireball', radius: 30 });
    });
    unmount();
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('updateOverlayImmediate POSTs at once and cancels the pending debounce', () => {
    const { result } = getHook();
    act(() => {
      result.current.addOverlay(o1);
    });
    fetchSpy.mockClear();
    act(() => {
      result.current.updateOverlay({ id: 'o1', name: 'Fireball', radius: 30 });
      result.current.updateOverlayImmediate({ id: 'o1', name: 'Fireball', radius: 40 });
    });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy).toHaveBeenCalledWith(
      URL,
      expect.objectContaining({ body: JSON.stringify({ action: 'update', overlays: [{ id: 'o1', name: 'Fireball', radius: 40, mapName: 'test-map' }] }) }),
    );
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(result.current.overlays).toEqual([{ id: 'o1', name: 'Fireball', radius: 40, mapName: 'test-map' }]);
  });

  it('adopts SSE add/update/remove/clear payloads verbatim and survives echoed events', () => {
    const { result } = getHook();
    act(() => {
      result.current.addOverlay(o1);
    });
    const sse = (data) => ({ key: 'spell-overlay-test-campaign', data });
    const o1v2 = { id: 'o1', name: 'Fireball Updated', radius: 30, mapName: 'test-map' };

    act(() => {
      // add: appends new verbatim, dedupes existing id (first bytes win)
      result.current.handleSSEEvent(sse({ action: 'add', overlays: [o2, { id: 'o1', name: 'Dup' }] }));
    });
    expect(result.current.overlays).toEqual([o1, o2]);

    act(() => {
      // update: replaces by id, ignores unknown id
      result.current.handleSSEEvent(sse({ action: 'update', overlays: [o1v2, { id: 'ghost' }] }));
      // echo of the same event: stable state, no duplicate writes
      result.current.handleSSEEvent(sse({ action: 'update', overlays: [o1v2] }));
    });
    expect(result.current.overlays).toEqual([o1v2, o2]);

    act(() => {
      // remove: drops by id, unknown id is a no-op
      result.current.handleSSEEvent(sse({ action: 'remove', overlayId: 'o2' }));
      result.current.handleSSEEvent(sse({ action: 'remove', overlayId: 'ghost' }));
    });
    expect(result.current.overlays).toEqual([o1v2]);

    act(() => {
        // Board-scoped clear frames carry the cleared map's slug (other
        // maps' rows survive — pinned in useSpellOverlay.map-scope.test.js).
      result.current.handleSSEEvent(sse({ action: 'clear', mapName: 'test-map' }));
    });
    expect(result.current.overlays).toEqual([]);
  });

  it('writes nothing for malformed, foreign-prefixed, or foreign-campaign events', () => {
    const { result } = getHook();
    act(() => {
      result.current.addOverlay(o1);
    });
    const KEY = 'spell-overlay-test-campaign';
    const ignored = [
      ['null event', null],
      ['event without key', { data: { action: 'clear' } }],
      ['foreign key prefix', { key: 'other-event', data: { action: 'clear' } }],
      ['foreign campaign', { key: 'spell-overlay-other-campaign', data: { action: 'clear' } }],
      ['event without data', { key: KEY }],
      ['unknown action', { key: KEY, data: { action: 'unknown' } }],
      ['add with empty overlays', { key: KEY, data: { action: 'add', overlays: [] } }],
      ['update with empty overlays', { key: KEY, data: { action: 'update', overlays: [] } }],
      ['remove without overlayId', { key: KEY, data: { action: 'remove' } }],
    ];
    for (const [label, event] of ignored) {
      act(() => {
        result.current.handleSSEEvent(event);
      });
      expect(result.current.overlays, label).toEqual([o1]);
    }
  });

  it('round-trips pendingOverlay locally without touching the transport', () => {
    const { result } = getHook();
    expect(result.current.pendingOverlay).toBeNull();
    const pending = { id: 'new', name: 'Placement', radius: 10 };
    act(() => {
      result.current.setPendingOverlay(pending);
    });
    expect(result.current.pendingOverlay).toEqual(pending);
    expect(fetchSpy).not.toHaveBeenCalled();
    act(() => {
      result.current.setPendingOverlay(null);
    });
    expect(result.current.pendingOverlay).toBeNull();
  });
});
