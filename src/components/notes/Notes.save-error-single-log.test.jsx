// @maintained-by-ai 2026-12-05
// Single console line per failed NOTE SAVE or DELETE (improve 2026-12-05,
// mirrors the quests lane e27e96aaa; the delete leg converged 2026-12-14,
// planner delete-lane console-convergence family): the whole chain —
// Notes.jsx catch → useEntityManagement funnel → notesService — logs
// EXACTLY ONE console line per genuine failure, at the service, with
// lane-honest "notes" copy, and exactly one console.warn with ZERO
// console.error lines for a handled 409 concurrent-edit conflict. This rig
// wires the REAL hook + the REAL notesService over a stubbed fetch (unlike
// the hook-mocked sibling rigs, which only pin their own layer's silence) —
// the end-to-end console census for BOTH lanes lives here.
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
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

describe('Notes save-failure console census (one line per failure, lane-honest)', () => {
  beforeEach(() => {
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('a genuine transport failure logs EXACTLY ONE console.error — service copy, no funnel/component duplicates', async () => {
    stubFetch(() => Promise.reject(new TypeError('Failed to fetch')));
    await renderNotes();
    // Mount-load legs are out of scope; judge the SAVE failure only.
    errorSpy.mockClear();
    warnSpy.mockClear();

    await openEditorAndSave();

    // Plain-English strip renders; the raw transport string never surfaces.
    const banner = await screen.findByText(SAVE_FAILED_COPY);
    expect(banner.closest('.notes-form-error')).not.toBeNull();
    expect(document.body.textContent).not.toContain('Failed to fetch');

    // Exactly ONE red line, lane-honest notes wording — the old triple
    // (service "Error saving notes" + funnel "Failed to save notes" +
    // component "Failed to save note") collapses to the service site.
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy).toHaveBeenCalledWith('Error saving notes:', expect.any(TypeError));
    const allRed = errorSpy.mock.calls.map((args) => args.map(String).join(' ')).join('\n');
    expect(allRed).not.toMatch(/Failed to save notes:/);
    expect(allRed).not.toMatch(/Failed to save note:/);
    expect(warnSpy).not.toHaveBeenCalled();

    // Honest failure face: modal stays open, Save re-armed for a retry.
    expect(screen.getByRole('button', { name: /^save/i })).toBeEnabled();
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
    await renderNotes();
    errorSpy.mockClear();
    warnSpy.mockClear();

    await openEditorAndSave();

    // In-modal conflict banner verbatim + one-click recovery button.
    const banner = await screen.findByText(/was modified in another tab or session/);
    expect(banner.closest('.notes-form-error')).not.toBeNull();
    expect(document.querySelector('.notes-error-reload-btn')).not.toBeNull();

    expect(errorSpy).not.toHaveBeenCalled();
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy).toHaveBeenCalledWith('Concurrent-edit conflict saving notes:', CONFLICT_MESSAGE);
  });
});

// The DELETE leg's census (planner delete-lane console-convergence family,
// fixpass#75 follow-on, converged 2026-12-14): the component's former
// "Failed to delete note:" console.error duplicated the service's "Error
// deleting note:" — one failed delete emitted TWO red lines (the Notes
// funnel was already silenced via logError:false, improve 2026-12-05). The
// service now owns the ONE line; this end-to-end rig is the tripwire — it
// FAILS if the component line is ever re-added.
describe('Notes delete-failure console census (one line per failure, lane-honest)', () => {
  beforeEach(() => {
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('a genuine transport failure logs EXACTLY ONE console.error — service copy, no funnel/component duplicates', async () => {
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

    // Honest failure face: the banner owns user feedback, the editor stays
    // open with its draft, the row survives, and Delete is re-armed.
    await waitFor(() => expect(document.querySelector('.notes-form-error')).not.toBeNull());
    expect(screen.getByRole('button', { name: 'Delete' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Edit note: Frostmarch Camp' })).toBeInTheDocument();

    // Exactly ONE red line, lane-honest notes wording — the service site
    // ('Error deleting note:') is the canon survivor (save lane, improve
    // 2026-12-05); the funnel ("Failed to delete notes:") and the component's
    // former "Failed to delete note:" duplicate stay silent.
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy).toHaveBeenCalledWith('Error deleting note:', expect.any(TypeError));
    const allRed = errorSpy.mock.calls.map((args) => args.map(String).join(' ')).join('\n');
    expect(allRed).not.toMatch(/Failed to delete note:/);
    expect(allRed).not.toMatch(/Failed to delete notes:/);
    expect(warnSpy).not.toHaveBeenCalled();
  });
});
