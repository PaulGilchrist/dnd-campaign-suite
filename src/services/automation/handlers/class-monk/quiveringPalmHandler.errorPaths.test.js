// @maintained-by-ai 2026-12-10
// Seam map for the quiveringPalm cluster: THIS file owns the applyShockwave()
// error lanes — both addEntry(...).catch() sites (the '[quiveringPalm] Error:'
// tag on the save-damage prompt and final-result logs) and the canonical
// ?? no-finalDamage detector in applyShockwaveDamage (a damage result without
// finalDamage must NOT log a spurious resistance-adjust error). Sibling lanes:
// handle() log catches → catchCoverage.test.js / successCatch.test.js;
// shockwave edge cases + the resistance-adjust console.error →
// shockwave.test.js; DC resolution → saveDc.test.js; happy popup copy → .test.js.
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks ──────────────────────────────────────────────────────

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  deleteRuntimeKey: vi.fn(),
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
  getTargetFromAttacker: vi.fn(),
}));

vi.mock('../../../encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(),
}));

vi.mock('../../../automation/common/savePrompt.js', () => ({
  buildSaveDc: vi.fn(),
  createSaveListener: vi.fn(),
}));

vi.mock('../../../dice/diceRoller.js', () => ({
  rollExpression: vi.fn(),
}));

vi.mock('../../../rules/combat/applyDamage.js', () => ({
  applyDamageToTarget: vi.fn(),
}));

// ── Imports ────────────────────────────────────────────────────

import { applyShockwave } from './quiveringPalmHandler.js';
import { addEntry } from '../../../ui/logService.js';
import { getCombatSummary } from '../../../encounters/combatData.js';
import { buildSaveDc, createSaveListener } from '../../../automation/common/savePrompt.js';
import { rollExpression } from '../../../dice/diceRoller.js';
import { applyDamageToTarget } from '../../../rules/combat/applyDamage.js';

// ── Helpers ────────────────────────────────────────────────────

const campaignName = 'test-campaign';

const DEFAULT_ROLL = { total: 55, rolls: [10, 10, 10, 10, 10, 5, 0, 0, 0, 0], modifier: 0 };

// applyShockwave consumes only playerStats.name (buildSaveDc is mocked);
// the fuller fixture shapes in sibling files serve handle()'s resource lanes.
function makePlayerStats() {
  return { name: 'TestMonk' };
}

function makeAction() {
  return {
    name: 'Quivering Palm',
    automation: {
      type: 'quivering_palm',
      damageExpression: '10d12',
      damageType: 'Force',
    },
  };
}

function makeFailedSaveListener() {
  return {
    promise: Promise.resolve({
      roll: 8,
      saveBonus: 2,
      total: 10,
      success: false,
    }),
  };
}

// ── Tests: applyShockwave() error paths ────────────────────────

describe('quiveringPalmHandler.applyShockwave — error paths', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Full baseline: every test overrides only the seam it targets — no
    // order-dependent mock leakage.
    buildSaveDc.mockReturnValue(15);
    createSaveListener.mockReturnValue(makeFailedSaveListener());
    rollExpression.mockReturnValue(DEFAULT_ROLL);
    getCombatSummary.mockReturnValue({ creatures: [{ name: 'Goblin' }] });
    addEntry.mockImplementation(() => Promise.resolve());
    applyDamageToTarget.mockResolvedValue({ finalDamage: 55 });
  });

  // applyShockwave logs twice (save-damage prompt, then final result).
  // Whichever log rejects, the rejection must be swallowed, reported to
  // console, and must not break the shockwave popup.
  it.each([1, 2])('addEntry rejection at log call #%i is swallowed and reported', async (rejectAt) => {
    const logError = new Error(`log failure ${rejectAt}`);
    let call = 0;
    addEntry.mockImplementation(() => {
      call += 1;
      return call === rejectAt ? Promise.reject(logError) : Promise.resolve();
    });

    const consoleSpy = vi.spyOn(console, 'error');

    const result = await applyShockwave(makeAction(), makePlayerStats(), campaignName, 'Goblin');

    expect(consoleSpy).toHaveBeenCalledWith('[quiveringPalm] Error:', logError);
    // Both log sites are still attempted despite the rejection.
    expect(addEntry).toHaveBeenCalledTimes(2);
    expect(result.type).toBe('popup');
    expect(result.payload.finalDamage).toBe(55);

    consoleSpy.mockRestore();
  });

  // Canonical ?? no-finalDamage detector: the damage result is read AFTER the
  // awaited engine call (fixpass#630), so a result WITHOUT finalDamage (or the
  // null refusal) must be treated as "no resistance adjustment" — never a
  // spurious 'Damage adjusted by resistances' error. The resolved result shape
  // below is the async engine contract (applyDamage.js:1286) and discriminates
  // the ?? operator.
  it('does not log a spurious resistance-adjust error when the damage result lacks finalDamage', async () => {
    applyDamageToTarget.mockResolvedValue({});

    const consoleSpy = vi.spyOn(console, 'error');

    const result = await applyShockwave(makeAction(), makePlayerStats(), campaignName, 'Goblin');

    // Guard against vacuity: the damage lane must actually have been reached.
    expect(applyDamageToTarget).toHaveBeenCalled();
    expect(consoleSpy).not.toHaveBeenCalled();
    expect(result.payload.finalDamage).toBe(55);

    consoleSpy.mockRestore();
  });
});