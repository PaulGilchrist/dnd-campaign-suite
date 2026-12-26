// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// spellCalc2024 twin lane. Scope: 2024 Path-of-the-Wild-Heart behavior NOT owned by
// siblings — the header-ability selection (the class's Intelligence beats the major's
// Wisdom) and the major.spells per-spell unlock-level gate (Commune with Nature joins
// exactly at lv10, not lv9). Both faces are cited as owned HERE by
// spellCalc2024-wildheart-rituals.test.js.
//
// Fixture discipline (same as the base lane): the class ladder, the major and the spell
// rows are READ FROM DISK (public/data/2024/classes.json Barbarian + spells.json) and
// deep-cloned — never transcribed (a truncated/hand-shaped ladder silently takes the
// slotless path, #1270). Module-level sanity expects pin the disk ground truth this
// file leans on: class spell_casting_ability 'Intelligence', major 'Wisdom', major.spells
// unlock levels Speak with Animals 1 / Beast Sense 2 / Commune with Nature 10.
//
// The abilities list stays hand-shaped ON PURPOSE: INT 16/+3 vs WIS 20/+5 is the
// falsifier decoy — the major's Wisdom is STRONGER than the class's Intelligence, so a
// header that ever resolved through major.spell_casting_ability would shift every
// header number below upward and the tests would fail.
//
// Owned elsewhere — cited, not duplicated:
//  - null-container chain / header DC math faces / outer lv>2 major-spell gate /
//    non-wizard Always / level-then-name sort — spellCalc2024.test.js
//  - Wild Heart per-spell ritual stamps (_ritualOnly/_ritualFeature/casting_time 'Ritual',
//    per-spell Wisdom) and lv10 lv5-slotless survival — spellCalc2024-wildheart-rituals
//    .test.js (CLA-234).
import { describe, it, expect, vi } from 'vitest';
import { cloneDeep } from 'lodash';
import classes2024 from '../../../../public/data/2024/classes.json';
import spells2024 from '../../../../public/data/2024/spells.json';
import { getSpellAbilities } from './spellCalc2024.js';

// ── Module-level mock for the runtime store (getSpellAbilities reads Circle-of-Land /
// Spell-Mastery / Savant picks through it; default null, never overridden in this file —
// no resetAllMocks, it clears factory implementations, #1270) ──
vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: () => null,
}));

// ── Disk-derived fixtures (read, never transcribed) ──

const DISK_BARBARIAN = classes2024.find(c => c.name === 'Barbarian');
const DISK_WILD_HEART = DISK_BARBARIAN.majors.find(m => m.name === 'Path of the Wild Heart');

// Ground-truth sanity on the disk inputs this file leans on.
expect(DISK_BARBARIAN.spell_casting_ability).toBe('Intelligence');
expect(DISK_WILD_HEART.spell_casting_ability).toBe('Wisdom');
expect(DISK_WILD_HEART.spells.map(s => [s.name, s.level])).toEqual([
  ['Speak with Animals', 1],
  ['Beast Sense', 2],
  ['Commune with Nature', 10],
]);

const RITUAL_GRANT_NAMES = ['Speak with Animals', 'Beast Sense', 'Commune with Nature'];

function spellDb() {
  return cloneDeep(spells2024.filter(s => RITUAL_GRANT_NAMES.includes(s.name)));
}

// Full disk class_levels ladder + disk PB + disk class/major bytes. required_major needs
// no re-point: every disk Barbarian spellcasting row is gated to Path of the Wild Heart.
function makeWildHeartBarbarianStats(level) {
  return {
    name: 'WildHeartTest',
    level,
    proficiency: DISK_BARBARIAN.class_levels[level - 1].proficiency_bonus,
    class: {
      name: 'Barbarian',
      spell_casting_ability: DISK_BARBARIAN.spell_casting_ability,
      major: cloneDeep(DISK_WILD_HEART),
      class_levels: DISK_BARBARIAN.class_levels,
    },
    // Falsifier decoy (hand-shaped on purpose — character data, not class data):
    // see the file header.
    abilities: [
      { name: 'Intelligence', baseScore: 16, bonus: 3 },
      { name: 'Wisdom', baseScore: 20, bonus: 5 },
    ],
    spells: [],
    automation: {},
  };
}

describe('spellCalc2024-advanced — Path of the Wild Heart', () => {
  it('computes the header from the class Intelligence — the major\'s Wisdom never promotes to header math (CLA-234 disk ground truth)', () => {
    // lv3 is when this major's table and grants switch on (required_major row appears here).
    const result = getSpellAbilities(spellDb(), makeWildHeartBarbarianStats(3));

    expect(result).not.toBeNull();
    expect(result.spellCastingAbility).toBe('Intelligence');
    expect(result.modifier).toBe(3);
    expect(result.toHit).toBe(5); // INT 3 + disk lv3 PB 2
    expect(result.saveDc).toBe(13); // 8 + 3 + 2
    // Disk lv3 table values pass through untouched.
    expect(result.cantrips_known).toBe(0);
    expect(result.spell_slots_level_1).toBe(2);
    // Exact membership: the unlock-1/2 grants enter the known list the same lv3 the
    // required_major table starts; the unlock-10 grant cannot be among them.
    expect(result.spells.map(s => s.name).sort()).toEqual(['Beast Sense', 'Speak with Animals']);
    // Per-spell Wisdom/ritual-only stamps on these rows are pinned in
    // spellCalc2024-wildheart-rituals.test.js (CLA-234) — not re-pinned here.
  });

  it('gates major.spells on the classes.json unlock level — Commune with Nature joins exactly at lv10, not lv9', () => {
    // Exact set at lv9: the two unlocked grants are untouched and the lv10 grant
    // cannot sneak in early.
    const lv9 = getSpellAbilities(spellDb(), makeWildHeartBarbarianStats(9));
    expect(lv9.spells.map(s => s.name).sort()).toEqual(['Beast Sense', 'Speak with Animals']);

    // Exact set at lv10: the boundary turns, Commune with Nature joins.
    const lv10 = getSpellAbilities(spellDb(), makeWildHeartBarbarianStats(10));
    expect(lv10.spells.map(s => s.name).sort()).toEqual(['Beast Sense', 'Commune with Nature', 'Speak with Animals']);
    // The lv10 row's survival past the slot-level filter (no lv5 slot exists) is owned
    // by spellCalc2024-wildheart-rituals.test.js; header math is pinned in the test above.
  });
});
