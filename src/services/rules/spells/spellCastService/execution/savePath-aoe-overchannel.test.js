// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// savePath AoE OVERCHANNEL lane — the '[Overchannel Maximize]' suffix ternary in
// savePath.js resolveAoeDamageInfo + the overchannel trio stamp in
// buildSaveAttackAoePopup. OWNERSHIP (family map, cited not re-grown): exact
// payload key-set + inactive trio bytes + soulstitch tuple + fetch/roller
// census + damage ladder -> savePath-aoe-damage.test.js; EE deny table +
// selector tuples + intMod clamp divergence -> savePath-aoe-empowered-evocation
// .test.js (which delegates the suffix-x-EE interaction HERE); lv0 slotLevel
// survival + maximized-roller routing -> savePath-single-target.test.js;
// computeOverchannel module face (useCount+1, slot 1-5 gate, single-target
// suffix bake via appendBonusTerm) -> damageCalculation.test.js; marker-strip
// regex -> diceRoller.test.js; per-target rolls + fold ->
// SaveAttackAoeModal.overchannel.test.jsx.
//
// MECHANISM VERDICT (source bytes): on the AoE lane overchannel is FLAG-DRIVEN,
// and the '[Overchannel Maximize]' suffix is a marker byte only. The modal never
// parses the suffix (it gates on overchannelActive and rolls per target);
// diceRoller strips ALL bracketed markers before parsing, so 'X [Overchannel
// Maximize]' survives as dice X. overchannelFormula is READ NOWHERE on this
// lane (handleAoE destructures active+useCount only; resolveAoeDamageInfo never
// takes a formula) — T1 r4 pins the non-leak with a poison value. The suffix
// rides the RAW slot dice — the inverse of computeOverchannel's single-target
// bake (appendBonusTerm); a bake here would refold INT per-target (the CLA-120
// bug shape). T2 pins that dedupe byte — the sole EE interaction delegated here.
//
// MOCK CENSUS vs savePath.js REAL import graph: diceRoller bare vi.fn x2 —
// NEVER rolled at AoE cast resolution (picker rolls per target).
// postCastRiderService stubbed (graph-required via damageCalculation.js's
// import) with byte-faithful copies of the real getEmpoweredEvocationFeatures /
// getEmpoweredEvocationIntModifier gates so the holder fixture cannot lie.
// useRuntimeState graph-required (damageCalculation.js setRuntimeValue);
// setRuntimeValue pinned 0-call — the useCount write is computeOverchannel's
// (single-target lane only). damageUtils getCombatContext -> null; range-
// Validation + spellOverlayService + damageCalculation + psychicVeilService are
// REAL leaves (null ctx -> no overlay fetch; endPsychicVeil inert via the
// mocked getRuntimeValue -> []); fetch stubbed as a no-network sentinel (the
// fetch lane is aoe-damage's). savePath.js NEVER mocked. Campaign lockdown:
// 'test-campaign' only.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => undefined),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../../dice/diceRoller.js', () => ({
  rollExpression: vi.fn(),
  rollExpressionMaximized: vi.fn(),
}));

vi.mock('../../postCastRiderService.js', () => ({
  triggerSculptSpells: vi.fn(() => Promise.resolve([])),
  // BYTE-FAITHFUL copies of the real postCastRiderService.js
  // getEmpoweredEvocationFeatures / getEmpoweredEvocationIntModifier — the real
  // gate runs against the fixture; canned []/0 selectors would vacuate the
  // school gates in damageCalculation.js resolveEmpoweredEvocationIntMod.
  getEmpoweredEvocationFeatures: vi.fn((playerStats) => {
    const rawPassives = playerStats.automation?.passives;
    if (rawPassives == null) {
      console.error('[postCastRiderService] Missing array:', rawPassives);
      throw new Error('Expected array, got ' + rawPassives);
    }
    return rawPassives.filter(p => p.type === 'empowered_evocation');
  }),
  getEmpoweredEvocationIntModifier: vi.fn((playerStats) => {
    const intAbility = playerStats.abilities.find(a => a.name === 'Intelligence');
    return intAbility?.bonus || 0;
  }),
}));

vi.mock('../../../combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(async () => null),
}));

const { handleSavePath } = await import('./savePath.js');
const { rollExpression, rollExpressionMaximized } = await import('../../../../dice/diceRoller.js');
const { setRuntimeValue } = await import('../../../../../hooks/runtime/useRuntimeState.js');

const readDisk = (p) => JSON.parse(readFileSync(join(process.cwd(), p), 'utf8'));
const spellByName = (list, name) => {
  const sp = list.find((s) => s.name === name);
  if (!sp) throw new Error(`disk row missing: ${name}`);
  return sp;
};
// Generic deep walk (5e subclasses[].class_levels[].features vs 2024 majors[].features).
const findFeature = (node, name, type) => {
  if (!node || typeof node !== 'object') return null;
  if (Array.isArray(node)) {
    for (const n of node) { const hit = findFeature(n, name, type); if (hit) return hit; }
    return null;
  }
  if (node.name === name && node.automation?.type === type) return node;
  for (const key of Object.keys(node)) {
    const hit = findFeature(node[key], name, type);
    if (hit) return hit;
  }
  return null;
};

const spells5e = readDisk('public/data/spells.json');
const spells2024 = readDisk('public/data/2024/spells.json');
const BURNING_5E = spellByName(spells5e, 'Burning Hands');
const FIREBALL_5E = spellByName(spells5e, 'Fireball');
const ACID_SPLASH_2024 = spellByName(spells2024, 'Acid Splash');

// REAL disk automation rows: Overchannel (fixture holder) + Empowered Evocation (T2 gate).
const OVERCHANNEL_5E = findFeature(readDisk('public/data/classes.json'), 'Overchannel', 'overchannel');
const EE_5E = findFeature(readDisk('public/data/classes.json'), 'Empowered Evocation', 'empowered_evocation');

function wizard(passives) {
  return {
    name: 'TestEvoker',
    abilities: [{ name: 'Intelligence', bonus: 5 }],
    automation: { passives },
  };
}

function makeArgs(overrides = {}) {
  return {
    spell: BURNING_5E,
    fullSpell: BURNING_5E,
    metaCtx: {},
    playerStats: wizard([{ name: OVERCHANNEL_5E.name, type: 'overchannel' }]),
    campaignName: 'test-campaign',
    mapName: null,
    getRuntimeValue: vi.fn(() => undefined),
    innateSorceryActive: false,
    effectiveDamageType: 'Fire',
    spellSaveDc: 18,
    overchannelActive: false,
    overchannelUseCount: 0,
    hasInvisible: false,
    ...overrides,
  };
}

/* KILL MATRIX (this lane; anchors are function names, not line numbers) */
/* M1 ternary inverted in resolveAoeDamageInfo (suffix baked while inactive) -> T1 r2 */
/* M2 suffix dropped while active                                           -> T1 r1 */
/* M3 suffix byte mutated (case/spacing/brackets)                           -> T1 r1 exact toBe */
/*    (the marker-strip regex itself is diceRoller.test.js's)                          */
/* M4 double-append (suffix x2)                                             -> T1 r1 match count */
/* M5 overchannelSpellLevel <- spell.level instead of slotLevel             -> T1 r3 (5 vs 3)  */
/* M6 buildSaveAttackAoePopup `|| 0` default dropped (undefined leaks)      -> T1 r2          */
/* M7 buildSaveAttackAoePopup `!!` coercion dropped (0 passes through)      -> T1 r2          */
/* M8 EE adder baked into suffixed AoE dice (CLA-120 regression)            -> T2 exact byte  */
/* M9 overchannelFormula leaks into payload.damage                          -> T1 r4 poison  */
/* M10 rolls fire at cast resolution (picker owns per-target rolls)         -> T1 0-call     */
/* M11 useCount write at cast (computeOverchannel owns it, single-target)   -> T1 0-call     */
/* M12 gate flip sends AoE into single-target lane                          -> modalName +   */
/*     absent rollDamage/getTargetInfo fixture keys crash on contact                          */

describe('savePath AoE overchannel — [Overchannel Maximize] suffix bytes + flag trio on saveAttackAoe (marker-only, flag-driven, rolled per target downstream)', () => {
  let consoleSpy;
  const fetchSpy = vi.fn(() => Promise.resolve({ ok: false, json: () => Promise.resolve({ overlays: [] }) }));

  beforeEach(() => {
    vi.clearAllMocks();
    consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubGlobal('fetch', fetchSpy);
    // disk-drift alarms — every pinned byte must still match disk.
    expect(BURNING_5E.school).toBe('Evocation'); // T2's EE gate passes on this row
    expect(BURNING_5E.damage.damage_at_slot_level['1']).toBe('3d6');
    expect(FIREBALL_5E.damage.damage_at_slot_level['5']).toBe('10d6');
    expect(ACID_SPLASH_2024.level).toBe(0);
    expect(ACID_SPLASH_2024.damage.damage_at_slot_level['0']).toBe('1d6');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('appends the exact [Overchannel Maximize] marker to raw slot dice when active and ships the verbatim flag trio (upcast slot byte, formula poison, lv0 golden, falsy-normalized inactive), never rolling or writing at cast resolution', async () => {
    const rows = [
      { label: 'r1 active lv1 cone: dice+suffix exact, single suffix',
        args: makeArgs({ overchannelActive: true, overchannelUseCount: 1 }),
        damage: '3d6 [Overchannel Maximize]', active: true, useCount: 1, spellLevel: 1 },
      { label: 'r2 inactive: raw dice, !! coerces 0->false, useCount ||0 normalizes undefined->0 (buildSaveAttackAoePopup trio)',
        args: makeArgs({ overchannelActive: 0, overchannelUseCount: undefined }),
        damage: '3d6', active: false, useCount: 0, spellLevel: 1 },
      { label: 'r3 upcast Fireball slot 5: suffix rides SLOT dice 10d6, spellLevel byte 5 != spell.level 3 (M5)',
        args: makeArgs({ spell: FIREBALL_5E, fullSpell: FIREBALL_5E, metaCtx: { slotLevel: 5 }, overchannelActive: true, overchannelUseCount: 2 }),
        damage: '10d6 [Overchannel Maximize]', active: true, useCount: 2, spellLevel: 5 },
      { label: 'r4 overchannelFormula read nowhere on the AoE lane: poison formula never surfaces in payload.damage',
        args: makeArgs({ overchannelActive: true, overchannelUseCount: 1, overchannelFormula: '99d99 [Overchannel Maximize]' }),
        damage: '3d6 [Overchannel Maximize]', active: true, useCount: 1, spellLevel: 1 },
      { label: 'r5 lv0 golden (caller-gated): REAL disk 2024 Acid Splash — spellLevel 0 ships verbatim through handleAoE `metaCtx?.slotLevel || spell.level`; the lv>=1 gate is computeOverchannel\'s (single-target lane), cited not re-grown',
        args: makeArgs({ spell: ACID_SPLASH_2024, fullSpell: ACID_SPLASH_2024, effectiveDamageType: 'Acid', overchannelActive: true, overchannelUseCount: 1 }),
        damage: '1d6 [Overchannel Maximize]', active: true, useCount: 1, spellLevel: 0 },
    ];

    for (const row of rows) {
      const popup = (await handleSavePath(row.args)).automationPopup;

      expect(popup.modalName, row.label).toBe('saveAttackAoe'); // M12: single-target lane absent from fixture crashes on contact
      expect(popup.payload.damage, row.label).toBe(row.damage); // M1-M3, M9
      expect(popup.payload.overchannelActive, row.label).toBe(row.active); // M7
      expect(popup.payload.overchannelUseCount, row.label).toBe(row.useCount); // M6
      expect(popup.payload.overchannelSpellLevel, row.label).toBe(row.spellLevel); // M5
      expect((popup.payload.damage.match(/\[Overchannel Maximize\]/g) || []).length, row.label).toBe(row.active ? 1 : 0); // M4

      // Collaborator census: the AoE lane never rolls and never writes at cast
      // resolution — per-target rolls are the modal's, the useCount write is
      // computeOverchannel's (single-target lane only).
      expect(rollExpression, row.label).not.toHaveBeenCalled(); // M10
      expect(rollExpressionMaximized, row.label).not.toHaveBeenCalled(); // M10
      expect(setRuntimeValue, row.label).not.toHaveBeenCalled(); // M11
    }
    expect(consoleSpy).not.toHaveBeenCalled(); // every gate above is silent
  });

  // Sole EE interaction delegated here by savePath-aoe-empowered-evocation.test.js.
  // Dice-only carriage and the gated-scalar deny table are OWNED by that file — cited
  // per its family map, NOT re-grown. This pins only that with overchannel ACTIVE on an
  // EE holder the adder stays out of the suffixed shared formula (the picker rolls per
  // target; a bake would refold INT per target — the CLA-120 bug shape).
  it('suffix-vs-EE dedupe byte: EE holder + active ships exactly 3d6 [Overchannel Maximize] — the INT adder NEVER bakes before the marker (inverse of computeOverchannel single-target bake, damageCalculation.js appendBonusTerm)', async () => {
    const args = makeArgs({
      playerStats: wizard([
        { name: OVERCHANNEL_5E.name, type: 'overchannel' },
        { name: EE_5E.name, type: 'empowered_evocation' },
      ]),
      overchannelActive: true,
      overchannelUseCount: 1,
    });

    const popup = (await handleSavePath(args)).automationPopup;

    expect(popup.payload.damage).toBe('3d6 [Overchannel Maximize]'); // M2/M8 — no '+ 5', no EE marker
    expect(popup.payload.empoweredEvocationIntMod).toBe(5); // the adder rides only as its own scalar
    expect(rollExpressionMaximized).not.toHaveBeenCalled(); // maximization is the modal's, per target
    expect(consoleSpy).not.toHaveBeenCalled();
  });
});