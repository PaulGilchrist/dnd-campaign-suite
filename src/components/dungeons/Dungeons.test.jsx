// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 21:02:40
// Dungeons planner tests (dungeons-lane plan Phase 1) — mirrors the
// Settlements.*.test.jsx mock pattern (useEntityManagement store + service
// mocks + PreviewToggle textarea stub). Covers the list/empty faces, the
// row→edit seeding, the New-dungeon Save gating + save flow, the live
// duplicate-name guard, and the named delete-confirm wiring. The shared
// dialog/staging mechanics are pinned in common/DeleteConfirmModal.test.jsx
// and common/useDeleteRequest.test.js — here we only prove the Dungeons
// lane's wiring to them.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import Dungeons from './Dungeons.jsx';

// Module-level mock store captured by the vi.mock factory by reference.
const dungeonMockStore = {
  items: [],
  loading: false,
  loadItems: vi.fn(),
  updateItems: vi.fn(),
  deleteItem: vi.fn(),
};

vi.mock('../../hooks/useEntityManagement.js', () => ({
  useEntityManagement: () => dungeonMockStore,
}));

const dungeonsServiceMock = {
  loadDungeons: vi.fn(),
  saveDungeon: vi.fn(),
  deleteDungeon: vi.fn(),
};
vi.mock('../../services/campaign/dungeonsService.js', () => ({
  loadDungeons: (...args) => dungeonsServiceMock.loadDungeons(...args),
  saveDungeon: (...args) => dungeonsServiceMock.saveDungeon(...args),
  deleteDungeon: (...args) => dungeonsServiceMock.deleteDungeon(...args),
}));

// The weave-overview lanes (Linked Maps / Linked Encounters) load on mount;
// both resolve empty for these tests. The map deep-link lane (activateMap)
// is not exercised here — it needs the App-wired open/create handlers.
vi.mock('../../services/encounters/encountersService.js', () => ({
  loadEncounters: vi.fn(() => Promise.resolve({ encounters: [] })),
}));

vi.mock('../../services/maps/mapsService.js', () => ({
  loadMaps: vi.fn(() => Promise.resolve({ maps: [] })),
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

describe('Dungeons planner', () => {
  beforeEach(() => {
    dungeonMockStore.items = [];
    dungeonMockStore.loading = false;
    dungeonMockStore.loadItems.mockReset();
    dungeonMockStore.deleteItem.mockReset();
    Object.values(dungeonsServiceMock).forEach((fn) => fn.mockReset());
    dungeonsServiceMock.saveDungeon.mockResolvedValue({ success: true });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders the empty state when there are no dungeons', () => {
    render(<Dungeons campaignName="test-campaign" />);
    expect(screen.getByText(/No dungeons yet/i)).toBeInTheDocument();
  });

  it('opens the editor seeded from the clicked row', () => {
    dungeonMockStore.items = [{ name: 'Undermountain', tags: 'underdark' }];
    render(<Dungeons campaignName="test-campaign" />);
    expect(screen.getByText('Undermountain')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Edit dungeon: Undermountain' }));

    expect(screen.getByRole('heading', { name: 'Edit Dungeon' })).toBeInTheDocument();
    expect(screen.getByDisplayValue('Undermountain')).toBeInTheDocument();
  });

  it('gates Save on a typed name, then saves it and closes the editor', async () => {
    render(<Dungeons campaignName="test-campaign" />);
    fireEvent.click(screen.getByRole('button', { name: /new dungeon/i }));

    const saveButton = await screen.findByRole('button', { name: /save/i });
    expect(saveButton).toBeDisabled();

    fireEvent.change(await screen.findByPlaceholderText('Dungeon name'), {
      target: { value: "Webster's Cave" },
    });
    expect(saveButton).toBeEnabled();
    fireEvent.click(saveButton);

    await waitFor(() => {
      expect(dungeonsServiceMock.saveDungeon).toHaveBeenCalledWith(
        'test-campaign',
        expect.objectContaining({ name: "Webster's Cave" }),
        undefined,
      );
    });
    await waitFor(() => {
      expect(screen.queryByPlaceholderText('Dungeon name')).not.toBeInTheDocument();
    });
  });

  it('disables Save and shows a live banner on a duplicate name (case-insensitive)', async () => {
    dungeonMockStore.items = [{ name: 'Undermountain' }];
    render(<Dungeons campaignName="test-campaign" />);
    fireEvent.click(screen.getByRole('button', { name: /new dungeon/i }));

    const nameInput = await screen.findByPlaceholderText('Dungeon name');
    fireEvent.change(nameInput, { target: { value: 'undermountain' } });

    expect(screen.getByText(/A dungeon with that name already exists/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /save/i })).toBeDisabled();
  });

  it('arms a named delete confirm from the row and deletes on confirm', async () => {
    dungeonMockStore.items = [{ name: 'Undermountain' }];
    dungeonMockStore.deleteItem.mockResolvedValue({});
    render(<Dungeons campaignName="test-campaign" />);

    fireEvent.click(screen.getByRole('button', { name: 'Delete "Undermountain"' }));

    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByRole('heading', { name: 'Delete Dungeon' })).toBeInTheDocument();
    expect(dialog).toHaveTextContent('Undermountain');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Yes, Delete Permanently' }));

    await waitFor(() => {
      expect(dungeonMockStore.deleteItem).toHaveBeenCalledWith('Undermountain');
    });
  });

  // Delete-leg failure face at the click site (adjudication 2026-12-27 item-5
  // sibling — delete leg, #473 post-reboot follow-on; proven shape:
  // Factions.row-delete.test.jsx / Settlements.row-delete.test.jsx): the row
  // chip arms the delete with the editor CLOSED and the confirm tier closes on
  // confirm, so a failed delete must surface as a row-level alert on the row
  // it belongs to — the editor-scoped banner (.dungeons-form-error renders
  // inside the editor only) never mounts in this lane (zero-feedback defect
  // pre-fix: the catch's showError rendered NOWHERE with the editor closed).
  it('a failed delete from the row chip with the editor closed surfaces a row-level alert', async () => {
    dungeonMockStore.items = [{ name: 'Undermountain' }];
    dungeonMockStore.deleteItem.mockRejectedValue(new Error('Delete failed'));
    render(<Dungeons campaignName="test-campaign" />);

    fireEvent.click(screen.getByRole('button', { name: 'Delete "Undermountain"' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Yes, Delete Permanently' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Delete failed');
    expect(alert.closest('.dungeons-row-error')).not.toBeNull();
    // The confirm tier closed and the editor never opened — the row alert is
    // the only feedback face, and the row survives with its chip re-armed.
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Edit Dungeon' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete "Undermountain"' })).toBeInTheDocument();
  });
});