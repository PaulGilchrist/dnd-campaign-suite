// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// Campaign-meta hook (Item 1): loads the type + toolbelt on campaign enter,
// converges LIVE by re-reading on the existing campaigns-list 'updated' SSE
// event (no new lane), keeps the all-visible default on a failed FIRST load
// (nav must never brick) but holds the LAST-KNOWN set on a failed live
// refresh, and saveHiddenViews settles local state only AFTER the PUT /meta
// write succeeds (a rejected save changes nothing).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';
import useCampaignMeta, { useHiddenViewFallback } from './useCampaignMeta.js';

const sseHandlers = new Map();
vi.mock('../../services/ui/sseClient.js', () => ({
  subscribeToSSE: vi.fn((campaignName, handler) => {
    sseHandlers.set(campaignName, handler);
    return () => sseHandlers.delete(campaignName);
  }),
}));

const loadMeta = vi.fn();
const saveToolbelt = vi.fn();
vi.mock('../../services/campaign/campaignMetaService.js', () => ({
  loadCampaignMeta: (...args) => loadMeta(...args),
  saveCampaignToolbelt: (...args) => saveToolbelt(...args),
}));

const ALL_VISIBLE = { type: 'standard', hiddenViews: [] };

function fireCampaignsList(campaign, action = 'updated') {
  const handler = sseHandlers.get(campaign);
  handler({ key: 'campaigns-list', data: { action, campaign } });
}

beforeEach(() => {
  sseHandlers.clear();
  loadMeta.mockReset().mockResolvedValue({ ...ALL_VISIBLE });
  saveToolbelt.mockReset().mockResolvedValue({});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe('useCampaignMeta — load + defaults', () => {
  it('starts ALL-visible while the first read is in flight, then adopts the stored set', async () => {
    loadMeta.mockResolvedValue({ type: 'starter', hiddenViews: ['music', 'initiative'] });
    const { result } = renderHook(() => useCampaignMeta('test-campaign'));
    // In flight: the nav must show every view (never a blank/blocked sidebar).
    expect(result.current).toMatchObject({ campaignType: 'standard', hiddenViews: [] });
    await waitFor(() => expect(loadMeta).toHaveBeenCalledWith('test-campaign'));
    await waitFor(() => expect(result.current.hiddenViews).toEqual(['music', 'initiative']));
    expect(result.current.campaignType).toBe('starter');
  });

  it('a FAILED first load keeps the all-visible default and logs loudly (a blip never bricks the nav, never fails silently)', async () => {
    loadMeta.mockRejectedValue(new Error('offline'));
    const { result } = renderHook(() => useCampaignMeta('test-campaign'));
    await waitFor(() => expect(loadMeta).toHaveBeenCalled());
    expect(result.current).toMatchObject({ campaignType: 'standard', hiddenViews: [] });
    await waitFor(() => expect(console.error).toHaveBeenCalled());
  });

  it('with no campaign open: all-visible default, no reads, no SSE, and a save refuses', async () => {
    const { result } = renderHook(() => useCampaignMeta(null));
    expect(result.current).toMatchObject({ campaignType: 'standard', hiddenViews: [] });
    expect(loadMeta).not.toHaveBeenCalled();
    expect(sseHandlers.size).toBe(0);
    await expect(result.current.saveHiddenViews(['music'])).rejects.toThrow('No campaign is open');
    expect(saveToolbelt).not.toHaveBeenCalled();
  });
});

describe('useCampaignMeta — live convergence via the campaigns-list event', () => {
  it('re-reads the meta when the GM writes the toolbelt (visitor convergence, no reload)', async () => {
    loadMeta.mockResolvedValue({ ...ALL_VISIBLE });
    const { result } = renderHook(() => useCampaignMeta('test-campaign'));
    await waitFor(() => expect(result.current.hiddenViews).toEqual([]));

    loadMeta.mockResolvedValue({ type: 'standard', hiddenViews: ['mapsManager'] });
    fireCampaignsList('test-campaign');
    await waitFor(() => expect(result.current.hiddenViews).toEqual(['mapsManager']));
    expect(loadMeta).toHaveBeenCalledTimes(2);
  });

  it('ignores events for other campaigns, other actions, and other keys', async () => {
    const { result } = renderHook(() => useCampaignMeta('test-campaign'));
    await waitFor(() => expect(loadMeta).toHaveBeenCalledTimes(1));
    // Everything arrives on THIS tab's handler — the hook's own filters must
    // reject off-target campaigns, other actions, and other event keys. The
    // handler invokes the read SYNCHRONOUSLY, so the call-count check below
    // needs no async flush to be conclusive.
    const handler = sseHandlers.get('test-campaign');
    handler({ key: 'change-test-campaign-combatSummary', data: {} });
    handler({ key: 'campaigns-list', data: { action: 'updated', campaign: 'other-campaign' } });
    handler({ key: 'campaigns-list', data: { action: 'deleted', campaign: 'test-campaign' } });
    expect(loadMeta).toHaveBeenCalledTimes(1);
    expect(result.current.hiddenViews).toEqual([]);
  });

  it('a FAILED live refresh keeps the last-known set and logs loudly (never pastes defaults over a working nav)', async () => {
    loadMeta.mockResolvedValue({ type: 'standard', hiddenViews: ['music'] });
    const { result } = renderHook(() => useCampaignMeta('test-campaign'));
    await waitFor(() => expect(result.current.hiddenViews).toEqual(['music']));

    loadMeta.mockRejectedValue(new Error('blip'));
    fireCampaignsList('test-campaign');
    await waitFor(() => expect(loadMeta).toHaveBeenCalledTimes(2));
    expect(result.current.hiddenViews).toEqual(['music']);
    await waitFor(() => expect(console.error).toHaveBeenCalled());
  });

  it('on campaign switch: unsubscribes the old lane and a late response from the campaign you LEFT never paints over the new one', async () => {
    let resolveA;
    loadMeta.mockImplementation((name) => name === 'a'
      ? new Promise((resolve) => { resolveA = resolve; })
      : Promise.resolve({ type: 'standard', hiddenViews: ['maps'] }));
    const { result, rerender } = renderHook(
      ({ name }) => useCampaignMeta(name),
      { initialProps: { name: 'a' } },
    );
    await waitFor(() => expect(sseHandlers.has('a')).toBe(true));
    rerender({ name: 'b' });
    await waitFor(() => expect(sseHandlers.has('a')).toBe(false));
    expect(sseHandlers.has('b')).toBe(true);
    await waitFor(() => expect(result.current.hiddenViews).toEqual(['maps']));

    // Campaign 'a''s first read resolves late — it must not overwrite 'b'.
    await act(async () => { resolveA({ type: 'starter', hiddenViews: ['music'] }); });
    expect(result.current).toMatchObject({ campaignType: 'standard', hiddenViews: ['maps'] });
  });

  // Same-campaign overlap (SESSION 21 addendum 9 ruling — the request-
  // generation counter): campaignRef discriminates campaign IDENTITY, but
  // two overlapping reads for the SAME campaign (back-to-back 'updated'
  // events) share the name — only the LATEST ISSUED read may set the meta,
  // in EITHER resolution order. One test, both orders: stale-first must be
  // refused while the latest is pending; stale-last must never overwrite
  // the latest once it has painted.
  it('two overlapping same-campaign refreshes: the stale read is discarded whether it lands before or after the latest', async () => {
    loadMeta.mockResolvedValueOnce({ type: 'standard', hiddenViews: ['music'] });
    const { result } = renderHook(() => useCampaignMeta('test-campaign'));
    await waitFor(() => expect(result.current.hiddenViews).toEqual(['music']));

    // Overlap pair 1 — the earlier-issued read resolves FIRST: still
    // superseded (the latest read is already current), and the latest then
    // lands and applies.
    let resolveFirst;
    let resolveSecond;
    loadMeta
      .mockImplementationOnce(() => new Promise((resolve) => { resolveFirst = resolve; }))
      .mockImplementationOnce(() => new Promise((resolve) => { resolveSecond = resolve; }));
    act(() => { fireCampaignsList('test-campaign'); });
    act(() => { fireCampaignsList('test-campaign'); });

    await act(async () => {
      resolveFirst({ type: 'standard', hiddenViews: ['first-stale'] });
    });
    expect(result.current.hiddenViews).toEqual(['music']);

    await act(async () => {
      resolveSecond({ type: 'standard', hiddenViews: ['second'] });
    });
    expect(result.current.hiddenViews).toEqual(['second']);
    expect(loadMeta).toHaveBeenCalledTimes(3);

    // Overlap pair 2 — the earlier-issued read resolves LAST: after the
    // latest already painted, the stale set must never overwrite it back.
    let resolveThird;
    let resolveFourth;
    loadMeta
      .mockImplementationOnce(() => new Promise((resolve) => { resolveThird = resolve; }))
      .mockImplementationOnce(() => new Promise((resolve) => { resolveFourth = resolve; }));
    act(() => { fireCampaignsList('test-campaign'); });
    act(() => { fireCampaignsList('test-campaign'); });

    await act(async () => {
      resolveFourth({ type: 'standard', hiddenViews: ['fourth'] });
    });
    expect(result.current.hiddenViews).toEqual(['fourth']);

    await act(async () => {
      resolveThird({ type: 'standard', hiddenViews: ['third-stale'] });
    });
    expect(result.current.hiddenViews).toEqual(['fourth']);
    expect(loadMeta).toHaveBeenCalledTimes(5);
  });
});

describe('useCampaignMeta — save round-trip', () => {
  it('hide/show round-trip: PUTs the set, settles locally, and the SSE echo re-read confirms', async () => {
    const { result } = renderHook(() => useCampaignMeta('test-campaign'));
    await waitFor(() => expect(loadMeta).toHaveBeenCalledTimes(1));

    saveToolbelt.mockImplementation(async (_c, views) => {
      loadMeta.mockResolvedValue({ type: 'standard', hiddenViews: views });
      return {};
    });
    await act(async () => { await result.current.saveHiddenViews(['initiative', 'music']); });
    expect(saveToolbelt).toHaveBeenCalledWith('test-campaign', ['initiative', 'music']);
    expect(result.current.hiddenViews).toEqual(['initiative', 'music']);

    fireCampaignsList('test-campaign');
    await waitFor(() => expect(result.current.hiddenViews).toEqual(['initiative', 'music']));
    expect(loadMeta).toHaveBeenCalledTimes(2);
  });

  it('a rejected save leaves the visible set UNCHANGED (no optimistic lie before the write)', async () => {
    const { result } = renderHook(() => useCampaignMeta('test-campaign'));
    await waitFor(() => expect(loadMeta).toHaveBeenCalledTimes(1));
    saveToolbelt.mockRejectedValue(new Error('Only the GM can set the campaign meta'));
    await expect(result.current.saveHiddenViews(['music'])).rejects.toThrow('Only the GM');
    expect(result.current.hiddenViews).toEqual([]);
  });
});

describe('useHiddenViewFallback — route guard', () => {
  it('drops a mounted activeView back to null once its view is hidden, and leaves visible views alone', () => {
    const setActiveView = vi.fn();
    const { rerender } = renderHook(
      ({ view, hidden }) => useHiddenViewFallback(view, hidden, setActiveView),
      { initialProps: { view: 'music', hidden: [] } },
    );
    expect(setActiveView).not.toHaveBeenCalled();
    rerender({ view: 'music', hidden: ['music'] });
    expect(setActiveView).toHaveBeenCalledWith(null);
    rerender({ view: 'initiative', hidden: ['music'] });
    expect(setActiveView).toHaveBeenCalledTimes(1);
  });
});
