// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
/* Lane: starter-checklist "Join <wave>" deep link (backlog 2026-11-11 KW) —
 * a fired encounter-load signal auto-opens the EXISTING Load modal
 * (saved-wave list) without a manual Load click, single-shot: requests made
 * while the builder is UNMOUNTED are honored on its next mount, requests made
 * while mounted open via the subscription, and a consumed request never
 * re-opens on a later mount/close/remount. Also owns the builder-side
 * threading of the request's wave name to the modal as `highlightName`
 * (no-bleed on the toolbar Load lane).
 * Covered elsewhere, NOT here: signal-bus single-shot/normalization units
 * (services/ui/encounterLoadSignal.test.js), modal-side highlight DOM +
 * scroll (EncounterModal.load-highlight.test.jsx), row-click load dispatch
 * (EncounterBuilder.load-encounter.test.jsx). */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { useState } from 'react';
import EncounterBuilder from './EncounterBuilder.jsx';
import { useMonstersData } from '../../hooks/ui/useMonstersData.js';
import useEncounterManagement from '../../hooks/management/useEncounterManagement.js';
import { requestEncounterLoad, consumePendingEncounterLoad } from '../../services/ui/encounterLoadSignal.js';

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
  default: () => <div data-testid="encounter-monster-table" />,
}));

vi.mock('./EncounterSelectedMonsters.jsx', () => ({
  default: () => null,
}));

vi.mock('./EncounterModal.jsx', () => ({
  default: (props) => {
    if (!props.isOpen) return null;
    return (
      <div data-testid="encounter-modal" data-highlight={props.highlightName ?? ''}>
        <button data-testid="modal-close" onClick={props.onClose}>Close</button>
        {props.mode === 'load' && props.encounters?.map((enc) => (
          <button
            key={enc.name}
            data-testid={`load-encounter-${enc.name}`}
            data-highlighted={props.highlightName === enc.name ? 'true' : undefined}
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
    <textarea data-testid="description-textarea" value={props.value || ''} onChange={() => props.onChange('')} />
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

const WAVES = [{ name: 'Dungeon Wave 1' }, { name: 'Dungeon Wave 2' }, { name: 'Dungeon Wave 3' }];

// Stateful management mock: openLoadModal/closeModal drive REAL renders so the
// test observes modal presence, not just spy calls (mirrors the hook's
// open-then-load shape without touching the network lane).
function mockStatefulManagement() {
  useEncounterManagement.mockImplementation(() => {
    const [modalOpen, setModalOpen] = useState(false);
    const [modalMode, setModalMode] = useState(null);
    return {
      modalOpen,
      modalMode,
      encounters: WAVES,
      loading: false,
      openSaveModal: vi.fn(),
      openLoadModal: () => {
        setModalMode('load');
        setModalOpen(true);
      },
      closeModal: () => {
        setModalOpen(false);
        setModalMode(null);
      },
      saveEncounter: vi.fn(),
      updateEncounter: vi.fn(),
      loadEncounterData: vi.fn(async () => null),
      deleteEncounterAction: vi.fn(),
      renameEncounterAction: vi.fn(),
    };
  });
}

function renderBuilder() {
  useMonstersData.mockReturnValue({ monsters: [], loading: false });
  return render(<EncounterBuilder campaignName="qa-starter" characters={[]} onJoinEncounter={vi.fn()} />);
}

beforeEach(() => {
  vi.clearAllMocks();
  mockStatefulManagement();
  // Drain any request left pending by a sibling test (single-shot bus).
  consumePendingEncounterLoad();
});

describe('EncounterBuilder - starter-checklist auto-open Load modal', () => {
  it('a request fired while mounted auto-opens the Load modal with wave rows, un-highlighted', () => {
    const { unmount } = renderBuilder();
    expect(screen.queryByTestId('encounter-modal')).not.toBeInTheDocument();

    act(() => requestEncounterLoad());

    expect(screen.getByTestId('encounter-modal')).toBeInTheDocument();
    expect(screen.getByTestId('encounter-modal')).toHaveAttribute('data-highlight', '');
    expect(screen.getByTestId('load-encounter-Dungeon Wave 1')).toBeInTheDocument();
    expect(screen.getByTestId('load-encounter-Dungeon Wave 3')).toBeInTheDocument();
    unmount();
  });

  it('single-shot: a request consumed by the subscription never re-opens on a later remount', () => {
    const { unmount } = renderBuilder();
    act(() => requestEncounterLoad());
    expect(screen.getByTestId('encounter-modal')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('modal-close'));
    expect(screen.queryByTestId('encounter-modal')).not.toBeInTheDocument();
    unmount();

    // Sidebar-style remount (campaign-switch face): the consumed request must
    // NOT resurrect the wave list.
    const again = renderBuilder();
    expect(screen.queryByTestId('encounter-modal')).not.toBeInTheDocument();
    again.unmount();
  });

  it('a NAMED request fired while unmounted is honored on the next mount — highlight and all, exactly once', () => {
    // Builder mounts AFTER the navigation (checklist lands the user here):
    // the pending request opens the wave list with the step's row highlighted.
    requestEncounterLoad('Dungeon Wave 3');
    const { unmount } = renderBuilder();

    expect(screen.getByTestId('encounter-modal')).toHaveAttribute('data-highlight', 'Dungeon Wave 3');
    expect(screen.getByTestId('load-encounter-Dungeon Wave 3')).toHaveAttribute('data-highlighted', 'true');
    fireEvent.click(screen.getByTestId('modal-close'));
    unmount();

    // …and it is consumed: a further remount without a new request is clean.
    const again = renderBuilder();
    expect(screen.queryByTestId('encounter-modal')).not.toBeInTheDocument();
    again.unmount();
  });

  it('repeated requests re-arm: a second checklist click re-opens the wave list', () => {
    const { unmount } = renderBuilder();
    act(() => requestEncounterLoad());
    expect(screen.getByTestId('encounter-modal')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('modal-close'));
    expect(screen.queryByTestId('encounter-modal')).not.toBeInTheDocument();

    // Navigate-away-and-back face: a fresh request re-opens (no one-shot latch).
    act(() => requestEncounterLoad());
    expect(screen.getByTestId('encounter-modal')).toBeInTheDocument();
    unmount();
  });

  it('a named request pre-highlights EXACTLY the named row (siblings unaffected)', () => {
    const { unmount } = renderBuilder();
    act(() => requestEncounterLoad('Dungeon Wave 2'));

    expect(screen.getByTestId('encounter-modal')).toHaveAttribute('data-highlight', 'Dungeon Wave 2');
    expect(screen.getByTestId('load-encounter-Dungeon Wave 2')).toHaveAttribute('data-highlighted', 'true');
    expect(screen.getByTestId('load-encounter-Dungeon Wave 1')).not.toHaveAttribute('data-highlighted');
    expect(screen.getByTestId('load-encounter-Dungeon Wave 3')).not.toHaveAttribute('data-highlighted');
    unmount();
  });

  it('the plain toolbar Load opens the modal with NO preselection, even after a highlighted deep link', () => {
    const { unmount } = renderBuilder();
    act(() => requestEncounterLoad('Dungeon Wave 1'));
    expect(screen.getByTestId('load-encounter-Dungeon Wave 1')).toHaveAttribute('data-highlighted', 'true');

    fireEvent.click(screen.getByTestId('modal-close'));
    fireEvent.click(screen.getByTitle('Load encounter'));

    expect(screen.getByTestId('encounter-modal')).toBeInTheDocument();
    expect(screen.getByTestId('encounter-modal')).toHaveAttribute('data-highlight', '');
    expect(screen.getByTestId('load-encounter-Dungeon Wave 1')).not.toHaveAttribute('data-highlighted');
    unmount();
  });
});