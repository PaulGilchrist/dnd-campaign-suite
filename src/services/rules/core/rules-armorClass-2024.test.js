// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// 2024-only divergences of rules.getArmorClass (src/services/rules/rules-armorClass.js).
// Shared rows are pinned VERBATIM elsewhere and are NOT repeated here:
//  - 5e twin core/rules-armorClass.test.js: unarmored baseline 10 + Dex, Barbarian
//    UD ('applies Barbarian unarmored defense'), the ungated max() overwrite contrast
//    ('prefers unarmored defense over armor when it is better' + QUIRK PINS block),
//    shield stack rows, catalog-miss ignoring, and the applyMediumArmorMaster helper
//    gates ('5e medium armor master' block: Dex < 16 / light armor / no armor).
//  - rules.test.js: 'calculates barbarian unarmored defense in 2024' (10 + Dex + Con,
//    the unarmored Barbarian baseline this file's shield rows build on) and the
//    !is2024 gate on the 5e Defense fighting style.
//  - rules-armorClass.mageArmor.test.js: the mage_armor runtime-buff AC lane.
// Owner ruling 2026-12-18 (test-maintain-gated.md, SESSION 25 Wave 2): the
// !is2024 gate on applyProtectionItems is REMOVED — Cloak/Ring of Protection
// +1 AC is SHARED behavior (public/data/magic-items.json carries zero 2024
// gating; the 2024 DMG ring grants +1 AC), pinned in this file's bottom block;
// the 5e side stays with the 5e twin ('stacks Cloak and Ring of Protection').
// Armor rows are disk-read from public/data/equipment.json (the single shared
// catalog — public/data/2024/ ships no equipment file), never transcribed.
// Disk rows as read: Leather=Light base 11 (dex, no cap), Breastplate=Medium base 14
// (dex max 2), Chain Shirt=Medium base 13 (dex max 2), Chain Mail=Heavy base 16
// (no dex), Plate Armor=Heavy base 18 (no dex), Shield=Shield base 2.
import { describe, it, expect } from 'vitest';

import rules from '../rules.js';
import DISK_EQUIPMENT from '../../../../public/data/equipment.json';

const ARMOR_CATALOG = DISK_EQUIPMENT.filter(item => item.equipment_category === 'Armor');

function stats2024({ equipped = [], abilities, passives = [], cls, magicItems }) {
  return {
    name: 'AcTest2024',
    rules: '2024',
    class: { name: 'Fighter', ...cls },
    abilities,
    inventory: { equipped, ...(magicItems ? { magicItems } : {}) },
    automation: { passives }
  };
}

const DEX2 = [{ name: 'Dexterity', bonus: 2 }];
const defenseFeat = {
  type: 'passive_buff',
  name: 'Defense',
  effect: 'ac_bonus',
  bonus: 1,
  condition: 'wearing_light_medium_or_heavy_armor'
};

describe('rules.getArmorClass — 2024 ruleset', () => {
  // 2024-only lane: the Defense feat arrives as an automation ac_bonus passive
  // (applyAcBonusPassives / acBonusConditionMet, rules-armorClass.js:200-221).
  // One row per qualifying armor category + the unarmored negative; catalog-miss
  // ignoring is pinned by the 5e twin, and an unknown equipped item never reaches
  // the condition (armorName derivation, :231-237, rejects it) so it takes the
  // same !armorName branch as the unarmored row.
  describe('2024 Defense feat ac_bonus condition matrix', () => {
    it.each([
      { label: 'light armor qualifies (Leather 11 + Dex 2 + 1)', equipped: ['Leather'], ac: 14 },
      { label: 'medium armor qualifies (Breastplate 14 + Dex 2 + 1)', equipped: ['Breastplate'], ac: 17 },
      { label: 'heavy armor qualifies (Plate 18 + 1, no dex)', equipped: ['Plate Armor'], ac: 19 },
      { label: 'unarmored does not qualify', equipped: [], ac: 12 }
    ])('$label', ({ equipped, ac }) => {
      const playerStats = stats2024({ equipped, abilities: DEX2, passives: [defenseFeat] });

      const [actualAc, formula] = rules.getArmorClass(ARMOR_CATALOG, playerStats);

      expect(actualAc).toBe(ac);
      if (ac > 12) {
        expect(formula).toContain('Defense (+1)');
      } else {
        expect(formula).not.toContain('Defense');
      }
    });

    it('applies ac_bonus passives without a condition unarmored', () => {
      const playerStats = stats2024({
        abilities: DEX2,
        passives: [{ type: 'passive_buff', name: 'Magic Armor', effect: 'ac_bonus', bonus: 2 }]
      });

      const [ac, formula] = rules.getArmorClass(ARMOR_CATALOG, playerStats);

      expect(ac).toBe(14);
      expect(formula).toContain('Magic Armor (+2)');
    });
  });

  // 2024 disk canon (public/data/2024/classes.json): Draconic Sorcery lv1
  // "Draconic Resilience: While not wearing armor, base AC = 10 + Dexterity +
  // Charisma modifiers" (read from class.major); College of Dance lv3
  // "Dazzling Footwork ... Unarmored Defense: base AC equals 10 plus Dexterity
  // and Charisma" — gated on subclass, armor blocks it in both cases.
  describe('2024 10 + Dex + Cha unarmored defenses', () => {
    const draconic = { name: 'Sorcerer', major: { name: 'Draconic Sorcery' } };
    const dance = { name: 'Bard', subclass: { name: 'College of Dance' } };

    it.each([
      { label: 'Draconic Sorcery unarmored (10+2+3)', cls: draconic, abilities: [{ name: 'Dexterity', bonus: 2 }, { name: 'Charisma', bonus: 3 }], equipped: [], ac: 15 },
      { label: 'Draconic Sorcery blocked while armored (Leather 11+2 beats ungated 15)', cls: draconic, abilities: [{ name: 'Dexterity', bonus: 2 }, { name: 'Charisma', bonus: 3 }], equipped: ['Leather'], ac: 13 },
      { label: 'College of Dance unarmored (10+2+4)', cls: dance, abilities: [{ name: 'Dexterity', bonus: 2 }, { name: 'Charisma', bonus: 4 }], equipped: [], ac: 16 },
      // Cha 5 makes this row discriminating: a gate-removed mutant overwrites
      // Chain Mail 16 with 10 + 2 + 5 = 17; the gated result stays 16.
      { label: 'College of Dance blocked while armored (gated: Chain Mail 16 stands vs ungated mutant 17)', cls: dance, abilities: [{ name: 'Dexterity', bonus: 2 }, { name: 'Charisma', bonus: 5 }], equipped: ['Chain Mail'], ac: 16 }
    ])('$label', ({ cls, abilities, equipped, ac }) => {
      const playerStats = stats2024({ cls, abilities, equipped });

      const [actualAc, formula] = rules.getArmorClass(ARMOR_CATALOG, playerStats);

      expect(actualAc).toBe(ac);
      if (equipped.length) {
        expect(formula).toContain('Armor (');
        expect(formula).not.toContain('Charisma Bonus');
      } else {
        expect(formula).toContain('Charisma Bonus');
      }
    });

    it('armored Barbarian (+ shield) keeps armor AC: the !armorName gate blocks UD, unlike the 5e max() quirk', () => {
      // 5e twin rules-armorClass.test.js VERBATIM: 'prefers unarmored defense over
      // armor when it is better' — the ungated max() overwrite. 2024 gates Barbarian
      // UD on !armorName (rules-armorClass.js:186): Chain Mail 16 + Shield 2 = 18
      // stands; a gate-removed mutant overwrites with 10 + 4 + 4 + shield 2 = 20.
      const playerStats = stats2024({
        cls: { name: 'Barbarian' },
        abilities: [{ name: 'Dexterity', bonus: 4 }, { name: 'Constitution', bonus: 4 }],
        equipped: ['Chain Mail', 'Shield']
      });

      const [ac, formula] = rules.getArmorClass(ARMOR_CATALOG, playerStats);

      expect(ac).toBe(18);
      expect(formula).toContain('Armor (16)');
      expect(formula).toContain('Shield (2)');
      expect(formula).not.toContain('Constitution Bonus');
    });
  });

  // FIXED #1249: College of Dance + shield. Disk: Dazzling Footwork requires
  // "aren't wearing armor or wielding a shield". Both UD gates (computeBaseArmorClass
  // :89 and applyUnarmoredDefense2024 :162) check !shield, so a shielded dancer
  // falls through to the plain unarmored lane and the shield stacks there:
  // 10 + Dex 2 + Shield 2 = 14 (pre-fix: dance 10+2+4 = 16, then the shield lane
  // stacked +2 on the Dance formula for an illegal 18).
  describe('College of Dance shield gate (#1249)', () => {
    it.each([
      { label: 'plain shield blocks the Dance formula: 10 + Dex 2 + Shield 2 = 14', equipped: ['Shield'], ac: 14, extra: ['Shield (2)'] },
      { label: 'magic shield also blocks (parseMagicItemName gate): 10 + Dex 2 + Shield 2 + 1 = 15', equipped: ['+1 Shield'], ac: 15, extra: ['Shield Magic Bonus (1)'] }
    ])('$label', ({ equipped, ac, extra }) => {
      const playerStats = stats2024({
        cls: { name: 'Bard', subclass: { name: 'College of Dance' } },
        abilities: [{ name: 'Dexterity', bonus: 2 }, { name: 'Charisma', bonus: 4 }],
        equipped
      });

      const [actualAc, formula] = rules.getArmorClass(ARMOR_CATALOG, playerStats);

      expect(actualAc).toBe(ac);
      expect(formula).toContain('Unarmored AC (10) + Dexterity Bonus (2)');
      extra.forEach(fragment => expect(formula).toContain(fragment));
      expect(formula).not.toContain('Charisma Bonus');
    });
  });

  // FIXED #340 (#ledger:1253): shield no longer dropped when Barbarian UD
  // overwrites. Disk public/data/2024/classes.json Barbarian lv1
  // 'Unarmored Defense': "While you aren't wearing any armor, your base Armor
  // Class equals 10 plus your Dexterity and Constitution modifiers." — a shield
  // is not armor (armorName derivation excludes armor_category 'Shield',
  // rules-armorClass.js:231-237), so UD applies and the shield +2 must survive
  // the overwrite. Pre-fix the branch replaced armorClass with bare 10+Dex+Con
  // (15). The unarmored no-shield baseline is pinned in rules.test.js
  // ('calculates barbarian unarmored defense in 2024') — the +2 here is the
  // shield law, not free CON inflation. The College of Dance twin keeps its
  // !shield gate — its disk text explicitly says "aren't wearing armor or
  // wielding a shield" (#1249 lane above).
  describe('FIXED #340: Barbarian UD keeps the shield +2 (disk: no shield clause)', () => {
    it.each([
      { label: 'shielded Barbarian: 10 + Dex 2 + Con 3 + Shield 2 = 17 (pre-fix dropped the +2 for 15)', equipped: ['Shield'], ac: 17, extra: ['Shield (2)'] },
      { label: 'magic shield stacks through the UD overwrite: 10 + Dex 2 + Con 3 + Shield 2 + 1 = 18', equipped: ['+1 Shield'], ac: 18, extra: ['Shield Magic Bonus (1)'] }
    ])('$label', ({ equipped, ac, extra }) => {
      const playerStats = stats2024({
        cls: { name: 'Barbarian' },
        abilities: [{ name: 'Dexterity', bonus: 2 }, { name: 'Constitution', bonus: 3 }],
        equipped
      });

      const [actualAc, formula] = rules.getArmorClass(ARMOR_CATALOG, playerStats);

      expect(actualAc).toBe(ac);
      expect(formula).toContain('Unarmored AC (10) + Dexterity Bonus (2) + Constitution Bonus (3)');
      extra.forEach(fragment => expect(formula).toContain(fragment));
    });
  });

  // Same-name feat exists in both rulesets and the helper (applyMediumArmorMaster)
  // is shared; its Dex<16 / light / unarmored false-gates are pinned VERBATIM by
  // the 5e twin '5e medium armor master' block. This row pins only the 2024 call
  // site (rules-armorClass.js:280-281), which the 5e lane cannot reach.
  it('2024 Medium Armor Master applies on the 2024 passives lane (Chain Shirt 13 + Dex cap 2 + 1)', () => {
    const playerStats = stats2024({
      abilities: [{ name: 'Dexterity', bonus: 3, totalScore: 16 }, { name: 'Constitution', bonus: 2 }],
      equipped: ['Chain Shirt'],
      passives: [
        { type: 'passive_buff', name: 'Medium Armor Master', effect: 'medium_armor_dex_bonus_increase', bonusExpression: '1' }
      ]
    });

    const [ac, formula] = rules.getArmorClass(ARMOR_CATALOG, playerStats);

    expect(ac).toBe(16);
    expect(formula).toContain('Medium Armor Master (+1)');
  });

  // Owner ruling 2026-12-18 (test-maintain-gated.md, SESSION 25 Wave 2): the
  // !is2024 gate on applyProtectionItems is REMOVED. The items live in the SHARED
  // magic-items catalog (public/data/magic-items.json — ac_bonus 1 on both rows,
  // zero 2024 gating; the 2024 DMG Ring of Protection grants +1 AC), so a 2024
  // character WITH the item gains +1 AC — the pre-fix gate made 2024 characters
  // silently lose it. The 5e twin pins the 5e side of the same stack.
  // The stack row pins BOTH item names + the +2 math (a single-item row is
  // subsumed by it); the armor row brackets the other side — protection is not
  // armor-gated, it stacks on worn armor too.
  describe('Cloak/Ring of Protection (+1 AC each — shared catalog, ungated per owner ruling)', () => {
    it.each([
      { label: 'Cloak and Ring stack +2 total unarmored (10 + Dex 2 + 1 + 1)', magicItems: [{ name: 'Cloak of Protection' }, { name: 'Ring of Protection' }], ac: 14, formula: ['Cloak of Protection (1)', 'Ring of Protection (1)'] },
      { label: 'Ring stacks on light armor (Leather 11 + Dex 2 + 1)', magicItems: [{ name: 'Ring of Protection' }], equipped: ['Leather'], ac: 14, formula: ['Armor (11)', 'Ring of Protection (1)'] }
    ])('$label', ({ magicItems, equipped, ac, formula }) => {
      const playerStats = stats2024({ equipped, abilities: DEX2, magicItems });

      const [actualAc, actualFormula] = rules.getArmorClass(ARMOR_CATALOG, playerStats);

      expect(actualAc).toBe(ac);
      formula.forEach(fragment => expect(actualFormula).toContain(fragment));
    });
  });
});