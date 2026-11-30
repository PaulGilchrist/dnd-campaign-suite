/**
 * LANE GZ (GX4=C owner ruling 2026-11-30) — truesight / see-invisibility
 * predicate LEAF (zero imports, mirroring the durationLadder lane-C law:
 * UI-adjacent formatters share the single source without dragging the
 * engine graph — or a mocked barrel — into component lanes).
 *
 * True Seeing ("the creature has truesight … out to a range of 120 feet",
 * 5e/2024 spells.json) SUBSUMES the See Invisibility benefit per the
 * written text, so every verified see-invisible consumer (charSummaryCalc
 * seeInvisibilityActive, CharSheet.conditionEffects flags,
 * handlePlayerSaveDamage) accepts the 'true_seeing' activeBuffs effect too.
 * Single source of truth: lanes import these helpers, never re-spell the
 * effect pair.
 */

export function buffGrantsSeeInvisible(buff) {
  return !!buff && (buff.effect === 'see_invisibility' || buff.effect === 'true_seeing');
}

export function hasSeeInvisibleBuff(buffs) {
  return Array.isArray(buffs) && buffs.some(buffGrantsSeeInvisible);
}

// Display-wording discriminator: a truesight holder reads "Truesight" on the
// Senses line; a plain See Invisibility holder keeps the existing label.
export function hasTrueSeeingBuff(buffs) {
  return Array.isArray(buffs) && buffs.some(b => b && b.effect === 'true_seeing');
}
