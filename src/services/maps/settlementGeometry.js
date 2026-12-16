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

import { ROAD_SETBACK_CELLS } from '../../config/settlementConfig.js';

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

// Smooth every road row into { id, points } once per render/query pass.
export function smoothRoads(roads) {
  return (roads || []).map((road) => ({
    id: road.id,
    points: smoothRoadCenterline(road.cells),
  }));
}

// Nearest point on any smoothed road centerline to (x, y): point-segment
// projection over every segment, global minimum wins. Returns
// { roadId, point, tangent, distance } — tangent is the unit direction of
// the winning segment (the auto-facing input) — or null when no road has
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
        best = { roadId: road.id, point: { x: px, y: py }, tangent: { x: abx / len, y: aby / len }, distance: dist };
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
// ROAD_SETBACK_CELLS behind the road point's normal plane: the center is
// placed at roadPoint - normal·(support + setback), where `support` is the
// rectangle's farthest extent along the door normal (exact for any angle —
// the projection guarantee holds at every rotation, not just the axis
// families). The generator and the place-near-road snap both consume this;
// returns null without a road point, and never mutates the building. The
// caller faces first (autoFacingRotation), then anchors, so the two agree.
export function anchorForFacing(building, roadPoint) {
  if (!roadPoint) return null;
  const normal = doorNormal(rotationOf(building));
  const support = rectangleSupport(building, normal);
  const center = {
    x: roadPoint.x - normal.x * (support + ROAD_SETBACK_CELLS),
    y: roadPoint.y - normal.y * (support + ROAD_SETBACK_CELLS),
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
