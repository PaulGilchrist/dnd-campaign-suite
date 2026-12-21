// @maintained-by-ai 2026-12-14
// Wiring-only lane for SaveAttackAoeModal: pins that the modal applies the SHARED
// trap-blocking core (TRAP_BLOCKING_EFFECTS / trapEffectBlocksAttack imported from
// AreaEffectTargetModalBase.jsx — pass #1992 clone dedup) through its own
// isTargetExcludedByTraps → buildEligibleTargets gate, driven through the REAL
// CreatureSelectionModal picker (no component stub — overlay lane is inert here:
// no targetName on playerStats). The core's own logic (same-source cage semantics,
// per-key membership) is owned by AreaEffectTargetModalBase.targets.test.jsx —
// this lane must NOT re-test it.

import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import SaveAttackAoeModal from './SaveAttackAoeModal.jsx';

// ── Mocked modules (services only — writes/network kept out of the harness) ──

vi.mock('../../../../services/dice/diceRoller.js', async (importActual) => ({
  ...(await importActual()),
  rollExpression: vi.fn(() => ({ total: 10, rolls: [10], modifier: 0, formula: '1d20' })),
  rollExpressionMaximized: vi.fn(() => ({ total: 10, rolls: [10], modifier: 0, formula: '1d20', maximized: true })),
}));

vi.mock('../../../../services/combat/automation/automationExpressions.js', () => ({
  resolveScaling: vi.fn(() => ({})),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../../services/combat/conditions/savePromptService.js', () => ({
  sendSavePrompt: vi.fn(),
}));

vi.mock('../../../../services/rules/combat/applyDamage.js', () => ({
  resolveSaveLaneDefenses: vi.fn(async ({ creature }) => ({ resistances: creature?.resistances || [], immunities: creature?.immunities || [] })),
  applyDamageToTarget: vi.fn(),
  computeDamageAfterSave: vi.fn((raw, _success, dcSuccess) => {
    if (!_success) return raw;
    return dcSuccess === 'half' ? Math.floor(raw / 2) : 0;
  }),
  computeDamageAfterEvasion: vi.fn((raw, _success, dcSuccess) => {
    return dcSuccess === 'half' ? Math.floor(raw / 2) : raw;
  }),
  computeDamageAfterResistancesWithDetails: vi.fn(({ rawDamage }) => ({ finalDamage: rawDamage })),
  hasEvasionForSave: vi.fn(() => false),
  normalizeSaveType: vi.fn((t) => t),
}));

vi.mock('../../../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(),
  setCombatSummaryCache: vi.fn(),
}));

vi.mock('../../../../hooks/useAllySelection.js', () => ({
  getAllyList: vi.fn(() => null),
}));

vi.mock('../../../../services/automation/common/damageRollback.js', () => ({
  storeSpellLastAttack: vi.fn(),
  addTargetResult: vi.fn(),
}));

// ── Re-import mocked modules ──

import { getRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { getCombatSummary } from '../../../../services/encounters/combatData.js';

// ── Fixtures ──

const combatSummary = {
  creatures: [
    { name: 'Goblin A', type: 'npc', currentHp: 5, maxHp: 10 },
    { name: 'Goblin B', type: 'npc', currentHp: 3, maxHp: 10 },
    { name: 'Orc', type: 'npc', currentHp: 7, maxHp: 15 },
    { name: 'Ogre', type: 'npc', currentHp: 20, maxHp: 23 },
    { name: 'Zombie', type: 'npc', currentHp: 11, maxHp: 22 },
    { name: 'Player One', type: 'player', currentHp: 20, maxHp: 30 },
  ],
};

const baseProps = {
  action: { name: 'Fireball', automation: { scaling: { damage: '8d6' } } },
  playerStats: { name: 'Cleric1', level: 12 },
  campaignName: 'test-campaign',
  range: 20,
  damage: '8d6',
  damageType: 'Fire',
  saveType: 'DEX',
  saveDc: 15,
  dcSuccess: 'half',
  onClose: vi.fn(),
};

// campaign targetEffects is the sole trap read on this lane; everything else stays null.
function setTargetEffects(effects) {
  getRuntimeValue.mockImplementation((_scope, key) => (key === 'targetEffects' ? effects : null));
}

function checkboxFor(name) {
  return screen.queryByRole('checkbox', { name: new RegExp(name) });
}

// ── Tests ──

describe('SaveAttackAoeModal - Blocking effects', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getRuntimeValue.mockReturnValue(null);
    getCombatSummary.mockReturnValue(combatSummary);
  });

  it('excludes every target trapped by any trap effect; untrapped and non-trap-effect creatures stay selectable', () => {
    // One creature per TRAP_BLOCKING_EFFECTS entry (forcecage/maze/banishment/imprisonment)
    // plus a non-trap effect holder and a free creature as selectable negatives.
    setTargetEffects([
      { effect: 'forcecage', target: 'Goblin A', source: 'Wizard2' },
      { effect: 'maze', target: 'Goblin B', source: 'Wizard2' },
      { effect: 'banishment', target: 'Orc', source: 'Wizard2' },
      { effect: 'imprisonment', target: 'Ogre', source: 'Wizard2' },
      { effect: 'restrained', target: 'Zombie', source: 'Wizard2' },
    ]);

    render(<SaveAttackAoeModal {...baseProps} />);

    expect(checkboxFor('Goblin A')).toBeNull();
    expect(checkboxFor('Goblin B')).toBeNull();
    expect(checkboxFor('Orc')).toBeNull();
    expect(checkboxFor('Ogre')).toBeNull();
    expect(screen.getAllByRole('checkbox')).toHaveLength(2);
    expect(checkboxFor('Zombie')).toBeInTheDocument();
    expect(checkboxFor('Player One')).toBeInTheDocument();
  });
});
