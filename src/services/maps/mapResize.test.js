// Plan .opencode/plans/map-resize.md — the pure resize module's contract:
// geometry per direction/mode, the per-kind lane renumbering (shift / prune /
// clamp), the hex seam-blended strip generation, and every refusal. The module
// is the ONE authority for the lane — these pins are what the server route and
// the three editor toolbars all lean on.
import { describe, it, expect } from 'vitest';
import { resizeMapDocument, RESIZE_DIRECTIONS, RESIZE_MODES } from './mapResize.js';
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
  ],
  placedItems: [{ id: 'tok1', type: 'npc', gridX: 8, gridY: 9 }],
  players: [{ id: 'p1', name: 'Thorin', gridX: 39, gridY: 39 }],
  zoom: 1,
  panX: 0,
  panY: 0,
  ...over,
});

// ── enums ──────────────────────────────────────────────────────────────────

describe('resize enums', () => {
  it('exposes the four diagonal directions and the two modes', () => {
    expect(RESIZE_DIRECTIONS).toEqual(['NE', 'SE', 'SW', 'NW']);
    expect(RESIZE_MODES).toEqual(['grow', 'shrink']);
  });
});

// ── dispatch + shared refusals ─────────────────────────────────────────────

describe('resizeMapDocument dispatch and shared validation', () => {
  it('refuses an unknown direction', () => {
    const { error } = resizeMapDocument(indoorDoc(), { direction: 'N', amount: 4, mode: 'grow' });
    expect(error).toMatch(/Unknown resize direction/);
  });

  it('refuses an unknown mode', () => {
    const { error } = resizeMapDocument(indoorDoc(), { direction: 'NE', amount: 4, mode: 'expand' });
    expect(error).toMatch(/Unknown resize mode/);
  });

  it('refuses a non-positive or non-integer amount', () => {
    expect(resizeMapDocument(indoorDoc(), { direction: 'NE', amount: 0, mode: 'grow' }).error)
      .toMatch(/positive integer/);
    expect(resizeMapDocument(indoorDoc(), { direction: 'NE', amount: -2, mode: 'grow' }).error)
      .toMatch(/positive integer/);
    expect(resizeMapDocument(indoorDoc(), { direction: 'NE', amount: 2.5, mode: 'grow' }).error)
      .toMatch(/positive integer/);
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
  });

  it('does NOT touch parentHex/parentTerrain (outdoor-board coords) or the boolean flags', () => {
    const { mapData } = resizeMapDocument(indoorDoc(), { direction: 'NW', amount: 6, mode: 'grow' });
    expect(mapData.parentHex).toEqual({ col: 9, row: 9 });
    expect(mapData.parentTerrain).toBe('forest');
    expect(mapData.lighting).toBe(true);
    expect(mapData.lastKnownMode).toBe(false);
  });

  it('NW grow shifts by (+N, +N) — the hallway-extends-northwest case', () => {
    const { mapData } = resizeMapDocument(indoorDoc(), { direction: 'NW', amount: 6, mode: 'grow' });
    // 3,4 → 9,10 · 0,0 → 6,6 · 19,19 → 25,25
    expect(mapData.walls).toContain('9,10');
    expect(mapData.walls).toContain('6,6');
    expect(mapData.walls).toContain('25,25');
    expect(mapData.placedItems[0]).toMatchObject({ gridX: 11, gridY: 12 });
  });

  it('SE grow leaves content put (the strip lands south+east, dCol/dRow = 0)', () => {
    const { mapData } = resizeMapDocument(indoorDoc(), { direction: 'SE', amount: 4, mode: 'grow' });
    expect(mapData.gridSize).toBe(24);
    expect(mapData.walls).toEqual(['3,4', '0,0', '19,19']);
    expect(mapData.placedItems[0]).toMatchObject({ gridX: 5, gridY: 6 });
  });

  it('SW grow shifts cols east by (+N, 0)', () => {
    const { mapData } = resizeMapDocument(indoorDoc(), { direction: 'SW', amount: 4, mode: 'grow' });
    expect(mapData.walls).toContain('7,4'); // 3,4 → 7,4
    expect(mapData.placedItems[0]).toMatchObject({ gridX: 9, gridY: 6 });
  });

  it('shrink prunes out-of-bounds lanes and CLAMPS player tokens into the board', () => {
    const { mapData } = resizeMapDocument(indoorDoc(), { direction: 'SW', amount: 4, mode: 'shrink' });
    // SW shrink removes west cols + south rows; shift (-4, 0): '1,1' → '-3,1' pruned,
    // '19,19' → '15,19' out of the 16-row board → pruned, '0,0' → '-4,0' pruned, '3,4' → '-1,4' pruned.
    expect(mapData.gridSize).toBe(16);
    expect(mapData.walls).toEqual([]);
    // The token at 2,3 shifts to -2,3 → clamped to 0,3 (never pruned).
    expect(mapData.players[0]).toMatchObject({ gridX: 0, gridY: 3 });
  });

  it('shrink keeps in-bounds tokens and prunes only what falls out', () => {
    const { mapData } = resizeMapDocument(
      indoorDoc({ gridSize: 30, walls: ['1,1', '28,28'], players: [{ id: 'p', gridX: 1, gridY: 1 }] }),
      { direction: 'SE', amount: 2, mode: 'shrink' },
    );
    // SE shrink: shift (0,0) then prune out-of-bounds — '28,28' falls out of the
    // 28-board, '1,1' stays; the token at 1,1 is untouched.
    expect(mapData.gridSize).toBe(28);
    expect(mapData.walls).toEqual(['1,1']);
    expect(mapData.players[0]).toMatchObject({ gridX: 1, gridY: 1 });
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

  it('shrink REMOVES a building whose footprint extends past the new board (never clamps)', () => {
    // b2 at 38,38 w2 h2 straddles the edge of a 40-board; SE shrink by 4 → board 36,
    // b2 (38,38) falls entirely out → removed. b1 (5,6) stays.
    const { mapData } = resizeMapDocument(settlementDoc(), { direction: 'SE', amount: 4, mode: 'shrink' });
    expect(mapData.gridSize).toBe(36);
    expect(mapData.buildings.map(b => b.id)).toEqual(['b1']);
    // The lone-cell corner road '39,39' is out of the 36-board → dropped; rd1 survives.
    expect(mapData.roads.map(r => r.id)).toEqual(['rd1']);
    // The token at 39,39 shifts (SE: 0,0) out → pruned; the 8,9 token stays.
    expect(mapData.placedItems.map(t => t.id)).toEqual(['tok1']);
    // The player at 39,39 is CLAMPED into the 36-board, never pruned.
    expect(mapData.players[0]).toMatchObject({ gridX: 35, gridY: 35 });
  });

  it('drops a road left with zero cells on shrink but keeps one-cell runs that survive', () => {
    const { mapData } = resizeMapDocument(
      settlementDoc({ gridSize: 30, roads: [{ id: 'keep', cells: ['29,5'], width: 1, surface: 'dirt' }] }),
      { direction: 'NW', amount: 2, mode: 'shrink' },
    );
    // NW shrink shifts (+... inverse: (-2, -2)): '29,5' → '27,3' — in the 28-board → kept.
    expect(mapData.gridSize).toBe(28);
    expect(mapData.roads[0].cells).toEqual(['27,3']);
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
  it('NE grow renumbers every coordinate lane by (0, +N) and grows BOTH dimensions', () => {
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
    // Non-coordinate lanes ride through untouched.
    expect(mapData.marchingOrder).toEqual(['Thorin']);
    expect(mapData.miPerHex).toBe(6);
  });

  it('SE grow leaves content put (strip lands south+east)', () => {
    const { mapData } = resizeMapDocument(hexDoc(), { direction: 'SE', amount: 6, mode: 'grow' });
    expect(mapData.gridSize).toBe(16);
    expect(mapData.hexCols).toBe(15);
    expect(mapData.terrain['4,5']).toBe('forest');
    expect(mapData.pois[0]).toMatchObject({ col: 4, row: 5 });
    expect(mapData.partyPosition).toMatchObject({ col: 4, row: 5 });
  });

  it('NW grow shifts by (+N, +N); SW grow by (+N, 0)', () => {
    const nw = resizeMapDocument(hexDoc(), { direction: 'NW', amount: 4, mode: 'grow' }).mapData;
    expect(nw.terrain['8,9']).toBe('forest'); // 4,5 → 8,9
    const sw = resizeMapDocument(hexDoc(), { direction: 'SW', amount: 4, mode: 'grow' }).mapData;
    expect(sw.terrain['8,5']).toBe('forest'); // 4,5 → 8,5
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
    // (1,1)→(1,-3) out; (8,9)→(8,5)→clamped... trail hexes PRUNE (not clamp): (8,5) col 8 ≥ 5 → out.
    expect(mapData.travelState.visitedHexes).toEqual([]);
  });

  it('drops fitVersion + generationOpts, keeps seed and the view trio', () => {
    const { mapData } = resizeMapDocument(hexDoc(), { direction: 'SE', amount: 4, mode: 'grow' });
    expect(mapData.fitVersion).toBeUndefined();
    expect(mapData.generationOpts).toBeUndefined();
    expect(mapData.seed).toBe(42);
    expect(mapData.zoom).toBe(1);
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

  it('refuses a resize while a journey is active (trip mode, destination, or a live path)', () => {
    const base = hexDoc();
    expect(resizeMapDocument({ ...base, travelState: { travelMode: 'traveling' } }, { direction: 'SE', amount: 4, mode: 'grow' }).error)
      .toMatch(/journey in progress/);
    expect(resizeMapDocument({ ...base, travelState: { travelMode: 'inactive', destination: { col: 1, row: 1 } } }, { direction: 'SE', amount: 4, mode: 'grow' }).error)
      .toMatch(/journey in progress/);
    expect(resizeMapDocument({ ...base, travelState: { travelMode: 'inactive', path: [{ col: 1, row: 1 }] } }, { direction: 'SE', amount: 4, mode: 'shrink' }).error)
      .toMatch(/journey in progress/);
  });

  it('a trail-only document (no active trip) resizes freely', () => {
    const { mapData } = resizeMapDocument(
      hexDoc({ travelState: { travelMode: 'inactive', visitedHexes: [{ col: 2, row: 2 }] } }),
      { direction: 'SE', amount: 4, mode: 'grow' },
    );
    expect(mapData.gridSize).toBe(14);
  });

  it('refuses bounds violations and a collapsing column count', () => {
    expect(resizeMapDocument(hexDoc({ gridSize: 148 }), { direction: 'SE', amount: 4, mode: 'grow' }).error)
      .toMatch(/150-row ceiling/);
    expect(resizeMapDocument(hexDoc({ gridSize: 6 }), { direction: 'SE', amount: 2, mode: 'shrink' }).error)
      .toMatch(/5-row floor/);
    // hexCols 6 shrinking by 6 → cols 0 (rows stay ≥ 5 at 12-6=6) → refused.
    expect(resizeMapDocument(hexDoc({ hexCols: 6, gridSize: 12 }), { direction: 'SE', amount: 6, mode: 'shrink' }).error)
      .toMatch(/collapse the board's column count/);
  });

  it('refuses a document without usable grid dimensions', () => {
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
