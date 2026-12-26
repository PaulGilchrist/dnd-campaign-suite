// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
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
 *
 * #997 EXTENSION (2026-12-21, Class C family extension of #994's follow-on 2):
 * the #994 cast-lane hook (resolveSpellBonusModifiers → computeSpellStats in
 * spellCastService/execution/index.js) made ALL SEVEN magic-item rows carrying
 * spell_attack_bonus / spell_save_dc_bonus live grants — this pin is now the
 * regression backstop for live behavior, and it previously covered only 3 of
 * the 7 rows. The extension pins the other 4 in the SAME idiom (disk-read,
 * exact values, book-cited; #994's RAW verification, DMG p.203/204/207):
 *  4. staff_of_the_magi (+2 spell attack; also +2 attack/damage) — DMG p.203.
 *  5. staff_of_the_woodlands (+2 spell attack; also +2 attack/damage).
 *  6. talisman_of_pure_good (+2 spell attack, its only passive bonus).
 *  7. talisman_of_ultimate_evil (+2 spell attack, its only passive bonus).
 * None of the 4 carries spell_save_dc_bonus — RAW grants no save-DC bonus on
 * any of them (their spell tables cast "using YOUR spell save DC"), and each
 * row's bonuses object is pinned EXACTLY, absence included.
 * ONE ANOMALY QUARANTINED, NOT PINNED: staff_of_the_magi's bonuses.ac_bonus: 2
 * contradicts BOTH the book (DMG p.203 grants no AC bonus — re-confirmed vs
 * the 2014 SRD and 2024 texts this pass) AND the row's own transcribed
 * description — a suspected Class-B data defect filed as a follow-on; the
 * field is deliberately excluded from the pin (never launder a suspected
 * defect into a green test).
 * RESOLVED (fixpass #999, 2026-12-21 — #997 follow-on 1 landed): the quarantined staff_of_the_magi bonuses.ac_bonus field was DELETED from the catalog (markers-only, cold disk) and its ABSENCE is now pinned at the pin site below (the ABSENCE GUARD note) — the quarantine is closed.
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
    // ABSENCE GUARD (fixpass #1005, 2026-12-21 — ledger #33 ac_bonus adjudication):
    // the deleted bonuses.ac_bonus: 'Dexterity modifier (when not wearing armor)'
    // contradicted the book — DMG p.194 grants "base Armor Class is 15 plus your
    // Dexterity modifier" (a base-AC FORMULA, not an additive bonus field). The
    // field was DELETED from the catalog (markers-only, cold disk); the audit now
    // pins its ABSENCE (same idiom as #999's staff_of_the_magi guard).
    expect(Object.prototype.hasOwnProperty.call(robe.bonuses, 'ac_bonus')).toBe(false);
    expect(robe.bonuses).toStrictEqual({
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

// #997 EXTENSION (2026-12-21): the #994 cast-lane hook made ALL SEVEN rows
// carrying spell_attack_bonus / spell_save_dc_bonus live grants; the #19 wave
// above pinned 3. These 4 rows were RAW-verified correct by #994 (DMG
// p.203/204/207) and are pinned here in the SAME idiom — disk-read, exact
// values, book-cited — completing the backstop for all 7 rows.
describe('#997 EXTENSION — the other 4 RAW-bonus rows (live via the #994 cast-lane hook)', () => {
  it('staff_of_the_magi carries the RAW +2 spell attack bonus and NO spell save DC field', () => {
    const magi = rowByIndex('staff_of_the_magi');
    // DMG p.203: "...grants a +2 bonus to attack rolls and damage rolls made
    // with it. While you hold it, you gain a +2 bonus to spell attack rolls."
    // (#994 RAW verification; independently re-confirmed this pass against the
    // 2014 SRD and 2024 texts. The row's own transcribed description carries
    // the same two clauses and NO AC text.)
    expect(magi.bonuses.spell_attack_bonus).toBe(2);
    expect(magi.bonuses.attack_bonus).toBe(2);
    expect(magi.bonuses.damage_bonus).toBe(2);
    // RAW grants no spell save DC bonus — the field must NOT exist (re-drift guard).
    expect(Object.prototype.hasOwnProperty.call(magi.bonuses, 'spell_save_dc_bonus')).toBe(false);
    // ABSENCE GUARD (fixpass #999, 2026-12-21 — #997 follow-on 1 landed):
    // the quarantined bonuses.ac_bonus: 2 contradicted BOTH the book (DMG
    // p.203 — SRD 5.1 AND SRD 5.2.1 grant NO AC bonus; re-verified this pass
    // against both texts) AND this row's own transcribed description (zero AC
    // text), so the field was DELETED from the catalog (markers-only, cold
    // disk). #997's quarantine documented this intent — "do not pin a wrong
    // value" — and with the wrong value gone, the audit now pins the ABSENCE.
    // The exact-object pin below keeps #997's bytes unchanged (its
    // delete-on-copy is now a no-op; toStrictEqual still pins the full object).
    expect(Object.prototype.hasOwnProperty.call(magi.bonuses, 'ac_bonus')).toBe(false);
    const pinnedBonuses = { ...magi.bonuses };
    delete pinnedBonuses.ac_bonus;
    expect(pinnedBonuses).toStrictEqual({
      attack_bonus: 2,
      damage_bonus: 2,
      spell_attack_bonus: 2,
    });
  });

  it('staff_of_the_woodlands carries the RAW +2 spell attack bonus and NOTHING else', () => {
    const woodlands = rowByIndex('staff_of_the_woodlands');
    // DMG p.207: "...grants a +2 bonus to attack rolls and damage rolls made
    // with it. While holding it, you have a +2 bonus to spell attack rolls."
    // (the row's own transcribed description carries both clauses; no AC, no
    // save-DC, no spell-save-DC bonus.)
    expect(woodlands.bonuses.spell_attack_bonus).toBe(2);
    // RAW grants no spell save DC bonus — the field must NOT exist (re-drift guard).
    expect(Object.prototype.hasOwnProperty.call(woodlands.bonuses, 'spell_save_dc_bonus')).toBe(false);
    expect(woodlands.bonuses).toStrictEqual({
      attack_bonus: 2,
      damage_bonus: 2,
      spell_attack_bonus: 2,
    });
  });

  it('talisman_of_pure_good carries the RAW +2 spell attack bonus and NOTHING else', () => {
    const talisman = rowByIndex('talisman_of_pure_good');
    // DMG "Holy Symbol" (per #994 RAW verification): "You gain a +2 bonus to
    // spell attack rolls while you wear or hold it." — the item's ONLY passive
    // bonus (the row's own transcribed description carries the same clause).
    expect(talisman.bonuses.spell_attack_bonus).toBe(2);
    // RAW grants no spell save DC bonus — the field must NOT exist (re-drift guard).
    expect(Object.prototype.hasOwnProperty.call(talisman.bonuses, 'spell_save_dc_bonus')).toBe(false);
    expect(talisman.bonuses).toStrictEqual({
      spell_attack_bonus: 2,
    });
  });

  it('talisman_of_ultimate_evil carries the RAW +2 spell attack bonus and NOTHING else', () => {
    const talisman = rowByIndex('talisman_of_ultimate_evil');
    // DMG "Holy Symbol" (per #994 RAW verification): "You gain a +2 bonus to
    // spell attack rolls while you wear or hold it." — the item's ONLY passive
    // bonus (the row's own transcribed description carries the same clause).
    expect(talisman.bonuses.spell_attack_bonus).toBe(2);
    // RAW grants no spell save DC bonus — the field must NOT exist (re-drift guard).
    expect(Object.prototype.hasOwnProperty.call(talisman.bonuses, 'spell_save_dc_bonus')).toBe(false);
    expect(talisman.bonuses).toStrictEqual({
      spell_attack_bonus: 2,
    });
  });
});