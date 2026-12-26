// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// Live-sync contract for the Factions manager: every factions-list-<campaign>
// SSE frame (per server/routes/factions.js broadcast hook) carries the
// mutation (listFrameAdoption contract) and the mounted list MERGES it —
// no whole-list re-fetch. Events for other keys are ignored, and merges are
// skipped while the edit modal is open so a draft in progress is never
// disturbed — but the missed broadcast is applied on close so a reopened
// editor never re-seeds a stale row. Mirrors NPCs.sse-sync.test.jsx.
// Connects through the ONE shared SSE client (subscribeToSSE), never a raw
// EventSource. Frame-merge SEMANTICS (replaced = whole-list swap, deleted =
// filter by id) are unit-pinned in services/ui/listFrameAdoption.test.js —
// this file pins the component wiring: frames reach the rendered list with
// zero GETs, and the ignore/skip gates hold.
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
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

vi.mock('../../services/campaign/factionsService.js', () => ({
  loadFactions: vi.fn(async () => {
    loadCallCount += 1;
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

// Dispatch one frame on this campaign's list key.
const frame = (data) => capturedHandler({ key: 'factions-list-test-campaign', data });

describe('Factions live SSE sync', () => {
  beforeEach(() => {
    mockSubscribe.mockClear();
    capturedHandler = null;
    unsubscribeCalls = 0;
    loadCallCount = 0;
    factionsFixture = [{ id: 'f1', name: 'The Iron Consortium', influence: 3 }];
  });

  it('subscribes through the shared SSE client on mount and unsubscribes on unmount', () => {
    const { unmount } = renderFactions();
    expect(mockSubscribe).toHaveBeenCalledTimes(1);
    expect(mockSubscribe).toHaveBeenCalledWith('test-campaign', expect.any(Function));

    unmount();
    expect(unsubscribeCalls).toBe(1);
  });

  it('adopts replaced and deleted frames into the mounted list live — zero re-fetches, no loading or empty-state flash', async () => {
    const { findByText } = renderFactions();
    await findByText('The Iron Consortium');
    expect(loadCallCount).toBe(1);

    // replaced: the frame's rows land in the rendered list — the added row
    // surfaces with no GET, spinner, or empty-state beat.
    frame({
      action: 'replaced',
      rows: [
        { id: 'f1', name: 'The Iron Consortium', influence: 3 },
        { id: 'f2', name: 'Cult of the Deep', influence: 7 },
      ],
    });
    await findByText('Cult of the Deep');
    expect(screen.getByText('The Iron Consortium')).toBeInTheDocument();
    expect(loadCallCount).toBe(1);

    // A replaced frame is a total swap: rows missing from the payload retire.
    frame({ action: 'replaced', rows: [{ id: 'f2', name: 'Cult of the Deep', influence: 7 }] });
    await waitFor(() => expect(screen.queryByText('The Iron Consortium')).not.toBeInTheDocument());
    expect(screen.getByText('Cult of the Deep')).toBeInTheDocument();
    expect(loadCallCount).toBe(1);
    expect(screen.queryByText(/Loading factions/)).not.toBeInTheDocument();
    expect(screen.queryByText(/No factions yet/)).not.toBeInTheDocument();

    // deleted: retires its row by id — still zero re-fetches.
    frame({ action: 'deleted', id: 'f2' });
    await waitFor(() => expect(screen.queryByText('Cult of the Deep')).not.toBeInTheDocument());
    expect(loadCallCount).toBe(1);
  });

  it('ignores frames for other campaigns, other entities, and null events', async () => {
    const { findByText } = renderFactions();
    await findByText('The Iron Consortium');

    // Payload-bearing wrong-key frames: if the key gate leaked, these would
    // mutate the mounted list.
    capturedHandler({
      key: 'factions-list-other-campaign',
      data: { action: 'replaced', rows: [{ id: 'f9', name: 'Wrong Campaign Faction', influence: 5 }] },
    });
    capturedHandler({
      key: 'npcs-list-test-campaign',
      data: { action: 'created', id: 'n1', row: { id: 'n1', name: 'Wrong Entity Row' } },
    });
    capturedHandler(null);

    expect(screen.queryByText('Wrong Campaign Faction')).not.toBeInTheDocument();
    expect(screen.queryByText('Wrong Entity Row')).not.toBeInTheDocument();
    expect(screen.getByText('The Iron Consortium')).toBeInTheDocument();
    expect(loadCallCount).toBe(1);
  });

  it('skips adoptions while the edit form is open, then applies the missed broadcast on close', async () => {
    const { findByText } = renderFactions();
    await findByText('The Iron Consortium');

    fireEvent.click(screen.getByRole('button', { name: /New Faction/i }));
    const nameInput = screen.getByPlaceholderText('Faction name');
    fireEvent.change(nameInput, { target: { value: 'Draft Faction' } });

    factionsFixture = [...factionsFixture, { id: 'f2', name: 'Cult of the Deep', influence: 7 }];
    frame({ action: 'replaced', rows: factionsFixture });

    // The draft survives and the frame did NOT land while the editor is open.
    expect(nameInput.value).toBe('Draft Faction');
    expect(screen.queryByText('Cult of the Deep')).not.toBeInTheDocument();
    expect(loadCallCount).toBe(1);

    // Closing consumes the skipped broadcast with one re-fetch so a reopened
    // editor never re-seeds a stale row. The dirty draft pays the named
    // discard toll (toll copy is pinned in Factions.test.jsx).
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    const toll = await screen.findByRole('dialog', { name: 'Discard Changes?' });
    fireEvent.click(within(toll).getByRole('button', { name: 'Yes, Discard' }));
    await findByText('Cult of the Deep');
    expect(loadCallCount).toBe(2);
  });
});