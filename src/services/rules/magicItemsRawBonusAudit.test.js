// @maintained-by-ai 2026-12-21
/**
 * Durable data-integrity pin for the #19 magic-items DATA wave (fixpass #919,
 * 2026-12-21) — a Class-B Data-Authority correction of three RAW-wrong bonus
 * rows in public/data/magic-items.json.
 *
 * The three rows were objectively wrong vs the books (DMG/SRD 5.1), so per
 * the Data Authority law ("When JSON and the textbook disagree: fix the
 * JSON") the disk was corrected to RAW:
 *  1. staff_of_power (+spell_attack_bonus: 2) — DMG/SRD 5.1: "+2 bonus to
 *     Armor Class, saving throws, and spell attack rolls." RAW grants NO
 *     spell save DC bonus — the field's ABSENCE is pinned too (the staff
 *     raises saves, not the save DC).
 *  2. robe_of_the_archmagi (+spell_save_dc_bonus: 2) — DMG p.194 "War Mage":
 *     "Your spell save DC and spell attack bonus each increase by 2" (the
 *     spell_attack_bonus half was already present on the row).
 *  3. rod_of_the_pact_keeper (both fields "varies by rarity (1-3)" → 1) —
 *     DMG p.197: +1/+2/+3 by rarity, applied to BOTH spell attack rolls and
 *     the saving throw DCs of your Warlock spells; the app's single row
 *     declares rarity "uncommon" → the only honest numeric value is 1.
 *
 * ZERO-CONSUMER honesty note (fixpass #918's consumer trace): the
 * spell_attack_bonus / spell_save_dc_bonus magic-item keys are read by NO
 * cast lane today — the cast lane recomputes toHit/saveDC from
 * ability-mod+proficiency only (computeSpellStats), and magic items are
 * consumed via applyMagicItemSaveBonuses (saving_throw_bonus) + the
 * name-checked protection lane. These bonuses stay INERT until the cast-lane
 * hook — a SEPARATE owner-gated feature-sized build (#19 BUILD wave). This
 * pin guards DATA honesty vs the books, NOT behavior; when the hook lands
 * these values become the live grant and this pin is its regression backstop.
 *
 * Disk-read style mirrors spells5eSrdAudit.test.js: readFileSync + drift-
 * throw, so future re-drift trips here loudly.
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

describe('#19 DATA wave — magic-items RAW bonus integrity (Data-Authority corrections)', () => {
  it('staff_of_power carries the RAW +2 spell attack bonus and NO spell save DC field', () => {
    const staff = rowByIndex('staff_of_power');
    // DMG/SRD 5.1: "+2 bonus to Armor Class, saving throws, and spell attack rolls."
    expect(staff.bonuses.spell_attack_bonus).toBe(2);
    // RAW grants no spell save DC bonus — the field must NOT exist (re-drift guard).
    expect(Object.prototype.hasOwnProperty.call(staff.bonuses, 'spell_save_dc_bonus')).toBe(false);
    // The rest of the row's bonuses stay RAW-correct (full-object drift catch).
    expect(staff.bonuses).toStrictEqual({
      ac_bonus: 2,
      saving_throw_bonus: 2,
      attack_bonus: 2,
      damage_bonus: 2,
      spell_attack_bonus: 2,
    });
  });

  it('robe_of_the_archmagi carries BOTH RAW War Mage halves (+2 spell save DC, +2 spell attack)', () => {
    const robe = rowByIndex('robe_of_the_archmagi');
    // DMG p.194 "War Mage": "Your spell save DC and spell attack bonus each increase by 2."
    expect(typeof robe.bonuses.spell_save_dc_bonus).toBe('number');
    expect(robe.bonuses).toStrictEqual({
      ac_bonus: 'Dexterity modifier (when not wearing armor)',
      spell_attack_bonus: 2,
      spell_save_dc_bonus: 2,
    });
  });

  it('rod_of_the_pact_keeper declares NUMERIC bonuses matching its declared uncommon rarity', () => {
    const rod = rowByIndex('rod_of_the_pact_keeper');
    // DMG p.197: +1/+2/+3 by rarity on BOTH spell attack rolls and Warlock
    // spell save DCs. The row declares rarity "uncommon" → the only honest
    // numeric value is 1 for both fields (non-numeric strings were the defect).
    expect(rod.rarity).toBe('uncommon');
    expect(typeof rod.bonuses.spell_attack_bonus).toBe('number');
    expect(typeof rod.bonuses.spell_save_dc_bonus).toBe('number');
    expect(rod.bonuses).toStrictEqual({
      spell_attack_bonus: 1,
      spell_save_dc_bonus: 1,
    });
  });
});