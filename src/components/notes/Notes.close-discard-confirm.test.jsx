// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// Regression lock for improve 2026-10-29-V (ct-lanes-close-x-unguarded): the
// Notes ×/Cancel close path must NAME the discard through the shared
// useReloadGuard when the draft is dirty — wizard precedent
// `Discard changes to "X"?` (CharacterCreationWizard.jsx) — with the name the
// editor shows (noteDisplayName follows the CURRENT form: party location,
// else a plain-text description excerpt; an unnamed new draft → the wizard's
// generic new-draft copy). QA backlog 2026-11-24: the toll rides the SHARED
// in-app keep/discard dialog (role="dialog", Cancel = Keep) — a native
// window.confirm firing on this path is a regression. A clean draft keeps
// closing silently; Keep is fully inert (banner, editor, draft survive —
// zero network); Discard closes via the same handleCloseModal path.
// Deliberately NOT re-pinned here: the Escape/backdrop aliases of ×
// (Notes.escape-backdrop-dismiss.test.jsx), the 409 "Reload list" toll
// (Notes.reload-discard-confirm.test.jsx), and save gating/success — incl.
// "save success closes without a toll" — plus the delete-confirm wiring
// (Notes.test.jsx). Harness mirrors Notes.reload-discard-confirm.test.jsx.
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import Notes from './Notes';

vi.mock('../../services/ui/sseClient.js', () => ({
  subscribeToSSE: () => () => {},
}));

let loadCallCount = 0;
let saveCallCount = 0;
let saveError = null;
// Non-empty partyLocation keeps the save path VALID under the harmonized
// location gate (improve 2026-11-12) so the 409 leg still reaches the save
// handler; naming therefore goes through the location.
const noteFixture = () => [{
  id: 'n1',
  description: 'old note',
  isPrivate: false,
  dateCreated: '2026-01-01T00:00:00.000Z',
  dateModified: '2026-01-02T00:00:00.000Z',
  partyLevel: 1,
  partyLocation: 'Test Hollow',
}];
let notesFixture = noteFixture();

vi.mock('../../services/campaign/notesService.js', () => ({
  loadNotes: vi.fn(async () => {
    loadCallCount += 1;
    return { notes: notesFixture };
  }),
  saveNotes: vi.fn(async () => {
    saveCallCount += 1;
    if (saveError) throw saveError;
    return { success: true };
  }),
  deleteNote: vi.fn(async () => ({ success: true })),
}));

vi.mock('../common/PreviewToggle.jsx', () => ({
  default: ({ id, value, onChange }) => (
    <textarea
      data-testid={`preview-toggle-${id}`}
      value={value ?? ''}
      onChange={(e) => onChange(e.target.value)}
    />
  ),
}));

vi.mock('../common/MarkdownPreview.jsx', () => ({
  default: ({ text }) => <span>{text}</span>,
}));

const CONFLICT_MESSAGE =
  'Note "old note" was modified in another tab or session since you loaded it — reload the list and re-apply your edit — it was NOT saved.';

const conflictError = () => Object.assign(new Error(CONFLICT_MESSAGE), { conflict: true });

const renderNotes = () =>
  render(<Notes campaignName="test-campaign" characters={[]} isLocalhost />);

const openEditor = async () => {
  fireEvent.click(await screen.findByRole('button', { name: 'Edit note: Test Hollow' }));
};

const editorCloseX = () => document.querySelector('.notes-modal .ct-modal-close');
const editorCancel = () =>
  [...document.querySelectorAll('.notes-modal button')].find(b => b.textContent.trim() === 'Cancel');
const editor = () => screen.queryByTestId('preview-toggle-note-description');

// The shared in-app keep/discard toll, asserted to name the loss.
const openToll = async (copy) => {
  const toll = await screen.findByRole('dialog', { name: 'Discard Changes?' });
  expect(toll).toHaveTextContent(copy);
  return toll;
};
const keepToll = (toll) => fireEvent.click(within(toll).getByRole('button', { name: 'Cancel' }));
const discardToll = (toll) => fireEvent.click(within(toll).getByRole('button', { name: 'Yes, Discard' }));

describe('Notes ×/Cancel close: dirty draft names the discard (in-app toll)', () => {
  let confirmSpy;
  beforeEach(() => {
    loadCallCount = 0;
    saveCallCount = 0;
    saveError = null;
    notesFixture = noteFixture();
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

  it('dirty draft ×/Cancel: the toll names the note by its CURRENT location; Keep is fully inert, Discard closes and consumes the stale refresh', async () => {
    // Under a 409 banner: dismissing the close must leave everything.
    saveError = conflictError();
    renderNotes();
    await openEditor();
    fireEvent.change(editor(), { target: { value: 'my unsaved draft' } });
    fireEvent.click(screen.getByRole('button', { name: /^save/i }));
    await screen.findByText(/NOT saved/);
    loadCallCount = 0;
    // Dirty a SECOND field — the party location — so the toll must name the
    // note by the current form value, not the seed.
    fireEvent.change(screen.getByLabelText('Party Location'), {
      target: { value: 'Waterdeep' },
    });

    // × arms the named toll; Keep answers it and leaves EVERYTHING inert.
    fireEvent.click(editorCloseX());
    const toll = await openToll('Discard changes to "Waterdeep"?');
    keepToll(toll);
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Discard Changes?' })).toBeNull()
    );
    expect(screen.getByText(/NOT saved/)).toHaveTextContent(CONFLICT_MESSAGE);
    expect(editor()).toBeInTheDocument();
    expect(editor().value).toBe('my unsaved draft');
    expect(screen.getByLabelText('Party Location')).toHaveValue('Waterdeep');
    expect(loadCallCount).toBe(0);
    expect(saveCallCount).toBe(1);

    // Cancel arms the SAME toll again; Discard closes via handleCloseModal —
    // banner cleared, editor gone, and the rejected save's stale-list refresh
    // consumed (one GET) so a reopen re-seeds fresh.
    fireEvent.click(editorCancel());
    discardToll(await openToll('Discard changes to "Waterdeep"?'));
    await waitFor(() => expect(editor()).toBeNull());
    expect(screen.queryByText(/NOT saved/)).not.toBeInTheDocument();
    expect(loadCallCount).toBe(1);
    expect(confirmSpy).not.toHaveBeenCalled();
  });

  it('clean draft: × and Cancel close silently — and a clean Cancel after a 409 still refetches', async () => {
    renderNotes();
    await openEditor();

    fireEvent.click(editorCloseX());
    await waitFor(() => expect(editor()).toBeNull());
    expect(screen.queryByRole('dialog', { name: 'Discard Changes?' })).toBeNull();
    expect(loadCallCount).toBe(1);

    // Reopen, touch nothing, Cancel: still silent — no toll despite the
    // banner — and the rejected-save stale-refresh side effect of
    // handleCloseModal stays wired (clean Cancel after a 409 refetches).
    saveError = conflictError();
    await openEditor();
    fireEvent.click(screen.getByRole('button', { name: /^save/i }));
    await screen.findByText(/NOT saved/);
    loadCallCount = 0;

    fireEvent.click(editorCancel());
    await waitFor(() => expect(editor()).toBeNull());
    expect(screen.queryByRole('dialog', { name: 'Discard Changes?' })).toBeNull();
    expect(loadCallCount).toBe(1);
    expect(confirmSpy).not.toHaveBeenCalled();
  });

  it('unnamed new draft (Private toggle only): toll rides the wizard generic new-draft copy', async () => {
    renderNotes();
    await screen.findByText('old note');
    fireEvent.click(screen.getByRole('button', { name: /new note/i }));
    fireEvent.click(screen.getByLabelText(/Private Note/i));

    fireEvent.click(editorCloseX());

    const toll = await openToll('Discard this new note draft?');
    // Keep: the fresh editor stays open with the toggle still set.
    keepToll(toll);
    expect(editor()).toBeInTheDocument();
    expect(screen.getByLabelText(/Private Note/i)).toBeChecked();
    expect(confirmSpy).not.toHaveBeenCalled();
  });
});