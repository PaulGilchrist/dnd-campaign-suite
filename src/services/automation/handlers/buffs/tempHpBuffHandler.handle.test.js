// @maintained-by-ai 2026-12-15 — deterministic contract tests for handle()'s GENERIC temp_hp_buff
// lane (missing expression, failed evaluation, grant + popup copy). Fixed lanes are owned by the
// sibling suites: bolsteringTreats, mantleOfInspiration, multiTargetAlly, vitalityOfTheTree,
// grantTempHpOnRage. The generic lane consumes the ONE canonical field `buffExpression` (the bare
// disk rows: 5e Dark One's Blessing + Inspiring Leader); no dual-read fallback.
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

  it('returns info popup with correct metadata and zero side effects when buffExpression is absent', async () => {
    const ps = makePlayerStats();
    const action = makeAction({});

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

  // No-dual-read pin (no-fallback doctrine): the bare lane consumes ONE canonical
  // field. A row carrying only `tempHpExpression` (the 2024 special-lane field —
  // no disk row pairs it with the bare lane) still dead-ends here; it must NOT be
  // laundered into a grant by a second field read.
  it('does not read tempHpExpression as a fallback field', async () => {
    const ps = makePlayerStats();
    const action = makeAction({ tempHpExpression: 'level + 5', buffExpression: '' });

    const result = await handle(action, ps, campaignName);

    expect(result.type).toBe('popup');
    expect(result.payload.description).toBe('Second Wind: No temp HP expression defined.');
    expect(automationService.evaluateAutoExpression).not.toHaveBeenCalled();
    expect(tempHpService.setTempHp).not.toHaveBeenCalled();
  });
});

describe('handle — invalid evaluation result', () => {
  beforeEach(() => resetMocks());

  // One case per refusal face of the amount guard: the non-number arm (a string
  // — null takes the same arm) and the non-positive arm (0 is the boundary;
  // negatives take the same comparison). NaN/Infinity slip past
  // `typeof !== 'number' || <= 0` — the !Number.isFinite clause (grantTempHpOnRage's
  // finiteness guard) refuses them instead of granting non-finite temp HP with a
  // "Gained NaN temporary hit points" popup.
  it.each([
    ['not-a-number', 'INVALID_EXPR'],
    [0, '0'],
    [NaN, 'NaN_expr'],
    [Infinity, 'Infinity_expr'],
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
