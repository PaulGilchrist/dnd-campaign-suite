// @maintained-by-ai 2026-12-10
// useJourneyChoices (travel-route-choices plan): the campaign-meta feature
// gate — default ON (an absent field answers true), a failed FIRST load keeps
// the ON default (the feature never bricks the travel lane), a failed live
// refresh keeps the LAST-KNOWN value, live convergence rides the existing
// campaigns-list 'updated' SSE event (no new lane), and saveJourneyChoices
// writes through PUT /meta then settles optimistic local state.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';
import useJourneyChoices from './useJourneyChoices.js';

const sseHandlers = new Map();
vi.mock('../../services/ui/sseClient.js', () => ({
  subscribeToSSE: vi.fn((campaignName, handler) => {
    sseHandlers.set(campaignName, handler);
    return () => sseHandlers.delete(campaignName);
  }),
}));

const loadMeta = vi.fn();
const saveChoices = vi.fn();
vi.mock('../../services/campaign/campaignMetaService.js', () => ({
  loadCampaignMeta: (...args) => loadMeta(...args),
  saveCampaignJourneyChoices: (...args) => saveChoices(...args),
}));

function fireCampaignsList(campaign, action = 'updated') {
  const handler = sseHandlers.get(campaign);
  handler({ key: 'campaigns-list', data: { action, campaign } });
}

beforeEach(() => {
  sseHandlers.clear();
  loadMeta.mockReset().mockResolvedValue({ type: 'standard', hiddenViews: [], journeyChoices: true });
  saveChoices.mockReset().mockResolvedValue({});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe('useJourneyChoices — load + defaults', () => {
  it('starts ON while the first read is in flight, then adopts the stored gate', async () => {
    loadMeta.mockResolvedValue({ type: 'standard', hiddenViews: [], journeyChoices: false });
    const { result } = renderHook(() => useJourneyChoices('test-campaign'));
    // In flight: the ON default (a blip never disables the feature by lag).
    expect(result.current.journeyChoices).toBe(true);
    await waitFor(() => expect(loadMeta).toHaveBeenCalledWith('test-campaign'));
    await waitFor(() => expect(result.current.journeyChoices).toBe(false));
  });

  it('a FAILED first load keeps the ON default (the travel lane never bricks)', async () => {
    loadMeta.mockRejectedValue(new Error('offline'));
    const { result } = renderHook(() => useJourneyChoices('test-campaign'));
    await waitFor(() => expect(loadMeta).toHaveBeenCalled());
    expect(result.current.journeyChoices).toBe(true);
  });

  it('with no campaign open: ON default, no reads, no SSE, and a save refuses', async () => {
    const { result } = renderHook(() => useJourneyChoices(null));
    expect(result.current.journeyChoices).toBe(true);
    expect(loadMeta).not.toHaveBeenCalled();
    expect(sseHandlers.size).toBe(0);
    await expect(result.current.saveJourneyChoices(false)).rejects.toThrow('No campaign is open');
    expect(saveChoices).not.toHaveBeenCalled();
  });
});

describe('useJourneyChoices — live convergence via the campaigns-list event', () => {
  it('re-reads on a meta update from another writer and adopts the new gate', async () => {
    loadMeta.mockResolvedValue({ type: 'standard', hiddenViews: [], journeyChoices: true });
    const { result } = renderHook(() => useJourneyChoices('test-campaign'));
    await waitFor(() => expect(loadMeta).toHaveBeenCalledTimes(1));

    loadMeta.mockResolvedValue({ type: 'standard', hiddenViews: [], journeyChoices: false });
    act(() => { fireCampaignsList('test-campaign'); });
    await waitFor(() => expect(result.current.journeyChoices).toBe(false));
  });

  it('a FAILED live refresh keeps the last-known value (a toggle never flips on a blip)', async () => {
    loadMeta.mockResolvedValue({ type: 'standard', hiddenViews: [], journeyChoices: false });
    const { result } = renderHook(() => useJourneyChoices('test-campaign'));
    await waitFor(() => expect(result.current.journeyChoices).toBe(false));

    loadMeta.mockRejectedValue(new Error('offline'));
    act(() => { fireCampaignsList('test-campaign'); });
    await waitFor(() => expect(loadMeta).toHaveBeenCalledTimes(2));
    expect(result.current.journeyChoices).toBe(false);
  });

  it('ignores events for other campaigns and non-update actions', async () => {
    const { result } = renderHook(() => useJourneyChoices('test-campaign'));
    await waitFor(() => expect(loadMeta).toHaveBeenCalledTimes(1));
    const handler = sseHandlers.get('test-campaign');
    act(() => {
      handler({ key: 'campaigns-list', data: { action: 'updated', campaign: 'other-campaign' } });
      handler({ key: 'change-test-campaign-travel-mode', data: {} });
    });
    expect(loadMeta).toHaveBeenCalledTimes(1);
    expect(result.current.journeyChoices).toBe(true);
  });

  it('on campaign switch: unsubscribes the old lane and a late response from the campaign you LEFT never paints over the new one', async () => {
    let resolveA;
    loadMeta.mockImplementation((name) => name === 'a'
      ? new Promise((resolve) => { resolveA = resolve; })
      : Promise.resolve({ journeyChoices: false }));
    const { result, rerender } = renderHook(
      ({ name }) => useJourneyChoices(name),
      { initialProps: { name: 'a' } },
    );
    await waitFor(() => expect(sseHandlers.has('a')).toBe(true));
    rerender({ name: 'b' });
    await waitFor(() => expect(sseHandlers.has('a')).toBe(false));
    expect(sseHandlers.has('b')).toBe(true);
    await waitFor(() => expect(result.current.journeyChoices).toBe(false));

    // Campaign 'a''s first read resolves late — it must not overwrite 'b'.
    await act(async () => { resolveA({ journeyChoices: true }); });
    expect(result.current.journeyChoices).toBe(false);
  });

  // Same-campaign overlap (SESSION 21 addendum 9 ruling — the request-
  // generation counter): campaignRef discriminates campaign IDENTITY, but
  // two overlapping reads for the SAME campaign (back-to-back 'updated'
  // events) share the name — the earlier-issued, slower response can still
  // win by resolution order. The LATEST ISSUED read wins.
  it('two overlapping same-campaign refreshes: the earlier-issued slower read never lands after the latest', async () => {
    loadMeta.mockResolvedValueOnce({ journeyChoices: false });
    const { result } = renderHook(() => useJourneyChoices('test-campaign'));
    await waitFor(() => expect(result.current.journeyChoices).toBe(false));

    // Back-to-back 'updated' events → two overlapping reads. The LATEST
    // read resolves normally; the earlier-issued read is still in flight
    // carrying the older value.
    let resolveFirst;
    loadMeta
      .mockImplementationOnce(() => new Promise((resolve) => { resolveFirst = resolve; }))
      .mockResolvedValueOnce({ journeyChoices: false });
    act(() => { fireCampaignsList('test-campaign'); });
    act(() => { fireCampaignsList('test-campaign'); });
    await waitFor(() => expect(loadMeta).toHaveBeenCalledTimes(3));

    // The earlier-issued read lands LAST with the older value: the
    // generation guard discards it — the stale gate must never flip back.
    await act(async () => { resolveFirst({ journeyChoices: true }); });
    expect(result.current.journeyChoices).toBe(false);
  });

  it('an earlier-issued refresh that resolves FIRST is still superseded — the stale gate never paints', async () => {
    // Mount keeps the default ON; both overlapping reads carry the newer
    // OFF value.
    const { result } = renderHook(() => useJourneyChoices('test-campaign'));
    await waitFor(() => expect(result.current.journeyChoices).toBe(true));

    let resolveFirst;
    let resolveSecond;
    loadMeta
      .mockImplementationOnce(() => new Promise((resolve) => { resolveFirst = resolve; }))
      .mockImplementationOnce(() => new Promise((resolve) => { resolveSecond = resolve; }));
    act(() => { fireCampaignsList('test-campaign'); });
    act(() => { fireCampaignsList('test-campaign'); });

    // The EARLIER-issued read resolves first: the generation guard must
    // still refuse it (the latest read is already current) — the gate stays
    // ON until the latest read lands.
    await act(async () => {
      resolveFirst({ journeyChoices: false });
    });
    expect(result.current.journeyChoices).toBe(true);

    // The latest read then lands and applies.
    await act(async () => {
      resolveSecond({ journeyChoices: false });
    });
    expect(result.current.journeyChoices).toBe(false);
  });
});

describe('useJourneyChoices — save round-trip', () => {
  it('saveJourneyChoices PUTs the boolean and settles optimistic local state', async () => {
    loadMeta.mockResolvedValue({ type: 'standard', hiddenViews: [], journeyChoices: true });
    const { result } = renderHook(() => useJourneyChoices('test-campaign'));
    await waitFor(() => expect(loadMeta).toHaveBeenCalledTimes(1));

    await act(async () => { await result.current.saveJourneyChoices(false); });
    expect(saveChoices).toHaveBeenCalledWith('test-campaign', false);
    expect(result.current.journeyChoices).toBe(false);
  });

  it('a FAILED save leaves the gate untouched (the prop never moved)', async () => {
    loadMeta.mockResolvedValue({ type: 'standard', hiddenViews: [], journeyChoices: true });
    saveChoices.mockRejectedValue(new Error('Only the GM (localhost) can set the campaign meta'));
    const { result } = renderHook(() => useJourneyChoices('test-campaign'));
    await waitFor(() => expect(loadMeta).toHaveBeenCalledTimes(1));

    await act(async () => {
      await expect(result.current.saveJourneyChoices(false)).rejects.toThrow('Only the GM');
    });
    expect(result.current.journeyChoices).toBe(true);
  });
});