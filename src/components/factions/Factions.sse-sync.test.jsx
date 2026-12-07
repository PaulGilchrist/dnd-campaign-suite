// @maintained-by-ai 2026-10-26
// Live-sync contract for the Factions manager: every factions-list-<campaign>
// SSE frame (per server/routes/factions.js broadcast hook: replaced/deleted)
// carries the mutation (listFrameAdoption contract, improve 2026-12-07) and
// the mounted list MERGES it — no whole-list re-fetch. Events for other keys
// are ignored, and merges are skipped while the edit modal is open so a draft
// in progress is never disturbed — but the missed broadcast is applied on
// close so a reopened editor never re-seeds a stale row. Mirrors
// NPCs.sse-sync.test.jsx. Connects through the ONE shared SSE client
// (subscribeToSSE), never a raw EventSource.
import { render, screen, fireEvent, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import Factions from './Factions';

let capturedHandler = null;
let unsubscribeCalls = 0;
const mockSubscribe = vi.fn((_campaignName, handler) => {
  capturedHandler = handler;
  return () => {
    capturedHandler = null;
    unsubscribeCalls += 1;
  };
});

vi.mock('../../services/ui/sseClient.js', () => ({
  subscribeToSSE: (...args) => mockSubscribe(...args),
}));

let loadCallCount = 0;
let factionsFixture = [{ id: 'f1', name: 'The Iron Consortium', influence: 3 }];
// When set, the next loadFactions() parks on this promise (simulates a GET
// still in flight for the stale-then-swap flash test below).
let loadGate = null;

vi.mock('../../services/campaign/factionsService.js', () => ({
  loadFactions: vi.fn(async () => {
    loadCallCount += 1;
    if (loadGate) await loadGate;
    return { factions: factionsFixture };
  }),
  saveFactions: vi.fn(async () => ({ success: true })),
  deleteFaction: vi.fn(async () => ({ success: true })),
}));

vi.mock('../common/PreviewToggle.jsx', () => ({
  default: ({ id, value, onChange }) => (
    <textarea
      data-testid={`faction-field-${id}`}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  ),
}));

const renderFactions = () =>
  render(<Factions campaignName="test-campaign" />);

describe('Factions live SSE sync', () => {
  beforeEach(() => {
    mockSubscribe.mockClear();
    capturedHandler = null;
    unsubscribeCalls = 0;
    loadCallCount = 0;
    loadGate = null;
    factionsFixture = [{ id: 'f1', name: 'The Iron Consortium', influence: 3 }];
  });

  it('subscribes through the shared SSE client on mount and unsubscribes on unmount', () => {
    const { unmount } = renderFactions();
    expect(mockSubscribe).toHaveBeenCalledTimes(1);
    expect(mockSubscribe).toHaveBeenCalledWith('test-campaign', expect.any(Function));

    unmount();
    expect(unsubscribeCalls).toBe(1);
    expect(capturedHandler).toBeNull();
  });

  it('adopts factions-list frames for this campaign live, surfacing replaced and deleted factions with zero re-fetches', async () => {
    const { findByText } = renderFactions();
    await findByText('The Iron Consortium');
    expect(loadCallCount).toBe(1);

    capturedHandler({
      key: 'factions-list-test-campaign',
      data: {
        action: 'replaced',
        rows: [
          { id: 'f1', name: 'The Iron Consortium', influence: 3 },
          { id: 'f2', name: 'Cult of the Deep', influence: 7 },
        ],
      },
    });
    await findByText('Cult of the Deep');
    expect(loadCallCount).toBe(1);

    capturedHandler({ key: 'factions-list-test-campaign', data: { action: 'deleted', id: 'f1' } });
    await findByText('Cult of the Deep');
    expect(screen.queryByText('The Iron Consortium')).not.toBeInTheDocument();
    expect(loadCallCount).toBe(1);
  });

  it('ignores SSE events from other keys/campaigns', async () => {
    const { findByText } = renderFactions();
    await findByText('The Iron Consortium');

    capturedHandler({ key: 'factions-list-other-campaign', data: { action: 'replaced' } });
    capturedHandler({ key: 'npcs-list-test-campaign', data: { action: 'created' } });
    capturedHandler(null);

    expect(loadCallCount).toBe(1);
  });

  it('skips adoptions while the edit form is open, then applies the missed event on close', async () => {
    const { findByText } = renderFactions();
    await findByText('The Iron Consortium');

    fireEvent.click(screen.getByRole('button', { name: /New Faction/i }));
    const nameInput = screen.getByPlaceholderText('Faction name');
    fireEvent.change(nameInput, { target: { value: 'Draft Faction' } });

    factionsFixture = [...factionsFixture, { id: 'f2', name: 'Cult of the Deep', influence: 7 }];
    capturedHandler({ key: 'factions-list-test-campaign', data: { action: 'replaced', rows: factionsFixture } });

    expect(nameInput.value).toBe('Draft Faction');
    expect(loadCallCount).toBe(1);

    // Closing consumes the skipped broadcast immediately — the list must never
    // stay stale so a reopened editor re-seeds a fresh row (409 recovery).
    // The draft is dirty, so × now NAMES the discard (improve 2026-10-29-V):
    // accept it to exercise the close path.
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    const toll = await screen.findByRole('dialog', { name: 'Discard Changes?' });
    expect(toll).toHaveTextContent('Discard changes to "Draft Faction"?');
    fireEvent.click(within(toll).getByRole('button', { name: 'Yes, Discard' }));
    await findByText('Cult of the Deep');
    expect(loadCallCount).toBe(2);

    // Frames arriving with the modal closed keep adopting live — zero loads.
    capturedHandler({
      key: 'factions-list-test-campaign',
      data: {
        action: 'replaced',
        rows: [...factionsFixture, { id: 'f3', name: 'Silver Covenant', influence: 2 }],
      },
    });
    await findByText('Silver Covenant');
    expect(loadCallCount).toBe(2);
  });

  // Payload adoption (improve 2026-12-07) replaced the run-AW re-fetch path:
  // a factions-list frame swaps rows SYNCHRONOUSLY from its payload — the
  // old empty-for-a-beat flash window cannot open because no fetch starts.
  // Previously rendered rows stay mounted and the frame-added row appears
  // with no spinner, no empty state, and no GET.
  it('adopts a replaced frame without any fetch, flash, or spinner', async () => {
    const { findByText } = renderFactions();
    await findByText('The Iron Consortium');
    expect(loadCallCount).toBe(1);

    capturedHandler({
      key: 'factions-list-test-campaign',
      data: {
        action: 'replaced',
        rows: [{ id: 'f2', name: 'Cult of the Deep', influence: 7 }],
      },
    });
    await findByText('Cult of the Deep');
    expect(screen.queryByText('The Iron Consortium')).not.toBeInTheDocument();
    expect(loadCallCount).toBe(1);
    expect(screen.queryByText(/Loading factions/)).not.toBeInTheDocument();
    expect(screen.queryByText(/No factions yet/)).not.toBeInTheDocument();
  });
});
