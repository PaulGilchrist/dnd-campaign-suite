// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 06:14:14
/**
 * Data-integrity pin — magic-items RAW spell-bonus census
 * (public/data/magic-items.json; Data-Authority waves #19/#994/#997/#999/#1005).
 *
 * Data Authority law: public/data/** is the app's canonical rules content and
 * must match the books. EVERY catalog row carrying spell_attack_bonus /
 * spell_save_dc_bonus is pinned here by its EXACT book-RAW bonuses object
 * (DMG citation per entry below). The #994 cast-lane hook
 * (resolveSpellBonusModifiers → computeSpellStats in
 * spellCastService/execution/index.js) consumes these as live toHit/saveDc
 * grants, so this census is the regression backstop for live behavior; the
 * fold's behavior itself is tested with synthetic items in
 * spells/spellCastService/execution/spellStats.test.js (THEME 2.6).
 *
 * ABSENCE IS PART OF THE PIN: toStrictEqual fails on extra keys, so fields the
 * books do NOT grant are drift-guarded by the same assertion — including the
 * two deleted bogus ac_bonus fields (staff_of_the_magi #999,
 * robe_of_the_archmagi #1005). Never re-add a book-silent field to make a pin
 * pass; the absence IS the ruling.
 *
 * Disk-read idiom mirrors the sibling audit (rules-magicItems.test.js THEME 2
 * surface B): readFileSync + full-object pin, so any future re-drift trips
 * here loudly.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect } from 'vitest';

const readDisk = (rel) => JSON.parse(readFileSync(resolve(process.cwd(), rel), 'utf8'));
const magicItems = readDisk('public/data/magic-items.json');

const rowByIndex = (index) => {
  const rows = magicItems.filter((m) => m.index === index);
  expect(rows, `${index}: occurrence count`).toHaveLength(1);
  return rows[0];
};

// THE CENSUS: every magic-items row carrying spell_attack_bonus or
// spell_save_dc_bonus, with its exact book-RAW bonuses. Expected objects pin
// values AND absences in one toStrictEqual — a field the books do not grant
// must not exist on the row.
const RAW_BONUS_ROWS = [
  {
    index: 'staff_of_power',
    bonuses: {
      ac_bonus: 2,
      saving_throw_bonus: 2,
      attack_bonus: 2,
      damage_bonus: 2,
      spell_attack_bonus: 2,
    },
    // DMG/SRD 5.1: "+2 bonus to Armor Class, saving throws, and spell attack
    // rolls." RAW grants NO spell save DC bonus — the staff raises saves, not
    // the save DC (#19 wave).
  },
  {
    index: 'robe_of_the_archmagi',
    bonuses: {
      spell_attack_bonus: 2,
      spell_save_dc_bonus: 2,
    },
    // DMG p.194 "War Mage": "Your spell save DC and spell attack bonus each
    // increase by 2" (#19 wave). NO ac_bonus: the deleted
    // "Dexterity modifier (when not wearing armor)" contradicted the book —
    // DMG p.194 grants a base-AC FORMULA ("15 plus your Dexterity modifier"),
    // not an additive bonus field (#1005).
  },
  {
    index: 'rod_of_the_pact_keeper',
    rarity: 'uncommon',
    bonuses: {
      spell_attack_bonus: 1,
      spell_save_dc_bonus: 1,
    },
    // DMG p.197: +1/+2/+3 by rarity on BOTH spell attack rolls and the save
    // DCs of your Warlock spells (#19 wave). The row declares rarity
    // "uncommon" → the only honest numeric value is 1 for both fields; the
    // rarity pin keeps that derivation honest.
  },
  {
    index: 'staff_of_the_magi',
    bonuses: {
      attack_bonus: 2,
      damage_bonus: 2,
      spell_attack_bonus: 2,
    },
    // DMG p.203: "+2 bonus to attack rolls and damage rolls made with it.
    // While you hold it, you gain a +2 bonus to spell attack rolls." (#994
    // RAW verification; re-confirmed vs the 2014 SRD and 2024 texts in #997).
    // NO ac_bonus: the quarantined bonuses.ac_bonus: 2 contradicted BOTH the
    // book and the row's own transcribed description, so it was DELETED from
    // the catalog (#999). NO spell_save_dc_bonus — RAW grants none.
  },
  {
    index: 'staff_of_the_woodlands',
    bonuses: {
      attack_bonus: 2,
      damage_bonus: 2,
      spell_attack_bonus: 2,
    },
    // DMG p.207: "+2 bonus to attack rolls and damage rolls made with it.
    // While holding it, you have a +2 bonus to spell attack rolls." (#994).
    // No AC, no save-DC, no spell-save-DC bonus — RAW grants nothing else.
  },
  {
    index: 'talisman_of_pure_good',
    bonuses: {
      spell_attack_bonus: 2,
    },
    // DMG "Holy Symbol" (#994 RAW verification): "You gain a +2 bonus to spell
    // attack rolls while you wear or hold it." — the item's ONLY passive bonus.
  },
  {
    index: 'talisman_of_ultimate_evil',
    bonuses: {
      spell_attack_bonus: 2,
    },
    // DMG "Holy Symbol" (#994 RAW verification): "You gain a +2 bonus to spell
    // attack rolls while you wear or hold it." — the item's ONLY passive bonus.
  },
];

describe('magic-items RAW spell-bonus census — Data-Authority integrity pin', () => {
  it.each(RAW_BONUS_ROWS)('$index bonuses match book RAW exactly (values and absences)', ({ index, bonuses, rarity }) => {
    const row = rowByIndex(index);
    if (rarity) {
      expect(row.rarity, `${index} rarity`).toBe(rarity);
    }
    expect(row.bonuses, `${index} bonuses object`).toStrictEqual(bonuses);
  });
});