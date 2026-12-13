// @maintained-by-ai 2026-12-12
/* ------------------------------------------------------------------ */
/*  savePath.js — SINGLE-TARGET save lane (module-direct).             */
/*                                                                      */
/*  OWNED HERE: N=1 dispatch (no popup) with the full-exact rollDamage  */
/*  payload + CLA-321 stamp-before-resolution order; metaCtx.targetName */
/*  overwrite (and verbatim passthrough when absent — overlay-armed     */
/*  producer); pre-baked Empowered Evocation consumption (ONE shared    */
/*  roll, no refold); overchannel routing to the maximized roller +     */
/*  lv0 slotLevel survival; roller-falsy swallow; soulstitch tuple/     */
/*  stamp/non-array/throw-catch; Vicious Mockery local-predicate        */
/*  stamps; dc ??-chain precedence bytes; innate-sorcery +1; heighten   */
/*  ride; school fallback arms; isCantrip; #1494 guard-first decline.   */
/*                                                                      */
/*  OWNED ELSEWHERE (cited, not re-grown): AoE lanes → savePath-aoe-*;  */
/*  damageCalculation bake UNIT → damageCalculation-cla120.test.js;     */
/*  hub chain / auto-miss / caller dc gate → spellCastService.test.js;  */
/*  soulstitch rider itself → postCastRiderService.test.js; VM          */
/*  consumer-side gate → handleNpcSaveDamage.viciousMockery.test.js.    */
/*                                                                      */
/*  MOCKS: diceRoller (bare vi.fn — every test installs explicit        */
/*  byte-faithful results, no canned default absorbs an accidental      */
/*  roll); postCastRiderService (triggerSoulstitchSpells used; EE       */
/*  getters are graph-required stubs, never called here);               */
/*  damageUtils.getCombatContext (null stub — AoE-only on this lane);   */
/*  useRuntimeState (transitive load-safety only). rangeValidation and  */
/*  damageCalculation / spellOverlayService stay REAL (inert leaves on  */
/*  this lane).                                                         */
/*                                                                      */
/*  DISK: fixtures load programmatically from BOTH rulesets and are     */
/*  existence-verified — no fabricated spell shapes. Campaign           */
/*  'test-campaign' lockdown. No foreign instructions encountered.      */
/* ------------------------------------------------------------------ */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cloneDeep } from 'lodash';

vi.mock('../../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../../dice/diceRoller.js', () => ({
  rollExpression: vi.fn(),
  rollExpressionMaximized: vi.fn(),
}));

vi.mock('../../postCastRiderService.js', () => ({
  triggerSoulstitchSpells: vi.fn(),
  getEmpoweredEvocationFeatures: vi.fn(),
  getEmpoweredEvocationIntModifier: vi.fn(),
}));

vi.mock('../../../combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(async () => null),
}));

/* ------------------------------------------------------------------ */
/*  SUT import after mocks                                             */
/* ------------------------------------------------------------------ */

const { handleSavePath } = await import('./savePath.js');
const { rollExpression, rollExpressionMaximized } = await import('../../../../dice/diceRoller.js');
const { triggerSoulstitchSpells } = await import('../../postCastRiderService.js');

/* ------------------------------------------------------------------ */
/*  Disk fixtures — existence-verified, both rulesets                  */
/* ------------------------------------------------------------------ */

const readDisk = (p) => JSON.parse(readFileSync(join(process.cwd(), p), 'utf8'));
const disk5e = readDisk('public/data/spells.json');
const disk2024 = readDisk('public/data/2024/spells.json');

function diskSpell(name, ruleset = disk5e) {
  const found = ruleset.find((s) => s.name === name);
  if (!found) throw new Error(`disk row missing: ${name}`);
  return cloneDeep(found);
}

// Existence census up front — every named spell must be real disk bytes.
['Hellish Rebuke', 'Vicious Mockery', 'Poison Spray'].forEach((n) => {
  diskSpell(n);
  diskSpell(n, disk2024);
});

function makePlayerStats(overrides = {}) {
  return {
    name: 'TestWizard',
    abilities: [{ name: 'Intelligence', bonus: 5 }],
    proficiency: 4,
    spellAbilities: { spellCastingAbility: 'Intelligence', toHit: 9, saveDc: 13, modifier: 3 },
    automation: { passives: [] },
    hitPoints: 100,
    level: 10,
    ...overrides,
  };
}

// Caller-boundary arg shape mirrors the hub's savePathOpts. rollAttack /
// characters / getRuntimeValue ride but are untouched on the single-target
// lane — bare spies so a wrong-wiring regression is visible, not absorbed.
function makeArgs(overrides = {}) {
  const spell = overrides.spell ?? diskSpell('Hellish Rebuke');
  return {
    spell,
    fullSpell: overrides.fullSpell ?? cloneDeep(spell),
    metaCtx: { targetName: 'Goblin', slotLevel: spell.level, metamagicHeighten: false },
    playerStats: makePlayerStats(),
    campaignName: 'test-campaign',
    mapName: null,
    characters: [],
    getTargetInfo: vi.fn(async () => ({ name: 'Goblin Ambient' })),
    getRuntimeValue: vi.fn(),
    innateSorceryActive: false,
    effectiveDamageType: 'Fire',
    spellSaveDc: 13,
    overchannelFormula: null,
    overchannelActive: false,
    overchannelUseCount: 0,
    rollAttack: vi.fn(),
    rollDamage: vi.fn(),
    formula: '2d10',
    hasInvisible: false,
    ...overrides,
  };
}

const rollerResult = (total, rolls, modifier, formula) => ({ total, rolls, modifier, formula });

/* ------------------------------------------------------------------ */
/*  Suite                                                              */
/* ------------------------------------------------------------------ */

describe('savePath.js — single-target save lane', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    triggerSoulstitchSpells.mockResolvedValue([]);
  });

  it('ships an N=1 full-exact rollDamage payload in cast order with no popup, and metaCtx.targetName overwrites getTargetInfo().name', async () => {
    const args = makeArgs({ metaCtx: { targetName: 'Goblin', slotLevel: 1, metamagicHeighten: false } });
    rollExpression.mockReturnValue(rollerResult(10, [1, 2, 3, 4], 0, '2d10'));

    const result = await handleSavePath(args);

    expect(result).toBeUndefined();
    // CLA-321 stamp-before-resolution: soulstitch → target lookup → roll → dispatch.
    expect(triggerSoulstitchSpells.mock.invocationCallOrder[0]).toBeLessThan(args.getTargetInfo.mock.invocationCallOrder[0]);
    expect(args.getTargetInfo.mock.invocationCallOrder[0]).toBeLessThan(rollExpression.mock.invocationCallOrder[0]);
    expect(rollExpression.mock.invocationCallOrder[0]).toBeLessThan(args.rollDamage.mock.invocationCallOrder[0]);
    expect(args.getTargetInfo).toHaveBeenCalledTimes(1);
    expect(rollExpression).toHaveBeenCalledTimes(1);
    expect(rollExpressionMaximized).not.toHaveBeenCalled();
    expect(args.rollDamage).toHaveBeenCalledTimes(1);
    expect(args.rollDamage.mock.calls[0]).toHaveLength(1);

    const payload = args.rollDamage.mock.calls[0][0];
    expect(payload).toStrictEqual({
      name: 'Hellish Rebuke',
      formula: '2d10',
      total: 10,
      rolls: [1, 2, 3, 4],
      modifier: 0,
      context: {
        targetName: 'Goblin', // metaCtx spread overwrites the 'Goblin Ambient' target lookup
        attackerName: 'TestWizard',
        soulstitchCast: false,
        slotLevel: 1, // rides via ...metaCtx
        spellSchool: 'Evocation', // CLA-037 stamp, disk school byte
        damageType: 'Fire',
        saveDc: 13,
        saveType: 'DEX', // disk uppercase GOLD byte pass-through
        dcSuccess: 'half', // disk keystone byte, ?? chain
        metamagicHeighten: false,
        isCantrip: false,
        overchannelActive: false,
        overchannelUseCount: 0,
        overchannelSpellLevel: 1,
        playerStats: args.playerStats,
      },
    });
    expect(payload.context.playerStats).toBe(args.playerStats);
    expect(payload.context.spellSchool).toBe(args.fullSpell.school);
  });

  it('producer pin (aoe-overlay-lane-disposition): the overlay-armed getTargetInfo shape rides context.targetName verbatim into the useLoggedDiceRollDamage overlay branch', async () => {
    // Live-proved producer: PC sheet cast of a non-AoE damage save spell with
    // an `overlay-<id>` armed on the character's initiative card — the SP-097
    // fallback resolves to { name: 'overlay-<id>' } and this lane ships it as
    // context.targetName (no metaCtx.targetName to overwrite it), where
    // useLoggedDiceRollDamage routes the roll to handleAoeDamage's area
    // adjudication (consumer lane owned by that hook's aoe-overlay suite).
    const args = makeArgs({
      metaCtx: { slotLevel: 1, metamagicHeighten: false },
      getTargetInfo: vi.fn(async () => ({ name: 'overlay-qa-aoe-lane' })),
    });
    rollExpression.mockReturnValue(rollerResult(9, [2, 3, 4], 0, '2d10'));

    await handleSavePath(args);

    expect(args.rollDamage).toHaveBeenCalledTimes(1);
    const payload = args.rollDamage.mock.calls[0][0];
    expect(payload.context.targetName).toBe('overlay-qa-aoe-lane');
  });

  it('consumes the pre-baked Empowered Evocation formula byte-identical in ONE roll — never refolded (consumer face of the shared-roll contract; bake unit owned by damageCalculation-cla120)', async () => {
    // Row provenance: disk 5e Hellish Rebuke slot-1 '2d10' + INT 3 baked by
    // damageCalculation → '2d10 + 3 [Empowered Evocation]'.
    const baked = '2d10 + 3 [Empowered Evocation]';
    const args = makeArgs({ formula: baked });
    rollExpression.mockReturnValue(rollerResult(16, [5, 5, 6], 0, baked));

    await handleSavePath(args);

    expect(rollExpression).toHaveBeenCalledTimes(1);
    expect(rollExpression).toHaveBeenCalledWith(baked);
    expect(rollExpressionMaximized).not.toHaveBeenCalled();
    expect(args.rollDamage).toHaveBeenCalledTimes(1);
    const { formula } = args.rollDamage.mock.calls[0][0];
    expect(formula).toBe(baked);
    // No refold: the adder marker appears exactly once (dup-fold bug shape).
    expect(formula.match(/\[Empowered Evocation\]/g)).toHaveLength(1);
  });

  it('routes overchannel to the maximized roller with the full baked suffix chain unmodified, and lv0 slotLevel survives as 0 (no ||1 fallback)', async () => {
    const ocFormula = '2d10 + 3 [Empowered Evocation] [Overchannel Maximize]';
    const args = makeArgs({
      formula: '2d10 + 3 [Empowered Evocation]',
      overchannelActive: true,
      overchannelFormula: ocFormula,
      overchannelUseCount: 2,
    });
    rollExpressionMaximized.mockReturnValue(rollerResult(21, [6, 6, 6], 3, ocFormula));

    await handleSavePath(args);

    expect(rollExpression).not.toHaveBeenCalled();
    expect(rollExpressionMaximized).toHaveBeenCalledTimes(1);
    expect(rollExpressionMaximized).toHaveBeenCalledWith(ocFormula);
    const payload = args.rollDamage.mock.calls[0][0];
    expect(payload.formula).toBe(ocFormula);
    expect(payload.total).toBe(21);
    expect(payload.rolls).toStrictEqual([6, 6, 6]);
    expect(payload.modifier).toBe(3);
    expect(payload.context.overchannelActive).toBe(true);
    expect(payload.context.overchannelUseCount).toBe(2);
    expect(payload.context.overchannelSpellLevel).toBe(1);

    // lv0 survivorship: disk Poison Spray cantrip, slotLevel 0 swallowed by
    // `metaCtx?.slotLevel || spell.level` to spell.level 0 — NOT 1.
    const spray = diskSpell('Poison Spray');
    const sprayArgs = makeArgs({
      spell: spray,
      fullSpell: cloneDeep(spray),
      metaCtx: { targetName: 'Goblin', slotLevel: 0 },
      formula: '1d12', // disk damage_at_character_level {1:'1d12'} consumer byte
      effectiveDamageType: 'Poison',
      overchannelActive: true,
      overchannelFormula: '1d12 [Overchannel Maximize]',
    });
    rollExpressionMaximized.mockReturnValue(rollerResult(12, [6, 6], 0, '1d12 [Overchannel Maximize]'));

    await handleSavePath(sprayArgs);

    const sprayCtx = sprayArgs.rollDamage.mock.calls[0][0].context;
    expect(sprayCtx.overchannelSpellLevel).toBe(0);
    expect(sprayCtx.isCantrip).toBe(true);
  });

  it('silently skips rollDamage when the roller returns falsy, after soulstitch and target resolution already fired', async () => {
    const args = makeArgs();
    rollExpression.mockReturnValue(null);

    const result = await handleSavePath(args);

    expect(result).toBeUndefined();
    expect(rollExpression).toHaveBeenCalledTimes(1);
    expect(args.rollDamage).not.toHaveBeenCalled();
    expect(triggerSoulstitchSpells).toHaveBeenCalledTimes(1);
    expect(args.getTargetInfo).toHaveBeenCalledTimes(1);
  });

  it('soulstitch: array selection rides the 5-arg tuple with identity and stamps soulstitchCast true; non-array degrades to present-false; rejection logs the exact console tuple and the cast survives to exactly one rollDamage', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    // Arm 1: array selection — tuple identity (fullSpell, metaCtx, playerStats, campaign, map).
    const selection = ['Fireball'];
    const args = makeArgs();
    triggerSoulstitchSpells.mockResolvedValue(selection);
    rollExpression.mockReturnValue(rollerResult(10, [4, 6], 0, '2d10'));

    await handleSavePath(args);

    const call = triggerSoulstitchSpells.mock.calls[0];
    expect(call).toHaveLength(5);
    expect(call[0]).toBe(args.fullSpell);
    expect(call[1]).toBe(args.metaCtx);
    expect(call[2]).toBe(args.playerStats);
    expect(call[3]).toBe('test-campaign');
    expect(call[4]).toBe(null);
    expect(args.rollDamage.mock.calls[0][0].context.soulstitchCast).toBe(true);

    // Arm 2: non-array result (selector-less caster) → [] → soulstitchCast
    // false, KEY PRESENT (toStrictEqual vs absent).
    triggerSoulstitchSpells.mockResolvedValue(undefined);
    const args2 = makeArgs();

    await handleSavePath(args2);

    expect(args2.rollDamage.mock.calls[0][0].context).toHaveProperty('soulstitchCast', false);

    // Arm 3: rejection — logged loudly, cast survives to exactly one rollDamage.
    const err = new Error('Soulstitch failed');
    triggerSoulstitchSpells.mockRejectedValue(err);
    const args3 = makeArgs();

    await handleSavePath(args3);

    expect(consoleSpy).toHaveBeenCalledTimes(1);
    expect(consoleSpy).toHaveBeenCalledWith('[spellCast] Soulstitch Spells trigger failed:', err);
    expect(args3.rollDamage).toHaveBeenCalledTimes(1);
    expect(args3.rollDamage.mock.calls[0][0].context.soulstitchCast).toBe(false);
    consoleSpy.mockRestore();
  });

  it('Vicious Mockery local predicate stamps consumer-gate bytes; no other spell carries the keys', async () => {
    const vm = diskSpell('Vicious Mockery');
    const args = makeArgs({
      spell: vm,
      fullSpell: cloneDeep(vm),
      mapName: 'test-map',
      formula: '1d4', // disk damage_at_character_level {1:'1d4'}
      effectiveDamageType: 'Psychic',
      spellSaveDc: 15,
    });
    rollExpression.mockReturnValue(rollerResult(3, [3], 0, '1d4'));

    await handleSavePath(args);

    const ctx = args.rollDamage.mock.calls[0][0].context;
    expect(ctx.viciousMockerySpell).toBe(args.spell);
    expect(ctx.viciousMockeryMapName).toBe('test-map');
    expect(ctx.saveType).toBe('WIS'); // disk byte
    expect(ctx.dcSuccess).toBe('none'); // disk byte — 'none' rides verbatim, no normalization on this lane

    // Non-VM: neither key exists.
    const args2 = makeArgs();
    rollExpression.mockReturnValue(rollerResult(10, [5, 5], 0, '2d10'));

    await handleSavePath(args2);

    const ctx2 = args2.rollDamage.mock.calls[0][0].context;
    expect(Object.keys(ctx2).filter((k) => k.startsWith('viciousMockery'))).toHaveLength(0);
    expect(args2.rollDamage.mock.calls[0][0].formula).toBe('2d10');
  });

  it('dc bytes: fullSpell.dc wins over spell.dc, and an explicit-null dc_success cannot veto the ?? fallthrough', async () => {
    rollExpression.mockReturnValue(rollerResult(10, [5, 5], 0, '2d10'));

    // Arm 1: synthetic divergent dc on the spell copy (disk HR owns fullSpell).
    const args = makeArgs({
      spell: { ...diskSpell('Hellish Rebuke'), dc: { dc_type: 'CON', dc_success: 'none' } },
      fullSpell: diskSpell('Hellish Rebuke'),
    });
    await handleSavePath(args);
    let ctx = args.rollDamage.mock.calls[0][0].context;
    expect(ctx.saveType).toBe('DEX'); // fullSpell disk byte wins
    expect(ctx.dcSuccess).toBe('half'); // fullSpell disk byte wins

    // Arm 2: explicit null on fullSpell.dc_success — ?? falls through to spell's.
    const args2 = makeArgs({
      fullSpell: { ...diskSpell('Hellish Rebuke'), dc: { dc_type: 'DEX', dc_success: null } },
    });
    await handleSavePath(args2);
    ctx = args2.rollDamage.mock.calls[0][0].context;
    expect(ctx.saveType).toBe('DEX');
    expect(ctx.dcSuccess).toBe('half'); // null cannot veto — disk spell.dc supplies
  });

  it('saveDc carries the innate-sorcery +1 only when armed; hasInvisible rides metamagicHeighten; spellSchool stamp falls back fullSpell→spell→null', async () => {
    rollExpression.mockReturnValue(rollerResult(10, [5, 5], 0, '2d10'));

    const base = makeArgs();
    await handleSavePath(base);
    expect(base.rollDamage.mock.calls[0][0].context.saveDc).toBe(13);

    const innate = makeArgs({ innateSorceryActive: true, spellSaveDc: 14 });
    await handleSavePath(innate);
    expect(innate.rollDamage.mock.calls[0][0].context.saveDc).toBe(15); // 14 + 1

    const heighten = makeArgs({ hasInvisible: true });
    await handleSavePath(heighten);
    expect(heighten.rollDamage.mock.calls[0][0].context.metamagicHeighten).toBe(true);

    const spellOnly = makeArgs({ fullSpell: { ...diskSpell('Hellish Rebuke'), school: undefined } });
    await handleSavePath(spellOnly);
    expect(spellOnly.rollDamage.mock.calls[0][0].context.spellSchool).toBe('Evocation'); // spell.school arm

    const bare = makeArgs({
      spell: { ...diskSpell('Hellish Rebuke'), school: undefined },
      fullSpell: { ...diskSpell('Hellish Rebuke'), school: undefined },
    });
    await handleSavePath(bare);
    expect(bare.rollDamage.mock.calls[0][0].context.spellSchool).toBe(null); // null arm
  });

  it('isCantrip is armed by baseLevel === 0 OR level === 0 and false for leveled spells', async () => {
    rollExpression.mockReturnValue(rollerResult(10, [5, 5], 0, '2d10'));

    const spray = diskSpell('Poison Spray'); // lv0 disk row
    const args = makeArgs({ spell: spray, fullSpell: cloneDeep(spray), formula: '1d12', effectiveDamageType: 'Poison' });
    await handleSavePath(args);
    expect(args.rollDamage.mock.calls[0][0].context.isCantrip).toBe(true);

    // Synthetic probe (non-impersonating): heightened-cantrip shape where
    // level was stamped up but baseLevel stayed 0 (first arm).
    const probe = { name: 'Synthetic Heightened Cantrip Probe', level: 1, baseLevel: 0, school: 'Evocation', dc: { dc_type: 'CON', dc_success: 'none' } };
    const args2 = makeArgs({ spell: probe, fullSpell: cloneDeep(probe) });
    await handleSavePath(args2);
    expect(args2.rollDamage.mock.calls[0][0].context.isCantrip).toBe(true);

    const leveled = makeArgs(); // Hellish Rebuke
    await handleSavePath(leveled);
    expect(leveled.rollDamage.mock.calls[0][0].context.isCantrip).toBe(false);
  });

  /* ---------------------------------------------------------------- */
  /*  #1494 guard-first decline contract: a cast reaching this lane    */
  /*  with no dc it can resolve is INVALID (not a save spell) — loud   */
  /*  console.error + decline (null), never a TypeError for direct     */
  /*  callers, never a fake 0-DC save prompt. The hub gate             */
  /*  `spell.dc || fullSpell.dc` stays the first line — this guard is  */
  /*  defense-in-depth mirroring the exact deref crash surface.        */
  /* ---------------------------------------------------------------- */

  it('#1494 guard-first decline: any spell.dc/fullSpell.dc shape that cannot resolve BOTH chain bytes → loud console.error + null (no TypeError, no picker, no roll, no fake 0-DC prompt)', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const rows = [
      { label: 'both dc absent', spellDc: undefined, fullDc: undefined },
      { label: 'fullSpell dc:{} — `||` fallthrough derefs spell.dc', spellDc: undefined, fullDc: {} },
      { label: 'dc_type only — `??` fallthrough derefs spell.dc', spellDc: undefined, fullDc: { dc_type: 'CON' } },
      { label: 'explicit-null dc_success — ?? treats null as MISSING', spellDc: undefined, fullDc: { dc_type: 'CON', dc_success: null } },
      { label: 'dc:null — optional chain yields undefined on both rungs', spellDc: undefined, fullDc: null },
    ];

    for (const row of rows) {
      const args = makeArgs({
        spell: { ...diskSpell('Hellish Rebuke'), dc: row.spellDc },
        fullSpell: { ...diskSpell('Hellish Rebuke'), dc: row.fullDc },
      });
      const result = await handleSavePath(args);
      expect(result, row.label).toBe(null); // house decline shape: falsy → hub falls through to post-cast triggers
      expect(consoleSpy, row.label).toHaveBeenCalledTimes(1); // guard must be loud BEFORE refusing
      expect(consoleSpy.mock.calls[0][0], row.label).toMatch(/no save dc on spell or fullSpell/);
      expect(consoleSpy.mock.calls[0][1], row.label).toBe('Hellish Rebuke');
      expect(args.getTargetInfo, row.label).not.toHaveBeenCalled(); // guard precedes the target picker — no side effects
      expect(rollExpression, row.label).not.toHaveBeenCalled();
      expect(args.rollDamage, row.label).not.toHaveBeenCalled();
      consoleSpy.mockClear();
    }
    consoleSpy.mockRestore();
  });

  it('#1494 guard is presence-scoped, not field-validation-scoped: resolvable fullSpell.dc survives with its rungs, and empty-object dc on both rungs survives with undefined rungs and no error', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    rollExpression.mockReturnValue(rollerResult(10, [5, 5], 0, '2d10'));

    // Arm 1: lightweight chooser row (spell.dc absent) + disk-resolved full
    // row — the guard does NOT over-reach; fullSpell dc rungs ship intact.
    const args = makeArgs({
      spell: { ...diskSpell('Hellish Rebuke'), dc: undefined },
      fullSpell: diskSpell('Hellish Rebuke'), // disk dc {dc_type:'DEX', dc_success:'half'}
    });
    const result = await handleSavePath(args);
    expect(result).toBeUndefined(); // success lane shape unchanged
    expect(consoleSpy).not.toHaveBeenCalled();
    const ctx = args.rollDamage.mock.calls[0][0].context;
    expect(ctx.saveType).toBe('DEX');
    expect(ctx.dcSuccess).toBe('half');

    // Arm 2: dc:{} present on BOTH — the guard never validated fields; bare
    // derefs on present objects yield undefined rungs and the roll ships.
    const empty = makeArgs({
      spell: { ...diskSpell('Hellish Rebuke'), dc: {} },
      fullSpell: { ...diskSpell('Hellish Rebuke'), dc: {} },
    });
    const result2 = await handleSavePath(empty);
    expect(result2).toBeUndefined();
    const ctx2 = empty.rollDamage.mock.calls[0][0].context;
    expect(ctx2.saveType).toBeUndefined();
    expect(ctx2.dcSuccess).toBeUndefined();
    expect(empty.rollDamage).toHaveBeenCalledTimes(1);
    consoleSpy.mockRestore();
  });
});
