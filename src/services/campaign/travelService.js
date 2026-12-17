import { hexKey, offsetDistance, offsetNeighbors } from '../maps/hexMapUtils.js';
import { DEFAULT_TERRAIN } from '../../config/outdoorConfig.js';

export const TERRAIN_MOVE_COST = {
  plains: 0.75,
  hills: 1,
  forest: 1,
  swamp: 1.5,
  mountains: 2,
  desert: 1,
  tundra: 1.5,
  beach: 1,
  water: 4,
};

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

export function getHexTravelTime(terrainType, paceId, horseback = false) {
  const pace = TRAVEL_PACES.find(p => p.id === paceId);
  if (!pace) return null;
  const cost = TERRAIN_MOVE_COST[terrainType];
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

export function getHexMoveCostWithRoad(terrainType, col, row, roads) {
    const base = TERRAIN_MOVE_COST[terrainType];
    // nullish guard (fixpass#444): undefined miss = unknown terrain, refuse
    if (base == null) return null;
    if (!isHexOnRoad(col, row, roads)) return base;
    return Math.max(1, base - 0.5);
}

export function getDailyHexBudget(paceId) {
  const pace = TRAVEL_PACES.find(p => p.id === paceId);
  if (!pace) return null;
  return Math.floor(pace.hexesPerHour * MAX_TRAVEL_HOURS_PER_DAY);
}

function findLowestFScoreIndex(openSet) {
  let lowestIdx = 0;
  for (let i = 1; i < openSet.length; i++) {
    if (openSet[i].f < openSet[lowestIdx].f) lowestIdx = i;
  }
  return lowestIdx;
}

function reconstructPath(current) {
  const path = [];
  let node = current;
  while (node) {
    path.unshift({ col: node.col, row: node.row });
    node = node.parent;
  }
  return path;
}

function isHexInBounds(col, row, hexCols, hexRows) {
  return col >= 0 && col < hexCols && row >= 0 && row < hexRows;
}

// A* heuristic scale — the GLOBAL MINIMUM traversable-edge cost, derived from
// the cost model above, never assumed: off-road edges cost TERRAIN_MOVE_COST
// (table min: plains 0.75; unmapped hexes resolve to DEFAULT_TERRAIN 'plains',
// also 0.75), and on-road edges cost Math.max(1, base - 0.5) — the floor-1
// quirk means roads can NEVER undercut the off-road floor. So no edge can
// cost less than 0.75 and charging MIN_HEX_MOVE_COST per remaining hex step
// keeps the offsetDistance heuristic ADMISSIBLE (never overestimates the true
// remaining cost), which is what makes A*'s goal-pop optimal. A flat 1.0/step
// OVERestimated the 0.75 plains edges and let A* pop a costlier roaded
// straight over a cheaper plains detour (bug #83, run2#3378).
const MIN_HEX_MOVE_COST = Math.min(...Object.values(TERRAIN_MOVE_COST));

function relaxNeighbor(current, nb, to, open, tentativeG) {
  const nk = hexKey(nb.col, nb.row);
  const f = tentativeG + offsetDistance(nb, to) * MIN_HEX_MOVE_COST;
  if (open.keys.has(nk)) {
    const existing = open.set.find(n => n.col === nb.col && n.row === nb.row);
    if (tentativeG < existing.g) {
      existing.g = tentativeG;
      existing.f = f;
      existing.parent = current;
    }
    return;
  }

  open.set.push({
    col: nb.col, row: nb.row,
    g: tentativeG,
    f,
    parent: current,
  });
  open.keys.add(nk);
}

function neighborMoveCost(nk, nb, terrain, roads) {
  const terrainType = terrain[nk] || DEFAULT_TERRAIN;
  if (roads) return getHexMoveCostWithRoad(terrainType, nb.col, nb.row, roads);
  return TERRAIN_MOVE_COST[terrainType];
}

// A* over OFFSET (col, row) addresses — the stored/travel-lane coordinate
// space. Neighbors and distance ride the offset↔axial conversion wrappers, so
// the lattice math is the tested axial math underneath.
export function calculatePath(from, to, grid) {
  if (!from || !to) return [];
  if (from.col === to.col && from.row === to.row) return [];

  const { hexCols, hexRows, terrain, roads } = grid;
  const openSet = [{ col: from.col, row: from.row, g: 0, f: offsetDistance(from, to) * MIN_HEX_MOVE_COST, parent: null }];
  const closedKeys = new Set();
  const openKeys = new Set();
  openKeys.add(hexKey(from.col, from.row));
  const open = { set: openSet, keys: openKeys };

  while (openSet.length > 0) {
    const current = openSet.splice(findLowestFScoreIndex(openSet), 1)[0];
    const ck = hexKey(current.col, current.row);
    openKeys.delete(ck);

    if (current.col === to.col && current.row === to.row) {
      return reconstructPath(current);
    }

    closedKeys.add(ck);

    for (const nb of offsetNeighbors(current.col, current.row)) {
      const nk = hexKey(nb.col, nb.row);
      if (closedKeys.has(nk) || !isHexInBounds(nb.col, nb.row, hexCols, hexRows)) continue;
      // nullish guard (fixpass#444): unknown terrain is impassable, never NaN
      if (TERRAIN_MOVE_COST[terrain[nk] || DEFAULT_TERRAIN] == null) continue;
      relaxNeighbor(current, nb, to, open, current.g + neighborMoveCost(nk, nb, terrain, roads));
    }
  }

  return [];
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
