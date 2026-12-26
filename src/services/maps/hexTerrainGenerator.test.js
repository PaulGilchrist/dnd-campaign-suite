// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-11
// Lane: procedural overland map generation (terrain grid + rivers) for fixed seeds.
// Flagship shape: byte-exact full-map pins for fixed seeds — terrain grids as row
// strings (legend below, consumed row-major) and exact river key arrays. Any change
// to RNG order, thresholds, framing, beaches, lakes, river tracing, or weighting
// rewrites these bytes.
// Determinism: the goldens ARE the pins — same-seed self-compares are banned
// (#1160; determinism re-armed via goldens #1057). Seed sensitivity is pinned as
// distinct golden bytes across seeds. Checks DERIVED from the pinned goldens
// (census counts, river-key membership, adjacency tripwires) are functions of the
// test's own constants and can never fail independently — not here. Key-format
// bytes owned by hexMapUtils.test.js T1 (#1170). No wall-clock game state (#app):
// the only unseeded call proves the Math.random entropy fallback exists (T-entropy).
// Sibling wiring-only coverage (both MOCK this module): regenerateMap.test.js,
// GenerateTerrainModal.test.jsx.
import { describe, it, expect, vi } from 'vitest';
import { generateHexTerrain, generateRiversFromTerrain } from './hexTerrainGenerator.js';
import { TERRAIN_TYPES } from '../../config/outdoorConfig.js';

const VALID_TERRAIN_IDS = new Set(TERRAIN_TYPES.map((t) => t.id));

// One char per hex terrain id; every id in the generator's output alphabet.
const LEGEND = {
  water: 'W', beach: 'b', plains: '.', forest: 'f', hills: 'h',
  mountains: 'M', swamp: 's', desert: 'd', tundra: 'T',
};

// Row-major golden grids -> the exact terrain key/value map the generator must
// emit (OFFSET "col,row" keys — the square-board law makes cols = hexColsForSquare(rows)).
function expandGrid(rows) {
  const terrain = {};
  rows.forEach((row, r) => {
    [...row].forEach((ch, c) => {
      const id = Object.keys(LEGEND).find((k) => LEGEND[k] === ch);
      terrain[`${c},${r}`] = id;
    });
  });
  return terrain;
}

// Flagship: gridSize 10 (9 cols x 10 rows — the square-board law), seed 42.
const FLAG_ROWS = [
  'WWWWWWWWW',
  'WbbbbbbbW',
  'WbffMMMbW',
  'WbfhhhfbW',
  'WbhhhhhbW',
  'WbhhhfhbW',
  'WbMhhfhbW',
  'WbMMMMhbW',
  'WbbbbbbbW',
  'WWWWWWWWW',
];
const FLAG_TERRAIN = expandGrid(FLAG_ROWS);
const FLAG_RIVERS = ['1,2', '1,3', '2,3'];

describe('hexTerrainGenerator', () => {
  describe('generateHexTerrain', () => {
    // Flagship full-map bytes: the exact terrain map (water edge frame, every
    // beach, the noise/threshold grid, lake flooding) and the exact river set
    // (moisture-sorted sources flowing downhill to water-frame mouths; insertion
    // order is part of the pin). The config-id loop cross-checks the generator's
    // emitted ids against the LIVE TERRAIN_TYPES config — something the test-
    // local LEGEND constant cannot. Last row/col bytes exercise sampleNoiseGrid's
    // clamps (#1035).
    it('generateHexTerrain({gridSize:10,seed:42}) pins the full map bytes and river set', () => {
      const result = generateHexTerrain({ gridSize: 10, seed: 42 });
      expect(result.terrain).toEqual(FLAG_TERRAIN);
      expect(result.rivers).toEqual(FLAG_RIVERS);
      for (const type of Object.values(result.terrain)) {
        expect(VALID_TERRAIN_IDS.has(type)).toBe(true);
      }
    });

    // Seed sensitivity as distinct golden bytes; each golden re-run is the
    // determinism pin (#1160 bans self-compares, #1057 re-arms). Both boards
    // honestly produce zero rivers — their interiors never clear the source
    // elevation gate — so the sensitivity lives entirely in the grid bytes.
    it.each([
      [
        7,
        ['WWWW', 'WbbW', 'WWbW', 'WbbW', 'WWWW'],
        [],
      ],
      [123, ['WWWW', 'WbbW', 'WWbW', 'WWbW', 'WWWW'], []],
    ])('generateHexTerrain({gridSize:5,seed:%i}) pins distinct grid and river bytes', (seed, rows, rivers) => {
      const result = generateHexTerrain({ gridSize: 5, seed });
      expect(result.terrain).toEqual(expandGrid(rows));
      expect(result.rivers).toEqual(rivers);
    });

    // Degenerate honest grids (#945): every hex is an edge, so the water frame
    // covers the whole map and no river can form, for any seed. Both rows stay:
    // gridSize 1 hits sampleNoiseGrid's hexCols===1 divisor guard, gridSize 2
    // the division branch.
    it.each([
      [1, { '0,0': 'water' }],
      [
        2,
        {
          '0,0': 'water', '1,0': 'water',
          '0,1': 'water', '1,1': 'water',
        },
      ],
    ])('generateHexTerrain({gridSize:%i}) is an all-water map with no rivers', (gridSize, terrain) => {
      expect(generateHexTerrain({ gridSize, seed: 42 })).toEqual({ terrain, rivers: [], seed: 42 });
    });

    // Returned effective seed (SD backlog 2026-11-12): the twin generate modal
    // stores result.seed on the created map doc so terrain maps are reproducible
    // from disk. A typed seed echoes back — 0 included, the falsy-echo tripwire —
    // and an unseeded run reports the integer seed it actually drew. Byte-level
    // determinism is owned by the goldens above, not a self-compare here (#1160).
    it('exposes the effective seed — typed seed echoes (0 honoured), unseeded draws an integer', () => {
      expect(generateHexTerrain({ gridSize: 5, seed: 0 }).seed).toBe(0);
      expect(generateHexTerrain({ gridSize: 5, seed: 42 }).seed).toBe(42);
      const unseeded = generateHexTerrain({ gridSize: 5 });
      expect(Number.isInteger(unseeded.seed)).toBe(true);
    });

    // Coercion honesty (#959): only positive integers generate. One row per
    // guard leg — 0 (integer below 1), 3.5 (fractional: proves the
    // Number.isInteger guard, not a range clamp), '5' (numeric string: no
    // coercion).
    it.each([0, 3.5, '5'])(
      'generateHexTerrain({gridSize:%s}) returns the empty map', (gridSize) => {
        expect(generateHexTerrain({ gridSize })).toEqual({ terrain: {}, rivers: [] });
      }
    );

    // T-entropy — unseeded calls fall back to Math.random, so two runs differ.
    // Proves the fallback exists; not a clock. No other lane exercises the
    // unseeded entropy path (regenerateMap/modal tests mock this module).
    // WATCH#5 stabilization (fixcheck40 collision, probabilistic-by-construction):
    // free draws are NOT high-cardinality — small boards quantize through beach +
    // lake reflood to a tiny {water,beach} alphabet, so two free draws CAN collide.
    // Fix keeps the lane's guard INTACT — both calls stay unseeded, so the
    // Math.random fallback (hexTerrainGenerator.js) is still the code under test —
    // but stubs Math.random with two DISTINCT empirical constants, one per draw
    // (the fallback consumes exactly one call), making the seeds 11111 and 22222
    // byte-pinned-proven-different (at the square-law 4-col board they differ at
    // 3 hexes: 2,1 / 2,2 beach-vs-water and 1,3 water-vs-beach). Zero variance by
    // construction.
    it('two unseeded generateHexTerrain calls produce different maps', () => {
      const randomSpy = vi.spyOn(Math, 'random');
      try {
        randomSpy.mockReturnValue(0.11111); // -> effectiveSeed 11111
        const r1 = generateHexTerrain({ gridSize: 5 });
        randomSpy.mockReset();
        randomSpy.mockReturnValue(0.22222); // -> effectiveSeed 22222
        const r2 = generateHexTerrain({ gridSize: 5 });
        expect(r1.terrain).not.toEqual(r2.terrain);
        // Byte-pin of the proven-difference (square-law 4-col board):
        expect(r1.terrain['2,1']).toBe('beach');
        expect(r2.terrain['2,1']).toBe('water');
        expect(r1.terrain['2,2']).toBe('beach');
        expect(r2.terrain['2,2']).toBe('water');
        expect(r1.terrain['1,3']).toBe('water');
        expect(r2.terrain['1,3']).toBe('beach');
      } finally {
        randomSpy.mockRestore();
      }
    });

    // Weights rewrite the map at byte level after the base map is complete:
    // {hills:0.5} shrinks hills 16->12 via neighbor replacement (w<1 leg),
    // {water:1.5} spreads water onto adjacent hexes 34->46 (w>1 leg) (#1035).
    // Weights run after river tracing, so the river bytes stay identical to the
    // flagship.
    it('weights {hills:0.5,water:1.5} rewrite the seed-42 map bytes but leave rivers untouched', () => {
      const result = generateHexTerrain({ gridSize: 10, seed: 42, weights: { hills: 0.5, water: 1.5 } });
      const weightedRows = [
        'WWWWWWWWW',
        'WWbWbbbWW',
        'WbffMMMbW',
        'WbfhhMfbW',
        'WWhhhhhbW',
        'WWbhhfhWW',
        'WbMhhfMWW',
        'WbMMMMWWW',
        'WWWbbWbbW',
        'WWWWWWWWW',
      ];
      expect(result.terrain).toEqual(expandGrid(weightedRows));
      expect(result.rivers).toEqual(FLAG_RIVERS);
    });

    // Invalid weights shapes are skipped byte-for-byte, not defaulted (#959
    // coercion honesty). One row per guard leg — null (falsy, and the
    // typeof-null trap), 'plains' (truthy non-object), {} (zero-key object).
    it.each([
      ['null', null],
      ['string', 'plains'],
      ['empty object', {}],
    ])('weights %s leaves the seed-42 map bytes identical to the unweighted flagship', (_label, weights) => {
      const result = generateHexTerrain({ gridSize: 10, seed: 42, weights });
      expect(result.terrain).toEqual(FLAG_TERRAIN);
    });
  });

  describe('generateRiversFromTerrain', () => {
    // Terrain-only river derivation — the migration seam (scripts/migrate-hex-
    // offset-rectangular.mjs) re-derives rivers from whatever board survives a
    // crop or re-label. Exact traced bytes on a handcrafted grid: the mountains
    // source ('2,1', elev 0.82) flows through plains (0.50) — the unique lowest
    // neighbor, ringed by forest (0.65: above the 0.6 elevation bar but NOT a
    // source type on the moisture-null path) — and terminates by pushing the
    // water mouth ('0,1'). 'volcano' shows the unknown-id elevation coercion to
    // 0.5, never a source (#959). Path length 3 clears the <3 rejection filter
    // exactly at the seam.
    it('generateRiversFromTerrain traces the exact downhill chain mountains->plains->water', () => {
      const terrain = expandGrid([
        '..ff..',
        'W.Mf..',
        '.ff...',
      ]);
      terrain['5,0'] = 'volcano'; // unknown id, coerced to elev 0.5
      const rivers = generateRiversFromTerrain(terrain, 6, 3);
      expect(rivers).toEqual(['2,1', '1,1', '0,1']);
    });

    // Honest zeros: falsy terrain hits the crash-guard (without it, every hex
    // lookup would TypeError), and a valid map with no mountains/hills/tundra
    // sources (all plains = 0.50, at/below the 0.6 gate) traces nothing.
    // Falsy-dimension rows are deliberately absent: getAllHexes already returns
    // [] for zero/negative dimensions (hexMapUtils.test.js T9), so the guard's
    // dimension legs are behaviorally identical to the unguarded path.
    it.each([
      ['null terrain', null, 3, 3],
      ['plains-only map', expandGrid(['.....', '.....', '.....', '.....']), 5, 4],
    ])('generateRiversFromTerrain returns [] for %s', (_label, terrain, hexCols, hexRows) => {
      expect(generateRiversFromTerrain(terrain, hexCols, hexRows)).toEqual([]);
    });
  });
});