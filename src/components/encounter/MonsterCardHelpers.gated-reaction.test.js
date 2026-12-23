// @maintained-by-ai 2026-11-28
// Gated monster reaction COMPUTATION owner (MA-0006 feather_fall archetype, MA-0013
// counterspell, MA-0341 parry gate + MA-0681 elemental_absorption): trigger identity,
// actor, round latch (initiative seam, never a wall-clock timer), uses arithmetic,
// spend/refusal logs. Chip press + card rendering are component lane
// MonsterAction.gated-reaction.test.jsx — computation only here. This file is the
// shared-seam owner the sibling counterspell lanes (ma0300/ma0305/ma0314/ma1120) and
// usage.test.js delegate to: uses arithmetic + plain-row null-negative (MA-0006
// registry block), limit-999 admit (MA-0341 parryGate block), CLA-322 check
// arithmetic (MA-0013 pure-check block), auto/check press ladder + zero-spend
// refusals (MA-0013 resolve block), and the usage-less-row fabricated-1/Day seam
// (end-of-file block). Standing rec #417/#500: ONE getGatedMonsterReaction(plainRow)
// →null leg file-wide; parry DATA twins folded into one it.each locking each
// monster's authored acBonus end-to-end. 2026-11-28 sweep: data locks upgraded to
// disk-faithful verbatim full-row toEqual; isSpellOriginLastAttack table completed
// with one mutation-distinguishable row per OR clause (spell-attack, spell-save,
// saveType+saveDc pair + lone-saveType negative); parry identity table splits the
// resolved-clause OR into its two stamps (damageApplied / actualDamage) and drops
// the attackType-spell row (clause now pinned in the isSpellOrigin owner table —
// the damageSchool row keeps the parry spell-guard itself pinned here); MA-0006 gate
// table adds the nested attackEvent.trigger admit (lastAttackTrigger fallback);
// absorption lane purges the dead tempHp getRuntimeValue branch (mock-bisect: the
// resolver never reads tempHp through the store) and pins the full
// replace-if-larger delegation (name, amount, campaign) with the service-returned
// standing buffer surfaced in result + spend log.
import { describe, it, expect, vi } from 'vitest';
import {
  getGatedMonsterReaction,
  monsterReactionUsesRemaining,
  monsterReactionGate,
  resolveMonsterGatedReaction,
  MONSTER_REACTION_USES_KEY,
  isSpellOriginLastAttack,
  resolveCounterspellCheck,
  counterspellGate,
  parryGate,
  parryIdentityRefusal,
  elementalAbsorptionGate,
  elementalAbsorptionIdentityRefusal,
  elementalAbsorptionMatchedType,
  resolveMonsterElementalAbsorption,
} from './MonsterCardHelpers.js';
import monsters from '../../../public/data/monsters.json';

const FEATHER_FALL_ACTION = {
  name: 'Feather Fall (1/Day)',
  description: 'The aarakocra casts <strong>Feather Fall</strong> in response to that spell\'s trigger, using the same spellcasting ability as Spellcasting.',
  usage: '1/Day',
  uses: 1,
  maxUses: 1,
  automation: { type: 'reaction', trigger: 'falling', effect: 'feather_fall' },
};

const MONSTER = 'Aarakocra Aeromancer 1';
const CAMPAIGN = 'test-campaign';

function fallingAttack(overrides = {}) {
  return { trigger: 'falling', attackerName: MONSTER, targetName: MONSTER, ...overrides };
}

function makeDeps({ lastAttack = null, round = 1, store = {} } = {}) {
  const state = { ...store };
  const logs = [];
  return {
    state,
    logs,
    deps: {
      findLastAttack: vi.fn(async () => lastAttack),
      getCombatContext: vi.fn(async () => ({ round })),
      getRuntimeValue: vi.fn((key, prop) => state[`${key}.${prop}`] ?? null),
      setRuntimeValue: vi.fn(async (key, prop, value) => { state[`${key}.${prop}`] = value; }),
      addEntry: vi.fn(async (campaign, entry) => { logs.push(entry); }),
    },
  };
}

describe('MA-0006 gated monster reaction registry', () => {
  it('feather_fall row arms, plain rows inert; uses arithmetic fresh/spent/plain', () => {
    expect(getGatedMonsterReaction(FEATHER_FALL_ACTION)?.effect).toBe('feather_fall');
    // #417: the ONLY getGatedMonsterReaction(plainRow)→null leg file-wide
    // (old MA-0341 Scimitar and MA-0681 Scimitar duplicates deleted per #500).
    expect(getGatedMonsterReaction({ name: 'Mace', description: 'Hit: 1d6+2 bludgeoning.' })).toBeNull();
    expect(monsterReactionUsesRemaining(FEATHER_FALL_ACTION, {})).toBe(1);
    expect(monsterReactionUsesRemaining(FEATHER_FALL_ACTION, { feather_fall: 1 })).toBe(0);
    expect(monsterReactionUsesRemaining({ name: 'Plain' }, {})).toBeNull();
  });

  it('monsters.json aarakocra-aeromancer reactions[0] is disk-verbatim for the armed fixture', () => {
    expect(monsters.find(m => m.index === 'aarakocra-aeromancer').reactions[0]).toEqual(FEATHER_FALL_ACTION);
  });
});

describe('MA-0006 monsterReactionGate truth table', () => {
  const def = getGatedMonsterReaction(FEATHER_FALL_ACTION);

  it('refuses trigger/trigger/actor/round/uses; admits fresh falling trigger incl. nested attackEvent', () => {
    const rows = [
      ['trigger: no lastAttack', null, 1, {}, 0, 'trigger'],
      ['trigger: non-falling lastAttack (CLA-315)', { trigger: 'hit', attackerName: 'Thug 1', targetName: MONSTER }, 1, {}, 0, 'trigger'],
      ['actor: another monster is falling', fallingAttack({ attackerName: 'Other 1', targetName: 'Other 1' }), 1, {}, 0, 'actor'],
      ['round: second use same round (latch)', fallingAttack(), 3, {}, 3, 'round'],
      ['uses: 1/Day exhausted fresh round', fallingAttack(), 2, { feather_fall: 1 }, 1, 'uses'],
    ];
    for (const [label, lastAttack, round, uses, usedRound, reason] of rows) {
      const gate = monsterReactionGate({ def, action: FEATHER_FALL_ACTION, monsterName: MONSTER, lastAttack, currentRound: round, storedUses: uses, usedRound });
      expect(gate.ok, label).toBe(false);
      expect(gate.reason, label).toBe(reason);
    }
    const ok = monsterReactionGate({ def, action: FEATHER_FALL_ACTION, monsterName: MONSTER, lastAttack: fallingAttack(), currentRound: 1, storedUses: {}, usedRound: 0 });
    expect(ok.ok).toBe(true);
    expect(ok.limit).toBe(1);
    // lastAttackTrigger fallback: the falling stamp can ride inside
    // attackEvent.trigger instead of the top-level field.
    const nested = monsterReactionGate({ def, action: FEATHER_FALL_ACTION, monsterName: MONSTER, lastAttack: { attackEvent: { trigger: 'falling' }, attackerName: MONSTER, targetName: MONSTER }, currentRound: 1, storedUses: {}, usedRound: 0 });
    expect(nested.ok).toBe(true);
  });
});

describe('MA-0006 resolveMonsterGatedReaction spend + refusal logging', () => {
  it('refusals log feather_fall_refused with zero spend (no event / round latch / 1/Day)', async () => {
    const scenarios = [
      ['no falling event', {}, undefined, undefined],
      ['same-round second click (round latch)', { lastAttack: fallingAttack(), round: 4, store: { [`${MONSTER}._feather_fall_usedRound`]: 4, [`${MONSTER}.${MONSTER_REACTION_USES_KEY}`]: { feather_fall: 1 } } }, { feather_fall: 1 }, undefined],
      ['fresh round at spent uses refuses 1/Day (no phantom spend)', { lastAttack: fallingAttack(), round: 7, store: { [`${MONSTER}._feather_fall_usedRound`]: 4, [`${MONSTER}.${MONSTER_REACTION_USES_KEY}`]: { feather_fall: 1 } } }, { feather_fall: 1 }, /1\/Day/],
    ];
    for (const [label, opts, expectedUses, descRe] of scenarios) {
      const { state, logs, deps } = makeDeps(opts);
      const result = await resolveMonsterGatedReaction({ action: FEATHER_FALL_ACTION, monsterName: MONSTER, campaignName: CAMPAIGN, deps });
      expect(result.ok, label).toBe(false);
      expect(logs, label).toHaveLength(1);
      expect(logs[0].automationType, label).toBe('feather_fall_refused');
      if (descRe) expect(logs[0].description, label).toMatch(descRe);
      expect(deps.setRuntimeValue, label).not.toHaveBeenCalled();
      expect(state[`${MONSTER}.${MONSTER_REACTION_USES_KEY}`], label).toEqual(expectedUses);
    }
  });

  it('success: round latch + 1/Day spend written, ability_use log names Feather Fall', async () => {
    const { state, logs, deps } = makeDeps({ lastAttack: fallingAttack(), round: 4 });
    const result = await resolveMonsterGatedReaction({ action: FEATHER_FALL_ACTION, monsterName: MONSTER, campaignName: CAMPAIGN, deps });
    expect(result.ok).toBe(true);
    expect(state[`${MONSTER}._feather_fall_usedRound`]).toBe(4);
    expect(state[`${MONSTER}.${MONSTER_REACTION_USES_KEY}`]).toEqual({ feather_fall: 1 });
    const spend = logs.find(l => l.type === 'ability_use');
    expect(spend).toBeTruthy();
    expect(spend.abilityName).toBe('Feather Fall');
    expect(spend.description).toMatch(/GM-enforced for monsters/);
    expect(spend.description).toMatch(/0 left today/);
  });
});

// MA-0013: Aberrant Cultist Counterspell (2/Day). Reactive gate on a
// spell-origin campaign lastAttack by a PC attacker; RAW level ≤3 auto,
// ≥4 d20+WIS(+4) vs DC 10+level (SRD 5.1 boundary — #1207; CLA-322 check
// arithmetic); 2/Day spend; refusals log counterspell_refused zero-spend;
// the triggering cast is stamped counterspellResolved so the same cast
// can't be double-countered.
const COUNTERSPELL_ACTION = monsters.find(m => m.index === 'aberrant-cultist').reactions[0];
const CULTIST = 'Aberrant Cultist 1';
const PC = 'DivinationWizard';

function pcSpellAttack(overrides = {}) {
  return { attackerName: PC, targetName: CULTIST, attackName: 'Fire Bolt', rollType: 'attack', damageSchool: 'Evocation', isCantrip: true, ...overrides };
}

function csWithPC(round = 1) {
  return { round, creatures: [{ name: PC, type: 'player' }, { name: CULTIST, type: 'npc' }] };
}

function makeCounterDeps({ lastAttack = pcSpellAttack(), round = 1, store = {}, d20 = 1 } = {}) {
  const state = { ...store };
  const logs = [];
  const campaignWrites = [];
  return {
    state,
    logs,
    campaignWrites,
    deps: {
      findLastAttack: vi.fn(async () => lastAttack),
      getCombatContext: vi.fn(async () => csWithPC(round)),
      getRuntimeValue: vi.fn((key, prop) => state[`${key}.${prop}`] ?? null),
      setRuntimeValue: vi.fn(async (key, prop, value) => {
        if (key === 'campaign' && prop === 'lastAttack') campaignWrites.push(value);
        state[`${key}.${prop}`] = value;
      }),
      addEntry: vi.fn(async (c, e) => { logs.push(e); }),
      rollD20: vi.fn(() => d20),
      spellAbilityMod: 4,
      resolveSpellLevel: vi.fn(async la => Number(la?.spellLevel ?? 0)),
    },
  };
}

describe('MA-0013 Counterspell registry + pure check', () => {
  it('monsters.json aberrant-cultist reactions[0] disk-verbatim, arms the gate', () => {
    expect(COUNTERSPELL_ACTION).toEqual({
      name: 'Counterspell (2/Day)',
      description: "The cultist casts <em>Counterspell</em> in response to that spell's trigger, using the same spellcasting ability as Spellcasting.",
      usage: '2/Day',
      uses: 2,
      maxUses: 2,
      automation: { type: 'reaction', trigger: 'enemy_spell_cast', effect: 'counterspell' },
    });
    expect(getGatedMonsterReaction(COUNTERSPELL_ACTION)?.effect).toBe('counterspell');
  });

  it('isSpellOriginLastAttack: one admit row per OR clause, null/weapon/lone-saveType false', () => {
    const rows = [
      [null, false],
      [{ rollType: 'spell-attack' }, true],
      [{ rollType: 'spell-save' }, true],
      [{ attackType: 'spell' }, true],
      [{ rollType: 'save', isSpellDamage: true }, true],
      [pcSpellAttack(), true],
      [{ saveType: 'wis', saveDc: 15 }, true],
      [{ saveType: 'wis' }, false],
      [{ attackerName: PC, attackName: 'Mace', weaponType: 'melee' }, false],
    ];
    for (const [la, expected] of rows) {
      expect(isSpellOriginLastAttack(la), JSON.stringify(la)).toBe(expected);
    }
  });

  it('resolveCounterspellCheck: ≤3 auto-counters no roll; ≥4 d20+WIS vs DC 10+level (SRD 5.1, #1207)', () => {
    const auto = resolveCounterspellCheck({ spellLevel: 0, abilityMod: 4, rollD20: () => 1 });
    expect(auto).toMatchObject({ auto: true, countered: true, spellLevel: 0 });
    const auto2 = resolveCounterspellCheck({ spellLevel: 2, abilityMod: 0, rollD20: () => 1 });
    expect(auto2.auto).toBe(true);
    expect(auto2.countered).toBe(true);
    // #1207 boundary falsifier BOTH directions: a 3rd-level spell is "3rd
    // level or lower" → AUTO, never rolls (the retired <3/≥3 split checked
    // one level early); a 4th-level spell still checks (no overshoot).
    const rollSpy = vi.fn(() => 1);
    const auto3 = resolveCounterspellCheck({ spellLevel: 3, abilityMod: 4, rollD20: rollSpy });
    expect(auto3).toMatchObject({ auto: true, countered: true, spellLevel: 3 });
    expect(rollSpy).not.toHaveBeenCalled();
    const hit = resolveCounterspellCheck({ spellLevel: 4, abilityMod: 4, rollD20: () => 10 });
    expect(hit).toMatchObject({ auto: false, total: 14, targetDC: 14, countered: true });
    const miss = resolveCounterspellCheck({ spellLevel: 4, abilityMod: 4, rollD20: () => 9 });
    expect(miss).toMatchObject({ total: 13, targetDC: 14, countered: false });
  });

  // Class A #1209 (S184): the retired `Number(spellLevel) || 0` launders a
  // corrupt level to 0 = cantrip = AUTO-counter (the #1174 round-latch shape on
  // the level face). Direct RAW calls with explicit corrupt values — no helper
  // default launders the face before the guard (the S49/#1166[a]
  // fixture-launder discipline #1174 recorded). Mutant: restore `|| 0` → every
  // corrupt row auto-counters ({auto:true,countered:true}) → reddens here.
  it.each([
    ['undefined (missing)', undefined],
    ['null', null],
    ['NaN', NaN],
    ['non-numeric string', 'Fireball'],
    ['numeric string', '3'],
    ['non-integer', 2.5],
    ['negative', -1],
    ['Infinity', Infinity],
  ])('resolveCounterspellCheck — corrupt spell level (%s) refuses level_corrupt, never rolls, loud console.error', (_label, spellLevel) => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const rollSpy = vi.fn(() => 1);
      const outcome = resolveCounterspellCheck({ spellLevel, abilityMod: 4, rollD20: rollSpy });
      expect(outcome.ok).toBe(false);
      expect(outcome.reason).toBe('level_corrupt');
      expect(outcome.message).toBe('Counterspell: the triggering spell\'s level is unreadable — nothing rolled, nothing spent.');
      expect(outcome.auto).toBeUndefined();
      expect(outcome.countered).toBeUndefined();
      expect(rollSpy).not.toHaveBeenCalled();
      expect(errSpy).toHaveBeenCalledTimes(1);
      expect(errSpy).toHaveBeenCalledWith(
        '[MA-0013] Counterspell — corrupt spell level (not a non-negative integer); refusing the counter, zero writes (never launder):',
        { spellLevel },
      );
    } finally {
      errSpy.mockRestore();
    }
  });

  it('counterspellGate refuses a spell-origin cast whose attacker is not a PC (monster casts never arm)', () => {
    // The attackerIsPC conjunct is its own branch: dropping it would arm this
    // row even though isSpellOriginLastAttack is true. The Mace non-spell leg
    // lives in the resolve-level refusals below.
    const g = counterspellGate({ lastAttack: pcSpellAttack({ attackerName: 'Thug 1' }), attackerIsPC: false, monsterName: CULTIST, currentRound: 1, storedUses: {}, usedRound: 0, action: COUNTERSPELL_ACTION });
    expect(g.ok).toBe(false);
    expect(g.reason).toBe('trigger');
  });
});

describe('MA-0013 resolveMonsterGatedReaction — Counterspell', () => {
  it('auto (≤3) and check (≥4) outcomes: countered/not-countered, spent, stamped, logged', async () => {
    const auto = makeCounterDeps({ lastAttack: pcSpellAttack({ spellLevel: 0 }) });
    const autoResult = await resolveMonsterGatedReaction({ action: COUNTERSPELL_ACTION, monsterName: CULTIST, campaignName: CAMPAIGN, deps: auto.deps });
    expect(autoResult.ok).toBe(true);
    expect(autoResult.countered).toBe(true);
    expect(auto.state[`${CULTIST}.${MONSTER_REACTION_USES_KEY}`]).toEqual({ counterspell: 1 });
    const autoSpend = auto.logs.find(l => l.type === 'ability_use');
    expect(autoSpend.abilityName).toBe('Counterspell');
    expect(autoSpend.description).toMatch(/Fire Bolt/);
    expect(autoSpend.description).toMatch(/auto-countered/);
    expect(autoSpend.description).toMatch(/1 left today/);
    expect(auto.campaignWrites[0]).toMatchObject({ counterspellResolved: true, counteredBy: CULTIST, counteredSpell: 'Fire Bolt' });
    expect(auto.deps.rollD20).not.toHaveBeenCalled();

    // #1207 resolver-level falsifier: a 3rd-level cast is "3rd level or
    // lower" → auto at the resolver too (the retired <3/≥3 split rolled a
    // check here), stamped counterspellCheckFailed:false.
    const auto3 = makeCounterDeps({ lastAttack: pcSpellAttack({ spellLevel: 3, isCantrip: false }) });
    const auto3Result = await resolveMonsterGatedReaction({ action: COUNTERSPELL_ACTION, monsterName: CULTIST, campaignName: CAMPAIGN, deps: auto3.deps });
    expect(auto3Result.ok).toBe(true);
    expect(auto3Result.countered).toBe(true);
    expect(auto3.deps.rollD20).not.toHaveBeenCalled();
    expect(auto3.logs.find(l => l.type === 'ability_use').description).toMatch(/auto-countered/);
    expect(auto3.campaignWrites[0]).toMatchObject({ counterspellResolved: true, counterspellCheckFailed: false });

    const failed = makeCounterDeps({ lastAttack: pcSpellAttack({ spellLevel: 4, isCantrip: false }), d20: 1 });
    const failedResult = await resolveMonsterGatedReaction({ action: COUNTERSPELL_ACTION, monsterName: CULTIST, campaignName: CAMPAIGN, deps: failed.deps });
    expect(failedResult.ok).toBe(true);
    expect(failedResult.countered).toBe(false);
    expect(failed.state[`${CULTIST}.${MONSTER_REACTION_USES_KEY}`]).toEqual({ counterspell: 1 });
    const failedSpend = failed.logs.find(l => l.abilityName === 'Counterspell');
    expect(failedSpend.description).toMatch(/d20 \(1\) \+ 4 = 5 vs DC 14/);
    expect(failedSpend.description).toMatch(/failed — spell resolves/);
    expect(failed.campaignWrites[0]).toMatchObject({ counterspellResolved: true, counterspellCheckFailed: true });
  });

  it('refusals log counterspell_refused zero-spend (resolved cast / no spell / 2/Day)', async () => {
    const scenarios = [
      ['second click on the SAME resolved cast', { lastAttack: pcSpellAttack({ spellLevel: 0, counterspellResolved: true }), store: { [`${CULTIST}._counterspell_usedRound`]: 1, [`${CULTIST}.${MONSTER_REACTION_USES_KEY}`]: { counterspell: 1 } } }, { counterspell: 1 }, /already resolved against/],
      ['no spell lastAttack (trigger)', { lastAttack: { attackerName: PC, attackName: 'Mace', weaponType: 'melee' } }, undefined, /trigger/],
      ['2/Day exhaustion on a fresh PC spell', { lastAttack: pcSpellAttack({ spellLevel: 0 }), round: 5, store: { [`${CULTIST}._counterspell_usedRound`]: 2, [`${CULTIST}.${MONSTER_REACTION_USES_KEY}`]: { counterspell: 2 } } }, { counterspell: 2 }, /2\/Day/],
    ];
    for (const [label, opts, expectedUses, descRe] of scenarios) {
      const { state, logs, deps } = makeCounterDeps(opts);
      const result = await resolveMonsterGatedReaction({ action: COUNTERSPELL_ACTION, monsterName: CULTIST, campaignName: CAMPAIGN, deps });
      expect(result.ok, label).toBe(false);
      expect(logs[0].automationType, label).toBe('counterspell_refused');
      expect(logs[0].description, label).toMatch(descRe);
      expect(state[`${CULTIST}.${MONSTER_REACTION_USES_KEY}`], label).toEqual(expectedUses);
      expect(deps.setRuntimeValue, label).not.toHaveBeenCalled();
    }
  });

  // Class A #1209 (S184): a corrupt stamped level launders to NaN at the
  // resolver's resolveSpellLevel (Number('Fireball') → NaN — `??` never catches
  // NaN); the guard refuses BEFORE any write: zero latch, zero spend, zero
  // stamp, no roll, one counterspell_refused audit row (the lane's refusal
  // transport, identical row shape to the gate refusals above).
  it('corrupt stamped spell level refuses before any write — zero spend, no roll, counterspell_refused row', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const { state, logs, campaignWrites, deps } = makeCounterDeps({ lastAttack: pcSpellAttack({ spellLevel: 'Fireball', isCantrip: false }) });
      const result = await resolveMonsterGatedReaction({ action: COUNTERSPELL_ACTION, monsterName: CULTIST, campaignName: CAMPAIGN, deps });
      expect(result.ok).toBe(false);
      expect(result.message).toMatch(/level is unreadable/);
      expect(deps.rollD20).not.toHaveBeenCalled();
      expect(deps.setRuntimeValue).not.toHaveBeenCalled();
      expect(campaignWrites).toEqual([]);
      expect(state[`${CULTIST}.${MONSTER_REACTION_USES_KEY}`]).toBeUndefined();
      expect(state[`${CULTIST}._counterspell_usedRound`]).toBeUndefined();
      expect(logs).toHaveLength(1);
      expect(logs[0]).toMatchObject({ type: 'automation', automationType: 'counterspell_refused', name: 'Counterspell', characterName: CULTIST });
      expect(logs[0].description).toMatch(/level_corrupt/);
      expect(errSpy).toHaveBeenCalledTimes(1);
    } finally {
      errSpy.mockRestore();
    }
  });
});

// MA-0341: Bandit Captain Parry — gated melee-defense reaction. RAW trigger:
// hit by a melee attack roll while wielding a weapon (equip GM-enforced);
// response +2 AC vs THAT attack. Gate keys off campaign lastAttack identity
// (melee weaponType, this monster as target, hit:true, damage NOT applied,
// not already parried) + 1/round latch. At Will sentinel (uses:999) — press
// stamps an activeBuffs +2 AC entry (never spends MONSTER_REACTION_USES) and
// marks the lastAttack parryResolved; refusals log parry_refused zero-write.
const PARRY_ACTION = monsters.find(m => m.index === 'bandit-captain').reactions[0];
const CAPTAIN = 'Bandit Captain 1';
const SLASHER = 'ElderPaladin';

function meleeHitOnCaptain(overrides = {}) {
  return { attackerName: SLASHER, targetName: CAPTAIN, attackName: 'Longsword', rollType: 'attack', weaponType: 'melee', hit: true, d20: 17, bonus: 5, total: 22, targetAc: 15, effectiveAc: 15, damageApplied: undefined, ...overrides };
}

function csWithCaptain(round = 1) {
  return { round, creatures: [{ name: SLASHER, type: 'player' }, { name: CAPTAIN, type: 'npc' }] };
}

function makeParryDeps({ lastAttack = meleeHitOnCaptain(), round = 1, store = {} } = {}) {
  const state = { ...store };
  const logs = [];
  const campaignWrites = [];
  return {
    state,
    logs,
    campaignWrites,
    deps: {
      findLastAttack: vi.fn(async () => lastAttack),
      getCombatContext: vi.fn(async () => csWithCaptain(round)),
      getRuntimeValue: vi.fn((key, prop) => state[`${key}.${prop}`] ?? null),
      setRuntimeValue: vi.fn(async (key, prop, value) => {
        if (key === 'campaign' && prop === 'lastAttack') campaignWrites.push(value);
        state[`${key}.${prop}`] = value;
      }),
      addEntry: vi.fn(async (c, e) => { logs.push(e); }),
    },
  };
}

describe('MA-0341 Parry owner — registry + gate truth tables', () => {
  it('monsters.json bandit-captain reactions[0] disk-verbatim + At Will sentinel', () => {
    expect(PARRY_ACTION).toEqual({
      name: 'Parry',
      description: 'Trigger: The bandit is hit by a melee attack roll while holding a weapon. Response: The bandit adds 2 to its AC against that attack, possibly causing it to miss.',
      usage: 'At Will',
      uses: 999,
      maxUses: 999,
      automation: { type: 'reaction', trigger: 'melee_hit', effect: 'parry', acBonus: 2 },
    });
    expect(getGatedMonsterReaction(PARRY_ACTION)?.effect).toBe('parry');
  });

  it('parryIdentityRefusal RAW truth table (all distinct branches)', () => {
    const rows = [
      ['no lastAttack', null, 'trigger'],
      ['save roll, not an attack', { ...meleeHitOnCaptain(), rollType: 'save' }, 'trigger'],
      ['ranged weapon attack', { ...meleeHitOnCaptain(), weaponType: 'ranged' }, 'melee'],
      ['spell-origin with melee fallback (MA-0245 stamp guard)', { ...meleeHitOnCaptain(), damageSchool: 'Evocation', isCantrip: true }, 'spell'],
      ['wrong target', meleeHitOnCaptain({ targetName: 'Thug 1' }), 'trigger'],
      ['miss', meleeHitOnCaptain({ hit: false }), 'miss'],
      ['damageApplied stamp', meleeHitOnCaptain({ damageApplied: true }), 'resolved'],
      ['actualDamage stamp, no flag', meleeHitOnCaptain({ actualDamage: 8 }), 'resolved'],
      ['already parried', meleeHitOnCaptain({ parryResolved: true }), 'reacted'],
      ['self-inflicted attack', meleeHitOnCaptain({ attackerName: CAPTAIN }), 'attacker'],
      ['unresolved melee hit accepted', meleeHitOnCaptain(), null],
    ];
    for (const [label, lastAttack, expected] of rows) {
      expect(parryIdentityRefusal(lastAttack, CAPTAIN) ?? null, label).toBe(expected);
    }
  });

  it('parryGate: accepts unresolved melee hit (attacker, limit 999), 1/round latch re-arms next round', () => {
    const g = parryGate({ lastAttack: meleeHitOnCaptain(), monsterName: CAPTAIN, currentRound: 4, storedUses: {}, usedRound: 0, action: PARRY_ACTION });
    expect(g.ok).toBe(true);
    expect(g.attackerName).toBe(SLASHER);
    expect(g.limit).toBe(999);
    const same = parryGate({ lastAttack: meleeHitOnCaptain(), monsterName: CAPTAIN, currentRound: 4, storedUses: {}, usedRound: 4, action: PARRY_ACTION });
    expect(same.ok).toBe(false);
    expect(same.reason).toBe('round');
    const next = parryGate({ lastAttack: meleeHitOnCaptain(), monsterName: CAPTAIN, currentRound: 5, storedUses: {}, usedRound: 4, action: PARRY_ACTION });
    expect(next.ok).toBe(true);
  });
});

describe('MA-0341 resolveMonsterGatedReaction — Parry', () => {
  it('refusals log parry_refused zero-write (no melee hit / damage committed)', async () => {
    const scenarios = [
      ['no melee hit', { lastAttack: null }, undefined],
      ['damage already applied (resolved)', { lastAttack: meleeHitOnCaptain({ damageApplied: true, actualDamage: 8 }) }, /resolved/],
    ];
    for (const [label, opts, descRe] of scenarios) {
      const { state, logs, deps } = makeParryDeps(opts);
      const result = await resolveMonsterGatedReaction({ action: PARRY_ACTION, monsterName: CAPTAIN, campaignName: CAMPAIGN, deps });
      expect(result.ok, label).toBe(false);
      expect(logs, label).toHaveLength(1);
      expect(logs[0].automationType, label).toBe('parry_refused');
      if (descRe) expect(logs[0].description, label).toMatch(descRe);
      expect(deps.setRuntimeValue, label).not.toHaveBeenCalled();
      expect(state[`${CAPTAIN}.activeBuffs`], label).toBeUndefined();
      expect(state[`${CAPTAIN}.${MONSTER_REACTION_USES_KEY}`], label).toBeUndefined();
    }
  });

  it('success: activeBuffs +2 AC stamp + round latch + lastAttack parryResolved + ability_use log, At Will never spends MONSTER_REACTION_USES', async () => {
    const { state, logs, campaignWrites, deps } = makeParryDeps({ round: 6 });
    const result = await resolveMonsterGatedReaction({ action: PARRY_ACTION, monsterName: CAPTAIN, campaignName: CAMPAIGN, deps });
    expect(result.ok).toBe(true);
    expect(result.acBonus).toBe(2);
    expect(result.newAc).toBe(17);
    const buffs = state[`${CAPTAIN}.activeBuffs`];
    expect(Array.isArray(buffs)).toBe(true);
    expect(buffs.some(b => b.effect === 'parry' && b.acBonus === 2)).toBe(true);
    expect(state[`${CAPTAIN}._parry_usedRound`]).toBe(6);
    expect(campaignWrites[0]).toMatchObject({ parryResolved: true, parriedBy: CAPTAIN, parryAcBonus: 2 });
    expect(state[`${CAPTAIN}.${MONSTER_REACTION_USES_KEY}`]).toBeUndefined();
    const spend = logs.find(l => l.type === 'ability_use');
    expect(spend.abilityName).toBe('Parry');
    expect(spend.description).toMatch(/AC 15 → 17/);
    expect(spend.description).toMatch(/At Will/);
    expect(spend.description).toMatch(/GM-enforced/);
  });
});

// Parry DATA twins — routine re-authors of the MA-0341 byte-shape on disk
// (each reactions[0] was prose-only = gate-null inert; the fix authors the
// byte-shape with THAT monster's RAW acBonus — MUST be authored: since #1184
// a row without acBonus refuses at parryGate (acBonus_corrupt); no silent
// default exists). One folded it.each (standing rec): per
// monster locks automation byte-shape, prose acBonus, At Will sentinel, arms
// the gate, and runs resolve end-to-end so the stamped bonus and AC-flip log
// carry the authored value (never the silent default). Gate refusal/latch and
// identity branches are owned by the MA-0341 tables above — not re-pinned here.
const DEATH_KNIGHT_ACTION = monsters.find(m => m.index === 'death-knight').reactions[0];
const KNIGHT = 'Death Knight 1';
const ASPIRANT_ACTION = monsters.find(m => m.index === 'death-knight-aspirant').reactions[0];
const ASPIRANT = 'Death Knight Aspirant 1';
const DROW_ACTION = monsters.find(m => m.index === 'drow-elite-warrior').reactions[0];
const DROW = 'Drow Elite Warrior 1';
const ERINYES_ACTION = monsters.find(m => m.index === 'erinyes').reactions[0];
const ERINYES = 'Erinyes 1';
const GLADIATOR_ACTION = monsters.find(m => m.index === 'gladiator').reactions[0];
const GLADIATOR = 'Gladiator 1';
const WARLORD_ACTION = monsters.find(m => m.index === 'hobgoblin-warlord').reactions[0];
const WARLORD = 'Hobgoblin Warlord 1';
const KNIGHT_ACTION = monsters.find(m => m.index === 'knight').reactions[0];
const KNIGHT_1 = 'Knight 1';
const MARILITH_ACTION = monsters.find(m => m.index === 'marilith').reactions[0];
const MARILITH = 'Marilith 1';
const NIMBLEWRIGHT_ACTION = monsters.find(m => m.index === 'nimblewright').reactions[0];
const NIMBLEWRIGHT = 'Nimblewright 1';
const NOBLE_ACTION = monsters.find(m => m.index === 'noble').reactions[0];
const NOBLE = 'Noble 1';

it.each([
  // MA-0565: +6 vs the triggering melee hit — AC 20 → 26 flips the total-21 hit to miss.
  { ma: 'MA-0565', action: DEATH_KNIGHT_ACTION, monster: KNIGHT, acBonus: 6, newAc: 26, attacker: 'Bandit 1', weapon: 'Scimitar', d20: 12, bonus: 9, total: 21, targetAc: 20 },
  // MA-0573: AC 20 → 24 flips the total-21 hit to miss.
  { ma: 'MA-0573', action: ASPIRANT_ACTION, monster: ASPIRANT, acBonus: 4, newAc: 24, attacker: 'Bandit 1', weapon: 'Scimitar', d20: 12, bonus: 9, total: 21, targetAc: 20 },
  // MA-0643: AC 18 → 21 flips the 18-20 window hit to miss.
  { ma: 'MA-0643', action: DROW_ACTION, monster: DROW, acBonus: 3, newAc: 21, attacker: 'Gladiator 1', weapon: 'Spear', d20: 12, bonus: 7, total: 19, targetAc: 18 },
  // MA-0702: AC 18 → 22 flips the 18-21 window hit to miss.
  { ma: 'MA-0702', action: ERINYES_ACTION, monster: ERINYES, acBonus: 4, newAc: 22, attacker: 'Bandit 1', weapon: 'Scimitar', d20: 17, bonus: 3, total: 20, targetAc: 18 },
  // MA-0869: AC 16 → 19 flips the 16-18 window hit to miss.
  { ma: 'MA-0869', action: GLADIATOR_ACTION, monster: GLADIATOR, acBonus: 3, newAc: 19, attacker: 'Bandit 1', weapon: 'Scimitar', d20: 14, bonus: 3, total: 17, targetAc: 16 },
  // MA-0997: AC 20 → 23 flips the 20-22 window hit to miss (row prose "adds 3").
  { ma: 'MA-0997', action: WARLORD_ACTION, monster: WARLORD, acBonus: 3, newAc: 23, attacker: 'Bandit 1', weapon: 'Scimitar', d20: 17, bonus: 3, total: 20, targetAc: 20 },
  // MA-1048: AC 18 → 20 flips the 18-19 window hit to miss (do NOT copy the warlord's 3).
  { ma: 'MA-1048', action: KNIGHT_ACTION, monster: KNIGHT_1, acBonus: 2, newAc: 20, attacker: 'Bandit 1', weapon: 'Scimitar', d20: 15, bonus: 3, total: 18, targetAc: 18 },
  // MA-1140: AC 16 → 21 flips the 16-20 window hit to miss (row prose "adds 5").
  { ma: 'MA-1140', action: MARILITH_ACTION, monster: MARILITH, acBonus: 5, newAc: 21, attacker: 'Bandit 1', weapon: 'Scimitar', d20: 13, bonus: 3, total: 16, targetAc: 16 },
  // MA-1236: AC 18 → 20 flips the 18-19 window hit to miss.
  { ma: 'MA-1236', action: NIMBLEWRIGHT_ACTION, monster: NIMBLEWRIGHT, acBonus: 2, newAc: 20, attacker: 'Bandit Captain 1', weapon: 'Scimitar', d20: 15, bonus: 3, total: 18, targetAc: 18 },
  // MA-1238: AC 15 → 17 flips the 15-16 window hit to miss. Wielded-weapon clause stays GM-enforced advisory (§235).
  { ma: 'MA-1238', action: NOBLE_ACTION, monster: NOBLE, acBonus: 2, newAc: 17, attacker: 'Bandit 1', weapon: 'Scimitar', d20: 12, bonus: 3, total: 15, targetAc: 15 },
])('$ma $monster Parry acBonus $acBonus: data-lock, arms gate, resolve AC $targetAc → $newAc never spends', async ({ action, monster, acBonus, newAc, attacker, weapon, d20, bonus, total, targetAc }) => {
  expect(action.name).toBe('Parry');
  expect(action.description).toMatch(new RegExp(`adds ${acBonus} to its AC`));
  expect(action.automation).toEqual({ type: 'reaction', trigger: 'melee_hit', effect: 'parry', acBonus });
  expect(action.usage).toBe('At Will');
  expect(action.uses).toBe(999);
  expect(action.maxUses).toBe(999);
  expect(getGatedMonsterReaction(action)?.effect).toBe('parry');
  const hit = { attackerName: attacker, targetName: monster, attackName: weapon, rollType: 'attack', weaponType: 'melee', hit: true, d20, bonus, total, targetAc, effectiveAc: targetAc };
  const { state, logs, campaignWrites, deps } = makeParryDeps({ lastAttack: hit, round: 3 });
  const result = await resolveMonsterGatedReaction({ action, monsterName: monster, campaignName: CAMPAIGN, deps });
  expect(result.ok).toBe(true);
  expect(result.acBonus).toBe(acBonus);
  expect(result.newAc).toBe(newAc);
  expect(state[`${monster}.activeBuffs`].some(b => b.effect === 'parry' && b.acBonus === acBonus)).toBe(true);
  expect(state[`${monster}._parry_usedRound`]).toBe(3);
  expect(campaignWrites[0]).toMatchObject({ parryResolved: true, parriedBy: monster, parryAcBonus: acBonus });
  expect(state[`${monster}.${MONSTER_REACTION_USES_KEY}`]).toBeUndefined();
  expect(logs.find(l => l.type === 'ability_use').description).toMatch(new RegExp(`AC ${targetAc} → ${newAc}`));
});

// MA-0681: Elemental Cultist Elemental Absorption (1/Day) — damage-taken
// press-at-pending-hit reaction (parry MA-0341 lineage). RAW trigger: takes
// Acid/Cold/Fire/Lightning/Thunder damage → Resistance to THAT instance + 10
// THP. Gate keys off the pending campaign lastAttack identity (this monster as
// target, hit, elemental type match, damage NOT yet committed via Done, not
// already absorbed) + 1/round latch + 1/Day uses. Press stamps a one-shot
// elemental_absorption resistance activeBuffs entry, grants 10 THP via the
// tempHpService replace-if-larger channel (injectable), spends the 1/Day use,
// and marks the lastAttack absorbed. Non-elemental / spent / committed refusals
// log elemental_absorption_refused and spend nothing.
const ABSORPTION_ACTION = monsters.find(m => m.index === 'elemental-cultist').reactions[0];
const CULTIST_681 = 'Elemental Cultist 1';
const AZER = 'Azer Pyromancer 1';

function pendingFireHitOnCultist(overrides = {}) {
  return { attackerName: AZER, targetName: CULTIST_681, attackName: 'Flame Burst', rollType: 'attack', weaponType: 'ranged', hit: true, d20: 13, bonus: 7, total: 20, targetAc: 16, effectiveAc: 16, primaryDamage: 22, primaryDamageType: 'Fire', damageTypes: ['Fire'], damageApplied: undefined, elementalAbsorptionResolved: undefined, ...overrides };
}

function makeAbsorbDeps({ lastAttack = pendingFireHitOnCultist(), round = 1, store = {}, standingTempHp = 0 } = {}) {
  const state = { ...store };
  const logs = [];
  const campaignWrites = [];
  const thpGrants = [];
  return {
    state,
    logs,
    campaignWrites,
    thpGrants,
    deps: {
      findLastAttack: vi.fn(async () => lastAttack),
      getCombatContext: vi.fn(async () => ({ round })),
      getRuntimeValue: vi.fn((key, prop) => state[`${key}.${prop}`] ?? null),
      setRuntimeValue: vi.fn(async (key, prop, value) => {
        if (key === 'campaign' && prop === 'lastAttack') campaignWrites.push(value);
        state[`${key}.${prop}`] = value;
      }),
      addEntry: vi.fn(async (c, e) => { logs.push(e); }),
      // tempHpService replace-if-larger stand-in (MA-0275 owns the real
      // service logic): never adds, keeps the larger, returns the standing
      // total. Mock-bisect note: the resolver only reads activeBuffs through
      // the store — the old tempHp getRuntimeValue branch was dead.
      setTempHp: vi.fn((name, amount, campaign) => { thpGrants.push({ name, amount, campaign }); return Math.max(standingTempHp, amount); }),
    },
  };
}

describe('MA-0681 Elemental Absorption data-lock + gate truth tables', () => {
  it('monsters.json elemental-cultist reactions[0] disk-verbatim RAW, arms the gate', () => {
    expect(ABSORPTION_ACTION).toEqual({
      name: 'Elemental Absorption',
      trigger: 'The cultist takes Acid, Cold, Fire, Lightning, or Thunder damage.',
      description: 'The cultist gives itself Resistance to that instance of damage and gains 10 <strong>Temporary Hit Points</strong>.',
      usage: '1/Day',
      uses: 1,
      maxUses: 1,
      automation: { type: 'reaction', trigger: 'damage_taken_elemental', effect: 'elemental_absorption', damageTypes: ['Acid', 'Cold', 'Fire', 'Lightning', 'Thunder'], tempHp: 10 },
    });
    // Uses-remaining arithmetic is the MA-0006 table's lane — not re-pinned here.
    expect(getGatedMonsterReaction(ABSORPTION_ACTION)?.effect).toBe('elemental_absorption');
  });

  it('identity refusals + round latch + 1/Day uses truth table', () => {
    const auto = ABSORPTION_ACTION.automation;
    const refusalRows = [
      ['no lastAttack', null, 'trigger'],
      ['wrong target', pendingFireHitOnCultist({ targetName: 'Other 1' }), 'trigger'],
      ['miss', pendingFireHitOnCultist({ hit: false }), 'miss'],
      ['damage committed', pendingFireHitOnCultist({ damageApplied: true, actualDamage: 22 }), 'resolved'],
      ['already absorbed', pendingFireHitOnCultist({ elementalAbsorptionResolved: true }), 'reacted'],
      ['non-elemental Poison', pendingFireHitOnCultist({ primaryDamageType: 'Poison', damageTypes: ['Poison'] }), 'type'],
      ['non-elemental Bludgeoning', pendingFireHitOnCultist({ primaryDamageType: 'Bludgeoning', damageTypes: ['Bludgeoning'] }), 'type'],
    ];
    for (const [label, lastAttack, reason] of refusalRows) {
      expect(elementalAbsorptionIdentityRefusal(lastAttack, CULTIST_681, auto), label).toBe(reason);
    }
    const latchRows = [
      ['round latch', pendingFireHitOnCultist(), 3, {}, 3, 'round'],
      ['1/Day exhausted', pendingFireHitOnCultist(), 8, { elemental_absorption: 1 }, 2, 'uses'],
    ];
    for (const [label, lastAttack, round, uses, usedRound, reason] of latchRows) {
      const g = elementalAbsorptionGate({ lastAttack, monsterName: CULTIST_681, currentRound: round, storedUses: uses, usedRound, action: ABSORPTION_ACTION });
      expect(g.ok, label).toBe(false);
      expect(g.reason, label).toBe(reason);
    }
  });

  it('accepts every RAW elemental type on a pending hit (matchedType echo, gate arms)', () => {
    for (const t of ['Acid', 'Cold', 'Fire', 'Lightning', 'Thunder']) {
      const lastAttack = pendingFireHitOnCultist({ primaryDamageType: t, damageTypes: [t] });
      expect(elementalAbsorptionMatchedType(lastAttack, ABSORPTION_ACTION.automation), t).toBe(t);
      const g = elementalAbsorptionGate({ lastAttack, monsterName: CULTIST_681, currentRound: 1, storedUses: {}, usedRound: 0, action: ABSORPTION_ACTION });
      expect(g.ok, t).toBe(true);
      expect(g.matchedType, t).toBe(t);
    }
  });

  // Class A #1168 (S68 — the trigger-type fabrication tail, the #1125[d]/#1131-face-1
  // family): the Elemental Cultist disk row authors the 5 elemental types
  // (monsters.json — pinned verbatim above), so a row without a usable face is
  // corrupt-only. The retired `: ['Acid', 'Cold', 'Fire', 'Lightning', 'Thunder']`
  // tail is dead: a corrupt row refuses the reaction honestly (empty set → no type
  // match → the existing 'type' refusal; zero writes). Loud console.error.
  it('a corrupt row (no usable damageTypes) refuses the reaction honestly — identity type, matchedType null, gate refuses, loud console.error', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const corruptAuto = { type: 'reaction', trigger: 'damage_taken_elemental', effect: 'elemental_absorption', tempHp: 10 };
    expect(elementalAbsorptionIdentityRefusal(pendingFireHitOnCultist(), CULTIST_681, corruptAuto)).toBe('type');
    expect(elementalAbsorptionMatchedType(pendingFireHitOnCultist(), corruptAuto)).toBeNull();
    const g = elementalAbsorptionGate({ lastAttack: pendingFireHitOnCultist(), monsterName: CULTIST_681, currentRound: 1, storedUses: {}, usedRound: 0, action: { automation: corruptAuto } });
    expect(g.ok).toBe(false);
    expect(g.reason).toBe('type');
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining('Elemental Absorption row carries no usable damageTypes'),
      corruptAuto,
    );
    errorSpy.mockRestore();
  });
});

describe('MA-0681 resolveMonsterElementalAbsorption press → arm + spend + THP', () => {
  it('press on a pending Fire hit: spends 1/Day, delegates THP grant to the replace-if-larger channel, arms resistance, stamps lastAttack absorbed, ability_use log', async () => {
    const { state, logs, campaignWrites, thpGrants, deps } = makeAbsorbDeps({ round: 5 });
    const result = await resolveMonsterGatedReaction({ action: ABSORPTION_ACTION, monsterName: CULTIST_681, campaignName: CAMPAIGN, deps });
    expect(result.ok).toBe(true);
    expect(result.tempHp).toBe(10);
    expect(result.halved).toBe(11);
    expect(thpGrants).toEqual([{ name: CULTIST_681, amount: 10, campaign: CAMPAIGN }]);
    expect(state[`${CULTIST_681}.${MONSTER_REACTION_USES_KEY}`]).toEqual({ elemental_absorption: 1 });
    expect(state[`${CULTIST_681}._elemental_absorption_usedRound`]).toBe(5);
    const buffs = state[`${CULTIST_681}.activeBuffs`];
    expect(buffs.some(b => b.effect === 'elemental_absorption' && b.resistanceTypes.includes('Fire'))).toBe(true);
    expect(campaignWrites[0]).toMatchObject({ elementalAbsorptionResolved: true, absorbedBy: CULTIST_681, elementalAbsorbedType: 'Fire' });
    const spend = logs.find(l => l.type === 'ability_use');
    expect(spend.abilityName).toBe('Elemental Absorption');
    expect(spend.description).toMatch(/Resistance to this instance/i);
    expect(spend.description).toMatch(/22 Fire halved to 11/);
    expect(spend.description).toMatch(/1\/Day · 0 left today/);
    // Ruling 4.5 conversion (2026-12-21 — composite split): the absorption
    // grant now ALSO rides the dedicated temp_hp row class (W-LOGFAMILY
    // digest #7) as a sibling of the ability_use row — reaction use charging
    // untouched (log row only; the #980 fence). "now 10 THP" = the
    // replace-if-larger standing total the grant returned.
    const grant = logs.find(l => l.type === 'temp_hp');
    expect(grant).toMatchObject({
      targetName: CULTIST_681,
      amount: 10,
      sourceName: 'Elemental Absorption',
      description: `${CULTIST_681} gains 10 Temporary Hit Points from Elemental Absorption (now 10 THP).`,
    });
  });

  it('helper rides the injected setTempHp channel and surfaces the returned standing buffer (never adds)', async () => {
    const { logs, deps, thpGrants } = makeAbsorbDeps({ standingTempHp: 25 });
    const result = await resolveMonsterElementalAbsorption({ action: ABSORPTION_ACTION, monsterName: CULTIST_681, campaignName: CAMPAIGN, lastAttack: pendingFireHitOnCultist(), currentRound: 1, storedUses: {}, usedRound: 0, latchKey: '_elemental_absorption_usedRound', deps });
    expect(result.ok).toBe(true);
    expect(thpGrants).toEqual([{ name: CULTIST_681, amount: 10, campaign: CAMPAIGN }]);
    expect(result.tempHp).toBe(25);
    expect(logs.find(l => l.type === 'ability_use').description).toMatch(/now 25 THP/);
  });

  it('refusals log elemental_absorption_refused zero-THP zero-spend (reacted / uses / type)', async () => {
    const scenarios = [
      ['second press on the same resolved hit (reacted)', { lastAttack: pendingFireHitOnCultist({ elementalAbsorptionResolved: true }), round: 5, store: { [`${CULTIST_681}._elemental_absorption_usedRound`]: 5, [`${CULTIST_681}.${MONSTER_REACTION_USES_KEY}`]: { elemental_absorption: 1 } } }, { elemental_absorption: 1 }, /reacted/],
      ['spent 1/Day on a fresh elemental hit (uses)', { round: 9, store: { [`${CULTIST_681}.${MONSTER_REACTION_USES_KEY}`]: { elemental_absorption: 1 } } }, { elemental_absorption: 1 }, /uses/i],
      ['non-elemental damage never fires (type)', { lastAttack: pendingFireHitOnCultist({ primaryDamageType: 'Poison', damageTypes: ['Poison'] }) }, undefined, /type/],
    ];
    for (const [label, opts, expectedUses, descRe] of scenarios) {
      const { state, logs, thpGrants, deps } = makeAbsorbDeps(opts);
      const result = await resolveMonsterGatedReaction({ action: ABSORPTION_ACTION, monsterName: CULTIST_681, campaignName: CAMPAIGN, deps });
      expect(result.ok, label).toBe(false);
      expect(logs[0].automationType, label).toBe('elemental_absorption_refused');
      expect(logs[0].description, label).toMatch(descRe);
      expect(thpGrants, label).toHaveLength(0);
      expect(state[`${CULTIST_681}.${MONSTER_REACTION_USES_KEY}`], label).toEqual(expectedUses);
    }
  });
});

// MA-0013 usage-less-row default seam — RELOCATED here from the ma0305
// arch-hag helper lane per pass #517 rec / #518 carry (fabrication legs
// live at the owner where the default is implemented: reactionMaxUses
// MonsterCardHelpers.js returns 1 when uses/maxUses are absent, and
// counterspellGate renders that default into the '1/Day uses already spent'
// refusal). Authored-row ADMITS (limit 999, used < 999) are owned once by the
// shared-gate limit-999 arm in the MA-0341 parryGate block (same
// reactionMaxUses limit) plus the live counterspell press via
// resolveMonsterCounterspell → counterspellGate driven end-to-end by the
// ma0300 helper — never re-simulated per monster (arch-hag/arcanaloth rows
// are gate-input twins: byte-identical maxUses:999/effect:counterspell
// fields; the gate reads neither name).
describe('MA-0013 usage-less-row seam — fabricated 1/Day cap (relocated from ma0305)', () => {
  it('usage-less counterspell row defaults limit 1 and refuses after one spend; owners At-Will rows carry honest 999 instead', () => {
    const usageless = { name: 'Generic Counterspell', automation: { type: 'reaction', trigger: 'enemy_spell_cast', effect: 'counterspell' } };
    const g = counterspellGate({ lastAttack: pcSpellAttack(), attackerIsPC: true, monsterName: CULTIST, currentRound: 1, storedUses: { counterspell: 1 }, usedRound: 0, action: usageless });
    expect(g.ok).toBe(false);
    expect(g.reason).toBe('uses');
    expect(g.message).toMatch(/1\/Day uses already spent/);
  });
});

// fixpass#1174 S107 — the corrupt-round data hole refuses LOUD at every gate
// of the #1170 S106 round-latch family (the four gates this file owns:
// MA-0013 counterspell, MA-0341 parry, MA-0681 elemental absorption, MA-0006
// record-only; the eight sibling gates are pinned in their own co-located
// files). Census: the SOLE producer (readGatedReactionContext `Number(cs?.round
// ?? 1)`) never hands a non-finite round on a healthy face — a non-numeric
// cs.round is a runtime-store hole (JSON disk cannot persist NaN). The retired
// `|| 0` tail laundered NaN → 0: `round > 0` FALSE → the round-latch gate
// SKIPPED (fail-open: the press PROCEEDED) and the raw corrupt round rode the
// latch (permanent fail-open). Direct RAW calls with explicit corrupt values —
// no helper default launders the face before the guard sees it (the S49/
// #1166[a] fixture-launder discipline #1170 recorded). Mutant: restore `|| 0`
// → the corrupt rows proceed (ok:true) → every assertion reddens.
describe('S107 corrupt-round gates (this file: counterspell / parry / elemental absorption / record-only)', () => {
  const corruptRounds = [
    ['NaN', NaN],
    ['non-numeric string', 'abc'],
    ['undefined', undefined],
  ];

  it.each(corruptRounds)('counterspellGate — corrupt currentRound (%s) refuses round_corrupt + loud console.error', (_label, currentRound) => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const g = counterspellGate({ lastAttack: pcSpellAttack(), attackerIsPC: true, monsterName: CULTIST, currentRound, storedUses: {}, usedRound: 0, action: COUNTERSPELL_ACTION });
      expect(g.ok).toBe(false);
      expect(g.reason).toBe('round_corrupt');
      expect(g.message).toBe('Counterspell: the combat round is unreadable — nothing rolled, nothing spent.');
      expect(errSpy).toHaveBeenCalledTimes(1);
      expect(errSpy).toHaveBeenCalledWith(
        '[MA-0013] Counterspell — corrupt combat round (non-finite currentRound); refusing the press, zero writes (never launder):',
        { monsterName: CULTIST, currentRound },
      );
    } finally {
      errSpy.mockRestore();
    }
  });

  it.each(corruptRounds)('parryGate — corrupt currentRound (%s) refuses round_corrupt + loud console.error', (_label, currentRound) => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const g = parryGate({ lastAttack: meleeHitOnCaptain(), monsterName: CAPTAIN, currentRound, storedUses: {}, usedRound: 0, action: PARRY_ACTION });
      expect(g.ok).toBe(false);
      expect(g.reason).toBe('round_corrupt');
      expect(g.message).toBe('Parry: the combat round is unreadable — nothing rolled, nothing spent.');
      expect(errSpy).toHaveBeenCalledTimes(1);
      expect(errSpy).toHaveBeenCalledWith(
        '[MA-0341] Parry — corrupt combat round (non-finite currentRound); refusing the press, zero writes (never launder):',
        { monsterName: CAPTAIN, currentRound },
      );
    } finally {
      errSpy.mockRestore();
    }
  });

  it.each(corruptRounds)('elementalAbsorptionGate — corrupt currentRound (%s) refuses round_corrupt + loud console.error', (_label, currentRound) => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const g = elementalAbsorptionGate({ lastAttack: pendingFireHitOnCultist(), monsterName: CULTIST_681, currentRound, storedUses: {}, usedRound: 0, action: ABSORPTION_ACTION });
      expect(g.ok).toBe(false);
      expect(g.reason).toBe('round_corrupt');
      expect(g.message).toBe('Elemental Absorption: the combat round is unreadable — nothing rolled, nothing spent.');
      expect(errSpy).toHaveBeenCalledTimes(1);
      expect(errSpy).toHaveBeenCalledWith(
        '[MA-0681] Elemental Absorption — corrupt combat round (non-finite currentRound); refusing the press, zero writes (never launder):',
        { monsterName: CULTIST_681, currentRound },
      );
    } finally {
      errSpy.mockRestore();
    }
  });

  it.each(corruptRounds)('monsterReactionGate — corrupt currentRound (%s) refuses round_corrupt + loud console.error', (_label, currentRound) => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const def = getGatedMonsterReaction(FEATHER_FALL_ACTION);
      const g = monsterReactionGate({ def, action: FEATHER_FALL_ACTION, monsterName: MONSTER, lastAttack: fallingAttack(), currentRound, storedUses: {}, usedRound: 0 });
      expect(g.ok).toBe(false);
      expect(g.reason).toBe('round_corrupt');
      expect(g.message).toBe('Feather Fall: the combat round is unreadable — nothing rolled, nothing spent.');
      expect(errSpy).toHaveBeenCalledTimes(1);
      expect(errSpy).toHaveBeenCalledWith(
        '[MA-0006] Feather Fall — corrupt combat round (non-finite currentRound); refusing the press, zero writes (never launder):',
        { monsterName: MONSTER, currentRound },
      );
    } finally {
      errSpy.mockRestore();
    }
  });

  // Resolver-lane end-to-end: a corrupt cs.round rides the SOLE producer
  // (`Number(cs?.round ?? 1)` — 'abc' is not nullish, so `?? 1` does not catch
  // it → NaN) into the gate; the refusal transport is the lane's own
  // `!gate.ok` leg: ONE <effect>_refused row carrying the round_corrupt token,
  // ZERO writes (the refusal precedes the latch+spend, CLA-361).
  it('resolver lane — corrupt cs.round ("abc") → feather_fall_refused (round_corrupt), ONE log row, zero writes', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const { state, logs, deps } = makeDeps({ lastAttack: fallingAttack(), round: 'abc' });
      const result = await resolveMonsterGatedReaction({ action: FEATHER_FALL_ACTION, monsterName: MONSTER, campaignName: CAMPAIGN, deps });
      expect(result.ok).toBe(false);
      expect(result.message).toMatch(/combat round is unreadable/);
      expect(logs).toHaveLength(1);
      expect(logs[0].automationType).toBe('feather_fall_refused');
      expect(logs[0].description).toMatch(/refused \(round_corrupt\)/);
      expect(deps.setRuntimeValue).not.toHaveBeenCalled();
      expect(state).toEqual({});
    } finally {
      errSpy.mockRestore();
    }
  });
});

// fixpass#1184 S114 — the non-zero default-tails census: the parry acBonus
// `|| 2` and the Elemental Absorption tempHp `|| 10` fabrication tails are
// RETIRED. ALL 14 parry disk rows author automation.acBonus PER-ROW
// (2/3/4/5/6 — the data locks above pin them verbatim) and the Elemental
// Cultist row authors tempHp 10 (pinned verbatim above), so an absent/corrupt
// face is CORRUPT-ONLY: the retired tails fabricated +2 AC / 10 THP on a row
// that never authored them (and the parry bonus is row-specific — there is no
// single RAW default to launder toward). The gates refuse LOUD with zero
// writes (the #1174 round_corrupt shape); the resolver rides the lane's own
// `!gate.ok` refusal transport. Direct RAW calls with explicit corrupt values
// (S49/#1166[a] fixture-launder discipline). Mutant: restore either tail →
// the corrupt rows PROCEED (ok:true, buff/THP grant stamped) → every
// assertion reddens.
describe('S114 corrupt-row tails (this file: parry acBonus / elemental absorption tempHp)', () => {
  const corruptRows = [
    ['missing', {}],
    ['non-numeric', { acBonus: 'abc' }],
    ['zero', { acBonus: 0 }],
  ];

  it.each(corruptRows)('parryGate — corrupt automation.acBonus (%s) refuses acBonus_corrupt + loud console.error', (_label, auto) => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const g = parryGate({ lastAttack: meleeHitOnCaptain(), monsterName: CAPTAIN, currentRound: 1, storedUses: {}, usedRound: 0, action: { name: 'Parry', automation: { type: 'reaction', trigger: 'melee_hit', effect: 'parry', ...auto } } });
      expect(g.ok).toBe(false);
      expect(g.reason).toBe('acBonus_corrupt');
      expect(g.message).toBe('Parry: the row\'s AC bonus is unreadable — nothing armed, nothing spent.');
      expect(errSpy).toHaveBeenCalledTimes(1);
      expect(errSpy).toHaveBeenCalledWith(
        '[MA-0341] Parry — corrupt automation.acBonus (missing/non-finite/zero); refusing the press, zero writes (never launder):',
        { monsterName: CAPTAIN, acBonus: auto.acBonus },
      );
    } finally {
      errSpy.mockRestore();
    }
  });

  it('parry resolver lane — corrupt row (no acBonus) → parry_refused (acBonus_corrupt), ONE log row, zero writes', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const { state, logs, deps } = makeParryDeps({ round: 2 });
      const corruptAction = { name: 'Parry', description: 'Corrupt parry row (S114 census pin).', usage: 'At Will', uses: 999, maxUses: 999, automation: { type: 'reaction', trigger: 'melee_hit', effect: 'parry' } };
      const result = await resolveMonsterGatedReaction({ action: corruptAction, monsterName: CAPTAIN, campaignName: CAMPAIGN, deps });
      expect(result.ok).toBe(false);
      expect(result.message).toMatch(/AC bonus is unreadable/);
      expect(logs).toHaveLength(1);
      expect(logs[0].automationType).toBe('parry_refused');
      expect(logs[0].description).toMatch(/refused \(acBonus_corrupt\)/);
      expect(deps.setRuntimeValue).not.toHaveBeenCalled();
      expect(state).toEqual({});
    } finally {
      errSpy.mockRestore();
    }
  });

  // The EA corrupt rows keep the authored damageTypes (the #1168 family's
  // identity/type legs must PASS so the tempHp leg is the refuser under test —
  // a row missing damageTypes refuses earlier at 'type').
  const corruptEaRows = [
    ['missing', {}],
    ['non-numeric', { tempHp: 'abc' }],
    ['zero', { tempHp: 0 }],
  ];

  it.each(corruptEaRows)('elementalAbsorptionGate — corrupt automation.tempHp (%s) refuses tempHp_corrupt + loud console.error', (_label, auto) => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const corruptAuto = { type: 'reaction', trigger: 'damage_taken_elemental', effect: 'elemental_absorption', damageTypes: ['Acid', 'Cold', 'Fire', 'Lightning', 'Thunder'], ...auto };
      const g = elementalAbsorptionGate({ lastAttack: pendingFireHitOnCultist(), monsterName: CULTIST_681, currentRound: 1, storedUses: {}, usedRound: 0, action: { automation: corruptAuto } });
      expect(g.ok).toBe(false);
      expect(g.reason).toBe('tempHp_corrupt');
      expect(g.message).toBe('Elemental Absorption: the row\'s temp HP grant is unreadable — nothing armed, nothing spent.');
      expect(errSpy).toHaveBeenCalledTimes(1);
      expect(errSpy).toHaveBeenCalledWith(
        '[MA-0681] Elemental Absorption — corrupt automation.tempHp (missing/non-finite/zero); refusing the press, zero writes (never launder):',
        { monsterName: CULTIST_681, tempHp: auto.tempHp },
      );
    } finally {
      errSpy.mockRestore();
    }
  });

  it('EA resolver lane — corrupt row (no tempHp) → elemental_absorption_refused (tempHp_corrupt), ZERO THP grants, zero writes', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const { state, logs, thpGrants, deps } = makeAbsorbDeps({ round: 4 });
      const corruptAction = { name: 'Elemental Absorption', description: 'Corrupt EA row (S114 census pin).', usage: '1/Day', uses: 1, maxUses: 1, automation: { type: 'reaction', trigger: 'damage_taken_elemental', effect: 'elemental_absorption', damageTypes: ['Acid', 'Cold', 'Fire', 'Lightning', 'Thunder'] } };
      const result = await resolveMonsterGatedReaction({ action: corruptAction, monsterName: CULTIST_681, campaignName: CAMPAIGN, deps });
      expect(result.ok).toBe(false);
      expect(result.message).toMatch(/temp HP grant is unreadable/);
      expect(logs).toHaveLength(1);
      expect(logs[0].automationType).toBe('elemental_absorption_refused');
      expect(logs[0].description).toMatch(/refused \(tempHp_corrupt\)/);
      expect(thpGrants).toHaveLength(0);
      expect(deps.setRuntimeValue).not.toHaveBeenCalled();
      expect(state).toEqual({});
    } finally {
      errSpy.mockRestore();
    }
  });
});
