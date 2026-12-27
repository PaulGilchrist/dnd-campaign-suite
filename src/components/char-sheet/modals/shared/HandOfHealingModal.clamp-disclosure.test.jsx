// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 22:14:13
// Roll-line arithmetic charter (delegated from HandOfHealingModal.test.jsx):
// the result-stage breakdown line must RECONCILE — the printed operands and
// the disclosed total tell one coherent story.
//   AC1 (clamped, raw roll total > missing HP): the line names the raw operand
//     sum as "rolled" beside the cap disclosure with the target's pre-heal HP
//     (`2d6 + 3: 6 + 2 + 3 = 11 rolled — capped at 9 HP restored (Goblin was
//     at 4/13 HP)`); the applied number is the single <strong> of the line.
//   AC2 (unclamped): formula, dice and bonus sum exactly to the HP restored
//     with no cap/rolled copy — whether the heal lands below maximum or
//     exactly on it (raw === applied is NOT clamped; hitting max alone never
//     triggers the disclosure).
// 2026-12-26 trim (audit): four tests consolidated into two — the single-die
// clamped face folded into the multi-die clamped pin (its operand-join leg is
// pinned by HandOfHealingModal.test.jsx's span rows and AC2 row 1, its
// total-span leg by .restored-hp-honesty.test.jsx), and the two unclamped
// faces merged into one parameterized row pair. The operand-sum reduce/
// startsWith self-checks were dropped as subsumed by the exact full-line pin.
// Honesty laws (the raw number is labeled "rolled", never "restored"; the
// Already-at-full-HP annotation at zero) live in .restored-hp-honesty.test.jsx.
// Display-only: spend, clamp math and ledger bytes belong to the healingHandler
// lanes. Mock set mirrors HandOfHealingModal.cla159.test.jsx.
import { render } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import HandOfHealingModal from './HandOfHealingModal.jsx';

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

// Result-stage payload face, matching the real healingHandler.performMonkHeal
// payload shape (healAmount always equals sum(rolls) + bonus; HealingRollLine
// derives the raw roll from the printed operands, never from healAmount).
function makeResolvedProps(overrides = {}) {
  return {
    healName: 'Hand of Healing',
    monkName: 'Disciplined_Monk',
    campaignName: 'test-campaign',
    pending: false,
    targetName: 'Goblin',
    formula: '1d12 + 7 + 2',
    rolls: [9],
    bonus: 9,
    healAmount: 18,
    actualHeal: 5,
    targetCurrentHp: 7,
    targetMaxHp: 7,
    hasPhysiciansTouch: false,
    onClose: vi.fn(),
    ...overrides,
  };
}

function rollDetailsText() {
  return document.querySelector('.healing-roll-details').textContent;
}

function totalText() {
  return document.querySelector('.healing-total').textContent;
}

describe('HandOfHealingModal clamped-roll disclosure', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('AC1: a clamped heal prints one reconciling line — operands sum to the raw roll, the cap discloses the pre-heal HP, and the applied number is the single strong', () => {
    // Multi-die face (the live repro family): dice 6 + 2 with the +3 bonus
    // roll 11 raw on a 4/13 target (missing 9) → 9 applied, 13/13 after.
    render(<HandOfHealingModal {...makeResolvedProps({
      formula: '2d6 + 3',
      rolls: [6, 2],
      bonus: 3,
      healAmount: 11,
      actualHeal: 9,
      targetCurrentHp: 13,
      targetMaxHp: 13,
    })} />);

    expect(rollDetailsText()).toBe(
      '2d6 + 3: 6 + 2 + 3 = 11 rolled \u2014 capped at 9 HP restored (Goblin was at 4/13 HP)'
    );
    // The applied (ledger) number is the ONLY <strong> of the line.
    const strongs = document.querySelectorAll('.healing-total strong');
    expect(strongs).toHaveLength(1);
    expect(strongs[0].textContent).toBe('9');
  });

  it.each([
    ['lands below maximum',
      { rolls: [4], healAmount: 13, actualHeal: 13, targetCurrentHp: 33, targetMaxHp: 47 },
      '1d12 + 7 + 2: 4 + 9 = 13 HP restored'],
    ['lands EXACTLY on maximum (raw equals applied — not clamped)',
      { formula: '1d12 + 3', rolls: [2], bonus: 3, healAmount: 5, actualHeal: 5, targetCurrentHp: 7, targetMaxHp: 7 },
      '1d12 + 3: 2 + 3 = 5 HP restored'],
  ])('AC2: an unclamped heal reconciles plainly — %s', (_label, overrides, expectedText) => {
    render(<HandOfHealingModal {...makeResolvedProps(overrides)} />);

    expect(rollDetailsText()).toBe(expectedText);
    expect(totalText()).not.toContain('capped');
    expect(totalText()).not.toContain('rolled');
  });
});