// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Backdrop companion to Settlements.escape-dismiss.test.jsx (2026-12-05
// planner-dismiss backlog): the Settlements editor honors a PURE backdrop
// click (mousedown+click fully on the overlay, the quick-create/.pi-modal
// discriminator with the drag guard) as a fourth pure alias of the × lane.
// Faces pinned: clean backdrop closes silently (no toll, zero writes, list
// untouched); inner clicks and panel-started drags never close; a dirty
// backdrop arms the SAME named toll ×/Escape arm — Cancel keeps editor +
// draft, Yes discards, both with zero writes. Escape faces, the toll's
// stacked-dialog exclusivity and mid-save racing stay locked in the sibling.
// Harness mirrors Settlements.escape-dismiss.test.jsx.
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import Settlements from './Settlements';

let loadCallCount = 0;
let saveCallCount = 0;
let deleteCallCount = 0;
let settlementsFixture = [{ name: 'Ironhaven', size: 'town', notes: 'old notes', updatedAt: 1 }];

const DISCARD_NAMED = 'Discard changes to "Ironhaven"?';

vi.mock('../../services/campaign/settlementsService.js', () => ({
  loadSettlements: vi.fn(async () => {
    loadCallCount += 1;
    return { settlements: settlementsFixture };
  }),
  saveSettlement: vi.fn(async () => {
    saveCallCount += 1;
    return { success: true };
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

const overlay = () => document.querySelector('.ct-modal-overlay');
const nameInput = () => screen.getByRole('textbox', { name: /name\s?\*/i });
const notesField = () => screen.getByTestId('preview-toggle-settlement-notes');

const backdropClick = () => {
  fireEvent.mouseDown(overlay());
  fireEvent.mouseUp(overlay());
  fireEvent.click(overlay());
};

const dragFromPanelToBackdrop = () => {
  fireEvent.mouseDown(nameInput());
  fireEvent.mouseUp(overlay());
  fireEvent.click(overlay());
};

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

describe('Settlements backdrop dismiss (pure alias of the × lane)', () => {
  beforeEach(() => {
    loadCallCount = 0;
    saveCallCount = 0;
    deleteCallCount = 0;
    settlementsFixture = [{ name: 'Ironhaven', size: 'town', notes: 'old notes', updatedAt: 1 }];
    vi.spyOn(window, 'confirm').mockImplementation(() => {
      throw new Error('native window.confirm fired on the backdrop close path');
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

  it('clean draft: a pure backdrop mousedown+click closes silently — no toll, zero writes', async () => {
    renderSettlements();
    await screen.findByText('Ironhaven');
    await openNew();

    backdropClick();

    await editorGone();
    expect(screen.queryByRole('dialog', { name: 'Discard Changes?' })).toBeNull();
    expect(saveCallCount).toBe(0);
    // No missed broadcast on the clean path: close never refetches the list.
    expect(loadCallCount).toBe(1);
    expect(screen.getByText('Ironhaven')).toBeInTheDocument();
  });

  it('clicks inside the panel never close it', async () => {
    renderSettlements();
    await screen.findByText('Ironhaven');
    await openNew();

    fireEvent.mouseDown(document.querySelector('.settlements-modal'));
    fireEvent.click(document.querySelector('.settlements-modal'));
    fireEvent.click(screen.getByRole('heading', { name: 'New Settlement' }));

    expect(overlay()).toBeInTheDocument();
    expect(saveCallCount).toBe(0);
  });

  it('a drag that starts inside the panel and releases on the backdrop does NOT close (drag guard)', async () => {
    renderSettlements();
    await screen.findByText('Ironhaven');
    await openNew();
    fireEvent.change(nameInput(), { target: { value: 'typed draft' } });

    dragFromPanelToBackdrop();

    expect(overlay()).toBeInTheDocument();
    expect(nameInput()).toHaveValue('typed draft');
    expect(screen.queryByRole('dialog', { name: 'Discard Changes?' })).toBeNull();
  });

  it('dirty draft: backdrop arms the named toll — Cancel keeps editor + draft, Yes discards, zero writes', async () => {
    renderSettlements();
    await screen.findByText('Ironhaven');
    await openEdit();
    dirtyDraft();

    // Cancel leg: the ask is NAMED, and answering Cancel leaves everything
    // inert — toll gone, editor open, draft intact, zero network.
    backdropClick();
    const toll = await screen.findByRole('dialog', { name: 'Discard Changes?' });
    expect(within(toll).getByText(DISCARD_NAMED)).toBeInTheDocument();
    fireEvent.click(within(toll).getByRole('button', { name: 'Cancel' }));

    expect(screen.queryByRole('dialog', { name: 'Discard Changes?' })).toBeNull();
    expect(overlay()).toBeInTheDocument();
    expect(notesField()).toHaveValue('my unsaved draft');
    expect(saveCallCount).toBe(0);
    expect(loadCallCount).toBe(1);

    // Yes leg: a second pure backdrop click re-arms the SAME toll; Discard
    // closes the editor with zero writes and no refetch.
    backdropClick();
    const toll2 = await screen.findByRole('dialog', { name: 'Discard Changes?' });
    fireEvent.click(within(toll2).getByRole('button', { name: 'Yes, Discard' }));

    await editorGone();
    expect(saveCallCount).toBe(0);
    expect(deleteCallCount).toBe(0);
    expect(loadCallCount).toBe(1);
  });
});
