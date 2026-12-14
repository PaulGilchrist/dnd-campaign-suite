// @maintained-by-ai 2026-11-28
// Base CRUD / modal / search lane for Factions: header + mount-load, loading
// and empty states, list influence-badge presence conditional (tier-color canon
// is owned by InfluenceBadge.test.jsx — only the row-level render gate lives
// here), modal open/close lifecycle with the dirty-draft toll (the X-close
// face of the same handleRequestClose handler is pinned by
// Factions.sse-sync.test.jsx), save-disabled-by-name guard (the disabled byte
// IS the guard — clicking a disabled button is a no-op, so we assert the byte,
// never a post-guard click), create/edit save payload bytes, rename-collision
// block (id-exclusion face), server-error surfacing, delete confirm/cancel/
// pending/error from the form footer (row-chip delete is owned by
// Factions.row-delete.test.jsx), and search.
// The live duplicate-name arc (error WHILE typing a NEW faction, case-insensitive
// dup, self-exempt retype, clear-on-name-change) is owned by
// Factions.duplicate-name.test.jsx — do not duplicate it here.
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import Factions from './Factions.jsx';

let factionsState = {};

vi.mock('../../hooks/useEntityManagement.js', () => ({
  useEntityManagement: () => ({
    items: factionsState.factions,
    loading: factionsState.loading,
    loadItems: factionsState.loadFactionsList,
    saveItems: factionsState.saveFactionsList,
    deleteItem: factionsState.deleteFactionAction,
  }),
}));

vi.mock('../common/PreviewToggle.jsx', () => ({
  default: ({ id, value, onChange, placeholder, label }) => (
    <div data-testid={`preview-toggle-${id}`}>
      <label>{label}</label>
      <textarea
        data-testid={`faction-field-${id}`}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
      />
    </div>
  ),
}));

const DUPLICATE_ERROR = 'A faction with that name already exists';

// Fresh fixtures per test (no in-place mutation across tests).
const faction = (overrides = {}) => ({
  id: 'f1',
  name: 'Faction',
  description: '',
  goals: '',
  influence: 5,
  notes: '',
  ...overrides,
});

describe('Factions', () => {
  let defaultProps;

  beforeEach(() => {
    defaultProps = { campaignName: 'test-campaign' };
    factionsState = {
      factions: [],
      loading: false,
      loadFactionsList: vi.fn(),
      saveFactionsList: vi.fn(),
      deleteFactionAction: vi.fn(),
    };
    // No blanket window.confirm stub: the native-confirm tier is retired, and
    // an inert auto-accepting stub would HIDE a regression that reintroduces
    // it. The delete test spies to prove zero native dialogs are fired.
  });

  const nameInput = () => screen.getByRole('textbox', { name: 'Faction Name *' });
  const saveButton = () => screen.getByRole('button', { name: 'Save' });
  const editButton = (name) => screen.getByRole('button', { name: `Edit faction: ${name}` });

  describe('list states', () => {
    it('loads on mount and renders header and empty state', () => {
      render(<Factions {...defaultProps} />);
      expect(factionsState.loadFactionsList).toHaveBeenCalledTimes(1);
      expect(screen.getByRole('heading', { name: /Factions/ })).toBeInTheDocument();
      expect(screen.getByPlaceholderText(/Search factions/)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /New Faction/ })).toBeInTheDocument();
      expect(screen.getByText(/No factions yet/)).toBeInTheDocument();
    });

    it('shows the loading state instead of the list', () => {
      factionsState.loading = true;
      render(<Factions {...defaultProps} />);
      expect(screen.getByText(/Loading factions/)).toBeInTheDocument();
      expect(screen.queryByText(/No factions/)).not.toBeInTheDocument();
    });

    it('renders an influence badge per row that has one and omits it when unset', () => {
      // Row-level render gate only (Factions.jsx `influence != null` branch);
      // the tier-class/color canon is pinned by InfluenceBadge.test.jsx.
      factionsState.factions = [
        faction({ id: 'f1', name: 'Weak', influence: 2 }),
        faction({ id: 'f2', name: 'Strong', influence: 10 }),
        faction({ id: 'f3', name: 'Mysterious', influence: undefined }),
      ];
      render(<Factions {...defaultProps} />);
      expect(screen.getByTitle('Influence: 2')).toHaveTextContent('2');
      expect(screen.getByTitle('Influence: 10')).toHaveTextContent('10');
      // exactly two badges in the list; f3 has no influence, so no badge
      expect(screen.getAllByTitle(/Influence:/)).toHaveLength(2);
    });
  });

  describe('modal lifecycle', () => {
    it('opens on New Faction: Save disabled until a real name is typed, no Delete button, and closing a dirty draft pays the named discard toll', async () => {
      render(<Factions {...defaultProps} />);
      fireEvent.click(screen.getByRole('button', { name: /New Faction/ }));
      expect(screen.getByRole('heading', { name: 'New Faction' })).toBeInTheDocument();
      // Guard contract: disabled byte is the empty-name guard (this replaces
      // any "click Save while disabled, assert no save" tautology).
      expect(saveButton()).toBeDisabled();
      fireEvent.change(nameInput(), { target: { value: '   ' } });
      expect(saveButton()).toBeDisabled();
      expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument();

      fireEvent.change(nameInput(), { target: { value: 'Test' } });
      expect(saveButton()).not.toBeDisabled();

      // Dirty draft is DIRTY vs the '' seed → the close pays the shared in-app
      // keep/discard toll (QA backlog 2026-11-24: no native confirm) naming
      // the typed faction; Discard closes via handleRequestClose's await seam.
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
      const toll = await screen.findByRole('dialog', { name: 'Discard Changes?' });
      expect(toll).toHaveTextContent('Discard changes to "Test"?');
      fireEvent.click(within(toll).getByRole('button', { name: 'Yes, Discard' }));
      await waitFor(() =>
        expect(screen.queryByRole('heading', { name: 'New Faction' })).not.toBeInTheDocument()
      );
    });

    it('opens a prefilled Edit modal via keyboard with Save enabled and Delete present', () => {
      factionsState.factions = [
        faction({ id: 'f1', name: 'Test Faction', description: 'Some desc', goals: 'Goals here', influence: 7, notes: 'Extra notes' }),
      ];
      render(<Factions {...defaultProps} />);
      fireEvent.keyDown(editButton('Test Faction'), { key: 'Enter' });
      expect(screen.getByRole('heading', { name: 'Edit Faction' })).toBeInTheDocument();
      expect(nameInput()).toHaveValue('Test Faction');
      expect(screen.getByTestId('faction-field-faction-description')).toHaveValue('Some desc');
      expect(screen.getByTestId('faction-field-faction-goals')).toHaveValue('Goals here');
      expect(screen.getByTestId('faction-field-faction-notes')).toHaveValue('Extra notes');
      expect(saveButton()).not.toBeDisabled();
      expect(screen.getByRole('button', { name: 'Delete' })).toBeInTheDocument();
    });
  });

  describe('save', () => {
    it('creates a new faction with exact payload bytes and closes the modal', async () => {
      render(<Factions {...defaultProps} />);
      fireEvent.click(screen.getByRole('button', { name: /New Faction/ }));
      fireEvent.change(nameInput(), { target: { value: 'The Silver Hand' } });
      fireEvent.click(saveButton());
      await waitFor(() => expect(factionsState.saveFactionsList).toHaveBeenCalledTimes(1));
      expect(factionsState.saveFactionsList).toHaveBeenCalledWith([
        { id: expect.any(String), name: 'The Silver Hand', description: '', goals: '', influence: 1, notes: '' },
      ]);
      expect(screen.queryByRole('heading', { name: 'New Faction' })).not.toBeInTheDocument();
    });

    it('saves an edited faction in place, preserving the untouched rows, with exact payload bytes', async () => {
      // Self-name duplicate-guard exemption is pinned by
      // Factions.duplicate-name.test.jsx; this owns the in-place update shape.
      factionsState.factions = [
        faction({ id: 'f1', name: 'The Iron Consortium', description: 'old' }),
        faction({ id: 'f2', name: 'Other Faction' }),
      ];
      render(<Factions {...defaultProps} />);
      fireEvent.click(editButton('The Iron Consortium'));
      fireEvent.change(screen.getByTestId('faction-field-faction-description'), { target: { value: 'updated' } });
      fireEvent.click(saveButton());
      await waitFor(() => expect(factionsState.saveFactionsList).toHaveBeenCalledTimes(1));
      expect(factionsState.saveFactionsList).toHaveBeenCalledWith([
        { id: 'f1', name: 'The Iron Consortium', description: 'updated', goals: '', influence: 5, notes: '' },
        { id: 'f2', name: 'Other Faction', description: '', goals: '', influence: 5, notes: '' },
      ]);
      expect(screen.queryByRole('heading', { name: 'Edit Faction' })).not.toBeInTheDocument();
    });

    it('blocks renaming onto another faction: initially enabled, error + disabled Save while the colliding name is typed, zero writes', () => {
      // Rename-collision face (id-exclusion of the guard). The while-typing
      // duplicate arc for NEW factions is owned by Factions.duplicate-name.test.jsx.
      factionsState.factions = [
        faction({ id: 'f1', name: 'The Iron Consortium' }),
        faction({ id: 'f2', name: 'QA Parity Faction' }),
      ];
      render(<Factions {...defaultProps} />);
      fireEvent.click(editButton('QA Parity Faction'));
      expect(saveButton()).not.toBeDisabled();
      fireEvent.change(nameInput(), { target: { value: 'THE IRON CONSORTIUM' } });
      expect(screen.getByText(DUPLICATE_ERROR)).toBeInTheDocument();
      expect(saveButton()).toBeDisabled();
      expect(factionsState.saveFactionsList).not.toHaveBeenCalled();
    });

    it('surfaces the server rejection message exactly once, keeps the modal open, and stays console-silent', async () => {
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const refusal = 'Server rejected the faction save';
      factionsState.saveFactionsList = vi.fn().mockRejectedValue(new Error(refusal));
      render(<Factions {...defaultProps} />);
      fireEvent.click(screen.getByRole('button', { name: /New Faction/ }));
      fireEvent.change(nameInput(), { target: { value: 'Some Faction' } });
      fireEvent.click(saveButton());
      await waitFor(() => expect(screen.getByText(refusal)).toBeInTheDocument());
      expect(screen.queryByText(DUPLICATE_ERROR)).not.toBeInTheDocument();
      expect(screen.getByRole('heading', { name: 'New Faction' })).toBeInTheDocument();
      // The component's save catch is console-silent (one-line-per-failure
      // canon, improve 2026-12-05 — save leg converged 2026-12-14, fixpass#95
      // follow-on): factionsService owns the one line in production and this
      // rig mocks the funnel, so the chain is silent end-to-end here. The
      // exactly-one-service-line census lives in
      // Factions.save-error-single-log.test.jsx.
      expect(consoleSpy).not.toHaveBeenCalled();
      consoleSpy.mockRestore();
    });
  });

  describe('delete', () => {
    const dialog = () => screen.getByRole('dialog');
    const dialogConfirm = () => within(dialog()).getByRole('button', { name: 'Yes, Delete Permanently' });
    const dialogCancel = () => within(dialog()).getByRole('button', { name: 'Cancel' });

    it('arms the shared role=dialog confirm naming the faction — Cancel is inert, confirm deletes once, shows Deleting… and closes on success', async () => {
      let resolveDelete;
      factionsState.factions = [faction({ id: 'f1', name: 'ToDelete' })];
      factionsState.deleteFactionAction = vi.fn(() => new Promise((resolve) => { resolveDelete = resolve; }));
      const nativeConfirm = vi.spyOn(window, 'confirm');
      render(<Factions {...defaultProps} />);
      fireEvent.click(editButton('ToDelete'));

      fireEvent.click(screen.getByRole('button', { name: 'Delete' })); // form footer → dialog tier
      expect(nativeConfirm).not.toHaveBeenCalled(); // native `Delete Faction "X"?` retired
      expect(screen.getByRole('heading', { name: 'Delete Faction' })).toBeInTheDocument();
      expect(dialog()).toHaveTextContent('ToDelete');

      fireEvent.click(dialogCancel()); // cancel leg — fully inert
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(factionsState.deleteFactionAction).not.toHaveBeenCalled();
      expect(screen.getByRole('heading', { name: 'Edit Faction' })).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Delete' })); // re-armed
      fireEvent.click(dialogConfirm()); // confirmed
      expect(factionsState.deleteFactionAction).toHaveBeenCalledWith('f1');
      expect(factionsState.deleteFactionAction).toHaveBeenCalledTimes(1);
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Deleting…' })).toBeDisabled();

      resolveDelete();
      await waitFor(() => expect(screen.queryByRole('heading', { name: 'Edit Faction' })).not.toBeInTheDocument());
      expect(factionsState.deleteFactionAction).toHaveBeenCalledTimes(1);
      nativeConfirm.mockRestore();
    });

    it('stays in the modal when the delete fails and shows the verbatim banner — component console-SILENT (the service owns the one line)', async () => {
      // FLIPPED 2026-12-14 (planner delete-lane console-convergence family,
      // fixpass#75 follow-on): the old pin cemented the component's duplicate
      // "Failed to delete faction:" console.error — the defect itself.
      // Post-fix the component catch is console-silent; factionsService owns
      // the ONE line, pinned end-to-end over the REAL hook + service in
      // Factions.delete-error-single-log.test.jsx. The hook is mocked in this
      // rig, so a failed delete here must emit ZERO console lines.
      // FLIPPED 2026-12-14 (owner ruling — silent-delete-banner family): the
      // catch now raises the banner; the mocked hook rejects with a plain
      // (non-transport) Error, so its message renders VERBATIM — the
      // server-error face (the transport face's plain-English swap is pinned
      // in the census rig).
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      factionsState.factions = [faction({ id: 'f1', name: 'ToDelete' })];
      factionsState.deleteFactionAction = vi.fn().mockRejectedValue(new Error('Delete failed'));
      render(<Factions {...defaultProps} />);
      fireEvent.click(editButton('ToDelete'));
      fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
      fireEvent.click(dialogConfirm());
      // The rejection settles when the .finally leg re-arms Delete.
      await waitFor(() => expect(screen.getByRole('button', { name: 'Delete' })).toBeEnabled());
      const banner = screen.getByText('Delete failed');
      expect(banner.closest('.factions-form-error')).not.toBeNull();
      expect(consoleSpy).not.toHaveBeenCalled();
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(screen.getByRole('heading', { name: 'Edit Faction' })).toBeInTheDocument();
      consoleSpy.mockRestore();
    });
  });

  describe('search', () => {
    it('filters by name case-insensitively, ignores description text, shows a no-results message, and restores on clear', () => {
      factionsState.factions = [
        faction({ id: 'f1', name: 'The Silver Hand', description: 'a shadowy guild of artisans' }),
        faction({ id: 'f2', name: 'Black Lotus' }),
      ];
      render(<Factions {...defaultProps} />);
      fireEvent.change(screen.getByPlaceholderText(/Search factions/), { target: { value: 'silver' } });
      expect(screen.getByText('The Silver Hand')).toBeInTheDocument();
      expect(screen.queryByText('Black Lotus')).not.toBeInTheDocument();
      fireEvent.change(screen.getByPlaceholderText(/Search factions/), { target: { value: 'SILVER' } });
      expect(screen.getByText('The Silver Hand')).toBeInTheDocument();
      // name-field only: 'shadowy' lives in the hidden description, not any name
      fireEvent.change(screen.getByPlaceholderText(/Search factions/), { target: { value: 'shadowy' } });
      expect(screen.queryByText('The Silver Hand')).not.toBeInTheDocument();
      expect(screen.getByText(/No factions found matching/)).toBeInTheDocument();
      fireEvent.click(screen.getByLabelText('Clear search'));
      expect(screen.getByText('The Silver Hand')).toBeInTheDocument();
      expect(screen.getByText('Black Lotus')).toBeInTheDocument();
    });
  });
});
