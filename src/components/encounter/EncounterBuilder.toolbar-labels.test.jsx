// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 13:19:44
/* Lane — EncounterBuilder toolbar accessible-NAME contract (2026-11-16 WK
 * backlog regression pin). Toolbar icons are decorative <i aria-hidden="true">
 * siblings of space-free label nodes, so every toolbar button's accessible name
 * is EXACTLY its visible words: no icon-leading space in textContent, no
 * overriding aria-label. Pinned here for all six buttons — Save (Update when a
 * saved encounter is bound), Load, Generate, Reset (bound mode only), and
 * Join Encounter (drafted only) — via getByRole(name, exact), absence of
 * aria-label, byte-exact textContent, and the aria-hidden icon.
 * Trimmed 2026-12-28 (4 tests → 2): the empty-gate Save-click leg is owned by
 * empty-save-gate.test.jsx (stronger: role=alert, no toast, no update call,
 * alert-clears-on-draft, Update leg); the Load-opens-modal leg by
 * auto-open-load.test.jsx; the Join selection gate by remaining.test.jsx (both
 * directions); the Reset detach leg by reset-encounter.test.jsx (full wipe +
 * Save reverts to textContent 'Save' + title). Owned elsewhere — do NOT
 * duplicate: kit tiers/classes (kit-classes), load hydrate (load-encounter),
 * save/update dispatch (additional-interactions, update-save-*). Harness
 * mirrors EncounterBuilder.reset-encounter.test.jsx; the encounterGenerator
 * mock was dropped — remaining.test.jsx proves the real module is pure and
 * import-safe for this mount. */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

// Only the load GET is driven/asserted here; the rest are inert seam stubs.
const h = vi.hoisted(() => ({
  loadEncounterData: vi.fn(),
}));

vi.mock('../../hooks/ui/useMonstersData.js', () => ({
  useMonstersData: vi.fn(),
}));

vi.mock('../../hooks/management/useEncounterManagement.js', async () => {
  const React = await import('react');
  // Named `use...` so rules-of-hooks accepts the internal useState calls;
  // real useState drives genuine Load-modal re-renders (reset-encounter pattern).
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
      loadEncounterData: h.loadEncounterData,
      deleteEncounterAction: vi.fn(),
      renameEncounterAction: vi.fn(),
    };
  }
  return { default: useEncounterManagement };
});

// viewingMonster lives in the runtime store but is never driven by this lane.
vi.mock('../../hooks/runtime/useSyncedState.js', async () => {
  const React = await import('react');
  return {
    useSyncedState: (_key, _prop, initial) => React.useState(initial),
  };
});

// Heavy stat-block modal never opens here.
vi.mock('./MonsterCardModal.jsx', () => ({ default: () => null }));

// Sever network seams (never invoked by this lane).
vi.mock('../../services/encounters/encounterToInitiative.js', () => ({
  addMonstersToInitiative: vi.fn(async () => {}),
}));
vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn(async () => {}),
}));

import EncounterBuilder from './EncounterBuilder.jsx';
import { useMonstersData } from '../../hooks/ui/useMonstersData.js';

const CAMPAIGN = 'test-campaign';
const CHARACTERS = [{ name: 'Thorin', level: 5 }];
const MONSTERS = [
  { index: 'goblin', name: 'Goblin', xp: 50, challenge_rating: 0.25, type: 'humanoid', environments: ['forest'] },
  { index: 'orc', name: 'Orc', xp: 100, challenge_rating: 0.5, type: 'humanoid', environments: ['hill'] },
];

function mountBuilder() {
  useMonstersData.mockReturnValue({
    monsters: MONSTERS.map((m) => ({ ...m, environments: [...m.environments] })),
    loading: false,
  });
  return render(
    <EncounterBuilder
      campaignName={CAMPAIGN}
      characters={CHARACTERS.map((c) => ({ ...c }))}
      onJoinEncounter={vi.fn()}
    />
  );
}

/** Exact-name + decorativity contract for one toolbar button. */
function expectCleanLabel(name) {
  const btn = screen.getByRole('button', { name, exact: true });
  // No aria-label overriding the visible words any more.
  expect(btn).not.toHaveAttribute('aria-label');
  // textContent is EXACTLY the label — no icon-leading/trailing space.
  expect(btn.textContent).toBe(name);
  const icon = btn.querySelector('i');
  expect(icon).not.toBeNull();
  expect(icon).toHaveAttribute('aria-hidden', 'true');
  return btn;
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
});

describe('EncounterBuilder — toolbar exact accessible names', () => {
  it('create mode: Save/Load/Generate are clean exact-name buttons, Reset absent, the old "Save encounter" name misses, and a drafted Join joins the clean family', () => {
    mountBuilder();
    expectCleanLabel('Save');
    expectCleanLabel('Load');
    expectCleanLabel('Generate');
    expect(screen.queryByRole('button', { name: 'Reset', exact: true })).toBeNull();
    // The old overriding aria-labels are gone: name 'Save encounter' must miss.
    expect(screen.queryByRole('button', { name: 'Save encounter' })).toBeNull();
    // Join is drafted-only (selection gate: remaining.test.jsx); its LABEL contract lives here.
    expect(screen.queryByRole('button', { name: 'Join Encounter', exact: true })).toBeNull();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select Goblin' }));
    expectCleanLabel('Join Encounter');
  });

  it('bound mode: loading an encounter flips Save to exact Update and arms exact Reset — both clean, create-mode Save name retired', async () => {
    h.loadEncounterData.mockResolvedValue({
      selectedMonsters: [{ index: 'goblin', qty: 1 }],
      description: '',
      effectiveXP: 50,
    });
    mountBuilder();
    fireEvent.click(screen.getByRole('button', { name: 'Load', exact: true }));
    fireEvent.click(screen.getByRole('button', { name: 'Load "test-encounter"' }));
    await waitFor(() => {
      expectCleanLabel('Update');
      expectCleanLabel('Reset');
    });
    // The create-mode Save name is fully replaced while an encounter is bound.
    expect(screen.queryByRole('button', { name: 'Save', exact: true })).toBeNull();
  });
});