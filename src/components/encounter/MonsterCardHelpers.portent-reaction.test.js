// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// MA-0544 regression: Cyclops Oracle Portent — d20-replacement pool reaction
// (advisory-pool floor, CLA-325). GM-click arms the pool roll: resolver rolls
// 1d20, stores the value on the monster's `portentRolls` runtime pool, logs
// ability_use with the honest GM-advisory note, and spends the authored
// recharge "4-6" via spendMonsterRecharge (MA-0031 economy). The spent stamp
// IS the regain registration — rollMonsterRecharges (turnStartEffects seam,
// d6 4+) re-arms. Replacement-application stays GM-enforced (no
// d20-replacement consumer app-wide). SOLE OWNER of the portent resolver lane
// (no sibling or component-lane test re-drives portent). Distinct legs only —
// generic faces cite-skip to owners:
// - registry arming + plain-row inertness, gate/latch/uses tables →
//   MonsterCardHelpers.gated-reaction.test.js (:77-91, :93-117)
// - parseRechargeThreshold "4-6"→4 + junk→null, fresh/spent recharge gate,
//   turn-start d6 regain boundaries + `recharge`/`recharge_failed` logs →
//   services/encounters/monsterRecharge.test.js (:78-93, :96-106, :182-203)
import { describe, it, expect, vi } from 'vitest';
import {
  getGatedMonsterReaction,
  resolveMonsterGatedReaction,
  PORTENT_POOL_KEY,
} from './MonsterCardHelpers.js';
import { MONSTER_RECHARGE_KEY, rollMonsterRecharges } from '../../services/encounters/monsterRecharge.js';
import monsters from '../../../public/data/monsters.json';

const PORTENT_ACTION = monsters.find(m => m.index === 'cyclops-oracle').reactions[0];
const ORACLE = 'Cyclops Oracle 1';
const CAMPAIGN = 'test-campaign';

function cs(round = 1) {
  return { round, creatures: [{ name: ORACLE, type: 'npc', currentHp: 207, maxHp: 207 }] };
}

function makePortentDeps({ round = 1, store = {}, rollTotal = 17 } = {}) {
  const state = { ...store };
  const logs = [];
  const deps = {
    findLastAttack: vi.fn(async () => null),
    getCombatContext: vi.fn(async () => cs(round)),
    getRuntimeValue: vi.fn((key, prop) => state[`${key}.${prop}`] ?? null),
    setRuntimeValue: vi.fn(async (key, prop, value) => { state[`${key}.${prop}`] = value; }),
    addEntry: vi.fn(async (campaign, entry) => { logs.push(entry); }),
    rollExpression: vi.fn((formula) => formula === '1d20' ? { formula, total: rollTotal, rolls: [rollTotal] } : { formula, total: 4, rolls: [4] }),
  };
  return { state, logs, deps };
}

describe('MA-0544 Portent disk row + registry lock', () => {
  it('monsters.json cyclops-oracle reactions[0] carries automation {type,trigger,effect} + recharge "4-6" and arms the chip', () => {
    expect(PORTENT_ACTION.name).toBe('Portent');
    expect(PORTENT_ACTION.automation).toMatchObject({ type: 'reaction', trigger: 'd20_test_seen', effect: 'portent' });
    expect(PORTENT_ACTION.recharge).toBe('4-6');
    expect(getGatedMonsterReaction(PORTENT_ACTION)?.effect).toBe('portent');
  });
});

describe('MA-0544 resolveMonsterGatedReaction — Portent pool + recharge lifecycle', () => {
  // Healthy disk face ("4-6" → usable threshold): the spend-log Recharge clause
  // prints AND the S167 corrupt-threshold guard stays SILENT (the errSpy pin
  // reddens an inverted guard; the clause pins redden a deleted guard leg).
  it('first press: rolls 1d20, stores pool value, logs ability_use with GM-advisory note, stamps recharge spent; healthy face keeps the Recharge clause + guard silent', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const { state, logs, deps } = makePortentDeps({ round: 2, rollTotal: 17 });
      const result = await resolveMonsterGatedReaction({ action: PORTENT_ACTION, monsterName: ORACLE, campaignName: CAMPAIGN, deps });
      expect(result.ok).toBe(true);
      expect(deps.rollExpression).toHaveBeenCalledWith('1d20');
      expect(result.rollTotal).toBe(17);
      const pool = state[`${ORACLE}.${PORTENT_POOL_KEY}`];
      expect(pool).toHaveLength(1);
      expect(pool[0].roll).toBe(17);
      expect(pool[0].round).toBe(2);
      expect(state[`${ORACLE}.${MONSTER_RECHARGE_KEY}`]).toEqual({ Portent: { recharged: false, threshold: 4 } });
      const spend = logs.find(l => l.type === 'ability_use' && l.abilityName === 'Portent' && /rolled 17/.test(l.description));
      expect(spend.characterName).toBe(ORACLE);
      expect(spend.description).toMatch(/GM applies 17 in place of a D20 Test/);
      expect(spend.description).toMatch(/advisory/);
      expect(spend.description).toMatch(/Recharge 4-6: unavailable until a d6 4\+/);
      expect(result.popupHtml).toMatch(/<strong>17<\/strong>/);
      expect(errSpy).not.toHaveBeenCalled();
    } finally {
      errSpy.mockRestore();
    }
  });

  it('spent gate refuses honestly: portent_refused, zero roll, zero pool growth, zero spend', async () => {
    const { state, logs, deps } = makePortentDeps({
      store: {
        [`${ORACLE}.${MONSTER_RECHARGE_KEY}`]: { Portent: { recharged: false, threshold: 4 } },
        [`${ORACLE}.${PORTENT_POOL_KEY}`]: [{ roll: 9, round: 1 }],
      },
    });
    const result = await resolveMonsterGatedReaction({ action: PORTENT_ACTION, monsterName: ORACLE, campaignName: CAMPAIGN, deps });
    expect(result.ok).toBe(false);
    expect(deps.rollExpression).not.toHaveBeenCalled();
    expect(deps.setRuntimeValue).not.toHaveBeenCalled();
    expect(logs).toHaveLength(1);
    expect(logs[0].automationType).toBe('portent_refused');
    expect(logs[0].description).toMatch(/not recharged/);
    expect(state[`${ORACLE}.${PORTENT_POOL_KEY}`]).toHaveLength(1);
    expect(result.popupHtml).toMatch(/Not Recharged|not recharged/i);
  });

  it('dice failure: portent_refused (dice), zero pool write, zero recharge spend', async () => {
    const { state, logs, deps } = makePortentDeps();
    deps.rollExpression = vi.fn(() => null);
    const result = await resolveMonsterGatedReaction({ action: PORTENT_ACTION, monsterName: ORACLE, campaignName: CAMPAIGN, deps });
    expect(result.ok).toBe(false);
    expect(deps.rollExpression).toHaveBeenCalledWith('1d20'); // the dice leg WAS attempted, then failed
    expect(logs[0].automationType).toBe('portent_refused');
    expect(logs[0].description).toMatch(/\(dice\)/);
    expect(state[`${ORACLE}.${PORTENT_POOL_KEY}`]).toBeUndefined();
    expect(state[`${ORACLE}.${MONSTER_RECHARGE_KEY}`]).toBeUndefined();
  });

  it('latch chain: spend stamp → turn-start d6 4+ regain → press re-arms, pool grows', async () => {
    const { state, deps } = makePortentDeps({ round: 3, rollTotal: 12 });
    await resolveMonsterGatedReaction({ action: PORTENT_ACTION, monsterName: ORACLE, campaignName: CAMPAIGN, deps });
    expect(state[`${ORACLE}.${MONSTER_RECHARGE_KEY}`].Portent.recharged).toBe(false);
    const regain = await rollMonsterRecharges({
      monsterName: ORACLE,
      campaignName: CAMPAIGN,
      deps: {
        getRuntimeValue: deps.getRuntimeValue,
        setRuntimeValue: deps.setRuntimeValue,
        addEntry: deps.addEntry,
        rollExpression: deps.rollExpression,
      },
    });
    expect(regain.rolled).toBe(true);
    expect(state[`${ORACLE}.${MONSTER_RECHARGE_KEY}`].Portent.recharged).toBe(true);
    const second = await resolveMonsterGatedReaction({ action: PORTENT_ACTION, monsterName: ORACLE, campaignName: CAMPAIGN, deps });
    expect(second.ok).toBe(true);
    expect(second.pool).toHaveLength(2);
    expect(second.rollTotal).toBe(12);
  });
});

// fixpass#1184 S114 — the non-zero default-tails census: the portent pool
// round-stamp `|| 1` fabrication tail is RETIRED. The SOLE producer
// (readGatedReactionContext `Number(cs?.round ?? 1)`) hands a FINITE round on
// every healthy face — a non-numeric cs.round is a runtime-store hole (#1174's
// census trace; JSON disk cannot persist NaN). NOTE the producer-launder faces
// are NOT corrupt here: an absent/nullish cs.round rides `?? 1` → 1 (healthy),
// and the fixture helper's `cs(round = 1)` default launders undefined the same
// way — so the resolver-lane corrupt faces are exactly the values that survive
// `??` as non-finite. The non-numeric-string face ('abc') collapses onto the
// SAME guard input — Number('abc') === NaN — so only the NaN face is pinned;
// it is also the STRONGER face: a producer `|| 1` laundering mutant redeems
// NaN→1 and slips past the guard (reddening the zero-write pins), while a
// truthy 'abc' survives any producer and proves nothing extra. The resolver
// validates BEFORE the roll: the corrupt face rolls nothing, spends nothing,
// writes nothing (the lane's own portent_refused transport, the dice-refusal
// shape). Round 0 is a LEGITIMATE face (#1174's berserk round-0 control) —
// only non-finite refuses; the round-0 pin below is the mutant that reddens a
// truthiness guard (`if (!round)`) AND a producer `|| 1`. Direct RAW values,
// no helper laundering before the guard sees them (S49/#1166[a] discipline).
describe('S114 corrupt-round portent (resolver-lane end-to-end)', () => {
  it('corrupt cs.round (NaN runtime-store hole) → portent_refused (round_corrupt), zero rolls, zero writes + loud console.error', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const { state, logs, deps } = makePortentDeps({ round: NaN });
      const result = await resolveMonsterGatedReaction({ action: PORTENT_ACTION, monsterName: ORACLE, campaignName: CAMPAIGN, deps });
      expect(result.ok).toBe(false);
      expect(result.message).toBe('Portent: the combat round is unreadable — nothing rolled, nothing spent.');
      expect(deps.rollExpression).not.toHaveBeenCalled();
      expect(deps.setRuntimeValue).not.toHaveBeenCalled();
      expect(logs).toHaveLength(1);
      expect(logs[0].automationType).toBe('portent_refused');
      expect(logs[0].description).toMatch(/refused \(round_corrupt\)/);
      expect(state).toEqual({});
      expect(errSpy).toHaveBeenCalledTimes(1);
      expect(errSpy).toHaveBeenCalledWith(
        '[MA-0544] Portent — corrupt combat round (non-finite currentRound); refusing the press, zero writes (never launder):',
        // The resolver sees the PRODUCER-converted value: `Number(cs?.round ?? 1)`
        // already turned the store hole into NaN before the guard runs — the
        // payload carries what the guard actually received (unlike the exported
        // gates, the resolver has no raw-cs access).
        { monsterName: ORACLE, currentRound: NaN },
      );
    } finally {
      errSpy.mockRestore();
    }
  });

  it('round 0 is legitimate — the press proceeds and the pool entry stamps round 0 verbatim (no laundering, no refusal)', async () => {
    const { state, deps } = makePortentDeps({ round: 0, rollTotal: 14 });
    const result = await resolveMonsterGatedReaction({ action: PORTENT_ACTION, monsterName: ORACLE, campaignName: CAMPAIGN, deps });
    expect(result.ok).toBe(true);
    expect(state[`${ORACLE}.${PORTENT_POOL_KEY}`][0]).toMatchObject({ roll: 14, round: 0 });
  });
});

// fixpass#1184 face 8 (S167 — the portent spend-log `|| 4` display guard): the
// disk row authors '4-6'→4 so the tail was DEAD on every healthy face; a
// corrupt/absent recharge face no longer fabricates "Recharge 4-6" — the
// builder OMITS the Recharge clause + loud console.error (#1168 honest
// absence, display variant). Display-only: the pool write + the ungated
// recharge spend are unchanged. TWO distinct resolver branches pinned: the
// NULL-threshold face (recharge absent → parse null → gate null) and the
// ZERO-threshold face ('0-6' → gate ok but the `!== 0` leg refuses). The
// unparseable-string face ('bogus') collapses onto the absent face — same null
// threshold, and parse junk→null is already pinned in monsterRecharge.test.js
// (:88) — so it is NOT re-driven here. The healthy face is pinned by the
// first-press test (clause prints + guard silent). Mutant: restore `|| 4` →
// the corrupt-face descriptions re-fabricate "Recharge 4-6: ..." → the
// exact-description pins redden; delete the guard → the corrupt faces lose
// their console.error → the times(1) pins redden.
describe('S167 corrupt-recharge portent spend-log (Class A #1184 face 8)', () => {
  it.each([
    ['recharge absent', { ...PORTENT_ACTION, recharge: undefined }, null, undefined],
    ['zero-face recharge "0-6"', { ...PORTENT_ACTION, recharge: '0-6' }, 0, '0-6'],
  ])('corrupt face (%s): honest pool spend, spend-log OMITS the Recharge clause (no fabricated 4) + loud console.error', async (_label, action, gateThreshold, recharge) => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const { state, logs, deps } = makePortentDeps({ round: 2, rollTotal: 17 });
      const result = await resolveMonsterGatedReaction({ action, monsterName: ORACLE, campaignName: CAMPAIGN, deps });
      expect(result.ok).toBe(true);
      expect(state[`${ORACLE}.${PORTENT_POOL_KEY}`][0]).toMatchObject({ roll: 17, round: 2 });
      const spend = logs.find(l => l.type === 'ability_use' && l.abilityName === 'Portent' && /rolled 17/.test(l.description));
      // Exact absence: the description ENDS at the pool clause — no Recharge
      // claim of any kind (the retired `|| 4` tail printed "Recharge 4-6: ...").
      expect(spend.description).toBe(
        `${ORACLE} uses Portent — rolled 17 (GM applies 17 in place of a D20 Test made by ${ORACLE} or an ally it can see — replacement is GM-enforced advisory, no d20-replacement consumer). Pool holds 1 portent roll(s).`,
      );
      expect(errSpy).toHaveBeenCalledTimes(1);
      expect(errSpy).toHaveBeenCalledWith(
        '[MA-0544] Portent — row carries no usable recharge threshold (absent/non-finite/zero); the spend-log omits the Recharge clause rather than fabricating one (display-only; pool write + recharge spend unchanged):',
        { monsterName: ORACLE, gateThreshold, recharge },
      );
    } finally {
      errSpy.mockRestore();
    }
  });
});
