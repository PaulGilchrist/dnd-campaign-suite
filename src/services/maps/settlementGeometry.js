// Settlement-map geometry — THE single geometry source (settlement-maps plan
// §3.2): the 2D render layers, the drag guards, the auto-facing hook and the
// generator all import from here, so curve math, facing convention and
// occupancy rasterization can never drift between surfaces.
//
// All math is in CELL space (floats); pixels are a render concern. Screen
// coordinates: x right, y DOWN.
//
// Rotation convention (owner ruling 2026-12-16, pinned by the tests):
// `rotation` is degrees, any angle; 0° = the door faces grid SOUTH (+y);
// positive angles rotate clockwise on screen. The door normal vector is
//   normal(r) = (-sin r, cos r)
// and the footprint corners are center + R(r)·local with the standard
// screen rotation matrix R(r) = [[cos r, -sin r], [sin r, cos r]] — which
// maps local (0, 1) (the door-side face midpoint) exactly onto normal(r).

import { ROAD_SETBACK_CELLS, DEFAULT_ROAD_WIDTH } from '../../config/settlementConfig.js';

// ── Cell keys ───────────────────────────────────────────────────────────────
// The "gx,gy" string idiom every square-grid lane already speaks (indoor
// walls/fog, the settlement roads guard).
export const cellKey = (x, y) => `${x},${y}`;

const CELL_KEY_ROW = /^\d+,\d+$/;

// Lenient-by-contract parse: valid non-negative "x,y" strings → {x, y};
// anything else → null. The server guards refuse malformed rows at the write
// seam, so a null here means "not an address on any grid" (the same verdict
// outdoorTerrainBoundsError renders).
export function parseCellKey(key) {
  if (typeof key !== 'string' || !CELL_KEY_ROW.test(key)) return null;
  const [x, y] = key.split(',').map(Number);
  return { x, y };
}

// ── Rotation helpers ────────────────────────────────────────────────────────
export function normalizeRotation(deg) {
  return ((deg % 360) + 360) % 360;
}

// The convention default: a document row without a finite rotation reads 0°
// (door south) — the documented convention, not an invented fallback.
const rotationOf = (building) =>
  (Number.isFinite(building?.rotation) ? building.rotation : 0);

const rad = (deg) => (deg * Math.PI) / 180;

// Door-normal vector for a rotation (see the header law).
export function doorNormal(deg) {
  const r = rad(normalizeRotation(deg));
  return { x: -Math.sin(r), y: Math.cos(r) };
}

// ── Buildings ───────────────────────────────────────────────────────────────
// Anchor (x, y) is the footprint's TOP-LEFT cell (unrotated); the footprint
// spans [x, x+w] × [y, y+h] in cell space and rotates about its CENTER.
export function buildingCenter(building) {
  return { x: building.x + building.w / 2, y: building.y + building.h / 2 };
}

// The four rotated footprint corners, in cell-space floats.
export function buildingCorners(building) {
  const c = buildingCenter(building);
  const r = rad(rotationOf(building));
  const cos = Math.cos(r);
  const sin = Math.sin(r);
  const hw = building.w / 2;
  const hh = building.h / 2;
  // Local corners: (±hw, ±hh) — the door side is local +y (south at r=0).
  const local = [
    { x: -hw, y: -hh },
    { x: hw, y: -hh },
    { x: hw, y: hh },
    { x: -hw, y: hh },
  ];
  return local.map((p) => ({
    x: c.x + p.x * cos - p.y * sin,
    y: c.y + p.x * sin + p.y * cos,
  }));
}

// Point-in-building test in cell space (exact for the rotated rectangle).
export function pointInBuilding(building, px, py) {
  const c = buildingCenter(building);
  const r = rad(rotationOf(building));
  const cos = Math.cos(r);
  const sin = Math.sin(r);
  const dx = px - c.x;
  const dy = py - c.y;
  // Inverse rotation into building-local space.
  const lx = dx * cos + dy * sin;
  const ly = -dx * sin + dy * cos;
  const eps = 1e-9;
  return Math.abs(lx) <= building.w / 2 + eps && Math.abs(ly) <= building.h / 2 + eps;
}

// The cells a building OCCUPIES (owner ruling 7: token collision is derived
// from the rotated footprint, never stored). A cell is occupied when its
// CENTER falls inside the rotated rectangle — deterministic, and exact for
// axis-aligned rotations (0/90/180/270 reproduce the anchor rectangle and
// its w/h swap).
export function occupiedCells(building) {
  const corners = buildingCorners(building);
  const minX = Math.min(...corners.map((p) => p.x));
  const maxX = Math.max(...corners.map((p) => p.x));
  const minY = Math.min(...corners.map((p) => p.y));
  const maxY = Math.max(...corners.map((p) => p.y));
  const cells = new Set();
  for (let gx = Math.floor(minX); gx <= Math.floor(maxX); gx++) {
    for (let gy = Math.floor(minY); gy <= Math.floor(maxY); gy++) {
      if (pointInBuilding(building, gx + 0.5, gy + 0.5)) cells.add(cellKey(gx, gy));
    }
  }
  return cells;
}

// Footprint in feet for the ruler/labels (the doc stores cells; feet are
// derived through the doc's OWN feetPerCell — never a second scale source).
export function footprintFeet(building, feetPerCell) {
  return { wFeet: building.w * feetPerCell, hFeet: building.h * feetPerCell };
}

// The building-adjacency law (settlement-maps plan §4 item 5.2): a cell
// TOUCHES the building when its Chebyshev distance to ANY occupied cell is
// ≤ 1 — diagonals count (the square-grid touch idiom; the outdoor twin is
// offsetDistance === 1). This gates the visitor building-Enter lane: a player
// may enter the linked interior only while their own token stands at the
// door's doorstep. Pure — the token rows and the occupancy come from callers.
export function isAdjacentToBuilding(x, y, building) {
  if (!building || !Number.isInteger(x) || !Number.isInteger(y)) return false;
  for (const key of occupiedCells(building)) {
    const cell = parseCellKey(key);
    if (!cell) continue;
    if (Math.max(Math.abs(cell.x - x), Math.abs(cell.y - y)) <= 1) return true;
  }
  return false;
}

// The overlap law (owner ruling 2026-12-16, plan §9.14): occupied cells are
// DISJOINT across ALL building rows — buildings AND areas, one rule, no
// kiosk-in-plaza exception. Returns the first collision { building, cells }
// (the neighbor row + the shared cell keys, for the notice copy) or null when
// the row stands clear. Same-id rows are skipped (the check runs a candidate
// against the document it would join). Touching edges are NOT overlap — only
// shared CELLS are.
export function findBuildingOverlap(row, rows) {
  if (!row) return null;
  const cells = occupiedCells(row);
  for (const other of rows || []) {
    if (!other || other.id === row.id) continue;
    const otherCells = occupiedCells(other);
    const shared = [...cells].filter((key) => otherCells.has(key));
    if (shared.length > 0) return { building: other, cells: shared };
  }
  return null;
}

// The building-vs-road law (the overlap law's twin on the street side): a row
// stands ON a road when any of its occupied cells' centers falls within that
// road's surface band — the rendered ribbon's centerline ± half width (a
// one-cell road has no ribbon and no band, the one-cell law).
// findBuildingOverlap governs building-vs-building; this governs
// building-vs-road. The generator's placement guard consumes it: a candidate
// whose frontage still clips a jogged spine or a nearby alley is refused,
// never forced. Returns the first collision { roadId, cells } or null when
// the row stands clear.
export function findRoadOverlap(row, roads) {
  if (!row) return null;
  const smoothed = smoothRoads(roads);
  const cells = occupiedCells(row);
  for (const road of smoothed) {
    const halfWidth = (road.width || DEFAULT_ROAD_WIDTH) / 2;
    const shared = [];
    for (const key of cells) {
      const cell = parseCellKey(key);
      if (!cell) continue;
      const proj = projectOnPolyline(road.points, { x: cell.x + 0.5, y: cell.y + 0.5 });
      if (proj && proj.dist <= halfWidth + 1e-9) shared.push(key);
    }
    if (shared.length > 0) return { roadId: road.id, cells: shared };
  }
  return null;
}

// ── Roads ───────────────────────────────────────────────────────────────────
// Roads store painted CELL runs raw; this smooths them into a centerline the
// render ribbon, the nearest-road query and the generator all share.

// Parse + dedupe consecutive duplicate cells into center points.
function roadPoints(cells) {
  const points = [];
  for (const cell of cells || []) {
    const p = parseCellKey(cell);
    if (!p) continue;
    const point = { x: p.x + 0.5, y: p.y + 0.5 };
    const last = points[points.length - 1];
    if (last && last.x === point.x && last.y === point.y) continue;
    points.push(point);
  }
  return points;
}

// Uniform Catmull-Rom through the cell centers: every stored segment becomes
// `samplesPerSegment` sampled points, endpoints included exactly once.
// Fewer than two points → the points themselves (a one-cell stub renders as
// what it is; no invented geometry).
export function smoothRoadCenterline(cells, samplesPerSegment = 6) {
  const pts = roadPoints(cells);
  if (pts.length < 2) return pts;
  const n = pts.length;
  const out = [];
  for (let i = 0; i < n - 1; i++) {
    const p0 = pts[Math.max(i - 1, 0)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(i + 2, n - 1)];
    for (let s = 0; s < samplesPerSegment; s++) {
      const t = s / samplesPerSegment;
      const t2 = t * t;
      const t3 = t2 * t;
      out.push({
        x: 0.5 * ((2 * p1.x) + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
        y: 0.5 * ((2 * p1.y) + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
      });
    }
  }
  out.push({ ...pts[n - 1] });
  return out;
}

// Smooth every road row into { id, width, points } once per render/query pass
// — the width rides along so the facing math can clear the road SURFACE (the
// rendered ribbon spans centerline ± half width), never just its centerline.
export function smoothRoads(roads) {
  return (roads || []).map((road) => ({
    id: road.id,
    width: road.width || DEFAULT_ROAD_WIDTH,
    points: smoothRoadCenterline(road.cells),
  }));
}

// ── Road junctions (authoring-polish pass, plan §9.14) ─────────────────────
// Two RENDER-ONLY laws keep junctions honest without touching stored data:
//
//   • PAINT ORDER — a road whose endpoint lands inside another road's band is
//     a MERGER and paints UNDER its target (an ending road's round cap and
//     dark edge crossing the through road's surface is the artifact the owner
//     flagged). Mutual-merge pairs fall back to row order — two stubs leaning
//     on each other have no honest "under" (the accepted degenerate artifact).
//   • TIP BURIAL — a merger whose tip stopped OUTSIDE the target's surface
//     band draws its tip extended to the projection on the target's
//     centerline, so the through road's later-painted surface covers the end
//     whatever the paint precision.
//
// Stored cells, smoothRoads, nearestRoadPoint and autoFacing are UNTOUCHED by
// both laws. Polygon-union rendering was considered and REJECTED (boolean-
// geometry machinery not worth it — §9.14, so nobody re-proposes it).

// Endpoint-to-centerline tolerance beyond the target's half width: an end this
// close to a through road IS a junction, even if smoothing wobble keeps the
// stored tip a hair off the band.
const ROAD_MERGE_TOLERANCE = 0.25;

// Closest point on a polyline to pt (point-segment projection over every
// segment): { dist, point } — or null when the polyline has no segment (a
// one-cell road cannot be a merge target).
function projectOnPolyline(points, pt) {
  let best = null;
  for (let i = 0; i < (points?.length || 0) - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    const abx = b.x - a.x;
    const aby = b.y - a.y;
    const lenSq = abx * abx + aby * aby;
    if (lenSq === 0) continue;
    let t = ((pt.x - a.x) * abx + (pt.y - a.y) * aby) / lenSq;
    t = Math.max(0, Math.min(1, t));
    const dist = Math.hypot(pt.x - (a.x + t * abx), pt.y - (a.y + t * aby));
    if (!best || dist < best.dist) {
      best = { dist, point: { x: a.x + t * abx, y: a.y + t * aby } };
    }
  }
  return best;
}

// One road's merge analysis against the whole network: for each of its two
// endpoints, the NEAREST other road whose smoothed centerline passes within
// that road's half width + tolerance. A one-cell road has no ribbon and no
// merge ends.
function roadMergeAnalysis(road, roads, smoothed) {
  const points = smoothRoadCenterline(road.cells);
  const merges = [];
  if (points.length < 2) return { points, merges };
  for (const end of [0, points.length - 1]) {
    const tip = points[end];
    let best = null;
    roads.forEach((other, j) => {
      if (other.id === road.id) return;
      const halfWidth = (other.width || DEFAULT_ROAD_WIDTH) / 2;
      const proj = projectOnPolyline(smoothed[j].points, tip);
      if (!proj || proj.dist > halfWidth + ROAD_MERGE_TOLERANCE) return;
      if (!best || proj.dist < best.dist) {
        best = { end, targetIndex: j, dist: proj.dist, projection: proj.point, halfWidth };
      }
    });
    if (best) merges.push(best);
  }
  return { points, merges };
}

// The junction paint order (plan §9.14, decided design): mergers FIRST (they
// paint under), then non-mergers — each group keeps row order (stable). A road
// is a merger when any endpoint lands in another road's band; mutual-merge
// pairs are demoted BOTH ways (the accepted two-stub artifact). Returns the
// road ROWS in paint order (same references — the layer keys on road.id).
export function roadMergeOrder(roads) {
  const list = roads || [];
  const smoothed = smoothRoads(list);
  const outEdges = list.map(() => new Set()); // merger index → target indices
  list.forEach((road, i) => {
    for (const m of roadMergeAnalysis(road, list, smoothed).merges) {
      outEdges[i].add(m.targetIndex);
    }
  });
  // Demote mutual pairs both ways before the merger test reads the edges.
  for (let i = 0; i < list.length; i++) {
    for (const j of [...outEdges[i]]) {
      if (outEdges[j].has(i)) {
        outEdges[i].delete(j);
        outEdges[j].delete(i);
      }
    }
  }
  const mergers = [];
  const throughs = [];
  list.forEach((road, i) => (outEdges[i].size > 0 ? mergers : throughs).push(road));
  return [...mergers, ...throughs];
}

// The drawn centerline of ONE road: its smoothed points with the junction
// burial applied — a merger tip that stopped OUTSIDE the target's surface
// band is redrawn to its projection on the target's centerline (the through
// road's later-painted surface then covers the end). A tip already inside the
// band is covered as painted; non-mergers return the plain smoothed
// centerline. Stored cells are never touched.
export function roadRenderPoints(road, allRoads) {
  const list = allRoads || [];
  const smoothed = smoothRoads(list);
  const { points, merges } = roadMergeAnalysis(road, list, smoothed);
  if (merges.length === 0) return points;
  const drawn = [...points];
  for (const m of merges) {
    if (m.dist > m.halfWidth) {
      drawn[m.end === 0 ? 0 : drawn.length - 1] = { ...m.projection };
    }
  }
  return drawn;
}

// Nearest point on any smoothed road centerline to (x, y): point-segment
// projection over every segment, global minimum wins. Returns
// { roadId, halfWidth, point, tangent, distance } — tangent is the unit
// direction of the winning segment (the auto-facing input), halfWidth is the
// winning road's surface reach from its centerline — or null when no road has
// any usable segment.
export function nearestRoadPoint(smoothRoadsList, x, y) {
  let best = null;
  for (const road of smoothRoadsList || []) {
    const pts = road.points || [];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const abx = b.x - a.x;
      const aby = b.y - a.y;
      const lenSq = abx * abx + aby * aby;
      if (lenSq === 0) continue;
      let t = ((x - a.x) * abx + (y - a.y) * aby) / lenSq;
      t = Math.max(0, Math.min(1, t));
      const px = a.x + t * abx;
      const py = a.y + t * aby;
      const dist = Math.hypot(x - px, y - py);
      if (!best || dist < best.distance) {
        const len = Math.sqrt(lenSq);
        best = {
          roadId: road.id,
          halfWidth: (road.width || DEFAULT_ROAD_WIDTH) / 2,
          point: { x: px, y: py },
          tangent: { x: abx / len, y: aby / len },
          distance: dist,
        };
      }
    }
  }
  return best;
}

// Auto-facing rotation (owner ruling 7): the door normal must point from the
// building's center TOWARD the nearest road point. normal(r) = (-sin r, cos r)
// ∝ v̂  ⇒  r = atan2(-v̂.x, v̂.y). Null when there is no road or the center
// sits exactly on one (no defined facing — the caller keeps the current
// rotation rather than inventing one).
export function autoFacingRotation(building, roads) {
  const center = buildingCenter(building);
  const nearest = nearestRoadPoint(roads, center.x, center.y);
  if (!nearest) return null;
  const vx = nearest.point.x - center.x;
  const vy = nearest.point.y - center.y;
  const len = Math.hypot(vx, vy);
  if (len < 1e-6) return null;
  return normalizeRotation((Math.atan2(-vx / len, vy / len) * 180) / Math.PI);
}

// Where a faced building's anchor sits so the WHOLE footprint stands at least
// ROAD_SETBACK_CELLS behind the road's SURFACE edge: the center is placed at
// roadPoint - normal·(support + halfWidth + setback), where `support` is the
// rectangle's farthest extent along the door normal (exact for any angle —
// the projection guarantee holds at every rotation, not just the axis
// families) and `halfWidth` is the winning road's surface reach from its
// centerline (the rendered ribbon spans centerline ± half width — a setback
// measured from the CENTERLINE alone parks the frontage ON a width-2 street's
// surface). The generator and the place-near-road snap both consume this;
// returns null without a road point, and never mutates the building. The
// caller faces first (autoFacingRotation), then anchors, so the two agree.
export function anchorForFacing(building, nearest) {
  if (!nearest || !nearest.point) return null;
  if (!Number.isFinite(nearest.halfWidth)) {
    // Contract violation by the caller (nearestRoadPoint always carries it) —
    // loud refusal, never a fabricated zero that would snap the frontage onto
    // the road surface (the no-fallback law).
    throw new Error('anchorForFacing: nearest.halfWidth required — the setback clears the road surface, not its centerline');
  }
  const normal = doorNormal(rotationOf(building));
  const support = rectangleSupport(building, normal);
  const offset = support + nearest.halfWidth + ROAD_SETBACK_CELLS;
  const center = {
    x: nearest.point.x - normal.x * offset,
    y: nearest.point.y - normal.y * offset,
  };
  return { x: center.x - building.w / 2, y: center.y - building.h / 2 };
}

// The rotated rectangle's support (farthest extent) along a unit direction —
// exact for any angle: |hw·(d·u)| + |hh·(d·v)| in the rectangle's local frame.
function rectangleSupport(building, dir) {
  const r = rad(rotationOf(building));
  const cos = Math.cos(r);
  const sin = Math.sin(r);
  // Direction in building-local space (inverse rotation).
  const lx = dir.x * cos + dir.y * sin;
  const ly = -dir.x * sin + dir.y * cos;
  return (building.w / 2) * Math.abs(lx) + (building.h / 2) * Math.abs(ly);
}
