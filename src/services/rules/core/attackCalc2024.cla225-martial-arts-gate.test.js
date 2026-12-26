// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// CLA-225: 2024 Martial Arts canonical gate (public/data/2024/classes.json lv1):
// "You can roll 1d6 in place of the normal damage of your Unarmed Strike or
// Monk weapons... Benefits while unarmed or wielding only Monk weapons and
// not wearing armor or wielding a Shield."
// Lane owner (cited by class-features / edge-cases / light-melee / light-ranged):
// the MA eligibility gate AND the lv1-20 d6→d12 die ladder.
// W12(a) note (run2#2731/#2732/#2733): the melee lane's Finesse gate flipped
// these weapon-row ability bytes from max(STR,DEX)=DEX +5 to the gated
// Strength +3 (Quarterstaff/Club/Longsword are all non-finesse).
// B2-5 note (owner ruling 2026-12-20 — "implement the DEX substitution for
// monk weapons"): the MA ability substitution IS NOW IMPLEMENTED — while the
// gate is open, a non-finesse MONK WEAPON reads DEX for attack AND damage
// (2024 PHB "Dexterous Attacks"; 5e twin in attackCalc.js), so the gated-open
// monk-weapon rows below read DEX +5 again (the die swap is unchanged and
// stacks: 1d12+5). Finesse keeps its STR-or-DEX choice (branch order:
// finesse first) and the substitution is a SUBSTITUTION, not max() (#736
// no-laundering — pinned by the STR>DEX monkLowDex fixture below). The
// gate-CLOSURE pins (armor / Shield / non-monk weapon / non-Monk class) keep
// reading Strength +3 — they now double as substitution falsifiers.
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
// B2-5 fixture — disk-verbatim (public/data/equipment.json, re-verified
// 2026-12-20): the FINESSE+Monk weapon (finesse-keeps-its-choice pin).
const SHORTSWORD = {
  name: 'Shortsword',
  equipment_category: 'Weapon',
  weapon_range: 'Melee',
  properties: ['Finesse', 'Light', 'Monk'],
  damage: { damage_dice: '1d6', damage_type: 'Piercing' },
  range: { normal: '5_ft' },
};
const SICKLE = {
  name: 'Sickle',
  equipment_category: 'Weapon',
  weapon_range: 'Melee',
  properties: ['Light', 'Monk'],
  damage: { damage_dice: '1d4', damage_type: 'Slashing' },
  range: { normal: '5_ft' },
};
const SPEAR = {
  name: 'Spear',
  equipment_category: 'Weapon',
  weapon_range: 'Melee',
  properties: ['Thrown', 'Versatile', 'Monk'],
  damage: { damage_dice: '1d6', damage_type: 'Piercing' },
  range: { normal: '5_ft' },
};
const BEDROLL = { name: 'Bedroll', equipment_category: 'Adventuring Gear' };

const CATALOG = [QUARTERSTAFF, CLUB, LEATHER, SHIELD, LONGSWORD, SHORTSWORD, SICKLE, SPEAR, BEDROLL];

// FT-104 Dual Wielder feat row shape (nick-dual-wielder lane idiom).
const DUAL_WIELDER = [{ type: 'dual_wielder_attack', trigger: 'attack_action_with_light_weapon' }];

// Canonical lv1-20 ladder from public/data/2024/classes.json (Monk):
// lv1-4 d6, lv5-10 d8, lv11-16 d10, lv17-20 d12.
const LADDER = Array.from({ length: 20 }, (_, i) => {
  const level = i + 1;
  const die = level <= 4 ? 6 : level <= 10 ? 8 : level <= 16 ? 10 : 12;
  return [level, die];
});
// Ladder-sweep boundary subset: every die transition (1→4 d6, 5 d8, 10 d8,
// 11 d10, 16 d10, 17 d12, 20 d12). The getter matches the level row exactly,
// so the boundary levels fully pin the ladder without 20 near-identical cases.
const LADDER_BOUNDARIES = LADDER.filter(([level]) => [1, 4, 5, 10, 11, 16, 17, 20].includes(level));

const classLevels = () => LADDER.map(([level, die]) => ({ level, martial_arts_die: die }));

// STR 16 (+3), DEX 20 (+5), PB +6 at lv20 by default. W12(a) Finesse gate:
// non-finesse NON-monk weapons read Strength; B2-5: gated-open MONK weapons
// read DEX (the +5 below). The opts face carries the STR>DEX variant used by
// the #736 no-max falsifier + the finesse-keeps-its-choice pin.
const monk = (equipped, level = 20, opts = {}) => ({
  name: 'Disciplined_Monk',
  level,
  proficiency: Math.floor((level - 1) / 4 + 2), // THEME 2.5: trunk PB derived from level
  abilities: [
    { name: 'Strength', bonus: opts.str ?? 3 },
    { name: 'Dexterity', bonus: opts.dex ?? 5 },
  ],
  inventory: { equipped },
  automation: { passives: [], bonusActions: opts.bonusActions ?? [] },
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
    // B2-5: gate open → the monk-weapon row reads DEX +5 under the swapped d12.
    expect(rowFor(result, 'Quarterstaff').damage).toBe('1d12+5');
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
// Unarmed Strike rows, across the canonical ladder boundaries.
// ---------------------------------------------------------------------------

describe('CLA-225 MA die replaces Monk weapon damage', () => {
  it('lv20 Quarterstaff-only row contract: DEX substitution + both MA unarmed rows', () => {
    const result = getAttacks(CATALOG, [], monk(['Quarterstaff']));

    const staff = rowFor(result, 'Quarterstaff');
    // B2-5: gate open + non-finesse monk weapon → DEX +5 for attack AND damage
    // (the die swap is unchanged and stacks: 1d12+5). The formula-string
    // faces are pinned in the B2-5 substitution section below.
    expect(staff.damage).toBe('1d12+5');
    expect(staff.hitBonus).toBe(11); // DEX 5 + PB 6 (B2-5 substitution)

    const unarmed = unarmedRows(result);
    expect(unarmed).toHaveLength(2);
    expect(unarmed.map(a => a.type)).toEqual(['Action', 'Bonus Action']);
    expect(unarmed[0].damage).toBe('1d12+5');
  });

  it.each(LADDER_BOUNDARIES)('lv%i: MA die 1d%i applies to Quarterstaff and Unarmed Strike rows', (level, die) => {
    const result = getAttacks(CATALOG, [], monk(['Quarterstaff'], level));

    expect(rowFor(result, 'Quarterstaff').damage).toBe(`1d${die}+5`);
    const unarmed = unarmedRows(result);
    expect(unarmed.length).toBeGreaterThan(0);
    expect(unarmed[0].damage).toBe(`1d${die}+5`);
  });
});

// ---------------------------------------------------------------------------
// B2-5 ability substitution — the falsifier matrix:
//   1. substitution, not max() (#736 no-laundering): STR>DEX monk reads DEX
//      (the LOWER modifier) on a non-finesse monk weapon;
//   2. finesse keeps its choice: a FINESSE monk weapon on the same STR>DEX
//      monk reads max(STR,DEX) = Strength (the branch order — finesse first);
//   3. the gate state threads to the off-hand light-weapon row and the
//      Dual Wielder extra-attack row (same ctx.martialArtsOpen as the main
//      hand — an un-threaded call would silently read STR).
// ---------------------------------------------------------------------------

describe('B2-5 MA ability substitution', () => {
  // STR 5 (+5), DEX 3 (+3), PB +6 at lv20 — STR HIGHER than DEX on purpose.
  const strongMonk = equipped => monk(equipped, 20, { str: 5, dex: 3 });

  it('substitution is DEX, not max(): STR>DEX monk reads DEX +3 on a non-finesse monk weapon', () => {
    const result = getAttacks(CATALOG, [], strongMonk(['Quarterstaff']));

    const staff = rowFor(result, 'Quarterstaff');
    // max() laundering would read STR +5 here ('1d12+5', hit 11) — the #736
    // bug shape. The book grants "Dexterity instead of Strength": DEX +3.
    expect(staff.damage).toBe('1d12+3');
    expect(staff.hitBonus).toBe(9); // DEX 3 + PB 6
    expect(staff.hitBonusFormula).toContain('Dexterity Bonus (3)');
    expect(staff.damageFormula).toContain('Dexterity Bonus (3)');
  });

  it('finesse keeps its choice: FINESSE monk weapon on the same STR>DEX monk reads max = Strength +5', () => {
    const result = getAttacks(CATALOG, [], strongMonk(['Shortsword']));

    const sword = rowFor(result, 'Shortsword');
    // Finesse branch wins (branch order): max(5,3) = STR +5. A forced-DEX
    // reading (+3) would mean the MA branch overrode the finesse choice.
    // The die swap still applies (Shortsword carries the Monk property).
    expect(sword.damage).toBe('1d12+5');
    expect(sword.hitBonus).toBe(11);
    expect(sword.hitBonusFormula).toContain('Strength Bonus (5)');
  });

  it('gate threads to the off-hand light row: Club main + Sickle off-hand both read DEX', () => {
    const result = getAttacks(CATALOG, [], monk(['Club', 'Sickle']));

    const club = result.find(a => a.name === 'Club');
    const sickle = result.find(a => a.name === 'Sickle' && a.type === 'Bonus Action');
    expect(club.damage).toBe('1d12+5');
    expect(sickle).toBeDefined();
    // Un-threaded offPair would read STR +3 → hit 9 / 'Strength Bonus (3)'.
    expect(sickle.hitBonus).toBe(11); // DEX 5 + PB 6
    expect(sickle.hitBonusFormula).toContain('Dexterity Bonus (5)');
    expect(sickle.damage).toBe('1d12'); // no ability in off-hand damage; MA die swap applies
  });

  it('gate threads to the Dual Wielder row: Club off-hand reads DEX under the MA gate', () => {
    const result = getAttacks(CATALOG, [], monk(['Club', 'Spear'], 20, { bonusActions: DUAL_WIELDER }));

    const dw = result.find(a => a.name === 'Dual Wielder Extra Attack');
    expect(dw).toBeDefined();
    // Un-threaded pair would read STR +3 → hit 9 / 'Strength Modifier (3)'.
    expect(dw.abilityName).toBe('Dexterity');
    expect(dw.hitBonus).toBe(11); // DEX 5 + PB 6
    expect(dw.hitBonusFormula).toContain('Dexterity Modifier (5)');
    expect(dw.damage).toBe('1d12'); // dice-only DW row + MA die swap
  });
});

// ---------------------------------------------------------------------------
// fixpass#947 (F14, Class C family extension of #935 THEME 1.3): the flipped
// classRules2024.getMartialArtsDie returns null on an absent/corrupt die —
// the consumer validates BEFORE building the expression (a `1d${null}` string
// is junk-in, not an honest refusal) and refuses BOTH the die swap and the MA
// unarmed rows, mirroring the #1243 dexterity-guard idiom above. The getter's
// own corrupt-face matrix (0, fractional, null, ...) is owned by
// classRules2024.test.js — this lane pins the CONSUMER guard with one corrupt
// face (absent die), which the 2024 disk never authors (#935 FLAG-C).
// ---------------------------------------------------------------------------

describe('CLA-225 MA die refusal (F14 consumer guard)', () => {
  it('refuses the MA rows with ZERO junk rows when the level row has no martial_arts_die', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const result = getAttacks(CATALOG, [], {
      ...monk(['Quarterstaff']),
      class: { name: 'Monk', class_levels: [{ level: 20 }] },
    });

    // No MA unarmed rows — the die is unknown, they cannot be built...
    expect(unarmedRows(result)).toHaveLength(0);
    // ...no `1dnull`/`1dundefined` junk on ANY row...
    expect(result.every(a => !/1d(null|undefined)/.test(a.damage ?? ''))).toBe(true);
    // ...and the Quarterstaff row keeps its NORMAL die (no swap). The B2-5
    // substitution still applies — the gate is open (canUseMartialArts does
    // not read the die): DEX +5 on the normal d6.
    expect(rowFor(result, 'Quarterstaff').damage).toBe('1d6+5');
    // Loud refusal, not a silent one (charter Class A).
    expect(errSpy).toHaveBeenCalled();
    errSpy.mockRestore();
  });
});