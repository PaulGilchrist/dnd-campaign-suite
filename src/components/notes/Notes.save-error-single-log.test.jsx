// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// End-to-end console census for the Notes lane (improve 2026-12-05; delete
// leg converged 2026-12-14, planner delete-lane console-convergence family):
// the REAL Notes.jsx + REAL useEntityManagement funnel (logError:false) +
// REAL notesService over a stubbed fetch — the only rig that pins the WHOLE
// chain, so any layer regression (funnel re-logging, the component re-adding
// its own line, service copy drift) fails HERE. Contract: EXACTLY ONE
// console line per genuine failure — console.error at the service with
// lane-honest "notes" copy — and exactly one console.warn with ZERO
// console.error lines for a handled 409 concurrent-edit conflict. Per-layer
// pins live elsewhere and are deliberately NOT re-pinned here:
// notesService.test.js (service-layer census),
// useEntityManagement.plain-save-error/.plain-delete-error.test.js (funnel
// copy swap), Notes.concurrent-save.test.jsx (component conflict gating).
import { render, screen, fireEvent, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import Notes from './Notes.jsx';
import { SAVE_FAILED_COPY } from '../../services/ui/saveErrorCopy.js';

vi.mock('../../services/ui/sseClient.js', () => ({
  subscribeToSSE: () => () => {},
}));

vi.mock('../common/PreviewToggle.jsx', () => ({
  default: ({ value, onChange }) => (
    <textarea
      data-testid="preview-toggle-textarea"
      value={value || ''}
      onChange={(e) => onChange(e.target.value)}
    />
  ),
}));

vi.mock('../common/MarkdownPreview.jsx', () => ({
  default: ({ text }) => <span>{text}</span>,
}));

const CONFLICT_MESSAGE =
  'Note "abc" was modified in another tab or session since you loaded it — reload the list and re-apply your edit — it was NOT saved.';

// Pinned as a LITERAL on purpose: useEntityManagement keeps DELETE_FAILED_COPY
// module-private (the hook tests do the same), so the end-to-end rig asserts
// the exact user-visible string the real chain produces.
const DELETE_FAILED_COPY = 'Delete failed — nothing was deleted. Try again.';

const fixture = () => [
  {
    id: 'n1',
    description: 'old',
    partyLocation: 'Frostmarch Camp',
    isPrivate: false,
    dateCreated: '2026-12-01T00:00:00.000Z',
    dateModified: '2026-12-01T00:00:00.000Z',
    partyLevel: 1,
  },
];

const okJson = (body) => ({ ok: true, status: 200, json: () => Promise.resolve(body) });

// GET /notes answers the WRAPPED envelope — the funnel unwraps via
// responseKey: 'notes'.
const listGet = () => okJson({ notes: fixture() });

let errorSpy;
let warnSpy;

// Fetch rig keyed on method: GET /notes serves the list, POST /notes and
// DELETE /notes/:id are per-test legs. Mount + refresh legs ride the GET leg.
function stubFetch(postLeg, deleteLeg) {
  vi.spyOn(globalThis, 'fetch').mockImplementation((url, init) => {
    if (init?.method === 'POST') return postLeg();
    if (init?.method === 'DELETE') return deleteLeg();
    return Promise.resolve(listGet());
  });
}

const renderNotes = async () => {
  render(<Notes campaignName="test-campaign" characters={[]} isLocalhost />);
  await screen.findByText('Frostmarch Camp');
};

const openEditorAndSave = async () => {
  fireEvent.click(screen.getByRole('button', { name: 'Edit note: Frostmarch Camp' }));
  fireEvent.click(screen.getByRole('button', { name: /^save/i }));
};

describe('Notes failure console census (one line per failure, lane-honest)', () => {
  beforeEach(() => {
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('a genuine save transport failure logs EXACTLY ONE console.error — service copy, no funnel/component duplicates', async () => {
    stubFetch(() => Promise.reject(new TypeError('Failed to fetch')));
    await renderNotes();
    // Mount-load legs are out of scope; judge the SAVE failure only.
    errorSpy.mockClear();
    warnSpy.mockClear();

    await openEditorAndSave();

    // Plain-English banner renders; the raw transport string never surfaces.
    expect(await screen.findByText(SAVE_FAILED_COPY)).toBeInTheDocument();
    expect(document.body.textContent).not.toContain('Failed to fetch');

    // Exactly ONE red line, lane-honest notes wording at the service site —
    // the funnel (logError:false) and the component stay silent. The
    // count + exact-args pair leaves no room for a duplicate line.
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy).toHaveBeenCalledWith('Error saving notes:', expect.any(TypeError));
    expect(warnSpy).not.toHaveBeenCalled();

    // Honest failure face: modal stays open, Save re-armed for a retry.
    expect(screen.getByRole('button', { name: /^save/i })).toBeEnabled();
  });

  it('a 409 conflict logs EXACTLY ONE console.warn and ZERO console.error — verbatim banner + Reload list recovery', async () => {
    stubFetch(() =>
      Promise.resolve({
        ok: false,
        status: 409,
        statusText: 'Conflict',
        json: () => Promise.resolve({ error: CONFLICT_MESSAGE, conflict: true }),
      })
    );
    await renderNotes();
    errorSpy.mockClear();
    warnSpy.mockClear();

    await openEditorAndSave();

    // The { conflict: true } flag survives the real service + funnel chain
    // all the way to the component: verbatim banner + one-click recovery.
    expect(await screen.findByText(/was modified in another tab or session/)).toBeInTheDocument();
    expect(document.querySelector('.notes-error-reload-btn')).not.toBeNull();

    expect(errorSpy).not.toHaveBeenCalled();
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy).toHaveBeenCalledWith('Concurrent-edit conflict saving notes:', CONFLICT_MESSAGE);
  });

  it('a genuine delete transport failure logs EXACTLY ONE console.error and banners the plain delete copy — tripwire against re-added component/funnel lines', async () => {
    stubFetch(
      () => Promise.reject(new Error('POST must not fire on the delete leg')),
      () => Promise.reject(new TypeError('Failed to fetch'))
    );
    await renderNotes();
    // Mount-load legs are out of scope; judge the DELETE failure only.
    errorSpy.mockClear();
    warnSpy.mockClear();

    fireEvent.click(screen.getByRole('button', { name: 'Edit note: Frostmarch Camp' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete Note' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Yes, Delete Permanently' }));

    // Honest failure face: the funnel's plain delete copy rides the real
    // chain into the banner (the raw transport string never surfaces), the
    // editor stays open with its draft, the row survives, Delete re-armed.
    expect(await screen.findByText(DELETE_FAILED_COPY)).toBeInTheDocument();
    expect(document.body.textContent).not.toContain('Failed to fetch');
    expect(screen.getByRole('button', { name: 'Delete' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Edit note: Frostmarch Camp' })).toBeInTheDocument();

    // Exactly ONE red line at the service site ('Error deleting note:') —
    // the funnel (logError:false) and the component's former
    // "Failed to delete note:" duplicate stay silent.
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy).toHaveBeenCalledWith('Error deleting note:', expect.any(TypeError));
    expect(warnSpy).not.toHaveBeenCalled();
  });
});