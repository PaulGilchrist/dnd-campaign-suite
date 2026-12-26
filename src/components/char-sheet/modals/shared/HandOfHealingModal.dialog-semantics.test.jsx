// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// Dialog-semantics pin for HandOfHealingModal: all three top-level stages
// (picker / result / error) borrow .short-rest-modal for a NON-rest flow, so
// each shell must carry the ShortRestModal tier (bc409413d): role="dialog" +
// aria-modal="true" + aria-labelledby → its visible heading. One test per
// distinct stage surface, each entered through its real path: picker at mount,
// result via the commit swap (this lane also pins the result stage's unique
// Done→onClose), error via a failed confirmHeal. Mutually-exclusive stages
// never co-mount, so the single-dialog assertion is the pin. Exact-string
// name matchers keep the three dialogs distinguishable (the picker's name
// CONTAINS the heal name, a loose regex would match both).
// Owned elsewhere, never restated here: the commit contract (exact name,
// single spend, zero direct writes/log rows) — .cla159.test.jsx; the honest
// label set + zero-spend dismiss lanes — .picker-dismiss.test.jsx; result-
// stage mount rendering + Escape — main .test.jsx.
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import HandOfHealingModal from './HandOfHealingModal.jsx';

// Mock set mirrors HandOfHealingModal.cla159.test.jsx exactly.
vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => []),
  setRuntimeValue: vi.fn(),
  useRuntimeValue: vi.fn(() => null), // display-echo subscription seam (return value unused by the heal modals)
}));

vi.mock('../../../../services/ui/utils.js', () => ({
  default: { getName: (n) => (n || '').trim() },
}));

vi.mock('../../../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => ({ creatures: [] })),
}));

const monkTarget = { name: 'Disciplined_Monk', type: 'player', currentHp: 183, maxHp: 183 };
const banditTarget = { name: 'Bandit 1', type: 'monster', currentHp: 1, maxHp: 11 };

const healResultPayload = {
  targetName: 'Bandit 1',
  formula: '1d12 + 7',
  rolls: [5],
  bonus: 7,
  healAmount: 12,
  actualHeal: 12,
  targetCurrentHp: 11,
  targetMaxHp: 11,
};

function makePendingProps(overrides = {}) {
  return {
    healName: 'Hand of Healing',
    monkName: 'Disciplined_Monk',
    campaignName: 'test-campaign',
    pending: true,
    creatureTargets: [monkTarget, banditTarget],
    confirmHeal: vi.fn().mockResolvedValue(healResultPayload),
    onClose: vi.fn(),
    ...overrides,
  };
}

// Exactly one dialog root exists, it IS the borrowed .short-rest-modal shell,
// and its accessible name resolves via aria-labelledby → a visible heading
// inside the shell (the name computation excludes hidden nodes, so the
// getByRole name match already proves visibility — no class/tag probes).
function expectDialogTier(name) {
  const dialogs = document.querySelectorAll('[role="dialog"]');
  expect(dialogs).toHaveLength(1);
  const shell = dialogs[0];
  expect(shell.classList.contains('short-rest-modal')).toBe(true);
  expect(shell.getAttribute('aria-modal')).toBe('true');
  const labelledBy = shell.getAttribute('aria-labelledby');
  expect(labelledBy).toBeTruthy();
  const heading = document.getElementById(labelledBy);
  expect(heading).not.toBeNull();
  expect(shell.contains(heading)).toBe(true);
  expect(screen.getByRole('dialog', { name })).toBe(shell);
}

describe('HandOfHealingModal dialog semantics', () => {
  it('picker stage: the borrowed shell is the live [role="dialog"] labelled by the picker title', () => {
    render(<HandOfHealingModal {...makePendingProps()} />);
    expectDialogTier('Choose target for Hand of Healing');
  });

  it('commit swaps the picker for the tiered result dialog, and Done closes it', async () => {
    const onClose = vi.fn();
    render(<HandOfHealingModal {...makePendingProps({ onClose })} />);

    // Picker: pick + confirm commits through confirmHeal (contract owned by
    // .cla159); the exact-name wait gates on the RESULT stage, since the
    // picker's name merely contains the heal name.
    fireEvent.click(screen.getByText('Bandit 1'));
    fireEvent.click(screen.getByRole('button', { name: 'Heal' }));
    await waitFor(() => expectDialogTier('Hand of Healing'));

    // Result: Done → onClose, exactly once.
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('error stage: a failed confirmHeal still renders the tiered [role="dialog"] with the heal-name heading', async () => {
    render(<HandOfHealingModal {...makePendingProps({ confirmHeal: vi.fn().mockResolvedValue(null) })} />);
    fireEvent.click(screen.getByRole('button', { name: 'Heal self' }));
    await waitFor(() => expectDialogTier('Hand of Healing'));
  });
});
