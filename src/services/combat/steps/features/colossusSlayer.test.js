// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
/**
 * Step-lane unit: steps/features/colossusSlayer.js (Hunter's Prey choice).
 * Owns: the exact condition byte "_Hunter's_Prey_choice" (WITH apostrophe) vs
 * the latch key '_Hunters_Prey_Colossus_UsedRound' (NO apostrophe) — both
 * campaign- AND character-scoped (per-attacker latch isolation); the
 * below-max-HP gate (null guards + >= refusal, 0 HP accepted); the
 * once-per-round latch (gate read + sideEffects-deferred stamp, never burned
 * by a refused hit or a failed roll) + the fixpass#849 census F7 corrupt-latch
 * NaN gate (Batch A: fail closed — pass-through, zero writes, one loud
 * console.error); the +1d8 [extra] append bytes and its crit-doubled face
 * (#833/B2-1 template); and the self-log mandate (#1050): an applied trigger
 * self-logs one ability_use entry carrying the rolled values — every refusal
 * leg stays addEntry-silent. The round read carries ctx.campaignName (#1050
 * fix), pinned here at the mock boundary; real-cache round resolution +
 * campaign decoys are combatData.test.js's, real-module pipeline dispatch is
 * useAttackDamageResolution.automations.test.jsx's, and the
 * "_Hunter's_Prey_choice" prompt is hunterPreyHandler.test.js's.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks ────────────────────────────────────────────────────────

vi.mock('../../../dice/diceRoller.js', () => ({
  rollExpression: vi.fn((formula) =>
    formula === '1d8' ? { total: 5, rolls: [5], modifier: 0, formula: '1d8' } : null
  ),
  // Doubled twin mirrors the 1d8 → 5 stub: doubled total = 2×5 = 10, rolls
  // single-set (owner ruling 2026-12-20 [B2-1 fleet-rider-crit] crit face).
  rollExpressionDoubled: vi.fn((formula) =>
    formula === '1d8' ? { total: 10, rolls: [5], doubledRolls: [5, 5], modifier: 0, formula: '1d8' } : null
  ),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
  getTargetFromAttacker: vi.fn(),
}));

vi.mock('../../../encounters/combatData.js', () => ({
  getCurrentCombatRound: vi.fn(),
}));

// Faithful campaign-keyed store: latch/condition reads and writes carry campaignName.
const runtimeStore = {};
vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: (name, key, campaign) => runtimeStore[`${campaign}:${name}:${key}`],
  setRuntimeValue: (name, key, value, campaign) => { runtimeStore[`${campaign}:${name}:${key}`] = value; },
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

// ── Imports ──────────────────────────────────────────────────────

import { colossusSlayer } from './colossusSlayer.js';
import { rollExpression, rollExpressionDoubled } from '../../../dice/diceRoller.js';
import { getCombatContext, getTargetFromAttacker } from '../../../rules/combat/damageUtils.js';
import { getCurrentCombatRound } from '../../../encounters/combatData.js';
import { addEntry } from '../../../ui/logService.js';

// ── Helpers ──────────────────────────────────────────────────────

const CHOICE_KEY = "_Hunter's_Prey_choice"; // apostrophe — byte-exact vs latch key
const LATCH = '_Hunters_Prey_Colossus_UsedRound'; // no apostrophe
const LATCH_KEY = `test-campaign:Fighter1:${LATCH}`;

function makeCtx(overrides = {}) {
  return {
    campaignName: 'test-campaign',
    playerStats: { name: 'Fighter1' },
    ...overrides,
  };
}

function makePrevData() {
  return { formula: '1d8+3', total: 11, rolls: [8, 3] };
}

// Arm every gate open except the byte under test: context present, target
// below max HP (default 7/10 — the maxHp-1 near-miss), fresh round.
function arm({ currentHp = 7, maxHp = 10, round = 3 } = {}) {
  const cs = { creatures: [] };
  getCombatContext.mockResolvedValue(cs);
  getTargetFromAttacker.mockReturnValue({ name: 'Goblin', currentHp, maxHp });
  getCurrentCombatRound.mockReturnValue(round);
  return cs;
}

// Exact trigger-log payload bytes (dice stub rolls 1d8 -> [5]/5; rolled values
// carried in the description per the self-log mandate).
function triggerLog({ name = 'Goblin', currentHp, maxHp }) {
  return {
    type: 'ability_use',
    characterName: 'Fighter1',
    abilityName: 'Colossus Slayer',
    description: `Fighter1 used Colossus Slayer on ${name} — +1d8 extra damage rolled 5 [5] (target below HP maximum ${currentHp}/${maxHp}, once per turn).`,
    targetName: name,
  };
}

// ── Tests ────────────────────────────────────────────────────────

describe('colossusSlayer', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    for (const k of Object.keys(runtimeStore)) delete runtimeStore[k];
  });

  it('condition is true only when the campaign-keyed _Hunter\'s_Prey_choice byte is exactly "Colossus Slayer"', () => {
    runtimeStore[`test-campaign:Fighter1:${CHOICE_KEY}`] = 'Colossus Slayer';
    expect(colossusSlayer.condition(makeCtx())).toBe(true);

    // Near-miss bytes and emptiness all refuse; another campaign's choice never leaks.
    runtimeStore[`test-campaign:Fighter1:${CHOICE_KEY}`] = 'colossus slayer';
    expect(colossusSlayer.condition(makeCtx())).toBe(false);
    runtimeStore[`test-campaign:Fighter1:${CHOICE_KEY}`] = 'Giant Slayer';
    expect(colossusSlayer.condition(makeCtx())).toBe(false);
    delete runtimeStore[`test-campaign:Fighter1:${CHOICE_KEY}`];
    expect(colossusSlayer.condition(makeCtx())).toBe(false);
    runtimeStore[`other-campaign:Fighter1:${CHOICE_KEY}`] = 'Colossus Slayer';
    expect(colossusSlayer.condition(makeCtx())).toBe(false);
  });

  it('refusal legs — no context, no target, null HP, or full HP — pass prevData through and burn nothing', async () => {
    const prevData = makePrevData();

    // No combat context at all: silent pass-through, no crash.
    getCombatContext.mockResolvedValueOnce(null);
    expect(await colossusSlayer.handler(makeCtx(), prevData)).toEqual({ data: prevData });

    // Context present, but the attacker's target cannot be resolved.
    getCombatContext.mockResolvedValue({ creatures: [] });
    getTargetFromAttacker.mockReturnValueOnce(null);
    expect(await colossusSlayer.handler(makeCtx(), prevData)).toEqual({ data: prevData });

    // HP gate: null currentHp, null maxHp, or exactly full HP (>=, not >).
    for (const target of [
      { name: 'Goblin', currentHp: null, maxHp: 10 }, // null-guard leg
      { name: 'Goblin', currentHp: 5, maxHp: null },  // null-guard leg
      { name: 'Goblin', currentHp: 10, maxHp: 10 },   // exact-full-HP near-miss
    ]) {
      getTargetFromAttacker.mockReturnValue(target);
      expect(await colossusSlayer.handler(makeCtx(), prevData)).toEqual({ data: prevData });
    }

    expect(rollExpression).not.toHaveBeenCalled(); // no die rolled on any refusal
    expect(runtimeStore).toEqual({});               // latch never burned
    expect(addEntry).not.toHaveBeenCalled();        // refusal legs stay silent — no trigger spam
  });

  it('below max HP adds exactly 1d8 [extra] and defers the campaign-keyed latch stamp + trigger log to sideEffects', async () => {
    const cs = arm(); // 7/10, round 3
    const result = await colossusSlayer.handler(makeCtx(), makePrevData());

    expect(getCombatContext).toHaveBeenCalledWith('test-campaign');
    expect(getTargetFromAttacker).toHaveBeenCalledWith(cs, 'Fighter1');
    expect(rollExpression).toHaveBeenCalledTimes(1);
    expect(rollExpression).toHaveBeenCalledWith('1d8');
    expect(result.data).toEqual({ formula: '1d8+3 + 1d8 [extra]', total: 16, rolls: [8, 3, 5] });

    expect(runtimeStore).toEqual({}); // nothing stamped before sideEffects runs
    expect(addEntry).not.toHaveBeenCalled(); // the trigger log is deferred to sideEffects too
    await result.sideEffects();
    expect(runtimeStore[LATCH_KEY]).toEqual({ round: 3, activeCreature: 'Fighter1' });
    // #1050 fix pin: the round read carries ctx.campaignName (never no-arg —
    // a no-arg read resolves the cache miss and stamps a constant 1).
    expect(getCurrentCombatRound).toHaveBeenCalledWith('test-campaign');
    // #1050 mandate pin: exactly one honest trigger log, campaign-first, rolled values carried.
    expect(addEntry).toHaveBeenCalledTimes(1);
    expect(addEntry).toHaveBeenCalledWith('test-campaign', triggerLog({ currentHp: 7, maxHp: 10 }));
  });

  // Owner ruling 2026-12-20 [B2-1 fleet-rider-crit]: the +1d8 joins the crit
  // doubling — the #833 template shape (rollExpressionDoubled on the crit face +
  // `*2` marker + single-set rolls; dice-only doubling). The application tests
  // above pin the non-crit face.
  it('crit doubles the +1d8 — rollExpressionDoubled + 1d8*2 marker, single-set rolls', async () => {
    arm(); // 7/10, round 3
    const result = await colossusSlayer.handler(makeCtx({ isCrit: true }), makePrevData());

    // The factory stub rolls 1d8 → 5; doubled total = 2×5 = 10, rolls single-set [5].
    expect(rollExpressionDoubled).toHaveBeenCalledWith('1d8');
    expect(rollExpression).not.toHaveBeenCalled(); // the dispatcher gate is ctx.isCrit
    expect(result.data).toEqual({ formula: '1d8+3 + 1d8*2 [extra]', total: 21, rolls: [8, 3, 5] });

    await result.sideEffects();
    // The trigger log carries the doubled total + single-set rolls (template shape).
    expect(addEntry).toHaveBeenCalledWith('test-campaign', {
      type: 'ability_use',
      characterName: 'Fighter1',
      abilityName: 'Colossus Slayer',
      description: 'Fighter1 used Colossus Slayer on Goblin — +1d8 extra damage rolled 10 [5] (target below HP maximum 7/10, once per turn).',
      targetName: 'Goblin',
    });
  });

  it('latches once per round: same-round follow-up refused, next round applies again at 0 HP', async () => {
    arm({ currentHp: 7, maxHp: 10, round: 1 });
    const prevData = makePrevData();
    const first = await colossusSlayer.handler(makeCtx(), prevData);
    await first.sideEffects();
    // The stamp itself proves the first hit applied (formula bytes + log payload
    // are pinned in the happy-path and crit tests above — no duplication here).
    expect(runtimeStore[LATCH_KEY]).toEqual({ round: 1, activeCreature: 'Fighter1' });
    expect(addEntry).toHaveBeenCalledTimes(1); // one honest log per applied trigger

    // Second hit, same round: latch byte equals current round — no dice, no reforged formula, no log.
    expect(await colossusSlayer.handler(makeCtx(), prevData)).toEqual({ data: prevData });
    expect(rollExpression).toHaveBeenCalledTimes(1);
    expect(runtimeStore[LATCH_KEY]).toEqual({ round: 1, activeCreature: 'Fighter1' });
    expect(addEntry).toHaveBeenCalledTimes(1); // latch refusal burns nothing and says nothing

    // Round 2 re-arms; currentHp 0 still counts as below max (falsifies a truthiness guard).
    getCurrentCombatRound.mockReturnValue(2);
    getTargetFromAttacker.mockReturnValue({ name: 'Goblin', currentHp: 0, maxHp: 10 });
    const second = await colossusSlayer.handler(makeCtx(), prevData);
    expect(second.data).toEqual({ formula: '1d8+3 + 1d8 [extra]', total: 16, rolls: [8, 3, 5] });
    await second.sideEffects();
    expect(runtimeStore[LATCH_KEY]).toEqual({ round: 2, activeCreature: 'Fighter1' });
    expect(rollExpression).toHaveBeenCalledTimes(2);
    expect(addEntry).toHaveBeenCalledTimes(2); // second trigger logs again, with 0/10 gate bytes
    expect(addEntry).toHaveBeenLastCalledWith('test-campaign', triggerLog({ currentHp: 0, maxHp: 10 }));
  });

  // "Once per turn" is PER ATTACKER: the latch lives under the character's own
  // runtime-store key, so a second character hitting the same below-max target
  // in the SAME round still gets its own 1d8 (a campaign-only latch key would
  // silently starve a multi-character party).
  it('latch is per-attacker — a second character in the same round applies its own 1d8', async () => {
    arm({ round: 1 }); // 7/10, round 1
    const prevData = makePrevData();
    const first = await colossusSlayer.handler(makeCtx(), prevData);
    await first.sideEffects();
    expect(runtimeStore[LATCH_KEY]).toEqual({ round: 1, activeCreature: 'Fighter1' });
    expect(addEntry).toHaveBeenCalledTimes(1);

    const second = await colossusSlayer.handler(makeCtx({ playerStats: { name: 'Fighter2' } }), prevData);
    expect(second.data).toEqual({ formula: '1d8+3 + 1d8 [extra]', total: 16, rolls: [8, 3, 5] });
    await second.sideEffects();
    expect(runtimeStore[`test-campaign:Fighter2:${LATCH}`]).toEqual({ round: 1, activeCreature: 'Fighter2' });
    expect(addEntry).toHaveBeenCalledTimes(2);
  });

  // fixpass#849 census F7 — ROUND-LATCH FAMILY FIX WAVE BATCH A: the
  // corrupt-latch NaN gate. Non-record faces and corrupt-.round records are
  // BOTH corrupt under the canonical { round, activeCreature } shape — the
  // guard must fail closed (refuse, zero writes) instead of answering
  // "not used" and re-applying the +1d8 in the same round.
  it('round-latch NaN gate: a corrupt latch fails closed — pass-through, no dice, no stamp, no log, one loud console.error', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    arm(); // 7/10, round 3
    const prevData = makePrevData();

    try {
      for (const face of ['Colossus', 3, { round: 'abc' }, { round: NaN }, { round: Infinity }]) {
        runtimeStore[LATCH_KEY] = face;
        errSpy.mockClear();

        expect(await colossusSlayer.handler(makeCtx(), prevData)).toEqual({ data: prevData });
        expect(rollExpression).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
        expect(runtimeStore[LATCH_KEY]).toBe(face); // never repaired or overwritten
        expect(errSpy).toHaveBeenCalledTimes(1); // loud, exactly once per corrupt read
      }
    } finally {
      errSpy.mockRestore(); // this lane has no afterEach restore hook
    }
  });

  it('a failed roll grants nothing and never burns the latch — the follow-up attack still gets its 1d8', async () => {
    arm(); // 7/10, round 3
    rollExpression.mockReturnValueOnce(null);
    const prevData = makePrevData();
    expect(await colossusSlayer.handler(makeCtx(), prevData)).toEqual({ data: prevData });
    expect(runtimeStore).toEqual({}); // stamp is gated on a successful roll, not merely attempted
    expect(addEntry).not.toHaveBeenCalled(); // a zero-grant fires no trigger log

    const retry = await colossusSlayer.handler(makeCtx(), prevData);
    expect(retry.data).toEqual({ formula: '1d8+3 + 1d8 [extra]', total: 16, rolls: [8, 3, 5] });
    await retry.sideEffects();
    expect(addEntry).toHaveBeenCalledTimes(1); // only the applied retry self-logs (payload pinned in the happy-path test)
  });
});