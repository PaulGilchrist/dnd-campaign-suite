// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// MA-1354 regression: Psychic Gray Ooze Mind Corrosion (At Will) gated reaction.
// Gate: RAW campaign lastAttack with the monster as save-fail target on a
// spell-origin effect (isSpellOriginLastAttack MA-0013 seam) + identifiable
// triggering creature (hellish_rebuke MA-0329 identity lineage); round latch
// (_mind_corrosion_usedRound); MONSTER_REACTION_USES spend with At Will
// sentinel (usage:'At Will'+uses:999, MA-0006/0300/0305); flat 1d6 Psychic on
// the TRIGGERING creature, no save (damage-to-triggerer channel MA-0725/
// MA-1242); refusals log mind_corrosion_refused and spend nothing; the
// triggering save failure is stamped mindCorrosionResolved so it cannot refire.
// Generic legs cite-skipped per REC #508: getGatedMonsterReaction(plainRow)
// →null + monsterReactionUsesRemaining fresh/spend/plain arithmetic at owner
// MonsterCardHelpers.gated-reaction.test.js:66-69; the 999-sentinel →null
// counter-hide (fresh AND after spends) at owner
// services/encounters/monsterAbilityUses.at-will-sentinel.test.js:36-38 —
// this file's data test pins the ooze row's uses:999 shape, so the sentinel
// branch composition is covered without a twin leg here. 2026-12-24 trim:
// corrupt-round rows 3→1 (single !Number.isFinite predicate — 'abc'/undefined
// both Number()→NaN, no extra branch; same discipline as the gated-reaction.
// test.js corrupt-round trim) and the rollType-'save' gate leg dropped (the
// isSpellOriginLastAttack OR clauses are owned by gated-reaction.test.js:203;
// the row hit the same saveType+saveDc clause as spellSaveFailure).
import { describe, it, expect, vi } from 'vitest';
import {
  getGatedMonsterReaction,
  mindCorrosionGate,
  mindCorrosionSpec,
  resolveMonsterGatedReaction,
  MONSTER_REACTION_USES_KEY,
} from './MonsterCardHelpers.js';
import monsters from '../../../public/data/monsters.json';

const OOZE = monsters.find(m => m.index === 'psychic-gray-ooze');
const MC_ACTION = OOZE.reactions[0];
const MONSTER = 'Psychic Gray Ooze 1';
const PC = 'AberrantSorcerer';
const CAMPAIGN = 'test-campaign';

function spellSaveFailure(overrides = {}) {
  return {
    attackerName: PC,
    targetName: MONSTER,
    attackName: 'Burning Hands',
    rollType: 'attack',
    saveType: 'DEX',
    saveDc: 12,
    saveResult: 'failure',
    damageType: 'Fire',
    primaryDamage: 14,
    actualDamage: 14,
    damageApplied: true,
    ...overrides,
  };
}

function csWithPC(round = 1, triggererHp = 30) {
  return { round, creatures: [{ name: PC, type: 'player', currentHp: triggererHp }, { name: MONSTER, type: 'npc', currentHp: 37 }] };
}

function makeDeps({ lastAttack = spellSaveFailure(), round = 1, store = {}, damage = { total: 4, rolls: [4] } } = {}) {
  const state = { ...store };
  const logs = [];
  const campaignWrites = [];
  const applied = [];
  return {
    state,
    logs,
    campaignWrites,
    applied,
    deps: {
      findLastAttack: vi.fn(async () => lastAttack),
      getCombatContext: vi.fn(async () => csWithPC(round)),
      getRuntimeValue: vi.fn((key, prop) => state[`${key}.${prop}`] ?? (key === 'campaign' && prop === 'lastAttack' ? lastAttack : null)),
      setRuntimeValue: vi.fn(async (key, prop, value) => {
        if (key === 'campaign' && prop === 'lastAttack') campaignWrites.push(value);
        state[`${key}.${prop}`] = value;
      }),
      addEntry: vi.fn(async (c, e) => { logs.push(e); }),
      rollExpression: vi.fn(() => damage),
      applyDamageToTarget: vi.fn(async (cs, targetName, dmg, types) => {
        applied.push({ targetName, dmg, types });
        return { newHp: 30 - dmg };
      }),
    },
  };
}

const gate = (lastAttack, overrides = {}) => mindCorrosionGate({ lastAttack, monsterName: MONSTER, currentRound: overrides.round ?? 1, storedUses: overrides.storedUses ?? {}, usedRound: overrides.usedRound ?? 0, action: MC_ACTION });

describe('MA-1354 Mind Corrosion data + registry', () => {
  it('monsters.json psychic-gray-ooze reactions[0] carries the automation + At Will sentinel', () => {
    expect(MC_ACTION.automation).toMatchObject({ type: 'reaction', trigger: 'fails_save_vs_spell', effect: 'mind_corrosion', damageExpression: '1d6', damageType: 'Psychic' });
    expect(MC_ACTION.usage).toBe('At Will');
    expect(MC_ACTION.uses).toBe(999);
    expect(MC_ACTION.maxUses).toBe(999);
    expect(MC_ACTION.name).toBe('Mind Corrosion');
    expect(MC_ACTION.trigger).toMatch(/fails a saving throw against a spell/);
  });

  it('registry arms mind_corrosion; spec reads authored 1d6 Psychic + refuses a formula-less or type-less row (counter-hide at owner at-will-sentinel :36-38)', () => {
    expect(getGatedMonsterReaction(MC_ACTION)?.effect).toBe('mind_corrosion');
    expect(mindCorrosionSpec({ name: 'Mind Corrosion' }).reason).toBe('formula');
    expect(mindCorrosionSpec(MC_ACTION).spec).toEqual({ formula: '1d6', damageType: 'Psychic' });
    // fixpass#1142 (S80 face [c]): the `|| 'Psychic'` fabrication is retired —
    // the type refusal joins the validate-first leg (the disk row authors
    // Psychic, so the healthy read above is byte-identical). MUTANT: revert →
    // this leg reddens (the spec would fabricate Psychic).
    expect(mindCorrosionSpec({ name: 'Mind Corrosion', automation: { damageExpression: '1d6' } }).reason).toBe('damageType');
  });
});

describe('MA-1354 mindCorrosionGate', () => {
  it('refusal truth table: trigger / spell-origin / save / reacted stamp / attacker / round latch / uses exhaustion', () => {
    expect(gate(null).reason).toBe('trigger');
    expect(gate(spellSaveFailure({ targetName: 'Thug 1' })).reason).toBe('trigger');
    expect(gate({ attackerName: PC, targetName: MONSTER, rollType: 'attack', hit: true, actualDamage: 7 }).reason).toBe('spell');
    expect(gate(spellSaveFailure({ saveResult: 'success' })).reason).toBe('save');
    expect(gate(spellSaveFailure({ mindCorrosionResolved: true })).reason).toBe('reacted');
    expect(gate(spellSaveFailure({ attackerName: null })).reason).toBe('attacker');
    expect(gate(spellSaveFailure({ attackerName: MONSTER })).reason).toBe('attacker');
    expect(gate(spellSaveFailure({ attackName: 'Toll the Dead' }), { round: 4, usedRound: 4 }).reason).toBe('round');
    expect(gate(spellSaveFailure({ attackName: 'Toll the Dead' }), { round: 6, usedRound: 5, storedUses: { mind_corrosion: 999 } }).reason).toBe('uses');
  });

  it('fresh allow reports triggerer + used/limit; AoE targetResults fold admits a failing target row, refuses a succeeding one', () => {
    expect(gate(spellSaveFailure(), { round: 2, usedRound: 1 })).toMatchObject({ ok: true, used: 0, limit: 999, triggererName: PC });
    // The spell-origin OR clauses themselves are owned by
    // MonsterCardHelpers.gated-reaction.test.js:203 (one admit row per clause) —
    // only the mind-corrosion-specific targetResults fold (the saveFailed leg of
    // mindCorrosionIdentityRefusal) is unique here.
    const aoe = { attackerName: PC, targetName: MONSTER, rollType: 'spell-save', saveType: 'DEX', saveDc: 12, attackScope: 'aoe', targetResults: [{ targetName: MONSTER, saveResult: 'failure', roll: 3, total: -12, appliedDamage: 7 }] };
    expect(gate(aoe).ok).toBe(true);
    expect(gate({ ...aoe, targetResults: [{ targetName: MONSTER, saveResult: 'success', roll: 15, total: 0, appliedDamage: 3 }] }).reason).toBe('save');
  });

  // fixpass#1174 S107 — the corrupt-round data hole refuses LOUD at the gate
  // (#1170 S106 round-latch family, Mind Corrosion face). The retired `|| 0`
  // tail laundered NaN → 0: `round > 0` FALSE → the round-latch gate SKIPPED
  // (fail-open) and the raw corrupt round rode the latch (permanent fail-open).
  // Census: the sole producer (dispatcher `Number(cs?.round ?? 1)`) never hands
  // a non-finite round on a healthy face — corrupt-only. Direct RAW call (the
  // file gate helper's `overrides.round ?? 1` default LAUNDERS undefined → 1,
  // the #1170 fixture-launder shape). 2026-12-24 trim: ONE non-finite row —
  // the guard is a single `!Number.isFinite(Number(currentRound))` predicate,
  // so 'abc'/undefined (Number() → NaN) add no branch; same discipline as the
  // gated-reaction.test.js corrupt-round trim. Mutant: restore `|| 0` → NaN
  // launders to 0, the corrupt row proceeds (ok:true) → reddens.
  it('corrupt currentRound (NaN) — round_corrupt refusal + loud console.error, zero writes', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const currentRound = NaN;
      const g = mindCorrosionGate({ lastAttack: spellSaveFailure(), monsterName: MONSTER, currentRound, storedUses: {}, usedRound: 0, action: MC_ACTION });
      expect(g.ok).toBe(false);
      expect(g.reason).toBe('round_corrupt');
      expect(g.message).toBe('Mind Corrosion: the combat round is unreadable — nothing rolled, nothing spent.');
      expect(errSpy).toHaveBeenCalledTimes(1);
      expect(errSpy).toHaveBeenCalledWith(
        '[MA-1354] Mind Corrosion — corrupt combat round (non-finite currentRound); refusing the press, zero writes (never launder):',
        { monsterName: MONSTER, currentRound },
      );
    } finally {
      errSpy.mockRestore();
    }
  });
});

describe('MA-1354 resolveMonsterGatedReaction — Mind Corrosion', () => {
  it('refusals (no trigger / succeeded save): mind_corrosion_refused logged, zero spend, no roll', async () => {
    const { state, logs, deps } = makeDeps({ lastAttack: null });
    const result = await resolveMonsterGatedReaction({ action: MC_ACTION, monsterName: MONSTER, campaignName: CAMPAIGN, deps });
    expect(result.ok).toBe(false);
    expect(logs[0].automationType).toBe('mind_corrosion_refused');
    expect(deps.setRuntimeValue).not.toHaveBeenCalled();
    expect(deps.rollExpression).not.toHaveBeenCalled();
    expect(deps.applyDamageToTarget).not.toHaveBeenCalled();
    expect(state[`${MONSTER}.${MONSTER_REACTION_USES_KEY}`]).toBeUndefined();

    const passed = makeDeps({ lastAttack: spellSaveFailure({ saveResult: 'success' }) });
    const r2 = await resolveMonsterGatedReaction({ action: MC_ACTION, monsterName: MONSTER, campaignName: CAMPAIGN, deps: passed.deps });
    expect(r2.ok).toBe(false);
    expect(passed.logs[0].automationType).toBe('mind_corrosion_refused');
    expect(passed.logs[0].description).toMatch(/save/);
    expect(passed.deps.rollExpression).not.toHaveBeenCalled();
    expect(passed.deps.setRuntimeValue).not.toHaveBeenCalled();
  });

  it('failed spell save: flat 1d6 Psychic at the triggerer (no save), spend + latch + stamp + logs', async () => {
    const { state, logs, campaignWrites, applied, deps } = makeDeps({ round: 3 });
    const result = await resolveMonsterGatedReaction({ action: MC_ACTION, monsterName: MONSTER, campaignName: CAMPAIGN, deps });
    expect(result.ok).toBe(true);
    expect(result.finalDamage).toBe(4);
    expect(deps.rollExpression).toHaveBeenCalledWith('1d6');
    expect(applied[0]).toMatchObject({ targetName: PC, dmg: 4, types: ['Psychic'] });
    expect(state[`${MONSTER}._mind_corrosion_usedRound`]).toBe(3);
    expect(state[`${MONSTER}.${MONSTER_REACTION_USES_KEY}`]).toEqual({ mind_corrosion: 1 });
    expect(campaignWrites[0]).toMatchObject({ mindCorrosionResolved: true, corrodedBy: MONSTER, corrosionTarget: PC, corrosionDamage: 4 });
    const damageLog = logs.find(l => l.type === 'roll' && l.rollType === 'damage');
    expect(damageLog.targetName).toBe(PC);
    expect(damageLog.total).toBe(4);
    expect(damageLog.damageType).toBe('Psychic');
    expect(damageLog.description).toMatch(/no save/);
    const spend = logs.find(l => l.type === 'ability_use');
    expect(spend.abilityName).toBe('Mind Corrosion');
    expect(spend.description).toMatch(/4 Psychic damage/);
    expect(spend.description).toMatch(/At Will/);
  });

  it('honest latch: second click on the stamped save failure refuses zero-spend; fresh save failure next round refires and accrues 1→2', async () => {
    const first = makeDeps({ round: 3 });
    const r1 = await resolveMonsterGatedReaction({ action: MC_ACTION, monsterName: MONSTER, campaignName: CAMPAIGN, deps: first.deps });
    expect(r1.ok).toBe(true);

    const second = makeDeps({ lastAttack: first.campaignWrites[0], round: 3, store: { [`${MONSTER}._mind_corrosion_usedRound`]: 3, [`${MONSTER}.${MONSTER_REACTION_USES_KEY}`]: { mind_corrosion: 1 } } });
    const r2 = await resolveMonsterGatedReaction({ action: MC_ACTION, monsterName: MONSTER, campaignName: CAMPAIGN, deps: second.deps });
    expect(r2.ok).toBe(false);
    expect(second.logs[0].automationType).toBe('mind_corrosion_refused');
    expect(second.logs[0].description).toMatch(/reacted/i);
    expect(second.deps.rollExpression).not.toHaveBeenCalled();
    expect(second.state[`${MONSTER}.${MONSTER_REACTION_USES_KEY}`]).toEqual({ mind_corrosion: 1 });

    const third = makeDeps({
      lastAttack: spellSaveFailure({ attackName: 'Ray of Frost' }),
      round: 5,
      store: { [`${MONSTER}._mind_corrosion_usedRound`]: 3, [`${MONSTER}.${MONSTER_REACTION_USES_KEY}`]: { mind_corrosion: 1 } },
    });
    const r3 = await resolveMonsterGatedReaction({ action: MC_ACTION, monsterName: MONSTER, campaignName: CAMPAIGN, deps: third.deps });
    expect(r3.ok).toBe(true);
    expect(third.state[`${MONSTER}.${MONSTER_REACTION_USES_KEY}`]).toEqual({ mind_corrosion: 2 });
    expect(third.state[`${MONSTER}._mind_corrosion_usedRound`]).toBe(5);
  });

  it('triggerer gone (0 HP): refused zero-spend', async () => {
    const { logs, deps } = makeDeps({});
    deps.getCombatContext = vi.fn(async () => csWithPC(1, 0));
    const result = await resolveMonsterGatedReaction({ action: MC_ACTION, monsterName: MONSTER, campaignName: CAMPAIGN, deps });
    expect(result.ok).toBe(false);
    expect(logs.some(l => l.automationType === 'mind_corrosion_refused' && /not an active combatant/.test(l.description))).toBe(true);
    expect(deps.setRuntimeValue).not.toHaveBeenCalled();
  });
});
