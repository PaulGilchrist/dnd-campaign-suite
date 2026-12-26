// Dungeons planner tests (dungeons-lane plan Phase 1) — mirrors the
// Settlements.*.test.jsx mock pattern (useEntityManagement store + service
// mocks + PreviewToggle textarea stub). Covers the list/empty faces, the
// New-dungeon save flow, and the live duplicate-name guard.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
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
// both resolve empty for these tests.
vi.mock('../../services/encounters/encountersService.js', () => ({
  loadEncounters: vi.fn(() => Promise.resolve({ encounters: [] })),
}));

const mapsServiceMock = {
  loadMaps: vi.fn(() => Promise.resolve({ maps: [] })),
  activateMap: vi.fn(() => Promise.resolve()),
};
vi.mock('../../services/maps/mapsService.js', () => ({
  loadMaps: (...args) => mapsServiceMock.loadMaps(...args),
  activateMap: (...args) => mapsServiceMock.activateMap(...args),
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
    mapsServiceMock.loadMaps.mockResolvedValue({ maps: [] });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders the empty state when there are no dungeons', () => {
    render(<Dungeons campaignName="test-campaign" />);
    expect(screen.getByText(/No dungeons yet/i)).toBeInTheDocument();
  });

  it('renders a row per dungeon with its name', () => {
    dungeonMockStore.items = [{ name: 'Undermountain', tags: 'underdark' }];
    render(<Dungeons campaignName="test-campaign" />);
    expect(screen.getByText('Undermountain')).toBeInTheDocument();
  });

  it('opens the New Dungeon modal and saves a typed name', async () => {
    render(<Dungeons campaignName="test-campaign" />);
    fireEvent.click(screen.getByRole('button', { name: /new dungeon/i }));

    const nameInput = await screen.findByPlaceholderText('Dungeon name');
    fireEvent.change(nameInput, { target: { value: 'Webster\'s Cave' } });

    const saveButton = screen.getByRole('button', { name: /save/i });
    expect(saveButton).not.toBeDisabled();
    fireEvent.click(saveButton);

    await waitFor(() => {
      expect(dungeonsServiceMock.saveDungeon).toHaveBeenCalledWith(
        'test-campaign',
        expect.objectContaining({ name: 'Webster\'s Cave' }),
        undefined,
      );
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

  it('keeps Save disabled while the name is blank', async () => {
    render(<Dungeons campaignName="test-campaign" />);
    fireEvent.click(screen.getByRole('button', { name: /new dungeon/i }));
    await screen.findByPlaceholderText('Dungeon name');
    expect(screen.getByRole('button', { name: /save/i })).toBeDisabled();
  });
});
