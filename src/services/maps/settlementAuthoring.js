// @maintained-by-ai 2026-12-16
// Settlement authoring transforms (settlement-maps plan §9.4) — the PURE
// document math behind every GM editing lane: building place/move/resize/
// rotate/rename/retype/hide/delete, road stroke commit/erase, and the
// auto-facing re-derive. Every function is a whole-document (or whole-row)
// transform returning NEW data — the loader's setMapData lane is the only
// writer, so undo of any edit is "the previous document" and the server's
// settlement row guards remain the single validation seam.
//
// Facing laws (owner rulings, plan §3.2/§4):
//   • a placed building is autoFacing with its name = the registry label;
//   • ROAD edits re-derive rotation + setback anchor for EVERY autoFacing
//     building (the town reshapes around new streets);
//   • a MOVE re-derives rotation only — the GM chooses the position, the
//     door still faces the nearest road;
//   • manual rotation (slider/step) sets autoFacing:false; "Snap to road"
//     re-faces a manual building once without arming autoFacing.
//
// Ids: safeUuid (the services/ui/utils.js law — LAN origins lack
// crypto.randomUUID, so bare calls would crash visitor-authored rows… the
// authoring lanes are GM-only, but the id helper is the house one regardless).
import {
  getBuildingTypeDef,
  SETTLEMENT_MAX_BUILDING_CELLS,
  DEFAULT_ROAD_SURFACE,
  DEFAULT_ROAD_WIDTH,
} from '../../config/settlementConfig.js';
import {
  smoothRoads,
  autoFacingRotation,
  nearestRoadPoint,
  anchorForFacing,
  normalizeRotation,
  buildingCenter,
} from './settlementGeometry.js';
import utils from '../ui/utils.js';

export const newBuildingId = () => `b-${utils.safeUuid()}`;
export const newRoadId = () => `r-${utils.safeUuid()}`;

// ── Buildings ───────────────────────────────────────────────────────────────

// The place law's anchor: the cursor cell CENTERS the type's default footprint
// (clamped on-board). The ghost preview and the placement both call this, so
// what the GM sees under the cursor is exactly what gets written.
export function placementAnchorFor(typeId, gx, gy, gridSize) {
  const def = getBuildingTypeDef(typeId);
  if (!def) return null;
  const { w, h } = def.defaultFootprint;
  const clamp = (v, span) => Math.max(0, Math.min(v, Math.max(0, span)));
  return {
    x: clamp(gx - Math.floor(w / 2), Number.isInteger(gridSize) ? gridSize - w : Number.MAX_SAFE_INTEGER),
    y: clamp(gy - Math.floor(h / 2), Number.isInteger(gridSize) ? gridSize - h : Number.MAX_SAFE_INTEGER),
  };
}

// The place law: default footprint from the registry, name = the registry
// label (already Title Case per the §9.7 copy law), autoFacing on, and — when
// any road exists — snapped to face it at the setback distance. The anchor is
// the cursor cell as the footprint's TOP-LEFT unless snapping moves it.
export function createBuildingRow({ typeId, x, y, roads, gridSize, idFactory = newBuildingId }) {
  const def = getBuildingTypeDef(typeId);
  if (!def) return null; // poison guard: the palette only arms registry ids
  const row = {
    id: idFactory(),
    type: def.id,
    name: def.name,
    x,
    y,
    w: def.defaultFootprint.w,
    h: def.defaultFootprint.h,
    rotation: 0,
    autoFacing: true,
    visible: true,
    linkedMap: null,
  };
  return refaceBuilding(row, roads, gridSize);
}

// Clamp an anchor so the whole footprint stays on the board (the server
// guards the anchor alone; the client keeps the footprint honest too).
function clampAnchor(row, gridSize) {
  if (!Number.isInteger(gridSize)) return { x: row.x, y: row.y };
  return {
    x: Math.max(0, Math.min(row.x, gridSize - row.w)),
    y: Math.max(0, Math.min(row.y, gridSize - row.h)),
  };
}

// Full re-face: rotation from the nearest road tangent, then the anchor set
// so the footprint stands ROAD_SETBACK_CELLS behind that road point. Without
// a road (or with the center exactly on one) the row is returned unchanged —
// no invented facing (the geometry law's verdict, honored here).
export function refaceBuilding(building, roads, gridSize) {
  const smoothed = smoothRoads(roads);
  const rotation = autoFacingRotation(building, smoothed);
  if (rotation === null) return building;
  const faced = { ...building, rotation };
  const nearest = nearestRoadPoint(smoothed, faced.x + faced.w / 2, faced.y + faced.h / 2);
  const anchor = anchorForFacing(faced, nearest && nearest.point);
  if (!anchor) return faced;
  const placed = { ...faced, x: Math.round(anchor.x), y: Math.round(anchor.y) };
  return { ...placed, ...clampAnchor(placed, gridSize) };
}

// Rotation-only re-face (the MOVE law): the door turns toward the nearest
// road, the anchor stays where the GM dropped it.
export function refaceRotationOnly(building, roads) {
  const rotation = autoFacingRotation(building, smoothRoads(roads));
  if (rotation === null || rotation === building.rotation) return building;
  return { ...building, rotation };
}

// The ROAD-EDIT re-derive: every autoFacing building re-faces (rotation +
// setback) against the new road network. Manual buildings never move on
// their own. Returns the same document reference when nothing changed (the
// loader's equality guard then skips the save).
export function rederiveAutoFacing(doc) {
  const buildings = doc.buildings || [];
  let changed = false;
  const next = buildings.map((building) => {
    if (building.autoFacing !== true) return building;
    const refaced = refaceBuilding(building, doc.roads, doc.gridSize);
    if (refaced !== building) changed = true;
    return refaced;
  });
  if (!changed) return doc;
  return { ...doc, buildings: next };
}

// Cell-step resize: w/h ≥ 1, the footprint-cell cap honored (a resize that
// would exceed it is refused — the row is the server's verdict, client-side),
// and the footprint kept on the board (the top-left anchor is the resize's
// fixed point). Rotation/autoFacing are untouched.
export function resizeBuilding(row, w, h, gridSize) {
  const next = { ...row, w: Math.max(1, w), h: Math.max(1, h) };
  if (next.w * next.h > SETTLEMENT_MAX_BUILDING_CELLS) return row;
  if (Number.isInteger(gridSize)) {
    next.w = Math.min(next.w, Math.max(1, gridSize - row.x));
    next.h = Math.min(next.h, Math.max(1, gridSize - row.y));
  }
  return next;
}

// The board's SE resize handle (plan §4 "resize (cell-step handles)"): the
// pointer is a CELL-space float; the math inverse-rotates it into the
// building's local frame and measures from the ANCHOR corner (the handle's
// fixed point — the same law resizeBuilding/steppers use, so one concept has
// one rule). Cell-stepped by rounding; clamps ride resizeBuilding.
export function resizeFromHandle(building, px, py, gridSize) {
  const center = buildingCenter(building);
  const rot = Number.isFinite(building.rotation) ? building.rotation : 0;
  const r = (rot * Math.PI) / 180;
  const cos = Math.cos(r);
  const sin = Math.sin(r);
  const dx = px - center.x;
  const dy = py - center.y;
  // Inverse rotation into building-local space, then offset from the center
  // to the anchor corner (the local origin of the unrotated footprint).
  const lx = dx * cos + dy * sin + building.w / 2;
  const ly = -dx * sin + dy * cos + building.h / 2;
  return resizeBuilding(building, Math.max(1, Math.round(lx)), Math.max(1, Math.round(ly)), gridSize);
}

// Manual rotation (slider / 45° step): the GM's word wins — autoFacing turns
// off (ruling 7: a slider override disarms the auto lane).
export function setBuildingRotation(row, degrees) {
  return { ...row, rotation: normalizeRotation(degrees), autoFacing: false };
}

// The Auto-face toggle: arming it re-faces immediately (full snap — the GM
// asked for road-facing); disarming just records the manual state.
export function toggleAutoFacing(row, roads, gridSize, armed) {
  if (!armed) return { ...row, autoFacing: false };
  return refaceBuilding({ ...row, autoFacing: true }, roads, gridSize);
}

// "Snap to road": one-shot re-face of a MANUAL building — rotation + setback,
// autoFacing stays false (the context action re-faces, it does not re-arm).
export function snapToRoad(row, roads, gridSize) {
  return refaceBuilding(row, roads, gridSize);
}

// Rename / retype: retype PERSISTS name, footprint and rotation (plan §4 —
// the GM's building keeps its identity; only the art/kind changes).
export const renameBuilding = (row, name) => ({ ...row, name });
export const retypeBuilding = (row, typeId) => ({ ...row, type: typeId });
export const toggleBuildingVisible = (row) => ({ ...row, visible: row.visible === false });

export function deleteBuilding(doc, id) {
  return { ...doc, buildings: (doc.buildings || []).filter((b) => b.id !== id) };
}

// ── Document row assembly (the editing lanes' single write shape) ──────────

// Apply one building-row transform to the document (and optionally re-derive
// autoFacing afterwards — the caller states the facing law per edit).
export function updateBuilding(doc, id, transform, { rederive = false } = {}) {
  const next = {
    ...doc,
    buildings: (doc.buildings || []).map((b) => (b.id === id ? transform(b) : b)),
  };
  return rederive ? rederiveAutoFacing(next) : next;
}

// ── Roads ───────────────────────────────────────────────────────────────────

// Commit a painted stroke as ONE road row. Consecutive duplicate cells are
// dropped (a held-still cursor must not stamp "7,7","7,7",…); width/surface
// ride the toolbar's current pick (the config enums); a one-cell stroke is a
// legal row (the render law already skips stub ribbons — the row stays as
// painted history).
export function commitRoadStroke(roads, cells, { width, surface, idFactory = newRoadId } = {}) {
  const clean = [];
  for (const cell of cells || []) {
    if (clean[clean.length - 1] !== cell) clean.push(cell);
  }
  if (clean.length === 0) return roads || [];
  return [
    ...(roads || []),
    {
      id: idFactory(),
      cells: clean,
      width: width || DEFAULT_ROAD_WIDTH,
      surface: surface || DEFAULT_ROAD_SURFACE,
    },
  ];
}

// Erase one cell from every road that carries it. A middle-cell erase SPLITS
// the run: the leading run keeps the road's id, each trailing run is a new
// stroke with a fresh id (roads ARE painted strokes — two disjoint runs are
// two roads). Runs that vanish entirely drop their row.
export function eraseCellFromRoads(roads, cell, idFactory = newRoadId) {
  const out = [];
  let changed = false;
  for (const road of roads || []) {
    const cells = road.cells || [];
    if (!cells.includes(cell)) {
      out.push(road);
      continue;
    }
    changed = true;
    // Walk the run once: every hit ends the current kept run; the FIRST
    // surviving run keeps the road's id, later runs are fresh strokes.
    let run = [];
    let first = true;
    const flush = () => {
      if (run.length === 0) return;
      out.push(first ? { ...road, cells: run } : { ...road, id: idFactory(), cells: run });
      first = false;
      run = [];
    };
    for (const c of cells) {
      if (c === cell) {
        flush();
        continue;
      }
      run.push(c);
    }
    flush();
  }
  return changed ? out : roads;
}

export function deleteRoad(doc, id) {
  return { ...doc, roads: (doc.roads || []).filter((r) => r.id !== id) };
}
