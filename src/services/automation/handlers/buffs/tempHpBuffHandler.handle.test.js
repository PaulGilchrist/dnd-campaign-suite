// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25 — deterministic contract tests for handle()'s GENERIC temp_hp_buff
// lane (missing expression, failed evaluation, grant + popup copy, log-failure tolerance). Fixed
// lanes are owned by the sibling suites: bolsteringTreats, mantleOfInspiration, multiTargetAlly,
// vitalityOfTheTree, grantTempHpOnRage; the real-resolver disk-row pin is bareLaneDiskRows.
// The generic lane consumes the ONE canonical field `buffExpression` (the bare lane's disk rows:
// 5e Dark One's Blessing + Inspiring Leader); no dual-read fallback.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../combat/automation/automationService.js', () => ({
  evaluateAutoExpression: vi.fn(),
}));

vi.mock('./tempHpService.js', () => ({
  setTempHp: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn().mockResolvedValue(undefined),
}));

import { handle } from './tempHpBuffHandler.js';
import * as useRuntimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as automationService from '../../../combat/automation/automationService.js';
import * as tempHpService from './tempHpService.js';
import * as logService from '../../../ui/logService.js';
import { campaignName, makePlayerStats, makeAction } from './tempHpBuff.test-utils.js';

function resetMocks() {
  useRuntimeState.getRuntimeValue.mockReset();
  useRuntimeState.setRuntimeValue.mockReset();
  automationService.evaluateAutoExpression.mockReset();
  tempHpService.setTempHp.mockReset();
  logService.addEntry.mockReset();
  logService.addEntry.mockResolvedValue(undefined);
}

describe('handle — missing buffExpression', () => {
  beforeEach(() => resetMocks());

  // Case 2 is the no-dual-read pin (no-fallback doctrine): a row carrying ONLY
  // `tempHpExpression` (the 2024 special-lane field — no disk row pairs it with
  // the bare lane) still dead-ends here; it must NOT be laundered into a grant
  // by a second field read.
  it.each([
    ['absent', {}],
    ['replaced by a tempHpExpression decoy', { tempHpExpression: 'level + 5' }],
  ])('returns info popup with zero side effects when buffExpression is %s', async (_label, automation) => {
    const ps = makePlayerStats();
    const action = makeAction(automation);

    const result = await handle(action, ps, campaignName);

    expect(result.type).toBe('popup');
    expect(result.payload.type).toBe('automation_info');
    expect(result.payload.name).toBe('Second Wind');
    expect(result.payload.automationType).toBe('temp_hp_buff');
    expect(result.payload.description).toBe('Second Wind: No temp HP expression defined.');
    expect(automationService.evaluateAutoExpression).not.toHaveBeenCalled();
    expect(tempHpService.setTempHp).not.toHaveBeenCalled();
    expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
  });
});

describe('handle — invalid evaluation result', () => {
  beforeEach(() => resetMocks());

  // One case per refusal face of the `!Number.isFinite(amount) || amount <= 0`
  // guard: a non-number (string — the realistic failed-evaluation face; null
  // takes the same arm), zero (the non-positive boundary; negatives take the
  // same comparison), and NaN (typeof-only guards would PASS NaN — only the
  // isFinite clause refuses it; Infinity takes the identical arm).
  it.each([
    ['not-a-number', 'INVALID_EXPR'],
    [0, '0'],
    [NaN, 'NaN_expr'],
  ])('returns popup when evaluateAutoExpression returns %p (expression: %s)', async (mockReturn, expression) => {
    const action = makeAction({ buffExpression: expression });
    const ps = makePlayerStats();
    automationService.evaluateAutoExpression.mockReturnValue(mockReturn);

    const result = await handle(action, ps, campaignName);

    expect(result.type).toBe('popup');
    expect(result.payload.type).toBe('automation_info');
    expect(result.payload.name).toBe('Second Wind');
    expect(result.payload.description).toContain('Could not calculate temp HP');
    expect(result.payload.description).toContain(String(expression));
    expect(tempHpService.setTempHp).not.toHaveBeenCalled();
    expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
  });
});

describe('handle — successful temp HP', () => {
  beforeEach(() => resetMocks());

  it('calls setTempHp, returns popup with success description, and omits ongoing healing text', async () => {
    const action = makeAction({ buffExpression: 'level + 5' });
    const ps = makePlayerStats();
    automationService.evaluateAutoExpression.mockReturnValue(8);

    const result = await handle(action, ps, campaignName);

    expect(result.type).toBe('popup');
    expect(result.payload.type).toBe('automation_info');
    expect(result.payload.name).toBe('Second Wind');
    expect(result.payload.automationType).toBe('temp_hp_buff');
    // Exact pin doubles as the "no ongoing healing text" negative when ongoingHealingExpression is empty.
    expect(result.payload.description).toBe('Gained 8 temporary hit points from Second Wind.');
    expect(result.payload.description).not.toContain('At the start of each turn');
    // Exact expression consumed — pins the FIELD end-to-end, not just the grant.
    expect(automationService.evaluateAutoExpression).toHaveBeenCalledWith('level + 5', ps);
    expect(tempHpService.setTempHp).toHaveBeenCalledWith('Grog', 8, campaignName);
    // Ruling 4.5 conversion (2026-12-21): the bare-lane grant rides the
    // dedicated temp_hp row class (W-LOGFAMILY digest #7) — full-shape pin
    // (the 5e Dark One's Blessing disk row is the lane's only live producer).
    expect(logService.addEntry).toHaveBeenCalledWith(campaignName, {
      type: 'temp_hp',
      targetName: 'Grog',
      amount: 8,
      sourceName: 'Second Wind',
      description: 'Grog gains 8 temporary hit points from Second Wind.',
      timestamp: expect.any(Number),
    });
  });

  it('still returns the grant popup when the log write rejects — log failure is non-fatal', async () => {
    const action = makeAction({ buffExpression: 'level + 5' });
    const ps = makePlayerStats();
    automationService.evaluateAutoExpression.mockReturnValue(8);
    logService.addEntry.mockRejectedValue(new Error('log down'));

    const result = await handle(action, ps, campaignName);

    expect(result.type).toBe('popup');
    expect(result.payload.description).toBe('Gained 8 temporary hit points from Second Wind.');
    expect(tempHpService.setTempHp).toHaveBeenCalledWith('Grog', 8, campaignName);
  });

  it.each([
    ['explicit range', '30 ft', 'within 30 ft.'],
    ['default range (absent)', undefined, 'within 10 ft.'],
  ])(
    'appends ongoing healing text with %s when ongoingHealingExpression is set',
    async (_label, healingRange, expectedRangeFragment) => {
      const action = makeAction({
        buffExpression: 'level + 5',
        ongoingHealingExpression: '1d4',
        healingRange,
      });
      const ps = makePlayerStats();
      automationService.evaluateAutoExpression.mockReturnValue(8);

      const result = await handle(action, ps, campaignName);

      expect(result.payload.description).toBe(
        `Gained 8 temporary hit points from Second Wind. At the start of each turn while raging, can grant temp HP to a creature ${expectedRangeFragment}`,
      );
      expect(tempHpService.setTempHp).toHaveBeenCalledWith('Grog', 8, campaignName);
    },
  );
});