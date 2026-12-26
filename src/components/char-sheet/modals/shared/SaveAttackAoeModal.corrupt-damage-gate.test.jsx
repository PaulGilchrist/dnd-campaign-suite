// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-21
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
//   - damage-resolution.test.jsx → valid-formula NPC/PC round trips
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
// Determinism: the refusal faces draw NO Math.random (the gate precedes
// computeNpcSave / the promptId build); the valid-die non-regression arm uses
// the family unconditional-NPC-fail seam (DC 999).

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
  describe('NPC lane refusal (resolveNpcTarget roll site)', () => {
    it.each([
      ['3dundefined', 'absent die — the Elemental Burst face after the || 4 deletion'],
      ['3d0', '0-byte die (no d0 exists in RAW)'],
      ['3dabc', 'corrupt non-numeric die'],
    ])('refuses the %s formula — %s: loud console.error, zero writes, visible refusal row', async (formula, _why) => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      render(<SaveAttackAoeModal {...makeProps({ damage: formula })} />);
      await pick('Goblin A');

      // LOUD: the gate names the defect + the lane + the zero-writes posture.
      expect(errSpy).toHaveBeenCalledWith(expect.stringContaining(`refusing to roll unrollable damage formula "${formula}"`));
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
      errSpy.mockRestore();
    });
  });

  describe('PC lane refusal (resolvePcTarget roll site)', () => {
    it('refuses a corrupt formula BEFORE the prompt: no save prompt, no roll, visible refusal row', async () => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      render(<SaveAttackAoeModal {...makeProps({ damage: '3d0' })} />);
      await pick('Player One');

      expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('refusing to roll unrollable damage formula "3d0"'));
      // The prompt would carry rawDamage 0 — the silent-zero face. It never goes out.
      expect(savePromptService.sendSavePrompt).not.toHaveBeenCalled();
      expect(diceRoller.rollExpression).not.toHaveBeenCalled();
      expect(applyDamage.applyDamageToTarget).not.toHaveBeenCalled();
      expect(damageRollback.addTargetResult).not.toHaveBeenCalled();
      const rows = logService.addEntry.mock.calls.map((c) => c[1]);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ type: 'ability_use' });
      expect(screen.getByText(/Damage refused — the damage formula is missing or corrupt/)).toBeInTheDocument();
      errSpy.mockRestore();
    });
  });

  describe('valid-die non-regression', () => {
    it('an 8d6 row rolls, applies, and logs exactly as before the gate (DC 999 unconditional fail — full damage)', async () => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      diceRoller.rollExpression.mockImplementation(() => ({ total: 12, rolls: [4, 4, 4], modifier: 0 }));
      render(<SaveAttackAoeModal {...makeProps({ damage: '8d6', saveDc: 999 })} />);
      await pick('Goblin A');

      expect(errSpy).not.toHaveBeenCalled();
      expect(diceRoller.rollExpression).toHaveBeenCalledWith('8d6');
      const targetCalls = applyDamage.applyDamageToTarget.mock.calls.filter(c => c[1] === 'Goblin A');
      expect(targetCalls).toHaveLength(1);
      expect(targetCalls[0][2]).toBe(12);
      const logs = logService.addEntry.mock.calls
        .map(c => c[1])
        .filter(e => e && e.rollType === 'save-damage' && e.targetName === 'Goblin A');
      expect(logs).toHaveLength(1);
      expect(logs[0]).toMatchObject({ formula: '8d6', damageType: 'Fire', saveResult: 'failure', finalDamage: 12 });
      const rollback = damageRollback.addTargetResult.mock.calls.map(c => c[1]).find(r => r && r.targetName === 'Goblin A');
      expect(rollback).toMatchObject({ saveResult: 'failure', appliedDamage: 12 });
      errSpy.mockRestore();
    });
  });
});