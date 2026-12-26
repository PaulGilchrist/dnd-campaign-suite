// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// Live-sync contract for the Sessions planner (improve settlements-sessions-
// no-list-sse; payload adoption 2026-12-07): every sessions-list-<campaign>
// SSE frame (per server/routes/sessions.js broadcastSessionsList) carries the
// row mutation and the mounted list MERGES it — no whole-list re-fetch.
// Frames for other keys never touch the list; merges are skipped while the
// planner modal is open so a draft in progress is never disturbed — the
// missed broadcast is applied on close so a reopened planner never re-seeds
// a stale row. Per-action merge semantics live in
// src/services/ui/listFrameAdoption.test.js and the close-discard toll in
// Sessions.close-discard-confirm.test.jsx — this file covers ONLY the SSE
// wiring. Connects through the ONE shared SSE client (subscribeToSSE), never
// a raw EventSource.
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import Sessions from './Sessions';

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
let sessionsFixture = [{ name: 'Session 7', date: '2026-10-27', summary: '', links: {}, updatedAt: 1 }];

vi.mock('../../services/campaign/sessionsService.js', () => ({
  loadSessions: vi.fn(async () => {
    loadCallCount += 1;
    return { sessions: sessionsFixture };
  }),
  saveSession: vi.fn(async () => ({ success: true })),
  saveSessions: vi.fn(async () => ({ success: true })),
  deleteSession: vi.fn(async () => ({ success: true })),
}));

// Picker loaders (loadResourceOptions) — inert empty pickers for these tests.
vi.mock('../../services/maps/mapsService.js', () => ({
  loadMaps: vi.fn(async () => ({ maps: [] })),
  activateMap: vi.fn(async () => ({ success: true })),
}));
vi.mock('../../services/encounters/encountersService.js', () => ({
  loadEncounters: vi.fn(async () => ({ encounters: [] })),
}));
vi.mock('../../services/npcs/npcsService.js', () => ({
  loadNPCs: vi.fn(async () => ({ npcs: [] })),
}));
vi.mock('../../services/campaign/questsService.js', () => ({
  loadQuests: vi.fn(async () => ({ quests: [] })),
}));
vi.mock('../../services/campaign/settlementsService.js', () => ({
  loadSettlements: vi.fn(async () => ({ settlements: [] })),
}));
vi.mock('../../services/campaign/notesService.js', () => ({
  loadNotes: vi.fn(async () => ({ notes: [] })),
}));
vi.mock('../../services/npcs/npcCombatService.js', () => ({
  addNPCToInitiative: vi.fn(),
}));
vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn(async () => ({})),
}));

vi.mock('./SessionPlannerModal.jsx', () => ({
  default: ({ formData, onFormChange, onClose }) => (
    <div data-testid="session-planner-modal">
      <input
        data-testid="session-name-input"
        aria-label="Session name"
        value={formData?.name ?? ''}
        onChange={(e) => onFormChange('name', e.target.value)}
      />
      <button onClick={onClose}>Cancel</button>
    </div>
  ),
}));

const renderSessions = () =>
  render(
    <Sessions
      campaignName="test-campaign"
      characters={[]}
      isLocalhost={true}
      onViewInitiative={vi.fn()}
    />
  );

describe('Sessions live SSE sync', () => {
  beforeEach(() => {
    mockSubscribe.mockClear();
    capturedHandler = null;
    unsubscribeCalls = 0;
    loadCallCount = 0;
    sessionsFixture = [{ name: 'Session 7', date: '2026-10-27', summary: '', links: {}, updatedAt: 1 }];
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('subscribes through the shared SSE client on mount and unsubscribes on unmount', () => {
    const { unmount } = renderSessions();
    expect(mockSubscribe).toHaveBeenCalledTimes(1);
    expect(mockSubscribe).toHaveBeenCalledWith('test-campaign', expect.any(Function));

    unmount();
    expect(unsubscribeCalls).toBe(1);
  });

  it('adopts sessions-list frames for this campaign live, surfacing created and deleted sessions with zero re-fetches', async () => {
    const { findByText } = renderSessions();
    await findByText('Session 7');
    expect(loadCallCount).toBe(1);

    capturedHandler({
      key: 'sessions-list-test-campaign',
      data: {
        action: 'created',
        id: 'Session 8',
        row: { name: 'Session 8', date: '2026-11-03', summary: '', links: {}, updatedAt: 2 },
      },
    });
    await findByText('Session 8');
    expect(loadCallCount).toBe(1);

    capturedHandler({ key: 'sessions-list-test-campaign', data: { action: 'deleted', id: 'Session 7' } });
    await findByText('Session 8');
    expect(screen.queryByText('Session 7')).not.toBeInTheDocument();
    expect(loadCallCount).toBe(1);
  });

  it('never merges frames outside this campaign\'s sessions-list lane', async () => {
    const { findByText } = renderSessions();
    await findByText('Session 7');

    // Row-mutating payloads: a broken key filter would visibly surface Ghost.
    const ghost = { name: 'Ghost', date: '2026-12-31', summary: '', links: {}, updatedAt: 9 };
    capturedHandler({ key: 'sessions-list-other-campaign', data: { action: 'created', id: 'Ghost', row: ghost } });
    capturedHandler({ key: 'factions-list-test-campaign', data: { action: 'created', id: 'Ghost', row: ghost } });
    capturedHandler(null);

    expect(screen.queryByText('Ghost')).not.toBeInTheDocument();
    expect(screen.getByText('Session 7')).toBeInTheDocument();
    expect(loadCallCount).toBe(1);
  });

  it('skips merges while the planner is open, applies the missed broadcast on close, then resumes live merges', async () => {
    const { findByText } = renderSessions();
    await findByText('Session 7');

    fireEvent.click(screen.getByRole('button', { name: /New Session/i }));
    expect(screen.getByTestId('session-planner-modal')).toBeInTheDocument();

    // A row-mutating frame while the planner is open is SKIPPED: the list
    // behind stays stale and no background re-fetch starts. (The draft is
    // untouched, so Cancel closes silently — the discard-toll contract lives
    // in Sessions.close-discard-confirm.test.jsx.)
    sessionsFixture = [{ name: 'Session 7', date: '2026-12-25', summary: '', links: {}, updatedAt: 2 }];
    capturedHandler({
      key: 'sessions-list-test-campaign',
      data: { action: 'replaced', rows: sessionsFixture },
    });
    expect(screen.queryByText('2026-12-25')).not.toBeInTheDocument();
    expect(loadCallCount).toBe(1);

    // Closing consumes the skipped broadcast immediately — one re-fetch
    // applies it so a reopened planner never re-seeds a stale row.
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await findByText('2026-12-25');
    expect(loadCallCount).toBe(2);

    // With the modal closed, frames keep merging live — zero further loads
    // (the skip mode must not latch after one open/close cycle).
    capturedHandler({
      key: 'sessions-list-test-campaign',
      data: {
        action: 'created',
        id: 'Session 8',
        row: { name: 'Session 8', date: '2026-11-03', summary: '', links: {}, updatedAt: 3 },
      },
    });
    await findByText('Session 8');
    expect(loadCallCount).toBe(2);
  });

  // Payload adoption (improve 2026-12-07) replaced the re-fetch path: a
  // sessions-list frame swaps rows SYNCHRONOUSLY from its payload — the old
  // empty-for-a-beat flash window cannot open because no fetch starts.
  it('adopts a replaced frame without any fetch, flash, or spinner', async () => {
    const { findByText } = renderSessions();
    await findByText('Session 7');
    expect(loadCallCount).toBe(1);

    capturedHandler({
      key: 'sessions-list-test-campaign',
      data: {
        action: 'replaced',
        rows: [{ name: 'Session 8', date: '2026-11-03', summary: '', links: {}, updatedAt: 2 }],
      },
    });
    await findByText('Session 8');
    expect(screen.queryByText('Session 7')).not.toBeInTheDocument();
    expect(loadCallCount).toBe(1);
    expect(screen.queryByText(/Loading sessions/)).not.toBeInTheDocument();
    expect(screen.queryByText(/No sessions yet/)).not.toBeInTheDocument();
  });
});
