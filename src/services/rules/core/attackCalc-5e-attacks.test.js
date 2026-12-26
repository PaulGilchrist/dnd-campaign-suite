// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
import { readFileSync } from 'fs';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { getAttacks } from './attackCalc.js';
import { getCurrentCombatRound } from '../../encounters/combatData.js';
import { getRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { collectWeaponMastery } from '../../combat/automation/automationPassives.js';

// Lane ownership: this file covers ONLY the getAttacks integration branches of
// the 5e attackCalc.js that attackCalc.test.js (unit lane: parseMagicItemName,
// findEquippedWeapons, buildWeaponAttack, buildMonkAttacks, core getAttacks
// wiring incl. magic weapons + monk martial arts) does not reach: Druidic
// Warrior, Thrown Weapon Fighting, the Starry Form append, and the
// Nick-mastery off-hand action-type runtime seam. 2024 twins live in
// attackCalc2024-*. Starry Form arrow CONSTRUCTION and level scaling live in
// starryFormDamage.test.js; this lane pins only the getAttacks APPEND wiring,
// with the real builder fed a real buff (mirrors the 2024 twin's
// attackCalc2024-special-attacks.test.js approach).

// Runtime-seam mocks: the _Nick_UsedRound latch and the combat round are the
// only external inputs these branches touch (the real collectWeaponMastery
// needs playerStats.equipment/automation shapes this lane's fixtures don't
// carry). Defaults are re-pinned in beforeEach: vi.clearAllMocks() keeps
// implementations, so a per-test mockReturnValue must never leak forward.
vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
}));

vi.mock('../../encounters/combatData.js', () => ({
  getCurrentCombatRound: vi.fn(),
}));

vi.mock('../../combat/automation/automationPassives.js', () => ({
  collectWeaponMastery: vi.fn(),
}));

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const allEquipment = [
  {
    name: 'Longsword',
    equipment_category: 'Weapon',
    weapon_range: 'Melee',
    damage: { damage_dice: '1d8', damage_type: 'Slashing' },
    range: { normal: 5 },
    properties: [],
    mastery: null,
  },
  {
    name: 'Dagger',
    equipment_category: 'Weapon',
    weapon_range: 'Melee',
    damage: { damage_dice: '1d4', damage_type: 'Piercing' },
    range: { normal: 5 },
    properties: ['Light'],
  },
  {
    name: 'Shortsword',
    equipment_category: 'Weapon',
    weapon_range: 'Melee',
    damage: { damage_dice: '1d6', damage_type: 'Piercing' },
    range: { normal: 5 },
    properties: ['Light', 'Finesse'],
  },
];

const LONGSWORD_ROW = allEquipment.find(e => e.name === 'Longsword');

const makePlayerStats = (overrides = {}) => ({
  level: 5,
  proficiency: 3,
  abilities: [
    { name: 'Strength', bonus: 3 },
    { name: 'Dexterity', bonus: 2 },
    { name: 'Constitution', bonus: 1 },
    { name: 'Intelligence', bonus: 0 },
    { name: 'Wisdom', bonus: 1 },
    { name: 'Charisma', bonus: -1 },
  ],
  class: {
    name: 'Fighter',
    fightingStyles: [],
    ...overrides.class,
  },
  inventory: {
    equipped: overrides.equipped || [],
  },
  campaignName: 'test-campaign',
  ...overrides,
});

// Disk extraction with a load-time guard: these pins test the real
// equipment.json rows instead of transcribed copies, and fail loudly on
// census drift.
const diskEquipment = JSON.parse(readFileSync('public/data/equipment.json', 'utf8'));
const diskWeapon = name => {
  const row = diskEquipment.find(e => e.name === name);
  expect(row, `equipment.json must carry a "${name}" row`).toBeDefined();
  return row;
};
// #1233 disk law: the item is named 'Shortsword' (one word); the space
// spelling 'Short Sword' exists NOWHERE on disk (census-checked: no
// campaign/homebrew carries it). attackCalc's buildThrownShortSwordAttacks
// used to match 'Short Sword', so the thrown-Shortsword row was UNREACHABLE
// on real data.
const DISK_SHORTSWORD = diskWeapon('Shortsword');
// Disk law for the ranged thrown arm: the disk Hand Crossbow carries NO Thrown
// property (['Ammunition', 'Light', 'Loading']), so the disk-faithful thrown
// ranged weapon is the Dart (['Finesse', 'Thrown']).
const DISK_DART = diskWeapon('Dart');

const thrownRows = rows => rows.filter(a => a.hitBonusFormula.includes('Thrown Weapon Fighting (Proficiency)'));

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('attackCalc getAttacks edge cases', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getRuntimeValue).mockReturnValue(null);
    vi.mocked(getCurrentCombatRound).mockReturnValue(1);
    vi.mocked(collectWeaponMastery).mockReturnValue({ baseMastery: null, extraMasteries: [] });
  });

  describe('Druidic Warrior fighting style', () => {
    // Disk law (public/data/fighting-styles.json): "+2 bonus to damage rolls
    // you make with melee weapons." Druidic Warrior and Dueling are independent
    // flat bonuses that STACK: their '+2 + +2' extraDamage concatenation sums
    // to +4, matching the two labels buildDamageDisplay appends to the formula
    // (str 3 + 2 + 2 = 7). computeTotalDamageModifier previously parsed only
    // the TRAILING number (concat-parse bug, fixed 2026-12-14); this row pins
    // the corrected total so the damage number equals the formula's claimed sum.
    it.each`
      fightingStyles                    | expectedDamage | expectedFormulaContains
      ${['Druidic Warrior']}          | ${'1d8+5'}     | ${['Druidic Warrior (2)']}
      ${['Druidic Warrior', 'Dueling']} | ${'1d8+7'}  | ${['Dueling Fighting Style (2)', 'Druidic Warrior (2)']}
    `('should apply Druidic Warrior +2 damage on main hand with styles $fightingStyles', ({ fightingStyles, expectedDamage, expectedFormulaContains }) => {
      const playerStats = makePlayerStats({
        equipped: ['Longsword'],
        class: { name: 'Fighter', fightingStyles },
      });
      const result = getAttacks(allEquipment, [], playerStats);
      // DW only: str(3) + druidic(2) = 5; DW + Dueling: str(3) + 2 + 2 = 7
      expect(result[0].damage).toBe(expectedDamage);
      for (const part of expectedFormulaContains) {
        expect(result[0].damageFormula).toContain(part);
      }
    });

    it('should apply Druidic Warrior +2 to off-hand attacks without ability bonus', () => {
      const playerStats = makePlayerStats({
        equipped: ['Shortsword', 'Dagger'],
        class: { name: 'Fighter', fightingStyles: ['Druidic Warrior'] },
      });
      const result = getAttacks(allEquipment, [], playerStats);
      const dagger = result.find(a => a.name === 'Dagger');
      expect(dagger).toBeDefined();
      expect(dagger.damage).toBe('1d4+2');
      expect(dagger.damageFormula).toContain('Druidic Warrior (2)');
    });
  });

  describe('Thrown Weapon Fighting', () => {
    // #1233 census law ("Short Sword" never exists on disk; the builder
    // exact-matches the canonical 'Shortsword') is enforced by the load-time
    // diskWeapon('Shortsword') guard + the space-name rejection face below —
    // a standalone equipment.json census test added no behavioral confidence.
    it('real-disk-name leg (#1234): TWF + equipped disk Shortsword row builds the thrown attack', () => {
      // Pre-fix capture: with the 'Short Sword' match this fixture produced NO thrown
      // row — the space-name literal never appears on disk, so the builder was dead.
      const playerStats = makePlayerStats({
        equipped: ['Shortsword'],
        class: { name: 'Fighter', fightingStyles: ['Thrown Weapon Fighting'] },
      });
      const result = getAttacks([DISK_SHORTSWORD], [], playerStats);
      const thrown = thrownRows(result);
      expect(thrown).toHaveLength(1);
      expect(thrown[0].name).toBe('Shortsword');
      // dex(2) + prof(3) + thrownProfBonus(3) = 8; range from disk row (normal 5)
      expect(thrown[0].hitBonus).toBe(8);
      expect(thrown[0].range).toBe(5);
      expect(thrown[0].type).toBe('Action');
      expect(thrown[0].damage).toBe('1d6+2');
      // the plain melee Shortsword row coexists without the thrown bonus
      // (melee main-hand picks max(str 3, dex 2) = str 3 → 3+3)
      const melee = result.filter(a => a.name === 'Shortsword' && !thrownRows([a]).length);
      expect(melee).toHaveLength(1);
      expect(melee[0].hitBonus).toBe(6);
    });

    it('should add thrown proficiency to a disk Thrown ranged weapon (Dart) to-hit', () => {
      const playerStats = makePlayerStats({
        equipped: ['Dart'],
        class: { name: 'Fighter', fightingStyles: ['Thrown Weapon Fighting'] },
      });
      const result = getAttacks([DISK_DART], [], playerStats);
      expect(result).toHaveLength(1);
      expect(result[0].name).toBe('Dart');
      // dex(2) + prof(3) + thrownProfBonus(3) = 8; range/damage from the disk row
      expect(result[0].hitBonus).toBe(8);
      expect(result[0].hitBonusFormula).toContain('Thrown Weapon Fighting (Proficiency)');
      expect(result[0].range).toBe(20);
      expect(result[0].damage).toBe('1d4+2');
    });

    // The thrown builder matches on the DISK row's canonical name: magic
    // prefixes strip to it, near-miss names never reach it, and the equipped
    // weapon always keeps its ordinary (non-thrown) row.
    // dex(2) + prof(3) + magic(1) + thrownProfBonus(3) = 9 for the magic row.
    it.each([
      {
        label: 'magic prefix strips to the disk name',
        equipped: '+1 Shortsword',
        equipment: [DISK_SHORTSWORD],
        thrownCount: 1,
        hitBonus: 9,
      },
      {
        label: 'space-name homebrew row is rejected (#1233 exact-match design)',
        equipped: 'Short Sword',
        equipment: [{ ...DISK_SHORTSWORD, name: 'Short Sword', index: 'short-sword' }],
        thrownCount: 0,
      },
      {
        label: 'non-Shortsword melee never throws (#1348 arm)',
        equipped: 'Longsword',
        equipment: [LONGSWORD_ROW],
        thrownCount: 0,
      },
    ])('thrown-builder name matching — $label', ({ equipped, equipment, thrownCount, hitBonus }) => {
      const playerStats = makePlayerStats({
        equipped: [equipped],
        class: { name: 'Fighter', fightingStyles: ['Thrown Weapon Fighting'] },
      });
      const result = getAttacks(equipment, [], playerStats);
      const thrown = thrownRows(result);
      expect(thrown).toHaveLength(thrownCount);
      if (thrownCount > 0) {
        expect(thrown[0].name).toBe(equipped);
        expect(thrown[0].hitBonus).toBe(hitBonus);
      }
      expect(result.map(a => a.name)).toContain(equipped);
    });
  });

  describe('Starry Form Archer integration in 5e', () => {
    // The arrow row's construction is pinned in starryFormDamage.test.js; this
    // lane pins only the APPEND wiring: no weapons equipped → fallback unarmed
    // strike, and the builder's row (when present) is appended after it.
    it.each([
      {
        label: 'Archer buff appends the Luminous Arrow after the fallback strike',
        buffs: [{ name: 'Starry Form', constellation: 'Archer' }],
        names: ['Unarmed Strike', 'Starry Form: Luminous Arrow'],
      },
      {
        label: 'no Archer buff appends nothing',
        buffs: [],
        names: ['Unarmed Strike'],
      },
    ])('Starry Form append — $label', ({ buffs, names }) => {
      const playerStats = makePlayerStats({ equipped: [], activeBuffs: buffs });
      const result = getAttacks([], [], playerStats);
      expect(result.map(a => a.name)).toEqual(names);
    });
  });

  describe('Nick mastery off-hand action type', () => {
    // Off-hand 'Dagger' row type resolves via collectWeaponMastery +
    // _Nick_UsedRound runtime latch (canonical { round, activeCreature } record —
    // W11(a) single-shape law) against getCurrentCombatRound().
    it.each`
      scenario                          | baseMastery | extraMasteries      | nickUsedRound                              | expected
      ${'Nick base mastery, latched'}   | ${'Nick'}   | ${[]}               | ${ { round: 3, activeCreature: 'TestFighter' } } | ${'Action'}
      ${'Nick base mastery, stale'}     | ${'Nick'}   | ${[]}               | ${ { round: 2, activeCreature: 'TestFighter' } } | ${'Bonus Action'}
      ${'Nick in extraMasteries'}       | ${'Push'}   | ${['Nick', 'Topple']} | ${ { round: 3, activeCreature: 'TestFighter' } } | ${'Action'}
      ${'no Nick anywhere'}             | ${'Push'}   | ${['Topple']}       | ${ { round: 3, activeCreature: 'TestFighter' } } | ${'Bonus Action'}
    `('$scenario → $expected', ({ baseMastery, extraMasteries, nickUsedRound, expected }) => {
      // B5-11 flip: the classifier reads the CAMPAIGN-threaded round — the mock
      // returns 3 only when campaignName is threaded; an unthreaded read gets the
      // falsy-campaign default (1), the latch never matches, and the 'Action'
      // rows below would fail honestly.
      vi.mocked(getCurrentCombatRound).mockImplementation((campaignName) => (campaignName ? 3 : 1));
      vi.mocked(getRuntimeValue).mockReturnValue(nickUsedRound);
      vi.mocked(collectWeaponMastery).mockReturnValue({ baseMastery, extraMasteries });

      const playerStats = makePlayerStats({
        equipped: ['Shortsword', 'Dagger'],
        class: { name: 'Fighter', fightingStyles: ['Two-Weapon Fighting'] },
      });
      const result = getAttacks(allEquipment, [], playerStats);

      const dagger = result.find(a => a.name === 'Dagger');
      expect(dagger).toBeDefined();
      expect(dagger.type).toBe(expected);
    });

    it('should skip the Nick runtime read entirely when no campaign is active', () => {
      // Nick IS available; the campaignName-null early return must still
      // prevent the runtime-store read (server-first invariant: no campaign,
      // no store read).
      vi.mocked(collectWeaponMastery).mockReturnValue({ baseMastery: 'Nick', extraMasteries: [] });

      const playerStats = makePlayerStats({
        equipped: ['Shortsword', 'Dagger'],
        campaignName: null,
        class: { name: 'Fighter', fightingStyles: ['Two-Weapon Fighting'] },
      });
      const result = getAttacks(allEquipment, [], playerStats);

      const dagger = result.find(a => a.name === 'Dagger');
      expect(dagger).toBeDefined();
      expect(dagger.type).toBe('Bonus Action');
      expect(getRuntimeValue).not.toHaveBeenCalled();
    });
  });
});