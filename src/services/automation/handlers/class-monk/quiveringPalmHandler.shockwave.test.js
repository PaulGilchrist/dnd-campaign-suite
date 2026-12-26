// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// Seam map for the quiveringPalm cluster — THIS file owns the applyShockwave()
// damage contract: damageExpression/damageType explicit pass-through AND the
// omitted→'10d12'/'Force' fallback leg, the exact applyDamageToTarget engine-call
// args, the diceDisplay payload pin, the cs-null damage-skip guard (unique here —
// nullContext.test.js owns the getCombatContext arm in handle()), the
// resistance-adjust detector POSITIVE legs (finalDamage adjust + intercept
// damageDealt, fixpass#660), the rollExpression-null rawDamage-0 face, and the
// saveRoll/saveBonus ??-0 defaults (payload + result log).
// Sibling lanes: applyShockwave error paths (both addEntry catches + detector
// NEGATIVE legs) → errorPaths.test.js; happy popup copy, half-damage-on-save and
// marker clear → .test.js; real DC resolution → saveDc.test.js; handle()/refusal
// lanes → handle.test.js, nullContext.test.js, catchCoverage.test.js,
// successCatch.test.js; resolveAppliedDamage unit branches →
// damageHandlerUtils.test.js; applyRelease cleanup → release.test.js.
// A full mock baseline is set in beforeEach — tests never rely on mock leakage
// from a preceding test (clearAllMocks preserves implementations).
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
import { getRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { getCombatSummary } from '../../../encounters/combatData.js';
import { buildSaveDc, createSaveListener } from '../../../automation/common/savePrompt.js';
import { rollExpression } from '../../../dice/diceRoller.js';
import { applyDamageToTarget } from '../../../rules/combat/applyDamage.js';

// ── Helpers ────────────────────────────────────────────────────

const campaignName = 'test-campaign';

const DEFAULT_ROLL = { total: 55, rolls: [10, 10, 10, 10, 10, 5, 0, 0, 0, 0], modifier: 0 };

// applyShockwave consumes only playerStats.name (buildSaveDc is mocked); the
// fuller fixture shapes in sibling files serve handle()'s resource lanes.
function makePlayerStats() {
  return { name: 'TestMonk' };
}

function makeAction(automation = {}) {
  return {
    name: 'Quivering Palm',
    automation: {
      type: 'quivering_palm',
      damageExpression: '10d12',
      damageType: 'Force',
      ...automation,
    },
  };
}

function makeSaveListener(result) {
  return { promise: Promise.resolve(result) };
}

// The final-result log row is the one addEntry call carrying a saveFormula.
function findResultLog() {
  return addEntry.mock.calls.map(c => c[1]).find(e => e.saveFormula !== undefined);
}

// ── Tests: applyShockwave() damage contract ────────────────────

describe('quiveringPalmHandler.applyShockwave — damage contract', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Full baseline: every test runs against a complete, explicit mock set
    // and overrides only the seam it targets — no order-dependent leakage.
    buildSaveDc.mockReturnValue(15);
    createSaveListener.mockReturnValue(makeSaveListener({ roll: 8, saveBonus: 2, total: 10, success: false }));
    rollExpression.mockReturnValue(DEFAULT_ROLL);
    getCombatSummary.mockReturnValue({ creatures: [{ name: 'Goblin' }] });
    getRuntimeValue.mockReturnValue([{ name: 'TestMonk' }]);
    applyDamageToTarget.mockResolvedValue({ finalDamage: 55 });
  });

  // Both legs of the `auto.damageExpression || default` / `damageType || default`
  // pair: an explicit value reaches the roller and the engine verbatim, and an
  // omitted one falls back to 10d12/Force. The engine-call contract (target,
  // amount, [type], options with the party characters list) and the diceDisplay
  // payload face are pinned on the same execution.
  it.each([
    ['passes an explicit damageExpression/damageType through', { damageExpression: '8d8', damageType: 'Poison' }, '8d8', 'Poison'],
    ['falls back to 10d12/Force when the automation omits them', { damageExpression: undefined, damageType: undefined }, '10d12', 'Force'],
  ])('%s', async (_label, automation, expectedExpression, expectedType) => {
    const result = await applyShockwave(makeAction(automation), makePlayerStats(), campaignName, 'Goblin');

    // The expression/type must actually reach the roller and the damage call.
    expect(rollExpression).toHaveBeenCalledWith(expectedExpression);
    expect(applyDamageToTarget).toHaveBeenCalledWith(
      expect.objectContaining({ creatures: expect.any(Array) }),
      'Goblin', 55, [expectedType],
      { campaignName, characters: [{ name: 'TestMonk' }], ignoreResistance: false, attackerName: 'TestMonk' }
    );
    expect(result.payload.damageExpression).toBe(expectedExpression);
    expect(result.payload.damageType).toBe(expectedType);
    expect(result.payload.rawDamage).toBe(55);
    expect(result.payload.finalDamage).toBe(55);
    expect(result.payload.diceDisplay).toBe(' (10, 10, 10, 10, 10, 5, 0, 0, 0, 0)');
  });

  // No combat summary ⇒ the engine is never called (applyShockwaveDamage
  // early-returns) while the popup still reports the handler-computed numbers.
  it('skips damage application when combatSummary is null', async () => {
    getCombatSummary.mockReturnValue(null);

    const result = await applyShockwave(makeAction(), makePlayerStats(), campaignName, 'Goblin');

    expect(applyDamageToTarget).not.toHaveBeenCalled();
    expect(result.type).toBe('popup');
    expect(result.payload.rawDamage).toBe(55);
    expect(result.payload.finalDamage).toBe(55);
  });

  // Detector POSITIVE legs (the NEGATIVE legs — result without an applied
  // number, and the null refusal contract — are owned by errorPaths.test.js;
  // the resolveAppliedDamage unit branches by damageHandlerUtils.test.js).
  // fixpass#660 (??-raw face, intercept leg): an INTERCEPTED apply row carries
  // the applied amount under damageDealt (applyDamage.js:852), never
  // finalDamage — the retired `?? finalDamage` read fell it through to the RAW
  // input, blind to the resistance adjustment the intercept frame had already
  // applied. The honest detector reports the applied 30.
  it.each([
    ['a finalDamage result adjusted by resistances', { finalDamage: 27 }, 27],
    ['an intercepted row carrying damageDealt', { intercepted: true, damageDealt: 30 }, 30],
  ])('logs the resistance-adjust error on %s', async (_label, applyResult, applied) => {
    applyDamageToTarget.mockResolvedValue(applyResult);

    const consoleSpy = vi.spyOn(console, 'error');

    const result = await applyShockwave(makeAction(), makePlayerStats(), campaignName, 'Goblin');

    // Guard against vacuity: the damage lane must actually have been reached.
    expect(applyDamageToTarget).toHaveBeenCalled();
    expect(consoleSpy).toHaveBeenCalledWith(`[quiveringPalm] Damage adjusted by resistances: 55 → ${applied}`);
    // Popup reports the handler-computed finalDamage; the discrepancy is
    // surfaced via console.error, not silently rewritten into the payload.
    expect(result.payload.finalDamage).toBe(55);

    consoleSpy.mockRestore();
  });

  it('reports zero damage when the roller returns null', async () => {
    rollExpression.mockReturnValue(null);
    applyDamageToTarget.mockResolvedValue({ finalDamage: 0 });

    const result = await applyShockwave(makeAction(), makePlayerStats(), campaignName, 'Goblin');

    expect(result.payload.rawDamage).toBe(0);
    expect(result.payload.finalDamage).toBe(0);
    expect(result.payload.diceDisplay).toBe('');
  });

  // A save result missing roll/saveBonus defaults to 0 in BOTH the popup
  // payload and the result log row (the two `?? 0` pairs, :247-248 and
  // :287-288). NOTE: the log's saveFormula leg is deliberately NOT asserted
  // here — with saveBonus undefined it currently renders '1d20+undefined'
  // (reported as a source defect; see the orchestrator summary).
  it('defaults a missing save roll/saveBonus to 0 in the payload and the result log', async () => {
    createSaveListener.mockReturnValue(makeSaveListener({ success: false }));

    const result = await applyShockwave(makeAction(), makePlayerStats(), campaignName, 'Goblin');

    expect(result.payload.saveRoll).toBe(0);
    expect(result.payload.saveBonus).toBe(0);
    expect(findResultLog().saveRoll).toBe(0);
    expect(findResultLog().saveBonus).toBe(0);
  });

  // Both legs of the saveFormula ternary (:289): a real bonus appends '+N'
  // (the production-common case), an explicit zero omits '+0'.
  it.each([
    ['adds a non-zero save bonus', { roll: 8, saveBonus: 2, total: 10, success: false }, '1d20+2'],
    ['omits +0 for an explicit zero save bonus', { roll: 8, saveBonus: 0, total: 8, success: false }, '1d20'],
  ])('saveFormula %s', async (_label, saveResult, expectedFormula) => {
    createSaveListener.mockReturnValue(makeSaveListener(saveResult));

    await applyShockwave(makeAction(), makePlayerStats(), campaignName, 'Goblin');

    expect(findResultLog().saveFormula).toBe(expectedFormula);
  });
});