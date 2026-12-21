// @maintained-by-ai 2026-12-12
// Base lane of 2024 getAttacks: the unique orchestration seams and ability-select
// byte contracts NOT owned by topic lanes. Real builders end-to-end — only
// combatData is stubbed (SSE-backed, unavoidable: the Swift Quiver gate reads
// getCombatSummary on every getAttacks call; null = concentration inactive).
// No campaignName on the test characters, so the Nick runtime latch
// (collectWeaponMastery / getRuntimeValue) is never entered, and every
// character is a non-Monk, so classRules2024 and the CLA-225 Martial Arts lane
// are never entered — no other mocks needed.
// Fixtures transcribed verbatim from public/data/equipment.json
// (Shortbow/Longsword/Rapier/Shortsword, verified against disk 2026-10-20).
//
// Lane splits (accumulated via light-ranged #1239, nick-dual-wielder #1240,
// cla225 #1242): light-melee seams + TWF off-hand damage →
// attackCalc2024-light-melee.test.js; Crossbow Expert → -light-ranged.test.js;
// Dual Wielder → -nick-dual-wielder.test.js; proficiency ladder +
// fallback-unarmed degenerate faces → -edge-cases.test.js; absent-ability
// guards → -abilities-guard.test.js.
// 2026-12-12 trim (5 → 4 tests): the fix#350(c) consumer-behavior test is
// removed — it re-implemented six consumers' weaponType predicates inline
// with rotting line refs (the same pattern retired from the 5e twin in
// run2#2731), and every assertion collapsed to the weaponType stamps the
// full-row toEqual below already pin byte-for-byte. The contract note now
// lives on the DEX-ranged test.
//
// Incoming citations — test names preserved:
// - attackCalc2024-edge-cases.test.js:20 & :108 cite the no-weapon baseline
//   ('no weapons or spells...') below at :111-121.
// - attackCalc2024-light-ranged.test.js:12 cites 'selects Dexterity for
//   ranged weapon attacks' below at :123-142.
// - attackCalc2024-edge-cases.test.js:21 cites
//   'includes both ranged and melee weapon attacks when both are equipped'
//   below at :193-215.
import { describe, it, expect, vi } from 'vitest';
import { getAttacks } from './attackCalc2024.js';

// Unavoidable mock only: SSE/runtime-backed combat summary.
vi.mock('../../encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => null),
  getCurrentCombatRound: vi.fn(() => 1),
}));

// ---------------------------------------------------------------------------
// Fixtures — copied from public/data/equipment.json (verified 2026-10-20)
// ---------------------------------------------------------------------------

const SHORTBOW = {
  name: 'Shortbow',
  equipment_category: 'Weapon',
  weapon_category: 'Simple',
  weapon_range: 'Ranged',
  damage: { damage_dice: '1d6', damage_type: 'Piercing' },
  range: { normal: 80, long: 320 },
  properties: ['Ammunition', 'Two-Handed'],
  mastery: 'Vex',
};

const LONGSWORD = {
  name: 'Longsword',
  equipment_category: 'Weapon',
  weapon_category: 'Martial',
  weapon_range: 'Melee',
  damage: { damage_dice: '1d8', damage_type: 'Slashing' },
  range: { normal: 5, long: null },
  properties: ['Versatile'],
  mastery: 'Sap',
};

const RAPIER = {
  name: 'Rapier',
  equipment_category: 'Weapon',
  weapon_category: 'Martial',
  weapon_range: 'Melee',
  damage: { damage_dice: '1d8', damage_type: 'Piercing' },
  range: { normal: 5, long: null },
  properties: ['Finesse'],
  mastery: 'Vex',
};

const SHORTSWORD = {
  name: 'Shortsword',
  equipment_category: 'Weapon',
  weapon_category: 'Martial',
  weapon_range: 'Melee',
  damage: { damage_dice: '1d6', damage_type: 'Piercing' },
  range: { normal: 5, long: null },
  properties: ['Finesse', 'Light', 'Monk'],
  mastery: 'Vex',
};

const CATALOG = [SHORTBOW, LONGSWORD, RAPIER, SHORTSWORD];

// lv1 Fighter, PB +2 (proficiency ladder owned by attackCalc2024-edge-cases.test.js:76-101).
const char = ({ level = 1, str = 0, dex = 0, equipped = [] } = {}) => ({
  level,
  proficiency: Math.floor((level - 1) / 4 + 2), // THEME 2.5: trunk PB derived from level
  abilities: [
    { name: 'Strength', bonus: str },
    { name: 'Dexterity', bonus: dex },
  ],
  inventory: { equipped },
  automation: { passives: [], bonusActions: [] },
  activeBuffs: [],
  class: { name: 'Fighter' },
});

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('attackCalc2024 - getAttacks base seams', () => {
  it('no weapons or spells — positive-STR fallback Unarmed Strike baseline (cited by attackCalc2024-edge-cases.test.js:108)', () => {
    expect(getAttacks([], [], char({ str: 2 }))).toEqual([
      {
        name: 'Unarmed Strike', damage: '1d4+2', damageType: 'Bludgeoning',
        damageFormula: 'Damage Formula = Unarmed Strike (1d4) + Strength Bonus (2)',
        hitBonus: 4,
        hitBonusFormula: 'To Hit Bonus Formula = Strength Bonus (2) + Proficiency (2)',
        range: 5, type: 'Action', weaponType: 'unarmed',
      },
    ]);
  });

  it('selects Dexterity for ranged weapon attacks (cited by attackCalc2024-light-ranged.test.js:12)', () => {
    // STR -1 falsifier: if the ranged lane ever used Strength the row would
    // read 1d6-1 / hitBonus 1 — buildRangedActionAttack forces Dexterity.
    // The weaponType:'ranged' stamp below is the fix#350(c) contract:
    // sneak-attack eligibility (contextBuilder-sync), superiority maneuvers
    // (combatSuperiorityQueries), the War Priest pick, ranged-hit damage
    // reduction and the melee-only-reaction refusals all key off it; the
    // full-row toEqual pins it byte-for-byte. Pre-fix the row carried
    // weaponType:'' and those consumers misread main-hand bow rows.
    expect(getAttacks(CATALOG, [], char({ str: -1, dex: 3, equipped: ['Shortbow'] }))).toEqual([
      {
        name: 'Shortbow', damage: '1d6+3', damageType: 'Piercing',
        damageFormula: 'Damage Formula = Weapon (1d6) + Dexterity Bonus (3)',
        hitBonus: 5,
        hitBonusFormula: 'To Hit Bonus Formula = Dexterity Bonus (3) + Proficiency (2)',
        range: 80, type: 'Action', weaponType: 'ranged', mastery: 'Vex',
        properties: ['Ammunition', 'Two-Handed'],
      },
    ]);
  });

  // Melee ability select (attackCalc2024.js resolveMeleeAbilityPair — W12(a)
  // FINESSE GATE, owner ruling run2#2731/#2732/#2733): only FINESSE weapons
  // take the STR-or-DEX choice (max, tie → Dexterity); non-finesse melee
  // reads Strength only. This is the base lane's owned axis — light-melee
  // covers the Finesse light-weapon seam, and the 5e twin's gate is pinned
  // in attackCalc.test.js.
  it.each([
    {
      label: 'STR +4 > DEX +0 → Strength drives hit and damage',
      abilities: { str: 4, dex: 0 },
      equipped: ['Longsword'],
      row: {
        name: 'Longsword', damage: '1d8+4', damageType: 'Slashing',
        damageFormula: 'Damage Formula = Weapon (1d8) + Strength Bonus (4)',
        hitBonus: 6,
        hitBonusFormula: 'To Hit Bonus Formula = Strength Bonus (4) + Proficiency (2)',
        range: 5, type: 'Action', weaponType: 'melee', mastery: 'Sap',
        properties: ['Versatile'],
      },
    },
    {
      label: 'non-finesse Longsword with DEX +4 > STR +0 → Strength drives (W12(a) gate falsifier)',
      abilities: { str: 0, dex: 4 },
      equipped: ['Longsword'],
      row: {
        name: 'Longsword', damage: '1d8+0', damageType: 'Slashing',
        damageFormula: 'Damage Formula = Weapon (1d8) + Strength Bonus (0)',
        hitBonus: 2,
        hitBonusFormula: 'To Hit Bonus Formula = Strength Bonus (0) + Proficiency (2)',
        range: 5, type: 'Action', weaponType: 'melee', mastery: 'Sap',
        properties: ['Versatile'],
      },
    },
    {
      label: 'DEX +4 > STR +0 → Dexterity drives hit and damage (Finesse keeps the choice)',
      abilities: { str: 0, dex: 4 },
      equipped: ['Rapier'],
      row: {
        name: 'Rapier', damage: '1d8+4', damageType: 'Piercing',
        damageFormula: 'Damage Formula = Weapon (1d8) + Dexterity Bonus (4)',
        hitBonus: 6,
        hitBonusFormula: 'To Hit Bonus Formula = Dexterity Bonus (4) + Proficiency (2)',
        range: 5, type: 'Action', weaponType: 'melee', mastery: 'Vex',
        properties: ['Finesse'],
      },
    },
    {
      label: 'tie STR +2 = DEX +2 → Dexterity wins the tie (Finesse)',
      abilities: { str: 2, dex: 2 },
      equipped: ['Shortsword'],
      row: {
        name: 'Shortsword', damage: '1d6+2', damageType: 'Piercing',
        damageFormula: 'Damage Formula = Weapon (1d6) + Dexterity Bonus (2)',
        hitBonus: 4,
        hitBonusFormula: 'To Hit Bonus Formula = Dexterity Bonus (2) + Proficiency (2)',
        range: 5, type: 'Action', weaponType: 'melee', mastery: 'Vex',
        properties: ['Finesse', 'Light', 'Monk'],
      },
    },
  ])('melee ability select: $label', ({ abilities, equipped, row }) => {
    expect(getAttacks(CATALOG, [], char({ ...abilities, equipped }))).toEqual([row]);
  });

  it('includes both ranged and melee weapon attacks when both are equipped', () => {
    // Orchestration seam: ranged rows build first (attackCalc2024.js:649-650),
    // and each lane picks its own ability — DEX (+3) for the bow, STR (+4) for
    // the sword, in one pass.
    expect(getAttacks(CATALOG, [], char({ str: 4, dex: 3, equipped: ['Shortbow', 'Longsword'] }))).toEqual([
      {
        name: 'Shortbow', damage: '1d6+3', damageType: 'Piercing',
        damageFormula: 'Damage Formula = Weapon (1d6) + Dexterity Bonus (3)',
        hitBonus: 5,
        hitBonusFormula: 'To Hit Bonus Formula = Dexterity Bonus (3) + Proficiency (2)',
        range: 80, type: 'Action', weaponType: 'ranged', mastery: 'Vex',
        properties: ['Ammunition', 'Two-Handed'],
      },
      {
        name: 'Longsword', damage: '1d8+4', damageType: 'Slashing',
        damageFormula: 'Damage Formula = Weapon (1d8) + Strength Bonus (4)',
        hitBonus: 6,
        hitBonusFormula: 'To Hit Bonus Formula = Strength Bonus (4) + Proficiency (2)',
        range: 5, type: 'Action', weaponType: 'melee', mastery: 'Sap',
        properties: ['Versatile'],
      },
    ]);
  });
});
