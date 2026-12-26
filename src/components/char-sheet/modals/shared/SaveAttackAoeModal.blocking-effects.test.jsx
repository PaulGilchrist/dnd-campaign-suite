// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Wiring-only lane for SaveAttackAoeModal: pins that the modal applies the SHARED
// trap-blocking core (TRAP_BLOCKING_EFFECTS / trapEffectBlocksAttack imported from
// AreaEffectTargetModalBase.jsx — pass #1992 clone dedup) through its own
// isTargetExcludedByTraps → buildEligibleTargets gate, driven through the REAL
// CreatureSelectionModal picker (no component stub — overlay lane is inert here:
// no targetName on playerStats). The core's own logic (same-source cage semantics,
// per-key membership) is owned by AreaEffectTargetModalBase.targets.test.jsx —
// this lane must NOT re-test it.
//
// Mock surface matches the family's real-mount picker idiom
// (SaveAttackAoeModal.creature-selection.test.jsx): data seams ONLY. The
// dispatch-time services (dice, damage, log, rollback, save prompts) are never
// touched by a picker-only render — no mocks, no fake implementations to drift.

import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import SaveAttackAoeModal from './SaveAttackAoeModal.jsx';

// ── Mocked modules (data seams only) ──

vi.mock('../../../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(),
  setCombatSummaryCache: vi.fn(),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../../hooks/useAllySelection.js', () => ({
  getAllyList: vi.fn(() => null),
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
