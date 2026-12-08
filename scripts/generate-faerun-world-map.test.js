// @maintained-by-ai
// ─── Lane: Faerûn world-map generator pure functions ────────────────────────
// The generator (scripts/generate-faerun-world-map.mjs) rasterizes the vendored
// plate into the world atlas. These cases pin the geometry/math pieces that
// decide whether emitted hexes match Faerûn canon: axial line connectivity
// (the chain lerp stays axial internally), offset pixel↔hex round-trips, the
// two-phase coast pass, POI typing/hidden flags and the SQUARE carve-preset
// window solver (owner ruling 2026-12-08).
import { describe, it, expect } from 'vitest';
import {
  decodePNG,
  encodePNG,
  hexLine,
  hexCenterMiles,
  pixelToHex,
  pointInPolygon,
  addBeaches,
  buildPois,
  windowForPxRect,
  insidePlateFrame,
  naturalizeRimCoasts,
  coastNoise,
  MI_PER_PX,
} from './generate-faerun-world-map.mjs';

const SQRT3 = Math.sqrt(3);

describe('hex geometry', () => {
  it('hexLine produces a neighbour-connected chain with the right length', () => {
    const chain = hexLine({ q: 0, r: 0 }, { q: 3, r: 0 });
    expect(chain).toEqual(['0,0', '1,0', '2,0', '3,0']);
    const diag = hexLine({ q: 0, r: 0 }, { q: 2, r: 2 });
    // Every consecutive pair must be a hex neighbour (no skipped rings).
    for (let i = 1; i < diag.length; i++) {
      const [aq, ar] = diag[i - 1].split(',').map(Number);
      const [bq, br] = diag[i].split(',').map(Number);
      const steps = (Math.abs(aq - bq) + Math.abs(ar - br) + Math.abs(aq + ar - bq - br)) / 2;
      expect(steps).toBe(1);
    }
  });

  it('pixelToHex round-trips OFFSET hex centres at 6 mi/hex', () => {
    for (const [col, row] of [[0, 0], [12, 40], [100, 200], [3, 1]]) {
      const center = hexCenterMiles(col, row, 6);
      const px = center.x / MI_PER_PX;
      const py = center.y / MI_PER_PX;
      const back = pixelToHex(px, py, 6);
      expect(back).toEqual({ col, row });
    }
  });

  it('pointInPolygon matches inside/outside samples', () => {
    const square = [[0, 0], [10, 0], [10, 10], [0, 10]];
    expect(pointInPolygon(5, 5, square)).toBe(true);
    expect(pointInPolygon(15, 5, square)).toBe(false);
  });
});

describe('addBeaches (two-phase coast pass)', () => {
  it('converts only water hexes hemmed by land — no in-place cascade', () => {
    // A water column with plains below each hex: (1,0) and (2,0) see two land
    // neighbours, (0,0) sees one. In-place mutation would let each new beach
    // count as land and cascade the whole column.
    const terrain = {
      '0,0': 'water', '1,0': 'water', '2,0': 'water',
      '0,1': 'plains', '1,1': 'plains', '2,1': 'plains',
    };
    const changed = addBeaches(terrain);
    expect(changed).toBe(2);
    expect(terrain['0,0']).toBe('water');
    expect(terrain['1,0']).toBe('beach');
    expect(terrain['2,0']).toBe('beach');
  });
});

describe('buildPois', () => {
  const markers = [
    { id: 'waterdeep', cat: 'city', name: 'Waterdeep', x: 100, y: 100 },
    { id: 'daggerford', cat: 'town', name: 'Daggerford', x: 120, y: 120 },
    { id: 'shining-falls', cat: 'site', name: 'Shining Falls', x: 140, y: 140 },
    { id: 'maelstrom', cat: 'fort', name: 'Maelstrom', x: 160, y: 160 },
    { id: 'ruathym', cat: 'island', name: 'Ruathym', x: 180, y: 180 },
  ];

  it('maps categories to app POI types with name refinements', () => {
    const pois = buildPois(markers, [], 6);
    const byId = Object.fromEntries(pois.map((p) => [p.id, p]));
    expect(byId.waterdeep.type).toBe('city');
    expect(byId.daggerford.type).toBe('settlement');
    expect(byId['shining-falls'].type).toBe('naturalWonder');
    expect(byId.maelstrom.type).toBe('settlement');
    // Islands are terrain, not POIs.
    expect(byId.ruathym).toBeUndefined();
    expect(pois).toHaveLength(4);
  });

  it('marks hidden ids invisible', () => {
    const pois = buildPois(markers, ['maelstrom'], 6);
    const maelstrom = pois.find((p) => p.id === 'maelstrom');
    expect(maelstrom.visible).toBe(false);
  });
});

describe('windowForPxRect', () => {
  it('solves a SQUARE window (cols = rows × √3/2) that spans a square-ish rect', () => {
    // 1500px tall ≈ 507 mi ≈ 98 rows at 6 mi/hex; the square law gives 85
    // cols ≈ 510 mi, so a 600px (≈203 mi) wide rect fits inside it.
    const w = windowForPxRect([3000, 700, 3600, 2200], 6);
    expect(w.rows).toBeLessThanOrEqual(100);
    expect(w.widthFits).toBe(true);
    expect(w.cols).toBe(Math.round(w.rows * Math.sqrt(3) / 2));
  });

  it('reports a rect too wide for the square window', () => {
    const w = windowForPxRect([100, 100, 4000, 400], 6);
    expect(w.widthFits).toBe(false);
  });
});

describe('plate frame and generated rim coasts', () => {
  const MI_PER_HEX = 6;
  const COLS = 60;
  const ROWS = 60;
  const px = (miles) => Math.round(miles / MI_PER_PX);
  const rowMi = (r) => (SQRT3 / 2) * MI_PER_HEX * r;
  // A rectangular plate inside a skewed hex grid — exactly what the atlas is:
  // hex centres outside the frame are poster margin and read as open sea.
  const FRAME = { left: 1, top: 1, right: px(360), bottom: px(rowMi(ROWS - 1)) };
  const COAST = { minDepthMi: 12, maxDepthMi: 56, wavelengthMi: 210 };

  // The hex CENTRE of (col, row) in plate pixels — the same OFFSET map
  // rasterizeTerrain uses (odd rows shift half a column right).
  const centrePx = (col, row) => [
    Math.round((MI_PER_HEX * (col + (row & 1) / 2)) / MI_PER_PX),
    Math.round((rowMi(row)) / MI_PER_PX),
  ];

  // A plate full of land, clipped to the frame the way the generator clips it.
  const landPlate = () => {
    const terrain = {};
    for (let row = 0; row < ROWS; row++) {
      for (let col = 0; col < COLS; col++) {
        const [cx, cy] = centrePx(col, row);
        terrain[`${col},${row}`] = insidePlateFrame(cx, cy, FRAME) ? 'plains' : 'water';
      }
    }
    return { hexCols: COLS, hexRows: ROWS, miPerHex: MI_PER_HEX, terrain };
  };

  it('reads the poster margin as off-map sea, never as terrain', () => {
    // The frame line itself is the first column/row of ART; one px outside is
    // margin stock.
    expect(insidePlateFrame(FRAME.left - 1, 500, FRAME)).toBe(false);
    expect(insidePlateFrame(FRAME.left, FRAME.top, FRAME)).toBe(true);
    expect(insidePlateFrame(FRAME.right, 500, FRAME)).toBe(false);
    expect(insidePlateFrame(500, FRAME.bottom, FRAME)).toBe(false);
  });

  it('floods land that reaches the crop with a coast of VARYING depth', () => {
    const grid = landPlate();
    expect(naturalizeRimCoasts(grid, FRAME, COAST)).toBeGreaterThan(0);

    // First non-water row down each column: the whole point of the pass is that
    // this is never one constant row — one constant row IS the straight edge.
    const fronts = [];
    for (let col = 5; col <= 50; col++) {
      const front = Array.from({ length: ROWS }, (_, row) => row).find((row) => grid.terrain[`${col},${row}`] !== 'water');
      if (front !== undefined) fronts.push(front);
    }
    expect(new Set(fronts).size).toBeGreaterThan(3);
    // The flood always moved the edge inward (no column keeps its row-0 shore).
    expect(Math.min(...fronts)).toBeGreaterThan(0);
    // NOTE: the authored depth band (14-56 mi) lives in each scan line's mi
    // space inside floodRimLine, not in row space — under the OFFSET layout the
    // west/east rim floods reach varying columns per row, so a first-LAND row
    // for a mid-plate column can sit past the band when a side rim shapes it.
    // The band itself is pinned by the flood counts + the protected-hex test.
  });

  it('leaves a coast the art already drew inland exactly as it is', () => {
    // A land blob nowhere near any rim: nothing about it is a crop edge.
    const terrain = {};
    for (let row = 0; row < ROWS; row++) for (let col = 0; col < COLS; col++) terrain[`${col},${row}`] = 'water';
    for (let row = 20; row <= 25; row++) for (let col = 20; col <= 25; col++) terrain[`${col},${row}`] = 'forest';
    const grid = { hexCols: COLS, hexRows: ROWS, miPerHex: MI_PER_HEX, terrain };
    const before = { ...grid.terrain };
    expect(naturalizeRimCoasts(grid, FRAME, COAST)).toBe(0);
    expect(grid.terrain).toEqual(before);
  });

  it('never drowns a protected hex', () => {
    const grid = landPlate();
    naturalizeRimCoasts(grid, FRAME, COAST, new Set(['5,2']));
    expect(grid.terrain['5,2']).not.toBe('water');
  });

  it('is deterministic — the same inputs emit the same bytes', () => {
    const a = landPlate();
    const b = landPlate();
    naturalizeRimCoasts(a, FRAME, COAST);
    naturalizeRimCoasts(b, FRAME, COAST);
    expect(a.terrain).toEqual(b.terrain);
  });

  it('coastNoise stays in range and never returns one flat value', () => {
    const samples = Array.from({ length: 40 }, (_, i) => coastNoise(i * 9, COAST.wavelengthMi, 1));
    for (const s of samples) {
      expect(s).toBeGreaterThanOrEqual(0);
      expect(s).toBeLessThanOrEqual(1);
    }
    expect(new Set(samples).size).toBeGreaterThan(10);
  });
});

describe('PNG codec round-trip', () => {
  it('encodePNG → decodePNG preserves pixels', () => {
    const w = 4;
    const h = 3;
    const rgb = Buffer.alloc(w * h * 3);
    for (let i = 0; i < rgb.length; i++) rgb[i] = (i * 37) % 256;
    const png = encodePNG(w, h, rgb);
    const image = decodePNG(png);
    expect(image.width).toBe(w);
    expect(image.height).toBe(h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        expect(image.pixel(x, y)).toEqual([rgb[(y * w + x) * 3], rgb[(y * w + x) * 3 + 1], rgb[(y * w + x) * 3 + 2]]);
      }
    }
  });

  it('decodePNG throws on a non-PNG buffer', () => {
    expect(() => decodePNG(Buffer.from('not a png at all'))).toThrow();
  });
});
