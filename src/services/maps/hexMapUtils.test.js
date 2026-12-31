// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-11
// Lane: pure hex math/layout for pointy-top OFFSET (odd-r) grids — the app's
// canonical coordinate (plan hex-offset-rectangular-map.md §3): offset storage
// + rendering, axial game-logic primitives kept behind conversion wrappers.
// SOLE OWNER — verified by consumer census: sibling tests import these
// functions as helpers or mock them; none re-assert their unit behavior.
// Production consumers cite here for hex arithmetic and keep their own integration bytes:
//   hexTerrainGenerator.js ................. getAllHexes/hexKey/offsetNeighbors consumption
//   travelService.js ....................... hexKey/offsetDistance/offsetNeighbors consumption
//   HexMap/TerrainLayer/HexGridLayer/PartyMarkerLayer ... render hexToPixel/hexToSVGPath bytes
//   RiverLayer/RoadLayer .test.jsx ....... pin descriptor pass-through; use this file as the
//                                          oracle for converted path bytes ("internals owned here")
//   useHexHover.test.js .................. mocks pixelToHexSnapped; snap behavior owned here
//   usePoiManagement.test.js ............. findHexPath/isRoadConnectable integration only
// Pinned: key bytes + inverse, offset<->axial round-trip identity (the safety net for every
// conversion seam — a wrong conversion breaks travel SILENTLY), pixel<->hex goldens (0-is-data,
// signed coords), board-aware pixelToHex (full-sweep center round-trip, rim clamp goldens,
// out-of-band null — T3b), cube-rounding incl. all three correction arms + exact-tie rows, seeded
// nearest-center fuzz invariant (T4b), exact ordered neighbor sets (axial primitive + offset
// wrapper), distance tables, golden hexagon corners/path bytes, RECTANGLE grid enumeration +
// dimensions, winding-hash goldens (asymmetric, linear, default 5), road-connectable truth
// table, A* goldens (open run, cheapest lane around water with unknown-id ?? 2 coercion,
// out-of-bounds null), orderHexPath walk + edge shapes + cycle termination, decomposeHexChain
// branch/cycle corridor coverage (T22), descriptor bytes + windingWaypoints shape law.
import { describe, it, expect, vi } from 'vitest';
import { mulberry32 } from './rng.js';
import { HEX_SIZE } from '../../config/outdoorConfig.js';
import {
  hexKey,
  parseHexKey,
  isValidHexKey,
  hexToPixel,
  pixelToAxial,
  hexRound,
  pixelToHexSnapped,
  pixelToHex,
  hexNeighbors,
  offsetNeighbors,
  offsetToAxial,
  axialToOffset,
  hexDistance,
  offsetDistance,
  hexCornerOffset,
  hexCorners,
  hexToSVGPath,
  getAllHexes,
  getHexGridPixelDimensions,
  windingOffset,
  isRoadConnectable,
  findHexPath,
  orderHexPath,
  decomposeHexChain,
  buildWindingPathDescriptor,
  windingWaypoints,
} from './hexMapUtils.js';

describe('hexMapUtils', () => {
  // T1 — key format bytes, parsed back exactly (0 is data).
  it.each([
    ['0,0', 0, 0],
    ['-1,-2', -1, -2],
    ['999,-42', 999, -42],
  ])('hexKey/parseHexKey roundtrip on "%s" <-> (%i,%i)', (key, col, row) => {
    expect(hexKey(col, row)).toBe(key);
    expect(parseHexKey(key)).toEqual({ col, row });
  });

  // T1c — offset<->axial ROUND-TRIP IDENTITY in both directions, including
  // negative rows (two's-complement parity). A wrong conversion breaks travel
  // silently; this is the safety net every seam rides.
  it.each([
    [0, 0], [1, 0], [0, 1], [3, 2], [45, 12], [-1, -2], [999, -42], [-7, 5], [6, -7],
  ])('offsetToAxial/axialToOffset round-trip on (%i,%i) in both directions', (col, row) => {
    const ax = offsetToAxial(col, row);
    const back = axialToOffset(ax.q, ax.r);
    expect(back).toEqual({ col, row });
    expect(offsetToAxial(back.col, back.row)).toEqual(ax);
    // The offset projection and the converted-axial projection land on the
    // SAME pixel — the lattice is one set, two labelings.
    const size = 30;
    const off = hexToPixel(col, row, size);
    const axialPixel = { x: size * Math.sqrt(3) * (ax.q + ax.r / 2), y: size * 1.5 * ax.r };
    expect(off.x).toBeCloseTo(axialPixel.x, 9);
    expect(off.y).toBeCloseTo(axialPixel.y, 9);
  });

  // T1b — stored docs can drift (object rows, junk strings); the validator
  // screens and parseHexKey fails SOFT (null + console.error) instead of
  // throwing a TypeError that hard-locks the map editor behind the
  // ErrorBoundary (backlog 2026-11-02 BD).
  it.each([
    ['an object row', { q: 1, r: 2 }],
    ['a null row', null],
    ['undefined', undefined],
    ['a number', 7],
    ['a comma-less string', 'abc'],
    ['a missing part', '1'],
    ['a trailing comma', '1,'],
    ['non-numeric parts', 'a,b'],
    ['fractional parts', '1.5,2'],
    ['an array row', ['1', '2']],
  ])('isValidHexKey rejects %s and parseHexKey returns null without throwing', (_label, key) => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(isValidHexKey(key)).toBe(false);
    expect(parseHexKey(key)).toBeNull();
    expect(errSpy).toHaveBeenCalledTimes(1); // logged fail-soft, never silent
    errSpy.mockRestore();
  });

  it('isValidHexKey accepts the exact integer-key space the writers produce', () => {
    for (const key of ['0,0', '7,2', '-1,-2', '999,-42', ' 3,4 ']) {
      expect(isValidHexKey(key)).toBe(true);
    }
  });

  // T2 — pointy-top OFFSET->pixel bytes (the rectangle projection). (col,row)
  // chosen so an axis swap, a missing half-hex odd-row shift, or a leftover
  // cumulative r/2 shear term changes every non-origin byte.
  it.each([
    [0, 0, 30, 0, 0],
    [1, 0, 30, 51.96152422706631, 0],
    [0, 1, 30, 25.980762113533157, 45],
    [1, 1, 30, 77.94228634059947, 45],
    [-2, 3, 20, -51.96152422706631, 90],
    [3, 2, 30, 155.88457268119893, 90],
  ])('hexToPixel(%i,%i,size %i) lands on golden center', (col, row, size, x, y) => {
    const p = hexToPixel(col, row, size);
    expect(p.x).toBeCloseTo(x, 9);
    expect(p.y).toBeCloseTo(y, 9);
  });

  // T3 — pixel->fractional-axial inverse of the lattice plus honest fractional
  // coercion: a point off-center stays fractional until pixelToHexSnapped
  // rounds it to the nearest OFFSET hex (cube-round, then relabel).
  it.each([
    [0, 0, 30, { q: 0, r: 0 }, { col: 0, row: 0 }],
    [51.96152422706631, 0, 30, { q: 1, r: 0 }, { col: 1, row: 0 }],
    [25.980762113533157, 45, 30, { q: 0, r: 1 }, { col: 0, row: 1 }],
    [77.94228634059947, 45, 30, { q: 1, r: 1 }, { col: 1, row: 1 }],
    [70, 50, 30, { q: 0.7915950725535715, r: 1.111111111111111 }, { col: 1, row: 1 }],
  ])('pixelToAxial(%s,%s) inverts to %j and pixelToHexSnapped to %j', (x, y, size, frac, snapped) => {
    const f = pixelToAxial(x, y, size);
    expect(f.q).toBeCloseTo(frac.q, 9);
    expect(f.r).toBeCloseTo(frac.r, 9);
    expect(pixelToHexSnapped(x, y, size)).toEqual(snapped);
  });

  // T3b — pixelToHex: the BOARD-AWARE picking inverse (plan 3d-gameplay
  // Phase 1; hex3dScene._pickHexFromEvent's math). THE LAW: centers
  // round-trip through hexToPixel at the canonical HEX_SIZE; points over the
  // board rectangle always answer a board hex (chamfered corners included);
  // up to half a hex beyond the rectangle the nearest EDGE hex clamps;
  // beyond the band the answer is an honest null (never a clamp-to-edge lie).
  describe('pixelToHex (board-aware picking inverse)', () => {
    const cols = 6;
    const rows = 4;
    const dims = getHexGridPixelDimensions(cols, rows, HEX_SIZE);
    const inBoard = (hex) => hex !== null
      && hex.col >= 0 && hex.col < cols && hex.row >= 0 && hex.row < rows;
    const isEdge = (hex) => inBoard(hex)
      && (hex.col === 0 || hex.col === cols - 1 || hex.row === 0 || hex.row === rows - 1);

    it('round-trips EVERY hex center (corners + odd-row shifts) back to its own hex', () => {
      for (const { col, row } of getAllHexes(cols, rows)) {
        const p = hexToPixel(col, row, HEX_SIZE);
        expect(pixelToHex(p.x, p.y, cols, rows), `center of ${col},${row}`).toEqual({ col, row });
      }
    });

    it('answers a board hex for points over the rectangle — chamfered corners included', () => {
      // The rectangle's corners sit in the chamfered corner region (inside
      // the rectangle, outside every hexagon) — still a board hex, never null.
      expect(pixelToHex(dims.offsetX, dims.offsetY, cols, rows)).toEqual({ col: 0, row: 0 });
      expect(pixelToHex(dims.offsetX + dims.width, dims.offsetY + dims.height, cols, rows))
        .toEqual({ col: cols - 1, row: rows - 1 });
      expect(inBoard(pixelToHex(dims.centerX, dims.centerY, cols, rows))).toBe(true);
    });

    it('clamps points up to half a hex beyond the rectangle to the nearest edge hex', () => {
      // West rim at the row-0 line: 5px outside, nearest center is (0,0).
      expect(pixelToHex(dims.offsetX - 5, 0, cols, rows)).toEqual({ col: 0, row: 0 });
      // Exactly at the band edge (inclusive): still clamped.
      expect(pixelToHex(dims.offsetX - HEX_SIZE / 2, 0, cols, rows)).toEqual({ col: 0, row: 0 });
      // South rim: 5px below the last row clamps to the bottom-row hex
      // (2,3) — the nearest odd-row center below the board's middle.
      expect(pixelToHex(dims.centerX, dims.offsetY + dims.height + 5, cols, rows))
        .toEqual({ col: 2, row: rows - 1 });
      // Every in-band rim probe answers an EDGE hex — the clamp never
      // fabricates an interior pick from outside the board.
      expect(isEdge(pixelToHex(dims.offsetX - 5, dims.centerY, cols, rows))).toBe(true);
      expect(isEdge(pixelToHex(dims.offsetX + dims.width + 5, dims.centerY, cols, rows))).toBe(true);
      expect(isEdge(pixelToHex(dims.centerX, dims.offsetY - 5, cols, rows))).toBe(true);
    });

    it('answers null beyond the half-hex band (honest absence) and for an empty board', () => {
      expect(pixelToHex(dims.offsetX - HEX_SIZE / 2 - 0.001, 0, cols, rows)).toBeNull();
      expect(pixelToHex(dims.offsetX - HEX_SIZE * 2, dims.centerY, cols, rows)).toBeNull();
      expect(pixelToHex(dims.centerX, dims.offsetY - HEX_SIZE * 2, cols, rows)).toBeNull();
      expect(pixelToHex(1e6, 1e6, cols, rows)).toBeNull();
      expect(pixelToHex(0, 0, 0, 0)).toBeNull();
    });
  });

  // T4 — cube-rounding bytes: q-leg correction, r-leg correction,
  // rounding ties, and integer passthrough. Replaces the old vacuous
  // "constraint" test that self-compared s = -q-r tautologically.
  // Tie rows (fix#hexRound): the old strict-greater dq/dr/ds chain left
  // exact ties uncorrected and leaked cube-inconsistent triples, e.g.
  // (-2.6,1.2) -> rounded cube {-3,1,1} sum -1; canonical cube_round snaps
  // s by constraint. Tie axial {q,r} bytes match the old code (s was never
  // returned) — these rows pin the canonical tie outputs byte-exactly and
  // the q+r+s===0 invariant is guarded permanently in T4b.
  it.each([
    [0.33, 0.33, { q: 0, r: 0 }],
    [0.6, 0.3, { q: 1, r: 0 }], // q residual largest -> rq recomputed from s
    [-1.6, 0.3, { q: -1, r: 0 }], // signed q correction
    [0.3, -1.6, { q: 0, r: -1 }], // r residual largest -> rr recomputed from s
    [1.9, -0.6, { q: 2, r: -1 }], // both corrected legs nonzero
    [2, -3, { q: 2, r: -3 }], // integers pass through untouched
    [-2.6, 1.2, { q: -3, r: 1 }], // cited tie leak: old triple {-3,1,1} sum -1 -> snaps rs to 2
    [0.5, -1, { q: 1, r: -1 }], // exact binary tie dq==ds==0.5, dr=0 -> s snapped
    [-3.5, 2, { q: -3, r: 2 }], // exact tie, negative q leg: old triple {-3,2,2} sum 1
    [-4.5, -1, { q: -4, r: -1 }], // exact tie mirrored to q leg, negative quadrant
    [-2.5, -4, { q: -2, r: -4 }], // exact tie, both axes negative
    [0.5, 0.5, { q: 1, r: 0 }], // dq==dr==0.5 tie resolved inside the strict dr>ds arm
  ])('hexRound(%s,%s) resolves to %j', (q, r, expected) => {
    expect(hexRound(q, r)).toEqual(expected);
  });

  // T4b — permanent rounding-invariant guard (#1348-structural): for EVERY
  // rounded point the output is an integer pair and the snapped hex center is
  // a nearest Euclidean center (Voronoi oracle, computed independently of the
  // rounding chain). The q+r+s===0 cube constraint needs no assertion here:
  // s is DEFINED as -q-r, so any pair satisfies it tautologically — the
  // nearest-center property is the real invariant the rounding chain owes.
  // Seeded deterministic mulberry32 fuzz (200 draws, shared rng.js) — no raw
  // Math.random (fix#169 discipline) — plus exact-boundary tie lattices (.5
  // and .25 offsets where residuals tie in binary and the pre-fix strict
  // chain fell through uncorrected).
  it('hexRound fuzz + boundary lattice: every output is an integer nearest-center', () => {
    const rand = mulberry32(0x9e3779b9);
    const check = (q, r) => {
      const { q: rq, r: rr } = hexRound(q, r);
      expect(Number.isInteger(rq)).toBe(true);
      expect(Number.isInteger(rr)).toBe(true);
      // Voronoi oracle: no integer hex center in a +/-2 window is nearer.
      // The fractional input is AXIAL (hexRound's space), so the point and
      // the window centers use the axial projection; the output rides the
      // production offset projection of the rounded cell's offset label —
      // byte-identical pixels by the round-trip identity (T1c).
      const axialPixel = (aq, ar) => ({ x: Math.sqrt(3) * (aq + ar / 2), y: 1.5 * ar });
      const px = axialPixel(q, r);
      let min = Infinity;
      for (let dq = -2; dq <= 2; dq++) {
        for (let dr = -2; dr <= 2; dr++) {
          const off = axialToOffset(rq + dq, rr + dr);
          const c = hexToPixel(off.col, off.row, 1);
          const d = Math.hypot(c.x - px.x, c.y - px.y);
          if (d < min) min = d;
        }
      }
      const snappedOffset = axialToOffset(rq, rr);
      const out = hexToPixel(snappedOffset.col, snappedOffset.row, 1);
      expect(Math.hypot(out.x - px.x, out.y - px.y)).toBeLessThanOrEqual(min + 1e-9);
    };
    for (let i = 0; i < 200; i++) {
      check((rand() - 0.5) * 40, (rand() - 0.5) * 40);
    }
    for (let a = -3; a <= 3; a++) {
      for (let b = -3; b <= 3; b++) {
        for (const f of [0.5, -0.5, 0.25, -0.25]) {
          check(a + f, b);
          check(a, b + f);
          check(a + f, b + f);
          check(a + f, b - f);
        }
      }
    }
  });

  // T5 — neighbor ring exact ordered set (same 6 offsets shifted by origin).
  it.each([
    [0, 0, [
      { q: 1, r: 0 }, { q: -1, r: 0 },
      { q: 0, r: 1 }, { q: 0, r: -1 },
      { q: 1, r: -1 }, { q: -1, r: 1 },
    ]],
    [3, 5, [
      { q: 4, r: 5 }, { q: 2, r: 5 },
      { q: 3, r: 6 }, { q: 3, r: 4 },
      { q: 4, r: 4 }, { q: 2, r: 6 },
    ]],
  ])('hexNeighbors(%i,%i) returns the exact six', (q, r, expected) => {
    expect(hexNeighbors(q, r)).toEqual(expected);
  });

  // T5b — the offset wrapper rides the SAME lattice adjacency: its six
  // neighbors are the axial set relabeled (even row: diagonals on cols -1/0;
  // odd row: half-column shift lands them on cols 1/2).
  it.each([
    // Even row (0,0): odd rows above/below sit half a column right, so the
    // four diagonal neighbors relabel to cols -1/0 on rows -1/+1.
    [0, 0, [
      { col: 1, row: 0 }, { col: -1, row: 0 },
      { col: 0, row: 1 }, { col: -1, row: -1 },
      { col: 0, row: -1 }, { col: -1, row: 1 },
    ]],
    // Odd row (1,1): the half-column shift lands the diagonals on cols 1/2.
    [1, 1, [
      { col: 2, row: 1 }, { col: 0, row: 1 },
      { col: 2, row: 2 }, { col: 1, row: 0 },
      { col: 2, row: 0 }, { col: 1, row: 2 },
    ]],
  ])('offsetNeighbors(%i,%i) returns the relabeled six', (col, row, expected) => {
    expect(offsetNeighbors(col, row)).toEqual(expected);
  });

  // T5c — offsetDistance step-count bytes on offset pairs (the axial bytes
  // themselves are T6's table; these pin the wrapper's answers, including the
  // odd-row half-column shifts).
  it('offsetDistance counts hex steps on offset pairs', () => {
    const pairs = [
      [{ col: 0, row: 0 }, { col: 0, row: 0 }, 0],
      [{ col: 0, row: 0 }, { col: 1, row: 0 }, 1],
      [{ col: 0, row: 0 }, { col: 0, row: 1 }, 1],
      [{ col: 0, row: 0 }, { col: 1, row: 1 }, 2],
      [{ col: 0, row: 0 }, { col: 2, row: 1 }, 3],
      [{ col: 2, row: 1 }, { col: 4, row: 4 }, 3],
    ];
    for (const [a, b, d] of pairs) {
      expect(offsetDistance(a, b)).toBe(d);
    }
  });

  // T6 — hex step distance bytes (order-distinct pair replaces old
  // self-comparing symmetry test).
  it.each([
    [{ q: 0, r: 0 }, { q: 0, r: 0 }, 0],
    [{ q: 0, r: 0 }, { q: 1, r: 0 }, 1],
    [{ q: 0, r: 0 }, { q: 1, r: -1 }, 1],
    [{ q: 0, r: 0 }, { q: 3, r: -2 }, 3],
    [{ q: 0, r: 0 }, { q: 5, r: 3 }, 8], // s-term dominates
    [{ q: 2, r: -1 }, { q: -3, r: 4 }, 5],
  ])('hexDistance(%j,%j) is %s steps', (a, b, d) => {
    expect(hexDistance(a, b)).toBe(d);
  });

  // T7 — golden hexagon: corner bytes at a shifted center pin both
  // hexCorners' centering and hexCornerOffset's angle recipe.
  it('hexCorners(50,50,10) traces the golden hexagon bytes', () => {
    expect(hexCorners(50, 50, 10)).toEqual([
      { x: 58.66025403784439, y: 45 },
      { x: 58.66025403784439, y: 55 },
      { x: 50, y: 60 },
      { x: 41.33974596215561, y: 55 },
      { x: 41.33974596215562, y: 45 },
      { x: 50, y: 40 },
    ]);
    // Corner 0 starts at -30deg (pointy-top, upper right); corner 5 at -90deg (bottom).
    expect(hexCornerOffset(0, 10)).toMatchObject({ x: expect.closeTo(8.660254, 6) });
    expect(hexCornerOffset(0, 10).y).toBeCloseTo(-5, 6);
    expect(hexCornerOffset(5, 10).x).toBeCloseTo(0, 6);
    expect(hexCornerOffset(5, 10).y).toBeCloseTo(-10, 6);
  });

  // T8 — SVG path bytes for the consumer <path d> contract.
  it('hexToSVGPath(50,50,10) emits the closed 1M+5L+Z byte string', () => {
    expect(hexToSVGPath(50, 50, 10)).toBe(
      'M58.66025403784439,45 L58.66025403784439,55 L50,60 L41.33974596215561,55 L41.33974596215562,45 L50,40 Z'
    );
  });

  // T9 — grid enumeration: full row-major output (non-square kills axis
  // confusion); zero dims honestly yield [].
  it.each([
    [2, 3, [
      { col: 0, row: 0 }, { col: 1, row: 0 },
      { col: 0, row: 1 }, { col: 1, row: 1 },
      { col: 0, row: 2 }, { col: 1, row: 2 },
    ]],
    [0, 5, []],
    [3, 0, []],
  ])('getAllHexes(%i,%i) enumerates row-major', (width, height, expected) => {
    expect(getAllHexes(width, height)).toEqual(expected);
  });

  // T10 — viewBox dimensions bytes (non-square grids pin the two formulas).
  // RECTANGLE box (odd-row half-hex shift alternates, never accumulates):
  // xMax gains a full half-hex only when an odd row exists (h >= 2).
  it.each([
    [2, 3, 10, {
      width: 43.301270189221924, height: 50,
      offsetX: -8.660254037844386, offsetY: -10,
      centerX: 12.990381056766578, centerY: 15,
    }],
    [4, 2, 30, {
      width: 233.8268590217984, height: 105,
      offsetX: -25.980762113533157, offsetY: -30,
      centerX: 90.93266739736605, centerY: 22.5,
    }],
    [2, 1, 10, {
      width: 34.64101615137754, height: 20,
      offsetX: -8.660254037844386, offsetY: -10,
      centerX: 8.660254037844386, centerY: 0,
    }],
  ])('getHexGridPixelDimensions(%i,%i,size %i) matches golden box', (w, h, size, expected) => {
    expect(getHexGridPixelDimensions(w, h, size)).toEqual(expected);
  });

  // T12 — winding hash goldens: deterministic bytes, default maxOffset=5
  // is exactly half of the 10-max bytes (linearity), and the hash is
  // asymmetric under pair reversal (consistent direction per edge).
  it('windingOffset pins golden bytes, default 5, and asymmetric pair hashing', () => {
    expect(windingOffset(1, 2, 3, 4, 10)).toBe(-2.7154220039801658);
    expect(windingOffset(1, 2, 3, 4)).toBe(-1.3577110019900829);
    expect(windingOffset(0, 0, 1, 0, 10)).toBe(-0.6811606097471667);
    expect(windingOffset(1, 0, 0, 0, 10)).toBe(-3.487771458894713);
  });

  // T13 — road-connectable truth table (only city/settlement pair up).
  it.each([
    ['city', 'city', true],
    ['city', 'settlement', true],
    ['settlement', 'settlement', true],
    ['forest', 'city', false],
    ['', 'city', false],
    [undefined, 'city', false],
  ])('isRoadConnectable(%s,%s) is %s', (a, b, expected) => {
    expect(isRoadConnectable(a, b)).toBe(expected);
  });

  // T14 — A* honest shapes: same-hex degenerate, straight open run,
  // out-of-bounds end returns null.
  it.each([
    ['start equals end', { col: 3, row: 3 }, { col: 3, row: 3 }, 10, 10, {}, [{ col: 3, row: 3 }]],
    [
      'straight run on open ground', { col: 0, row: 0 }, { col: 3, row: 0 }, 10, 10, {},
      [{ col: 0, row: 0 }, { col: 1, row: 0 }, { col: 2, row: 0 }, { col: 3, row: 0 }],
    ],
    ['end out of bounds', { col: 0, row: 0 }, { col: 5, row: 5 }, 3, 3, {}, null],
  ])('findHexPath: %s', (_label, start, end, cols, rows, terrain, expected) => {
    expect(findHexPath(start, end, cols, rows, terrain)).toEqual(expected);
  });

  // T15 — cost routing bytes: water blocks the direct row, the path takes
  // the cheapest lane (hills 1.5 beats swamp 2.5), and an unknown terrain
  // id ('volcano') coerces via ?? to cost 2 — cheap enough to stay on the
  // hills lane. Any cost-table or fallback change rewrites these bytes.
  it('findHexPath detours around water via the cheapest lane (unknown id coerces to cost 2)', () => {
    const terrain = {
      '1,0': 'water', '2,0': 'water',
      '0,1': 'volcano', '1,1': 'hills', '2,1': 'hills', '3,1': 'hills',
      '0,2': 'swamp', '1,2': 'swamp', '2,2': 'swamp', '3,2': 'swamp',
    };
    expect(findHexPath({ col: 0, row: 0 }, { col: 3, row: 0 }, 5, 5, terrain)).toEqual([
      { col: 0, row: 0 }, { col: 0, row: 1 }, { col: 1, row: 1 }, { col: 2, row: 1 }, { col: 3, row: 0 },
    ]);
  });

  // T16 — orderHexPath walks a shuffled connected set from its first
  // inserted endpoint through every hex exactly once.
  it.each([
    [
      'L-shaped chain', [{ col: 1, row: 0 }, { col: 0, row: 0 }, { col: 1, row: 1 }],
      [{ col: 0, row: 0 }, { col: 1, row: 0 }, { col: 1, row: 1 }],
    ],
    [
      'straight chain entered backwards', [{ col: 2, row: 0 }, { col: 0, row: 0 }, { col: 1, row: 0 }],
      [{ col: 2, row: 0 }, { col: 1, row: 0 }, { col: 0, row: 0 }],
    ],
  ])('orderHexPath orders %s from its first endpoint', (_label, input, expected) => {
    expect(orderHexPath(input)).toEqual(expected);
  });

  // T17 — orderHexPath edge shapes pass through untouched (length<=2
  // shortcut never re-sorts; a loop has no endpoints).
  it.each([
    ['empty', [], []],
    ['single hex', [{ col: 1, row: 1 }], [{ col: 1, row: 1 }]],
    ['unordered pair (not re-sorted)', [{ col: 1, row: 0 }, { col: 0, row: 0 }], [{ col: 1, row: 0 }, { col: 0, row: 0 }]],
    [
      'triangle loop (no endpoints)', [{ col: 0, row: 0 }, { col: 1, row: 0 }, { col: 0, row: 1 }],
      [{ col: 0, row: 0 }, { col: 1, row: 0 }, { col: 0, row: 1 }],
    ],
  ])('orderHexPath leaves %s as-is', (_label, input, expected) => {
    expect(orderHexPath(input)).toEqual(expected);
  });

  // T17b — a chain whose hexes touch themselves (ring of six + two tail
  // leaves: under the old prev-only filter the walk enters the ring and
  // orbits it forever — the OOM that crashed the renderer opening a
  // coarse-scale world map). The visited-set walk terminates, visits each
  // hex exactly once, and stays neighbour-contiguous end to end.
  it('orderHexPath terminates on a cyclic chain', () => {
    // Ring around (0,0): (1,0)-(0,1)-(-1,1)-(-1,0)-(-1,-1)-(0,-1)-(1,0) with
    // tail leaves (2,0) and (1,2) — exactly two degree-1 ends, so the walk
    // runs. Under the old prev-only filter the walk orbits the ring forever.
    const cyclic = [
      { col: 1, row: 0 }, { col: 0, row: 1 }, { col: -1, row: 1 },
      { col: -1, row: 0 }, { col: -1, row: -1 }, { col: 0, row: -1 },
      { col: 2, row: 0 }, { col: 1, row: 2 },
    ];
    const ordered = orderHexPath(cyclic);
    const keys = ordered.map(h => `${h.col},${h.row}`);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys).toEqual([
      '2,0', '1,0', '0,-1', '-1,-1', '-1,0', '-1,1', '0,1', '1,2',
    ]);
    // Every consecutive pair is a hex neighbour (the walk never skips rings).
    for (let i = 1; i < ordered.length; i++) {
      const a = ordered[i - 1];
      const b = ordered[i];
      expect(offsetNeighbors(a.col, a.row)).toContainEqual(b);
    }
  });

  // T18 — descriptor is null, not throw, on falsy/empty input.
  it.each([
    ['null', null],
    ['empty array', []],
  ])('buildWindingPathDescriptor returns null for %s', (_label, input) => {
    expect(buildWindingPathDescriptor(input, 30, '#ff0000', 2)).toBeNull();
  });

  // T19 — multi-hex descriptor bytes: full path string (3 subdivisions per
  // segment + closing center, winding offsets included) and style passthrough.
  it('buildWindingPathDescriptor emits the full golden descriptor for a 3-hex run', () => {
    expect(buildWindingPathDescriptor([{ col: 0, row: 0 }, { col: 1, row: 0 }, { col: 2, row: 0 }], 30, '#00ff00', 3)).toEqual({
      path: 'M0,-0.2724642438988667Q17.32050807568877,-0.2724642438988667 25.980762113533157,-0.2724642438988667Q34.64101615137754,-0.2724642438988667 43.301270189221924,-0.4363263861837219Q51.96152422706631,-0.6001885284685771 60.6217782649107,-0.6001885284685771Q69.28203230275508,-0.6001885284685771 77.94228634059947,-0.6001885284685771Q86.60254037844385,-0.6001885284685771 95.26279441628824,-0.30009426423428853Q86.60254037844385,-0.6001885284685771 103.92304845413263,0',
      fill: 'none',
      stroke: '#00ff00',
      strokeWidth: 3,
    });
  });

  // T20 — single-hex degenerate: no path to draw, rendered as a fill dot.
  it('buildWindingPathDescriptor turns a single hex into a filled dot descriptor', () => {
    expect(buildWindingPathDescriptor([{ col: 0, row: 0 }], 30, '#ff0000', 2)).toEqual({
      path: '', fill: '#ff0000', stroke: 'none', strokeWidth: 0,
    });
  });

  // T21 — windAmount behavior: 0 keeps every waypoint exactly on the
  // center line (all y bytes are 0 on this r=0 run), 10 meanders off it,
  // and the documented default is 4.
  it('buildWindingPathDescriptor windAmount 0 stays collinear, 10 meanders, default is 4', () => {
    const hexes = [{ col: 0, row: 0 }, { col: 1, row: 0 }, { col: 2, row: 0 }];
    const allY = (path) => path.split(',').slice(1).map((part) => parseFloat(part));
    const flat = buildWindingPathDescriptor(hexes, 30, '#ff0000', 2, 0).path;
    expect(flat.startsWith('M')).toBe(true);
    expect(flat.match(/Q/g)).toHaveLength(6);
    expect(allY(flat).every((y) => y === 0)).toBe(true);
    const windy = buildWindingPathDescriptor(hexes, 30, '#ff0000', 2, 10).path;
    expect(allY(windy).some((y) => y !== 0)).toBe(true);
    expect(buildWindingPathDescriptor(hexes, 30, '#ff0000', 2).path)
      .toBe(buildWindingPathDescriptor(hexes, 30, '#ff0000', 2, 4).path);
  });

  // T21b — windingWaypoints: the shared shape law under the 2D strokes and
  // the 3D ribbons (map-visual-polish Phase 2 item 11). Density, exact
  // endpoints, per-waypoint source-hex tags and the collinear windAmount-0
  // law all pin here so a divergence between surfaces fails a unit test.
  it('windingWaypoints subdivides each hex pair 3×, tags source hexes and keeps exact endpoints', () => {
    const hexes = [{ col: 0, row: 0 }, { col: 1, row: 0 }, { col: 2, row: 0 }];
    const wps = windingWaypoints(hexes, 30, 0);
    expect(wps).toHaveLength(7); // 3 subdivisions × 2 pairs + closing center
    const first = hexToPixel(0, 0, 30);
    const last = hexToPixel(2, 0, 30);
    expect(wps[0].x).toBeCloseTo(first.x, 9);
    expect(wps[0].y).toBeCloseTo(first.y, 9);
    expect(wps[6].x).toBeCloseTo(last.x, 9);
    expect(wps[6].y).toBeCloseTo(last.y, 9);
    // Source hex = the pair's start hex; the closing point carries the last hex.
    expect(wps.slice(0, 3).every((w) => w.col === 0 && w.row === 0)).toBe(true);
    expect(wps.slice(3, 6).every((w) => w.col === 1 && w.row === 0)).toBe(true);
    expect(wps[6].col).toBe(2);
    // Collinear law: windAmount 0 rides the center line exactly (shared with T21).
    expect(wps.every((w) => w.y === 0)).toBe(true);
  });

  it('windingWaypoints returns an empty series for fewer than two hexes', () => {
    expect(windingWaypoints([], 30, 4)).toEqual([]);
    expect(windingWaypoints([{ col: 1, row: 1 }], 30, 4)).toEqual([]);
  });

  // T22 — decomposeHexChain: a BRANCHING chain keeps every hex and every
  // in-set edge across its corridor segments (the single-spine orderHexPath
  // walk dropped everything past a junction — bug-river-branches-dropped-
  // by-orderHexPath). Branch shape: a row-5 stem with a tributary hanging
  // off (5,5) through (5,6)-(5,8); the (4,5)-(5,6) diagonal makes (4,5) and
  // (5,6) second forks — the same meshing real river networks make.
  describe('decomposeHexChain', () => {
    const key = h => `${h.col},${h.row}`;
    const canon = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);
    // Every in-set neighbour pair, canonically keyed — the coverage target.
    const inSetEdges = hexes => {
      const set = new Set(hexes.map(key));
      const edges = new Set();
      for (const h of hexes) {
        for (const n of offsetNeighbors(h.col, h.row)) {
          const nk = key(n);
          if (set.has(nk)) edges.add(canon(key(h), nk));
        }
      }
      return edges;
    };
    // Shared invariants: segments are ≥2-hex neighbour-contiguous walks,
    // their hexes are EXACTLY the input set, their edges EXACTLY the in-set
    // pairs — no hex dropped, no edge skipped, nothing invented.
    const expectFullCoverage = (segments, hexes) => {
      const covered = new Set();
      const drawn = new Set();
      for (const seg of segments) {
        expect(seg.length).toBeGreaterThanOrEqual(2);
        seg.forEach(h => covered.add(key(h)));
        for (let i = 1; i < seg.length; i++) {
          expect(offsetNeighbors(seg[i - 1].col, seg[i - 1].row)).toContainEqual(seg[i]);
          drawn.add(canon(key(seg[i - 1]), key(seg[i])));
        }
      }
      expect(covered).toEqual(new Set(hexes.map(key)));
      expect(drawn).toEqual(inSetEdges(hexes));
    };

    it('decomposes a branching chain into corridors covering every hex and edge', () => {
      const branch = [
        { col: 3, row: 5 }, { col: 4, row: 5 }, { col: 5, row: 5 }, { col: 6, row: 5 },
        { col: 5, row: 6 }, { col: 5, row: 7 }, { col: 5, row: 8 },
      ];
      // Contrast: the old single-spine walk truncates this very chain.
      expect(orderHexPath(branch).length).toBeLessThan(branch.length);
      const segments = decomposeHexChain(branch);
      expect(segments.length).toBeGreaterThan(1);
      expectFullCoverage(segments, branch);
      // Fork hexes ride ≥2 segments — the strokes stay connected at the fork.
      const segCount = {};
      for (const seg of segments) for (const h of seg) segCount[key(h)] = (segCount[key(h)] || 0) + 1;
      expect(segCount['4,5']).toBeGreaterThanOrEqual(2);
      expect(segCount['5,6']).toBeGreaterThanOrEqual(2);
      expect(segCount['5,5']).toBeGreaterThanOrEqual(2);
    });

    it('terminates on a cyclic chain and covers every hex and edge', () => {
      // T17b's OOM shape (ring of six + two tail leaves): the edge-consumed
      // guard is the same termination contract the visited-set walk pins.
      const cyclic = [
        { col: 1, row: 0 }, { col: 0, row: 1 }, { col: -1, row: 1 },
        { col: -1, row: 0 }, { col: -1, row: -1 }, { col: 0, row: -1 },
        { col: 2, row: 0 }, { col: 1, row: 2 },
      ];
      const segments = decomposeHexChain(cyclic);
      expectFullCoverage(segments, cyclic);
    });

    // Every non-branching shape passes through as one input-ordered segment
    // (a pure loop has no degree-≠2 hex; the empty set yields no segments).
    it.each([
      ['empty set', [], []],
      [
        'bare pair',
        [{ col: 1, row: 0 }, { col: 0, row: 0 }],
        [[{ col: 1, row: 0 }, { col: 0, row: 0 }]],
      ],
      [
        'plain chain',
        [{ col: 0, row: 0 }, { col: 1, row: 0 }, { col: 2, row: 0 }],
        [[{ col: 0, row: 0 }, { col: 1, row: 0 }, { col: 2, row: 0 }]],
      ],
      [
        'pure loop',
        [{ col: 0, row: 0 }, { col: 1, row: 0 }, { col: 0, row: 1 }],
        [[{ col: 0, row: 0 }, { col: 1, row: 0 }, { col: 0, row: 1 }]],
      ],
    ])('decomposeHexChain passes the %s through in input order', (_label, input, expected) => {
      expect(decomposeHexChain(input)).toEqual(expected);
    });
  });
});
