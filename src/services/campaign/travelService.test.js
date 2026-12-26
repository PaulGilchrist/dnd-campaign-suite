// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-17
import { describe, it, expect } from 'vitest';
import {
  TERRAIN_MOVE_COST,
  TRAVEL_PACES,
  MAX_TRAVEL_HOURS_PER_DAY,
  HORSEBACK_SPEED_MULTIPLIER,
  EXHAUSTION_SPEED_MULTIPLIER,
  EXHAUSTION_LEVELS,
  applyExhaustionSpeedPenaltyToBudget,
  getHexTravelTime,
  getHexMoveCostWithRoad,
  getDailyHexBudget,
  calculatePath,
  formatTravelTime,
} from './travelService.js';

// Pure overland-travel math lane: no fetch, no runtime store, NO TIMERS —
// travelService computes nothing on wall-clock time (turn-based mandate).
// The useTravelManagement lanes fully MOCK this module, so real-pace/budget
// bytes are pinned here (TravelPanel.pace-tooltips and useMapLoader.travelState
// add integration pins only). Weather tables and per-map weather generation
// belong to weatherService.test.js, never here.
//
// DEAD-EXPORT SWEEP (2026-11-28, ledger #2011/#2007): getTotalTravelTime and
// getHexMoveCost had ZERO callers repo-wide (source and tests) and were
// DELETED — getTotalTravelTime carried the RATE-CONTRADIATION (cost/3 "hours
// at normal pace" vs the pace table's hoursPerHex 2 x cost), so the
// contradiction dies with the dead export instead of being repaired. The pace
// table is the single pace-truth source: getHexTravelTime (hours) and
// getDailyHexBudget (budget) are its only live rate derivations and both
// agree with it. isHexOnRoad was de-exported (internal-only, consumed by
// getHexMoveCostWithRoad — its branches stay pinned THROUGH that consumer
// below).

describe('travelService', () => {
  describe('constants', () => {
    it('should pin the full terrain move-cost table', () => {
      expect(TERRAIN_MOVE_COST).toEqual({
        plains: 0.75,
        hills: 1,
        forest: 1,
        swamp: 1.5,
        mountains: 2,
        desert: 1,
        tundra: 1.5,
        beach: 1,
        water: 4,
      });
    });

    it('should pin the movement scalars used across the travel domain', () => {
      expect(MAX_TRAVEL_HOURS_PER_DAY).toBe(8);
      expect(HORSEBACK_SPEED_MULTIPLIER).toBe(2);
      // KEPT — sole REAL-bytes pin of travelService.EXHAUSTION_LEVELS.
      // useTravelManagement.js:853/:864 consume it but that lane's tests mock
      // the constant (useTravelManagement.test.js:25); exhaustionRules.test.js
      // pins the DISTINCT exhaustionRules.js definition. Import-surface pin IS
      // needed.
      expect(EXHAUSTION_LEVELS).toBe(6);
      // 5/6 speed per exhaustion stack (homebrew: forced-march hours stack as
      // levels in useTravelManagement, each costing 1/6 of remaining budget)
      expect(EXHAUSTION_SPEED_MULTIPLIER).toBe(5 / 6);
    });

    // bug-travel-pace-odds-fields-inert: full-shape census — exact row keys,
    // order and values. Any re-added inert modifier field (perception/
    // stealthAdvantage/encounterMod) or pace-order swap fails this pin.
    it('should define slow/normal/fast paces as exact time/budget rows', () => {
      expect(TRAVEL_PACES).toEqual([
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
      ]);
    });
  });

  describe('applyExhaustionSpeedPenaltyToBudget', () => {
    it('should pass the base through at 0 stacks and shrink with floor per stack', () => {
      expect(applyExhaustionSpeedPenaltyToBudget(10, 0)).toBe(10);
      // -1 hits the same `<= 0` guard as 0 (one branch, not restated further)
      expect(applyExhaustionSpeedPenaltyToBudget(10, -1)).toBe(10);
      expect(applyExhaustionSpeedPenaltyToBudget(12, 1)).toBe(10); // floor(10.0)
      expect(applyExhaustionSpeedPenaltyToBudget(12, 2)).toBe(8);  // floor(8.33)
      expect(applyExhaustionSpeedPenaltyToBudget(12, 3)).toBe(6);  // floor(6.94)
    });
  });

  describe('getHexTravelTime', () => {
    it('should return null for invalid pace and for unknown terrain (nullish guard refuses the table undefined miss)', () => {
      expect(getHexTravelTime('plains', 'invalid')).toBeNull();
      // fixpass#444 FLIP (run2#1925 pinned this as NaN, "source quirk"): the
      // undefined miss is refused as null, never multiplied into a NaN ETA.
      expect(getHexTravelTime('unknown', 'normal')).toBeNull();
    });

    it('should compute pace hoursPerHex x terrain cost and halve for horseback', () => {
      expect(getHexTravelTime('plains', 'normal')).toBe(1.5);   // 2 x 0.75
      expect(getHexTravelTime('mountains', 'slow')).toBe(6);     // 3 x 2
      expect(getHexTravelTime('forest', 'fast')).toBe(1.5);      // 1.5 x 1
      expect(getHexTravelTime('plains', 'normal', true)).toBe(0.75); // 1.5 / 2
      expect(getHexTravelTime('mountains', 'fast', true)).toBe(1.5); // 1.5 x 2 / 2
    });
  });

  describe('getHexMoveCostWithRoad', () => {
    // isHexOnRoad is a module-private helper; its branches are exercised
    // here through this consumer: road hit, road miss, null roads, and a
    // road entry missing its `hexes` array (`road.hexes &&` short-circuit).
    it('should return the base cost off-road, with null roads, and when a road entry lacks hexes', () => {
      expect(getHexMoveCostWithRoad('plains', 1, 2, [{ hexes: ['5,6'] }])).toBe(0.75);
      expect(getHexMoveCostWithRoad('plains', 1, 2, null)).toBe(0.75);
      expect(getHexMoveCostWithRoad('plains', 1, 2, [{}, { hexes: ['5,6'] }])).toBe(0.75);
      // unknown terrain: the nullish guard refuses BOTH former miss shapes
      // (fixpass#444 FLIP — was pinned NaN/undefined, "same `=== null` guard
      // quirk"): on-road returned NaN, off-road returned undefined.
      expect(getHexMoveCostWithRoad('unknown', 1, 2, [{ hexes: ['1,2'] }])).toBeNull();
      expect(getHexMoveCostWithRoad('unknown', 5, 6, null)).toBeNull();
    });

    it('should cut on-road cost by 0.5 but never below the floor of 1', () => {
      const roads = [{ hexes: ['1,2'] }];
      // quirk: floor of 1 makes roads on cheap terrain (plains 0.75) SLOWER off-road
      expect(getHexMoveCostWithRoad('plains', 1, 2, roads)).toBe(1);   // floor lift from 0.25
      expect(getHexMoveCostWithRoad('hills', 1, 2, roads)).toBe(1);    // floor lift from 0.5
      expect(getHexMoveCostWithRoad('swamp', 1, 2, roads)).toBe(1);    // 1.5 - 0.5
      expect(getHexMoveCostWithRoad('mountains', 1, 2, roads)).toBe(1.5); // 2 - 0.5
    });
  });

  describe('getDailyHexBudget', () => {
    it('should floor hexesPerHour x 8h per pace and return null for invalid', () => {
      // slow floor(2.67)=2, normal floor(4)=4, fast floor(5.33)=5
      expect(getDailyHexBudget('slow')).toBe(2);
      expect(getDailyHexBudget('normal')).toBe(4);
      expect(getDailyHexBudget('fast')).toBe(5);
      expect(getDailyHexBudget('invalid')).toBeNull();
    });
  });

  describe('calculatePath', () => {
    it('should return empty array for null inputs or same start/end', () => {
      const grid = { hexCols: 10, hexRows: 10, terrain: {}, roads: [] };
      expect(calculatePath(null, { col: 1, row: 1 }, grid)).toEqual([]);
      expect(calculatePath({ col: 0, row: 0 }, null, grid)).toEqual([]);
      expect(calculatePath({ col: 0, row: 0 }, { col: 0, row: 0 }, grid)).toEqual([]);
    });

    it('should return the unique two-step path including start and end hexes', () => {
      // On default-plains the only 2-step route (0,0)->(2,0) passes through
      // (1,0); every 3-step detour costs more, so the full array is pinned.
      const result = calculatePath({ col: 0, row: 0 }, { col: 2, row: 0 }, { hexCols: 10, hexRows: 10, terrain: {}, roads: [] });
      expect(result).toEqual([{ col: 0, row: 0 }, { col: 1, row: 0 }, { col: 2, row: 0 }]);
    });

    it('should avoid high-cost terrain when alternatives exist', () => {
      const terrain = {
        '1,0': 'mountains',
        '2,0': 'mountains',
        '3,0': 'mountains',
        '0,1': 'plains',
        '1,1': 'plains',
        '2,1': 'plains',
        '3,1': 'plains',
        '4,0': 'plains',
      };
      const result = calculatePath({ col: 0, row: 0 }, { col: 4, row: 0 }, { hexCols: 5, hexRows: 5, terrain, roads: [] });
      // Tie-break-independent optimality pin: a 4-move route would be FORCED
      // through (1,0)-(3,0) (mountains), so every optimal path is exactly 5
      // moves / 6 hexes regardless of which detour A* picks; the no-mountain
      // filter then rules out the straight. Together they also reject a
      // non-contiguous "path" (which would be far shorter).
      expect(result).toHaveLength(6);
      expect(result.filter(h => terrain[`${h.col},${h.row}`] === 'mountains')).toEqual([]);
      expect(result[0]).toEqual({ col: 0, row: 0 });
      expect(result[result.length - 1]).toEqual({ col: 4, row: 0 });
    });

    it('should never route off-grid even when out-of-bounds hexes would be cheaper', () => {
      // Single-row grid with mountains at (1,0): the in-range route must pay
      // the mountain (2 + 0.75 = 2.75). Dropping the bounds check would let
      // the diagonal (1,-1)/(diagonal) plains lane win at 1.5, so this pin
      // fails if isHexInBounds is removed.
      const result = calculatePath({ col: 0, row: 0 }, { col: 2, row: 0 }, { hexCols: 5, hexRows: 1, terrain: { '1,0': 'mountains' }, roads: [] });
      expect(result).toEqual([{ col: 0, row: 0 }, { col: 1, row: 0 }, { col: 2, row: 0 }]);
    });

    it('should flip onto a roaded mountain straight when the discount undercuts the detour', () => {
      // Sole pin of calculatePath's road branch (neighborMoveCost routes through
      // getHexMoveCostWithRoad when roads are present) — ignore roads and the
      // with-road call returns the detour. Terrain: (1,0),(2,0) mountains,
      // (1,1) hills; start (0,0) -> end (2,0). Cost math (both outcomes are the
      // true unique optimum, so the pins are tie-break-independent):
      //   roadless: straight 2+2 = 4.00 vs detour (0,1)+(1,1) 0.75+1+2 = 3.75.
      //   roaded:   straight 1.5+1.5 = 3.00 vs detour 0.75+1+1.5 = 3.25.
      // NOTE: a road on PLAINS cannot flip a decision the other way to test
      // routing — its floor-1 cost (1) is MORE than off-road plains (0.75), so
      // roaded-plains straights only ever get worse; that quirk is pinned at the
      // unit level in getHexMoveCostWithRoad above.
      const terrain = { '1,0': 'mountains', '2,0': 'mountains', '1,1': 'hills' };
      const grid = { hexCols: 6, hexRows: 6, terrain, roads: [] };
      expect(calculatePath({ col: 0, row: 0 }, { col: 2, row: 0 }, grid)).toEqual([
        { col: 0, row: 0 },
        { col: 0, row: 1 },
        { col: 1, row: 1 },
        { col: 2, row: 0 },
      ]);
      expect(calculatePath({ col: 0, row: 0 }, { col: 2, row: 0 }, { ...grid, roads: [{ hexes: ['1,0', '2,0'] }] })).toEqual([
        { col: 0, row: 0 },
        { col: 1, row: 0 },
        { col: 2, row: 0 },
      ]);
    });

    it('should prefer the row-1 plains detour over the costlier roaded straight (admissible-heuristic pin)', () => {
      // bug #83 regression — the filed empirical case (run2#3378): 10×10
      // plains grid, road on (1,0)–(5,0), (0,0)→(5,0). A road on PLAINS is a
      // TRAP: the floor-1 road cost (1) is MORE than off-road plains (0.75),
      // so the row-0 straight pays 5 × 1 = 5.00 while the row-1 detour pays
      // 5 off-road steps (0.75) + the roaded destination step (1) = 4.75.
      // The old 1.0/step heuristic OVERestimated the 0.75 edges and A* popped
      // the 5.00 straight; the MIN_HEX_MOVE_COST-scaled heuristic is
      // admissible and returns the true optimum — which brute-force Dijkstra
      // proves UNIQUE (backward-DP path count = 1), so the shape pin below is
      // tie-break-independent. PRE-FIX this test failed (straight 5.00).
      const roads = [{ hexes: ['1,0', '2,0', '3,0', '4,0', '5,0'] }];
      const result = calculatePath({ col: 0, row: 0 }, { col: 5, row: 0 }, { hexCols: 10, hexRows: 10, terrain: {}, roads });
      // Re-derive both candidate costs through the real cost function: the
      // straight must be the LOSER (5.00 > 4.75), and the returned path the
      // winner — pinning cost AND shape (contiguous, start/end included).
      const straightCost = [1, 2, 3, 4, 5].reduce((sum, c) => sum + getHexMoveCostWithRoad('plains', c, 0, roads), 0);
      const resultCost = result.slice(1).reduce((sum, h) => sum + getHexMoveCostWithRoad('plains', h.col, h.row, roads), 0);
      expect(straightCost).toBe(5);
      expect(resultCost).toBe(4.75);
      expect(result).toEqual([
        { col: 0, row: 0 },
        { col: 0, row: 1 },
        { col: 1, row: 1 },
        { col: 2, row: 1 },
        { col: 3, row: 1 },
        { col: 4, row: 1 },
        { col: 5, row: 0 },
      ]);
    });

    it('should return empty array when destination is unreachable', () => {
      const result = calculatePath({ col: 0, row: 0 }, { col: 5, row: 5 }, { hexCols: 2, hexRows: 2, terrain: {}, roads: [] });
      expect(result).toEqual([]);
    });

    it('should treat unknown-terrain hexes as impassable and never NaN-poison the search (fixpass#444)', () => {
      // 1-row grid: the ONLY in-bounds route (0,0)->(2,0) crosses the drift
      // hex (1,0) — an id outside TERRAIN_MOVE_COST (API/legacy data drift;
      // the paint UI only offers the 9 table ids, isKnownTerrain law). The
      // A* skip guard is NULLISH, so the hex is skipped and the goal is
      // unreachable — the old `=== null` guard let the undefined cost into
      // g/f scores (NaN) and returned a garbage path through the drift hex.
      const result = calculatePath({ col: 0, row: 0 }, { col: 2, row: 0 }, { hexCols: 5, hexRows: 1, terrain: { '1,0': 'lava' }, roads: [] });
      expect(result).toEqual([]);
    });
  });

  describe('formatTravelTime', () => {
    it('should format sub-hour values in minutes and hour values with optional minutes', () => {
      expect(formatTravelTime(0)).toBe('0 min');
      expect(formatTravelTime(0.5)).toBe('30 min');
      expect(formatTravelTime(0.75)).toBe('45 min');
      expect(formatTravelTime(1)).toBe('1h');        // >= 1h boundary, m === 0
      expect(formatTravelTime(1.5)).toBe('1h 30m');
      expect(formatTravelTime(2.5)).toBe('2h 30m');
      expect(formatTravelTime(24.5)).toBe('24h 30m');
      expect(formatTravelTime(48)).toBe('48h');
    });
  });
});
