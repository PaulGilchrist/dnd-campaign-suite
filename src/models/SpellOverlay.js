import utils from '../services/ui/utils.js';
import { getAltitudeFt } from '../services/maps/tokenAltitude.js';

export const OverlayShape = {
  SPHERE: 'sphere',
  CYLINDER: 'cylinder',
  CUBE: 'cube',
  CONE: 'cone',
  LINE: 'line',
};

// Human labels for each shape — shared by the controls palette rows and the
// hook's named confirms so a row and its confirm dialog name the same thing.
export const SHAPE_LABELS = {
  [OverlayShape.SPHERE]: 'Sphere',
  [OverlayShape.CYLINDER]: 'Cylinder',
  [OverlayShape.CUBE]: 'Cube',
  [OverlayShape.CONE]: 'Cone',
  [OverlayShape.LINE]: 'Line',
};

export const OVERLAY_FILL_ALPHA = 0.07;
export const OVERLAY_STROKE_ALPHA = 0.2;

// heightFt (owner ruling 2026-12-31): every zone carries an elevation — 0 is
// the floor, a positive value floats the volume above it (a Fireball lofted to
// catch a flying monster; the book allows airborne points of origin). Every
// shape's DEFAULTS carries it so createOverlay always stamps the field.
export const DEFAULTS = {
  sphere: {
    radiusFt: 20,
    coneAngle: 0,
    widthFt: 0,
    distanceFt: 0,
    sizeFt: 0,
    heightFt: 0,
    color: `rgba(255,80,60,${OVERLAY_FILL_ALPHA})`,
  },
  cylinder: {
    radiusFt: 20,
    coneAngle: 0,
    widthFt: 0,
    distanceFt: 0,
    sizeFt: 0,
    heightFt: 0,
    color: `rgba(255,80,60,${OVERLAY_FILL_ALPHA})`,
  },
  cube: {
    radiusFt: 0,
    coneAngle: 0,
    widthFt: 0,
    distanceFt: 0,
    sizeFt: 15,
    heightFt: 0,
    color: `rgba(255,80,60,${OVERLAY_FILL_ALPHA})`,
  },
  cone: {
    radiusFt: 0,
    coneAngle: 53,
    widthFt: 0,
    distanceFt: 60,
    sizeFt: 0,
    heightFt: 0,
    color: `rgba(255,80,60,${OVERLAY_FILL_ALPHA})`,
  },
  line: {
    radiusFt: 0,
    coneAngle: 0,
    widthFt: 5,
    distanceFt: 60,
    sizeFt: 0,
    heightFt: 0,
    color: `rgba(255,80,60,${OVERLAY_FILL_ALPHA})`,
  },
};

// The shapes whose heading the placer sets (2D: drag from the origin; 3D: the
// second click aims). ONE canonical list — useSpellHandlers and the 3D wand
// lane both read it from here.
export const ROTATABLE_SHAPES = [OverlayShape.CONE, OverlayShape.LINE, OverlayShape.CUBE];

// Canonical overlay heading law (one reading on both surfaces): clockwise
// degrees from +X (east), y-down — the same convention createOverlay stores in
// `angle` and map3dSpellOverlays maps to a negative three.js Y rotation. The
// 2D drag handler and the 3D two-click aim both derive their angle here.
export const angleFromDelta = (dx, dy) => {
  const degrees = Math.atan2(dy, dx) * (180 / Math.PI);
  return degrees < 0 ? degrees + 360 : degrees;
};

export const toGrid = (ft) => ft / 5;

// Which ft dimensions each shape renders from (mirrors the server guard in
// server/routes/spell-overlay.js — keep both sides in step). A stored item
// missing any of these renders NaN geometry or crashes overlayStroke, so
// every display lane pre-screens with isValidOverlay (backlog 2026-11-02 BD:
// junk coord keys produced phantom "Active (N)" panel rows + error spam).
const SHAPE_SIZE_KEYS = {
  [OverlayShape.SPHERE]: ['radiusFt'],
  [OverlayShape.CYLINDER]: ['radiusFt'],
  [OverlayShape.CUBE]: ['sizeFt'],
  [OverlayShape.CONE]: ['distanceFt', 'coneAngle'],
  [OverlayShape.LINE]: ['distanceFt', 'widthFt'],
};

// Canonical [min,max] bounds for every panel size param — the SAME numbers the
// SpellOverlayControls PARAM_FIELDS declare on their inputs (the panel clamps
// what is typed; validators 400 what is crafted). The coneAngle ceiling was
// the backlog 2026-12-06 BH hole: the input declared max=360 but neither the
// clamp nor any validator enforced it, so a typed 400 persisted. Bounds are
// only ever checked against the row's shape's SHAPE_SIZE_KEYS — the DEFAULTS
// carry 0 on irrelevant params (a sphere's coneAngle), which must stay valid.
export const PARAM_BOUNDS = {
  radiusFt: { min: 5 },
  sizeFt: { min: 5 },
  distanceFt: { min: 5 },
  widthFt: { min: 5 },
  coneAngle: { min: 1, max: 360 },
  // Elevation floor (owner ruling 2026-12-31): 0 is the floor, never negative.
  heightFt: { min: 0 },
};

export const isParamInBounds = (key, value) => {
  const bounds = PARAM_BOUNDS[key];
  if (!bounds) return true;
  // Non-finite values are outside EVERY numeric bound — a bare comparison
  // would silently pass NaN/undefined through (NaN < min is false), so the
  // finite gate is load-bearing for the elevation clause and every future
  // bounds consumer.
  if (!Number.isFinite(value)) return false;
  if (value < bounds.min) return false;
  return bounds.max === undefined || value <= bounds.max;
};

// Canonical map identity for an overlay row: the map SLUG (fileName minus
// .json) — the same identifier the map surface threads as Map.jsx's `mapName`
// prop, the `__map__` activeMapName key, and the map-data SSE event keys.
// Owner ruling 2026-12-06 (run BH): overlay zones are scoped PER ACTIVE MAP,
// so every row carries the slug of the board it was placed on. A row without
// one belongs to no board and is invalid.
export const isValidMapName = (mapName) =>
  typeof mapName === 'string' && mapName.trim() !== '';

// Canonical row identity law (backlog 2026-12-06 BJ run): every row carries a
// non-empty string id. The add lane dedups BY id and the remove lane needs an
// overlayId to lift a single row, so an id-less row is either silently
// discarded (after the first ghost fills the id set with `undefined`) or an
// individually-unremovable store resident. The client producer (createOverlay)
// always stamps safeUuid(); this guard closes the crafted-POST face with the
// server's named-400 twin instead of a silent {ok:true} no-op.
export const isValidOverlayId = (id) =>
  typeof id === 'string' && id.trim() !== '';

/**
 * True when an overlay row carries everything the renderer reads: a non-empty
 * string id (the row-identity law, backlog 2026-12-06 BJ), a known shape,
 * finite startGridX/startGridY, a positive size for its shape WITHIN the
 * declared PARAM_BOUNDS, a finite heightFt within bounds (elevation law,
 * owner ruling 2026-12-31 — 0 = floor), a color string, and a non-empty
 * mapName (the per-active-map scope law, owner ruling 2026-12-06). Anything
 * else must be skipped by the board renderer AND the panel (no phantom rows)
 * — and the server GET/boot screens drop pre-existing id-less/mapless rows
 * automatically.
 * @param {unknown} overlay
 * @returns {boolean}
 */
export const isValidOverlay = (overlay) => {
  if (!overlay || typeof overlay !== 'object' || Array.isArray(overlay)) return false;
  if (!isValidOverlayId(overlay.id)) return false;
  // Object.hasOwn gate (owner ticket #265): a bare bracket lookup resolves
  // Object.prototype members ('constructor', '__proto__', 'toString' are all
  // truthy) — they passed the known-shape check and then THREW at
  // sizeKeys.every below (render-phase crash → ErrorBoundary). Gated, a
  // crafted shape is rejected here exactly like any unknown one.
  if (!Object.hasOwn(SHAPE_SIZE_KEYS, overlay.shape)) return false;
  const sizeKeys = SHAPE_SIZE_KEYS[overlay.shape];
  if (!Number.isFinite(overlay.startGridX) || !Number.isFinite(overlay.startGridY)) return false;
  if (!sizeKeys.every((key) => Number.isFinite(overlay[key]) && overlay[key] > 0
        && isParamInBounds(key, overlay[key]))) return false;
  // Elevation law (owner ruling 2026-12-31): every row carries a finite
  // heightFt within bounds (0 = the floor; airborne zones float in 3D). The
  // bounds predicate's finite gate rejects NaN/undefined/negative in one read.
  if (!isParamInBounds('heightFt', overlay.heightFt)) return false;
  if (typeof overlay.color !== 'string' || overlay.color.trim() === '') return false;
  return isValidMapName(overlay.mapName);
};

export const createOverlay = (shape, gridX, gridY, angle = 0, params = {}) => ({
  id: utils.safeUuid(),
  shape,
  startGridX: gridX,
  startGridY: gridY,
  angle,
  ...DEFAULTS[shape],
  ...params,
});

const CELL = 40;

const gridToScreen = (gridX, gridY) => ({
  x: gridX * CELL + CELL / 2,
  y: gridY * CELL + CELL / 2,
});

// Per-shape membership tests, extracted so the dispatcher stays inside the
// complexity ratchet — each helper is byte-identical to the case body it
// replaces (the pre-Phase-6 pins pin their bytes). SCREEN-SPACE units
// throughout: dx/dy/dzPx are px, ft convert at CELL/5 px per foot.
//
// Phase 6 flight (owner ruling 2026-12-31, Q5): the POINT-CENTERED bounded
// shapes (sphere, cube) adjudicate in 3D — the center point rides the row's
// heightFt and the target its altitudeFt, so a floor-centered Fireball misses
// a flyer outside the 3D radius. COLUMN-family shapes (cylinder, cone, line)
// keep their book column geometry: horizontal membership only. Absent/junk
// altitude reads as the ground band (getAltitudeFt), so every grounded row is
// byte-identical to the pre-Phase-6 test (dz = 0).
const sphereHitPx = (overlay, dx, dy, dzPx) => {
  const r = (overlay.radiusFt / 5) * CELL;
  return dx * dx + dy * dy + dzPx * dzPx <= r * r;
};

const cylinderHitPx = (overlay, dx, dy) => {
  const r = (overlay.radiusFt / 5) * CELL;
  return dx * dx + dy * dy <= r * r;
};

const cubeHitPx = (overlay, dx, dy, dzPx) => {
  const half = (overlay.sizeFt / 5) * CELL / 2;
  const angleRad = overlay.angle * (Math.PI / 180);
  const cos = Math.cos(-angleRad);
  const sin = Math.sin(-angleRad);
  const rx = dx * cos - dy * sin;
  const ry = dx * sin + dy * cos;
  // The cube is a true 3D box (owner ruling Q5 family): the vertical leg
  // reads against the same half-edge as the plane legs.
  return rx >= -half && rx <= half && ry >= -half && ry <= half
    && Math.abs(dzPx) <= half;
};

const coneHitPx = (overlay, dx, dy) => {
  const dist = (overlay.distanceFt / 5) * CELL;
  const r2 = dx * dx + dy * dy;
  if (r2 > dist * dist) return false;
  const halfSpread = (overlay.coneAngle / 2) * (Math.PI / 180);
  const angleRad = overlay.angle * (Math.PI / 180);
  let pointAngle = Math.atan2(dy, dx) - angleRad;
  while (pointAngle > Math.PI) pointAngle -= 2 * Math.PI;
  while (pointAngle < -Math.PI) pointAngle += 2 * Math.PI;
  return Math.abs(pointAngle) <= halfSpread;
};

const lineHitPx = (overlay, dx, dy) => {
  const dist = (overlay.distanceFt / 5) * CELL;
  const w = (overlay.widthFt / 5) * CELL;
  const angleRad = overlay.angle * (Math.PI / 180);
  const cos = Math.cos(-angleRad);
  const sin = Math.sin(-angleRad);
  const rx = dx * cos - dy * sin;
  const ry = dx * sin + dy * cos;
  return rx >= 0 && rx <= dist && ry >= -w / 2 && ry <= w / 2;
};

export const hitTestOverlay = (overlay, gridX, gridY, targetAltitudeFt = 0) => {
  const { x: ox, y: oy } = gridToScreen(overlay.startGridX, overlay.startGridY);
  const sx = gridX * CELL + CELL / 2;
  const sy = gridY * CELL + CELL / 2;
  const dx = sx - ox;
  const dy = sy - oy;
  // The CENTER rides the row's heightFt (the overlay field law), the TARGET
  // its altitudeFt (the token field law) — both normalized through the ONE
  // ground-band reader, so junk on either end reads as the floor.
  const dzPx = (getAltitudeFt({ altitudeFt: targetAltitudeFt }) - getAltitudeFt({ altitudeFt: overlay.heightFt })) / 5 * CELL;

  switch (overlay.shape) {
    case OverlayShape.SPHERE: return sphereHitPx(overlay, dx, dy, dzPx);
    case OverlayShape.CYLINDER: return cylinderHitPx(overlay, dx, dy);
    case OverlayShape.CUBE: return cubeHitPx(overlay, dx, dy, dzPx);
    case OverlayShape.CONE: return coneHitPx(overlay, dx, dy);
    case OverlayShape.LINE: return lineHitPx(overlay, dx, dy);
    default:
      return false;
  }
};

export const svgOrigin = (overlay) => gridToScreen(overlay.startGridX, overlay.startGridY);
