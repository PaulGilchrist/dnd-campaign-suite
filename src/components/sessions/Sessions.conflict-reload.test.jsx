// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// Regression lock for bug-ct-sessions-settlements-409-recovery-loop-and-no-reload-button:
// a rejected (409) save marks the list stale, and closing the planner consumes
// that staleness with a re-fetch — so a reopen re-seeds the FRESH row instead of
// repeating the SAME 409 forever (the pre-fix loop: close/reopen re-seeded the
// STALE row and every re-applied edit 409'd again). Also pinned here: the
// non-conflict failure face never offers the 409-only "Reload list" recovery,
// and a successful save reloads the list exactly once.
// Scope notes — do NOT duplicate these ladders here:
//   - the one-click "Reload list" recovery ladder (one click = close + refetch +
//     fresh re-seed + re-apply saves clean; dirty-draft discard toll) lives in
//     Sessions.reload-discard-confirm.test.jsx;
//   - the end-to-end console census (real service: exactly one warn per handled
//     409, exactly one error per genuine failure) lives in
//     Sessions.save-error-single-log.test.jsx;
//   - the SSE skipped-while-editing close refresh lives in
//     Sessions.sse-sync.test.jsx (server/routes/sessions.js publishes
//     `sessions-list-<campaign>` frames).
// Mocked service/modal rig mirrors those siblings (the real modal's own
// rendering lives in SessionPlannerModal.test.jsx).
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import Sessions from './Sessions';

let loadCallCount = 0;
let saveCallCount = 0;
let saveSessionImpl = async () => ({ success: true });
let sessionsFixture = [{ name: 'Session 7', date: '2026-10-27', summary: '', links: {}, updatedAt: 1 }];

const CONFLICT_MESSAGE =
  'Session "Session 7" was modified in another tab or session since you loaded it — reload the list and re-apply your edit — it was NOT saved.';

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
// handlers.
vi.mock('./SessionPlannerModal.jsx', () => ({
  default: ({ formData, setFormData, banner, onReloadList, onClose, onSave }) => (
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
        onChange={(e) => setFormData((prev) => ({ ...prev, date: e.target.value }))}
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

describe('Sessions save-error faces: 409 close-refresh, non-conflict copy, clean save reload', () => {
  beforeEach(() => {
    loadCallCount = 0;
    saveCallCount = 0;
    saveSessionImpl = async () => ({ success: true });
    sessionsFixture = [{ name: 'Session 7', date: '2026-10-27', summary: '', links: {}, updatedAt: 1 }];
  });

  it('a rejected (409) save marks the list stale — closing refreshes so a reopen seeds the FRESH row', async () => {
    saveSessionImpl = async () => {
      throw Object.assign(new Error(CONFLICT_MESSAGE), { conflict: true });
    };
    const { findByText } = renderSessions();
    await findByText(/2026-10-27/);
    expect(loadCallCount).toBe(1);

    // The stale row seeds the editor; the save is rejected in place.
    fireEvent.click(screen.getByText('Edit'));
    expect(screen.getByTestId('session-date-input').value).toBe('2026-10-27');
    fireEvent.click(screen.getByText('Save'));

    // The refusal surfaces in the still-open editor; nothing re-fetches behind it.
    await screen.findByText(/NOT saved/);
    expect(screen.getByTestId('session-planner-modal')).toBeInTheDocument();
    expect(loadCallCount).toBe(1);

    // What the other tab persisted — the close refresh will surface it.
    sessionsFixture = [{ name: 'Session 7', date: '2026-11-09', summary: '', links: {}, updatedAt: 2 }];

    // The prescribed recovery: CLOSE consumes the staleness and re-fetches…
    fireEvent.click(screen.getByText('Cancel'));
    await findByText(/2026-11-09/);
    expect(loadCallCount).toBe(2);

    // …so the REOPEN seeds the fresh row (pre-fix it re-seeded '2026-10-27'
    // and the next save repeated the same 409 forever). No fetch on reopen.
    fireEvent.click(screen.getByText('Edit'));
    expect(screen.getByTestId('session-date-input').value).toBe('2026-11-09');
    expect(loadCallCount).toBe(2);
  });

  it('a non-conflict save error shows the failure copy WITHOUT the Reload list recovery', async () => {
    saveSessionImpl = async () => {
      throw new Error('An error saving session');
    };
    renderSessions();
    await screen.findByText(/2026-10-27/);

    fireEvent.click(screen.getByText('Edit'));
    fireEvent.click(screen.getByText('Save'));

    expect(await screen.findByText(/An error saving session/)).toBeInTheDocument();
    // The one-click stale-list recovery is gated on banner.conflict — a plain
    // failure must not offer it.
    expect(screen.queryByRole('button', { name: 'Reload list' })).not.toBeInTheDocument();
  });

  it('a successful save closes the editor and reloads the list exactly once', async () => {
    renderSessions();
    await screen.findByText(/2026-10-27/);
    expect(loadCallCount).toBe(1);

    fireEvent.click(screen.getByText('Edit'));
    fireEvent.click(screen.getByText('Save'));
    await waitFor(() => expect(screen.queryByTestId('session-planner-modal')).not.toBeInTheDocument());

    expect(saveCallCount).toBe(1);
    // The save path refreshes the list ONCE — its internal close adds no
    // second fetch (a stale re-fetch would push the count to 3).
    expect(loadCallCount).toBe(2);
  });
});