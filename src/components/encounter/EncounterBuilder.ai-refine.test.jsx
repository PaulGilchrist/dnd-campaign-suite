// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
/* Lane: AI-refine on a SAVED encounter (campaign-authoring Phase 6 residual).
 * The proposal lands in the working draft — selected monsters re-resolve from
 * the bestiary, description updates, and NOTHING is persisted: the toolbar
 * Update (updateEncounter lane) stays the only path to disk. The button only
 * exists on the saved-encounter editing surface.
 * Coverage deliberately lives elsewhere (do NOT duplicate here):
 *   • AiRefineButton.test.jsx — the shared button's own lanes: instruction
 *     modal, failure errors in one alert (prompt stays open, onReplaced never
 *     fires ⇒ host draft untouched by construction), echo/no-change hints,
 *     ⌘/Ctrl+Enter, disabled-until-instruction. */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import EncounterBuilder from './EncounterBuilder.jsx';
import { useMonstersData } from '../../hooks/ui/useMonstersData.js';
import useEncounterManagement from '../../hooks/management/useEncounterManagement.js';
import { refineEntity } from '../../services/ai/aiClient.js';

vi.mock('../../hooks/ui/useMonstersData.js', () => ({
  useMonstersData: vi.fn(() => ({ monsters: [], loading: false })),
}));

vi.mock('../../hooks/management/useEncounterManagement.js', () => ({
  default: vi.fn(),
}));

vi.mock('../../services/ai/aiClient.js', () => ({
  refineEntity: vi.fn(),
}));

vi.mock('./EncounterFilterPanel.jsx', () => ({
  default: () => <div data-testid="encounter-filter-panel" />,
}));

vi.mock('./EncounterSummaryPanel.jsx', () => ({
  default: (props) => (
    <div data-testid="encounter-summary-panel">
      <span data-testid="total-monster-xp">{props.totalMonsterXP}</span>
    </div>
  ),
}));

vi.mock('./EncounterMonsterTable.jsx', () => ({
  default: (props) => (
    <div data-testid="encounter-monster-table">
      {props.filteredMonsters?.map((monster) => (
        <div key={monster.index}>
          <input
            type="checkbox"
            data-testid={`monster-checkbox-${monster.index}`}
            onChange={() => props.onToggleMonster(monster)}
          />
        </div>
      ))}
    </div>
  ),
}));

vi.mock('./EncounterSelectedMonsters.jsx', () => ({
  default: (props) => {
    if (!props.selectedMonsters || props.selectedMonsters.length === 0) return null;
    return (
      <div data-testid="encounter-selected-monsters">
        {props.selectedMonsters.map((monster) => (
          <div key={monster.index} data-testid={`selected-item-${monster.index}`}>
            <span data-testid={`selected-name-${monster.index}`}>{monster.name}</span>
            <span data-testid={`selected-qty-${monster.index}`}>{monster.qty}</span>
          </div>
        ))}
      </div>
    );
  },
}));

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
  default: (props) => (
    <textarea
      data-testid="description-textarea"
      value={props.value || ''}
      onChange={(e) => props.onChange(e.target.value)}
    />
  ),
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

// The campaign-NPC source the shared hydration rule's exception leg consults
// (owner ruling 2027-01-01 — bug-unresolved-monster-index-loud-refusal).
// Mocked empty so the refusal pin's NPC lookup is deterministic; the happy
// proposal (bestiary-resolvable refs) never calls it.
vi.mock('../../services/npcs/npcsService.js', () => ({
  loadNPCs: vi.fn(() => Promise.resolve({ npcs: [] })),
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

const sampleMonsters = [
  { index: 'goblin', name: 'Goblin', xp: 50, challenge_rating: 0.25, type: 'humanoid', environments: ['forest'] },
  { index: 'orc', name: 'Orc', xp: 100, challenge_rating: 0.5, type: 'humanoid', environments: ['hill'] },
];

// Load-hydrated XP matches the mocked calculators (100 threshold, ×1 mult) so
// the load lane never fires its effective-XP write-back — any updateEncounter
// call seen below can ONLY come from a persistence bug.
const SAVED_ROW = {
  name: 'test-encounter',
  description: 'Cave ambush',
  selectedMonsters: [{ index: 'orc', name: 'Orc', qty: 2 }],
  effectiveXP: 200,
};

function createManagement() {
  let modalOpen = false;
  let modalMode = null;
  return {
    get modalOpen() { return modalOpen; },
    get modalMode() { return modalMode; },
    encounters: [{ name: SAVED_ROW.name }],
    loading: false,
    openSaveModal: vi.fn(),
    openLoadModal: vi.fn(() => { modalOpen = true; modalMode = 'load'; }),
    closeModal: vi.fn(() => { modalOpen = false; modalMode = null; }),
    saveEncounter: vi.fn(),
    updateEncounter: vi.fn(),
    loadEncounterData: vi.fn(async () => SAVED_ROW),
    deleteEncounterAction: vi.fn(),
    renameEncounterAction: vi.fn(),
  };
}

let mgmt;

async function loadSavedEncounter() {
  fireEvent.click(screen.getByText('Load'));
  fireEvent.click(screen.getByTestId('monster-checkbox-goblin')); // render nudge
  await waitFor(() => expect(screen.getByTestId('encounter-modal')).toBeInTheDocument());
  fireEvent.click(screen.getByTestId('load-encounter-test-encounter'));
  await waitFor(() => expect(screen.getByTestId('selected-item-orc')).toBeInTheDocument());
}

beforeEach(() => {
  mgmt = createManagement();
  useMonstersData.mockReturnValue({ monsters: sampleMonsters, loading: false });
  useEncounterManagement.mockReturnValue(mgmt);
  refineEntity.mockReset();
  // The hydration rule owns its one console line on a refusal (single-layer
  // canon) — spy so the census stays clean and noise-free.
  vi.spyOn(console, 'error').mockImplementation(() => {});
  localStorage.clear();
  render(<EncounterBuilder campaignName="test-campaign" characters={[{ name: 'Thorin', level: 5 }]} onJoinEncounter={vi.fn()} />);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('EncounterBuilder AI refine (saved-encounter surface)', () => {
  it('offers the refine button only once a saved encounter is loaded', async () => {
    expect(screen.queryByRole('button', { name: /refine with AI/i })).toBeNull();
    await loadSavedEncounter();
    expect(screen.getByRole('button', { name: /refine with AI/i })).toBeTruthy();
  });

  it('proposes into the draft: entity carries the saved row, replacement re-resolves bestiary rows, nothing is saved', async () => {
    await loadSavedEncounter();
    fireEvent.click(screen.getByRole('button', { name: /refine with AI/i }));
    fireEvent.change(screen.getByPlaceholderText(/what should change/i), { target: { value: 'swarm them' } });

    refineEntity.mockResolvedValue({
      ok: true,
      replacement: {
        name: 'test-encounter',
        description: 'A drowning swarm',
        selectedMonsters: [{ index: 'goblin', name: 'Goblin', qty: 3 }],
      },
    });
    fireEvent.click(screen.getByRole('button', { name: /apply to form/i }));

    await waitFor(() => expect(refineEntity).toHaveBeenCalledWith({
      campaignName: 'test-campaign',
      kind: 'encounter',
      instruction: 'swarm them',
      // Builder-preset shape: name-keyed row + stripped monster refs.
      entity: {
        name: 'test-encounter',
        description: 'Cave ambush',
        selectedMonsters: [{ index: 'orc', name: 'Orc', qty: 2 }],
      },
    }));

    // Proposal hydrated into the draft: bestiary row resolved (xp rides along
    // for the XP math — 3 × Goblin's 50 = 150, so a ref-only fallback that
    // dropped xp would read 0), description replaced, and the honest "you
    // still save" toast. Persistence untouched — Update stays the only lane.
    await waitFor(() => expect(screen.getByTestId('selected-item-goblin')).toBeInTheDocument());
    expect(screen.queryByTestId('selected-item-orc')).toBeNull();
    expect(screen.getByTestId('selected-qty-goblin').textContent).toBe('3');
    expect(screen.getByTestId('total-monster-xp').textContent).toBe('150');
    expect(screen.getByTestId('description-textarea').value).toBe('A drowning swarm');
    expect(screen.getByRole('status').textContent).toMatch(/press update to save/i);
    expect(mgmt.updateEncounter).not.toHaveBeenCalled();
    expect(mgmt.saveEncounter).not.toHaveBeenCalled();
  });

  // Owner ruling 2027-01-01 (no-fallback law —
  // bug-unresolved-monster-index-loud-refusal): the AI-refine proposal lane
  // rides the SAME hydration rule, so a proposal row that resolves to neither
  // a bestiary entry nor a stat-bearing campaign NPC refuses the PROPOSAL —
  // the working draft stays exactly as it was (nothing persists on this lane
  // anyway), and the rule owns its one console line.
  it('refuses a proposal row that resolves to neither the bestiary nor a stat-bearing NPC — the draft stays untouched', async () => {
    await loadSavedEncounter();
    fireEvent.click(screen.getByRole('button', { name: /refine with AI/i }));
    fireEvent.change(screen.getByPlaceholderText(/what should change/i), { target: { value: 'add a homebrew' } });

    refineEntity.mockResolvedValue({
      ok: true,
      replacement: {
        name: 'test-encounter',
        description: 'A drowning swarm',
        selectedMonsters: [{ index: 'unknown-monster', name: 'Unknown Monster', qty: 1 }],
      },
    });
    fireEvent.click(screen.getByRole('button', { name: /apply to form/i }));

    // The refusal toast names the row…
    await waitFor(() => {
      expect(document.querySelector('.encounter-toast')).toHaveTextContent('Encounter refused — "Unknown Monster"');
    });
    // …and the draft is EXACTLY as it was: the saved orc survives, the
    // proposal's description never lands, nothing persists.
    expect(screen.getByTestId('selected-item-orc')).toBeInTheDocument();
    expect(screen.queryByTestId('selected-item-unknown-monster')).toBeNull();
    expect(screen.getByTestId('description-textarea').value).toBe('Cave ambush');
    expect(mgmt.updateEncounter).not.toHaveBeenCalled();
    expect(mgmt.saveEncounter).not.toHaveBeenCalled();
    // The rule owns the one console line, naming the row.
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining('Unknown Monster'));
  });
});
