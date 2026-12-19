// @maintained-by-ai 2026-12-18
// PP60 row 6 (fixpass#755): the Durable feat's minimum hit-die recovery floor —
// "When you roll a Hit Die to regain hit points, the minimum number of hit
// points you regain from the roll equals twice your Constitution modifier
// (minimum of 2)" (feats.json 'min_hp_recovery_hit_die'). The short-rest Hit Die
// lane (handleRollOne / handleRollAll) applies the floor; the floor VALUE rides
// the row's OWN bonusExpression ("2 * CON modifier_min_2" — the owner-ratified
// token shape + the _min_ clamp idiom) through the REAL engine evaluator, so
// this file passes the evaluator through instead of stubbing it (a stub would
// tautologically pin the mock). Pins: floor applies WITH the feat, doesn't
// without, exact recovery values, the min-2 face, Roll All flooring every die,
// and the loud console.error (never a silent NaN) on an unresolvable row.
// Rest math itself lives in restRules-* and is mocked here exactly as the
// sibling ShortRestModal tests do. Turn-based only; no game timers.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import ShortRestModal from './ShortRestModal.jsx';

const getRuntimeValueMock = vi.fn(() => null);

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
  useRuntimeValue: vi.fn(() => null),
  getRuntimeValue: vi.fn((...args) => getRuntimeValueMock(...args)),
  setRuntimeValue: vi.fn(),
  setRuntimeBatch: vi.fn(),
}));

// rollDice → 1 per die: keeps the base recovery (max(1, roll + CON)) BELOW the
// Durable floor so every floor-application pin discriminates, and lands the
// min-2 face (CON 0 → base 1, floor 2). The real module's other exports ride
// through importOriginal — the real evaluator's isRollableDiceFormula needs
// canRollExpression (the sibling files' rollDice-only mock would break it).
vi.mock('../../services/dice/diceRoller.js', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    rollDice: vi.fn((count, _die) => ({ total: count * 1, rolls: Array(count).fill(1) })),
  };
});

vi.mock('../../services/rules/effects/restRules.js', () => ({
  getHitDieSize: vi.fn(() => 8),
  computeHitDieRecovery: vi.fn((roll, conBonus) => Math.max(1, roll + conBonus)),
  getShortRestResourceLabels: vi.fn(() => []),
  applyShortRest: vi.fn(async () => ({})),
}));

vi.mock('../../services/character/classFeatures.js', () => ({
  getClassFeatures: vi.fn(() => ({})),
}));

// The floor resolves through the REAL engine evaluator — the lane reads the
// row's bonusExpression ("CON modifier" token + _min_ clamp), which is the
// behavior under test, not a mock detail.
vi.mock('../../services/combat/automation/automationService.js', async () => {
  const expressions = await import('../../services/combat/automation/automationExpressions.js');
  return { evaluateAutoExpression: expressions.evaluateAutoExpression };
});

vi.mock('../../services/rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(() => Promise.resolve(null)),
}));

vi.mock('../../services/rules/combat/applyHealing.js', () => ({
  applyHealingToTarget: vi.fn(() => null),
}));

vi.mock('../../services/ui/dataLoader.js', () => ({
  loadSpellData: vi.fn(() => Promise.resolve([])),
}));

vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve({})),
}));

vi.mock('./modals/shared/CreatureSelectionModal.jsx', () => ({
  default: () => null,
}));

const mockCampaignName = 'test-campaign';

// The collected Durable passive exactly as the collector builds it (the
// passive.js passive_buff envelope carries the row's bonusExpression verbatim;
// rules.js addFeatFeatures feeds the disk feat row through the same path).
const DURABLE_PASSIVE = {
  type: 'passive_buff',
  name: 'Durable',
  effect: 'min_hp_recovery_hit_die',
  bonusExpression: '2 * CON modifier_min_2',
  hasAutomation: true,
};

function createPlayerStats(overrides = {}) {
  return {
    name: 'Thorin',
    level: 5,
    hitPoints: 45,
    proficiency: 3,
    abilities: [
      { name: 'Constitution', bonus: 2 },
      { name: 'Charisma', bonus: 3 },
      { name: 'Wisdom', bonus: 2 },
    ],
    class: { name: 'Cleric', major: { name: 'Cleric' } },
    automation: { passives: [], actions: [] },
    spellAbilities: {
      spell_slots_level_1: 4,
      spell_slots_level_2: 3,
      spells: [{ name: 'Healing Word', prepared: 'Prepared' }],
    },
    inventory: { equipped: [] },
    ...overrides,
  };
}

function renderModal(overrides = {}) {
  render(
    <ShortRestModal
      playerStats={createPlayerStats(overrides)}
      campaignName={mockCampaignName}
      onClose={vi.fn()}
      onComplete={vi.fn()}
    />
  );
}

const rollOne = () => fireEvent.click(screen.getByRole('button', { name: /Roll One/ }));
const rollAll = () => fireEvent.click(screen.getByRole('button', { name: /Roll All/ }));

function recoveredTotal() {
  return Number(screen.getByText(/Total HP Recovered:/).closest('p').textContent.replace(/[^\d]/g, ''));
}

describe('ShortRestModal — Durable hit-die floor (PP60 row 6)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('applies the floor WITH the feat: CON 2 → floor max(2, 2×2)=4 lifts the base recovery (roll 1 + CON 2 = 3) to 4', () => {
    renderModal({ automation: { passives: [DURABLE_PASSIVE], actions: [] } });
    rollOne();
    expect(recoveredTotal()).toBe(4);
  });

  it('does NOT apply the floor without the feat: the same roll heals the base 3', () => {
    renderModal();
    rollOne();
    expect(recoveredTotal()).toBe(3);
  });

  it('exact value tracks the row: CON 3 → floor 6 over base 4', () => {
    renderModal({
      abilities: [{ name: 'Constitution', bonus: 3 }],
      automation: { passives: [DURABLE_PASSIVE], actions: [] },
    });
    rollOne();
    expect(recoveredTotal()).toBe(6);
  });

  it('min-2 face: CON 0 → floor 2 (the rule\'s minimum) over base 1', () => {
    renderModal({
      abilities: [{ name: 'Constitution', bonus: 0 }],
      automation: { passives: [DURABLE_PASSIVE], actions: [] },
    });
    rollOne();
    expect(recoveredTotal()).toBe(2);
  });

  it('resolves the floor from the ROW expression, not a hardcode: a 3×CON row floors higher (CON 2 → 6)', () => {
    renderModal({
      automation: {
        passives: [{ ...DURABLE_PASSIVE, bonusExpression: '3 * CON modifier_min_2' }],
        actions: [],
      },
    });
    rollOne();
    expect(recoveredTotal()).toBe(6);
  });

  it('Roll All floors EVERY die: level 5 → 5 dice × floor 4 = 20, then disarms', () => {
    renderModal({ automation: { passives: [DURABLE_PASSIVE], actions: [] } });
    rollAll();
    expect(recoveredTotal()).toBe(20);
    expect(screen.getByRole('button', { name: /Roll One/ })).toBeDisabled();
  });

  it('an unresolvable row expression refuses the floor LOUDLY (console.error, never a silent NaN): base recovery stands', () => {
    renderModal({
      automation: { passives: [{ ...DURABLE_PASSIVE, bonusExpression: 'abc' }], actions: [] },
    });
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      rollOne();
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        '[ShortRestModal] Durable floor expression could not be resolved:', 'abc',
      );
      expect(recoveredTotal()).toBe(3);
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });
});