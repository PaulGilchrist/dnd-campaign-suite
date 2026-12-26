// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Live-sync contract for the Settlements manager (improve settlements-
// sessions-no-list-sse; payload adoption 2026-12-07): every
// settlements-list-<campaign> SSE frame (per server/routes/settlements.js
// broadcastSettlementsList: created/updated/renamed/deleted/replaced) carries
// the row mutation ITSELF (listFrameAdoption contract) and the mounted list
// MERGES it — no whole-list re-fetch. Events for other keys are ignored, and
// merges are skipped while the edit modal is open so a draft in progress is
// never disturbed — but the missed broadcast is consumed on close (one
// re-fetch) so a reopened editor never re-seeds a stale row. The dirty-draft
// close toll is pinned in Settlements.escape-dismiss.test.jsx /
// Settlements.reload-discard-confirm.test.jsx, and the SSE lifecycle itself
// (one shared connection, close-on-last-unmount, delivery stops after
// unmount) is pinned against the REAL client in common/subscriber.test.jsx —
// so only the campaign wiring is pinned here, at the adoption test.
// Mirrors Notes.sse-sync.test.jsx.
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import Settlements from './Settlements';

let capturedHandler = null;
const mockSubscribe = vi.fn((_campaignName, handler) => {
  capturedHandler = handler;
  return () => {
    capturedHandler = null;
  };
});

vi.mock('../../services/ui/sseClient.js', () => ({
  subscribeToSSE: (...args) => mockSubscribe(...args),
}));

let loadCallCount = 0;
let settlementsFixture = [{ name: 'Ironhaven', size: 'town', description: 'Fortress town', updatedAt: 1 }];

vi.mock('../../services/campaign/settlementsService.js', () => ({
  loadSettlements: vi.fn(async () => {
    loadCallCount += 1;
    return { settlements: settlementsFixture };
  }),
  saveSettlement: vi.fn(async () => ({ success: true })),
  deleteSettlement: vi.fn(async () => ({ success: true })),
}));

vi.mock('../common/PreviewToggle.jsx', () => ({
  default: ({ id, value, onChange }) => (
    <textarea
      data-testid={`preview-toggle-${id}`}
      value={value ?? ''}
      onChange={(e) => onChange(e.target.value)}
    />
  ),
}));

// Import-satisfying mock — this lane never triggers generation here.
vi.mock('../../services/campaign/settlementGenerator.js', () => ({
  generateSettlement: vi.fn(),
}));

const renderSettlements = () =>
  render(<Settlements campaignName="test-campaign" />);

describe('Settlements live SSE sync', () => {
  beforeEach(() => {
    mockSubscribe.mockClear();
    capturedHandler = null;
    loadCallCount = 0;
    settlementsFixture = [{ name: 'Ironhaven', size: 'town', description: 'Fortress town', updatedAt: 1 }];
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({}),
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('adopts settlements-list frames for this campaign live, surfacing created and deleted settlements with zero re-fetches', async () => {
    const { findByText } = renderSettlements();
    await findByText('Ironhaven');

    // Wired through the ONE shared SSE client for THIS campaign — never a raw
    // EventSource (the connection lifecycle itself is pinned in
    // common/subscriber.test.jsx against the real client).
    expect(mockSubscribe).toHaveBeenCalledTimes(1);
    expect(mockSubscribe).toHaveBeenCalledWith('test-campaign', expect.any(Function));

    expect(loadCallCount).toBe(1);

    capturedHandler({
      key: 'settlements-list-test-campaign',
      data: {
        action: 'created',
        id: 'Fallcrest',
        row: { name: 'Fallcrest', size: 'village', description: 'Riverside village', updatedAt: 2 },
      },
    });
    await findByText('Fallcrest');
    expect(loadCallCount).toBe(1);

    capturedHandler({ key: 'settlements-list-test-campaign', data: { action: 'deleted', id: 'Ironhaven' } });
    // Wait for the removal itself (not just a flush yield) so the assertion
    // cannot race the commit of the deleted row.
    await waitFor(() => expect(screen.queryByText('Ironhaven')).not.toBeInTheDocument());
    expect(loadCallCount).toBe(1);
  });

  it('ignores SSE events from other keys/campaigns — a destructive payload never merges', async () => {
    const { findByText } = renderSettlements();
    await findByText('Ironhaven');

    // Payload-bearing junk: were the key filter ever to break, these would
    // wipe the list (a 'replaced' frame with an empty row set — the shape the
    // whole-list POST lane publishes).
    capturedHandler({ key: 'settlements-list-other-campaign', data: { action: 'replaced', rows: [] } });
    capturedHandler({ key: 'sessions-list-test-campaign', data: { action: 'replaced', rows: [] } });
    capturedHandler(null); // a falsy event must not crash the handler

    expect(screen.getByText('Ironhaven')).toBeInTheDocument();
    expect(loadCallCount).toBe(1);
  });

  it('skips adoptions while the edit modal is open, then consumes the missed broadcast on close', async () => {
    const { findByText } = renderSettlements();
    await findByText('Ironhaven');

    fireEvent.click(screen.getByRole('button', { name: 'Edit settlement: Ironhaven' }));

    // What another tab persisted, published in the server's real frame shape
    // ({ action, id, row }): a payload-bearing frame lands while the editor is
    // open — the merge must NOT run; the list behind the modal stays untouched.
    settlementsFixture = [{ name: 'Ironhaven', size: 'city', description: 'Remotely upgraded', updatedAt: 2 }];
    capturedHandler({
      key: 'settlements-list-test-campaign',
      data: {
        action: 'updated',
        id: 'Ironhaven',
        row: { name: 'Ironhaven', size: 'city', description: 'Remotely upgraded', updatedAt: 2 },
      },
    });
    await findByText('Ironhaven'); // let any erroneous merge flush
    expect(screen.queryByText('city')).not.toBeInTheDocument();
    expect(loadCallCount).toBe(1);

    // Clean draft: × closes silently (the named dirty-draft toll is covered by
    // Settlements.escape-dismiss.test.jsx). The skip is consumed on close —
    // one refetch surfaces the fresh row so a reopened editor never re-seeds
    // stale (409 recovery).
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    await findByText('city');
    expect(loadCallCount).toBe(2);

    // With the modal closed, events keep adopting live — zero further loads
    // (proves the missed-broadcast state was consumed, not stuck on).
    capturedHandler({
      key: 'settlements-list-test-campaign',
      data: {
        action: 'created',
        id: 'Fallcrest',
        row: { name: 'Fallcrest', size: 'village', description: 'Riverside village', updatedAt: 3 },
      },
    });
    await findByText('Fallcrest');
    expect(loadCallCount).toBe(2);
  });
});