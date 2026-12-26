// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Seam map for the quiveringPalm cluster: THIS file owns the applyShockwave()
// error lanes — both addEntry(...).catch() sites (the '[quiveringPalm] Error:'
// tag on the save-damage prompt and final-result logs) and the
// resolveAppliedDamage detector in applyShockwaveDamage (a damage result
// without an applied number must NOT log a spurious resistance-adjust error;
// the null refusal carries the fleet's loud honest-null contract — fixpass#660).
// Sibling lanes:
// handle() log catches → catchCoverage.test.js / successCatch.test.js;
// shockwave edge cases + the resistance-adjust console.error →
// shockwave.test.js; DC resolution → saveDc.test.js; happy popup copy → .test.js.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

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

  // Spy hygiene: restoreAllMocks undoes vi.spyOn spies even when an assertion
  // fails mid-test (no spy leakage into later cases). It only touches spies —
  // the vi.fn() module mocks keep their beforeEach baseline.
  afterEach(() => {
    vi.restoreAllMocks();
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

    expect(consoleSpy).toHaveBeenCalledTimes(1);
    expect(consoleSpy).toHaveBeenCalledWith('[quiveringPalm] Error:', logError);
    // Both log sites are still attempted despite the rejection.
    expect(addEntry).toHaveBeenCalledTimes(2);
    expect(result.type).toBe('popup');
    expect(result.payload.finalDamage).toBe(55);
  });

  // resolveAppliedDamage detector (fixpass#630 async read + fixpass#660
  // honest-null contract): the damage result is read AFTER the awaited engine
  // call, so a result WITHOUT an applied number (no finalDamage, no intercept
  // damageDealt) reads as "no resistance adjustment" — never a spurious
  // 'Damage adjusted by resistances' error. The resolved result shape below is
  // the async engine contract (applyDamage.js:1286).
  it('does not log a spurious resistance-adjust error when the damage result lacks finalDamage', async () => {
    applyDamageToTarget.mockResolvedValue({});

    const consoleSpy = vi.spyOn(console, 'error');

    const result = await applyShockwave(makeAction(), makePlayerStats(), campaignName, 'Goblin');

    // Guard against vacuity: the damage lane must actually have been reached.
    expect(applyDamageToTarget).toHaveBeenCalled();
    expect(consoleSpy).not.toHaveBeenCalled();
    expect(result.payload.finalDamage).toBe(55);
  });

  // fixpass#660 (??-raw face — the #628/#646/#652 family law): the
  // null-refusal leg. The retired `applyResult?.finalDamage ?? finalDamage`
  // read the refusal as "processed, unadjusted" — total silence where the
  // fleet contract demands the loud honest-null error. The detector still
  // claims NO resistance adjustment (nothing was applied), but the refusal now
  // speaks via resolveAppliedDamage.
  it('speaks the fleet loud refusal contract on a null apply result — no spurious adjusted error', async () => {
    applyDamageToTarget.mockResolvedValue(null);

    const consoleSpy = vi.spyOn(console, 'error');

    const result = await applyShockwave(makeAction(), makePlayerStats(), campaignName, 'Goblin');

    expect(applyDamageToTarget).toHaveBeenCalled();
    // Exactly ONE loud error: the fleet refusal contract — nothing else speaks.
    expect(consoleSpy).toHaveBeenCalledTimes(1);
    expect(consoleSpy).toHaveBeenCalledWith('[resolveAppliedDamage] applyResult is null — no damage was applied; callers must make no damage claim.');
    expect(consoleSpy).not.toHaveBeenCalledWith(expect.stringContaining('Damage adjusted by resistances'));
    expect(result.payload.finalDamage).toBe(55);
  });
});