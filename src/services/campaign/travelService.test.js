// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 15:41:38
import { describe, it, expect } from 'vitest';
import {
  TERRAIN_MOVE_COST,
  ROAD_MOVE_COST,
  BOAT_WATER_MOVE_COST,
  TRAVEL_PACES,
  MAX_TRAVEL_HOURS_PER_DAY,
  HORSEBACK_SPEED_MULTIPLIER,
  EXHAUSTION_SPEED_MULTIPLIER,
  EXHAUSTION_LEVELS,
  applyExhaustionSpeedPenaltyToBudget,
  getHexTravelTime,
  getHexMoveCost,
  getDailyHexBudget,
  formatTravelTime,
  formatMoveCost,
} from './travelService.js';

// Pure overland-travel math lane: no fetch, no runtime store, NO TIMERS —
// travelService computes nothing on wall-clock time (turn-based mandate).
// The useTravelManagement lanes fully MOCK this module, so real-pace/budget
// bytes are pinned here (TravelPanel.pace-tooltips and useMapLoader.travelState
// add integration pins only). Weather tables and per-map weather generation
// belong to weatherService.test.js, never here.
//
// DEAD-EXPORT SWEEP (2026-11-28, ledger #2011/#2007): getTotalTravelTime and
// the old getHexMoveCost carriers had ZERO callers repo-wide and were DELETED.
// The pace table is the single pace-truth source: getHexTravelTime (hours) and
// getDailyHexBudget (budget) are its only live rate derivations and both agree
// with it. isHexOnRoad is module-private (consumed by getHexMoveCost — its
// branches stay pinned THROUGH that consumer below).
//
// HEX-CRAWL REWORK (owner ruling 2026-12-27): the terrain scale starts at 1.0
// (plains) with roads FLAT at ROAD_MOVE_COST everywhere (a road over water is
// a bridge) and the boat toggle dropping water to BOAT_WATER_MOVE_COST. The
// A* `calculatePath` lane is GONE with the manual-step model (the route
// advisor owns its own astarHexPath) — its pins died with the function.

describe('travelService', () => {
  describe('constants', () => {
    it('should pin the full terrain move-cost table (scale starts at 1.0)', () => {
      expect(TERRAIN_MOVE_COST).toEqual({
        plains: 1,
        hills: 1.25,
        forest: 1.25,
        desert: 1.25,
        beach: 1.25,
        swamp: 1.75,
        tundra: 1.75,
        mountains: 3,
        water: 4,
      });
      // Road = the flat floor everywhere; boat water = the same flat rate.
      expect(ROAD_MOVE_COST).toBe(1);
      expect(BOAT_WATER_MOVE_COST).toBe(1);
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
    it('should refuse invalid pace and unknown terrain as null, and compute hoursPerHex x terrain cost halved for horseback', () => {
      // fixpass#444 FLIP (run2#1925 pinned this as NaN, "source quirk"): the
      // undefined table miss is refused as null, never multiplied into a NaN ETA.
      expect(getHexTravelTime('plains', 'invalid')).toBeNull();
      expect(getHexTravelTime('unknown', 'normal')).toBeNull();
      expect(getHexTravelTime('plains', 'normal')).toBe(2);       // 2 x 1
      expect(getHexTravelTime('mountains', 'slow')).toBe(9);      // 3 x 3
      expect(getHexTravelTime('forest', 'fast')).toBe(1.875);     // 1.5 x 1.25
      expect(getHexTravelTime('plains', 'normal', true)).toBe(1); // 2 / 2
      expect(getHexTravelTime('mountains', 'fast', true)).toBe(2.25); // 1.5 x 3 / 2
    });

    it('should drop water to the flat boat rate when aboard (R4) and leave it untouched on foot', () => {
      expect(getHexTravelTime('water', 'normal')).toBe(8);            // 2 x 4 — wading/swimming
      expect(getHexTravelTime('water', 'normal', false, true)).toBe(2); // 2 x 1 — aboard
      expect(getHexTravelTime('water', 'normal', true, true)).toBe(1);  // halved for the horse too
      // Boat never touches non-water terrain.
      expect(getHexTravelTime('swamp', 'normal', false, true)).toBe(3.5); // 2 x 1.75
    });
  });

  describe('getHexMoveCost', () => {
    // isHexOnRoad is a module-private helper; its branches are exercised
    // here through this consumer: road hit, road miss, null roads, and a
    // road entry missing its `hexes` array (`road.hexes &&` short-circuit).
    it('should return the FLAT road cost on-road whatever the terrain, base cost off-road, and null for unknown off-road terrain', () => {
      const roads = [{ hexes: ['1,2'] }];
      // off-road / degenerate-roads branches: base terrain cost
      expect(getHexMoveCost('plains', 1, 2, [{ hexes: ['5,6'] }])).toBe(1);
      expect(getHexMoveCost('hills', 1, 2, null)).toBe(1.25);
      expect(getHexMoveCost('plains', 1, 2, [{}, { hexes: ['5,6'] }])).toBe(1);
      // on-road: FLAT 1.0 everywhere — a road through hills/swamp/mountains is
      // still a flat cleared, leveled road (owner ruling R2).
      expect(getHexMoveCost('plains', 1, 2, roads)).toBe(1);
      expect(getHexMoveCost('hills', 1, 2, roads)).toBe(1);
      expect(getHexMoveCost('swamp', 1, 2, roads)).toBe(1);
      expect(getHexMoveCost('mountains', 1, 2, roads)).toBe(1);
      // A road over water is a BRIDGE — the same flat 1.0 (R2).
      expect(getHexMoveCost('water', 1, 2, roads)).toBe(1);
      // unknown terrain OFF-road: the nullish guard refuses (fixpass#444).
      // ON-road the flat cost wins BEFORE the terrain lookup — a road is a
      // road whatever drifts underneath it.
      expect(getHexMoveCost('unknown', 5, 6, null)).toBeNull();
      expect(getHexMoveCost('unknown', 1, 2, roads)).toBe(1);
    });

    it('should drop water to the flat boat rate and never touch other terrain (R4)', () => {
      // water on foot vs aboard
      expect(getHexMoveCost('water', 1, 2, [])).toBe(4);
      expect(getHexMoveCost('water', 1, 2, [], true)).toBe(1);
      expect(getHexMoveCost('water', 1, 2, null, true)).toBe(1);
      // road beats boat (both flat 1 — the road check runs first)
      expect(getHexMoveCost('water', 1, 2, [{ hexes: ['1,2'] }], true)).toBe(1);
      // boat never discounts non-water terrain
      expect(getHexMoveCost('swamp', 1, 2, [], true)).toBe(1.75);
      expect(getHexMoveCost('mountains', 1, 2, [], true)).toBe(3);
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

  // formatMoveCost (hex-crawl-travel-rework R11/R12): the step-cost badges and
  // the panel's hover preview show the SAME budget-unit number in the SAME
  // form — the sibling display law of formatTravelTime. One contract, one test:
  // trim trailing zeros, keep exact two-decimal costs, and the no-fallback law
  // (non-finite reads as an honest '?' — the component-level pin of that law
  // lives in HexStepCostBadges.test.jsx).
  describe('formatMoveCost', () => {
    it('should trim trailing zeros, keep exact two-decimal costs, and read non-finite as an honest question mark', () => {
      expect(formatMoveCost(1)).toBe('1');
      expect(formatMoveCost(3)).toBe('3');
      expect(formatMoveCost(1.25)).toBe('1.25');
      expect(formatMoveCost(1.75)).toBe('1.75');
      expect(formatMoveCost(0.5)).toBe('0.5');
      // no-fallback law: never a fabricated figure.
      expect(formatMoveCost(NaN)).toBe('?');
      expect(formatMoveCost(Infinity)).toBe('?');
      expect(formatMoveCost(undefined)).toBe('?');
      expect(formatMoveCost(null)).toBe('?');
    });
  });
});
