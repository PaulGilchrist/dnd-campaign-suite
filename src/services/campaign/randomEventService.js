export const EVENT_FREQUENCIES = {
  none: { label: 'None', chance: 0 },
  sparse: { label: 'Sparse', chance: 0.05 },
  normal: { label: 'Normal', chance: 0.12 },
  frequent: { label: 'Frequent', chance: 0.25 },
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
// `routeArchetype` (travel-route-choices plan §4): the COMMITTED route's
// archetype biases the roll exactly like terrain/weather — its eventChanceBias
// rides the SAME breakdown as a `routeMod` field so the TravelPanel Events row
// attributes it honestly (owner law: the roll and the display share ONE
// formula). Absent archetype = no route mod (a journeyChoices-off trip and a
// visitor-read trip roll exactly as before).
// `eventModShift` (travel-events-expansion plan §1): a journey challenge's
// aftermath shifts the chance for the next N hexes (the validated numeric leg
// of the travel-eventModShift key, 0 when no live shift) — the SAME breakdown
// rides it as a `modShift` field, attributed like every other leg.
export function eventChanceBreakdown(terrainType, weather, frequencyKey, routeArchetype = null, eventModShift = 0) {
  const freq = EVENT_FREQUENCIES[frequencyKey];
  const base = freq ? freq.chance : 0;
  const modShift = Number.isFinite(eventModShift) ? eventModShift : 0;
  if (!base) return { base: 0, terrainMod: 0, weatherMod: 0, routeMod: 0, modShift: 0, total: 0 };

  const terrainMod = TERRAIN_EVENT_MODS[terrainType] || 0;
  const weatherMod = (weather?.encounterMod || 0) / 100;
  const routeMod = Number.isFinite(routeArchetype?.eventChanceBias) ? routeArchetype.eventChanceBias : 0;
  return {
    base, terrainMod, weatherMod, routeMod, modShift,
    total: base + terrainMod + weatherMod + routeMod + modShift,
  };
}

export function effectiveEventChance(terrainType, weather, frequencyKey, routeArchetype = null, eventModShift = 0) {
  return eventChanceBreakdown(terrainType, weather, frequencyKey, routeArchetype, eventModShift).total;
}

export function shouldTriggerEvent(terrainType, weather, frequencyKey, routeArchetype = null, eventModShift = 0) {
  const freq = EVENT_FREQUENCIES[frequencyKey];
  if (!freq || freq.chance === 0) return false;

  return Math.random() < effectiveEventChance(terrainType, weather, frequencyKey, routeArchetype, eventModShift);
}

// The event CONTENT moved to /data/travel-events.json +
// /data/travel-challenges.json (travel-events-expansion plan §2 — the JSON
// data files are the one canonical content authority), and the pick itself
// lives in src/services/campaign/travelEventPool.js (terrain filter +
// archetype weight bias + the per-campaign dedupe ledger + the re-skin pass +
// challenge expansion). This service keeps the ROLL math only: frequencies,
// the shared breakdown, and the trigger — so the display and the roll can
// never diverge.
