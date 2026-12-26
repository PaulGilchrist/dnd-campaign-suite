// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Regression lock for QA backlog 2026-12-02 run Q: Escape in the Settlements
// editor is a PURE ALIAS of the ×/Cancel onClose lane (shared useModalDismiss
// two-listener idiom). Faces pinned here (component lane):
//   1. clean draft — panel-targeted AND body-targeted (stranded-focus rescue)
//      Escape close silently: no toll, zero writes, list untouched;
//   2. dirty draft — Escape arms the SAME named discard toll; toll Cancel
//      keeps editor + draft inert with zero writes;
//   3. stacked exclusivity — with the discard toll or delete-confirm above
//      the editor, Escape answers ONLY that dialog: a body-targeted press is
//      skipped (the editor's rescue lane is gated by stackedDialogOpen), an
//      in-dialog press closes only the dialog, and the editor + draft behind
//      stay untouched.
// NOT re-pinned here: the hook's lane split + rescue mechanics
// (useModalDismiss.escape-body-focus.test.jsx); the toll's own Yes/Cancel
// mechanics and the button-arm parity (Settlements.backdrop-dismiss.test.jsx
// arms the same shared DiscardDraftDialog; Settlements.modalActions.test.jsx
// pins the Cancel button close); DeleteConfirmModal's Escape tier
// (Settlements.row-delete.test.jsx); the Saving… button lock
// (Settlements.saveDelete.test.jsx). Harness mirrors
// Settlements.reload-discard-confirm.test.jsx.
import { render, screen, fireEvent, waitFor, within, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import Settlements from './Settlements';

let loadCallCount = 0;
let saveCallCount = 0;
let deleteCallCount = 0;
let saveSettlementImpl = async () => ({ success: true });
let settlementsFixture = [{ name: 'Ironhaven', size: 'town', notes: 'old notes', updatedAt: 1 }];

const DISCARD_NAMED = 'Discard changes to "Ironhaven"?';

vi.mock('../../services/campaign/settlementsService.js', () => ({
  loadSettlements: vi.fn(async () => {
    loadCallCount += 1;
    return { settlements: settlementsFixture };
  }),
  saveSettlement: vi.fn(async (...args) => {
    saveCallCount += 1;
    return saveSettlementImpl(...args);
  }),
  deleteSettlement: vi.fn(async () => {
    deleteCallCount += 1;
    return { success: true };
  }),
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

vi.mock('../../services/campaign/settlementGenerator.js', () => ({
  generateSettlement: vi.fn(),
}));

const renderSettlements = () =>
  render(<Settlements campaignName="test-campaign" />);

const nameInput = () => screen.getByRole('textbox', { name: /name\s?\*/i });
const notesField = () => screen.getByTestId('preview-toggle-settlement-notes');

// Escape aimed INSIDE the editor (the input autoFocuses on open) vs stranded
// on <body> (the useModalDismiss rescue face) — both must reach ×'s handler.
const pressEscapeInEditor = () => fireEvent.keyDown(nameInput(), { key: 'Escape' });
const pressEscapeOnBody = () => fireEvent.keyDown(document.body, { key: 'Escape' });

const openNew = async () => {
  fireEvent.click(screen.getByRole('button', { name: /new settlement/i }));
  await screen.findByRole('heading', { name: 'New Settlement' });
};

const openEdit = async () => {
  fireEvent.click(await screen.findByRole('button', { name: 'Edit settlement: Ironhaven' }));
  await screen.findByRole('heading', { name: 'Edit Settlement' });
};

const dirtyDraft = () => fireEvent.change(notesField(), { target: { value: 'my unsaved draft' } });

const editorGone = async () => {
  await waitFor(() =>
    expect(screen.queryByTestId('preview-toggle-settlement-notes')).toBeNull()
  );
};

describe('Settlements Escape dismiss (pure alias of the × lane)', () => {
  beforeEach(() => {
    loadCallCount = 0;
    saveCallCount = 0;
    deleteCallCount = 0;
    saveSettlementImpl = async () => ({ success: true });
    settlementsFixture = [{ name: 'Ironhaven', size: 'town', notes: 'old notes', updatedAt: 1 }];
    vi.spyOn(window, 'confirm').mockImplementation(() => {
      throw new Error('native window.confirm fired on the Escape close path');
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
    { face: 'panel-targeted (input focus)', press: pressEscapeInEditor },
    { face: 'body-targeted (stranded focus)', press: pressEscapeOnBody },
  ])('clean draft: $face Escape closes silently — no toll, zero writes', async ({ press }) => {
    renderSettlements();
    await screen.findByText('Ironhaven');
    await openNew();

    press();

    await editorGone();
    expect(screen.queryByRole('dialog', { name: 'Discard Changes?' })).toBeNull();
    expect(saveCallCount).toBe(0);
    // No missed broadcast on the clean path: close never refetches the list.
    expect(loadCallCount).toBe(1);
    expect(screen.getByText('Ironhaven')).toBeInTheDocument();
  });

  it('dirty draft: Escape arms the named toll; toll Cancel keeps editor + draft inert, zero writes', async () => {
    renderSettlements();
    await screen.findByText('Ironhaven');
    await openEdit();
    dirtyDraft();

    pressEscapeInEditor();
    const toll = await screen.findByRole('dialog', { name: 'Discard Changes?' });
    expect(toll).toHaveTextContent(DISCARD_NAMED);
    fireEvent.click(within(toll).getByRole('button', { name: 'Cancel' }));

    expect(screen.queryByRole('dialog', { name: 'Discard Changes?' })).toBeNull();
    expect(screen.getByRole('heading', { name: 'Edit Settlement' })).toBeInTheDocument();
    expect(notesField()).toHaveValue('my unsaved draft');
    expect(saveCallCount).toBe(0);
    expect(loadCallCount).toBe(1);
  });

  it('stacked discard toll: Escape answers ONLY the toll — body press skipped, dialog press closes only it', async () => {
    renderSettlements();
    await screen.findByText('Ironhaven');
    await openEdit();
    dirtyDraft();

    pressEscapeInEditor();
    await screen.findByRole('dialog', { name: 'Discard Changes?' });

    // Body-targeted press while a dialog tier is stacked: the editor's gated
    // rescue lane stays inert — the toll is neither skipped nor duplicated,
    // and the editor behind never receives the press.
    pressEscapeOnBody();
    expect(screen.getByRole('dialog', { name: 'Discard Changes?' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Edit Settlement' })).toBeInTheDocument();
    expect(notesField()).toHaveValue('my unsaved draft');

    // In-dialog press answers ONLY the toll: no double-close, no re-arm from
    // the editor lane — the dirty editor and its draft survive untouched.
    fireEvent.keyDown(screen.getByRole('dialog', { name: 'Discard Changes?' }), { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Discard Changes?' })).toBeNull();
    await act(async () => {});
    expect(screen.queryByRole('dialog', { name: 'Discard Changes?' })).toBeNull();
    expect(screen.getByRole('heading', { name: 'Edit Settlement' })).toBeInTheDocument();
    expect(notesField()).toHaveValue('my unsaved draft');
    expect(saveCallCount).toBe(0);
  });

  it('stacked delete-confirm: Escape answers only the dialog, editor stays open', async () => {
    renderSettlements();
    await screen.findByText('Ironhaven');
    await openEdit();

    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete Settlement' });

    fireEvent.keyDown(dialog, { key: 'Escape' });

    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Delete Settlement' })).toBeNull()
    );
    expect(screen.getByRole('heading', { name: 'Edit Settlement' })).toBeInTheDocument();
    expect(deleteCallCount).toBe(0);
  });

  it('mid-save: Escape never closes or races the in-flight save (× parity)', async () => {
    let resolveSave;
    saveSettlementImpl = () =>
      new Promise((resolve) => {
        resolveSave = () => resolve({ success: true });
      });
    renderSettlements();
    await screen.findByText('Ironhaven');
    await openEdit();
    dirtyDraft();

    fireEvent.click(screen.getByRole('button', { name: /^save$/i }));
    pressEscapeInEditor();

    // The same handler the × runs: no silent close, no second request while
    // the save is in flight.
    expect(screen.getByRole('heading', { name: 'Edit Settlement' })).toBeInTheDocument();
    expect(saveCallCount).toBe(1);

    // The save lands, its own close path runs, and the still-armed toll is
    // answered KEEP by clearDraft — exactly the × mid-save race behavior.
    await act(async () => {
      resolveSave();
    });
    await editorGone();
    expect(screen.queryByRole('dialog', { name: 'Discard Changes?' })).toBeNull();
    expect(saveCallCount).toBe(1);
  });
});