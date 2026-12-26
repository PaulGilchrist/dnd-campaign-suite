// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24 — re-trim 12→8: disk locks consolidated into ONE
// it.each (MA-1170 + MA-1242 verbatim rows; prose pins dropped — zero behavioral
// value, the automation toEqual IS the verbatim invariant), corrupt-round family
// cut to the single NaN face (family shape owned by gated-reaction.test.js:778
// S107 — 3 faces × 4 gates), acBonus family cut to the gate's two disjuncts
// (missing + zero; 'non-numeric' duplicated 'missing'), resolver corrupt-row
// folded into the refusal-transport table (all its assertions subsumed), dead
// vi.mock + creatures fixture removed (no sibling reaction test mocks the store;
// every runtime leg is deps-injected).
// MA-1170: Mind Flayer Arcanist Shield — inert prose reaction fixed with the
// MA-1140 data shape + NEW shield consumer (registry effect + resolver branch).
// RAW (2024 Monster Core): reaction when targeted by a spell → casts Shield,
// +5 AC against the triggering attack roll (AC 16 → 21). Press stamps
// activeBuffs {effect:'shield',acBonus:5,oneShot:true} onto the generic +5 fold
// channel (getShieldAcBonus), spends MONSTER_REACTION_USES[shield] (At Will 999
// honest counter), 1/round latch (_shield_usedRound). Refusals log shield_refused,
// zero spend.
//
// Owner cite-skips (reaction-family canon — NOT re-pinned here):
// - isSpellOriginLastAttack seam (incl. the spell-save OR clause) + plain rows
//   inert + generic round-latch/uses-ceiling machinery: gated-reaction.test.js
//   (:77 registry, :93 gate truth table, :138 latch, :207 spell-origin seam,
//   :778 S107 corrupt-round family).
// - getShieldAcBonus +5 fold + own-stamp-only: useLoggedDiceRollUtils.core.test.js:144;
//   oneShot consume vs persistent PC Shield-spell buff: attackPostProcessing.ma1170-shield-consume.test.js.
// - Quaggoth Thonot byte-twin disk row (the 3rd shield row): ma1367-thonot-psionic-defense.test.js.
// MA-1242 Noble Prodigy carries the Arcanist block VERBATIM — disk lock row only
// (#387); its gate/press legs are byte-identical behavior, not re-run.
import { describe, it, expect, vi } from 'vitest';

import {
  getGatedMonsterReaction,
  shieldIdentityRefusal,
  shieldGate,
  resolveMonsterGatedReaction,
  MONSTER_REACTION_USES_KEY,
} from './MonsterCardHelpers.js';
import monsters from '../../../public/data/monsters.json';

const SHIELD_ACTION = monsters.find(m => m.index === 'mind-flayer-arcanist').reactions[0];
// MA-1242: Noble Prodigy Shield — prose-only row fixed with the Arcanist block verbatim.
const NP_SHIELD_ACTION = monsters.find(m => m.index === 'noble-prodigy').reactions[0];
const ARCANIST = 'Mind Flayer Arcanist 1';
const CASTER = 'Bandit 1';
const CAMPAIGN = 'test-campaign';

function spellAttackOnArcanist(overrides = {}) {
  return { attackerName: CASTER, targetName: ARCANIST, attackName: 'Fire Bolt', rollType: 'spell-attack', attackType: 'spell', hit: true, d20: 13, bonus: 6, total: 19, targetAc: 16, effectiveAc: 16, damageApplied: undefined, ...overrides };
}

function makeShieldDeps({ lastAttack = spellAttackOnArcanist(), round = 1, store = {} } = {}) {
  const state = { ...store };
  const logs = [];
  const campaignWrites = [];
  return {
    state,
    logs,
    campaignWrites,
    deps: {
      findLastAttack: vi.fn(async () => lastAttack),
      getCombatContext: vi.fn(async () => ({ round })),
      getRuntimeValue: vi.fn((key, prop) => state[`${key}.${prop}`] ?? null),
      setRuntimeValue: vi.fn(async (key, prop, value) => {
        if (key === 'campaign' && prop === 'lastAttack') campaignWrites.push(value);
        state[`${key}.${prop}`] = value;
      }),
      addEntry: vi.fn(async (c, e) => { logs.push(e); }),
    },
  };
}

describe('MA-1170/MA-1242 Shield disk locks (#387 BY-name) + registry arming', () => {
  it.each([
    ['MA-1170 mind-flayer-arcanist', SHIELD_ACTION],
    ['MA-1242 noble-prodigy (Arcanist block verbatim)', NP_SHIELD_ACTION],
  ])('%s — reactions[0] carries the automation + At Will 999 sentinel and arms the Shield chip (MA-1140 shape, acBonus 5)', (_label, action) => {
    expect(action.name).toBe('Shield');
    expect(action.usage).toBe('At Will');
    expect(action.uses).toBe(999);
    expect(action.maxUses).toBe(999);
    expect(action.automation).toEqual({ type: 'reaction', trigger: 'targeted_by_spell', effect: 'shield', acBonus: 5 });
    expect(getGatedMonsterReaction(action)).toMatchObject({ effect: 'shield', trigger: 'targeted_by_spell', label: 'Shield', icon: 'fa-shield' });
  });
});

describe('MA-1170 shieldIdentityRefusal/shieldGate — spell-origin trigger (distinct effect)', () => {
  it('identity refusal truth table (every distinct branch) + gate accepts both spell faces with the At Will limit', () => {
    const refusals = [
      ['no lastAttack → trigger', null, 'trigger'],
      ['wrong target → trigger', spellAttackOnArcanist({ targetName: 'Bandit Captain 1' }), 'trigger'],
      ['plain weapon attack → spell', spellAttackOnArcanist({ rollType: 'attack', attackType: undefined, weaponType: 'melee' }), 'spell'],
      ['damage committed → resolved', spellAttackOnArcanist({ damageApplied: true }), 'resolved'],
      ['already reacted → reacted', spellAttackOnArcanist({ shieldResolved: true }), 'reacted'],
      ['self-origin → attacker', spellAttackOnArcanist({ attackerName: ARCANIST }), 'attacker'],
      ['null attacker → attacker', spellAttackOnArcanist({ attackerName: null }), 'attacker'],
    ];
    for (const [label, lastAttack, reason] of refusals) {
      expect(shieldIdentityRefusal(lastAttack, ARCANIST), label).toBe(reason);
    }
    const ok = shieldGate({ lastAttack: spellAttackOnArcanist(), monsterName: ARCANIST, currentRound: 2, storedUses: {}, usedRound: 0, action: SHIELD_ACTION });
    expect(ok.ok).toBe(true);
    expect(ok.limit).toBe(999);
    expect(ok.acBonus).toBe(5);
    expect(ok.attackerName).toBe(CASTER);
    // The spell-save face is a RAW trigger too — the OR clause must admit it
    // through the gate (the clause itself is pinned in gated-reaction.test.js:207).
    const saveLeg = shieldGate({ lastAttack: spellAttackOnArcanist({ rollType: 'spell-save', attackType: undefined, saveType: 'DEX', saveDc: 15 }), monsterName: ARCANIST, currentRound: 2, storedUses: {}, usedRound: 0, action: SHIELD_ACTION });
    expect(saveLeg.ok, 'spell-save twin accepts').toBe(true);
  });

  // fixpass#1174 S107 — the corrupt-round data hole refuses LOUD at the gate
  // (#1170 S106 round-latch family, Shield face). The retired `|| 0` tail
  // laundered NaN → 0: `round > 0` FALSE → the round-latch gate SKIPPED
  // (fail-open) and the raw corrupt round rode the latch (permanent fail-open).
  // Census: the sole producer (dispatcher `Number(cs?.round ?? 1)`) never hands
  // a non-finite round on a healthy face — corrupt-only. ONE face pins the
  // Shield message + console label; the NaN/'abc'/undefined family shape is
  // owned by gated-reaction.test.js:778 (all coerce to the same
  // !Number.isFinite branch here). Mutant: restore `|| 0` → the corrupt row
  // proceeds (ok:true) → every assertion reddens.
  it('corrupt currentRound (NaN) — round_corrupt refusal + loud console.error', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const g = shieldGate({ lastAttack: spellAttackOnArcanist(), monsterName: ARCANIST, currentRound: NaN, storedUses: {}, usedRound: 0, action: SHIELD_ACTION });
      expect(g.ok).toBe(false);
      expect(g.reason).toBe('round_corrupt');
      expect(g.message).toBe('Shield: the combat round is unreadable — nothing rolled, nothing spent.');
      expect(errSpy).toHaveBeenCalledTimes(1);
      expect(errSpy).toHaveBeenCalledWith(
        '[MA-1170] Shield — corrupt combat round (non-finite currentRound); refusing the press, zero writes (never launder):',
        { monsterName: ARCANIST, currentRound: NaN },
      );
    } finally {
      errSpy.mockRestore();
    }
  });
});

describe('MA-1170 resolveMonsterGatedReaction — Shield', () => {
  it('press e2e: merges one-shot shield buff acBonus 5 onto pending activeBuffs, spends MONSTER_REACTION_USES 999→998, latches round, stamps lastAttack (attack identity preserved), AC 16 → 21 logged', async () => {
    const { state, logs, campaignWrites, deps } = makeShieldDeps({
      round: 3,
      store: { [`${ARCANIST}.activeBuffs`]: [{ effect: 'haste', source: 'Other' }] },
    });
    const result = await resolveMonsterGatedReaction({ action: SHIELD_ACTION, monsterName: ARCANIST, campaignName: CAMPAIGN, deps });
    expect(result.ok).toBe(true);
    expect(result.acBonus).toBe(5);
    expect(result.newAc).toBe(21);
    expect(result.remaining).toBe(998);
    const buffs = state[`${ARCANIST}.activeBuffs`];
    expect(buffs).toHaveLength(2);
    expect(buffs[0].effect).toBe('haste');
    expect(buffs.some(b => b.effect === 'shield' && b.acBonus === 5 && b.oneShot === true)).toBe(true);
    expect(state[`${ARCANIST}._shield_usedRound`]).toBe(3);
    expect(state[`${ARCANIST}.${MONSTER_REACTION_USES_KEY}`]).toEqual({ shield: 1 });
    // The stamp SPREADS the triggering attack — the re-click re-resolution needs
    // the attack identity to survive the shield stamp, not just the shield fields.
    expect(campaignWrites[0]).toMatchObject({ attackerName: CASTER, targetName: ARCANIST, shieldResolved: true, shieldedBy: ARCANIST, shieldAcBonus: 5 });
    const spend = logs.find(l => l.type === 'ability_use');
    expect(spend.abilityName).toBe('Shield');
    expect(spend.description).toMatch(/AC 16 → 21/);
    expect(spend.description).toMatch(/At Will/);
  });

  it('refusals log shield_refused with the gate reason, zero writes (trigger / spell / round / reacted / corrupt acBonus row)', async () => {
    const corruptAction = { name: 'Shield', description: 'Corrupt shield row (S114 census pin).', usage: 'At Will', uses: 999, maxUses: 999, automation: { type: 'reaction', trigger: 'targeted_by_spell', effect: 'shield' } };
    const scenarios = [
      ['trigger', { lastAttack: null }, /trigger/],
      ['spell', { lastAttack: spellAttackOnArcanist({ rollType: 'attack', attackType: undefined, weaponType: 'ranged' }) }, /spell/],
      ['round', { lastAttack: spellAttackOnArcanist(), store: { [`${ARCANIST}._shield_usedRound`]: 3, [`${ARCANIST}.${MONSTER_REACTION_USES_KEY}`]: { shield: 1 } }, round: 3 }, /round/],
      ['reacted', { lastAttack: spellAttackOnArcanist({ shieldResolved: true, shieldedBy: ARCANIST }), store: { [`${ARCANIST}._shield_usedRound`]: 3, [`${ARCANIST}.${MONSTER_REACTION_USES_KEY}`]: { shield: 1 } }, round: 4 }, /reacted/],
      // S114: a corrupt row (no acBonus) rides the lane's own `!gate.ok` refusal
      // transport — the resolver must NOT launder the missing bonus before the
      // gate (a resolver-side `|| 5` would make this row ok:true).
      ['acBonus_corrupt', { lastAttack: spellAttackOnArcanist(), action: corruptAction }, /acBonus_corrupt/],
    ];
    // The corrupt-row scenario logs loudly at the gate (the exact call is pinned
    // in the acBonus_corrupt gate test below); the spy just silences it here.
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      for (const [reason, opts, descRe] of scenarios) {
        const { logs, deps } = makeShieldDeps(opts);
        const result = await resolveMonsterGatedReaction({ action: opts.action || SHIELD_ACTION, monsterName: ARCANIST, campaignName: CAMPAIGN, deps });
        expect(result.ok, reason).toBe(false);
        expect(logs, reason).toHaveLength(1);
        expect(logs[0].automationType, reason).toBe('shield_refused');
        expect(logs[0].description, reason).toMatch(descRe);
        expect(deps.setRuntimeValue, reason).not.toHaveBeenCalled();
      }
    } finally {
      errSpy.mockRestore();
    }
  });
});

// fixpass#1184 S114 — the non-zero default-tails census: the shield acBonus
// `|| 5` fabrication tail ("default 5 matches the spell") is RETIRED. All 3
// shield disk rows (Mind Flayer Arcanist / Noble Prodigy / Quaggoth Thonot)
// author automation.acBonus 5 (pinned above), so an absent/corrupt face is
// CORRUPT-ONLY — a book-true literal is still a fabrication (the Death Ward
// lesson, #1168). The two rows are the gate's two disjuncts (!Number.isFinite /
// === 0 — a +0 Shield arms nothing). The gate refuses LOUD with zero writes (the
// #1174 round_corrupt shape); the resolver's refusal transport for the corrupt
// face rides the shield_refused table above. Mutant: restore `|| 5` → the
// corrupt rows PROCEED (ok:true, +5 buff stamped) → every assertion reddens.
describe('S114 corrupt-row tails (shield acBonus)', () => {
  const corruptRows = [
    ['missing', {}],
    ['zero', { acBonus: 0 }],
  ];

  it.each(corruptRows)('shieldGate — corrupt automation.acBonus (%s) refuses acBonus_corrupt + loud console.error', (_label, auto) => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const g = shieldGate({ lastAttack: spellAttackOnArcanist(), monsterName: ARCANIST, currentRound: 1, storedUses: {}, usedRound: 0, action: { name: 'Shield', automation: { type: 'reaction', trigger: 'targeted_by_spell', effect: 'shield', ...auto } } });
      expect(g.ok).toBe(false);
      expect(g.reason).toBe('acBonus_corrupt');
      expect(g.message).toBe('Shield: the row\'s AC bonus is unreadable — nothing armed, nothing spent.');
      expect(errSpy).toHaveBeenCalledTimes(1);
      expect(errSpy).toHaveBeenCalledWith(
        '[MA-1170] Shield — corrupt automation.acBonus (missing/non-finite/zero); refusing the press, zero writes (never launder):',
        { monsterName: ARCANIST, acBonus: auto.acBonus },
      );
    } finally {
      errSpy.mockRestore();
    }
  });
});
