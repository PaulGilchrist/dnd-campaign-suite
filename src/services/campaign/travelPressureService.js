/**
 * Travel pressure-service (hex-crawl-travel-rework Phase 3, owner ruling R6)
 * — the PURE math behind the escalating encounter pressure. No React, no
 * store, no timers: the roll lane composes this with the terrain/weather/
 * route modifiers and the runtime counter key.
 *
 * The ruling (real dice only — the owner rejects d5/d7-style math): the
 * frequency setting picks the DIE (none = no rolls, sparse = d8, normal = d6,
 * frequent = d4); the chance climbs ONE FACE per quiet hex — 1-in-N, 2-in-N,
 * … up to certain — and resets to the first face on an encounter or a camp.
 * Pace sets how fast the climb runs: fast +2 faces/hex, normal +1, slow +0
 * (a slow march holds the opening face; the GM's Provoke Event is the
 * tension valve). Terrain/weather/route mods ride ADDITIVE on top in the
 * shared breakdown (the display-and-roll-never-diverge law) — this module
 * owns only the pressure leg.
 */

/** The die each frequency rides; `none` rides no die at all (chance 0, counter frozen). */
const PRESSURE_DIE_BY_FREQUENCY = {
  none: null,
  sparse: 8,
  normal: 6,
  frequent: 4,
};

/** The die size for a frequency key, or null when the frequency rolls nothing. */
export function pressureDieSize(frequencyKey) {
  const die = PRESSURE_DIE_BY_FREQUENCY[frequencyKey];
  return Number.isFinite(die) ? die : null;
}

/**
 * The pressure leg's current FACE numerator (real-dice display form):
 * quietHexes + 1, capped at the die — the integer twin of pressureBaseChance's
 * (quiet+1)/die, so the display face and the rolled leg can never name
 * different faces (display-and-roll-never-diverge; the TravelPanel Events row
 * reads this for its climbing base label — bug-travel-events-row-pressure-leg-
 * never-rises). A null die (frequency `none` or an unknown key) answers 0 —
 * no roll, never a fabricated face.
 */
export function pressureFaceCount(quietHexes, frequencyKey) {
  const die = pressureDieSize(frequencyKey);
  if (!die) return 0;
  const quiet = Number.isFinite(quietHexes) && quietHexes > 0 ? Math.floor(quietHexes) : 0;
  return Math.min(die, quiet + 1);
}

/**
 * The pressure leg's chance: (quietHexes + 1) / dieSize, capped at 1 (the
 * climb reaches certainty on the die's last face and the next quiet hex
 * holds there until an encounter resets it). A null die (frequency `none` or
 * an unknown key) answers 0 — no roll, never a fabricated face.
 */
export function pressureBaseChance(quietHexes, frequencyKey) {
  const die = pressureDieSize(frequencyKey);
  if (!die) return 0;
  return Math.min(1, pressureFaceCount(quietHexes, frequencyKey) / die);
}

/**
 * How fast the counter climbs per quiet hex at a pace: fast burns two faces
 * per hex, normal one, slow none (the cautious march holds the opening face —
 * the trade-off is rations and days, per the owner's pace brief). Unknown
 * paces answer 0 (the pace table is the truth; an unknown id rolls no climb).
 */
export function paceCounterRate(paceId) {
  if (paceId === 'fast') return 2;
  if (paceId === 'normal') return 1;
  if (paceId === 'slow') return 0;
  return 0;
}

/**
 * The counter advance for one quiet hex at a pace (the seam calls this only
 * when the hex's roll produced NO encounter and no placed encounter replaced
 * the roll). The counter never goes negative and never exceeds the die size
 * minus one (the certainty face is the counter's ceiling — beyond it the
 * chance would exceed 1 and the cap would hide the climb).
 */
export function advancePressureCounter(counter, paceId, frequencyKey) {
  const die = pressureDieSize(frequencyKey);
  if (!die) return 0;
  const current = Number.isFinite(counter) && counter > 0 ? Math.floor(counter) : 0;
  const ceiling = die - 1;
  return Math.min(ceiling, current + paceCounterRate(paceId));
}

/** The reset value after an encounter or a camp: the opening face. */
export function resetPressureCounter() {
  return 0;
}
