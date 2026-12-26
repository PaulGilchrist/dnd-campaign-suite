// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
/**
 * Contract tests for src/test/mockComponents.jsx.
 *
 * The 26 App.*.test.jsx suites replace real components with these mocks via
 * vi.mock(), then drive the app by clicking mock testids and reading
 * rendered text. These tests pin the consumer-observable contract at the
 * mock level so a mock edit fails HERE — locally and with a clear name —
 * instead of surfacing as a confusing navigation failure inside an app
 * suite:
 *   - every root testid is rendered without crashing, even when App omits
 *     every prop (the mount table is the plain outlets' entire contract)
 *   - every callback behind a button a consumer clicks fires with the exact
 *     payload consumers depend on, and fires ONLY its own callback (wiring
 *     isolation), exactly once. The full wiring tables are pinned even where
 *     no current consumer clicks every row — a miswire is a latent trap for
 *     the next suite, and each row is a distinct handler, not a duplicate.
 *   - content (labels, echo text) is pinned ONLY where a consuming suite
 *     asserts the exact string, plus the mock's own branching logic; echo
 *     testids no consumer reads are not pinned.
 *
 * Deliberately NOT pinned here:
 *   - defensive click-safety for optional handlers App.jsx ALWAYS passes
 *     (char-sheet, campaign-selection, wizard, sidebar char/admin,
 *     maps-manager, map POI). The one conditional prop is Map's
 *     onViewNewMap — its iff-render IS consumed and pinned below.
 *   - rendered strings no consumer asserts (e.g. most MOCK_VIEW_LABELS
 *     entries, the GM/player Maps-button label, the char-button active
 *     class — the real component's class is covered by Sidebar.test.jsx).
 *
 * These tests describe the MOCKS, not production components — green here
 * makes no claim about real component behaviour. Subscriber event feeders
 * and SavePromptModal triggers are deliberately NOT hosted here: each lane
 * mocks Subscriber inline.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import {
  MockCharSheet,
  MockInitiative,
  MockCampaignSelection,
  MockWizard,
  MockSidebar,
  MockMapsManager,
  MockMap,
  MockEncounterBuilder,
  MockNotes,
  MockQuests,
  MockNPCs,
  MockSettlements,
  MockLog,
  MockFactions,
  MockMusicPlayer,
  MockCampaignAdmin,
  musicPlayerLifecycle,
} from './mockComponents';
import { mockState } from './appTestState.js';

// Root testids each App.* suite queries to prove which view is mounted.
// Also proves no mock crashes when App renders it with zero props. The
// plain view outlets (Notes…Factions) render nothing else any consumer
// queries, so this table is their entire contract.
const ROOT_TESTIDS = [
  ['MockCharSheet', MockCharSheet, 'char-sheet'],
  ['MockInitiative', MockInitiative, 'initiative'],
  ['MockCampaignSelection', MockCampaignSelection, 'campaign-selection'],
  ['MockWizard', MockWizard, 'character-wizard'],
  ['MockSidebar', MockSidebar, 'sidebar'],
  ['MockMapsManager', MockMapsManager, 'maps-manager'],
  ['MockMap', MockMap, 'map-view'],
  ['MockEncounterBuilder', MockEncounterBuilder, 'encounter-builder'],
  ['MockNotes', MockNotes, 'notes-view'],
  ['MockQuests', MockQuests, 'quests-view'],
  ['MockNPCs', MockNPCs, 'npcs-view'],
  ['MockSettlements', MockSettlements, 'settlements-view'],
  ['MockLog', MockLog, 'campaign-log-view'],
  ['MockFactions', MockFactions, 'factions-view'],
  ['MockMusicPlayer', MockMusicPlayer, 'music-player'],
  ['MockCampaignAdmin', MockCampaignAdmin, 'campaign-admin'],
];

describe('all mocks: mount contract', () => {
  it.each(ROOT_TESTIDS)(
    '%s renders its root testid without crashing when App omits every prop',
    (_name, Component, rootTestid) => {
      render(<Component />);
      expect(screen.getByTestId(rootTestid)).toBeInTheDocument();
    },
  );
});

describe('MockCharSheet', () => {
  it.each([
    ['with a summary', { name: 'TestChar' }, 'TestChar'],
    ['with no summary', undefined, 'no character'],
  ])('renders the character name from %s', (_label, playerSummary, expected) => {
    render(<MockCharSheet playerSummary={playerSummary} />);
    expect(screen.getByTestId('character-name')).toHaveTextContent(expected);
  });

  // App passes the character NAME (not the whole summary) to the delete
  // flow; App.sheet-swap-remount asserts the DELETE request names the
  // freshly mounted character, so this payload is consumer-observed.
  it('fires onDeleteCharacter with the character name', () => {
    const onDelete = vi.fn();
    render(<MockCharSheet playerSummary={{ name: 'TestChar' }} onDeleteCharacter={onDelete} />);
    fireEvent.click(screen.getByTitle('Delete Character'));
    expect(onDelete).toHaveBeenCalledWith('TestChar');
  });

  // No testid — App.campaign-switch-wizards and App.runtime-events click it
  // by visible label, so the label text is part of the contract.
  it('Edit button fires onEditCharacter exactly once', () => {
    const cb = vi.fn();
    render(<MockCharSheet onEditCharacter={cb} />);
    fireEvent.click(screen.getByText('Edit'));
    expect(cb).toHaveBeenCalledTimes(1);
  });
});

// App.map-activate and App.map-enter-seed read init-map-name to prove the
// active map name reaches the Initiative view.
describe('MockInitiative', () => {
  it('renders the mapName seam, empty when App omits it', () => {
    const { rerender } = render(<MockInitiative campaignName="t" characters={[]} />);
    expect(screen.getByTestId('init-map-name')).toBeEmptyDOMElement();
    rerender(<MockInitiative campaignName="t" characters={[]} mapName="dungeon-1" />);
    expect(screen.getByTestId('init-map-name')).toHaveTextContent('dungeon-1');
  });
});

describe('MockCampaignSelection', () => {
  // mockState is shared mutable state that consuming suites mutate freely;
  // never leak edits past this file's suites.
  const saved = { campaignName: mockState.campaignName, characters: mockState.characters };
  afterEach(() => {
    mockState.campaignName = saved.campaignName;
    mockState.characters = saved.characters;
  });

  // The mock reads mockState at CLICK time, not render time. Consuming
  // suites (e.g. App.state-transitions' zero-character re-select) set
  // mockState after render and before clicking — if the mock ever
  // snapshots at render, every suite breaks at once.
  it('fires onCampaignSelect with mockState read live at click time', () => {
    const onSelect = vi.fn();
    render(<MockCampaignSelection onCampaignSelect={onSelect} />);
    mockState.campaignName = 'late-campaign';
    mockState.characters = [{ name: 'Late' }];
    fireEvent.click(screen.getByTestId('select-campaign-btn'));
    expect(onSelect).toHaveBeenCalledWith('late-campaign', [{ name: 'Late' }]);
  });
});

describe('MockWizard', () => {
  // App.runtime-events creates a character through this fixed payload and
  // then expects campaignService.createCharacter + a
  // "char-btn-New Character" — the exact shape is the contract.
  it('complete fires onComplete with the fixed created-character payload', () => {
    const onComplete = vi.fn();
    render(<MockWizard onComplete={onComplete} />);
    fireEvent.click(screen.getByTestId('wizard-complete-btn'));
    expect(onComplete).toHaveBeenCalledWith({ name: 'New Character', level: 1 });
  });

  it('cancel fires onCancel exactly once', () => {
    const onCancel = vi.fn();
    render(<MockWizard onComplete={vi.fn()} onCancel={onCancel} />);
    fireEvent.click(screen.getByTestId('wizard-cancel-btn'));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  // Mixed matrix pins that each seam reads its OWN prop (a swap of
  // characterData/isEditing would otherwise pass single-prop tests).
  // App.runtime-events, App.level-up-celebration and
  // App.campaign-switch-wizards all query both testids.
  it.each([
    ['both set', { name: 'EditMe' }, true, 'EditMe', true],
    ['neither set', undefined, undefined, null, false],
    ['only characterData', { name: 'EditMe' }, false, 'EditMe', false],
    ['only isEditing', null, true, null, true],
  ])(
    'editing-character and editing-mode render independently (%s)',
    (_label, characterData, isEditing, expectedName, expectedMode) => {
      render(<MockWizard characterData={characterData} isEditing={isEditing} />);
      if (expectedName) {
        expect(screen.getByTestId('editing-character')).toHaveTextContent(expectedName);
      } else {
        expect(screen.queryByTestId('editing-character')).toBeNull();
      }
      if (expectedMode) {
        expect(screen.getByTestId('editing-mode')).toBeInTheDocument();
      } else {
        expect(screen.queryByTestId('editing-mode')).toBeNull();
      }
    },
  );
});

// testid → the prop App.jsx wires to it. One shared callback would let a
// miswired handler pass, so each test asserts its own handler fired and
// every other nav handler stayed quiet. The full 12-handler table is pinned
// even though no consumer currently clicks the encounter/factions/npcs/
// quests/settlements rows — wiring is the mock's core contract.
const SIDEBAR_NAV_BUTTONS = [
  ['back-to-campaigns-btn', 'onBackToCampaigns'],
  ['add-character-btn', 'onAddCharacter'],
  ['initiative-btn', 'onInitiativeClick'],
  ['maps-btn', 'onMapsClick'],
  ['notes-btn', 'onNotesClick'],
  ['encounter-btn', 'onEncounterClick'],
  ['factions-btn', 'onFactionsClick'],
  ['npcs-btn', 'onNPCsClick'],
  ['quests-btn', 'onQuestsClick'],
  ['settlements-btn', 'onSettlementsClick'],
  ['log-btn', 'onLogClick'],
  ['music-btn', 'onMusicClick'],
];

function allSidebarHandlers() {
  const handlers = {};
  SIDEBAR_NAV_BUTTONS.forEach(([, prop]) => {
    handlers[prop] = vi.fn();
  });
  return handlers;
}

describe('MockSidebar', () => {
  it('renders the campaign name App.state-transitions asserts', () => {
    render(<MockSidebar campaignName="my-campaign" />);
    expect(screen.getByTestId('sidebar-campaign')).toHaveTextContent('my-campaign');
  });

  // Only the labels consuming suites assert ('Initiative' —
  // App.state-transitions; 'Maps' — App.map-navigation) plus the mock's
  // ternary branches are pinned. The remaining MOCK_VIEW_LABELS entries
  // are content no consumer reads and are deliberately not echoed here.
  // The '' row asserts the indicator renders EMPTY (toHaveTextContent('')
  // would pass trivially).
  const ACTIVE_VIEW_CASES = [
    ['initiative', 'Initiative', {}],
    ['mapsManager', 'Maps', {}],
    ['unknownView', '', {}], // unknown views get an empty label, not a crash
    ['charSheet', 'Hero', { activeCharacter: { name: 'Hero' } }],
    ['charSheet', 'Character', {}], // no active character → generic label
  ];

  it.each(ACTIVE_VIEW_CASES)(
    'active indicator for the %s view shows "%s"',
    (activeView, expected, extraProps) => {
      render(<MockSidebar campaignName="test" activeView={activeView} {...extraProps} />);
      const indicator = screen.getByTestId('sidebar-active-indicator');
      if (expected === '') {
        expect(indicator).toBeEmptyDOMElement();
      } else {
        expect(indicator).toHaveTextContent(expected);
      }
    },
  );

  // App.state-transitions (zero-character campaign) and App.map-navigation
  // assert the indicator is ABSENT with no activeView.
  it('omits the active indicator when no activeView is provided', () => {
    render(<MockSidebar campaignName="test" />);
    expect(screen.queryByTestId('sidebar-active-indicator')).toBeNull();
  });

  it.each(SIDEBAR_NAV_BUTTONS)(
    'clicking %s fires %s and no other navigation callback',
    (testid, prop) => {
      const handlers = allSidebarHandlers();
      render(<MockSidebar campaignName="test" {...handlers} />);
      fireEvent.click(screen.getByTestId(testid));
      expect(handlers[prop]).toHaveBeenCalledTimes(1);
      Object.entries(handlers)
        .filter(([key]) => key !== prop)
        .forEach(([, otherCb]) => expect(otherCb).not.toHaveBeenCalled());
    },
  );

  // The whole character object (not just the name) reaches the handler —
  // App.handleCharacterClick clones it into activeCharacter, and the sheet
  // reads level and other fields from it.
  it('renders one button per character and fires onCharacterClick with the whole object', () => {
    const onClick = vi.fn();
    const characters = [{ name: 'Char1', level: 3 }, { name: 'Char2', level: 1 }];
    render(<MockSidebar campaignName="test" characters={characters} onCharacterClick={onClick} />);
    expect(screen.getByTestId('char-btn-Char1')).toHaveTextContent('Char1');
    expect(screen.getByTestId('char-btn-Char2')).toHaveTextContent('Char2');
    fireEvent.click(screen.getByTestId('char-btn-Char1'));
    expect(onClick).toHaveBeenCalledWith({ name: 'Char1', level: 3 });
  });

  // The admin gate mirrors the production localhost-only law; App.state-transitions
  // clicks admin-btn to reach the campaign-admin view.
  it.each([true, false])('admin button renders iff isLocalhost is %s, firing onRepairClick', (isLocalhost) => {
    const cb = vi.fn();
    render(<MockSidebar campaignName="test" isLocalhost={isLocalhost} onRepairClick={cb} />);
    if (isLocalhost) {
      expect(screen.getByTestId('admin-btn')).toBeInTheDocument();
      fireEvent.click(screen.getByTestId('admin-btn'));
      expect(cb).toHaveBeenCalledTimes(1);
    } else {
      expect(screen.queryByTestId('admin-btn')).toBeNull();
    }
  });
});

describe('MockMapsManager', () => {
  // App.map-navigation reads mm-campaign and drives the map view through
  // this fixed open payload.
  it('echoes the campaign and fires onOpenMap with the fixed "dungeon-1" id + row display name exactly once', () => {
    const onOpenMap = vi.fn();
    render(<MockMapsManager campaignName="my-campaign" onOpenMap={onOpenMap} />);
    expect(screen.getByTestId('mm-campaign')).toHaveTextContent('my-campaign');
    fireEvent.click(screen.getByTestId('open-map-btn'));
    expect(onOpenMap).toHaveBeenCalledTimes(1);
    expect(onOpenMap).toHaveBeenCalledWith('dungeon-1', 'Dungeon 1');
  });

  // App.map-activate clicks delete-map-btn and relies on the fixed id
  // reaching onMapDeleted (the "delete a different map must not blank the
  // armed one" flow).
  it('delete-map-btn fires onMapDeleted with the fixed "dungeon-1" id', () => {
    const onMapDeleted = vi.fn();
    render(<MockMapsManager campaignName="t" onOpenMap={vi.fn()} onMapDeleted={onMapDeleted} />);
    fireEvent.click(screen.getByTestId('delete-map-btn'));
    expect(onMapDeleted).toHaveBeenCalledWith('dungeon-1');
  });
});

describe('MockMap', () => {
  it('echoes the map name and display name App.map-navigation asserts', () => {
    render(<MockMap mapName="dungeon-1" mapDisplayName="Dungeon 1" campaignName="t" onBack={vi.fn()} />);
    expect(screen.getByTestId('map-name')).toHaveTextContent('dungeon-1');
    expect(screen.getByTestId('map-display-name')).toHaveTextContent('Dungeon 1');
  });

  // App.map-navigation drives the dynamic Back label through this seam:
  // displayName preferred, then mapName, then empty with no target.
  it('map-back-target prefers displayName, falls back to mapName, empty without a target', () => {
    const { rerender } = render(
      <MockMap mapName="m" campaignName="t" onBack={vi.fn()} />,
    );
    expect(screen.getByTestId('map-back-target')).toBeEmptyDOMElement();
    rerender(<MockMap mapName="m" campaignName="t" onBack={vi.fn()} backMapTarget={{ mapName: 'base' }} />);
    expect(screen.getByTestId('map-back-target')).toHaveTextContent('base');
    rerender(
      <MockMap
        mapName="m"
        campaignName="t"
        onBack={vi.fn()}
        backMapTarget={{ mapName: 'base', mapDisplayName: 'Base Camp' }}
      />,
    );
    expect(screen.getByTestId('map-back-target')).toHaveTextContent('Base Camp');
  });

  // App.map-enter-seed and App.map-deactivated-advisory branch on this
  // echoed flag.
  it('map-is-active echoes the prop, defaulting to "true"', () => {
    const { rerender } = render(<MockMap mapName="m" campaignName="t" onBack={vi.fn()} />);
    expect(screen.getByTestId('map-is-active')).toHaveTextContent('true');
    rerender(<MockMap mapName="m" campaignName="t" onBack={vi.fn()} mapIsActive={false} />);
    expect(screen.getByTestId('map-is-active')).toHaveTextContent('false');
  });

  // The advisory's jump button exists only while App passes the handler —
  // the one conditionally-wired prop in the mock surface.
  it('map-view-new-btn renders iff onViewNewMap is provided, firing it exactly once', () => {
    const onViewNewMap = vi.fn();
    const { rerender } = render(<MockMap mapName="m" campaignName="t" onBack={vi.fn()} />);
    expect(screen.queryByTestId('map-view-new-btn')).toBeNull();
    rerender(<MockMap mapName="m" campaignName="t" onBack={vi.fn()} onViewNewMap={onViewNewMap} />);
    fireEvent.click(screen.getByTestId('map-view-new-btn'));
    expect(onViewNewMap).toHaveBeenCalledTimes(1);
  });

  it('back button fires onBack exactly once', () => {
    const onBack = vi.fn();
    render(<MockMap mapName="m" campaignName="t" onBack={onBack} />);
    fireEvent.click(screen.getByTestId('map-back-btn'));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  // App.map-navigation drives the POI stack through this fixed id.
  it('POI button fires onPoiEntered with "inner-cave"', () => {
    const onPoiEntered = vi.fn();
    render(<MockMap mapName="m" campaignName="t" onBack={vi.fn()} onPoiEntered={onPoiEntered} />);
    fireEvent.click(screen.getByTestId('map-enter-poi-btn'));
    expect(onPoiEntered).toHaveBeenCalledWith('inner-cave');
  });
});

// App.state-transitions asserts the player stays mounted (mounts===1) while
// visible flips across navigation, reading the exported counters directly —
// so the counter mechanism itself is part of the consumed contract.
// Counters are module state — assert DELTAS so test order inside this file
// cannot matter.
describe('MockMusicPlayer', () => {
  it('mirrors visible as a data attribute and counts exactly one mount/unmount lifecycle', () => {
    const before = { ...musicPlayerLifecycle };
    const { rerender, unmount } = render(<MockMusicPlayer campaignName="my-campaign" visible={false} />);
    expect(screen.getByTestId('music-player')).toHaveAttribute('data-visible', 'false');
    expect(musicPlayerLifecycle.mounts - before.mounts).toBe(1);

    // Visible flips: the panel attribute tracks it, the player NEVER remounts.
    rerender(<MockMusicPlayer campaignName="my-campaign" visible />);
    expect(screen.getByTestId('music-player')).toHaveAttribute('data-visible', 'true');
    expect(musicPlayerLifecycle.mounts - before.mounts).toBe(1);
    expect(musicPlayerLifecycle.unmounts - before.unmounts).toBe(0);

    unmount();
    expect(musicPlayerLifecycle.unmounts - before.unmounts).toBe(1);
  });
});

describe('MockCampaignAdmin', () => {
  // App.state-transitions asserts the theme cycle through admin-theme
  // (admin-campaign is read only by App.post-restore's OWN inline mock, so
  // it is not echoed here).
  it('echoes the theme prop', () => {
    render(<MockCampaignAdmin campaignName="my-campaign" theme="dark" />);
    expect(screen.getByTestId('admin-theme')).toHaveTextContent('dark');
  });

  // App wires three distinct admin handlers; one shared callback would let
  // a miswired handler pass, so each click asserts its own handler fired and
  // the others stayed quiet.
  const ADMIN_BUTTONS = [
    ['admin-toggle-theme-btn', 'toggleTheme'],
    ['admin-rename-btn', 'onRenameCampaign'],
    ['admin-delete-btn', 'onDeleteCampaign'],
  ];

  it.each(ADMIN_BUTTONS)(
    'clicking %s fires %s and no other admin callback',
    (testid, prop) => {
      const handlers = {
        toggleTheme: vi.fn(),
        onRenameCampaign: vi.fn(),
        onDeleteCampaign: vi.fn(),
      };
      render(<MockCampaignAdmin campaignName="test" theme="light" {...handlers} />);
      fireEvent.click(screen.getByTestId(testid));
      expect(handlers[prop]).toHaveBeenCalledTimes(1);
      Object.entries(handlers)
        .filter(([key]) => key !== prop)
        .forEach(([, otherCb]) => expect(otherCb).not.toHaveBeenCalled());
    },
  );
});
