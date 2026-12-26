// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
/**
 * App-level pins for the hidden multi-file JSON import input that lives in
 * App.jsx's `.app` shell (the character sheet's "Upload" button drives it
 * through `inputRef` from useCharacterManagement).
 *
 * Origin: 2026-11-03 QA backlog — the input was the FIRST `input` in the app
 * DOM with no accessible name, so naive `input.first()`-style probes hit an
 * invisible element. The fix was the aria-label; DOM ordering was
 * deliberately left alone and is NOT pinned here (ordering carries no
 * behavior — label-based locators work wherever the input sits).
 *
 * Pinned contracts:
 *  - the input resolves by accessible name and stays a hidden, multiple,
 *    type=file input,
 *  - the SAME DOM node survives App re-renders (regression pin: the retired
 *    key={Date.now()} remounted it on every render, so a pick made against
 *    a detached node — SSE ticks are routine while the OS chooser is open —
 *    could be silently dropped; improve run BR 2026-12-07),
 *  - the sheet's Upload button actually reaches this input (prop + ref
 *    wiring) — the integration seam the hook-level tests stub out.
 *
 * Upload BEHAVIOR (parsing, persistence, dialogs, error paths) is covered in
 * hooks/management/useCharacterManagement.test.js — not re-tested here.
 */
import { render, screen, fireEvent, waitFor, act, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import App from './App.jsx';

import { mockState, dataLoaderMocks } from './test/appTestState.js';
import { loadMaps } from './services/maps/mapsService.js';
import { loadCombatSummary } from './services/encounters/combatData.js';

// --- Core mocks (shared with the other App test files) ---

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

// Shared mutable container so the hoisted vi.mock can read the
// current app data shape without capturing a stale reference.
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

// Stub the SSE subscriber so tests never open a real EventSource.
vi.mock('./components/common/Subscriber.jsx', () => ({
  default: function MockSubscriber() { return null; },
}));

// --- Helpers (mirrored from App.state-transitions.test.jsx) ---

const UPLOAD_INPUT_LABEL = 'Upload character JSON files (multiple allowed)';

function setLocalhost(hostname) {
  Object.defineProperty(window, 'location', {
    value: { hostname, reload: vi.fn() },
    writable: true,
    configurable: true,
  });
}

function setupDataLoaderMocks() {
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
}

async function flushEffects() {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

// Click through the campaign selection screen into the app shell.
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

describe('App hidden import input (aria-label pin)', () => {
  beforeEach(() => {
    vi.clearAllMocks();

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
    mockState.characters = [{ name: 'Aragorn', level: 1 }];

    window.alert = vi.fn();
    window.confirm = vi.fn(() => true);

    setLocalhost('localhost');
    global.fetch = vi.fn(() =>
      Promise.resolve({ ok: true, json: () => Promise.resolve({}) }),
    );

    loadMaps.mockResolvedValue({ maps: [] });
    loadCombatSummary.mockResolvedValue(null);

    localStorage.clear();
    setupDataLoaderMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    setLocalhost('localhost');
    localStorage.clear();
    document.title = '';
  });

  it('exposes the hidden multi-file import input by accessible name', async () => {
    render(<App />);
    await selectCampaign();

    // The 2026-11-03 QA fix: locators resolve the input by its accessible
    // name instead of landing on an unnamed invisible element. The input
    // only exists in the app shell's return, so resolving it also proves
    // the shell mounted. It stays a hidden, multiple, type=file input.
    const input = screen.getByLabelText(UPLOAD_INPUT_LABEL);
    expect(input).toHaveAttribute('type', 'file');
    expect(input).toHaveAttribute('multiple');
    expect(input).toHaveAttribute('hidden');
  });

  // Stable-node pin (improve run BR 2026-12-07): the retired key={Date.now()}
  // remounted this input on EVERY App render, so a pick made against the
  // detached node (SSE ticks are routine while the OS chooser is open) could
  // be silently dropped. A remount detaches the old node, so the query below
  // answers with a different reference — the spy's distinct timestamps make
  // the pre-fix failure mode deterministic instead of same-millisecond-flaky.
  it('keeps the SAME upload input node across App re-renders', async () => {
    const { rerender } = render(<App />);
    await selectCampaign();

    const input = screen.getByLabelText(UPLOAD_INPUT_LABEL);

    let stamp = 1_000_000;
    const nowSpy = vi.spyOn(Date, 'now').mockImplementation(() => (stamp += 1000));
    await act(async () => {
      rerender(<App />);
    });
    nowSpy.mockRestore();

    expect(screen.getByLabelText(UPLOAD_INPUT_LABEL)).toBe(input);
  });

  // The seam the hook-level tests stub out: useCharacterManagement.test.js
  // proves handleUploadClick calls inputRef.current.click() against a FAKE
  // ref. This proves the REAL wiring — the sheet's Upload button prop and
  // the input's ref — so the button can never silently die while both
  // endpoint tests still pass.
  it('opens the hidden import input when the sheet Upload button is clicked', async () => {
    render(<App />);
    await selectCampaign();

    const input = screen.getByLabelText(UPLOAD_INPUT_LABEL);
    const clickSpy = vi.spyOn(input, 'click');

    fireEvent.click(
      within(screen.getByTestId('char-sheet')).getByRole('button', { name: 'Upload' }),
    );

    expect(clickSpy).toHaveBeenCalledTimes(1);
  });
});
