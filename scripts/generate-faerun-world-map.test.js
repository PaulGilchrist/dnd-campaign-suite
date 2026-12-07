// @maintained-by-ai
// ─── Lane: Faerûn world-map generator pure functions ────────────────────────
// The generator (scripts/generate-faerun-world-map.mjs) rasterizes the vendored
// plate into the world atlas. These cases pin the geometry/math pieces that
// decide whether emitted hexes match Faerûn canon: axial line connectivity,
// pixel↔hex round-trips, the two-phase coast pass, POI typing/hidden flags and
// the carve-preset window solver.
import { describe, it, expect } from 'vitest';
import {
  decodePNG,
  encodePNG,
  hexLine,
  hexCenterMiles,
  pixelToHex,
  pointInPolygon,
  addBeaches,
  padToTwoByOne,
  buildPois,
  windowForPxRect,
  MI_PER_PX,
} from './generate-faerun-world-map.mjs';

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

  it('pixelToHex round-trips hex centres at 6 mi/hex', () => {
    for (const [q, r] of [[0, 0], [12, 40], [100, 200], [3, 1]]) {
      const center = hexCenterMiles(q, r, 6);
      const px = center.x / MI_PER_PX;
      const py = center.y / MI_PER_PX;
      const back = pixelToHex(px, py, 6);
      expect(back).toEqual({ q, r });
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

describe('padToTwoByOne', () => {
  it('pads the east with water until cols = 2 × rows, without mutating', () => {
    const grid = { hexCols: 4, hexRows: 3, terrain: { '0,0': 'plains', '3,2': 'water' } };
    const padded = padToTwoByOne(grid);
    expect(padded.hexCols).toBe(6);
    expect(padded.hexRows).toBe(3);
    expect(padded.terrain['4,0']).toBe('water');
    expect(padded.terrain['5,2']).toBe('water');
    expect(padded.terrain['0,0']).toBe('plains');
    expect(Object.keys(padded.terrain)).toHaveLength(2 + 2 * 3);
    expect(Object.keys(grid.terrain)).toHaveLength(2);
  });

  it('returns an already-2:1 grid untouched', () => {
    const grid = { hexCols: 6, hexRows: 3, terrain: { '0,0': 'plains' } };
    expect(padToTwoByOne(grid)).toBe(grid);
  });
});

describe('windowForPxRect', () => {
  it('solves a 2:1 window that spans the rect', () => {
    // 1500px tall ≈ 507 mi ≈ 98 rows at 6 mi/hex; 1800px wide ≈ 608 mi ≤ 196 cols.
    const w = windowForPxRect([3000, 700, 4800, 2200], 6);
    expect(w.rows).toBeLessThanOrEqual(100);
    expect(w.widthFits).toBe(true);
    expect(w.cols).toBe(w.rows * 2);
  });

  it('reports a rect too wide for the 2:1 grid', () => {
    const w = windowForPxRect([100, 100, 4000, 400], 6);
    expect(w.widthFits).toBe(false);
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
