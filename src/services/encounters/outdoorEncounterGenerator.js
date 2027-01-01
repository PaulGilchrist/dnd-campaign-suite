import { shipSceneArt, shipSpawnCells, shipLocalToBoard } from './shipDeckLayout.js';

function mulberry32(seed) {
  let t = seed + 0x6d2b79f5;
  return function () {
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashSeed(col, row) {
  return ((col + 13) * 7919 + (row + 7) * 6271) >>> 0;
}

const BIOME_FEATURES = {
  forest: {
    features: [
      { type: 'spruce', weight: 25, label: 'Spruce', minDist: 2 },
      { type: 'pine', weight: 20, label: 'Pine', minDist: 2 },
      { type: 'oak', weight: 15, label: 'Oak', minDist: 2 },
      { type: 'boulderA', weight: 8, label: 'Boulder', minDist: 1 },
      { type: 'boulderB', weight: 7, label: 'Boulder', minDist: 1 },
      { type: 'bush', weight: 25, label: 'Bush', minDist: 1 },
    ],
    density: 0.06,
    bgFill: '#2D5E37',
  },
  plains: {
    features: [
      { type: 'oak', weight: 10, label: 'Oak', minDist: 2 },
      { type: 'maple', weight: 5, label: 'Maple', minDist: 2 },
      { type: 'spruce', weight: 5, label: 'Spruce', minDist: 2 },
      { type: 'boulderA', weight: 15, label: 'Boulder', minDist: 2 },
      { type: 'boulderB', weight: 10, label: 'Boulder', minDist: 2 },
      { type: 'bush', weight: 55, label: 'Bush', minDist: 1 },
    ],
    density: 0.02,
    bgFill: '#7A9B6A',
  },
  mountains: {
    features: [
      { type: 'boulderA', weight: 35, label: 'Boulder', minDist: 1 },
      { type: 'boulderB', weight: 35, label: 'Boulder', minDist: 1 },
      { type: 'spruce', weight: 10, label: 'Spruce', minDist: 2 },
      { type: 'pine', weight: 5, label: 'Pine', minDist: 2 },
      { type: 'bush', weight: 15, label: 'Bush', minDist: 1 },
    ],
    density: 0.05,
    bgFill: '#6F6F62',
  },
  hills: {
    features: [
      { type: 'boulderA', weight: 20, label: 'Boulder', minDist: 2 },
      { type: 'boulderB', weight: 20, label: 'Boulder', minDist: 2 },
      { type: 'oak', weight: 15, label: 'Oak', minDist: 2 },
      { type: 'maple', weight: 5, label: 'Maple', minDist: 2 },
      { type: 'bush', weight: 40, label: 'Bush', minDist: 1 },
    ],
    density: 0.03,
    bgFill: '#6B8E50',
  },
  swamp: {
    features: [
      { type: 'willow', weight: 20, label: 'Willow', minDist: 2 },
      { type: 'oak', weight: 15, label: 'Oak', minDist: 2 },
      { type: 'maple', weight: 15, label: 'Maple', minDist: 2 },
      { type: 'boulderB', weight: 10, label: 'Boulder', minDist: 1 },
      { type: 'bush', weight: 40, label: 'Bush', minDist: 1 },
    ],
    density: 0.06,
    bgFill: '#4A6B3A',
  },
  desert: {
    features: [
      { type: 'boulderA', weight: 25, label: 'Boulder', minDist: 2 },
      { type: 'boulderB', weight: 25, label: 'Boulder', minDist: 2 },
      { type: 'bush', weight: 50, label: 'Bush', minDist: 1 },
    ],
    density: 0.015,
    bgFill: '#C4B080',
  },
  tundra: {
    features: [
      { type: 'boulderA', weight: 35, label: 'Boulder', minDist: 2 },
      { type: 'boulderB', weight: 35, label: 'Boulder', minDist: 2 },
      { type: 'spruce', weight: 15, label: 'Spruce', minDist: 2 },
      { type: 'bush', weight: 15, label: 'Bush', minDist: 1 },
    ],
    density: 0.02,
    bgFill: '#8CA0A0',
  },
  beach: {
    features: [
      { type: 'boulderA', weight: 20, label: 'Boulder', minDist: 2 },
      { type: 'boulderB', weight: 20, label: 'Boulder', minDist: 2 },
      { type: 'oak', weight: 15, label: 'Oak', minDist: 2 },
      { type: 'maple', weight: 10, label: 'Maple', minDist: 2 },
      { type: 'bush', weight: 35, label: 'Bush', minDist: 1 },
    ],
    density: 0.025,
    bgFill: '#D4C080',
  },
  water: {
    // Underwater-encounters Phase 1: the seabed scatter. Sea-item species
    // (propGeometry SEA_ITEM_TYPES) replace the old empty blue grid; weights
    // favor kelp/debris (common seabed flora and rubble) with the wreck the
    // rare set-piece. bgFill is the SUBMERGED blue (deeper than the surface
    // water tone) so a swimming encounter reads as underwater.
    features: [
      { type: 'kelp', weight: 30, label: 'Kelp', minDist: 1 },
      { type: 'coral', weight: 22, label: 'Coral', minDist: 1 },
      { type: 'debris', weight: 25, label: 'Seabed Debris', minDist: 1 },
      { type: 'seaStack', weight: 13, label: 'Sea Stack', minDist: 2 },
      { type: 'wreck', weight: 10, label: 'Shipwreck', minDist: 3 },
    ],
    density: 0.025,
    bgFill: '#1E4A6E',
  },
};

function pickWeighted(features, rng) {
  const total = features.reduce((s, f) => s + f.weight, 0);
  let roll = rng() * total;
  for (const f of features) {
    roll -= f.weight;
    if (roll <= 0) return f;
  }
  return features[features.length - 1];
}

function findPlacement(gridSize, taken, minDist, rng, maxAttempts) {
  const center = Math.floor(gridSize / 2);
  const clearRadius = 4;
  const clearMin = center - clearRadius;
  const clearMax = center + clearRadius;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const gx = Math.floor(rng() * (gridSize - 2)) + 1;
    const gy = Math.floor(rng() * (gridSize - 2)) + 1;

    if (gx >= clearMin && gx <= clearMax && gy >= clearMin && gy <= clearMax) continue;

    const key = `${gx},${gy}`;
    if (taken.has(key)) continue;

    let tooClose = false;
    for (const [tx, ty] of taken) {
      const dx = gx - Number(tx);
      const dy = gy - Number(ty);
      if (Math.sqrt(dx * dx + dy * dy) < minDist) {
        tooClose = true;
        break;
      }
    }
    if (tooClose) continue;

    return { gx, gy, key };
  }
  return null;
}

export function generateOutdoorEncounter(terrainType, gridSize, marchingOrder, col, row) {
  const seed = hashSeed(col, row);
  const rng = mulberry32(seed);
  const biome = BIOME_FEATURES[terrainType] || BIOME_FEATURES.plains;

  const taken = new Set();
  const placedItems = [];
  const features = biome.features;

  if (features.length > 0) {
    const totalCells = gridSize * gridSize;
    let itemCount = Math.round(totalCells * biome.density);
    itemCount = Math.max(Math.min(itemCount, 60), 4);

    let itemIdCounter = 0;
    for (let i = 0; i < itemCount; i++) {
      const feature = pickWeighted(features, rng);
      const result = findPlacement(gridSize, taken, feature.minDist, rng, 20);
      if (!result) continue;

      taken.add(result.key);
      placedItems.push({
        id: `${feature.type}-${itemIdCounter++}`,
        type: feature.type,
        // P1-11: human-readable label for the 2D title/tooltip lane
        // (placedItemLabel reads item.name first — "Willow (12,4)", not
        // "willow (12,4)").
        name: feature.label,
        gridX: result.gx,
        gridY: result.gy,
        visible: true,
      });
    }
  }

  const center = Math.floor(gridSize / 2);
  const players = marchingOrder.map((name, i) => {
    const offX = i % 3;
    const offY = Math.floor(i / 3);
    return {
      id: name.toLowerCase().replace(/\s+/g, '-'),
      name,
      gridX: center - 1 + offX,
      gridY: center - 1 + offY,
    };
  });

  return {
    type: 'indoor',
    parentTerrain: terrainType,
    parentHex: { col, row },
    // Underwater-encounters Phase 2: the scene-kind discriminator. 'water' hexes
    // are 'underwater' (swimming); every other biome is a plain 'biome'. The
    // boat/deck case is a SEPARATE generator (generateShipDeckEncounter) that
    // stamps sceneKind 'shipDeck'. Movement + rendering read this one field.
    sceneKind: terrainType === 'water' ? 'underwater' : 'biome',
    gridSize,
    walls: [],
    placedItems,
    players,
    fog: [],
    zoom: 1,
    panX: 0,
    panY: 0,
    bgFill: biome.bgFill,
  };
}

// Underwater-encounters Phase 2: the SHIP-DECK encounter scene (owner scenario
// #1; decisions locked 2026-12-31, PIVOTED the same day: the ship is a
// Blender-rendered top-down SPRITE (scripts/map-art/ship_deck.py) placed on an
// all-water map. Wall-hulls were abandoned because a wall always fills a full
// grid square — a smooth hull outline is impossible with them. The sprite draws
// above the water bgFill and BELOW the app's grid lines, so measurement and
// token placement keep working on the deck cells; sceneKind 'shipDeck' gives
// full walk aboard (moveModeCtx onBoat). Layout single source:
// services/encounters/shipDeckLayout.js. Phase 3 adds the surrounding water
// ring + deck/water monster zoning.
export function generateShipDeckEncounter(gridSize, marchingOrder, col, row) {
  const sceneArt = shipSceneArt(gridSize);
  const players = shipSpawnCells(marchingOrder.length).map((cell, i) => {
    const at = shipLocalToBoard(cell.x, cell.y, sceneArt);
    const name = marchingOrder[i];
    return { id: name.toLowerCase().replace(/\s+/g, '-'), name, gridX: at.gridX, gridY: at.gridY };
  });

  return {
    type: 'indoor',
    parentTerrain: 'water',
    parentHex: { col, row },
    sceneKind: 'shipDeck',
    gridSize,
    walls: [],
    sceneArt,
    placedItems: [],
    players,
    fog: [],
    zoom: 1,
    panX: 0,
    panY: 0,
    // The sea the ship sails: the WHOLE board is water (the same one-uniform-
    // bgFill mechanism as the Phase-1 underwater scene); the ship sprite carries
    // the deck read above it, and the app grid lines draw on top of both.
    bgFill: '#356090',
  };
}
