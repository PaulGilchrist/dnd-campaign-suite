/**
 * Placed-encounters service (hex-crawl-travel-rework Phase 3, owner ruling
 * R7) — the PURE math behind placed encounters. No React, no store, no
 * timers: the travel roll lane composes this with the dice lane and the map
 * document's `placedEncounters` field, and this module never touches either.
 *
 * The ruling: a saved encounter can be placed on an outdoor-map hex; while a
 * placed encounter is IN RANGE of the hex being entered its proximity chance
 * REPLACES the random pressure roll for that hex (never additive), the
 * pressure counter is frozen that hex, and firing it resets the counter.
 * Proximity falloff, radius 2: exact hex 4/4, adjacent 3/4, two hexes away
 * 2/4, beyond → 0. Overlapping radii: the HIGHEST single chance wins — no
 * stacking. One-shot by default (consumed on fire); the GM's `repeat` toggle
 * keeps an ambush zone alive.
 *
 * The map-doc field shape: `placedEncounters: [{ id, encounterId, col, row,
 * repeat, consumed? }]` — `consumed` rides one-shot entries only (a repeat
 * entry is never consumed; an absent/false face reads as unconsumed).
 */
import { offsetDistance } from '../maps/hexMapUtils.js';

/** The falloff table: hex-distance → the numerator of a FOURTHS chance. */
const FALLOFF_NUMERATOR_BY_DISTANCE = { 0: 4, 1: 3, 2: 2 };

/** The falloff numerator for a hex distance, or null beyond the radius. */
export function placedEncounterNumerator(distance) {
  const n = FALLOFF_NUMERATOR_BY_DISTANCE[distance];
  return Number.isFinite(n) ? n : null;
}

/** The proximity chance (0..1) a placed entry offers at a hex, or null when out of radius. */
export function placedEncounterChanceAt(entry, hex) {
  if (!entry || !hex) return null;
  if (!Number.isInteger(entry.col) || !Number.isInteger(entry.row)) return null;
  if (!Number.isInteger(hex.col) || !Number.isInteger(hex.row)) return null;
  // A consumed one-shot no longer guards anything (the repeat toggle is the
  // only thing that keeps a fired encounter alive).
  if (entry.consumed && !entry.repeat) return null;
  const numerator = placedEncounterNumerator(offsetDistance(entry, hex));
  if (numerator === null) return null;
  return numerator / 4;
}

/**
 * The consumed marks applied: the map document carries the GM-authored
 * placements; the ONE-SHOT consume lives in a change-data key (all-tabs lane —
 * a visitor step that fires a placement must be able to mark it consumed
 * without widening the GM-only map-doc guard). Pure: returns a fresh array
 * with `consumed` stamped on every id in the consumed set.
 */
export function withConsumedMarks(placed, consumedIds) {
  if (!Array.isArray(placed)) return [];
  const ids = Array.isArray(consumedIds) ? consumedIds : [];
  return placed.map((entry) => (ids.includes(entry.id) ? { ...entry, consumed: true } : entry));
}

/**
 * Every placed entry in range of a hex, highest chance first (the fire lane
 * picks [0]; the HIGHEST single chance wins — no stacking, owner ruling R7).
 * Empty array = nothing placed guards this hex (the random roll stands).
 */
export function placedEncountersInRadius(placed, hex) {
  if (!Array.isArray(placed) || !hex) return [];
  const hits = [];
  for (const entry of placed) {
    const chance = placedEncounterChanceAt(entry, hex);
    if (chance !== null) hits.push({ entry, chance });
  }
  hits.sort((a, b) => b.chance - a.chance);
  return hits;
}

/** True when any placed entry guards a hex (the pressure-counter freeze gate). */
export function placedEncounterGuardsHex(placed, hex) {
  if (!Array.isArray(placed) || !hex) return false;
  return placed.some((entry) => placedEncounterChanceAt(entry, hex) !== null);
}

/**
 * The placed encounter's dice: a FOURTHS chance rolls a d4 and hits on
 * 1..numerator (4/4 always hits — the exact hex is certain). Returns the
 * hit boolean; the caller owns the rng lane (injected, never Math.random
 * inside this module — the repo RNG law).
 */
export function placedEncounterRollFires(chance, rollD4) {
  if (!Number.isFinite(chance) || !Number.isFinite(rollD4)) return false;
  const numerator = Math.round(chance * 4);
  return rollD4 <= numerator;
}

/**
 * The one-shot consume: fire marks the entry consumed UNLESS its repeat flag
 * keeps the zone alive. Pure (a fresh array — the map-doc lane owns the
 * write). An entry absent from the list (already gone) returns the list
 * untouched — firing twice never fabricates a second consume.
 */
export function consumePlacedEncounter(placed, entryId) {
  if (!Array.isArray(placed)) return placed;
  return placed.map((entry) => (
    entry && entry.id === entryId && !entry.repeat ? { ...entry, consumed: true } : entry
  ));
}
