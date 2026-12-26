// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
/* Lane — FULL-STACK rename chain for defect #410 (fix#38): REAL EncounterBuilder
 * + REAL EncounterModal + REAL useEncounterManagement, network severed at the
 * encountersService export seam (real formatEncounterName preserved through it).
 * OWNED HERE: pen click → seeded rename form reachable end-to-end (pre-fix the
 * modal gate demanded prop mode==='rename' while the hook ever sets only
 * 'save'|'load', so handleRenameEncounter was unreachable from any click);
 * submit dispatches renameEncounter(campaign, old, new) with exact raw bytes;
 * the rename lane NEVER confirms (delete confirms once — straight-dispatch
 * parity); success refreshes the list exactly once, CLOSES the modal (delete-lane
 * parity d4da4ebc1) and the refreshed list shows the new formatted name with
 * fresh row actions; failure renders the leaf-owned inline error, holds the
 * modal open, and produces ZERO console.error lines across the
 * builder/hook/modal wrappers (backlog 2026-10-28-U single-layer logging
 * fingerprint).
 * Owned elsewhere — do NOT re-pin: success/failure toast
 * (EncounterBuilder.rename-toast.test.jsx); ×-cancel (EncounterModal.rename-cancel-reset.test.jsx); modal-level
 * blank-name disable family incl. the Enter refusal lane
 * (EncounterModal.name-gate.test.jsx); hook→service call census, no-reload-on-
 * failure and hook-wrapper silence (useEncounterManagement.test.js); modal
 * internals + rename state lane (EncounterModal.test.jsx); delete single-
 * confirm (EncounterBuilder.delete-confirmation.test.jsx).
 * Boundary mocks only: useMonstersData fixture, heavy modals closed at the seam,
 * MarkdownPreview stub, useSyncedState useState-passthrough, logService /
 * encounterToInitiative severed. NOT stubbed: EncounterModal and
 * useEncounterManagement — mocking either would re-mask the #410 prod gap. */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import EncounterBuilder from './EncounterBuilder.jsx';
import { useMonstersData } from '../../hooks/ui/useMonstersData.js';

const CAMPAIGN = 'test-campaign';

const h = vi.hoisted(() => ({
  // Mutable fake disk: loadEncounters serves a clone; rename mutates the row so the
  // refresh-after-rename pin proves the list reflects the dispatch, not a fixture echo.
  store: [
    { name: 'goblin-ambush', effectiveXP: 100, savedAt: '2024-01-01T00:00:00Z' },
    { name: 'dragon-lair', effectiveXP: 1500, savedAt: '2024-01-02T00:00:00Z' },
  ],
  loadEncounters: null,
  renameEncounter: null,
  saveEncounter: null,
  loadEncounter: null,
  updateEncounter: null,
  deleteEncounter: null,
}));

vi.mock('../../services/encounters/encountersService.js', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual, // real formatEncounterName runs through the seam (display names formatted)
    loadEncounters: (...args) => h.loadEncounters(...args),
    saveEncounter: (...args) => h.saveEncounter(...args),
    loadEncounter: (...args) => h.loadEncounter(...args),
    updateEncounter: (...args) => h.updateEncounter(...args),
    deleteEncounter: (...args) => h.deleteEncounter(...args),
    renameEncounter: (...args) => h.renameEncounter(...args),
  };
});

vi.mock('../../hooks/ui/useMonstersData.js', () => ({
  useMonstersData: vi.fn(),
}));

vi.mock('./EncounterGeneratorModal.jsx', () => ({ default: () => null }));
vi.mock('./MonsterCardModal.jsx', () => ({ default: () => null }));
vi.mock('../common/MarkdownPreview.jsx', () => ({
  default: ({ text }) => <div data-testid="markdown-preview">{text}</div>,
}));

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

async function openLoadModal() {
  fireEvent.click(screen.getByRole('button', { name: 'Load' }));
  await waitFor(() => {
    expect(screen.getByRole('button', { name: 'Rename "goblin-ambush"' })).toBeInTheDocument();
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  h.store = [
    { name: 'goblin-ambush', effectiveXP: 100, savedAt: '2024-01-01T00:00:00Z' },
    { name: 'dragon-lair', effectiveXP: 1500, savedAt: '2024-01-02T00:00:00Z' },
  ];
  h.loadEncounters = vi.fn(async (_campaignName) => ({
    encounters: h.store.map((enc) => ({ ...enc })),
  }));
  h.renameEncounter = vi.fn(async (_campaignName, oldName, newName) => {
    const row = h.store.find((enc) => enc.name === oldName);
    if (row) row.name = newName;
    return { success: true };
  });
  h.saveEncounter = vi.fn(async () => ({}));
  h.loadEncounter = vi.fn(async () => ({}));
  h.updateEncounter = vi.fn(async () => ({}));
  h.deleteEncounter = vi.fn(async () => ({}));
});

describe('EncounterBuilder + REAL EncounterModal + REAL hook — rename chain end-to-end (fix#38)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('pen click opens the seeded rename form; submitting dispatches exact service bytes, refreshes the list once, and CLOSES the modal (no confirm — delete-lane parity)', async () => {
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const { container } = mountBuilder();
    await openLoadModal();
    const loadsAtOpen = h.loadEncounters.mock.calls.length; // openLoadModal's fetch

    // #410 reachability: the pen opens the form seeded with the row's raw name
    // and stays inert until submit (pre-fix the gate never opened under the
    // hook's real 'load' mode, so no click could ever reach the dispatcher).
    fireEvent.click(screen.getByRole('button', { name: 'Rename "goblin-ambush"' }));
    expect(screen.getByRole('heading', { name: 'Rename Encounter' })).toBeInTheDocument();
    expect(screen.getByLabelText('New Name')).toHaveValue('goblin-ambush');
    expect(h.renameEncounter).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('New Name'), { target: { value: 'Goblin Remix' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Rename' }));
    });

    // Exact campaign-scoped bytes through builder.handleRenameEncounter → REAL hook.
    expect(h.renameEncounter).toHaveBeenCalledTimes(1);
    expect(h.renameEncounter).toHaveBeenCalledWith('test-campaign', 'goblin-ambush', 'Goblin Remix');
    // No confirm anywhere on the rename lane (fix#36 sibling parity — straight dispatch).
    expect(confirmSpy).not.toHaveBeenCalled();
    // The REAL hook reloaded the list exactly once after the rename.
    expect(h.loadEncounters).toHaveBeenCalledTimes(loadsAtOpen + 1);
    // Success closes the modal (delete-lane parity d4da4ebc1): no stale overlay
    // left to intercept page clicks.
    expect(container.querySelector('.ct-modal-overlay')).not.toBeInTheDocument();

    // Re-opening Load lists the encounter under its NEW formatted name with fresh
    // row actions; the old name is gone and the untouched sibling row remains.
    fireEvent.click(screen.getByRole('button', { name: 'Load' }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Rename "Goblin Remix"' })).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: 'Load "Goblin Remix"' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete "Goblin Remix"' })).toBeInTheDocument();
    expect(screen.queryByText('Goblin Ambush')).not.toBeInTheDocument();
    expect(screen.getByText('Dragon Lair')).toBeInTheDocument();
  });

  // Backlog 2026-10-28-U: single-layer logging fingerprint — the service owns
  // the one console.error (pinned by encountersService.test.js, mocked away
  // here), so a failed rename must produce ZERO app console lines end-to-end
  // through the REAL builder/hook/modal (was two: hook `Failed to rename
  // encounter:` + modal).
  it('failed rename (dup-name) renders the leaf-inline error, keeps the modal open for retry, and NO wrapper logs', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    h.renameEncounter = vi.fn(async () => {
      throw new Error('An encounter with this name already exists');
    });
    const { container } = mountBuilder();
    await openLoadModal();

    fireEvent.click(screen.getByRole('button', { name: 'Rename "goblin-ambush"' }));
    fireEvent.change(screen.getByLabelText('New Name'), { target: { value: 'dragon-lair' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Rename' }));
    });

    // User surface: leaf-owned inline error, modal held open for retry.
    const err = container.querySelector('.encounter-modal-error');
    expect(err).toBeInTheDocument();
    expect(err).toHaveTextContent('An encounter with this name already exists');
    expect(screen.getByLabelText('New Name')).toBeInTheDocument();
    // Single-layer logging: neither the builder, the hook, nor the modal wrapper console.errored.
    expect(errSpy).not.toHaveBeenCalled();
  });
});