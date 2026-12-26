// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// Live-sync contract for the Notes manager: every notes-list-<campaign> SSE
// frame (server/routes/notes.js publishes 'replaced' for the whole-list POST
// lane and 'deleted' per row — the listFrameAdoption contract, improve
// 2026-12-07) carries the mutation ITSELF, and the mounted list MERGES it —
// no whole-list re-fetch. Events for other keys are ignored, and merges are
// skipped while the edit modal is open; the missed broadcast is consumed on
// close (one refetch) so a reopened editor never re-seeds a stale row. The
// dirty-draft close toll is covered by Notes.close-discard-confirm.test.jsx.
// Mirrors NPCs.sse-sync.test.jsx. Connects through the ONE shared SSE client
// (subscribeToSSE), never a raw EventSource.
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import Notes from './Notes';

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
let notesFixture;

vi.mock('../../services/campaign/notesService.js', () => ({
  loadNotes: vi.fn(async () => {
    loadCallCount += 1;
    return { notes: notesFixture };
  }),
  saveNotes: vi.fn(async () => ({ success: true })),
  deleteNote: vi.fn(async () => ({ success: true })),
}));

vi.mock('../common/PreviewToggle.jsx', () => ({
  default: ({ id, value, onChange }) => (
    <textarea
      data-testid={`note-field-${id}`}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  ),
}));

vi.mock('../common/MarkdownPreview.jsx', () => ({
  default: ({ text }) => <span>{text}</span>,
}));

const noteRow = (id, partyLocation) => ({
  id,
  description: `Clue ${id}`,
  partyLocation,
  isPrivate: false,
  dateCreated: '2026-10-26T09:00:00.000Z',
  dateModified: '2026-10-26T09:00:00.000Z',
});

const renderNotes = () =>
  render(<Notes campaignName="test-campaign" characters={[]} isLocalhost />);

describe('Notes live SSE sync', () => {
  beforeEach(() => {
    mockSubscribe.mockClear();
    capturedHandler = null;
    unsubscribeCalls = 0;
    loadCallCount = 0;
    notesFixture = [noteRow('n1', 'Skull Creek Cave')];
  });

  it('subscribes through the shared SSE client on mount and unsubscribes on unmount', () => {
    const { unmount } = renderNotes();
    expect(mockSubscribe).toHaveBeenCalledTimes(1);
    expect(mockSubscribe).toHaveBeenCalledWith('test-campaign', expect.any(Function));

    unmount();
    expect(unsubscribeCalls).toBe(1);
  });

  it('adopts notes-list frames live — replaced and deleted rows merge with zero re-fetches', async () => {
    const { findByText } = renderNotes();
    await findByText('Skull Creek Cave');
    expect(loadCallCount).toBe(1);

    capturedHandler({
      key: 'notes-list-test-campaign',
      data: { action: 'replaced', rows: [...notesFixture, noteRow('n2', 'Fallcrest Inn')] },
    });
    await findByText('Fallcrest Inn');
    expect(loadCallCount).toBe(1);

    capturedHandler({ key: 'notes-list-test-campaign', data: { action: 'deleted', id: 'n1' } });
    await findByText('Fallcrest Inn');
    expect(screen.queryByText('Skull Creek Cave')).not.toBeInTheDocument();
    expect(loadCallCount).toBe(1);
  });

  it('ignores SSE events from other keys/campaigns — a destructive payload never merges', async () => {
    const { findByText } = renderNotes();
    await findByText('Skull Creek Cave');

    // Payload-bearing junk: were the key filter ever to break, these would
    // wipe the list (a 'replaced' frame with an empty row set).
    capturedHandler({ key: 'notes-list-other-campaign', data: { action: 'replaced', rows: [] } });
    capturedHandler({ key: 'quests-list-test-campaign', data: { action: 'replaced', rows: [] } });
    capturedHandler(null);

    expect(screen.getByText('Skull Creek Cave')).toBeInTheDocument();
    expect(loadCallCount).toBe(1);
  });

  it('skips adoptions while the edit modal is open, then consumes the missed broadcast on close', async () => {
    const { findByText } = renderNotes();
    await findByText('Skull Creek Cave');

    fireEvent.click(screen.getByRole('button', { name: /New Note/i }));

    // A payload-bearing frame lands while the editor is open: the merge must
    // NOT run — the list behind the modal stays untouched.
    notesFixture = [...notesFixture, noteRow('n2', 'Fallcrest Inn')];
    capturedHandler({
      key: 'notes-list-test-campaign',
      data: { action: 'replaced', rows: notesFixture },
    });
    await findByText('Skull Creek Cave'); // let any erroneous merge flush
    expect(screen.queryByText('Fallcrest Inn')).not.toBeInTheDocument();

    // Clean draft: × closes silently (the named dirty-draft toll is covered
    // by Notes.close-discard-confirm.test.jsx). The skip is consumed on
    // close — one refetch surfaces the fresh row so a reopened editor never
    // re-seeds stale (409 recovery).
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    await findByText('Fallcrest Inn');
    expect(loadCallCount).toBe(2);
  });
});
