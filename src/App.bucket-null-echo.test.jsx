// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
/**
 * Regression: bug-character-bucket-delete-echo-never-self-heals.
 *
 * The wildcard change-data DELETE route (server/routes/campaigns-changedata.js)
 * evicts a whole character bucket and publishes an UNCONDITIONAL null
 * `change-<campaign>-<key>` echo whose own comment promises "stale local copies
 * on other tabs self-heal". handleChangeKeyEvent used to mirror null echoes
 * only for isCampaignKey storeKeys — a CHARACTER-key null echo was silently
 * dropped, so every mounted tab kept phantom badges/rows (e.g. the GM Screen
 * `ElderPaladin — Poisoned` In-Play line) until a full page reload.
 *
 * Rides the App.runtime-events.test.jsx harness with the REAL runtime-state
 * module (importActual), so eviction is proven through the production
 * echo-adoption lane (applyStoreUpdate → replaceRuntimeObject), not a double:
 *  - bucket eviction: however the local bucket was primed — another client's
 *    full-bucket POST echo or this tab's own write (both converge on the same
 *    null-echo branch, so one leg pins both) — the null DELETE echo evicts
 *    every local key and wakes the store listeners (declared defaults win)
 *    without ever re-POSTing (memory-only skipSync law);
 *  - echo-maintained serverBucketPresence: an adopted object echo arms the
 *    scoped-PATCH merge lane; the null echo flips the bucket to known-absent,
 *    so the next commit skips the doomed probe and goes straight to the
 *    creation POST (benign-404-noise law, 2026-12-06);
 *  - missing-key DELETE (404 leg still publishes null): an inert remove — no
 *    crash, nothing stored, no notify;
 *  - never a stored null in a character bucket (hex-arrival-null-echo crash
 *    precedent); non-null scalar character echoes stay dropped as corrupt
 *    noise against the real store.
 *
 * The campaign-key null-echo REMOVE lane (key REMOVE + notify) is pinned —
 * stronger, parameterized over every key family — in App.runtime-events.test.jsx;
 * not duplicated here.
 */
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import App from './App.jsx';

import { mockState } from './test/appTestState.js';
import {
  clearRuntimeState,
  getStore,
  getRuntimeValue,
  hasRuntimeValue,
  replaceRuntimeObject,
  setRuntimeValue,
  addStorageChangeListener,
  listeners,
} from './hooks/runtime/useRuntimeState.js';
import * as campaignService from './services/campaign/campaignService.js';
import { loadMaps } from './services/maps/mapsService.js';

// Test access to the SSE handler wired into the (mocked) app-level Subscriber.
const subscriberMock = vi.hoisted(() => ({
  props: { handleEvent: null },
}));

// --- Core mocks (harness parity with App.runtime-events.test.jsx) ---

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

// useRuntimeState stays REAL (importActual): the eviction must be proven on the
// production store + echo-adoption lane, not a double.
vi.mock('./hooks/runtime/useRuntimeState.js', async () => {
  const actual = await vi.importActual('./hooks/runtime/useRuntimeState.js');
  return { ...actual };
});

// Network boundary for character CRUD (HTTP semantics owned elsewhere).
vi.mock('./services/campaign/campaignService.js', () => ({
  getCharacterFolders: vi.fn(async () => []),
  getCharacterFiles: vi.fn(async () => []),
  loadCharacters: vi.fn(async () => []),
  deleteCharacter: vi.fn(async () => {}),
  createCharacter: vi.fn(async (_campaign, characterData) => ({ character: characterData })),
  updateCharacter: vi.fn(async () => {}),
}));

// Shared mutable container so the hoisted vi.mock can read the
// current app data shape without capturing a stale reference.
const _appDataRef = { value: null };

vi.mock('./hooks/runtime/useAppData.js', () => ({
  default: vi.fn(() => _appDataRef.value),
}));

// --- Component mocks (shared doubles) ---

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

// Subscriber double that captures the handler so tests can push SSE events
// through the exact dispatch table the real SSE connection feeds.
vi.mock('./components/common/Subscriber.jsx', () => ({
  default: ({ handleEvent }) => {
    subscriberMock.props.handleEvent = handleEvent;
    return null;
  },
}));

// --- Helpers ---

const PARTY = [{ name: 'ElderPaladin', level: 1 }];

function jsonResponse(body) {
  return { ok: true, json: () => Promise.resolve(body) };
}

async function flushEffects() {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

async function settle() {
  for (let i = 0; i < 5; i++) await flushEffects();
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
  await settle();
}

async function renderInCampaign(characters = PARTY) {
  mockState.characters = characters;
  render(<App />);
  await selectCampaign();
}

// Push an SSE event through the captured App handler.
function dispatch(event) {
  return act(async () => {
    subscriberMock.props.handleEvent(event);
    await flushEffects();
  });
}

// --- Test suite ---

describe('App — character-bucket cleared-key (null) echo self-heal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    subscriberMock.props.handleEvent = null;
    clearRuntimeState('ElderPaladin');
    clearRuntimeState('GhostChar');
    clearRuntimeState('campaign');
    listeners.clear();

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
    window.confirm = vi.fn(() => true);

    Object.defineProperty(window, 'location', {
      value: { hostname: 'localhost', reload: vi.fn() },
      writable: true,
      configurable: true,
    });

    global.fetch = vi.fn(() => Promise.resolve(jsonResponse({})));

    campaignService.updateCharacter.mockImplementation(async () => {});
    loadMaps.mockResolvedValue({ maps: [] });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('bystander tab: the null DELETE echo evicts a bucket primed by a POST echo and wakes consumers without re-POSTing', async () => {
    await renderInCampaign();

    // Another client's POST echo primes the local bucket (full-snapshot adopt).
    await dispatch({
      key: 'change-test-campaign-ElderPaladin',
      data: { activeConditions: ['Poisoned'], currentHitPoints: 224 },
    });
    expect(getRuntimeValue('ElderPaladin', 'activeConditions')).toEqual(['Poisoned']);

    const woke = vi.fn();
    addStorageChangeListener('ElderPaladin', woke);
    const fetchesBefore = global.fetch.mock.calls.length;

    // The DELETE echo (server evicted the key, publishes unconditional null).
    await dispatch({ key: 'change-test-campaign-ElderPaladin', data: null });

    // Whole bucket gone — declared defaults win, never a stored null.
    expect(hasRuntimeValue('ElderPaladin', 'activeConditions')).toBe(false);
    expect(hasRuntimeValue('ElderPaladin', 'currentHitPoints')).toBe(false);
    expect(getRuntimeValue('ElderPaladin', 'activeConditions')).toBeNull();
    expect([...getStore('ElderPaladin').keys()]).toHaveLength(0);
    // Mounted consumers are woken (the GM Screen In-Play row re-renders away).
    expect(woke).toHaveBeenCalled();
    // Memory-only skipSync law: adopting an echo never re-POSTs.
    expect(global.fetch.mock.calls.length).toBe(fetchesBefore);
  });

  it('echo maintenance keeps the write lane honest: object echo → PATCH merge; null echo → next commit skips the probe (creation POST)', async () => {
    // Benign-404-noise improve (2026-12-06): handleChangeKeyEvent maintains the
    // serverBucketPresence tri-state off every character-key echo, so a bucket
    // the server evicted (DELETE null echo) never costs this tab another
    // doomed PATCH probe, and an adopted object echo keeps the merge lane.
    await renderInCampaign();

    await dispatch({
      key: 'change-test-campaign-ElderPaladin',
      data: { currentHitPoints: 224 },
    });
    global.fetch.mockClear();
    setRuntimeValue('ElderPaladin', 'gold', 30, 'test-campaign');
    expect(global.fetch.mock.calls.map(([url, init]) => [url, init?.method])).toEqual([
      ['/api/campaigns/test-campaign/ElderPaladin', 'PATCH'],
    ]);

    // Server-side eviction echo → the next commit goes straight to creation.
    await dispatch({ key: 'change-test-campaign-ElderPaladin', data: null });
    global.fetch.mockClear();
    setRuntimeValue('ElderPaladin', 'gold', 40, 'test-campaign');
    expect(global.fetch.mock.calls.map(([url, init]) => [url, init?.method])).toEqual([
      ['/api/campaigns/test-campaign/ElderPaladin', 'POST'],
    ]);
  });

  it('missing-key DELETE (404 leg, echo still fires) is an inert remove — no crash, nothing stored', async () => {
    await renderInCampaign();

    const woke = vi.fn();
    addStorageChangeListener('GhostChar', woke);

    await dispatch({ key: 'change-test-campaign-GhostChar', data: null });

    expect(getStore('GhostChar').size).toBe(0);
    expect(hasRuntimeValue('GhostChar', 'activeConditions')).toBe(false);
    // An empty bucket is an empty snapshot replace: zero notify on no change.
    expect(woke).not.toHaveBeenCalled();
    // And the app shell survived the echo.
    expect(screen.getByTestId('char-sheet')).toBeInTheDocument();
  });

  it('non-null scalar echo on a character key stays corrupt noise — bucket survives untouched', async () => {
    await renderInCampaign();

    replaceRuntimeObject('ElderPaladin', { activeConditions: ['Poisoned'] });

    await dispatch({ key: 'change-test-campaign-ElderPaladin', data: 'corrupt' });

    expect(getRuntimeValue('ElderPaladin', 'activeConditions')).toEqual(['Poisoned']);
  });
});
