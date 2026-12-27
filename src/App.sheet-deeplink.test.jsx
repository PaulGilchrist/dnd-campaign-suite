// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 20:01:07
// App-level wiring tests for the sheet deep link (backlog
// sheet-deeplink-precedence 2026-12-09).
//
// A fresh navigation to `/character/<Y>?campaign=test-campaign` must render
// Y's sheet with ZERO clicks (previously the enter seam always seeded the
// first roster entry, so a shared "open THIS sheet" link opened the wrong
// sheet under the right address). A plain load keeps the restore posture, and
// a deep link to an off-roster name falls back honestly.
//
// Unit-level behavior is covered elsewhere and deliberately NOT re-tested:
// - services/ui/sheetDeepLink.test.js        → URL parsing
// - hooks/ui/useSheetDeepLink.test.js        → one-shot consumption/retirement
import { render, screen, waitFor, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import App from './App.jsx';

import { mockState } from './test/appTestState.js';

// --- Core mocks (mirrors App.post-restore.test.jsx) ---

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

// --- Heavy child components replaced with test doubles ---

vi.mock('./components/char-sheet/CharSheet.jsx', async () => {
  const { MockCharSheet } = await import('./test/mockComponents.jsx');
  return { default: MockCharSheet };
});
vi.mock('./components/initiative/Initiative.jsx', async () => {
  const { MockInitiative } = await import('./test/mockComponents.jsx');
  return { default: MockInitiative };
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

// CampaignSelection double (mirrors App.post-restore.test.jsx): auto-selects
// without a click when App passes autoSelectCampaign, and still offers a
// manual select button so the plain-load restore flow can be exercised.
vi.mock('./components/campaign-selection/CampaignSelection.jsx', async () => {
  const React = await import('react');
  const { mockState } = await import('./test/appTestState.js');
  return {
    default: function MockAutoSelectCampaigns({ onCampaignSelect, autoSelectCampaign }) {
      React.useEffect(() => {
        if (autoSelectCampaign) {
          onCampaignSelect(autoSelectCampaign, mockState.characters);
        }
      }, [autoSelectCampaign, onCampaignSelect]);
      return (
        <div data-testid="campaign-selection">
          <button
            data-testid="select-campaign-btn"
            onClick={() => onCampaignSelect(mockState.campaignName, mockState.characters)}
          >
            Select Campaign
          </button>
        </div>
      );
    },
  };
});

vi.mock('./components/common/Subscriber.jsx', () => ({
  default: function MockSubscriber() { return null; },
}));

// --- Helpers ---

function stubLocation(pathname, search) {
  Object.defineProperty(window, 'location', {
    value: { hostname: 'localhost', reload: vi.fn(), pathname, search },
    writable: true,
    configurable: true,
  });
}

// Roster order matters: the FIRST entry is the session-restore default the
// deep link must beat.
const ROSTER = [
  { name: 'Aragorn', level: 1 },
  { name: 'Legolas', level: 1 },
];

describe('App - sheet deep link precedence', () => {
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
    mockState.characters = ROSTER.map(char => ({ ...char }));

    sessionStorage.clear();
    global.fetch = vi.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve({}) }));
    document.title = '';
  });

  it('fresh /character/<Y>?campaign= boot renders Y\'s sheet with zero clicks and titles it', async () => {
    stubLocation('/character/Legolas', '?campaign=test-campaign');

    render(<App />);

    await waitFor(() => {
      expect(screen.getByTestId('char-sheet')).toBeInTheDocument();
    });
    expect(screen.getByTestId('character-name')).toHaveTextContent('Legolas');
    expect(screen.getByTestId('sidebar-campaign')).toHaveTextContent('test-campaign');
    await waitFor(() => {
      expect(document.title).toBe('test-campaign — Legolas');
    });
    // The picker never dwells — the URL campaign was auto-entered.
    expect(screen.queryByTestId('campaign-selection')).not.toBeInTheDocument();
  });

  it('a plain load (no /character path) keeps the restore posture: manual select opens the FIRST roster entry', async () => {
    stubLocation('/', '');

    render(<App />);

    await waitFor(() => {
      expect(screen.getByTestId('campaign-selection')).toBeInTheDocument();
    });

    await act(async () => {
      fireEvent.click(screen.getByTestId('select-campaign-btn'));
    });

    await waitFor(() => {
      expect(screen.getByTestId('char-sheet')).toBeInTheDocument();
    });
    expect(screen.getByTestId('character-name')).toHaveTextContent('Aragorn');
  });

  it('a deep link to an OFF-ROSTER name falls back to the restore target without crashing', async () => {
    stubLocation('/character/NobodyHero', '?campaign=test-campaign');

    render(<App />);

    await waitFor(() => {
      expect(screen.getByTestId('char-sheet')).toBeInTheDocument();
    });
    expect(screen.getByTestId('character-name')).toHaveTextContent('Aragorn');
    expect(screen.getByTestId('sidebar-campaign')).toHaveTextContent('test-campaign');
    // The tab title is written by App's post-commit effect (App.jsx
    // document.title effect) AFTER the sheet commit, so it can lag the
    // char-sheet render by a flush — waitFor it (same idiom as the first
    // test), never a bare expect (batch #453 boundary flake).
    await waitFor(() => {
      expect(document.title).toBe('test-campaign — Aragorn');
    });
  });

  it('the deep link is one-shot: roster clicks work and a picker visit never re-fires the auto-select', async () => {
    stubLocation('/character/Legolas', '?campaign=test-campaign');

    render(<App />);

    await waitFor(() => {
      expect(screen.getByTestId('character-name')).toHaveTextContent('Legolas');
    });

    // Adjacent behavior: a roster click still swaps the sheet.
    await act(async () => {
      fireEvent.click(screen.getByTestId('char-btn-Aragorn'));
    });
    expect(screen.getByTestId('character-name')).toHaveTextContent('Aragorn');

    // Back to the picker: the address bar still carries the deep link, but
    // the auto-select was retired at the first entry — the picker must STAY
    // open (a re-fire would silently re-enter the campaign).
    await act(async () => {
      fireEvent.click(screen.getByTestId('back-to-campaigns-btn'));
    });
    await waitFor(() => {
      expect(screen.getByTestId('campaign-selection')).toBeInTheDocument();
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.getByTestId('campaign-selection')).toBeInTheDocument();
  });
});
