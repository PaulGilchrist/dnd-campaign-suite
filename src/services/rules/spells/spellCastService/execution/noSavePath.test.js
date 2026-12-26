// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
/* ------------------------------------------------------------------ */
/*  noSavePath.js module-direct lane — SOLE owner of the module's      */
/*  internals. 23 hub lanes vi.mock('./noSavePath.js') wholesale       */
/*  (grep-verified); the two caller-boundary integration lanes that    */
/*  run it REAL pin hub-side wiring only (spellCastService.execute:    */
/*  fix#121(e) bake-vs-roll convergence + stamped-metaCtx ride;        */
/*  psychic-optin: hub-spread key superset) — never module internals.  */
/*  Production call site: execution/index.js no-dc damage branch,      */
/*  single-object arg; the hub ignores the return.                     */
/*                                                                    */
/*  DISK LAW (#1454/#1468, fix#121(e)): cantrip damage is a           */
/*  CHARACTER-level ladder — 5e damage_at_character_level, 2024       */
/*  damage_at_slot_level, both {1|0,5,11,17}. The hub bakes           */
/*  finalFormula and this module rolls the damage side, both at       */
/*  playerStats.level — the two faces CONVERGE on one level source    */
/*  (T8 row 2). fixpass#951: the PRODUCTION STAMP shape ({level:      */
/*  rung, baseLevel: 0}) converges at its STAMP rung (T8 rows 4+5).   */
/*                                                                    */
/*  REAL-module set (the behavioral core, never mocked):              */
/*  spellDamageUtils.resolveSpellDamageAtLevel + resolveDamageModToken,*/
/*  dynamicHeal.resolveDynamicHealToken, useActionSpellMetamagic.     */
/*  foldAttackRollFlags. Their internal semantics are unit-owned      */
/*  elsewhere (core/spellDamageUtils.test.js, combat/dynamicHeal.test.*/
/*  js); this lane pins how the MODULE wires each — the fold gates,   */
/*  the slot precedence and the seam order are pinned HERE (the       */
/*  helper's own unit lane pins only the no-carrier pass-through).    */
/*                                                                    */
/*  fix#303 (#1488): the spell.damage.formula arm was disk-dead and   */
/*  removed; T6 row 2 is its inertness guard. Magic-missile           */
/*  delegation (:105) is owned here (T7); full missile arithmetic     */
/*  lives in spellCastService.missile.test.js + helpers-magicMissile  */
/*  .test.js — never re-pin here. The F4 cast-burst guard's hub       */
/*  placement is owned by execution.laneGz.test.js, which delegates   */
/*  the loud-refusal face here (ledger #4 DECIDED (a)).               */
/*                                                                    */
/*  Mocked: diceRoller.rollExpression, buffService innate gate,       */
/*  ./helpers (MM pair), spiritualWeaponService.                      */
/*                                                                    */
/*  FIXTURE PROVENANCE: ACID/FB5/FB24/SW/SW2024/FL2024/VT/MM/SG5 are  */
/*  full disk rows (both rulesets, read programmatically). Synthetics */
/*  FrostLance/FrostRay/Guard Gate/Levelless Hex/Hollow Burst/        */
/*  Artifact Rider document disk-unreachable or corrupt-input arms,   */
/*  justified inline. Campaign lockdown: 'test-campaign'.             */
/*  NO-CLOCK: no timers, no Date.                                     */
/* ------------------------------------------------------------------ */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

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
const SW = spellByName(spells5e, 'Spiritual Weapon');
const MM = spellByName(spells5e, 'Magic Missile');
// Ledger #7 (SESSION 34, Shape A): the three adjudicated MOD-token families.
// SW (5e) above + the 2024 Spiritual Weapon + 2024 Flame Blade — each disk row
// now authors '+ MOD' (BOOK: "plus your spellcasting ability modifier"); the
// fold legs below pin the resolved roll byte for each.
const SW2024 = spellByName(spells2024, 'Spiritual Weapon');
const FL2024 = spellByName(spells2024, 'Flame Blade');
// fixpass#300 (#22): the ONLY damage+heal row on either disk — its
// 'half_damage' dynamic-heal token rides the attack context (T1b).
const VT = spellByName(spells2024, 'Vampiric Touch');
// Ledger #4 (DECIDED (a) 2026-12-21): the F4 guard's REAL census row — the
// #966 seam-reaching shape (damage && !dc && !attack_type). The inert
// no-dice damage-artifact shape (Branding Smite / Telepathic Bond class,
// #1005-stripped from disk mid-flight) is pinned as a SYNTHETIC class
// contract in the F4 lane below — the fence covers the row CLASS.
const SG5 = spellByName(spells5e, 'Spike Growth');

// Disk-drift alarms — condensed to the LOAD-BEARING premise bytes the tests
// cannot see: the full ladders (mid-rung corruption is invisible to
// rung-level asserts), the MOD-family authored bytes (the fold tests'
// premise) and the SG5 defect shape (the F4 guard's premise). Every
// resolved rung and ctx face is re-asserted inside the tests; fails once,
// loudly, before any test runs if disk drifts.
expect(FB5.damage.damage_at_character_level).toStrictEqual({ 1: '1d10', 5: '2d10', 11: '3d10', 17: '4d10' });
expect(FB24.damage.damage_at_slot_level).toStrictEqual({ 0: '1d10', 5: '2d10', 11: '3d10', 17: '4d10' });
expect(SW.damage.damage_at_slot_level['2']).toBe('1d8 + MOD');
expect(SW2024.damage.damage_at_slot_level['2']).toBe('1d8 + MOD');
expect(FL2024.damage.damage_at_slot_level['2']).toBe('3d6 + MOD');
expect(SG5.attack_type).toBeUndefined();
expect(SG5.dc).toBeUndefined();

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
    // Ledger #7 (SESSION 34): the hub always supplies the caster's spellcasting
    // modifier (computeSpellStats) — the MOD fold reads it. MOD-LESS rows never
    // read it (byte-identical); the adjudicated MOD rows fold against it.
    spellCastingMod: 3,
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

describe('handleNoSavePath — module-direct lane (sole owner of the internals)', () => {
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
  // leg. The resolver itself (dynamicHeal.test.js) is the REAL module here —
  // never mocked (same posture as resolveSpellDamageAtLevel).
  it('T1b dynamicHealToken producer: the VT disk row transports "half_damage"; the token rides VERBATIM at the CAST slot level (slotLevel wins)', async () => {
    const { d } = await cast({ spell: VT });
    const [, , ctx] = capturedCtx(d.rollAttack);
    expect(ctx.dynamicHealToken).toBe('half_damage'); // spell.level 3 → exact tier
    expect(Object.keys(ctx).sort()).toEqual(BASE_KEYS); // no extra keys

    // Discriminating precedence + verbatim face: VT's disk ladder is UNIFORM
    // ('half_damage' at every tier), so a uniform row cannot prove the slot
    // precedence — a synthetic tier-differentiated ladder is the only face
    // that does (level 2 vs slot 6). It also pins the producer transports the
    // byte VERBATIM (no MOD fold here — the heal chokepoint owns token
    // semantics) and that the producer arm holds on a damage-less row
    // (disk-unreachable: heal-only rows never reach this lane, no formula →
    // runNoDamagePath; VT's attack_type carries it here).
    const { d: d2 } = await cast({
      spell: { ...VT, level: 2, damage: undefined, heal_at_slot_level: { 2: 'half_damage', 6: '1d8 + MOD' } },
      metaCtx: { slotLevel: 6 },
    });
    expect(capturedCtx(d2.rollAttack)[2].dynamicHealToken).toBe('1d8 + MOD');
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
    // (the no-metaCtx falsifier face — heighten key ABSENT, slot fallback =
    // spell.level — is T1's exact BASE_KEYS pin; not re-run here)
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

  // Charter Class A (B5-13 no-fallback law — #1080 slot-level family): the
  // slot-level guard. The LEGAL zero face (level 0 flows through, never
  // refused) is pinned by T8 row 1 (FB5 rolls at level 0); the corrupt
  // level-less face is pinned here.
  it('T5b slot-level guard: a level-less face (metaCtx.slotLevel AND spell.level both null-ish) refuses LOUDLY — zero writes, zero rolls', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const { result, d } = await cast({
        spell: { name: 'Levelless Hex', level: undefined, school: 'Evocation', attack_type: 'ranged', damage: { damage_type: 'Fire' } },
      });
      expect(result).toBeUndefined();
      expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('[spellCast] noSavePath: refusing the "Levelless Hex" damage lane — slot level is missing'));
      expect(d.rollAttack).not.toHaveBeenCalled();
      expect(rollExpression).not.toHaveBeenCalled();
      expect(d.getTargetInfo).not.toHaveBeenCalled();
      expect(activateSpiritualWeaponForce).not.toHaveBeenCalled();
    } finally {
      errSpy.mockRestore();
    }
  });

  it('T6 formula priority chain: metaCtx.overchannelFormula > caster ladder > empty terminal (+ deleted-formula-arm inertness guard)', async () => {
    const rows = [
      { // overchannel formula beats the caster-level ladder it would otherwise resolve
        spell: FB5, playerStats: { name: 'TestSorcerer', level: 6 }, metaCtx: { overchannelFormula: '4d10 + 4' },
        rollArg: '4d10 + 4', auto: '4d10 + 4', damageType: 'Fire', isCantrip: true,
      },
      { // DELETED-ARM INERTNESS GUARD (fix#303): an injected spell.damage.formula key on a real
        // disk row provably never reaches the roll — the ladder wins. baseLevel: 0 fires
        // the isCantrip OR-arm (live stamp shape: SpellDetailPopup / spellPreparationService).
        // #1080 Class A (B5-13 no-fallback law): the raw cantrip shape (disk level 0)
        // scales at player level per fixpass#951 (CL6 → the 5-rung '2d10').
        spell: { ...FB5, baseLevel: 0, damage: { ...FB5.damage, formula: '3d6 + 1' } },
        playerStats: { name: 'TestSorcerer', level: 6 }, metaCtx: {},
        rollArg: '2d10', auto: '2d10', damageType: 'Fire', isCantrip: true,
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
    // (a bare caster-ladder row adds nothing here — the same arm is pinned by
    // T8 rows 1+3 with the convergence asserts; an undefined player level is
    // byte-identical to a '|| 1' swallow through this ladder — indistinguishable,
    // owned by core/spellDamageUtils.test.js, not pinned here)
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

  it('T8 cantrip ladder resolves at caster level on BOTH ruleset disk rows AND the production stamp shape, with the hub bake-roll convergence', async () => {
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

    // row 3: 2024 Fire Bolt (slot-ladder shape), caster 17 -> top tier '4d10'
    rollExpression.mockClear();
    await cast({ spell: FB24, playerStats: { name: 'TestWizard', level: 17 } });
    expect(rollExpression).toHaveBeenCalledWith('4d10');

    // rows 4+5 (fixpass#951): the PRODUCTION STAMP shape — {level: rung,
    // baseLevel: 0} (useSpellMetamagicGates.js:299/:397, SpellDetailPopup.jsx:590).
    // Pre-fix the stamped shape fell to the ladder FIRST KEY ('1d10') while the
    // hub bake (metaCtx.finalFormula) carried the character-level rung — the
    // roll-side byte diverged and the Potent Cantrip miss-half under-reported
    // at every CL≥5 breakpoint. The stamp rung now converges with the bake.
    rollExpression.mockClear();
    const { d: d4 } = await cast({ spell: { ...FB5, level: 11, baseLevel: 0 }, playerStats: { name: 'TestWizard', level: 11 }, metaCtx: { finalFormula: '3d10' } });
    expect(rollExpression).toHaveBeenCalledWith('3d10');
    const ctx4 = capturedCtx(d4.rollAttack)[2];
    expect(ctx4.autoDamageFormula).toBe('3d10'); // hub-baked CL rung byte
    expect(ctx4.autoDamageRollResult).toBe(ROLL_STUB); // rolled side fed the same rung
    expect(ctx4.autoDamageFormula).toBe(rollExpression.mock.calls[0][0]); // convergence pin — stamp shape

    rollExpression.mockClear();
    const { d: d5 } = await cast({ spell: { ...FB24, level: 17, baseLevel: 0 }, playerStats: { name: 'TestWizard', level: 17 } });
    expect(rollExpression).toHaveBeenCalledWith('4d10'); // 2024 slot-ladder stamp → top rung
    expect(capturedCtx(d5.rollAttack)[2].autoDamageFormula).toBe('4d10'); // pure fallback face (no hub bake)
  });

  it('T9 spiritual-weapon activation (SP-112): index-or-name OR-gate arms, exact force tuple, activation awaited BEFORE the roll and the attack', async () => {
    const rows = [
      { spell: SW, metaCtx: { slotLevel: 4, finalFormula: '2d8' }, slotLevel: 4, formula: '2d8' }, // disk row, both arms
      { spell: { ...SW, name: 'Custom Spectral Mace' }, metaCtx: {}, slotLevel: 2, formula: '1d8 + 3' }, // index arm alone
      { spell: { ...SW, index: undefined }, metaCtx: {}, slotLevel: 2, formula: '1d8 + 3' }, // name arm alone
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
      // Ledger #7 (Shape A): the activation formula is the FOLDED disk ladder
      // byte when no finalFormula is baked ('1d8 + MOD' → '1d8 + 3' at mod 3);
      // a baked finalFormula ('2d8', MOD-less) rides verbatim. Key set exact.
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

// Ledger #7 (SESSION 34, Shape A — owner-approved): the 2024 spell text says
// "plus your spellcasting ability modifier"; the three adjudicated families'
// disk rows author '+ MOD' and this module is the SINGLE fold point — the
// roll leg, the baked finalFormula leg AND the Spiritual Weapon force formula
// all carry it. Shape B (over-reporting the pure-dice subset) is
// book-incorrect and rejected — these pins prove the modifier LANDS.
describe('handleNoSavePath — ledger #7 Shape A MOD fold (resolved damage)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(isMagicMissile).mockReturnValue(false);
    vi.mocked(isInnateSorceryActive).mockReturnValue(false);
    vi.mocked(rollExpression).mockReturnValue(ROLL_STUB);
  });

  it('folds the spellcasting modifier into the rolled + baked byte — positive, negative and MOD-LESS faces', async () => {
    const rows = [
      { spell: SW, mod: 3, expect: '1d8 + 3' },      // 5e Spiritual Weapon: '1d8 + MOD'
      { spell: SW2024, mod: 3, expect: '1d8 + 3' },  // 2024 Spiritual Weapon: '1d8 + MOD'
      { spell: FL2024, mod: 3, expect: '3d6 + 3' },  // 2024 Flame Blade: '3d6 + MOD'
      { spell: SW, mod: -2, expect: '1d8 - 2' },     // sign-aware negative: consumes the authored '+'
      { spell: ACID, mod: undefined, expect: '4d4' }, // MOD-LESS row never reads the mod — no false refusal
    ];
    for (const [i, row] of rows.entries()) {
      rollExpression.mockClear();
      const { d } = await cast({ spell: row.spell, playerStats: { name: 'TestCleric', level: 6 }, spellCastingMod: row.mod });
      // the ROLL byte carries the folded modifier (never the bare dice, never the raw token)
      expect(rollExpression, `row ${i}`).toHaveBeenCalledWith(row.expect);
      const ctx = capturedCtx(d.rollAttack)[2];
      // the BAKED autoDamageFormula byte converges on the same folded formula
      expect(ctx.autoDamageFormula, `row ${i}`).toBe(row.expect);
      expect(ctx.autoDamageFormula, `row ${i}`).toBe(rollExpression.mock.calls[0][0]);
    }
  });

  it('the baked finalFormula leg folds through the SAME resolver — the hub bakes unfolded; this module is the single fold point', async () => {
    // SW at slot 4 with a MOD-bearing baked byte: the roll leg resolves the
    // ladder FIRST KEY ('1d8 + MOD' → '1d8 + 3'), the baked leg folds
    // independently ('2d8 + MOD' → '2d8 + 3'). Byte-distinct legs prove each
    // face folded through resolveDamageModToken at THIS seam (a pass-through
    // baked leg would leak '2d8 + MOD' into autoDamageFormula).
    const { d } = await cast({ spell: SW, playerStats: { name: 'TestCleric', level: 6 }, spellCastingMod: 3, metaCtx: { slotLevel: 4, finalFormula: '2d8 + MOD' } });
    expect(rollExpression).toHaveBeenCalledWith('1d8 + 3'); // roll leg: ladder, folded
    const ctx = capturedCtx(d.rollAttack)[2];
    expect(ctx.autoDamageFormula).toBe('2d8 + 3'); // baked leg: finalFormula, folded
  });

  it('corrupt-mod refusal: a MOD row with a non-finite modifier refuses LOUDLY — no roll, no attack, no force activation, zero writes', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const { d } = await cast({ spell: SW, playerStats: { name: 'TestCleric', level: 6 }, spellCastingMod: undefined });
      expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('[spellCast] noSavePath: refusing Spiritual Weapon damage roll'));
      expect(rollExpression).not.toHaveBeenCalled();
      expect(d.rollAttack).not.toHaveBeenCalled();
      expect(activateSpiritualWeaponForce).not.toHaveBeenCalled();
    } finally {
      errSpy.mockRestore();
    }
  });
});

// PP127 owner ruling 2026-12-19 [2] — HUB-SIDE FOLD at the roll decision
// point (#868 carrier-helper reuse). The four consumer cast seams deliver the
// LAZY carrier INLINE at their cast seam: `metaCtx.attackRollFlags = () =>
// buildCtx output`. The hub folds it through #868's foldAttackRollFlags
// (reuse, never re-implement). These pins own the FOLD side of that contract:
// the faces ride, the #868 gates hold (the helper's own unit lane pins only
// the no-carrier pass-through — the gates live HERE), the #820 latch-theft
// safety holds, and the carrier key never leaks into the roll ctx. The
// no-carrier falsifier face is T1 (exact BASE_KEYS for metaCtx {}).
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

// ── Ledger #4 (owner ruling 2026-12-21 — DECIDED (a)): the validate-first F4
// guard at the rollAttack fabrication seam. DISK LAW: every genuine
// spell-attack row carries `attack_type` — a row reaching the roll lane via
// the damage arm WITHOUT it is not a spell attack, and rollAttack would
// FABRICATE a real d20 attack against the target. The hub fence legs are
// pinned in ./execution.laneGz.test.js (which delegates this face here);
// this guard is the class-level backstop — loud refusal naming the spell and
// the missing field, BEFORE every write/consume lane, zero writes, zero
// fabricated roll rows (Class A no-fallback law).
describe('handleNoSavePath — F4 cast-burst guard (ledger #4)', () => {
  let errorSpy;
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(isMagicMissile).mockReturnValue(false);
    vi.mocked(isInnateSorceryActive).mockReturnValue(false);
    vi.mocked(rollExpression).mockReturnValue(ROLL_STUB);
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    errorSpy.mockRestore();
  });

  it('loud refusal naming the spell and the missing field — the laddered census row (SG5, real disk) AND the inert no-dice artifact shape (the Branding Smite / Telepathic Bond class, #1005-stripped from disk mid-flight): ZERO writes, ZERO rolls, no fabricated attack row', async () => {
    // The guard covers the row CLASS (damage && !attack_type), not just the
    // laddered rows: the synthetic artifact shape (damage_type only, no
    // ladder) refuses identically.
    const rows = [
      SG5,
      { name: 'Artifact Rider', level: 2, school: 'Evocation', damage: { damage_type: 'Radiant' } },
    ];
    for (const [i, spell] of rows.entries()) {
      errorSpy.mockClear();
      const { result, d } = await cast({ spell });
      expect(result, `row ${i}`).toBeUndefined(); // the zero-content guard's undefined face (never the missile null byte)
      expect(errorSpy, `row ${i}`).toHaveBeenCalledTimes(1);
      const [msg] = errorSpy.mock.calls[0];
      expect(msg, `row ${i}`).toContain(spell.name);
      expect(msg, `row ${i}`).toContain('attack_type');
      expect(msg, `row ${i}`).toContain('refusing to fabricate a spell-attack roll');
      // zero writes / zero rolls — the guard fires BEFORE every consume lane
      expect(d.rollAttack, `row ${i}`).not.toHaveBeenCalled();
      expect(rollExpression, `row ${i}`).not.toHaveBeenCalled();
      expect(d.getTargetInfo, `row ${i}`).not.toHaveBeenCalled();
      expect(isInnateSorceryActive, `row ${i}`).not.toHaveBeenCalled();
      expect(activateSpiritualWeaponForce, `row ${i}`).not.toHaveBeenCalled();
    }
  });

  it('the guard fires BEFORE the PP127 carrier fold — the lazy carrier provider is never consumed (the zero-write face extends to the consume lanes)', async () => {
    const buildRollFlags = vi.fn(async () => ({ forcedMode: 'disadvantage' }));
    await cast({ spell: SG5, metaCtx: { attackRollFlags: buildRollFlags } });
    expect(buildRollFlags).not.toHaveBeenCalled();
  });

  it('validate-first strictness: an empty-string attack_type is NOT a genuine stamp — refused loudly (contrast T5: the falsy-triple row fails the :110 gate itself and stays SILENT)', async () => {
    const { d } = await cast({
      spell: { name: 'Hollow Burst', level: 2, school: 'Evocation', attack_type: '', damage: { damage_type: 'Fire' } },
    });
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy.mock.calls[0][0]).toContain('Hollow Burst');
    expect(d.rollAttack).not.toHaveBeenCalled();
    expect(rollExpression).not.toHaveBeenCalled();
  });

  it('positive control — a genuine spell-attack row (FB5, attack_type ranged) rolls untouched and emits NO guard error (the guard never over-refuses)', async () => {
    const { d } = await cast({ spell: FB5, playerStats: { name: 'TestWizard', level: 6 } });
    expect(errorSpy).not.toHaveBeenCalled();
    expect(capturedCtx(d.rollAttack)[0]).toBe('Fire Bolt');
  });
});