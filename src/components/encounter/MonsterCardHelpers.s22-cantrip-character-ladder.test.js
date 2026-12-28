// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 16:59:39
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
// This file OWNS the resolver contract only. Cross-file owners (NOT re-pinned
// here): end-to-end seam proofs — ma1850-archlich-spellcasting (Fire Bolt chip
// → attack seam: base rung + the "(level 5 version)" scaled rung); slot-ladder
// exact-key reads — scorching-ray, ma0576-death-slaad, ma1202-mummy-lord,
// spellcasting-barlgura; damageless/no-damage faces on real bytes —
// spellcasting.test.jsx (Gust of Wind false + Lightning Bolt base 8d6).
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

  it('empty/absent ladders refuse honestly on BOTH fields — null-safe, never fabricate', () => {
    expect(spellHasDamage(null)).toBe(false);
    expect(spellHasDamage({ damage: { damage_type: 'Fire' } })).toBe(false);
    expect(spellHasDamage({ damage: { damage_type: 'Fire', damage_at_slot_level: {} } })).toBe(false);
    expect(spellHasDamage({ damage: { damage_type: 'Fire', damage_at_character_level: {} } })).toBe(false);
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
  it('every census row: base at 0, exact book rungs 5/11/17, non-rung 7 → base (exact-key contract, never fabricates)', () => {
    for (const name of CENSUS_5E) {
      const row = row5e(name);
      const ladder = row.damage.damage_at_character_level;
      // Level 0 (clauseless cantrip cast): no '0' rung → base tier.
      expect(spellDamageFormulaAtLevel(row, 0), name).toBe(BASE_5E[name]);
      // "(level N version)" convention: the exact authored rung at 5/11/17.
      for (const rung of ['5', '11', '17']) {
        expect(spellDamageFormulaAtLevel(row, Number(rung)), `${name}@${rung}`).toBe(ladder[rung]);
      }
      // 7 is no row's rung — falls to base, never fabricates a mid-ladder die.
      expect(spellDamageFormulaAtLevel(row, 7), `${name}@7-non-rung`).toBe(BASE_5E[name]);
    }
  });
});
