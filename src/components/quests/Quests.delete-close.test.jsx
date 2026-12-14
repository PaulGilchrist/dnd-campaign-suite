// @maintained-by-ai 2026-12-12
// Regression test for bug-quest-edit-modal-stays-open-after-delete:
// an accepted delete that resolves MUST unmount the Edit Quest modal and
// drop the row (mirroring NPCs/Notes/Factions/Sessions handleDelete
// close-on-success). A declined confirm must leave both the row and the
// modal intact (zero writes). A failed delete must keep the modal open
// with an inline error and a re-armed Delete for retry.
// Owned elsewhere — do NOT duplicate here:
//   shared dialog a11y tier (focus, trap, Escape/backdrop, Cancel/confirm
//   callbacks) → common/DeleteConfirmModal.test.jsx
//   in-flight "Deleting…" disabled face → Quests.test.jsx
// The delete-lane console census lives in Quests.save-error-single-log.test.jsx
// (real hook + real questsService over a stubbed fetch — the end-to-end rig):
// questsService.deleteQuest owns the ONE "Error deleting quest:" line; the
// component's former "Failed to delete quest:" duplicate was converged onto
// the save lane's one-line-per-failure canon 2026-12-14 (bug-list
// run2#2969). This rig mocks the hook, so it can only see the component
// layer — the console.error spy in the failure test below keeps output
// clean; layer attribution is the census rig's job.
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import Quests from './Quests.jsx';

const mockUseQuestsManagement = vi.fn();

vi.mock('../../hooks/useEntityManagement.js', () => ({
  useEntityManagement: (campaignName, config) => mockUseQuestsManagement(campaignName, config),
}));

vi.mock('../common/PreviewToggle.jsx', () => ({
  default: ({ id, value, onChange, placeholder, label }) => (
    <div data-testid={`preview-toggle-${id}`}>
      <label>{label}</label>
      <textarea
        data-testid={`field-${id}`}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
      />
    </div>
  ),
}));

const defaultProps = {
  campaignName: 'test-campaign',
  isLocalhost: true,
};

const quest = (overrides = {}) => ({
  id: 'quest-1',
  name: 'QA Quest Two',
  status: 'active',
  description: '',
  rewards: '',
  notes: '',
  ...overrides,
});

// Items live in a mutable array so the mocked hook reflects the removal
// when the component re-renders after deleteItem resolves — same shape as
// useEntityManagement's loadItems refresh in the real app. A test may
// override deleteItem (e.g. a rejecting delete for the failure face).
function renderWithLiveList(items, { deleteItem } = {}) {
  const deleteSpy = deleteItem ?? vi.fn().mockImplementation((id) => {
    const idx = items.findIndex(q => q.id === id);
    if (idx !== -1) items.splice(idx, 1);
    return Promise.resolve();
  });
  mockUseQuestsManagement.mockImplementation(() => ({
    items,
    loading: false,
    loadItems: vi.fn(),
    saveItems: vi.fn().mockResolvedValue(undefined),
    deleteItem: deleteSpy,
  }));
  return { ...render(<Quests {...defaultProps} />), deleteItem: deleteSpy };
}

const openEditModal = (name) => fireEvent.click(screen.getByRole('button', { name: `Edit quest: ${name}` }));
const overlay = () => document.querySelector('.ct-modal-overlay');

const confirmDelete = async () => {
  const dialog = await screen.findByRole('dialog', { name: 'Delete Quest' });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Yes, Delete Permanently' }));
};

describe('Quests delete modal close', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // The delete lane retired native confirm (QA backlog 2026-11-24): any
    // resurrection must fail loudly, not silently answer the dialog.
    vi.spyOn(window, 'confirm').mockImplementation(() => {
      throw new Error('native window.confirm fired on the delete-close path');
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('unmounts the edit modal and removes the row after an accepted delete resolves', async () => {
    const items = [
      quest({ id: 'quest-1', name: 'QA Quest Two' }),
      quest({ id: 'quest-2', name: 'The Lost Artifact' }),
    ];
    const { deleteItem } = renderWithLiveList(items);

    openEditModal('QA Quest Two');
    expect(overlay()).not.toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    await confirmDelete();
    expect(deleteItem).toHaveBeenCalledWith('quest-1');

    await waitFor(() => expect(overlay()).toBeNull());
    expect(screen.queryByRole('heading', { name: 'Edit Quest' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Edit quest: QA Quest Two' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Edit quest: The Lost Artifact' })).toBeInTheDocument();
  });

  it('keeps the row and the open modal when the dialog is cancelled', () => {
    const items = [quest({ id: 'quest-1', name: 'QA Quest Two' })];
    const { deleteItem } = renderWithLiveList(items);

    openEditModal('QA Quest Two');
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    const dialog = screen.getByRole('dialog', { name: 'Delete Quest' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(deleteItem).not.toHaveBeenCalled();
    expect(overlay()).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Edit quest: QA Quest Two' })).toBeInTheDocument();
  });

  it('keeps the modal open with an inline error and a re-armed Delete when the delete fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const items = [quest({ id: 'quest-1', name: 'QA Quest Two' })];
    const { deleteItem } = renderWithLiveList(items, {
      deleteItem: vi.fn().mockRejectedValue(new Error('Delete failed')),
    });

    openEditModal('QA Quest Two');
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    await confirmDelete();

    // Honest failure face: the banner owns user feedback, the editor stays
    // open with its draft, and Delete is re-armed for a retry.
    await screen.findByText('Delete failed');
    expect(deleteItem).toHaveBeenCalledWith('quest-1');
    expect(overlay()).not.toBeNull();
    expect(screen.getByRole('heading', { name: 'Edit Quest' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete' })).toBeEnabled();
  });
});