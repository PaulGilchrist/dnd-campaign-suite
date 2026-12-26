// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// ── Mocks (every live-graph import of the unit; real contracts honored) ───

vi.mock('../../../hooks/combat/useMetamagic.js', () => ({
  getMaxSorceryPoints: vi.fn(),
  getCurrentSorceryPoints: vi.fn(),
  spendSorceryPoints: vi.fn(),
  logMetamagicUse: vi.fn(),
}));

vi.mock('../../dice/diceRoller.js', () => ({
  parseExpression: vi.fn(),
}));

vi.mock('../combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}));

// REAL applyDamageToTarget is async (applyDamage.js:1008) resolving
// { finalDamage, oldHp, newHp, ... } — lane stubs a resolved Promise
// faithfully; source AWAITs it at empoweredSpellService.js:159 (fix#1443).
vi.mock('../combat/applyDamage.js', () => ({
  applyDamageToTarget: vi.fn(),
}));

vi.mock('../features/invisibilityService.js', () => ({
  endInvisibilityOnHostileAction: vi.fn(),
}));

// fix#345: LOWER-reroll refunds route through the canonical heal choke point
// (applyHealing.js:8). REAL applyHealingToTarget is SYNCHRONOUS, resolving
// { actualHeal, oldHp, newHp, maxHp } (hpModifier.js:52) — lane stubs it faithfully.
vi.mock('../combat/applyHealing.js', () => ({
  applyHealingToTarget: vi.fn(),
}));

// ── Imports ─────────────────────────────────────────────────────

import {
  executeEmpoweredReroll,
  hasEmpoweredSpell,
  getEmpoweredSpellDescription,
} from './empoweredSpellService.js';

import {
  getMaxSorceryPoints,
  getCurrentSorceryPoints,
  spendSorceryPoints,
  logMetamagicUse,
} from '../../../hooks/combat/useMetamagic.js';
import { parseExpression } from '../../dice/diceRoller.js';
import { getCombatContext } from '../combat/damageUtils.js';
import { applyDamageToTarget } from '../combat/applyDamage.js';
import { applyHealingToTarget } from '../combat/applyHealing.js';
import { endInvisibilityOnHostileAction } from '../features/invisibilityService.js';

// ── REAL disk metamagic rows (public/data[.2024]/classes.json, Sorcerer) ──

const disk5e = JSON.parse(readFileSync(resolve(process.cwd(), 'public/data/classes.json'), 'utf8'));
const disk2024 = JSON.parse(readFileSync(resolve(process.cwd(), 'public/data/2024/classes.json'), 'utf8'));
const diskMeta5e = disk5e[9].class_levels[2].features[0];
const diskMeta2024 = disk2024[9].class_levels[1].features[1];

// ── Helpers ─────────────────────────────────────────────────────

const CAMPAIGN = 'TestCampaign';

function makePlayerStats(overrides = {}) {
  return {
    name: 'Xander',
    abilities: [{ name: 'Charisma', bonus: 3 }],
    ...overrides,
  };
}

function makeEvent(overrides = {}) {
  return {
    damageFormula: '3d6+2',
    rolls: [4, 6, 3],
    rawDamage: 15,
    spellName: 'Burning Hands',
    targetName: 'Goblin',
    damageTypes: ['Fire'],
    ...overrides,
  };
}

// Fixed-stub dice queue: each queue entry is the exact natural rolled for
// one reroll, consumed in index order. Over-draw throws — pinning reroll
// count and WHICH indices reroll (die value = floor(rand*sides)+1).
function stubDice(naturals, sides = 6) {
  let i = 0;
  vi.spyOn(Math, 'random').mockImplementation(() => {
    if (i >= naturals.length) {
      throw new Error(`Math.random overdraw: ${naturals.length} reroll(s) stubbed, request #${i + 1} exceeds them`);
    }
    return (naturals[i++] - 1) / sides;
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  stubDice([]); // any unstubbed reroll draw is a loud failure
});

afterEach(() => {
  vi.restoreAllMocks();
});

// ── executeEmpoweredReroll — refusal lanes (no phantom spend) ─────

describe('executeEmpoweredReroll refusals never spend sorcery points', () => {
  it('returns bare null when the formula cannot be parsed, before touching the SP store', async () => {
    parseExpression.mockReturnValue(null);

    const result = await executeEmpoweredReroll({
      campaignName: CAMPAIGN,
      playerStats: makePlayerStats(),
      lastEvent: makeEvent({ damageFormula: 'invalid' }),
      chaMod: 3,
    });

    expect(result).toBeNull();
    expect(getCurrentSorceryPoints).not.toHaveBeenCalled();
    expect(spendSorceryPoints).not.toHaveBeenCalled();
    expect(Math.random).not.toHaveBeenCalled();
  });

  it('at 0 SP: exact cost-error popup, no spend, no log, no dice rolled', async () => {
    const lastEvent = makeEvent();
    parseExpression.mockReturnValue({ count: 3, sides: 6, modifier: 2 });
    getMaxSorceryPoints.mockReturnValue(5);
    getCurrentSorceryPoints.mockReturnValue(0);

    const result = await executeEmpoweredReroll({
      campaignName: CAMPAIGN,
      playerStats: makePlayerStats(),
      lastEvent,
      chaMod: 3,
    });

    expect(result.popupState).toEqual({
      type: 'empowered_spell',
      name: 'Metamagic - Empowered Spell',
      currentSP: 0,
      maxSP: 5,
      lastEvent,
      chaMod: 3,
      error: 'Not enough sorcery points. Empowered Spell costs 1 SP.',
    });
    expect(result.logEntries).toBeUndefined();
    expect(spendSorceryPoints).not.toHaveBeenCalled();
    expect(logMetamagicUse).not.toHaveBeenCalled();
    expect(Math.random).not.toHaveBeenCalled();
  });

  // fix#464 regression pin: the builder emits damageTypes [] when the damage
  // popup carries no type (DiceRollResult.handlers.js:112). The old truthy check
  // passed [] into applyDamageToTarget, which throws mid-settlement AFTER the SP
  // spend. Owner ruling 2026-12-17: refuse pre-spend, never fabricate a type.
  it.each([
    ['damageTypes [] (the builder no-type emission)', []],
    ['damageTypes absent', undefined],
  ])('%s: exact refusal popup before any spend — no phantom spend, no log, no dice, no reapply', async (_label, damageTypes) => {
    const lastEvent = makeEvent({ damageTypes });
    parseExpression.mockReturnValue({ count: 3, sides: 6, modifier: 2 });
    getMaxSorceryPoints.mockReturnValue(5);
    getCurrentSorceryPoints.mockReturnValue(3);

    const result = await executeEmpoweredReroll({
      campaignName: CAMPAIGN,
      playerStats: makePlayerStats(),
      lastEvent,
      chaMod: 3,
    });

    expect(result.popupState).toEqual({
      type: 'empowered_spell',
      name: 'Metamagic - Empowered Spell',
      currentSP: 3,
      maxSP: 5,
      lastEvent,
      chaMod: 3,
      error: 'No damage type found. Cannot reapply damage.',
    });
    expect(result.logEntries).toBeUndefined();
    expect(spendSorceryPoints).not.toHaveBeenCalled();
    expect(logMetamagicUse).not.toHaveBeenCalled();
    expect(Math.random).not.toHaveBeenCalled();
    expect(applyDamageToTarget).not.toHaveBeenCalled();
    expect(applyHealingToTarget).not.toHaveBeenCalled();
  });

  it.each([
    ['combat context resolves null', makeEvent(), null],
    ['event carries no targetName', makeEvent({ targetName: undefined }), { round: 1, creatures: [] }],
  ])('%s: error popup returned before any spend — no phantom spend, no log, no reapply', async (_label, lastEvent, summary) => {
    parseExpression.mockReturnValue({ count: 3, sides: 6, modifier: 2 });
    getMaxSorceryPoints.mockReturnValue(5);
    getCurrentSorceryPoints.mockReturnValue(3);
    getCombatContext.mockResolvedValue(summary);
    stubDice([5, 5, 5]); // the pre-guard reroll draws are discarded; queue must not overdraw

    const result = await executeEmpoweredReroll({
      campaignName: CAMPAIGN,
      playerStats: makePlayerStats(),
      lastEvent,
      chaMod: 3,
    });

    expect(getCombatContext).toHaveBeenCalledWith(CAMPAIGN);
    expect(result.popupState).toEqual({
      type: 'empowered_spell',
      name: 'Metamagic - Empowered Spell',
      currentSP: 3,
      maxSP: 5,
      lastEvent,
      chaMod: 3,
      error: 'No combat summary found. Cannot reapply damage.',
    });
    expect(spendSorceryPoints).not.toHaveBeenCalled();
    expect(logMetamagicUse).not.toHaveBeenCalled();
    expect(applyDamageToTarget).not.toHaveBeenCalled();
  });

  it('2024: refuses with no spend when no die shows 1 or 2 (a 3 is not eligible)', async () => {
    const lastEvent = makeEvent({ damageFormula: '3d6', rolls: [3, 4, 6], rawDamage: 13 });
    parseExpression.mockReturnValue({ count: 3, sides: 6, modifier: 0 });
    getMaxSorceryPoints.mockReturnValue(5);
    getCurrentSorceryPoints.mockReturnValue(3);

    const result = await executeEmpoweredReroll({
      campaignName: CAMPAIGN,
      playerStats: makePlayerStats({ rules: '2024' }),
      lastEvent,
      chaMod: 5,
    });

    expect(result.popupState).toEqual({
      type: 'empowered_spell',
      name: 'Metamagic - Empowered Spell',
      currentSP: 3,
      maxSP: 5,
      lastEvent,
      chaMod: 5,
      error: 'No damage dice showing 1 or 2 to reroll.',
    });
    expect(result.popupState.completed).toBeUndefined();
    expect(spendSorceryPoints).not.toHaveBeenCalled();
    expect(Math.random).not.toHaveBeenCalled();
  });
});

// ── executeEmpoweredReroll — reroll arbitration + settlement ─────

describe('executeEmpoweredReroll — 5e arbitration', () => {
  it('rerolls the chaMod lowest dice, new rolls always win, exact spend/log/reapply tuples, inputs unmutated', async () => {
    const parsed = { count: 4, sides: 6, modifier: 1 };
    const lastEvent = makeEvent({ damageFormula: '4d6+1', rolls: [5, 2, 4, 1], rawDamage: 12 });
    const characters = [{ name: 'Xander' }];
    const summary = { round: 1, creatures: [{ name: 'Goblin' }] };
    parseExpression.mockReturnValue(parsed);
    getMaxSorceryPoints.mockReturnValue(5);
    getCurrentSorceryPoints.mockReturnValue(2);
    getCombatContext.mockResolvedValue(summary);
    applyDamageToTarget.mockResolvedValue({ finalDamage: 7, newHp: 5 });
    stubDice([6, 3]); // naturals for indices 1 and 3 in order — over-draw throws

    const result = await executeEmpoweredReroll({
      campaignName: CAMPAIGN,
      playerStats: makePlayerStats(),
      lastEvent,
      chaMod: 2,
      characters,
    });

    // 5e picks the 2 LOWEST by ascending stable sort: values 1@3, 2@1
    const { lastEvent: ev, ...popupRest } = result.popupState;
    const { timestamp, ...evRest } = ev;
    expect(popupRest).toStrictEqual({
      type: 'empowered_spell',
      name: 'Metamagic - Empowered Spell',
      currentSP: 1,
      maxSP: 5,
      chaMod: 2,
      completed: true,
      result: {
        oldTotal: 12,
        newTotal: 19, // 5+6+4+3 + 1 mod
        damageDifference: 7,
        rerollCount: 2,
        rerolledDice: new Set([1, 3]),
        originalDice: [5, 2, 4, 1],
        newDice: [5, 6, 4, 3],
        targetCurrentHp: 5, // awaited applyResult.newHp (was undefined while :159 floated un-awaited)
      },
    });
    expect(evRest).toEqual({ ...lastEvent, rawDamage: 19, rolls: [5, 6, 4, 3] });
    expect(typeof timestamp).toBe('number'); // wall-clock stamp is metadata only — no game-state clock

    expect(result.logEntries).toEqual([{
      type: 'metamagic',
      characterName: 'Xander',
      rollType: 'empowered-spell',
      spellName: 'Burning Hands',
      originalDamage: 12,
      newTotal: 19,
      damageDifference: 7,
      targetName: 'Goblin',
      rerolledDiceCount: 2,
      originalDice: [5, 2, 4, 1],
      newDice: [5, 6, 4, 3],
    }]);

    expect(getCurrentSorceryPoints).toHaveBeenCalledWith('Xander', 5);
    expect(spendSorceryPoints).toHaveBeenCalledWith('Xander', 1, CAMPAIGN, 5);
    expect(logMetamagicUse).toHaveBeenCalledWith(CAMPAIGN, 'Xander', 'Burning Hands', ['Empowered Spell'], 1);
    expect(applyDamageToTarget).toHaveBeenCalledWith(summary, 'Goblin', 7, ['Fire'], {
      campaignName: CAMPAIGN,
      characters,
      ignoreResistance: false,
      attackerName: 'Xander',
    });
    // fix#1443: :159 awaits applyDamageToTarget, so the :161 guard reads the
    // RESOLVED finalDamage (7 > 0) and the invisibility-break fires — strictly
    // after damage lands (order ledger pin).
    expect(endInvisibilityOnHostileAction).toHaveBeenCalledWith('Xander', CAMPAIGN);
    expect(applyDamageToTarget.mock.invocationCallOrder[0])
      .toBeLessThan(endInvisibilityOnHostileAction.mock.invocationCallOrder[0]);
    expect(lastEvent.rolls).toEqual([5, 2, 4, 1]); // input purity
    expect(lastEvent.rawDamage).toBe(12);
  });

  // fixpass#671 (INTERCEPT-BLIND census site 8 pin): the delta apply on a
  // PLAYER target can be intercepted — the raw gate read the DECOY/absent
  // finalDamage of the intercept row. Mutant: revert the gate to
  // `applyResult.finalDamage > 0` and this pin reddens (the Relentless-Rage
  // shape carries NO finalDamage key → undefined > 0 is false → the
  // invisibility break never fires for damage the engine HAD applied).
  it('zero-HP interception on the delta apply: invisibility fires on damageDealt, not the decoy/absent finalDamage (#671)', async () => {
    const parsed = { count: 4, sides: 6, modifier: 1 };
    const lastEvent = makeEvent({ damageFormula: '4d6+1', rolls: [5, 2, 4, 1], rawDamage: 12 });
    parseExpression.mockReturnValue(parsed);
    getMaxSorceryPoints.mockReturnValue(5);
    getCurrentSorceryPoints.mockReturnValue(2);
    getCombatContext.mockResolvedValue({ round: 1, creatures: [{ name: 'Goblin' }] });
    // Relentless-Rage-shaped intercept row (applyDamage.js:852): NO finalDamage
    // key — the applied amount rides damageDealt.
    applyDamageToTarget.mockResolvedValue({ intercepted: true, newHp: 1, oldHp: 8, damageDealt: 7, interceptedFeature: 'Relentless Rage' });
    stubDice([6, 3]);

    await executeEmpoweredReroll({
      campaignName: CAMPAIGN,
      playerStats: makePlayerStats(),
      lastEvent,
      chaMod: 2,
      characters: [{ name: 'Xander' }],
    });

    expect(endInvisibilityOnHostileAction).toHaveBeenCalledWith('Xander', CAMPAIGN);
  });

  it('negative delta refunds |delta| through the HEAL lane — the damage lane never sees a negative; SP 1→0 boundary spent honestly; tie picks first index', async () => {
    // fix#345 FLIP (was: "negative delta is reapplied"): the damage lane
    // loud-refuses negatives (applyDamage.js:985 fix#143), so the reduction
    // routes through the canonical heal choke point.
    const parsed = { count: 3, sides: 6, modifier: 0 };
    const lastEvent = makeEvent({ damageFormula: '3d6', rolls: [6, 5, 5], rawDamage: 16 });
    parseExpression.mockReturnValue(parsed);
    getMaxSorceryPoints.mockReturnValue(5);
    getCurrentSorceryPoints.mockReturnValue(1);
    getCombatContext.mockResolvedValue({ round: 2, creatures: [{ name: 'Goblin' }] });
    applyHealingToTarget.mockReturnValue({ actualHeal: 4, oldHp: 16, newHp: 20, maxHp: 30 });
    stubDice([1]); // chaMod=1 rerolls only ONE of the two 5s — tie goes to earlier index

    const result = await executeEmpoweredReroll({
      campaignName: CAMPAIGN,
      playerStats: makePlayerStats(),
      lastEvent,
      chaMod: 1,
    });

    expect(result.popupState.result.newDice).toEqual([6, 1, 5]);
    expect(result.popupState.result.oldTotal).toBe(16);
    expect(result.popupState.result.newTotal).toBe(12);
    expect(result.popupState.result.damageDifference).toBe(-4);
    expect(result.popupState.currentSP).toBe(0); // boundary: 1 -> 0, spent honestly
    expect(spendSorceryPoints).toHaveBeenCalledWith('Xander', 1, CAMPAIGN, 5);
    // NEGATIVE never enters the damage lane (pre-fix dispatched -4 here):
    expect(applyDamageToTarget).not.toHaveBeenCalled();
    // refund lands once, positive, through the canonical heal choke point
    // (damageRollback.js:76 rollbackDamage idiom):
    expect(applyHealingToTarget).toHaveBeenCalledTimes(1);
    expect(applyHealingToTarget).toHaveBeenCalledWith(
      { round: 2, creatures: [{ name: 'Goblin' }] },
      'Goblin', 4, CAMPAIGN,
    );
    // popup consumes the heal channel's newHp
    expect(result.popupState.result.targetCurrentHp).toBe(20);
    // a refund is not a hostile action — invisibility stays intact
    expect(endInvisibilityOnHostileAction).not.toHaveBeenCalled();
  });

  // Zero-delta branch (empoweredSpellService.js:215-233): a reroll that changes
  // nothing settles in the no-op lane — neither damage nor heal lane touched,
  // no invisibility break — but the SP is spent honestly and the row is logged.
  // Mutant: widening the damage gate to `>= 0` (or routing zero into the damage
  // lane) reddens this pin via the exact result shape (message, no dice/HP keys).
  it('zero delta: no-op settlement — SP spent and logged, neither damage nor heal lane touched', async () => {
    const parsed = { count: 3, sides: 6, modifier: 0 };
    const lastEvent = makeEvent({ damageFormula: '3d6', rolls: [5, 5, 5], rawDamage: 15 });
    parseExpression.mockReturnValue(parsed);
    getMaxSorceryPoints.mockReturnValue(5);
    getCurrentSorceryPoints.mockReturnValue(3);
    getCombatContext.mockResolvedValue({ round: 1, creatures: [{ name: 'Goblin' }] });
    stubDice([5]); // the single rerolled die comes back a 5 — total unchanged

    const result = await executeEmpoweredReroll({
      campaignName: CAMPAIGN,
      playerStats: makePlayerStats(),
      lastEvent,
      chaMod: 1,
    });

    const { lastEvent: ev, ...popupRest } = result.popupState;
    const { timestamp, ...evRest } = ev;
    expect(popupRest).toStrictEqual({
      type: 'empowered_spell',
      name: 'Metamagic - Empowered Spell',
      currentSP: 2,
      maxSP: 5,
      chaMod: 1,
      completed: true,
      result: {
        oldTotal: 15,
        newTotal: 15,
        damageDifference: 0,
        rerollCount: 1,
        message: 'Reroll did not change the damage total.',
      },
    });
    expect(evRest).toEqual({ ...lastEvent, rawDamage: 15, rolls: [5, 5, 5] });
    expect(typeof timestamp).toBe('number'); // wall-clock stamp is metadata only — no game-state clock
    expect(Math.random).toHaveBeenCalledTimes(1); // exactly one die rerolled (over-draw stub throws)
    expect(spendSorceryPoints).toHaveBeenCalledWith('Xander', 1, CAMPAIGN, 5); // the point is spent honestly
    expect(result.logEntries).toHaveLength(1); // every automation logs
    expect(result.logEntries[0].rollType).toBe('empowered-spell');
    expect(applyDamageToTarget).not.toHaveBeenCalled(); // zero never enters the damage lane
    expect(applyHealingToTarget).not.toHaveBeenCalled(); // nor the heal lane
    expect(endInvisibilityOnHostileAction).not.toHaveBeenCalled(); // no damage, no break
  });

  // Owner ruling 2026-12-18 (run2#2870, test-maintain-gated Wave 13): the 5e RAW
  // "up to your Charisma modifier (minimum of one)" (classes.json Metamagic text)
  // floors the reroll count at 1 — at chaMod≤0 the minimum-one reroll applies and
  // the spent point is never wasted on zero dice. (This test WAS the honest
  // zero-reroll/phantom-spend quirk pin; the ruling flipped it.)
  it('chaMod=0: RAW minimum-one reroll — exactly one die rerolled, the spend buys it', async () => {
    // chaMod=0 is the boundary representative of the chaMod≤0 region — every
    // negative chaMod lands on the identical Math.max(1, …) floor branch.
    const chaMod = 0;
    const parsed = { count: 3, sides: 6, modifier: 0 };
    const lastEvent = makeEvent({ damageFormula: '3d6', rolls: [2, 4, 6], rawDamage: 12 });
    const characters = [{ name: 'Xander' }];
    const summary = { round: 1, creatures: [{ name: 'Goblin' }] };
    parseExpression.mockReturnValue(parsed);
    getMaxSorceryPoints.mockReturnValue(5);
    getCurrentSorceryPoints.mockReturnValue(1);
    getCombatContext.mockResolvedValue(summary);
    applyDamageToTarget.mockResolvedValue({ finalDamage: 3, newHp: 2 });
    stubDice([5]); // exactly ONE draw: the lowest die (the 2 @ index 0) rerolls to 5

    const result = await executeEmpoweredReroll({
      campaignName: CAMPAIGN,
      playerStats: makePlayerStats(),
      lastEvent,
      chaMod,
      characters,
    });

    const { lastEvent: ev, ...popupRest } = result.popupState;
    const { timestamp, ...evRest } = ev;
    expect(popupRest).toStrictEqual({
      type: 'empowered_spell',
      name: 'Metamagic - Empowered Spell',
      currentSP: 0,
      maxSP: 5,
      chaMod,
      completed: true,
      result: {
        oldTotal: 12,
        newTotal: 15, // 5+4+6 — the minimum-one reroll raised the 2 to a 5
        damageDifference: 3,
        rerollCount: 1,
        rerolledDice: new Set([0]),
        originalDice: [2, 4, 6],
        newDice: [5, 4, 6],
        targetCurrentHp: 2,
      },
    });
    expect(evRest).toEqual({ ...lastEvent, rawDamage: 15, rolls: [5, 4, 6] });
    expect(typeof timestamp).toBe('number'); // wall-clock stamp is metadata only — no game-state clock
    expect(Math.random).toHaveBeenCalledTimes(1); // exactly one minimum-one draw (over-draw stub throws)
    expect(spendSorceryPoints).toHaveBeenCalledWith('Xander', 1, CAMPAIGN, 5); // the point buys the reroll
    expect(applyDamageToTarget).toHaveBeenCalledWith(summary, 'Goblin', 3, ['Fire'], {
      campaignName: CAMPAIGN,
      characters,
      ignoreResistance: false,
      attackerName: 'Xander',
    });
    expect(endInvisibilityOnHostileAction).toHaveBeenCalledWith('Xander', CAMPAIGN);
  });

  it('a rejected damage application propagates to the awaiting caller (no floating Promise); invisibility never breaks', async () => {
    // fix#1443: the source AWAITS applyDamageToTarget — a rejection must
    // surface, and the :161 guard never sees a resolved result.
    const lastEvent = makeEvent({ damageFormula: '3d6', rolls: [1, 4, 6], rawDamage: 11 });
    parseExpression.mockReturnValue({ count: 3, sides: 6, modifier: 0 });
    getMaxSorceryPoints.mockReturnValue(5);
    getCurrentSorceryPoints.mockReturnValue(3);
    getCombatContext.mockResolvedValue({ round: 1, creatures: [{ name: 'Goblin' }] });
    applyDamageToTarget.mockRejectedValue(new Error('damage seam boom'));
    stubDice([3]); // index 0 (the 1) rerolled to 3 → newTotal 13, delta +2

    await expect(executeEmpoweredReroll({
      campaignName: CAMPAIGN,
      playerStats: makePlayerStats(),
      lastEvent,
      chaMod: 1,
    })).rejects.toThrow('damage seam boom');

    expect(endInvisibilityOnHostileAction).not.toHaveBeenCalled();
  });
});

describe('executeEmpoweredReroll — 2024 arbitration (CLA-122)', () => {
  it('rerolls EVERY die showing 1 or 2 even beyond the chaMod cap; a 3 stays', async () => {
    const parsed = { count: 4, sides: 6, modifier: 0 };
    const lastEvent = makeEvent({ damageFormula: '4d6', rolls: [1, 2, 3, 5], rawDamage: 11, spellName: 'Fire Bolt' });
    parseExpression.mockReturnValue(parsed);
    getMaxSorceryPoints.mockReturnValue(5);
    getCurrentSorceryPoints.mockReturnValue(2);
    getCombatContext.mockResolvedValue({ round: 1, creatures: [{ name: 'Goblin' }] });
    applyDamageToTarget.mockResolvedValue({ finalDamage: 7, newHp: 3 });
    stubDice([4, 6]); // indices 0 and 1 only — over/under-draw throws

    const result = await executeEmpoweredReroll({
      campaignName: CAMPAIGN,
      playerStats: makePlayerStats({ rules: '2024' }),
      lastEvent,
      chaMod: 1,
    });

    expect(result.popupState.result).toStrictEqual({
      oldTotal: 11,
      newTotal: 18, // 4+6+3+5
      damageDifference: 7,
      rerollCount: 2,
      rerolledDice: new Set([0, 1]),
      originalDice: [1, 2, 3, 5],
      newDice: [4, 6, 3, 5],
      targetCurrentHp: 3, // awaited applyResult.newHp (mockResolvedValue({ finalDamage: 7, newHp: 3 }))
    });
    expect(result.popupState.currentSP).toBe(1);
    expect(result.logEntries).toEqual([{
      type: 'metamagic',
      characterName: 'Xander',
      rollType: 'empowered-spell',
      spellName: 'Fire Bolt',
      originalDamage: 11,
      newTotal: 18,
      damageDifference: 7,
      targetName: 'Goblin',
      rerolledDiceCount: 2,
      originalDice: [1, 2, 3, 5],
      newDice: [4, 6, 3, 5],
    }]);
    expect(spendSorceryPoints).toHaveBeenCalledWith('Xander', 1, CAMPAIGN, 5);
    expect(logMetamagicUse).toHaveBeenCalledWith(CAMPAIGN, 'Xander', 'Fire Bolt', ['Empowered Spell'], 1);
  });
});

// ── hasEmpoweredSpell (live: handlePlainDamage:329, useLoggedDiceRollAttack:278) ──

describe('hasEmpoweredSpell — capability flag from actions shape', () => {
  it.each([
    ['no stats', undefined],
    ['no actions array', makePlayerStats()],
    ['action named other than Metamagic', makePlayerStats({ actions: [{ name: 'Metamagics', automation: { type: 'spell_modifier', options: [{ effect: 'reroll_damage_dice' }] } }] })],
    ['Metamagic but automation.type is not spell_modifier', makePlayerStats({ actions: [{ name: 'Metamagic', automation: { type: 'action_modifier', options: [{ effect: 'reroll_damage_dice' }] } }] })],
    ['spell_modifier with sibling metamagic only (Quicken near-miss)', makePlayerStats({ actions: [{ name: 'Metamagic', automation: { type: 'spell_modifier', options: [{ name: 'Quickened Spell', cost: 2, effect: 'cast_spell_as_bonus_action' }] } }] })],
    ['spell_modifier with no options key at all', makePlayerStats({ actions: [{ name: 'Metamagic', automation: { type: 'spell_modifier' } }] })],
  ])('%s resolves false', (_label, stats) => {
    expect(hasEmpoweredSpell(stats)).toBe(false);
  });

  it('true for REAL disk Sorcerer metamagic features (both catalogs carry reroll_damage_dice at cost 1)', () => {
    expect(diskMeta5e.name).toBe('Metamagic');
    expect(diskMeta2024.name).toBe('Metamagic');
    expect(hasEmpoweredSpell(makePlayerStats({ actions: [diskMeta5e] }))).toBe(true);
    expect(hasEmpoweredSpell(makePlayerStats({ actions: [diskMeta2024] }))).toBe(true);
    // same-name near-miss straight off disk: strip the empowered option, flag flips false
    const stripped = { ...diskMeta5e, automation: { ...diskMeta5e.automation, options: diskMeta5e.automation.options.filter(o => o.name !== 'Empowered Spell') } };
    expect(hasEmpoweredSpell(makePlayerStats({ actions: [stripped] }))).toBe(false);
  });
});

// ── getEmpoweredSpellDescription (live: CharActions.jsx:100) ─────

describe('getEmpoweredSpellDescription', () => {
  const FALLBACK_5E = 'When you roll damage for a spell, you can spend 1 sorcery point to reroll a number of the damage dice up to your Charisma modifier (minimum of one). You must use the new rolls.';
  const FALLBACK_2024 = 'When you roll damage for a spell, you can spend 1 sorcery point to reroll any number of those dice that rolled a 1 or a 2. You must use the new rolls.';
  // Exact bytes from public/data/classes.json Sorcerer Metamagic <li> content
  const DISK_5E_EXTRACT = 'When you roll damage for a spell, you can spend 1 sorcery point to reroll a number of the damage dice up to your Charisma modifier (minimum of one). You must use the new rolls. You can use Empowered Spell even if you have already used a different Metamagic option during the casting of the spell.';

  it.each([
    ['action without details', {}, undefined],
    ['sibling metamagic li (Twinned Spell)', { details: '<li><b>Twinned Spell</b> Target two creatures.</li>' }, '5e'],
    ['Empowered bytes outside an li tag', { details: '<p><b>Empowered Spell</b> Not in li tag.</p>' }, undefined],
  ])('%s falls back to 2014 RAW text', (_label, action, rules) => {
    const out = getEmpoweredSpellDescription(action, rules);
    expect(out).toBe(FALLBACK_5E);
  });

  it('extracts the full <li> body from REAL disk details and matches it byte-exact (case-insensitive gate too)', () => {
    expect(getEmpoweredSpellDescription({ details: diskMeta5e.details })).toBe(DISK_5E_EXTRACT);
    // the hardcoded 5e fallback is a byte-prefix of the real disk feature text — no drift
    expect(diskMeta5e.details).toContain(FALLBACK_5E);
    expect(getEmpoweredSpellDescription({ details: '<li><b>empowered spell</b>. Lowercase gate match.</li>' })).toBe('Lowercase gate match.');
    expect(getEmpoweredSpellDescription({ details: '<li><b>Empowered Spell</b> new\n  lines kept</li>' })).toBe('new\n  lines kept');
  });

  it('2024 rules fall back to the 1-or-2 wording, and REAL 2024 disk feature (no details field) routes through it', () => {
    expect(diskMeta2024.details).toBeUndefined();
    expect(getEmpoweredSpellDescription({}, '2024')).toBe(FALLBACK_2024);
    expect(getEmpoweredSpellDescription(diskMeta2024, '2024')).toBe(FALLBACK_2024);
  });
});