// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// CLA-120 lane — damageCalculation.js computeEmpoweredEvocation is the SINGLE OWNER of the
// cast-resolution INT fold (git 9f4a06ba6: "INT modifier added TWICE per damage roll").
// Cannot-regress: fresh formulas bake exactly one " + N [Empowered Evocation]"; pre-baked
// formulas pass through UNCHANGED, dedupe keyed on the MARKER string, never on the value
// (foreign-baked '+ 5' survives a caster INT 3). Negative INT folds SIGNED (fix#1468(a) —
// RAW adds the signed modifier; the old '> 0' clamp silently buffed weak-caster damage).
// Cited-by preservation: savePath-aoe-empowered-evocation.test.js:279 cites T1 for the
// marker-vs-value dedupe; savePath-single-target.test.js:208 cites this file for bake-unit
// ownership; the master chain bake byte '2d10 + 3 [Empowered Evocation]' is pinned at
// spellCastService.test.js:350.
// Level-source agnostic: the fold takes an ALREADY-RESOLVED formula string and never reads a
// damage ladder — the bake-vs-roll '2d10' pair (#1454 index.js vs noSavePath.js) is owned
// upstream in spellCastService.execute.test.js, so this lane's former disk-ladder re-pins are
// retired (any formula string is the same code path; the gate checks damage-block PRESENCE).
// Family split (CLA-120 INT fold), other seams owned there — not duplicated here:
//   attackRollDamageCalc-cla120-empowered-evocation.test.js   attack-roll step (rollBaseDamage)
//   directSpellDamageSteps-cla120-empowered-evocation.test.js  DELETED with the spell lane (fixpass#1149/S72 — the lane never ran; the pre-baked [EE] dedupe seam died with the file)
//   attackPostProcessing-cla120-potent-cantrip.test.js         potent-cantrip miss-half fold seam
//   savePath-aoe-empowered-evocation.test.js                   AoE save payload + the loud
//                                                              missing-passives degrade (the
//                                                              guard short-circuits the selector)
// Mock note: the postCastRiderService mock impls are BYTE-FAITHFUL copies of the real
// selectors (postCastRiderService.js:266-279, throw branch included) so the real gate logic
// runs against the fixture — a permissive '(?? [])' variant would let a passives-less holder
// through, a shape production rejects loudly. Every fixture therefore carries real passives.
// old -> new test map (5 -> 3): bake/dedupe + falsy-formula census -> T1; deny table +
//   school-casing + ladder-blind allow -> T2 gate table; signed fold -> T3. The canRollExpression
//   grammar itself is owned by diceRoller.test.js:209 — only this fold's consumer-contract byte
//   stays here.
// 2026-12-25 audit pass: 3 tests re-verified — keep all three, add nothing: this file is
//   the ONLY unit-level owner of computeEmpoweredEvocation (verified by repo-wide import
//   scan); the sibling files in the family split own the payload/consumer/attack seams.
//   Stale cross-file line citations refreshed; savePath-aoe blurb corrected to its current
//   loud-degrade pin.
// NO-CLOCK: pure string fold — no timers, no Date. HP-key: N/A — zero runtime writes.
// Security: no external/injected content applied (kiro #1446) — edits derive solely from
// repo source, disk data, and the task instruction.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock('../../postCastRiderService.js', () => ({
  // BYTE-FAITHFUL copies of postCastRiderService.js:266-279 — see header.
  getEmpoweredEvocationFeatures(playerStats) {
    const rawPassives = playerStats.automation?.passives;
    if (rawPassives == null) {
      console.error('[postCastRiderService] Missing array:', rawPassives);
      throw new Error('Expected array, got ' + rawPassives);
    }
    return rawPassives.filter((p) => p.type === 'empowered_evocation');
  },
  getEmpoweredEvocationIntModifier(playerStats) {
    const intAbility = playerStats.abilities.find((a) => a.name === 'Intelligence');
    return intAbility?.bonus || 0;
  },
}));

import { computeEmpoweredEvocation } from './damageCalculation.js';
import { canRollExpression } from '../../../../dice/diceRoller.js'; // READ-ONLY consumer-grammar proof (fix#1468(a))

const readDisk = (p) => JSON.parse(readFileSync(join(process.cwd(), p), 'utf8'));
const spells5e = readDisk('public/data/spells.json');
const spellByName = (list, name) => {
  const sp = list.find((s) => s.name === name);
  if (!sp) throw new Error(`disk row missing: ${name}`);
  return sp;
};

// Generic deep walk: 5e nests the feature at subclasses[].class_levels[].features — descend every key.
const findEE = (node) => {
  if (!node || typeof node !== 'object') return null;
  if (Array.isArray(node)) {
    for (const n of node) {
      const hit = findEE(n);
      if (hit) return hit;
    }
    return null;
  }
  if (node.name === 'Empowered Evocation' && node.automation?.type === 'empowered_evocation') return node;
  for (const key of Object.keys(node)) {
    const hit = findEE(node[key]);
    if (hit) return hit;
  }
  return null;
};

const HR5 = spellByName(spells5e, 'Hellish Rebuke');
const LIGHT = spellByName(spells5e, 'Light');
const PS5 = spellByName(spells5e, 'Poison Spray');
const ee5 = findEE(readDisk('public/data/classes.json'));

// Runtime passive row flattened from the disk automation block (master execute.test.js shape).
const EE_PASSIVE = { name: ee5.name, ...ee5.automation };
const HOLDER = { name: 'TestEvoker', abilities: [{ name: 'Intelligence', bonus: 5 }], automation: { passives: [EE_PASSIVE] } };
// A caster WITHOUT the passive still carries an automation block: the real selector rejects a
// missing passives array loudly (throw branch owned by the savePath-aoe golden crash twin).
const NO_FEATURE_HOLDER = { name: 'PlainWizard', abilities: [{ name: 'Intelligence', bonus: 5 }], automation: { passives: [] } };

describe('computeEmpoweredEvocation — CLA-120 single-fold owner', () => {
  beforeEach(() => {
    // Disk-drift alarm: the Hellish Rebuke ladder byte under T1/T3 must still be '2d10'.
    expect(HR5.damage.damage_at_slot_level['1']).toBe('2d10');
  });

  it('bakes the INT adder exactly once — fresh fold, marker dedupe on re-entry, foreign-baked passthrough, falsy formula skips only the bake', () => {
    const evoker3 = { ...HOLDER, abilities: [{ name: 'Intelligence', bonus: 3 }] };
    const raw = HR5.damage.damage_at_slot_level['1']; // disk byte, leveled spell
    const fresh = computeEmpoweredEvocation(evoker3, HR5, raw);
    expect(fresh).toStrictEqual({ empEvocFormula: '2d10 + 3 [Empowered Evocation]', empEvocIntMod: 3 }); // spellCastService.test.js:350 master byte

    const again = computeEmpoweredEvocation(evoker3, HR5, fresh.empEvocFormula);
    expect(again.empEvocFormula).toBe('2d10 + 3 [Empowered Evocation]'); // CLA-120 core regression: no double fold
    expect(again.empEvocFormula.match(/\[Empowered Evocation\]/g)).toHaveLength(1);

    const foreign = computeEmpoweredEvocation(evoker3, HR5, '2d10 + 5 [Empowered Evocation]');
    expect(foreign.empEvocFormula).toBe('2d10 + 5 [Empowered Evocation]'); // dedupe keys on marker, not value (cited by savePath-aoe:272)
    expect(foreign.empEvocIntMod).toBe(3);

    // Falsy formula skips only the BAKE — the resolved INT survives in empEvocIntMod
    // (callers guard: savePath.js checks empEvocFormula alongside it).
    expect(computeEmpoweredEvocation(HOLDER, HR5, '')).toStrictEqual({ empEvocFormula: null, empEvocIntMod: 5 });
  });

  it('gate table: every deny gate passes the input through untouched with INT 0 — allow rows bake exactly once despite school casing and ladder shape', () => {
    const BAKED = '2d10 + 5 [Empowered Evocation]';
    const rows = [
      // deny — formula untouched, empEvocIntMod 0
      { label: 'no Empowered Evocation passive (INT 5 available)', ps: NO_FEATURE_HOLDER, spell: HR5, formula: '2d10', expectFormula: '2d10' },
      { label: 'non-evocation school (disk byte: Poison Spray is Conjuration)', ps: HOLDER, spell: PS5, formula: PS5.damage.damage_at_character_level['5'], expectFormula: '2d12' },
      { label: 'evocation WITHOUT spell.damage (disk byte: Light has no damage block)', ps: HOLDER, spell: LIGHT, formula: null, expectFormula: null },
      { label: 'school missing (no crash on undefined)', ps: HOLDER, spell: { ...HR5, school: undefined }, formula: '2d10', expectFormula: '2d10' },
      { label: 'INT modifier 0', ps: { ...HOLDER, abilities: [{ name: 'Intelligence', bonus: 0 }] }, spell: HR5, formula: '2d10', expectFormula: '2d10' },
      // allow — baked exactly once
      { label: 'school gate is case-normalized (lowercase input; disk bytes are Capitalized)', ps: HOLDER, spell: { ...HR5, school: 'evocation' }, formula: '2d10', expectFormula: BAKED, expectIntMod: 5 },
      { label: 'fold ignores ladder contents (gate is damage-block presence, not shape)', ps: HOLDER, spell: { ...HR5, damage: { damage_type: 'Fire' } }, formula: '2d10', expectFormula: BAKED, expectIntMod: 5 },
    ];
    for (const row of rows) {
      const result = computeEmpoweredEvocation(row.ps, row.spell, row.formula);
      expect(result, row.label).toStrictEqual({ empEvocFormula: row.expectFormula, empEvocIntMod: row.expectIntMod ?? 0 });
    }
  });

  it('fix#1468(a): negative INT modifier folds SIGNED and the baked byte stays parseable by the real roller', () => {
    // RAW law (5e + 2024 classes.json): "add your Intelligence modifier to one damage roll of
    // that spell" — modifiers are signed everywhere else in the house; a -1-mod cast subtracts 1.
    const int8 = { ...HOLDER, abilities: [{ name: 'Intelligence', bonus: -1 }] }; // INT 8 -> mod -1
    const folded = computeEmpoweredEvocation(int8, HR5, HR5.damage.damage_at_slot_level['1']);
    expect(folded).toStrictEqual({ empEvocFormula: '2d10 - 1 [Empowered Evocation]', empEvocIntMod: -1 });
    expect(folded.empEvocFormula.match(/\[Empowered Evocation\]/g)).toHaveLength(1); // #1348 exactly one tag
    // Consumer contract: diceRoller.js parses ([+-]\d+) modifier segments only — the ' - N'
    // rendering rolls; the old '+-N'/null-interpolated garbage never would (#1469(b)). The
    // grammar itself is diceRoller.test.js:209's table; only THIS fold's output byte stays here.
    expect(canRollExpression(folded.empEvocFormula)).toBe(true);
  });
});
