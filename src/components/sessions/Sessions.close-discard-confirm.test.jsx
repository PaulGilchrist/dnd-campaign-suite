// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// Regression lock for improve 2026-10-29-V (ct-lanes-close-x-unguarded): the
// Sessions lane's ×/Cancel close path must NAME the discard through the
// shared useReloadGuard when the draft is dirty — wizard precedent
// `Discard changes to "X"?` naming the session the editor shows (TYPED name
// wins over the row's original; unnamed new draft → the wizard's generic
// new-draft copy). A clean draft keeps closing silently, and internal closes
// (save success) stay toll-free — the guard rides handleRequestClose only.
// QA backlog 2026-11-24: the toll rides the SHARED in-app keep/discard
// dialog (role="dialog", Cancel = Keep) — a native window.confirm firing on
// this path is a regression.
// Coverage map (trimmed 2026-12-12): the original-row naming and the
// Escape/backdrop alias entries live in Sessions.escape-backdrop-dismiss.
// test.jsx; the 409-banner clean-Cancel refresh side effect lives in
// Sessions.conflict-reload.test.jsx (stronger there: fresh-row seed + reopen).
// This file pins the Cancel-button entry lane end to end: clean silent close,
// the typed-name toll copy, both toll legs (Keep inert / Discard closes with
// no reload), the generic new-draft copy, and save-success toll-free.
// Harness mirrors Sessions.reload-discard-confirm.test.jsx (drafts driven via
// onFormChange(field, value) — no setFormData prop).
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import Sessions from './Sessions';

let loadCallCount = 0;
let saveCallCount = 0;
let sessionsFixture = [{ name: 'Session 7', date: '2026-10-27', summary: '', links: {}, updatedAt: 1 }];

vi.mock('../../services/campaign/sessionsService.js', () => ({
  loadSessions: vi.fn(async () => {
    loadCallCount += 1;
    return { sessions: sessionsFixture };
  }),
  saveSession: vi.fn(async () => {
    saveCallCount += 1;
    return { success: true };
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

vi.mock('./SessionListItem.jsx', () => ({
  default: ({ session, onEdit }) => (
    <li aria-label={`Edit session: ${session.name}`}>
      <span>{session.name} {session.date}</span>
      <button onClick={() => onEdit(session)}>Edit</button>
    </li>
  ),
}));

// Modal mock: both × and Cancel flow through the lane's onClose prop in the
// real SessionPlannerModal, so one Cancel button exercises the guard copy;
// name/date inputs dirty the draft via onFormChange(field, value).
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
        data-testid="session-name-input"
        aria-label="Session name"
        value={formData?.name ?? ''}
        onChange={(e) => onFormChange('name', e.target.value)}
      />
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

const editor = () => screen.queryByTestId('session-planner-modal');
// The mock editor's own Cancel (scoped: the open toll adds a second one).
const cancelButton = () => within(editor()).getByRole('button', { name: 'Cancel' });

// The shared in-app keep/discard toll (useReloadGuard → DiscardDraftDialog).
const openToll = async (copy) => {
  const toll = await screen.findByRole('dialog', { name: 'Discard Changes?' });
  expect(toll).toHaveTextContent(copy);
  return toll;
};
const keepToll = (toll) => fireEvent.click(within(toll).getByRole('button', { name: 'Cancel' }));
const discardToll = (toll) => fireEvent.click(within(toll).getByRole('button', { name: 'Yes, Discard' }));

describe('Sessions ×/Cancel close lane: the dirty draft names the discard', () => {
  let confirmSpy;
  beforeEach(() => {
    loadCallCount = 0;
    saveCallCount = 0;
    sessionsFixture = [{ name: 'Session 7', date: '2026-10-27', summary: '', links: {}, updatedAt: 1 }];
    // A native confirm that FIRES on this path is a regression — make it loud.
    confirmSpy = vi.spyOn(window, 'confirm').mockImplementation(() => {
      throw new Error('native window.confirm fired on the close-discard path');
    });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('clean draft closes silently; a dirty draft pays the TYPED-NAME toll — Keep is inert, Discard closes with no reload', async () => {
    renderSessions();
    await screen.findByText(/2026-10-27/);

    // Clean phase: untouched draft → silent close, no toll, no fetch.
    fireEvent.click(screen.getByText('Edit'));
    fireEvent.click(cancelButton());
    await waitFor(() => expect(editor()).not.toBeInTheDocument());
    expect(screen.queryByRole('dialog', { name: 'Discard Changes?' })).not.toBeInTheDocument();
    expect(confirmSpy).not.toHaveBeenCalled();
    expect(loadCallCount).toBe(1);
    expect(saveCallCount).toBe(0);

    // Dirty phase: the TYPED name is what the editor shows → it names the toll.
    fireEvent.click(screen.getByText('Edit'));
    fireEvent.change(screen.getByTestId('session-name-input'), { target: { value: 'Session 7b' } });
    fireEvent.click(cancelButton());

    const toll = await openToll('Discard changes to "Session 7b"?');
    expect(confirmSpy).not.toHaveBeenCalled();

    // Keep leg: fully inert — editor, draft, and zero network survive.
    keepToll(toll);
    expect(editor()).toBeInTheDocument();
    expect(screen.getByTestId('session-name-input').value).toBe('Session 7b');
    expect(loadCallCount).toBe(1);
    expect(saveCallCount).toBe(0);

    // Discard leg: same close path — editor gone, no reload, no residue.
    fireEvent.click(cancelButton());
    const toll2 = await openToll('Discard changes to "Session 7b"?');
    discardToll(toll2);
    await waitFor(() => expect(editor()).not.toBeInTheDocument());
    expect(loadCallCount).toBe(1);
    expect(screen.queryByText(/NOT saved/)).not.toBeInTheDocument();
  });

  it('unnamed new draft: toll rides the wizard generic new-draft copy', async () => {
    renderSessions();
    await screen.findByText(/2026-10-27/);
    fireEvent.click(screen.getByRole('button', { name: /new session/i }));
    fireEvent.change(screen.getByTestId('session-date-input'), { target: { value: '2026-12-25' } });

    fireEvent.click(cancelButton());

    const toll = await openToll('Discard this new session draft?');
    keepToll(toll);
    expect(confirmSpy).not.toHaveBeenCalled();
    expect(editor()).toBeInTheDocument();
    expect(loadCallCount).toBe(1);
    expect(saveCallCount).toBe(0);
  });

  it('dirty draft + Save success: closes toll-free — the guard stays out of internal closes', async () => {
    renderSessions();
    await screen.findByText(/2026-10-27/);

    fireEvent.click(screen.getByText('Edit'));
    fireEvent.change(screen.getByTestId('session-date-input'), { target: { value: '2026-12-25' } });
    fireEvent.click(screen.getByText('Save'));
    await waitFor(() => expect(editor()).not.toBeInTheDocument());
    expect(screen.queryByRole('dialog', { name: 'Discard Changes?' })).not.toBeInTheDocument();
    expect(confirmSpy).not.toHaveBeenCalled();
    expect(saveCallCount).toBe(1);
  });
});