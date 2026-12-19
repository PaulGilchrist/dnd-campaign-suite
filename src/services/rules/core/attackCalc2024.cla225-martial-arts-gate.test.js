// @maintained-by-ai 2026-10-21
// CLA-225: 2024 Martial Arts canonical gate (public/data/2024/classes.json lv1):
// "You can roll 1d6 in place of the normal damage of your Unarmed Strike or
// Monk weapons... Benefits while unarmed or wielding only Monk weapons and
// not wearing armor or wielding a Shield."
// Lane owner (cited by class-features / edge-cases / light-melee / light-ranged):
// the MA eligibility gate AND the lv1-20 d6→d12 die ladder.
// W12(a) note (run2#2731/#2732/#2733): the melee lane's Finesse gate flipped
// these weapon-row ability bytes from max(STR,DEX)=DEX +5 to the gated
// Strength +3 (Quarterstaff/Club/Longsword are all non-finesse). The separate
// Martial Arts rule "use Dexterity for your unarmed strikes AND MONK WEAPONS"
// is NOT implemented as an ability substitution in attackCalc2024.js —
// applyMartialArtsDie swaps the damage DIE only — so a gated-open Monk's
// monk-weapon rows read Strength here (the MA unarmed rows keep DEX via
// buildMonkAttacks). That MA ability-sub divergence is pre-existing and
// reported, not fixed in this lane; these pins stay honest until its own
// ruling lands.
import { describe, it, expect, vi } from 'vitest';
import { getAttacks } from './attackCalc2024.js';

vi.mock('../../encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => null),
  getCurrentCombatRound: vi.fn(() => 1),
}));

// ---------------------------------------------------------------------------
// Catalog fixtures — copied from public/data/equipment.json (verified 2026-10-20)
// ---------------------------------------------------------------------------

const QUARTERSTAFF = {
  name: 'Quarterstaff',
  equipment_category: 'Weapon',
  weapon_range: 'Melee',
  properties: ['Versatile', 'Monk'],
  damage: { damage_dice: '1d6', damage_type: 'Bludgeoning' },
  range: { normal: '5_ft' },
  mastery: 'Topple',
};
const CLUB = {
  name: 'Club',
  equipment_category: 'Weapon',
  weapon_range: 'Melee',
  properties: ['Light', 'Monk'],
  damage: { damage_dice: '1d4', damage_type: 'Bludgeoning' },
  range: { normal: '5_ft' },
};
const LEATHER = { name: 'Leather', equipment_category: 'Armor', armor_category: 'Light' };
const SHIELD = { name: 'Shield', equipment_category: 'Armor', armor_category: 'Shield' };
const LONGSWORD = {
  name: 'Longsword',
  equipment_category: 'Weapon',
  weapon_range: 'Melee',
  properties: ['Versatile'],
  damage: { damage_dice: '1d8', damage_type: 'Slashing' },
  range: { normal: '5_ft' },
  mastery: 'Sap',
};
const BEDROLL = { name: 'Bedroll', equipment_category: 'Adventuring Gear' };

const CATALOG = [QUARTERSTAFF, CLUB, LEATHER, SHIELD, LONGSWORD, BEDROLL];

// Canonical lv1-20 ladder from public/data/2024/classes.json (Monk):
// lv1-4 d6, lv5-10 d8, lv11-16 d10, lv17-20 d12.
const LADDER = Array.from({ length: 20 }, (_, i) => {
  const level = i + 1;
  const die = level <= 4 ? 6 : level <= 10 ? 8 : level <= 16 ? 10 : 12;
  return [level, die];
});

const classLevels = () => LADDER.map(([level, die]) => ({ level, martial_arts_die: die }));

// STR 16 (+3), DEX 20 (+5), PB +6 at lv20. W12(a) Finesse gate: weapon rows
// read Strength (+3 → +9 to hit); DEX 20 no longer drives non-Finesse Monk
// weapons (the pre-gate max(STR,DEX) pair fed them DEX +5).
const monk = (equipped, level = 20) => ({
  name: 'Disciplined_Monk',
  level,
  abilities: [
    { name: 'Strength', bonus: 3 },
    { name: 'Dexterity', bonus: 5 },
  ],
  inventory: { equipped },
  automation: { passives: [], bonusActions: [] },
  class: { name: 'Monk', class_levels: classLevels() },
});

const unarmedRows = rows => rows.filter(a => a.name === 'Unarmed Strike');
const rowFor = (rows, name) => rows.find(a => a.name === name);

// ---------------------------------------------------------------------------
// Gate closure — each disjunct of the canonical gate gets its own falsifier:
// checkAnyArmor (category-based) and checkShieldEquipped (name-based) are an
// OR, so armor-alone and shield-alone are both required; a combined case adds
// no unique coverage and was removed.
// ---------------------------------------------------------------------------

describe('CLA-225 armor/shield gate', () => {
  it('closes the gate with armor alone (Leather, no Shield)', () => {
    const result = getAttacks(CATALOG, [], monk(['Quarterstaff', 'Leather']));

    expect(unarmedRows(result)).toHaveLength(0);
    // W12(a) gate: Quarterstaff is not Finesse → Strength +3 (was DEX +5
    // under the pre-gate max(STR,DEX) pair).
    expect(rowFor(result, 'Quarterstaff').damage).toBe('1d6+3');
  });

  it('closes the gate with a Shield alone (no armor)', () => {
    const result = getAttacks(CATALOG, [], monk(['Quarterstaff', 'Shield']));

    expect(unarmedRows(result)).toHaveLength(0);
    expect(rowFor(result, 'Quarterstaff').damage).toBe('1d6+3');
  });

  it('closes the gate while wielding a non-Monk weapon (Longsword)', () => {
    const result = getAttacks(CATALOG, [], monk(['Longsword']));

    expect(unarmedRows(result)).toHaveLength(0);
    expect(rowFor(result, 'Longsword').damage).toBe('1d8+3');
  });

  it('keeps the gate open for equipped items that are not weapons', () => {
    const result = getAttacks(CATALOG, [], monk(['Quarterstaff', 'Bedroll']));

    expect(unarmedRows(result)).toHaveLength(2);
    expect(rowFor(result, 'Quarterstaff').damage).toBe('1d12+3');
  });

  it('non-Monk classes never receive MA rows (Fighter in Leather)', () => {
    const armored = getAttacks(CATALOG, [], {
      ...monk(['Quarterstaff', 'Leather']),
      class: { name: 'Fighter' },
    });
    // Unarmored Monk-weapon loadout too: with armor equipped the armor gate
    // would also close the gate, so this is the case that pins the CLASS guard.
    const unarmed = getAttacks(CATALOG, [], {
      ...monk(['Quarterstaff']),
      class: { name: 'Fighter' },
    });

    expect(unarmedRows(armored)).toHaveLength(0);
    expect(rowFor(armored, 'Quarterstaff').damage).toBe('1d6+3');
    expect(unarmedRows(unarmed)).toHaveLength(0);
    // Fighter staff keeps its normal damage — no MA d12 swap either.
    expect(rowFor(unarmed, 'Quarterstaff').damage).toBe('1d6+3');
  });
});

// ---------------------------------------------------------------------------
// Gate open — MA die replaces normal damage of every Monk weapon row and the
// Unarmed Strike rows, across the full canonical lv1-20 ladder.
// ---------------------------------------------------------------------------

describe('CLA-225 MA die replaces Monk weapon damage', () => {
  it('lv20 Quarterstaff-only: quarterstaff row is 1d12+STR (gated), MA unarmed rows keep DEX', () => {
    const result = getAttacks(CATALOG, [], monk(['Quarterstaff']));

    const staff = rowFor(result, 'Quarterstaff');
    // W12(a) gate: Quarterstaff is non-finesse → STR +3 (was DEX +5 under the
    // pre-gate max(STR,DEX) policy). The MA UNARMED rows below keep DEX —
    // buildMonkAttacks is the Martial Arts unarmed lane, not the weapon gate.
    expect(staff.damage).toBe('1d12+3');
    expect(staff.damageFormula).toContain('1d12');
    expect(staff.hitBonus).toBe(9); // STR 3 + PB 6 (W12(a) gate — non-finesse)

    const unarmed = unarmedRows(result);
    expect(unarmed).toHaveLength(2);
    expect(unarmed.map(a => a.type)).toEqual(['Action', 'Bonus Action']);
    expect(unarmed[0].damage).toBe('1d12+5');
  });

  it.each(LADDER)('lv%i: MA die 1d%i applies to Quarterstaff row', (level, die) => {
    const result = getAttacks(CATALOG, [], monk(['Quarterstaff'], level));

    expect(rowFor(result, 'Quarterstaff').damage).toBe(`1d${die}+3`);
    const unarmed = unarmedRows(result);
    expect(unarmed.length).toBeGreaterThan(0);
    expect(unarmed[0].damage).toBe(`1d${die}+5`);
  });

  it('light Monk weapon (Club) row also receives the MA die', () => {
    const result = getAttacks(CATALOG, [], monk(['Quarterstaff', 'Club']));

    // Both weapons are non-finesse → W12(a) gate reads STR +3 on both rows.
    expect(rowFor(result, 'Club').damage).toBe('1d12+3');
    expect(rowFor(result, 'Quarterstaff').damage).toBe('1d12+3');
  });
});
