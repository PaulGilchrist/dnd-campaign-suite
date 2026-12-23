// @maintained-by-ai 2026-10-15 — deterministic contract tests for the multiTargetAlly (Inspiring Leader)
// lane of tempHpBuffHandler: handle() modal payload, FT-046 featName→ASI resolution and
// once-per-rest latch, confirmBolsteringPerformance apply/clamp/log. Fully mocked, no timers,
// no DOM — stable unless the handler's contract changes.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn().mockResolvedValue(undefined),
  setRuntimeObject: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../combat/automation/automationService.js', () => ({
  evaluateAutoExpression: vi.fn(),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
  addExpiration: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn().mockResolvedValue({}),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}));

// fixpass#1272 (queue S231 face b): the lane's 30-ft range gate REUSES the
// universal isWithinRange mechanism. isDistanceInRange rides the factory only
// to satisfy the REAL rangeValidation module's import (the pins want the real
// rangeToFeet parser: the row's authored "30 ft" must reach the check as 30).
vi.mock('../../../rules/combat/rangeCheck.js', () => ({
  isWithinRange: vi.fn(),
  isDistanceInRange: vi.fn(),
}));

import { handle, confirmBolsteringPerformance } from './tempHpBuffHandler.js';
import * as useRuntimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as automationService from '../../../combat/automation/automationService.js';
import * as damageUtils from '../../../rules/combat/damageUtils.js';
import * as logService from '../../../ui/logService.js';
import * as rangeCheck from '../../../rules/combat/rangeCheck.js';
import { campaignName, makePlayerStats, makeAction } from './tempHpBuff.test-utils.js';

function resetMocks() {
  useRuntimeState.getRuntimeValue.mockClear().mockReset();
  useRuntimeState.setRuntimeValue.mockClear().mockResolvedValue(undefined);
  useRuntimeState.setRuntimeObject.mockClear().mockResolvedValue(undefined);
  automationService.evaluateAutoExpression.mockClear().mockReset();
  damageUtils.getCombatContext.mockClear().mockReset();
  logService.addEntry.mockClear();
  rangeCheck.isWithinRange.mockClear().mockReset().mockResolvedValue(true);
}

function makeInspiringLeaderSetup(psOverrides = {}) {
  const ps = makePlayerStats({
    level: 20,
    name: 'HeroesFeastBard',
    featAbilityChoices: {
      'Inspiring Leader-0': { assignment: 'Wisdom' },
    },
    abilities: [
      { name: 'Charisma', score: 21, bonus: 5 },
      { name: 'Wisdom', score: 10, bonus: 0 },
    ],
    ...psOverrides,
  });
  const action = makeAction({
    tempHpExpression: 'level + Math.max(CHA modifier, WIS modifier)',
    targets: 6,
    includesSelf: true,
    multiTargetAlly: true,
  }, { name: 'Bolstering Performance', featName: 'Inspiring Leader' });
  return { ps, action };
}

// ────────────────────────────────────────────────────────────────
// handleMultiTargetAllyTempHp — route detection & modal payload
// ────────────────────────────────────────────────────────────────

describe('handleMultiTargetAllyTempHp', () => {
  beforeEach(() => resetMocks());

  it('returns a modal with temp HP amount and { name }-shaped combat creature targets', async () => {
    const ps = makePlayerStats({ level: 5, name: 'Leader' });
    const action = makeAction({
      tempHpExpression: 'level + 3',
      range: '30 ft',
      targets: 6,
      includesSelf: true,
      multiTargetAlly: true,
    });
    automationService.evaluateAutoExpression.mockReturnValue(8);

    damageUtils.getCombatContext.mockResolvedValue({
      creatures: [
        { name: 'Leader' },
        { name: 'Ally1', someOtherProp: 'stripped' },
        { name: 'Ally2' },
      ],
    });

    const result = await handle(action, ps, campaignName, 'test-map');

    expect(result.type).toBe('modal');
    expect(result.modalName).toBe('bolsteringPerformanceTarget');
    expect(result.payload.tempHp).toBe(8);
    expect(result.payload.maxTargets).toBe(6);
    // creatureTargets are projected to { name } only — extra props are stripped
    expect(result.payload.creatureTargets).toEqual([
      { name: 'Leader' },
      { name: 'Ally1' },
      { name: 'Ally2' },
    ]);
    expect(result.payload.action).toBe(action);
    expect(result.payload.playerStats).toBe(ps);
    expect(result.payload.campaignName).toBe(campaignName);
    expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
  });

  it('defaults modal maxTargets to 6 when automation.targets is absent', async () => {
    const ps = makePlayerStats({ level: 5, name: 'Leader' });
    const action = makeAction({
      tempHpExpression: 'level + 3',
      multiTargetAlly: true,
    });
    automationService.evaluateAutoExpression.mockReturnValue(8);
    damageUtils.getCombatContext.mockResolvedValue({ creatures: [] });

    const result = await handle(action, ps, campaignName, 'test-map');

    expect(result.type).toBe('modal');
    expect(result.payload.maxTargets).toBe(6);
  });

  it('returns empty creatureTargets when combat context is null', async () => {
    const ps = makePlayerStats({ level: 5, name: 'Leader' });
    const action = makeAction({
      tempHpExpression: 'level + 3',
      multiTargetAlly: true,
    });
    automationService.evaluateAutoExpression.mockReturnValue(8);
    damageUtils.getCombatContext.mockResolvedValue(null);

    const result = await handle(action, ps, campaignName, 'test-map');

    expect(result.type).toBe('modal');
    expect(result.payload.creatureTargets).toEqual([]);
    expect(result.payload.tempHp).toBe(8);
  });

  it('returns the evaluated expression amount when no ASI choice matches', async () => {
    const ps = makePlayerStats({
      level: 10,
      name: 'Leader',
      abilities: [
        { name: 'Charisma', score: 18, bonus: 4 },
        { name: 'Wisdom', score: 16, bonus: 3 },
      ],
    });
    const action = makeAction({
      tempHpExpression: 'level + Math.max(CHA modifier, WIS modifier)',
      multiTargetAlly: true,
    });
    automationService.evaluateAutoExpression.mockReturnValue(14);
    damageUtils.getCombatContext.mockResolvedValue({ creatures: [{ name: 'Leader' }] });

    const result = await handle(action, ps, campaignName, 'test-map');

    expect(result.type).toBe('modal');
    expect(result.payload.tempHp).toBe(14);
  });

  // fixpass#1262 (B5-13 / charter Class A): the hardcoded level +
  // max(CHA,WIS) fallback is RETIRED — an unresolvable row face refuses
  // (the caller's Number.isFinite guard), it never fabricates the 2024
  // formula's amount. Pre-#1262 this pin expected the fabricated 14
  // (10 + max(4, 2)) in a modal; the falsifier now reddens a mutant that
  // restores the fallback.
  it('refuses when the row expression does not resolve — NO fall-through to the retired max(CHA,WIS) fabrication', async () => {
    const ps = makePlayerStats({
      level: 10,
      name: 'Leader',
      abilities: [
        { name: 'Charisma', score: 18, bonus: 4 },
        { name: 'Wisdom', score: 14, bonus: 2 },
      ],
    });
    const action = makeAction({
      tempHpExpression: 'invalid_expr',
      multiTargetAlly: true,
    });
    automationService.evaluateAutoExpression.mockReturnValue('invalid_expr');
    damageUtils.getCombatContext.mockResolvedValue({ creatures: [{ name: 'Leader' }] });

    const result = await handle(action, ps, campaignName, 'test-map');

    expect(result.type).toBe('popup');
    expect(result.modalName).toBeUndefined();
    expect(result.payload.description).toBe('Second Wind: Could not calculate temp HP.');
    expect(damageUtils.getCombatContext).not.toHaveBeenCalled();
    expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
  });

  // fixpass#1262: same retirement on the no-abilities face — the evaluator's
  // undefined (a failed resolution) reaches the caller's guard and refuses;
  // the retired level + max(0,0) = 10 fabrication must NOT fire.
  it('refuses when the expression does not resolve with no abilities array — NO fall-through to the retired level+0 fabrication', async () => {
    const ps = makePlayerStats({
      level: 10,
      name: 'Leader',
      abilities: undefined,
    });
    const action = makeAction({
      tempHpExpression: 'level + Math.max(CHA modifier, WIS modifier)',
      multiTargetAlly: true,
    });
    damageUtils.getCombatContext.mockResolvedValue({ creatures: [] });

    const result = await handle(action, ps, campaignName, 'test-map');

    expect(result.type).toBe('popup');
    expect(result.modalName).toBeUndefined();
    expect(result.payload.description).toBe('Second Wind: Could not calculate temp HP.');
    expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
  });

  // Non-finite refusal: resolveInspiringLeaderTempHp yields NaN when the chosen
  // ability's score is non-numeric (the file-local modifier arithmetic
  // Math.floor(('not-a-number' - 10) / 2) = NaN, threaded through level +
  // modifier) — the guard's Number.isFinite arm refuses it instead of opening
  // the modal with tempHp: NaN (pre-fix both guard arms pass NaN: typeof is
  // 'number', NaN <= 0 is false). fixpass#1262 note: the "evaluator NaN can
  // NOT reach this guard" arm of the old comment is DEAD — the hardcoded
  // modifier fallback that absorbed it is retired (B5-13), so a failed
  // evaluation now reaches this guard too (pinned in the refusal pins below).
  it('refuses with the "Could not calculate" popup when the resolved amount is NaN (non-numeric ability score)', async () => {
    const ps = makePlayerStats({
      level: 5,
      name: 'Leader',
      featAbilityChoices: { 'Inspiring Leader-0': { assignment: 'Wisdom' } },
      abilities: [{ name: 'Wisdom', score: 'not-a-number' }],
    });
    const action = makeAction(
      { multiTargetAlly: true },
      { name: 'Bolstering Performance', featName: 'Inspiring Leader' },
    );

    const result = await handle(action, ps, campaignName, 'test-map');

    expect(result.type).toBe('popup');
    expect(result.modalName).toBeUndefined();
    expect(result.payload.description).toBe('Bolstering Performance: Could not calculate temp HP.');
    // The chosenAbility path drove the NaN — no expression was evaluated.
    expect(automationService.evaluateAutoExpression).not.toHaveBeenCalled();
    expect(damageUtils.getCombatContext).not.toHaveBeenCalled();
    expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
  });
});

// ────────────────────────────────────────────────────────────────
// fixpass#758 (backlog :376, gated ruling FIX THE CODE): the 5e Inspiring
// Leader row (public/data/feats.json 'inspiring-leader') carries its amount
// in its OWN buffExpression ("level + CHA modifier") and NO tempHpExpression.
// The lane must read the row's field — a WIS>CHA 5e character is the
// discriminating face: the pre-fix lane fell through to the hardcoded 2024
// level + max(CHA,WIS); the fixed lane resolves buffExpression. (The REAL
// engine counterpart on the DISK row's bytes is owned by
// tempHpBuffHandler.multiTargetAlly.5eBuffExpression.test.js.)
// ────────────────────────────────────────────────────────────────

describe('5e Inspiring Leader — buffExpression amount resolution', () => {
  beforeEach(() => resetMocks());

  // Discriminating face: WIS +5 > CHA +2 at level 20. The pre-fix lane never
  // read buffExpression → hardcoded level + max(2, 5) = 25; the fixed lane
  // resolves the row's buffExpression → 20 + CHA(+2) = 22.
  it('resolves the 5e row\'s buffExpression: level 20 + CHA +2 = 22, NOT the 2024 max(CHA,WIS) = 25', async () => {
    const ps = makePlayerStats({
      level: 20,
      name: 'FiveELeader',
      abilities: [
        { name: 'Charisma', score: 14, bonus: 2 },
        { name: 'Wisdom', score: 20, bonus: 5 },
      ],
    });
    const action = makeAction({
      buffExpression: 'level + CHA modifier',
      targets: 6,
      multiTargetAlly: true,
    }, { name: 'Inspiring Leader', featName: 'Inspiring Leader' });
    automationService.evaluateAutoExpression.mockImplementation(
      (expr) => (expr === 'level + CHA modifier' ? 22 : undefined),
    );
    damageUtils.getCombatContext.mockResolvedValue({ creatures: [{ name: 'FiveELeader' }] });

    const result = await handle(action, ps, campaignName, 'test-map');

    expect(result.type).toBe('modal');
    expect(result.payload.tempHp).toBe(22);
    // The amount came from the ROW'S FIELD — the lane read buffExpression.
    expect(automationService.evaluateAutoExpression).toHaveBeenCalledWith('level + CHA modifier', ps);
  });

  it('refuses via the guard when the 5e row\'s buffExpression does not resolve — NO fall-through to the 2024 max(CHA,WIS) fallback', async () => {
    const ps = makePlayerStats({
      level: 20,
      name: 'FiveELeader',
      abilities: [
        { name: 'Charisma', score: 14, bonus: 2 },
        { name: 'Wisdom', score: 20, bonus: 5 },
      ],
    });
    const action = makeAction({
      buffExpression: 'level + CHA modifier',
      multiTargetAlly: true,
    }, { name: 'Inspiring Leader', featName: 'Inspiring Leader' });
    // The evaluator's unresolvable face: the expression returned verbatim.
    automationService.evaluateAutoExpression.mockReturnValue('level + CHA modifier');
    damageUtils.getCombatContext.mockResolvedValue({ creatures: [] });

    const result = await handle(action, ps, campaignName, 'test-map');

    expect(result.type).toBe('popup');
    expect(result.modalName).toBeUndefined();
    expect(result.payload.description).toBe('Inspiring Leader: Could not calculate temp HP.');
    expect(automationService.evaluateAutoExpression).toHaveBeenCalledWith('level + CHA modifier', ps);
    expect(damageUtils.getCombatContext).not.toHaveBeenCalled();
    expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
  });
});

// ────────────────────────────────────────────────────────────────
// FT-046: featName threading (amount) + once-per-rest latch
// ────────────────────────────────────────────────────────────────

describe('FT-046 Inspiring Leader — featName resolves chosen ability', () => {
  beforeEach(() => resetMocks());

  // Distinguishing: chosen WIS is +0 (→ 20) while CHA is +5 (fallback would yield 25),
  // so a pass proves the featAbilityChoices assignment drove the modifier — not the fallback.
  it.each([
    ['2024 object format', { 'Inspiring Leader-0': { assignment: 'Wisdom' } }],
    ['legacy string format', { 'Inspiring Leader-0': 'Wisdom' }],
  ])('uses featName (not benefit name) for %s lookup: level 20 + WIS +0 = 20', async (_label, featAbilityChoices) => {
    const { ps, action } = makeInspiringLeaderSetup({ featAbilityChoices });
    damageUtils.getCombatContext.mockResolvedValue({ creatures: [{ name: 'HeroesFeastBard' }] });

    const result = await handle(action, ps, campaignName, 'test-map');

    expect(result.type).toBe('modal');
    expect(result.payload.tempHp).toBe(20);
  });

  // fixpass#1262 (B5-13): the retired hardcoded fallback would ALSO have
  // yielded 25 on this CHA+5 face — the pin now proves the SOURCE: without
  // featName the chosen-ability lookup misses and the ROW's own
  // tempHpExpression drives the amount through the evaluator (the call is
  // asserted), never a code-side formula. The companion refusal pins above
  // prove the fabrication is gone when the row face fails to resolve.
  it('without featName the chosen-ability lookup misses — the ROW tempHpExpression drives the amount, never the retired max(CHA,WIS) code formula', async () => {
    const { ps, action } = makeInspiringLeaderSetup();
    delete action.featName;
    automationService.evaluateAutoExpression.mockReturnValue(25);
    damageUtils.getCombatContext.mockResolvedValue({ creatures: [] });

    const result = await handle(action, ps, campaignName, 'test-map');

    expect(result.type).toBe('modal');
    expect(result.payload.tempHp).toBe(25);
    expect(automationService.evaluateAutoExpression).toHaveBeenCalledWith(
      'level + Math.max(CHA modifier, WIS modifier)', ps,
    );
  });
});

describe('FT-046 Inspiring Leader — once-per-rest latch', () => {
  beforeEach(() => resetMocks());

  it('refuses while latched: popup not modal, inspiring_leader_refused log, zero runtime writes', async () => {
    const { ps, action } = makeInspiringLeaderSetup();
    useRuntimeState.getRuntimeValue.mockImplementation((name, key) =>
      (name === 'HeroesFeastBard' && key === 'inspiringLeaderUsedSinceRest') ? true : undefined,
    );

    const result = await handle(action, ps, campaignName, 'test-map');

    expect(result.type).toBe('popup');
    expect(result.payload.description).toContain('Already used this rest');
    expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      type: 'automation',
      automationType: 'inspiring_leader_refused',
      characterName: 'HeroesFeastBard',
    }));
    expect(damageUtils.getCombatContext).not.toHaveBeenCalled();
    expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
    expect(useRuntimeState.setRuntimeObject).not.toHaveBeenCalled();
  });

  it('stamps the latch merged with self tempHp in one awaited write when bard included', async () => {
    const { ps, action } = makeInspiringLeaderSetup();
    useRuntimeState.getRuntimeValue.mockImplementation((name, key) =>
      (name === 'HeroesFeastBard' && key === 'tempHp') ? 5 : 0,
    );

    await confirmBolsteringPerformance(
      action, ps, campaignName, ['HeroesFeastBard', 'Ally1'], 20,
    );

    expect(useRuntimeState.setRuntimeObject).toHaveBeenCalledTimes(1);
    expect(useRuntimeState.setRuntimeObject).toHaveBeenCalledWith(
      'HeroesFeastBard',
      { inspiringLeaderUsedSinceRest: true, tempHp: 20 },
      campaignName,
    );
    const tempHpCalls = useRuntimeState.setRuntimeValue.mock.calls.filter(
      (c) => c[1] === 'tempHp',
    );
    expect(tempHpCalls.length).toBe(1);
    expect(tempHpCalls[0][0]).toBe('Ally1');
    expect(tempHpCalls[0][2]).toBe(20);
  });

  it('keeps higher existing self tempHp (replace-if-larger) while stamping the latch', async () => {
    const { ps, action } = makeInspiringLeaderSetup();
    useRuntimeState.getRuntimeValue.mockImplementation((name, key) =>
      (name === 'HeroesFeastBard' && key === 'tempHp') ? 30 : 0,
    );

    await confirmBolsteringPerformance(
      action, ps, campaignName, ['HeroesFeastBard'], 20,
    );

    expect(useRuntimeState.setRuntimeObject).toHaveBeenCalledWith(
      'HeroesFeastBard',
      { inspiringLeaderUsedSinceRest: true, tempHp: 30 },
      campaignName,
    );
    expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
  });

  it('stamps the latch on allies-only grants too', async () => {
    const { ps, action } = makeInspiringLeaderSetup();

    await confirmBolsteringPerformance(
      action, ps, campaignName, ['Ally1', 'Ally2'], 20,
    );

    expect(useRuntimeState.setRuntimeObject).toHaveBeenCalledTimes(1);
    expect(useRuntimeState.setRuntimeObject).toHaveBeenCalledWith(
      'HeroesFeastBard',
      { inspiringLeaderUsedSinceRest: true },
      campaignName,
    );
  });
});

// ────────────────────────────────────────────────────────────────
// confirmBolsteringPerformance
// ────────────────────────────────────────────────────────────────

describe('confirmBolsteringPerformance', () => {
  beforeEach(resetMocks);

  it('applies temp HP to selected targets and returns success popup', async () => {
    const action = makeAction({
      type: 'temp_hp_buff',
      targets: 6,
    });
    const ps = makePlayerStats({ name: 'Leader' });

    const result = await confirmBolsteringPerformance(
      action, ps, campaignName, ['Ally1', 'Ally2'], 10,
    );

    expect(result.type).toBe('popup');
    expect(result.payload.type).toBe('automation_info');
    expect(result.payload.name).toBe('Second Wind');
    expect(result.payload.automationType).toBe('temp_hp_buff');
    expect(result.payload.description).toContain('10 temporary hit points');
    expect(result.payload.description).toContain('2 creatures');
    expect(result.payload.description).toContain('Ally1, Ally2');

    const tempHpCalls = useRuntimeState.setRuntimeValue.mock.calls.filter(
      (c) => c[1] === 'tempHp',
    );
    expect(tempHpCalls.length).toBe(2);
    expect(tempHpCalls[0][2]).toBe(10);
    expect(tempHpCalls[1][2]).toBe(10);
  });

  it('preserves higher existing temp HP using Math.max', async () => {
    const action = makeAction({
      type: 'temp_hp_buff',
      targets: 6,
    });
    const ps = makePlayerStats({ name: 'Leader' });

    useRuntimeState.getRuntimeValue.mockImplementation((_name, key) => {
      if (key === 'tempHp') {
        if (_name === 'Ally1') return 20;
        if (_name === 'Ally2') return 0;
      }
      return 0;
    });

    await confirmBolsteringPerformance(
      action, ps, campaignName, ['Ally1', 'Ally2'], 10,
    );

    const tempHpCalls = useRuntimeState.setRuntimeValue.mock.calls.filter(
      (c) => c[1] === 'tempHp',
    );
    const ally1Call = tempHpCalls.find((c) => c[0] === 'Ally1');
    expect(ally1Call[2]).toBe(20);

    const ally2Call = tempHpCalls.find((c) => c[0] === 'Ally2');
    expect(ally2Call[2]).toBe(10);
  });

  // One clamp table for (selectedTargets || []).slice(0, auto?.targets || 6):
  // explicit cap, tighter explicit cap, and the || 6 default when targets is absent.
  it.each([
    ['targets:1', { targets: 1 }, ['First', 'Second', 'Third'], ['First']],
    ['targets:2', { targets: 2 }, ['A', 'B', 'C', 'D'], ['A', 'B']],
    ['default 6 (targets absent)', {}, ['A', 'B', 'C', 'D', 'E', 'F', 'G'], ['A', 'B', 'C', 'D', 'E', 'F']],
  ])('clamps grants to the first N targets (%s)', async (_label, automation, selectedTargets, expected) => {
    const action = makeAction({ type: 'temp_hp_buff', ...automation });
    const ps = makePlayerStats({ name: 'Leader' });

    await confirmBolsteringPerformance(
      action, ps, campaignName, selectedTargets, 10,
    );

    const grantedNames = useRuntimeState.setRuntimeValue.mock.calls
      .filter((c) => c[1] === 'tempHp')
      .map((c) => c[0]);
    expect(grantedNames).toEqual(expected);
  });

  it('logs a temp_hp row per target with correct metadata (#7 family conversion)', async () => {
    const action = makeAction({
      type: 'temp_hp_buff',
      targets: 6,
    });
    const ps = makePlayerStats({ name: 'Leader' });

    await confirmBolsteringPerformance(
      action, ps, campaignName, ['Ally1'], 10,
    );

    // #7 (owner ruling 2026-12-20 W-LOGFAMILY): PER-TARGET temp_hp rows — the
    // temp_hp class stamps ONE recipient per row (canonical stamps
    // targetName/amount/sourceName/description).
    expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      type: 'temp_hp',
      targetName: 'Ally1',
      amount: 10,
      sourceName: 'Second Wind',
      description: 'Leader grants 10 temporary hit points to Ally1.',
    }));
  });

  it.each([
    ['empty', []],
    ['null', null],
    ['undefined', undefined],
  ])('handles %s selected targets: info popup, zero runtime writes, latch not stamped', async (_label, selectedTargets) => {
    const action = makeAction({
      type: 'temp_hp_buff',
      targets: 6,
    });
    const ps = makePlayerStats({ name: 'Leader' });

    const result = await confirmBolsteringPerformance(
      action, ps, campaignName, selectedTargets, 10,
    );

    expect(result.type).toBe('popup');
    expect(result.payload.description).toContain('no targets selected');
    expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
    expect(useRuntimeState.setRuntimeObject).not.toHaveBeenCalled();
  });

  it('uses singular "creature" when exactly one target', async () => {
    const action = makeAction({
      type: 'temp_hp_buff',
      targets: 6,
    });
    const ps = makePlayerStats({ name: 'Leader' });

    const result = await confirmBolsteringPerformance(
      action, ps, campaignName, ['Ally1'], 5,
    );

    expect(result.payload.description).toContain('1 creature');
    expect(result.payload.description).not.toContain('1 creatures');
  });
});

// ────────────────────────────────────────────────────────────────
// fixpass#1272 (queue S231 face b) — the feat's 30-foot book range face
// ("within 30 feet of you" — 2014 PHB p.167 / 2024 PHB Bolstering
// Performance; both disk rows author range: "30 ft") is ENFORCED at
// confirm by REUSING the universal isWithinRange mechanism — the
// confirmVitalityOfTheTree precedent in the handler file. The caster is
// EXEMPT (self-distance is 0 — "which can include yourself"). The
// confirmVitalityOfTheTree lane's range pins live in
// tempHpBuffHandler.vitalityOfTheTree.test.js (healingRange face).
// ────────────────────────────────────────────────────────────────

describe('confirmBolsteringPerformance — 30-ft range gate (fixpass#1272)', () => {
  beforeEach(resetMocks);

  const rangeAction = () => makeAction(
    { targets: 6, range: '30 ft', multiTargetAlly: true },
    { name: 'Bolstering Performance', featName: 'Inspiring Leader' },
  );

  it('refuses an out-of-range ally: refusal log row, zero grants, latch NOT stamped, honest zero-granted popup', async () => {
    const ps = makePlayerStats({ name: 'HeroesFeastBard' });
    rangeCheck.isWithinRange.mockResolvedValue(false);

    const result = await confirmBolsteringPerformance(rangeAction(), ps, campaignName, ['Ally1'], 20);

    // The row's authored range face reaches the universal check as 30 ft
    // through the REAL rangeToFeet parser — never a fabricated figure.
    expect(rangeCheck.isWithinRange).toHaveBeenCalledWith('HeroesFeastBard', 'Ally1', 30);
    expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      type: 'automation',
      automationType: 'inspiring_leader_refused',
      characterName: 'HeroesFeastBard',
      description: 'Bolstering Performance refused — Ally1 is not within 30 feet.',
    }));
    expect(result.type).toBe('popup');
    expect(result.payload.description).toBe('Bolstering Performance: No targets granted.');
    // Zero writes: no temp HP, no latch — the feat is RAW until it inspires.
    expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
    expect(useRuntimeState.setRuntimeObject).not.toHaveBeenCalled();
  });

  it('grants the in-range allies only — per-target rows over granted, latch stamped, summary excludes the refused target', async () => {
    const ps = makePlayerStats({ name: 'HeroesFeastBard' });
    rangeCheck.isWithinRange.mockImplementation(async (_caster, target) => target !== 'Ally2');

    const result = await confirmBolsteringPerformance(rangeAction(), ps, campaignName, ['Ally1', 'Ally2'], 20);

    const tempHpCalls = useRuntimeState.setRuntimeValue.mock.calls.filter((c) => c[1] === 'tempHp');
    expect(tempHpCalls.map((c) => c[0])).toEqual(['Ally1']);
    // The refused target gets NO temp_hp grant row — rows cover granted only.
    const tempHpRows = logService.addEntry.mock.calls
      .filter((c) => c[1]?.type === 'temp_hp')
      .map((c) => c[1].targetName);
    expect(tempHpRows).toEqual(['Ally1']);
    expect(useRuntimeState.setRuntimeObject).toHaveBeenCalledWith(
      'HeroesFeastBard',
      { inspiringLeaderUsedSinceRest: true },
      campaignName,
    );
    expect(result.payload.description).toContain('1 creature');
    expect(result.payload.description).toContain('Ally1');
    expect(result.payload.description).not.toContain('Ally2');
  });

  it('exempts the caster: self is never range-checked ("which can include yourself" — self-distance is 0)', async () => {
    const ps = makePlayerStats({ name: 'HeroesFeastBard' });
    useRuntimeState.getRuntimeValue.mockImplementation((name, key) =>
      (name === 'HeroesFeastBard' && key === 'tempHp') ? 5 : 0,
    );

    await confirmBolsteringPerformance(rangeAction(), ps, campaignName, ['HeroesFeastBard'], 20);

    expect(rangeCheck.isWithinRange).not.toHaveBeenCalled();
    expect(useRuntimeState.setRuntimeObject).toHaveBeenCalledWith(
      'HeroesFeastBard',
      { inspiringLeaderUsedSinceRest: true, tempHp: 20 },
      campaignName,
    );
  });

  it("passes the mechanism's null contract through: an absent range face reaches isWithinRange as null, never a fabricated figure", async () => {
    const ps = makePlayerStats({ name: 'HeroesFeastBard' });
    const action = makeAction(
      { targets: 6, multiTargetAlly: true },
      { name: 'Bolstering Performance' },
    );

    await confirmBolsteringPerformance(action, ps, campaignName, ['Ally1'], 20);

    expect(rangeCheck.isWithinRange).toHaveBeenCalledWith('HeroesFeastBard', 'Ally1', null);
  });
});
