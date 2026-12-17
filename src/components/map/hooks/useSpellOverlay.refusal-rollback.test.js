// @maintained-by-ai 2026-12-06
// LANE: useSpellOverlay named-refusal rollback (bug-overlay-falsy-param-
// placement-silent-ghost). A refused add (server fail-closed 400 with a
// plain-English error, no SSE frame published) used to leave the optimistic
// row in local store forever — never rendered, never counted in the panel,
// zero visible feedback — while other clients stayed honest. The law pinned
// here mirrors the map-lane fail-fast-4xx posture: a NAMED refusal rolls the
// ghost back by id and surfaces the server's own copy via onWriteRejected
// (Map.jsx wires the shared map-notice toast); a transport failure keeps the
// row (the pinned keep-optimistic law — pinned by the transport-failure test
// below; useSpellOverlay.test.js trimmed its subset copy 2026-12-13) and shows
// no notice. Sibling seams: POST bytes/debounce/SSE adoption stay in
// useSpellOverlay.test.js; the input-lane clamp that prevents falsy rows is
// pinned in SpellOverlayControls.test.jsx.
import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import useSpellOverlay from './useSpellOverlay.js';

vi.mock('../../../services/maps/spellOverlayService.js', () => ({
  fetchSpellOverlays: vi.fn(),
}));

import { fetchSpellOverlays } from '../../../services/maps/spellOverlayService.js';

describe('useSpellOverlay named-refusal rollback', () => {
  const campaignName = 'test-campaign';
  // Rows carry the active board's slug once the hook stamps them
  // (per-map scope law, 2026-12-06); `ghost` is refused for radiusFt:0.
  const ghost = { id: 'ghost-1', shape: 'cylinder', startGridX: 19, startGridY: 8, radiusFt: 0, color: 'rgba(255,80,60,0.07)', mapName: 'test-map' };
  const valid = { id: 'ok-1', shape: 'cylinder', startGridX: 3, startGridY: 3, radiusFt: 5, color: 'rgba(255,80,60,0.07)', mapName: 'test-map' };
  const REFUSAL = 'Spell overlay rejected: every overlay needs an id, a known shape, finite startGridX/startGridY numbers, a positive size for its shape (e.g. radiusFt for a sphere), a color string and a mapName — radiusFt must be a positive number for a cylinder.';

  let fetchSpy;
  let onWriteRejected;

  beforeEach(() => {
    fetchSpellOverlays.mockResolvedValue([]);
    onWriteRejected = vi.fn();
    fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: true });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  const refusedResponse = {
    ok: false,
    status: 400,
    json: async () => ({ error: REFUSAL }),
  };

  const getHook = () =>
    renderHook(() => useSpellOverlay(campaignName, 'test-map', { onWriteRejected }));

  it('rolls back the refused add and surfaces the server copy verbatim', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    fetchSpy.mockImplementation(async (_url, opts) =>
      String(opts.body).includes(ghost.id) ? refusedResponse : { ok: true });
    const { result } = getHook();
    act(() => {
      result.current.addOverlay(valid);
      result.current.addOverlay(ghost);
    });
    expect(result.current.overlays).toEqual([valid, ghost]);
    await act(async () => {});
    // The refused row is gone; the accepted row stays untouched.
    expect(result.current.overlays).toEqual([valid]);
    expect(onWriteRejected).toHaveBeenCalledTimes(1);
    expect(onWriteRejected).toHaveBeenCalledWith(REFUSAL);
    expect(consoleSpy).toHaveBeenCalledWith('Spell overlay add refused (400):', REFUSAL);
  });

  it('keeps the row and shows no notice on an accepted add', async () => {
    const { result } = getHook();
    act(() => {
      result.current.addOverlay(valid);
    });
    await act(async () => {});
    expect(result.current.overlays).toEqual([valid]);
    expect(onWriteRejected).not.toHaveBeenCalled();
  });

  it('keeps the row and shows no notice on transport failure (pinned keep-optimistic law)', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    fetchSpy.mockRejectedValue(new Error('API fail'));
    const { result } = getHook();
    act(() => {
      result.current.addOverlay(ghost);
    });
    await act(async () => {});
    expect(result.current.overlays).toEqual([ghost]);
    expect(onWriteRejected).not.toHaveBeenCalled();
    expect(consoleSpy).toHaveBeenCalledWith('Spell overlay API error:', expect.any(Error));
  });

  it('builds an honest refusal copy when the refusal body carries no error string', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    fetchSpy.mockResolvedValue({ ok: false, status: 403, json: async () => ({}) });
    const { result } = getHook();
    act(() => {
      result.current.addOverlay(valid);
    });
    await act(async () => {});
    expect(result.current.overlays).toEqual([]);
    // Copy bytes are owned here (the toast renders the string verbatim —
    // MapNoticeToast.test.jsx owns the rendering seam, so it is not re-pinned
    // there): the status code is interpolated from the response.
    expect(onWriteRejected.mock.calls[0][0]).toBe('Spell overlay add refused (403) — nothing was saved.');
    expect(onWriteRejected).toHaveBeenCalledTimes(1);
  });

  it('survives a refusal with no onWriteRejected callback wired (third arg optional)', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    fetchSpy.mockResolvedValue(refusedResponse);
    const { result } = renderHook(() => useSpellOverlay(campaignName, 'test-map'));
    act(() => {
      result.current.addOverlay(ghost);
    });
    await act(async () => {});
    expect(result.current.overlays).toEqual([]);
  });
});
