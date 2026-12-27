// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 22:43:28
// Regression lock for the 2026-12-05 planner-dismiss backlog: the Notes
// .ct-modal editor answers Escape AND a pure backdrop click as PURE ALIASES
// of the × lane via the shared useModalDismiss three-listener lane — clean
// draft closes silently (no toll, zero writes), inner clicks and
// panel-started drags never close, dirty drafts arm the SAME named discard
// toll ×/Cancel arm. Harness mirrors Notes.reload-discard-confirm.test.jsx.
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import Notes from './Notes';

vi.mock('../../services/ui/sseClient.js', () => ({
  subscribeToSSE: () => () => {},
}));

let loadCallCount = 0;
let saveCallCount = 0;
const noteFixture = () => [
  {
    id: 'n1',
    description: 'old note',
    isPrivate: false,
    dateCreated: '2026-01-01T00:00:00.000Z',
    dateModified: '2026-01-02T00:00:00.000Z',
    partyLevel: 1,
    partyLocation: 'Test Hollow',
  },
];
let notesFixture = noteFixture();

vi.mock('../../services/campaign/notesService.js', () => ({
  loadNotes: vi.fn(async () => {
    loadCallCount += 1;
    return { notes: notesFixture };
  }),
  saveNotes: vi.fn(async () => {
    saveCallCount += 1;
    return { success: true };
  }),
  deleteNote: vi.fn(async () => ({ success: true })),
}));

vi.mock('../common/PreviewToggle.jsx', () => ({
  default: ({ id, value, onChange, autoFocus }) => (
    <textarea
      data-testid={`preview-toggle-${id}`}
      value={value ?? ''}
      onChange={(e) => onChange(e.target.value)}
      autoFocus={autoFocus}
    />
  ),
}));

vi.mock('../common/MarkdownPreview.jsx', () => ({
  default: ({ text }) => <span>{text}</span>,
}));

const renderNotes = () =>
  render(<Notes campaignName="test-campaign" characters={[]} isLocalhost />);

const overlay = () => document.querySelector('.ct-modal-overlay');
const descField = () => screen.getByTestId('preview-toggle-note-description');
const locationInput = () => document.getElementById('note-location');

// The description textarea autofocuses for a NEW note; for the edit leg the
// Escape is aimed at the first editor field too — both bubble through the
// overlay's keydown lane.
const pressEscapeInEditor = () => fireEvent.keyDown(descField(), { key: 'Escape' });
const pressEscapeOnBody = () => fireEvent.keyDown(document.body, { key: 'Escape' });

const backdropClick = () => {
  fireEvent.mouseDown(overlay());
  fireEvent.mouseUp(overlay());
  fireEvent.click(overlay());
};

const dragFromPanelToBackdrop = () => {
  fireEvent.mouseDown(descField());
  fireEvent.mouseUp(overlay());
  fireEvent.click(overlay());
};

const openNew = () => {
  fireEvent.click(screen.getByRole('button', { name: /new note/i }));
};

const openEdit = () => {
  fireEvent.click(screen.getByRole('button', { name: 'Edit note: Test Hollow' }));
};

const dirtyDraft = () => fireEvent.change(descField(), { target: { value: 'my unsaved draft' } });

const editorGone = async () => {
  await waitFor(() => expect(screen.queryByTestId('preview-toggle-note-description')).toBeNull());
};

describe('Notes Escape + backdrop dismiss (pure aliases of the × lane)', () => {
  beforeEach(() => {
    loadCallCount = 0;
    saveCallCount = 0;
    notesFixture = noteFixture();
    vi.spyOn(window, 'confirm').mockImplementation(() => {
      throw new Error('native window.confirm fired on the dismiss close path');
    });
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({}),
    });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('clean draft: panel-targeted Escape closes silently — no toll, zero writes', async () => {
    renderNotes();
    await screen.findByText('Test Hollow');
    openNew();
    expect(screen.getByRole('heading', { name: 'New Note' })).toBeInTheDocument();

    pressEscapeInEditor();

    await editorGone();
    expect(screen.queryByRole('dialog', { name: 'Discard Changes?' })).toBeNull();
    expect(saveCallCount).toBe(0);
    // No missed broadcast on the clean path: close never refetches the list.
    expect(loadCallCount).toBe(1);
  });

  // The live leg caught Escape dead-in-the-water when focus stayed on the
  // toolbar button OUTSIDE the overlay: a button-targeted keydown bubbles
  // past the overlay (the subtree lane never sees it) and the window rescue
  // only answers body/html targets — so the host MUST hand focus to its
  // autofocus field on open or every Escape face is unreachable (2026-12-05).
  it('the modal focuses its first field on open (Escape target lives inside the panel)', async () => {
    renderNotes();
    await screen.findByText('Test Hollow');
    openNew();

    expect(document.activeElement).toBe(descField());
  });

  it('clean draft: body-targeted Escape (stranded focus) closes silently too', async () => {
    renderNotes();
    await screen.findByText('Test Hollow');
    openNew();

    pressEscapeOnBody();

    await editorGone();
    expect(screen.queryByRole('dialog', { name: 'Discard Changes?' })).toBeNull();
    expect(saveCallCount).toBe(0);
  });

  it('clean draft: a pure backdrop mousedown+click closes silently — no toll, zero writes', async () => {
    renderNotes();
    await screen.findByText('Test Hollow');
    openNew();

    backdropClick();

    await editorGone();
    expect(screen.queryByRole('dialog', { name: 'Discard Changes?' })).toBeNull();
    expect(saveCallCount).toBe(0);
  });

  it('clicks inside the panel never close it', async () => {
    renderNotes();
    await screen.findByText('Test Hollow');
    openNew();

    fireEvent.mouseDown(document.querySelector('.notes-modal'));
    fireEvent.click(document.querySelector('.notes-modal'));
    fireEvent.click(screen.getByRole('heading', { name: 'New Note' }));

    expect(overlay()).toBeInTheDocument();
    expect(saveCallCount).toBe(0);
  });

  it('a drag that starts inside the panel and releases on the backdrop does NOT close (drag guard)', async () => {
    renderNotes();
    await screen.findByText('Test Hollow');
    openNew();
    dirtyDraft();

    dragFromPanelToBackdrop();

    expect(overlay()).toBeInTheDocument();
    expect(descField()).toHaveValue('my unsaved draft');
    expect(screen.queryByRole('dialog', { name: 'Discard Changes?' })).toBeNull();
  });

  it('dirty draft: Escape arms the named toll; Yes, Discard closes with zero writes', async () => {
    renderNotes();
    await screen.findByText('Test Hollow');
    openEdit();
    dirtyDraft();

    pressEscapeInEditor();

    const toll = await screen.findByRole('dialog', { name: 'Discard Changes?' });
    expect(within(toll).getByText(/^Discard changes to/)).toBeInTheDocument();
    fireEvent.click(within(toll).getByRole('button', { name: 'Yes, Discard' }));

    await editorGone();
    expect(saveCallCount).toBe(0);
  });

  it('dirty draft: a backdrop click arms the SAME toll; Cancel keeps the draft', async () => {
    renderNotes();
    await screen.findByText('Test Hollow');
    openEdit();
    dirtyDraft();
    fireEvent.change(locationInput(), { target: { value: 'Skull Creek Cave' } });

    backdropClick();

    const toll = await screen.findByRole('dialog', { name: 'Discard Changes?' });
    expect(within(toll).getByText(/^Discard changes to/)).toBeInTheDocument();
    fireEvent.click(within(toll).getByRole('button', { name: 'Cancel' }));

    expect(overlay()).toBeInTheDocument();
    expect(descField()).toHaveValue('my unsaved draft');
    expect(locationInput()).toHaveValue('Skull Creek Cave');
    expect(saveCallCount).toBe(0);
  });
});
