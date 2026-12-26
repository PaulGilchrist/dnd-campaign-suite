// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
//
// HoH pre-spend-at-full-HP improve — picker refusal-note face. The commit-time
// capacity gate (healingHandler.performMonkHeal) turns a full-HP confirm into
// { refusal } with ZERO Focus spent; HandOfHealingModal keeps the picker OPEN
// (pending && !result) and renders the note inline (.healing-restriction-note —
// the same global copy style d595cff2c shipped for the Healing-Light
// noHealCapacity gate). Owned here: BOTH picker commit doors — a target pick
// and `Heal self` — route through the one runHeal refusal branch, and the
// refusal is not a dead end: a later damaged-target confirm still swaps in the
// honest result. Adjacent faces pinned elsewhere, never restated: echo-triggered
// refusal re-rides with zero store writes (live-hp-echo / live-cs-hp-echo),
// self-door commit routing to runHeal(monkName) (picker-dismiss), exact payload
// swap rendering (cla159), clamped actualHeal copy (restored-hp-honesty),
// dialog tier per stage (dialog-semantics).

import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import HandOfHealingModal from './HandOfHealingModal.jsx';

// Mock set mirrors HandOfHealingModal.cla159.test.jsx.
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

const fullTarget = { name: 'Fighting_Rogue', type: 'player', currentHp: 143, maxHp: 143 };
const woundedTarget = { name: 'Bandit 1', type: 'monster', currentHp: 1, maxHp: 11 };

// Matches the real healingHandler.performMonkHeal return shape (clamped
// actualHeal rides the audit-honesty law pinned by restored-hp-honesty).
const healResultPayload = {
  targetName: 'Bandit 1',
  formula: '1d12 + 7',
  rolls: [5],
  bonus: 7,
  healAmount: 12,
  actualHeal: 10,
  targetCurrentHp: 11,
  targetMaxHp: 11,
};

function makePendingProps(overrides = {}) {
  return {
    healName: 'Hand of Healing',
    monkName: 'Disciplined_Monk',
    campaignName: 'test-campaign',
    pending: true,
    creatureTargets: [fullTarget, woundedTarget],
    confirmHeal: vi.fn().mockResolvedValue(null),
    onClose: vi.fn(),
    ...overrides,
  };
}

// Both picker commit doors funnel into the ONE runHeal refusal branch:
// onPick(targetName) and onSkip → runHeal(monkName). The self-door's
// confirmHeal(monkName) routing itself is pinned by picker-dismiss.
const REFUSAL_DOORS = [
  {
    door: 'picking the full-HP target',
    refusal: 'Fighting_Rogue is already at full HP. No focus spent.',
    commit: () => {
      fireEvent.click(screen.getByText('Fighting_Rogue'));
      fireEvent.click(screen.getByRole('button', { name: 'Heal' }));
    },
  },
  {
    door: 'Heal self on the full-HP monk',
    refusal: 'Disciplined_Monk is already at full HP. No focus spent.',
    commit: () => fireEvent.click(screen.getByRole('button', { name: 'Heal self' })),
  },
];

describe('HandOfHealingModal picker refusal note (REFUSE PRE-SPEND)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each(REFUSAL_DOORS)(
    'a refusal via $door renders the inline note, keeps the picker open, and never shows a result or error',
    async ({ refusal, commit }) => {
      const confirmHeal = vi.fn().mockResolvedValue({ refusal });
      render(<HandOfHealingModal {...makePendingProps({ confirmHeal })} />);

      commit();

      const note = await screen.findByText(refusal);
      expect(note).toHaveClass('healing-restriction-note');
      expect(screen.getByText('Choose target for Hand of Healing')).toBeInTheDocument();
      // Refusal is neither the result stage nor the error stage.
      expect(screen.queryByText(/HP restored/)).not.toBeInTheDocument();
      expect(screen.queryByText(/Healing failed to resolve/)).not.toBeInTheDocument();
    },
  );

  it('a refusal does not dead-end the picker: a later damaged-target confirm swaps in the honest result and clears the note', async () => {
    const confirmHeal = vi.fn()
      .mockResolvedValueOnce({ refusal: 'Fighting_Rogue is already at full HP. No focus spent.' })
      .mockResolvedValueOnce(healResultPayload);
    render(<HandOfHealingModal {...makePendingProps({ confirmHeal })} />);

    // Refusal leg: the full-HP target is refused, the picker stays open.
    fireEvent.click(screen.getByText('Fighting_Rogue'));
    fireEvent.click(screen.getByRole('button', { name: 'Heal' }));
    await screen.findByText('Fighting_Rogue is already at full HP. No focus spent.');

    // Recovery leg: the wounded target still commits and swaps the picker for
    // the result rendered from the payload (exact heading per cla159's copy).
    fireEvent.click(screen.getByText('Bandit 1'));
    fireEvent.click(screen.getByRole('button', { name: 'Heal' }));

    await screen.findByText('Healing—Bandit 1 (11 / 11 HP)');
    expect(screen.getByText(/HP restored/)).toBeInTheDocument();
    // The refusal note is gone with the picker shell it rode.
    expect(screen.queryByText('Fighting_Rogue is already at full HP. No focus spent.')).not.toBeInTheDocument();
  });
});