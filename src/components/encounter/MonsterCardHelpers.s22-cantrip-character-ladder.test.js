// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-22
// S22 (fixpass #1097): the 5e cantrip character-level ladder — resolver pins
// on REAL disk bytes. The 11 5e cantrip rows (#1094 census: Acid Splash …
// Vicious Mockery) author their scaling under `damage_at_character_level`;
// the monster-lane ladder reads (spellHasDamage / spellDamageFormulaAtBaseLevel
// / spellDamageFormulaAtLevel) read ONLY `damage_at_slot_level` +
// `damage_dice` → those rows refused honestly pre-spend (MA-1850) instead of
// resolving. Class C family extension: the character-ladder twins join the
// slot reads with IDENTICAL rung semantics — exact key at the cast level (the
// MA-0087 "(level N version)" convention), else the base rung; the slot ladder
// stays first (the player lane's precedence; no disk row carries both).
// This file OWNS the resolver contract only; the end-to-end seam proofs live
// at ma1850-archlich-spellcasting (Fire Bolt chip → attack seam: base rung +
// the "(level 5 version)" scaled rung). Cross-file owners (not re-pinned
// here): slot-ladder upcast lane — ma1202-mummy-lord + spellcasting-barlgura;
// spellHasDamage damageless face — spellcasting.test.jsx (Gust of Wind).
import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import { spellHasDamage, spellDamageFormulaAtBaseLevel, spellDamageFormulaAtLevel } from './MonsterCardHelpers.js';

const spells5e = JSON.parse(readFileSync('public/data/spells.json', 'utf8'));
const spells2024 = JSON.parse(readFileSync('public/data/2024/spells.json', 'utf8'));

const row5e = (name) => spells5e.find(s => s.name === name);
const row2024 = (name) => spells2024.find(s => s.name === name);

// The #1094 census set: all 11 5e cantrip rows carrying the character ladder.
const CENSUS_5E = ['Acid Splash', 'Chill Touch', 'Eldritch Blast', 'Fire Bolt', 'Mind Sliver', 'Poison Spray', 'Produce Flame', 'Ray of Frost', 'Sacred Flame', 'Shocking Grasp', 'Vicious Mockery'];

// Base rung (level-1 tier) per row — the byte a clauseless monster cast
// resolves. The 2024 twins carry per-dir rungs (Chill Touch 1d10 / Vicious
// Mockery 1d6 are 2024-rebalanced) — the tables are per-dir, never
// cross-merged.
const BASE_5E = { 'Acid Splash': '1d6', 'Chill Touch': '1d8', 'Eldritch Blast': '1d10', 'Fire Bolt': '1d10', 'Mind Sliver': '1d6', 'Poison Spray': '1d12', 'Produce Flame': '1d8', 'Ray of Frost': '1d8', 'Sacred Flame': '1d8', 'Shocking Grasp': '1d8', 'Vicious Mockery': '1d4' };
const BASE_2024 = { 'Acid Splash': '1d6', 'Chill Touch': '1d10', 'Eldritch Blast': '1d10', 'Fire Bolt': '1d10', 'Mind Sliver': '1d6', 'Poison Spray': '1d12', 'Produce Flame': '1d8', 'Ray of Frost': '1d8', 'Sacred Flame': '1d8', 'Shocking Grasp': '1d8', 'Vicious Mockery': '1d6' };

describe('S22 spellHasDamage reads the character ladder (fixpass #1097)', () => {
  it('all 11 census rows resolve damage-true (pre-fix: false — the gap)', () => {
    for (const name of CENSUS_5E) {
      const row = row5e(name);
      expect(row.level, name).toBe(0);
      expect(row.damage.damage_at_character_level, name).toBeTruthy();
      expect(spellHasDamage(row), name).toBe(true);
    }
  });

  it('byte-identity controls: slot-ladder + damageless faces unchanged', () => {
    const bolt = row5e('Lightning Bolt');
    expect(spellHasDamage(bolt)).toBe(true);
    expect(spellDamageFormulaAtBaseLevel(bolt)).toBe('8d6');
    expect(spellHasDamage(row5e('Gust of Wind'))).toBe(false);
    expect(spellDamageFormulaAtBaseLevel(row5e('Gust of Wind'))).toBeNull();
  });

  it('genuinely-broken faces still refuse: empty/absent ladders on BOTH fields', () => {
    expect(spellHasDamage({ damage: { damage_type: 'Fire', damage_at_slot_level: {} } })).toBe(false);
    expect(spellHasDamage({ damage: { damage_type: 'Fire', damage_at_character_level: {} } })).toBe(false);
    expect(spellHasDamage({ damage: { damage_type: 'Fire' } })).toBe(false);
    expect(spellHasDamage(null)).toBe(false);
    expect(spellHasDamage({})).toBe(false);
    expect(spellDamageFormulaAtBaseLevel({ damage: { damage_type: 'Fire', damage_at_character_level: {} } })).toBeNull();
  });
});

describe('S22 base rung = the level-1 tier for every census row', () => {
  it('5e rows resolve their disk base rung', () => {
    for (const [name, base] of Object.entries(BASE_5E)) {
      expect(spellDamageFormulaAtBaseLevel(row5e(name)), name).toBe(base);
    }
  });

  it('2024 twins resolve their base rung through the slot ladder (cross-ruleset convergence)', () => {
    for (const [name, base] of Object.entries(BASE_2024)) {
      expect(spellDamageFormulaAtBaseLevel(row2024(name)), name).toBe(base);
    }
  });
});

describe('S22 spellDamageFormulaAtLevel walks the book rungs', () => {
  it('Fire Bolt: clauseless cast → base rung; exact rungs 5/11/17 → the book dice; non-rung → base (exact-key contract)', () => {
    const fb = row5e('Fire Bolt');
    expect(spellDamageFormulaAtLevel(fb, 0)).toBe('1d10');   // clauseless cantrip (spell.level 0)
    expect(spellDamageFormulaAtLevel(fb, 1)).toBe('1d10');
    expect(spellDamageFormulaAtLevel(fb, 5)).toBe('2d10');   // "(level 5 version)" convention
    expect(spellDamageFormulaAtLevel(fb, 11)).toBe('3d10');
    expect(spellDamageFormulaAtLevel(fb, 17)).toBe('4d10');
    expect(spellDamageFormulaAtLevel(fb, 7)).toBe('1d10');   // 7 is not a book rung — falls to base, never fabricates
  });

  it('every census row scales 1/5/11/17 per its own disk ladder', () => {
    for (const name of CENSUS_5E) {
      const row = row5e(name);
      const ladder = row.damage.damage_at_character_level;
      expect(spellDamageFormulaAtLevel(row, 0), name).toBe(BASE_5E[name]);
      for (const rung of ['5', '11', '17']) {
        expect(spellDamageFormulaAtLevel(row, Number(rung)), `${name}@${rung}`).toBe(ladder[rung]);
      }
    }
  });

  it('byte-identity control: the slot ladder keeps exact-key-else-base (Lightning Bolt)', () => {
    const bolt = row5e('Lightning Bolt');
    expect(spellDamageFormulaAtLevel(bolt, 3)).toBe('8d6');
    expect(spellDamageFormulaAtLevel(bolt, 4)).toBe('9d6');
    expect(spellDamageFormulaAtLevel(bolt, 5)).toBe('10d6');
    expect(spellDamageFormulaAtLevel(bolt, 2)).toBe('8d6');  // below the lowest slot rung → base, unchanged contract
  });
});