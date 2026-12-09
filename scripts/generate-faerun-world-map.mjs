// Faerûn world-map generator (plan .opencode/plans/faerun-world-map.md).
//
// Rasterizes the vendored reference plate (scripts/data/faerun/sword-coast.webp,
// Mike Schley's WotC 5e Faerûn poster map) + the vendored gazetteer
// (markers.json) into three artifacts under public/data/world-maps/:
//   • faerun-world.json     — the server-side ATLAS: exact 6 mi/hex terrain,
//                             pois, roads, rivers for the whole civilized world
//                             (~460×345 hexes). Never rendered in a browser.
//   • faerun-overview.json  — a normal campaign outdoor map doc at a strategic
//                             scale so the whole world fits one board (≤20k hexes).
//   • faerun-sections.json  — atlas meta + named carve presets (windows).
//
// Terrain classification: k-means over the plate's pixels gives colour clusters;
// world-defs.json maps each cluster to one of the app's nine TERRAIN_TYPES ids
// (plus hand-authored correction zones for known misreads). Run with --probe to
// print the cluster table (centres, counts, geographic centroids) when tuning
// the mapping.
//
// Deterministic: same inputs ⇒ same bytes. No network, no RNG.

import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';
import { TERRAIN_TYPES, hexColsForSquare } from '../src/config/outdoorConfig.js';
// Offset↔axial lattice conversions come from the app's canonical module (the
// generator emits OFFSET keys; the chain/anchor math stays axial internally).
import { offsetToAxial, axialToOffset } from '../src/services/maps/hexMapUtils.js';

const TERRAIN_FILLS = Object.fromEntries(TERRAIN_TYPES.map((t) => [t.id, t.fill]));

function hexToRgbBytes(hex) {
  return [
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16),
  ];
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, 'data', 'faerun');
const OUT_DIR = path.resolve(__dirname, '../public/data/world-maps');

// Calibration (scripts/data/faerun/README.md): the plate's printed scale bar
// (500 mi ≈ 1478 px) and the two 5e canon anchors (Waterdeep↔Baldur's Gate
// 540 mi, Waterdeep↔Neverwinter 330 mi) agree at ≈0.338 mi/px.
export const MI_PER_PX = 0.338;

// ─── Minimal PNG reader (stdlib zlib only) ──────────────────────────────────
// sips writes 8-bit non-interlaced RGB/RGBA PNGs; anything else throws loudly
// rather than mis-decoding.
export function decodePNG(buffer) {
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  for (let i = 0; i < 8; i++) {
    if (buffer[i] !== sig[i]) throw new Error('decodePNG: not a PNG file');
  }
  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let interlace = 0;
  const idat = [];
  while (offset < buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString('ascii', offset + 4, offset + 8);
    const dataStart = offset + 8;
    if (type === 'IHDR') {
      width = buffer.readUInt32BE(dataStart);
      height = buffer.readUInt32BE(dataStart + 4);
      bitDepth = buffer[dataStart + 8];
      colorType = buffer[dataStart + 9];
      interlace = buffer[dataStart + 12];
    } else if (type === 'IDAT') {
      idat.push(buffer.subarray(dataStart, dataStart + length));
    } else if (type === 'IEND') {
      break;
    }
    offset = dataStart + length + 4;
  }
  if (bitDepth !== 8) throw new Error(`decodePNG: unsupported bit depth ${bitDepth}`);
  if (interlace !== 0) throw new Error('decodePNG: interlaced PNGs are not supported');
  const channels = colorType === 6 ? 4 : colorType === 2 ? 3 : colorType === 0 ? 1 : 0;
  if (!channels) throw new Error(`decodePNG: unsupported color type ${colorType}`);

  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const out = Buffer.alloc(width * height * channels);
  let prevRow = Buffer.alloc(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const rowStart = y * (stride + 1) + 1;
    const row = raw.subarray(rowStart, rowStart + stride);
    const cur = out.subarray(y * stride, (y + 1) * stride);
    for (let x = 0; x < stride; x++) {
      const a = x >= channels ? cur[x - channels] : 0;
      const b = prevRow[x];
      const c = x >= channels ? prevRow[x - channels] : 0;
      let value = row[x];
      if (filter === 1) value += a;
      else if (filter === 2) value += b;
      else if (filter === 3) value += Math.floor((a + b) / 2);
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        value += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      } else if (filter !== 0) {
        throw new Error(`decodePNG: unknown scanline filter ${filter}`);
      }
      cur[x] = value & 0xff;
    }
    prevRow = cur;
  }
  return {
    width,
    height,
    channels,
    pixel(x, y) {
      const i = (y * width + x) * channels;
      return [out[i], out[i + 1], out[i + 2]];
    },
  };
}

// ─── Minimal PNG writer (stdlib zlib only) ──────────────────────────────────
// Used by --preview to emit a downsampled classification map for visual QA of
// the cluster→terrain mapping. 8-bit RGB, filter-0 scanlines.
const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export function encodePNG(width, height, rgb) {
  const stride = width * 3;
  const raw = Buffer.alloc(height * (stride + 1));
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    rgb.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([len, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ─── Hex math (pointy-top OFFSET odd-r, mirroring src hexMapUtils geometry) ─
// The generator EMITS offset (col,row) keys — the app's canonical coordinate
// (plan hex-offset-rectangular-map.md): even rows sit at col·mi, odd rows at
// (col + 0.5)·mi, so the sampled plate lands on a RECTANGLE instead of the
// axial parallelogram's accumulating slant. The chain lerp (hexLine) and the
// sanity-anchor distance stay AXIAL internally — cube-lerp is lattice-based
// and orientation-agnostic — with conversion at the emit seams.
const SQRT3 = Math.sqrt(3);

// A hex whose NEIGHBOUR distance is `miPerHex` miles has circumradius
// miPerHex / sqrt(3). OFFSET center: x_mi = miPerHex * (col + (row & 1)/2),
// y_mi = miPerHex * 0.866 * row.
export function hexCenterMiles(col, row, miPerHex) {
  return { x: miPerHex * (col + (row & 1) / 2), y: miPerHex * (SQRT3 / 2) * row };
}

// Axial "q,r" key → offset "col,row" key (pure lattice relabel).
export function axialKeyToOffsetKey(key) {
  const [q, r] = key.split(',').map(Number);
  const { col, row } = axialToOffset(q, r);
  return `${col},${row}`;
}

// Pixel → nearest hex, returned as OFFSET { col, row }. The fractional-axial
// inverse + independent rounding is the exact behavior the sanity anchors
// passed with (≤5.6% drift); the answer is relabeled to offset at the seam so
// the emitted lattice cells are unchanged.
export function pixelToHex(px, py, miPerHex) {
  const miPerPx = MI_PER_PX;
  const xMi = px * miPerPx;
  const yMi = py * miPerPx;
  const r = yMi / ((SQRT3 / 2) * miPerHex);
  const q = xMi / miPerHex - r / 2;
  return axialToOffset(Math.round(q), Math.round(r));
}

// Connected hex chain between two axial hexes (cube-lerp + round, deduped).
// Rivers/roads render as neighbour-connected chains, so straight-line
// interpolation must never skip a ring.
export function hexLine(a, b) {
  const cube = (h) => [h.q, -h.q - h.r, h.r];
  const ca = cube(a);
  const cb = cube(b);
  const n = Math.max(Math.abs(cb[0] - ca[0]), Math.abs(cb[1] - ca[1]), Math.abs(cb[2] - ca[2]));
  const chain = [];
  for (let i = 0; i <= n; i++) {
    const t = n === 0 ? 0 : i / n;
    const fq = ca[0] + (cb[0] - ca[0]) * t;
    const fr = ca[2] + (cb[2] - ca[2]) * t;
    const fs = ca[1] + (cb[1] - ca[1]) * t;
    // Cube round: snap the axis with the largest residual.
    let rq = Math.round(fq);
    let rr = Math.round(fr);
    const rs = Math.round(fs);
    const dq = Math.abs(rq - fq);
    const dr = Math.abs(rr - fr);
    const ds = Math.abs(rs - fs);
    if (dq > dr && dq > ds) rq = -rr - rs;
    else if (dr > ds) rr = -rq - rs;
    const key = `${rq},${rr}`;
    if (chain.length === 0 || chain[chain.length - 1] !== key) chain.push(key);
  }
  return chain;
}

// ─── k-means palette probe ───────────────────────────────────────────────────
export function kmeans(image, { k = 14, stride = 16, iterations = 25 } = {}) {
  const samples = [];
  for (let y = 0; y < image.height; y += stride) {
    for (let x = 0; x < image.width; x += stride) {
      samples.push({ x, y, rgb: image.pixel(x, y) });
    }
  }
  // Deterministic init: evenly spaced samples by luminance order.
  const sorted = [...samples].sort((p, q) => {
    const lp = p.rgb[0] + p.rgb[1] + p.rgb[2];
    const lq = q.rgb[0] + q.rgb[1] + q.rgb[2];
    return lp - lq;
  });
  const centers = [];
  for (let i = 0; i < k; i++) {
    centers.push([...sorted[Math.floor((i * (sorted.length - 1)) / (k - 1))].rgb]);
  }
  const assign = new Array(samples.length).fill(0);
  for (let iter = 0; iter < iterations; iter++) {
    for (let i = 0; i < samples.length; i++) {
      let best = 0;
      let bestD = Infinity;
      for (let c = 0; c < k; c++) {
        const d = dist2(samples[i].rgb, centers[c]);
        if (d < bestD) { bestD = d; best = c; }
      }
      assign[i] = best;
    }
    const sums = Array.from({ length: k }, () => ({ r: 0, g: 0, b: 0, n: 0 }));
    for (let i = 0; i < samples.length; i++) {
      const slot = sums[assign[i]];
      slot.r += samples[i].rgb[0];
      slot.g += samples[i].rgb[1];
      slot.b += samples[i].rgb[2];
      slot.n += 1;
    }
    for (let c = 0; c < k; c++) {
      const slot = sums[c];
      if (slot.n > 0) {
        centers[c] = [slot.r / slot.n, slot.g / slot.n, slot.b / slot.n];
      }
    }
  }
  const counts = Array.from({ length: k }, () => 0);
  const centroids = Array.from({ length: k }, () => [0, 0]);
  for (let i = 0; i < samples.length; i++) {
    counts[assign[i]] += 1;
    centroids[assign[i]][0] += samples[i].x;
    centroids[assign[i]][1] += samples[i].y;
  }
  return centers.map((center, c) => ({
    cluster: c,
    rgb: center.map((v) => Math.round(v)),
    hex: '#' + center.map((v) => Math.round(v).toString(16).padStart(2, '0')).join(''),
    count: counts[c],
    centroid: counts[c] ? [Math.round(centroids[c][0] / counts[c]), Math.round(centroids[c][1] / counts[c])] : [0, 0],
  }));
}

function dist2(a, b) {
  return (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
}

// ─── Rasterization ───────────────────────────────────────────────────────────
// Nearest-cluster terrain per hex centre (3×3 pixel average to soften art
// texture), then correction zones (plate-px polygons) override the classification.
export function classifyTerrain(image, defs, col, row, miPerHex) {
  const center = hexCenterMiles(col, row, miPerHex);
  const px = Math.round(center.x / MI_PER_PX);
  const py = Math.round(center.y / MI_PER_PX);
  if (!insidePlateFrame(px, py, defs.plateFrame)) return 'water';
  let rr = 0;
  let gg = 0;
  let bb = 0;
  let n = 0;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const x = px + dx;
      const y = py + dy;
      if (x < 0 || y < 0 || x >= image.width || y >= image.height) continue;
      const rgb = image.pixel(x, y);
      rr += rgb[0];
      gg += rgb[1];
      bb += rgb[2];
      n += 1;
    }
  }
  if (n === 0) return 'plains';
  const rgb = [rr / n, gg / n, bb / n];

  for (const zone of defs.correctionZones) {
    if (pointInPolygon(px, py, zone.polygon)) return zone.terrain;
  }

  let best = 0;
  let bestD = Infinity;
  for (let c = 0; c < defs.clusters.length; c++) {
    const d = dist2(rgb, defs.clusters[c].rgb);
    if (d < bestD) { bestD = d; best = c; }
  }
  return defs.clusterToTerrain[String(best)] ?? 'plains';
}

// The plate is a PRINTED POSTER: a cream margin and two ink rules frame the art
// on all four sides. That stock is not geography — classifying it as terrain is
// what put dead-straight solid bands (a full-width row of forest, then of
// desert) along every section's rim. Hex centres out here read as open sea.
export function insidePlateFrame(px, py, frame) {
  return px >= frame.left && px < frame.right && py >= frame.top && py < frame.bottom;
}

export function plateFrameMiles(framePx) {
  return {
    leftMi: framePx.left * MI_PER_PX,
    rightMi: framePx.right * MI_PER_PX,
    topMi: framePx.top * MI_PER_PX,
    bottomMi: framePx.bottom * MI_PER_PX,
  };
}

export function pointInPolygon(x, y, polygon) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i];
    const [xj, yj] = polygon[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function rasterizeTerrain(image, defs, miPerHex) {
  const hexRows = Math.ceil((image.height * MI_PER_PX) / ((SQRT3 / 2) * miPerHex));
  const hexCols = Math.ceil((image.width * MI_PER_PX) / miPerHex);
  const terrain = {};
  for (let row = 0; row < hexRows; row++) {
    for (let col = 0; col < hexCols; col++) {
      terrain[`${col},${row}`] = classifyTerrain(image, defs, col, row, miPerHex);
    }
  }
  return { hexCols, hexRows, terrain };
}

// ─── Rim coasts ──────────────────────────────────────────────────────────────
// The plate is a POSTER, and a poster crops: north of the Spine of the World the
// art simply STOPS. The land it drew therefore meets the plate edge in a
// dead-straight pixel line, and every section carved from that rim inherited the
// straight edge. Where land genuinely reaches the crop, the sea is given a
// generated fringe — bays, headlands, coves and islets — so the rim reads as a
// coast. Where the art already keeps water inland (the western Sword Coast, the
// Vilhon, the interior), nothing is flooded and the drawn coastline survives
// untouched; mid-continent sections keep their straight board edges, which is
// correct, because those are map boundaries, not shores.
//
// Everything here is authored in MILES, not hexes, so the atlas (6 mi/hex) and
// the overview (24 mi/hex) grow the SAME geography at their own resolutions —
// otherwise the overview would flood 4× as far inland as the atlas.
//
// The shape comes from layered value noise: a large-scale term sets where the
// bays and headlands are, a finer term breaks the coastline into coves so no
// stretch of it is a straight run of hexes. It is deterministic (no RNG), so the
// same inputs always emit the same bytes.
const FNV_OFFSET = 2166136261;
const FNV_PRIME = 16777619;

function hashUnit(n) {
  let x = (n | 0) ^ FNV_OFFSET;
  x = Math.imul(x, FNV_PRIME);
  x ^= x >>> 15;
  x = Math.imul(x, FNV_PRIME);
  x ^= x >>> 13;
  return (x >>> 0) / 4294967296;
}

// Smooth 0…1 value noise on a unit lattice: hash the integers either side of t
// and smoothstep between them.
function valueNoise(t, seed) {
  const i = Math.floor(t);
  const f = t - i;
  const u = f * f * (3 - 2 * f);
  const a = hashUnit(i * 15731 + seed * 789221);
  const b = hashUnit((i + 1) * 15731 + seed * 789221);
  return a + (b - a) * u;
}

// Fractal sum, octave weights summing to 1. Ratios are not powers of two so the
// octaves never re-align into a repeating pattern along the rim, and the finest
// octave lands at ~1–2 hexes — which is what stops the coastline from ever
// running straight for a long stretch of the board.
export function coastNoise(alongMi, wavelengthMi, seed) {
  return (
    0.4 * valueNoise(alongMi / wavelengthMi, seed) +
    0.27 * valueNoise(alongMi / (wavelengthMi * 0.37) + 7.1, seed + 101) +
    0.2 * valueNoise(alongMi / (wavelengthMi * 0.13) + 19.7, seed + 202) +
    0.13 * valueNoise(alongMi / (wavelengthMi * 0.045) + 41.3, seed + 303)
  );
}

// One scan line running inward from a rim: [{ key, id, mi }] ordered away from
// the edge, `mi` = miles from the rim. Floods inward to this line's coast depth
// and stops dead on a protected hex — a town on a headland keeps its land
// instead of drowning mid-flood. Only ever writes water over land, so a bay the
// art already drew can never be filled in.
function floodRimLine(terrain, line, depthMi, protectedKeys) {
  let firstLand = -1;
  for (let i = 0; i < line.length; i++) {
    if (line[i].id !== 'water') { firstLand = i; break; }
  }
  if (firstLand < 0) return 0;
  // Land starting deeper than this line's sea means the art drew its own coast
  // further in — that coastline is the authority, leave it alone.
  if (line[firstLand].mi >= depthMi) return 0;
  let flooded = 0;
  for (let i = firstLand; i < line.length; i++) {
    const hex = line[i];
    if (hex.mi > depthMi) break;
    if (protectedKeys.has(hex.key)) break;
    if (hex.id === 'water') continue;
    terrain[hex.key] = 'water';
    flooded += 1;
  }
  return flooded;
}

// The four rims as scan-line builders. A scan line runs inward, perpendicular
// to its rim, through hex NEIGHBOURS: fixed col for the north/south rims (each
// step is +row), fixed row for the west/east rims (each step is ±col, and x
// moves by exactly one hex because x = miPerHex × (col + (row & 1)/2) at
// constant row). `mi` is the distance from the plate's printed frame line and
// `alongMi` the position ALONG it — the coordinate the coastline noise samples.
// Lines stop at maxDepthMi: nothing deeper is reachable. Negative-`mi` hexes
// sit on the frame stock and already read as open sea, so they lead every line
// as water.
function rimScanLines(grid, frameMi, axis, maxDepthMi) {
  const { hexCols, hexRows, terrain, miPerHex } = grid;
  const rowMi = (row) => miPerHex * (SQRT3 / 2) * row;
  const colMi = (col, row) => miPerHex * (col + (row & 1) / 2);
  const acrossRim = axis === 'north' || axis === 'south';
  const lineCount = acrossRim ? hexCols : hexRows;
  const stepCount = acrossRim ? hexRows : hexCols;
  const lines = [];
  for (let i = 0; i < lineCount; i++) {
    const line = [];
    for (let s = 0; s < stepCount; s++) {
      const col = acrossRim ? i : axis === 'east' ? stepCount - 1 - s : s;
      const row = acrossRim ? (axis === 'south' ? stepCount - 1 - s : s) : i;
      const key = `${col},${row}`;
      const id = terrain[key];
      if (id === undefined) continue;
      const mi =
        axis === 'north' ? rowMi(row) - frameMi.topMi
        : axis === 'south' ? frameMi.bottomMi - rowMi(row)
        : axis === 'west' ? colMi(col, row) - frameMi.leftMi
        : frameMi.rightMi - colMi(col, row);
      if (mi > maxDepthMi) break;
      line.push({ key, id, mi });
    }
    if (line.length) lines.push({ alongMi: acrossRim ? miPerHex * i : rowMi(i), line });
  }
  return lines;
}

// The rim coast, per axis: every scan line's depth comes from one noise field
// sampled along the rim, then NORMALISED to that rim's own observed range before
// being mapped onto [minDepthMi, maxDepthMi]. Normalising is what makes the
// coast irregular rather than merely wobbly — a sum of octaves clusters around
// its mean, so without it every line lands a hex or two apart and the result
// reads as a straight edge again. Two lines sharing a value are fine (that is a
// headland); one value across the whole rim is the bug this exists to kill.
export function naturalizeRimCoasts(grid, framePx, coast, protectedKeys = new Set()) {
  const frameMi = plateFrameMiles(framePx);
  const span = coast.maxDepthMi - coast.minDepthMi;
  const axes = { north: 1, south: 2, west: 3, east: 4 };
  let flooded = 0;
  for (const [axis, seed] of Object.entries(axes)) {
    const lines = rimScanLines(grid, frameMi, axis, coast.maxDepthMi);
    const raw = lines.map(({ alongMi }) => coastNoise(alongMi, coast.wavelengthMi, seed));
    const floor = Math.min(...raw);
    const ceil = Math.max(...raw);
    const spread = ceil - floor;
    lines.forEach(({ line }, i) => {
      // spread === 0 only when a rim has a single scan line — nothing to shape.
      const shaped = spread === 0 ? 0.5 : (raw[i] - floor) / spread;
      flooded += floodRimLine(grid.terrain, line, coast.minDepthMi + span * shaped, protectedKeys);
    });
  }
  return flooded;
}

// Coast pass: water hexes hemmed in by land read as beach (the plate's pale
// shoreline is only a pixel or two wide and samples miss it). Two-phase on
// purpose: converting in place would let each new beach count as "land" for
// its water neighbours and cascade the conversion across the open ocean.
export function addBeaches(terrain) {
  // Axial neighbour deltas applied through the offset↔axial conversion: the
  // terrain map is offset-keyed, the delta table is the axial lattice's.
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, -1], [-1, 1]];
  const toBeach = [];
  for (const [key, id] of Object.entries(terrain)) {
    if (id !== 'water') continue;
    const [col, row] = key.split(',').map(Number);
    const { q, r } = offsetToAxial(col, row);
    let land = 0;
    for (const [dq, dr] of dirs) {
      const neighbor = terrain[axialKeyToOffsetKey(`${q + dq},${r + dr}`)];
      if (neighbor && neighbor !== 'water') land += 1;
    }
    if (land >= 2) toBeach.push(key);
  }
  for (const key of toBeach) terrain[key] = 'beach';
  return toBeach.length;
}

// ─── Roads / rivers from authored waypoints ──────────────────────────────────
export function traceChain(waypoints, markersById, miPerHex) {
  const chain = [];
  const push = (key) => {
    if (chain.length === 0 || chain[chain.length - 1] !== key) chain.push(key);
  };
  for (let i = 0; i < waypoints.length - 1; i++) {
    const a = resolvePoint(waypoints[i], markersById);
    const b = resolvePoint(waypoints[i + 1], markersById);
    const ha = pixelToHex(a.x, a.y, miPerHex);
    const hb = pixelToHex(b.x, b.y, miPerHex);
    // hexLine is the axial cube-lerp; the chain it emits is relabeled to the
    // offset keys the doc stores (same lattice cells, neighbour-contiguous).
    const aAxial = offsetToAxial(ha.col, ha.row);
    const bAxial = offsetToAxial(hb.col, hb.row);
    for (const key of hexLine(aAxial, bAxial)) push(axialKeyToOffsetKey(key));
  }
  return chain;
}

export function resolvePoint(point, markersById) {
  if (Array.isArray(point)) return { x: point[0], y: point[1] };
  const marker = markersById[point];
  if (!marker) throw new Error(`traceChain: unknown waypoint "${point}"`);
  return { x: marker.x, y: marker.y };
}

// ─── Carve-preset windows ────────────────────────────────────────────────────
// A preset rect (plate px) becomes a SQUARE window (owner ruling 2026-12-08,
// plan hex-offset-rectangular-map.md §5=C): rows from the rect's height, cols
// = hexColsForSquare(rows) (the square-board law), centred on the rect. A rect
// wider than the square window reports widthFits=false — the section covers
// the rect's central span and the GM can carve a custom window for more.
export function windowForPxRect(rect, miPerHex, maxRows = 150) {
  const [x0, y0, x1, y1] = rect;
  const widthMi = (x1 - x0) * MI_PER_PX;
  const heightMi = (y1 - y0) * MI_PER_PX;
  let rows = Math.ceil(heightMi / ((SQRT3 / 2) * miPerHex));
  rows = Math.min(maxRows, Math.max(5, rows));
  const cols = hexColsForSquare(rows);
  const widthFits = widthMi <= cols * miPerHex;
  const centerX = (x0 + x1) / 2;
  const centerY = (y0 + y1) / 2;
  const centerHex = pixelToHex(centerX, centerY, miPerHex);
  const col = Math.max(0, centerHex.col - Math.floor(cols / 2));
  const row = Math.max(0, centerHex.row - Math.floor(rows / 2));
  return { col, row, rows, cols, widthFits };
}

// ─── Sanity anchors ──────────────────────────────────────────────────────────
// 5e canon distances (wiki/scale-bar sourced); the generator fails loud when
// emitted hex geometry drifts >10% from them.
// The Leilon↔Neverwinter pair (wiki: ~100 mi) is deliberately absent: the
// plate's own geometry puts the two pins 121 mi apart straight-line, and the
// plate is self-consistent on the three anchors below (≤6% drift). Keeping a
// contradicting source would fail every regeneration over one bad wiki pair.
export const SANITY_ANCHORS = [
  { a: 'waterdeep', b: 'baldur-s-gate', miles: 540, label: 'Waterdeep↔Baldur\'s Gate' },
  { a: 'waterdeep', b: 'neverwinter', miles: 330, label: 'Waterdeep↔Neverwinter' },
  { a: 'neverwinter', b: 'port-llast', miles: 35, label: 'Neverwinter↔Port Llast' },
];

export function hexDistanceMiles(aKey, bKey, miPerHex) {
  // Stored keys are OFFSET; the distance formula is the axial lattice's —
  // convert both endpoints before measuring (same cells, same steps).
  const [ac, ar] = aKey.split(',').map(Number);
  const [bc, br] = bKey.split(',').map(Number);
  const a = offsetToAxial(ac, ar);
  const b = offsetToAxial(bc, br);
  const dq = Math.abs(a.q - b.q);
  const dr = Math.abs(a.r - b.r);
  const ds = Math.abs((a.q + a.r) - (b.q + b.r));
  const steps = (dq + dr + ds) / 2;
  return steps * miPerHex;
}

// ─── POI mapping ─────────────────────────────────────────────────────────────
const POI_TYPE_BY_CAT = {
  city: 'city',
  town: 'settlement',
  fort: 'settlement',
  ruin: 'dungeon',
  site: 'loreSite',
  peak: 'landmark',
  oasis: 'naturalWonder',
};

// Ruin/site/peak name-keyword refinements (order matters: first match wins).
const POI_NAME_REFINEMENTS = [
  { test: /(falls|waterfall|cavern|canyon|gorge|forge)$/i, type: 'naturalWonder' },
  { test: /(tower|nest)$/i, type: 'tower' },
  { test: /(mound|well|stone|stand|tree|rock|crypt|bridge|inn|cathedral|hollow|unicorn|cleft|slag|scar|dell|keep)$/i, type: 'loreSite' },
];

export function buildPois(markers, hiddenIds, miPerHex) {
  const pois = [];
  for (const marker of markers) {
    const baseType = POI_TYPE_BY_CAT[marker.cat];
    if (!baseType) continue;
    let type = baseType;
    if (marker.cat !== 'city') {
      for (const refinement of POI_NAME_REFINEMENTS) {
        if (refinement.test.test(marker.name)) { type = refinement.type; break; }
      }
    }
    const hex = pixelToHex(marker.x, marker.y, miPerHex);
    pois.push({
      id: marker.id,
      type,
      label: marker.name,
      col: hex.col,
      row: hex.row,
      visible: !hiddenIds.includes(marker.id),
    });
  }
  return pois;
}

// ─── Main ────────────────────────────────────────────────────────────────────
function loadPng() {
  const webpPath = path.join(DATA_DIR, 'sword-coast.webp');
  const pngPath = path.join(DATA_DIR, '.plate.png');
  if (!fs.existsSync(pngPath)) {
    // sips converts the vendored webp plate once; the PNG is a rebuildable
    // cache (gitignored via the dot-prefix), never a vendored artifact.
    execFileSync('sips', ['-s', 'format', 'png', webpPath, '--out', pngPath], { stdio: 'inherit' });
  }
  return decodePNG(fs.readFileSync(pngPath));
}

// --preview: the EMITTED atlas grid drawn as real pointy-top hexes in the app's
// terrain colours (the same hexToPixel geometry the renderer uses), so the
// classification, the plate-frame trim and the generated rim coasts can all be
// eyeballed in one image — the whole world at once, which no browser board can
// show. Writes scripts/data/faerun/.preview.png (gitignored cache).
function writePreview(grid, size = 4) {
  const { hexCols, hexRows, terrain } = grid;
  const w = Math.ceil(size * SQRT3 * (hexCols + 1.5));
  const h = Math.ceil(size * (1.5 * (hexRows - 1) + 2));
  // Prime with the board's own off-map tone (not black) so the silhouette of
  // the landmass reads at a glance.
  const rgb = Buffer.alloc(w * h * 3);
  const offboard = hexToRgbBytes(TERRAIN_FILLS.water);
  for (let i = 0; i < w * h; i++) {
    rgb[i * 3] = offboard[0]; rgb[i * 3 + 1] = offboard[1]; rgb[i * 3 + 2] = offboard[2];
  }
  const put = (x, y, bytes) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    const i = (y * w + x) * 3;
    rgb[i] = bytes[0]; rgb[i + 1] = bytes[1]; rgb[i + 2] = bytes[2];
  };
  // Cube-space distance against the unit circumradius: ≤1 is inside the hex.
  const insideHex = (dx, dy) => {
    const fq = (SQRT3 / 3) * dx - dy / 3;
    const fr = (2 / 3) * dy;
    return Math.max(Math.abs(fq), Math.abs(fr), Math.abs(-fq - fr)) <= 0.97;
  };
  for (let row = 0; row < hexRows; row++) {
    for (let col = 0; col < hexCols; col++) {
      const fill = TERRAIN_FILLS[terrain[`${col},${row}`]];
      if (!fill) continue;
      const rgbBytes = hexToRgbBytes(fill);
      const cx = size * SQRT3 * (col + (row & 1) / 2) + size * SQRT3;
      const cy = size * 1.5 * row + size;
      for (let dy = -size; dy <= size; dy++) {
        for (let dx = -size; dx <= size; dx++) {
          if (insideHex(dx, dy)) put(Math.round(cx + dx), Math.round(cy + dy), rgbBytes);
        }
      }
    }
  }
  fs.writeFileSync(path.join(DATA_DIR, '.preview.png'), encodePNG(w, h, rgb));
  console.log(`preview written ${w}×${h}`);
}

function main() {
  const probe = process.argv.includes('--probe');
  const preview = process.argv.includes('--preview');
  const defs = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'world-defs.json'), 'utf-8'));
  const markersDoc = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'markers.json'), 'utf-8'));
  const markers = markersDoc.markers;
  const markersById = Object.fromEntries(markers.map((m) => [m.id, m]));
  const hiddenPois = defs.hiddenPois || [];
  const image = loadPng();

  // One k-means run per generation: the cluster table feeds every raster pass.
  defs.clusters = kmeans(image, { k: defs.k });

  if (probe) {
    for (const c of defs.clusters) {
      console.log(`cluster ${String(c.cluster).padStart(2)} ${c.hex} rgb(${c.rgb.join(',')}) count=${c.count} centroid=(${c.centroid.join(',')})`);
    }
    return;
  }

  // One scale-parameterized pipeline, so the atlas and the overview can never
  // drift apart: classify → protect authored content → generate rim coasts →
  // fringe every coast with beach. Roads and POIs are traced FIRST because the
  // coast pass must not drown a settlement or sever a road.
  function buildGrid(miPerHex) {
    const grid = rasterizeTerrain(image, defs, miPerHex);
    grid.miPerHex = miPerHex;
    const pois = buildPois(markers, hiddenPois, miPerHex);
    const roads = (defs.roads || []).map((road) => ({
      id: road.id,
      name: road.name,
      hexes: traceChain(road.waypoints, markersById, miPerHex),
    })).filter((road) => road.hexes.length >= 2);
    const rivers = [];
    for (const river of defs.rivers || []) {
      rivers.push(...traceChain(river.waypoints, markersById, miPerHex));
    }
    const protectedKeys = new Set([
      ...pois.map((poi) => `${poi.col},${poi.row}`),
      ...roads.flatMap((road) => road.hexes),
    ]);
    const rim = naturalizeRimCoasts(grid, defs.plateFrame, defs.rimCoast, protectedKeys);
    const beaches = addBeaches(grid.terrain);
    return { grid, pois, roads, rivers, rim, beaches };
  }

  const masterMi = defs.master.miPerHex;
  const master = buildGrid(masterMi);
  if (preview) {
    writePreview(master.grid);
    return;
  }

  const { pois, roads, rivers } = master;

  const atlas = {
    type: 'worldAtlas',
    id: 'faerun',
    displayName: 'Faerûn World Atlas',
    miPerHex: masterMi,
    hexCols: master.grid.hexCols,
    hexRows: master.grid.hexRows,
    terrain: master.grid.terrain,
    pois,
    roads,
    rivers,
  };

  // Overview: one normal campaign map doc at a strategic scale so the whole
  // plate fits a single board inside the engine's 20k-hex ceiling. Same
  // pipeline, different scale — its rim coasts are generated at 24 mi/hex too.
  const overviewMi = defs.overview.miPerHex;
  const overviewBuilt = buildGrid(overviewMi);
  const overviewGrid = overviewBuilt.grid;
  const overview = {
    displayName: defs.overview.displayName,
    name: 'faerun-overview',
    type: 'outdoor',
    // Canonical scale stamp (2026-12-08 miPerHex change): the overview is the
    // ONE world map published at the strategic 24 mi/hex scale (the atlas and
    // every carved section are 6) — the doc carries it so the seed copy, the
    // refresh merge and the board legend all read the field, never a constant.
    miPerHex: overviewMi,
    gridSize: overviewGrid.hexRows,
    // The overview spans exactly the plate's sampled extent (owner directive
    // 2026-12-08: the excess east water — the old 2:1 pad — is cropped out).
    hexCols: overviewGrid.hexCols,
    terrain: overviewGrid.terrain,
    pois: overviewBuilt.pois,
    rivers: overviewBuilt.rivers,
    roads: overviewBuilt.roads,
    zoom: 1,
    panX: 0,
    panY: 0,
    partyPosition: {
      col: Math.floor(overviewGrid.hexCols / 2),
      row: Math.floor(overviewGrid.hexRows / 2),
    },
  };

  // Carve presets: px rects → 2:1 windows. Rects are clamped inside the plate's
  // printed frame first: a preset that reached into the margin would carve a
  // section whose first rows are poster stock, not geography.
  const frame = defs.plateFrame;
  const sections = (defs.sections || []).map((section) => {
    const rect = [
      Math.max(section.rect[0], frame.left),
      Math.max(section.rect[1], frame.top),
      Math.min(section.rect[2], frame.right),
      Math.min(section.rect[3], frame.bottom),
    ];
    const window = windowForPxRect(rect, masterMi);
    return {
      id: section.id,
      name: section.name,
      displayName: section.displayName,
      col: window.col,
      row: window.row,
      rows: window.rows,
      cols: window.cols,
      widthFits: window.widthFits,
    };
  });

  const sectionsDoc = {
    atlas: 'faerun-world',
    displayName: 'Faerûn',
    miPerHex: masterMi,
    hexCols: master.grid.hexCols,
    hexRows: master.grid.hexRows,
    // The whole-plate overview is published alongside the section presets: it is
    // the one world map that is COPIED into campaigns rather than carved, so it
    // needs its own regeneration lane and its own dropdown entry (the campaign
    // copy goes stale the moment the master is re-generated).
    overview: {
      id: 'world-map',
      name: overview.name,
      displayName: overview.displayName,
      miPerHex: overviewMi,
      rows: overviewGrid.hexRows,
      cols: overviewGrid.hexCols,
    },
    sections,
  };

  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(path.join(OUT_DIR, 'faerun-world.json'), JSON.stringify(atlas));
  fs.writeFileSync(path.join(OUT_DIR, 'faerun-overview.json'), JSON.stringify(overview, null, 2));
  fs.writeFileSync(path.join(OUT_DIR, 'faerun-sections.json'), JSON.stringify(sectionsDoc, null, 2));

  // Sanity report: canon anchor distances from emitted hex geometry.
  const report = [];
  let failed = false;
  for (const anchor of SANITY_ANCHORS) {
    const ma = markersById[anchor.a];
    const mb = markersById[anchor.b];
    if (!ma || !mb) { report.push(`MISSING anchor marker ${anchor.a}/${anchor.b}`); failed = true; continue; }
    const ha = pixelToHex(ma.x, ma.y, masterMi);
    const hb = pixelToHex(mb.x, mb.y, masterMi);
    const miles = hexDistanceMiles(`${ha.col},${ha.row}`, `${hb.col},${hb.row}`, masterMi);
    const drift = Math.abs(miles - anchor.miles) / anchor.miles;
    const ok = drift <= 0.1;
    if (!ok) failed = true;
    report.push(`${ok ? 'OK  ' : 'FAIL'} ${anchor.label}: ${miles.toFixed(0)} mi vs canon ${anchor.miles} mi (${(drift * 100).toFixed(1)}% drift)`);
  }
  const terrainCounts = {};
  for (const id of Object.values(master.grid.terrain)) terrainCounts[id] = (terrainCounts[id] || 0) + 1;

  console.log(`atlas ${master.grid.hexCols}×${master.grid.hexRows} = ${Object.keys(master.grid.terrain).length} hexes @ ${masterMi} mi/hex (rim coast +${master.rim} · beaches +${master.beaches})`);
  console.log(`overview ${overviewGrid.hexCols}×${overviewGrid.hexRows} = ${Object.keys(overviewGrid.terrain).length} hexes @ ${overviewMi} mi/hex (rim coast +${overviewBuilt.rim} · beaches +${overviewBuilt.beaches})`);
  console.log(`pois ${pois.length} · roads ${roads.length} · river hexes ${rivers.length} · sections ${sections.length}`);
  console.log(`terrain: ${JSON.stringify(terrainCounts)}`);
  for (const line of report) console.log(line);
  const tooWide = sections.filter((s) => !s.widthFits);
  if (tooWide.length) console.log(`WARN sections wider than their square window: ${tooWide.map((s) => s.id).join(', ')}`);
  if (failed) {
    console.error('Sanity anchors FAILED — emitted geometry drifts from canon.');
    process.exitCode = 1;
  }
}

// Run only when invoked directly — test imports of this module must not
// rasterize the plate.
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
