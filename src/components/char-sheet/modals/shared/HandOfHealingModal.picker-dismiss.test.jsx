// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 13:45:30
//
// improve hoh-picker-skip-semantics (LC 2026-11-14 backlog): the HoH picker's
// `Skip` button did NOT dismiss — it self-healed the monk through the real
// commit lane (`runHeal(monkName)`, focus spend when damaged) while Escape was
// the only close. Pins the honest label set (`Heal self` + a distinct
// zero-spend `Cancel`, NO `Skip`) and the door ROLES: both dismiss doors
// (Cancel, Escape) close with ZERO confirmHeal / ZERO runtime write / ZERO log
// row, while `Heal self` commits and never dismisses.
// 2026-12-28 (audit trim): the Cancel and Escape rows consolidated into one
// parameterized door test — identical zero-spend assertions, distinct triggers.
// The Escape iteration's onClose times(1) is the SINGLE-FIRE pin: STM's window
// Escape lane must stand down behind the host's preventDefault (HandOfHealingModal.jsx:399-404)
// or onClose double-fires — the main .test.jsx Escape row cannot catch that
// (result stage mounts no STM lane). The `Heal self` row keeps
// confirmHeal(monkName) as the degenerate-pass guard; the latch/single-dispatch/
// settle strength of that lane lives in .double-press.test.jsx, and cla159's
// onClose-not-called leg is the CTA door — the self-door never-dismisses leg
// (a commit door that also closed the picker would lose the result stage; a
// test host never unmounts, so only this row's onClose assertion catches it)
// is pinned HERE.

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

import * as useRuntimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as logService from '../../../../services/ui/logService.js';

const monkTarget = { name: 'Disciplined_Monk', type: 'player', currentHp: 171, maxHp: 183 };
const banditTarget = { name: 'Bandit 1', type: 'monster', currentHp: 1, maxHp: 11 };

function makePendingProps(overrides = {}) {
  return {
    healName: 'Hand of Healing',
    monkName: 'Disciplined_Monk',
    campaignName: 'test-campaign',
    pending: true,
    creatureTargets: [monkTarget, banditTarget],
    confirmHeal: vi.fn().mockResolvedValue(null),
    onClose: vi.fn(),
    ...overrides,
  };
}

describe('HandOfHealingModal picker — honest door roles', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useRuntimeState.getRuntimeValue.mockReturnValue([]);
  });

  it('picker shows NO `Skip`: self-heal is `Heal self` and a distinct `Cancel` is present', () => {
    render(<HandOfHealingModal {...makePendingProps()} />);

    expect(screen.getByText('Choose target for Hand of Healing')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Skip' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Heal self' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    // The commit lanes are unchanged: pick + Heal still confirm-heals.
    expect(screen.getByRole('button', { name: 'Heal' })).toBeInTheDocument();
  });

  it.each([
    ['Cancel click', () => fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))],
    ['Escape keydown', () => fireEvent.keyDown(document, { key: 'Escape' })],
  ])('the %s dismisses with ZERO focus spend, ZERO heal, ZERO writes/log rows', (_label, dismiss) => {
    const confirmHeal = vi.fn();
    const onClose = vi.fn();
    render(<HandOfHealingModal {...makePendingProps({ confirmHeal, onClose })} />);

    dismiss();

    // times(1) on BOTH doors: the Escape row additionally pins the host's
    // preventDefault single-fire law against STM's window Escape lane.
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(confirmHeal).not.toHaveBeenCalled();
    expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
    expect(logService.addEntry).not.toHaveBeenCalled();
  });

  it('`Heal self` is a commit door, not a dismiss: routes runHeal(monkName) and never closes the picker', () => {
    const confirmHeal = vi.fn().mockResolvedValue({
      targetName: 'Disciplined_Monk',
      formula: '1d12 + 7',
      rolls: [5],
      bonus: 7,
      actualHeal: 12,
      targetCurrentHp: 171,
      targetMaxHp: 183,
    });
    const onClose = vi.fn();
    render(<HandOfHealingModal {...makePendingProps({ confirmHeal, onClose })} />);

    fireEvent.click(screen.getByRole('button', { name: 'Heal self' }));

    expect(confirmHeal).toHaveBeenCalledWith('Disciplined_Monk');
    expect(onClose).not.toHaveBeenCalled();
  });
});