// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 20:38:37
// Plan .opencode/plans/map-resize.md — the pure resize module's contract:
// geometry per direction/mode, the per-kind lane renumbering (shift / prune /
// clamp), the hex seam-blended strip generation, and every refusal. The module
// is the ONE authority for the lane — these pins are what the server route and
// the three editor toolbars all lean on.
import { describe, it, expect } from 'vitest';
import { resizeMapDocument } from './mapResize.js';
import { hexKey, getAllHexes, offsetNeighbors } from './hexMapUtils.js';

// ── fixtures ───────────────────────────────────────────────────────────────

const indoorDoc = (over = {}) => ({
  type: 'indoor',
  gridSize: 20,
  walls: ['3,4', '0,0', '19,19'],
  revealed: ['1,1', '5,5'],
  placedItems: [{ id: 'i1', type: 'npc', gridX: 5, gridY: 6, name: 'Goblin' }],
  items: [{ id: 'legacy1', gridX: 2, gridY: 3 }],
  pois: [{ id: 'poi1', type: 'landmark', gridX: 7, gridY: 8, label: 'Shrine' }],
  players: [{ id: 'p1', name: 'Thorin', gridX: 2, gridY: 3 }],
  terrain: { '4,4': 'rough' },
  rooms: [{ rect: { x: 1, y: 2, w: 3, h: 3 } }],
  fog: [],
  paintCells: [],
  parentHex: { col: 9, row: 9 },
  parentTerrain: 'forest',
  lighting: true,
  lastKnownMode: false,
  zoom: 1,
  panX: 0,
  panY: 0,
  ...over,
});

// A generated-map-shaped outdoor fixture: FULL water ring on the border (the
// generator's frameWithWater law) + one interior forest, so the seam pass has
// a real coastline to continue.
const hexDoc = (over = {}) => {
  const cols = 9;
  const rows = 10;
  const terrain = {};
  for (const { col, row } of getAllHexes(cols, rows)) {
    const edge = col === 0 || col === cols - 1 || row === 0 || row === rows - 1;
    terrain[hexKey(col, row)] = edge ? 'water' : 'plains';
  }
  terrain['4,5'] = 'forest';
  return {
    type: 'outdoor',
    gridSize: rows,
    hexCols: cols,
    miPerHex: 6,
    terrain,
    pois: [{ id: 'city1', type: 'city', label: 'Luskan', col: 4, row: 5 }],
    roads: [{ id: 'r1', hexes: ['1,1', '2,2', '3,3'] }],
    rivers: ['5,5', '5,6'],
    partyPosition: { col: 4, row: 5 },
    travelState: { travelMode: 'inactive', visitedHexes: [{ col: 2, row: 2 }], visitedPois: ['city1'] },
    marchingOrder: ['Thorin'],
    weather: null,
    seed: 42,
    generationOpts: { mode: 'terrain', gridSize: rows, seed: 42 },
    fitVersion: 2,
    zoom: 1,
    panX: 0,
    panY: 0,
    ...over,
  };
};

const settlementDoc = (over = {}) => ({
  type: 'settlement',
  gridSize: 40,
  feetPerCell: 10,
  buildings: [
    { id: 'b1', type: 'inn', name: 'INN', x: 5, y: 6, w: 3, h: 2 },
    { id: 'b2', type: 'house', x: 38, y: 38, w: 2, h: 2 }, // straddles the SE edge
  ],
  roads: [
    { id: 'rd1', cells: ['10,10', '11,10', '12,10'], width: 1, surface: 'dirt' },
    { id: 'rd2', cells: ['39,39'], width: 1, surface: 'cobble' }, // lone cell in the corner
    { id: 'rd3', cells: ['20,20'], width: 1, surface: 'dirt' }, // lone cell well inside
  ],
  placedItems: [{ id: 'tok1', type: 'npc', gridX: 8, gridY: 9 }],
  players: [{ id: 'p1', name: 'Thorin', gridX: 39, gridY: 39 }],
  zoom: 1,
  panX: 0,
  panY: 0,
  ...over,
});

// ── dispatch + shared refusals ─────────────────────────────────────────────

describe('resizeMapDocument dispatch and shared validation', () => {
  it('refuses an unknown direction, mode, or a non-positive/non-integer amount', () => {
    expect(resizeMapDocument(indoorDoc(), { direction: 'N', amount: 4, mode: 'grow' }).error)
      .toMatch(/Unknown resize direction/);
    expect(resizeMapDocument(indoorDoc(), { direction: 'NE', amount: 4, mode: 'expand' }).error)
      .toMatch(/Unknown resize mode/);
    for (const amount of [0, -2, 2.5]) {
      expect(resizeMapDocument(indoorDoc(), { direction: 'NE', amount, mode: 'grow' }).error)
        .toMatch(/positive integer/);
    }
  });

  it('refuses a document of an unknown or missing kind', () => {
    expect(resizeMapDocument({ type: 'dungeon', gridSize: 20 }, { direction: 'NE', amount: 4, mode: 'grow' }).error)
      .toMatch(/Only outdoor, indoor and settlement/);
    expect(resizeMapDocument({ gridSize: 20 }, { direction: 'NE', amount: 4, mode: 'grow' }).error)
      .toMatch(/missing a type/);
  });

  it('never mutates the input document', () => {
    const doc = indoorDoc();
    const snapshot = JSON.parse(JSON.stringify(doc));
    resizeMapDocument(doc, { direction: 'NE', amount: 4, mode: 'grow' });
    expect(doc).toEqual(snapshot);
  });
});

// ── indoor ─────────────────────────────────────────────────────────────────

describe('indoor resize', () => {
  it('NE grow shifts every grid lane by (0, +N) and keeps the board square', () => {
    const { mapData } = resizeMapDocument(indoorDoc(), { direction: 'NE', amount: 5, mode: 'grow' });
    expect(mapData.gridSize).toBe(25);
    // NE: dCol 0, dRow +5 — walls shift down only.
    expect(mapData.walls).toEqual(['3,9', '0,5', '19,24']);
    expect(mapData.revealed).toEqual(['1,6', '5,10']);
    expect(mapData.placedItems[0]).toMatchObject({ gridX: 5, gridY: 11 });
    expect(mapData.items[0]).toMatchObject({ gridX: 2, gridY: 8 });
    // Indoor POI rows address gridX/gridY (NOT the outdoor col/row shape).
    expect(mapData.pois[0]).toMatchObject({ gridX: 7, gridY: 13 });
    expect(mapData.players[0]).toMatchObject({ gridX: 2, gridY: 8 });
    expect(mapData.terrain).toEqual({ '4,9': 'rough' });
    // Legacy room rows nest the coordinates under `rect`.
    expect(mapData.rooms[0].rect).toMatchObject({ x: 1, y: 7, w: 3, h: 3 });
    // parentHex/parentTerrain address the PARENT OUTDOOR board's hex grid, not
    // this board's — a resize must never touch them; the boolean flags ride
    // through, as does the view trio.
    expect(mapData.parentHex).toEqual({ col: 9, row: 9 });
    expect(mapData.parentTerrain).toBe('forest');
    expect(mapData.lighting).toBe(true);
    expect(mapData.lastKnownMode).toBe(false);
    expect(mapData).toMatchObject({ zoom: 1, panX: 0, panY: 0 });
  });

  // NE is covered in full detail by the test above; the remaining directions
  // pin each direction's distinct delta.
  it.each([
    // [direction, amount, new gridSize, expected token position]
    ['NW', 6, 26, { gridX: 11, gridY: 12 }], // strip north+west → content down+east (+N, +N)
    ['SE', 4, 24, { gridX: 5, gridY: 6 }], // strip south+east → content put (0, 0)
    ['SW', 4, 24, { gridX: 9, gridY: 6 }], // strip south+west → content east (+N, 0)
  ])('grow %s shifts the grid lanes by that direction\'s delta', (direction, amount, gridSize, token) => {
    const { mapData } = resizeMapDocument(indoorDoc(), { direction, amount, mode: 'grow' });
    expect(mapData.gridSize).toBe(gridSize);
    expect(mapData.placedItems[0]).toMatchObject(token);
  });

  it('shrink prunes out-of-bounds lanes and CLAMPS player tokens, keeping in-bounds ones', () => {
    const { mapData } = resizeMapDocument(indoorDoc(), { direction: 'SW', amount: 4, mode: 'shrink' });
    // SW shrink shifts (-4, 0): every wall falls out of the 16-board → pruned.
    expect(mapData.gridSize).toBe(16);
    expect(mapData.walls).toEqual([]);
    // The token at 2,3 shifts to -2,3 → clamped to 0,3 (never pruned)...
    expect(mapData.players[0]).toMatchObject({ gridX: 0, gridY: 3 });
    // ...while an in-bounds item (5,6 → 1,6) is kept as-is.
    expect(mapData.placedItems[0]).toMatchObject({ gridX: 1, gridY: 6 });
  });

  it('refuses to drop below the 5-cell floor or past the 150-cell ceiling', () => {
    expect(resizeMapDocument(indoorDoc({ gridSize: 6 }), { direction: 'NE', amount: 2, mode: 'shrink' }).error)
      .toMatch(/5-cell floor/);
    expect(resizeMapDocument(indoorDoc({ gridSize: 148 }), { direction: 'NE', amount: 4, mode: 'grow' }).error)
      .toMatch(/150-cell ceiling/);
  });

  it('drops the generation stamp and keeps the seed', () => {
    const { mapData } = resizeMapDocument(
      indoorDoc({ seed: 9, generationOpts: { mode: 'dungeon', gridSize: 20, seed: 9 } }),
      { direction: 'NE', amount: 4, mode: 'grow' },
    );
    expect(mapData.generationOpts).toBeUndefined();
    expect(mapData.seed).toBe(9);
  });

  it('preserves malformed rows and non-array lanes untouched', () => {
    const { mapData } = resizeMapDocument(
      indoorDoc({ walls: ['3,4', 'junk', 42, null], fog: null, rooms: 'nope' }),
      { direction: 'NE', amount: 4, mode: 'grow' },
    );
    expect(mapData.walls).toEqual(['3,8', 'junk', 42, null]);
    expect(mapData.fog).toBeNull();
    expect(mapData.rooms).toBe('nope');
  });
});

// ── settlement ─────────────────────────────────────────────────────────────

describe('settlement resize', () => {
  it('NE grow shifts buildings/roads/tokens by (0, +N)', () => {
    const { mapData } = resizeMapDocument(settlementDoc(), { direction: 'NE', amount: 5, mode: 'grow' });
    expect(mapData.gridSize).toBe(45);
    expect(mapData.buildings[0]).toMatchObject({ x: 5, y: 11 });
    expect(mapData.roads[0].cells).toEqual(['10,15', '11,15', '12,15']);
    expect(mapData.placedItems[0]).toMatchObject({ gridX: 8, gridY: 14 });
    expect(mapData.players[0]).toMatchObject({ gridX: 39, gridY: 44 });
  });

  it('shrink removes straddling buildings and zero-cell roads, prunes tokens, clamps players', () => {
    // b2 at 38,38 w2 h2 straddles the edge of a 40-board; SE shrink by 4 → board 36,
    // b2 (38,38) falls entirely out → removed. b1 (5,6) stays.
    const { mapData } = resizeMapDocument(settlementDoc(), { direction: 'SE', amount: 4, mode: 'shrink' });
    expect(mapData.gridSize).toBe(36);
    expect(mapData.buildings.map(b => b.id)).toEqual(['b1']);
    // rd2's lone corner cell '39,39' falls out of the 36-board → road left with zero
    // cells → dropped; rd1 survives; rd3's lone in-bounds cell survives as a one-cell run.
    expect(mapData.roads.map(r => r.id)).toEqual(['rd1', 'rd3']);
    expect(mapData.roads[1].cells).toEqual(['20,20']);
    // The token at 39,39 shifts (SE: 0,0) out → pruned; the 8,9 token stays.
    expect(mapData.placedItems.map(t => t.id)).toEqual(['tok1']);
    // The player at 39,39 is CLAMPED into the 36-board, never pruned.
    expect(mapData.players[0]).toMatchObject({ gridX: 35, gridY: 35 });
  });

  it('honors the 20..120 settlement bounds', () => {
    expect(resizeMapDocument(settlementDoc({ gridSize: 21 }), { direction: 'NE', amount: 2, mode: 'shrink' }).error)
      .toMatch(/20-cell settlement floor/);
    expect(resizeMapDocument(settlementDoc({ gridSize: 118 }), { direction: 'NE', amount: 4, mode: 'grow' }).error)
      .toMatch(/120-cell settlement ceiling/);
  });
});

// ── outdoor hex ────────────────────────────────────────────────────────────

describe('hex resize lane shifts', () => {
  it('NE grow renumbers every coordinate lane by (0, +N), grows BOTH dimensions, and drops the stale stamps', () => {
    const { mapData } = resizeMapDocument(hexDoc(), { direction: 'NE', amount: 4, mode: 'grow' });
    expect(mapData.gridSize).toBe(14);
    expect(mapData.hexCols).toBe(13);
    // The interior forest moved down 4 rows; its old key now holds the value of
    // whatever old hex shifted into it (the board is densely keyed — old (4,1)
    // was 'plains' and now sits at 4,5).
    expect(mapData.terrain['4,9']).toBe('forest');
    expect(mapData.terrain['4,5']).toBe('plains');
    // POIs / party / trail all shifted with the board.
    expect(mapData.pois[0]).toMatchObject({ col: 4, row: 9 });
    expect(mapData.partyPosition).toMatchObject({ col: 4, row: 9 });
    expect(mapData.travelState.visitedHexes[0]).toMatchObject({ col: 2, row: 6 });
    // Roads/rivers shifted too.
    expect(mapData.roads[0].hexes).toEqual(['1,5', '2,6', '3,7']);
    expect(mapData.rivers).toEqual(['5,9', '5,10']);
    // Non-coordinate lanes ride through untouched; the generation stamp is stale
    // after a resize (a re-roll would revert the growth) and the fit stamp too.
    expect(mapData.marchingOrder).toEqual(['Thorin']);
    expect(mapData.miPerHex).toBe(6);
    expect(mapData.fitVersion).toBeUndefined();
    expect(mapData.generationOpts).toBeUndefined();
    expect(mapData.seed).toBe(42);
  });

  // NE is covered in full detail by the test above; the remaining directions
  // pin each direction's distinct delta.
  it.each([
    // [direction, amount, expected forest key, gridSize, hexCols]
    ['NW', 4, '8,9', 14, 13], // strip north+west → content down+east (+N, +N)
    ['SE', 4, '4,5', 14, 13], // strip south+east → content put (0, 0)
    ['SW', 4, '8,5', 14, 13], // strip south+west → content east (+N, 0)
  ])('grow %s renumbers the board by that direction\'s delta', (direction, amount, forestKey, gridSize, hexCols) => {
    const { mapData } = resizeMapDocument(hexDoc(), { direction, amount, mode: 'grow' });
    expect(mapData.gridSize).toBe(gridSize);
    expect(mapData.hexCols).toBe(hexCols);
    expect(mapData.terrain[forestKey]).toBe('forest');
  });

  it('shrink prunes out-of-bounds hexes and drops road chains left under 2 hexes', () => {
    // A road hugging the north edge: shrinking north removes it to stubs.
    const doc = hexDoc({
      roads: [{ id: 'edge', hexes: ['2,0', '3,1'] }, { id: 'safe', hexes: ['4,5', '4,6'] }],
    });
    const { mapData } = resizeMapDocument(doc, { direction: 'NE', amount: 4, mode: 'shrink' });
    expect(mapData.gridSize).toBe(6);
    expect(mapData.hexCols).toBe(5);
    // 'edge' shifted by (0,-4): '2,-4'/'3,-3' → out → chain < 2 → dropped.
    expect(mapData.roads.map(r => r.id)).toEqual(['safe']);
    // 'safe' (4,5)/(4,6) shifted to (4,1)/(4,2) — in the 5×6 board → kept.
    expect(mapData.roads[0].hexes).toEqual(['4,1', '4,2']);
  });

  it('CLAMPS the party pin into a shrunk board (it may never end up off-board)', () => {
    const { mapData } = resizeMapDocument(
      hexDoc({ partyPosition: { col: 8, row: 9 } }),
      { direction: 'NE', amount: 4, mode: 'shrink' },
    );
    // (8,9) shifted by (0,-4) → (8,5) → clamped to col 4 (newHexCols 5), row 5.
    expect(mapData.partyPosition).toMatchObject({ col: 4, row: 5 });
  });

  it('prunes out-of-bounds trail hexes on shrink (the persistent journey memory)', () => {
    const { mapData } = resizeMapDocument(
      hexDoc({ travelState: { travelMode: 'inactive', visitedHexes: [{ col: 1, row: 1 }, { col: 8, row: 9 }] } }),
      { direction: 'NE', amount: 4, mode: 'shrink' },
    );
    // (1,1)→(1,-3) out; (8,9)→(8,5) col 8 ≥ 5 → out. Trail hexes PRUNE (not clamp).
    expect(mapData.travelState.visitedHexes).toEqual([]);
  });
});

describe('hex resize refusals', () => {
  it('refuses an ODD amount with the 2-row-period wording (the carve law)', () => {
    const { error } = resizeMapDocument(hexDoc(), { direction: 'NE', amount: 5, mode: 'grow' });
    expect(error).toMatch(/EVEN steps/);
    expect(error).toMatch(/2-row period/);
  });

  it('refuses the atlas-locked maps with the adjacent-sections reasoning', () => {
    const { error } = resizeMapDocument(hexDoc({ worldAtlas: 'faerun-world', displayName: 'Faerûn — World Map' }), { direction: 'NE', amount: 4, mode: 'grow' });
    expect(error).toMatch(/carved from the faerun-world world atlas/);
    expect(error).toMatch(/cannot be grown or shrunk/);
  });

  it('refuses a resize while a journey is active (trip mode or destination) but a trail-only — or legacy path-only — doc resizes freely', () => {
    const base = hexDoc();
    // The refusal copy is the reworked journey gate (owner ruling 2026-12-27:
    // the old `path` clause is GONE with the manual-step model).
    const traveling = resizeMapDocument({ ...base, travelState: { travelMode: 'traveling' } }, { direction: 'SE', amount: 4, mode: 'grow' }).error;
    expect(traveling).toMatch(/journey in progress/);
    expect(traveling).toMatch(/end travel \(close travel mode\) or retire the trip/);
    expect(resizeMapDocument({ ...base, travelState: { travelMode: 'inactive', destination: { col: 1, row: 1 } } }, { direction: 'SE', amount: 4, mode: 'grow' }).error)
      .toMatch(/journey in progress/);
    // The manual-step migration (owner ruling 2026-12-27): a doc whose ONLY
    // active-trip signal is a legacy `path` no longer refuses — hasActiveTrip
    // is travel-mode non-inactive OR destination non-null, and the path bytes
    // are dead data the loader ignores. The shrink succeeds.
    const pathOnly = resizeMapDocument(
      hexDoc({ travelState: { travelMode: 'inactive', path: [{ col: 1, row: 1 }] } }),
      { direction: 'SE', amount: 4, mode: 'shrink' },
    );
    expect(pathOnly.error).toBeUndefined();
    expect(pathOnly.mapData.gridSize).toBe(6);
    // The contrast: a recorded journey trail with no active trip is not a gate.
    const { mapData } = resizeMapDocument(
      hexDoc({ travelState: { travelMode: 'inactive', visitedHexes: [{ col: 2, row: 2 }] } }),
      { direction: 'SE', amount: 4, mode: 'grow' },
    );
    expect(mapData.gridSize).toBe(14);
  });

  it('refuses bounds violations, a collapsing column count, and unusable grid dimensions', () => {
    expect(resizeMapDocument(hexDoc({ gridSize: 148 }), { direction: 'SE', amount: 4, mode: 'grow' }).error)
      .toMatch(/150-row ceiling/);
    expect(resizeMapDocument(hexDoc({ gridSize: 6 }), { direction: 'SE', amount: 2, mode: 'shrink' }).error)
      .toMatch(/5-row floor/);
    // hexCols 6 shrinking by 6 → cols 0 (rows stay ≥ 5 at 12-6=6) → refused.
    expect(resizeMapDocument(hexDoc({ hexCols: 6, gridSize: 12 }), { direction: 'SE', amount: 6, mode: 'shrink' }).error)
      .toMatch(/collapse the board's column count/);
    expect(resizeMapDocument({ type: 'outdoor', terrain: {} }, { direction: 'SE', amount: 4, mode: 'grow' }).error)
      .toMatch(/no usable grid dimensions/);
  });
});

// ── hex growth terrain blending ────────────────────────────────────────────

describe('hex growth terrain blending', () => {
  const grown = () => resizeMapDocument(hexDoc(), { direction: 'NE', amount: 4, mode: 'grow' }).mapData;

  it('fills the entire L-shaped strip (no blank hexes)', () => {
    const t = grown().terrain;
    for (const { col, row } of getAllHexes(13, 14)) {
      expect(t[hexKey(col, row)], `hex ${col},${row} missing`).toBeDefined();
    }
  });

  it('is deterministic — the same document + operation yields byte-identical terrain', () => {
    expect(JSON.stringify(grown().terrain)).toBe(JSON.stringify(grown().terrain));
    // A different direction on the same doc yields a different strip.
    const se = resizeMapDocument(hexDoc(), { direction: 'SE', amount: 4, mode: 'grow' }).mapData.terrain;
    expect(JSON.stringify(se)).not.toBe(JSON.stringify(grown().terrain));
  });

  it('NEVER modifies an old hex — every stored value survives at its shifted position', () => {
    const doc = hexDoc();
    const t = grown().terrain;
    for (const [key, value] of Object.entries(doc.terrain)) {
      const [col, row] = key.split(',').map(Number);
      expect(t[hexKey(col, row + 4)], `old hex ${key} (${value})`).toBe(value);
    }
  });

  it('continues the water ring exactly one ring into the strip (the seam pass)', () => {
    const t = grown().terrain;
    // Old row 0 (water) now sits at row 4; the seam row 3 — adjacent to it —
    // continues water across the full width.
    for (let col = 0; col < 9; col++) {
      expect(t[hexKey(col, 3)], `seam hex ${col},3`).toBe('water');
    }
    // The old east ring (col 8) now at col 8; the new col 9 seam continues water.
    for (let row = 4; row < 14; row++) {
      expect(t[hexKey(9, row)], `east seam hex 9,${row}`).toBe('water');
    }
  });

  it('applies the beach law to NEW hexes only — land touching water becomes beach', () => {
    const t = grown().terrain;
    for (const { col, row } of getAllHexes(13, 14)) {
      // Old-board hexes are exempt (never modified — pinned above).
      if (row >= 4 && row < 14 && col >= 0 && col < 9) continue;
      const value = t[hexKey(col, row)];
      expect(value).toBeDefined();
      if (value === 'water' || value === 'beach') continue;
      const touchesWater = offsetNeighbors(col, row)
        .some(n => n.col >= 0 && n.col < 13 && n.row >= 0 && n.row < 14 && t[hexKey(n.col, n.row)] === 'water');
      if (touchesWater) {
        expect(value, `new land hex ${col},${row} touching water`).toBe('beach');
      }
    }
  });

  it('does not water-frame the new outer edge (expansion continues the world outward)', () => {
    const t = grown().terrain;
    // Row 0 of the new board is the far north edge — the generator's frame is
    // a fresh-island artifact; the strip must NOT be a solid water border.
    let waterCount = 0;
    for (let col = 0; col < 13; col++) {
      if (t[hexKey(col, 0)] === 'water') waterCount++;
    }
    expect(waterCount).toBeLessThan(13);
  });
});