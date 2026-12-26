// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
/**
 * App-level contract for the ZERO-CHARACTER FIRST-RUN doctrine (owner
 * decision 2026-11-23, improvement seeded-campaign-onboarding-asymmetry).
 *
 * Entering a fresh zero-character campaign NEVER auto-mounts the creation
 * wizard. Both seeded presets (qa-arena, qa-starter) and plain campaigns land
 * on their normal first-run view — the starter checklist and/or the
 * EmptyCampaignState card — and hero building stays an EXPLICIT click. The
 * removed seam was the offer-once auto-open in the select callback (and its
 * localStorage `character-wizard-offered:<campaign>` pref facade
 * `wizardOfferedStore.js`); no flag or dual-path remains.
 *
 * Pinned here (and ONLY here at App level):
 *  - first select of a zero-character preset (qa-arena) mounts NO wizard,
 *    writes NO `character-wizard-offered:*` key, and the explicit doors stay
 *    shut until pressed — parameterized over GM (localhost) and LAN-visitor
 *    origins: the auto-open law is origin-neutral, and since owner ruling
 *    2026-12-07 the create lane IS origin-neutral too (a player writes their
 *    own first character), so one code path serves both origins and the
 *    visitor case proves no origin branch resurrects an auto-open or a
 *    visitor-only face;
 *  - a SEEDED zero-character starter (qa-starter) also never auto-opens: its
 *    checklist mounts instead, and its "Build your heroes" step is the
 *    explicit wizard door.
 *
 * NOT re-pinned here (covered where it lives):
 *  - the card's own markup, seed-gated affordances, and the retired
 *    visitor-only "Ask the GM" hint (pinned ×3 there) —
 *    components/campaign-empty-state/EmptyCampaignState.test.jsx;
 *  - card button opens the wizard / card yields while mounted, and the
 *    dismissed-checklist epoch-remount lane — App.empty-campaign-state.test.jsx;
 *  - zero-character no-auto-open for a PLAIN campaign —
 *    App.runtime-events.test.jsx; sidebar add-character -> wizard cancel /
 *    create lifecycle and switch-teardown — App.runtime-events.test.jsx and
 *    App.campaign-switch-wizards.test.jsx.
 *
 * Harness mirrors App.empty-campaign-state.test.jsx (shared mock doubles,
 * starter-seed lane mocked at the service boundary). localStorage is NOT
 * auto-cleared by src/test/setup.js, so each test clears it up front to
 * simulate a clean browser profile.
 */
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import App from './App.jsx';

import { mockState } from './test/appTestState.js';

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

vi.mock('./services/campaign/campaignService.js', () => ({
  getCharacterFolders: vi.fn(async () => []),
  getCharacterFiles: vi.fn(async () => []),
  loadCharacters: vi.fn(async () => []),
  deleteCharacter: vi.fn(async () => {}),
  createCharacter: vi.fn(async (_campaign, characterData) => ({ character: characterData })),
  updateCharacter: vi.fn(async () => {}),
}));

// Starter-seed lane: ONE boundary drives both the empty-state card's
// checklist affordance and the real FirstSessionChecklist panel.
vi.mock('./services/campaign/starterSeedService.js', () => ({
  loadStarterSeed: vi.fn(async () => null),
  saveStarterSeed: vi.fn(async () => ({})),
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

// --- Helpers ---

const SEED = {
  seed: 42,
  entities: {
    settlement: 'Thornhollow',
    dungeonTitle: 'Crypt of X',
    quests: ['Starter — Into the Ruins'],
    encounters: ['Dungeon Wave 1'],
  },
};

function jsonResponse(body) {
  return { ok: true, json: () => Promise.resolve(body) };
}

async function flushEffects() {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

async function selectCampaign() {
  await waitFor(() => {
    expect(screen.getByTestId('campaign-selection')).toBeInTheDocument();
  });
  await act(async () => {
    fireEvent.click(screen.getByTestId('select-campaign-btn'));
  });
  await flushEffects();
}

// The doctrine net: NEITHER the mocked wizard (testid) NOR the real wizard
// markup (its root classes all contain "wizard") may ever be on the page.
function expectNoWizard() {
  expect(screen.queryByTestId('character-wizard')).not.toBeInTheDocument();
  expect(document.querySelectorAll('[class*=wizard]').length).toBe(0);
}

function offeredKeys() {
  return Object.keys(localStorage).filter((k) => k.startsWith('character-wizard-offered'));
}

// --- Test suite ---

describe('App - zero-character entry never auto-opens the wizard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear(); // clean browser profile per test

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

    mockState.characters = [];
    window.alert = vi.fn();
    window.confirm = vi.fn(() => true);

    // Default GM origin; the parameterized arena case overrides it per case.
    Object.defineProperty(window, 'location', {
      value: { hostname: 'localhost', reload: vi.fn() },
      writable: true,
      configurable: true,
    });

    global.fetch = vi.fn(() => Promise.resolve(jsonResponse({})));
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each([
    ['GM (localhost)', 'localhost'],
    ['LAN visitor (192.168.0.44)', '192.168.0.44'],
  ])(
    'a fresh zero-character ARENA select from %s mounts NO wizard, burns no key, and hero building stays an explicit press',
    async (_label, hostname) => {
      // The auto-open law is origin-neutral: nobody, GM or player, ever gets
      // an unrequested wizard. Creation itself is a player lane (owner ruling
      // 2026-12-07), so the visitor's blank stage carries the SAME add door
      // the GM has — it just stays shut until someone presses it.
      Object.defineProperty(window, 'location', {
        value: { hostname, reload: vi.fn() },
        writable: true,
        configurable: true,
      });
      mockState.campaignName = 'qa-arena';
      render(<App />);
      await selectCampaign();

      // The normal first-run view settles and owns the stage: the card's
      // explicit add door is present…
      await waitFor(() => {
        expect(screen.getByRole('button', { name: /Add your first character/ })).toBeInTheDocument();
      });
      // …and even once the stage is fully up, NO wizard, NO sheet, and the
      // removed pref facade wrote nothing anywhere.
      expectNoWizard();
      expect(screen.queryByTestId('char-sheet')).not.toBeInTheDocument();
      expect(offeredKeys()).toHaveLength(0);

      // Hero building stays an EXPLICIT click: the sidebar lane opens the
      // SAME wizard from that first-run view.
      fireEvent.click(screen.getByTestId('add-character-btn'));
      await waitFor(() => {
        expect(screen.getByTestId('character-wizard')).toBeInTheDocument();
      });
    },
  );

  it('a fresh zero-character STARTER select shows the checklist, not a wizard', async () => {
    const { loadStarterSeed } = await import('./services/campaign/starterSeedService.js');
    loadStarterSeed.mockResolvedValue(SEED);
    mockState.campaignName = 'qa-starter';
    render(<App />);
    await selectCampaign();

    // The checklist lands on the stage (unchanged preset behavior)…
    await waitFor(() => {
      expect(screen.getByText('First session — Thornhollow')).toBeInTheDocument();
    });
    // …and even once it is up, NO wizard and NO offer key.
    expectNoWizard();
    expect(offeredKeys()).toHaveLength(0);

    // Its GM-only Build-heroes step is the explicit wizard door.
    const buildHeroes = screen.getByRole('button', { name: /Build your heroes/ });
    fireEvent.click(buildHeroes);
    await waitFor(() => {
      expect(screen.getByTestId('character-wizard')).toBeInTheDocument();
    });
  });
});
