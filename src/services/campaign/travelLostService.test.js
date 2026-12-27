// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 12:52:00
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
    const noSkills = { name: 'NoSkills', computedStats: { abilities: [{ name: 'Wisdom', bonus: 1, skills: [] }] } };
    expect(partySurvivalRoller([noSkills, withSurvival('Tracker', 3)])).toEqual({ name: 'Tracker', modifier: 3 });
    expect(partySurvivalRoller([noSkills])).toBeNull();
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

  it('all six travel directions: the drift is the lateral, in-bounds neighbor of the intended hex — never prev/intended/ahead, sides differ, and right is the screen-right (clockwise) side', () => {
    const center = { col: 6, row: 6 };
    const centerAxial = offsetToAxial(center.col, center.row);
    // The six travel directions as axial step vectors (input enumeration —
    // NOT a restatement of the service's ring table).
    const ring = [
      { q: 1, r: 0 }, { q: 0, r: 1 }, { q: -1, r: 1 }, { q: -1, r: 0 }, { q: 0, r: -1 }, { q: 1, r: -1 },
    ];
    for (const dir of ring) {
      const intendedAxial = { q: centerAxial.q + dir.q, r: centerAxial.r + dir.r };
      const intended = axialToOffset(intendedAxial.q, intendedAxial.r);
      const prev = center;
      const ahead = axialToOffset(intendedAxial.q + dir.q, intendedAxial.r + dir.r);
      const intendedNb = offsetNeighbors(intended.col, intended.row);
      const drifts = {};
      for (const side of ['left', 'right']) {
        const drift = lateralDriftHex(prev, intended, side, COLS, ROWS);
        expect(drift).not.toBeNull();
        // Adjacent to the intended hex (a one-hex drift, never two).
        expect(intendedNb.some(n => n.col === drift.col && n.row === drift.row)).toBe(true);
        expect(drift).not.toEqual(prev);
        expect(drift).not.toEqual(intended);
        expect(drift).not.toEqual(ahead);
        drifts[side] = drift;
      }
      // The coin's two answers are genuinely different hexes.
      expect(drifts.right).not.toEqual(drifts.left);
      // Handedness anchor (east travel, y grows down): the RIGHT drift sits
      // SOUTH of the intended hex, the LEFT drift NORTH. The structural
      // checks above cannot see a left/right swap — only this inverts on it.
      if (dir.q === 1 && dir.r === 0) {
        const rightAxial = offsetToAxial(drifts.right.col, drifts.right.row);
        const leftAxial = offsetToAxial(drifts.left.col, drifts.left.row);
        expect(rightAxial.r).toBeGreaterThan(intendedAxial.r);
        expect(leftAxial.r).toBeLessThan(intendedAxial.r);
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
