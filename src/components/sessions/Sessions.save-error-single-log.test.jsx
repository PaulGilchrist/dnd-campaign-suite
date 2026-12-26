// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Single console line per failed SESSION SAVE or DELETE: the whole chain —
// Sessions.jsx catch → useEntityManagement funnel → sessionsService — logs
// EXACTLY ONE console line per genuine failure, at the service, with
// lane-honest "session" copy; a handled 409 concurrent-edit conflict logs
// exactly one console.warn with ZERO console.error. This rig wires the REAL
// hook + the REAL sessionsService over a stubbed fetch (the sibling rigs mock
// the service and only pin their own layer), so the end-to-end console census
// for both lanes lives here. The per-row PUT lane calls the service directly,
// bypassing the saveItems funnel; the DELETE leg rides the funnel, silenced
// via logError:false. Picker-loader and row/modal mocks mirror
// Sessions.conflict-reload.test.jsx.
import { render, screen, fireEvent, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import Sessions from './Sessions.jsx';
import { SAVE_FAILED_COPY } from '../../services/ui/saveErrorCopy.js';

vi.mock('../../services/ui/sseClient.js', () => ({
  subscribeToSSE: () => () => {},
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

// Row mock renders the date so the seeded draft is observable.
vi.mock('./SessionListItem.jsx', () => ({
  default: ({ session, onEdit }) => (
    <li aria-label={`Edit session: ${session.name}`}>
      <span>{session.name} {session.date}</span>
      <button onClick={() => onEdit(session)}>Edit</button>
    </li>
  ),
}));

// Modal mock mirrors Sessions.conflict-reload.test.jsx: exposes the seeded
// draft, the inline banner + Reload list contract, Save/Cancel wiring, and
// the footer Delete button (the real planner's onDelete leg — the delete
// census below drives it).
vi.mock('./SessionPlannerModal.jsx', () => ({
  default: ({ formData, setFormData, banner, onReloadList, onClose, onSave, onDelete }) => (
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
      <button onClick={onDelete}>Delete</button>
      <button onClick={onClose}>Cancel</button>
    </div>
  ),
}));

const CONFLICT_MESSAGE =
  'Session "Session 7" was modified in another tab or session since you loaded it — reload the list and re-apply your edit — it was NOT saved.';

const fixture = () => [
  { name: 'Session 7', date: '2026-10-27', summary: '', links: {}, updatedAt: 1 },
];

const okJson = (body) => ({ ok: true, status: 200, json: () => Promise.resolve(body) });

// GET /sessions answers the WRAPPED envelope — the funnel unwraps via
// responseKey: 'sessions'.
const listGet = () => okJson({ sessions: fixture() });

let errorSpy;
let warnSpy;

// Fetch rig keyed on method: the sessions-list GET serves the fixture, other
// GETs stay inert, PUTs (the per-row save lane) and DELETEs (the delete leg)
// are per-test.
function stubFetch(putLeg, deleteLeg) {
  vi.spyOn(globalThis, 'fetch').mockImplementation((url, init) => {
    if (init?.method === 'PUT') return putLeg();
    if (init?.method === 'DELETE') return deleteLeg();
    if (String(url).includes('/sessions')) return Promise.resolve(listGet());
    return Promise.resolve(okJson({}));
  });
}

const renderSessions = async () => {
  render(
    <Sessions
      campaignName="test-campaign"
      characters={[]}
      isLocalhost={true}
      onViewInitiative={vi.fn()}
    />
  );
  await screen.findByText(/2026-10-27/);
};

const openEditorAndSave = async () => {
  fireEvent.click(screen.getByText('Edit'));
  fireEvent.click(screen.getByText('Save'));
};

describe('Sessions failure console census (one lane-honest line per failure)', () => {
  beforeEach(() => {
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('a genuine transport failure on SAVE logs EXACTLY ONE console.error — service copy, no component duplicate', async () => {
    stubFetch(() => Promise.reject(new TypeError('Failed to fetch')));
    await renderSessions();
    // Mount-load legs are out of scope; judge the SAVE failure only.
    errorSpy.mockClear();
    warnSpy.mockClear();

    await openEditorAndSave();

    // Plain-English strip renders; the raw transport string never surfaces.
    const banner = await screen.findByText(SAVE_FAILED_COPY);
    expect(banner.closest('.sessions-form-error')).not.toBeNull();
    expect(document.body.textContent).not.toContain('Failed to fetch');

    // Exactly ONE red line, lane-honest session wording — the service site is
    // the canon survivor; a re-added component "Failed to save session:" line
    // breaks the exact-count assertion.
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy).toHaveBeenCalledWith('Error saving session:', expect.any(TypeError));
    expect(warnSpy).not.toHaveBeenCalled();

    // Honest failure face: modal stays open, draft preserved, Save re-armed.
    expect(screen.getByTestId('session-planner-modal')).toBeInTheDocument();
    expect(screen.getByTestId('session-date-input')).toHaveValue('2026-10-27');
    expect(screen.getByText('Save')).toBeEnabled();
  });

  it('a 409 conflict logs EXACTLY ONE console.warn and ZERO console.error — banner + Reload list unchanged', async () => {
    stubFetch(() =>
      Promise.resolve({
        ok: false,
        status: 409,
        statusText: 'Conflict',
        json: () => Promise.resolve({ error: CONFLICT_MESSAGE, conflict: true }),
      })
    );
    await renderSessions();
    errorSpy.mockClear();
    warnSpy.mockClear();

    await openEditorAndSave();

    // In-modal conflict banner verbatim + one-click recovery button.
    const banner = await screen.findByText(/was modified in another tab or session/);
    expect(banner.closest('.sessions-form-error')).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Reload list' })).toBeInTheDocument();

    expect(errorSpy).not.toHaveBeenCalled();
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy).toHaveBeenCalledWith(
      'Concurrent-edit conflict saving session:',
      CONFLICT_MESSAGE
    );
  });

  it('a genuine transport failure on DELETE logs EXACTLY ONE console.error — no funnel/component duplicates', async () => {
    stubFetch(
      () => Promise.reject(new Error('PUT must not fire on the delete leg')),
      () => Promise.reject(new TypeError('Failed to fetch'))
    );
    await renderSessions();
    // Mount-load legs are out of scope; judge the DELETE failure only.
    errorSpy.mockClear();
    warnSpy.mockClear();

    fireEvent.click(screen.getByText('Edit'));
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete Session Plan' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Yes, Delete Permanently' }));

    // Honest failure face: the plain-English delete copy owns user feedback
    // (the funnel's private DELETE_FAILED_COPY swap, transport-failure only),
    // the planner stays open with its draft, the row survives, Delete is
    // re-armed. The raw transport string never surfaces.
    const banner = await screen.findByText('Delete failed — nothing was deleted. Try again.');
    expect(document.body.textContent).not.toContain('Failed to fetch');
    expect(banner.closest('.sessions-form-error')).not.toBeNull();
    expect(screen.getByTestId('session-planner-modal')).toBeInTheDocument();
    expect(screen.getByText(/2026-10-27/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete' })).toBeEnabled();

    // Exactly ONE red line, lane-honest session wording — the service site
    // ('Error deleting session:') is the canon survivor; re-added funnel
    // ("Failed to delete sessions:") or component ("Failed to delete
    // session:") duplicates break the exact-count assertion.
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy).toHaveBeenCalledWith('Error deleting session:', expect.any(TypeError));
    expect(warnSpy).not.toHaveBeenCalled();
  });
});
