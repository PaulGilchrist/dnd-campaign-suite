// @maintained-by-ai 2026-12-09
// Careful Spell ledger-disclosure lane (backlog run CK 2026-12-09): every
// exempted ally leaves exactly ONE `automation`/`careful_spell_protected`
// audit row naming the ally and stating they take no damage — the exemption
// used to be byte-silent in the ledger (no prompt, no save_result, no damage
// row, nothing). When Careful exempts nobody in the selection, ZERO such rows
// land. The ally still gets NO save prompt, NO save_result row and NO
// save-damage roll row; the ✓ picker chip still renders. Zero-damage
// mechanics per se are locked by the damage-edge-cases sibling — this file
// locks only the new ledger trace.
//
// Same harness as SaveAttackAoeModal.damage-edge-cases.test.jsx (data seams
// mocked; DC 999 makes NPC saves fail deterministically without Math.random).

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

function logEntries() {
  return logService.addEntry.mock.calls.map(c => c[1]).filter(Boolean);
}

function carefulDisclosureRows() {
  return logEntries().filter(e => e.type === 'automation' && e.automationType === 'careful_spell_protected');
}

function rowsTargeting(name) {
  return logEntries().filter(e => e.targetName === name);
}

// ── Tests ──

describe('SaveAttackAoeModal - Careful Spell ledger disclosure', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    diceRoller.rollExpression.mockReturnValue({ total: 12, rolls: [12], modifier: 0, formula: '8d6' });
    allySelection.getAllyList.mockReturnValue(null);
  });

  it('writes exactly one disclosure row per exempted ally (NPC and PC), naming the ally and stating no damage', async () => {
    allySelection.getAllyList.mockReturnValue(['Goblin B', 'Player One']);

    // DC 999: unprotected NPC saves fail regardless of dice — RNG seam irrelevant.
    render(<SaveAttackAoeModal {...makeProps({ metamagicCareful: true, saveDc: 999 })} />);
    // The ✓ picker chip still renders.
    expect(checkboxFor('Goblin B').closest('.secondary-target-row').textContent).toContain('✓ Careful Spell protected');
    expect(checkboxFor('Player One').closest('.secondary-target-row').textContent).toContain('✓ Careful Spell protected');

    fireEvent.click(checkboxFor('Goblin A'));
    fireEvent.click(checkboxFor('Goblin B'));
    fireEvent.click(checkboxFor('Player One'));
    fireEvent.click(checkboxFor('Player Two'));
    await confirmPicked(4);

    const disclosures = carefulDisclosureRows();
    expect(disclosures.length).toBe(2);
    const byTarget = Object.fromEntries(disclosures.map(d => [d.targetName, d]));
    expect(Object.keys(byTarget).sort()).toEqual(['Goblin B', 'Player One']);
    for (const targetName of ['Goblin B', 'Player One']) {
      expect(byTarget[targetName]).toMatchObject({
        type: 'automation',
        automationType: 'careful_spell_protected',
        characterName: 'Cleric1',
        sourceName: 'Cleric1',
        abilityName: 'Careful Spell',
      });
      expect(byTarget[targetName].description).toContain('Careful Spell');
      expect(byTarget[targetName].description).toContain(targetName);
      expect(byTarget[targetName].description).toMatch(/no damage/);
      expect(byTarget[targetName].description).toContain('DEX');
      expect(byTarget[targetName].description).toContain('999');
    }

    // Exempted allies: NO save prompt, NO save_result row, NO save-damage row.
    expect(savePromptService.sendSavePrompt).toHaveBeenCalledTimes(1);
    expect(savePromptService.sendSavePrompt.mock.calls[0][1].targetName).toBe('Player Two');
    for (const targetName of ['Goblin B', 'Player One']) {
      expect(rowsTargeting(targetName).every(e => e.type !== 'save_result')).toBe(true);
      expect(rowsTargeting(targetName).every(e => e.rollType !== 'save-damage')).toBe(true);
    }

    // Unprotected targets still pay exactly as before.
    expect(applyDamage.applyDamageToTarget).toHaveBeenCalledWith(expect.anything(), 'Goblin A', 12, ['Fire'], expect.anything());
    expect(rowsTargeting('Goblin A').some(e => e.rollType === 'save-damage' && e.finalDamage === 12)).toBe(true);

    const promptCall = savePromptService.sendSavePrompt.mock.calls[0][1];
    await act(async () => {
      window.dispatchEvent(new CustomEvent('save-result', {
        detail: { promptId: promptCall.promptId, success: false, rawDamage: 12, saveBonus: 4, total: 5, roll: 1, saveType: 'DEX', dcSuccess: 'half' },
      }));
    });
    await waitFor(() => expect(applyDamage.applyDamageToTarget).toHaveBeenCalledWith(expect.anything(), 'Player Two', 12, ['Fire'], expect.anything()));

    // Still exactly two disclosures after the whole cast resolves.
    expect(carefulDisclosureRows().length).toBe(2);
  });

  it('writes ZERO disclosure rows when Careful exempts nobody in the selection', async () => {
    allySelection.getAllyList.mockReturnValue(['Goblin B']);

    render(<SaveAttackAoeModal {...makeProps({ metamagicCareful: true, saveDc: 999 })} />);
    // Goblin B is a careful ally but is NOT among the selected targets.
    fireEvent.click(checkboxFor('Goblin A'));
    fireEvent.click(checkboxFor('Player One'));
    await confirmPicked(2);

    expect(carefulDisclosureRows().length).toBe(0);
    expect(logEntries().some(e => (e.description || '').includes('Careful Spell'))).toBe(false);

    // Both selected targets queue their saves as before (PC prompted, NPC rolled).
    expect(savePromptService.sendSavePrompt).toHaveBeenCalledTimes(1);
    expect(applyDamage.applyDamageToTarget).toHaveBeenCalledWith(expect.anything(), 'Goblin A', 12, ['Fire'], expect.anything());
  });

  it('writes ZERO disclosure rows without the Careful metamagic even when allies are listed', async () => {
    allySelection.getAllyList.mockReturnValue(['Goblin B']);

    render(<SaveAttackAoeModal {...makeProps({ saveDc: 999 })} />);
    fireEvent.click(checkboxFor('Goblin A'));
    fireEvent.click(checkboxFor('Goblin B'));
    await confirmPicked(2);

    expect(carefulDisclosureRows().length).toBe(0);
    // Without Careful, both NPCs roll and pay full damage.
    expect(applyDamage.applyDamageToTarget).toHaveBeenCalledTimes(2);
    // getAllyList is only consulted on a Careful cast.
    expect(allySelection.getAllyList).not.toHaveBeenCalled();
  });
});
