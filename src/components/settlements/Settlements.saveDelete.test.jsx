// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// Generic save/delete flows from the settlement editor: rename target on edit
// saves, create-save reload/close, the in-flight Save/Delete locks, editor
// close on a successful in-form delete, and the VERBATIM server-error face of
// both reject lanes (a non-transport message must render as-is — the other
// side of the plainSaveError swap boundary).
// Intentionally NOT duplicated here (sibling lanes):
//   - row-affordance delete (aria chip, no editor open, Escape, one delete)
//       -> Settlements.row-delete.test.jsx
//   - dialog mechanics (focus trap, backdrop, Cancel/Confirm routing)
//       -> common/DeleteConfirmModal.test.jsx; arm/disarm semantics
//       -> common/useDeleteRequest.test.js
//   - duplicate-name and 409-conflict error copy -> duplicate-name.test.jsx /
//     conflict-reload.test.jsx; prefill/dirty-gate -> generate.test.jsx;
//     loading/empty/new-modal/generate-face -> modalActions.test.jsx;
//     TRANSPORT-failure banner copy, the rejected-save posture (editor stays
//     open, draft intact), Save/Delete re-arm, and the one-line console
//     censuses -> save-transport-error.test.jsx / save-error-single-log.test.jsx
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import Settlements from './Settlements.jsx';

// Module-level mock store for useEntityManagement — vi.mock closure captures this object.
const settlementMockStore = {
  items: [],
  loading: false,
  loadItems: vi.fn(),
  deleteItem: vi.fn(),
};

vi.mock('../../hooks/useEntityManagement.js', () => ({
  useEntityManagement: () => settlementMockStore,
}));

vi.mock('../common/PreviewToggle.jsx', () => ({
  default: function PreviewToggle({ value, onChange, placeholder, label, id }) {
    return (
      <div className="preview-toggle-wrapper">
        {label && <label htmlFor={id}>{label}</label>}
        <textarea
          data-testid={`preview-toggle-${id}`}
          value={value || ''}
          onChange={(e) => onChange?.(e.target.value)}
          placeholder={placeholder}
        />
      </div>
    );
  },
}));

// This lane never triggers generation; the mock exists only to satisfy the module import.
vi.mock('../../services/campaign/settlementGenerator.js', () => ({
  generateSettlement: vi.fn(),
}));

// saveSettlement is the only service function the component calls directly; the others are
// passed into the mocked useEntityManagement and must merely exist. The lazy wrapper defers
// the reference past vi.mock hoisting.
const mockSaveSettlement = vi.fn();
vi.mock('../../services/campaign/settlementsService.js', () => ({
  loadSettlements: vi.fn(),
  saveSettlement: (...args) => mockSaveSettlement(...args),
  deleteSettlement: vi.fn(),
}));

const makeSettlement = (name) => ({
  name,
  size: 'village',
  population: '',
  tags: '',
  services: [],
  description: '',
  atmosphere: '',
  government: '',
  notableNPCs: [],
  rumors: [],
  notes: '',
  threat: '',
});

// Open the new-settlement modal with the name filled in (which enables Save).
const openNewForm = (name = 'My Settlement') => {
  render(<Settlements campaignName="test" />);
  fireEvent.click(screen.getByRole('button', { name: /new settlement/i }));
  fireEvent.change(screen.getByRole('textbox', { name: /name\s?\*/i }), { target: { value: name } });
};

// Render one settlement and open its edit modal.
const openEditForm = (name) => {
  settlementMockStore.items = [makeSettlement(name)];
  render(<Settlements campaignName="test" />);
  fireEvent.click(screen.getByRole('button', { name: /edit settlement/i }));
};

const dialog = () => screen.getByRole('dialog');

describe('Settlements - save and delete behavior', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSaveSettlement.mockResolvedValue({ success: true });
    settlementMockStore.deleteItem.mockResolvedValue({});
    settlementMockStore.items = [];
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({}),
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('Save', () => {
    it('saves an edited settlement with its new data and the original name as the rename target', async () => {
      openEditForm('Old Name');

      fireEvent.change(screen.getByDisplayValue('Old Name'), { target: { value: 'New Name' } });
      fireEvent.change(screen.getByTestId('preview-toggle-settlement-description'), {
        target: { value: 'A bustling marketplace' },
      });
      fireEvent.click(screen.getByRole('button', { name: /save/i }));

      await waitFor(() => {
        expect(mockSaveSettlement).toHaveBeenCalledWith(
          'test',
          expect.objectContaining({ name: 'New Name', description: 'A bustling marketplace' }),
          'Old Name'
        );
      });
    });

    it('saves a new settlement without an old name, reloads the list, and closes the modal', async () => {
      openNewForm();
      settlementMockStore.loadItems.mockClear(); // isolate the post-save reload from the mount load

      fireEvent.click(screen.getByRole('button', { name: /save/i }));

      await waitFor(() => {
        expect(mockSaveSettlement).toHaveBeenCalledWith(
          'test',
          expect.objectContaining({ name: 'My Settlement' }),
          undefined
        );
        expect(settlementMockStore.loadItems).toHaveBeenCalled();
        expect(screen.queryByRole('heading', { name: 'New Settlement' })).not.toBeInTheDocument();
      });
    });

    it('locks Save and Cancel with a "Saving…" label while a save is in flight, then closes on success', async () => {
      let resolveSave;
      mockSaveSettlement.mockImplementation(() => new Promise((resolve) => {
        resolveSave = resolve;
      }));

      openNewForm();
      const saveBtn = screen.getByRole('button', { name: /save/i });
      fireEvent.click(saveBtn);

      expect(saveBtn).toBeDisabled();
      expect(saveBtn).toHaveTextContent('Saving…');
      expect(screen.getByRole('button', { name: /cancel/i })).toBeDisabled();

      resolveSave({ success: true });

      await waitFor(() => {
        expect(screen.queryByRole('heading', { name: 'New Settlement' })).not.toBeInTheDocument();
      });
    });

    // The transport-failure face (plain-English swap) and the rejected-save
    // posture (editor stays open, draft intact, Save re-armed) are pinned in
    // the siblings (save-transport-error / save-error-single-log). The unique
    // face here: a NON-transport (server) error must render VERBATIM —
    // plainSaveError swaps only TypeError/AbortError.
    it('a non-transport save failure renders its message verbatim and re-arms Save', async () => {
      mockSaveSettlement.mockRejectedValue(new Error('Save failed'));

      openNewForm();
      const saveBtn = screen.getByRole('button', { name: /save/i });
      fireEvent.click(saveBtn);

      const banner = await screen.findByText('Save failed');
      expect(banner.closest('.settlements-form-error')).not.toBeNull();
      // showError (catch) and setSaving(false) (finally) land in one batch,
      // so the re-arm is observable in the same render as the banner.
      expect(saveBtn).not.toBeDisabled();
    });
  });

  describe('Delete', () => {
    it('in-form Delete arms the shared dialog naming the settlement (no native confirm); Cancel is inert, Confirm deletes once with a "Deleting…" lock and closes', async () => {
      // Native `Delete Settlement "X"?` tier retired (backlog 2026-11-16 XD):
      // the shared dialog must arm instead. mockReturnValue(false) keeps a
      // regression from opening jsdom's unimplemented native dialog.
      const confirmSpy = vi.spyOn(globalThis.window, 'confirm').mockReturnValue(false);
      let resolveDelete;
      settlementMockStore.deleteItem.mockImplementation(() => new Promise((resolve) => {
        resolveDelete = resolve;
      }));

      openEditForm('Delete Me');
      const deleteBtn = screen.getByRole('button', { name: 'Delete' });
      fireEvent.click(deleteBtn);

      expect(confirmSpy).not.toHaveBeenCalled();
      expect(screen.getByRole('heading', { name: 'Delete Settlement' })).toBeInTheDocument();
      expect(dialog()).toHaveTextContent('Delete Me');

      // Cancel: fully inert — no write, dialog gone, editor survives.
      fireEvent.click(within(dialog()).getByRole('button', { name: 'Cancel' }));
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(settlementMockStore.deleteItem).not.toHaveBeenCalled();
      expect(screen.getByRole('heading', { name: 'Edit Settlement' })).toBeInTheDocument();

      // Re-arm and confirm: exactly one delete by name, locked while in flight.
      fireEvent.click(deleteBtn);
      fireEvent.click(within(dialog()).getByRole('button', { name: 'Yes, Delete Permanently' }));

      expect(settlementMockStore.deleteItem).toHaveBeenCalledTimes(1);
      expect(settlementMockStore.deleteItem).toHaveBeenCalledWith('Delete Me');
      expect(deleteBtn).toBeDisabled();
      expect(screen.getByText('Deleting…')).toBeInTheDocument();

      resolveDelete({});

      await waitFor(() => {
        expect(screen.queryByRole('heading', { name: 'Edit Settlement' })).not.toBeInTheDocument();
      });
    });

    // The transport face (plain-English swap), the editor-survives/Delete-
    // re-arm legs, and the banner surface class are pinned in the census rig
    // (save-error-single-log.test.jsx). The unique face here: a NON-transport
    // (server) error renders VERBATIM — owner ruling 2026-12-14 (silent-
    // delete-banner family): the catch must raise the banner, never swallow
    // the failure, and server copy must not be swapped or blanked.
    it('a non-transport delete failure raises the banner with the message verbatim', async () => {
      settlementMockStore.deleteItem.mockRejectedValue(new Error('Delete failed'));

      openEditForm('Keep Me');
      fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
      fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Yes, Delete Permanently' }));

      expect(await screen.findByText('Delete failed')).toBeInTheDocument();
    });
  });
});
