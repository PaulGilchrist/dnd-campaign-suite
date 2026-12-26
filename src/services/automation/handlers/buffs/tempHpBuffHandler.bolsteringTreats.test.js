// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// Deterministic contract tests for the Bolstering Treats lane of tempHpBuffHandler
// (handleBolsteringTreats + craftBolsteringTreats). Runtime store and expression
// evaluation are mocked; tempHpService is intentionally REAL so the replace-if-larger
// temp HP contract is exercised here — the sibling suites (vitalityOfTheTree,
// armorOfAgathys, ma0875) explicitly delegate that ownership to this file. No dice,
// no combat context, no timers — stable when the app changes.
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks BEFORE imports ───────────────────────────────────────

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../combat/automation/automationService.js', () => ({
  evaluateAutoExpression: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn().mockResolvedValue(undefined),
}));

// ── Imports ────────────────────────────────────────────────────

import { handle, craftBolsteringTreats } from './tempHpBuffHandler.js';
import * as useRuntimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as automationService from '../../../combat/automation/automationService.js';
import * as logService from '../../../ui/logService.js';

// ── Helpers ────────────────────────────────────────────────────

const campaignName = 'TestCampaign';
const TREATS_KEY = 'chefBolsteringTreats';

function makePlayerStats(overrides = {}) {
  return {
    name: 'Chef',
    proficiency: 2,
    level: 5,
    ...overrides,
  };
}

function makeBolsteringAction(automationOverrides = {}) {
  return {
    name: 'Bolstering Treats',
    automation: {
      type: 'temp_hp_buff',
      craftCount: 'proficiency_bonus',
      tempHpExpression: 'proficiency_bonus',
      action: 'bonus_action',
      ...automationOverrides,
    },
  };
}

function mockTreatStore(treatCount, tempHp = null) {
  useRuntimeState.getRuntimeValue.mockImplementation((_name, key) => {
    if (key === TREATS_KEY) return treatCount;
    if (key === 'tempHp') return tempHp;
    return null;
  });
}

function resetMocks() {
  vi.clearAllMocks();
  useRuntimeState.getRuntimeValue.mockReturnValue(null);
}

// ── Tests ──────────────────────────────────────────────────────

describe('handle — Bolstering Treats', () => {
  beforeEach(resetMocks);

  it('routes to the treats lane when craftCount and tempHpExpression are present: consumes, writes store, returns popup', async () => {
    const action = makeBolsteringAction();
    const ps = makePlayerStats({ proficiency: 2 });
    mockTreatStore(2);

    const result = await handle(action, ps, campaignName);

    expect(result.type).toBe('popup');
    expect(result.payload.type).toBe('automation_info');
    expect(result.payload.name).toBe('Bolstering Treats');
    expect(result.payload.automationType).toBe('temp_hp_buff');
    // Exact match pins the full description, including singular "1 treat remaining".
    expect(result.payload.description).toBe(
      'Bolstering Treats: Ate a bolstering treat, gaining 2 temporary hit points. (1 treat remaining).',
    );
    // Treat decrement and temp HP write (via REAL setTempHp replace-if-larger).
    expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
      'Chef', TREATS_KEY, 1, campaignName,
    );
    expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
      'Chef', 'tempHp', 2, campaignName,
    );
    // Ruling 4.5 conversion (2026-12-21): the automation-dispatch door's
    // treat grant rides the dedicated temp_hp row class (W-LOGFAMILY digest
    // #7) — the CharBonusActions UI door logs the same shape for its lane;
    // full-shape pin here.
    expect(logService.addEntry).toHaveBeenCalledWith(campaignName, {
      type: 'temp_hp',
      targetName: 'Chef',
      amount: 2,
      sourceName: 'Bolstering Treats',
      description: 'Chef ate a bolstering treat, gaining 2 temporary hit points.',
      timestamp: expect.any(Number),
    });
  });

  // Dispatch door (tempHpBuffHandler.js:54) requires BOTH fields; each half
  // alone must fall through instead. The generic lane's own copy is pinned in
  // tempHpBuffHandler.handle.test.js — here the lane BOUNDARY is the contract:
  // no treat copy, no treats-key write, and no expression evaluation (a
  // mis-routed row would evaluate and could spend the store).
  it.each([
    ['tempHpExpression only', { tempHpExpression: '5' }],
    ['craftCount only', { craftCount: 'proficiency_bonus' }],
  ])('does not enter the treats lane with %s', async (_label, automation) => {
    const action = { name: 'Second Wind', automation: { type: 'temp_hp_buff', ...automation } };
    const ps = makePlayerStats();

    const result = await handle(action, ps, campaignName);

    expect(result.payload.description).not.toMatch(/treat/i);
    expect(automationService.evaluateAutoExpression).not.toHaveBeenCalled();
    expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalledWith(
      'Chef', TREATS_KEY, expect.anything(), campaignName,
    );
  });

  it('returns error popup when no treats remain, with zero store writes', async () => {
    const action = makeBolsteringAction();
    const ps = makePlayerStats({ proficiency: 2 });
    mockTreatStore(0);

    const result = await handle(action, ps, campaignName);

    expect(result.type).toBe('popup');
    expect(result.payload.type).toBe('automation_info');
    expect(result.payload.name).toBe('Bolstering Treats');
    expect(result.payload.automationType).toBe('temp_hp_buff');
    expect(result.payload.description).toBe(
      'Bolstering Treats: No treats remaining. Craft more with 1 hour of work or after a Long Rest.',
    );
    expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
  });

  it('evaluates tempHpExpression when it is not proficiency_bonus', async () => {
    const action = makeBolsteringAction({ tempHpExpression: 'level + 5' });
    const ps = makePlayerStats({ level: 5, proficiency: 2 });
    mockTreatStore(3);
    automationService.evaluateAutoExpression.mockReturnValue(10);

    const result = await handle(action, ps, campaignName);

    expect(automationService.evaluateAutoExpression).toHaveBeenCalledWith('level + 5', ps);
    expect(result.payload.description).toBe(
      'Bolstering Treats: Ate a bolstering treat, gaining 10 temporary hit points. (2 treats remaining).',
    );
  });

  // Replace-if-larger is the REAL tempHpService contract this suite owns for the
  // whole handler family: one face per direction of the max() (the null-existing
  // face is covered by the happy-path test above).
  it.each([
    ['keeps the higher existing amount', 5, 2, 5],
    ['overwrites the lower existing amount', 1, 3, 3],
  ])('temp HP: %s', async (_label, existingTempHp, newAmount, expectedWritten) => {
    const action = makeBolsteringAction();
    const ps = makePlayerStats({ proficiency: newAmount });
    mockTreatStore(2, existingTempHp);

    const result = await handle(action, ps, campaignName);

    // The popup reports the amount EATEN even when the store keeps/overwrites
    // a different value — the observable grant face.
    expect(result.payload.description).toContain(`${newAmount} temporary hit points`);
    expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
      'Chef', 'tempHp', expectedWritten, campaignName,
    );
  });

  describe('treat count seeding when the runtime store is unset', () => {
    it('seeds from proficiency_bonus craftCount', async () => {
      const action = makeBolsteringAction();
      const ps = makePlayerStats({ proficiency: 3 });
      useRuntimeState.getRuntimeValue.mockReturnValue(null);

      const result = await handle(action, ps, campaignName);

      expect(result.payload.description).toContain('(2 treats remaining)');
      expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
        'Chef', TREATS_KEY, 2, campaignName,
      );
    });

    it('evaluates a non-proficiency craftCount expression', async () => {
      const action = makeBolsteringAction({ craftCount: 'level + 1' });
      const ps = makePlayerStats({ level: 5, proficiency: 2 });
      useRuntimeState.getRuntimeValue.mockReturnValue(null);
      automationService.evaluateAutoExpression.mockReturnValue(6);

      const result = await handle(action, ps, campaignName);

      expect(automationService.evaluateAutoExpression).toHaveBeenCalledWith('level + 1', ps);
      expect(result.payload.description).toContain('(5 treats remaining)');
    });
  });

  describe('temp HP evaluation errors', () => {
    // The amount guard has TWO arms (`!Number.isFinite` then `<= 0`): NaN pins
    // the non-finite arm (a bare `typeof !== 'number' || <= 0` guard would let
    // it slip through to setTempHp — pre-fix: NaN written to the tempHp key)
    // and 0 pins the non-positive boundary. Other invalid faces (strings,
    // undefined, negatives, Infinity) land on the SAME two arms; the sibling
    // generic-lane suite (tempHpBuffHandler.handle.test.js) pins its own
    // guard's full face list, so this lane needs one representative per arm.
    it.each([
      [NaN, 'NaN_expr'],
      [0, '0'],
    ])('returns error popup when evaluateAutoExpression returns %p (expression: %s)', async (mockReturn, expression) => {
      const action = makeBolsteringAction({ tempHpExpression: expression });
      const ps = makePlayerStats({ proficiency: 2 });
      mockTreatStore(2);
      automationService.evaluateAutoExpression.mockReturnValue(mockReturn);

      const result = await handle(action, ps, campaignName);

      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.description).toBe('Bolstering Treats: Could not calculate temp HP.');
      expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
    });

    it('refuses the proficiency_bonus face when proficiency is missing, without ever evaluating', async () => {
      const action = makeBolsteringAction();
      const ps = makePlayerStats({ proficiency: undefined });
      mockTreatStore(1);

      const result = await handle(action, ps, campaignName);

      expect(result.type).toBe('popup');
      expect(result.payload.description).toBe('Bolstering Treats: Could not calculate temp HP.');
      // The proficiency_bonus short-circuit never reaches the evaluator, and
      // the refusal precedes the treat decrement (zero writes).
      expect(automationService.evaluateAutoExpression).not.toHaveBeenCalled();
      expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
    });
  });
});

describe('craftBolsteringTreats', () => {
  beforeEach(resetMocks);

  // One face per arm of `proficiency || 0`: a real count and a missing one.
  it.each([
    ['Chef', 2, 2],
    ['NoProf', undefined, 0],
  ])('stores proficiency count for %s (proficiency %s → %s treats)', (name, proficiency, expected) => {
    const ps = makePlayerStats({ name, proficiency });

    craftBolsteringTreats(ps, campaignName);

    expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
      name, TREATS_KEY, expected, campaignName,
    );
  });
});
