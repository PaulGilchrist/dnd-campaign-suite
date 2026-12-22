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
/*  inline. Ledger #4 adds SG5 (disk census row) + the F4 guard       */
/*  synthetics (Hollow Burst / Artifact Rider), justified inline.     */
/*  Campaign lockdown: 'test-campaign'. NO-CLOCK: no timers,  */
/*  no Date.                                                           */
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
const EB5 = spellByName(spells5e, 'Eldritch Blast');
const SW = spellByName(spells5e, 'Spiritual Weapon');
const MM = spellByName(spells5e, 'Magic Missile');
// Ledger #7 (SESSION 34, Shape A): the three adjudicated MOD-token families.
// SW (5e) above + the 2024 Spiritual Weapon + 2024 Flame Blade — each disk row
// now authors '+ MOD' (BOOK: "plus your spellcasting ability modifier"); the
// fold legs below pin the resolved roll byte for each.
const SW2024 = spellByName(spells2024, 'Spiritual Weapon');
const FB2024 = spellByName(spells2024, 'Flame Blade');
// fixpass#300 (#22): the ONLY damage+heal row on either disk — its
// 'half_damage' dynamic-heal token rides the attack context (T1b).
const VT = spellByName(spells2024, 'Vampiric Touch');
// LANE GZ family extension / F4 (ledger #4, DECIDED (a) 2026-12-21): the
// guard's REAL census row — the #966 seam-reaching shape (damage && !dc &&
// !attack_type). SG5 carries the laddered zone row. The inert no-dice
// damage-artifact shape (Branding Smite / Telepathic Bond) is pinned as a
// SYNTHETIC class contract below: the concurrent #1005 data batch stripped
// both disk rows' damage objects mid-flight (the guard face that consumed
// the disk row migrated to the shape — the fence covers the row CLASS, not
// just the named rows).
const SG5 = spellByName(spells5e, 'Spike Growth');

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
// Ledger #7 (SESSION 34, Shape A): the 5e Spiritual Weapon row now authors the
// '+ MOD' token (BOOK: "1d8 + your spellcasting ability modifier") — the roll
// lane folds it at resolveNoSaveFormulas. The fabricated-flat '1d8' (and the
// 2024 row's fabricated '+ 3') are GONE.
expect(SW.damage.damage_at_slot_level['2']).toBe('1d8 + MOD');
// F4 guard fixtures (ledger #4): the census rows must still carry the
// defect shape the guard refuses — damage present, attack_type ABSENT (no
// key on the 5e row), dc absent. If the disk law changes (a genuine attack
// stamp lands on these rows), the guard faces below flip by design.
expect(SG5.attack_type).toBeUndefined();
expect(SG5.dc).toBeUndefined();
expect(SG5.damage.damage_at_slot_level['2']).toBe('2d4');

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
        // disk row provably never reaches the roll — the ladder wins. baseLevel: 0 fires
        // the isCantrip OR-arm (live stamp shape: SpellDetailPopup / spellPreparationService).
        // #1080 Class A (B5-13 no-fallback law — slot-level family): the fixture's old
        // `level: undefined` probe (which rode the ladder first-key fallback — owned by
        // spellDamageUtils.test.js) is RETIRED: the noSavePath slot-level guard refuses a
        // level-less face (the old `|| spell.level` chain stamped `undefined` into
        // overchannelSpellLevel/dynamicHealToken). The RAW cantrip shape (disk level 0)
        // scales at player level per fixpass#951 (CL6 → the 5-rung '2d10').
        spell: { ...FB5, baseLevel: 0, damage: { ...FB5.damage, formula: '3d6 + 1' } },
        playerStats: { name: 'TestSorcerer', level: 6 }, metaCtx: {},
        rollArg: '2d10', auto: '2d10', damageType: 'Fire', isCantrip: true,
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
// disk rows author '+ MOD' and the roll lane folds the caster's modifier into
// the RESOLVED damage (heal-lane precedent — core resolveDamageModToken, the
// resolveHealModToken twin). Shape B (over-reporting the pure-dice subset) is
// book-incorrect and rejected — these pins prove the modifier LANDS.
describe('handleNoSavePath — ledger #7 Shape A MOD fold (resolved damage)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(isMagicMissile).mockReturnValue(false);
    vi.mocked(isInnateSorceryActive).mockReturnValue(false);
    vi.mocked(rollExpression).mockReturnValue(ROLL_STUB);
  });

  it('folds the spellcasting modifier into the rolled + baked byte for all three adjudicated families (positive mod)', async () => {
    const rows = [
      { spell: SW, expect: '1d8 + 3' },      // 5e Spiritual Weapon: '1d8 + MOD'
      { spell: SW2024, expect: '1d8 + 3' },   // 2024 Spiritual Weapon: '1d8 + MOD'
      { spell: FB2024, expect: '3d6 + 3' },   // 2024 Flame Blade: '3d6 + MOD'
    ];
    for (const [i, row] of rows.entries()) {
      rollExpression.mockClear();
      const { d } = await cast({ spell: row.spell, playerStats: { name: 'TestCleric', level: 6 }, spellCastingMod: 3 });
      // the ROLL byte carries the folded modifier (never the bare dice, never the raw token)
      expect(rollExpression, `row ${i}`).toHaveBeenCalledWith(row.expect);
      const ctx = capturedCtx(d.rollAttack)[2];
      // the BAKED autoDamageFormula byte converges on the same folded formula
      expect(ctx.autoDamageFormula, `row ${i}`).toBe(row.expect);
      expect(ctx.autoDamageFormula, `row ${i}`).toBe(rollExpression.mock.calls[0][0]);
    }
  });

  it('sign-aware negative fold: a negative modifier consumes the authored + (_diceRoller +N tail idiom)', async () => {
    const { d } = await cast({ spell: SW, playerStats: { name: 'TestCleric', level: 6 }, spellCastingMod: -2 });
    expect(rollExpression).toHaveBeenCalledWith('1d8 - 2');
    expect(capturedCtx(d.rollAttack)[2].autoDamageFormula).toBe('1d8 - 2');
  });

  it('mod-less rows are byte-identical — the fold never reads the mod (no false refusal)', async () => {
    // ACID Arrow ('4d4', no MOD) with a corrupt (non-finite) mod still rolls.
    const { d } = await cast({ spell: ACID, playerStats: { name: 'TestCleric', level: 6 }, spellCastingMod: undefined });
    expect(rollExpression).toHaveBeenCalledWith('4d4');
    expect(capturedCtx(d.rollAttack)[2].autoDamageFormula).toBe('4d4');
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

// ── LANE GZ family extension / F4 (owner ruling 2026-12-21 — ORCHESTRATOR
// ADJUDICATION LEDGER #4, DECIDED (a)): the validate-first guard at the
// rollAttack fabrication seam. DISK LAW: every genuine spell-attack row
// carries `attack_type` — a row reaching the roll lane via the damage arm
// WITHOUT it is not a spell attack, and rollAttack would FABRICATE a real
// d20 attack against the target (the bogus-instant-burst face LANE GZ
// fenced for the GZ members). The fence legs consume the adjudicated census
// rows upstream (hub placement pinned in ./execution.laneGz.test.js); this
// guard is the class-level backstop — loud refusal naming the spell and the
// missing field, BEFORE every write/consume lane, zero writes, zero
// fabricated roll rows (Class A no-fallback law; mirrors the savePath
// guard-first seam contract #1494 and the honest DC-refusal faces).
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

  it('SG5 (real census row — 2d4 Piercing zone ladder, no attack_type, no dc): LOUD refusal naming the spell and the missing field; ZERO writes, ZERO rolls, no fabricated attack row', async () => {
    const { result, d } = await cast({ spell: SG5 });
    expect(result).toBeUndefined(); // the zero-content guard's undefined face (never the missile null byte)
    expect(errorSpy).toHaveBeenCalledTimes(1);
    const [msg] = errorSpy.mock.calls[0];
    expect(msg).toContain('Spike Growth');
    expect(msg).toContain('attack_type');
    expect(msg).toContain('refusing to fabricate a spell-attack roll');
    // zero writes / zero rolls — the guard fires BEFORE every consume lane
    expect(d.rollAttack).not.toHaveBeenCalled();
    expect(rollExpression).not.toHaveBeenCalled();
    expect(d.getTargetInfo).not.toHaveBeenCalled();
    expect(isInnateSorceryActive).not.toHaveBeenCalled();
    expect(activateSpiritualWeaponForce).not.toHaveBeenCalled();
  });

  it('the inert no-dice damage-artifact shape (damage_type only, no ladder — the Branding Smite / Telepathic Bond class, #1005-stripped from disk mid-flight): the same loud refusal — the guard covers the row CLASS, not just the laddered rows', async () => {
    const { d } = await cast({ spell: { name: 'Artifact Rider', level: 2, school: 'Evocation', damage: { damage_type: 'Radiant' } } });
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy.mock.calls[0][0]).toContain('Artifact Rider');
    expect(errorSpy.mock.calls[0][0]).toContain('attack_type');
    expect(d.rollAttack).not.toHaveBeenCalled();
    expect(rollExpression).not.toHaveBeenCalled();
    expect(d.getTargetInfo).not.toHaveBeenCalled();
  });

  it('the guard fires BEFORE the PP127 carrier fold — the lazy carrier provider is never consumed (the zero-write face extends to the consume lanes)', async () => {
    const buildRollFlags = vi.fn(async () => ({ forcedMode: 'disadvantage' }));
    await cast({ spell: SG5, metaCtx: { attackRollFlags: buildRollFlags } });
    expect(buildRollFlags).not.toHaveBeenCalled();
  });

  it('validate-first strictness: an empty-string attack_type is NOT a genuine stamp — refused loudly (contrast T5: the falsy-triple row fails the :86 gate itself and stays SILENT)', async () => {
    const { d } = await cast({
      spell: { name: 'Hollow Burst', level: 2, school: 'Evocation', attack_type: '', damage: { damage_type: 'Fire' } },
    });
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy.mock.calls[0][0]).toContain('Hollow Burst');
    expect(d.rollAttack).not.toHaveBeenCalled();
  });

  it('positive control — a genuine spell-attack row (FB5, attack_type ranged) rolls untouched and emits NO guard error (the guard never over-refuses)', async () => {
    const { d } = await cast({ spell: FB5, playerStats: { name: 'TestWizard', level: 6 } });
    expect(errorSpy).not.toHaveBeenCalled();
    expect(capturedCtx(d.rollAttack)[0]).toBe('Fire Bolt');
  });
});