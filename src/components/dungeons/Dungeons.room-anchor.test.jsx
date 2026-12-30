// Room-anchor faces (backlog 2026-12-29, dungeons-lane first descent) —
// mirrors the Dungeons.test.jsx mock pattern (useEntityManagement store +
// service mocks + PreviewToggle textarea stub). Pins BOTH faces of the
// improvement:
//   Face 1 — the anchor option LABEL shows the linked map's DISPLAY NAME (the
//     Linked Maps section's resolution: the list row's `name`, which the
//     server folds from displayName with a slug fallback), while the
//     committed anchor VALUE stays the map SLUG (doc.name) for resolution.
//   Face 2 — a dangling anchor (its POI deleted) is visibly marked on the
//     row (identity + resolves-to-nothing + kept-until-changed), the select
//     still honestly offers only "No anchor" for the dead pair (never an
//     invented option), and an unrelated save keeps the mapName/poiId bytes
//     (they survive until the anchor is explicitly changed). The hint also
//     stays hidden while the option set is still loading — unknown is not
//     dead.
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

const encountersServiceMock = {
  loadEncounters: vi.fn(),
};
vi.mock('../../services/encounters/encountersService.js', () => ({
  loadEncounters: (...args) => encountersServiceMock.loadEncounters(...args),
}));

// Both map lanes the anchor builder rides: the list rows (display-name
// source — the row `name` is what the Linked Maps section renders) and the
// per-slug documents (the POI source + the committed slug value).
const mapsServiceMock = {
  loadMaps: vi.fn(),
  loadMapData: vi.fn(),
};
vi.mock('../../services/maps/mapsService.js', () => ({
  loadMaps: (...args) => mapsServiceMock.loadMaps(...args),
  loadMapData: (...args) => mapsServiceMock.loadMapData(...args),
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

// The linked indoor map the anchor options load from: display name
// "QA Anchor Lab Map", slug "qa-anchor-lab-map", one live marker. The doc
// carries `name` = the SLUG (the create lane's kebab stamp) — the value the
// anchor must commit — while the LIST row carries the display name.
const LINKED_MAP_ROW = {
  name: 'QA Anchor Lab Map',
  slug: 'qa-anchor-lab-map',
  type: 'indoor',
  dungeonId: 'QA Anchor Lab',
};
const LINKED_MAP_DOC = {
  name: 'qa-anchor-lab-map',
  displayName: 'QA Anchor Lab Map',
  pois: [{ id: 'poi-live', type: 'landmark', label: 'Probe Door', visible: true, gridX: 3, gridY: 4 }],
};

// A dungeon with ONE room; the anchor variant seeds a map+marker pair the
// doc's POI list does NOT carry (poi-dead — the dangling shape).
const dungeonWithRoom = (anchor = {}) => ({
  name: 'QA Anchor Lab',
  description: '',
  rooms: [{ id: 'room-1', name: 'Guard Room', description: 'Sentries at a barred door.', ...anchor }],
});

describe('Dungeons room anchors', () => {
  beforeEach(() => {
    dungeonMockStore.items = [];
    dungeonMockStore.loading = false;
    dungeonMockStore.loadItems.mockReset();
    dungeonMockStore.deleteItem.mockReset();
    Object.values(dungeonsServiceMock).forEach((fn) => fn.mockReset());
    dungeonsServiceMock.saveDungeon.mockResolvedValue({ success: true });
    encountersServiceMock.loadEncounters.mockReset();
    encountersServiceMock.loadEncounters.mockResolvedValue({ encounters: [] });
    mapsServiceMock.loadMaps.mockReset();
    mapsServiceMock.loadMaps.mockResolvedValue({ maps: [LINKED_MAP_ROW] });
    mapsServiceMock.loadMapData.mockReset();
    mapsServiceMock.loadMapData.mockResolvedValue(LINKED_MAP_DOC);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // ── Face 1: display-name label, slug value ───────────────────────────────

  it('labels the anchor option with the map DISPLAY NAME (Linked Maps parity) and commits the SLUG', async () => {
    dungeonMockStore.items = [dungeonWithRoom()];
    render(<Dungeons campaignName="test-campaign" />);
    fireEvent.click(screen.getByRole('button', { name: 'Edit dungeon: QA Anchor Lab' }));

    // The option LABEL is the display name — the same bytes the Linked Maps
    // section of the same modal renders — never the raw slug.
    const option = await screen.findByRole('option', { name: 'QA Anchor Lab Map / Probe Door' });
    expect(option).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'qa-anchor-lab-map / Probe Door' })).not.toBeInTheDocument();
    expect(screen.getByText('QA Anchor Lab Map')).toBeInTheDocument();

    // The committed VALUE stays the slug: selecting the option arms
    // mapName=slug + poiId, and the save payload carries the slug byte-for-byte.
    const select = screen.getByTestId('dungeon-room-anchor-0');
    expect(option.value).toBe('qa-anchor-lab-map::poi-live');
    fireEvent.change(select, { target: { value: 'qa-anchor-lab-map::poi-live' } });
    // A live anchor is never dangling — no hint on the row.
    expect(screen.queryByTestId('dungeon-room-anchor-dangling-0')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /save/i }));
    await waitFor(() => {
      expect(dungeonsServiceMock.saveDungeon).toHaveBeenCalledWith(
        'test-campaign',
        expect.objectContaining({
          rooms: [expect.objectContaining({ name: 'Guard Room', mapName: 'qa-anchor-lab-map', poiId: 'poi-live' })],
        }),
        'QA Anchor Lab',
      );
    });
  });

  it('falls back to the slug-based label for a linked map WITHOUT a display name', async () => {
    // The server list route folds displayName with a slug fallback, so a map
    // without a displayName carries name=slug on the row — the Linked Maps
    // section renders the slug, and the anchor label must be consistent.
    mapsServiceMock.loadMaps.mockResolvedValue({
      maps: [{ name: 'qa-plain-map', slug: 'qa-plain-map', type: 'indoor', dungeonId: 'QA Anchor Lab' }],
    });
    mapsServiceMock.loadMapData.mockResolvedValue({
      name: 'qa-plain-map',
      pois: [{ id: 'poi-p', type: 'landmark', label: 'Plain Door', visible: true, gridX: 2, gridY: 2 }],
    });
    dungeonMockStore.items = [dungeonWithRoom()];
    render(<Dungeons campaignName="test-campaign" />);
    fireEvent.click(screen.getByRole('button', { name: 'Edit dungeon: QA Anchor Lab' }));

    const option = await screen.findByRole('option', { name: 'qa-plain-map / Plain Door' });
    expect(option.value).toBe('qa-plain-map::poi-p');
    expect(screen.getByText('qa-plain-map')).toBeInTheDocument();
  });

  // ── Face 2: the dangling anchor (branch a — visible row hint) ────────────

  it('marks a dangling anchor on the row, offers only "No anchor", and keeps the bytes through an unrelated save', async () => {
    // The room anchors to poi-dead — a POI the map no longer carries.
    dungeonMockStore.items = [dungeonWithRoom({ mapName: 'qa-anchor-lab-map', poiId: 'poi-dead' })];
    render(<Dungeons campaignName="test-campaign" />);
    fireEvent.click(screen.getByRole('button', { name: 'Edit dungeon: QA Anchor Lab' }));

    // The row visibly marks the anchor as dangling: identity + that it
    // resolves to nothing + kept until the anchor is explicitly changed.
    const hint = await screen.findByTestId('dungeon-room-anchor-dangling-0');
    expect(hint).toHaveTextContent('qa-anchor-lab-map');
    expect(hint).toHaveTextContent('poi-dead');
    expect(hint).toHaveTextContent(/doesn't resolve/);
    expect(hint).toHaveTextContent(/Kept until you change the anchor/);

    // The honest face is preserved: the select offers ONLY "No anchor" plus
    // the live markers — never an invented option for the dead POI.
    const select = screen.getByTestId('dungeon-room-anchor-0');
    const options = within(select).getAllByRole('option');
    expect(options.map((o) => o.value)).toEqual(['', 'qa-anchor-lab-map::poi-live']);
    expect(select.value).toBe('');

    // An UNRELATED save (description only) must not silently clear the dead
    // anchor bytes — they ride the save untouched.
    fireEvent.change(screen.getByTestId('preview-toggle-dungeon-description'), {
      target: { value: 'Edited unrelatedly.' },
    });
    fireEvent.click(screen.getByRole('button', { name: /save/i }));
    await waitFor(() => {
      expect(dungeonsServiceMock.saveDungeon).toHaveBeenCalledWith(
        'test-campaign',
        expect.objectContaining({
          description: 'Edited unrelatedly.',
          rooms: [expect.objectContaining({ name: 'Guard Room', mapName: 'qa-anchor-lab-map', poiId: 'poi-dead' })],
        }),
        'QA Anchor Lab',
      );
    });
  });

  it('claims nothing dangling while the anchor option set is still loading (unknown is not dead)', async () => {
    let resolveDocs;
    mapsServiceMock.loadMapData.mockImplementation(() => new Promise((resolve) => {
      resolveDocs = resolve;
    }));
    dungeonMockStore.items = [dungeonWithRoom({ mapName: 'qa-anchor-lab-map', poiId: 'poi-dead' })];
    render(<Dungeons campaignName="test-campaign" />);
    fireEvent.click(screen.getByRole('button', { name: 'Edit dungeon: QA Anchor Lab' }));

    // The maps lane settles and the document load is in flight: the option
    // set is UNKNOWN — no hint yet, even though the anchor is not offered.
    await waitFor(() => expect(mapsServiceMock.loadMapData).toHaveBeenCalled());
    expect(screen.queryByTestId('dungeon-room-anchor-dangling-0')).not.toBeInTheDocument();

    // Once the set is DEFINITIVE (the dead pair absent), the hint appears.
    resolveDocs(LINKED_MAP_DOC);
    await screen.findByTestId('dungeon-room-anchor-dangling-0');
  });

  it('an explicit re-anchor replaces the dead pair and clears the hint', async () => {
    dungeonMockStore.items = [dungeonWithRoom({ mapName: 'qa-anchor-lab-map', poiId: 'poi-dead' })];
    render(<Dungeons campaignName="test-campaign" />);
    fireEvent.click(screen.getByRole('button', { name: 'Edit dungeon: QA Anchor Lab' }));
    await screen.findByTestId('dungeon-room-anchor-dangling-0');

    fireEvent.change(screen.getByTestId('dungeon-room-anchor-0'), {
      target: { value: 'qa-anchor-lab-map::poi-live' },
    });
    expect(screen.queryByTestId('dungeon-room-anchor-dangling-0')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /save/i }));
    await waitFor(() => {
      expect(dungeonsServiceMock.saveDungeon).toHaveBeenCalledWith(
        'test-campaign',
        expect.objectContaining({
          rooms: [expect.objectContaining({ mapName: 'qa-anchor-lab-map', poiId: 'poi-live' })],
        }),
        'QA Anchor Lab',
      );
    });
  });

  it('an explicit change to "No anchor" removes the dead anchor bytes (all-or-nothing)', async () => {
    dungeonMockStore.items = [dungeonWithRoom({ mapName: 'qa-anchor-lab-map', poiId: 'poi-dead' })];
    render(<Dungeons campaignName="test-campaign" />);
    fireEvent.click(screen.getByRole('button', { name: 'Edit dungeon: QA Anchor Lab' }));
    await screen.findByTestId('dungeon-room-anchor-dangling-0');

    fireEvent.change(screen.getByTestId('dungeon-room-anchor-0'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: /save/i }));
    await waitFor(() => expect(dungeonsServiceMock.saveDungeon).toHaveBeenCalled());
    const [, savedDungeon] = dungeonsServiceMock.saveDungeon.mock.calls[0];
    expect(savedDungeon.rooms[0]).not.toHaveProperty('mapName');
    expect(savedDungeon.rooms[0]).not.toHaveProperty('poiId');
  });
});