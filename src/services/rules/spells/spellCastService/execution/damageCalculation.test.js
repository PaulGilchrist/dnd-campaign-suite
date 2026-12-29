// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 10:27:56
// FT-087 Spell Sniper base lane — damageCalculation.js module-direct face (owner split #1468).
// Owned here: computeRange :15 (FT-087 clause (d) spellRangeBonus/cantripRangeBonus gating +
// the >=10 ft gate in applyRangeBonus :11), computeBlessedStrikes :118, computeRadiantSoul :149,
// computeOverchannel :237. NOT re-covered here (sibling lanes own them): computeEmpoweredEvocation
// -> damageCalculation-cla120.test.js (this lane never calls the EE selectors — pinned as lane
// isolation); attack-roll step / spellContext dedupe / potent-cantrip seam / AoE payload /
// chain-level bake -> the cla120, attackRollDamageCalc, savePath and
// spellCastService lane files (the directSpellDamageSteps lane was DELETED in
// fixpass#1149/S72 — the spell lane never ran). Range-text parsing (feet regex, plurals, numeric, Touch/Self) is
// owned by src/services/rules/combat/rangeValidation.test.js; this module only DELEGATES
// (rangeToFeet/computeEffectiveSpellRange/getDistanceFeet/computeRangeEffect), so parsing rows
// are NOT pinned here — only the delegation boundary and this module's own gates.
// Quirk ledger (pinned honestly below):
//   - Upcast producers stamp {level:slotLevel, baseLevel:0}; BOTH cantrip gates honor baseLevel
//     (computeRange :31, computeBlessedStrikes :119), so an upcast cantrip keeps its bonus.
//   - Q13 signed fold (owner ruling 2026-12-19): WIS/CHA mods fold SIGNED — the zero-floor is
//     REMOVED and the gates are NONZERO (never `> 0`), so a negative modifier subtracts (' - N').
//   - computeRadiantSoul :154 derefs playerStats.name before any gate — missing name is a
//     TypeError with console untouched (#1360 family).
//   - A raw-disk passive without the producer's hasAutomation stamp is inert for Radiant Soul.
//   - appendBonusTerm :86 dedupes on the marker: re-entry keeps each tag EXACTLY ONCE (#1348)
//     and a null base logs + passes through (never 'null + N [Tag]').
//   - getRuntimeValue is called with 2 args on reads; setRuntimeValue with 4 on writes.
// NO-CLOCK: pure grid-distance + string fold, zero timers/Date in unit or fixtures.
// HP-key: only computeOverchannel writes, and writes only 'Overchannel_useCount'.
// Campaign lockdown: every runtime write asserted targets 'test-campaign' only.
// Security: no external/injected content applied — edits derive solely from repo source, disk
// data (public/data/spells.json, 2024/spells.json, 2024/feats.json, 2024/classes.json), and the
// task instruction.
// 2026-12-12 audit pass: 10 tests kept; redundant table rows removed (dc gate proven once via
// Sacred Flame — the 5e Poison Spray oddity row duplicated it; <10 ft gate proven once via the
// 9 ft boundary row — the Touch row re-tested delegated parsing; numeric-range row re-tested
// delegated parsing; CHA-0 row duplicated the absent/-1 chaMod gates) and stale line-number
// citations refreshed to current source.
// 2026-12-25 audit pass: removed the standalone 'absent stored count' overchannel test — its
// undefined -> ?? 0 -> first-charge-writes-1 path is byte-identical to the armed-use test's
// fresh-store sub-case (same `?? 0` leg, no branch between null and undefined), which now pins
// the realistic undefined shape; refreshed stale damageCalculation.js line citations to current
// source. 12 -> 11 tests.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cloneDeep } from 'lodash';
import { describe, it, expect, vi, beforeEach } from 'vitest';

// Range-free collaborator isolation: computeRange/blessed/radiant/overchannel never touch the
// EE selectors (owned by damageCalculation-cla120.test.js); byte-equivalent copies of the real
// selectors (postCastRiderService.js) so the mock cannot lie, plus not-called assertions below.
vi.mock('../../postCastRiderService.js', () => ({
  getEmpoweredEvocationFeatures: vi.fn(),
  getEmpoweredEvocationIntModifier: vi.fn(),
}));

// REAL setRuntimeValue fetches (useRuntimeState.js:110) — mock the network edge. getRuntimeValue
// must exist in the factory too: rangeCheck.js (auto-loaded via rangeValidation.js) imports it;
// this lane injects its own spy where a read is wanted.
vi.mock('../../../../../hooks/runtime/useRuntimeState.js', () => ({
  setRuntimeValue: vi.fn(),
  getRuntimeValue: vi.fn(),
}));

import { computeRange, computeBlessedStrikes, computeRadiantSoul, computeOverchannel } from './damageCalculation.js';
import { getEmpoweredEvocationFeatures, getEmpoweredEvocationIntModifier } from '../../postCastRiderService.js';
import { setRuntimeValue } from '../../../../../hooks/runtime/useRuntimeState.js';

const readDisk = (p) => JSON.parse(readFileSync(join(process.cwd(), p), 'utf8'));
const spellByName = (list, name) => {
  const sp = list.find((s) => s.name === name);
  if (!sp) throw new Error(`disk row missing: ${name}`);
  return sp;
};

const spells24 = readDisk('public/data/2024/spells.json');
const feats24 = readDisk('public/data/2024/feats.json');
const classes24 = readDisk('public/data/2024/classes.json');

const PS24 = spellByName(spells24, 'Poison Spray');       // 30 feet, ranged, NO dc — FT-087 eligible
const SF24 = spellByName(spells24, 'Sacred Flame');        // 60 feet, attack_type null (#46), dc DEX — save-only spell
const TOLL24 = spellByName(spells24, 'Toll the Dead');     // 60 feet, attack_type null, dc WIS
const CO24 = spellByName(spells24, 'Chromatic Orb');       // lv1, 90 feet, ranged
const GB24 = spellByName(spells24, 'Guiding Bolt');        // lv1, Radiant, '4d6'
const FIREBALL24 = spellByName(spells24, 'Fireball');      // lv3, Fire, '8d6'
const CHILL24 = spellByName(spells24, 'Chill Touch');      // Necrotic — radiant mismatch control
const PF24 = spellByName(spells24, 'Produce Flame');       // range 'Self' — null-parse control
const SPD24 = spellByName(spells24, 'Spare the Dying');    // damage null — no-damage control

// Disk-backed feat values (never hardcoded): Spell Sniper +60 (2024 disk only — 5e Spell Sniper
// feats.json row has no spellRangeBonus), Improved Elemental Fury +300 cantrip range.
const SNIPER_BONUS = spellByName(feats24, 'Spell Sniper').rangeEffects.spellRangeBonus; // 60
const ief = classes24
  .find((c) => c.name === 'Druid')
  .class_levels.find((l) => l.level === 15)
  .features.find((f) => f.name === 'Improved Elemental Fury');
const RAW_CRB = Array.isArray(ief.automation) ? ief.automation.map((a) => a.rangeBonusCantrip).filter(Boolean)[0] : ief.automation.rangeBonusCantrip;
if (!RAW_CRB) throw new Error('disk drift: Improved Elemental Fury lost rangeBonusCantrip');
const CANTRIP_BONUS = Number(String(RAW_CRB).match(/(\d+)/)[1]); // 300

const cleric7 = classes24.find((c) => c.name === 'Cleric').class_levels.find((l) => l.level === 7);
const BLESSED = cleric7.features.find((f) => f.name === 'Blessed Strikes');
const IMPROVED_BS = classes24.find((c) => c.name === 'Cleric').class_levels.find((l) => l.level === 14).features.find((f) => f.name === 'Improved Blessed Strikes');
const RS_FEATURE = classes24.find((c) => c.name === 'Warlock').majors.find((m) => m.name === 'Celestial Patron').features.find((f) => f.name === 'Radiant Soul');
const RS_AUTO = RS_FEATURE.automation.find((a) => a.type === 'radiant_soul');
const OC_AUTO = classes24.find((c) => c.name === 'Wizard').majors.find((m) => m.name === 'Evoker').features.find((f) => f.name === 'Overchannel').automation;

// Producer shapes flattened byte-for-byte:
// actions row ~ automationCollector flatten; radiant passive ~ core-handlers.js:446-455 verbatim.
const BS_ACTION = { name: BLESSED.name, ...BLESSED.automation };
const IBS_ACTION = { name: IMPROVED_BS.name, ...IMPROVED_BS.automation };
const RS_PASSIVE = {
  type: 'radiant_soul',
  name: RS_FEATURE.name,
  damageTypes: RS_AUTO.damageTypes,
  damageExpression: RS_AUTO.damageExpression,
  oncePerTurn: !!RS_AUTO.oncePerTurn,
  hasAutomation: true,
};
const OC_PASSIVE = { name: 'Overchannel', ...OC_AUTO };
const GB = GB24.damage.damage_at_slot_level['1'];       // '4d6' disk byte
const FB = FIREBALL24.damage.damage_at_slot_level['3'];  // '8d6' disk byte

// Grid positions: FEET_PER_CELL=5 is rangeValidation's (delegated, cited) — straight-Y axis.
const ATK = { gridX: 0, gridY: 0 };
const at = (ft) => {
  if (!Number.isInteger(ft / 5)) throw new Error(`non-grid distance: ${ft}`);
  return { gridX: 0, gridY: ft / 5 };
};

const MISS = (reason) => ({ isAutoMiss: true, rangeReason: reason });

describe('computeRange — FT-087 Spell Sniper band arithmetic (damageCalculation.js:15)', () => {
  beforeEach(() => {
    // disk-drift alarms: bytes this lane pins must still match disk.
    expect([PS24.range, PS24.level, PS24.attack_type, 'dc' in PS24]).toEqual(['30 feet', 0, 'ranged', false]);
    expect([SF24.range, !!SF24.dc, SF24.attack_type]).toEqual(['60 feet', true, null]);
    expect(SNIPER_BONUS).toBe(60);
    getEmpoweredEvocationFeatures.mockReset();
    getEmpoweredEvocationIntModifier.mockReset();
    getEmpoweredEvocationFeatures.mockImplementation((ps) => (ps.automation?.passives ?? []).filter((p) => p.type === 'empowered_evocation'));
    getEmpoweredEvocationIntModifier.mockImplementation((ps) => (ps.abilities?.find((a) => a.name === 'Intelligence')?.bonus) || 0);
    vi.mocked(setRuntimeValue).mockReset();
  });

  it('moves the auto-miss bound exactly +60 (clause (d), disk 2024) and stacks with Distant multiplicatively', () => {
    const feat = { spellRangeBonus: SNIPER_BONUS };
    const distant = { metamagicDistant: true };
    const psSnapshot = cloneDeep(PS24);

    // base 30 ft: auto-miss beyond 2x30 = 60 (control, unchanged)
    expect(computeRange(PS24, {}, ATK, at(65), {})).toStrictEqual(MISS('Out of range (65 ft > 60 ft)'));
    // +60: effective 90, auto-miss bound 60 -> (30+60)x2 = 180
    expect(computeRange(PS24, {}, ATK, at(65), feat)).toStrictEqual({});
    expect(computeRange(PS24, {}, ATK, at(175), feat)).toStrictEqual({});
    expect(computeRange(PS24, {}, ATK, at(185), feat)).toStrictEqual(MISS('Out of range (185 ft > 180 ft)'));
    // Distant doubles base to 60 first (computeEffectiveSpellRange), then +60 -> 120, bound 240
    expect(computeRange(PS24, distant, ATK, at(125), {})).toStrictEqual(MISS('Out of range (125 ft > 120 ft)'));
    expect(computeRange(PS24, distant, ATK, at(125), feat)).toStrictEqual({});
    expect(computeRange(PS24, distant, ATK, at(245), feat)).toStrictEqual(MISS('Out of range (245 ft > 240 ft)'));

    // purity + lane isolation (EE face belongs to the cla120 lane)
    expect(PS24).toStrictEqual(psSnapshot);
    expect(getEmpoweredEvocationFeatures).not.toHaveBeenCalled();
    expect(getEmpoweredEvocationIntModifier).not.toHaveBeenCalled();
    expect(vi.mocked(setRuntimeValue)).not.toHaveBeenCalled();
  });

  it('eligibility gates: dc-present, attack_type absent, <10 ft, leveled-vs-cantrip (disk rows)', () => {
    const feat = { spellRangeBonus: SNIPER_BONUS };
    const rows = [
      // save spells excluded by the !dc gate (Sacred Flame — #46 nulled its attack_type): eff stays 60, bound 120
      { label: 'dc present (Sacred Flame)', spell: SF24, metaCtx: {}, featEffects: feat, target: at(125), expect: MISS('Out of range (125 ft > 120 ft)') },
      // attack_type null (Toll the Dead): !!null is false -> excluded
      { label: 'attack_type null', spell: TOLL24, metaCtx: {}, featEffects: feat, target: at(125), expect: MISS('Out of range (125 ft > 120 ft)') },
      // exactly 10 ft passes the >=10 gate (boundary): eff 30+60=70, 65 ft is inside
      { label: 'exactly 10 ft boundary passes', spell: { ...PS24, range: '10 feet' }, metaCtx: {}, featEffects: feat, target: at(65), expect: {} },
      // 9 ft fails the >=10 gate: eff stays 9, bound 18 — reason byte proves no +60 was folded
      { label: '9 ft boundary skipped', spell: { ...PS24, range: '9 feet' }, metaCtx: {}, featEffects: feat, target: at(65), expect: MISS('Out of range (65 ft > 18 ft)') },
      // cantripRangeBonus (disk +300, Improved Elemental Fury) is level-0 only: leveled Chromatic Orb denied
      { label: 'leveled denied cantripRangeBonus', spell: CO24, metaCtx: {}, featEffects: { cantripRangeBonus: CANTRIP_BONUS }, target: at(200), expect: MISS('Out of range (200 ft > 180 ft)') },
      // same bonus, real cantrip: 30+300=330 -> 200 ft passes
      { label: 'cantrip gets cantripRangeBonus', spell: PS24, metaCtx: {}, featEffects: { cantripRangeBonus: CANTRIP_BONUS }, target: at(200), expect: {} },
      // Upcast producer useSimpleSpellHandlers.js:168 stamps {level:slotLevel, baseLevel:0} —
      // the computeRange :31 gate accepts baseLevel (symmetric with computeBlessedStrikes :119),
      // so the upcast cantrip KEEPS cantripRangeBonus.
      { label: 'upcast-cantrip shape keeps cantripRangeBonus', spell: { ...PS24, level: 3, baseLevel: 0 }, metaCtx: {}, featEffects: { cantripRangeBonus: CANTRIP_BONUS }, target: at(200), expect: {} },
      // Falsifiability pair: a LEVELED spell wearing the same upcast shape {level:3, baseLevel:1}
      // is NOT a cantrip — no baseLevel===0, no bonus (bound stays 90x2=180).
      { label: 'leveled upcast shape still denied cantripRangeBonus', spell: { ...CO24, level: 3, baseLevel: 1 }, metaCtx: {}, featEffects: { cantripRangeBonus: CANTRIP_BONUS }, target: at(200), expect: MISS('Out of range (200 ft > 180 ft)') },
    ];
    for (const row of rows) {
      const before = cloneDeep(row.spell);
      expect(computeRange(row.spell, row.metaCtx, ATK, row.target, row.featEffects), row.label).toStrictEqual(row.expect);
      expect(row.spell, row.label).toStrictEqual(before); // inputs never mutated
    }
  });

  it('guard contract: missing positions, Self/Special ranges, absent metaCtx/featEffects', () => {
    const feat = { spellRangeBonus: SNIPER_BONUS, cantripRangeBonus: CANTRIP_BONUS };
    // gridless leniency (FT-087 live note: chip lane omits pos — computeRange must pass, never invent a miss)
    expect(computeRange(PS24, {}, null, at(500), feat)).toStrictEqual({});
    expect(computeRange(PS24, {}, ATK, undefined, feat)).toStrictEqual({});
    // 'Self' parses to null (rangeValidation) -> early {}, even with every bonus armed
    expect(computeRange(PF24, {}, ATK, at(500), feat)).toStrictEqual({});
    expect(computeRange({ ...PS24, range: 'Special' }, {}, ATK, at(500), feat)).toStrictEqual({});
    // undefined collaborators never crash: metaCtx rides through to the delegated parser and
    // featEffects ?? {} keeps the bonus fold inert (:35)
    expect(computeRange(PS24, undefined, ATK, at(65), undefined)).toStrictEqual(MISS('Out of range (65 ft > 60 ft)'));
    expect(computeRange(PS24, { metamagicDistant: true }, ATK, at(125), undefined)).toStrictEqual(MISS('Out of range (125 ft > 120 ft)'));
  });
});

describe('computeBlessedStrikes — Wisdom-on-cantrip fold (damageCalculation.js:100)', () => {
  const cleric = (wis) => ({ name: 'TestCleric', abilities: wis === undefined ? [] : [{ name: 'Wisdom', bonus: wis }], automation: { actions: [BS_ACTION] } });

  it('applies +WIS once when the chosen option is Spellcasting and denies every skipped gate (disk byte table)', () => {
    const F = PS24.damage.damage_at_slot_level['0']; // '1d12' disk byte
    const rows = [
      { label: 'chosen Potent Spellcasting folds +5', spell: PS24, ps: cleric(5), chosen: 'Potent Spellcasting', expect: '1d12 + 5 [Blessed Strikes]', reads: 1 },
      { label: 'choice is case-normalized', spell: PS24, ps: cleric(5), chosen: 'potent spellcasting', expect: '1d12 + 5 [Blessed Strikes]', reads: 1 },
      { label: 'chosen Divine Strike (the other disk option) skips', spell: PS24, ps: cleric(5), chosen: 'Divine Strike', expect: F, reads: 1 },
      { label: 'multi-option with no choice yet skips (:113)', spell: PS24, ps: cleric(5), chosen: undefined, expect: F, reads: 1 },
      // Class A flip (modifier-laundering family): the passive (BS_ACTION) is PRESENT, so an
      // absent Wisdom row is a CORRUPT face, not a legit absent-passive 0 — the adder now
      // refuses LOUDLY (errs 1) and forfeits (expect F unchanged — base formula rides).
      { label: 'Wisdom ability absent (passive present) -> corrupt: loud refusal, adder forfeited', spell: PS24, ps: cleric(undefined), chosen: 'Potent Spellcasting', expect: F, reads: 1, errs: 1 },
      // Q13 signed fold (owner ruling 2026-12-19): "add your Wisdom modifier" is RAW-SIGNED —
      // no "minimum of 0" clause; the pre-fix Math.max(0,…) floor CLAMPED this to passthrough.
      { label: 'Q13: WIS -2 folds SIGNED " - 2" (never clamps)', spell: PS24, ps: cleric(-2), chosen: 'Potent Spellcasting', expect: '1d12 - 2 [Blessed Strikes]', reads: 1 },
      { label: 'non-cantrip (Guiding Bolt lv1) skips before any read', spell: GB24, ps: cleric(5), chosen: 'Potent Spellcasting', formula: GB24.damage.damage_at_slot_level['1'], expect: '4d6', reads: 0 },
      { label: 'cantrip without damage (Spare the Dying) skips before any read', spell: SPD24, ps: cleric(5), chosen: 'Potent Spellcasting', formula: null, expect: null, reads: 0 },
      // upcast shape {level:3, baseLevel:0} (useSimpleSpellHandlers.js:168): baseLevel===0 IS honored here —
      // the computeRange :31 gate is symmetric with this one (:119).
      { label: 'upcast-cantrip shape keeps baseLevel gate', spell: { ...PS24, level: 3, baseLevel: 0 }, ps: cleric(3), chosen: 'Potent Spellcasting', expect: '1d12 + 3 [Blessed Strikes]', reads: 1 },
      // fix#1469(b): null formula logs once and passes through — pre-fix capture was
      // 'null + 5 [Blessed Strikes]' literal bytes (flipped honesty pin #1469)
      { label: 'fix#1469(b): null empEvocFormula logs + passes through (never "null +")', spell: PS24, ps: cleric(5), chosen: 'Potent Spellcasting', formula: null, expect: null, reads: 1, errs: 1 },
      // fix#1469(c): fold-once dedupe on the marker (#1348 tag-count-exactly-one)
      { label: 'pre-tagged [Blessed Strikes] base never re-tags (dedupe)', spell: PS24, ps: cleric(5), chosen: 'Potent Spellcasting', formula: '1d12 + 5 [Blessed Strikes]', expect: '1d12 + 5 [Blessed Strikes]', reads: 1 },
    ];
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    for (const row of rows) {
      errSpy.mockClear();
      const grv = vi.fn(() => row.chosen);
      const result = computeBlessedStrikes(row.spell, 'formula' in row ? row.formula : F, row.ps, 'test-campaign', grv);
      expect(result, row.label).toBe(row.expect);
      if (typeof result === 'string') {
        expect(result, row.label).not.toContain('null'); // 'null' substring NEVER appears
        expect((result.match(/\[Blessed Strikes\]/g) ?? []), row.label).toHaveLength(row.expect.includes('[Blessed Strikes]') ? 1 : 0); // #1348
      }
      expect(errSpy.mock.calls, row.label).toHaveLength(row.errs ?? 0);
      expect(grv.mock.calls, row.label).toHaveLength(row.reads);
      if (row.reads) expect(grv.mock.calls[0], row.label).toStrictEqual(['TestCleric', '_Blessed_Strikes_option', 'test-campaign']);
    }
    errSpy.mockRestore();
  });

  it('feature-selection gates: upgraded disk twin never matches, no-actions passes through, single-option auto-applies', () => {
    const F = PS24.damage.damage_at_slot_level['0'];
    // REAL disk twin: Improved Blessed Strikes (lv14) carries upgrades:"Blessed Strikes" — the !a.upgrades
    // guard (:125) is live-data-relevant, not dead.
    const grvUp = vi.fn(() => 'Potent Spellcasting');
    expect(computeBlessedStrikes(PS24, F, { name: 'TestCleric', abilities: [{ name: 'Wisdom', bonus: 5 }], automation: { actions: [IBS_ACTION] } }, 'test-campaign', grvUp)).toBe(F);
    expect(grvUp).not.toHaveBeenCalled(); // :127 find-miss exits before the runtime read

    const grvNoAuto = vi.fn();
    expect(computeBlessedStrikes(PS24, F, { name: 'TestCleric', abilities: [{ name: 'Wisdom', bonus: 5 }] }, 'test-campaign', grvNoAuto)).toBe(F);
    expect(grvNoAuto).not.toHaveBeenCalled();

    // synthetic spread of the REAL row with a single option (scan: no single-option damage_bonus spellcasting row exists on disk):
    // options.length === 1 auto-applies with no stored choice (:115).
    const single = { name: BLESSED.name, ...BLESSED.automation, options: ['Potent Spellcasting'] };
    const grvSingle = vi.fn(() => undefined);
    expect(computeBlessedStrikes(PS24, F, { name: 'TestCleric', abilities: [{ name: 'Wisdom', bonus: 5 }], automation: { actions: [single] } }, 'test-campaign', grvSingle)).toBe('1d12 + 5 [Blessed Strikes]');
    expect(grvSingle.mock.calls[0]).toStrictEqual(['TestCleric', '_Blessed_Strikes_option', 'test-campaign']);
  });
});

describe('computeRadiantSoul — Radiant/Fire Charisma fold (damageCalculation.js:125)', () => {
  const holder = (cha, passives = [RS_PASSIVE]) => ({ name: 'TestCelestial', abilities: cha === undefined ? [] : [{ name: 'Charisma', bonus: cha }], automation: { passives } });
  const KEY = '_radiantSoul_TestCelestial_oncePerTurn';

  beforeEach(() => {
    // disk-drift alarms
    expect(RS_AUTO.damageTypes).toEqual(['Radiant', 'Fire']);
    expect(GB).toBe('4d6');
    expect(FB).toBe('8d6');
    vi.mocked(setRuntimeValue).mockReset();
  });

  it('folds SIGNED CHA for matching damage types and denies every non-folding gate (disk-byte table)', () => {
    const rows = [
      { label: 'radiant spell folds +4', spell: GB24, formula: GB, cha: 4, onceUsed: false, expect: '4d6 + 4 [Radiant Soul]', reads: 1 },
      { label: 'fire spell folds too (damageTypes [Radiant,Fire])', spell: FIREBALL24, formula: FB, cha: 4, onceUsed: false, expect: '8d6 + 4 [Radiant Soul]', reads: 1 },
      { label: 'spell damage_type case-normalized', spell: { ...GB24, damage: { ...GB24.damage, damage_type: 'radiant' } }, formula: GB, cha: 4, onceUsed: false, expect: '4d6 + 4 [Radiant Soul]', reads: 1 },
      { label: 'once-per-turn latch set -> passthrough (read still happens, never written here)', spell: GB24, formula: GB, cha: 4, onceUsed: true, expect: GB, reads: 1 },
      { label: 'non-matching damage type (Chill Touch Necrotic)', spell: CHILL24, formula: '1d10', cha: 4, onceUsed: false, expect: '1d10', reads: 1 },
      // Q13 signed fold (owner ruling 2026-12-19): the CHA adder is RAW-SIGNED — the pre-fix
      // Math.max(0,…) floor + `> 0` gate CLAMPED this to passthrough. Bonus 0 and the absent
      // ability still ride the same NONZERO gate (next row).
      { label: 'Q13: CHA -1 folds SIGNED " - 1" (never clamps)', spell: GB24, formula: GB, cha: -1, onceUsed: false, expect: '4d6 - 1 [Radiant Soul]', reads: 1 },
      // Class A flip (modifier-laundering family): the radiant_soul passive is ARMED (holder
      // default), so an absent Charisma row is a CORRUPT face — the adder now refuses LOUDLY
      // (errs 1) and forfeits (expect GB unchanged — base formula rides; no '[Radiant Soul]'
      // byte, so the consume-owner latch stays unburned).
      { label: 'Charisma ability absent (passive armed) -> corrupt: loud refusal, adder forfeited', spell: GB24, formula: GB, cha: undefined, onceUsed: false, expect: GB, reads: 1, errs: 1 },
      { label: 'no radiant passive -> passthrough (key read still runs :154-155)', spell: GB24, formula: GB, cha: 4, onceUsed: false, passives: [], expect: GB, reads: 1 },
      // raw disk automation byte WITHOUT the core-handlers.js:454 hasAutomation stamp -> inert:
      // the gate (:156) requires the producer's stamp, so a collector that forgot it silently loses the feature.
      { label: 'raw disk passive without hasAutomation stamp is inert', spell: GB24, formula: GB, cha: 4, onceUsed: false, passives: [{ type: RS_AUTO.type, name: RS_FEATURE.name, damageTypes: RS_AUTO.damageTypes }], expect: GB, reads: 1 },
      // fix#1469(b): null formula logs once and passes through — pre-fix capture was
      // 'null + 4 [Radiant Soul]' literal bytes (flipped honesty pin #1469)
      { label: 'fix#1469(b): null formula logs + passes through (never "null +")', spell: GB24, formula: null, cha: 4, onceUsed: false, expect: null, reads: 1, errs: 1 },
      // fix#1469(c): fold-once dedupe on the marker (#1348 tag-count-exactly-one)
      { label: 'pre-tagged [Radiant Soul] base never re-tags (dedupe)', spell: GB24, formula: '4d6 + 4 [Radiant Soul]', cha: 4, onceUsed: false, expect: '4d6 + 4 [Radiant Soul]', reads: 1 },
    ];
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    for (const row of rows) {
      errSpy.mockClear();
      const grv = vi.fn(() => row.onceUsed);
      const result = computeRadiantSoul(row.spell, holder(row.cha, row.passives), 'test-campaign', grv, row.formula);
      expect(result, row.label).toBe(row.expect);
      if (typeof result === 'string') {
        expect(result, row.label).not.toContain('null'); // 'null' substring NEVER appears
        expect((result.match(/\[Radiant Soul\]/g) ?? []), row.label).toHaveLength(row.expect.includes('[Radiant Soul]') ? 1 : 0); // #1348
      }
      expect(errSpy.mock.calls, row.label).toHaveLength(row.errs ?? 0);
      expect(grv.mock.calls, row.label).toHaveLength(row.reads);
      expect(grv.mock.calls[0]?.[0], row.label).toBe('TestCelestial');
      expect(grv.mock.calls[0]?.[1], row.label).toBe(KEY);
    }
    errSpy.mockRestore();
    expect(vi.mocked(setRuntimeValue)).not.toHaveBeenCalled(); // read-only latch lane — the consume owner lives elsewhere
  });

  it('missing playerStats.name throws TypeError before any gate, console untouched (#1360 family :154)', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const grv = vi.fn();
    expect(() => computeRadiantSoul(GB24, { abilities: [], automation: { passives: [] } }, 'test-campaign', grv, GB)).toThrow(TypeError);
    expect(errSpy).not.toHaveBeenCalled();
    expect(grv).not.toHaveBeenCalled();
    errSpy.mockRestore();
  });
});

describe('computeOverchannel — maximize tag + use-count writer (damageCalculation.js:144)', () => {
  beforeEach(() => {
    vi.mocked(setRuntimeValue).mockReset();
    expect([OC_PASSIVE.type, OC_PASSIVE.name, BLESSED.name]).toEqual(['overchannel', 'Overchannel', 'Blessed Strikes']);
  });

  it('missing automation.passives degrades LOUD, never dies (fix#126-boundary #1495 flip of the retired hard-error pin): exact console byte, deny-table off-shape, zero reads/writes', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const grv = vi.fn();
    const base = { campaignName: 'test-campaign', getRuntimeValue: grv, empEvocFormula: null, baseFormula: FB };
    // Pre-fix capture (this pin threw, killing executeSpellCast whole at index.js:875):
    // 'playerStats.automation.passives is required for overchannel check' + rider-zero.
    const emptyAuto = computeOverchannel({ spell: FIREBALL24, metaCtx: { overchannel: true, slotLevel: 3 }, playerStats: { name: 'TestWizard', automation: {} }, ...base });
    const noAuto = computeOverchannel({ spell: FIREBALL24, metaCtx: { overchannel: true, slotLevel: 3 }, playerStats: { name: 'TestWizard' }, ...base });
    // Lawful off-shape = the deny-table row shape: base formula rides
    // through untouched, overchannel never armed, use-count never charged.
    expect(emptyAuto).toStrictEqual({ overchannelFormula: FB, overchannelActive: false, overchannelUseCount: 0 });
    expect(noAuto).toStrictEqual({ overchannelFormula: FB, overchannelActive: false, overchannelUseCount: 0 });
    // LOUD contract: one console.error per degraded call, naming the missing passives —
    // shape asserted, exact wording free (message copy is not behavior).
    const msgs = errSpy.mock.calls.map((c) => c[0]);
    expect(msgs).toHaveLength(2);
    expect(msgs[0]).toContain('overchannelPassives');
    expect(msgs[0]).toContain('passives is missing');
    expect(msgs[1]).toBe(msgs[0]);
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(grv).not.toHaveBeenCalled(); // read :196 and charge-write :231 both live behind the guard
    errSpy.mockRestore();
  });

  it('armed use bakes [Overchannel Maximize] over the EE formula, counts up, and writes exactly one 4-arg runtime call', () => {
    const grv = vi.fn().mockReturnValueOnce('2').mockReturnValue(3); // first read: string from store -> Number-coerced
    const args = { spell: FIREBALL24, metaCtx: { overchannel: true, slotLevel: 3 }, playerStats: { name: 'TestWizard', automation: { passives: [OC_PASSIVE] } }, campaignName: 'test-campaign', getRuntimeValue: grv, baseFormula: FB };

    const first = computeOverchannel({ ...args, empEvocFormula: null });
    expect(first).toStrictEqual({ overchannelFormula: '8d6 [Overchannel Maximize]', overchannelActive: true, overchannelUseCount: 3 });
    // REAL getRuntimeValue arity is 2 (useRuntimeState.js:63) — campaignName is correctly NOT sent on reads
    expect(grv.mock.calls[0]).toStrictEqual(['TestWizard', 'Overchannel_useCount']);
    const setMock = vi.mocked(setRuntimeValue);
    expect(setMock.mock.calls).toStrictEqual([['TestWizard', 'Overchannel_useCount', 3, 'test-campaign']]);
    expect(grv.mock.invocationCallOrder[0]).toBeLessThan(setMock.mock.invocationCallOrder[0]);

    const second = computeOverchannel({ ...args, empEvocFormula: null, baseFormula: first.overchannelFormula });
    // fix#1469(c): appendBonusTerm dedupes [Overchannel Maximize] on the marker —
    // re-entry keeps the tag EXACTLY ONCE (#1348) while the use-count writer still
    // climbs. Pre-fix capture: '8d6 [Overchannel Maximize] [Overchannel Maximize]'.
    expect(second).toStrictEqual({ overchannelFormula: '8d6 [Overchannel Maximize]', overchannelActive: true, overchannelUseCount: 4 });
    expect(second.overchannelFormula.match(/\[Overchannel Maximize\]/g)).toHaveLength(1); // #1348 tag-count

    // EE formula wins over baseFormula (:224 empEvocFormula || baseFormula)
    const ee = computeOverchannel({ ...args, empEvocFormula: '8d6 + 5 [Empowered Evocation]', baseFormula: 'IGNORED' });
    expect(ee.overchannelFormula).toBe('8d6 + 5 [Empowered Evocation] [Overchannel Maximize]');

    // undefined stored count (fresh store — key never written, the realistic shape) coerces
    // through ?? 0 -> 1: the bare finite guard must NOT brick the fresh charge face.
    const fresh = computeOverchannel({ ...args, empEvocFormula: null, getRuntimeValue: vi.fn(() => undefined) });
    expect(fresh).toStrictEqual({ overchannelFormula: '8d6 [Overchannel Maximize]', overchannelActive: true, overchannelUseCount: 1 });

    // four armed paths, four writes (campaignName always sent on writes); second write carried count 4
    expect(setMock.mock.calls).toHaveLength(4);
    expect(setMock.mock.calls[1]).toStrictEqual(['TestWizard', 'Overchannel_useCount', 4, 'test-campaign']);
    expect(setMock.mock.calls[3]).toStrictEqual(['TestWizard', 'Overchannel_useCount', 1, 'test-campaign']);

    // fix#1469(b): armed over a NULL base — logs once, never bakes 'null [Overchannel
    // Maximize]', passes null through (consumers fall back via `overchannelFormula ||
    // formula`, savePath.js:255). Count still climbs: 5th write, grv default 3 -> 4.
    const bsSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const nullBase = computeOverchannel({ ...args, empEvocFormula: null, baseFormula: null });
    expect(nullBase).toStrictEqual({ overchannelFormula: null, overchannelActive: true, overchannelUseCount: 4 });
    expect(bsSpy.mock.calls).toHaveLength(1);
    expect(bsSpy.mock.calls[0][0]).not.toContain('null');
    bsSpy.mockRestore();
    expect(setMock.mock.calls).toHaveLength(5);
    expect(setMock.mock.calls[4]).toStrictEqual(['TestWizard', 'Overchannel_useCount', 4, 'test-campaign']);
  });

  it('every unarmed gate returns the base formula untouched with zero writes (deny table)', () => {
    const rows = [
      { label: 'no overchannel passive -> no runtime read at all', passives: [RS_PASSIVE], spell: FIREBALL24, metaCtx: { overchannel: true, slotLevel: 3 }, reads: 0 },
      { label: 'overchannel flag absent', passives: [OC_PASSIVE], spell: FIREBALL24, metaCtx: {}, reads: 1 },
      { label: 'overchannel flag false', passives: [OC_PASSIVE], spell: FIREBALL24, metaCtx: { overchannel: false, slotLevel: 3 }, reads: 1 },
      { label: 'slotLevel 6 out of 1-5 band (slotLevel beats spell.level :192)', passives: [OC_PASSIVE], spell: FIREBALL24, metaCtx: { overchannel: true, slotLevel: 6 }, reads: 1 },
      { label: 'cantrip slot 0 invalid (:0-swallow census :192)', passives: [OC_PASSIVE], spell: PS24, metaCtx: { overchannel: true }, reads: 1 },
      { label: 'spell without damage', passives: [OC_PASSIVE], spell: { ...SPD24, level: 1 }, metaCtx: { overchannel: true }, reads: 1 },
    ];
    for (const row of rows) {
      vi.mocked(setRuntimeValue).mockClear();
      const grv = vi.fn(() => 0);
      const result = computeOverchannel({ spell: row.spell, metaCtx: row.metaCtx, playerStats: { name: 'TestWizard', automation: { passives: row.passives } }, campaignName: 'test-campaign', getRuntimeValue: grv, empEvocFormula: null, baseFormula: 'X' });
      expect(result, row.label).toStrictEqual({ overchannelFormula: 'X', overchannelActive: false, overchannelUseCount: 0 });
      expect(grv.mock.calls, row.label).toHaveLength(row.reads);
      expect(vi.mocked(setRuntimeValue), row.label).not.toHaveBeenCalled();
    }
  });

  it('corrupt stored count refuses the charge BEFORE the arithmetic — deny-table off-shape, exact-zero-write census, one defect-naming console.error; the finite face still increments (fence R)', () => {
    // fixpass#842 NaN-GATE TIER-2 FENCE R lane 2: 'abc' under
    // Overchannel_useCount coerces to NaN through Number('abc' ?? 0) — the
    // armed leg would compute NaN + 1 and WRITE it (pool reset to the NaN
    // face; getOverchannelNecroticDamage would bake 'NaNd12'). The bare
    // guard (the ?? 0 default leg is the provably finite literal —
    // non-finite can ONLY be a corrupt stored bucket) refuses BEFORE the
    // arithmetic: deny-table off-shape (base formula rides through
    // untouched — the spell still fires via the consumer fallback), the
    // read still happens (it surfaced the defect), ZERO setRuntimeValue
    // calls, ONE console.error naming the defect.
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const armedArgs = (grv) => ({ spell: FIREBALL24, metaCtx: { overchannel: true, slotLevel: 3 }, playerStats: { name: 'TestWizard', automation: { passives: [OC_PASSIVE] } }, campaignName: 'test-campaign', getRuntimeValue: grv, empEvocFormula: null, baseFormula: FB });
    for (const stored of ['abc', {}, Infinity]) {
      vi.mocked(setRuntimeValue).mockClear();
      errSpy.mockClear();
      const grv = vi.fn(() => stored);
      const result = computeOverchannel(armedArgs(grv));
      expect(result, String(stored)).toStrictEqual({ overchannelFormula: FB, overchannelActive: false, overchannelUseCount: 0 });
      expect(grv.mock.calls, String(stored)).toHaveLength(1); // read happened; the WRITE leg refused
      expect(vi.mocked(setRuntimeValue), String(stored)).not.toHaveBeenCalled();
      expect(errSpy, String(stored)).toHaveBeenCalledTimes(1);
      expect(errSpy.mock.calls[0][0]).toContain('Overchannel_useCount');
      expect(errSpy.mock.calls[0][0]).toContain('not a finite number');
      expect(errSpy.mock.calls[0].slice(1)).toEqual(['TestWizard', stored]);
    }
    // The finite face still increments through the guard (pass-through
    // proven beside the refusal rows): stored 2 -> charged 3, one write.
    vi.mocked(setRuntimeValue).mockClear();
    errSpy.mockClear();
    const finite = computeOverchannel(armedArgs(vi.fn(() => 2)));
    expect(finite).toStrictEqual({ overchannelFormula: '8d6 [Overchannel Maximize]', overchannelActive: true, overchannelUseCount: 3 });
    expect(errSpy).not.toHaveBeenCalled();
    expect(vi.mocked(setRuntimeValue)).toHaveBeenCalledTimes(1);
    expect(vi.mocked(setRuntimeValue)).toHaveBeenCalledWith('TestWizard', 'Overchannel_useCount', 3, 'test-campaign');
    errSpy.mockRestore();
  });
});
