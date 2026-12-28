// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 15:24:16
/**
 * App-level contract for SSE runtime events and the character lifecycle.
 *
 * This file owns the two things no other App test exercises:
 *
 *  1. The SSE dispatch table (App.jsx → handleRuntimeEvent, captured from
 *     the mocked Subscriber): which event keys mutate what state.
 *     - `character-*` one test covers the whole update/create row: update
 *       replaces a roster entry by name and swaps the active sheet only when
 *       the updated character is active; create appends the new character to
 *       every client's roster (deduped by name so the creating tab's own
 *       refetch + SSE echo never doubles it — bug-character-create-no-live-
 *       mirror); delete (own describe, own roster) removes a roster entry
 *       by its underscore-sanitized file name AND, when the deleted
 *       character is the one open in the sheet, reassigns the active
 *       character to the next remaining one (or null when the roster
 *       empties) — mirroring the local-delete lane's fallback — while the
 *       API is never re-called.
 *     - `change-<campaign>-<key>` routes campaign keys (isCampaignKey) to
 *       the campaign store: SET on an object/scalar echo, key REMOVE on a
 *       null cleared-key echo (declared defaults win — never a raw null in
 *       the mirror), one notify('campaign') wake either way, never a ghost
 *       store named after the key, never a re-POST. The App side is
 *       KEY-NAME-AGNOSTIC — isCampaignKey(storeKey) decides the lane — so
 *       WHICH keys are campaign keys is owned by campaignKeys.*.test.js;
 *       the rows here pin the two structurally distinct echo shapes
 *       (object echo, scalar echo) plus one null cleared-key row. For
 *       character keys a non-null echo adopts via replaceRuntimeObject
 *       (full-bucket REPLACE; eviction semantics owned by
 *       useRuntimeState.replaceRuntimeObject.test.js).
 *     - Malformed events (null key, undefined data on a character key —
 *       corrupt noise that must NEVER ride the cleared-bucket lane) and
 *       the removed `pipeline-<campaign>-<key>` milestone lane (2026-11-18)
 *       are ignored — one parameterized test.
 *  2. Character CRUD through the App shell: wizard cancel-then-create
 *     lifecycle, edit-wizard mode + cancel-never-persists, and confirmed
 *     delete — asserted as observable UI outcomes (roster + active sheet),
 *     with campaignService stubbed at the network boundary.
 *
 * Deliberately NOT re-tested here:
 *  - campaign-select landing + sidebar sheet switching → App.sheet-deeplink
 *    .test.jsx (first roster entry opens) / App.sheet-swap-remount.test.jsx
 *  - zero-character wizard doctrine (presets AND plain campaigns — the
 *    select seam is name-blind, App.jsx runEnter) → App.no-auto-wizard.test.jsx;
 *    empty-state card wiring → App.empty-campaign-state.test.jsx
 *  - character-bucket null-echo / corrupt scalar noise self-heal →
 *    App.bucket-null-echo.test.jsx (real store, bystander/404 legs)
 *  - foreign-campaign change-key rejection → App.combat-summary-cache.test.jsx
 *  - combatSummary cache sync → App.combat-summary-cache.test.jsx
 *  - map-activate SSE auto-open → App.map-activate.test.jsx
 *  - Maps-click routing / back stack → App.map-navigation.test.jsx
 *  - waiting placeholder → App.map-unavailable.test.jsx
 *  - view/theme reset transitions → App.state-transitions.test.jsx
 *  - post-rollback carry-over → App.post-restore.test.jsx
 *  - wizard alert/refresh internals on failure → useCharacterWizard.test.js
 *  - edit-wizard seed-follows-click + close → App.campaign-switch-wizards.test.jsx
 *  - delete confirm dialog bytes / single-confirm doctrine →
 *    CharSummary-DeleteConfirm.test.jsx
 *  - delete filename recipe + hook-level roster/fallback state →
 *    useCharacterManagement.test.js / useCharacterManagement.delete-filename.test.js
 *  - HTTP semantics of campaignService → campaignService.test.js
 */
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import App from './App.jsx';

import { mockState } from './test/appTestState.js';
import { setRuntimeObject, replaceRuntimeObject, getStore, notify } from './hooks/runtime/useRuntimeState.js';
import * as campaignService from './services/campaign/campaignService.js';
import { loadMaps } from './services/maps/mapsService.js';

// Test access to the SSE handler wired into the (mocked) app-level Subscriber.
const subscriberMock = vi.hoisted(() => ({
  props: { handleEvent: null },
}));

// --- Core mocks (shared with other App test files) ---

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

// Network boundary for character CRUD. HTTP semantics are covered by
// campaignService.test.js; hook-level confirm/callback behavior by the
// hook tests. Here we only stub so App outcomes are deterministic.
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

// --- Component mocks ---

// Local CharSheet double: adds a level readout (beyond the shared mock) so
// SSE character-* updates to the ACTIVE character are observable — the rest
// of the surface matches the shared double so CRUD flows behave identically.
vi.mock('./components/char-sheet/CharSheet.jsx', async () => {
  const React = await import('react');
  return {
    default: function CharSheetDouble({ playerSummary, onDeleteCharacter, onEditCharacter }) {
      return React.createElement(
        'div',
        { 'data-testid': 'char-sheet' },
        React.createElement(
          'span',
          { 'data-testid': 'character-name' },
          playerSummary?.name || 'no character'
        ),
        React.createElement(
          'span',
          { 'data-testid': 'character-level' },
          String(playerSummary?.level ?? 'none')
        ),
        React.createElement(
          'button',
          // Mirrors the real CharSummary leaf (:626): named confirm at the
          // click point, dispatch only on accept (fix#36 queue — the hook no
          // longer confirms; 2026-10-28-P — the prompt names the character).
          { onClick: () => { if (window.confirm(`Delete character "${playerSummary?.name}"? This action is irreversible.`)) onDeleteCharacter?.(playerSummary?.name); } },
          'Delete Char'
        ),
        React.createElement('button', { onClick: () => onEditCharacter?.() }, 'Edit')
      );
    },
  };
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

const PARTY = [
  { name: 'Aragorn', level: 1 },
  { name: 'Legolas', level: 2 },
];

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
  await waitFor(() => {
    expect(screen.queryByTestId('campaign-selection')).not.toBeInTheDocument();
  });
  await flushEffects();
}

// Render the app and select test-campaign with the given roster.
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

// setRuntimeObject calls scoped to a store key (MapContextSync also writes
// '__campaign__'/'__map__' on mount — those are unrelated noise here).
function writesFor(storeKey) {
  return setRuntimeObject.mock.calls.filter((call) => call[0] === storeKey);
}

// --- Test suite ---

describe('App - Runtime Events & State Management', () => {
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
    window.confirm = vi.fn(() => true);
    window.prompt = vi.fn(() => 'New Campaign Name');

    Object.defineProperty(window, 'location', {
      value: { hostname: 'localhost', reload: vi.fn() },
      writable: true,
      configurable: true,
    });

    global.fetch = vi.fn(() => Promise.resolve(jsonResponse({})));

    // Re-arm service doubles (mockRejectedValueOnce etc. may be spent).
    campaignService.deleteCharacter.mockImplementation(async () => {});
    campaignService.createCharacter.mockImplementation(
      async (_campaign, characterData) => ({ character: characterData }),
    );
    campaignService.updateCharacter.mockImplementation(async () => {});
    getStore.mockImplementation(() => new Map());
    loadMaps.mockResolvedValue({ maps: [] });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('Character creation wizard', () => {
    it('cancels without creating, then creates on complete and refreshes the roster from the server', async () => {
      await renderInCampaign();

      // Cancel closes the wizard and touches nothing.
      fireEvent.click(screen.getByTestId('add-character-btn'));
      await waitFor(() => {
        expect(screen.getByTestId('character-wizard')).toBeInTheDocument();
      });

      fireEvent.click(screen.getByTestId('wizard-cancel-btn'));
      await waitFor(() => {
        expect(screen.queryByTestId('character-wizard')).not.toBeInTheDocument();
      });
      expect(campaignService.createCharacter).not.toHaveBeenCalled();
      expect(screen.getByTestId('char-btn-Aragorn')).toBeInTheDocument();
      expect(screen.getByTestId('char-btn-Legolas')).toBeInTheDocument();

      // Server-side truth for the roster refresh the create flow performs.
      const created = { name: 'New Character', level: 1 };
      global.fetch = vi.fn((url) => {
        if (url === '/api/campaigns/test-campaign') {
          return Promise.resolve(jsonResponse({ files: ['new-character.json'] }));
        }
        if (url.endsWith('/new-character.json')) {
          return Promise.resolve(jsonResponse(created));
        }
        return Promise.resolve(jsonResponse({}));
      });

      fireEvent.click(screen.getByTestId('add-character-btn'));
      await waitFor(() => {
        expect(screen.getByTestId('character-wizard')).toBeInTheDocument();
      });

      await act(async () => {
        fireEvent.click(screen.getByTestId('wizard-complete-btn'));
      });

      expect(campaignService.createCharacter).toHaveBeenCalledWith(
        'test-campaign',
        expect.objectContaining({ name: 'New Character' }),
      );
      expect(screen.queryByTestId('character-wizard')).not.toBeInTheDocument();
      await waitFor(() => {
        expect(screen.getByTestId('char-btn-New Character')).toBeInTheDocument();
        expect(screen.getByTestId('character-name')).toHaveTextContent('New Character');
      });
      expect(window.alert).not.toHaveBeenCalled();
    });

    it('keeps the wizard open and raises the in-app Save Failed dialog when creation fails', async () => {
      campaignService.createCharacter.mockRejectedValueOnce(new Error('server offline'));
      await renderInCampaign();

      fireEvent.click(screen.getByTestId('add-character-btn'));
      await waitFor(() => {
        expect(screen.getByTestId('character-wizard')).toBeInTheDocument();
      });

      await act(async () => {
        fireEvent.click(screen.getByTestId('wizard-complete-btn'));
      });

      // Item 7 native-dialog retirement: the failure rides App's wizardDialog
      // (DeleteConfirmModal 'Save Failed' face), never a native window.alert.
      const dialog = await screen.findByRole('dialog');
      expect(dialog).toHaveTextContent('Save Failed');
      expect(dialog).toHaveTextContent('server offline');
      expect(screen.getByTestId('character-wizard')).toBeInTheDocument();
      expect(screen.queryByTestId('char-btn-New Character')).not.toBeInTheDocument();
    });
  });

  describe('Edit wizard', () => {
    it('opens in editing mode seeded with the active character, and cancel returns to an untouched sheet', async () => {
      await renderInCampaign();

      fireEvent.click(screen.getByText('Edit'));
      await waitFor(() => {
        expect(screen.getByTestId('character-wizard')).toBeInTheDocument();
      });
      expect(screen.getByTestId('editing-mode')).toBeInTheDocument();
      expect(screen.getByTestId('editing-character')).toHaveTextContent('Aragorn');

      fireEvent.click(screen.getByTestId('wizard-cancel-btn'));
      await waitFor(() => {
        expect(screen.queryByTestId('character-wizard')).not.toBeInTheDocument();
      });
      expect(campaignService.updateCharacter).not.toHaveBeenCalled();
      expect(screen.getByTestId('character-name')).toHaveTextContent('Aragorn');
    });
  });

  describe('Character deletion', () => {
    it('deletes after confirmation, dropping the character from the roster onto the next one', async () => {
      await renderInCampaign();

      fireEvent.click(screen.getByText('Delete Char'));

      // The confirm-dialog bytes / single-confirm doctrine and the filename
      // recipe are owned elsewhere (CharSummary-DeleteConfirm.test.jsx,
      // useCharacterManagement.delete-filename.test.js) — asserting them here
      // would only re-read this file's own double. What is unique at the App
      // level: the wiring reaches the service with campaign + canonical
      // name, the roster UI reflects the delete, the active sheet falls
      // back to the next character, and success raises no alert.
      await waitFor(() => {
        expect(campaignService.deleteCharacter).toHaveBeenCalledWith('test-campaign', 'Aragorn.json');
      });
      await waitFor(() => {
        expect(screen.queryByTestId('char-btn-Aragorn')).not.toBeInTheDocument();
        expect(screen.getByTestId('character-name')).toHaveTextContent('Legolas');
      });
      expect(window.alert).not.toHaveBeenCalled();
    });

    it('alerts and keeps the roster intact when the delete request fails', async () => {
      // Single-warn doctrine pin: campaignService is mocked here, so the
      // service layer's own console.error never runs — assert directly that
      // the App wrapper logs NOTHING (its job is the alert only) while the
      // user-visible alert still fires (2026-10-28-P backlog).
      // Single-owner copy pin (c8acd5cba residual): the mock mirrors the
      // REAL service rejection shape — campaignService.js already throws
      // with the "Failed to delete character: " prefix — so the wrapper
      // must alert the message verbatim; re-prefixing here doubled it
      // ("Failed to delete character: Failed to delete character: Not Found").
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      campaignService.deleteCharacter.mockRejectedValueOnce(new Error('Failed to delete character: Not Found'));
      await renderInCampaign();

      fireEvent.click(screen.getByText('Delete Char'));

      await waitFor(() => {
        const alertText = window.alert.mock.calls[0][0];
        expect(alertText).toBe('Failed to delete character: Not Found');
        expect(alertText.match(/Failed to delete character:/g)).toHaveLength(1);
      });
      expect(consoleErrorSpy).not.toHaveBeenCalled();
      expect(screen.getByTestId('char-btn-Aragorn')).toBeInTheDocument();
      expect(screen.getByTestId('character-name')).toHaveTextContent('Aragorn');
    });
  });

  describe('SSE runtime events', () => {
    beforeEach(async () => {
      await renderInCampaign();
      // The select seam's campaign-store rescope (hydrateCampaignRuntimeData →
      // replaceRuntimeObject('campaign', snapshot), bug-campaign-store-ghost-keys)
      // lands during renderInCampaign's settle. These pins judge ONLY the
      // dispatched echoes below — start them from a clean spy slate.
      replaceRuntimeObject.mockClear();
    });

    it('character-update replaces a roster entry (swapping the active sheet only for the active character); character-create appends exactly one entry, deduped on re-echo', async () => {
      await dispatch({
        key: 'character-update-test-campaign-Aragorn.json',
        data: { name: 'Aragorn', level: 5 },
      });

      expect(screen.getByTestId('char-btn-Aragorn')).toBeInTheDocument();
      expect(screen.getByTestId('character-name')).toHaveTextContent('Aragorn');
      expect(screen.getByTestId('character-level')).toHaveTextContent('5');

      // Updating a NON-active character must leave the open sheet untouched.
      await dispatch({
        key: 'character-update-test-campaign-Legolas.json',
        data: { name: 'Legolas', level: 9 },
      });

      expect(screen.getByTestId('character-name')).toHaveTextContent('Aragorn');
      expect(screen.getByTestId('character-level')).toHaveTextContent('5');

      // bug-character-create-no-live-mirror: a create frame appends the new
      // character to every client's roster — passive tabs see new party
      // members live, no reload.
      await dispatch({
        key: 'character-create-test-campaign-stranger.json',
        data: { name: 'Stranger', level: 1 },
      });

      expect(screen.getByTestId('char-btn-Stranger')).toBeInTheDocument();
      expect(screen.getByTestId('char-btn-Aragorn')).toBeInTheDocument();
      expect(screen.getByTestId('char-btn-Legolas')).toBeInTheDocument();
      // The create echo must NOT hijack the open sheet on a passive tab.
      expect(screen.getByTestId('character-name')).toHaveTextContent('Aragorn');

      // Re-echo (e.g. the creating tab's refetch already listed the character)
      // must dedup by name — exactly one entry.
      await dispatch({
        key: 'character-create-test-campaign-stranger.json',
        data: { name: 'Stranger', level: 1 },
      });

      expect(screen.getAllByTestId('char-btn-Stranger')).toHaveLength(1);
    });

    // bug-changedata-key-removal-stale-on-mounted-tab: the server wildcard POST
    // stores every write as a REPLACE of the whole character bucket, so the echo
    // is complete server truth. Adoption must go through replaceRuntimeObject
    // (evicts keys absent from the payload, memory-only) — NOT the merging
    // setRuntimeObject, which let a deleted key (e.g. selectedAllies) keep
    // enforcing allegiance gates on a mounted tab until reload.
    it('adopts character-scoped change events via replace-object semantics, never a merge', async () => {
      const data = { hp: { current: 7, max: 12 } };

      await dispatch({ key: 'change-test-campaign-Aragorn', data });

      expect(replaceRuntimeObject).toHaveBeenCalledWith('Aragorn', data);
      expect(writesFor('Aragorn')).toHaveLength(0);
    });

    // The change-<campaign>-<key> adoption law. The App side is
    // KEY-NAME-AGNOSTIC — isCampaignKey(storeKey) decides the lane — so
    // WHICH keys are registered is owned by campaignKeys.*.test.js (the
    // historical mis-route fixes: victory stamp, OA markers, lastAttack,
    // the underscore-prefix automation lane — all pinned at the source).
    // What the App side must pin is the two structurally distinct echo
    // shapes and the no-ghost law: every row must SET the key in the
    // campaign store, wake its listeners, never touch or create a store
    // named after the key, and never route through the character-bucket
    // replace lane (memory-only skipSync law — an echo never re-POSTs).
    it.each([
      ['registered object echo', 'targetEffects', [{ target: 'Goblin', effect: 'bless' }]],
      ['scalar travel-message echo', 'travel-lastMessage', 'Party has arrived.'],
    ])('mirrors a %s into the campaign store, never a ghost character store', async (_label, key, data) => {
      const stores = new Map();
      getStore.mockImplementation((name) => {
        if (!stores.has(name)) stores.set(name, new Map());
        return stores.get(name);
      });

      await dispatch({ key: `change-test-campaign-${key}`, data });

      // Reader side: useRuntimeValue('campaign', <key>) now sees it, and the
      // store wake lands (banner/reaction/celebration consumers re-render).
      expect(stores.get('campaign').get(key)).toEqual(data);
      expect(notify).toHaveBeenCalledWith('campaign');
      // Ghost-store side: zero writes to, and no store created under, a name
      // equal to the key; never the character-bucket replace lane.
      expect(writesFor(key)).toHaveLength(0);
      expect(replaceRuntimeObject.mock.calls.some((call) => call[0] === key)).toBe(false);
      expect(stores.has(key)).toBe(false);
    });

    // Null cleared-key echoes (POST null / key DELETE both publish null from
    // campaigns-changedata.js) mirror as a key REMOVE, never a stored raw
    // null — declared defaults win and typed readers never crash
    // (bug-hex-arrival-null-echo-blank-screen: a stored null blank-screened
    // the SPA on travel arrival; resolved travel EventDialogs stayed open and
    // actionable on every other client when the echo was dropped). The App
    // side is KEY-NAME-AGNOSTIC, so one registered-key row pins the whole
    // lane — WHICH keys are registered is owned by campaignKeys.*.test.js,
    // and the consumer-side eviction lanes (victory-stamp clears, the
    // pendingOAs drain-to-evict, Admin clear-change-data sweeps, travel
    // arrival cleanup) are owned by their hook tests. Character-key null
    // bucket echoes are NOT re-pinned here — App.bucket-null-echo.test.jsx
    // owns that lane against the real store.
    it('removes a registered campaign key on a null cleared-key echo, never storing null', async () => {
      const key = 'lastCombatResult';
      const stores = new Map([['campaign', new Map([[key, { stamp: 1, rounds: 1 }]])]]);
      getStore.mockImplementation((name) => {
        if (!stores.has(name)) stores.set(name, new Map());
        return stores.get(name);
      });

      await dispatch({ key: `change-test-campaign-${key}`, data: null });

      // Removed, never stored as null (has() is true on a set(key, null)
      // regression) — declared defaults win for every consumer.
      expect(stores.get('campaign').has(key)).toBe(false);
      expect(notify).toHaveBeenCalledWith('campaign');
      expect(writesFor(key)).toHaveLength(0);
      // Never routed to the character-bucket REMOVE lane either.
      expect(replaceRuntimeObject.mock.calls.some((call) => call[0] === key)).toBe(false);
      expect(stores.has(key)).toBe(false);
    });

    // Malformed / removed-lane events are dropped without touching state: a
    // null key never reaches the dispatch table; undefined data on a
    // character key is corrupt noise that must NEVER ride the cleared-bucket
    // lane (handleChangeKeyEvent's strict `event.data === null` check — an
    // undefined payload is not an eviction); and the removed
    // `pipeline-<campaign>-<key>` milestone lane (2026-11-18) stays gone.
    // Corrupt SCALAR noise on character keys is owned by
    // App.bucket-null-echo.test.jsx (real store); foreign-campaign change
    // keys are pinned by App.combat-summary-cache.test.jsx.
    it.each([
      ['null key', { key: null, data: { hp: 1 } }],
      ['undefined data', { key: 'change-test-campaign-Aragorn', data: undefined }],
      ['own-campaign pipeline echo (milestone lane removed 2026-11-18)', { key: 'pipeline-test-campaign-damage:rolled', data: { total: 14, critical: false } }],
    ])('ignores runtime events with %s without crashing or touching state', async (_label, event) => {
      const campaignStore = new Map();
      getStore.mockImplementation(() => campaignStore);

      await dispatch(event);

      expect(writesFor('Aragorn')).toHaveLength(0);
      expect(replaceRuntimeObject).not.toHaveBeenCalled();
      expect(writesFor('damage:rolled')).toHaveLength(0);
      expect(campaignStore.size).toBe(0);
      expect(screen.getByTestId('char-sheet')).toBeInTheDocument();
      expect(screen.getByTestId('sidebar')).toBeInTheDocument();
    });
  });

  // Remote deletes (SSE echoes from another client) mirror the local-delete
  // lane: the roster entry goes, and when the deleted character is the one
  // open in the sheet the active character falls back to the next remaining
  // one (cloneDeep(remaining[0])) or null when the roster empties — no ghost
  // sheet of a deleted character (ghost-sheet backlog, 2026-10-28-P). The
  // API is never re-called here. Matches delete file names by the canonical
  // characterFileName() recipe ("Sir Basil" → Sir_Basil.json). Own describe:
  // renders its own rosters.
  describe('SSE character-delete events', () => {
    it('deleting the ACTIVE character reassigns the sheet to the next remaining one, removing the sidebar link without re-calling the API', async () => {
      // Landing auto-selects the first character, so Sir Basil is open.
      await renderInCampaign([{ name: 'Sir Basil', level: 4 }, { name: 'Legolas', level: 2 }]);
      expect(screen.getByTestId('character-name')).toHaveTextContent('Sir Basil');

      await dispatch({
        key: 'character-delete-other-folder-Sir_Basil.json',
        data: { file: 'Sir_Basil.json' },
      });

      expect(screen.queryByTestId('char-btn-Sir Basil')).not.toBeInTheDocument();
      expect(screen.getByTestId('char-btn-Legolas')).toBeInTheDocument();
      expect(screen.getByTestId('character-name')).toHaveTextContent('Legolas');
      expect(campaignService.deleteCharacter).not.toHaveBeenCalled();
    });

    it('deleting a NON-active character leaves the open sheet untouched', async () => {
      await renderInCampaign([{ name: 'Sir Basil', level: 4 }, { name: 'Legolas', level: 2 }]);

      await dispatch({
        key: 'character-delete-test-campaign-Legolas.json',
        data: { file: 'Legolas.json' },
      });

      expect(screen.queryByTestId('char-btn-Legolas')).not.toBeInTheDocument();
      expect(screen.getByTestId('char-btn-Sir Basil')).toBeInTheDocument();
      expect(screen.getByTestId('character-name')).toHaveTextContent('Sir Basil');
      expect(screen.getByTestId('character-level')).toHaveTextContent('4');
    });

    it('deleting the LAST character nulls the active one (sheet unmounts, no ghost)', async () => {
      await renderInCampaign([{ name: 'Sir Basil', level: 4 }]);
      expect(screen.getByTestId('char-sheet')).toBeInTheDocument();

      await dispatch({
        key: 'character-delete-test-campaign-Sir_Basil.json',
        data: { file: 'Sir_Basil.json' },
      });

      expect(screen.queryByTestId('char-btn-Sir Basil')).not.toBeInTheDocument();
      expect(screen.queryByTestId('char-sheet')).not.toBeInTheDocument();
    });
  });
});