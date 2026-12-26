import { getAllHexes, hexKey, offsetNeighbors } from './hexMapUtils.js';
import { TERRAIN_TYPES, hexColsForSquare } from '../../config/outdoorConfig.js';

const VALID_TERRAIN_IDS = new Set(TERRAIN_TYPES.map(t => t.id));

// Square-board law (plan hex-offset-rectangular-map.md §5=C): a generated
// board derives its column count from gridSize through hexColsForSquare
// (cols = rows × √3/2), and every hex address is an OFFSET (col, row) key.
export function generateHexTerrain({ gridSize = 30, seed, weights } = {}) {
  if (!Number.isInteger(gridSize) || gridSize < 1) {
    return { terrain: {}, rivers: [] };
  }

  const hexCols = hexColsForSquare(gridSize);
  const hexRows = gridSize;

  const effectiveSeed = seed !== undefined ? seed : Math.floor(Math.random() * 100000);

  const baseResolution = Math.max(4, Math.floor(gridSize / 3));

  const octaves = [
    { amplitude: 1.0, frequency: 1 },
    { amplitude: 0.5, frequency: 2 },
    { amplitude: 0.25, frequency: 4 },
  ];

  const elevationOctaveGrids = octaves.map((oct, i) =>
    buildNoiseGrid(baseResolution * oct.frequency, effectiveSeed, 1, i)
  );
  const moistureOctaveGrids = octaves.map((oct, i) =>
    buildNoiseGrid(baseResolution * oct.frequency, effectiveSeed, 2, i)
  );

  const allHexes = getAllHexes(hexCols, hexRows);
  const terrain = {};
  const elevationMap = {};
  const moistureMap = {};

  for (const { col, row } of allHexes) {
    const elevation = sampleFractal({ octaveGrids: elevationOctaveGrids, octaves, col, row, hexCols, hexRows, baseResolution });
    const moisture = sampleFractal({ octaveGrids: moistureOctaveGrids, octaves, col, row, hexCols, hexRows, baseResolution });
    const key = hexKey(col, row);
    elevationMap[key] = elevation;
    moistureMap[key] = moisture;
    terrain[key] = elevationMoistureToTerrain(elevation, moisture);
  }

  frameWithWater(terrain, hexCols, hexRows);
  applyBeaches(terrain, hexCols, hexRows);
  fillLakes(terrain, elevationMap, hexCols, hexRows);
  const rivers = generateRivers(elevationMap, moistureMap, terrain, hexCols, hexRows);

  if (weights && typeof weights === 'object' && Object.keys(weights).length > 0) {
    applyWeights(terrain, weights, allHexes, effectiveSeed);
  }

  return { terrain, rivers, seed: effectiveSeed };
}

const TERRAIN_ELEVATION = {
  water: 0.15,
  swamp: 0.30,
  beach: 0.38,
  plains: 0.50,
  desert: 0.50,
  hills: 0.65,
  forest: 0.65,
  mountains: 0.82,
  tundra: 0.90,
};

// Terrain-only river derivation over a STORED (already offset-keyed) terrain
// map — the migration/regeneration seam that re-derives rivers from whatever
// board survives a crop or re-label. Callers pass the board's ACTUAL column
// count (a doc's hexCols, which for the 2:1 Faerûn overview is not the
// square-law derivation).
export function generateRiversFromTerrain(terrain, hexCols, hexRows) {
  if (!terrain || !hexCols || !hexRows) return [];

  const allHexes = getAllHexes(hexCols, hexRows);
  const elevationMap = {};

  for (const { col, row } of allHexes) {
    const key = hexKey(col, row);
    const type = terrain[key];
    elevationMap[key] = TERRAIN_ELEVATION[type] !== undefined ? TERRAIN_ELEVATION[type] : 0.5;
  }

  return generateRivers(elevationMap, null, terrain, hexCols, hexRows);
}

// Reusable noise sampler (plan map-resize.md): the generator's own octave
// math exposed as a factory so the hex resize lane can grow a map's terrain
// strip with the SAME elevation/moisture character the generator ships —
// one build per resize call (the octave grids are built once), then a cheap
// sample(col, row) per hex. Normalized over the GIVEN board dimensions, so
// a caller sizing it to a GROWN board gets a coherent field spanning the
// whole new extent (the strip samples its edge of the field). Determinism:
// same dimensions + seed → identical grids (mulberry32, no wall-clock).
export function createTerrainNoiseSampler({ hexCols, hexRows, seed }) {
  const baseResolution = Math.max(4, Math.floor(Math.max(hexCols, hexRows) / 3));

  const octaves = [
    { amplitude: 1.0, frequency: 1 },
    { amplitude: 0.5, frequency: 2 },
    { amplitude: 0.25, frequency: 4 },
  ];

  const elevationOctaveGrids = octaves.map((oct, i) =>
    buildNoiseGrid(baseResolution * oct.frequency, seed, 1, i)
  );
  const moistureOctaveGrids = octaves.map((oct, i) =>
    buildNoiseGrid(baseResolution * oct.frequency, seed, 2, i)
  );

  return {
    sample(col, row) {
      const elevation = sampleFractal({ octaveGrids: elevationOctaveGrids, octaves, col, row, hexCols, hexRows, baseResolution });
      const moisture = sampleFractal({ octaveGrids: moistureOctaveGrids, octaves, col, row, hexCols, hexRows, baseResolution });
      return { elevation, moisture };
    },
  };
}

function mulberry32(seed) {
  return function next() {
    seed |= 0;
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildNoiseGrid(resolution, seed, channel, octaveIndex) {
  const size = resolution + 1;
  const grid = [];
  for (let cy = 0; cy < size; cy++) {
    const row = [];
    for (let cx = 0; cx < size; cx++) {
      const cellSeed = seed + cx * 1000 + cy * 10000 + channel * 100000 + octaveIndex * 1000000;
      const rng = mulberry32(cellSeed >>> 0);
      row.push(rng());
    }
    grid.push(row);
  }
  return grid;
}

function sampleNoiseGrid(grid, col, row, hexCols, hexRows) {
  const resolution = grid.length - 1;
  const x = hexCols > 1 ? col / (hexCols - 1) : 0.5;
  const y = hexRows > 1 ? row / (hexRows - 1) : 0.5;
  const gx = x * resolution;
  const gy = y * resolution;
  const cx = Math.min(Math.floor(gx), resolution);
  const cy = Math.min(Math.floor(gy), resolution);
  const fx = gx - cx;
  const fy = gy - cy;
  const nx = Math.min(cx + 1, resolution);
  const ny = Math.min(cy + 1, resolution);
  const c00 = grid[cy][cx];
  const c10 = grid[cy][nx];
  const c01 = grid[ny][cx];
  const c11 = grid[ny][nx];
  const top = c00 + (c10 - c00) * fx;
  const bottom = c01 + (c11 - c01) * fx;
  return top + (bottom - top) * fy;
}

function sampleFractal({ octaveGrids, octaves, col, row, hexCols, hexRows, baseResolution }) {
  let value = 0;
  for (let i = 0; i < octaveGrids.length; i++) {
    const grid = octaveGrids[i];
    const { amplitude, frequency } = octaves[i];
    const effectiveSize = Math.max(Math.max(hexCols, hexRows), baseResolution * frequency + 1);
    value += sampleNoiseGrid(grid, col * frequency, row * frequency, effectiveSize, effectiveSize) * amplitude;
  }
  const maxPossible = octaves.reduce((s, o) => s + o.amplitude, 0);
  return value / maxPossible;
}

export function elevationMoistureToTerrain(elevation, moisture) {
  if (elevation > 0.85) {
    return 'tundra';
  }

  // High ground is mountains regardless of moisture (#1171: the old
  // moisture>0.4 branch returned 'mountains' both ways — dead condition,
  // collapsed honestly, not a feature gap: the elevation-only tiers here
  // mirror the >0.85 tundra ice-cap tier, and outdoorConfig ships no
  // dry-alpine biome id to distinguish the dry arm. The moisture axis
  // re-enters below at elevation <= 0.70; the 0.70 threshold itself still
  // gates mountains-vs-hills/forest/plains and is byte-pinned by the
  // seed-42 golden grid in hexTerrainGenerator.test.js T1.)
  if (elevation > 0.70) {
    return 'mountains';
  }

  if (elevation > 0.55) {
    if (moisture > 0.6) return 'forest';
    if (moisture > 0.3) return 'hills';
    return 'plains';
  }

  if (elevation > 0.45) {
    if (moisture > 0.7) return 'forest';
    if (moisture > 0.4) return 'hills';
    if (moisture > 0.2) return 'plains';
    return 'desert';
  }

  if (elevation > 0.28) {
    if (moisture > 0.6) return 'swamp';
    if (moisture > 0.3) return 'plains';
    return 'desert';
  }

  return 'water';
}

function isOnEdge(col, row, hexCols, hexRows) {
  return col === 0 || col === hexCols - 1 || row === 0 || row === hexRows - 1;
}

function inBounds(col, row, hexCols, hexRows) {
  return col >= 0 && col < hexCols && row >= 0 && row < hexRows;
}

function frameWithWater(terrain, hexCols, hexRows) {
  for (let row = 0; row < hexRows; row++) {
    for (let col = 0; col < hexCols; col++) {
      if (isOnEdge(col, row, hexCols, hexRows)) {
        terrain[hexKey(col, row)] = 'water';
      }
    }
  }
}

function applyBeaches(terrain, hexCols, hexRows) {
  for (let row = 0; row < hexRows; row++) {
    for (let col = 0; col < hexCols; col++) {
      const key = hexKey(col, row);
      if (terrain[key] === 'water') continue;
      const neighbors = offsetNeighbors(col, row);
      for (const n of neighbors) {
        if (!inBounds(n.col, n.row, hexCols, hexRows)) continue;
        if (terrain[hexKey(n.col, n.row)] === 'water') {
          terrain[key] = 'beach';
          break;
        }
      }
    }
  }
}

function floodLowGround(terrain, elevationMap, visited, hexCols, hexRows) {
  const waterThreshold = 0.4;
  for (let row = 0; row < hexRows; row++) {
    for (let col = 0; col < hexCols; col++) {
      const key = hexKey(col, row);
      if (terrain[key] === 'water') continue;
      if (visited.has(key)) continue;
      const elev = elevationMap[key];
      if (elev != null && elev < waterThreshold) {
        terrain[key] = 'water';
      }
    }
  }
}

function fillLakes(terrain, elevationMap, hexCols, hexRows) {
  const visited = new Set();
  const queue = [];

  for (let row = 0; row < hexRows; row++) {
    for (let col = 0; col < hexCols; col++) {
      if (!isOnEdge(col, row, hexCols, hexRows)) continue;
      const key = hexKey(col, row);
      if (terrain[key] !== 'water' && !visited.has(key)) {
        queue.push(key);
        visited.add(key);
      }
    }
  }

  while (queue.length > 0) {
    const current = queue.shift();
    const [col, row] = current.split(',').map(Number);
    const neighbors = offsetNeighbors(col, row);
    for (const n of neighbors) {
      if (!inBounds(n.col, n.row, hexCols, hexRows)) continue;
      const nk = hexKey(n.col, n.row);
      if (visited.has(nk)) continue;
      if (terrain[nk] === 'water') continue;
      queue.push(nk);
      visited.add(nk);
    }
  }

  floodLowGround(terrain, elevationMap, visited, hexCols, hexRows);
}

function isValidRiverSource(elev, moist, terrainType) {
  if (moist !== null) return elev > 0.6 && moist > 0.65;
  return elev > 0.6 && (terrainType === 'mountains' || terrainType === 'hills' || terrainType === 'tundra');
}

function generateRivers(elevationMap, moistureMap, terrain, hexCols, hexRows) {
  const riverHexes = new Set();
  const candidates = [];

  for (let row = 0; row < hexRows; row++) {
    for (let col = 0; col < hexCols; col++) {
      const key = hexKey(col, row);
      const moist = moistureMap !== null ? moistureMap[key] : null;
      if (isValidRiverSource(elevationMap[key], moist, terrain[key])) {
        candidates.push({ col, row, moisture: moist || 0.5 });
      }
    }
  }

  candidates.sort((a, b) => b.moisture - a.moisture);

  const maxRivers = Math.max(2, Math.floor(hexRows / 8));
  const taken = new Set();

  for (const source of candidates) {
    if (riverHexes.size >= maxRivers * 5) break;
    const sk = hexKey(source.col, source.row);
    if (taken.has(sk)) continue;

    const path = traceRiver({ startCol: source.col, startRow: source.row, elevationMap, terrain, hexCols, hexRows });
    if (path.length < 3) continue;

    for (const h of path) {
      riverHexes.add(h);
      taken.add(h);
    }
  }

  return Array.from(riverHexes);
}

function traceRiver({ startCol, startRow, elevationMap, terrain, hexCols, hexRows }) {
  const path = [];
  const visited = new Set();
  let col = startCol;
  let row = startRow;
  const maxSteps = (hexCols + hexRows) * 2;

  for (let step = 0; step < maxSteps; step++) {
    const key = hexKey(col, row);
    if (visited.has(key)) break;
    visited.add(key);
    path.push(key);

    const terrainType = terrain[key];
    if (terrainType === 'water') break;

    const neighbors = offsetNeighbors(col, row);
    let lowest = null;
    let lowestElev = Infinity;

    for (const n of neighbors) {
      if (!inBounds(n.col, n.row, hexCols, hexRows)) continue;
      const nk = hexKey(n.col, n.row);
      if (visited.has(nk)) continue;
      const elev = elevationMap[nk];
      if (elev != null && elev < lowestElev) {
        lowestElev = elev;
        lowest = n;
      }
    }

    if (!lowest || lowestElev >= elevationMap[hexKey(col, row)]) break;

    col = lowest.col;
    row = lowest.row;
  }

  return path;
}

function applyWeights(terrain, weights, allHexes, seed) {
  const rng = mulberry32((seed + 999999) >>> 0);

  for (const { col, row } of allHexes) {
    const key = hexKey(col, row);
    const current = terrain[key];
    const w = weights[current];

    if (w !== undefined && VALID_TERRAIN_IDS.has(current) && w < 1.0) {
      if (rng() > w) {
        const neighbors = offsetNeighbors(col, row).filter(n =>
          terrain[hexKey(n.col, n.row)] !== undefined
        );
        if (neighbors.length > 0) {
          const chosen = neighbors[Math.floor(rng() * neighbors.length)];
          terrain[key] = terrain[hexKey(chosen.col, chosen.row)];
        }
      }
    }
  }

  for (const { col, row } of allHexes) {
    const key = hexKey(col, row);
    const current = terrain[key];
    const neighbors = offsetNeighbors(col, row);

    for (const n of neighbors) {
      const nk = hexKey(n.col, n.row);
      if (terrain[nk] === undefined) continue;

      const terrainType = terrain[nk];
      const w = weights[terrainType];

      if (w !== undefined && VALID_TERRAIN_IDS.has(terrainType) && w > 1.0 && terrainType !== current) {
        const probability = Math.min((w - 1.0) * 0.4, 0.5);
        if (rng() < probability) {
          terrain[key] = terrainType;
        }
      }
    }
  }
}