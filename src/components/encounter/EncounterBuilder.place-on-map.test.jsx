// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 12:47:00
/* Lane: EncounterBuilder → EncounterPlaceOnMap wiring (hex-crawl-travel-
 * rework Phase 3, R7). The builder owns the prop CONTRACT of the place-on-map
 * action: campaignName + isLocalhost pass through (pinned BOTH directions —
 * a hardcode either way breaks the GM door or exposes it to visitors), the
 * toast lane is a live function, and encounterName tracks the LOADED
 * encounter (null for a blank draft — the component's own door gates,
 * pinned in EncounterPlaceOnMap.test.jsx). The component itself is mocked
 * to a props spy; the harness mirrors EncounterBuilder.toast.test.jsx
 * (same minimal EncounterModal contract + management-getter idiom).
 * 2026-12-27 maintenance: the visitor-direction isLocalhost test folded
 * into the pass-through test via it.each (same render path, two prop
 * values); the spy now also pins the onToast wiring — the component's
 * success toast rides on it behind an optional-call guard
 * (EncounterPlaceOnMap.jsx `onToast?.(...)`), so a dropped prop would
 * degrade silently. */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import EncounterBuilder from './EncounterBuilder.jsx';
import { useMonstersData } from '../../hooks/ui/useMonstersData.js';
import useEncounterManagement from '../../hooks/management/useEncounterManagement.js';

vi.mock('../../hooks/ui/useMonstersData.js', () => ({
  useMonstersData: vi.fn(() => ({ monsters: [], loading: false })),
}));

vi.mock('../../hooks/management/useEncounterManagement.js', () => ({
  default: vi.fn(),
}));

// The props spy: the wiring face under test (the component's own behavior is
// owned by EncounterPlaceOnMap.test.jsx).
vi.mock('./EncounterPlaceOnMap.jsx', () => ({
  default: (props) => (
    <div
      data-testid="place-on-map"
      data-campaign={props.campaignName}
      data-encounter-name={props.encounterName ?? 'none'}
      data-is-localhost={String(Boolean(props.isLocalhost))}
      data-has-toast={String(typeof props.onToast === 'function')}
    />
  ),
}));

vi.mock('./EncounterFilterPanel.jsx', () => ({
  default: () => <div data-testid="encounter-filter-panel" />,
}));

vi.mock('./EncounterSummaryPanel.jsx', () => ({
  default: () => <div data-testid="encounter-summary-panel" />,
}));

vi.mock('./EncounterMonsterTable.jsx', () => ({
  default: (props) => (
    <div data-testid="encounter-monster-table">
      {props.filteredMonsters?.map((monster) => (
        <div key={monster.index} data-testid={`monster-row-${monster.index}`}>
          <input
            type="checkbox"
            data-testid={`monster-checkbox-${monster.index}`}
            checked={props.selectedMonsters.some((m) => m.index === monster.index)}
            onChange={() => props.onToggleMonster(monster)}
          />
        </div>
      ))}
    </div>
  ),
}));

vi.mock('./EncounterSelectedMonsters.jsx', () => ({ default: () => null }));

// Minimal stand-in mirroring EncounterModal's real contract (toast-test twin):
// load mode exposes one row button per encounter, wired to onLoad.
vi.mock('./EncounterModal.jsx', () => ({
  default: (props) => {
    if (!props.isOpen) return null;
    return (
      <div data-testid="encounter-modal">
        {props.mode === 'load' && props.encounters?.map((enc) => (
          <button
            key={enc.name}
            data-testid={`load-encounter-${enc.name}`}
            onClick={() => props.onLoad(enc.name)}
          >
            Load {enc.name}
          </button>
        ))}
      </div>
    );
  },
}));

vi.mock('./EncounterGeneratorModal.jsx', () => ({ default: () => null }));
vi.mock('./MonsterCardModal.jsx', () => ({ default: () => null }));

vi.mock('../common/PreviewToggle.jsx', () => ({
  default: () => <textarea data-testid="description-textarea" />,
}));

vi.mock('../../services/encounters/encountersService.js', () => ({
  formatEncounterName: vi.fn((name) => `Encounter: ${name}`),
  loadEncounter: vi.fn(() => Promise.resolve({})),
}));

vi.mock('../../services/encounters/encounterToInitiative.js', () => ({
  addMonstersToInitiative: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../services/encounters/encounterGenerator.js', () => ({
  calculateXPThreshold: vi.fn(() => 100),
  calculateDifficultyMultiplier: vi.fn(() => 1),
}));

vi.mock('../../config/encounterConfig.js', () => ({
  ENCOUNTER_CONFIG: { defaultDifficulty: 1 },
}));

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
  getStore: vi.fn(() => new Map()),
  listeners: new Map(),
  getRuntimeValue: vi.fn(() => 0),
  setRuntimeValue: vi.fn(),
  useRuntimeValue: vi.fn(() => null),
}));

vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

const mockCampaignName = 'test-campaign';
const sampleMonsters = [
  { index: 'goblin', name: 'Goblin', xp: 50, challenge_rating: 0.25, type: 'humanoid' },
];

function createManagement(overrides = {}) {
  let modalOpen = false;
  let modalMode = null;
  return {
    get modalOpen() { return modalOpen; },
    get modalMode() { return modalMode; },
    encounters: [{ name: 'test-encounter' }],
    loading: false,
    openSaveModal: vi.fn(() => { modalOpen = true; modalMode = 'save'; }),
    openLoadModal: vi.fn(() => { modalOpen = true; modalMode = 'load'; }),
    closeModal: vi.fn(() => { modalOpen = false; modalMode = null; }),
    saveEncounter: vi.fn().mockResolvedValue(undefined),
    updateEncounter: vi.fn().mockResolvedValue(undefined),
    loadEncounterData: vi.fn().mockResolvedValue({
      selectedMonsters: [{ index: 'goblin', name: 'Goblin', qty: 1 }],
      description: '',
      effectiveXP: 50,
    }),
    deleteEncounterAction: vi.fn(),
    renameEncounterAction: vi.fn(),
    ...overrides,
  };
}

function renderBuilder(overrides = {}, builderProps = {}) {
  const management = createManagement(overrides);
  useMonstersData.mockReturnValue({ monsters: sampleMonsters, loading: false });
  useEncounterManagement.mockReturnValue(management);
  render(
    <EncounterBuilder
      campaignName={mockCampaignName}
      characters={[{ name: 'Thorin', level: 5 }]}
      {...builderProps}
    />,
  );
  return management;
}

const placeSpy = () => screen.getByTestId('place-on-map');

async function clickLoadRow() {
  fireEvent.click(screen.getByTitle('Load encounter'));
  // The management mock drives modal visibility via getters, so the open flag
  // is only re-read on the next render — the checkbox toggle forces one
  // (toast-test idiom).
  fireEvent.click(screen.getByTestId('monster-checkbox-goblin'));
  await waitFor(() => expect(screen.getByTestId('load-encounter-test-encounter')).toBeInTheDocument());
  await act(async () => {
    fireEvent.click(screen.getByTestId('load-encounter-test-encounter'));
  });
}

describe('EncounterBuilder — EncounterPlaceOnMap wiring', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each([
    [true, 'true'],
    [undefined, 'false'],
  ])('passes campaignName, the toast lane and isLocalhost through (isLocalhost=%s); a blank draft attaches no encounter', (isLocalhost, expectedFlag) => {
    renderBuilder({}, { isLocalhost });
    expect(placeSpy()).toHaveAttribute('data-campaign', mockCampaignName);
    expect(placeSpy()).toHaveAttribute('data-is-localhost', expectedFlag);
    // The success toast rides on onToast behind an optional-call guard in the
    // component — a dropped or mis-shaped prop degrades SILENTLY, so pin the
    // wiring is a live function.
    expect(placeSpy()).toHaveAttribute('data-has-toast', 'true');
    // A blank draft has no saved row — encounterName stays null (the
    // component's own door gates on it).
    expect(placeSpy()).toHaveAttribute('data-encounter-name', 'none');
  });

  it('the encounter name tracks the LOADED encounter (the placeable row)', async () => {
    renderBuilder({}, { isLocalhost: true });
    expect(placeSpy()).toHaveAttribute('data-encounter-name', 'none');

    await clickLoadRow();

    await waitFor(() => expect(placeSpy()).toHaveAttribute('data-encounter-name', 'test-encounter'));
  });
});
