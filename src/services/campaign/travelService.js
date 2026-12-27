// Terrain move-cost table (owner ruling 2026-12-27, hex-crawl-travel-rework
// R2): the difficulty scale STARTS at 1.0 (plains) and increments upward —
// the old 0.75 plains floor is gone, and the road is the flat floor (see
// ROAD_MOVE_COST). Hours per hex at a pace = TRAVEL_PACES.hoursPerHex × cost.
export const TERRAIN_MOVE_COST = {
  plains: 1,
  hills: 1.25,
  forest: 1.25,
  desert: 1.25,
  beach: 1.25,
  swamp: 1.75,
  tundra: 1.75,
  mountains: 3,
  water: 4,
};

// Road cost (owner ruling R2): a road is a flat cleared, leveled way — 1.0
// EVERYWHERE, whatever terrain it crosses (a road through hills is still a
// road). A road over water is a bridge and costs the same flat 1.0. The old
// terrain-relative discount (max(1, base − 0.5)) is deleted: with the scale
// starting at 1.0 the road IS the floor, so there is nothing left to discount.
export const ROAD_MOVE_COST = 1;

// Boat cost (owner ruling R4): with the party aboard a vessel, water is a
// cleared lane like a road — 1.0 per hex. Without one, water stays 4.0
// (wading/swimming). Mirrors the horseback toggle's shape: a `travel-boat`
// change-data key read by the cost seam, never a stored map field.
export const BOAT_WATER_MOVE_COST = 1;

// Pace rows carry ONLY the fields the app actually applies: per-hex time and
// the daily hex budget derived from it (bug-travel-pace-odds-fields-inert:
// encounterMod/perception/stealthAdvantage had zero consumers — the event roll
// reads terrain + weather + frequency only — so the old tooltips advertised
// stealth/perception mechanics nothing applied). If a future lane consumes
// those mechanics, re-add the fields WITH the consumer, never without.
export const TRAVEL_PACES = [
  {
    id: 'slow',
    name: 'Slow',
    hexesPerHour: 1 / 3,
    hoursPerHex: 3,
    description: 'Cautious movement — slowest travel, smallest daily hex budget',
  },
  {
    id: 'normal',
    name: 'Normal',
    hexesPerHour: 1 / 2,
    hoursPerHex: 2,
    description: 'Standard adventuring pace',
  },
  {
    id: 'fast',
    name: 'Fast',
    hexesPerHour: 2 / 3,
    hoursPerHex: 1.5,
    description: 'Rapid travel — fastest movement, largest daily hex budget',
  },
];

export const MAX_TRAVEL_HOURS_PER_DAY = 8;
export const HORSEBACK_SPEED_MULTIPLIER = 2;
export const EXHAUSTION_SPEED_MULTIPLIER = 5 / 6;
export const EXHAUSTION_LEVELS = 6;

export function applyExhaustionSpeedPenaltyToBudget(baseBudget, exhaustionStacks) {
  if (exhaustionStacks <= 0) return baseBudget;
  return Math.floor(Math.pow(EXHAUSTION_SPEED_MULTIPLIER, exhaustionStacks) * baseBudget);
}

export function getHexTravelTime(terrainType, paceId, horseback = false, boat = false) {
  const pace = TRAVEL_PACES.find(p => p.id === paceId);
  if (!pace) return null;
  // Boat rides the cost seam like getHexMoveCost does (R4): aboard a vessel,
  // water is a cleared lane. Roads are NOT consulted here — this display/ETA
  // helper has always read raw terrain cost, and the step budget lane owns the
  // road/boat economics (getHexMoveCost).
  const cost = boat && terrainType === 'water' ? BOAT_WATER_MOVE_COST : TERRAIN_MOVE_COST[terrainType];
  // NULLISH test (fixpass#444): an unknown terrain id misses the table as
  // UNDEFINED, so the old `=== null` guard was DEAD and multiplied the miss
  // into a NaN ETA. Refuse; never fabricate a cost.
  if (cost == null) return null;
  const time = pace.hoursPerHex * cost;
  return horseback ? time / HORSEBACK_SPEED_MULTIPLIER : time;
}

function isHexOnRoad(col, row, roads) {
    if (!roads || roads.length === 0) return false;
    const key = `${col},${row}`;
    return roads.some(road => road.hexes && road.hexes.includes(key));
}

// The ONE move-cost seam (budget units). Road/bridge first — flat ROAD_MOVE_COST
// whatever the terrain (a road over water is a bridge, R2); then the boat water
// reduction (R4); then the raw terrain table.
export function getHexMoveCost(terrainType, col, row, roads, boat = false) {
    if (isHexOnRoad(col, row, roads)) return ROAD_MOVE_COST;
    const cost = boat && terrainType === 'water' ? BOAT_WATER_MOVE_COST : TERRAIN_MOVE_COST[terrainType];
    // nullish guard (fixpass#444): undefined miss = unknown terrain, refuse.
    if (cost == null) return null;
    return cost;
}

export function getDailyHexBudget(paceId) {
  const pace = TRAVEL_PACES.find(p => p.id === paceId);
  if (!pace) return null;
  return Math.floor(pace.hexesPerHour * MAX_TRAVEL_HOURS_PER_DAY);
}

export function formatTravelTime(hours) {
  if (hours < 1) {
    const mins = Math.round(hours * 60);
    return `${mins} min`;
  }
  const h = Math.floor(hours);
  const m = Math.round((hours - h) * 60);
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

// Move-cost display copy (hex-crawl-travel-rework R11/R12) — the sibling of
// formatTravelTime: the step-cost badges and the panel's hover step preview
// show the SAME budget-unit number in the SAME form (trim trailing zeros:
// "1.25" stays, "3.00" reads 3). Non-finite reads as an honest question
// mark, never a fabricated figure (no-fallback law).
export function formatMoveCost(cost) {
  if (!Number.isFinite(cost)) return '?';
  return String(Math.round(cost * 100) / 100);
}
