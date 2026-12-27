import { pressureDieSize, pressureBaseChance } from './travelPressureService.js';

// R6 (hex-crawl-travel-rework, owner ruling 2026-12-27): the frequency table
// carries LABELS ONLY — the old `chance` bytes are GONE with the old model
// (the frequency picks the DIE and the pressure counter climbs it one face per
// quiet hex; the roll and the display read the pressure leg exclusively —
// display-and-roll-never-diverge). The dead `chance` field was swept at birth
// (no-legacy law: no dual readers of a retired number).
export const EVENT_FREQUENCIES = {
  none: { label: 'None' },
  sparse: { label: 'Sparse' },
  normal: { label: 'Normal' },
  frequent: { label: 'Frequent' },
};

// Per-terrain encounter modifiers, hoisted from shouldTriggerEvent's body so
// the roll AND the TravelPanel readout share ONE formula (bug
// bug-event-chance-label-ignores-mods: the panel printed the raw frequency
// table while the live roll added terrain + weather mods).
const TERRAIN_EVENT_MODS = {
  plains: 0, forest: 0.05, hills: 0.02, mountains: 0.05,
  swamp: 0.08, desert: 0.03, tundra: 0.03, beach: 0,
};

// The single source of truth for the per-hex event chance. Breakdown fields
// let the display attribute the total ( "+10 rain" ), roll reads .total.
// Invalid/zero frequency returns an all-zero breakdown — no roll, no mods.
// Non-numeric encounterMod keeps the original NaN-poisoning semantics (the
// roll fail-closes; the display detects it and falls back to the base label).
// `mods` (options object — the max-params law): the roll's attribution legs,
// each undefined-safe to its own zero —
//  - `routeArchetype` (travel-route-choices plan §4): the COMMITTED route's
//    archetype biases the roll exactly like terrain/weather — its eventChanceBias
//    rides the SAME breakdown as a `routeMod` field so the TravelPanel Events
//    row attributes it honestly (owner law: the roll and the display share ONE
//    formula). Absent archetype = no route mod.
//  - `eventModShift` (travel-events-expansion plan §1): a journey challenge's
//    aftermath shifts the chance for the next N hexes — the validated numeric
//    leg rides it as a `modShift` field, attributed like every other leg.
//  - `pressureQuietHexes` (R6, hex-crawl-travel-rework): the quiet-hex counter
//    the pressure leg climbs from — (quiet+1)/dieSize, capped at certainty. The
//    frequency's DIE replaces the old table chance as the base leg (`pressure`);
//    terrain/weather/route/modShift stay ADDITIVE on top, and the total clamps
//    to [0, 1] (owner ruling R6). A null die (frequency `none`) answers the
//    all-zero breakdown — no roll, no fabricated face.
export function eventChanceBreakdown(terrainType, weather, frequencyKey, mods = {}) {
  const { routeArchetype = null, eventModShift = 0, pressureQuietHexes = 0 } = mods;
  const die = pressureDieSize(frequencyKey);
  const pressure = pressureBaseChance(pressureQuietHexes, frequencyKey);
  const shift = Number.isFinite(eventModShift) ? eventModShift : 0;
  if (!die) return { pressure: 0, terrainMod: 0, weatherMod: 0, routeMod: 0, modShift: 0, total: 0 };

  const terrainMod = TERRAIN_EVENT_MODS[terrainType] || 0;
  const weatherMod = (weather?.encounterMod || 0) / 100;
  const routeMod = Number.isFinite(routeArchetype?.eventChanceBias) ? routeArchetype.eventChanceBias : 0;
  const total = pressure + terrainMod + weatherMod + routeMod + shift;
  return {
    pressure, terrainMod, weatherMod, routeMod, modShift: shift,
    total: Math.min(1, Math.max(0, total)),
  };
}

export function effectiveEventChance(terrainType, weather, frequencyKey, mods = {}) {
  return eventChanceBreakdown(terrainType, weather, frequencyKey, mods).total;
}

export function shouldTriggerEvent(terrainType, weather, frequencyKey, mods = {}) {
  // R6: the frequency rides no die (`none`) rolls NOTHING — the old table-chance
  // gate is gone with the table chance.
  if (pressureDieSize(frequencyKey) === null) return false;

  return Math.random() < effectiveEventChance(terrainType, weather, frequencyKey, mods);
}

// The event CONTENT moved to /data/travel-events.json +
// /data/travel-challenges.json (travel-events-expansion plan §2 — the JSON
// data files are the one canonical content authority), and the pick itself
// lives in src/services/campaign/travelEventPool.js (terrain filter +
// archetype weight bias + the per-campaign dedupe ledger + the re-skin pass +
// challenge expansion). This service keeps the ROLL math only: frequencies,
// the shared breakdown, and the trigger — so the display and the roll can
// never diverge.
