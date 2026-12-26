// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
/* Lane: save/load confirmation toasts (backlog 2026-10-13 — silent save/load).
 * Owned here: the FAILURE lanes (create-save and load GET each surface an
 * error toast instead of silence) and the load SUCCESS toast incl. its
 * display-only auto-hide timer. The create/update SUCCESS toasts, the
 * overwrite-confirm copy, and the save payload are owned by sibling files
 * (update-save-confirm / update-save-404 / additional-interactions) and are
 * deliberately NOT duplicated here. Mirrors the .sessions-toast pattern in
 * Sessions.jsx. 2026-12-14 (fixpass#74 follow-on): both FAILURE tests also
 * census the wrapper silence — the save/load legs converged onto single-layer
 * logging (c5d784d1f): the service owns the one console.error
 * (encountersService.test.js), the builder logs NOTHING on top.
 * 2026-12-25 maintenance: the census was upgraded from a single log-shape
 * match to the FULL `not.toHaveBeenCalled()` (any app-origin console.error
 * fails), made noise-free by act-scoping the trigger clicks so React's own
 * act() warning never enters the tally; both FAILURE tests gained a
 * no-half-commit negative (failed save attaches no name; failed load leaves
 * the blank-builder title). */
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

// Minimal stand-in mirroring EncounterModal's real contract: save mode exposes
// a confirm button wired to onSave, load mode one row button per encounter.
vi.mock('./EncounterModal.jsx', () => ({
  default: (props) => {
    if (!props.isOpen) return null;
    return (
      <div data-testid="encounter-modal">
        {props.mode === 'save' && (
          <button data-testid="modal-save" onClick={() => props.onSave('new-encounter')}>
            Save
          </button>
        )}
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
  // Item 4 print lane imports loadEncounter (GET-only roster fetch); these
  // files never open the sheet, so a resolved-empty stub only satisfies
  // the module's import binding.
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

function renderBuilder(overrides) {
  const management = createManagement(overrides);
  useMonstersData.mockReturnValue({ monsters: sampleMonsters, loading: false });
  useEncounterManagement.mockReturnValue(management);
  render(<EncounterBuilder campaignName={mockCampaignName} characters={[{ name: 'Thorin', level: 5 }]} />);
  return management;
}

const toastNode = () => document.querySelector('.encounter-toast');

async function clickSaveThroughModal() {
  fireEvent.click(screen.getByTitle('Save encounter'));
  await waitFor(() => expect(screen.getByTestId('modal-save')).toBeInTheDocument());
  // Act-scoped trigger: the create-save rejection → catch → setToast chain
  // flushes INSIDE act, so no React act() warning pollutes the console.error
  // census below (infra noise, not an app line).
  await act(async () => {
    fireEvent.click(screen.getByTestId('modal-save'));
  });
}

async function clickLoadRow() {
  fireEvent.click(screen.getByTitle('Load encounter'));
  // The management mock drives modal visibility via getters, so the open flag
  // is only re-read on the next render — the checkbox toggle forces one
  // (same trick as EncounterBuilder.load-encounter.test.jsx).
  fireEvent.click(screen.getByTestId('monster-checkbox-goblin'));
  await waitFor(() => expect(screen.getByTestId('load-encounter-test-encounter')).toBeInTheDocument());
  // Act-scoped trigger (same rationale as clickSaveThroughModal).
  await act(async () => {
    fireEvent.click(screen.getByTestId('load-encounter-test-encounter'));
  });
}

describe('EncounterBuilder - save/load toasts', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('toasts an error instead of silence when the create save fails', async () => {
    renderBuilder({ saveEncounter: vi.fn().mockRejectedValue(new Error('server unavailable')) });
    // Draft must be non-empty — the empty-draft gate blocks the save flow itself.
    fireEvent.click(screen.getByTestId('monster-checkbox-goblin'));
    await clickSaveThroughModal();

    await waitFor(() => {
      expect(toastNode()).toHaveTextContent('Failed to save encounter');
    });
    expect(toastNode()).toHaveClass('encounter-toast-error');
    // Failed save does not half-commit: no encounter name attaches — the
    // toolbar stays in create mode (symmetric negative to the 404 sibling's
    // "name stays armed / detached" pins).
    expect(screen.queryByTitle('Update encounter')).not.toBeInTheDocument();
    // Wrapper-silence census (c5d784d1f): the service owns the one
    // console.error (encountersService.test.js) — the builder wrapper logs
    // NOTHING on top of it. FULL census (any app-origin console.error fails,
    // not just one log shape); the act-scoped trigger keeps React's own
    // act() warning out of the tally.
    expect(console.error).not.toHaveBeenCalled();
  });

  it('toasts "Encounter loaded" on success, then auto-hides on the display-only timer', async () => {
    renderBuilder();
    await clickLoadRow();

    await waitFor(() => {
      expect(toastNode()).toHaveTextContent('Encounter loaded');
    });
    expect(toastNode()).not.toHaveClass('encounter-toast-error');
    // Display-only auto-hide timer (showToast, 2500ms) — real timers, generous bound.
    await waitFor(() => expect(toastNode()).not.toBeInTheDocument(), { timeout: 3500 });
  });

  it('toasts an error instead of silence when the load GET fails', async () => {
    renderBuilder({ loadEncounterData: vi.fn().mockRejectedValue(new Error('server unavailable')) });
    await clickLoadRow();

    await waitFor(() => {
      expect(toastNode()).toHaveTextContent('Failed to load encounter');
    });
    expect(toastNode()).toHaveClass('encounter-toast-error');
    // Failed load does not half-attach: the title stays the blank-builder one.
    expect(screen.getByText('Encounter Builder')).toBeInTheDocument();
    // Wrapper-silence census (c5d784d1f): the service owns the one
    // console.error (encountersService.test.js) — the builder wrapper logs
    // NOTHING on top of it. FULL census; act-scoped trigger keeps React's own
    // act() warning out of the tally.
    expect(console.error).not.toHaveBeenCalled();
  });
});