// @maintained-by-ai 2026-12-12
/* ------------------------------------------------------------------ */
/*  noSavePath.js module-direct lane — SOLE runner of the module's    */
/*  internals (every hub lane vi.mock('./noSavePath.js') wholesale,   */
/*  grep-verified). Production call site: execution/index.js no-dc    */
/*  damage branch, single-object arg; the hub ignores the return.     */
/*                                                                    */
/*  DISK LAW (#1454/#1468, fix#121(e)): cantrip damage is a           */
/*  CHARACTER-level ladder — 5e damage_at_character_level, 2024       */
/*  damage_at_slot_level, both {1|0,5,11,17}. The hub bakes           */
/*  finalFormula and this module rolls the damage side, both at       */
/*  playerStats.level — the two faces CONVERGE on one level source    */
/*  (convergence pin: T8 row 2). fixpass#951: the PRODUCTION STAMP   */
/*  shape ({level: rung, baseLevel: 0} — useSpellMetamagicGates.js   */
/*  :299/:397, SpellDetailPopup.jsx:590) converges at its STAMP rung */
/*  (T8 rows 5+6); pre-fix it fell to the ladder first key and the  */
/*  Potent Cantrip miss-half under-reported. Ladder fallback         */
/*  semantics are owned by core/spellDamageUtils.test.js; only the   */
/*  pass-through quirk stays here (T8 row 3: no '|| 1' level         */
/*  swallow in this module).                                         */
/*                                                                    */
/*  fix#303 (#1488): the spell.damage.formula arm was disk-dead       */
/*  (zero rows on disk/campaigns, zero builder producers) and removed; */
/*  T6 row 2 is its inertness guard — an injected formula key provably */
/*  never reaches the roll. Magic-missile delegation (:74, null byte) */
/*  is owned here (T7, cited by spellCastService.missile.test.js);    */
/*  full missile arithmetic lives in spellCastService.missile.test.js */
/*  and helpers-magicMissile.test.js — never re-pin here.             */
/*                                                                    */
/*  Mocked: diceRoller.rollExpression, buffService innate gate,       */
/*  ./helpers (MM pair), spiritualWeaponService. REAL:                */
/*  spellDamageUtils.resolveSpellDamageAtLevel — ladder resolution is */
/*  this lane's behavioral core and is never mocked.                  */
/*                                                                    */
/*  FIXTURE PROVENANCE: ACID/FB5/FB24/EB5/SW/MM are full disk rows    */
/*  (both rulesets, read programmatically). Synthetics FrostLance/    */
/*  FrostRay/SpiritualSteed document disk-unreachable arms, justified */
/*  inline. Campaign lockdown: 'test-campaign'. NO-CLOCK: no timers,  */
/*  no Date.                                                           */
/* ------------------------------------------------------------------ */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../dice/diceRoller.js', () => ({
  rollExpression: vi.fn(),
}));

vi.mock('../../../../combat/buffs/buffService.js', () => ({
  isInnateSorceryActive: vi.fn().mockReturnValue(false),
}));

vi.mock('./helpers.js', () => ({
  isMagicMissile: vi.fn().mockReturnValue(false),
  executeMagicMissile: vi.fn(),
}));

vi.mock('../../../features/spiritualWeaponService.js', () => ({
  activateSpiritualWeaponForce: vi.fn().mockResolvedValue(undefined),
}));

import { rollExpression } from '../../../../dice/diceRoller.js';
import { isInnateSorceryActive } from '../../../../combat/buffs/buffService.js';
import { isMagicMissile, executeMagicMissile } from './helpers.js';
import { activateSpiritualWeaponForce } from '../../../features/spiritualWeaponService.js';
import { handleNoSavePath } from './noSavePath.js';

const readDisk = (p) => JSON.parse(readFileSync(join(process.cwd(), p), 'utf8'));
const spells5e = readDisk('public/data/spells.json');
const spells2024 = readDisk('public/data/2024/spells.json');
const spellByName = (list, name) => {
  const sp = list.find((s) => s.name === name);
  if (!sp) throw new Error(`disk row missing: ${name}`);
  return sp;
};

const ACID = spellByName(spells5e, 'Acid Arrow');
const FB5 = spellByName(spells5e, 'Fire Bolt');
const FB24 = spellByName(spells2024, 'Fire Bolt');
const EB5 = spellByName(spells5e, 'Eldritch Blast');
const SW = spellByName(spells5e, 'Spiritual Weapon');
const MM = spellByName(spells5e, 'Magic Missile');
// fixpass#300 (#22): the ONLY damage+heal row on either disk — its
// 'half_damage' dynamic-heal token rides the attack context (T1b).
const VT = spellByName(spells2024, 'Vampiric Touch');

// Disk-drift alarms at module scope: every fixture byte this lane consumes must
// still match disk (and the sibling cites). Fails once, loudly, before any test runs.
expect(ACID.level).toBe(2);
expect(ACID.attack_type).toBe('ranged');
expect(ACID.school).toBe('Evocation');
expect(ACID.damage.damage_at_slot_level['2']).toBe('4d4');
expect(ACID.dc).toBeUndefined(); // no-dc disk row => hub reaches noSavePath live
expect(FB5.level).toBe(0);
expect(FB5.damage.damage_at_character_level).toStrictEqual({ 1: '1d10', 5: '2d10', 11: '3d10', 17: '4d10' });
expect(FB24.damage.damage_at_slot_level).toStrictEqual({ 0: '1d10', 5: '2d10', 11: '3d10', 17: '4d10' });
expect(EB5.damage.damage_at_character_level).toStrictEqual({ 1: '1d10', 5: '2d10', 11: '3d10', 17: '4d10' });
expect(SW.level).toBe(2);
expect(SW.damage.damage_at_slot_level['2']).toBe('1d8');

const CAMPAIGN = 'test-campaign';
const ROLL_STUB = Object.freeze({ total: 8, rolls: Object.freeze([7, 1]), modifier: 1 });

// Exact key set buildNoSaveAttackContext emits for metaCtx {} (no fabricated keys;
// psychic-optin.test.js lists the hub-spread superset of the same builder).
// fixpass#300 (#22): 'dynamicHealToken' joined the contract — the row's
// 'half_damage' dynamic-heal token at the cast slot level rides the attack
// context to the post-damage chokepoint (null = no heal ladder, byte-inert).
const BASE_KEYS = [
  'attackName', 'targetName', 'attackerName', 'damageType',
  'autoDamageFormula', 'autoDamageName', 'spellName', 'autoDamageSchool',
  'overchannelActive', 'overchannelUseCount', 'overchannelSpellLevel',
  'autoDamageRollResult', 'dynamicHealToken', 'isCantrip', 'playerStats',
].sort();

function deps(over = {}) {
  return {
    spell: ACID,
    metaCtx: {},
    playerStats: { name: 'TestCleric', level: 6 },
    campaignName: CAMPAIGN,
    mapName: null,
    characters: [],
    getTargetInfo: vi.fn(async () => ({ name: 'Orc' })),
    rollAttack: vi.fn(),
    spellToHit: 5,
    damageType: '',
    ...over,
  };
}

async function cast(over = {}) {
  const d = deps(over);
  const result = await handleNoSavePath(d);
  return { result, d };
}

// The rollAttack call shape (spell.name, spellToHit, attackCtx) is this module's
// primary output contract — the hub lanes mock noSavePath wholesale, so the arity
// pin lives here and nowhere else.
function capturedCtx(rollAttack, callIndex = 0) {
  expect(rollAttack).toHaveBeenCalledTimes(callIndex + 1);
  const args = rollAttack.mock.calls[callIndex];
  expect(args).toHaveLength(3);
  return args;
}

describe('handleNoSavePath — module-direct lane (sole runner)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(isMagicMissile).mockReturnValue(false);
    vi.mocked(isInnateSorceryActive).mockReturnValue(false);
    vi.mocked(rollExpression).mockReturnValue(ROLL_STUB);
  });

  it('T1 golden hub-shaped cast: exact attackCtx contract, ladder rolled once caster-side, frozen roll result passed by identity', async () => {
    const { result, d } = await cast();
    expect(result).toBeUndefined(); // normal path resolves undefined (contrast T5 guard / T7 missile null)
    const [attackName, spellToHit, ctx] = capturedCtx(d.rollAttack);
    expect(attackName).toBe('Acid Arrow');
    expect(spellToHit).toBe(5); // verbatim passthrough
    expect(ctx).toEqual({
      attackName: 'Acid Arrow',
      targetName: 'Orc',
      attackerName: 'TestCleric',
      damageType: 'Acid', // caller '' || disk damage_type
      autoDamageFormula: '4d4', // finalFormula defaults to the resolved roll byte
      autoDamageName: 'Acid Arrow',
      spellName: 'Acid Arrow',
      autoDamageSchool: 'Evocation',
      overchannelActive: false,
      overchannelUseCount: 0,
      overchannelSpellLevel: 2, // no slotLevel -> spell.level
      autoDamageRollResult: ROLL_STUB,
      dynamicHealToken: null, // no heal ladder on the row — byte-inert
      isCantrip: false,
      playerStats: d.playerStats,
    });
    expect(Object.keys(ctx).sort()).toEqual(BASE_KEYS); // no fabricated keys when metaCtx {}
    expect(ctx.autoDamageRollResult).toBe(ROLL_STUB); // identity + frozen => purity, never mutated
    expect(ctx.playerStats).toBe(d.playerStats);
    // the resolved ladder byte, rolled exactly once, no options arg
    expect(rollExpression).toHaveBeenCalledTimes(1);
    expect(rollExpression).toHaveBeenCalledWith('4d4');
    expect(activateSpiritualWeaponForce).not.toHaveBeenCalled(); // non-caster never activates
    // order: target resolves before the roll before the attack
    expect(d.getTargetInfo.mock.invocationCallOrder[0]).toBeLessThan(rollExpression.mock.invocationCallOrder[0]);
    expect(rollExpression.mock.invocationCallOrder[0]).toBeLessThan(d.rollAttack.mock.invocationCallOrder[0]);

    // QUIRK (silent-undefined ?.): getTargetInfo resolving undefined still rolls, targetName undefined
    const { d: d2 } = await cast({ getTargetInfo: vi.fn(async () => undefined) });
    expect(capturedCtx(d2.rollAttack)[2].targetName).toBeUndefined();
  });

  // fixpass#300 (#22 warMagic trio — ruling A): the dynamic-heal token PRODUCER
  // leg. Vampiric Touch's 'half_damage' heal token rides the attack context at
  // the CAST slot level (metaCtx.slotLevel wins, else spell.level) to the
  // post-damage chokepoint. The resolver itself (dynamicHeal.test.js) is the
  // REAL module here — never mocked (same posture as resolveSpellDamageAtLevel).
  it('T1b dynamicHealToken producer: the VT disk row transports "half_damage" at the cast slot level', async () => {
    const { d } = await cast({ spell: VT });
    const [, , ctx] = capturedCtx(d.rollAttack);
    expect(ctx.dynamicHealToken).toBe('half_damage'); // spell.level 3 → exact tier
    expect(Object.keys(ctx).sort()).toEqual(BASE_KEYS); // no extra keys

    // upcast face: metaCtx.slotLevel wins over spell.level (slot 6 tier)
    const { d: d2 } = await cast({ spell: VT, metaCtx: { slotLevel: 6 } });
    expect(capturedCtx(d2.rollAttack)[2].dynamicHealToken).toBe('half_damage');

    // heal-only rows never reach this lane (no formula → runNoDamagePath), but
    // the producer law holds if one ever did: the token transports verbatim.
    const { d: d3 } = await cast({ spell: { ...VT, level: 3, damage: undefined, heal_at_slot_level: { 3: '1d8 + MOD' } } });
    expect(capturedCtx(d3.rollAttack)[2].dynamicHealToken).toBe('1d8 + MOD');
  });

  it('T2 damageType channel: caller param overrides the disk byte; attack_type-only row passes the guard with undefined type and empty formula', async () => {
    const { d } = await cast({ damageType: 'Cold' });
    expect(capturedCtx(d.rollAttack)[2].damageType).toBe('Cold');

    // synthetic FrostLance — disk-unreachable arm (attack_type present, damage absent):
    // passes the guard, rolls the '' terminal, never consults a ladder.
    const { result, d: d2 } = await cast({
      spell: { name: 'Frost Lance', level: 1, school: 'Evocation', attack_type: 'melee' },
      damageType: undefined,
    });
    expect(result).toBeUndefined();
    const [, , ctx] = capturedCtx(d2.rollAttack);
    expect(ctx.damageType).toBeUndefined();
    expect(ctx.autoDamageFormula).toBe('');
    expect(rollExpression).toHaveBeenCalledTimes(2); // one per cast
    expect(rollExpression).toHaveBeenLastCalledWith(''); // the '' terminal reaches the roll verbatim
  });

  it('T3 two-channel formula contract: metaCtx.finalFormula lands in autoDamageFormula while the roll gets the overchannelFormula byte, with the overchannel tuple', async () => {
    const metaCtx = {
      finalFormula: '5d4 + 2', overchannelFormula: '4d4 + 2',
      overchannelActive: true, overchannelUseCount: 1, slotLevel: 3, metamagicHeighten: true,
    };
    const { d } = await cast({ metaCtx });
    const [, , ctx] = capturedCtx(d.rollAttack);
    // the roll side uses the OVERCHANNEL formula, never finalFormula (byte-distinct fixtures)
    expect(rollExpression).toHaveBeenCalledTimes(1);
    expect(rollExpression).toHaveBeenCalledWith('4d4 + 2');
    expect(ctx.autoDamageFormula).toBe('5d4 + 2');
    expect(ctx.overchannelActive).toBe(true);
    expect(ctx.overchannelUseCount).toBe(1);
    expect(ctx.overchannelSpellLevel).toBe(3); // slotLevel wins over spell.level
    expect(ctx.metamagicHeighten).toBe(true); // the heighten gate adds the key
    expect(Object.keys(ctx).sort()).toEqual([...BASE_KEYS, 'finalFormula', 'overchannelFormula', 'slotLevel', 'metamagicHeighten'].sort());

    // second cast: no heighten in metaCtx -> key ABSENT; slot fallback = spell.level
    const { d: d2 } = await cast({});
    const ctx2 = capturedCtx(d2.rollAttack)[2];
    expect(ctx2.overchannelSpellLevel).toBe(2);
    expect(Object.keys(ctx2).sort()).toEqual(BASE_KEYS);
  });

  it('T4 innate sorcery advantage: gated on (playerStats.name, campaignName); an existing forcedMode is never overridden', async () => {
    vi.mocked(isInnateSorceryActive).mockReturnValue(true);
    const { d } = await cast({});
    expect(isInnateSorceryActive).toHaveBeenCalledWith('TestCleric', CAMPAIGN);
    const ctx = capturedCtx(d.rollAttack)[2];
    expect(ctx.forcedMode).toBe('advantage');
    expect(Object.keys(ctx).sort()).toEqual([...BASE_KEYS, 'forcedMode'].sort()); // adds exactly one key

    // existing forcedMode survives untouched (the ||-guard short-circuits)
    const { d: d2 } = await cast({ metaCtx: { forcedMode: 'disadvantage' } });
    const ctx2 = capturedCtx(d2.rollAttack)[2];
    expect(ctx2.forcedMode).toBe('disadvantage');
    expect(Object.keys(ctx2).sort()).toEqual([...BASE_KEYS, 'forcedMode'].sort());
  });

  it('T5 zero-content guard returns implicit undefined with every collaborator untouched (the null-byte contrast is T7)', async () => {
    for (const spell of [
      { name: 'Guard Gate', level: 1, school: 'Abjuration' }, // both falsy (undefined)
      { name: 'Guard Gate', level: 1, school: 'Abjuration', attack_type: '', damage: '' }, // falsy triple: '' both
    ]) {
      const { result, d } = await cast({ spell });
      expect(result).toBeUndefined(); // implicit undefined, NOT the missile null byte
      expect(d.getTargetInfo).not.toHaveBeenCalled();
      expect(rollExpression).not.toHaveBeenCalled();
      expect(d.rollAttack).not.toHaveBeenCalled();
      expect(isInnateSorceryActive).not.toHaveBeenCalled();
      expect(activateSpiritualWeaponForce).not.toHaveBeenCalled();
    }
  });

  it('T6 formula priority chain: metaCtx.overchannelFormula > caster ladder > empty terminal (+ deleted-formula-arm inertness guard)', async () => {
    const rows = [
      { // overchannel formula beats the caster-level ladder it would otherwise resolve
        spell: FB5, playerStats: { name: 'TestSorcerer', level: 6 }, metaCtx: { overchannelFormula: '4d10 + 4' },
        rollArg: '4d10 + 4', auto: '4d10 + 4', damageType: 'Fire', isCantrip: true,
      },
      { // DELETED-ARM INERTNESS GUARD (fix#303): an injected spell.damage.formula key on a real
        // disk row provably never reaches the roll — the ladder wins. level: undefined rides the
        // ladder first-key fallback (owned by spellDamageUtils.test.js) and baseLevel: 0 fires
        // the isCantrip OR-arm (live stamp shape: SpellDetailPopup / spellPreparationService).
        spell: { ...FB5, level: undefined, baseLevel: 0, damage: { ...FB5.damage, formula: '3d6 + 1' } },
        playerStats: { name: 'TestSorcerer', level: 6 }, metaCtx: {},
        rollArg: '1d10', auto: '1d10', damageType: 'Fire', isCantrip: true,
      },
      { // caster ladder — disk Eldritch Blast at level 12
        spell: EB5, playerStats: { name: 'TestWarlock', level: 12 }, metaCtx: {},
        rollArg: '3d10', auto: '3d10', damageType: 'Force', isCantrip: true,
      },
      { // terminal: damage block without any ladder -> '' reaches rollExpression verbatim
        spell: { name: 'Frost Ray', level: 1, school: 'Evocation', attack_type: 'ranged', damage: { damage_type: 'Cold' } },
        playerStats: { name: 'TestWizard', level: 3 }, metaCtx: {},
        rollArg: '', auto: '', damageType: 'Cold', isCantrip: false,
      },
    ];
    for (const [i, row] of rows.entries()) {
      rollExpression.mockClear();
      const { d } = await cast({ spell: row.spell, playerStats: row.playerStats, metaCtx: row.metaCtx });
      expect(rollExpression, `row ${i}`).toHaveBeenCalledTimes(1);
      expect(rollExpression, `row ${i}`).toHaveBeenCalledWith(row.rollArg); // exact byte
      const ctx = capturedCtx(d.rollAttack)[2];
      expect(ctx.autoDamageFormula, `row ${i}`).toBe(row.auto);
      expect(ctx.damageType, `row ${i}`).toBe(row.damageType);
      expect(ctx.isCantrip, `row ${i}`).toBe(row.isCantrip);
    }
  });

  it('T7 magic-missile delegation gate (cited by spellCastService.missile.test.js): exact forward tuple, swallowed rollDamage stub, returns null, everything else untouched', async () => {
    vi.mocked(isMagicMissile).mockReturnValue(true);
    const metaCtx = { slotLevel: 2 };
    const { result, d } = await cast({ spell: MM, metaCtx, damageType: 'Force' });
    expect(result).toBeNull(); // explicit null byte — distinct from the guard's undefined
    expect(executeMagicMissile).toHaveBeenCalledTimes(1);
    const [spelled, passedCtx, services] = executeMagicMissile.mock.calls[0];
    expect(spelled).toBe(MM);
    expect(passedCtx).toBe(metaCtx); // metaCtx forwarded by identity, untouched
    expect(Object.keys(services).sort()).toEqual(['campaignName', 'characters', 'getTargetInfo', 'mapName', 'playerStats', 'rollDamage']);
    expect(services.playerStats).toBe(d.playerStats);
    expect(services.getTargetInfo).toBe(d.getTargetInfo);
    expect(services.characters).toBe(d.characters);
    expect(services.campaignName).toBe(CAMPAIGN);
    expect(services.mapName).toBeNull();
    expect(typeof services.rollDamage).toBe('function');
    expect(services.rollDamage()).toBeUndefined(); // the swallowed stub (#1480), not the hub's real rollDamage
    // the gate returns before everything else: target, dice, innate and attack all untouched
    expect(d.rollAttack).not.toHaveBeenCalled();
    expect(rollExpression).not.toHaveBeenCalled();
    expect(d.getTargetInfo).not.toHaveBeenCalled();
    expect(isInnateSorceryActive).not.toHaveBeenCalled();
  });

  it('T8 cantrip ladder resolves at caster level on BOTH ruleset disk rows AND the production stamp shape, with the hub bake-roll convergence and the undefined-level pass-through quirk', async () => {
    // row 1: 5e Fire Bolt, caster 6 -> ladder by playerStats.level: '2d10'
    const { d } = await cast({ spell: FB5, playerStats: { name: 'TestWizard', level: 6 } });
    expect(rollExpression).toHaveBeenCalledWith('2d10');
    const ctx = capturedCtx(d.rollAttack)[2];
    expect(ctx.autoDamageFormula).toBe('2d10');
    expect(ctx.damageType).toBe('Fire');
    expect(ctx.isCantrip).toBe(true); // level===0 OR-arm
    expect(ctx.overchannelSpellLevel).toBe(0); // no slotLevel -> spell.level 0 (a zero byte, not swallowed)

    // row 2: PRODUCTION HUB SHAPE — the hub stamps metaCtx.finalFormula resolved at
    // caster level (fix#121(e) convergence), so bake and roll feed the SAME byte.
    // The retired spell.level||1 bake fed '1d10' here and the mismatch stood RED.
    rollExpression.mockClear();
    const { d: d2 } = await cast({ spell: FB5, playerStats: { name: 'TestWizard', level: 6 }, metaCtx: { finalFormula: '2d10' } });
    expect(rollExpression).toHaveBeenCalledWith('2d10');
    const ctx2 = capturedCtx(d2.rollAttack)[2];
    expect(ctx2.autoDamageFormula).toBe('2d10'); // baked side byte
    expect(ctx2.autoDamageRollResult).toBe(ROLL_STUB); // rolled side fed the same byte
    expect(ctx2.autoDamageFormula).toBe(rollExpression.mock.calls[0][0]); // convergence pin (#1454)

    // row 3: undefined caster level — this module has NO '|| 1' swallow of its own;
    // the value passes through to the ladder, which falls back to its FIRST KEY.
    rollExpression.mockClear();
    await cast({ spell: FB5, playerStats: { name: 'TestWizard', level: undefined } });
    expect(rollExpression).toHaveBeenCalledWith('1d10');

    // row 4: 2024 Fire Bolt (slot-ladder shape), caster 17 -> top tier '4d10'
    rollExpression.mockClear();
    await cast({ spell: FB24, playerStats: { name: 'TestWizard', level: 17 } });
    expect(rollExpression).toHaveBeenCalledWith('4d10');

    // rows 5+6 (fixpass#951): the PRODUCTION STAMP shape — {level: rung,
    // baseLevel: 0} (useSpellMetamagicGates.js:299/:397, SpellDetailPopup.jsx:590).
    // Pre-fix the stamped shape fell to the ladder FIRST KEY ('1d10') while the
    // hub bake (metaCtx.finalFormula) carried the character-level rung — the
    // roll-side byte diverged and the Potent Cantrip miss-half under-reported
    // at every CL≥5 breakpoint. The stamp rung now converges with the bake.
    rollExpression.mockClear();
    const { d: d5 } = await cast({ spell: { ...FB5, level: 11, baseLevel: 0 }, playerStats: { name: 'TestWizard', level: 11 }, metaCtx: { finalFormula: '3d10' } });
    expect(rollExpression).toHaveBeenCalledWith('3d10');
    const ctx5 = capturedCtx(d5.rollAttack)[2];
    expect(ctx5.autoDamageFormula).toBe('3d10'); // hub-baked CL rung byte
    expect(ctx5.autoDamageRollResult).toBe(ROLL_STUB); // rolled side fed the same rung
    expect(ctx5.autoDamageFormula).toBe(rollExpression.mock.calls[0][0]); // convergence pin — stamp shape

    rollExpression.mockClear();
    const { d: d6 } = await cast({ spell: { ...FB24, level: 17, baseLevel: 0 }, playerStats: { name: 'TestWizard', level: 17 } });
    expect(rollExpression).toHaveBeenCalledWith('4d10'); // 2024 slot-ladder stamp → top rung
    expect(capturedCtx(d6.rollAttack)[2].autoDamageFormula).toBe('4d10'); // pure fallback face (no hub bake)
  });

  it('T9 spiritual-weapon activation (SP-112): index-or-name OR-gate arms, exact force tuple, activation awaited BEFORE the roll and the attack', async () => {
    const rows = [
      { spell: SW, metaCtx: { slotLevel: 4, finalFormula: '2d8' }, slotLevel: 4, formula: '2d8' }, // disk row, both arms
      { spell: { ...SW, name: 'Custom Spectral Mace' }, metaCtx: {}, slotLevel: 2, formula: '1d8' }, // index arm alone
      { spell: { ...SW, index: undefined }, metaCtx: {}, slotLevel: 2, formula: '1d8' }, // name arm alone
    ];
    for (const [i, row] of rows.entries()) {
      activateSpiritualWeaponForce.mockClear();
      rollExpression.mockClear();
      const { d } = await cast({ spell: row.spell, metaCtx: row.metaCtx });
      expect(activateSpiritualWeaponForce, `row ${i}`).toHaveBeenCalledTimes(1);
      const [spelled, ps, campaign, opts] = activateSpiritualWeaponForce.mock.calls[0];
      expect(spelled, `row ${i}`).toBe(row.spell);
      expect(ps, `row ${i}`).toBe(d.playerStats);
      expect(campaign, `row ${i}`).toBe(CAMPAIGN);
      // disk ladder byte when no finalFormula; key set exact
      expect(opts, `row ${i}`).toEqual({ slotLevel: row.slotLevel, formula: row.formula });
      expect(Object.keys(opts).sort(), `row ${i}`).toEqual(['formula', 'slotLevel']);
      // order: the force entity persists BEFORE the roll/attack seam (SP-112)
      expect(activateSpiritualWeaponForce.mock.invocationCallOrder[0]).toBeLessThan(rollExpression.mock.invocationCallOrder[0]);
      expect(rollExpression.mock.invocationCallOrder[0]).toBeLessThan(d.rollAttack.mock.invocationCallOrder[0]);
    }
    // near-miss gate denial: neither arm matches -> never activates, still attacks
    activateSpiritualWeaponForce.mockClear();
    const { d } = await cast({ spell: { ...SW, index: 'spiritual-steed', name: 'Spiritual Steed' } });
    expect(activateSpiritualWeaponForce).not.toHaveBeenCalled();
    expect(d.rollAttack).toHaveBeenCalledTimes(1);
  });
});

// PP127 owner ruling 2026-12-19 [2] — HUB-SIDE FOLD at the roll decision
// point (rank 87 PP127 / fixpass#820 trace / #868 carrier-helper reuse).
// The four consumer cast seams (CharActions damage cell + spellbook modal,
// CharBonusActions, CharReactions, CharSpells — the hit-chip lane keeps its
// own #868 caller-side fold) deliver the LAZY carrier INLINE at their cast
// seam: `metaCtx.attackRollFlags = () => buildCtx output` — the canonical
// carrier shape these pins construct verbatim. The hub folds it through
// #868's foldAttackRollFlags (reuse, never re-implement). These pins own the
// FOLD side of that contract: the faces ride, the #868 gates hold, the #820
// latch-theft safety holds, and the carrier key never leaks into the roll ctx.
// The no-carrier falsifier face is T1 (exact BASE_KEYS for metaCtx {}) —
// untouched by this lane.
describe('handleNoSavePath — PP127 hub-side fold (owner ruling 2026-12-19 [2])', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(isMagicMissile).mockReturnValue(false);
    vi.mocked(isInnateSorceryActive).mockReturnValue(false);
    vi.mocked(rollExpression).mockReturnValue(ROLL_STUB);
  });

  it('Moonlight Step/Blur face: the carrier forcedMode + advantageReason ride the roll ctx — the provider fires exactly once and the carrier key is stripped (transport, never roll content)', async () => {
    const buildRollFlags = vi.fn(async () => ({
      targetName: 'Orc',
      forcedMode: 'disadvantage',
      advantageReason: "Moonlight Step — the target's next attack misses",
    }));
    const { d } = await cast({ metaCtx: { attackRollFlags: buildRollFlags } });
    expect(buildRollFlags).toHaveBeenCalledTimes(1);
    const [, , ctx] = capturedCtx(d.rollAttack);
    expect(ctx.forcedMode).toBe('disadvantage');
    expect(ctx.advantageReason).toBe("Moonlight Step — the target's next attack misses");
    expect(ctx.attackRollFlags).toBeUndefined();
    expect(Object.keys(ctx).sort()).toEqual([...BASE_KEYS, 'forcedMode', 'advantageReason'].sort());
  });

  it('CLA-216 Lucky face: the armed triple rides with NO forcedMode — the independent carrier leg', async () => {
    const buildRollFlags = vi.fn(async () => ({
      autoReroll: true,
      autoRerollCondition: 'roll_equals_1',
      autoRerollBonus: '+5',
    }));
    const { d } = await cast({ metaCtx: { attackRollFlags: buildRollFlags } });
    const [, , ctx] = capturedCtx(d.rollAttack);
    expect(ctx.autoReroll).toBe(true);
    expect(ctx.autoRerollCondition).toBe('roll_equals_1');
    expect(ctx.autoRerollBonus).toBe('+5');
    expect(ctx.forcedMode).toBeUndefined();
    expect(Object.keys(ctx).sort()).toEqual([...BASE_KEYS, 'autoReroll', 'autoRerollCondition', 'autoRerollBonus'].sort());
  });

  it('both faces ride together in one cast', async () => {
    const buildRollFlags = vi.fn(async () => ({
      forcedMode: 'advantage',
      advantageReason: 'Moonlight Step — next attack advantage',
      autoReroll: true,
      autoRerollCondition: 'roll_equals_1',
      autoRerollBonus: null,
    }));
    const { d } = await cast({ metaCtx: { attackRollFlags: buildRollFlags } });
    const [, , ctx] = capturedCtx(d.rollAttack);
    expect(ctx.forcedMode).toBe('advantage');
    expect(ctx.advantageReason).toBe('Moonlight Step — next attack advantage');
    expect(ctx.autoReroll).toBe(true);
    expect(ctx.autoRerollCondition).toBe('roll_equals_1');
    expect(ctx.autoRerollBonus).toBeNull();
    expect(ctx.attackRollFlags).toBeUndefined();
  });

  it('an existing metaCtx forcedMode wins over the carrier — the #868 gate parity (the provider still fires; the fold gates its forcedMode)', async () => {
    const buildRollFlags = vi.fn(async () => ({ forcedMode: 'advantage', advantageReason: 'some aura' }));
    const { d } = await cast({ metaCtx: { forcedMode: 'normal', attackRollFlags: buildRollFlags } });
    expect(buildRollFlags).toHaveBeenCalledTimes(1);
    const [, , ctx] = capturedCtx(d.rollAttack);
    expect(ctx.forcedMode).toBe('normal');
    expect(ctx.advantageReason).toBeUndefined();
  });

  it('innate sorcery: the carrier forcedMode outranks the sorcery advantage — the fold precedes the sorcery gate (hit-chip parity)', async () => {
    vi.mocked(isInnateSorceryActive).mockReturnValue(true);
    const buildRollFlags = vi.fn(async () => ({ forcedMode: 'disadvantage' }));
    const { d } = await cast({ metaCtx: { attackRollFlags: buildRollFlags } });
    const [, , ctx] = capturedCtx(d.rollAttack);
    expect(ctx.forcedMode).toBe('disadvantage'); // NOT the sorcery 'advantage'
  });

  it('latch-theft safety (#820): the provider never fires for Magic Missile or the zero-content guard', async () => {
    vi.mocked(isMagicMissile).mockReturnValue(true);
    const missileProvider = vi.fn(async () => ({}));
    await cast({ spell: MM, metaCtx: { attackRollFlags: missileProvider } });
    expect(missileProvider).not.toHaveBeenCalled();

    vi.mocked(isMagicMissile).mockReturnValue(false);
    const guardProvider = vi.fn(async () => ({}));
    const { d } = await cast({
      spell: { name: 'Guard Gate', level: 1, school: 'Abjuration' },
      metaCtx: { attackRollFlags: guardProvider },
    });
    expect(guardProvider).not.toHaveBeenCalled();
    expect(d.rollAttack).not.toHaveBeenCalled();
  });
});