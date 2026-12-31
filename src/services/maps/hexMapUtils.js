/**
 * Pure hex math utilities for pointy-top hex grids.
 *
 * CANONICAL COORDINATES — OFFSET (odd-r): every stored hex address, rendered
 * position and in-memory hex object in the outdoor lane speaks OFFSET
 * (col, row): even rows sit at col·w, odd rows at (col + 0.5)·w, so a board
 * renders as a RECTANGLE (owner ruling 2026-12-08, plan
 * .opencode/plans/hex-offset-rectangular-map.md §3). The axial (q, r)
 * primitives below (hexRound, hexNeighbors, hexDistance) label the SAME
 * infinite hex lattice and stay the clean game-logic math; every seam that
 * holds offset data converts through offsetToAxial/axialToOffset (or the
 * offsetNeighbors/offsetDistance wrappers) and back. A wrong conversion
 * breaks travel silently — the round-trip identity tests in
 * hexMapUtils.test.js are the safety net for every seam.
 * No React dependencies, no side effects, no DOM access.
 */

// The canonical outdoor hex size — every outdoor surface (2D layers, the 3D
// diorama) renders the board 1:1 at HEX_SIZE, so the board-aware picking
// inverse below bakes it in instead of threading a size parameter (the
// hexViewMath.js precedent; outdoorConfig imports nothing — no cycle).
import { HEX_SIZE } from '../../config/outdoorConfig.js';

/**
 * Returns a "col,row" string for use as object keys (offset coordinates).
 * @param {number} col
 * @param {number} row
 * @returns {string}
 */
export function hexKey(col, row) {
  return `${col},${row}`;
}

/**
 * True when `key` is a usable "col,row" hex-key string (integer parts, optional
 * surrounding spaces, optional negatives). Rows loaded from disk can drift
 * (legacy docs carried object rows — see backlog 2026-11-02 BD), so every
 * read lane that parses stored keys should pre-screen with this.
 * @param {unknown} key
 * @returns {boolean}
 */
export function isValidHexKey(key) {
  return typeof key === 'string' && /^\s*-?\d+\s*,\s*-?\d+\s*$/.test(key);
}

/**
 * Parses "col,row" back to { col, row } (numbers). Fail-soft: a malformed row
 * (non-string, missing comma, junk parts) logs and returns null instead of
 * throwing — one corrupt stored row must skip its layer, not hard-lock the
 * whole map editor in the ErrorBoundary. Callers filter with isValidHexKey
 * or null-check the result.
 * @param {unknown} key
 * @returns {{ col: number, row: number } | null}
 */
export function parseHexKey(key) {
  if (!isValidHexKey(key)) {
    console.error(`parseHexKey: skipping malformed hex key ${JSON.stringify(key) ?? String(key)} (expected a "col,row" string like "7,2")`);
    return null;
  }
  const [col, row] = key.split(',');
  return { col: Number(col), row: Number(row) };
}

/**
 * Offset (odd-r) → axial conversion: q = col − (row − (row & 1)) / 2, r = row.
 * Exact bijection on the hex lattice — the same cell, relabeled. `row & 1`
 * works for negative rows too (two's-complement), and the round-trip identity
 * holds in both directions (pinned by the conversion tests).
 * @param {number} col
 * @param {number} row
 * @returns {{ q: number, r: number }}
 */
export function offsetToAxial(col, row) {
  return { q: col - (row - (row & 1)) / 2, r: row };
}

/**
 * Axial → offset (odd-r) conversion: col = q + (r − (r & 1)) / 2, row = r.
 * Exact inverse of offsetToAxial.
 * @param {number} q
 * @param {number} r
 * @returns {{ col: number, row: number }}
 */
export function axialToOffset(q, r) {
  return { col: q + (r - (r & 1)) / 2, row: r };
}

/**
 * Converts OFFSET coordinates to pixel center coordinates (pointy-top).
 * Even rows sit at col·w; odd rows shift +0.5·w — an alternating (never
 * cumulative) offset, so a cols×rows board renders as a RECTANGLE. This is
 * the one rendering projection: every layer, the 3D scene and the hover/click
 * mapping all read stored offset addresses through here.
 * @param {number} col
 * @param {number} row
 * @param {number} size - hex radius in SVG pixels
 * @returns {{ x: number, y: number }}
 */
export function hexToPixel(col, row, size) {
  const x = size * Math.sqrt(3) * (col + (row & 1) / 2);
  const y = size * 3 / 2 * row;
  return { x, y };
}

/**
 * Converts pixel position to fractional AXIAL coordinates (the canonical
 * inverse of the lattice projection — the offset layout places its hexes on
 * the same lattice points, so the axial inverse is exact for both). Rounding
 * to a nearest cell goes through pixelToHexSnapped.
 * @param {number} x
 * @param {number} y
 * @param {number} size - hex radius in SVG pixels
 * @returns {{ q: number, r: number }}
 */
export function pixelToAxial(x, y, size) {
  const r = (2 / 3 * y) / size;
  const q = (x / (size * Math.sqrt(3))) - r / 2;
  return { q, r };
}

/**
 * Rounds fractional axial coordinates to the nearest integer axial coordinate
 * via the canonical cube-round: round q/r/s independently, then recompute the
 * axis with the largest rounding residual by constraint so the rounded cube
 * triple always satisfies rq + rr + rs === 0 (the invariant every
 * hexDistance/hexNeighbors computation in this file assumes). On exact ties
 * the third axis (s) is the one snapped. Axial { q, r } bytes are unchanged
 * on ties (s is not returned); the fix seals the previously uncorrected
 * fall-through that leaked cube-inconsistent triples, e.g. (-2.6, 1.2)
 * rounding to the triple {-3, 1, 1} (sum -1) under the old strict-greater
 * dq/dr/ds chain.
 * @param {number} q
 * @param {number} r
 * @returns {{ q: number, r: number }}
 */
export function hexRound(q, r) {
  const s = -q - r;
  let rq = Math.round(q);
  let rr = Math.round(r);
  let rs = Math.round(s);
  const dq = Math.abs(rq - q);
  const dr = Math.abs(rr - r);
  const ds = Math.abs(rs - s);
  if (dq > dr && dq > ds) {
    rq = -rr - rs;
  } else if (dr > ds) {
    rr = -rq - rs;
  } else {
    // s residual is largest or tied-largest: snap s by constraint (canonical
    // cube_round else-arm). The old chain stopped here, never correcting.
    rs = -rq - rr;
  }
  return { q: rq, r: rr };
}

/**
 * Converts pixel position to the nearest hex, returned as snapped OFFSET
 * (col, row) — the click/hover mapping every interactive lane reads. The
 * nearest-lattice-point answer is label-independent: cube-round the fractional
 * axial coordinates (exact nearest on the lattice), then relabel to offset.
 * @param {number} x
 * @param {number} y
 * @param {number} size - hex radius in SVG pixels
 * @returns {{ col: number, row: number }}
 */
export function pixelToHexSnapped(x, y, size) {
  const frac = pixelToAxial(x, y, size);
  const rounded = hexRound(frac.q, frac.r);
  return axialToOffset(rounded.q, rounded.r);
}

/**
 * Board-aware nearest-hex picking inverse — the 3D diorama's pointer-pick
 * lane reads world points through here (hex3dScene.js _pickHexFromEvent).
 *
 * THE LAW (pinned): the nearest hex CENTER to (x, y), scanned over the
 * cols×rows board — O(n) is fine: boards top out at ~19,500 hexes and
 * pointer events are human-rate. BOUNDS: the board's pixel rectangle
 * (getHexGridPixelDimensions) is "over the board" — a point inside it always
 * answers its nearest center (a chamfered-corner point inside the rectangle
 * but outside every hexagon still resolves to an edge hex; the rectangle is
 * the board's bounds law). FORGIVENESS: a point up to HALF A HEX
 * (HEX_SIZE / 2) beyond the rectangle still clamps to that nearest center —
 * the 3D board sits on a table and a near-miss at the rim should read as the
 * edge hex, not vanish. Beyond the band: null — an honest absence, never a
 * clamp-to-edge lie (the scenePicking.js cellFromWorld law).
 *
 * Distinct from pixelToHexSnapped: this inverse is BOARD-aware (bounds +
 * clamp band) and rides the canonical HEX_SIZE; the snapped inverse is
 * size-parameterised and lattice-infinite.
 */
export function pixelToHex(x, y, hexCols, hexRows) {
  const dims = getHexGridPixelDimensions(hexCols, hexRows, HEX_SIZE);
  const band = HEX_SIZE / 2;
  const inBand = x >= dims.offsetX - band
    && x <= dims.offsetX + dims.width + band
    && y >= dims.offsetY - band
    && y <= dims.offsetY + dims.height + band;
  if (!inBand) return null;
  let best = null;
  let bestDist = Infinity;
  for (const { col, row } of getAllHexes(hexCols, hexRows)) {
    const c = hexToPixel(col, row, HEX_SIZE);
    const d = (c.x - x) ** 2 + (c.y - y) ** 2;
    if (d < bestDist) {
      bestDist = d;
      best = { col, row };
    }
  }
  return best;
}

/**
 * Returns the 6 neighboring AXIAL coordinates for a given axial hex.
 * Axial primitive — offset callers use offsetNeighbors.
 * @param {number} q
 * @param {number} r
 * @returns {Array<{ q: number, r: number }>}
 */
export function hexNeighbors(q, r) {
  return [
    { q: q + 1, r },
    { q: q - 1, r },
    { q, r: r + 1 },
    { q, r: r - 1 },
    { q: q + 1, r: r - 1 },
    { q: q - 1, r: r + 1 },
  ];
}

/**
 * Returns the 6 neighboring OFFSET (col, row) coordinates for a given hex —
 * the seam wrapper game logic uses: convert to axial, take the axial
 * neighbor set, convert back. The physical lattice adjacency is identical to
 * hexNeighbors; only the labels differ.
 * @param {number} col
 * @param {number} row
 * @returns {Array<{ col: number, row: number }>}
 */
export function offsetNeighbors(col, row) {
  const { q, r } = offsetToAxial(col, row);
  return hexNeighbors(q, r).map(n => axialToOffset(n.q, n.r));
}

/**
 * Returns the distance between two AXIAL hexes in hex steps.
 * Axial primitive — offset callers use offsetDistance.
 * @param {{ q: number, r: number }} a
 * @param {{ q: number, r: number }} b
 * @returns {number}
 */
export function hexDistance(a, b) {
  return (Math.abs(a.q - b.q) + Math.abs(a.r - b.r) + Math.abs(a.q + a.r - b.q - b.r)) / 2;
}

/**
 * Returns the distance between two OFFSET hexes in hex steps — the seam
 * wrapper: convert both to axial, run the axial distance.
 * @param {{ col: number, row: number }} a
 * @param {{ col: number, row: number }} b
 * @returns {number}
 */
export function offsetDistance(a, b) {
  return hexDistance(offsetToAxial(a.col, a.row), offsetToAxial(b.col, b.row));
}

/**
 * Returns the { x, y } offset for one corner of a pointy-top hex.
 * @param {number} cornerIndex - 0 through 5
 * @param {number} size - hex radius in SVG pixels
 * @returns {{ x: number, y: number }}
 */
export function hexCornerOffset(cornerIndex, size) {
  const angleDeg = 60 * cornerIndex - 30;
  const angleRad = angleDeg * Math.PI / 180;
  return {
    x: size * Math.cos(angleRad),
    y: size * Math.sin(angleRad),
  };
}

/**
 * Returns an array of 6 { x, y } corner points for a hexagon centered at (centerX, centerY).
 * @param {number} centerX
 * @param {number} centerY
 * @param {number} size - hex radius in SVG pixels
 * @returns {Array<{ x: number, y: number }>}
 */
export function hexCorners(centerX, centerY, size) {
  const corners = [];
  for (let i = 0; i < 6; i++) {
    const offset = hexCornerOffset(i, size);
    corners.push({
      x: centerX + offset.x,
      y: centerY + offset.y,
    });
  }
  return corners;
}

/**
 * Returns an SVG path "d" attribute string for a hexagon centered at (cx, cy).
 * @param {number} cx
 * @param {number} cy
 * @param {number} size - hex radius in SVG pixels
 * @returns {string}
 */
export function hexToSVGPath(cx, cy, size) {
  const corners = hexCorners(cx, cy, size);
  const d = corners.map((c, i) => `${i === 0 ? 'M' : 'L'}${c.x},${c.y}`).join(' ') + ' Z';
  return d;
}

/**
 * Returns an array of all { col, row } OFFSET coordinates in a rectangular
 * grid (row-major).
 * @param {number} width - number of columns
 * @param {number} height - number of rows
 * @returns {Array<{ col: number, row: number }>}
 */
export function getAllHexes(width, height) {
  const hexes = [];
  for (let row = 0; row < height; row++) {
    for (let col = 0; col < width; col++) {
      hexes.push({ col, row });
    }
  }
  return hexes;
}

/**
 * Returns the total pixel dimensions and offsets of a full OFFSET hex grid —
 * a RECTANGLE (the odd-row half-hex shift alternates, never accumulates):
 *   Leftmost point: left corner of hex (0, 0) = -size * sqrt(3) / 2
 *   Rightmost point: right corner of the easternmost hex. Odd rows extend
 *     half a hex further east, and an odd row exists iff height >= 2:
 *       height >= 2: size * sqrt(3) * width
 *       height == 1: size * sqrt(3) * (width - 0.5)
 *   Topmost point: top corner of hex (0, 0) = -size
 *   Bottommost point: bottom corner of the last row
 *     = size * (1.5 * (height - 1) + 1)
 * @param {number} width - number of columns
 * @param {number} height - number of rows
 * @param {number} size - hex radius in SVG pixels
 * @returns {{ width: number, height: number, offsetX: number, offsetY: number, centerX: number, centerY: number }}
 */
export function getHexGridPixelDimensions(width, height, size) {
  const xMin = -size * Math.sqrt(3) / 2;
  const xMax = size * Math.sqrt(3) * ((width - 1) + (height >= 2 ? 1 : 0.5));
  const yMin = -size;
  const yMax = size * (1.5 * (height - 1) + 1);

  return {
    width: xMax - xMin,
    height: yMax - yMin,
    offsetX: xMin,
    offsetY: yMin,
    centerX: (xMin + xMax) / 2,
    centerY: (yMin + yMax) / 2,
  };
}

/**
 * Deterministic winding offset for a pair of adjacent hexes, producing
 * a perpendicular offset (in pixels) for smooth river/road curves.
 * Based only on hex coordinates, so it's consistent across reloads.
 * @param {number} col1
 * @param {number} row1
 * @param {number} col2
 * @param {number} row2
 * @param {number} [maxOffset=5]
 * @returns {number}
 */
export function windingOffset(col1, row1, col2, row2, maxOffset = 5) {
  const n = Math.sin(col1 * 127.1 + row1 * 311.7 + col2 * 74.7 + row2 * 243.3) * 43758.5453;
  return (n - Math.floor(n)) * maxOffset * 2 - maxOffset;
}

/**
 * Determines whether two POI types should be connectable by roads.
 * Roads connect cities ↔ cities, cities ↔ settlements, settlements ↔ settlements.
 * @param {string} typeA
 * @param {string} typeB
 * @returns {boolean}
 */
export function isRoadConnectable(typeA, typeB) {
  const roadable = new Set(['city', 'settlement']);
  return roadable.has(typeA) && roadable.has(typeB);
}

/**
 * A* pathfinding on the hex grid between two OFFSET coordinates.
 * Returns an ordered array of { col, row } waypoints (including start and end).
 * Cost function prefers plains and avoids water/mountains.
 * @param {{ col: number, row: number }} start
 * @param {{ col: number, row: number }} end
 * @param {number} hexCols
 * @param {number} hexRows
 * @param {Record<string, string>} terrain - hex key → terrain id
 * @returns {Array<{ col: number, row: number }> | null}
 */
const HEX_TERRAIN_COST = {
  plains: 1, beach: 1.2, hills: 1.5, forest: 1.5,
  desert: 1.8, tundra: 1.8, swamp: 2.5, mountains: 4, water: 10,
};

function cheapestOpenKey(openSet, fScore) {
  let current = null;
  let currentF = Infinity;
  for (const k of openSet) {
    const f = fScore[k] ?? Infinity;
    if (f < currentF) {
      currentF = f;
      current = k;
    }
  }
  return current;
}

function reconstructHexPath(cameFrom, endKey, end) {
  const path = [{ col: end.col, row: end.row }];
  let c = endKey;
  while (cameFrom[c]) {
    const [col, row] = cameFrom[c].split(',').map(Number);
    path.unshift({ col, row });
    c = cameFrom[c];
  }
  return path;
}

export function findHexPath(start, end, hexCols, hexRows, terrain = {}) {
  const key = (col, row) => `${col},${row}`;
  const startKey = key(start.col, start.row);
  const endKey = key(end.col, end.row);
  if (startKey === endKey) return [start];

  const openSet = new Set([startKey]);
  const cameFrom = {};
  const gScore = { [startKey]: 0 };
  const fScore = { [startKey]: offsetDistance(start, end) };

  while (openSet.size > 0) {
    const current = cheapestOpenKey(openSet, fScore);

    if (current === endKey) {
      return reconstructHexPath(cameFrom, endKey, end);
    }

    openSet.delete(current);
    const [col, row] = current.split(',').map(Number);

    for (const n of offsetNeighbors(col, row)) {
      if (n.col < 0 || n.col >= hexCols || n.row < 0 || n.row >= hexRows) continue;
      const nk = key(n.col, n.row);
      const terrainId = terrain[nk] || 'plains';
      const cost = HEX_TERRAIN_COST[terrainId] ?? 2;
      const tentative = (gScore[current] ?? Infinity) + cost;
      if (tentative >= (gScore[nk] ?? Infinity)) continue;
      cameFrom[nk] = current;
      gScore[nk] = tentative;
      fScore[nk] = tentative + offsetDistance(n, end);
      openSet.add(nk);
    }
  }

  return null; // No path found
}

/**
 * Orders a set of connected OFFSET hex coordinates into a linear path
 * by walking from one endpoint to another.
 * @param {Array<{ col: number, row: number }>} hexes
 * @returns {Array<{ col: number, row: number }>}
 */
export function orderHexPath(hexes) {
  if (hexes.length <= 2) return hexes;

  const hexKeys = new Set(hexes.map(h => `${h.col},${h.row}`));
  const adj = {};
  for (const h of hexes) {
    const k = `${h.col},${h.row}`;
    adj[k] = offsetNeighbors(h.col, h.row)
      .filter(n => hexKeys.has(`${n.col},${n.row}`))
      .map(n => `${n.col},${n.row}`);
  }

  // Find endpoints (nodes with exactly 1 neighbor)
  const ends = Object.keys(adj).filter(k => adj[k].length === 1);
  if (ends.length < 2) {
    // Loop or single node — return as-is
    return hexes;
  }

  // Walk the chain from one endpoint, never revisiting: a chain whose hexes
  // touch themselves (a sharp meander, or two waypoints doubling back) forms
  // a CYCLE — the old prev-only filter orbited it forever and grew `ordered`
  // without bound (OOM-crashed the renderer opening a coarse-scale world map).
  // The visited set also subsumes the prev exclusion.
  const ordered = [];
  const visited = new Set();
  let current = ends[0];
  while (current && !visited.has(current)) {
    visited.add(current);
    const [col, row] = current.split(',').map(Number);
    ordered.push({ col, row });
    const nexts = adj[current].filter(k => !visited.has(k));
    current = nexts.length > 0 ? nexts[0] : null;
  }

  return ordered;
}

/**
 * Decomposes a connected set of hexes into linear polyline SEGMENTS that
 * together cover every hex and every in-set neighbour edge — including
 * BRANCHING chains (river tributaries). Each segment runs one corridor:
 * endpoint-to-endpoint / junction-to-junction, so a fork renders as several
 * strokes sharing the junction hex instead of one truncated spine (the
 * single-spine orderHexPath walk silently drops every hex past a junction —
 * bug-river-branches-dropped-by-orderHexPath).
 * Cycle-safe under the same contract as orderHexPath's visited-set walk:
 * every edge is consumed at most once, so a chain whose hexes touch
 * themselves terminates (the OOM guard T17b pins applies here too).
 * @param {Array<{ col: number, row: number }>} hexes — unique, connected
 * @returns {Array<Array<{ col: number, row: number }>>} one segment per
 *   corridor, each ≥2 hexes; a pure loop (no hex with degree ≠ 2) passes
 *   through as the single input-ordered segment
 */
export function decomposeHexChain(hexes) {
  if (hexes.length === 0) return [];
  if (hexes.length <= 2) return [hexes];

  const keyOf = h => `${h.col},${h.row}`;
  const hexKeys = new Set(hexes.map(keyOf));
  const adj = {};
  for (const h of hexes) {
    const k = keyOf(h);
    adj[k] = offsetNeighbors(h.col, h.row)
      .filter(n => hexKeys.has(`${n.col},${n.row}`))
      .map(n => `${n.col},${n.row}`);
  }

  // Special vertices = ends (degree 1) and forks (degree ≥3); degree-2 hexes
  // are corridor interior. No special vertices = a pure loop — pass through.
  const specials = Object.keys(adj).filter(k => adj[k].length !== 2);
  if (specials.length === 0) return [hexes];

  const edgeKey = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);
  const parse = k => {
    const [col, row] = k.split(',').map(Number);
    return { col, row };
  };
  const used = new Set();
  const segments = [];
  for (const start of specials) {
    for (const first of adj[start]) {
      if (used.has(edgeKey(start, first))) continue;
      used.add(edgeKey(start, first));
      const segment = [parse(start), parse(first)];
      let current = first;
      // Follow the corridor through degree-2 hexes; it ends when the walk
      // lands on another special (end/fork — already pushed — or `start`
      // itself when a loop hangs off it) or no unused edge remains.
      while (adj[current].length === 2) {
        const next = adj[current].find(k => !used.has(edgeKey(current, k)));
        if (next === undefined) break;
        used.add(edgeKey(current, next));
        segment.push(parse(next));
        current = next;
      }
      segments.push(segment);
    }
  }
  return segments;
}

/**
 * Dense waypoint series through ordered hex centers: 3 perpendicular-offset
 * waypoints per hex pair (hash-local offset + a slow global meander) plus the
 * final center. THE shape law for rivers and roads — the 2D SVG strokes and
 * the 3D diorama ribbons both ride these exact points so one board reads as
 * one world on both surfaces (map-visual-polish Phase 2 item 11).
 * Each waypoint carries its SOURCE hex (col/row) so renderers can sample
 * terrain under the meander without inverting hex math.
 * @param {Array<{ col: number, row: number }>} orderedHexes
 * @param {number} size - hex radius in pixels
 * @param {number} [windAmount=4] - max perpendicular offset in pixels
 * @returns {Array<{ x: number, y: number, col: number, row: number }>}
 */
export function windingWaypoints(orderedHexes, size, windAmount = 4) {
  if (!orderedHexes || orderedHexes.length < 2) return [];

  const centers = orderedHexes.map(h => hexToPixel(h.col, h.row, size));
  const subdivisions = 3;
  const rawPoints = [];

  for (let i = 0; i < centers.length - 1; i++) {
    const a = centers[i];
    const b = centers[i + 1];
    const hA = orderedHexes[i];
    const hB = orderedHexes[i + 1];

    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const segLen = Math.sqrt(dx * dx + dy * dy) || 1;
    const px = -dy / segLen;
    const py = dx / segLen;

    // Accumulated path length for smooth meander
    const overallLength = i * segLen;

    for (let j = 0; j < subdivisions; j++) {
      const t = j / subdivisions;
      const bx = a.x + dx * t;
      const by = a.y + dy * t;

      // Per-segment offset from hex pair hash
      const localOffset = windingOffset(hA.col, hA.row, hB.col, hB.row, windAmount);
      // Larger-scale meander based on overall position along the path
      const globalMeander = Math.sin(overallLength * 0.04) * windAmount * 0.6;

      const offset = localOffset + globalMeander;
      rawPoints.push({ x: bx + px * offset, y: by + py * offset, col: hA.col, row: hA.row });
    }
  }

  // Last hex center
  const last = orderedHexes[orderedHexes.length - 1];
  const lastC = centers[centers.length - 1];
  rawPoints.push({ x: lastC.x, y: lastC.y, col: last.col, row: last.row });

  return rawPoints;
}

/**
 * Generates a smooth winding SVG path string through ordered hex centers.
 * Uses quadratic beziers through the shared windingWaypoints series.
 * @param {Array<{ col: number, row: number }>} orderedHexes
 * @param {number} size - hex radius in pixels
 * @param {string} color - stroke color
 * @param {number} strokeWidth
 * @param {number} [windAmount=4] - max perpendicular offset in pixels
 * @returns {{ path: string, fill: string, stroke: string, strokeWidth: number }}
 */
export function buildWindingPathDescriptor(orderedHexes, size, color, strokeWidth, windAmount = 4) {
  if (!orderedHexes || orderedHexes.length === 0) return null;
  if (orderedHexes.length === 1) {
    return { path: '', fill: color, stroke: 'none', strokeWidth: 0 };
  }

  const rawPoints = windingWaypoints(orderedHexes, size, windAmount);
  const lastC = rawPoints[rawPoints.length - 1];

  // Build smooth quadratic bezier path through all waypoints
  const parts = [`M${rawPoints[0].x},${rawPoints[0].y}`];
  for (let i = 1; i < rawPoints.length - 1; i++) {
    const cur = rawPoints[i];
    const next = rawPoints[i + 1];
    const midX = (cur.x + next.x) / 2;
    const midY = (cur.y + next.y) / 2;
    parts.push(`Q${cur.x},${cur.y} ${midX},${midY}`);
  }
  // Final segment to last point
  const pen = rawPoints[rawPoints.length - 2];
  parts.push(`Q${pen.x},${pen.y} ${lastC.x},${lastC.y}`);

  return {
    path: parts.join(''),
    fill: 'none',
    stroke: color,
    strokeWidth,
  };
}