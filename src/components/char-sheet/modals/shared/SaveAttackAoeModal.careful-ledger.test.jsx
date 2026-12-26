// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Careful Spell ledger-disclosure lane (backlog run CK 2026-12-09): every
// exempted ally leaves exactly ONE `automation`/`careful_spell_protected`
// audit row naming the ally and stating they take no damage — the exemption
// used to be byte-silent in the ledger (no prompt, no save_result, no damage
// row, nothing). When Careful exempts nobody in the selection, or is not
// armed at all, ZERO such rows land. Exempted allies still get NO save
// prompt and NO save-damage roll row.
//
// Sibling coverage (not re-asserted here): zero-damage mechanics + the
// prompt→fail→pay resolution lane → damage-edge-cases.test.jsx; ✓ picker
// chips + getAllyList caster wiring → creature-selection.test.jsx; plain
// (non-Careful) damage round-trips → damage-resolution.test.jsx. This file
// locks ONLY the ledger trace.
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

import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import SaveAttackAoeModal from './SaveAttackAoeModal.jsx';

import * as allySelection from '../../../../hooks/useAllySelection.js';
import * as applyDamage from '../../../../services/rules/combat/applyDamage.js';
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
  });

  it('writes exactly one disclosure row per exempted ally (NPC and PC in one cast) — naming the ally, stating no damage, and leaving no save rows in their name', async () => {
    allySelection.getAllyList.mockReturnValue(['Goblin B', 'Player One']);

    // DC 999: unprotected NPC saves fail regardless of dice — RNG seam irrelevant.
    render(<SaveAttackAoeModal {...makeProps({ metamagicCareful: true, saveDc: 999 })} />);

    fireEvent.click(checkboxFor('Goblin A'));
    fireEvent.click(checkboxFor('Goblin B'));
    fireEvent.click(checkboxFor('Player One'));
    fireEvent.click(checkboxFor('Player Two'));
    await confirmPicked(4);

    // Exactly one row per exempted ally, keyed by target, carrying the full
    // disclosure copy: ability, ally, caster, save type, DC, no-damage promise.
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

    // Byte-silence beyond the disclosure: the exempted PC gets NO prompt (the
    // single prompt goes to the unprotected Player Two — a broken PC gate
    // would raise the count), and neither exempted ally leaves a save-damage
    // row — while the unprotected NPC does, proving the negatives non-vacuous.
    // (The save_result-row silence rides the savePrompt service, mocked here —
    // the no-prompt assertion is its verifiable root.)
    expect(savePromptService.sendSavePrompt).toHaveBeenCalledTimes(1);
    expect(savePromptService.sendSavePrompt.mock.calls[0][1].targetName).toBe('Player Two');
    for (const targetName of ['Goblin B', 'Player One']) {
      expect(rowsTargeting(targetName).filter(e => e.rollType === 'save-damage')).toHaveLength(0);
    }
    expect(rowsTargeting('Goblin A').some(e => e.rollType === 'save-damage' && e.finalDamage === 12)).toBe(true);
  });

  it('writes ZERO disclosure rows when Careful is armed but exempts nobody in the selection', async () => {
    allySelection.getAllyList.mockReturnValue(['Goblin B']);

    render(<SaveAttackAoeModal {...makeProps({ metamagicCareful: true, saveDc: 999 })} />);
    // Goblin B is a careful ally but is NOT among the selected targets.
    fireEvent.click(checkboxFor('Goblin A'));
    fireEvent.click(checkboxFor('Player One'));
    await confirmPicked(2);

    expect(carefulDisclosureRows()).toHaveLength(0);
    expect(logEntries().some(e => (e.description || '').includes('Careful Spell'))).toBe(false);
    // Liveness: the cast processed — the unprotected PC was prompted.
    expect(savePromptService.sendSavePrompt).toHaveBeenCalledTimes(1);
  });

  it('writes ZERO disclosure rows without the Careful metamagic even when allies are listed and selected', async () => {
    allySelection.getAllyList.mockReturnValue(['Goblin B']);

    render(<SaveAttackAoeModal {...makeProps({ saveDc: 999 })} />);
    fireEvent.click(checkboxFor('Goblin A'));
    fireEvent.click(checkboxFor('Goblin B'));
    await confirmPicked(2);

    expect(carefulDisclosureRows()).toHaveLength(0);
    expect(logEntries().some(e => (e.description || '').includes('Careful Spell'))).toBe(false);
    // Liveness: without Careful the listed ally is NOT exempted — both NPCs
    // rolled and paid (the plain-lane damage math itself is
    // damage-resolution.test.jsx's).
    expect(applyDamage.applyDamageToTarget).toHaveBeenCalledTimes(2);
  });
});
