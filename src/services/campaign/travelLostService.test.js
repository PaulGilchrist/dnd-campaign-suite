import { describe, it, expect } from 'vitest';
import {
  LOST_DC_BY_TERRAIN,
  lostDCForTerrain,
  partySurvivalRoller,
  lostCheckPasses,
  coinFlipDirection,
  lateralDriftHex,
} from './travelLostService.js';
import { offsetNeighbors, offsetToAxial, axialToOffset } from '../maps/hexMapUtils.js';
import { mulberry32 } from '../maps/rng.js';

// Pure lost-lane math (hex-crawl-travel-rework Phase 2, owner ruling R5):
// no store, no dice global, no timers — the step seam composes these with the
// runtime lanes. Geometry pins are behavior-level (adjacency / screen side /
// bounds), never a restatement of the ring table.

const withSurvival = (name, survivalBonus) => ({
  name,
  computedStats: {
    abilities: [
      { name: 'Wisdom', bonus: 1, skills: [{ name: 'Survival', bonus: survivalBonus }] },
    ],
  },
});

describe('lostDCForTerrain', () => {
  it('pins the owner ruling R5 DC bands and refuses water/unknown', () => {
    expect(LOST_DC_BY_TERRAIN).toEqual({
      plains: 2, desert: 2, hills: 2, beach: 2,
      forest: 5, tundra: 5, mountains: 5,
      swamp: 8,
    });
    expect(lostDCForTerrain('plains')).toBe(2);
    expect(lostDCForTerrain('swamp')).toBe(8);
    // water rolls NO check (a known watercourse has nothing to get lost from);
    // an unknown/drifting id refuses too — never a fabricated DC.
    expect(lostDCForTerrain('water')).toBeNull();
    expect(lostDCForTerrain('lava')).toBeNull();
    expect(lostDCForTerrain(undefined)).toBeNull();
  });
});

describe('partySurvivalRoller', () => {
  it('picks the party HIGHEST Survival modifier, ties by party order', () => {
    const characters = [
      withSurvival('Ranger', 5),
      withSurvival('Cleric', 2),
      withSurvival('Rogue', 7),
    ];
    expect(partySurvivalRoller(characters)).toEqual({ name: 'Rogue', modifier: 7 });
    const tied = [withSurvival('First', 4), withSurvival('Second', 4)];
    expect(partySurvivalRoller(tied)).toEqual({ name: 'First', modifier: 4 });
  });

  it('skips characters without a finite Survival modifier and refuses on an empty party', () => {
    const mixed = [
      { name: 'NoSkills', computedStats: { abilities: [{ name: 'Wisdom', bonus: 1, skills: [] }] } },
      withSurvival('Tracker', 3),
    ];
    expect(partySurvivalRoller(mixed)).toEqual({ name: 'Tracker', modifier: 3 });
    expect(partySurvivalRoller([{ name: 'NoSkills', computedStats: { abilities: [{ name: 'Wisdom', bonus: 1, skills: [] }] } }])).toBeNull();
    expect(partySurvivalRoller([])).toBeNull();
    expect(partySurvivalRoller(null)).toBeNull();
    // Un-hydrated stats refuse loudly upstream — never a silent +0.
    expect(partySurvivalRoller([{ name: 'Bare' }])).toBeNull();
  });
});

describe('lostCheckPasses', () => {
  it('passes on a tie and refuses non-finite inputs', () => {
    expect(lostCheckPasses(3, 2, 5)).toBe(true);   // tie = pass (app-wide save law)
    expect(lostCheckPasses(2, 2, 5)).toBe(false);
    expect(lostCheckPasses(NaN, 2, 5)).toBe(false);
    expect(lostCheckPasses(3, undefined, 5)).toBe(false);
    expect(lostCheckPasses(3, 2, undefined)).toBe(false);
  });
});

describe('coinFlipDirection', () => {
  it('is deterministic per seed and covers both answers across seeds', () => {
    const seen = new Set();
    for (let seed = 1; seed <= 40; seed += 1) {
      const rng = mulberry32(seed);
      seen.add(coinFlipDirection(rng));
      // Same seed ⇒ same answer (every-device determinism).
      expect(coinFlipDirection(mulberry32(seed))).toBe(coinFlipDirection(mulberry32(seed)));
    }
    expect(seen).toEqual(new Set(['left', 'right']));
  });
});

describe('lateralDriftHex', () => {
  const COLS = 12;
  const ROWS = 12;

  it('drifts to the screen-side neighbor of the travel axis (east travel: right=SE, left=NE)', () => {
    const prev = { col: 4, row: 6 };
    const intended = { col: 5, row: 6 }; // east step on this lattice
    const right = lateralDriftHex(prev, intended, 'right', COLS, ROWS);
    const left = lateralDriftHex(prev, intended, 'left', COLS, ROWS);
    expect(right).not.toBeNull();
    expect(left).not.toBeNull();
    // Screen-side geometry (y grows down): the right drift sits SOUTH of the
    // intended hex, the left drift NORTH — and both are adjacent to it.
    const nb = offsetNeighbors(intended.col, intended.row);
    expect(nb.some(n => n.col === right.col && n.row === right.row)).toBe(true);
    expect(nb.some(n => n.col === left.col && n.row === left.row)).toBe(true);
    const rightAxial = offsetToAxial(right.col, right.row);
    const leftAxial = offsetToAxial(left.col, left.row);
    const intendedAxial = offsetToAxial(intended.col, intended.row);
    expect(rightAxial.r).toBeGreaterThan(intendedAxial.r);
    expect(leftAxial.r).toBeLessThan(intendedAxial.r);
    // Never the hex behind, never the straight-ahead continuation.
    expect(right).not.toEqual(prev);
    expect(left).not.toEqual(prev);
    const ahead = axialToOffset(intendedAxial.q + 1, intendedAxial.r);
    expect(right).not.toEqual(ahead);
    expect(left).not.toEqual(ahead);
    expect(right).not.toEqual(left);
  });

  it('covers all six travel directions: the drift is always lateral, in-bounds, never prev/ahead', () => {
    const center = { col: 6, row: 6 };
    const centerAxial = offsetToAxial(center.col, center.row);
    const ring = [
      { q: 1, r: 0 }, { q: 0, r: 1 }, { q: -1, r: 1 }, { q: -1, r: 0 }, { q: 0, r: -1 }, { q: 1, r: -1 },
    ];
    for (const dir of ring) {
      const intendedAxial = { q: centerAxial.q + dir.q, r: centerAxial.r + dir.r };
      const intended = axialToOffset(intendedAxial.q, intendedAxial.r);
      const prev = center;
      const ahead = axialToOffset(intendedAxial.q + dir.q, intendedAxial.r + dir.r);
      for (const side of ['left', 'right']) {
        const drift = lateralDriftHex(prev, intended, side, COLS, ROWS);
        expect(drift).not.toBeNull();
        expect(drift).not.toEqual(prev);
        expect(drift).not.toEqual(intended);
        expect(drift).not.toEqual(ahead);
      }
    }
  });

  it('refuses off-board drifts with null (the seam nudges, then refuses loudly)', () => {
    // Top edge: traveling east along row 0, the LEFT (north/NE) drift leaves
    // the board — null, while the right drift stays valid.
    const prev = { col: 4, row: 0 };
    const intended = { col: 5, row: 0 };
    expect(lateralDriftHex(prev, intended, 'left', COLS, ROWS)).toBeNull();
    expect(lateralDriftHex(prev, intended, 'right', COLS, ROWS)).not.toBeNull();
    // A non-adjacent "prev" has no travel axis — refuse, never guess.
    expect(lateralDriftHex({ col: 0, row: 0 }, { col: 5, row: 5 }, 'left', COLS, ROWS)).toBeNull();
    expect(lateralDriftHex(null, intended, 'left', COLS, ROWS)).toBeNull();
  });
});
