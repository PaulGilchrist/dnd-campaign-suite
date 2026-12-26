// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-04
// Improvement pin (2026-12-04 backlog, HoH result stage): the roll breakdown
// line must reconcile with its total.
//   AC1 (clamped): when raw roll total > missing HP, the line shows the raw
//     rolled total AND an explicit clamp disclosure naming the target's
//     pre-heal HP — `1d12 + 7 + 2: 9 + 9 = 18 rolled — capped at 5 HP restored
//     (Goblin was at 2/7 HP)` — and the printed operands sum to the disclosed
//     raw number.
//   AC2 (unclamped): die formula, rolled values and bonus sum exactly to the
//     HP restored, no opaque mismatch.
// Honesty laws inherited from .restored-hp-honesty.test.jsx (the raw number is
// labeled "rolled", never "restored"; the single <strong> is actualHeal) stay
// pinned there. Display-only: spend, clamp math and ledger bytes belong to the
// healingHandler lanes.
// Mock set mirrors HandOfHealingModal.cla159.test.jsx.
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

// The live repro face (2026-12-04 backlog): 1d12 + 7 (WIS) + 2 (Disciplined
// Mind), dice 9 → raw 18 on a 2/7 Goblin — clamped to 5 (2 → 7).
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

  it('AC1: a clamped heal names the raw rolled total and the cap with the target\'s pre-heal HP', () => {
    render(<HandOfHealingModal {...makeResolvedProps()} />);

    expect(rollDetailsText()).toBe(
      '1d12 + 7 + 2: 9 + 9 = 18 rolled \u2014 capped at 5 HP restored (Goblin was at 2/7 HP)'
    );
    // The applied (ledger) number stays the single strong of the line.
    expect(document.querySelectorAll('.healing-total strong')).toHaveLength(1);
    expect(document.querySelector('.healing-total strong').textContent).toBe('5');
  });

  it('AC1: the printed operands reconcile with the disclosed raw total and the cap lands on missing HP', () => {
    // Multi-die face: dice 6 + 2 with the +3 bonus rolls 11 raw on a 4/13
    // target (missing 9) → 9 applied, 13/13 after.
    render(<HandOfHealingModal {...makeResolvedProps({
      formula: '2d6 + 3',
      rolls: [6, 2],
      bonus: 3,
      healAmount: 11,
      actualHeal: 9,
      targetCurrentHp: 13,
      targetMaxHp: 13,
    })} />);

    expect(totalText()).toBe(
      ' = 11 rolled \u2014 capped at 9 HP restored (Goblin was at 4/13 HP)'
    );
    // Arithmetic self-check: the operands between ": " and " =" sum to the
    // disclosed raw number, and the applied (strong) number equals exactly the
    // missing HP named in the disclosure.
    const [formula, line] = rollDetailsText().split(': ');
    const [operands, tail] = line.split(' = ');
    expect(formula).toBe('2d6 + 3');
    expect(operands).toBe('6 + 2 + 3');
    const operandSum = operands.split(' + ').reduce((s, v) => s + Number(v), 0);
    expect(operandSum).toBe(11);
    expect(line.startsWith('6 + 2 + 3 = 11 rolled')).toBe(true); // raw named
    const applied = Number(document.querySelector('.healing-total strong').textContent);
    const [pre, max] = tail.match(/was at (\d+)\/(\d+) HP/).slice(1).map(Number);
    expect(applied).toBe(max - pre); // applied = the missing HP (raw exceeds it → cap bites)
    expect(pre + applied).toBe(max); // post-heal lands on maximum
    expect(tail).toContain('capped at 9 HP restored');
  });

  it('AC2: an unclamped heal reconciles plainly — operands sum to the HP restored, no cap copy', () => {
    // dice 4 + bonus 9 = 13 restored onto 20/47 → 33/47.
    render(<HandOfHealingModal {...makeResolvedProps({
      rolls: [4],
      actualHeal: 13,
      healAmount: 13,
      targetCurrentHp: 33,
      targetMaxHp: 47,
    })} />);

    expect(rollDetailsText()).toBe('1d12 + 7 + 2: 4 + 9 = 13 HP restored');
    expect(totalText()).not.toContain('capped');
    expect(totalText()).not.toContain('rolled');
    expect(document.querySelector('.healing-total strong').textContent).toBe('13');
  });

  it('AC2 boundary: a heal that lands EXACTLY on maximum is not treated as clamped', () => {
    render(<HandOfHealingModal {...makeResolvedProps({
      formula: '1d12 + 3',
      rolls: [2],
      bonus: 3,
      actualHeal: 5,
      healAmount: 5,
      targetCurrentHp: 7,
      targetMaxHp: 7,
    })} />);

    expect(rollDetailsText()).toBe('1d12 + 3: 2 + 3 = 5 HP restored');
    expect(totalText()).not.toContain('capped');
  });
});
