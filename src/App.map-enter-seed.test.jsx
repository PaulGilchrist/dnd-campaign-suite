// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-06
/**
 * App-level contract for the active-map authority (owner ruling 2026-12-06,
 * run BI): the change-data '__map__' pointer is CANONICAL for "the table's
 * map" — the fog/overlay/POI lanes all read it and MapContextSync force-stamps
 * it on every GM OPEN — while the server list 'isActive' flag moves only on
 * PUT …/activate. Pre-fix, the enter seed and the mount lane followed
 * isActive alone, so a visitor fresh-entering a campaign whose GM had merely
 * OPENED board B (with board A still isActive) mounted the board no table
 * lane tracked, and the "View the new map" advisory could never fire (mount
 * self-matched the isActive seed).
 *
 * Pinning seams:
 *  - enter seed precedence: the armed map context (surfaced via MockInitiative's
 *    init-map-name testid) comes from the ENTER SNAPSHOT's '__map__', not from
 *    the isActive flag (the store mirror is mocked null, so only the snapshot
 *    read can produce the B seed — zero-extra-GET law: the read joins the
 *    enter seam's single change-data GET);
 *  - both fallback legs: '__map__' absent → isActive; '__map__' naming a map
 *    the campaign's list does not carry → isActive (no crash, no blank board);
 *  - mount precedence: the Map-click / Check-Again mount lane follows the live
 *    SSE-mirrored '__map__' store over isActive, and a pointer naming a
 *    missing map falls back to the isActive board instead of blanking.
 *
 * Advisory + never-hijack lanes: App.map-deactivated-advisory.test.jsx;
 * self-heal: App.map-self-heal.test.jsx; navigation: App.map-navigation.test.jsx.
 */
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import App from './App.jsx';

import { mockState, dataLoaderMocks } from './test/appTestState.js';
import { loadMaps } from './services/maps/mapsService.js';
import { getRuntimeValue } from './hooks/runtime/useRuntimeState.js';

// Test access to the SSE handler wired into the (mocked) app-level Subscriber
const subscriberMock = vi.hoisted(() => ({
  props: { handleEvent: null },
}));

// --- Core mocks (mirrors App.map-self-heal.test.jsx) ---

vi.mock('./services/ui/dataLoader.js', async () => {
  const { dataLoaderMocks } = await import('./test/appTestState.js');
  return dataLoaderMocks;
});

vi.mock('./services/ui/utils.js', () => ({
  default: { getName: vi.fn((name) => name || '') },
}));

vi.mock('file-saver', () => ({ saveAs: vi.fn() }));

vi.mock('./services/maps/mapsService.js', () => ({
  loadMaps: vi.fn(),
}));

vi.mock('./services/ui/storage.js', () => ({
  __esModule: true,
  default: {
    get: vi.fn(() => Promise.resolve(null)),
    set: vi.fn(() => Promise.resolve()),
  },
}));

vi.mock('./services/encounters/combatData.js', async () => ({
  loadCombatSummary: vi.fn(() => Promise.resolve(null)),
  setCombatSummaryCache: vi.fn(),
  getCombatSummary: vi.fn(() => null),
}));

vi.mock('./hooks/runtime/useRuntimeState.js', () => ({
  useRuntimeValue: vi.fn(() => null),
  setRuntimeObject: vi.fn(),
  replaceRuntimeObject: vi.fn(),
  evictCharacterStores: vi.fn(),
  seedTrackedResources: vi.fn(),
  getStore: vi.fn(() => new Map()),
  notify: vi.fn(),
  getRuntimeValue: vi.fn(() => null),
  setRuntimeValue: vi.fn(),
  markCharBucketServerPresence: vi.fn(),
  markEntryBucketCensus: vi.fn(),
}));

const _appDataRef = { value: null };

vi.mock('./hooks/runtime/useAppData.js', () => ({
  default: vi.fn(() => _appDataRef.value),
}));

// --- Component mocks ---

vi.mock('./components/char-sheet/CharSheet.jsx', async () => {
  const { MockCharSheet } = await import('./test/mockComponents.jsx');
  return { default: MockCharSheet };
});
vi.mock('./components/initiative/Initiative.jsx', async () => {
  const { MockInitiative } = await import('./test/mockComponents.jsx');
  return { default: MockInitiative };
});
vi.mock('./components/campaign-selection/CampaignSelection.jsx', async () => {
  const { MockCampaignSelection } = await import('./test/mockComponents.jsx');
  return { default: MockCampaignSelection };
});
vi.mock('./components/character-creation/CharacterCreationWizard.jsx', async () => {
  const { MockWizard } = await import('./test/mockComponents.jsx');
  return { default: MockWizard };
});
vi.mock('./components/sidebar/Sidebar.jsx', async () => {
  const { MockSidebar } = await import('./test/mockComponents.jsx');
  return { default: MockSidebar };
});
vi.mock('./components/maps-manager/MapsManager.jsx', async () => {
  const { MockMapsManager } = await import('./test/mockComponents.jsx');
  return { default: MockMapsManager };
});
vi.mock('./components/map/Map.jsx', async () => {
  const { MockMap } = await import('./test/mockComponents.jsx');
  return { default: MockMap };
});
vi.mock('./components/encounter/EncounterBuilder.jsx', async () => {
  const { MockEncounterBuilder } = await import('./test/mockComponents.jsx');
  return { default: MockEncounterBuilder };
});
vi.mock('./components/notes/Notes.jsx', async () => {
  const { MockNotes } = await import('./test/mockComponents.jsx');
  return { default: MockNotes };
});
vi.mock('./components/quests/Quests.jsx', async () => {
  const { MockQuests } = await import('./test/mockComponents.jsx');
  return { default: MockQuests };
});
vi.mock('./components/npcs/NPCs.jsx', async () => {
  const { MockNPCs } = await import('./test/mockComponents.jsx');
  return { default: MockNPCs };
});
vi.mock('./components/factions/Factions.jsx', async () => {
  const { MockFactions } = await import('./test/mockComponents.jsx');
  return { default: MockFactions };
});
vi.mock('./components/settlements/Settlements.jsx', async () => {
  const { MockSettlements } = await import('./test/mockComponents.jsx');
  return { default: MockSettlements };
});
vi.mock('./components/log/Log.jsx', async () => {
  const { MockLog } = await import('./test/mockComponents.jsx');
  return { default: MockLog };
});
vi.mock('./components/music/MusicPlayer.jsx', async () => {
  const { MockMusicPlayer } = await import('./test/mockComponents.jsx');
  return { default: MockMusicPlayer };
});
vi.mock('./components/campaign-admin/CampaignAdmin.jsx', async () => {
  const { MockCampaignAdmin } = await import('./test/mockComponents.jsx');
  return { default: MockCampaignAdmin };
});

vi.mock('./components/common/Subscriber.jsx', () => ({
  default: ({ handleEvent }) => {
    subscriberMock.props.handleEvent = handleEvent;
    return null;
  },
}));

// --- Helpers ---

function setHostname(hostname) {
  Object.defineProperty(window, 'location', {
    value: { hostname, reload: vi.fn() },
    writable: true,
    configurable: true,
  });
}

async function flushEffects() {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

// The enter seam's ONE change-data GET rides global.fetch; every other fetch
// (MapContextSync stamps, misc probes) answers a plain `{}`.
function stubFetchChangeDataSnapshot(snapshot) {
  global.fetch = vi.fn((url) => {
    if (String(url).includes('/change-data')) {
      return Promise.resolve({ ok: true, json: () => Promise.resolve(snapshot) });
    }
    return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
  });
}

async function selectCampaign() {
  await waitFor(() => {
    expect(screen.getByTestId('campaign-selection')).toBeInTheDocument();
  });
  await act(async () => {
    fireEvent.click(screen.getByTestId('select-campaign-btn'));
  });
  await waitFor(() => {
    expect(screen.queryByTestId('campaign-selection')).not.toBeInTheDocument();
  });
  await flushEffects();
}

// The board list every test shares: board A is the isActive one, board B was
// merely OPENED by the GM (the '__map__' pointer's map, activate untouched).
const BOARDS = [
  { fileName: 'board-a.json', name: 'Board A', isActive: true },
  { fileName: 'board-b.json', name: 'Board B', isActive: false },
];

// Fresh ENTER as a network visitor into the campaign whose enter snapshot
// carries `snapshot` (null ⇒ the GET answers `{}` — no '__map__' at all).
async function enterAsVisitor(snapshot) {
  loadMaps.mockResolvedValue({ maps: BOARDS });
  stubFetchChangeDataSnapshot(snapshot ?? {});
  mockState.characters = [{ name: 'Aragorn', level: 1 }];
  setHostname('example.com');
  render(<App />);
  await selectCampaign();
}

// The armed roller-lane map context (Initiative receives activeMapName).
async function expectSeededContext(mapName) {
  fireEvent.click(screen.getByTestId('initiative-btn'));
  await waitFor(() => {
    expect(screen.getByTestId('init-map-name').textContent).toBe(mapName);
  });
}

// The visitor lands on the board the table lanes follow with zero hints.
async function expectMounted(mapName) {
  fireEvent.click(screen.getByTestId('maps-btn'));
  await waitFor(() => {
    expect(screen.getByTestId('map-name').textContent).toBe(mapName);
  });
  expect(screen.getByTestId('map-is-active').textContent).toBe('true');
  expect(screen.queryByTestId('map-view-new-btn')).not.toBeInTheDocument();
}

// --- Test suite ---

describe('App - enter seed + mount follow the canonical __map__ pointer', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    subscriberMock.props.handleEvent = null;

    _appDataRef.value = {
      abilityScores: [{ full_name: 'Strength' }],
      classes: [{ name: 'Fighter' }],
      classes2024: [{ name: 'Fighter 2024' }],
      equipment: [{ name: 'Longsword' }],
      magicItems: [{ name: 'Wand' }],
      magicItems2024: [{ name: 'Wand 2024' }],
      monsters: [],
      races: [{ name: 'Human' }],
      races2024: [{ name: 'Human 2024' }],
      spells: [{ name: 'Fireball' }],
      spells2024: [{ name: 'Fireball 2024' }],
      isLoading: false,
    };

    mockState.campaignName = 'test-campaign';
    mockState.characters = [];
    window.alert = vi.fn();

    setHostname('localhost');

    // vi.clearAllMocks does NOT reset implementations — re-arm defaults.
    loadMaps.mockResolvedValue({ maps: [] });
    getRuntimeValue.mockImplementation(() => null);

    dataLoaderMocks.loadAbilityScores.mockResolvedValue([{ full_name: 'Strength' }]);
    dataLoaderMocks.loadClassData.mockImplementation((v) =>
      Promise.resolve(v === '2024' ? [{ name: 'Fighter 2024' }] : [{ name: 'Fighter' }]),
    );
    dataLoaderMocks.loadEquipment.mockResolvedValue([{ name: 'Longsword' }]);
    dataLoaderMocks.loadMagicItems.mockImplementation((v) =>
      Promise.resolve(v === '2024' ? [{ name: 'Wand 2024' }] : [{ name: 'Wand' }]),
    );
    dataLoaderMocks.loadRaceData.mockImplementation((v) =>
      Promise.resolve(v === '2024' ? [{ name: 'Human 2024' }] : [{ name: 'Human' }]),
    );
    dataLoaderMocks.loadSpells.mockImplementation((v) =>
      Promise.resolve(v === '2024' ? [{ name: 'Fireball 2024' }] : [{ name: 'Fireball' }]),
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
    setHostname('localhost');
  });

  it('enter seed: snapshot __map__ beats the isActive flag (GM open-only scenario)', async () => {
    // isActive names board A; the enter snapshot's __map__ names board B.
    await enterAsVisitor({ __map__: { activeMapName: 'board-b' } });
    // The armed context follows the snapshot, not the isActive list flag —
    // the store mirror is mocked null, so ONLY the snapshot read seeds B.
    await expectSeededContext('board-b');
    expect(window.alert).not.toHaveBeenCalled();
  });

  it('mount: the live SSE-mirrored __map__ wins over the isActive list flag', async () => {
    await enterAsVisitor({ __map__: { activeMapName: 'board-b' } });
    getRuntimeValue.mockImplementation((entity, key) =>
      entity === '__map__' && key === 'activeMapName' ? 'board-b' : null,
    );
    // The Map click mounts board B — the board the fog/overlay/POI lanes
    // follow — with no advisory (the mount is already the table's map).
    await expectMounted('board-b');
  });

  it('fallback leg 1: no __map__ in the snapshot (and no live mirror) seeds + mounts the isActive map', async () => {
    await enterAsVisitor(null);
    await expectSeededContext('board-a');
    await expectMounted('board-a');
  });

  it('fallback leg 2: __map__ naming a map the campaign does not carry falls back to isActive, no crash', async () => {
    await enterAsVisitor({ __map__: { activeMapName: 'ghost-map' } });
    await expectSeededContext('board-a');
    // The live mirror carries the same stale pointer — the mount lane must
    // still land on a REAL board (never a blank one), via the isActive fallback.
    getRuntimeValue.mockImplementation((entity, key) =>
      entity === '__map__' && key === 'activeMapName' ? 'ghost-map' : null,
    );
    await expectMounted('board-a');
    expect(window.alert).not.toHaveBeenCalled();
  });

  it('pointer with a .json suffix resolves to the same board (slug normalization)', async () => {
    await enterAsVisitor({ __map__: { activeMapName: 'board-b.json' } });
    await expectSeededContext('board-b');
  });
});
