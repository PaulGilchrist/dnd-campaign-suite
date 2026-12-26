// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// Live-sync contract for the Quests manager: every quests-list-<campaign> SSE
// frame (per server/routes/quests.js broadcast hook: replaced/deleted)
// carries the mutation (listFrameAdoption contract) and the mounted list
// MERGES it — no whole-list re-fetch. Events for other keys are ignored, and
// merges are skipped while the edit modal is open so a draft in progress is
// never disturbed — but the missed broadcast is applied on close so a
// reopened editor never re-seeds a stale row. Mirrors NPCs.sse-sync.test.jsx.
// Connects through the ONE shared SSE client (subscribeToSSE), never a raw
// EventSource. Ownership split: frame merge semantics (created/updated/
// renamed/deleted/replaced, idempotency, missing-payload guards) are
// unit-owned by services/ui/listFrameAdoption.test.js; the dirty-draft close
// toll is owned by Quests.reload-discard-confirm.test.jsx — this file pins
// only the SSE wiring around them, so its close path uses a clean draft.
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import Quests from './Quests';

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
let questsFixture = [{ id: 'q1', name: 'The Lost Artifact', status: 'active', description: '' }];

vi.mock('../../services/campaign/questsService.js', () => ({
  loadQuests: vi.fn(async () => {
    loadCallCount += 1;
    // Mirrors questsService.loadQuests: unwraps to a plain array.
    return questsFixture;
  }),
  saveQuests: vi.fn(async () => ({ success: true })),
  deleteQuest: vi.fn(async () => ({ success: true })),
}));

vi.mock('../common/PreviewToggle.jsx', () => ({
  default: ({ id, value, onChange }) => (
    <textarea
      data-testid={`quest-field-${id}`}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  ),
}));

vi.mock('../common/MarkdownPreview.jsx', () => ({
  default: ({ text }) => <span>{text}</span>,
}));

const renderQuests = () =>
  render(<Quests campaignName="test-campaign" isLocalhost />);

const questFrame = (data) => ({ key: 'quests-list-test-campaign', data });

describe('Quests live SSE sync', () => {
  beforeEach(() => {
    mockSubscribe.mockClear();
    capturedHandler = null;
    unsubscribeCalls = 0;
    loadCallCount = 0;
    questsFixture = [{ id: 'q1', name: 'The Lost Artifact', status: 'active', description: '' }];
  });

  it('subscribes through the shared SSE client on mount and unsubscribes on unmount', () => {
    const { unmount } = renderQuests();
    expect(mockSubscribe).toHaveBeenCalledTimes(1);
    expect(mockSubscribe).toHaveBeenCalledWith('test-campaign', expect.any(Function));

    unmount();
    expect(unsubscribeCalls).toBe(1);
  });

  it('adopts quests-list frames live — replaced rows and deletions merge with zero re-fetches', async () => {
    const { findByText } = renderQuests();
    await findByText('The Lost Artifact');
    expect(loadCallCount).toBe(1);

    capturedHandler(questFrame({
      action: 'replaced',
      rows: [
        { id: 'q1', name: 'The Lost Artifact', status: 'active', description: '' },
        { id: 'q2', name: 'The Sunken Shrine', status: 'active', description: '' },
      ],
    }));
    await findByText('The Sunken Shrine');
    expect(loadCallCount).toBe(1);

    capturedHandler(questFrame({ action: 'deleted', id: 'q1' }));
    await waitFor(() => expect(screen.queryByText('The Lost Artifact')).not.toBeInTheDocument());
    expect(loadCallCount).toBe(1);
  });

  it('ignores row-mutating frames from other campaigns or other list keys', async () => {
    const { findByText } = renderQuests();
    await findByText('The Lost Artifact');

    // Each foreign frame CARRIES a mutation — if the key guard leaked, these
    // rows would surface in the mounted list.
    capturedHandler({
      key: 'quests-list-other-campaign',
      data: { action: 'replaced', rows: [{ id: 'ghost', name: 'Foreign Quest', status: 'active', description: '' }] },
    });
    capturedHandler({
      key: 'factions-list-test-campaign',
      data: { action: 'replaced', rows: [{ id: 'ghost2', name: 'Foreign Faction', status: 'active', description: '' }] },
    });
    capturedHandler(null);

    expect(screen.queryByText('Foreign Quest')).not.toBeInTheDocument();
    expect(screen.queryByText('Foreign Faction')).not.toBeInTheDocument();
    expect(screen.getByText('The Lost Artifact')).toBeInTheDocument();
    expect(loadCallCount).toBe(1);
  });

  it('skips adoptions while the edit form is open, applies the missed event on close, then resumes live merges', async () => {
    const { findByText } = renderQuests();
    await findByText('The Lost Artifact');

    fireEvent.click(screen.getByRole('button', { name: /New Quest/i }));

    // A broadcast lands mid-edit: the frame carries rows, so a leaked merge
    // would be visible — the mounted list must NOT change under the open form.
    questsFixture = [...questsFixture, { id: 'q2', name: 'The Sunken Shrine', status: 'active', description: '' }];
    capturedHandler(questFrame({
      action: 'replaced',
      rows: [
        { id: 'q1', name: 'The Lost Artifact', status: 'active', description: '' },
        { id: 'q2', name: 'The Sunken Shrine', status: 'active', description: '' },
      ],
    }));
    expect(screen.queryByText('The Sunken Shrine')).not.toBeInTheDocument();

    // Closing consumes the skipped broadcast: the list refetches so a reopened
    // editor never re-seeds a stale row (409 recovery). The untouched New
    // Quest form is a CLEAN draft, so close is silent — the dirty-draft toll
    // itself is owned by Quests.reload-discard-confirm.test.jsx.
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    await findByText('The Sunken Shrine');
    expect(loadCallCount).toBe(2);

    // Frames arriving with the modal closed keep merging live — zero loads.
    capturedHandler(questFrame({
      action: 'replaced',
      rows: [
        ...questsFixture,
        { id: 'q3', name: 'The Hollow Crown', status: 'active', description: '' },
      ],
    }));
    await findByText('The Hollow Crown');
    expect(loadCallCount).toBe(2);
  });
});