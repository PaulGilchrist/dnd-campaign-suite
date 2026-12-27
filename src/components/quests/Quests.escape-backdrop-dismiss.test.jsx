// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 22:48:14
// Regression lock for the 2026-12-05 planner-dismiss backlog: the Quests
// .ct-modal editor answers Escape AND a pure backdrop click as PURE ALIASES
// of the × lane (shared useModalDismiss three-listener lane via
// useCtModalDismiss, same idiom as the Settlements/Notes/Factions family,
// extended with the backdrop lanes the quick-create/.pi-modal families
// already honor). Faces pinned here:
//   1. clean draft — panel-targeted AND body-targeted (rescue) Escape, plus a
//      pure backdrop click, close silently: no toll, zero writes, zero
//      refetch;
//   2. clicks inside the panel and a drag RELEASED on the backdrop never
//      close (the hook's panelMouseDown drag guard);
//   3. dirty draft — Escape AND backdrop arm the SAME named discard toll
//      ×/Cancel arm: Yes, Discard closes with zero writes; Cancel (pinned on
//      the backdrop trigger — the toll button is trigger-blind) keeps the
//      editor and draft byte-intact.
// NOT re-pinned here: the hook's lane split + stranded-focus rescue mechanics
// (useModalDismiss.escape-body-focus.test.jsx); the toll's own Keep/Discard
// mechanics and the clean-vs-dirty verdict (Quests.reload-discard-confirm);
// the stacked-dialog gate (Settlements.escape-dismiss, run-Q origin).
// Harness mirrors Quests.reload-discard-confirm.test.jsx.
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import Quests from './Quests';

vi.mock('../../services/ui/sseClient.js', () => ({
  subscribeToSSE: () => () => {},
}));

let loadCallCount = 0;
let saveCallCount = 0;
let questsFixture = [{ id: 'q1', name: 'The Lost Artifact', status: 'active', description: 'old' }];

vi.mock('../../services/campaign/questsService.js', () => ({
  loadQuests: vi.fn(async () => {
    loadCallCount += 1;
    // Mirrors questsService.loadQuests: unwraps to a plain array.
    return questsFixture;
  }),
  saveQuests: vi.fn(async () => {
    saveCallCount += 1;
    return { success: true };
  }),
  deleteQuest: vi.fn(async () => ({ success: true })),
}));

vi.mock('../common/PreviewToggle.jsx', () => ({
  default: ({ id, value, onChange }) => (
    <textarea
      data-testid={`quest-field-${id}`}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  ),
}));

vi.mock('../common/MarkdownPreview.jsx', () => ({
  default: ({ text }) => <span>{text}</span>,
}));

const DISCARD_NAMED = 'Discard changes to "The Lost Artifact"?';

const renderQuests = () =>
  render(<Quests campaignName="test-campaign" isLocalhost />);

const overlay = () => document.querySelector('.ct-modal-overlay');
const nameInput = () => screen.getByRole('textbox', { name: /name/i });
const descField = () => screen.getByTestId('quest-field-quest-description');

// Escape aimed INSIDE the editor (the input autoFocuses on open) vs stranded
// on <body> (the useModalDismiss rescue face) — both must reach ×'s handler.
const pressEscapeInEditor = () => fireEvent.keyDown(nameInput(), { key: 'Escape' });
const pressEscapeOnBody = () => fireEvent.keyDown(document.body, { key: 'Escape' });

// A PURE backdrop click: pointer down AND up on the overlay, outside the
// panel — the exact useModalDismiss discriminator.
const backdropClick = () => {
  fireEvent.mouseDown(overlay());
  fireEvent.mouseUp(overlay());
  fireEvent.click(overlay());
};

// A text selection that STARTS inside the panel and releases on the backdrop
// — the drag guard must swallow it (no close).
const dragFromPanelToBackdrop = () => {
  fireEvent.mouseDown(nameInput());
  fireEvent.mouseUp(overlay());
  fireEvent.click(overlay());
};

const openNew = () => {
  fireEvent.click(screen.getByRole('button', { name: /new quest/i }));
};

const openEdit = () => {
  fireEvent.click(screen.getByRole('button', { name: 'Edit quest: The Lost Artifact' }));
};

const dirtyDraft = () => fireEvent.change(descField(), { target: { value: 'my unsaved draft' } });

const editorGone = async () => {
  await waitFor(() =>
    expect(screen.queryByTestId('quest-field-quest-description')).toBeNull()
  );
};

describe('Quests Escape + backdrop dismiss (pure aliases of the × lane)', () => {
  beforeEach(() => {
    loadCallCount = 0;
    saveCallCount = 0;
    questsFixture = [{ id: 'q1', name: 'The Lost Artifact', status: 'active', description: 'old' }];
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

  it.each([
    ['panel-targeted (focus in the editor)', pressEscapeInEditor],
    ['body-targeted (stranded focus)', pressEscapeOnBody],
  ])('clean draft: Escape %s closes silently — no toll, zero writes', async (_face, pressEscape) => {
    renderQuests();
    await screen.findByText('The Lost Artifact');
    openNew();
    expect(screen.getByRole('heading', { name: 'New Quest' })).toBeInTheDocument();

    pressEscape();

    await editorGone();
    expect(screen.queryByRole('dialog', { name: 'Discard Changes?' })).toBeNull();
    expect(saveCallCount).toBe(0);
    // Dismiss is fully inert: the clean close never refetches the list.
    expect(loadCallCount).toBe(1);
  });

  it('clean draft: a pure backdrop mousedown+click closes silently — no toll, zero writes', async () => {
    renderQuests();
    await screen.findByText('The Lost Artifact');
    openNew();

    backdropClick();

    await editorGone();
    expect(screen.queryByRole('dialog', { name: 'Discard Changes?' })).toBeNull();
    expect(saveCallCount).toBe(0);
  });

  it('clicks inside the panel never close it', async () => {
    renderQuests();
    await screen.findByText('The Lost Artifact');
    openNew();

    // A full down+click on the panel itself, and one on the heading, bubble
    // through the overlay handlers — the closest(panelSelector) test keeps
    // them inert.
    fireEvent.mouseDown(document.querySelector('.quests-modal'));
    fireEvent.click(document.querySelector('.quests-modal'));
    fireEvent.click(screen.getByRole('heading', { name: 'New Quest' }));

    expect(overlay()).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'New Quest' })).toBeInTheDocument();
    expect(saveCallCount).toBe(0);
  });

  it('a drag that starts inside the panel and releases on the backdrop does NOT close (drag guard)', async () => {
    renderQuests();
    await screen.findByText('The Lost Artifact');
    openNew();
    fireEvent.change(nameInput(), { target: { value: 'typed draft' } });

    dragFromPanelToBackdrop();

    expect(overlay()).toBeInTheDocument();
    expect(nameInput()).toHaveValue('typed draft');
    expect(screen.queryByRole('dialog', { name: 'Discard Changes?' })).toBeNull();
  });

  it('dirty draft: Escape arms the named toll; Yes, Discard closes with zero writes', async () => {
    renderQuests();
    await screen.findByText('The Lost Artifact');
    openEdit();
    dirtyDraft();

    pressEscapeInEditor();

    const toll = await screen.findByRole('dialog', { name: 'Discard Changes?' });
    expect(within(toll).getByText(DISCARD_NAMED)).toBeInTheDocument();
    fireEvent.click(within(toll).getByRole('button', { name: 'Yes, Discard' }));

    await editorGone();
    expect(saveCallCount).toBe(0);
  });

  it('dirty draft: a backdrop click arms the SAME toll (×-parity); Cancel keeps the draft', async () => {
    renderQuests();
    await screen.findByText('The Lost Artifact');
    openEdit();
    dirtyDraft();

    backdropClick();

    const toll = await screen.findByRole('dialog', { name: 'Discard Changes?' });
    expect(within(toll).getByText(DISCARD_NAMED)).toBeInTheDocument();
    fireEvent.click(within(toll).getByRole('button', { name: 'Cancel' }));

    expect(overlay()).toBeInTheDocument();
    expect(descField()).toHaveValue('my unsaved draft');
    expect(saveCallCount).toBe(0);
  });
});
