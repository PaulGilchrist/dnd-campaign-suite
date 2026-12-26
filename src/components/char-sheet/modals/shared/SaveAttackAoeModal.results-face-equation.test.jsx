// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// Results-face save-equation law (bug-spell-results-face-save-total-contradicts-saved-verdict).
// The per-target rows used to print ONLY the raw d20 in `(rolled M)` while the verdict
// and the halving were adjudicated on the hidden TOTAL (d20 + save bonus), so a Saved
// face could print a number BELOW the DC it announced (live-captured Burning Hands:
// "Saved — takes 12 Fire damage (rolled 10, halved)" vs DC 17). The row now prints the
// same equation the save_result log rows carry — `rolled R + B = T vs DC D` — pinned
// here on BOTH faces at the arithmetic seams where the old face contradicted itself:
//   · SAVED with the total EXACTLY meeting DC (raw d20 15 < DC 17) — the old `(rolled 15)`
//     sat under DC 17 next to the Saved verdict.
//   · FAILED by exactly 1 with a NEGATIVE bonus (raw d20 17 ≥ DC 17) — the old
//     `(rolled 17)` sat at/over DC 17 next to the Failed verdict.
// Machine truth stays untouched: the rollback ledger and the save-damage log row keep
// carrying the RAW saveRoll and the saveBonus separately; only the face copy changed.
//
// Harness mirrors damage-resolution.test.jsx (picker route, real CreatureSelectionModal,
// honest half-on-save semantics; base lane never mounted). Both seams resolve in ONE
// multi-target pass — the per-target rows are byte-identical regardless of selection
// count, so one render pins both faces + the machine-truth legs.

import { render, screen, fireEvent, act, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import SaveAttackAoeModal from './SaveAttackAoeModal.jsx';

// ── Mocked modules (data seams only — honest save semantics) ──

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
      // saveBonuses keys are lowercase by contract (computeNpcSave lookup).
      { name: 'Goblin A', type: 'npc', currentHp: 40, maxHp: 40, saveBonuses: { dex: 2 }, resistances: [], immunities: [] },
      { name: 'Zombie 1', type: 'npc', currentHp: 40, maxHp: 40, saveBonuses: { dex: -1 }, resistances: [], immunities: [] },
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
import * as logService from '../../../../services/ui/logService.js';
import * as applyDamage from '../../../../services/rules/combat/applyDamage.js';

// ── Fixtures ──

const baseProps = {
  action: { name: 'Fireball', automation: { scaling: { damage: '8d6' } } },
  playerStats: { name: 'Cleric1', level: 12 },
  campaignName: 'test-campaign',
  range: 20,
  damage: '8d6',
  damageType: 'Fire',
  saveType: 'DEX',
  saveDc: 17,
  dcSuccess: 'half',
  onClose: vi.fn(),
};

function checkboxFor(name) {
  const row = [...document.querySelectorAll('.secondary-target-row')].find(r => r.textContent.includes(name));
  return row.querySelector('input[type="checkbox"]');
}

function pick(...names) {
  names.forEach(n => fireEvent.click(checkboxFor(n)));
  const confirmBtn = screen.getByRole('button', { name: new RegExp(`Fireball \\(${names.length}\\)`) });
  return act(async () => {
    fireEvent.click(confirmBtn);
  });
}

function saveDamageLogs(targetName) {
  return logService.addEntry.mock.calls
    .map(c => c[1])
    .filter(e => e && e.rollType === 'save-damage' && e.targetName === targetName);
}

function rollbackRow(targetName) {
  return damageRollback.addTargetResult.mock.calls.map(c => c[1]).find(r => r && r.targetName === targetName);
}

// ── RNG stream: computeNpcSave draws exactly TWO Math.random per NPC
// (raw1, raw2; min only under disadvantage). Goblin A draws 0.7 twice →
// d20 floor(0.7*20)+1 = 15; Zombie 1 draws 0.8 twice → d20 17. ──

let randomSpy;
let randomDraws = [];

beforeEach(() => {
  vi.clearAllMocks();
  randomDraws = [0.7, 0.7, 0.8, 0.8];
  randomSpy = vi.spyOn(Math, 'random').mockImplementation(() => (randomDraws.length ? randomDraws.shift() : 0.5));
  // Deterministic damage pool: 8d6 rolls 12 (half-on-save floor → 6).
  diceRoller.rollExpression.mockImplementation((f) => ({ total: 12, rolls: [12], modifier: 0, formula: f }));
});

afterEach(() => randomSpy.mockRestore());

// ── Tests ──

describe('SaveAttackAoeModal — Results face prints the adjudicated save equation', () => {
  it('prints the full equation at both contradiction seams (Saved total exactly at DC, halved; Failed by 1 with negative bonus) while the ledger and log keep the RAW roll + bonus', async () => {
    render(<SaveAttackAoeModal {...baseProps} />);
    await pick('Goblin A', 'Zombie 1');

    await waitFor(() => expect(screen.getByText(/Fireball — Results/)).toBeInTheDocument());
    const rows = [...document.querySelectorAll('.abjure-results-list .abjure-result')].map(r => r.textContent);

    // Seam 1 — SAVED with the total EXACTLY meeting DC (d20 15 + dex 2 = 17 vs DC 17).
    // The PRE-FIX face printed '(rolled 15, halved)' — a Saved verdict beside a
    // number BELOW the DC (the captured contradiction); the byte-exact row also
    // rules out any bare-raw fallback by construction.
    expect(rows).toContain('Goblin A: Saved — takes 6 Fire damage (rolled 15 + 2 = 17 vs DC 17, halved)');
    // Seam 2 — FAILED by exactly 1 with a NEGATIVE bonus (d20 17 + dex -1 = 16,
    // raw die at/over DC 17). The PRE-FIX face printed '(rolled 17)' beside the
    // Failed verdict — the mirror-image contradiction.
    expect(rows).toContain('Zombie 1: Failed — takes 12 Fire damage (rolled 17 + -1 = 16 vs DC 17)');

    // Adjudicated damage: half-on-save floor 12→6 on the save, full 12 on the fail.
    expect(applyDamage.applyDamageToTarget).toHaveBeenCalledWith(expect.anything(), 'Goblin A', 6, ['Fire'], expect.anything());
    expect(applyDamage.applyDamageToTarget).toHaveBeenCalledWith(expect.anything(), 'Zombie 1', 12, ['Fire'], expect.anything());

    // Machine truth is display-only-untouched: the rollback ledger keeps the RAW d20
    // in `roll` beside the adjudicated `total`; the save-damage log row keeps
    // saveRoll + saveBonus as separate fields. Only the face copy changed.
    expect(rollbackRow('Goblin A')).toMatchObject({ saveResult: 'success', roll: 15, total: 17, appliedDamage: 6 });
    expect(rollbackRow('Zombie 1')).toMatchObject({ saveResult: 'failure', roll: 17, total: 16, appliedDamage: 12 });

    expect(saveDamageLogs('Goblin A')[0]).toMatchObject({
      saveResult: 'success', saveRoll: 15, saveBonus: 2, saveDc: 17, finalDamage: 6, mode: 'normal',
    });
    expect(saveDamageLogs('Zombie 1')[0]).toMatchObject({
      saveResult: 'failure', saveRoll: 17, saveBonus: -1, saveDc: 17, finalDamage: 12, mode: 'normal',
    });
  });
});
