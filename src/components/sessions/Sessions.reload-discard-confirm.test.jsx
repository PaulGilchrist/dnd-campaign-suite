// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// Regression lock for improve 2026-10-29-V (Sessions dirty-Reload silently
// discards the open draft): the 409 banner's one-click "Reload list" must
// NAME the discard via the shared useReloadGuard like the other .ct-* lanes.
// With unsaved edits (deep-compare against the seed snapshot taken at open)
// it fires the house keep/discard toll; Keep is fully inert (banner, editor,
// draft survive — zero network) and Discard completes the existing one-click
// recovery ladder (close → refetch → reopen seeds fresh → re-apply saves
// clean). A clean or reverted-to-seed draft keeps the silent one-click
// behavior — no toll dialog ever mounts. NOT re-pinned here: the toll
// mechanics (useReloadGuard.test.jsx), the ×/Cancel naming toll
// (Sessions.close-discard-confirm.test.jsx), conflict surfacing/gating and
// the close-consumes-stale refresh (Sessions.conflict-reload.test.jsx), the
// console census (Sessions.save-error-single-log.test.jsx). Harness mirrors
// Notes.reload-discard-confirm.test.jsx and reuses the mocked service/modal
// rig of Sessions.conflict-reload.test.jsx (the real modal's own rendering
// lives in SessionPlannerModal.test.jsx).
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import Sessions from './Sessions';

let loadCallCount = 0;
let saveCallCount = 0;
let saveSessionImpl = async () => ({ success: true });
let sessionsFixture = [{ name: 'Session 7', date: '2026-10-27', summary: '', links: {}, updatedAt: 1 }];

const CONFLICT_MESSAGE =
  'Session "Session 7" was modified in another tab or session since you loaded it — reload the list and re-apply your edit — it was NOT saved.';
const DISCARD_CONFIRM = 'Reload the session list and discard your unsaved edits?';

vi.mock('../../services/campaign/sessionsService.js', () => ({
  loadSessions: vi.fn(async () => {
    loadCallCount += 1;
    return { sessions: sessionsFixture };
  }),
  saveSession: vi.fn(async (...args) => {
    saveCallCount += 1;
    return saveSessionImpl(...args);
  }),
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

// Row mock renders the date so "stale list" is observable.
vi.mock('./SessionListItem.jsx', () => ({
  default: ({ session, onEdit }) => (
    <li aria-label={`Edit session: ${session.name}`}>
      <span>{session.name} {session.date}</span>
      <button onClick={() => onEdit(session)}>Edit</button>
    </li>
  ),
}));

// Modal mock exposes the seeded draft (date), the inline error banner, the
// conflict "Reload list" action contract, and Save/Cancel wired to the real
// handlers. (The real modal's own rendering lives in SessionPlannerModal.test.jsx.)
vi.mock('./SessionPlannerModal.jsx', () => ({
  default: ({ formData, onFormChange, banner, onReloadList, onClose, onSave }) => (
    <div data-testid="session-planner-modal">
      {banner ? (
        <div className={banner.kind === 'success' ? 'sessions-form-success' : 'sessions-form-error'}>
          {banner.message}
          {banner.kind === 'error' && banner.conflict && onReloadList ? (
            <button onClick={onReloadList}>Reload list</button>
          ) : null}
        </div>
      ) : null}
      <input
        data-testid="session-date-input"
        value={formData?.date ?? ''}
        onChange={(e) => onFormChange('date', e.target.value)}
      />
      <button onClick={onSave}>Save</button>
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

// Open the planner, dirty the draft, attempt a save → 409 banner showing.
const openConflictWithDraft = async (draftDate) => {
  fireEvent.click(screen.getByText('Edit'));
  fireEvent.change(screen.getByTestId('session-date-input'), { target: { value: draftDate } });
  fireEvent.click(screen.getByText('Save'));
  await screen.findByText(/NOT saved/);
};

describe('Sessions 409 recovery: Reload list names the discard', () => {
  let confirmSpy;
  beforeEach(() => {
    loadCallCount = 0;
    saveCallCount = 0;
    saveSessionImpl = async () => {
      throw Object.assign(new Error(CONFLICT_MESSAGE), { conflict: true });
    };
    sessionsFixture = [{ name: 'Session 7', date: '2026-10-27', summary: '', links: {}, updatedAt: 1 }];
    // A native confirm that FIRES on this path is a regression — make it loud.
    confirmSpy = vi.spyOn(window, 'confirm').mockImplementation(() => {
      throw new Error('native window.confirm fired on the reload-discard path');
    });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  // The shared in-app keep/discard toll (useReloadGuard → DiscardDraftDialog).
  const openToll = async () => {
    const toll = await screen.findByRole('dialog', { name: 'Discard Changes?' });
    expect(toll).toHaveTextContent(DISCARD_CONFIRM);
    expect(confirmSpy).not.toHaveBeenCalled();
    return toll;
  };
  const keepToll = (toll) => fireEvent.click(within(toll).getByRole('button', { name: 'Cancel' }));
  const discardToll = (toll) => fireEvent.click(within(toll).getByRole('button', { name: 'Yes, Discard' }));

  it('dirty editor: the toll names the discard — Keep is fully inert, Discard completes the recovery ladder', async () => {
    renderSessions();
    await screen.findByText(/2026-10-27/);
    expect(loadCallCount).toBe(1);

    await openConflictWithDraft('2026-12-25');

    // Phase 1 — Keep: the ask NAMES the loss, and Cancel leaves EVERYTHING
    // inert: banner verbatim, editor open, draft intact, zero network.
    fireEvent.click(screen.getByRole('button', { name: 'Reload list' }));
    const toll = await openToll();
    keepToll(toll);
    expect(screen.getByText(/NOT saved/)).toHaveTextContent(CONFLICT_MESSAGE);
    expect(screen.getByTestId('session-planner-modal')).toBeInTheDocument();
    expect(screen.getByTestId('session-date-input').value).toBe('2026-12-25');
    expect(loadCallCount).toBe(1);

    // Phase 2 — Discard: what the other tab persisted surfaces on the refetch.
    sessionsFixture = [{ name: 'Session 7', date: '2026-11-09', summary: '', links: {}, updatedAt: 2 }];
    fireEvent.click(screen.getByRole('button', { name: 'Reload list' }));
    discardToll(await openToll());

    // The sanctioned stale close ran: editor closed AND the stale list
    // refresh consumed.
    await waitFor(() => expect(screen.queryByTestId('session-planner-modal')).not.toBeInTheDocument());
    expect(screen.queryByText(/NOT saved/)).not.toBeInTheDocument();
    await screen.findByText(/2026-11-09/);
    expect(loadCallCount).toBe(2);

    // Reopen re-seeds the fresh row/stamp and re-applying the edit saves
    // clean — no 409 loop.
    saveSessionImpl = async () => ({ success: true });
    fireEvent.click(screen.getByText('Edit'));
    expect(screen.getByTestId('session-date-input').value).toBe('2026-11-09');
    expect(loadCallCount).toBe(2);
    fireEvent.change(screen.getByTestId('session-date-input'), { target: { value: '2026-11-30' } });
    fireEvent.click(screen.getByText('Save'));
    await waitFor(() => expect(screen.queryByTestId('session-planner-modal')).not.toBeInTheDocument());
    expect(saveCallCount).toBe(2);
    expect(screen.queryByText(/NOT saved/)).not.toBeInTheDocument();
  });

  it.each([
    { label: 'untouched draft', edits: [] },
    { label: 'draft reverted to the seed', edits: ['2026-12-25', '2026-10-27'] },
  ])('clean editor ($label): Reload list stays one click — no toll, closes + refetches', async ({ edits }) => {
    renderSessions();
    await screen.findByText(/2026-10-27/);

    // Conflict with a draft that is deep-equal to the seed: either never
    // touched, or typed and undone before the save.
    fireEvent.click(screen.getByText('Edit'));
    for (const value of edits) {
      fireEvent.change(screen.getByTestId('session-date-input'), { target: { value } });
    }
    fireEvent.click(screen.getByText('Save'));
    await screen.findByText(/NOT saved/);

    sessionsFixture = [{ name: 'Session 7', date: '2026-11-09', summary: '', links: {}, updatedAt: 2 }];
    fireEvent.click(screen.getByRole('button', { name: 'Reload list' }));

    expect(confirmSpy).not.toHaveBeenCalled();
    // No toll dialog ever mounts for a seed-equal draft — the silent fast
    // path, not a resolved-then-mounted toll.
    expect(screen.queryByRole('dialog', { name: 'Discard Changes?' })).toBeNull();
    await waitFor(() => expect(screen.queryByTestId('session-planner-modal')).not.toBeInTheDocument());
    await screen.findByText(/2026-11-09/);
    expect(loadCallCount).toBe(2);
  });
});
