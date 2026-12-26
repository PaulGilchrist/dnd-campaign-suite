// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-06
/* ------------------------------------------------------------------ */
/*  RUN-BK 2026-12-06 DATA-AUTHORITY LAW — Magic Missile dart ladder  */
/*                                                                    */
/*  ONE authority for Magic Missile slot-ladder damage: the canonical */
/*  disk damage_at_slot_level rows (public/data/spells.json +         */
/*  public/data/2024/spells.json, aggregate '3d4 + 3' … '11d4 + 11',  */
/*  2026-12-06 data fix commits ff650eb21/1cdc89b0d). The engine's    */
/*  dart model DERIVES dart count from the row for the cast slot      */
/*  level; '1d4 + 1' is retained as the row's dart decomposition      */
/*  (MAGIC_MISSILE_DART_UNIT), not an independent ladder. The old     */
/*  hardcoded '3 + (slot - 1)' mirrors in execution/helpers.js,       */
/*  spellGates.js and warMagicSpellHandler.js are deleted — all three */
/*  consumers call deriveMagicMissileDarts.                           */
/*                                                                    */
/*  Disk is read, never written here (#2: public/data/** untouched);  */
/*  rows are the expected values (no hardcoded ladder restated).      */
/*  Live-path dart rolls through executeMagicMissile are owned by     */
/*  execution/helpers-magicMissile.test.js + spellCastService.        */
/*  missile.test.js; this lane pins the derivation itself + its loud  */
/*  data-hole throws (no silent fallback — no-legacy law).            */
/* ------------------------------------------------------------------ */
import { describe, it, expect } from 'vitest';
import { deriveMagicMissileDarts, MAGIC_MISSILE_DART_UNIT } from './spellDamageUtils.js';
import spells5e from '../../../../public/data/spells.json';
import spells2024 from '../../../../public/data/2024/spells.json';

const MM_5E = spells5e.find(s => s.name === 'Magic Missile');
const MM_2024 = spells2024.find(s => s.name === 'Magic Missile');

describe('deriveMagicMissileDarts — disk rows are the ONE dart-count authority', () => {
  it('both ruleset disks carry the full slot ladder 1–9', () => {
    for (const [label, spell] of [['5e', MM_5E], ['2024', MM_2024]]) {
      expect(spell, `Magic Missile missing from ${label} disk`).toBeDefined();
      const rows = spell.damage.damage_at_slot_level;
      expect(Object.keys(rows).sort((a, b) => a - b)).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9']);
    }
  });

  it.each([['5e', MM_5E], ['2024', MM_2024]])('%s: every slot level 1–9 derives dart count from its row, per-dart unit stays the row decomposition', (_label, spell) => {
    for (const level of [1, 2, 3, 4, 5, 6, 7, 8, 9]) {
      const row = spell.damage.damage_at_slot_level[String(level)];
      const derived = deriveMagicMissileDarts(spell, level);
      // Dart count is the dice count of the disk row — parsed off the row
      // bytes themselves, never a restated arithmetic ladder.
      const [dice, faces, bonus] = /^(\d+)d(\d+)\s*\+\s*(\d+)$/.exec(row).slice(1).map(Number);
      expect(derived.dartCount).toBe(dice);
      expect(derived.row).toBe(row);
      // The row must decompose EXACTLY into dartCount darts of the unit:
      // d4 faces and a flat bonus of exactly 1 per dart ('Xd4 + X').
      expect(faces).toBe(4);
      expect(bonus).toBe(dice);
      expect(derived.dartUnit).toBe('1d4 + 1');
      expect(derived.dartUnit).toBe(MAGIC_MISSILE_DART_UNIT);
    }
  });

  it('slotLevel reaches the row, not spell.level: an upcast slot resolves the slot-level row', () => {
    // Gate/popup convention carries the chosen level on metaCtx.slotLevel /
    // spell.upcastLevel while spell.level stays 1 — derivation takes the
    // effective slot level directly.
    const lv1 = deriveMagicMissileDarts(MM_5E, 1);
    const lv9 = deriveMagicMissileDarts(MM_5E, 9);
    expect(lv1.dartCount).toBe(3);
    expect(lv9.dartCount).toBe(11);
    expect(lv9.row).toBe(MM_5E.damage.damage_at_slot_level['9']);
  });

  it('loud on missing rows — no silent fallback to a hardcoded ladder', () => {
    expect(() => deriveMagicMissileDarts(undefined, 1)).toThrow(/no damage_at_slot_level row/);
    expect(() => deriveMagicMissileDarts({ name: 'Magic Missile' }, 1)).toThrow(/no damage_at_slot_level row/);
    expect(() => deriveMagicMissileDarts({ name: 'Magic Missile', damage: {} }, 1)).toThrow(/no damage_at_slot_level row/);
    expect(() => deriveMagicMissileDarts(MM_5E, 10)).toThrow(/no damage_at_slot_level row for slot level 10/);
  });

  it('loud on malformed aggregates — the row must be the canonical Xd4 + X ladder', () => {
    const withRow = row => ({ name: 'Magic Missile', damage: { damage_at_slot_level: { 1: row } } });
    expect(() => deriveMagicMissileDarts(withRow('4d6 + 4'), 1)).toThrow(/not the canonical 'Xd4 \+ X'/);
    expect(() => deriveMagicMissileDarts(withRow('3d4 + 2'), 1)).toThrow(/not the canonical 'Xd4 \+ X'/);
    expect(() => deriveMagicMissileDarts(withRow('3d4'), 1)).toThrow(/not the canonical 'Xd4 \+ X'/);
  });

  it('tolerates disk whitespace variants of the aggregate bytes', () => {
    const spell = { name: 'Magic Missile', damage: { damage_at_slot_level: { 2: '4d4+4' } } };
    expect(deriveMagicMissileDarts(spell, 2)).toEqual({ dartCount: 4, dartUnit: '1d4 + 1', row: '4d4+4' });
  });
});
