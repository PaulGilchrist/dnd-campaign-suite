// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// gridInput.test.js — shared grid-size-field validation for the twin map
// generate modals (TE backlog 2026-11-12): the Terrain twin's silent clamp is
// retired in favour of the dungeon modal's block-with-inline-error law, with
// each modal keeping its own bounds (dungeon 7–100, terrain 30–150 — the
// owner's 2026-12-08 grid ceiling for hex boards). Division of labour: which
// bounds each modal actually passes (banner copy, boundary pass-through,
// blank-field wiring) is pinned in GenerateDungeonModal/GenerateTerrainModal
// tests; this file owns the pure gate's value-space — acceptance at both
// gates' edges, one rejection row per failing branch, and string coercion.

import { describe, it, expect } from 'vitest';
import { parseGridInput } from './gridInput.js';

const DUNGEON = [7, 100];
const TERRAIN = [30, 150];

describe('parseGridInput', () => {
  it.each([
    ['dungeon', ...DUNGEON],
    ['terrain', ...TERRAIN],
  ])('accepts integers inside the %s bounds (%i–%i) unclamped', (_label, min, max) => {
    for (const value of [min, max, Math.round((min + max) / 2)]) {
      expect(parseGridInput(value, min, max)).toEqual({ gridSize: value });
    }
  });

  // One row per failing branch (the terrain modal test delegates this file
  // the full value-space: 101, 45.5, NaN); every rejection asserts the full
  // error copy naming that gate's real bounds.
  it.each([
    ['below minimum', 6, ...DUNGEON],
    ['above maximum', 101, ...DUNGEON],
    ['non-integer', 45.5, ...TERRAIN],
    ['NaN', Number.NaN, ...TERRAIN],
  ])('rejects %s (%s) for the [%i, %i] gate', (_label, value, min, max) => {
    expect(parseGridInput(value, min, max)).toEqual({
      error: `Grid size must be between ${min} and ${max}`,
    });
  });

  it('coerces <input> strings; a cleared field honestly reads 0 (React-19 law)', () => {
    // <input> always hands us strings — coercion must work both ways.
    expect(parseGridInput('40', ...TERRAIN)).toEqual({ gridSize: 40 });
    // Number('') === 0: the blank field must not slip past the below-minimum
    // gate (the shape that used to generate silently off-spec).
    expect(parseGridInput('', ...TERRAIN)).toEqual({
      error: 'Grid size must be between 30 and 150',
    });
  });
});
