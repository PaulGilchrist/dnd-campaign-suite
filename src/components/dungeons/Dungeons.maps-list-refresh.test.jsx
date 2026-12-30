// Frame → refresh contract for the weave-overview maps lane (backlog
// 2026-12-30, Dungeons maps snapshot): the maps lane was a load-once snapshot
// keyed on [campaignName], so a remote map-lane change — a maps-list frame
// from create/delete/rename/activate, above all the map PUT lane's
// delta-gated dungeonId stamp — stayed invisible in the MOUNTED view until a
// full page reload. The view now consumes the shared maps-list SSE lane and
// re-fetches (the HexMap.jsx mapsListVersion idiom: the maps-lane frames
// carry minimal rows — no type/dungeonId — so signal+refresh is the
// established maps-lane idiom, NOT frame-row adoption). Pins: mount fires
// exactly ONE loadMaps (no double-fetch); one frame → exactly one refetch and
// the OPEN editor's Linked Maps section converges live (no editor-close skip —
// the maps lane is read-only input, a draft can never be squashed); frames for
// another campaign or another lane never touch the maps lane. Mirrors the
// CampaignBuilder.sse-narrowed-refresh.test.jsx capture pattern + the
// Dungeons.test.jsx mock-store pattern.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import Dungeons from './Dungeons.jsx';

// Shared SSE capture: Dungeons mounts <Subscriber>, which subscribes through
// sseClient — the mock captures the fan-out handler so a test fires a real
// maps-list frame at the mounted view (one shared connection, never
// new EventSource — the same lane the fix rides).
let capturedHandler = null;
vi.mock('../../services/ui/sseClient.js', () => ({
  subscribeToSSE: (_campaignName, handler) => {
    capturedHandler = handler;
    return () => { capturedHandler = null; };
  },
}));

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

vi.mock('../../services/encounters/encountersService.js', () => ({
  loadEncounters: vi.fn(() => Promise.resolve({ encounters: [] })),
}));

// The maps lane: every loadMaps resolves the NEXT queued fixture (mount load,
// then each frame-triggered refresh). The call count is the no-loop / no-
// storm witness.
const mapsServiceMock = { loadMaps: vi.fn(), loadMapData: vi.fn() };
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

const UNDERMOUNTAIN = { name: 'Undermountain', description: '', rooms: [] };

// The list-GET projection the server folds (dungeonId rides the row; the
// PUT-lane frame carries the same shape — maps.dungeon-link-broadcast.test.js).
const linkedRow = {
  name: 'Battle Arena',
  fileName: 'battle-arena.json',
  slug: 'battle-arena',
  type: 'indoor',
  description: '',
  dungeonId: 'Undermountain',
  isActive: false,
};

// Queue of loadMaps resolutions; each call shifts the next (the last repeats
// so an un-stubbed extra refetch still resolves).
let mapsFixtures = [];
const queueMaps = (...fixtures) => { mapsFixtures = fixtures; };

const renderView = () => render(<Dungeons campaignName="test-campaign" />);

const openUndermountainEditor = async () => {
  fireEvent.click(screen.getByRole('button', { name: 'Edit dungeon: Undermountain' }));
  await screen.findByText('Linked Maps');
};

describe('Dungeons weave-overview maps lane — maps-list SSE refresh', () => {
  beforeEach(() => {
    capturedHandler = null;
    dungeonMockStore.items = [UNDERMOUNTAIN];
    dungeonMockStore.loadItems.mockReset();
    dungeonMockStore.updateItems.mockReset();
    Object.values(dungeonsServiceMock).forEach((fn) => fn.mockReset());
    mapsServiceMock.loadMaps.mockReset();
    mapsServiceMock.loadMapData.mockReset();
    mapsServiceMock.loadMapData.mockResolvedValue({ name: 'battle-arena', pois: [] });
    queueMaps({ maps: [] });
    mapsServiceMock.loadMaps.mockImplementation(() => Promise.resolve(
      mapsFixtures.length > 1 ? mapsFixtures.shift() : mapsFixtures[0]
    ));
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('mount fires exactly ONE loadMaps (no double-fetch)', async () => {
    renderView();
    await waitFor(() => expect(mapsServiceMock.loadMaps).toHaveBeenCalledTimes(1));
  });

  it('a maps-list frame re-fetches the lane and the OPEN editor converges live — one refetch per frame', async () => {
    queueMaps({ maps: [] }, { maps: [linkedRow] });
    renderView();
    await openUndermountainEditor();
    // Baseline: the mounted editor honestly shows nothing linked yet.
    expect(screen.getByText('No maps linked yet.')).toBeInTheDocument();
    expect(mapsServiceMock.loadMaps).toHaveBeenCalledTimes(1);

    // Another tab (or the map lane) stamps the dungeonId link — the server
    // publishes the delta-gated maps-list frame; the mounted view refreshes
    // WITHOUT any reload, view switch, or editor close.
    capturedHandler({
      key: 'maps-list-test-campaign',
      data: { action: 'updated', id: 'battle-arena', row: linkedRow },
    });

    await waitFor(() => {
      expect(screen.getByTestId('dungeon-linked-map-battle-arena')).toBeInTheDocument();
    });
    expect(screen.getByText('Battle Arena')).toBeInTheDocument();
    // Exactly ONE frame-triggered refetch — no loop, no double-fetch storm.
    expect(mapsServiceMock.loadMaps).toHaveBeenCalledTimes(2);
  });

  it('a second frame refreshes again (frames compose, the lane stays live)', async () => {
    queueMaps({ maps: [] }, { maps: [linkedRow] }, { maps: [] });
    renderView();
    await openUndermountainEditor();

    capturedHandler({ key: 'maps-list-test-campaign', data: { action: 'updated', id: 'battle-arena', row: linkedRow } });
    await waitFor(() => expect(screen.getByTestId('dungeon-linked-map-battle-arena')).toBeInTheDocument());

    // The unbind frame (row without the link) retires it the same way.
    capturedHandler({ key: 'maps-list-test-campaign', data: { action: 'updated', id: 'battle-arena' } });
    await waitFor(() => expect(screen.queryByTestId('dungeon-linked-map-battle-arena')).toBeNull());
    expect(mapsServiceMock.loadMaps).toHaveBeenCalledTimes(3);
  });

  it('frames for another campaign, another lane, or malformed events never re-fetch the maps lane', async () => {
    renderView();
    await waitFor(() => expect(mapsServiceMock.loadMaps).toHaveBeenCalledTimes(1));

    capturedHandler({ key: 'maps-list-other-campaign', data: { action: 'created' } });
    capturedHandler({ key: 'dungeons-list-test-campaign', data: { action: 'created', id: 'X', row: { name: 'X' } } });
    capturedHandler(undefined);
    capturedHandler({});
    // The dungeons-list frame still rides its own lane (merge, not refetch).
    await waitFor(() => expect(dungeonMockStore.updateItems).toHaveBeenCalledTimes(1));
    expect(mapsServiceMock.loadMaps).toHaveBeenCalledTimes(1);
  });
});