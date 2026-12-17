import { vi } from 'vitest';
import { useEffect } from 'react';
import { mockState } from './appTestState.js';

export const MockCharSheet = vi.fn((props) => (
  <div data-testid="char-sheet">
    <span data-testid="character-name">{props.playerSummary?.name || 'no character'}</span>
    <button title="Delete Character" onClick={() => props.onDeleteCharacter?.(props.playerSummary?.name)}>Delete Char</button>
    <button onClick={props.onUploadClick}>Upload</button>
    <button onClick={props.onSaveClick}>Download</button>
    <button onClick={props.onEditCharacter}>Edit</button>
  </div>
));

export const MockInitiative = vi.fn(({ characters, campaignName, mapName }) => (
  <div data-testid="initiative">
    <span data-testid="init-char-count">{characters?.length || 0}</span>
    <span data-testid="init-campaign">{campaignName}</span>
    <span data-testid="init-map-name">{mapName || ''}</span>
  </div>
));

export const MockCampaignSelection = vi.fn(({ onCampaignSelect }) => (
  <div data-testid="campaign-selection">
    <button
      data-testid="select-campaign-btn"
      onClick={() => onCampaignSelect?.(mockState.campaignName, mockState.characters)}
    >
      Select Campaign
    </button>
  </div>
));

export const MockWizard = vi.fn(({ onComplete, onCancel, characterData, isEditing }) => (
  <div data-testid="character-wizard">
    <button data-testid="wizard-complete-btn" onClick={() => onComplete?.({ name: 'New Character', level: 1 })}>
      Complete
    </button>
    <button data-testid="wizard-cancel-btn" onClick={onCancel}>Cancel</button>
    {characterData && <div data-testid="editing-character">{characterData.name}</div>}
    {isEditing && <div data-testid="editing-mode">Editing Mode</div>}
  </div>
));

const MOCK_VIEW_LABELS = {
  charSheet: 'Character',
  encounter: 'Encounters',
  factions: 'Factions',
  initiative: 'Initiative',
  mapsManager: 'Maps',
  notes: 'Notes',
  quests: 'Quests',
  npcs: 'NPCs',
  settlements: 'Settlements',
  campaignLog: 'Log',
  music: 'Music',
};

export const MockSidebar = vi.fn(({
  campaignName, characters, activeCharacter, onBackToCampaigns, onAddCharacter, onCharacterClick,
  onInitiativeClick, onEncounterClick, onFactionsClick, onMapsClick, onNotesClick, onQuestsClick,
  onNPCsClick, onSettlementsClick, onLogClick, onMusicClick, onRepairClick, isLocalhost, activeView,
}) => {
  const activeLabel = activeView === 'charSheet' && activeCharacter
    ? activeCharacter.name
    : MOCK_VIEW_LABELS[activeView] || '';
  return (
    <div data-testid="sidebar">
      <div data-testid="sidebar-campaign">{campaignName}</div>
      {activeView && <div data-testid="sidebar-active-indicator">{activeLabel}</div>}
      <button data-testid="back-to-campaigns-btn" onClick={onBackToCampaigns}>
        <i className="fa-solid fa-arrow-left"></i> Campaigns
      </button>
      <button data-testid="add-character-btn" onClick={onAddCharacter}>
        <i className="fa-solid fa-plus"></i> Add Character
      </button>
      <div data-testid="sidebar-characters">
        {characters?.map((char, i) => (
          <button
            key={`${char.name}-${i}`}
            data-testid={`char-btn-${char.name}`}
            className={activeView === 'charSheet' && activeCharacter?.name === char.name ? 'active' : ''}
            onClick={() => onCharacterClick?.(char)}
          >
            {char.name}
          </button>
        ))}
      </div>
      <button data-testid="initiative-btn" onClick={onInitiativeClick}>
        Initiative
      </button>
      <button data-testid="maps-btn" onClick={onMapsClick}>
        {isLocalhost ? 'Maps' : 'Map'}
      </button>
      <button data-testid="notes-btn" onClick={onNotesClick}>
        Notes
      </button>
      <button data-testid="encounter-btn" onClick={onEncounterClick}>
        Encounters
      </button>
      <button data-testid="factions-btn" onClick={onFactionsClick}>
        Factions
      </button>
      <button data-testid="npcs-btn" onClick={onNPCsClick}>
        NPCs
      </button>
      <button data-testid="quests-btn" onClick={onQuestsClick}>
        Quests
      </button>
      <button data-testid="settlements-btn" onClick={onSettlementsClick}>
        Settlements
      </button>
      <button data-testid="log-btn" onClick={onLogClick}>
        Log
      </button>
      <button data-testid="music-btn" onClick={onMusicClick}>
        Music
      </button>
      {isLocalhost && (
        <button data-testid="admin-btn" onClick={onRepairClick}>
          Admin
        </button>
      )}
      <span data-testid="sidebar-localhost">{String(isLocalhost)}</span>
    </div>
  );
});

export const MockMapsManager = vi.fn(({ campaignName, onOpenMap, onMapDeleted }) => (
  <div data-testid="maps-manager">
    <span data-testid="mm-campaign">{campaignName}</span>
    <button data-testid="open-map-btn" onClick={() => onOpenMap?.('dungeon-1', 'Dungeon 1')}>Open Map</button>
    <button data-testid="delete-map-btn" onClick={() => onMapDeleted?.('dungeon-1')}>Delete Active Map</button>
  </div>
));

export const MockMap = vi.fn(({ mapName, mapDisplayName, campaignName, characters, npcs, isLocalhost, mapIsActive = true, onViewNewMap, onBack, backMapTarget, onPoiEntered }) => (
  <div data-testid="map-view">
    <span data-testid="map-name">{mapName}</span>
    <span data-testid="map-display-name">{mapDisplayName || ''}</span>
    {/* Seam pinning App→Map threading of the dynamic Back-label target:
        mirrors backToMapLabel's name choice without importing the service
        (App tests mock mapsService with loadMaps only). */}
    <span data-testid="map-back-target">{backMapTarget ? (backMapTarget.mapDisplayName || backMapTarget.mapName) : ''}</span>
    <span data-testid="map-campaign">{campaignName}</span>
    <span data-testid="map-char-count">{characters?.length || 0}</span>
    <span data-testid="map-npc-count">{npcs?.length || 0}</span>
    <span data-testid="map-localhost">{String(isLocalhost)}</span>
    <span data-testid="map-is-active">{String(mapIsActive)}</span>
    {onViewNewMap && (
      <button data-testid="map-view-new-btn" onClick={onViewNewMap}>View the new map</button>
    )}
    <button data-testid="map-back-btn" onClick={onBack}>Back from Map</button>
    <button data-testid="map-enter-poi-btn" onClick={() => onPoiEntered?.('inner-cave')}>Enter POI</button>
  </div>
));

export const MockEncounterBuilder = vi.fn(({ characters, campaignName }) => (
  <div data-testid="encounter-builder">
    <span data-testid="eb-char-count">{characters?.length || 0}</span>
    <span data-testid="eb-campaign">{campaignName}</span>
  </div>
));

export const MockNotes = vi.fn(({ campaignName, isLocalhost }) => (
  <div data-testid="notes-view">
    <span data-testid="notes-campaign">{campaignName}</span>
    <span data-testid="notes-localhost">{String(isLocalhost)}</span>
  </div>
));

export const MockQuests = vi.fn(({ campaignName, isLocalhost }) => (
  <div data-testid="quests-view">
    <span data-testid="quests-campaign">{campaignName}</span>
    <span data-testid="quests-localhost">{String(isLocalhost)}</span>
  </div>
));

export const MockNPCs = vi.fn(({ campaignName, characters }) => (
  <div data-testid="npcs-view">
    <span data-testid="npcs-campaign">{campaignName}</span>
    <span data-testid="npcs-char-count">{characters?.length || 0}</span>
  </div>
));

export const MockSettlements = vi.fn(({ campaignName }) => (
  <div data-testid="settlements-view">
    <span data-testid="settlements-campaign">{campaignName}</span>
  </div>
));

export const MockLog = vi.fn(({ campaignName, characters }) => (
  <div data-testid="campaign-log-view">
    <span data-testid="log-campaign">{campaignName}</span>
    <span data-testid="log-char-count">{characters?.length || 0}</span>
  </div>
));

// Persistent-mounted player (App renders it outside the view outlet). The
// visible flag mirrors activeView === 'music' — tests assert the component
// stays mounted (never unmounted) while visible flips across navigation.
export const musicPlayerLifecycle = { mounts: 0, unmounts: 0 };
export const MockMusicPlayer = vi.fn(({ campaignName, visible }) => {
  useEffect(() => {
    musicPlayerLifecycle.mounts += 1;
    return () => { musicPlayerLifecycle.unmounts += 1; };
  }, []);
  return (
    <div data-testid="music-player" data-visible={String(visible)}>
      <span data-testid="music-campaign">{campaignName}</span>
    </div>
  );
});

export const MockFactions = vi.fn(({ campaignName, isLocalhost }) => (
  <div data-testid="factions-view">
    <span data-testid="factions-campaign">{campaignName}</span>
    <span data-testid="factions-localhost">{String(isLocalhost)}</span>
  </div>
));

export const MockCampaignAdmin = vi.fn(({ campaignName, theme, toggleTheme, onRenameCampaign, onDeleteCampaign }) => (
  <div data-testid="campaign-admin">
    <span data-testid="admin-campaign">{campaignName}</span>
    <span data-testid="admin-theme">{theme}</span>
    <button data-testid="admin-toggle-theme-btn" onClick={toggleTheme}>Toggle Theme</button>
    <button data-testid="admin-rename-btn" onClick={onRenameCampaign}>Rename Campaign</button>
    <button data-testid="admin-delete-btn" onClick={onDeleteCampaign}>Delete Campaign</button>
  </div>
));
