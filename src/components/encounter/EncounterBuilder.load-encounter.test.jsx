// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
/* Lane: loading a SAVED encounter into the builder — server GET boundary
 * (loadEncounterData) → state hydration: title/description/selected monsters
 * restored, bestiary-first ref resolution, effective-XP reconcile write-back,
 * and corrupt-response handling (null / rejection / empty roster). */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import EncounterBuilder from './EncounterBuilder.jsx';
import { useMonstersData } from '../../hooks/ui/useMonstersData.js';
import useEncounterManagement from '../../hooks/management/useEncounterManagement.js';
import { loadNPCs } from '../../services/npcs/npcsService.js';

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
  default: (props) => (
    <div data-testid="encounter-summary-panel">
      <span data-testid="total-xp">{props.totalMonsterXP.toLocaleString()}</span>
      <span data-testid="monster-count">{props.monsterCount}</span>
      <span data-testid="effective-xp">{props.effectiveXP.toLocaleString()}</span>
    </div>
  ),
}));

vi.mock('./EncounterMonsterTable.jsx', () => ({
  default: (props) => (
    <div data-testid="encounter-monster-table">
      {props.filteredMonsters?.map((monster) => {
        const selected = props.selectedMonsters.find((m) => m.index === monster.index);
        return (
          <div key={monster.index} data-testid={`monster-row-${monster.index}`}>
            <input
              type="checkbox"
              data-testid={`monster-checkbox-${monster.index}`}
              checked={!!selected}
              onChange={() => props.onToggleMonster(monster)}
            />
            <span data-testid={`monster-name-${monster.index}`}>{monster.name}</span>
            {selected && selected.qty > 0 && (
              <span data-testid={`monster-qty-${monster.index}`}>{selected.qty}</span>
            )}
          </div>
        );
      })}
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
            <span data-testid={`selected-xp-${monster.index}`}>
              {(monster.xp * (monster.qty || 1)).toLocaleString()} XP
            </span>
          </div>
        ))}
      </div>
    );
  },
}));

// Modal open/close is driven by plain-object state in the management mock, so
// the load button click must trigger a re-render via a real state update too —
// the goblin checkbox toggle in setupLoadFlow provides that render.
vi.mock('./EncounterModal.jsx', () => ({
  default: (props) => {
    if (!props.isOpen) return null;
    return (
      <div data-testid="encounter-modal">
        <button data-testid="modal-close" onClick={props.onClose}>Close</button>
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
// Mocked so the refusal pin's NPC lookup is deterministic (empty = no NPC
// matches the unresolved row); fully-resolvable loads never call it.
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

const mockCampaignName = 'test-campaign';
const defaultCharacters = [
  { name: 'Thorin', level: 5 },
  { name: 'Elara', level: 3 },
];
const sampleMonsters = [
  { index: 'goblin', name: 'Goblin', xp: 50, challenge_rating: 0.25, type: 'humanoid', environments: ['forest'] },
  { index: 'orc', name: 'Orc', xp: 100, challenge_rating: 0.5, type: 'humanoid', environments: ['hill', 'mountain'] },
  { index: 'dragon', name: 'Young Dragon', xp: 120, challenge_rating: 2, type: 'dragon', environments: ['underground'] },
];

function createManagement(loadEncounterData, extra = {}) {
  let modalOpen = false;
  let modalMode = null;

  return {
    get modalOpen() { return modalOpen; },
    get modalMode() { return modalMode; },
    encounters: [{ name: 'test-encounter' }],
    loading: false,
    openSaveModal: vi.fn(),
    openLoadModal: vi.fn(() => { modalOpen = true; modalMode = 'load'; }),
    closeModal: vi.fn(() => { modalOpen = false; modalMode = null; }),
    saveEncounter: vi.fn(),
    updateEncounter: vi.fn(),
    loadEncounterData,
    deleteEncounterAction: vi.fn(),
    renameEncounterAction: vi.fn(),
    ...extra,
  };
}

function renderWithLoadEncounter(loadEncounterData, extra = {}) {
  useMonstersData.mockReturnValue({ monsters: sampleMonsters, loading: false });
  useEncounterManagement.mockReturnValue(createManagement(loadEncounterData, extra));

  render(<EncounterBuilder campaignName={mockCampaignName} characters={defaultCharacters} onJoinEncounter={vi.fn()} />);
}

// Opens the load modal and pre-selects a goblin (pre-load state) so hydrated
// output can be distinguished from leftovers, then clicks the saved encounter.
async function setupLoadFlow() {
  fireEvent.click(screen.getByText('Load'));
  fireEvent.click(screen.getByTestId('monster-checkbox-goblin'));

  await waitFor(() => {
    expect(screen.getByTestId('encounter-modal')).toBeInTheDocument();
  });

  fireEvent.click(screen.getByTestId('load-encounter-test-encounter'));
}

describe('EncounterBuilder - handleLoadEncounter', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    // Noise insurance: the load leg converged onto single-layer logging
    // (c5d784d1f — the service owns the one console.error, pinned in
    // encountersService.test.js), so the rejection case below logs NO app
    // line; the builder-silence census lives in toast.test.jsx.
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('hydrates title, description, quantities, and XP from the saved encounter', async () => {
    const loadEncounterData = vi.fn().mockResolvedValue({
      selectedMonsters: [
        { index: 'goblin', name: 'Goblin', qty: 2 },
        { index: 'orc', name: 'Orc', qty: 1 },
      ],
      description: 'Ambush at dawn',
      effectiveXP: 200,
    });

    await renderWithLoadEncounter(loadEncounterData);
    await setupLoadFlow();

    await waitFor(() => {
      expect(screen.getByText('Encounter: test-encounter')).toBeInTheDocument();
    });

    expect(screen.getByTestId('description-textarea').value).toBe('Ambush at dawn');
    // Resolved from the bestiary with saved quantities preserved.
    expect(screen.getByTestId('selected-name-goblin')).toHaveTextContent('Goblin');
    expect(screen.getByTestId('selected-xp-goblin')).toHaveTextContent('100 XP');
    expect(screen.getByTestId('selected-name-orc')).toHaveTextContent('Orc');
    expect(screen.getByTestId('selected-xp-orc')).toHaveTextContent('100 XP');
    expect(screen.getByTestId('monster-qty-goblin')).toHaveTextContent('2');
    expect(screen.getByTestId('total-xp')).toHaveTextContent('200');
    expect(screen.getByTestId('effective-xp')).toHaveTextContent('200');
  });

  // Owner ruling 2027-01-01 (no-fallback law —
  // bug-unresolved-monster-index-loud-refusal): the old ref-fallback face
  // ("falls back to stored ref data when a loaded monster is missing from
  // the bestiary" — superseded pin, migrated here) is DEAD. The shared
  // hydration rule is the refusal seam: the LOAD refuses loudly before any
  // state hydration, so the draft never carries a row the join lane would
  // fabricate stats for.
  it('refuses the load loudly when a roster row resolves to neither the bestiary nor a stat-bearing NPC', async () => {
    const loadEncounterData = vi.fn().mockResolvedValue({
      selectedMonsters: [
        { index: 'unknown-monster', name: 'Unknown Monster', xp: 500, qty: 1 },
      ],
      description: '',
      effectiveXP: 500,
    });

    await renderWithLoadEncounter(loadEncounterData);
    await setupLoadFlow();

    // The refusal toast carries the rule's honest copy naming the row.
    await waitFor(() => {
      expect(document.querySelector('.encounter-toast')).toHaveTextContent('Encounter refused — "Unknown Monster"');
    });
    // Validate-first: NOTHING hydrates — the title stays the blank-builder
    // one, the pre-load goblin selection survives untouched, and no XP
    // reconcile write-back fires. The exception leg was actually consulted.
    expect(screen.getByText('Encounter Builder')).toBeInTheDocument();
    expect(screen.getByTestId('selected-item-goblin')).toBeInTheDocument();
    expect(loadNPCs).toHaveBeenCalledWith('test-campaign');
    // The hydration rule owns its one console line (the builder wrapper
    // stacks nothing — single-layer canon).
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining('Unknown Monster'));
  });

  // Stale-value write-back only: the matching-value "load is read-only" arm is
  // owned by load-close.test.jsx and reset-encounter.test.jsx (real-modal rigs).
  it('writes the corrected effective XP back when the stored value is stale', async () => {
    const updateEncounter = vi.fn();
    const loadEncounterData = vi.fn().mockResolvedValue({
      selectedMonsters: [{ index: 'goblin', name: 'Goblin', qty: 2 }],
      description: '',
      effectiveXP: 200, // stale; recomputed is 2 × 50 = 100
    });

    await renderWithLoadEncounter(loadEncounterData, { updateEncounter });
    await setupLoadFlow();

    await waitFor(() => {
      expect(screen.getByTestId('effective-xp')).toHaveTextContent('100');
    });

    expect(updateEncounter).toHaveBeenCalledWith('test-encounter', {
      selectedMonsters: [{ index: 'goblin', name: 'Goblin', qty: 2 }],
      description: '',
      effectiveXP: 100,
    });
  });

  it('replaces the current selection with nothing and skips write-back when the stored roster is empty', async () => {
    const updateEncounter = vi.fn();
    const loadEncounterData = vi.fn().mockResolvedValue({
      selectedMonsters: [],
      description: 'No monsters',
      effectiveXP: 999, // stale, but the empty-roster guard must skip reconcile
    });

    await renderWithLoadEncounter(loadEncounterData, { updateEncounter });
    await setupLoadFlow();

    await waitFor(() => {
      expect(screen.getByTestId('description-textarea').value).toBe('No monsters');
    });

    expect(screen.getByText('Encounter: test-encounter')).toBeInTheDocument();
    // Pre-load goblin selection is wiped by the empty saved roster.
    expect(screen.queryByTestId('selected-item-goblin')).not.toBeInTheDocument();
    expect(screen.getByTestId('total-xp')).toHaveTextContent('0');
    expect(updateEncounter).not.toHaveBeenCalled();
  });

  it.each([
    ['null', () => vi.fn().mockResolvedValue(null)],
    ['a rejection', () => vi.fn().mockRejectedValue(new Error('server unavailable'))],
  ])('preserves current title, description, and selection when the load returns %s', async (_label, makeLoad) => {
    const loadEncounterData = makeLoad();

    await renderWithLoadEncounter(loadEncounterData);
    await setupLoadFlow();

    await waitFor(() => {
      expect(loadEncounterData).toHaveBeenCalledWith('test-encounter');
    });

    expect(screen.getByTestId('selected-item-goblin')).toBeInTheDocument();
    expect(screen.getByText('Encounter Builder')).toBeInTheDocument();
    expect(screen.queryByText('Encounter: test-encounter')).not.toBeInTheDocument();
    expect(screen.getByTestId('description-textarea').value).toBe('');
  });
});
