// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
/* Lane — rename FEEDBACK at the builder seam (backlog 2026-10-28-T: EB rename
 * success was the only silent lane — save/load/update/404 all toast).
 * OWNED HERE (the .encounter-toast chrome is builder-only; siblings never reach
 * it through the rename UI):
 *   • success: resolved renameEncounterAction → non-error toast `Encounter
 *     renamed` — the only pin of this copy in the suite.
 *   • failure: rejected renameEncounterAction → ZERO builder toast — success
 *     and failure feedback are exclusive; the leaf modal owns the inline error.
 * Owned elsewhere — do NOT re-pin: dispatch bytes, modal-close and list-refresh
 * after rename (EncounterModal.rename-flow.test.jsx — full-stack via the REAL
 * hook + service); ×/Escape/backdrop cancel never dispatches
 * (EncounterModal.rename-cancel-reset.test.jsx); blank-name disable family +
 * Enter refusal (EncounterModal.name-gate.test.jsx); save/load toast chrome
 * (EncounterBuilder.toast.test.jsx).
 * Driven through the REAL EncounterModal pen→form path (Fix#38: pen sets
 * modal-local renameTarget under prop mode 'load'); the hook is a useState fake
 * so open/close re-renders are genuine. */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import EncounterBuilder from './EncounterBuilder.jsx';
import { useMonstersData } from '../../hooks/ui/useMonstersData.js';

const CAMPAIGN = 'test-campaign';

const h = vi.hoisted(() => ({
  renameEncounterAction: vi.fn(async () => {}),
}));

vi.mock('../../hooks/ui/useMonstersData.js', () => ({
  useMonstersData: vi.fn(),
}));

// Real useState so opening/closing the load modal triggers genuine re-renders;
// the rename action delegates to the hoisted spy
// so each test resolves or rejects the dispatch.
vi.mock('../../hooks/management/useEncounterManagement.js', async () => {
  const React = await import('react');
  function useEncounterManagement() {
    const [modalMode, setModalMode] = React.useState(null);
    return {
      modalOpen: modalMode !== null,
      modalMode,
      encounters: [{ name: 'test-encounter' }],
      loading: false,
      openSaveModal: () => setModalMode('save'),
      openLoadModal: () => setModalMode('load'),
      closeModal: () => setModalMode(null),
      saveEncounter: vi.fn(),
      updateEncounter: vi.fn(),
      loadEncounterData: vi.fn(),
      deleteEncounterAction: vi.fn(),
      renameEncounterAction: (...args) => h.renameEncounterAction(...args),
    };
  }
  return { default: useEncounterManagement };
});

// Real EncounterModal mounted (no stub) so the pen→form→toast chain is walked
// end-to-end at the builder seam.
vi.mock('../common/MarkdownPreview.jsx', () => ({
  default: ({ text }) => <div data-testid="markdown-preview">{text}</div>,
}));
vi.mock('./EncounterGeneratorModal.jsx', () => ({ default: () => null }));
vi.mock('./MonsterCardModal.jsx', () => ({ default: () => null }));

vi.mock('../../hooks/runtime/useSyncedState.js', async () => {
  const React = await import('react');
  return {
    useSyncedState: (_key, _prop, initial) => React.useState(initial),
  };
});

vi.mock('../../services/encounters/encounterToInitiative.js', () => ({
  addMonstersToInitiative: vi.fn(async () => {}),
}));
vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn(async () => {}),
}));

const MONSTERS = [
  { index: 'goblin', name: 'Goblin', xp: 50, challenge_rating: 0.25, type: 'humanoid', environments: ['forest'] },
];

const toastNode = () => document.querySelector('.encounter-toast');

// Bounded no-toast probe: the toast would render in the same commit as the
// resolved dispatch, so 300ms of real time is ample to prove silence.
async function expectNoToast() {
  await new Promise((resolve) => setTimeout(resolve, 300));
  expect(toastNode()).not.toBeInTheDocument();
}

async function openLoadModal() {
  fireEvent.click(screen.getByTitle('Load encounter'));
  await waitFor(() => {
    expect(screen.getByRole('heading', { name: 'Load Encounter' })).toBeInTheDocument();
  });
  await waitFor(() => {
    expect(screen.getByRole('button', { name: 'Rename "test-encounter"' })).toBeEnabled();
  });
}

function mountBuilder() {
  useMonstersData.mockReturnValue({ monsters: MONSTERS.map((m) => ({ ...m })), loading: false });
  return render(
    <EncounterBuilder
      campaignName={CAMPAIGN}
      characters={[{ name: 'Thorin', level: 5 }]}
      onJoinEncounter={vi.fn()}
    />
  );
}

async function armRenameForm() {
  fireEvent.click(screen.getByRole('button', { name: 'Rename "test-encounter"' }));
  await waitFor(() => {
    expect(screen.getByRole('heading', { name: 'Rename Encounter' })).toBeInTheDocument();
  });
}

async function submitRename(name) {
  fireEvent.change(screen.getByLabelText('New Name'), { target: { value: name } });
  fireEvent.click(screen.getByRole('button', { name: 'Rename' }));
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('EncounterBuilder - rename feedback (2026-10-28-T backlog)', () => {
  it('toasts non-error "Encounter renamed" when the rename action resolves', async () => {
    mountBuilder();
    await openLoadModal();
    await armRenameForm();
    await submitRename('Renamed Encounter');

    await waitFor(() => {
      expect(toastNode()).toHaveTextContent('Encounter renamed');
    });
    expect(toastNode()).not.toHaveClass('encounter-toast-error');
  });

  it('renders no builder toast when the rename action rejects — the leaf modal owns the error', async () => {
    h.renameEncounterAction.mockRejectedValueOnce(new Error('rename exploded'));
    mountBuilder();
    await openLoadModal();
    await armRenameForm();
    await submitRename('Renamed Encounter');

    // The dispatch genuinely ran — the silence below is about feedback, not a no-op.
    await waitFor(() => {
      expect(h.renameEncounterAction).toHaveBeenCalledTimes(1);
    });
    await expectNoToast();
  });
});