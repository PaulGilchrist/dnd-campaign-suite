// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// MA-0516 helper lane: Berserk Lashing attack-reaction truth-table owner —
// attackReactionIdentityRefusal, attackReactionGate, attackReactionSlamRow,
// attackReactionFoldCheck (fix#39 strict-presence bonus guard), attackReactionFireCheck,
// resolveMonsterAttackReaction via the resolveMonsterGatedReaction 'attack' dispatcher
// arm, and the GATED_MONSTER_REACTIONS 'attack' registry row. Disk fixture locked
// verbatim FULL ROW via toEqual (re-verified against monsters.json bytes): Construct
// Spirit (Clay) reactions[0]. The folded Slam row (+11 / 1d8+4+5) is summoned-runtime
// state produced by the MA-0465 caster fold — it exists nowhere on disk, so it is the
// sanctioned fiction here. Fiction rows (#498 precedent): attack:999 'uses' exhaustion
// and the round-0 default collision — the only disk row is At Will 999/maxUses 999, so
// finite-limit exhaustion (reactionMaxUses) and the round>0 latch skip are unreachable
// from disk; these rows pin them. The ?? collision row pins that actualDamage 0 (not
// null/undefined) hides primaryDamage — 0 damage refuses. Dropped legs (owners cited):
// getGatedMonsterReaction plain-row null discrimination → hellish-rebuke.test.js,
// monsterBurstOfIngenuity.test.js, monsterSpellReflection.test.js,
// monsterGuardianProtection.test.js; modal chip + handleAttack consumer wiring →
// MonsterCardModal.jsx (modal lane owns the seam). Resolve keeps ONE refusal per source
// branch (gate refusal via 'trigger', fire-check refusal via 'target') — the former
// resolve legs for round-latch, resolved-stamp and unfolded-fold were echo re-runs of
// this file's own unit tables below. Fold/fire-check tables shed rows whose observable
// output (reason 'fold') is indistinguishable from a row already pinned there or in
// their owning table (attackReactionSlamRow null path, fold-guard branch ordering).
// 2026-12-24 trim: the corrupt-round table's three coercion faces (NaN/'abc'/undefined)
// collapsed to ONE representative row — all three hit the identical Number.isFinite
// branch and the identical catcher; the fold table's attack_bonus ABSENT-key row shed
// (the `?? ''` makes it byte-identical to the null row — no mutant fails it alone);
// the fire-check fold row now arms a WRONG bystander so it actually pins fold-before-
// target refusal precedence (the old row's armed target matched, so the ordering it
// claimed to pin was unpinned).
import { describe, it, expect, vi } from 'vitest';
import {
  getGatedMonsterReaction,
  resolveMonsterGatedReaction,
  MONSTER_REACTION_USES_KEY,
  attackReactionIdentityRefusal,
  attackReactionGate,
  attackReactionSlamRow,
  attackReactionFoldCheck,
  attackReactionFireCheck,
} from './MonsterCardHelpers.js';
import monsters from '../../../public/data/monsters.json';

const LASH_ACTION = monsters.find(m => m.name === 'Construct Spirit (Clay)').reactions[0];
const SPIRIT = 'Construct Spirit (Clay)';
const CAMPAIGN = 'test-campaign';
const BANDIT = 'Bandit';

function lastAttack(overrides = {}) {
  return {
    attackerName: BANDIT,
    targetName: SPIRIT,
    attackName: 'Scimitar',
    rollType: 'attack',
    weaponType: 'melee',
    hit: true,
    actualDamage: 7,
    ...overrides,
  };
}

function foldedCombatant() {
  return {
    name: SPIRIT,
    type: 'npc',
    currentHp: 38,
    maxHp: 45,
    actions: [
      { name: 'Slam', attack_bonus: 11, damage_dice_primary: '1d8+4+5', damage_type_primary: 'Bludgeoning', reach: '5 ft.' },
    ],
    reactions: [{ ...LASH_ACTION, damage_dice_primary: null }],
  };
}

function csWith(round = 1, extra = []) {
  return { round, creatures: [{ name: BANDIT, type: 'npc', currentHp: 11, maxHp: 11, ac: 12 }, foldedCombatant(), ...extra] };
}

function makeDeps({ store = {}, last = lastAttack(), cs = csWith(1), armed = { name: BANDIT }, handleAttack = vi.fn() } = {}) {
  const state = { ...store };
  const logs = [];
  const order = [];
  const deps = {
    findLastAttack: vi.fn(async () => last),
    getCombatContext: vi.fn(async () => cs),
    getRuntimeValue: vi.fn((key, prop) => state[`${key}.${prop}`] ?? (key === 'campaign' && prop === 'lastAttack' ? last : null)),
    setRuntimeValue: vi.fn(async (key, prop, value) => { order.push(`${key}.${prop}`); state[`${key}.${prop}`] = value; }),
    addEntry: vi.fn(async (campaign, entry) => { logs.push(entry); }),
    getTarget: () => armed,
    handleAttack,
  };
  return { state, logs, order, deps };
}

describe('MA-0516 disk fixture — Construct Spirit (Clay) Berserk Lashing', () => {
  it('reactions[0] verbatim full row + registry arms effect "attack"', () => {
    expect(LASH_ACTION).toEqual({
      name: 'Berserk Lashing',
      description: 'Trigger: The spirit takes damage from a creature. Response: The spirit makes a Slam attack against that creature if possible, or the spirit moves up to half its Speed toward that creature without provoking Opportunity Attacks.',
      attack_bonus: null,
      reach: '5 ft.',
      damage_dice_primary: null,
      damage_type_primary: null,
      usage: 'At Will',
      uses: 999,
      maxUses: 999,
      automation: { type: 'reaction', trigger: 'damage_taken', effect: 'attack', attack: 'Slam' },
    });
    expect(getGatedMonsterReaction(LASH_ACTION)).toEqual({ effect: 'attack', trigger: 'damage_taken', label: 'Berserk Lashing', icon: 'fa-hand-fist' });
  });
});

describe('MA-0516 attackReactionIdentityRefusal — damaged-target identity gate', () => {
  it.each([
    ['weapon damage dealt to the spirit arms', lastAttack(), null],
    ['spell leg arms when actualDamage is undefined (primaryDamage)', lastAttack({ actualDamage: undefined, primaryDamage: 9 }), null],
    ['secondary leg sums when primary is 0', lastAttack({ actualDamage: undefined, primaryDamage: 0, secondaryDamage: 4 }), null],
    ['?? collision: actualDamage 0 hides primaryDamage 9 — 0 refuses', lastAttack({ actualDamage: 0, primaryDamage: 9 }), 'damage'],
    ['zero damage refuses', lastAttack({ actualDamage: 0, primaryDamage: 0 }), 'damage'],
    ['resolved stamp refuses refire on the same event', lastAttack({ berserkLashingResolved: true }), 'reacted'],
    ['self-damage refuses (distinct creature required)', lastAttack({ attackerName: SPIRIT }), 'attacker'],
    ['no identifiable attacker refuses', lastAttack({ attackerName: null }), 'attacker'],
    ['another creature was the damaged target', lastAttack({ targetName: 'ElderPaladin' }), 'trigger'],
    ['no lastAttack event at all', null, 'trigger'],
  ])('%s', (_label, input, expected) => {
    expect(attackReactionIdentityRefusal(input, SPIRIT)).toBe(expected);
  });
});

describe('MA-0516 attackReactionGate — round latch + At Will uses', () => {
  it.each([
    ['fresh armed event passes and carries the attacker', { currentRound: 2 }, null],
    ['1/round latch refuses a second click in the same round', { currentRound: 2, usedRound: 2 }, 'round'],
    ['next round re-arms (raw-unlimited)', { currentRound: 3, usedRound: 2 }, null],
    ['At Will sentinel never exhausts (MA-0006/0341 honest unlimited)', { currentRound: 3, storedUses: { attack: 998 } }, null],
    ['FICTION: attack:999 hits the maxUses-999 ceiling (pins reactionMaxUses read)', { currentRound: 3, storedUses: { attack: 999 } }, 'uses'],
    ['FICTION/default-collision: round 0 skips the round>0 latch with default usedRound 0', { currentRound: 0, usedRound: 0 }, null],
    ['identity refusal delegates (table above owns the legs)', { currentRound: 2, lastAttack: lastAttack({ targetName: 'ElderPaladin' }) }, 'trigger'],
  ])('%s', (_label, over, expected) => {
    const gate = attackReactionGate({ lastAttack: lastAttack(), monsterName: SPIRIT, currentRound: 2, storedUses: {}, usedRound: 0, action: LASH_ACTION, ...over });
    if (expected === null) {
      expect(gate.ok).toBe(true);
      expect(gate.attackerName).toBe(BANDIT);
    } else {
      expect(gate.ok).toBe(false);
      expect(gate.reason).toBe(expected);
    }
  });

  // fixpass#1174 S107 — the corrupt-round data hole refuses LOUD at the gate
  // (#1170 S106 round-latch family, attack-reaction/Berserk Lashing face). The
  // retired `|| 0` tail laundered NaN → 0: `round > 0` FALSE → the round-latch
  // gate SKIPPED (fail-open) and the raw corrupt round rode the latch
  // (permanent fail-open). Census: the sole producer (dispatcher `Number(cs?.round
  // ?? 1)`) never hands a non-finite round on a healthy face — corrupt-only.
  // NOTE the table's round-0 row above stays a CONTROL: finite 0 rides through
  // the guard byte-identically (the tail was IDENTITY for 0). Direct RAW calls.
  // Mutant: restore `|| 0` → the corrupt row proceeds (ok:true) → every
  // assertion reddens. ONE representative row: NaN, 'abc' and undefined all
  // coerce to NaN through the identical Number.isFinite guard — one branch,
  // one catcher; three coercion faces were noise.
  it('corrupt currentRound (undefined — the NaN family: NaN/\'abc\' coerce identically) — round_corrupt refusal + loud console.error', () => {
    const currentRound = undefined;
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const gate = attackReactionGate({ lastAttack: lastAttack(), monsterName: SPIRIT, currentRound, storedUses: {}, usedRound: 0, action: LASH_ACTION });
      expect(gate.ok).toBe(false);
      expect(gate.reason).toBe('round_corrupt');
      expect(gate.message).toBe('the combat round is unreadable — nothing rolled, nothing spent.');
      expect(errSpy).toHaveBeenCalledTimes(1);
      expect(errSpy).toHaveBeenCalledWith(
        '[MA-0516] Berserk Lashing (attack reaction) — corrupt combat round (non-finite currentRound); refusing the press, zero writes (never launder):',
        { monsterName: SPIRIT, currentRound },
      );
    } finally {
      errSpy.mockRestore();
    }
  });
});

describe('MA-0516 attackReactionSlamRow + attackReactionFoldCheck — folded summon rows only', () => {
  it('finds the folded Slam row by automation.attack name; other rows are null', () => {
    expect(attackReactionSlamRow({ action: LASH_ACTION, combatant: foldedCombatant() })).toMatchObject({ attack_bonus: 11, damage_dice_primary: '1d8+4+5' });
    expect(attackReactionSlamRow({ action: LASH_ACTION, combatant: { actions: [{ name: 'Horn' }] } })).toBeNull();
  });

  it.each([
    ['folded caster row folds exact (+11 / 1d8+4+5 Bludgeoning)', { name: 'Slam', attack_bonus: 11, damage_dice_primary: '1d8+4+5', damage_type_primary: 'Bludgeoning' }, { attackBonus: 11, formula: '1d8+4+5', damageType: 'Bludgeoning' }],
    ['missing damage_type defaults Bludgeoning', { name: 'Slam', attack_bonus: 11, damage_dice_primary: '1d8+4+5', damage_type_primary: null }, { attackBonus: 11, formula: '1d8+4+5', damageType: 'Bludgeoning' }],
    ['no Slam row — never a false +0 auto-hit (MA-0286)', null, 'fold'],
    ['fix#39 hinge flipped — attack_bonus:null strict-presence guard folds-refuses (was Number(null)=0 +0 auto-hit TRIPWIRE, violates the MA-0286 never-bake-a-false-+0 promise)', { name: 'Slam', attack_bonus: null, damage_dice_primary: '1d8+4+5' }, 'fold'],
    ["attack_bonus:'' empty string — distinct arm from null AND from authored 0, folds-refuses (Number('')=0 would be finite)", { name: 'Slam', attack_bonus: '', damage_dice_primary: '1d8+4+5' }, 'fold'],
    ["attack_bonus:'junk' non-numeric — unfolded, folds-refuses", { name: 'Slam', attack_bonus: 'junk', damage_dice_primary: '1d8+4+5' }, 'fold'],
    ["attack_bonus:'3' numeric-string still folds +3 (pre-fix behavior byte-exact preserved)", { name: 'Slam', attack_bonus: '3', damage_dice_primary: '1d8+4+5' }, { attackBonus: 3, formula: '1d8+4+5', damageType: 'Bludgeoning' }],
    ['attack_bonus:0 authored zero folds +0 (MA-0762 Gas Spore Touch precedent — authored zero is a real bonus, null/empty is not)', { name: 'Slam', attack_bonus: 0, damage_dice_primary: '1d8+4+5' }, { attackBonus: 0, formula: '1d8+4+5', damageType: 'Bludgeoning' }],
    ['unfolded token dice "+spell level"', { name: 'Slam', attack_bonus: 11, damage_dice_primary: '1d8+4+spell level' }, 'fold'],
    ['bonus folded but dice missing', { name: 'Slam', attack_bonus: 11, damage_dice_primary: null }, 'fold'],
  ])('%s', (_label, slamRow, expected) => {
    const fold = attackReactionFoldCheck(slamRow);
    if (expected === 'fold') expect(fold.reason).toBe('fold');
    else expect(fold).toEqual(expected);
  });
});

describe('MA-0516 attackReactionFireCheck — RAW slams THAT creature', () => {
  it.each([
    ['armed target is the triggering attacker — folds spec', { armed: { name: BANDIT } }, null],
    ['armed bystander refuses (RAW targets the attacker)', { armed: { name: 'Knight' } }, 'target'],
    ['no armed target refuses', { armed: null }, 'target'],
    ['unfolded combatant AND wrong armed → fold refusal wins (fold precedes target — the summon-path problem is the real blocker, the GM must not be told to arm the attacker)', { combatant: { actions: [{ name: 'Slam', attack_bonus: null, damage_dice_primary: '1d8+4+spell level' }] }, armed: { name: 'Knight' } }, 'fold'],
  ])('%s', (_label, over, expected) => {
    const spec = attackReactionFireCheck({ action: LASH_ACTION, combatant: foldedCombatant(), armed: { name: BANDIT }, attackerName: BANDIT, monsterName: SPIRIT, ...over });
    if (expected) expect(spec.reason).toBe(expected);
    else expect(spec).toMatchObject({ attackBonus: 11, formula: '1d8+4+5', damageType: 'Bludgeoning' });
  });
});

describe('MA-0516 resolveMonsterGatedReaction — attack branch', () => {
  it('fires the folded Slam at the triggering attacker: latch+spend+stamp awaited BEFORE handleAttack routing, ability_use logged', async () => {
    const { state, logs, order, deps } = makeDeps({
      handleAttack: vi.fn(() => { order.push('handleAttack'); }),
    });
    const result = await resolveMonsterGatedReaction({ action: LASH_ACTION, monsterName: SPIRIT, campaignName: CAMPAIGN, deps });
    expect(result.ok).toBe(true);
    expect(deps.handleAttack).toHaveBeenCalledWith('Berserk Lashing (Slam)', 11, {
      name: 'Berserk Lashing (Slam)',
      damage_dice_primary: '1d8+4+5',
      damage_type_primary: 'Bludgeoning',
      reach: '5 ft.',
      description: null,
    });
    expect(order).toEqual([
      `${SPIRIT}._attack_usedRound`,
      `${SPIRIT}.${MONSTER_REACTION_USES_KEY}`,
      'campaign.lastAttack',
      'handleAttack',
    ]);
    expect(state[`${SPIRIT}._attack_usedRound`]).toBe(1);
    expect(state[`${SPIRIT}.${MONSTER_REACTION_USES_KEY}`]).toEqual({ attack: 1 });
    expect(state['campaign.lastAttack'].berserkLashingResolved).toBe(true);
    expect(state['campaign.lastAttack'].lashedBy).toBe(SPIRIT);
    expect(state['campaign.lastAttack'].lashedTarget).toBe(BANDIT);
    const spend = logs.find(e => e.type === 'ability_use');
    expect(spend.abilityName).toBe('Berserk Lashing');
    expect(spend.description).toContain(BANDIT);
    expect(spend.description).toContain('+11');
    expect(spend.description).toContain('1d8+4+5');
  });

  it('gate refusal (resolveMonsterAttackReaction gate arm) logs berserk_lashing_refused with ZERO writes', async () => {
    const handleAttack = vi.fn();
    const { logs, order, deps } = makeDeps({ handleAttack, last: lastAttack({ targetName: 'ElderPaladin' }) });
    const result = await resolveMonsterGatedReaction({ action: LASH_ACTION, monsterName: SPIRIT, campaignName: CAMPAIGN, deps });
    expect(result.ok).toBe(false);
    expect(handleAttack).not.toHaveBeenCalled();
    expect(order).toEqual([]);
    expect(logs[0].automationType).toBe('berserk_lashing_refused');
    expect(logs[0].description).toContain('(trigger)');
  });

  it('fire-check refusal (resolveMonsterAttackReaction fire arm) armed bystander — nothing spent, attacker named', async () => {
    const handleAttack = vi.fn();
    const { logs, order, deps } = makeDeps({ handleAttack, armed: { name: 'Knight' } });
    const result = await resolveMonsterGatedReaction({ action: LASH_ACTION, monsterName: SPIRIT, campaignName: CAMPAIGN, deps });
    expect(result.ok).toBe(false);
    expect(result.message).toMatch(/must Slam the creature that damaged it/i);
    expect(handleAttack).not.toHaveBeenCalled();
    expect(order).toEqual([]);
    expect(logs[0].automationType).toBe('berserk_lashing_refused');
    expect(logs[0].description).toContain(BANDIT);
  });
});
