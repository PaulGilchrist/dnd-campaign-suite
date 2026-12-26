// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// Careful Spell DAMAGE-ZEROING mechanics on the SaveAttackAoeModal picker
// lane — both resolve branches:
//   • NPC auto-roll lane (test 1): the protected ally still rolls its save
//     (DC 999 ⇒ fail) but damage folds to zero — no apply leg, no damage log,
//     rollback row {failure, 0}, and the results row honestly reports
//     "takes 0 Fire damage". The unprotected neighbour pays FULL in the same
//     cast (multi-target processing + per-target rollback rows ride here).
//   • PC prompt lane (test 2): the protected PC is auto-resolved inline with
//     an explicit zero apply and NEVER gets a save prompt; the unprotected PC
//     still gets its prompt with full raw damage and pays on a fail.
// Sibling coverage (not re-asserted here): ✓ badges + getAllyList caster
// wiring → creature-selection.test.jsx; careful_spell_protected ledger rows
// → careful-ledger.test.jsx; plain NPC round-trip / PC half-on-save math →
// damage-resolution.test.jsx; overlay lane → overlay.test.jsx.
//
// Determinism without pinning RNG: DC 999 is an unconditional NPC fail
// (computeNpcSave's 2-draws-per-NPC seam resolves identically for any dice).
// Picker-lane tests use the REAL CreatureSelectionModal (proven inert in
// SaveAttackAoeModal.creature-selection.test.jsx — every overlay lookup seam
// resolves empty here: no 'overlay-' targetName in the mocked combatSummary,
// no active map in the mocked runtime store). AreaEffectTargetModalBase is
// never mounted (requires targetName 'overlay-…'); its lane is
// SaveAttackAoeModal.overlay.test.jsx.

// ── Mocked modules (data seams only) ──

vi.mock('../../../../services/dice/diceRoller.js', async (importActual) => ({
  ...(await importActual()),
  rollExpression: vi.fn(() => ({ total: 12, rolls: [12], modifier: 0, formula: '8d6' })),
  rollExpressionMaximized: vi.fn(() => ({ total: 12, rolls: [12], modifier: 0, formula: '8d6', maximized: true })),
}));

vi.mock('../../../../services/combat/automation/automationExpressions.js', () => ({
  resolveScaling: vi.fn(() => ({})),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => null),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../../services/combat/conditions/savePromptService.js', () => ({
  sendSavePrompt: vi.fn(),
}));

vi.mock('../../../../services/rules/combat/applyDamage.js', () => ({
  resolveSaveLaneDefenses: vi.fn(async ({ creature }) => ({ resistances: creature?.resistances || [], immunities: creature?.immunities || [] })),
  applyDamageToTarget: vi.fn(),
  // Honest half-on-save semantics (fail pays full).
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
      { name: 'Goblin B', type: 'npc', currentHp: 3, maxHp: 10, saveBonuses: { dex: 2 }, resistances: [], immunities: [] },
      { name: 'Player One', type: 'player', currentHp: 20, maxHp: 30, saveBonuses: { dex: 4 } },
      { name: 'Player Two', type: 'player', currentHp: 20, maxHp: 30, saveBonuses: { dex: 4 } },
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

import { render, screen, fireEvent, act, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import SaveAttackAoeModal from './SaveAttackAoeModal.jsx';

import * as allySelection from '../../../../hooks/useAllySelection.js';
import * as applyDamage from '../../../../services/rules/combat/applyDamage.js';
import * as damageRollback from '../../../../services/automation/common/damageRollback.js';
import * as diceRoller from '../../../../services/dice/diceRoller.js';
import * as logService from '../../../../services/ui/logService.js';
import * as savePromptService from '../../../../services/combat/conditions/savePromptService.js';

// ── Test fixtures ──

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

function makeProps(overrides) {
  return { ...baseProps, ...overrides };
}

function checkboxFor(name) {
  const row = [...document.querySelectorAll('.secondary-target-row')]
    .find(r => r.textContent.includes(name));
  return row.querySelector('input[type="checkbox"]');
}

function confirmPicked(expectedCount) {
  const confirmBtn = screen.getByRole('button', { name: new RegExp(`Fireball \\(${expectedCount}\\)`) });
  return act(async () => {
    fireEvent.click(confirmBtn);
  });
}

function rollbackRow(targetName) {
  return damageRollback.addTargetResult.mock.calls
    .map(c => c[1])
    .find(r => r && r.targetName === targetName);
}

function saveDamageLogs() {
  return logService.addEntry.mock.calls.map(c => c[1]).filter(e => e && e.rollType === 'save-damage');
}

// ── Tests ──

describe('SaveAttackAoeModal - Damage resolution edge cases', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    diceRoller.rollExpression.mockReturnValue({ total: 12, rolls: [12], modifier: 0, formula: '8d6' });
    allySelection.getAllyList.mockReturnValue(null);
  });

  it('Careful Spell: every selected NPC still rolls and gets its own rollback row — protected ally takes ZERO, unprotected target pays FULL', async () => {
    allySelection.getAllyList.mockReturnValue(['Goblin B']);

    // DC 999: both saves fail regardless of dice — RNG seam irrelevant.
    // (✓ badge + getAllyList wiring are pinned in creature-selection.test.jsx.)
    render(<SaveAttackAoeModal {...makeProps({ metamagicCareful: true, saveDc: 999 })} />);

    fireEvent.click(checkboxFor('Goblin A'));
    fireEvent.click(checkboxFor('Goblin B'));
    await confirmPicked(2);

    // Only the unprotected target is damaged: full 12 Fire, exactly one apply.
    expect(applyDamage.applyDamageToTarget).toHaveBeenCalledTimes(1);
    expect(applyDamage.applyDamageToTarget).toHaveBeenCalledWith(expect.anything(), 'Goblin A', 12, ['Fire'], expect.anything());

    // Both targets processed with their own rollback row: the protected ally
    // still ROLLED (a real d20 rides the row) and failed, but pays ZERO.
    expect(rollbackRow('Goblin A')).toMatchObject({ saveResult: 'failure', appliedDamage: 12 });
    expect(rollbackRow('Goblin B')).toMatchObject({ saveResult: 'failure', roll: expect.any(Number), appliedDamage: 0 });

    // Damage log per applied target only — the zeroed leg never logs damage.
    const logs = saveDamageLogs();
    expect(logs.length).toBe(1);
    expect(logs[0]).toMatchObject({ targetName: 'Goblin A', finalDamage: 12, saveResult: 'failure', saveDc: 999 });

    await waitFor(() => expect(screen.getByText(/Fireball — Results/)).toBeInTheDocument());
    // The protected ally's summary row honestly reports zero damage (the
    // rolled d20 numbers are random — pin the deterministic fragment only).
    expect(screen.getByText('Goblin B').closest('.abjure-result').textContent).toContain('takes 0 Fire damage');
  });

  it('Careful Spell: protected PC is auto-resolved without a save prompt (explicit zero apply); unprotected PC still gets its prompt and pays on a fail', async () => {
    allySelection.getAllyList.mockReturnValue(['Player One']);

    render(<SaveAttackAoeModal {...makeProps({ metamagicCareful: true })} />);

    fireEvent.click(checkboxFor('Player One'));
    fireEvent.click(checkboxFor('Player Two'));
    await confirmPicked(2);

    // Protected PC: zero damage applied inline, NO prompt. Unprotected PC: full raw on the prompt.
    expect(applyDamage.applyDamageToTarget).toHaveBeenCalledWith(expect.anything(), 'Player One', 0, ['Fire'], expect.anything());
    expect(savePromptService.sendSavePrompt).toHaveBeenCalledTimes(1);
    expect(savePromptService.sendSavePrompt).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
      targetName: 'Player Two',
      saveType: 'DEX',
      saveDc: 15,
      dcSuccess: 'half',
      rawDamage: 12,
    }));

    // Resolve Player Two's prompt with a failed save.
    const promptCall = savePromptService.sendSavePrompt.mock.calls[0][1];
    await act(async () => {
      window.dispatchEvent(new CustomEvent('save-result', {
        detail: { promptId: promptCall.promptId, success: false, rawDamage: 12, saveBonus: 4, total: 5, roll: 1, saveType: 'DEX', dcSuccess: 'half' },
      }));
    });

    await waitFor(() => expect(applyDamage.applyDamageToTarget).toHaveBeenCalledWith(expect.anything(), 'Player Two', 12, ['Fire'], expect.anything()));
    expect(savePromptService.sendSavePrompt).toHaveBeenCalledTimes(1);
    expect(rollbackRow('Player Two')).toMatchObject({ saveResult: 'failure', appliedDamage: 12 });

    await waitFor(() => expect(screen.getByText(/Fireball — Results/)).toBeInTheDocument());
    // The protected PC's summary row: auto-saved, zero damage — the Careful
    // lane's unique face (the unprotected fail-full row copy is pinned in
    // damage-resolution.test.jsx; the renderer has no Careful-specific branch).
    expect(screen.getByText('Player One').closest('.abjure-result').textContent).toContain('Saved — takes no damage');
  });
});
