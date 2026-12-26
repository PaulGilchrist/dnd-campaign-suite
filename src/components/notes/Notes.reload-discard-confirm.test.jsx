// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// Regression lock for improve 2026-10-28-T: the Notes lane shares the NPC
// reload-discard guard (ba51c25ee → shared useReloadGuard) — with the editor
// open and DIRTY under a 409 banner, "Reload list" NAMES the discard: Keep is
// fully inert (banner, editor, draft survive — zero network) and Discard
// completes the existing one-GET recovery ladder (close → refetch → reopen
// seeds fresh → re-apply saves clean). A clean or reverted-to-seed draft keeps
// the silent one-click behavior — no toll dialog ever mounts. NOT re-pinned
// here: the toll mechanics (useReloadGuard.test.jsx), the ×/Cancel naming
// toll (Notes.close-discard-confirm.test.jsx), conflict surfacing/gating
// (Notes.concurrent-save.test.jsx). Harness mocks the notes service so
// loadCallCount tracks refetches.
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
// location gate (improve 2026-11-12) so the 409 legs still reach the save
// handler.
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
const DISCARD_CONFIRM = 'Reload the note list and discard your unsaved edits?';

const conflictError = () => Object.assign(new Error(CONFLICT_MESSAGE), { conflict: true });

const renderNotes = () =>
  render(<Notes campaignName="test-campaign" characters={[]} isLocalhost />);

const editor = () => screen.queryByTestId('preview-toggle-note-description');

// Open the editor, dirty the description draft, attempt a save → banner up.
const openConflictWithDraft = async (draftDescription) => {
  fireEvent.click(await screen.findByRole('button', { name: 'Edit note: Test Hollow' }));
  fireEvent.change(editor(), { target: { value: draftDescription } });
  fireEvent.click(screen.getByRole('button', { name: /^save/i }));
  await screen.findByText(/NOT saved/);
};

// The shared in-app keep/discard toll, asserted to name the loss.
const openToll = async () => {
  const toll = await screen.findByRole('dialog', { name: 'Discard Changes?' });
  expect(toll).toHaveTextContent(DISCARD_CONFIRM);
  return toll;
};
const keepToll = (toll) => fireEvent.click(within(toll).getByRole('button', { name: 'Cancel' }));
const discardToll = (toll) => fireEvent.click(within(toll).getByRole('button', { name: 'Yes, Discard' }));

describe('Notes 409 recovery: Reload list names the discard', () => {
  let confirmSpy;
  beforeEach(() => {
    loadCallCount = 0;
    saveCallCount = 0;
    saveError = conflictError();
    notesFixture = noteFixture();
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

  it('dirty editor: the toll names the discard — Keep is fully inert, Discard completes the recovery ladder', async () => {
    renderNotes();
    await screen.findByText('old note');
    expect(loadCallCount).toBe(1);

    await openConflictWithDraft('my unsaved draft');

    // Phase 1 — Keep: the ask is NAMED, and Cancel leaves EVERYTHING inert:
    // banner verbatim, editor open, draft intact, zero network.
    fireEvent.click(screen.getByRole('button', { name: 'Reload list' }));
    const toll = await openToll();
    expect(confirmSpy).not.toHaveBeenCalled();
    keepToll(toll);
    expect(screen.getByText(/NOT saved/)).toHaveTextContent(CONFLICT_MESSAGE);
    expect(editor()).toBeInTheDocument();
    expect(editor().value).toBe('my unsaved draft');
    expect(loadCallCount).toBe(1);

    // Phase 2 — Discard: what the other tab persisted surfaces on the refetch.
    notesFixture = [{
      ...notesFixture[0],
      description: 'other-tab text',
      dateModified: '2026-01-03T00:00:00.000Z',
    }];
    fireEvent.click(screen.getByRole('button', { name: 'Reload list' }));
    discardToll(await openToll());

    // The sanctioned stale close ran: editor closed AND the stale list
    // refresh consumed.
    await waitFor(() => expect(editor()).toBeNull());
    await screen.findByText('other-tab text');
    expect(loadCallCount).toBe(2);

    // Reopen re-seeds the fresh row/stamp (the row label still follows the
    // location — noteDisplayName law — even though the other tab's edit
    // changed the description) and re-applying the edit saves clean — no
    // 409 loop.
    saveError = null;
    fireEvent.click(screen.getByRole('button', { name: 'Edit note: Test Hollow' }));
    expect(editor().value).toBe('other-tab text');
    expect(loadCallCount).toBe(2);
    fireEvent.change(editor(), { target: { value: 're-applied' } });
    fireEvent.click(screen.getByRole('button', { name: /^save/i }));
    await waitFor(() => expect(editor()).toBeNull());
    expect(saveCallCount).toBe(2);
    expect(screen.queryByText(/NOT saved/)).not.toBeInTheDocument();
  });

  it.each([
    { label: 'untouched draft', edits: [] },
    { label: 'draft reverted to the seed', edits: ['wip', 'old note'] },
  ])('clean editor ($label): Reload list stays one click — no toll, closes + refetches', async ({ edits }) => {
    renderNotes();
    await screen.findByText('old note');

    // Conflict with a draft that is deep-equal to the seed: either never
    // touched, or typed and undone before the save.
    fireEvent.click(await screen.findByRole('button', { name: 'Edit note: Test Hollow' }));
    for (const value of edits) {
      fireEvent.change(editor(), { target: { value } });
    }
    fireEvent.click(screen.getByRole('button', { name: /^save/i }));
    await screen.findByText(/NOT saved/);

    notesFixture = [{ ...notesFixture[0], description: 'new text' }];
    fireEvent.click(screen.getByRole('button', { name: 'Reload list' }));

    expect(confirmSpy).not.toHaveBeenCalled();
    // No toll dialog ever mounts for a seed-equal draft — the silent fast
    // path, not a resolved-then-mounted toll.
    expect(screen.queryByRole('dialog', { name: 'Discard Changes?' })).toBeNull();
    await waitFor(() => expect(editor()).toBeNull());
    await screen.findByText('new text');
    expect(loadCallCount).toBe(2);
  });
});