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
import { TERRAIN_TYPES } from '../src/config/outdoorConfig.js';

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

// ─── Hex math (pointy-top axial, mirroring src hexMapUtils geometry) ────────
const SQRT3 = Math.sqrt(3);

// A hex whose NEIGHBOUR distance is `miPerHex` miles has circumradius
// miPerHex / sqrt(3): x_mi = miPerHex * (q + r/2), y_mi = miPerHex * 0.866 * r.
export function hexCenterMiles(q, r, miPerHex) {
  return { x: miPerHex * (q + r / 2), y: miPerHex * (SQRT3 / 2) * r };
}

export function pixelToHex(px, py, miPerHex) {
  const miPerPx = MI_PER_PX;
  const xMi = px * miPerPx;
  const yMi = py * miPerPx;
  const r = yMi / ((SQRT3 / 2) * miPerHex);
  const q = xMi / miPerHex - r / 2;
  return { q: Math.round(q), r: Math.round(r) };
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
export function classifyTerrain(image, clusters, clusterToTerrain, correctionZones, q, r, miPerHex) {
  const center = hexCenterMiles(q, r, miPerHex);
  const px = Math.round(center.x / MI_PER_PX);
  const py = Math.round(center.y / MI_PER_PX);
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

  for (const zone of correctionZones) {
    if (pointInPolygon(px, py, zone.polygon)) return zone.terrain;
  }

  let best = 0;
  let bestD = Infinity;
  for (let c = 0; c < clusters.length; c++) {
    const d = dist2(rgb, clusters[c].rgb);
    if (d < bestD) { bestD = d; best = c; }
  }
  return clusterToTerrain[String(best)] ?? 'plains';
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
  for (let r = 0; r < hexRows; r++) {
    for (let q = 0; q < hexCols; q++) {
      // Hex centres that fall off the plate edge read as water (open sea).
      const center = hexCenterMiles(q, r, miPerHex);
      const px = center.x / MI_PER_PX;
      const py = center.y / MI_PER_PX;
      if (px < 0 || py < 0 || px >= image.width || py >= image.height) {
        terrain[`${q},${r}`] = 'water';
        continue;
      }
      terrain[`${q},${r}`] = classifyTerrain(image, defs.clusters, defs.clusterToTerrain, defs.correctionZones, q, r, miPerHex);
    }
  }
  return { hexCols, hexRows, terrain };
}

// Coast pass: water hexes hemmed in by land read as beach (the plate's pale
// shoreline is only a pixel or two wide and samples miss it). Two-phase on
// purpose: converting in place would let each new beach count as "land" for
// its water neighbours and cascade the conversion across the open ocean.
export function addBeaches(terrain) {
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, -1], [-1, 1]];
  const toBeach = [];
  for (const [key, id] of Object.entries(terrain)) {
    if (id !== 'water') continue;
    const [q, r] = key.split(',').map(Number);
    let land = 0;
    for (const [dq, dr] of dirs) {
      const neighbor = terrain[`${q + dq},${r + dr}`];
      if (neighbor && neighbor !== 'water') land += 1;
    }
    if (land >= 2) toBeach.push(key);
  }
  for (const key of toBeach) terrain[key] = 'beach';
  return toBeach.length;
}

// Engine invariant: HexMap derives hexCols = gridSize × 2, so every outdoor
// doc must be 2:1. The plate's aspect (~1.34) is not — pad the east with
// water. The plate's own east edge is already open ocean (its easternmost
// columns are pure water), so the pad reads as uncharted eastern sea instead
// of the renderer's default fill for missing keys.
export function padToTwoByOne(grid) {
  const cols = grid.hexRows * 2;
  if (cols <= grid.hexCols) return grid;
  const terrain = { ...grid.terrain };
  for (let q = grid.hexCols; q < cols; q++) {
    for (let r = 0; r < grid.hexRows; r++) terrain[`${q},${r}`] = 'water';
  }
  return { ...grid, terrain, hexCols: cols };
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
    for (const key of hexLine(ha, hb)) push(key);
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
// A preset rect (plate px) becomes a 2:1 window: rows from the rect's height,
// bumped until cols = 2×rows also span its width, centred on the rect.
export function windowForPxRect(rect, miPerHex, maxRows = 100) {
  const [x0, y0, x1, y1] = rect;
  const widthMi = (x1 - x0) * MI_PER_PX;
  const heightMi = (y1 - y0) * MI_PER_PX;
  let rows = Math.ceil(heightMi / ((SQRT3 / 2) * miPerHex));
  rows = Math.min(maxRows, Math.max(5, rows));
  // Ensure the width fits too; if not, the rect is too wide for 2:1 — report.
  const cols = rows * 2;
  const widthFits = widthMi <= cols * miPerHex;
  const centerX = (x0 + x1) / 2;
  const centerY = (y0 + y1) / 2;
  const centerHex = pixelToHex(centerX, centerY, miPerHex);
  const q = Math.max(0, centerHex.q - Math.floor(cols / 2));
  const r = Math.max(0, centerHex.r - Math.floor(rows / 2));
  return { q, r, rows, cols, widthFits };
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
  const [aq, ar] = aKey.split(',').map(Number);
  const [bq, br] = bKey.split(',').map(Number);
  const dq = Math.abs(aq - bq);
  const dr = Math.abs(ar - br);
  const ds = Math.abs((aq + ar) - (bq + br));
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
      q: hex.q,
      r: hex.r,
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

// --preview: downsampled classification map (app terrain colours) so the
// cluster→terrain mapping and correction zones can be eyeballed against the
// plate. Writes scripts/data/faerun/.preview.png (gitignored cache).
function writePreview(image, defs, stride = 4) {
  const w = Math.floor(image.width / stride);
  const h = Math.floor(image.height / stride);
  const rgb = Buffer.alloc(w * h * 3);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const px = x * stride;
      const py = y * stride;
      const rgbPixel = image.pixel(px, py);
      let terrain = 'plains';
      let zoned = false;
      for (const zone of defs.correctionZones) {
        if (pointInPolygon(px, py, zone.polygon)) { terrain = zone.terrain; zoned = true; break; }
      }
      if (!zoned) {
        let best = 0;
        let bestD = Infinity;
        for (let c = 0; c < defs.clusterCount; c++) {
          const d = dist2(rgbPixel, defs.centers[c]);
          if (d < bestD) { bestD = d; best = c; }
        }
        terrain = defs.clusterToTerrain[String(best)] ?? 'plains';
      }
      const [r, g, b] = hexToRgbBytes(TERRAIN_FILLS[terrain] || '#ff00ff');
      const i = (y * w + x) * 3;
      rgb[i] = r;
      rgb[i + 1] = g;
      rgb[i + 2] = b;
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
  const image = loadPng();

  // One k-means run per generation: the cluster table feeds both the raster
  // passes and (via --preview) the classification preview.
  defs.clusters = kmeans(image, { k: defs.k });

  if (preview) {
    defs.clusterCount = defs.k;
    defs.centers = defs.clusters.map((c) => c.rgb);
    writePreview(image, defs);
    return;
  }

  if (probe) {
    const clusters = kmeans(image, { k: defs.k ?? 14 });
    for (const c of clusters) {
      console.log(`cluster ${String(c.cluster).padStart(2)} ${c.hex} rgb(${c.rgb.join(',')}) count=${c.count} centroid=(${c.centroid.join(',')})`);
    }
    return;
  }

  const masterMi = defs.master.miPerHex;
  const master = rasterizeTerrain(image, defs, masterMi);
  const beaches = addBeaches(master.terrain);

  const roads = (defs.roads || []).map((road) => ({
    id: road.id,
    name: road.name,
    hexes: traceChain(road.waypoints, markersById, masterMi),
  })).filter((road) => road.hexes.length >= 2);

  const rivers = [];
  for (const river of defs.rivers || []) {
    rivers.push(...traceChain(river.waypoints, markersById, masterMi));
  }

  const pois = buildPois(markers, defs.hiddenPois || [], masterMi);

  const atlas = {
    type: 'worldAtlas',
    id: 'faerun',
    displayName: 'Faerûn World Atlas',
    miPerHex: masterMi,
    hexCols: master.hexCols,
    hexRows: master.hexRows,
    terrain: master.terrain,
    pois,
    roads,
    rivers,
  };

  // Overview: one normal campaign map doc at a strategic scale so the whole
  // plate fits a single board inside the engine's 20k-hex ceiling.
  const overviewMi = defs.overview.miPerHex;
  const overviewGrid = rasterizeTerrain(image, defs, overviewMi);
  const overviewBeaches = addBeaches(overviewGrid.terrain);
  const overviewPadded = padToTwoByOne(overviewGrid);
  const overviewPois = buildPois(markers, defs.hiddenPois || [], overviewMi);
  const overviewRoads = (defs.roads || []).map((road) => ({
    id: road.id,
    name: road.name,
    hexes: traceChain(road.waypoints, markersById, overviewMi),
  })).filter((road) => road.hexes.length >= 2);
  const overviewRivers = [];
  for (const river of defs.rivers || []) {
    overviewRivers.push(...traceChain(river.waypoints, markersById, overviewMi));
  }
  const overview = {
    displayName: defs.overview.displayName,
    name: 'faerun-overview',
    type: 'outdoor',
    gridSize: overviewGrid.hexRows,
    terrain: overviewPadded.terrain,
    pois: overviewPois,
    rivers: overviewRivers,
    roads: overviewRoads,
    zoom: 1,
    panX: 0,
    panY: 0,
    partyPosition: {
      q: Math.floor(overviewGrid.hexCols / 2),
      r: Math.floor(overviewGrid.hexRows / 2),
    },
  };

  // Carve presets: px rects → 2:1 windows.
  const sections = (defs.sections || []).map((section) => {
    const window = windowForPxRect(section.rect, masterMi);
    return {
      id: section.id,
      name: section.name,
      displayName: section.displayName,
      q: window.q,
      r: window.r,
      rows: window.rows,
      widthFits: window.widthFits,
    };
  });

  const sectionsDoc = {
    atlas: 'faerun-world',
    displayName: 'Faerûn',
    miPerHex: masterMi,
    hexCols: master.hexCols,
    hexRows: master.hexRows,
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
    const miles = hexDistanceMiles(`${ha.q},${ha.r}`, `${hb.q},${hb.r}`, masterMi);
    const drift = Math.abs(miles - anchor.miles) / anchor.miles;
    const ok = drift <= 0.1;
    if (!ok) failed = true;
    report.push(`${ok ? 'OK  ' : 'FAIL'} ${anchor.label}: ${miles.toFixed(0)} mi vs canon ${anchor.miles} mi (${(drift * 100).toFixed(1)}% drift)`);
  }
  const terrainCounts = {};
  for (const id of Object.values(master.terrain)) terrainCounts[id] = (terrainCounts[id] || 0) + 1;

  console.log(`atlas ${master.hexCols}×${master.hexRows} = ${Object.keys(master.terrain).length} hexes @ ${masterMi} mi/hex (beaches: ${beaches})`);
  console.log(`overview ${overviewPadded.hexCols}×${overviewPadded.hexRows} = ${Object.keys(overviewPadded.terrain).length} hexes @ ${overviewMi} mi/hex (beaches: ${overviewBeaches})`);
  console.log(`pois ${pois.length} · roads ${roads.length} · river hexes ${rivers.length} · sections ${sections.length}`);
  console.log(`terrain: ${JSON.stringify(terrainCounts)}`);
  for (const line of report) console.log(line);
  const tooWide = sections.filter((s) => !s.widthFits);
  if (tooWide.length) console.log(`WARN sections too wide for 2:1: ${tooWide.map((s) => s.id).join(', ')}`);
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
