// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 06:19:34
// SaveAttackAoeModal corrupt-damage gate (fixpass#935, owner ruling
// 2026-12-21 THEME 1.1 — #929): the validate-first gate at the three roll
// sites. The Elemental Burst face — ElementalBurstModal's `|| 4` fabrication
// deleted, so an absent/corrupt class-level die rides the `3d{die}` formula
// through as junk ('3dundefined' / '3d0' / '3dabc') — must refuse LOUD with
// ZERO writes instead of rolling null and laundering the silent 0-damage after
// the Focus cost is paid. canRollExpression is the roller's own rollability
// predicate (diceRoller.js:113), so the diceRoller mock uses the fleet's
// importActual spread (the predicate stays REAL; only the two rollers are
// deterministic stubs).
//
// Family roles kept distinct from siblings:
//   - damage-resolution.test.jsx → valid-formula NPC/PC round trips (the
//     valid-die non-regression arm lives THERE — 8d6 / DC 999 full-damage
//     round trip — not here; an over-broad gate reddens that file)
//   - this file                  → the corrupt/absent-formula refusal faces
//
// The gate sits at the TOP of resolveNpcTarget / resolvePcTarget /
// resolveRadiantSoulDamageRoll — before any roll, soulstitch/careful write, or
// save prompt. The picker-lane confirm machinery that precedes resolution (the
// 'Selecting N target(s)' ability_use row, the lastAttack stamp, the summary
// persist) is pre-gate picker plumbing — byte-identical to every cast; the
// ZERO-writes pins below are the gate's own output (no roll, no prompt, no
// damage, no rollback row, no gate-written log row).
//
// Determinism: every refusal face draws NO Math.random (the gate precedes
// computeNpcSave / the promptId build), so no RNG seam is needed here.

import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import SaveAttackAoeModal from './SaveAttackAoeModal.jsx';

// ── Mocked modules (data seams — the fleet damage-resolution harness) ──

vi.mock('../../../../services/dice/diceRoller.js', async (importActual) => ({
  ...(await importActual()),
  rollExpression: vi.fn(),
  rollExpressionMaximized: vi.fn(),
}));

vi.mock('../../../../services/combat/automation/automationExpressions.js', () => ({
  resolveScaling: vi.fn(() => ({})),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => null),
  setRuntimeValue: vi.fn(),
  deleteRuntimeKey: vi.fn(),
}));

vi.mock('../../../../services/combat/conditions/savePromptService.js', () => ({
  sendSavePrompt: vi.fn(),
}));

vi.mock('../../../../services/rules/combat/applyDamage.js', () => ({
  resolveSaveLaneDefenses: vi.fn(async ({ creature }) => ({ resistances: creature?.resistances || [], immunities: creature?.immunities || [] })),
  applyDamageToTarget: vi.fn(),
  computeDamageAfterEvasion: vi.fn((raw, success, dcSuccess) => (success && dcSuccess === 'half' ? Math.floor(raw / 2) : raw)),
  computeDamageAfterResistancesWithDetails: vi.fn(({ rawDamage }) => ({ finalDamage: rawDamage })),
  hasEvasionForSave: vi.fn(() => false),
  normalizeSaveType: vi.fn((t) => t),
}));

vi.mock('../../../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => ({
    creatures: [
      { name: 'Goblin A', type: 'npc', currentHp: 5, maxHp: 10, saveBonuses: { dex: 2 }, resistances: [], immunities: [] },
      { name: 'Player One', type: 'player', currentHp: 20, maxHp: 30, saveBonuses: { dex: 4 } },
    ],
  })),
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

import * as diceRoller from '../../../../services/dice/diceRoller.js';
import * as damageRollback from '../../../../services/automation/common/damageRollback.js';
import * as savePromptService from '../../../../services/combat/conditions/savePromptService.js';
import * as logService from '../../../../services/ui/logService.js';
import * as applyDamage from '../../../../services/rules/combat/applyDamage.js';

// ── Fixtures (the Elemental Burst row shape — no picker spend lane: the
// handler spends the 2 Focus at open, so hasSaveAttackPickerSpendLane is
// false and the confirm dispatch stays synchronous) ──

const baseProps = {
  action: { name: 'Elemental Burst', automation: { type: 'elemental_burst', saveType: 'DEX', saveDc: 'ability', saveAbility: 'DEX' } },
  playerStats: { name: 'Monk1', level: 5 },
  campaignName: 'test-campaign',
  shape: 'sphere',
  range: 20,
  damageType: 'Fire',
  saveType: 'DEX',
  saveDc: 15,
  dcSuccess: 'half',
  onClose: vi.fn(),
};

function makeProps(overrides) {
  return { ...baseProps, ...overrides };
}

function checkboxFor(name) {
  const row = [...document.querySelectorAll('.secondary-target-row')].find(r => r.textContent.includes(name));
  return row.querySelector('input[type="checkbox"]');
}

async function pick(...names) {
  names.forEach(n => fireEvent.click(checkboxFor(n)));
  const confirmBtn = screen.getByRole('button', { name: new RegExp(`Elemental Burst \\(${names.length}\\)`) });
  await act(async () => {
    fireEvent.click(confirmBtn);
  });
}

// ── Setup / teardown ──

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  vi.restoreAllMocks();
});

// ── Tests ──

describe('SaveAttackAoeModal - corrupt-damage gate (fixpass#935 THEME 1.1)', () => {
  // One parameterized test over the reachable roll sites. Both gates precede
  // every write (NPC: before the auto-resolve; PC: before the soulstitch/careful
  // writes AND the prompt that would carry rawDamage 0 — the silent-zero face).
  // The lane label in the error names WHICH gate refused, so a gate deleted at
  // either site reddens its own row.
  it.each([
    ['Goblin A', 'resolveNpcTarget', '3dundefined', 'absent die — the Elemental Burst face after the || 4 deletion'],
    ['Goblin A', 'resolveNpcTarget', '3d0', '0-byte die (no d0 exists in RAW)'],
    ['Goblin A', 'resolveNpcTarget', '3dabc', 'corrupt non-numeric die'],
    ['Player One', 'resolvePcTarget', '3d0', 'PC lane — refuses BEFORE the prompt'],
  ])('%s / %s refuses the %s formula — %s: loud console.error, zero writes, visible refusal row', async (targetName, lane, formula, _why) => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<SaveAttackAoeModal {...makeProps({ damage: formula })} />);
    await pick(targetName);

    // LOUD: the gate names the defect, the roll site, and the zero-writes posture.
    expect(errSpy).toHaveBeenCalledWith(expect.stringContaining(`${lane}: refusing to roll unrollable damage formula "${formula}"`));
    // ZERO writes: no roll, no damage, no save prompt, no rollback row.
    expect(diceRoller.rollExpression).not.toHaveBeenCalled();
    expect(diceRoller.rollExpressionMaximized).not.toHaveBeenCalled();
    expect(applyDamage.applyDamageToTarget).not.toHaveBeenCalled();
    expect(savePromptService.sendSavePrompt).not.toHaveBeenCalled();
    expect(damageRollback.addTargetResult).not.toHaveBeenCalled();
    // ZERO log rows from the gate — the ONLY row is the picker's own confirm
    // line (pre-gate picker plumbing, byte-identical to every cast).
    const rows = logService.addEntry.mock.calls.map((c) => c[1]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ type: 'ability_use', abilityName: 'Elemental Burst' });
    // VISIBLE refusal: the summary face renders the defect-naming row.
    expect(screen.getByText(/Damage refused — the damage formula is missing or corrupt/)).toBeInTheDocument();
  });
});