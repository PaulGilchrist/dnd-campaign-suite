/**
 * Travel lost-service (hex-crawl-travel-rework Phase 2, owner ruling R5) —
 * the PURE math behind the getting-lost lane. No React, no store, no timers:
 * the step seam composes these primitives with the dice lane and the runtime
 * store, and this module never touches either.
 *
 * The ruling: every step rolls a Survival check (the party's HIGHEST Survival
 * modifier) against a terrain DC; a road or river on either hex exempts the
 * roll; a failure drifts the party's ACTUAL position one hex left or right of
 * the INTENDED hex (50/50, seeded), while the BELIEVED position stays on the
 * intended hex until a passing roll re-orients.
 */
import { offsetToAxial, axialToOffset } from '../maps/hexMapUtils.js';
import { abilityModifierFor } from './travelEventPool.js';

/**
 * Owner ruling R5 DC table — read from the terrain of the hex being ENTERED.
 * water is absent ON PURPOSE: on a known watercourse/coast there is nothing to
 * get lost FROM (same spirit as the road/river exemption) — lostDCForTerrain
 * answers null for it and for any unknown id.
 */
export const LOST_DC_BY_TERRAIN = {
  plains: 2,
  desert: 2,
  hills: 2,
  beach: 2,
  forest: 5,
  tundra: 5,
  mountains: 5,
  swamp: 8,
};

/** The lost-check DC for a terrain id, or null when the terrain rolls no check (water/unknown). */
export function lostDCForTerrain(terrainId) {
  const dc = LOST_DC_BY_TERRAIN[terrainId];
  return Number.isFinite(dc) ? dc : null;
}

/**
 * The party's roller for the lost check: the character with the HIGHEST
 * Survival modifier (the app's computed PlayerStats carry every skill's bonus
 * under its ability row — abilityModifierFor reads ability-first-then-skill).
 * Ties break by party order (deterministic, never a coin flip on identity).
 * null when no character carries a finite Survival modifier — the seam then
 * refuses the roll loudly rather than fabricating a +0. An entry without a
 * usable name is loudly skipped (validate-first): the roller identity IS
 * char.name, never a fabricated string.
 */
export function partySurvivalRoller(characters) {
  if (!Array.isArray(characters) || characters.length === 0) return null;
  let best = null;
  for (const char of characters) {
    // Validate-first (no-fallback law): an entry without a usable name cannot
    // roll — the old `char.name || char` fallback fabricated a stringified
    // object into the output. Loud refusal, skip the entry; the seam refuses
    // the roll loudly when no valid roller remains (zero writes).
    if (!char || typeof char.name !== 'string' || char.name.trim() === '') {
      console.error('[travelLostService] partySurvivalRoller skipping a roster entry without a usable name — the roller identity lane requires a non-empty char.name:', char);
      continue;
    }
    const modifier = abilityModifierFor(char.computedStats || char, 'Survival');
    if (!Number.isFinite(modifier)) continue;
    if (!best || modifier > best.modifier) best = { name: char.name, modifier };
  }
  return best;
}

/** The lost check passes on a tie (roll + modifier >= DC — the app-wide save law). */
export function lostCheckPasses(roll, modifier, dc) {
  return Number.isFinite(roll) && Number.isFinite(modifier) && Number.isFinite(dc)
    && roll + modifier >= dc;
}

/**
 * The 50/50 drift coin on an INJECTED rng (the seeded-rng idiom every other
 * travel lane rides — mulberry32 from maps/rng.js — so a campaign state always
 * produces the same drift on every device).
 */
export function coinFlipDirection(rng) {
  return rng() < 0.5 ? 'left' : 'right';
}

// The axial neighbor ring in CLOCKWISE screen order (pointy-top, y down):
// E, SE, SW, W, NW, NE. One step clockwise on screen = a RIGHT turn for a
// party facing the direction of travel; one step counter-clockwise = LEFT.
const RING = [
  { q: 1, r: 0 },   // E
  { q: 0, r: 1 },   // SE
  { q: -1, r: 1 },  // SW
  { q: -1, r: 0 },  // W
  { q: 0, r: -1 },  // NW
  { q: 1, r: -1 },  // NE
];

/**
 * The lateral drift hex: the neighbor of `intended` on the LEFT or RIGHT of
 * the party's direction of travel (`prev` -> `intended`). By construction the
 * answer is never `prev` (behind) and never the straight-ahead continuation —
 * the ring neighbors of the travel vector are the only candidates, so a lost
 * party can never coin-flip straight back onto the hex it came from.
 *
 * @param {{col:number,row:number}} prev the hex the party stepped FROM
 * @param {{col:number,row:number}} intended the hex the party MEANT to enter
 * @param {'left'|'right'} direction the coin's answer
 * @param {number} hexCols
 * @param {number} hexRows
 * @returns {{col:number,row:number}|null} the drift hex, or null when it falls
 *   off the board (the seam nudges to the other side, then refuses loudly if
 *   BOTH sides are invalid — never fabricates a position).
 */
export function lateralDriftHex(prev, intended, direction, hexCols, hexRows) {
  if (!prev || !intended) return null;
  const from = offsetToAxial(prev.col, prev.row);
  const to = offsetToAxial(intended.col, intended.row);
  const travel = { q: to.q - from.q, r: to.r - from.r };
  const travelIdx = RING.findIndex(d => d.q === travel.q && d.r === travel.r);
  if (travelIdx === -1) return null; // not an adjacent step — no travel axis to drift against
  const step = direction === 'right' ? 1 : -1;
  const lateral = RING[(travelIdx + step + RING.length) % RING.length];
  const drift = axialToOffset(to.q + lateral.q, to.r + lateral.r);
  if (drift.col < 0 || drift.col >= hexCols || drift.row < 0 || drift.row >= hexRows) return null;
  return drift;
}
