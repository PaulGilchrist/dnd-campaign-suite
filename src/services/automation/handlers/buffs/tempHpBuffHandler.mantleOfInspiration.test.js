// @maintained-by-ai 2026-12-19
// Deterministic contract tests for the Mantle of Inspiration lane: handle() route
// detection, handleMantleOfInspiration (exhausted-uses refusal, CHA≤0 minimum-1
// uses floor, modal payload, FIELD-AWARE amount),
// confirmMantleOfInspiration (per-target side effects, clamp, logging). Fully mocked —
// no wall clock, no network; Math.random is pinned wherever a Bardic Inspiration die
// is rolled. Fixtures mirror the real data row (public/data/2024/classes.json:
// "Mantle of Inspiration", tempHpExpression '2 * bardic_inspiration_die', targets up
// to CHA modifier minimum 1, temp HP = the row's expression resolved against the
// ROLLED die, Reaction movement without OA).
// Owner ruling 2026-12-19 Q4 (FIELD-AWARE, #758 class): the lane resolves the row's
// OWN tempHpExpression — the hardcoded 2*dieRoll yields to the row. The expression
// engine is REAL (not a stub): the field-aware pins' whole point is that the row's
// bytes resolve through resolveDiceExpression's extraTokens binding (the rolled die
// face) → evaluateAutoExpression to the granted amount (#758 template precedent:
// multiTargetAlly.5eBuffExpression.test.js).
// Generic-lane copy (`No temp HP expression defined`) is owned solely by
// tempHpBuffHandler.handle.test.js — the negative route guards here pin dispatch
// shape only; the Mantle lane's OWN calculation refusal is pinned in the Q4 block.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn().mockResolvedValue(undefined),
}));

// Real expression engine — NOT a stub (fixpass#758 template): the field-aware pins
// test that the row's tempHpExpression resolves through resolveDiceExpression's
// extraTokens binding (the rolled die face) → evaluateAutoExpression to the amount.
vi.mock('../../../combat/automation/automationService.js', async () => {
  const real = await import('../../../combat/automation/automationExpressions.js');
  return {
    evaluateAutoExpression: real.evaluateAutoExpression,
    resolveDiceExpression: real.resolveDiceExpression,
  };
});

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn().mockResolvedValue({}),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
  addExpiration: vi.fn().mockResolvedValue(undefined),
}));

import { handle, confirmMantleOfInspiration } from './tempHpBuffHandler.js';
import * as useRuntimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as logService from '../../../ui/logService.js';
import * as damageUtils from '../../../rules/combat/damageUtils.js';
import * as expirations from '../../../rules/effects/expirations.js';
import { campaignName, makePlayerStats, makeAction } from './tempHpBuff.test-utils.js';
import classes2024 from '../../../../../public/data/2024/classes.json';

function resetMocks() {
  useRuntimeState.getRuntimeValue.mockClear().mockReset();
  useRuntimeState.setRuntimeValue.mockClear().mockResolvedValue(undefined);
  logService.addEntry.mockClear().mockResolvedValue({});
  damageUtils.getCombatContext.mockClear().mockReset();
  expirations.addExpiration.mockClear().mockReset();
}

afterEach(() => vi.restoreAllMocks());

// The real 2024 data row's automation shape (see header comment).
function makeMantleAction() {
  return makeAction(
    { bonusMovement: true, tempHpExpression: '2 * bardic_inspiration_die' },
    { name: 'Mantle of Inspiration' }
  );
}

// Dense class_levels mirroring the real data shape — no bardic_inspiration_uses key,
// so production usesMax resolves through the Charisma-modifier fallback.
function makeBardStats({ level = 3, die = 6, cha = 16 } = {}) {
  const classLevels = [];
  for (let l = 1; l <= level; l++) {
    classLevels.push({
      level: l,
      ...(l === level ? { bardic_die: die } : {}),
    });
  }
  return makePlayerStats({
    level,
    name: 'Bard',
    class: { name: 'Bard', class_levels: classLevels },
    abilities: [{ name: 'Charisma', score: cha }],
  });
}

// ────────────────────────────────────────────────────────────────
// handle — MantleOfInspiration route detection
// ────────────────────────────────────────────────────────────────

describe('handle — MantleOfInspiration route detection', () => {
  beforeEach(() => resetMocks());

  it('routes to the mantleOfInspirationTarget modal for the Mantle automation shape', async () => {
    damageUtils.getCombatContext.mockResolvedValue({ creatures: [] });

    const result = await handle(makeMantleAction(), makeBardStats(), campaignName);

    expect(result.type).toBe('modal');
    expect(result.modalName).toBe('mantleOfInspirationTarget');
  });

  // Negative guards pin DISPATCH shape only — they fall through to the generic
  // lane whose copy is owned by tempHpBuffHandler.handle.test.js.
  it.each([
    ['bonusMovement is false', { bonusMovement: false, tempHpExpression: '2 * bardic_inspiration_die' }],
    ['the expression has no bardic_inspiration_die', { bonusMovement: true, tempHpExpression: '1d6 + 2' }],
  ])('does NOT route to Mantle when %s', async (_label, automation) => {
    damageUtils.getCombatContext.mockResolvedValue({ creatures: [] });

    const result = await handle(makeAction(automation), makeBardStats(), campaignName);

    expect(result.type).toBe('popup');
    expect(result.modalName).toBeUndefined();
  });
});

// ────────────────────────────────────────────────────────────────
// handleMantleOfInspiration — exhausted uses guard
// ────────────────────────────────────────────────────────────────

describe('handleMantleOfInspiration — exhausted uses', () => {
  beforeEach(() => resetMocks());

  it('refuses with a no-uses popup, one refusal log row, and zero writes when current uses is 0', async () => {
    useRuntimeState.getRuntimeValue.mockReturnValue(0);

    const result = await handle(makeMantleAction(), makeBardStats({ cha: 16 }), campaignName);

    expect(result.type).toBe('popup');
    expect(result.modalName).toBeUndefined();
    expect(result.payload.description).toContain('no uses remaining');
    expect(result.payload.description).toContain('Long Rest');
    expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
    // W13=G12c promotion (G11-a list): exactly one refusal row, logged before the popup.
    expect(logService.addEntry).toHaveBeenCalledTimes(1);
    expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      type: 'automation',
      automationType: 'mantle_of_inspiration_refused',
      reason: 'no_uses_remaining',
      description: 'Mantle of Inspiration refused: no uses remaining (recharges on a Long Rest). Nothing spent.',
    }));
  });
});

// ────────────────────────────────────────────────────────────────
// handleMantleOfInspiration — CHA≤0 minimum-1 uses floor (W1(a))
// ────────────────────────────────────────────────────────────────

describe('handleMantleOfInspiration — minimum-1 uses floor at CHA≤0', () => {
  beforeEach(() => resetMocks());

  it.each([
    ['CHA 8 (-1)', 8],
    ['CHA 10 (+0)', 10],
  ])('grants exactly one use at %s, spends it at confirm, then refuses the next press with the no-uses refusal', async (_label, cha) => {
    // Press 1 has no stored uses key: currentUses falls back to the floored
    // max (1), so the uses check RUNS and the picker opens. The defect made
    // the check itself conditional on usesMax > 0 — at CHA≤0 it was silently
    // skipped: unlimited uses, no refusal popup.
    // W10(a) (artifact-678 rank 88): the spend moved to confirm — the flow
    // is handle (zero-write open) → confirm (the ONE spend) → handle (refusal).
    // Mock queue: handle#1 gate read (undefined → floored default), confirm
    // gate read (bucket still 1), handle#2 gate read (spend landed → 0).
    useRuntimeState.getRuntimeValue
      .mockReturnValueOnce(undefined)
      .mockReturnValueOnce(1)
      .mockReturnValue(0);
    damageUtils.getCombatContext.mockResolvedValue({ creatures: [] });

    const first = await handle(makeMantleAction(), makeBardStats({ cha }), campaignName);

    expect(first.type).toBe('modal');
    expect(first.modalName).toBe('mantleOfInspirationTarget');
    // The picker-open leg is zero-write (W10(a)).
    expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();

    await confirmMantleOfInspiration({
      action: makeMantleAction(),
      playerStats: makeBardStats({ cha }),
      campaignName,
      selectedTargets: ['Ally1'],
      dieRoll: 4, bardicDieSize: 6, tempHp: 8,
    });

    // The ONE spend for the press lands at confirm: 1 floored use → 0.
    const usesCall = useRuntimeState.setRuntimeValue.mock.calls.find(c => c[1] === 'bardicInspirationUses');
    expect(usesCall).toBeDefined();
    expect(usesCall[0]).toBe('Bard');
    expect(usesCall[2]).toBe(0);

    const second = await handle(makeMantleAction(), makeBardStats({ cha }), campaignName);

    expect(second.type).toBe('popup');
    expect(second.modalName).toBeUndefined();
    expect(second.payload.description).toContain('no uses remaining');
    expect(second.payload.description).toContain('Long Rest');
    // The refusal spends nothing: across the whole flow the ONLY
    // bardicInspirationUses write is the confirm spend, and the refusal row
    // is logged.
    expect(useRuntimeState.setRuntimeValue.mock.calls.filter(c => c[1] === 'bardicInspirationUses')).toHaveLength(1);
    expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      type: 'automation',
      automationType: 'mantle_of_inspiration_refused',
      reason: 'no_uses_remaining',
      description: 'Mantle of Inspiration refused: no uses remaining (recharges on a Long Rest). Nothing spent.',
    }));
  });
});

// ────────────────────────────────────────────────────────────────
// handleMantleOfInspiration — modal payload
// ────────────────────────────────────────────────────────────────

describe('handleMantleOfInspiration — modal payload', () => {
  beforeEach(() => resetMocks());

  it('returns the modal with action/playerStats passthrough and creatureTargets mapped from combat context', async () => {
    const action = makeMantleAction();
    const ps = makeBardStats();
    useRuntimeState.getRuntimeValue.mockReturnValue(3);
    damageUtils.getCombatContext.mockResolvedValue({
      creatures: [{ name: 'Bard' }, { name: 'Ally1' }, { name: 'Ally2' }],
    });

    const result = await handle(action, ps, campaignName);

    expect(result.type).toBe('modal');
    expect(result.modalName).toBe('mantleOfInspirationTarget');
    expect(result.payload.action).toBe(action);
    expect(result.payload.playerStats).toBe(ps);
    expect(result.payload.campaignName).toBe(campaignName);
    expect(result.payload.creatureTargets).toEqual([
      { name: 'Bard' },
      { name: 'Ally1' },
      { name: 'Ally2' },
    ]);
  });

  it.each([
    ['CHA 20 (+5)', 20, 5],
    ['CHA 10 (+0) floors at 1', 10, 1],
  ])('computes maxTargets from the CHA modifier — %s', async (_label, cha, expected) => {
    useRuntimeState.getRuntimeValue.mockReturnValue(2);
    damageUtils.getCombatContext.mockResolvedValue({ creatures: [] });

    const result = await handle(makeMantleAction(), makeBardStats({ cha }), campaignName);

    expect(result.payload.maxTargets).toBe(expected);
  });

  // Owner ruling 1.5 (2026-12-21, Theme-1 die family — FLIPPED): the `|| 6`
  // default is DELETED. An absent or corrupt Bardic Inspiration die is a data
  // defect: validate-first refusal — loud console.error + defect-naming popup,
  // ZERO writes (no temp HP, no stamps, no expirations, no log row — a
  // missing/corrupt die is NOT a feature row), no modal. (Was: "falls back to
  // a d6 when no class-level entry carries a bardic_die" — the bare behavioral
  // pin of the deleted fallback, migrated per the no-legacy policy.)
  it.each([
    ['no class-level entry carries a die key', [{ level: 1 }, { level: 2 }, { level: 3 }], undefined],
    ['the level-matching entry\'s bardic_die is a corrupt 0', [{ level: 1 }, { level: 2 }, { level: 3, bardic_die: 0 }], 0],
    ['the 5e class_specific die is non-numeric', [{ level: 1 }, { level: 2 }, { level: 3, class_specific: { bardic_inspiration_die: 'abc' } }], 'abc'],
    // fixpass#1006 (ledger #10, Theme-1 die family — #953 finding 3): a
    // FRACTIONAL die (1.5 → '1d1.5' junk) is refused too — isInteger subsumes
    // isFinite (the finite-and-positive contract admitted it before).
    ['the level-matching entry\'s bardic_die is a FRACTIONAL 1.5', [{ level: 1 }, { level: 2 }, { level: 3, bardic_die: 1.5 }], 1.5],
  ])('refuses loudly with zero writes — %s', async (_label, classLevels, rawDie) => {
    useRuntimeState.getRuntimeValue.mockReturnValue(2);

    const noDiePs = makePlayerStats({
      level: 3,
      name: 'Bard',
      class: { name: 'Bard', class_levels: classLevels },
      abilities: [{ name: 'Charisma', score: 16 }],
    });
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const result = await handle(makeMantleAction(), noDiePs, campaignName);

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Mantle of Inspiration',
          automationType: 'temp_hp_buff',
          description: 'Mantle of Inspiration: the stored Bardic Inspiration die is missing or corrupt — the temp HP could not be rolled. Nothing changed.',
          automation: expect.objectContaining({ tempHpExpression: '2 * bardic_inspiration_die' }),
        },
      });
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        '[tempHpBuffHandler] Refusing Mantle of Inspiration — Bardic Inspiration die is missing or corrupt:',
        'Bard', rawDie,
      );
      expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(expirations.addExpiration).not.toHaveBeenCalled();
      expect(logService.addEntry).not.toHaveBeenCalled();
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });

  it('opens the picker spending NOTHING — the Bardic Inspiration spend is confirm-side (W10(a) spend-on-confirm)', async () => {
    useRuntimeState.getRuntimeValue.mockReturnValue(2);
    damageUtils.getCombatContext.mockResolvedValue({ creatures: [] });

    await handle(makeMantleAction(), makeBardStats(), campaignName);

    // W10(a) (artifact-678 rank 88 fleet audit): the picker-open leg is
    // zero-write — a cancelled pick (onSkip) wastes no use. The decrement
    // is pinned in the confirmMantleOfInspiration suite below.
    expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
  });

  it('computes temp HP as 2× the rolled Bardic Inspiration die, resolved at the current level', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5); // rollDie(8) → floor(0.5 × 8) + 1 = 5
    useRuntimeState.getRuntimeValue.mockReturnValue(2);
    damageUtils.getCombatContext.mockResolvedValue({ creatures: [] });

    // Real data progression: d6 through level 4, d8 from level 5.
    const level5Bard = makePlayerStats({
      level: 5,
      name: 'Bard',
      class: {
        name: 'Bard',
        class_levels: [1, 2, 3, 4, 5].map(l => ({ level: l, bardic_die: l <= 4 ? 6 : 8 })),
      },
      abilities: [{ name: 'Charisma', score: 16 }],
    });

    const result = await handle(makeMantleAction(), level5Bard, campaignName);

    expect(result.payload.bardicDieSize).toBe(8);
    expect(result.payload.dieRoll).toBe(5);
    expect(result.payload.tempHp).toBe(10);
  });
});

// ────────────────────────────────────────────────────────────────
// Owner ruling 2026-12-19 Q4 (FIELD-AWARE, #758 class): the lane resolves the
// row's OWN tempHpExpression — the hardcoded 2*dieRoll yields to the row.
// Census + discriminating faces on the REAL engine (#758 template).
// ────────────────────────────────────────────────────────────────

// Disk-row census (same finder discipline as multiTargetAlly.5eBuffExpression.test.js):
// the 2024 Mantle row is the ONLY feature named "Mantle of Inspiration" — it lives
// under Bard → College of Glamour and routes NATURALLY (bonusMovement: true — no
// marker synthesis needed, unlike the #758 5e IL row).
const mantleRow = classes2024
  .find(c => c.name === 'Bard')
  .majors.find(m => m.name === 'College of Glamour')
  .features.find(f => f.name === 'Mantle of Inspiration');

describe('Mantle lane — FIELD-AWARE amount (owner ruling 2026-12-19 Q4)', () => {
  beforeEach(() => resetMocks());

  it('census: the 2024 disk row carries tempHpExpression "2 * bardic_inspiration_die" and the bonusMovement route marker', () => {
    expect(mantleRow).toBeDefined();
    expect(mantleRow.automation.type).toBe('temp_hp_buff');
    expect(mantleRow.automation.tempHpExpression).toBe('2 * bardic_inspiration_die');
    expect(mantleRow.automation.bonusMovement).toBe(true);
  });

  it('grants exactly 2× the rolled die from the DISK row\'s own bytes — real engine, pinned roll', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5); // rollDie(8) → floor(0.5 × 8) + 1 = 5
    useRuntimeState.getRuntimeValue.mockReturnValue(2);
    damageUtils.getCombatContext.mockResolvedValue({ creatures: [{ name: 'Ally1' }] });

    const level5Bard = makePlayerStats({
      level: 5,
      name: 'Bard',
      class: {
        name: 'Bard',
        class_levels: [1, 2, 3, 4, 5].map(l => ({ level: l, bardic_die: l <= 4 ? 6 : 8 })),
      },
      abilities: [{ name: 'Charisma', score: 16 }],
    });

    const result = await handle(
      { name: mantleRow.name, automation: { ...mantleRow.automation } },
      level5Bard,
      campaignName,
    );

    expect(result.type).toBe('modal');
    expect(result.modalName).toBe('mantleOfInspirationTarget');
    expect(result.payload.bardicDieSize).toBe(8);
    expect(result.payload.dieRoll).toBe(5);
    // 2 × 5 — the row's tempHpExpression resolved against the ROLLED face.
    expect(result.payload.tempHp).toBe(10);
  });

  it('the multiplier comes from the row\'s field, not code: a "3 * bardic_inspiration_die" row grants 3× the roll (15), NOT the hardcoded 2× (10)', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5); // rollDie(8) → 5
    useRuntimeState.getRuntimeValue.mockReturnValue(2);
    damageUtils.getCombatContext.mockResolvedValue({ creatures: [] });

    const result = await handle(
      makeAction(
        { bonusMovement: true, tempHpExpression: '3 * bardic_inspiration_die' },
        { name: 'Mantle of Inspiration' }
      ),
      makeBardStats({ level: 5, die: 8 }),
      campaignName,
    );

    expect(result.payload.dieRoll).toBe(5);
    expect(result.payload.tempHp).toBe(15); // 3 × 5 — the ROW decides the multiplier
  });

  it('refuses loudly with nothing spent when the row\'s expression does not resolve — NO hardcoded fallback amount', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    useRuntimeState.getRuntimeValue.mockReturnValue(2);

    const result = await handle(
      makeAction(
        { bonusMovement: true, tempHpExpression: 'bardic_inspiration_die and friends' },
        { name: 'Mantle of Inspiration' }
      ),
      makeBardStats(),
      campaignName,
    );

    expect(result.type).toBe('popup');
    expect(result.modalName).toBeUndefined();
    expect(result.payload.description).toContain('Could not calculate temp HP');
    // W10(a) (artifact-678 rank 88): the picker-open leg NEVER writes —
    // a broken row consumes nothing at any leg.
    expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
    expect(damageUtils.getCombatContext).not.toHaveBeenCalled();
    expect(expirations.addExpiration).not.toHaveBeenCalled();
  });
});

// ────────────────────────────────────────────────────────────────
// confirmMantleOfInspiration
// ────────────────────────────────────────────────────────────────

describe('confirmMantleOfInspiration', () => {
  beforeEach(() => {
    resetMocks();
    // W10(a) (artifact-678 rank 88): confirm re-reads the uses bucket at its
    // gate — seed ONE live use for the non-empty confirms; every other key
    // (tempHp in setTempHp) stays 0 so the grant assertions are unchanged.
    useRuntimeState.getRuntimeValue.mockImplementation((_name, key) => (key === 'bardicInspirationUses' ? 1 : 0));
  });

  it('grants temp HP and the inspiring-movement flag to each target and returns the Reaction/OA popup', async () => {
    const result = await confirmMantleOfInspiration({
      action: makeMantleAction(),
      playerStats: makeBardStats({ cha: 16 }), // +3 → all three targets fit under the cap
      campaignName,
      selectedTargets: ['Ally1', 'Ally2', 'Ally3'],
      dieRoll: 4, bardicDieSize: 6, tempHp: 8,
    });

    expect(result.type).toBe('popup');
    expect(result.payload.type).toBe('automation_info');
    expect(result.payload.name).toBe('Mantle of Inspiration');
    expect(result.payload.automationType).toBe('temp_hp_buff');
    expect(result.payload.description).toContain('Ally1, Ally2, Ally3');
    expect(result.payload.description).toContain('8 temporary hit points');
    expect(result.payload.description).toContain('Reaction');
    expect(result.payload.description).toContain('Opportunity Attacks');

    const tempCalls = useRuntimeState.setRuntimeValue.mock.calls.filter(c => c[1] === 'tempHp');
    expect(tempCalls.map(c => [c[0], c[2]])).toEqual([['Ally1', 8], ['Ally2', 8], ['Ally3', 8]]);
    const flagCalls = useRuntimeState.setRuntimeValue.mock.calls.filter(c => c[1] === 'inspiringMovementNoOA');
    expect(flagCalls.map(c => [c[0], c[2]])).toEqual([['Ally1', true], ['Ally2', true], ['Ally3', true]]);
  });

  it('adds an inspiring_movement_no_oa expiration per target, attributed to the Bard', async () => {
    await confirmMantleOfInspiration({
      action: makeMantleAction(),
      playerStats: makeBardStats(),
      campaignName,
      selectedTargets: ['Ally1', 'Ally2'],
      dieRoll: 4, bardicDieSize: 6, tempHp: 8,
    });

    expect(expirations.addExpiration).toHaveBeenCalledTimes(2);
    expect(expirations.addExpiration).toHaveBeenCalledWith({
      attackerName: 'Bard', targetName: 'Ally1',
      effects: [{ type: 'inspiring_movement_no_oa' }],
      campaignName, rounds: undefined, expireOnCreatureName: 'Bard',
    });
    expect(expirations.addExpiration).toHaveBeenCalledWith({
      attackerName: 'Bard', targetName: 'Ally2',
      effects: [{ type: 'inspiring_movement_no_oa' }],
      campaignName, rounds: undefined, expireOnCreatureName: 'Bard',
    });
  });

  it('logs a temp_hp row per target with the roll, die size, and temp HP (#7 family conversion)', async () => {
    await confirmMantleOfInspiration({
      action: makeMantleAction(),
      playerStats: makeBardStats(),
      campaignName,
      selectedTargets: ['Ally1'],
      dieRoll: 5, bardicDieSize: 8, tempHp: 10,
    });

    // #7 (owner ruling 2026-12-20 W-LOGFAMILY): PER-TARGET temp_hp rows — the
    // temp_hp class stamps ONE recipient per row; the event's roll details ride
    // each row's description.
    expect(logService.addEntry).toHaveBeenCalledTimes(1);
    expect(logService.addEntry).toHaveBeenCalledWith(campaignName, {
      type: 'temp_hp',
      targetName: 'Ally1',
      amount: 10,
      sourceName: 'Mantle of Inspiration',
      description: 'Bard grants 10 temporary hit points to Ally1 from Mantle of Inspiration (rolled 5 on 1d8).',
    });
  });

  it.each([
    ['CHA 12 (+1)', 12],
    ['CHA 1 (-5) floors at 1', 1],
  ])('clamps selected targets to the CHA modifier — %s', async (_label, cha) => {
    await confirmMantleOfInspiration({
      action: makeMantleAction(),
      playerStats: makeBardStats({ cha }),
      campaignName,
      selectedTargets: ['Ally1', 'Ally2', 'Ally3'],
      dieRoll: 4, bardicDieSize: 6, tempHp: 8,
    });

    const tempCalls = useRuntimeState.setRuntimeValue.mock.calls.filter(c => c[1] === 'tempHp');
    expect(tempCalls).toHaveLength(1);
    expect(tempCalls[0][0]).toBe('Ally1');
  });

  it.each([
    ['empty', []],
    ['null', null],
  ])('returns a no-targets popup with zero writes for %s selectedTargets', async (_label, selectedTargets) => {
    const result = await confirmMantleOfInspiration({
      action: makeMantleAction(),
      playerStats: makeBardStats(),
      campaignName,
      selectedTargets,
      dieRoll: 4, bardicDieSize: 6, tempHp: 8,
    });

    expect(result.type).toBe('popup');
    expect(result.payload.description).toContain('no targets selected');
    expect(result.payload.description).not.toContain('Reaction');
    expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
    expect(expirations.addExpiration).not.toHaveBeenCalled();
  });

  // ── W10(a) SPEND ON CONFIRM (artifact-678 rank 88 fleet audit) ──
  // The ONE Bardic Inspiration decrement for the whole press lives in
  // confirm: the picker-open leg (handle) is zero-write, a cancelled pick
  // wastes nothing, and a confirmed pick spends exactly once.

  it('spends exactly one Bardic Inspiration use at confirm (W10(a) spend-on-confirm)', async () => {
    useRuntimeState.getRuntimeValue.mockImplementation((_name, key) => (key === 'bardicInspirationUses' ? 2 : 0));

    await confirmMantleOfInspiration({
      action: makeMantleAction(),
      playerStats: makeBardStats({ cha: 16 }),
      campaignName,
      selectedTargets: ['Ally1'],
      dieRoll: 4, bardicDieSize: 6, tempHp: 8,
    });

    const usesCalls = useRuntimeState.setRuntimeValue.mock.calls.filter(c => c[1] === 'bardicInspirationUses');
    expect(usesCalls).toEqual([['Bard', 'bardicInspirationUses', 1, campaignName]]);
    // The grant still lands alongside the spend.
    expect(useRuntimeState.setRuntimeValue.mock.calls).toContainEqual(['Ally1', 'tempHp', 8, campaignName]);
  });

  it('refuses with the W13 row and ZERO writes when uses are 0 at confirm (drained during picker dwell)', async () => {
    useRuntimeState.getRuntimeValue.mockReturnValue(0);

    const result = await confirmMantleOfInspiration({
      action: makeMantleAction(),
      playerStats: makeBardStats({ cha: 16 }),
      campaignName,
      selectedTargets: ['Ally1'],
      dieRoll: 4, bardicDieSize: 6, tempHp: 8,
    });

    expect(result.type).toBe('popup');
    expect(result.payload.description).toContain('no uses remaining');
    expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
    expect(expirations.addExpiration).not.toHaveBeenCalled();
    expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      type: 'automation',
      automationType: 'mantle_of_inspiration_refused',
      reason: 'no_uses_remaining',
      description: 'Mantle of Inspiration refused: no uses remaining (recharges on a Long Rest). Nothing spent.',
    }));
  });

  it('refuses loudly with zero writes and no refusal row when stored uses are corrupt at confirm — NaN-GATE family face', async () => {
    useRuntimeState.getRuntimeValue.mockReturnValue('abc');
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const result = await confirmMantleOfInspiration({
        action: makeMantleAction(),
        playerStats: makeBardStats({ cha: 16 }),
        campaignName,
        selectedTargets: ['Ally1'],
        dieRoll: 4, bardicDieSize: 6, tempHp: 8,
      });

      expect(result.type).toBe('popup');
      expect(result.payload.description).toContain('no uses remaining');
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        '[mantleOfInspiration] Refusing Bardic Inspiration spend — stored bardicInspirationUses is not a finite number:',
        'Bard',
      );
      expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
      // A corrupt store is NOT a uses-exhausted W13=A row: no refusal row.
      expect(logService.addEntry).not.toHaveBeenCalled();
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });
});