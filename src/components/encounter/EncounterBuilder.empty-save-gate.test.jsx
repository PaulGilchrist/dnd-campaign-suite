// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
/* Lane: empty-draft save gate (backlog 2026-10-24 — EB saved zero-monster
 * encounters with effectiveXP 0 and toast-confirmed them). handleSaveEncounter
 * gates BOTH legs (create Save, and Update once currentEncounterName is set):
 * zero drafted monsters → visible inline .encounter-modal-error role="alert"
 * banner, no name modal, no POST/PUT, no toast. The alert clears as soon as a
 * monster is drafted (advisory, not a latch). The non-empty save flow itself
 * (header Save → name modal → onSave → toast) is pinned in
 * EncounterBuilder.toast.test.jsx; the named overwrite confirm in
 * EncounterBuilder.update-save-confirm.test.jsx. Harness mirrors
 * EncounterBuilder.toast.test.jsx (management-hook mock drives modal
 * visibility through getters). */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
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

// Minimal stand-in mirroring EncounterModal's real contract.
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

const campaignName = 'test-campaign';
const sampleMonsters = [
  { index: 'goblin', name: 'Goblin', xp: 50, challenge_rating: 0.25, type: 'humanoid' },
];

const GATE_MESSAGE = 'Encounter has no monsters to save';

function createManagement(overrides = {}) {
  let modalOpen = false;
  let modalMode = null;
  return {
    get modalOpen() { return modalOpen; },
    get modalMode() { return modalMode; },
    encounters: [],
    loading: false,
    openSaveModal: vi.fn(() => { modalOpen = true; modalMode = 'save'; }),
    openLoadModal: vi.fn(() => { modalOpen = true; modalMode = 'load'; }),
    closeModal: vi.fn(() => { modalOpen = false; modalMode = null; }),
    saveEncounter: vi.fn().mockResolvedValue(undefined),
    updateEncounter: vi.fn().mockResolvedValue(undefined),
    loadEncounterData: vi.fn(),
    deleteEncounterAction: vi.fn(),
    renameEncounterAction: vi.fn(),
    ...overrides,
  };
}

function renderBuilder(overrides) {
  const management = createManagement(overrides);
  useMonstersData.mockReturnValue({ monsters: sampleMonsters, loading: false });
  useEncounterManagement.mockReturnValue(management);
  render(<EncounterBuilder campaignName={campaignName} characters={[{ name: 'Thorin', level: 5 }]} />);
  return management;
}

describe('EncounterBuilder - empty-draft save gate', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('blocks Save on an empty draft with a visible alert — no modal, no save/update call, no toast — and clears the alert when a monster is drafted', () => {
    const management = renderBuilder();

    fireEvent.click(screen.getByTitle('Save encounter'));

    expect(screen.getByRole('alert')).toHaveTextContent(GATE_MESSAGE);
    expect(screen.queryByTestId('encounter-modal')).not.toBeInTheDocument();
    expect(management.openSaveModal).not.toHaveBeenCalled();
    expect(management.saveEncounter).not.toHaveBeenCalled();
    expect(management.updateEncounter).not.toHaveBeenCalled();
    expect(document.querySelector('.encounter-toast')).not.toBeInTheDocument();

    // The gate is advisory, not a latch: drafting a monster clears the alert.
    fireEvent.click(screen.getByTestId('monster-checkbox-goblin'));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('blocks the Update leg once every drafted monster is removed — gate alert instead of a PUT', async () => {
    const management = renderBuilder();

    // Draft + save so the header flips to Update (currentEncounterName set).
    fireEvent.click(screen.getByTestId('monster-checkbox-goblin'));
    fireEvent.click(screen.getByTitle('Save encounter'));
    await waitFor(() => expect(screen.getByTestId('modal-save')).toBeInTheDocument());
    fireEvent.click(screen.getByTestId('modal-save'));
    await waitFor(() => expect(screen.getByTitle('Update encounter')).toBeInTheDocument());

    // Draft back to empty, then click Update: the gate fires instead of a PUT.
    fireEvent.click(screen.getByTestId('monster-checkbox-goblin'));
    fireEvent.click(screen.getByTitle('Update encounter'));

    expect(screen.getByRole('alert')).toHaveTextContent(GATE_MESSAGE);
    expect(management.updateEncounter).not.toHaveBeenCalled();
  });
});
